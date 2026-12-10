import { describe, expect, it, vi } from "vitest";
import type { ItemRecord } from "@/domain/schemas";
import {
  analyzeItemAttributes,
  canonicalizeCategory,
  extractAttributesFallback,
} from "@/services/analysis-service";
import { cosineSimilarity, generateItemEmbedding } from "@/services/embedding-service";
import type { GeminiClientLike } from "@/services/gemini-client";
import {
  computeAttributeScore,
  computeLocationScore,
  computeTimeDiffHours,
  computeTimeScore,
  haversineDistanceKm,
  prefilterCandidates,
  scoreCandidateMatch,
} from "@/services/matching-service";
import {
  generateVerificationQuestions,
  gradeVerificationAnswers,
} from "@/services/verification-service";
import { MemoryRepository } from "@/storage/memory-repository";

function makeItem(overrides: Partial<ItemRecord> = {}): ItemRecord {
  return {
    id: "item-1",
    type: "lost",
    title: "Black Fjallraven Backpack",
    description: "Lost matte black Fjallraven backpack near JRD Tata Library with a yellow pin.",
    occurredAt: "2026-12-09T14:00:00.000Z",
    location: { name: "JRD Tata Library, Bengaluru", lat: 13.0219, lng: 77.5671 },
    contactInfo: "owner@iisc-campus.example.in",
    privateNote: "Silver TI-84 calculator inside",
    imageDataUrl: null,
    attributes: {
      category: "bag",
      colour: "black",
      brand: "Fjallraven",
      marks: ["yellow pin"],
      summary: "Black Fjallraven backpack",
      privateDetails: ["Silver TI-84 calculator inside"],
    },
    embedding: null,
    analysisSource: "fallback",
    status: "analysed",
    auditLog: [],
    createdAt: "2026-12-09T14:05:00.000Z",
    updatedAt: "2026-12-09T14:05:00.000Z",
    ...overrides,
  };
}

function createMockGemini(options: {
  interactionJson?: unknown;
  embeddingValues?: number[];
  shouldFail?: boolean;
}): GeminiClientLike {
  return {
    interactions: {
      create: vi.fn(async () => {
        if (options.shouldFail) {
          throw new Error("Simulated Gemini outage");
        }
        return {
          output_text: JSON.stringify(options.interactionJson),
          steps: [],
        } as unknown as Awaited<ReturnType<GeminiClientLike["interactions"]["create"]>>;
      }),
    } as unknown as GeminiClientLike["interactions"],
    models: {
      embedContent: vi.fn(async () => {
        if (options.shouldFail) {
          throw new Error("Simulated embedding outage");
        }
        return {
          embeddings: [{ values: options.embeddingValues ?? [0.6, 0.8] }],
        } as unknown as Awaited<ReturnType<GeminiClientLike["models"]["embedContent"]>>;
      }),
    } as unknown as GeminiClientLike["models"],
  };
}

describe("Stage 3: Gemini services, matching math, verification, and fallbacks", () => {
  it("analyzes item attributes with Gemini structured output and caches identical inputs", async () => {
    const repo = new MemoryRepository({ withSeed: false });
    const mockClient = createMockGemini({
      interactionJson: {
        category: "bag",
        colour: "black",
        brand: "Fjallraven",
        marks: ["yellow pin"],
        summary: "Black backpack with yellow pin",
        privateDetails: ["TI-84 calculator"],
      },
    });

    const first = await analyzeItemAttributes(
      {
        type: "lost",
        title: "Black backpack",
        description: "Matte black backpack with yellow pin",
        privateNote: "TI-84 calculator inside",
      },
      repo,
      mockClient,
    );
    expect(first.source).toBe("gemini");
    expect(first.cached).toBe(false);
    expect(first.attributes.brand).toBe("Fjallraven");
    expect(canonicalizeCategory("Backpack")).toBe("bag");
    expect(canonicalizeCategory("Wireless Earbuds")).toBe("electronics");

    const second = await analyzeItemAttributes(
      {
        type: "lost",
        title: "Black backpack",
        description: "Matte black backpack with yellow pin",
        privateNote: "TI-84 calculator inside",
      },
      repo,
      mockClient,
    );
    expect(second.cached).toBe(true);
    expect(mockClient.interactions.create).toHaveBeenCalledTimes(1);
  });

  it("falls back to rule-based attribute extraction when Gemini fails or returns invalid JSON", async () => {
    const repo = new MemoryRepository({ withSeed: false });
    const failingClient = createMockGemini({ shouldFail: true });

    const res = await analyzeItemAttributes(
      {
        type: "found",
        title: "White Apple AirPods Case",
        description: "Found white Apple AirPods case with slight scuff on lid.",
        privateNote: "Initials M.R. inside",
      },
      repo,
      failingClient,
    );
    expect(res.source).toBe("fallback");
    expect(res.attributes.category).toBe("electronics");
    expect(res.attributes.colour).toBe("white");
    expect(res.attributes.brand).toBe("Apple");

    const directFallback = extractAttributesFallback({
      title: "Blue Hydro Flask",
      description: "Lost navy blue Hydro Flask with dent on bottom.",
      privateNote: "Mountain sticker",
    });
    expect(directFallback.category).toBe("bottle");
    expect(directFallback.privateDetails[0]).toContain("Mountain sticker");
  });

  it("generates and caches gemini-embedding-2 vectors and computes cosine similarity", async () => {
    const repo = new MemoryRepository({ withSeed: false });
    const mockClient = createMockGemini({ embeddingValues: [1, 0, 0] });

    const vec1 = await generateItemEmbedding(
      { title: "Black bag", description: "Black backpack", category: "bag" },
      repo,
      mockClient,
    );
    const vec2 = await generateItemEmbedding(
      { title: "Black bag", description: "Black backpack", category: "bag" },
      repo,
      mockClient,
    );

    expect(vec1).toEqual([1, 0, 0]);
    expect(vec2).toEqual([1, 0, 0]);
    expect(mockClient.models.embedContent).toHaveBeenCalledTimes(1);
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
  });

  it("computes deterministic Haversine distance, time proximity, and attribute scores", () => {
    const lib = { name: "JRD Tata Library", lat: 13.0219, lng: 77.5671 };
    const cafe = { name: "Prakruthi Cafeteria", lat: 13.0176, lng: 77.5655 };
    const far = { name: "Hosur Outskirts", lat: 12.7409, lng: 77.8253 };

    const nearKm = haversineDistanceKm(lib, cafe);
    const farKm = haversineDistanceKm(lib, far);
    expect(nearKm).toBeLessThan(1);
    expect(farKm).toBeGreaterThan(35);

    const locNear = computeLocationScore(lib, cafe);
    const locFar = computeLocationScore(lib, far);
    expect(locNear.score).toBeGreaterThan(0.95);
    expect(locFar.score).toBeLessThan(0.3);

    expect(computeTimeDiffHours("2026-12-09T14:00:00.000Z", "2026-12-09T16:00:00.000Z")).toBe(2);
    expect(
      computeTimeScore("2026-12-09T14:00:00.000Z", "2026-12-09T16:00:00.000Z").score,
    ).toBeGreaterThan(0.95);

    const attr = computeAttributeScore(makeItem().attributes, makeItem().attributes);
    expect(attr.score).toBeGreaterThan(0.9);
  });

  it("pre-filters ineligible candidates before calling Gemini and scores matching items", async () => {
    const repo = new MemoryRepository({ withSeed: false });
    const lost = makeItem({ id: "lost-1", type: "lost" });
    const goodFound = makeItem({
      id: "found-good",
      type: "found",
      occurredAt: "2026-12-09T15:00:00.000Z",
    });
    const tooFarFound = makeItem({
      id: "found-far",
      type: "found",
      location: { name: "Mysuru Campus", lat: 12.2958, lng: 76.6394 },
    });
    const wrongCategoryFound = makeItem({
      id: "found-wrong-cat",
      type: "found",
      attributes: {
        category: "keys",
        colour: "silver",
        brand: "unbranded",
        marks: [],
        summary: "Keys",
        privateDetails: [],
      },
    });

    const filtered = prefilterCandidates(lost, [goodFound, tooFarFound, wrongCategoryFound]);
    expect(filtered.map((c) => c.id)).toEqual(["found-good"]);

    const mockClient = createMockGemini({ embeddingValues: [0.5, 0.5, 0.7] });
    const breakdown = await scoreCandidateMatch(lost, goodFound, repo, mockClient);
    expect(breakdown.totalScore).toBeGreaterThan(0.8);
    expect(breakdown.usedSemanticFallback).toBe(false);
    expect(breakdown.reasons.length).toBeGreaterThanOrEqual(3);
  });

  it("generates private verification questions and enforces grading, retry, manual review, and rejection", async () => {
    const foundItem = makeItem({
      id: "found-1",
      type: "found",
      privateNote: "Contains a silver TI-84 calculator and green CS101 notebook",
    });

    const questionMock = createMockGemini({
      interactionJson: {
        questions: [
          {
            prompt: "What electronic device is inside the main compartment?",
            expectedAnswerHint: "Silver TI-84 calculator",
          },
        ],
      },
    });

    const questions = await generateVerificationQuestions(foundItem, questionMock);
    expect(questions).toHaveLength(1);
    expect(questions[0]?.prompt).not.toContain("TI-84");

    const session = {
      id: "ver-1",
      matchId: "match-1",
      targetItemId: foundItem.id,
      questions,
      attempts: 0,
      maxAttempts: 3,
      status: "pending" as const,
      lastScore: null,
      lastRationale: null,
      createdAt: "2026-12-10T00:00:00.000Z",
      updatedAt: "2026-12-10T00:00:00.000Z",
    };

    const qId = questions[0]!.id;

    // Pass with mocked Gemini
    const passMock = createMockGemini({
      interactionJson: { score: 0.95, decision: "pass", rationale: "Exact item named." },
    });
    const passRes = await gradeVerificationAnswers(
      session,
      [{ questionId: qId, answer: "Silver TI-84 calculator" }],
      passMock,
    );
    expect(passRes.outcome).toBe("verified");

    // Unclear case escalates to manual_review
    const unclearMock = createMockGemini({
      interactionJson: { score: 0.55, decision: "unclear", rationale: "Mentions calculator only." },
    });
    const unclearRes = await gradeVerificationAnswers(
      session,
      [{ questionId: qId, answer: "A calculator" }],
      unclearMock,
    );
    expect(unclearRes.outcome).toBe("manual_review");

    // Wrong answer retries until attempt 3, then rejects (testing fallback grader too!)
    const retryRes = await gradeVerificationAnswers(
      { ...session, attempts: 0 },
      [{ questionId: qId, answer: "A red umbrella" }],
      null,
    );
    expect(retryRes.outcome).toBe("retry");
    expect(retryRes.nextAttempts).toBe(1);

    const rejectRes = await gradeVerificationAnswers(
      { ...session, attempts: 2 },
      [{ questionId: qId, answer: "A red umbrella" }],
      null,
    );
    expect(rejectRes.outcome).toBe("rejected");
    expect(rejectRes.nextAttempts).toBe(3);
  });
});

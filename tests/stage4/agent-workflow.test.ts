import { describe, expect, it, vi } from "vitest";
import {
  arrangeMatchRecovery,
  closeMatchRecovery,
  resolveManualReview,
  runDetectiveWorkflowForNewReport,
  submitVerificationAndAdvance,
} from "@/agent/detective-agent";
import { assertValidTransition, InvalidStateTransitionError } from "@/agent/state-machine";
import type { ItemRecord } from "@/domain/schemas";
import type { GeminiClientLike } from "@/services/gemini-client";
import { MemoryRepository } from "@/storage/memory-repository";

function createReportedLostBackpack(id = "lost-backpack-test"): ItemRecord {
  const now = "2026-12-09T16:00:00.000Z";
  return {
    id,
    type: "lost",
    title: "Lost Matte Black Fjallraven Kanken Backpack",
    description:
      "Lost my matte black Fjallraven Kanken backpack with a yellow enamel pin near JRD Tata Library.",
    occurredAt: "2026-12-09T15:00:00.000Z",
    location: { name: "JRD Tata Library Entrance, Bengaluru", lat: 13.0218, lng: 77.567 },
    contactInfo: "claimant@iisc-campus.example.in",
    privateNote: "Silver TI-84 calculator inside",
    imageDataUrl: null,
    attributes: null,
    embedding: null,
    analysisSource: null,
    status: "reported",
    auditLog: [
      {
        id: "init-1",
        timestamp: now,
        fromStatus: null,
        toStatus: "reported",
        actor: "user",
        action: "report_created",
        detail: "User submitted lost item report.",
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

describe("Stage 4: State Machine & Agentic Workflow", () => {
  it("enforces valid transitions and throws on illegal state jumps", () => {
    expect(() => assertValidTransition("reported", "analysed")).not.toThrow();
    expect(() => assertValidTransition("verifying", "manual_review")).not.toThrow();
    expect(() => assertValidTransition("reported", "verified")).toThrow(
      InvalidStateTransitionError,
    );
    expect(() => assertValidTransition("rejected", "recovery_arranged")).toThrow(
      InvalidStateTransitionError,
    );
    expect(() => assertValidTransition("closed", "reported")).toThrow(InvalidStateTransitionError);
  });

  it("runs Gemini function-calling workflow end-to-end through verification and recovery closure", async () => {
    const repo = new MemoryRepository({ withSeed: true });
    const lost = createReportedLostBackpack();
    await repo.createItem(lost);

    // Mock Gemini to pick tool calls when `tools` are supplied, and JSON when `response_format` is supplied.
    let toolCallIdx = 0;
    const toolSequence = ["analyze_item", "find_matches", "prepare_verification"];

    const mockGemini: GeminiClientLike = {
      interactions: {
        create: vi.fn(async (params: { tools?: unknown[]; response_format?: unknown }) => {
          if (params.tools && params.tools.length > 0) {
            const name = toolSequence[toolCallIdx] ?? "finish_without_match";
            toolCallIdx += 1;
            return {
              steps: [
                {
                  type: "function_call",
                  id: `call-${toolCallIdx}`,
                  name,
                  arguments: { reason: `Advancing workflow via ${name}` },
                },
              ],
            } as unknown as Awaited<ReturnType<GeminiClientLike["interactions"]["create"]>>;
          }

          const promptStr = JSON.stringify(params);
          if (promptStr.includes("Compare the claimant answers")) {
            return {
              output_text: JSON.stringify({
                score: 0.94,
                decision: "pass",
                rationale: "Claimant correctly identified the TI-84 calculator and CS101 notebook.",
              }),
              steps: [],
            } as unknown as Awaited<ReturnType<GeminiClientLike["interactions"]["create"]>>;
          }

          if (promptStr.includes("ownership verification questions")) {
            return {
              output_text: JSON.stringify({
                questions: [
                  {
                    prompt: "What calculator and notebook are inside the backpack?",
                    expectedAnswerHint: "Silver TI-84 calculator and green CS101 notebook",
                  },
                ],
              }),
              steps: [],
            } as unknown as Awaited<ReturnType<GeminiClientLike["interactions"]["create"]>>;
          }

          return {
            output_text: JSON.stringify({
              category: "bag",
              colour: "black",
              brand: "Fjallraven",
              marks: ["yellow enamel pin"],
              summary: "Black Fjallraven Kanken backpack with yellow pin",
              privateDetails: ["Silver TI-84 calculator"],
            }),
            steps: [],
          } as unknown as Awaited<ReturnType<GeminiClientLike["interactions"]["create"]>>;
        }),
      } as unknown as GeminiClientLike["interactions"],
      models: {
        embedContent: vi.fn(async () => ({
          embeddings: [{ values: [0.8, 0.6, 0.1] }],
        })) as unknown as GeminiClientLike["models"]["embedContent"],
      },
    };

    const runResult = await runDetectiveWorkflowForNewReport(lost.id, repo, mockGemini);
    expect(runResult.item.status).toBe("verifying");
    expect(runResult.matches.length).toBeGreaterThanOrEqual(1);
    expect(runResult.verificationQuestions).not.toBeNull();
    expect(runResult.item.auditLog.some((entry) => entry.actor === "gemini-agent")).toBe(true);

    const match = runResult.matches[0]!;
    const qId = runResult.verificationQuestions![0]!.id;

    // Submit correct answer -> verified -> notified
    const verified = await submitVerificationAndAdvance(
      match.id,
      [{ questionId: qId, answer: "Silver TI-84 calculator and green CS101 notebook" }],
      repo,
      mockGemini,
    );
    expect(verified.outcome).toBe("verified");
    expect(verified.match.status).toBe("notified");

    // Arrange recovery -> recovery_arranged
    const arranged = await arrangeMatchRecovery(
      match.id,
      { handoverPoint: "Main Library Security Desk" },
      repo,
    );
    expect(arranged.match.status).toBe("recovery_arranged");
    expect(arranged.recovery.pickupCode).toMatch(/^LFD-/);

    // Wrong pickup code fails
    await expect(closeMatchRecovery(match.id, "LFD-0000-0000", repo)).rejects.toThrow(
      /invalid one-time pickup code/i,
    );

    // Correct pickup code closes case
    const closed = await closeMatchRecovery(match.id, arranged.recovery.pickupCode, repo);
    expect(closed.match.status).toBe("closed");
    const finalLost = await repo.getItemById(lost.id);
    expect(finalLost?.status).toBe("closed");
    expect(finalLost?.auditLog.map((e) => e.toStatus)).toEqual([
      "reported",
      "analysed",
      "matched",
      "verifying",
      "verified",
      "notified",
      "recovery_arranged",
      "closed",
    ]);
  });

  it("runs fallback rule-based workflow when Gemini is unavailable and supports manual review escalation", async () => {
    const repo = new MemoryRepository({ withSeed: true });
    const lost = createReportedLostBackpack("lost-fallback-1");
    await repo.createItem(lost);

    const runResult = await runDetectiveWorkflowForNewReport(lost.id, repo, null);
    expect(runResult.item.status).toBe("verifying");
    expect(runResult.item.analysisSource).toBe("fallback");
    expect(runResult.matches.length).toBeGreaterThanOrEqual(1);

    const match = runResult.matches[0]!;
    const session = await repo.getVerificationByMatchId(match.id);
    expect(session).not.toBeNull();

    // Force manual review via partial answer on final attempt
    await repo.saveVerification({ ...session!, attempts: 2 });
    const partialSubmissions = session!.questions.map((q, idx) => ({
      questionId: q.id,
      answer: idx === 0 ? "calculator" : "notebook",
    }));
    const escalated = await submitVerificationAndAdvance(match.id, partialSubmissions, repo, null);
    expect(escalated.outcome).toBe("manual_review");
    expect(escalated.match.status).toBe("manual_review");

    // Cannot arrange recovery while in manual_review
    await expect(arrangeMatchRecovery(match.id, {}, repo)).rejects.toThrow(/verified/i);

    // Reviewer approves manual review
    const resolved = await resolveManualReview(match.id, "verified", repo);
    expect(resolved.status).toBe("notified");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getItemById } from "@/app/api/items/[id]/route";
import { GET as getWorkspace } from "@/app/api/items/[id]/workspace/route";
import { POST as createItem } from "@/app/api/items/route";
import { GET as listMatches } from "@/app/api/matches/route";
import { GET as getMatchById } from "@/app/api/matches/[id]/route";
import { POST as recoverMatch } from "@/app/api/matches/[id]/recover/route";
import { POST as verifyMatch } from "@/app/api/matches/[id]/verify/route";
import { createAccessToken } from "@/lib/auth-token";
import { resetRateLimiterForTests } from "@/lib/rate-limit";
import { generateItemEmbedding } from "@/services/embedding-service";
import { pickNextToolWithGemini } from "@/agent/tool-selector";
import { resetRepositoryForTests } from "@/storage";
import { MemoryRepository } from "@/storage/memory-repository";
import { setGeminiClientForTests, type GeminiClientLike } from "@/services/gemini-client";

describe("Stage 8: Backend Failure Paths, Workspace Masking & Gemini Fallbacks", () => {
  beforeEach(() => {
    resetRepositoryForTests(new MemoryRepository({ withSeed: false }));
    resetRateLimiterForTests();
    setGeminiClientForTests(null);
  });

  it("handles 404 lookups and masks internal errors on GET routes", async () => {
    const resItem404 = await getItemById(new Request("http://localhost/api/items/none"), {
      params: Promise.resolve({ id: "none" }),
    });
    expect(resItem404.status).toBe(404);

    const tokenForMissing = createAccessToken({ itemId: "missing-id", role: "reporter" });
    const resWs404 = await getWorkspace(
      new Request("http://localhost/api/items/missing-id/workspace", {
        headers: { "x-access-token": tokenForMissing },
      }),
      { params: Promise.resolve({ id: "missing-id" }) },
    );
    expect(resWs404.status).toBe(404);

    const brokenRepo = {
      listMatches: async () => {
        throw new Error("Sensitive internal DB failure path");
      },
    };
    resetRepositoryForTests(brokenRepo as never);
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const resErr = await listMatches(new Request("http://localhost/api/matches"));
    expect(resErr.status).toBe(500);
    const errBody = (await resErr.json()) as { error: string };
    expect(errBody.error).toBe("Internal server error.");
    errSpy.mockRestore();
  });

  it("masks found-holder pickup code in workspace until recovery is closed and returns 409 on replay", async () => {
    const foundRes = await createItem(
      new Request("http://localhost/api/items", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: "found",
          title: "Silver MacBook Charger",
          description: "Found white Apple USB-C power adapter in CSA Hall.",
          occurredAt: "2026-12-10T09:00:00.000Z",
          location: { name: "CSA Quad, Bengaluru", lat: 13.0235, lng: 77.5648 },
          contactInfo: "finder@iisc-campus.example.in",
          privateNote: "Has yellow electrical tape wrapped on cable",
        }),
      }),
    );
    const foundData = (await foundRes.json()) as { item: { id: string }; accessToken: string };

    const lostRes = await createItem(
      new Request("http://localhost/api/items", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: "lost",
          title: "Silver MacBook Charger",
          description: "Lost white Apple USB-C power adapter near CSA Hall.",
          occurredAt: "2026-12-10T09:15:00.000Z",
          location: { name: "CSA Quad, Bengaluru", lat: 13.0235, lng: 77.5648 },
          contactInfo: "owner@iisc-campus.example.in",
          privateNote: "Yellow electrical tape",
        }),
      }),
    );
    const lostData = (await lostRes.json()) as {
      item: { id: string };
      accessToken: string;
      matches: Array<{ id: string }>;
    };
    const matchId = lostData.matches[0]!.id;

    // Fetch match questions
    const matchGet = await getMatchById(
      new Request(`http://localhost/api/matches/${matchId}`, {
        headers: { "x-access-token": lostData.accessToken },
      }),
      { params: Promise.resolve({ id: matchId }) },
    );
    const matchJson = (await matchGet.json()) as {
      verification: { questions: Array<{ id: string }> };
    };

    // Verify ownership
    await verifyMatch(
      new Request(`http://localhost/api/matches/${matchId}/verify`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-access-token": lostData.accessToken },
        body: JSON.stringify({
          answers: matchJson.verification.questions.map((q) => ({
            questionId: q.id,
            answer: "Yellow electrical tape wrapped on cable",
          })),
        }),
      }),
      { params: Promise.resolve({ id: matchId }) },
    );

    // Arrange recovery
    const arrangeRes = await recoverMatch(
      new Request(`http://localhost/api/matches/${matchId}/recover`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-access-token": lostData.accessToken },
        body: JSON.stringify({ action: "arrange", handoverPoint: "IISc Main Gate" }),
      }),
      { params: Promise.resolve({ id: matchId }) },
    );
    const arrangeJson = (await arrangeRes.json()) as { recovery: { pickupCode: string } };

    // Found holder workspace masks pickup code before closure
    const foundWsBefore = await getWorkspace(
      new Request(`http://localhost/api/items/${foundData.item.id}/workspace`, {
        headers: { "x-access-token": foundData.accessToken },
      }),
      { params: Promise.resolve({ id: foundData.item.id }) },
    );
    const foundBeforeJson = (await foundWsBefore.json()) as {
      matches: Array<{ recovery: { pickupCode: string } }>;
    };
    expect(foundBeforeJson.matches[0]?.recovery.pickupCode).toBe("****-****");

    // Close recovery cleanly
    const closeRes = await recoverMatch(
      new Request(`http://localhost/api/matches/${matchId}/recover`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-access-token": foundData.accessToken },
        body: JSON.stringify({ action: "close", pickupCode: arrangeJson.recovery.pickupCode }),
      }),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(closeRes.status).toBe(200);

    // Replay returns 409
    const replayRes = await recoverMatch(
      new Request(`http://localhost/api/matches/${matchId}/recover`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-access-token": foundData.accessToken },
        body: JSON.stringify({ action: "close", pickupCode: arrangeJson.recovery.pickupCode }),
      }),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(replayRes.status).toBe(409);
  });

  it("handles Gemini client exceptions cleanly in embedding and tool selector", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const repo = new MemoryRepository({ withSeed: false });
    const failingClient: GeminiClientLike = {
      interactions: {
        create: async () => {
          throw new Error("Simulated Gemini API failure");
        },
      },
      models: {
        embedContent: async () => {
          throw new Error("Simulated Embedding outage");
        },
      },
    };

    const emb = await generateItemEmbedding(
      { title: "Keys", description: "Brass apartment keys" },
      repo,
      failingClient,
    );
    expect(emb).toBeNull();

    const emptyToolClient: GeminiClientLike = {
      interactions: {
        create: vi.fn(async () => ({
          id: "int-mock-1",
          status: "completed",
          steps: [
            {
              id: "step-call-1",
              type: "function_call",
              name: "disallowed_tool",
              arguments: {},
            },
          ],
        })) as unknown as GeminiClientLike["interactions"]["create"],
      },
      models: {
        embedContent: async () => ({ embeddings: [] }),
      },
    };
    const [seed] = await new MemoryRepository({ withSeed: true }).listItems();
    expect(await pickNextToolWithGemini(seed!, ["find_matches"], "ctx", failingClient)).toBeNull();
    expect(
      await pickNextToolWithGemini(seed!, ["find_matches"], "ctx", emptyToolClient),
    ).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
  });
});

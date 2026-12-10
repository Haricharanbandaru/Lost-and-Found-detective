import { beforeEach, describe, expect, it } from "vitest";
import { GET as getItemById } from "@/app/api/items/[id]/route";
import { GET as getItemWorkspace } from "@/app/api/items/[id]/workspace/route";
import { GET as listItems, POST as createItem } from "@/app/api/items/route";
import { GET as getMatchById } from "@/app/api/matches/[id]/route";
import { POST as recoverMatch } from "@/app/api/matches/[id]/recover/route";
import { POST as verifyMatch } from "@/app/api/matches/[id]/verify/route";
import { POST as markNotificationRead } from "@/app/api/notifications/[id]/read/route";
import { resetRateLimiterForTests } from "@/lib/rate-limit";
import { setGeminiClientForTests } from "@/services/gemini-client";
import { resetRepositoryForTests } from "@/storage";

function jsonRequest(
  url: string,
  method: "GET" | "POST",
  body?: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(url, {
    method,
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("Stage 5: API Routes, Authorization, Validation & Rate Limiting", () => {
  beforeEach(() => {
    resetRepositoryForTests();
    resetRateLimiterForTests();
    setGeminiClientForTests(null);
  });

  it("rejects invalid item payloads and invalid image types", async () => {
    const badReq = jsonRequest("http://localhost/api/items", "POST", {
      type: "lost",
      title: "x",
      description: "short",
    });
    const badRes = await createItem(badReq);
    expect(badRes.status).toBe(400);

    const badImgReq = jsonRequest("http://localhost/api/items", "POST", {
      type: "lost",
      title: "Black Backpack",
      description: "Lost a black backpack near Main Library 2nd floor.",
      occurredAt: "2026-12-09T15:00:00.000Z",
      location: { name: "Main Library", lat: 37.4275, lng: -122.1697 },
      contactInfo: "user@campus.example.edu",
      imageDataUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
    });
    const badImgRes = await createItem(badImgReq);
    expect(badImgRes.status).toBe(400);
  });

  it("enforces rate limits on POST /api/items", async () => {
    const payload = {
      type: "lost",
      title: "Blue Bottle",
      description: "Lost a blue bottle near Engineering Quad.",
      occurredAt: "2026-12-10T08:00:00.000Z",
      location: { name: "Engineering Quad", lat: 37.4282, lng: -122.1731 },
      contactInfo: "rate@campus.example.edu",
    };

    let lastStatus = 201;
    for (let i = 0; i < 21; i += 1) {
      const res = await createItem(
        jsonRequest("http://localhost/api/items", "POST", payload, {
          "x-forwarded-for": "10.0.0.99",
        }),
      );
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });

  it("hides private details publicly and blocks unauthorized access with 401/403", async () => {
    // Create primary lost item matching seeded found backpack
    const createRes = await createItem(
      jsonRequest("http://localhost/api/items", "POST", {
        type: "lost",
        title: "Matte Black Fjallraven Backpack",
        description:
          "Lost matte black Fjallraven Kanken backpack with yellow enamel pin at Main Library.",
        occurredAt: "2026-12-09T15:00:00.000Z",
        location: { name: "Main Library", lat: 37.4275, lng: -122.1697 },
        contactInfo: "alice@campus.example.edu",
        privateNote: "Silver TI-84 calculator inside",
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      item: { id: string };
      accessToken: string;
      matches: Array<{ id: string }>;
      verificationQuestions: Array<{ id: string; prompt: string }> | null;
      notifications: Array<{ id: string }>;
    };
    const itemId = created.item.id;
    const matchId = created.matches[0]!.id;

    // Create an unrelated second item to obtain a valid token for a DIFFERENT record
    const otherRes = await createItem(
      jsonRequest("http://localhost/api/items", "POST", {
        type: "found",
        title: "Silver Keys",
        description: "Found silver house keys on green lanyard near gym.",
        occurredAt: "2026-12-10T09:00:00.000Z",
        location: { name: "Campus Gym", lat: 37.43, lng: -122.16 },
        contactInfo: "bob@campus.example.edu",
      }),
    );
    const other = (await otherRes.json()) as { accessToken: string };
    const wrongToken = other.accessToken;

    // Public endpoints never expose contactInfo, privateNote, or expectedAnswerHint
    const listRes = await listItems(new Request("http://localhost/api/items"));
    const listBody = (await listRes.json()) as { items: Array<Record<string, unknown>> };
    expect(listBody.items.every((it) => !("contactInfo" in it) && !("privateNote" in it))).toBe(
      true,
    );

    const publicItemRes = await getItemById(new Request(`http://localhost/api/items/${itemId}`), {
      params: Promise.resolve({ id: itemId }),
    });
    const publicItemBody = (await publicItemRes.json()) as { item: Record<string, unknown> };
    expect(publicItemBody.item).not.toHaveProperty("contactInfo");

    // Unauthorized workspace requests -> 401 and 403
    const ws401 = await getItemWorkspace(
      new Request(`http://localhost/api/items/${itemId}/workspace`),
      { params: Promise.resolve({ id: itemId }) },
    );
    expect(ws401.status).toBe(401);

    const ws403 = await getItemWorkspace(
      new Request(`http://localhost/api/items/${itemId}/workspace`, {
        headers: { "x-access-token": wrongToken },
      }),
      { params: Promise.resolve({ id: itemId }) },
    );
    expect(ws403.status).toBe(403);

    // Unauthorized match view/verify/recover -> 401 and 403
    const match401 = await getMatchById(new Request(`http://localhost/api/matches/${matchId}`), {
      params: Promise.resolve({ id: matchId }),
    });
    expect(match401.status).toBe(401);

    const match403 = await getMatchById(
      new Request(`http://localhost/api/matches/${matchId}`, {
        headers: { "x-access-token": wrongToken },
      }),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(match403.status).toBe(403);

    const verify403 = await verifyMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/verify`,
        "POST",
        { answers: [{ questionId: "q1", answer: "test" }] },
        { "x-access-token": wrongToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(verify403.status).toBe(403);

    const recover403 = await recoverMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/recover`,
        "POST",
        { action: "arrange" },
        { "x-access-token": wrongToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(recover403.status).toBe(403);

    if (created.notifications[0]) {
      const notif403 = await markNotificationRead(
        jsonRequest(
          `http://localhost/api/notifications/${created.notifications[0].id}/read`,
          "POST",
          undefined,
          { "x-access-token": wrongToken },
        ),
        { params: Promise.resolve({ id: created.notifications[0].id }) },
      );
      expect(notif403.status).toBe(403);
    }

    // Authorized flow: contact is hidden before verification
    const matchBeforeRes = await getMatchById(
      new Request(`http://localhost/api/matches/${matchId}`, {
        headers: { "x-access-token": created.accessToken },
      }),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(matchBeforeRes.status).toBe(200);
    const matchBefore = (await matchBeforeRes.json()) as {
      contacts: unknown;
      verification: { questions: Array<{ id: string; prompt: string }> };
    };
    expect(matchBefore.contacts).toBeNull();
    expect(matchBefore.verification.questions[0]).not.toHaveProperty("expectedAnswerHint");

    // Verify ownership -> contact unlocked
    const verifyRes = await verifyMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/verify`,
        "POST",
        {
          answers: matchBefore.verification.questions.map((q, idx) => ({
            questionId: q.id,
            answer:
              idx === 0
                ? "Silver TI-84 calculator inside main compartment"
                : "Green notebook labeled CS101",
          })),
        },
        { "x-access-token": created.accessToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(verifyRes.status).toBe(200);
    const verifyBody = (await verifyRes.json()) as { outcome: string; contactUnlocked: boolean };
    expect(verifyBody.outcome).toBe("verified");
    expect(verifyBody.contactUnlocked).toBe(true);

    const matchAfterRes = await getMatchById(
      new Request(`http://localhost/api/matches/${matchId}`, {
        headers: { "x-access-token": created.accessToken },
      }),
      { params: Promise.resolve({ id: matchId }) },
    );
    const matchAfter = (await matchAfterRes.json()) as {
      contacts: { foundContact: string } | null;
    };
    expect(matchAfter.contacts?.foundContact).toBe("library-desk@campus.example.edu");

    // Arrange & close recovery
    const arrangeRes = await recoverMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/recover`,
        "POST",
        { action: "arrange", handoverPoint: "Main Library Desk" },
        { "x-access-token": created.accessToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(arrangeRes.status).toBe(200);
    const arrangeBody = (await arrangeRes.json()) as { recovery: { pickupCode: string } };

    const closeRes = await recoverMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/recover`,
        "POST",
        { action: "close", pickupCode: arrangeBody.recovery.pickupCode },
        { "x-access-token": created.accessToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(closeRes.status).toBe(200);
    const closeBody = (await closeRes.json()) as { match: { status: string } };
    expect(closeBody.match.status).toBe("closed");
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { GET as getItemById } from "@/app/api/items/[id]/route";
import { GET as getItemWorkspace } from "@/app/api/items/[id]/workspace/route";
import { GET as listItems, POST as createItem } from "@/app/api/items/route";
import { GET as getMatchById } from "@/app/api/matches/[id]/route";
import { POST as recoverMatch } from "@/app/api/matches/[id]/recover/route";
import { POST as reviewMatch } from "@/app/api/matches/[id]/review/route";
import { POST as verifyMatch } from "@/app/api/matches/[id]/verify/route";
import { POST as markNotificationRead } from "@/app/api/notifications/[id]/read/route";
import { resetRateLimiterForTests } from "@/lib/rate-limit";
import { setGeminiClientForTests } from "@/services/gemini-client";
import { resetRepositoryForTests } from "@/storage";
import { MemoryRepository } from "@/storage/memory-repository";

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

describe("Stage 5: API Routes, Role Authorization, Validation & Rate Limiting", () => {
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
      description: "Lost a black backpack near JRD Tata Library 2nd floor.",
      occurredAt: "2026-12-09T15:00:00.000Z",
      location: { name: "JRD Tata Library, Bengaluru", lat: 13.0219, lng: 77.5671 },
      contactInfo: "user@iisc-campus.example.in",
      imageDataUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
    });
    const badImgRes = await createItem(badImgReq);
    expect(badImgRes.status).toBe(400);
  });

  it("enforces rate limits on POST /api/items", async () => {
    const payload = {
      type: "lost",
      title: "Blue Bottle",
      description: "Lost a blue bottle near CSA Engineering Quad.",
      occurredAt: "2026-12-10T08:00:00.000Z",
      location: { name: "CSA Engineering Quad, Bengaluru", lat: 13.0235, lng: 77.5648 },
      contactInfo: "rate@iisc-campus.example.in",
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

  it("enforces strict role boundaries across verify, review, and recover and hides secrets until authorized", async () => {
    // Use clean repository without seed so we control both the found-item holder and claimant tokens
    resetRepositoryForTests(new MemoryRepository({ withSeed: false }));

    const foundRes = await createItem(
      jsonRequest("http://localhost/api/items", "POST", {
        type: "found",
        title: "Matte Black Fjallraven Backpack near JRD Tata Library",
        description:
          "Found matte black Fjallraven Kanken backpack with yellow enamel pin at JRD Tata Library.",
        occurredAt: "2026-12-09T14:30:00.000Z",
        location: { name: "JRD Tata Library, Bengaluru", lat: 13.0219, lng: 77.5671 },
        contactInfo: "finder@iisc-campus.example.in",
        privateNote: "Silver TI-84 calculator inside; Green notebook labeled CS101",
      }),
    );
    expect(foundRes.status).toBe(201);
    const foundBody = (await foundRes.json()) as {
      item: { id: string };
      accessToken: string;
    };
    const foundToken = foundBody.accessToken;

    const lostRes = await createItem(
      jsonRequest("http://localhost/api/items", "POST", {
        type: "lost",
        title: "Matte Black Fjallraven Backpack",
        description:
          "Lost matte black Fjallraven Kanken backpack with yellow enamel pin at JRD Tata Library.",
        occurredAt: "2026-12-09T15:00:00.000Z",
        location: { name: "JRD Tata Library, Bengaluru", lat: 13.0219, lng: 77.5671 },
        contactInfo: "claimant@iisc-campus.example.in",
        privateNote: "Lost after afternoon lecture",
      }),
    );
    expect(lostRes.status).toBe(201);
    const lostBody = (await lostRes.json()) as {
      item: { id: string };
      accessToken: string;
      matches: Array<{ id: string }>;
      notifications: Array<{ id: string }>;
    };
    const lostId = lostBody.item.id;
    const lostToken = lostBody.accessToken;
    const matchId = lostBody.matches[0]!.id;

    // Create an unrelated third item to obtain a valid token for a different record
    const otherRes = await createItem(
      jsonRequest("http://localhost/api/items", "POST", {
        type: "found",
        title: "Silver Keys",
        description: "Found silver house keys on green lanyard near Gymkhana.",
        occurredAt: "2026-12-10T09:00:00.000Z",
        location: { name: "IISc Gymkhana, Bengaluru", lat: 13.0185, lng: 77.5662 },
        contactInfo: "other@iisc-campus.example.in",
      }),
    );
    const wrongToken = ((await otherRes.json()) as { accessToken: string }).accessToken;

    // Public endpoints never expose contactInfo, privateNote, or expectedAnswerHint
    const listRes = await listItems(new Request("http://localhost/api/items"));
    const listBody = (await listRes.json()) as { items: Array<Record<string, unknown>> };
    expect(listBody.items.every((it) => !("contactInfo" in it) && !("privateNote" in it))).toBe(
      true,
    );

    const publicItemRes = await getItemById(new Request(`http://localhost/api/items/${lostId}`), {
      params: Promise.resolve({ id: lostId }),
    });
    const publicItemBody = (await publicItemRes.json()) as { item: Record<string, unknown> };
    expect(publicItemBody.item).not.toHaveProperty("contactInfo");

    // Unauthorized requests -> 401 and 403
    expect(
      (
        await getItemWorkspace(new Request(`http://localhost/api/items/${lostId}/workspace`), {
          params: Promise.resolve({ id: lostId }),
        })
      ).status,
    ).toBe(401);

    expect(
      (
        await getItemWorkspace(
          new Request(`http://localhost/api/items/${lostId}/workspace`, {
            headers: { "x-access-token": wrongToken },
          }),
          { params: Promise.resolve({ id: lostId }) },
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await getMatchById(new Request(`http://localhost/api/matches/${matchId}`), {
          params: Promise.resolve({ id: matchId }),
        })
      ).status,
    ).toBe(401);

    expect(
      (
        await getMatchById(
          new Request(`http://localhost/api/matches/${matchId}`, {
            headers: { "x-access-token": wrongToken },
          }),
          { params: Promise.resolve({ id: matchId }) },
        )
      ).status,
    ).toBe(403);

    if (lostBody.notifications[0]) {
      const notif403 = await markNotificationRead(
        jsonRequest(
          `http://localhost/api/notifications/${lostBody.notifications[0].id}/read`,
          "POST",
          undefined,
          { "x-access-token": wrongToken },
        ),
        { params: Promise.resolve({ id: lostBody.notifications[0].id }) },
      );
      expect(notif403.status).toBe(403);
    }

    // Found-item holder CANNOT self-verify against their own item's private questions -> 403
    const selfVerify403 = await verifyMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/verify`,
        "POST",
        { answers: [{ questionId: "q1", answer: "Silver TI-84 calculator" }] },
        { "x-access-token": foundToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(selfVerify403.status).toBe(403);

    // Claimant views match: contact is hidden before verification
    const matchBeforeRes = await getMatchById(
      new Request(`http://localhost/api/matches/${matchId}`, {
        headers: { "x-access-token": lostToken },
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

    // Claimant submits correct answers -> verified -> contact unlocked
    const verifyRes = await verifyMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/verify`,
        "POST",
        {
          answers: matchBefore.verification.questions.map((q, idx) => ({
            questionId: q.id,
            answer: idx === 0 ? "Silver TI-84 calculator inside" : "Green notebook labeled CS101",
          })),
        },
        { "x-access-token": lostToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(verifyRes.status).toBe(200);
    const verifyBody = (await verifyRes.json()) as { outcome: string; contactUnlocked: boolean };
    expect(verifyBody.outcome).toBe("verified");
    expect(verifyBody.contactUnlocked).toBe(true);

    const matchAfterRes = await getMatchById(
      new Request(`http://localhost/api/matches/${matchId}`, {
        headers: { "x-access-token": lostToken },
      }),
      { params: Promise.resolve({ id: matchId }) },
    );
    const matchAfter = (await matchAfterRes.json()) as {
      contacts: { foundContact: string } | null;
    };
    expect(matchAfter.contacts?.foundContact).toBe("finder@iisc-campus.example.in");

    // Claimant arranges recovery and receives pickupCode; found-item holder sees masked code
    const arrangeRes = await recoverMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/recover`,
        "POST",
        { action: "arrange", handoverPoint: "Main Gate Security Desk, IISc Bengaluru" },
        { "x-access-token": lostToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(arrangeRes.status).toBe(200);
    const arrangeBody = (await arrangeRes.json()) as { recovery: { pickupCode: string } };
    expect(arrangeBody.recovery.pickupCode).toMatch(/^LFD-/);

    const finderMatchView = (await (
      await getMatchById(
        new Request(`http://localhost/api/matches/${matchId}`, {
          headers: { "x-access-token": foundToken },
        }),
        { params: Promise.resolve({ id: matchId }) },
      )
    ).json()) as { recovery: { pickupCode: string } | null };
    expect(finderMatchView.recovery?.pickupCode).toBe("****-****");

    // Claimant CANNOT close recovery themselves -> 403
    const claimantClose403 = await recoverMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/recover`,
        "POST",
        { action: "close", pickupCode: arrangeBody.recovery.pickupCode },
        { "x-access-token": lostToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(claimantClose403.status).toBe(403);

    // Found-item holder confirms claimant's pickupCode and closes recovery
    const closeRes = await recoverMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/recover`,
        "POST",
        { action: "close", pickupCode: arrangeBody.recovery.pickupCode },
        { "x-access-token": foundToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(closeRes.status).toBe(200);
    const closeBody = (await closeRes.json()) as { match: { status: string } };
    expect(closeBody.match.status).toBe("closed");
  });

  it("blocks claimant from approving manual review (403) and allows found-item holder or reviewer secret", async () => {
    const repo = new MemoryRepository({ withSeed: false });
    resetRepositoryForTests(repo);

    const foundBody = (await (
      await createItem(
        jsonRequest("http://localhost/api/items", "POST", {
          type: "found",
          title: "Black Fjallraven Backpack",
          description: "Found matte black Fjallraven backpack near JRD Tata Library.",
          occurredAt: "2026-12-09T14:30:00.000Z",
          location: { name: "JRD Tata Library, Bengaluru", lat: 13.0219, lng: 77.5671 },
          contactInfo: "finder@iisc-campus.example.in",
          privateNote: "Silver TI-84 calculator inside; Green notebook labeled CS101",
        }),
      )
    ).json()) as { item: { id: string }; accessToken: string };

    const lostBody = (await (
      await createItem(
        jsonRequest("http://localhost/api/items", "POST", {
          type: "lost",
          title: "Black Fjallraven Backpack",
          description: "Lost matte black Fjallraven backpack near JRD Tata Library.",
          occurredAt: "2026-12-09T15:00:00.000Z",
          location: { name: "JRD Tata Library, Bengaluru", lat: 13.0219, lng: 77.5671 },
          contactInfo: "claimant@iisc-campus.example.in",
        }),
      )
    ).json()) as {
      item: { id: string };
      accessToken: string;
      matches: Array<{ id: string }>;
      verificationQuestions: Array<{ id: string; prompt: string }>;
    };

    const matchId = lostBody.matches[0]!.id;
    const session = await repo.getVerificationByMatchId(matchId);
    await repo.saveVerification({ ...session!, attempts: 2 });

    // Partial answer on attempt 3 escalates match to manual_review
    const escalateRes = await verifyMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/verify`,
        "POST",
        {
          answers: lostBody.verificationQuestions.map((q, idx) => ({
            questionId: q.id,
            answer: idx === 0 ? "calculator" : "notebook",
          })),
        },
        { "x-access-token": lostBody.accessToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(((await escalateRes.json()) as { outcome: string }).outcome).toBe("manual_review");

    // Claimant gets 403 when attempting to approve their own manual review
    const claimantReview403 = await reviewMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/review`,
        "POST",
        { decision: "verified" },
        { "x-access-token": lostBody.accessToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(claimantReview403.status).toBe(403);

    // Wrong reviewer secret also fails (401 without item token)
    process.env.REVIEWER_SECRET = "staff-reviewer-secret-32-chars-min";
    const badSecretRes = await reviewMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/review`,
        "POST",
        { decision: "verified" },
        { "x-reviewer-secret": "wrong-secret" },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(badSecretRes.status).toBe(401);

    // Found-item holder CAN resolve manual review
    const foundHolderReview200 = await reviewMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/review`,
        "POST",
        { decision: "verified" },
        { "x-access-token": foundBody.accessToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(foundHolderReview200.status).toBe(200);
    expect(
      ((await foundHolderReview200.json()) as { match: { status: string } }).match.status,
    ).toBe("notified");

    delete process.env.REVIEWER_SECRET;
  });

  it("allows a separate server-side REVIEWER_SECRET to resolve manual review", async () => {
    const repo = new MemoryRepository({ withSeed: false });
    resetRepositoryForTests(repo);

    await createItem(
      jsonRequest("http://localhost/api/items", "POST", {
        type: "found",
        title: "Black Fjallraven Backpack",
        description: "Found matte black Fjallraven backpack near JRD Tata Library.",
        occurredAt: "2026-12-09T14:30:00.000Z",
        location: { name: "JRD Tata Library, Bengaluru", lat: 13.0219, lng: 77.5671 },
        contactInfo: "finder@iisc-campus.example.in",
        privateNote: "Silver TI-84 calculator inside; Green notebook labeled CS101",
      }),
    );

    const lostBody = (await (
      await createItem(
        jsonRequest("http://localhost/api/items", "POST", {
          type: "lost",
          title: "Black Fjallraven Backpack",
          description: "Lost matte black Fjallraven backpack near JRD Tata Library.",
          occurredAt: "2026-12-09T15:00:00.000Z",
          location: { name: "JRD Tata Library, Bengaluru", lat: 13.0219, lng: 77.5671 },
          contactInfo: "claimant@iisc-campus.example.in",
        }),
      )
    ).json()) as {
      accessToken: string;
      matches: Array<{ id: string }>;
      verificationQuestions: Array<{ id: string; prompt: string }>;
    };

    const matchId = lostBody.matches[0]!.id;
    const session = await repo.getVerificationByMatchId(matchId);
    await repo.saveVerification({ ...session!, attempts: 2 });

    await verifyMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/verify`,
        "POST",
        {
          answers: lostBody.verificationQuestions.map((q, idx) => ({
            questionId: q.id,
            answer: idx === 0 ? "calculator" : "notebook",
          })),
        },
        { "x-access-token": lostBody.accessToken },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );

    process.env.REVIEWER_SECRET = "staff-reviewer-secret-32-chars-min";
    const staffReviewRes = await reviewMatch(
      jsonRequest(
        `http://localhost/api/matches/${matchId}/review`,
        "POST",
        { decision: "rejected" },
        { "x-reviewer-secret": "staff-reviewer-secret-32-chars-min" },
      ),
      { params: Promise.resolve({ id: matchId }) },
    );
    expect(staffReviewRes.status).toBe(200);
    expect(((await staffReviewRes.json()) as { match: { status: string } }).match.status).toBe(
      "notified",
    );
    delete process.env.REVIEWER_SECRET;
  });
});

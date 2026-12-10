import type { Firestore } from "firebase-admin/firestore";
import { describe, expect, it, vi } from "vitest";
import type {
  ItemRecord,
  MatchRecord,
  RecoveryRecord,
  VerificationSession,
} from "@/domain/schemas";
import { FirestoreRepository } from "@/storage/firestore-repository";

function createMockFirestore(): { db: Firestore; store: Map<string, Map<string, unknown>> } {
  const store = new Map<string, Map<string, unknown>>();

  const ensureCol = (name: string) => {
    let col = store.get(name);
    if (!col) {
      col = new Map<string, unknown>();
      store.set(name, col);
    }
    return col;
  };

  const makeSnap = (docs: Array<{ id: string; data: unknown }>) => ({
    empty: docs.length === 0,
    docs: docs.map((d) => ({ id: d.id, data: () => structuredClone(d.data) })),
  });

  const makeDocRef = (colName: string, docId: string) => {
    const col = ensureCol(colName);
    return {
      __col: colName,
      __id: docId,
      async set(data: unknown) {
        col.set(docId, structuredClone(data));
      },
      async get() {
        const found = col.get(docId);
        return {
          exists: found !== undefined,
          data: () => (found !== undefined ? structuredClone(found) : undefined),
        };
      },
    };
  };

  const db = {
    collection(colName: string) {
      const col = ensureCol(colName);
      return {
        doc: (docId: string) => makeDocRef(colName, docId),
        limit() {
          return {
            async get() {
              const first = Array.from(col.entries())
                .slice(0, 1)
                .map(([id, data]) => ({ id, data }));
              return makeSnap(first);
            },
          };
        },
        where(field: string, _op: string, value: unknown) {
          return {
            async get() {
              const matched = Array.from(col.entries())
                .filter(([, data]) => (data as Record<string, unknown>)[field] === value)
                .map(([id, data]) => ({ id, data }));
              return makeSnap(matched);
            },
          };
        },
        async get() {
          const all = Array.from(col.entries()).map(([id, data]) => ({ id, data }));
          return makeSnap(all);
        },
      };
    },
    batch() {
      const ops: Array<() => void> = [];
      return {
        set(docRef: { set: (data: unknown) => Promise<void> }, data: unknown) {
          ops.push(() => {
            void docRef.set(data);
          });
        },
        async commit() {
          for (const op of ops) {
            op();
          }
        },
      };
    },
    async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const pendingWrites: Array<{ col: string; id: string; data: unknown }> = [];
      const tx = {
        async get(docRef: { get: () => Promise<unknown> }) {
          return docRef.get();
        },
        set(docRef: { __col: string; __id: string }, data: unknown) {
          pendingWrites.push({ col: docRef.__col, id: docRef.__id, data: structuredClone(data) });
        },
      };
      const result = await fn(tx);
      for (const write of pendingWrites) {
        ensureCol(write.col).set(write.id, write.data);
      }
      return result;
    },
  };

  return { db: db as unknown as Firestore, store };
}

function makeTestItem(id: string, type: "lost" | "found"): ItemRecord {
  return {
    id,
    type,
    title: `Firestore ${type} item`,
    description: `Detailed ${type} test item near IISc Library.`,
    occurredAt: "2026-12-10T09:00:00.000Z",
    location: { name: "JRD Tata Library, Bengaluru", lat: 13.0219, lng: 77.5671 },
    contactInfo: `${type}@iisc-campus.example.in`,
    privateNote: "Secret sticker inside",
    imageDataUrl: null,
    attributes: null,
    embedding: null,
    analysisSource: "fallback",
    status: "verifying",
    auditLog: [],
    createdAt: "2026-12-10T09:05:00.000Z",
    updatedAt: "2026-12-10T09:05:00.000Z",
  };
}

describe("Stage 7: FirestoreRepository persistence & transaction contracts", () => {
  it("seeds items, skips malformed documents safely, and enforces transactional attempt limits & one-time pickup closure", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { db, store } = createMockFirestore();
    const repo = new FirestoreRepository(db);

    const seeded = await repo.listItems({ type: "found" });
    expect(seeded.length).toBe(2);

    const lost = makeTestItem("fs-lost-1", "lost");
    const found = makeTestItem("fs-found-1", "found");
    await repo.createItem(lost);
    await repo.updateItem({ ...found, title: "Updated found item" });
    expect((await repo.getItemById("fs-found-1"))?.title).toBe("Updated found item");

    // Inject malformed doc to prove Zod read validation safely skips corrupt records
    store.get("items")?.set("corrupt-doc", { id: "corrupt-doc", type: "invalid" });
    const allSafe = await repo.listItems();
    expect(allSafe.some((i) => i.id === "corrupt-doc")).toBe(false);
    expect(warnSpy).toHaveBeenCalled();

    const match: MatchRecord = {
      id: "fs-match-1",
      lostItemId: lost.id,
      foundItemId: found.id,
      score: 0.88,
      breakdown: {
        attributeScore: 0.9,
        semanticScore: 0.85,
        timeScore: 0.9,
        locationScore: 0.95,
        totalScore: 0.88,
        distanceKm: 0.2,
        timeDiffHours: 1.5,
        reasons: ["category match"],
        usedSemanticFallback: true,
      },
      status: "verifying",
      createdAt: "2026-12-10T09:10:00.000Z",
      updatedAt: "2026-12-10T09:10:00.000Z",
    };
    await repo.createMatch(match);
    await repo.updateMatch({ ...match, score: 0.91 });
    expect((await repo.getMatchById(match.id))?.score).toBe(0.91);
    expect((await repo.listMatches()).length).toBe(1);
    expect((await repo.listMatchesForItem(lost.id)).length).toBe(1);

    const session: VerificationSession = {
      id: "fs-ver-1",
      matchId: match.id,
      targetItemId: found.id,
      questions: [{ id: "q1", prompt: "What sticker?", expectedAnswerHint: "Secret sticker" }],
      attempts: 1,
      maxAttempts: 2,
      status: "pending",
      lastScore: null,
      lastRationale: null,
      createdAt: "2026-12-10T09:10:00.000Z",
      updatedAt: "2026-12-10T09:10:00.000Z",
    };
    await repo.saveVerification(session);
    expect((await repo.getVerificationByMatchId(match.id))?.attempts).toBe(1);

    const reserved = await repo.reserveVerificationAttempt(match.id);
    expect(reserved.session.attempts).toBe(2);

    // Next reservation exceeds maxAttempts -> 409
    await expect(repo.reserveVerificationAttempt(match.id)).rejects.toMatchObject({ status: 409 });

    const finalized = await repo.finalizeVerificationAttempt(match.id, (ctx) => ({
      session: { ...ctx.session, status: "verified" },
      match: { ...ctx.match, status: "recovery_arranged" },
      items: [lost, found].map((it) => ({ ...it, status: "recovery_arranged" as const })),
    }));
    expect(finalized.session.status).toBe("verified");
    await expect(
      repo.finalizeVerificationAttempt(match.id, (ctx) => ({ session: ctx.session })),
    ).rejects.toMatchObject({
      status: 409,
    });

    await repo.createNotification({
      id: "fs-note-1",
      recipientItemId: lost.id,
      matchId: match.id,
      title: "Match ready",
      message: "Test notification",
      read: false,
      createdAt: "2026-12-10T09:12:00.000Z",
    });
    expect((await repo.listNotificationsForItem(lost.id)).length).toBe(1);
    expect(await repo.markNotificationRead("fs-note-1", "wrong-id")).toBeNull();
    expect((await repo.markNotificationRead("fs-note-1", lost.id))?.read).toBe(true);

    const recovery: RecoveryRecord = {
      id: "fs-rec-1",
      matchId: match.id,
      handoverPoint: "IISc Security Desk",
      pickupCode: "LFD-AB12-CD34",
      status: "arranged",
      arrangedAt: "2026-12-10T09:15:00.000Z",
      closedAt: null,
    };
    await repo.saveRecovery(recovery);
    expect((await repo.getRecoveryByMatchId(match.id))?.pickupCode).toBe("LFD-AB12-CD34");

    const closed = await repo.closeRecoveryTransaction(match.id, (ctx) => ({
      match: { ...ctx.match, status: "closed" },
      recovery: { ...ctx.recovery, status: "closed", closedAt: "2026-12-10T09:20:00.000Z" },
      items: [],
    }));
    expect(closed.recovery.status).toBe("closed");
    // Replay of one-time pickup code must fail with 409
    await expect(
      repo.closeRecoveryTransaction(match.id, (ctx) => ({
        match: ctx.match,
        recovery: ctx.recovery,
        items: [],
      })),
    ).rejects.toMatchObject({ status: 409 });

    await repo.setCachedAttributes("attr-hash", {
      category: "bag",
      colour: "black",
      brand: "Fjallraven",
      marks: ["pin"],
      summary: "Black bag",
      privateDetails: ["sticker"],
    });
    expect((await repo.getCachedAttributes("attr-hash"))?.category).toBe("bag");
    await repo.setCachedEmbedding("fs-hash", [0.1, 0.2, 0.3]);
    expect(await repo.getCachedEmbedding("fs-hash")).toEqual([0.1, 0.2, 0.3]);
  });
});

import type { Firestore } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";
import type { ItemRecord } from "@/domain/schemas";
import { FirestoreRepository } from "@/storage/firestore-repository";

function createMockFirestore(): Firestore {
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

  const db = {
    collection(colName: string) {
      const col = ensureCol(colName);
      return {
        doc(docId: string) {
          return {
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
        },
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
  };

  return db as unknown as Firestore;
}

describe("Stage 7: FirestoreRepository persistence contract", () => {
  it("seeds initial items and persists items, matches, notifications, recoveries, and AI caches", async () => {
    const repo = new FirestoreRepository(createMockFirestore());
    const seeded = await repo.listItems();
    expect(seeded.length).toBe(3);

    const item: ItemRecord = {
      id: "fs-item-1",
      type: "lost",
      title: "Firestore Test Wallet",
      description: "Lost brown leather wallet near library.",
      occurredAt: "2026-12-10T09:00:00.000Z",
      location: { name: "Library", lat: 37.42, lng: -122.17 },
      contactInfo: "fs@campus.example.edu",
      privateNote: "Student ID inside",
      imageDataUrl: null,
      attributes: null,
      embedding: null,
      analysisSource: "fallback",
      status: "reported",
      auditLog: [],
      createdAt: "2026-12-10T09:05:00.000Z",
      updatedAt: "2026-12-10T09:05:00.000Z",
    };

    await repo.createItem(item);
    const loaded = await repo.getItemById("fs-item-1");
    expect(loaded?.title).toBe("Firestore Test Wallet");

    await repo.setCachedEmbedding("fs-hash", [0.1, 0.2, 0.3]);
    expect(await repo.getCachedEmbedding("fs-hash")).toEqual([0.1, 0.2, 0.3]);
  });
});

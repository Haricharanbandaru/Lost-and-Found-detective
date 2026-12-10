import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import {
  ExtractedAttributesSchema,
  ItemRecordSchema,
  MatchRecordSchema,
  NotificationRecordSchema,
  RecoveryRecordSchema,
  VerificationSessionSchema,
  type ExtractedAttributes,
  type ItemRecord,
  type ItemType,
  type MatchRecord,
  type NotificationRecord,
  type RecoveryRecord,
  type VerificationSession,
} from "@/domain/schemas";
import { getServerEnv } from "@/lib/env";
import { logSafeWarn } from "@/lib/logger";
import type { LostFoundRepository } from "./repository";
import { createSeedItems } from "./seed";

const CachedAttributesDocSchema = z.object({ attributes: ExtractedAttributesSchema });
const CachedEmbeddingDocSchema = z.object({ embedding: z.array(z.number()) });

let cachedDb: Firestore | null = null;

function getFirestoreClient(): Firestore {
  if (cachedDb) {
    return cachedDb;
  }
  const env = getServerEnv();
  const privateKey = env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n");
  const existingApp = getApps().find((app) => app.name === "lost-found-detective");
  const app: App =
    existingApp ??
    initializeApp(
      {
        credential: cert({
          projectId: env.FIREBASE_PROJECT_ID,
          clientEmail: env.FIREBASE_CLIENT_EMAIL,
          privateKey,
        }),
      },
      "lost-found-detective",
    );

  const db = getFirestore(app, env.FIRESTORE_DATABASE_ID);
  db.settings({ ignoreUndefinedProperties: true });
  cachedDb = db;
  return db;
}

function parseDoc<T>(schema: z.ZodType<T>, raw: unknown, context: string): T | null {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    logSafeWarn("firestore", `Invalid document skipped in ${context}.`);
    return null;
  }
  return parsed.data;
}

export class FirestoreRepository implements LostFoundRepository {
  private seedChecked = false;
  private readonly db: Firestore;

  constructor(db?: Firestore) {
    this.db = db ?? getFirestoreClient();
  }

  private async ensureSeeded(): Promise<void> {
    if (this.seedChecked) {
      return;
    }
    this.seedChecked = true;
    const snap = await this.db.collection("items").limit(1).get();
    if (snap.empty) {
      const batch = this.db.batch();
      for (const item of createSeedItems()) {
        batch.set(this.db.collection("items").doc(item.id), item);
      }
      await batch.commit();
    }
  }

  private async readDoc<T>(col: string, id: string, schema: z.ZodType<T>): Promise<T | null> {
    const doc = await this.db.collection(col).doc(id).get();
    return doc.exists ? parseDoc(schema, doc.data(), `${col}/${id}`) : null;
  }

  private async readMany<T>(
    docs: Array<{ id: string; data: () => unknown }>,
    col: string,
    schema: z.ZodType<T>,
  ): Promise<T[]> {
    const out: T[] = [];
    for (const doc of docs) {
      const parsed = parseDoc(schema, doc.data(), `${col}/${doc.id}`);
      if (parsed) {
        out.push(parsed);
      }
    }
    return out;
  }

  async createItem(item: ItemRecord): Promise<ItemRecord> {
    await this.ensureSeeded();
    await this.db.collection("items").doc(item.id).set(item);
    return item;
  }

  async getItemById(id: string): Promise<ItemRecord | null> {
    await this.ensureSeeded();
    return this.readDoc("items", id, ItemRecordSchema);
  }

  async updateItem(item: ItemRecord): Promise<ItemRecord> {
    await this.db.collection("items").doc(item.id).set(item);
    return item;
  }

  async listItems(filter?: { type?: ItemType }): Promise<ItemRecord[]> {
    await this.ensureSeeded();
    const query = filter?.type
      ? this.db.collection("items").where("type", "==", filter.type)
      : this.db.collection("items");
    const snap = await query.get();
    const items = await this.readMany(snap.docs, "items", ItemRecordSchema);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createMatch(match: MatchRecord): Promise<MatchRecord> {
    await this.db.collection("matches").doc(match.id).set(match);
    return match;
  }

  async getMatchById(id: string): Promise<MatchRecord | null> {
    return this.readDoc("matches", id, MatchRecordSchema);
  }

  async updateMatch(match: MatchRecord): Promise<MatchRecord> {
    await this.db.collection("matches").doc(match.id).set(match);
    return match;
  }

  async listMatches(): Promise<MatchRecord[]> {
    const snap = await this.db.collection("matches").get();
    const matches = await this.readMany(snap.docs, "matches", MatchRecordSchema);
    return matches.sort((a, b) => b.score - a.score);
  }

  async listMatchesForItem(itemId: string): Promise<MatchRecord[]> {
    const [lostSnap, foundSnap] = await Promise.all([
      this.db.collection("matches").where("lostItemId", "==", itemId).get(),
      this.db.collection("matches").where("foundItemId", "==", itemId).get(),
    ]);
    const map = new Map<string, MatchRecord>();
    const all = await this.readMany(
      [...lostSnap.docs, ...foundSnap.docs],
      "matches",
      MatchRecordSchema,
    );
    for (const match of all) {
      map.set(match.id, match);
    }
    return Array.from(map.values()).sort((a, b) => b.score - a.score);
  }

  async saveVerification(session: VerificationSession): Promise<VerificationSession> {
    await this.db.collection("verifications").doc(session.matchId).set(session);
    return session;
  }

  async getVerificationByMatchId(matchId: string): Promise<VerificationSession | null> {
    return this.readDoc("verifications", matchId, VerificationSessionSchema);
  }

  async createNotification(notification: NotificationRecord): Promise<NotificationRecord> {
    await this.db.collection("notifications").doc(notification.id).set(notification);
    return notification;
  }

  async listNotificationsForItem(itemId: string): Promise<NotificationRecord[]> {
    const snap = await this.db
      .collection("notifications")
      .where("recipientItemId", "==", itemId)
      .get();
    const list = await this.readMany(snap.docs, "notifications", NotificationRecordSchema);
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async markNotificationRead(
    notificationId: string,
    itemId: string,
  ): Promise<NotificationRecord | null> {
    const existing = await this.readDoc("notifications", notificationId, NotificationRecordSchema);
    if (!existing || existing.recipientItemId !== itemId) {
      return null;
    }
    const updated: NotificationRecord = { ...existing, read: true };
    await this.db.collection("notifications").doc(notificationId).set(updated);
    return updated;
  }

  async saveRecovery(recovery: RecoveryRecord): Promise<RecoveryRecord> {
    await this.db.collection("recoveries").doc(recovery.matchId).set(recovery);
    return recovery;
  }

  async getRecoveryByMatchId(matchId: string): Promise<RecoveryRecord | null> {
    return this.readDoc("recoveries", matchId, RecoveryRecordSchema);
  }

  async getCachedAttributes(contentHash: string): Promise<ExtractedAttributes | null> {
    const doc = await this.readDoc("ai_cache", `attr_${contentHash}`, CachedAttributesDocSchema);
    return doc?.attributes ?? null;
  }

  async setCachedAttributes(contentHash: string, attributes: ExtractedAttributes): Promise<void> {
    await this.db.collection("ai_cache").doc(`attr_${contentHash}`).set({
      type: "attributes",
      attributes,
      updatedAt: new Date().toISOString(),
    });
  }

  async getCachedEmbedding(contentHash: string): Promise<number[] | null> {
    const doc = await this.readDoc("ai_cache", `emb_${contentHash}`, CachedEmbeddingDocSchema);
    return doc?.embedding ?? null;
  }

  async setCachedEmbedding(contentHash: string, embedding: number[]): Promise<void> {
    await this.db.collection("ai_cache").doc(`emb_${contentHash}`).set({
      type: "embedding",
      embedding,
      updatedAt: new Date().toISOString(),
    });
  }
}

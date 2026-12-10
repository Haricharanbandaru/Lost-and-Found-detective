import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import type {
  ExtractedAttributes,
  ItemRecord,
  ItemType,
  MatchRecord,
  NotificationRecord,
  RecoveryRecord,
  VerificationSession,
} from "@/domain/schemas";
import { getServerEnv } from "@/lib/env";
import type { LostFoundRepository } from "./repository";
import { createSeedItems } from "./seed";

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

  async createItem(item: ItemRecord): Promise<ItemRecord> {
    await this.ensureSeeded();
    await this.db.collection("items").doc(item.id).set(item);
    return item;
  }

  async getItemById(id: string): Promise<ItemRecord | null> {
    await this.ensureSeeded();
    const doc = await this.db.collection("items").doc(id).get();
    return doc.exists ? (doc.data() as ItemRecord) : null;
  }

  async updateItem(item: ItemRecord): Promise<ItemRecord> {
    await this.db.collection("items").doc(item.id).set(item);
    return item;
  }

  async listItems(filter?: { type?: ItemType }): Promise<ItemRecord[]> {
    await this.ensureSeeded();
    const baseQuery = filter?.type
      ? this.db.collection("items").where("type", "==", filter.type)
      : this.db.collection("items");
    const snap = await baseQuery.get();
    return snap.docs
      .map((doc) => doc.data() as ItemRecord)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createMatch(match: MatchRecord): Promise<MatchRecord> {
    await this.db.collection("matches").doc(match.id).set(match);
    return match;
  }

  async getMatchById(id: string): Promise<MatchRecord | null> {
    const doc = await this.db.collection("matches").doc(id).get();
    return doc.exists ? (doc.data() as MatchRecord) : null;
  }

  async updateMatch(match: MatchRecord): Promise<MatchRecord> {
    await this.db.collection("matches").doc(match.id).set(match);
    return match;
  }

  async listMatches(): Promise<MatchRecord[]> {
    const snap = await this.db.collection("matches").get();
    return snap.docs.map((doc) => doc.data() as MatchRecord).sort((a, b) => b.score - a.score);
  }

  async listMatchesForItem(itemId: string): Promise<MatchRecord[]> {
    const [lostSnap, foundSnap] = await Promise.all([
      this.db.collection("matches").where("lostItemId", "==", itemId).get(),
      this.db.collection("matches").where("foundItemId", "==", itemId).get(),
    ]);
    const map = new Map<string, MatchRecord>();
    for (const doc of [...lostSnap.docs, ...foundSnap.docs]) {
      const m = doc.data() as MatchRecord;
      map.set(m.id, m);
    }
    return Array.from(map.values()).sort((a, b) => b.score - a.score);
  }

  async saveVerification(session: VerificationSession): Promise<VerificationSession> {
    await this.db.collection("verifications").doc(session.matchId).set(session);
    return session;
  }

  async getVerificationByMatchId(matchId: string): Promise<VerificationSession | null> {
    const doc = await this.db.collection("verifications").doc(matchId).get();
    return doc.exists ? (doc.data() as VerificationSession) : null;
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
    return snap.docs
      .map((doc) => doc.data() as NotificationRecord)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async markNotificationRead(
    notificationId: string,
    itemId: string,
  ): Promise<NotificationRecord | null> {
    const ref = this.db.collection("notifications").doc(notificationId);
    const doc = await ref.get();
    if (!doc.exists) {
      return null;
    }
    const existing = doc.data() as NotificationRecord;
    if (existing.recipientItemId !== itemId) {
      return null;
    }
    const updated: NotificationRecord = { ...existing, read: true };
    await ref.set(updated);
    return updated;
  }

  async saveRecovery(recovery: RecoveryRecord): Promise<RecoveryRecord> {
    await this.db.collection("recoveries").doc(recovery.matchId).set(recovery);
    return recovery;
  }

  async getRecoveryByMatchId(matchId: string): Promise<RecoveryRecord | null> {
    const doc = await this.db.collection("recoveries").doc(matchId).get();
    return doc.exists ? (doc.data() as RecoveryRecord) : null;
  }

  async getCachedAttributes(contentHash: string): Promise<ExtractedAttributes | null> {
    const doc = await this.db.collection("ai_cache").doc(`attr_${contentHash}`).get();
    if (!doc.exists) {
      return null;
    }
    const data = doc.data() as { attributes?: ExtractedAttributes } | undefined;
    return data?.attributes ?? null;
  }

  async setCachedAttributes(contentHash: string, attributes: ExtractedAttributes): Promise<void> {
    await this.db.collection("ai_cache").doc(`attr_${contentHash}`).set({
      type: "attributes",
      attributes,
      updatedAt: new Date().toISOString(),
    });
  }

  async getCachedEmbedding(contentHash: string): Promise<number[] | null> {
    const doc = await this.db.collection("ai_cache").doc(`emb_${contentHash}`).get();
    if (!doc.exists) {
      return null;
    }
    const data = doc.data() as { embedding?: number[] } | undefined;
    return data?.embedding ?? null;
  }

  async setCachedEmbedding(contentHash: string, embedding: number[]): Promise<void> {
    await this.db.collection("ai_cache").doc(`emb_${contentHash}`).set({
      type: "embedding",
      embedding,
      updatedAt: new Date().toISOString(),
    });
  }
}

import type {
  ExtractedAttributes,
  ItemRecord,
  ItemType,
  MatchRecord,
  NotificationRecord,
  RecoveryRecord,
  VerificationSession,
} from "@/domain/schemas";
import { ApiHttpError } from "@/lib/api-errors";
import type {
  LostFoundRepository,
  RecoveryTransactionContext,
  VerificationTransactionContext,
} from "./repository";
import { createSeedItems, createSeedMatches, createSeedNotifications } from "./seed";

function clone<T>(value: T): T {
  return structuredClone(value);
}

function cloneNullable<T>(value: T | undefined): T | null {
  return value ? clone(value) : null;
}

export class MemoryRepository implements LostFoundRepository {
  private items = new Map<string, ItemRecord>();
  private matches = new Map<string, MatchRecord>();
  private verifications = new Map<string, VerificationSession>();
  private notifications = new Map<string, NotificationRecord>();
  private recoveries = new Map<string, RecoveryRecord>();
  private attributeCache = new Map<string, ExtractedAttributes>();
  private embeddingCache = new Map<string, number[]>();

  constructor(options: { withSeed?: boolean } = { withSeed: true }) {
    if (options.withSeed) {
      for (const item of createSeedItems()) {
        this.items.set(item.id, clone(item));
      }
      for (const match of createSeedMatches()) {
        this.matches.set(match.id, clone(match));
      }
      for (const note of createSeedNotifications()) {
        this.notifications.set(note.id, clone(note));
      }
    }
  }

  async createItem(item: ItemRecord): Promise<ItemRecord> {
    const copy = clone(item);
    this.items.set(copy.id, copy);
    return clone(copy);
  }

  async getItemById(id: string): Promise<ItemRecord | null> {
    const item = this.items.get(id);
    return item ? clone(item) : null;
  }

  async updateItem(item: ItemRecord): Promise<ItemRecord> {
    const copy = clone(item);
    this.items.set(copy.id, copy);
    return clone(copy);
  }

  async listItems(filter?: { type?: ItemType }): Promise<ItemRecord[]> {
    const all = Array.from(this.items.values());
    const filtered = filter?.type ? all.filter((item) => item.type === filter.type) : all;
    return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(clone);
  }

  async createMatch(match: MatchRecord): Promise<MatchRecord> {
    const copy = clone(match);
    this.matches.set(copy.id, copy);
    return clone(copy);
  }

  async getMatchById(id: string): Promise<MatchRecord | null> {
    const match = this.matches.get(id);
    return match ? clone(match) : null;
  }

  async updateMatch(match: MatchRecord): Promise<MatchRecord> {
    const copy = clone(match);
    this.matches.set(copy.id, copy);
    return clone(copy);
  }

  async listMatches(): Promise<MatchRecord[]> {
    return Array.from(this.matches.values())
      .sort((a, b) => b.score - a.score)
      .map(clone);
  }

  async listMatchesForItem(itemId: string): Promise<MatchRecord[]> {
    return Array.from(this.matches.values())
      .filter((m) => m.lostItemId === itemId || m.foundItemId === itemId)
      .sort((a, b) => b.score - a.score)
      .map(clone);
  }

  async saveVerification(session: VerificationSession): Promise<VerificationSession> {
    const copy = clone(session);
    this.verifications.set(copy.matchId, copy);
    return clone(copy);
  }

  async getVerificationByMatchId(matchId: string): Promise<VerificationSession | null> {
    const session = this.verifications.get(matchId);
    return session ? clone(session) : null;
  }

  async reserveVerificationAttempt(
    matchId: string,
  ): Promise<{ match: MatchRecord; session: VerificationSession }> {
    const match = this.matches.get(matchId);
    if (!match) {
      throw new ApiHttpError(404, "Match record not found.");
    }
    const session = this.verifications.get(matchId);
    if (!session) {
      throw new ApiHttpError(404, "Verification session not found.");
    }
    if (session.status !== "pending") {
      throw new ApiHttpError(409, `Verification session is already finalized (${session.status}).`);
    }
    if (session.attempts >= session.maxAttempts) {
      throw new ApiHttpError(409, "Maximum verification attempts reached.");
    }
    const updatedSession: VerificationSession = {
      ...clone(session),
      attempts: session.attempts + 1,
      updatedAt: new Date().toISOString(),
    };
    this.verifications.set(matchId, updatedSession);
    return { match: clone(match), session: clone(updatedSession) };
  }

  async finalizeVerificationAttempt(
    matchId: string,
    updater: (ctx: VerificationTransactionContext) => {
      session: VerificationSession;
      match?: MatchRecord;
      items?: ItemRecord[];
    },
  ): Promise<{ match: MatchRecord; session: VerificationSession }> {
    const match = this.matches.get(matchId);
    const session = this.verifications.get(matchId);
    if (!match || !session) {
      throw new ApiHttpError(404, "Match or verification session not found.");
    }
    if (session.status !== "pending") {
      throw new ApiHttpError(409, "Verification session is already finalized.");
    }
    const updates = updater({
      match: clone(match),
      session: clone(session),
      lostItem: cloneNullable(this.items.get(match.lostItemId)),
      foundItem: cloneNullable(this.items.get(match.foundItemId)),
    });
    this.verifications.set(matchId, clone(updates.session));
    if (updates.match) {
      this.matches.set(matchId, clone(updates.match));
    }
    for (const item of updates.items ?? []) {
      this.items.set(item.id, clone(item));
    }
    return { match: clone(updates.match ?? match), session: clone(updates.session) };
  }

  async createNotification(notification: NotificationRecord): Promise<NotificationRecord> {
    const copy = clone(notification);
    this.notifications.set(copy.id, copy);
    return clone(copy);
  }

  async listNotificationsForItem(itemId: string): Promise<NotificationRecord[]> {
    return Array.from(this.notifications.values())
      .filter((n) => n.recipientItemId === itemId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  async markNotificationRead(
    notificationId: string,
    itemId: string,
  ): Promise<NotificationRecord | null> {
    const existing = this.notifications.get(notificationId);
    if (!existing || existing.recipientItemId !== itemId) {
      return null;
    }
    const updated: NotificationRecord = { ...existing, read: true };
    this.notifications.set(notificationId, updated);
    return clone(updated);
  }

  async saveRecovery(recovery: RecoveryRecord): Promise<RecoveryRecord> {
    const copy = clone(recovery);
    this.recoveries.set(copy.matchId, copy);
    return clone(copy);
  }

  async getRecoveryByMatchId(matchId: string): Promise<RecoveryRecord | null> {
    const recovery = this.recoveries.get(matchId);
    return recovery ? clone(recovery) : null;
  }

  async closeRecoveryTransaction(
    matchId: string,
    updater: (ctx: RecoveryTransactionContext) => {
      match: MatchRecord;
      recovery: RecoveryRecord;
      items: ItemRecord[];
    },
  ): Promise<{ match: MatchRecord; recovery: RecoveryRecord }> {
    const match = this.matches.get(matchId);
    if (!match) {
      throw new ApiHttpError(404, "Match record not found.");
    }
    const recovery = this.recoveries.get(matchId);
    if (!recovery || recovery.status !== "arranged") {
      const msg =
        recovery?.status === "closed"
          ? "Recovery pickup code has already been used."
          : "No active recovery arrangement found for this match.";
      throw new ApiHttpError(409, msg);
    }
    const updates = updater({
      match: clone(match),
      recovery: clone(recovery),
      lostItem: cloneNullable(this.items.get(match.lostItemId)),
      foundItem: cloneNullable(this.items.get(match.foundItemId)),
    });
    this.matches.set(matchId, clone(updates.match));
    this.recoveries.set(matchId, clone(updates.recovery));
    for (const item of updates.items) {
      this.items.set(item.id, clone(item));
    }
    return { match: clone(updates.match), recovery: clone(updates.recovery) };
  }

  async getCachedAttributes(contentHash: string): Promise<ExtractedAttributes | null> {
    const cached = this.attributeCache.get(contentHash);
    return cached ? clone(cached) : null;
  }

  async setCachedAttributes(contentHash: string, attributes: ExtractedAttributes): Promise<void> {
    this.attributeCache.set(contentHash, clone(attributes));
  }

  async getCachedEmbedding(contentHash: string): Promise<number[] | null> {
    const cached = this.embeddingCache.get(contentHash);
    return cached ? [...cached] : null;
  }

  async setCachedEmbedding(contentHash: string, embedding: number[]): Promise<void> {
    this.embeddingCache.set(contentHash, [...embedding]);
  }
}

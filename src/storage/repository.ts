import type {
  ExtractedAttributes,
  ItemRecord,
  ItemType,
  MatchRecord,
  NotificationRecord,
  RecoveryRecord,
  VerificationSession,
} from "@/domain/schemas";

export interface VerificationTransactionContext {
  match: MatchRecord;
  session: VerificationSession;
  lostItem: ItemRecord | null;
  foundItem: ItemRecord | null;
}

export interface RecoveryTransactionContext {
  match: MatchRecord;
  recovery: RecoveryRecord;
  lostItem: ItemRecord | null;
  foundItem: ItemRecord | null;
}

export interface LostFoundRepository {
  createItem(item: ItemRecord): Promise<ItemRecord>;
  getItemById(id: string): Promise<ItemRecord | null>;
  updateItem(item: ItemRecord): Promise<ItemRecord>;
  listItems(filter?: { type?: ItemType }): Promise<ItemRecord[]>;

  createMatch(match: MatchRecord): Promise<MatchRecord>;
  getMatchById(id: string): Promise<MatchRecord | null>;
  updateMatch(match: MatchRecord): Promise<MatchRecord>;
  listMatches(): Promise<MatchRecord[]>;
  listMatchesForItem(itemId: string): Promise<MatchRecord[]>;

  saveVerification(session: VerificationSession): Promise<VerificationSession>;
  getVerificationByMatchId(matchId: string): Promise<VerificationSession | null>;
  reserveVerificationAttempt(
    matchId: string,
  ): Promise<{ match: MatchRecord; session: VerificationSession }>;
  finalizeVerificationAttempt(
    matchId: string,
    updater: (ctx: VerificationTransactionContext) => {
      session: VerificationSession;
      match?: MatchRecord;
      items?: ItemRecord[];
    },
  ): Promise<{ match: MatchRecord; session: VerificationSession }>;

  createNotification(notification: NotificationRecord): Promise<NotificationRecord>;
  listNotificationsForItem(itemId: string): Promise<NotificationRecord[]>;
  markNotificationRead(notificationId: string, itemId: string): Promise<NotificationRecord | null>;

  saveRecovery(recovery: RecoveryRecord): Promise<RecoveryRecord>;
  getRecoveryByMatchId(matchId: string): Promise<RecoveryRecord | null>;
  closeRecoveryTransaction(
    matchId: string,
    updater: (ctx: RecoveryTransactionContext) => {
      match: MatchRecord;
      recovery: RecoveryRecord;
      items: ItemRecord[];
    },
  ): Promise<{ match: MatchRecord; recovery: RecoveryRecord }>;

  getCachedAttributes(contentHash: string): Promise<ExtractedAttributes | null>;
  setCachedAttributes(contentHash: string, attributes: ExtractedAttributes): Promise<void>;

  getCachedEmbedding(contentHash: string): Promise<number[] | null>;
  setCachedEmbedding(contentHash: string, embedding: number[]): Promise<void>;
}

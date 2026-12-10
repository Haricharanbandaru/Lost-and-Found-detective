import type {
  ExtractedAttributes,
  ItemRecord,
  ItemType,
  MatchRecord,
  NotificationRecord,
  RecoveryRecord,
  VerificationSession,
} from "@/domain/schemas";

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

  createNotification(notification: NotificationRecord): Promise<NotificationRecord>;
  listNotificationsForItem(itemId: string): Promise<NotificationRecord[]>;
  markNotificationRead(notificationId: string, itemId: string): Promise<NotificationRecord | null>;

  saveRecovery(recovery: RecoveryRecord): Promise<RecoveryRecord>;
  getRecoveryByMatchId(matchId: string): Promise<RecoveryRecord | null>;

  getCachedAttributes(contentHash: string): Promise<ExtractedAttributes | null>;
  setCachedAttributes(contentHash: string, attributes: ExtractedAttributes): Promise<void>;

  getCachedEmbedding(contentHash: string): Promise<number[] | null>;
  setCachedEmbedding(contentHash: string, embedding: number[]): Promise<void>;
}

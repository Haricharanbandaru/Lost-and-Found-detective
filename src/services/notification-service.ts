import crypto from "node:crypto";
import type { NotificationRecord } from "@/domain/schemas";
import type { LostFoundRepository } from "@/storage/repository";

export function buildNotification(input: {
  recipientItemId: string;
  matchId: string | null;
  title: string;
  message: string;
}): NotificationRecord {
  return {
    id: `notif-${crypto.randomUUID().slice(0, 12)}`,
    recipientItemId: input.recipientItemId,
    matchId: input.matchId,
    title: input.title,
    message: input.message,
    read: false,
    createdAt: new Date().toISOString(),
  };
}

export async function notifyBothMatchParties(
  repo: LostFoundRepository,
  input: {
    lostItemId: string;
    foundItemId: string;
    matchId: string;
    lostTitle: string;
    lostMessage: string;
    foundTitle: string;
    foundMessage: string;
  },
): Promise<[NotificationRecord, NotificationRecord]> {
  const lostNote = buildNotification({
    recipientItemId: input.lostItemId,
    matchId: input.matchId,
    title: input.lostTitle,
    message: input.lostMessage,
  });
  const foundNote = buildNotification({
    recipientItemId: input.foundItemId,
    matchId: input.matchId,
    title: input.foundTitle,
    message: input.foundMessage,
  });
  await Promise.all([repo.createNotification(lostNote), repo.createNotification(foundNote)]);
  return [lostNote, foundNote];
}

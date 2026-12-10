import crypto from "node:crypto";
import { MATCHING_CONFIG } from "@/config/matching";
import type { MatchRecord, RecoveryRecord } from "@/domain/schemas";
import { notifyBothMatchParties } from "@/services/notification-service";
import type { LostFoundRepository } from "@/storage/repository";
import { transitionItemStatus, transitionMatchStatus } from "./state-machine";

export async function arrangeMatchRecovery(
  matchId: string,
  options: { handoverPoint?: string },
  repo: LostFoundRepository,
): Promise<{ match: MatchRecord; recovery: RecoveryRecord }> {
  const [match, session] = await Promise.all([
    repo.getMatchById(matchId),
    repo.getVerificationByMatchId(matchId),
  ]);
  if (!match) {
    throw new Error("Match record not found.");
  }
  if (!session || session.status !== "verified") {
    throw new Error("Recovery cannot be arranged before ownership is verified.");
  }

  const updatedMatch = transitionMatchStatus(match, "recovery_arranged");
  await repo.updateMatch(updatedMatch);

  const pickupCode = `LFD-${crypto.randomBytes(2).toString("hex").toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const handoverPoint = options.handoverPoint?.trim() || MATCHING_CONFIG.defaults.handoverPoint;
  const recovery: RecoveryRecord = {
    id: `rec-${crypto.randomUUID().slice(0, 12)}`,
    matchId,
    handoverPoint,
    pickupCode,
    status: "arranged",
    arrangedAt: new Date().toISOString(),
    closedAt: null,
  };
  await repo.saveRecovery(recovery);

  for (const id of [match.lostItemId, match.foundItemId]) {
    const item = await repo.getItemById(id);
    if (item && (item.status === "verified" || item.status === "notified")) {
      await repo.updateItem(
        transitionItemStatus(item, "recovery_arranged", {
          actor: "user",
          action: "arrange_recovery",
          detail: `Handover scheduled at ${handoverPoint}.`,
        }),
      );
    }
  }

  await notifyBothMatchParties(repo, {
    lostItemId: match.lostItemId,
    foundItemId: match.foundItemId,
    matchId,
    lostTitle: "Recovery Handover Arranged",
    lostMessage: `Handover at ${handoverPoint}. Present one-time pickup code ${pickupCode} at pickup.`,
    foundTitle: "Recovery Handover Arranged",
    foundMessage: `Handover scheduled at ${handoverPoint}. Ask the claimant for their one-time pickup code at handover to close the case.`,
  });

  return { match: updatedMatch, recovery };
}

export async function closeMatchRecovery(
  matchId: string,
  pickupCode: string,
  repo: LostFoundRepository,
): Promise<{ match: MatchRecord; recovery: RecoveryRecord }> {
  const [match, recovery] = await Promise.all([
    repo.getMatchById(matchId),
    repo.getRecoveryByMatchId(matchId),
  ]);
  if (!match) {
    throw new Error("Match record not found.");
  }
  if (!recovery || recovery.status !== "arranged") {
    throw new Error("No active recovery arrangement found for this match.");
  }

  const providedBuf = Buffer.from(pickupCode.trim().toUpperCase(), "utf8");
  const expectedBuf = Buffer.from(recovery.pickupCode.toUpperCase(), "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    throw new Error("Invalid one-time pickup code.");
  }

  const updatedMatch = transitionMatchStatus(match, "closed");
  await repo.updateMatch(updatedMatch);

  const closedRecovery: RecoveryRecord = {
    ...recovery,
    status: "closed",
    closedAt: new Date().toISOString(),
  };
  await repo.saveRecovery(closedRecovery);

  for (const id of [match.lostItemId, match.foundItemId]) {
    const item = await repo.getItemById(id);
    if (item && item.status === "recovery_arranged") {
      await repo.updateItem(
        transitionItemStatus(item, "closed", {
          actor: "user",
          action: "close_recovery",
          detail: "One-time pickup code verified; item returned and case closed.",
        }),
      );
    }
  }

  await notifyBothMatchParties(repo, {
    lostItemId: match.lostItemId,
    foundItemId: match.foundItemId,
    matchId,
    lostTitle: "Case Closed — Item Recovered",
    lostMessage: "Pickup code confirmed. Your Lost & Found case is now closed.",
    foundTitle: "Case Closed — Handover Complete",
    foundMessage: "Pickup code confirmed. Thank you for helping return the lost item!",
  });

  return { match: updatedMatch, recovery: closedRecovery };
}

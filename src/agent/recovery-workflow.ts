import crypto from "node:crypto";
import { MATCHING_CONFIG } from "@/config/matching";
import type { ItemRecord, MatchRecord, RecoveryRecord } from "@/domain/schemas";
import { ApiHttpError } from "@/lib/api-errors";
import { notifyBothMatchParties } from "@/services/notification-service";
import type { LostFoundRepository } from "@/storage/repository";
import { transitionItemStatus, transitionMatchStatus } from "./state-machine";

async function transitionItemsToArranged(
  itemIds: string[],
  handoverPoint: string,
  repo: LostFoundRepository,
): Promise<void> {
  for (const id of itemIds) {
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
}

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
    throw new ApiHttpError(404, "Match record not found.");
  }
  if (!session || session.status !== "verified") {
    throw new ApiHttpError(409, "Recovery cannot be arranged before ownership is verified.");
  }

  const existingRecovery = await repo.getRecoveryByMatchId(matchId);
  if (existingRecovery) {
    return { match, recovery: existingRecovery };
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
  await transitionItemsToArranged([match.lostItemId, match.foundItemId], handoverPoint, repo);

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

function assertPickupCodeMatches(providedCode: string, expectedCode: string): void {
  const providedBuf = Buffer.from(providedCode.trim().toUpperCase(), "utf8");
  const expectedBuf = Buffer.from(expectedCode.toUpperCase(), "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    throw new ApiHttpError(400, "Invalid one-time pickup code.");
  }
}

export async function closeMatchRecovery(
  matchId: string,
  pickupCode: string,
  repo: LostFoundRepository,
): Promise<{ match: MatchRecord; recovery: RecoveryRecord }> {
  const result = await repo.closeRecoveryTransaction(matchId, (ctx) => {
    assertPickupCodeMatches(pickupCode, ctx.recovery.pickupCode);
    const updatedMatch = transitionMatchStatus(ctx.match, "closed");
    const closedRecovery: RecoveryRecord = {
      ...ctx.recovery,
      status: "closed",
      closedAt: new Date().toISOString(),
    };
    const items = [ctx.lostItem, ctx.foundItem]
      .filter((item): item is ItemRecord => item !== null && item.status === "recovery_arranged")
      .map((item) =>
        transitionItemStatus(item, "closed", {
          actor: "user",
          action: "close_recovery",
          detail: "One-time pickup code verified; item returned and case closed.",
        }),
      );
    return { match: updatedMatch, recovery: closedRecovery, items };
  });

  await notifyBothMatchParties(repo, {
    lostItemId: result.match.lostItemId,
    foundItemId: result.match.foundItemId,
    matchId,
    lostTitle: "Case Closed — Item Recovered",
    lostMessage: "Pickup code confirmed. Your Lost & Found case is now closed.",
    foundTitle: "Case Closed — Handover Complete",
    foundMessage: "Pickup code confirmed. Thank you for helping return the lost item!",
  });

  return result;
}

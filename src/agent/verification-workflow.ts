import type {
  ItemRecord,
  MatchRecord,
  VerificationAnswerSubmission,
  VerificationOutcome,
  VerificationSession,
} from "@/domain/schemas";
import { ApiHttpError } from "@/lib/api-errors";
import type { GeminiClientLike } from "@/services/gemini-client";
import { notifyBothMatchParties } from "@/services/notification-service";
import { gradeVerificationAnswers } from "@/services/verification-service";
import type { LostFoundRepository } from "@/storage/repository";
import { transitionItemStatus, transitionMatchStatus } from "./state-machine";

function advanceItemStatusInMemory(
  item: ItemRecord | null,
  targetStatus: "verified" | "rejected" | "manual_review",
  rationale: string,
  score: number,
): ItemRecord | null {
  if (!item || item.status !== "verifying") {
    return null;
  }
  let next = transitionItemStatus(item, targetStatus, {
    actor: "system",
    action: "verification_graded",
    detail: `${rationale} (score=${score})`,
  });
  if (targetStatus === "verified" || targetStatus === "rejected") {
    next = transitionItemStatus(next, "notified", {
      actor: "system",
      action: "send_notification",
      detail:
        targetStatus === "verified"
          ? "Ownership verified and notified; contact unlocked for recovery."
          : "Verification failed after max attempts; claimant notified.",
    });
  }
  return next;
}

function getVerificationNotificationText(targetStatus: "verified" | "rejected" | "manual_review") {
  if (targetStatus === "verified") {
    return {
      title: "Ownership Verified",
      message:
        "Ownership has been verified. Contact details are unlocked and recovery handover can now be arranged.",
    };
  }
  if (targetStatus === "manual_review") {
    return {
      title: "Escalated to Manual Review",
      message: "Your answers were partially matched and escalated to staff manual review.",
    };
  }
  return {
    title: "Ownership Verification Failed",
    message: "Ownership verification failed after the maximum allowed attempts.",
  };
}

function buildFinalizedVerificationUpdates(
  ctx: {
    match: MatchRecord;
    session: VerificationSession;
    lostItem: ItemRecord | null;
    foundItem: ItemRecord | null;
  },
  graded: { outcome: VerificationOutcome; score: number; rationale: string },
) {
  const updatedSession: VerificationSession = {
    ...ctx.session,
    status: graded.outcome === "retry" ? "pending" : graded.outcome,
    lastScore: graded.score,
    lastRationale: graded.rationale,
    updatedAt: new Date().toISOString(),
  };
  if (graded.outcome === "retry") {
    return { session: updatedSession };
  }
  const targetStatus = graded.outcome;
  let updatedMatch = transitionMatchStatus(ctx.match, targetStatus);
  if (targetStatus === "verified" || targetStatus === "rejected") {
    updatedMatch = transitionMatchStatus(updatedMatch, "notified");
  }
  const items = [ctx.lostItem, ctx.foundItem]
    .map((item) => advanceItemStatusInMemory(item, targetStatus, graded.rationale, graded.score))
    .filter((item): item is ItemRecord => item !== null);
  return { session: updatedSession, match: updatedMatch, items };
}

export async function submitVerificationAndAdvance(
  matchId: string,
  submissions: VerificationAnswerSubmission[],
  repo: LostFoundRepository,
  clientOverride?: GeminiClientLike | null,
): Promise<{
  match: MatchRecord;
  session: VerificationSession;
  outcome: VerificationOutcome;
}> {
  const reserved = await repo.reserveVerificationAttempt(matchId);
  const graded = await gradeVerificationAnswers(reserved.session, submissions, clientOverride, {
    attemptNumber: reserved.session.attempts,
  });

  const finalized = await repo.finalizeVerificationAttempt(matchId, (ctx) =>
    buildFinalizedVerificationUpdates(ctx, graded),
  );

  if (graded.outcome !== "retry") {
    const note = getVerificationNotificationText(graded.outcome);
    await notifyBothMatchParties(repo, {
      lostItemId: finalized.match.lostItemId,
      foundItemId: finalized.match.foundItemId,
      matchId,
      lostTitle: note.title,
      lostMessage: note.message,
      foundTitle: note.title,
      foundMessage: note.message,
    });
  }

  return { match: finalized.match, session: finalized.session, outcome: graded.outcome };
}

export async function resolveManualReview(
  matchId: string,
  decision: "verified" | "rejected",
  repo: LostFoundRepository,
): Promise<MatchRecord> {
  const match = await repo.getMatchById(matchId);
  if (!match || match.status !== "manual_review") {
    throw new ApiHttpError(409, "Match is not awaiting manual review.");
  }
  const session = await repo.getVerificationByMatchId(matchId);
  if (session) {
    await repo.saveVerification({
      ...session,
      status: decision,
      lastRationale: `Manual review resolved as ${decision}.`,
      updatedAt: new Date().toISOString(),
    });
  }

  let updatedMatch = transitionMatchStatus(match, decision);
  updatedMatch = transitionMatchStatus(updatedMatch, "notified");
  await repo.updateMatch(updatedMatch);

  for (const id of [match.lostItemId, match.foundItemId]) {
    const item = await repo.getItemById(id);
    if (item && item.status === "manual_review") {
      let next = transitionItemStatus(item, decision, {
        actor: "reviewer",
        action: "manual_review_decision",
        detail: `Reviewer marked match ${matchId} as ${decision}.`,
      });
      next = transitionItemStatus(next, "notified", {
        actor: "system",
        action: "send_notification",
        detail: `Notified party of manual review decision (${decision}).`,
      });
      await repo.updateItem(next);
    }
  }

  const label = decision === "verified" ? "Approved" : "Rejected";
  await notifyBothMatchParties(repo, {
    lostItemId: match.lostItemId,
    foundItemId: match.foundItemId,
    matchId,
    lostTitle: `Manual Review: ${label}`,
    lostMessage:
      decision === "verified"
        ? "A reviewer approved your ownership claim. You can now arrange recovery."
        : "A reviewer could not confirm ownership for this match.",
    foundTitle: `Manual Review: ${label}`,
    foundMessage:
      decision === "verified"
        ? "A reviewer approved the claimant's ownership. Recovery can now be arranged."
        : "A reviewer rejected the claim on this item.",
  });

  return updatedMatch;
}

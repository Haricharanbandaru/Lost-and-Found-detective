import type {
  MatchRecord,
  VerificationAnswerSubmission,
  VerificationOutcome,
  VerificationSession,
} from "@/domain/schemas";
import type { GeminiClientLike } from "@/services/gemini-client";
import { notifyBothMatchParties } from "@/services/notification-service";
import { gradeVerificationAnswers } from "@/services/verification-service";
import type { LostFoundRepository } from "@/storage/repository";
import { transitionItemStatus, transitionMatchStatus } from "./state-machine";

async function advanceItemAfterVerification(
  repo: LostFoundRepository,
  itemId: string,
  targetStatus: "verified" | "rejected" | "manual_review",
  rationale: string,
  score: number,
): Promise<void> {
  const item = await repo.getItemById(itemId);
  if (!item || item.status !== "verifying") {
    return;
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
  await repo.updateItem(next);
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

async function finalizeVerificationMatch(
  match: MatchRecord,
  targetStatus: Exclude<VerificationOutcome, "retry">,
  rationale: string,
  score: number,
  repo: LostFoundRepository,
): Promise<MatchRecord> {
  let updatedMatch = transitionMatchStatus(match, targetStatus);
  await Promise.all([
    advanceItemAfterVerification(repo, match.lostItemId, targetStatus, rationale, score),
    advanceItemAfterVerification(repo, match.foundItemId, targetStatus, rationale, score),
  ]);

  if (targetStatus === "verified" || targetStatus === "rejected") {
    updatedMatch = transitionMatchStatus(updatedMatch, "notified");
  }
  await repo.updateMatch(updatedMatch);

  const note = getVerificationNotificationText(targetStatus);
  await notifyBothMatchParties(repo, {
    lostItemId: match.lostItemId,
    foundItemId: match.foundItemId,
    matchId: match.id,
    lostTitle: note.title,
    lostMessage: note.message,
    foundTitle: note.title,
    foundMessage: note.message,
  });
  return updatedMatch;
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
  const [match, session] = await Promise.all([
    repo.getMatchById(matchId),
    repo.getVerificationByMatchId(matchId),
  ]);
  if (!match) {
    throw new Error("Match record not found.");
  }
  if (!session) {
    throw new Error("Verification session not found.");
  }
  if (session.status !== "pending") {
    throw new Error(`Verification session is already finalized (${session.status}).`);
  }
  if (session.attempts >= session.maxAttempts) {
    throw new Error("Maximum verification attempts reached.");
  }

  const graded = await gradeVerificationAnswers(session, submissions, clientOverride);
  const updatedSession: VerificationSession = {
    ...session,
    attempts: graded.nextAttempts,
    status: graded.outcome === "retry" ? "pending" : graded.outcome,
    lastScore: graded.score,
    lastRationale: graded.rationale,
    updatedAt: new Date().toISOString(),
  };
  await repo.saveVerification(updatedSession);

  if (graded.outcome === "retry") {
    return { match, session: updatedSession, outcome: "retry" };
  }

  const updatedMatch = await finalizeVerificationMatch(
    match,
    graded.outcome,
    graded.rationale,
    graded.score,
    repo,
  );
  return { match: updatedMatch, session: updatedSession, outcome: graded.outcome };
}

export async function resolveManualReview(
  matchId: string,
  decision: "verified" | "rejected",
  repo: LostFoundRepository,
): Promise<MatchRecord> {
  const match = await repo.getMatchById(matchId);
  if (!match || match.status !== "manual_review") {
    throw new Error("Match is not awaiting manual review.");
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

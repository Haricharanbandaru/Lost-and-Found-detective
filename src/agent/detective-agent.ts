import crypto from "node:crypto";
import { MATCHING_CONFIG } from "@/config/matching";
import {
  toPublicVerificationQuestions,
  type ItemRecord,
  type MatchRecord,
  type NotificationRecord,
  type RecoveryRecord,
  type VerificationAnswerSubmission,
  type VerificationQuestionPublic,
  type VerificationSession,
} from "@/domain/schemas";
import { getServerEnv } from "@/lib/env";
import { sanitizeUntrustedText, wrapUntrustedXml } from "@/lib/sanitize";
import { analyzeItemAttributes } from "@/services/analysis-service";
import { generateItemEmbedding } from "@/services/embedding-service";
import {
  GEMINI_INTERACTION_REQUEST_OPTIONS,
  getGeminiClient,
  withGeminiTimeout,
  type GeminiClientLike,
} from "@/services/gemini-client";
import { prefilterCandidates, scoreCandidateMatch } from "@/services/matching-service";
import {
  generateVerificationQuestions,
  gradeVerificationAnswers,
} from "@/services/verification-service";
import type { LostFoundRepository } from "@/storage/repository";
import { createAuditEntry, transitionItemStatus, transitionMatchStatus } from "./state-machine";
import { AGENT_TOOL_DECLARATIONS, type AgentToolName } from "./tools";

function createNotification(input: {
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

function getAllowedToolsForAgentStep(item: ItemRecord, hasMatches: boolean): AgentToolName[] {
  if (item.status === "reported") {
    return ["analyze_item"];
  }
  if (item.status === "analysed") {
    return hasMatches ? ["prepare_verification"] : ["find_matches", "finish_without_match"];
  }
  if (item.status === "matched") {
    return ["prepare_verification"];
  }
  return [];
}

function selectNextToolFallback(
  item: ItemRecord,
  hasSearchedMatches: boolean,
  hasMatches: boolean,
): { tool: AgentToolName; actor: "system" | "gemini-agent"; reason: string } | null {
  if (item.status === "reported") {
    return {
      tool: "analyze_item",
      actor: "system",
      reason: "Rule-based fallback selected attribute analysis for new report.",
    };
  }
  if (item.status === "analysed" && !hasSearchedMatches) {
    return {
      tool: "find_matches",
      actor: "system",
      reason: "Rule-based fallback selected candidate matching after analysis.",
    };
  }
  if (item.status === "analysed" && hasSearchedMatches && !hasMatches) {
    return {
      tool: "finish_without_match",
      actor: "system",
      reason: "No candidate exceeded match threshold; monitoring for future reports.",
    };
  }
  if (item.status === "matched") {
    return {
      tool: "prepare_verification",
      actor: "system",
      reason: "Rule-based fallback initiated private ownership verification.",
    };
  }
  return null;
}

async function pickNextToolWithGemini(
  item: ItemRecord,
  allowedTools: AgentToolName[],
  contextSummary: string,
  clientOverride?: GeminiClientLike | null,
): Promise<{ tool: AgentToolName; actor: "gemini-agent" | "system"; reason: string } | null> {
  if (allowedTools.length === 0) {
    return null;
  }
  const client = clientOverride !== undefined ? clientOverride : getGeminiClient();
  if (!client) {
    return null;
  }

  try {
    const env = getServerEnv();
    const declarations = allowedTools.map((name) => AGENT_TOOL_DECLARATIONS[name]);
    const prompt = [
      `Item ID: ${item.id}`,
      `Item Type: ${item.type}`,
      `Current Status: ${item.status}`,
      `Workflow Context: ${contextSummary}`,
      wrapUntrustedXml("item_title", item.title, 120),
      "Select the single most appropriate tool function to advance this Lost & Found case.",
    ].join("\n");

    const interaction = await withGeminiTimeout(
      client.interactions.create(
        {
          model: env.GEMINI_MODEL,
          system_instruction:
            "You are the Lost & Found Detective workflow orchestrator. Choose exactly one allowed function call based on the current item state.",
          input: prompt,
          tools: declarations,
          store: false,
        },
        GEMINI_INTERACTION_REQUEST_OPTIONS,
      ),
    );

    const fnStep = interaction.steps.find((step) => step.type === "function_call");
    if (!fnStep || fnStep.type !== "function_call") {
      return null;
    }
    const chosenName = fnStep.name as AgentToolName;
    if (!allowedTools.includes(chosenName)) {
      return null;
    }
    const args = fnStep.arguments as { reason?: unknown } | undefined;
    const reason =
      typeof args?.reason === "string" && args.reason.trim().length > 0
        ? sanitizeUntrustedText(args.reason, 180)
        : `Gemini agent selected ${chosenName}.`;
    return { tool: chosenName, actor: "gemini-agent", reason };
  } catch {
    return null;
  }
}

export interface AgentWorkflowRunResult {
  item: ItemRecord;
  matches: MatchRecord[];
  verificationQuestions: VerificationQuestionPublic[] | null;
  notifications: NotificationRecord[];
}

export async function runDetectiveWorkflowForNewReport(
  itemId: string,
  repo: LostFoundRepository,
  clientOverride?: GeminiClientLike | null,
): Promise<AgentWorkflowRunResult> {
  let item = await repo.getItemById(itemId);
  if (!item) {
    throw new Error(`Item ${itemId} not found.`);
  }

  let createdMatches: MatchRecord[] = [];
  let verificationQuestions: VerificationQuestionPublic[] | null = null;
  const createdNotifications: NotificationRecord[] = [];
  let hasSearchedMatches = false;

  for (let step = 0; step < 6; step += 1) {
    const allowed = getAllowedToolsForAgentStep(item, createdMatches.length > 0).filter(
      (name) => !(name === "find_matches" && hasSearchedMatches),
    );
    if (allowed.length === 0) {
      break;
    }

    const contextSummary = `searchedMatches=${hasSearchedMatches}, matchedCount=${createdMatches.length}`;
    const geminiChoice = await pickNextToolWithGemini(
      item,
      allowed,
      contextSummary,
      clientOverride,
    );
    const chosen =
      geminiChoice ?? selectNextToolFallback(item, hasSearchedMatches, createdMatches.length > 0);
    if (!chosen) {
      break;
    }

    if (chosen.tool === "analyze_item") {
      const analysis = await analyzeItemAttributes(
        {
          type: item.type,
          title: item.title,
          description: item.description,
          privateNote: item.privateNote,
          imageDataUrl: item.imageDataUrl,
        },
        repo,
        clientOverride,
      );
      const embedding = await generateItemEmbedding(
        {
          title: item.title,
          description: item.description,
          category: analysis.attributes.category,
          colour: analysis.attributes.colour,
          brand: analysis.attributes.brand,
          imageDataUrl: item.imageDataUrl,
        },
        repo,
        clientOverride,
      );
      item = transitionItemStatus(
        {
          ...item,
          attributes: analysis.attributes,
          embedding,
          analysisSource: analysis.source,
        },
        "analysed",
        {
          actor: chosen.actor,
          action: "analyze_item",
          detail: `${chosen.reason} (source=${analysis.source}, cached=${analysis.cached})`,
        },
      );
      await repo.updateItem(item);
      continue;
    }

    if (chosen.tool === "find_matches") {
      hasSearchedMatches = true;
      const oppositeType = item.type === "lost" ? "found" : "lost";
      const candidatesPool = await repo.listItems({ type: oppositeType });
      const filtered = prefilterCandidates(item, candidatesPool);

      const scoredMatches: MatchRecord[] = [];
      for (const candidate of filtered) {
        const breakdown = await scoreCandidateMatch(item, candidate, repo, clientOverride);
        if (breakdown.totalScore >= MATCHING_CONFIG.thresholds.matchScoreMin) {
          const lostItemId = item.type === "lost" ? item.id : candidate.id;
          const foundItemId = item.type === "found" ? item.id : candidate.id;
          const now = new Date().toISOString();
          const match: MatchRecord = {
            id: `match-${crypto.randomUUID().slice(0, 12)}`,
            lostItemId,
            foundItemId,
            score: breakdown.totalScore,
            breakdown,
            status: "matched",
            createdAt: now,
            updatedAt: now,
          };
          await repo.createMatch(match);
          scoredMatches.push(match);
        }
      }

      scoredMatches.sort((a, b) => b.score - a.score);
      createdMatches = scoredMatches;

      if (scoredMatches.length > 0) {
        const topMatch = scoredMatches[0]!;
        item = transitionItemStatus(item, "matched", {
          actor: chosen.actor,
          action: "find_matches",
          detail: `${chosen.reason} Found ${scoredMatches.length} candidate match(es), top score ${(topMatch.score * 100).toFixed(1)}%.`,
        });
        await repo.updateItem(item);

        const oppositeId =
          topMatch.lostItemId === item.id ? topMatch.foundItemId : topMatch.lostItemId;
        const oppositeItem = await repo.getItemById(oppositeId);
        if (oppositeItem && oppositeItem.status === "analysed") {
          const updatedOpposite = transitionItemStatus(oppositeItem, "matched", {
            actor: chosen.actor,
            action: "matched_by_new_report",
            detail: `Matched with new ${item.type} item ${item.id} (${(topMatch.score * 100).toFixed(1)}%).`,
          });
          await repo.updateItem(updatedOpposite);
        }
      }
      continue;
    }

    if (chosen.tool === "prepare_verification") {
      const topMatch = createdMatches[0];
      if (!topMatch) {
        break;
      }
      const lostItem = await repo.getItemById(topMatch.lostItemId);
      const foundItem = await repo.getItemById(topMatch.foundItemId);
      if (!lostItem || !foundItem) {
        break;
      }

      // Challenge the claimant using private details from the opposite (target) item.
      const targetItem = item.type === "lost" ? foundItem : lostItem;
      const questions = await generateVerificationQuestions(targetItem, clientOverride);
      const now = new Date().toISOString();
      const session: VerificationSession = {
        id: `ver-${crypto.randomUUID().slice(0, 12)}`,
        matchId: topMatch.id,
        targetItemId: targetItem.id,
        questions,
        attempts: 0,
        maxAttempts: MATCHING_CONFIG.limits.maxVerificationAttempts,
        status: "pending",
        lastScore: null,
        lastRationale: null,
        createdAt: now,
        updatedAt: now,
      };
      await repo.saveVerification(session);
      verificationQuestions = toPublicVerificationQuestions(questions);

      const updatedMatch = transitionMatchStatus(topMatch, "verifying");
      await repo.updateMatch(updatedMatch);
      createdMatches[0] = updatedMatch;

      item = transitionItemStatus(item, "verifying", {
        actor: chosen.actor,
        action: "prepare_verification",
        detail: `${chosen.reason} Generated ${questions.length} private verification question(s).`,
      });
      await repo.updateItem(item);

      const oppositeId = item.id === lostItem.id ? foundItem.id : lostItem.id;
      const oppositeItem = await repo.getItemById(oppositeId);
      if (oppositeItem && oppositeItem.status === "matched") {
        await repo.updateItem(
          transitionItemStatus(oppositeItem, "verifying", {
            actor: chosen.actor,
            action: "prepare_verification",
            detail: `Verification challenge opened for match ${topMatch.id}.`,
          }),
        );
      }

      const n1 = createNotification({
        recipientItemId: lostItem.id,
        matchId: topMatch.id,
        title: "Potential Match Found — Verify Ownership",
        message: `A potential match (${Math.round(topMatch.score * 100)}% confidence) was found. Answer the private verification questions to unlock handover.`,
      });
      const n2 = createNotification({
        recipientItemId: foundItem.id,
        matchId: topMatch.id,
        title: "Potential Match Found — Verification In Progress",
        message: `A matching lost report (${Math.round(topMatch.score * 100)}% confidence) is currently completing ownership verification.`,
      });
      await repo.createNotification(n1);
      await repo.createNotification(n2);
      createdNotifications.push(n1, n2);
      continue;
    }

    if (chosen.tool === "finish_without_match") {
      const n = createNotification({
        recipientItemId: item.id,
        matchId: null,
        title: "Report Analysed — Monitoring For Matches",
        message:
          "Your item has been analysed. No existing report met the match threshold yet, and we will notify you if a match is reported.",
      });
      await repo.createNotification(n);
      createdNotifications.push(n);
      item = {
        ...item,
        auditLog: [
          ...item.auditLog,
          createAuditEntry({
            fromStatus: item.status,
            toStatus: item.status,
            actor: chosen.actor,
            action: "finish_without_match",
            detail: chosen.reason,
          }),
        ],
        updatedAt: new Date().toISOString(),
      };
      await repo.updateItem(item);
      break;
    }
  }

  return {
    item,
    matches: createdMatches,
    verificationQuestions,
    notifications: createdNotifications,
  };
}

export async function submitVerificationAndAdvance(
  matchId: string,
  submissions: VerificationAnswerSubmission[],
  repo: LostFoundRepository,
  clientOverride?: GeminiClientLike | null,
): Promise<{
  match: MatchRecord;
  session: VerificationSession;
  outcome: "verified" | "rejected" | "manual_review" | "retry";
}> {
  const match = await repo.getMatchById(matchId);
  if (!match) {
    throw new Error("Match record not found.");
  }
  const session = await repo.getVerificationByMatchId(matchId);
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
  const now = new Date().toISOString();

  const updatedSession: VerificationSession = {
    ...session,
    attempts: graded.nextAttempts,
    status: graded.outcome === "retry" ? "pending" : graded.outcome,
    lastScore: graded.score,
    lastRationale: graded.rationale,
    updatedAt: now,
  };
  await repo.saveVerification(updatedSession);

  if (graded.outcome === "retry") {
    return { match, session: updatedSession, outcome: "retry" };
  }

  const targetStatus = graded.outcome; // "verified" | "rejected" | "manual_review"
  let updatedMatch = transitionMatchStatus(match, targetStatus);

  const lostItem = await repo.getItemById(match.lostItemId);
  const foundItem = await repo.getItemById(match.foundItemId);

  if (lostItem && lostItem.status === "verifying") {
    let nextLost = transitionItemStatus(lostItem, targetStatus, {
      actor: "system",
      action: "verification_graded",
      detail: `${graded.rationale} (score=${graded.score})`,
    });
    if (targetStatus === "verified" || targetStatus === "rejected") {
      nextLost = transitionItemStatus(nextLost, "notified", {
        actor: "system",
        action: "send_notification",
        detail:
          targetStatus === "verified"
            ? "Owner verified and notified; contact unlocked for recovery."
            : "Verification failed after max attempts; claimant notified.",
      });
    }
    await repo.updateItem(nextLost);
  }

  if (foundItem && foundItem.status === "verifying") {
    let nextFound = transitionItemStatus(foundItem, targetStatus, {
      actor: "system",
      action: "verification_graded",
      detail: `${graded.rationale} (score=${graded.score})`,
    });
    if (targetStatus === "verified" || targetStatus === "rejected") {
      nextFound = transitionItemStatus(nextFound, "notified", {
        actor: "system",
        action: "send_notification",
        detail:
          targetStatus === "verified"
            ? "Finder notified of verified claimant; ready to arrange recovery."
            : "Finder notified that verification claim was rejected.",
      });
    }
    await repo.updateItem(nextFound);
  }

  if (targetStatus === "verified" || targetStatus === "rejected") {
    updatedMatch = transitionMatchStatus(updatedMatch, "notified");
  }
  await repo.updateMatch(updatedMatch);

  const title =
    targetStatus === "verified"
      ? "Ownership Verified"
      : targetStatus === "manual_review"
        ? "Escalated to Manual Review"
        : "Ownership Verification Failed";
  const msg =
    targetStatus === "verified"
      ? "Ownership has been verified. Contact details are unlocked and recovery handover can now be arranged."
      : targetStatus === "manual_review"
        ? "Your answers were partially matched and escalated to staff manual review."
        : "Ownership verification failed after the maximum allowed attempts.";

  await Promise.all([
    repo.createNotification(
      createNotification({ recipientItemId: match.lostItemId, matchId, title, message: msg }),
    ),
    repo.createNotification(
      createNotification({ recipientItemId: match.foundItemId, matchId, title, message: msg }),
    ),
  ]);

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

  await Promise.all([
    repo.createNotification(
      createNotification({
        recipientItemId: match.lostItemId,
        matchId,
        title: `Manual Review: ${decision === "verified" ? "Approved" : "Rejected"}`,
        message:
          decision === "verified"
            ? "A reviewer approved your ownership claim. You can now arrange recovery."
            : "A reviewer could not confirm ownership for this match.",
      }),
    ),
    repo.createNotification(
      createNotification({
        recipientItemId: match.foundItemId,
        matchId,
        title: `Manual Review: ${decision === "verified" ? "Approved" : "Rejected"}`,
        message:
          decision === "verified"
            ? "A reviewer approved the claimant's ownership. Recovery can now be arranged."
            : "A reviewer rejected the claim on this item.",
      }),
    ),
  ]);

  return updatedMatch;
}

export async function arrangeMatchRecovery(
  matchId: string,
  options: { handoverPoint?: string },
  repo: LostFoundRepository,
): Promise<{ match: MatchRecord; recovery: RecoveryRecord }> {
  const match = await repo.getMatchById(matchId);
  if (!match) {
    throw new Error("Match record not found.");
  }
  const session = await repo.getVerificationByMatchId(matchId);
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

  await Promise.all([
    repo.createNotification(
      createNotification({
        recipientItemId: match.lostItemId,
        matchId,
        title: "Recovery Handover Arranged",
        message: `Handover at ${handoverPoint}. Present one-time pickup code ${pickupCode} at pickup.`,
      }),
    ),
    repo.createNotification(
      createNotification({
        recipientItemId: match.foundItemId,
        matchId,
        title: "Recovery Handover Arranged",
        message: `Handover scheduled at ${handoverPoint}. Ask the claimant for their one-time pickup code at handover to close the case.`,
      }),
    ),
  ]);

  return { match: updatedMatch, recovery };
}

export async function closeMatchRecovery(
  matchId: string,
  pickupCode: string,
  repo: LostFoundRepository,
): Promise<{ match: MatchRecord; recovery: RecoveryRecord }> {
  const match = await repo.getMatchById(matchId);
  if (!match) {
    throw new Error("Match record not found.");
  }
  const recovery = await repo.getRecoveryByMatchId(matchId);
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

  await Promise.all([
    repo.createNotification(
      createNotification({
        recipientItemId: match.lostItemId,
        matchId,
        title: "Case Closed — Item Recovered",
        message: "Pickup code confirmed. Your Lost & Found case is now closed.",
      }),
    ),
    repo.createNotification(
      createNotification({
        recipientItemId: match.foundItemId,
        matchId,
        title: "Case Closed — Handover Complete",
        message: "Pickup code confirmed. Thank you for helping return the lost item!",
      }),
    ),
  ]);

  return { match: updatedMatch, recovery: closedRecovery };
}

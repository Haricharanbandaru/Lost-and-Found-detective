import crypto from "node:crypto";
import { MATCHING_CONFIG } from "@/config/matching";
import {
  toPublicVerificationQuestions,
  type ItemRecord,
  type MatchRecord,
  type NotificationRecord,
  type VerificationQuestionPublic,
} from "@/domain/schemas";
import { analyzeItemAttributes } from "@/services/analysis-service";
import { generateItemEmbedding } from "@/services/embedding-service";
import type { GeminiClientLike } from "@/services/gemini-client";
import { prefilterCandidates, scoreCandidateMatch } from "@/services/matching-service";
import { buildNotification, notifyBothMatchParties } from "@/services/notification-service";
import { generateVerificationQuestions } from "@/services/verification-service";
import type { LostFoundRepository } from "@/storage/repository";
import { createAuditEntry, transitionItemStatus, transitionMatchStatus } from "./state-machine";
import type { SelectedAgentTool } from "./tool-selector";

export async function executeAnalyzeItem(
  item: ItemRecord,
  chosen: SelectedAgentTool,
  repo: LostFoundRepository,
  clientOverride?: GeminiClientLike | null,
): Promise<ItemRecord> {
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
  const updated = transitionItemStatus(
    { ...item, attributes: analysis.attributes, embedding, analysisSource: analysis.source },
    "analysed",
    {
      actor: chosen.actor,
      action: "analyze_item",
      detail: `${chosen.reason} (source=${analysis.source}, cached=${analysis.cached})`,
    },
  );
  await repo.updateItem(updated);
  return updated;
}

export async function executeFindMatches(
  item: ItemRecord,
  chosen: SelectedAgentTool,
  repo: LostFoundRepository,
  clientOverride?: GeminiClientLike | null,
): Promise<{ item: ItemRecord; matches: MatchRecord[] }> {
  const oppositeType = item.type === "lost" ? "found" : "lost";
  const candidatesPool = await repo.listItems({ type: oppositeType });
  const filtered = prefilterCandidates(item, candidatesPool);

  const scoredMatches: MatchRecord[] = [];
  for (const candidate of filtered) {
    const breakdown = await scoreCandidateMatch(item, candidate, repo, clientOverride);
    if (breakdown.totalScore < MATCHING_CONFIG.thresholds.matchScoreMin) {
      continue;
    }
    const now = new Date().toISOString();
    const match: MatchRecord = {
      id: `match-${crypto.randomUUID().slice(0, 12)}`,
      lostItemId: item.type === "lost" ? item.id : candidate.id,
      foundItemId: item.type === "found" ? item.id : candidate.id,
      score: breakdown.totalScore,
      breakdown,
      status: "matched",
      createdAt: now,
      updatedAt: now,
    };
    await repo.createMatch(match);
    scoredMatches.push(match);
  }

  scoredMatches.sort((a, b) => b.score - a.score);
  if (scoredMatches.length === 0) {
    return { item, matches: [] };
  }

  const topMatch = scoredMatches[0]!;
  const updatedItem = transitionItemStatus(item, "matched", {
    actor: chosen.actor,
    action: "find_matches",
    detail: `${chosen.reason} Found ${scoredMatches.length} candidate match(es), top score ${(topMatch.score * 100).toFixed(1)}%.`,
  });
  await repo.updateItem(updatedItem);

  const oppositeId = topMatch.lostItemId === item.id ? topMatch.foundItemId : topMatch.lostItemId;
  const oppositeItem = await repo.getItemById(oppositeId);
  if (oppositeItem && oppositeItem.status === "analysed") {
    await repo.updateItem(
      transitionItemStatus(oppositeItem, "matched", {
        actor: chosen.actor,
        action: "matched_by_new_report",
        detail: `Matched with new ${item.type} item ${item.id} (${(topMatch.score * 100).toFixed(1)}%).`,
      }),
    );
  }
  return { item: updatedItem, matches: scoredMatches };
}

async function transitionMatchedItemsToVerifying(
  item: ItemRecord,
  lostItemId: string,
  foundItemId: string,
  matchId: string,
  questionCount: number,
  chosen: SelectedAgentTool,
  repo: LostFoundRepository,
): Promise<ItemRecord> {
  const updatedItem = transitionItemStatus(item, "verifying", {
    actor: chosen.actor,
    action: "prepare_verification",
    detail: `${chosen.reason} Generated ${questionCount} private verification question(s).`,
  });
  await repo.updateItem(updatedItem);

  const oppositeId = item.id === lostItemId ? foundItemId : lostItemId;
  const oppositeItem = await repo.getItemById(oppositeId);
  if (oppositeItem && oppositeItem.status === "matched") {
    await repo.updateItem(
      transitionItemStatus(oppositeItem, "verifying", {
        actor: chosen.actor,
        action: "prepare_verification",
        detail: `Verification challenge opened for match ${matchId}.`,
      }),
    );
  }
  return updatedItem;
}

function buildSessionRecord(
  matchId: string,
  targetItemId: string,
  questions: Awaited<ReturnType<typeof generateVerificationQuestions>>,
) {
  const now = new Date().toISOString();
  return {
    id: `ver-${crypto.randomUUID().slice(0, 12)}`,
    matchId,
    targetItemId,
    questions,
    attempts: 0,
    maxAttempts: MATCHING_CONFIG.limits.maxVerificationAttempts,
    status: "pending" as const,
    lastScore: null,
    lastRationale: null,
    createdAt: now,
    updatedAt: now,
  };
}

export async function executePrepareVerification(
  item: ItemRecord,
  topMatch: MatchRecord,
  chosen: SelectedAgentTool,
  repo: LostFoundRepository,
  clientOverride?: GeminiClientLike | null,
): Promise<{
  item: ItemRecord;
  match: MatchRecord;
  questions: VerificationQuestionPublic[];
  notifications: NotificationRecord[];
} | null> {
  const [lostItem, foundItem] = await Promise.all([
    repo.getItemById(topMatch.lostItemId),
    repo.getItemById(topMatch.foundItemId),
  ]);
  if (!lostItem || !foundItem) {
    return null;
  }

  const targetItem = item.type === "lost" ? foundItem : lostItem;
  const questions = await generateVerificationQuestions(targetItem, clientOverride);
  await repo.saveVerification(buildSessionRecord(topMatch.id, targetItem.id, questions));

  const updatedMatch = transitionMatchStatus(topMatch, "verifying");
  await repo.updateMatch(updatedMatch);
  const updatedItem = await transitionMatchedItemsToVerifying(
    item,
    lostItem.id,
    foundItem.id,
    topMatch.id,
    questions.length,
    chosen,
    repo,
  );

  const pct = Math.round(topMatch.score * 100);
  const notifications = await notifyBothMatchParties(repo, {
    lostItemId: lostItem.id,
    foundItemId: foundItem.id,
    matchId: topMatch.id,
    lostTitle: "Potential Match Found — Verify Ownership",
    lostMessage: `A potential match (${pct}% confidence) was found. Answer the private verification questions to unlock handover.`,
    foundTitle: "Potential Match Found — Verification In Progress",
    foundMessage: `A matching lost report (${pct}% confidence) is currently completing ownership verification.`,
  });

  return {
    item: updatedItem,
    match: updatedMatch,
    questions: toPublicVerificationQuestions(questions),
    notifications,
  };
}

export async function executeFinishWithoutMatch(
  item: ItemRecord,
  chosen: SelectedAgentTool,
  repo: LostFoundRepository,
): Promise<{ item: ItemRecord; notification: NotificationRecord }> {
  const notification = buildNotification({
    recipientItemId: item.id,
    matchId: null,
    title: "Report Analysed — Monitoring For Matches",
    message:
      "Your item has been analysed. No existing report met the match threshold yet, and we will notify you if a match is reported.",
  });
  await repo.createNotification(notification);
  const updated: ItemRecord = {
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
  await repo.updateItem(updated);
  return { item: updated, notification };
}

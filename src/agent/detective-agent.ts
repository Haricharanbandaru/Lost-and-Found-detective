import { MATCHING_CONFIG } from "@/config/matching";
import type {
  ItemRecord,
  MatchRecord,
  NotificationRecord,
  VerificationQuestionPublic,
} from "@/domain/schemas";
import type { GeminiClientLike } from "@/services/gemini-client";
import type { LostFoundRepository } from "@/storage/repository";
import {
  executeAnalyzeItem,
  executeFindMatches,
  executeFinishWithoutMatch,
  executePrepareVerification,
} from "./tool-executors";
import {
  getAllowedToolsForAgentStep,
  pickNextToolWithGemini,
  selectNextToolFallback,
  type SelectedAgentTool,
} from "./tool-selector";

export { resolveManualReview, submitVerificationAndAdvance } from "./verification-workflow";
export { arrangeMatchRecovery, closeMatchRecovery } from "./recovery-workflow";

export interface AgentWorkflowRunResult {
  item: ItemRecord;
  matches: MatchRecord[];
  verificationQuestions: VerificationQuestionPublic[] | null;
  notifications: NotificationRecord[];
}

interface WorkflowMutableState {
  item: ItemRecord;
  createdMatches: MatchRecord[];
  verificationQuestions: VerificationQuestionPublic[] | null;
  createdNotifications: NotificationRecord[];
  hasSearchedMatches: boolean;
}

async function runSingleAgentStep(
  state: WorkflowMutableState,
  chosen: SelectedAgentTool,
  repo: LostFoundRepository,
  clientOverride?: GeminiClientLike | null,
): Promise<boolean> {
  if (chosen.tool === "analyze_item") {
    state.item = await executeAnalyzeItem(state.item, chosen, repo, clientOverride);
    return true;
  }
  if (chosen.tool === "find_matches") {
    state.hasSearchedMatches = true;
    const found = await executeFindMatches(state.item, chosen, repo, clientOverride);
    state.item = found.item;
    state.createdMatches = found.matches;
    return true;
  }
  if (chosen.tool === "prepare_verification" && state.createdMatches[0]) {
    const prep = await executePrepareVerification(
      state.item,
      state.createdMatches[0],
      chosen,
      repo,
      clientOverride,
    );
    if (!prep) {
      return false;
    }
    state.item = prep.item;
    state.createdMatches[0] = prep.match;
    state.verificationQuestions = prep.questions;
    state.createdNotifications.push(...prep.notifications);
    return true;
  }
  if (chosen.tool === "finish_without_match") {
    const done = await executeFinishWithoutMatch(state.item, chosen, repo);
    state.item = done.item;
    state.createdNotifications.push(done.notification);
    return false;
  }
  return false;
}

export async function runDetectiveWorkflowForNewReport(
  itemId: string,
  repo: LostFoundRepository,
  clientOverride?: GeminiClientLike | null,
): Promise<AgentWorkflowRunResult> {
  const initialItem = await repo.getItemById(itemId);
  if (!initialItem) {
    throw new Error(`Item ${itemId} not found.`);
  }

  const state: WorkflowMutableState = {
    item: initialItem,
    createdMatches: [],
    verificationQuestions: null,
    createdNotifications: [],
    hasSearchedMatches: false,
  };

  for (let step = 0; step < MATCHING_CONFIG.limits.maxAgentWorkflowSteps; step += 1) {
    const allowed = getAllowedToolsForAgentStep(
      state.item,
      state.hasSearchedMatches,
      state.createdMatches.length > 0,
    );
    if (allowed.length === 0) {
      break;
    }
    const contextSummary = `searchedMatches=${state.hasSearchedMatches}, matchedCount=${state.createdMatches.length}`;
    const chosen =
      (await pickNextToolWithGemini(state.item, allowed, contextSummary, clientOverride)) ??
      selectNextToolFallback(state.item, state.hasSearchedMatches, state.createdMatches.length > 0);
    if (!chosen) {
      break;
    }
    const shouldContinue = await runSingleAgentStep(state, chosen, repo, clientOverride);
    if (!shouldContinue) {
      break;
    }
  }

  return {
    item: state.item,
    matches: state.createdMatches,
    verificationQuestions: state.verificationQuestions,
    notifications: state.createdNotifications,
  };
}

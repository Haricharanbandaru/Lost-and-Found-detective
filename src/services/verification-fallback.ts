import crypto from "node:crypto";
import { MATCHING_CONFIG } from "@/config/matching";
import type {
  ItemRecord,
  VerificationAnswerSubmission,
  VerificationQuestionServer,
} from "@/domain/schemas";
import { sanitizeUntrustedText } from "@/lib/sanitize";
import { tokenOverlapSimilarity } from "./embedding-service";

function collectPrivateFacts(targetItem: ItemRecord): string[] {
  const details = targetItem.attributes?.privateDetails ?? [];
  const rawFacts = targetItem.privateNote ? [...details, targetItem.privateNote] : details;
  return rawFacts.map((s) => sanitizeUntrustedText(s, 140)).filter((s) => s.length > 0);
}

export function generateQuestionsFallback(targetItem: ItemRecord): VerificationQuestionServer[] {
  const privateFacts = collectPrivateFacts(targetItem);
  const prompts = [
    "Please describe any specific item inside, attached to, or uniquely marked on the item that wasn't listed publicly.",
    "Are there any secondary contents, initials, stickers, or minor damage we should know about?",
  ];
  const questions = privateFacts.slice(0, 2).map((fact, idx) => ({
    id: `q-${crypto.randomUUID().slice(0, 8)}`,
    prompt: prompts[idx]!,
    expectedAnswerHint: fact,
  }));

  if (questions.length === 0) {
    const colour = targetItem.attributes?.colour ?? "reported";
    const category = targetItem.attributes?.category ?? "item";
    questions.push({
      id: `q-${crypto.randomUUID().slice(0, 8)}`,
      prompt: `Please provide a distinguishing detail about the ${colour} ${category} or its exact spot.`,
      expectedAnswerHint: targetItem.description.slice(0, 120),
    });
  }
  return questions;
}

export function gradeAnswersFallback(
  questions: VerificationQuestionServer[],
  submissions: VerificationAnswerSubmission[],
): { score: number; decision: "pass" | "unclear" | "fail"; rationale: string } {
  const answerMap = new Map(submissions.map((s) => [s.questionId, s.answer]));
  let total = 0;

  for (const question of questions) {
    const ans = answerMap.get(question.id) ?? "";
    if (!ans) {
      continue;
    }
    const hint = question.expectedAnswerHint.toLowerCase();
    const cleanAns = ans.toLowerCase();
    const overlap = tokenOverlapSimilarity(hint, cleanAns);
    const hasKeyWord = hint
      .split(/\s+/)
      .filter((w) => w.length >= 4)
      .some((w) => cleanAns.includes(w));
    total += Math.min(1, overlap * 1.4 + (hasKeyWord ? 0.35 : 0));
  }

  const score = questions.length === 0 ? 0 : Math.round((total / questions.length) * 1000) / 1000;
  if (score >= MATCHING_CONFIG.thresholds.verificationPassScore) {
    return {
      score,
      decision: "pass",
      rationale: "Claimant answers matched key private item details.",
    };
  }
  if (score >= MATCHING_CONFIG.thresholds.verificationManualReviewMinScore) {
    return {
      score,
      decision: "unclear",
      rationale: "Partial detail match; requires manual review or another clarification.",
    };
  }
  return {
    score,
    decision: "fail",
    rationale: "Claimant answers did not match the private details on file.",
  };
}

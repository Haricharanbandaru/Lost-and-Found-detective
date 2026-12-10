import crypto from "node:crypto";
import { z } from "zod";
import { MATCHING_CONFIG } from "@/config/matching";
import { AI_PROMPTS } from "@/config/prompts";
import type {
  ItemRecord,
  VerificationAnswerSubmission,
  VerificationOutcome,
  VerificationQuestionServer,
  VerificationSession,
} from "@/domain/schemas";
import { getServerEnv } from "@/lib/env";
import { logSafeWarn } from "@/lib/logger";
import { sanitizeUntrustedText, wrapUntrustedXml } from "@/lib/sanitize";
import {
  GEMINI_INTERACTION_REQUEST_OPTIONS,
  getGeminiClient,
  withGeminiTimeout,
  type GeminiClientLike,
} from "./gemini-client";

const GeneratedQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        prompt: z.string().trim().min(5).max(200),
        expectedAnswerHint: z.string().trim().min(1).max(160),
      }),
    )
    .min(1)
    .max(3),
});

const GradingResultSchema = z.object({
  score: z.number().min(0).max(1),
  decision: z.enum(["pass", "unclear", "fail"]),
  rationale: z.string().trim().min(3).max(240),
});

const QUESTIONS_JSON_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          prompt: { type: "string" },
          expectedAnswerHint: { type: "string" },
        },
        required: ["prompt", "expectedAnswerHint"],
        additionalProperties: false,
      },
    },
  },
  required: ["questions"],
  additionalProperties: false,
} as const;

const GRADING_JSON_SCHEMA = {
  type: "object",
  properties: {
    score: { type: "number" },
    decision: { type: "string", enum: ["pass", "unclear", "fail"] },
    rationale: { type: "string" },
  },
  required: ["score", "decision", "rationale"],
  additionalProperties: false,
} as const;

import { generateQuestionsFallback, gradeAnswersFallback } from "./verification-fallback";

export { generateQuestionsFallback, gradeAnswersFallback } from "./verification-fallback";

export async function generateVerificationQuestions(
  targetItem: ItemRecord,
  clientOverride?: GeminiClientLike | null,
): Promise<VerificationQuestionServer[]> {
  const client = clientOverride !== undefined ? clientOverride : getGeminiClient();
  if (!client) {
    return generateQuestionsFallback(targetItem);
  }

  try {
    const env = getServerEnv();
    const privateSource = [targetItem.privateNote, ...(targetItem.attributes?.privateDetails ?? [])]
      .filter(Boolean)
      .join(" | ");

    const prompt = [
      AI_PROMPTS.verificationQuestionInstruction,
      wrapUntrustedXml("public_title", targetItem.title, 120),
      wrapUntrustedXml("private_facts", privateSource || targetItem.location.name, 500),
    ].join("\n\n");

    const interaction = await withGeminiTimeout(
      client.interactions.create(
        {
          model: env.GEMINI_MODEL,
          system_instruction: AI_PROMPTS.verificationQuestionSystem,
          input: prompt,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: QUESTIONS_JSON_SCHEMA,
          },
          store: false,
        },
        GEMINI_INTERACTION_REQUEST_OPTIONS,
      ),
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error("Empty Gemini verification question response.");
    }
    const parsed = GeneratedQuestionsSchema.parse(JSON.parse(rawText) as unknown);
    return parsed.questions.map((q) => ({
      id: `q-${crypto.randomUUID().slice(0, 8)}`,
      prompt: sanitizeUntrustedText(q.prompt, 200),
      expectedAnswerHint: sanitizeUntrustedText(q.expectedAnswerHint, 160),
    }));
  } catch (error) {
    logSafeWarn(
      "verification-service",
      `Question generation fallback: ${error instanceof Error ? error.message : "unknown"}`,
    );
    return generateQuestionsFallback(targetItem);
  }
}

async function gradeWithGeminiOrFallback(
  session: VerificationSession,
  submissions: VerificationAnswerSubmission[],
  clientOverride?: GeminiClientLike | null,
) {
  const client = clientOverride !== undefined ? clientOverride : getGeminiClient();
  if (!client) {
    return gradeAnswersFallback(session.questions, submissions);
  }

  try {
    const env = getServerEnv();
    const answerMap = new Map(submissions.map((s) => [s.questionId, s.answer]));
    const qaBlocks = session.questions
      .map((q, idx) =>
        [
          `Question ${idx + 1}: ${q.prompt}`,
          `Expected Fact: ${q.expectedAnswerHint}`,
          wrapUntrustedXml(`claimant_answer_${idx + 1}`, answerMap.get(q.id) ?? "(no answer)", 300),
        ].join("\n"),
      )
      .join("\n\n");

    const interaction = await withGeminiTimeout(
      client.interactions.create(
        {
          model: env.GEMINI_MODEL,
          system_instruction: AI_PROMPTS.verificationGradeSystem,
          input: `${AI_PROMPTS.verificationGradeInstruction}\n\n${qaBlocks}`,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: GRADING_JSON_SCHEMA,
          },
          store: false,
        },
        GEMINI_INTERACTION_REQUEST_OPTIONS,
      ),
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error("Empty grading output.");
    }
    return GradingResultSchema.parse(JSON.parse(rawText) as unknown);
  } catch (error) {
    logSafeWarn(
      "verification-service",
      `Grading fallback: ${error instanceof Error ? error.message : "unknown"}`,
    );
    return gradeAnswersFallback(session.questions, submissions);
  }
}

function resolveOutcome(
  grading: { score: number; decision: "pass" | "unclear" | "fail" },
  nextAttempts: number,
  maxAttempts: number,
): VerificationOutcome {
  const { verificationPassScore, verificationManualReviewMinScore } = MATCHING_CONFIG.thresholds;
  if (grading.decision === "pass" && grading.score >= verificationPassScore) {
    return "verified";
  }
  const isBorderlineFinal =
    grading.score >= verificationManualReviewMinScore && nextAttempts >= maxAttempts;
  if (grading.decision === "unclear" || isBorderlineFinal) {
    return "manual_review";
  }
  return nextAttempts >= maxAttempts ? "rejected" : "retry";
}

export async function gradeVerificationAnswers(
  session: VerificationSession,
  submissions: VerificationAnswerSubmission[],
  clientOverride?: GeminiClientLike | null,
  options?: { attemptNumber?: number },
): Promise<{
  outcome: VerificationOutcome;
  score: number;
  rationale: string;
  nextAttempts: number;
}> {
  const nextAttempts = options?.attemptNumber ?? session.attempts + 1;
  const grading = await gradeWithGeminiOrFallback(session, submissions, clientOverride);
  return {
    outcome: resolveOutcome(grading, nextAttempts, session.maxAttempts),
    score: Math.round(grading.score * 1000) / 1000,
    rationale: sanitizeUntrustedText(grading.rationale, 240),
    nextAttempts,
  };
}

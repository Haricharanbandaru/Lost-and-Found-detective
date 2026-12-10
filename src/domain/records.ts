import { z } from "zod";
import { ExtractedAttributesSchema, ITEM_TYPES, LocationSchema, WORKFLOW_STATUSES } from "./base";

export const AuditLogEntrySchema = z.object({
  id: z.string().min(1),
  timestamp: z.string().min(1),
  fromStatus: z.enum(WORKFLOW_STATUSES).nullable(),
  toStatus: z.enum(WORKFLOW_STATUSES),
  actor: z.enum(["system", "gemini-agent", "user", "reviewer"]),
  action: z.string().min(1),
  detail: z.string(),
});

export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

export const ItemRecordSchema = z.object({
  id: z.string().min(1),
  type: z.enum(ITEM_TYPES),
  title: z.string().min(1),
  description: z.string().min(1),
  occurredAt: z.string().min(1),
  location: LocationSchema,
  contactInfo: z.string().min(1),
  privateNote: z.string(),
  imageDataUrl: z.string().nullable(),
  attributes: ExtractedAttributesSchema.nullable(),
  embedding: z.array(z.number()).nullable(),
  analysisSource: z.enum(["gemini", "fallback"]).nullable(),
  status: z.enum(WORKFLOW_STATUSES),
  auditLog: z.array(AuditLogEntrySchema),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type ItemRecord = z.infer<typeof ItemRecordSchema>;

export const MatchBreakdownSchema = z.object({
  attributeScore: z.number(),
  semanticScore: z.number(),
  timeScore: z.number(),
  locationScore: z.number(),
  totalScore: z.number(),
  distanceKm: z.number(),
  timeDiffHours: z.number(),
  reasons: z.array(z.string()),
  usedSemanticFallback: z.boolean(),
});

export type MatchBreakdown = z.infer<typeof MatchBreakdownSchema>;

export const MatchRecordSchema = z.object({
  id: z.string().min(1),
  lostItemId: z.string().min(1),
  foundItemId: z.string().min(1),
  score: z.number(),
  breakdown: MatchBreakdownSchema,
  status: z.enum(WORKFLOW_STATUSES),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type MatchRecord = z.infer<typeof MatchRecordSchema>;

export const VerificationQuestionServerSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().min(1),
  expectedAnswerHint: z.string().min(1),
});

export type VerificationQuestionServer = z.infer<typeof VerificationQuestionServerSchema>;

export const VerificationQuestionPublicSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().min(1),
});

export type VerificationQuestionPublic = z.infer<typeof VerificationQuestionPublicSchema>;

export interface VerificationAnswerSubmission {
  questionId: string;
  answer: string;
}

export type VerificationOutcome = "verified" | "rejected" | "manual_review" | "retry";

export const VerificationSessionSchema = z.object({
  id: z.string().min(1),
  matchId: z.string().min(1),
  targetItemId: z.string().min(1),
  questions: z.array(VerificationQuestionServerSchema),
  attempts: z.number().int().nonnegative(),
  maxAttempts: z.number().int().positive(),
  status: z.enum(["pending", "verified", "rejected", "manual_review"]),
  lastScore: z.number().nullable(),
  lastRationale: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type VerificationSession = z.infer<typeof VerificationSessionSchema>;

export const NotificationRecordSchema = z.object({
  id: z.string().min(1),
  recipientItemId: z.string().min(1),
  matchId: z.string().nullable(),
  title: z.string().min(1),
  message: z.string().min(1),
  read: z.boolean(),
  createdAt: z.string().min(1),
});

export type NotificationRecord = z.infer<typeof NotificationRecordSchema>;

export const RecoveryRecordSchema = z.object({
  id: z.string().min(1),
  matchId: z.string().min(1),
  handoverPoint: z.string().min(1),
  pickupCode: z.string().min(1),
  status: z.enum(["arranged", "closed"]),
  arrangedAt: z.string().min(1),
  closedAt: z.string().nullable(),
});

export type RecoveryRecord = z.infer<typeof RecoveryRecordSchema>;

export const PublicItemViewSchema = z.object({
  id: z.string().min(1),
  type: z.enum(ITEM_TYPES),
  title: z.string().min(1),
  description: z.string().min(1),
  occurredAt: z.string().min(1),
  location: LocationSchema,
  imageDataUrl: z.string().nullable(),
  attributes: ExtractedAttributesSchema.omit({ privateDetails: true }).nullable(),
  analysisSource: z.enum(["gemini", "fallback"]).nullable(),
  status: z.enum(WORKFLOW_STATUSES),
  auditLog: z.array(AuditLogEntrySchema),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type PublicItemView = z.infer<typeof PublicItemViewSchema>;

export function toPublicItem(item: ItemRecord): PublicItemView {
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    description: item.description,
    occurredAt: item.occurredAt,
    location: item.location,
    imageDataUrl: item.imageDataUrl,
    attributes: item.attributes
      ? {
          category: item.attributes.category,
          colour: item.attributes.colour,
          brand: item.attributes.brand,
          marks: item.attributes.marks,
          summary: item.attributes.summary,
        }
      : null,
    analysisSource: item.analysisSource,
    status: item.status,
    auditLog: item.auditLog,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export function toPublicVerificationQuestions(
  questions: VerificationQuestionServer[],
): VerificationQuestionPublic[] {
  return questions.map(({ id, prompt }) => ({ id, prompt }));
}

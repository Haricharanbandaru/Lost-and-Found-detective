import { z } from "zod";
import { MATCHING_CONFIG } from "@/config/matching";
import { parseAndValidateImageDataUrl } from "@/lib/sanitize";

export const ITEM_TYPES = ["lost", "found"] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export const WORKFLOW_STATUSES = [
  "reported",
  "analysed",
  "matched",
  "verifying",
  "verified",
  "rejected",
  "manual_review",
  "notified",
  "recovery_arranged",
  "closed",
] as const;

export type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number];

export const LocationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export type ItemLocation = z.infer<typeof LocationSchema>;

export const ExtractedAttributesSchema = z.object({
  category: z.string().trim().min(1).max(60),
  colour: z.string().trim().min(1).max(60),
  brand: z.string().trim().min(1).max(60),
  marks: z.array(z.string().trim().min(1).max(120)).max(10),
  summary: z.string().trim().min(1).max(300),
  privateDetails: z.array(z.string().trim().min(1).max(160)).max(10),
});

export type ExtractedAttributes = z.infer<typeof ExtractedAttributesSchema>;

export const ImageDataUrlSchema = z
  .string()
  .trim()
  .superRefine((val, ctx) => {
    try {
      parseAndValidateImageDataUrl(val);
    } catch (err) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: err instanceof Error ? err.message : "Invalid image payload.",
      });
    }
  });

export const CreateItemInputSchema = z.object({
  type: z.enum(ITEM_TYPES),
  title: z.string().trim().min(3).max(MATCHING_CONFIG.limits.maxTitleLength),
  description: z.string().trim().min(10).max(MATCHING_CONFIG.limits.maxDescriptionLength),
  occurredAt: z.string().datetime({ offset: true }),
  location: LocationSchema,
  contactInfo: z.string().trim().min(5).max(160),
  privateNote: z
    .string()
    .trim()
    .max(MATCHING_CONFIG.limits.maxPrivateNoteLength)
    .optional()
    .default(""),
  imageDataUrl: ImageDataUrlSchema.optional(),
});

export type CreateItemInput = z.infer<typeof CreateItemInputSchema>;

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  fromStatus: WorkflowStatus | null;
  toStatus: WorkflowStatus;
  actor: "system" | "gemini-agent" | "user" | "reviewer";
  action: string;
  detail: string;
}

export interface ItemRecord {
  id: string;
  type: ItemType;
  title: string;
  description: string;
  occurredAt: string;
  location: ItemLocation;
  contactInfo: string;
  privateNote: string;
  imageDataUrl: string | null;
  attributes: ExtractedAttributes | null;
  embedding: number[] | null;
  analysisSource: "gemini" | "fallback" | null;
  status: WorkflowStatus;
  auditLog: AuditLogEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface MatchBreakdown {
  attributeScore: number;
  semanticScore: number;
  timeScore: number;
  locationScore: number;
  totalScore: number;
  distanceKm: number;
  timeDiffHours: number;
  reasons: string[];
  usedSemanticFallback: boolean;
}

export interface MatchRecord {
  id: string;
  lostItemId: string;
  foundItemId: string;
  score: number;
  breakdown: MatchBreakdown;
  status: WorkflowStatus;
  createdAt: string;
  updatedAt: string;
}

export interface VerificationQuestionServer {
  id: string;
  prompt: string;
  expectedAnswerHint: string;
}

export interface VerificationQuestionPublic {
  id: string;
  prompt: string;
}

export interface VerificationAnswerSubmission {
  questionId: string;
  answer: string;
}

export const SubmitVerificationAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().trim().min(1).max(64),
        answer: z.string().trim().min(1).max(300),
      }),
    )
    .min(1)
    .max(5),
});

export const ArrangeRecoverySchema = z.object({
  handoverPoint: z.string().trim().min(3).max(160).optional(),
  pickupCode: z
    .string()
    .trim()
    .regex(/^[A-Z0-9-]{4,16}$/)
    .optional(),
});

export type VerificationOutcome = "verified" | "rejected" | "manual_review" | "retry";

export interface VerificationSession {
  id: string;
  matchId: string;
  targetItemId: string;
  questions: VerificationQuestionServer[];
  attempts: number;
  maxAttempts: number;
  status: "pending" | "verified" | "rejected" | "manual_review";
  lastScore: number | null;
  lastRationale: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  recipientItemId: string;
  matchId: string | null;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface RecoveryRecord {
  id: string;
  matchId: string;
  handoverPoint: string;
  pickupCode: string;
  status: "arranged" | "closed";
  arrangedAt: string;
  closedAt: string | null;
}

export interface PublicItemView {
  id: string;
  type: ItemType;
  title: string;
  description: string;
  occurredAt: string;
  location: ItemLocation;
  imageDataUrl: string | null;
  attributes: Omit<ExtractedAttributes, "privateDetails"> | null;
  analysisSource: "gemini" | "fallback" | null;
  status: WorkflowStatus;
  auditLog: AuditLogEntry[];
  createdAt: string;
  updatedAt: string;
}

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

import { z } from "zod";
import {
  MatchRecordSchema,
  NotificationRecordSchema,
  PublicItemViewSchema,
  RecoveryRecordSchema,
  VerificationQuestionPublicSchema,
} from "./records";

export const ApiErrorResponseSchema = z.object({
  error: z.string().optional(),
  issues: z
    .array(
      z.object({
        path: z.string().optional(),
        message: z.string().optional(),
      }),
    )
    .optional(),
});

export const ItemsListResponseSchema = z.object({
  items: z.array(PublicItemViewSchema),
});

export const CreateItemResponseSchema = z.object({
  item: z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    status: z.string().min(1),
  }),
  accessToken: z.string().min(1),
});

export const WorkspaceMatchEntrySchema = z.object({
  match: MatchRecordSchema,
  counterpartyItem: PublicItemViewSchema.nullable(),
  counterpartyContact: z.string().nullable(),
  verification: z
    .object({
      status: z.enum(["pending", "verified", "rejected", "manual_review"]),
      attempts: z.number().int().nonnegative(),
      maxAttempts: z.number().int().positive(),
      lastScore: z.number().nullable(),
      lastRationale: z.string().nullable(),
      questions: z.array(VerificationQuestionPublicSchema),
    })
    .nullable(),
  recovery: RecoveryRecordSchema.nullable(),
});

export type WorkspaceMatchEntry = z.infer<typeof WorkspaceMatchEntrySchema>;

export const WorkspaceDataSchema = z.object({
  item: PublicItemViewSchema,
  ownerPrivateInfo: z.object({
    contactInfo: z.string(),
    privateNote: z.string(),
    extractedPrivateDetails: z.array(z.string()),
  }),
  notifications: z.array(NotificationRecordSchema),
  matches: z.array(WorkspaceMatchEntrySchema),
});

export type WorkspaceData = z.infer<typeof WorkspaceDataSchema>;

export const VerifyResponseSchema = z.object({
  outcome: z.enum(["verified", "rejected", "manual_review", "retry"]),
  verification: z.object({
    lastRationale: z.string().nullable(),
  }),
});

export const RecoverArrangeResponseSchema = z.object({
  recovery: RecoveryRecordSchema,
});

import { z } from "zod";
import { MATCHING_CONFIG } from "@/config/matching";
import { parseAndValidateImageDataUrl } from "@/lib/sanitize";
import { ITEM_TYPES, LocationSchema } from "./base";

export * from "./base";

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

export * from "./records";

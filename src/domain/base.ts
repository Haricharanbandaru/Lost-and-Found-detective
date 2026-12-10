import { z } from "zod";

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

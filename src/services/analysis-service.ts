import crypto from "node:crypto";
import {
  AI_PROMPTS,
  CANONICAL_CATEGORIES,
  CATEGORY_KEYWORDS,
  COLOUR_KEYWORDS,
  KNOWN_BRANDS,
} from "@/config/prompts";
import {
  ExtractedAttributesSchema,
  type ExtractedAttributes,
  type ItemType,
} from "@/domain/schemas";
import { getServerEnv } from "@/lib/env";
import { logSafeWarn } from "@/lib/logger";
import {
  parseAndValidateImageDataUrl,
  sanitizeUntrustedText,
  wrapUntrustedXml,
} from "@/lib/sanitize";
import type { LostFoundRepository } from "@/storage/repository";
import {
  GEMINI_INTERACTION_REQUEST_OPTIONS,
  getGeminiClient,
  withGeminiTimeout,
  type GeminiClientLike,
} from "./gemini-client";

const ATTRIBUTES_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    category: { type: "string", enum: [...CANONICAL_CATEGORIES] },
    colour: { type: "string" },
    brand: { type: "string" },
    marks: { type: "array", items: { type: "string" } },
    summary: { type: "string" },
    privateDetails: { type: "array", items: { type: "string" } },
  },
  required: ["category", "colour", "brand", "marks", "summary", "privateDetails"],
  additionalProperties: false,
} as const;

export function canonicalizeCategory(rawCategory: string): string {
  const normalized = rawCategory.trim().toLowerCase();
  if ((CANONICAL_CATEGORIES as readonly string[]).includes(normalized)) {
    return normalized;
  }
  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
    if (words.some((w) => normalized.includes(w))) {
      return cat;
    }
  }
  return "other";
}

export function computeAnalysisContentHash(input: {
  title: string;
  description: string;
  privateNote: string;
  imageDataUrl?: string | null;
}): string {
  const hash = crypto.createHash("sha256");
  hash.update(input.title.trim().toLowerCase());
  hash.update("|");
  hash.update(input.description.trim().toLowerCase());
  hash.update("|");
  hash.update(input.privateNote.trim().toLowerCase());
  hash.update("|");
  hash.update(input.imageDataUrl ?? "");
  return hash.digest("hex");
}

function detectFallbackCategory(combinedLower: string): string {
  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
    if (words.some((w) => combinedLower.includes(w))) {
      return cat;
    }
  }
  return "other";
}

export function extractAttributesFallback(input: {
  title: string;
  description: string;
  privateNote: string;
}): ExtractedAttributes {
  const combined = `${input.title} ${input.description}`.toLowerCase();
  const category = detectFallbackCategory(combined);
  const colour =
    COLOUR_KEYWORDS.find((c) => new RegExp(`\\b${c}\\b`, "i").test(combined)) ?? "unknown";
  const brand = KNOWN_BRANDS.find((b) => combined.includes(b.toLowerCase())) ?? "unbranded";

  const markMatches =
    input.description.match(
      /(?:scratch|scuff|dent|sticker|pin|engraved|crack|tag|patch|initials?)[^.,;]*/gi,
    ) ?? [];
  const marks = markMatches
    .map((m) => sanitizeUntrustedText(m, 100))
    .filter((m) => m.length > 0)
    .slice(0, 5);

  const privateParts = input.privateNote
    .split(/[.;\n]+/)
    .map((s) => sanitizeUntrustedText(s, 140))
    .filter((s) => s.length >= 3)
    .slice(0, 5);

  return ExtractedAttributesSchema.parse({
    category,
    colour,
    brand,
    marks: marks.length > 0 ? marks : ["none noted"],
    summary: sanitizeUntrustedText(`${input.title}. ${input.description}`, 260),
    privateDetails:
      privateParts.length > 0 ? privateParts : ["Reported location and time specifics"],
  });
}

function buildAnalysisInputParts(input: {
  type: ItemType;
  title: string;
  description: string;
  privateNote: string;
  imageDataUrl?: string | null;
}) {
  const promptText = [
    `Analyze this ${input.type} item report and extract structured attributes.`,
    AI_PROMPTS.analysisTaskHeader,
    wrapUntrustedXml("item_title", input.title, 120),
    wrapUntrustedXml("item_description", input.description, 1200),
    input.privateNote
      ? wrapUntrustedXml("reporter_private_note", input.privateNote, 500)
      : "<reporter_private_note></reporter_private_note>",
  ].join("\n\n");

  const parts: Array<
    | { type: "text"; text: string }
    | { type: "image"; data: string; mime_type: "image/jpeg" | "image/png" | "image/webp" }
  > = [{ type: "text", text: promptText }];

  if (input.imageDataUrl) {
    const parsedImage = parseAndValidateImageDataUrl(input.imageDataUrl);
    parts.push({
      type: "image",
      data: parsedImage.base64Data,
      mime_type: parsedImage.mimeType,
    });
  }
  return parts;
}

export async function analyzeItemAttributes(
  input: {
    type: ItemType;
    title: string;
    description: string;
    privateNote: string;
    imageDataUrl?: string | null;
  },
  repo: LostFoundRepository,
  clientOverride?: GeminiClientLike | null,
): Promise<{ attributes: ExtractedAttributes; source: "gemini" | "fallback"; cached: boolean }> {
  const contentHash = computeAnalysisContentHash(input);
  const cached = await repo.getCachedAttributes(contentHash);
  if (cached) {
    return { attributes: cached, source: "gemini", cached: true };
  }

  const client = clientOverride !== undefined ? clientOverride : getGeminiClient();
  if (!client) {
    return { attributes: extractAttributesFallback(input), source: "fallback", cached: false };
  }

  try {
    const env = getServerEnv();
    const interaction = await withGeminiTimeout(
      client.interactions.create(
        {
          model: env.GEMINI_MODEL,
          system_instruction: AI_PROMPTS.analysisSystem,
          input: buildAnalysisInputParts(input),
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: ATTRIBUTES_RESPONSE_JSON_SCHEMA,
          },
          store: false,
        },
        GEMINI_INTERACTION_REQUEST_OPTIONS,
      ),
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error("Empty Gemini output.");
    }
    const rawValidated = ExtractedAttributesSchema.parse(JSON.parse(rawText) as unknown);
    const validated: ExtractedAttributes = {
      ...rawValidated,
      category: canonicalizeCategory(rawValidated.category),
    };
    await repo.setCachedAttributes(contentHash, validated);
    return { attributes: validated, source: "gemini", cached: false };
  } catch (error) {
    logSafeWarn(
      "analysis-service",
      `Falling back to rule-based analysis: ${error instanceof Error ? error.message : "unknown"}`,
    );
    return { attributes: extractAttributesFallback(input), source: "fallback", cached: false };
  }
}

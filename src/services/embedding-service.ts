import crypto from "node:crypto";
import { MATCHING_CONFIG } from "@/config/matching";
import { getServerEnv } from "@/lib/env";
import { logSafeWarn } from "@/lib/logger";
import { parseAndValidateImageDataUrl, sanitizeUntrustedText } from "@/lib/sanitize";
import type { LostFoundRepository } from "@/storage/repository";
import { getGeminiClient, withGeminiTimeout, type GeminiClientLike } from "./gemini-client";

export function buildEmbeddingSourceText(input: {
  title: string;
  description: string;
  category?: string;
  colour?: string;
  brand?: string;
}): string {
  return [
    sanitizeUntrustedText(input.title, MATCHING_CONFIG.limits.maxTitleLength),
    sanitizeUntrustedText(input.description, MATCHING_CONFIG.limits.maxDescriptionLength),
    input.category ? `category:${input.category}` : "",
    input.colour ? `colour:${input.colour}` : "",
    input.brand ? `brand:${input.brand}` : "",
  ]
    .filter(Boolean)
    .join(" | ");
}

export function computeEmbeddingHash(text: string, imageDataUrl?: string | null): string {
  return crypto
    .createHash("sha256")
    .update(text)
    .update("|")
    .update(imageDataUrl ?? "")
    .digest("hex");
}

export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    const a = vecA[i] ?? 0;
    const b = vecB[i] ?? 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  if (normA === 0 || normB === 0) {
    return 0;
  }
  const raw = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(0, Math.min(1, raw));
}

function tokenizeText(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 2),
  );
}

export function tokenOverlapSimilarity(textA: string, textB: string): number {
  const setA = tokenizeText(textA);
  const setB = tokenizeText(textB);
  if (setA.size === 0 || setB.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      intersection += 1;
    }
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function buildEmbeddingParts(
  text: string,
  imageDataUrl?: string | null,
): Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> {
  const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [
    { text },
  ];
  if (imageDataUrl) {
    const parsedImage = parseAndValidateImageDataUrl(imageDataUrl);
    parts.push({ inlineData: { data: parsedImage.base64Data, mimeType: parsedImage.mimeType } });
  }
  return parts;
}

export async function generateItemEmbedding(
  input: {
    title: string;
    description: string;
    category?: string;
    colour?: string;
    brand?: string;
    imageDataUrl?: string | null;
  },
  repo: LostFoundRepository,
  clientOverride?: GeminiClientLike | null,
): Promise<number[] | null> {
  const text = buildEmbeddingSourceText(input);
  const contentHash = computeEmbeddingHash(text, input.imageDataUrl);
  const cached = await repo.getCachedEmbedding(contentHash);
  if (cached) {
    return cached;
  }

  const client = clientOverride !== undefined ? clientOverride : getGeminiClient();
  if (!client) {
    return null;
  }

  try {
    const env = getServerEnv();
    const parts = buildEmbeddingParts(text, input.imageDataUrl);
    const result = await withGeminiTimeout(
      client.models.embedContent({
        model: env.GEMINI_EMBEDDING_MODEL,
        contents: [{ role: "user", parts }],
        config: {
          outputDimensionality: MATCHING_CONFIG.ai.embeddingDimensionality,
          taskType: "SEMANTIC_SIMILARITY",
        },
      }),
    );

    const values = result.embeddings?.[0]?.values;
    if (!values || values.length === 0) {
      return null;
    }
    await repo.setCachedEmbedding(contentHash, values);
    return values;
  } catch (error) {
    logSafeWarn(
      "embedding-service",
      `Embedding fallback active: ${error instanceof Error ? error.message : "unknown"}`,
    );
    return null;
  }
}

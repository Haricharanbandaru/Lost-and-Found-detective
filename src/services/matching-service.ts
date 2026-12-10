import { MATCHING_CONFIG } from "@/config/matching";
import type {
  ExtractedAttributes,
  ItemLocation,
  ItemRecord,
  MatchBreakdown,
} from "@/domain/schemas";
import type { LostFoundRepository } from "@/storage/repository";
import {
  buildEmbeddingSourceText,
  cosineSimilarity,
  generateItemEmbedding,
  tokenOverlapSimilarity,
} from "./embedding-service";
import type { GeminiClientLike } from "./gemini-client";

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(a: ItemLocation, b: ItemLocation): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(MATCHING_CONFIG.prefilter.earthRadiusKm * c * 100) / 100;
}

export function computeLocationScore(
  a: ItemLocation,
  b: ItemLocation,
): { distanceKm: number; score: number } {
  const distanceKm = haversineDistanceKm(a, b);
  const maxKm = MATCHING_CONFIG.prefilter.maxDistanceKm;
  if (distanceKm >= maxKm) {
    return { distanceKm, score: 0 };
  }
  const score = Math.max(0, Math.min(1, 1 - distanceKm / maxKm));
  return { distanceKm, score: Math.round(score * 1000) / 1000 };
}

export function computeTimeDiffHours(isoA: string, isoB: string): number {
  const tA = new Date(isoA).getTime();
  const tB = new Date(isoB).getTime();
  if (Number.isNaN(tA) || Number.isNaN(tB)) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.round((Math.abs(tA - tB) / (1000 * 60 * 60)) * 100) / 100;
}

export function computeTimeScore(
  isoA: string,
  isoB: string,
): { timeDiffHours: number; score: number } {
  const timeDiffHours = computeTimeDiffHours(isoA, isoB);
  const maxHours = MATCHING_CONFIG.prefilter.maxTimeDiffHours;
  if (!Number.isFinite(timeDiffHours) || timeDiffHours >= maxHours) {
    return { timeDiffHours, score: 0 };
  }
  const score = Math.exp(-timeDiffHours / MATCHING_CONFIG.prefilter.timeDecayHalfScaleHours);
  return { timeDiffHours, score: Math.round(score * 1000) / 1000 };
}

function normalizeToken(value: string): string {
  return value.trim().toLowerCase();
}

function tokensMatch(a: string, b: string, ignoredValue: string): boolean {
  const normA = normalizeToken(a);
  const normB = normalizeToken(b);
  if (normA === ignoredValue || normB === ignoredValue) {
    return false;
  }
  return normA === normB || normA.includes(normB) || normB.includes(normA);
}

export function computeAttributeScore(
  attrA: ExtractedAttributes | null,
  attrB: ExtractedAttributes | null,
): { score: number; matchedTraits: string[] } {
  if (!attrA || !attrB) {
    return { score: 0, matchedTraits: [] };
  }

  const w = MATCHING_CONFIG.attributeWeights;
  let points = 0;
  const matchedTraits: string[] = [];

  if (
    normalizeToken(attrA.category) === normalizeToken(attrB.category) &&
    normalizeToken(attrA.category) !== "other"
  ) {
    points += w.category;
    matchedTraits.push(`Same category (${attrA.category})`);
  }
  if (tokensMatch(attrA.colour, attrB.colour, "unknown")) {
    points += w.colour;
    matchedTraits.push(`Matching colour (${attrA.colour})`);
  }
  if (tokensMatch(attrA.brand, attrB.brand, "unbranded")) {
    points += w.brand;
    matchedTraits.push(`Matching brand (${attrA.brand})`);
  }

  const marksSim = tokenOverlapSimilarity(attrA.marks.join(" "), attrB.marks.join(" "));
  if (marksSim > w.minMarksOverlap) {
    points += w.marks * Math.min(1, marksSim * 2);
    matchedTraits.push("Similar distinguishing marks");
  }

  return { score: Math.round(Math.min(1, points) * 1000) / 1000, matchedTraits };
}

function isCompatibleCategory(a: ItemRecord, b: ItemRecord): boolean {
  const catA = normalizeToken(a.attributes?.category ?? "other");
  const catB = normalizeToken(b.attributes?.category ?? "other");
  return catA === "other" || catB === "other" || catA === catB;
}

export function prefilterCandidates(source: ItemRecord, allItems: ItemRecord[]): ItemRecord[] {
  const oppositeType = source.type === "lost" ? "found" : "lost";
  const { maxDistanceKm, maxTimeDiffHours, maxCandidatesForAi } = MATCHING_CONFIG.prefilter;

  return allItems
    .filter((c) => c.id !== source.id && c.type === oppositeType)
    .filter((c) => c.status !== "closed" && c.status !== "rejected")
    .filter((c) => isCompatibleCategory(source, c))
    .map((candidate) => ({
      candidate,
      distanceKm: haversineDistanceKm(source.location, candidate.location),
      timeDiffHours: computeTimeDiffHours(source.occurredAt, candidate.occurredAt),
      quickAttrScore: computeAttributeScore(source.attributes, candidate.attributes).score,
    }))
    .filter(
      ({ distanceKm, timeDiffHours }) =>
        distanceKm <= maxDistanceKm && timeDiffHours <= maxTimeDiffHours,
    )
    .sort((a, b) => b.quickAttrScore - a.quickAttrScore || a.distanceKm - b.distanceKm)
    .slice(0, maxCandidatesForAi)
    .map((entry) => entry.candidate);
}

async function resolveEmbedding(
  item: ItemRecord,
  repo: LostFoundRepository,
  clientOverride?: GeminiClientLike | null,
): Promise<number[] | null> {
  if (item.embedding) {
    return item.embedding;
  }
  return generateItemEmbedding(
    {
      title: item.title,
      description: item.description,
      category: item.attributes?.category,
      colour: item.attributes?.colour,
      brand: item.attributes?.brand,
      imageDataUrl: item.imageDataUrl,
    },
    repo,
    clientOverride,
  );
}

function itemTextForFallback(item: ItemRecord): string {
  return buildEmbeddingSourceText({
    title: item.title,
    description: item.description,
    category: item.attributes?.category,
    colour: item.attributes?.colour,
    brand: item.attributes?.brand,
  });
}

function buildMatchReasons(input: {
  matchedTraits: string[];
  semanticScore: number;
  usedSemanticFallback: boolean;
  distanceKm: number;
  timeDiffHours: number;
}): string[] {
  const reasons = [...input.matchedTraits];
  if (input.semanticScore >= MATCHING_CONFIG.thresholds.reasonDisplaySemanticMin) {
    const pct = Math.round(input.semanticScore * 100);
    reasons.push(
      input.usedSemanticFallback
        ? `Strong keyword overlap (${pct}%)`
        : `High Gemini semantic similarity (${pct}%)`,
    );
  }
  reasons.push(`Reported ${input.distanceKm} km apart`);
  reasons.push(`Reported ${input.timeDiffHours} hours apart`);
  return reasons;
}

export async function scoreCandidateMatch(
  source: ItemRecord,
  candidate: ItemRecord,
  repo: LostFoundRepository,
  clientOverride?: GeminiClientLike | null,
): Promise<MatchBreakdown> {
  const { score: attributeScore, matchedTraits } = computeAttributeScore(
    source.attributes,
    candidate.attributes,
  );
  const { distanceKm, score: locationScore } = computeLocationScore(
    source.location,
    candidate.location,
  );
  const { timeDiffHours, score: timeScore } = computeTimeScore(
    source.occurredAt,
    candidate.occurredAt,
  );

  const [sourceVec, candidateVec] = await Promise.all([
    resolveEmbedding(source, repo, clientOverride),
    resolveEmbedding(candidate, repo, clientOverride),
  ]);

  const hasVectors = Boolean(sourceVec && candidateVec && sourceVec.length === candidateVec.length);
  const rawSemantic = hasVectors
    ? cosineSimilarity(sourceVec!, candidateVec!)
    : tokenOverlapSimilarity(itemTextForFallback(source), itemTextForFallback(candidate));
  const semanticScore = Math.round(rawSemantic * 1000) / 1000;
  const usedSemanticFallback = !hasVectors;

  const { weights } = MATCHING_CONFIG;
  const totalScore =
    Math.round(
      (attributeScore * weights.attribute +
        semanticScore * weights.semantic +
        timeScore * weights.time +
        locationScore * weights.location) *
        1000,
    ) / 1000;

  return {
    attributeScore,
    semanticScore,
    timeScore,
    locationScore,
    totalScore,
    distanceKm,
    timeDiffHours,
    reasons: buildMatchReasons({
      matchedTraits,
      semanticScore,
      usedSemanticFallback,
      distanceKm,
      timeDiffHours,
    }),
    usedSemanticFallback,
  };
}

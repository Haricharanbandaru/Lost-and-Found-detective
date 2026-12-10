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

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Plain Haversine distance in kilometers between two geographic coordinates.
 */
export function haversineDistanceKm(a: ItemLocation, b: ItemLocation): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

/**
 * Converts distance in km into a [0, 1] proximity score using smooth linear decay
 * up to MATCHING_CONFIG.prefilter.maxDistanceKm.
 */
export function computeLocationScore(
  a: ItemLocation,
  b: ItemLocation,
): {
  distanceKm: number;
  score: number;
} {
  const distanceKm = haversineDistanceKm(a, b);
  const maxKm = MATCHING_CONFIG.prefilter.maxDistanceKm;
  if (distanceKm >= maxKm) {
    return { distanceKm, score: 0 };
  }
  const score = Math.max(0, Math.min(1, 1 - distanceKm / maxKm));
  return { distanceKm, score: Math.round(score * 1000) / 1000 };
}

/**
 * Plain absolute time difference in hours between two ISO timestamps.
 */
export function computeTimeDiffHours(isoA: string, isoB: string): number {
  const tA = new Date(isoA).getTime();
  const tB = new Date(isoB).getTime();
  if (Number.isNaN(tA) || Number.isNaN(tB)) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.round((Math.abs(tA - tB) / (1000 * 60 * 60)) * 100) / 100;
}

/**
 * Converts time difference into a [0, 1] proximity score.
 * Within 6 hours => ~0.9+, decaying over maxTimeDiffHours.
 */
export function computeTimeScore(
  isoA: string,
  isoB: string,
): {
  timeDiffHours: number;
  score: number;
} {
  const timeDiffHours = computeTimeDiffHours(isoA, isoB);
  const maxHours = MATCHING_CONFIG.prefilter.maxTimeDiffHours;
  if (!Number.isFinite(timeDiffHours) || timeDiffHours >= maxHours) {
    return { timeDiffHours, score: 0 };
  }
  const score = Math.exp(-timeDiffHours / 72);
  return { timeDiffHours, score: Math.round(score * 1000) / 1000 };
}

function normalizeToken(value: string): string {
  return value.trim().toLowerCase();
}

export function computeAttributeScore(
  attrA: ExtractedAttributes | null,
  attrB: ExtractedAttributes | null,
): { score: number; matchedTraits: string[] } {
  if (!attrA || !attrB) {
    return { score: 0, matchedTraits: [] };
  }

  let points = 0;
  const matchedTraits: string[] = [];

  const catA = normalizeToken(attrA.category);
  const catB = normalizeToken(attrB.category);
  if (catA === catB && catA !== "other") {
    points += 0.45;
    matchedTraits.push(`Same category (${attrA.category})`);
  }

  const colA = normalizeToken(attrA.colour);
  const colB = normalizeToken(attrB.colour);
  if (
    colA !== "unknown" &&
    colB !== "unknown" &&
    (colA === colB || colA.includes(colB) || colB.includes(colA))
  ) {
    points += 0.25;
    matchedTraits.push(`Matching colour (${attrA.colour})`);
  }

  const brandA = normalizeToken(attrA.brand);
  const brandB = normalizeToken(attrB.brand);
  if (
    brandA !== "unbranded" &&
    brandB !== "unbranded" &&
    (brandA === brandB || brandA.includes(brandB) || brandB.includes(brandA))
  ) {
    points += 0.2;
    matchedTraits.push(`Matching brand (${attrA.brand})`);
  }

  const marksSim = tokenOverlapSimilarity(attrA.marks.join(" "), attrB.marks.join(" "));
  if (marksSim > 0.15) {
    points += 0.1 * Math.min(1, marksSim * 2);
    matchedTraits.push("Similar distinguishing marks");
  }

  return {
    score: Math.round(Math.min(1, points) * 1000) / 1000,
    matchedTraits,
  };
}

/**
 * Filters out opposite-type items that are too far apart in space, time, or category
 * BEFORE invoking Gemini embeddings to minimize API calls and latency.
 */
export function prefilterCandidates(source: ItemRecord, allItems: ItemRecord[]): ItemRecord[] {
  const oppositeType = source.type === "lost" ? "found" : "lost";
  const maxKm = MATCHING_CONFIG.prefilter.maxDistanceKm;
  const maxHours = MATCHING_CONFIG.prefilter.maxTimeDiffHours;

  const eligible = allItems
    .filter((candidate) => candidate.id !== source.id && candidate.type === oppositeType)
    .filter((candidate) => candidate.status !== "closed" && candidate.status !== "rejected")
    .map((candidate) => {
      const distanceKm = haversineDistanceKm(source.location, candidate.location);
      const timeDiffHours = computeTimeDiffHours(source.occurredAt, candidate.occurredAt);
      const attr = computeAttributeScore(source.attributes, candidate.attributes);
      return { candidate, distanceKm, timeDiffHours, quickAttrScore: attr.score };
    })
    .filter(({ distanceKm, timeDiffHours }) => distanceKm <= maxKm && timeDiffHours <= maxHours)
    .filter(({ candidate }) => {
      const catA = normalizeToken(source.attributes?.category ?? "other");
      const catB = normalizeToken(candidate.attributes?.category ?? "other");
      return catA === "other" || catB === "other" || catA === catB;
    })
    .sort((a, b) => b.quickAttrScore - a.quickAttrScore || a.distanceKm - b.distanceKm)
    .slice(0, MATCHING_CONFIG.prefilter.maxCandidatesForAi);

  return eligible.map((entry) => entry.candidate);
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

  let sourceVec = source.embedding;
  if (!sourceVec) {
    sourceVec = await generateItemEmbedding(
      {
        title: source.title,
        description: source.description,
        category: source.attributes?.category,
        colour: source.attributes?.colour,
        brand: source.attributes?.brand,
        imageDataUrl: source.imageDataUrl,
      },
      repo,
      clientOverride,
    );
  }

  let candidateVec = candidate.embedding;
  if (!candidateVec) {
    candidateVec = await generateItemEmbedding(
      {
        title: candidate.title,
        description: candidate.description,
        category: candidate.attributes?.category,
        colour: candidate.attributes?.colour,
        brand: candidate.attributes?.brand,
        imageDataUrl: candidate.imageDataUrl,
      },
      repo,
      clientOverride,
    );
  }

  let semanticScore = 0;
  let usedSemanticFallback = false;

  if (sourceVec && candidateVec && sourceVec.length === candidateVec.length) {
    semanticScore = Math.round(cosineSimilarity(sourceVec, candidateVec) * 1000) / 1000;
  } else {
    usedSemanticFallback = true;
    const textA = buildEmbeddingSourceText({
      title: source.title,
      description: source.description,
      category: source.attributes?.category,
      colour: source.attributes?.colour,
      brand: source.attributes?.brand,
    });
    const textB = buildEmbeddingSourceText({
      title: candidate.title,
      description: candidate.description,
      category: candidate.attributes?.category,
      colour: candidate.attributes?.colour,
      brand: candidate.attributes?.brand,
    });
    semanticScore = Math.round(tokenOverlapSimilarity(textA, textB) * 1000) / 1000;
  }

  const { weights } = MATCHING_CONFIG;
  const totalScore =
    Math.round(
      (attributeScore * weights.attribute +
        semanticScore * weights.semantic +
        timeScore * weights.time +
        locationScore * weights.location) *
        1000,
    ) / 1000;

  const reasons = [...matchedTraits];
  if (semanticScore >= 0.5) {
    reasons.push(
      usedSemanticFallback
        ? `Strong keyword overlap (${Math.round(semanticScore * 100)}%)`
        : `High Gemini semantic similarity (${Math.round(semanticScore * 100)}%)`,
    );
  }
  reasons.push(`Reported ${distanceKm} km apart`);
  reasons.push(`Reported ${timeDiffHours} hours apart`);

  return {
    attributeScore,
    semanticScore,
    timeScore,
    locationScore,
    totalScore,
    distanceKm,
    timeDiffHours,
    reasons,
    usedSemanticFallback,
  };
}

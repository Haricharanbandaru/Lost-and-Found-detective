/**
 * Centralized matching weights, thresholds, limits, and service constants.
 */
export const MATCHING_CONFIG = {
  weights: {
    attribute: 0.3,
    semantic: 0.3,
    time: 0.2,
    location: 0.2,
  },
  attributeWeights: {
    category: 0.45,
    colour: 0.25,
    brand: 0.2,
    marks: 0.1,
    minMarksOverlap: 0.15,
  },
  prefilter: {
    maxDistanceKm: 50,
    maxTimeDiffHours: 24 * 30, // 30 days
    maxCandidatesForAi: 8,
    timeDecayHalfScaleHours: 72,
    earthRadiusKm: 6371,
  },
  thresholds: {
    matchScoreMin: 0.45,
    highConfidenceMatch: 0.72,
    verificationPassScore: 0.7,
    verificationManualReviewMinScore: 0.4,
    reasonDisplaySemanticMin: 0.5,
  },
  limits: {
    maxVerificationAttempts: 3,
    maxImageBytes: 1_500_000, // 1.5 MB after compression
    maxImageDataUrlLength: 2_100_000,
    maxSourceImageBytes: 10_000_000,
    maxImageDimensionPx: 1024,
    maxDescriptionLength: 1_200,
    maxTitleLength: 120,
    maxPrivateNoteLength: 500,
    maxAgentWorkflowSteps: 6,
    maxJsonBodyBytes: 32_768,
    maxItemBodyBytes: 2_400_000,
  },
  ai: {
    timeoutMs: 8_000,
    embeddingDimensionality: 768,
  },
  defaults: {
    handoverPoint: "Main Gate Security & Lost Property Desk, IISc Bengaluru",
    locationName: "JRD Tata Memorial Library, Bengaluru",
    lat: 13.0219,
    lng: 77.5671,
  },
} as const;

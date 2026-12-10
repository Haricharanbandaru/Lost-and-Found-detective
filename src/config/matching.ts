/**
 * Centralized matching, pre-filtering, and verification configuration.
 * All score weights and thresholds live in this single file so scoring is transparent and tunable.
 */
export const MATCHING_CONFIG = {
  weights: {
    attribute: 0.3,
    semantic: 0.3,
    time: 0.2,
    location: 0.2,
  },
  prefilter: {
    maxDistanceKm: 50,
    maxTimeDiffHours: 24 * 30, // 30 days
    maxCandidatesForAi: 8,
  },
  thresholds: {
    matchScoreMin: 0.45,
    highConfidenceMatch: 0.72,
    verificationPassScore: 0.7,
    verificationManualReviewMinScore: 0.4,
  },
  limits: {
    maxVerificationAttempts: 3,
    maxImageBytes: 1_500_000, // 1.5 MB after compression
    maxImageDataUrlLength: 2_100_000,
    maxDescriptionLength: 1_200,
    maxTitleLength: 120,
    maxPrivateNoteLength: 500,
  },
  defaults: {
    handoverPoint: "Campus Security & Lost Property Desk (Main Library Lobby)",
  },
} as const;

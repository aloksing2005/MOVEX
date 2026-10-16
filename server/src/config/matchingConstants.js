/**
 * MOVEX — Driver Matching Engine Constants
 *
 * Phase 4 Deterministic Rule-Based Configuration
 *
 * Scored Criteria:
 *   1. Proximity Score (60% weight):
 *      Inverse linear relationship with distance to pickup up to MAX_MATCHING_RADIUS_KM.
 *   2. Rating Score (25% weight):
 *      Driver rating normalized over 5.0 (0-100 scale).
 *   3. Reliability Score (15% weight):
 *      Combined driver acceptanceRate and (1 - cancellationRate) (0-100 scale).
 *
 * NOTE: This is a 100% deterministic, rule-based mathematical model.
 * It does NOT use stochastic selection, black-box heuristics, or AI/ML models.
 */

export const MATCHING_WEIGHTS = Object.freeze({
  PROXIMITY: 0.60,
  RATING: 0.25,
  RELIABILITY: 0.15,
});

export const MATCHING_LIMITS = Object.freeze({
  MAX_MATCHING_RADIUS_KM: 15.0,
  DEFAULT_SCORE_WHEN_NO_COORDINATES: 50.0,
});

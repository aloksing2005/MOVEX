/**
 * MOVEX — Intelligent Ride Recovery & Alternative Mobility Constants
 *
 * Phase 5 Deterministic Rule-Based Configuration
 *
 * Design Principles:
 *  - Deterministic thresholds and weighting adjustments
 *  - Explainable scoring transitions between initial matching and recovery attempts
 *  - Structured alternative mobility recommendation types
 */

export const RECOVERY_LIMITS = Object.freeze({
  MAX_MATCHING_ATTEMPTS: 3,
  MAX_RECOVERY_ATTEMPTS: 3,
  MAX_SERVICE_RADIUS_KM: 15.0,
});

export const RECOVERY_WEIGHTS = Object.freeze({
  // Initial matching strongly emphasizes proximity
  INITIAL: {
    PROXIMITY: 0.60,
    RATING: 0.25,
    RELIABILITY: 0.15,
  },
  // Subsequent recovery attempts boost driver reliability to prevent secondary rejections
  RECOVERY: {
    PROXIMITY: 0.40,
    RATING: 0.25,
    RELIABILITY: 0.35,
  },
});

export const ALTERNATIVE_TYPES = Object.freeze({
  DIFFERENT_VEHICLE: 'DIFFERENT_VEHICLE',
  RETRY_LATER: 'RETRY_LATER',
  SCHEDULED_RIDE: 'SCHEDULED_RIDE',
  SHARED_RIDE: 'SHARED_RIDE',
});

export const RECOVERY_ACTIONS = Object.freeze({
  RETRY_MATCHING: 'RETRY_MATCHING',
  ALTERNATIVE_OPTIONS: 'ALTERNATIVE_OPTIONS',
  EXHAUSTED: 'EXHAUSTED',
});

export const RECOVERY_STATES = Object.freeze({
  SEARCHING: 'SEARCHING',
  RETRYING: 'RETRYING',
  ALTERNATIVES_OFFERED: 'ALTERNATIVES_OFFERED',
  EXHAUSTED: 'EXHAUSTED',
});

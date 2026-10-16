/**
 * MOVEX — Fare Configuration & Constants
 *
 * Defines vehicle categories, base rates, per-km rates, and estimation rules.
 * All numbers are centralized here rather than scattered across controllers.
 */

export const VEHICLE_CATEGORIES = Object.freeze({
  BIKE: 'BIKE',
  AUTO: 'AUTO',
  CAB: 'CAB',
});

export const VEHICLE_CATEGORY_LIST = Object.values(VEHICLE_CATEGORIES);

/**
 * Deterministic pricing configuration per vehicle category.
 * - baseFare: Fixed cost covering the base distance
 * - baseDistanceKm: Distance included in the base fare
 * - perKmRate: Charge per kilometer after base distance
 * - minimumFare: Absolute minimum ride charge
 * - avgSpeedKmh: Average urban travel speed used for duration estimation
 */
export const FARE_CONFIG = Object.freeze({
  [VEHICLE_CATEGORIES.BIKE]: {
    name: 'MOVEX Bike',
    baseFare: 25,
    baseDistanceKm: 1.5,
    perKmRate: 9,
    minimumFare: 30,
    avgSpeedKmh: 30,
    capacity: '1 Passenger',
    description: 'Fastest through traffic for solo travellers',
  },
  [VEHICLE_CATEGORIES.AUTO]: {
    name: 'MOVEX Auto',
    baseFare: 40,
    baseDistanceKm: 2.0,
    perKmRate: 13,
    minimumFare: 50,
    avgSpeedKmh: 24,
    capacity: '3 Passengers',
    description: 'Convenient and economical for daily commutes',
  },
  [VEHICLE_CATEGORIES.CAB]: {
    name: 'MOVEX Cab',
    baseFare: 75,
    baseDistanceKm: 2.5,
    perKmRate: 19,
    minimumFare: 90,
    avgSpeedKmh: 32,
    capacity: '4 Passengers',
    description: 'Comfortable air-conditioned city travel',
  },
});

/**
 * Constraints on ride distance and duration for validation
 */
export const RIDE_LIMITS = Object.freeze({
  MIN_DISTANCE_KM: 0.5,
  MAX_DISTANCE_KM: 150,
  ROAD_DETOUR_FACTOR: 1.25, // Multiplier for straight-line Haversine to simulate road curvature
  DEFAULT_PROTOTYPE_DISTANCE_KM: 6.5, // Standard sample distance when text addresses have no coordinates
});

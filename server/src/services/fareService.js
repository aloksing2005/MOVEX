/**
 * MOVEX — Fare Estimation Service
 *
 * Provides deterministic calculation of estimated distance, travel duration,
 * and fares across vehicle categories.
 *
 * NOTE: This is a transparent, deterministic mathematical model using published
 * platform rates. It does not use stochastic simulation or opaque algorithms.
 */

import {
  VEHICLE_CATEGORIES,
  VEHICLE_CATEGORY_LIST,
  FARE_CONFIG,
  RIDE_LIMITS,
} from '../config/fareConstants.js';
import { AppError } from '../utils/AppError.js';

/**
 * Calculates straight-line great-circle distance between two GPS coordinates
 * using the Haversine formula, scaled by a road curvature detour factor.
 *
 * @param {number} lat1
 * @param {number} lon1
 * @param {number} lat2
 * @param {number} lon2
 * @returns {number} Distance in kilometers (rounded to 1 decimal place)
 */
export function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in kilometers

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const straightLine = R * c;

  // Apply urban road network factor to account for turns and non-linear paths
  const roadDistance = straightLine * RIDE_LIMITS.ROAD_DETOUR_FACTOR;

  return Math.round(roadDistance * 10) / 10;
}

/**
 * Resolves distance between pickup and destination.
 * Supports:
 *  1. Lat/Lon coordinates on both endpoints
 *  2. Explicitly supplied distanceKm
 *  3. Fallback demo prototype distance when only address text is provided
 *
 * @param {object} pickup
 * @param {object} destination
 * @param {number} [manualDistanceKm]
 * @returns {{ distanceKm: number, isPrototypeDistance: boolean }}
 */
export function resolveDistance(pickup, destination, manualDistanceKm) {
  if (manualDistanceKm !== undefined && manualDistanceKm !== null) {
    const d = Number(manualDistanceKm);
    if (isNaN(d) || d < RIDE_LIMITS.MIN_DISTANCE_KM || d > RIDE_LIMITS.MAX_DISTANCE_KM) {
      throw new AppError(
        `Distance must be between ${RIDE_LIMITS.MIN_DISTANCE_KM} km and ${RIDE_LIMITS.MAX_DISTANCE_KM} km.`,
        400,
      );
    }
    return { distanceKm: Math.round(d * 10) / 10, isPrototypeDistance: false };
  }

  const hasPickupCoords =
    pickup &&
    typeof pickup.latitude === 'number' &&
    typeof pickup.longitude === 'number' &&
    !isNaN(pickup.latitude) &&
    !isNaN(pickup.longitude);

  const hasDestCoords =
    destination &&
    typeof destination.latitude === 'number' &&
    typeof destination.longitude === 'number' &&
    !isNaN(destination.latitude) &&
    !isNaN(destination.longitude);

  if (hasPickupCoords && hasDestCoords) {
    const d = calculateHaversineDistance(
      pickup.latitude,
      pickup.longitude,
      destination.latitude,
      destination.longitude,
    );

    const bounded = Math.max(
      RIDE_LIMITS.MIN_DISTANCE_KM,
      Math.min(RIDE_LIMITS.MAX_DISTANCE_KM, d),
    );

    return { distanceKm: bounded, isPrototypeDistance: false };
  }

  // Prototype fallback when no coordinates are supplied
  return {
    distanceKm: RIDE_LIMITS.DEFAULT_PROTOTYPE_DISTANCE_KM,
    isPrototypeDistance: true,
  };
}

/**
 * Calculates fare for a given vehicle category and distance.
 *
 * @param {string} category - 'BIKE', 'AUTO', or 'CAB'
 * @param {number} distanceKm
 * @returns {{ fare: number, durationMinutes: number, breakdown: object }}
 */
export function calculateFareForCategory(category, distanceKm) {
  const config = FARE_CONFIG[category];
  if (!config) {
    throw new AppError(
      `Invalid vehicle category '${category}'. Allowed categories: ${VEHICLE_CATEGORY_LIST.join(', ')}`,
      400,
    );
  }

  const distance = Math.max(RIDE_LIMITS.MIN_DISTANCE_KM, Number(distanceKm));

  let fare = config.baseFare;
  let distanceCharge = 0;

  if (distance > config.baseDistanceKm) {
    const extraKm = distance - config.baseDistanceKm;
    distanceCharge = extraKm * config.perKmRate;
    fare += distanceCharge;
  }

  // Ensure minimum fare threshold
  const finalFare = Math.round(Math.max(fare, config.minimumFare));

  // Estimate duration based on average city speed
  const durationHours = distance / config.avgSpeedKmh;
  const durationMinutes = Math.max(5, Math.round(durationHours * 60));

  return {
    category,
    name: config.name,
    capacity: config.capacity,
    estimatedFare: finalFare,
    estimatedDuration: durationMinutes,
    estimatedDistance: distance,
    breakdown: {
      baseFare: config.baseFare,
      baseDistanceKm: config.baseDistanceKm,
      perKmRate: config.perKmRate,
      minimumFare: config.minimumFare,
      distanceCharge: Math.round(distanceCharge * 100) / 100,
    },
  };
}

export function validateLocationReferences(loc, fieldName = 'Location') {
  if (!loc) return;

  if (typeof loc !== 'object' || Array.isArray(loc)) {
    throw new AppError(`${fieldName} must be a valid location object.`, 400);
  }

  if (loc.landmark !== undefined && loc.landmark !== null) {
    if (typeof loc.landmark !== 'string') {
      throw new AppError(`${fieldName} landmark must be a text string.`, 400);
    }
    if (loc.landmark.trim().length > 150) {
      throw new AppError(`${fieldName} landmark must not exceed 150 characters.`, 400);
    }
  }

  if (loc.locality !== undefined && loc.locality !== null) {
    if (typeof loc.locality !== 'string') {
      throw new AppError(`${fieldName} locality must be a text string.`, 400);
    }
    if (loc.locality.trim().length > 100) {
      throw new AppError(`${fieldName} locality must not exceed 100 characters.`, 400);
    }
  }

  if (loc.instructions !== undefined && loc.instructions !== null) {
    if (typeof loc.instructions !== 'string') {
      throw new AppError(`${fieldName} instructions must be a text string.`, 400);
    }
    if (loc.instructions.trim().length > 250) {
      throw new AppError(`${fieldName} instructions must not exceed 250 characters.`, 400);
    }
  }
}

/**
 * Generates fare estimates for all vehicle categories for a given trip.
 *
 * @param {object} params
 * @param {object} params.pickup
 * @param {object} params.destination
 * @param {number} [params.distanceKm]
 * @param {string} [params.vehicleCategory]
 * @param {string} [params.serviceAreaType]
 * @param {string} [params.serviceMode]
 * @returns {object}
 */
export function getFareEstimates({
  pickup,
  destination,
  distanceKm,
  vehicleCategory,
  serviceAreaType,
  serviceMode,
  bookingType,
  scheduledPickupTime,
}) {
  if (!pickup || typeof pickup !== 'object' || Array.isArray(pickup)) {
    throw new AppError('Pickup location must be an object with an address.', 400);
  }
  if (!destination || typeof destination !== 'object' || Array.isArray(destination)) {
    throw new AppError('Destination location must be an object with an address.', 400);
  }
  if (!pickup.address || typeof pickup.address !== 'string' || !pickup.address.trim()) {
    throw new AppError('Pickup location address is required.', 400);
  }
  if (pickup.address.trim().length < 3 || pickup.address.trim().length > 200) {
    throw new AppError('Pickup address must be between 3 and 200 characters.', 400);
  }
  if (!destination.address || typeof destination.address !== 'string' || !destination.address.trim()) {
    throw new AppError('Destination location address is required.', 400);
  }
  if (destination.address.trim().length < 3 || destination.address.trim().length > 200) {
    throw new AppError('Destination address must be between 3 and 200 characters.', 400);
  }

  // Validate location reference fields
  validateLocationReferences(pickup, 'Pickup');
  validateLocationReferences(destination, 'Destination');

  // Check for conflicting service area classifications
  if (
    serviceAreaType !== undefined &&
    serviceAreaType !== null &&
    serviceMode !== undefined &&
    serviceMode !== null
  ) {
    const satNorm = String(serviceAreaType).trim().toUpperCase();
    const smNorm = String(serviceMode).trim().toUpperCase();
    if (satNorm !== smNorm) {
      throw new AppError(
        `Conflicting service area classifications: 'serviceAreaType' ('${serviceAreaType}') does not match 'serviceMode' ('${serviceMode}').`,
        400,
      );
    }
  }

  // Validate service area type if provided
  const rawMode = serviceAreaType !== undefined ? serviceAreaType : serviceMode;
  let resolvedServiceMode = 'CITY';
  if (rawMode !== undefined && rawMode !== null) {
    const modeUpper = String(rawMode).trim().toUpperCase();
    if (!['CITY', 'SMALL_TOWN', 'RURAL'].includes(modeUpper)) {
      const fieldName = serviceAreaType !== undefined ? 'service area type' : 'service mode';
      throw new AppError(
        `Invalid ${fieldName} '${rawMode}'. Allowed modes: CITY, SMALL_TOWN, RURAL`,
        400,
      );
    }
    resolvedServiceMode = modeUpper;
  }

  // Validate booking type if provided
  let resolvedBookingType = 'IMMEDIATE';
  if (bookingType !== undefined && bookingType !== null) {
    const btUpper = String(bookingType).trim().toUpperCase();
    if (!['IMMEDIATE', 'SCHEDULED'].includes(btUpper)) {
      throw new AppError(
        `Invalid booking type '${bookingType}'. Allowed types: IMMEDIATE, SCHEDULED`,
        400,
      );
    }
    resolvedBookingType = btUpper;
  }

  // Validate coordinates if provided
  if (pickup.latitude !== undefined && pickup.latitude !== null) {
    if (typeof pickup.latitude === 'boolean') {
      throw new AppError('Pickup latitude must be a number between -90 and 90.', 400);
    }
    const lat = Number(pickup.latitude);
    if (isNaN(lat) || lat < -90 || lat > 90) {
      throw new AppError('Pickup latitude must be a number between -90 and 90.', 400);
    }
  }
  if (pickup.longitude !== undefined && pickup.longitude !== null) {
    if (typeof pickup.longitude === 'boolean') {
      throw new AppError('Pickup longitude must be a number between -180 and 180.', 400);
    }
    const lon = Number(pickup.longitude);
    if (isNaN(lon) || lon < -180 || lon > 180) {
      throw new AppError('Pickup longitude must be a number between -180 and 180.', 400);
    }
  }
  if (destination.latitude !== undefined && destination.latitude !== null) {
    if (typeof destination.latitude === 'boolean') {
      throw new AppError('Destination latitude must be a number between -90 and 90.', 400);
    }
    const lat = Number(destination.latitude);
    if (isNaN(lat) || lat < -90 || lat > 90) {
      throw new AppError('Destination latitude must be a number between -90 and 90.', 400);
    }
  }
  if (destination.longitude !== undefined && destination.longitude !== null) {
    if (typeof destination.longitude === 'boolean') {
      throw new AppError('Destination longitude must be a number between -180 and 180.', 400);
    }
    const lon = Number(destination.longitude);
    if (isNaN(lon) || lon < -180 || lon > 180) {
      throw new AppError('Destination longitude must be a number between -180 and 180.', 400);
    }
  }

  const { distanceKm: resolvedDistance, isPrototypeDistance } = resolveDistance(
    pickup,
    destination,
    distanceKm,
  );

  const estimates = {};
  for (const cat of VEHICLE_CATEGORY_LIST) {
    estimates[cat] = calculateFareForCategory(cat, resolvedDistance);
  }

  const result = {
    pickup: {
      address: pickup.address.trim(),
      landmark: pickup.landmark ? pickup.landmark.trim() : null,
      locality: pickup.locality ? pickup.locality.trim() : null,
      instructions: pickup.instructions ? pickup.instructions.trim() : null,
      latitude: pickup.latitude ?? null,
      longitude: pickup.longitude ?? null,
    },
    destination: {
      address: destination.address.trim(),
      landmark: destination.landmark ? destination.landmark.trim() : null,
      locality: destination.locality ? destination.locality.trim() : null,
      instructions: destination.instructions ? destination.instructions.trim() : null,
      latitude: destination.latitude ?? null,
      longitude: destination.longitude ?? null,
    },
    serviceAreaType: resolvedServiceMode,
    serviceMode: resolvedServiceMode,
    bookingType: resolvedBookingType,
    scheduledPickupTime: scheduledPickupTime || null,
    estimatedDistance: resolvedDistance,
    isPrototypeDistance,
    distanceType: isPrototypeDistance ? 'PROTOTYPE_FALLBACK' : 'COORDINATE_GEOMETRY',
    note: isPrototypeDistance
      ? 'Estimated distance based on prototype benchmark (6.5 km) because coordinates were not supplied. Not a verified road route distance.'
      : 'Distance calculated via coordinate geometry with urban route curvature factor.',
    estimates,
  };

  if (vehicleCategory) {
    const upperCategory = vehicleCategory.toUpperCase();
    if (!VEHICLE_CATEGORY_LIST.includes(upperCategory)) {
      throw new AppError(
        `Invalid vehicle category '${vehicleCategory}'. Allowed categories: ${VEHICLE_CATEGORY_LIST.join(', ')}`,
        400,
      );
    }
    result.selected = estimates[upperCategory];
  }

  return result;
}

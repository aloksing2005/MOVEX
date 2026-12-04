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
  PARCEL_LIMITS,
  SERVICE_TYPES,
  SERVICE_TYPE_LIST,
  normalizeVehicleCategory,
} from '../config/fareConstants.js';
import { AppError } from '../utils/AppError.js';
import { calculateRoadRoute } from './routingService.js';
import { config } from '../config/env.js';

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
 *  1. Explicitly supplied manualDistanceKm
 *  2. Opt-in road routing when config.routingServiceUrl is configured
 *  3. Fallback to Haversine * detour factor when routing is unavailable or fails
 *  4. Fallback demo prototype distance when coordinates are absent
 *
 * @param {object} pickup
 * @param {object} destination
 * @param {number} [manualDistanceKm]
 * @param {object} [options]
 * @param {string} [options.baseUrl] - Base URL of routing engine (overrides config.routingServiceUrl)
 * @param {number} [options.timeoutMs] - Request timeout in milliseconds
 * @param {Function} [options.fetchFn] - Custom fetch function for dependency injection / mocking
 * @param {boolean} [options.useRouting] - Set to false to disable routing lookup explicitly
 * @returns {object|Promise<object>} Distance resolution object (or Thenable Promise when async routing is invoked)
 */
export function resolveDistance(pickup, destination, manualDistanceKm, options = {}) {
  if (manualDistanceKm !== undefined && manualDistanceKm !== null) {
    const d = Number(manualDistanceKm);
    if (isNaN(d) || d < RIDE_LIMITS.MIN_DISTANCE_KM || d > RIDE_LIMITS.MAX_DISTANCE_KM) {
      throw new AppError(
        `Distance must be between ${RIDE_LIMITS.MIN_DISTANCE_KM} km and ${RIDE_LIMITS.MAX_DISTANCE_KM} km.`,
        400,
      );
    }
    return {
      distanceKm: Math.round(d * 10) / 10,
      isPrototypeDistance: false,
      source: 'MANUAL',
      distanceType: 'MANUAL',
      fallback: false,
      geometry: null,
    };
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

  const strictRoadRouting = options.strictRoadRouting === true;
  const rawBaseUrl = options.baseUrl ?? config.routingServiceUrl;
  const isRoutingConfigured = Boolean(
    rawBaseUrl && typeof rawBaseUrl === 'string' && rawBaseUrl.trim(),
  );
  const isRoutingEnabled = options.useRouting !== false && isRoutingConfigured;

  if (!hasPickupCoords || !hasDestCoords) {
    if (strictRoadRouting) {
      return {
        distanceKm: null,
        durationMinutes: null,
        isPrototypeDistance: false,
        routeUnavailable: true,
        routeStatus: 'COORDINATES_REQUIRED',
        source: 'ROUTE_UNAVAILABLE',
        distanceType: 'ROUTE_UNAVAILABLE',
        fallback: false,
        geometry: null,
        alternativeRoutes: [],
      };
    }

    return {
      distanceKm: RIDE_LIMITS.DEFAULT_PROTOTYPE_DISTANCE_KM,
      isPrototypeDistance: true,
      source: 'PROTOTYPE_FALLBACK',
      distanceType: 'PROTOTYPE_FALLBACK',
      fallback: true,
      geometry: null,
    };
  }

  const buildUnavailableResult = (reason, isSameLocation = false) => ({
    distanceKm: isSameLocation ? 0 : null,
    durationMinutes: isSameLocation ? 0 : null,
    isPrototypeDistance: false,
    isSameLocation,
    routeUnavailable: true,
    routeStatus: reason || 'ROUTING_UNAVAILABLE',
    source: isSameLocation ? 'SAME_LOCATION' : 'ROUTE_UNAVAILABLE',
    distanceType: isSameLocation ? 'SAME_LOCATION' : 'ROUTE_UNAVAILABLE',
    fallback: false,
    geometry: null,
    alternativeRoutes: [],
  });

  if (strictRoadRouting && !isRoutingEnabled) {
    return buildUnavailableResult('ROUTING_NOT_CONFIGURED', false);
  }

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

  const fallbackResult = {
    distanceKm: bounded,
    isPrototypeDistance: false,
    source: 'HAVERSINE_DETOUR',
    distanceType: 'COORDINATE_GEOMETRY',
    fallback: true,
    geometry: null,
  };

  if (!isRoutingEnabled) {
    return fallbackResult;
  }

  const promise = (async () => {
    try {
      const roadRoute = await calculateRoadRoute(
        { latitude: pickup.latitude, longitude: pickup.longitude },
        { latitude: destination.latitude, longitude: destination.longitude },
        {
          baseUrl: rawBaseUrl,
          timeoutMs: options.timeoutMs,
          fetchFn: options.fetchFn,
          routeIndex: options.routeIndex,
          maxDistanceKm: options.maxDistanceKm,
        },
      );

      if (roadRoute?.isSameLocation) {
        return strictRoadRouting
          ? buildUnavailableResult('SAME_ORIGIN_DESTINATION', true)
          : fallbackResult;
      }

      if (
        roadRoute &&
        roadRoute.success === true &&
        !roadRoute.fallback &&
        typeof roadRoute.distanceKm === 'number' &&
        !isNaN(roadRoute.distanceKm)
      ) {
        return {
          distanceKm: roadRoute.distanceKm,
          durationMinutes: roadRoute.durationMinutes,
          geometry: roadRoute.geometry || null,
          alternativeRoutes: roadRoute.alternativeRoutes || [],
          selectedRouteIndex: roadRoute.selectedRouteIndex ?? 0,
          routeSummary: roadRoute.routeSummary || '',
          provider: roadRoute.provider || 'OSRM (OpenStreetMap)',
          isPrototypeDistance: false,
          routeUnavailable: false,
          source: 'OSRM',
          distanceType: 'ROAD_ROUTING',
          fallback: false,
        };
      }
      return strictRoadRouting
        ? buildUnavailableResult(roadRoute?.reason || 'NO_ROUTE_FOUND', false)
        : fallbackResult;
    } catch {
      return strictRoadRouting
        ? buildUnavailableResult('ROUTING_ERROR', false)
        : fallbackResult;
    }
  })();

  if (strictRoadRouting) {
    return promise;
  }

  Object.assign(promise, fallbackResult);
  return promise;
}

/**
 * Explicit async variant of resolveDistance.
 */
export async function resolveRouteDistance(pickup, destination, manualDistanceKm, options = {}) {
  return await resolveDistance(pickup, destination, manualDistanceKm, options);
}

/**
 * Calculates fare for a given vehicle category and distance.
 *
 * @param {string} category - 'BIKE', 'AUTO', or 'CAB'
 * @param {number} distanceKm
 * @returns {{ fare: number, durationMinutes: number, breakdown: object }}
 */
export function calculateFareForCategory(category, distanceKm) {
  const normCategory = normalizeVehicleCategory(category);
  const config = normCategory ? FARE_CONFIG[normCategory] : null;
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

  const result = {
    category: normCategory,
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

  if (normCategory === VEHICLE_CATEGORIES.AUTO) {
    result.fareMode = 'INDICATIVE_ESTIMATE_ONLY';
    result.isPayableFare = false;
    result.legalNotice =
      'NON-METER ESTIMATE: MOVEX GPS fare calculation is indicative for passenger planning only and cannot be charged as a payable fare without an RTA-calibrated meter under MPMVR 1994 Rules 106–112.';
  } else if (normCategory === VEHICLE_CATEGORIES.CAB) {
    result.fareMode = 'DEMO_COMMERCIAL_ESTIMATE';
    result.isPayableFare = false;
    result.legalNotice =
      'DEMO ESTIMATE: MOVEX Cab commercial operation is gated pending Madhya Pradesh STA aggregator licensing and vehicle permit verification under Sections 66 & 74 of the Motor Vehicles Act, 1988.';
  }

  return result;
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
  serviceType,
  serviceAreaType,
  serviceMode,
  bookingType,
  scheduledPickupTime,
  routingOptions,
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
    if (!['CITY', 'SMALL_TOWN', 'RURAL', 'INTERCITY', 'CARPOOL'].includes(modeUpper)) {
      const fieldName = serviceAreaType !== undefined ? 'service area type' : 'service mode';
      throw new AppError(
        `Invalid ${fieldName} '${rawMode}'. Allowed modes: CITY, SMALL_TOWN, RURAL, INTERCITY, CARPOOL`,
        400,
      );
    }
    resolvedServiceMode = modeUpper;
  }

  // Validate service type (RIDE, ROOM_SHIFTING, PARCEL)
  let resolvedServiceType = SERVICE_TYPES.RIDE;
  if (serviceType !== undefined && serviceType !== null) {
    const stUpper = String(serviceType).trim().toUpperCase();
    if (!SERVICE_TYPE_LIST.includes(stUpper)) {
      throw new AppError(
        `Invalid service type '${serviceType}'. Allowed types: ${SERVICE_TYPE_LIST.join(', ')}`,
        400,
      );
    }
    resolvedServiceType = stUpper;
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

  // Validate vehicle category eagerly if provided
  const normCategory = vehicleCategory ? normalizeVehicleCategory(vehicleCategory) : null;
  if (vehicleCategory && (!normCategory || !VEHICLE_CATEGORY_LIST.includes(normCategory))) {
    throw new AppError(
      `Invalid vehicle category '${vehicleCategory}'. Allowed categories: ${VEHICLE_CATEGORY_LIST.join(', ')}`,
      400,
    );
  }

  const distanceResolution = resolveDistance(
    pickup,
    destination,
    distanceKm,
    routingOptions || {},
  );

  const buildEstimateResponse = (resolved) => {
    const resolvedDistance = resolved.distanceKm;
    const isPrototypeDistance = Boolean(resolved.isPrototypeDistance);
    const distanceType = resolved.distanceType;

    if (resolved.routeUnavailable) {
      return {
        serviceType: resolvedServiceType,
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
        estimatedDistance: resolved.isSameLocation ? 0 : null,
        estimatedDuration: resolved.isSameLocation ? 0 : null,
        routeUnavailable: true,
        isSameLocation: Boolean(resolved.isSameLocation),
        routeStatus: resolved.routeStatus || 'ROUTE_UNAVAILABLE',
        isPrototypeDistance: false,
        distanceType: distanceType || 'ROUTE_UNAVAILABLE',
        distanceLabel: 'Route distance unavailable',
        routingProvider: resolved.provider || 'OSRM (OpenStreetMap)',
        note: resolved.isSameLocation
          ? 'Route distance unavailable: pickup and destination refer to the same location.'
          : 'Route distance unavailable. Unable to retrieve a verified road route between these locations.',
        estimates: {},
        alternativeRoutes: [],
        geometry: null,
        selected: null,
      };
    }

    // Enforce truck parcel distance limit if vehicle was explicitly requested
    if (
      resolvedServiceType === SERVICE_TYPES.PARCEL &&
      normCategory === VEHICLE_CATEGORIES.MINI_TRUCK &&
      resolvedDistance > PARCEL_LIMITS.TRUCK_MAX_DISTANCE_KM
    ) {
      throw new AppError(
        `Truck parcel delivery is limited to a maximum route distance of ${PARCEL_LIMITS.TRUCK_MAX_DISTANCE_KM} km. Calculated route distance is ${resolvedDistance} km.`,
        400,
      );
    }

    const estimates = {};
    for (const cat of VEHICLE_CATEGORY_LIST) {
      const catConfig = FARE_CONFIG[cat];
      const isEligible = catConfig?.eligibleServices
        ? catConfig.eligibleServices.includes(resolvedServiceType)
        : true;
      if (isEligible) {
        // Truck parcel delivery is restricted to maximum 50 km
        if (
          resolvedServiceType === SERVICE_TYPES.PARCEL &&
          cat === VEHICLE_CATEGORIES.MINI_TRUCK &&
          resolvedDistance > PARCEL_LIMITS.TRUCK_MAX_DISTANCE_KM
        ) {
          continue;
        }
        estimates[cat] = calculateFareForCategory(cat, resolvedDistance);
      }
    }

    const note = isPrototypeDistance
      ? 'Estimated distance based on prototype benchmark (6.5 km) because coordinates were not supplied. Not a verified road route distance.'
      : resolved.source === 'OSRM'
      ? 'Estimated distance calculated via verified OSRM road network routing. Confirmed travelled distance is finalized upon trip completion.'
      : 'Distance calculated via coordinate geometry with urban route curvature factor.';

    const result = {
      serviceType: resolvedServiceType,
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
      estimatedDuration:
        typeof resolved.durationMinutes === 'number' ? resolved.durationMinutes : undefined,
      routeUnavailable: false,
      isPrototypeDistance,
      distanceType,
      distanceLabel:
        resolved.source === 'OSRM'
          ? 'Estimated road distance'
          : resolved.source === 'MANUAL'
          ? 'Manual distance override'
          : 'Estimated coordinate distance',
      routingProvider: resolved.provider || (resolved.source === 'OSRM' ? 'OSRM (OpenStreetMap)' : null),
      routeSummary: resolved.routeSummary || null,
      selectedRouteIndex: resolved.selectedRouteIndex ?? 0,
      alternativeRoutes: Array.isArray(resolved.alternativeRoutes)
        ? resolved.alternativeRoutes
        : [],
      note,
      estimates,
    };

    if (resolved.geometry !== undefined && resolved.geometry !== null) {
      result.geometry = resolved.geometry;
    }

    if (normCategory) {
      result.selected = estimates[normCategory] || calculateFareForCategory(normCategory, resolvedDistance);
    }

    return result;
  };

  if (typeof distanceResolution?.then !== 'function') {
    return buildEstimateResponse(distanceResolution);
  }

  const syncFallback = buildEstimateResponse(distanceResolution);
  const promise = (async () => {
    try {
      const resolved = await distanceResolution;
      return buildEstimateResponse(resolved);
    } catch {
      return syncFallback;
    }
  })();

  Object.assign(promise, syncFallback);
  return promise;
}

/**
 * Explicit async variant of getFareEstimates.
 */
export async function getFareEstimatesAsync(params) {
  return await getFareEstimates(params);
}

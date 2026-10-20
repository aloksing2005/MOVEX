/**
 * MOVEX — Road Routing Service (Phase 10.1 / Phase 10.2A Hardened)
 *
 * Isolated backend service for querying an OSRM-compatible routing engine.
 * Computes road-following distance (km), estimated duration (minutes),
 * and Leaflet-compatible polyline geometry ([lat, lon] coordinates).
 *
 * Safety & Resilience Guarantees:
 * - 100% opt-in: Only queries when a routing endpoint is explicitly configured.
 * - Explicit URL validation: Only http: and https: protocols accepted. Unsupported
 *   protocols (e.g. ftp:, file:) and malformed URLs rejected before invoking fetch.
 * - Strict timeout: All HTTP calls are hard-capped at 2,500ms via AbortController.
 * - Pure read-only: Zero database queries, zero ride-creation side effects.
 * - Safe Haversine fallback: Automatically falls back to deterministic
 *   Haversine distance * urban detour factor on any failure or missing config.
 */

import { calculateHaversineDistance } from './fareService.js';
import { RIDE_LIMITS } from '../config/fareConstants.js';
import { config } from '../config/env.js';

export const DEFAULT_ROUTING_TIMEOUT_MS = 2500;
export const MAX_ROUTING_TIMEOUT_MS = 2500;

/**
 * Validates and normalizes an OSRM base URL.
 * Accepts only http: and https: URLs.
 * Rejects empty, malformed, or unsupported protocols (e.g. ftp:, file:)
 * without making network requests.
 *
 * @param {string|undefined|null} rawUrl
 * @returns {{ valid: boolean, url: string|null, reason?: string }}
 */
export function validateRoutingBaseUrl(rawUrl) {
  if (rawUrl === undefined || rawUrl === null || typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { valid: false, url: null, reason: 'ROUTING_NOT_CONFIGURED' };
  }

  const trimmed = rawUrl.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, url: null, reason: 'MALFORMED_URL' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, url: null, reason: 'UNSUPPORTED_PROTOCOL' };
  }

  // Strip trailing slashes to guarantee clean path joins
  const cleanUrl = trimmed.replace(/\/+$/, '');
  return { valid: true, url: cleanUrl };
}

/**
 * Validates latitude and longitude values.
 *
 * @param {number} lat
 * @param {number} lon
 * @returns {boolean}
 */
export function isValidCoordinate(lat, lon) {
  if (typeof lat !== 'number' || typeof lon !== 'number') return false;
  if (isNaN(lat) || isNaN(lon)) return false;
  if (lat < -90 || lat > 90) return false;
  if (lon < -180 || lon > 180) return false;
  return true;
}

/**
 * Normalizes coordinate object.
 * Canonical MOVEX backend property names: latitude, longitude.
 * Client/Leaflet compatibility property names: lat, lon / lng.
 * Returns { lat: number, lon: number } or null if invalid.
 *
 * @param {object|null|undefined} location
 * @returns {{ lat: number, lon: number }|null}
 */
export function extractCoordinates(location) {
  if (!location || typeof location !== 'object' || Array.isArray(location)) {
    return null;
  }

  const rawLat = location.latitude !== undefined ? location.latitude : location.lat;
  const rawLon =
    location.longitude !== undefined
      ? location.longitude
      : location.lon !== undefined
      ? location.lon
      : location.lng;

  if (typeof rawLat === 'boolean' || typeof rawLon === 'boolean') {
    return null;
  }

  const lat = Number(rawLat);
  const lon = Number(rawLon);

  if (!isValidCoordinate(lat, lon)) {
    return null;
  }

  return { lat, lon };
}

/**
 * Computes deterministic fallback metrics when routing is unavailable,
 * unconfigured, or encounters an error. Reuses established MOVEX Haversine
 * detour calculation logic for 100% mathematical parity.
 *
 * @param {object} pickup
 * @param {object} destination
 * @returns {object}
 */
export function calculateFallbackRoute(pickup, destination) {
  const pCoords = extractCoordinates(pickup);
  const dCoords = extractCoordinates(destination);

  if (!pCoords || !dCoords) {
    return {
      distanceKm: RIDE_LIMITS.DEFAULT_PROTOTYPE_DISTANCE_KM,
      durationMinutes: 15,
      geometry: null,
      source: 'PROTOTYPE_FALLBACK',
      isPrototypeDistance: true,
      fallback: true,
    };
  }

  const d = calculateHaversineDistance(pCoords.lat, pCoords.lon, dCoords.lat, dCoords.lon);
  const bounded = Math.max(
    RIDE_LIMITS.MIN_DISTANCE_KM,
    Math.min(RIDE_LIMITS.MAX_DISTANCE_KM, d),
  );

  // Baseline city speed estimate (25 km/h)
  const durationMinutes = Math.max(5, Math.round((bounded / 25) * 60));

  return {
    distanceKm: bounded,
    durationMinutes,
    geometry: null,
    source: 'HAVERSINE_DETOUR',
    isPrototypeDistance: false,
    fallback: true,
  };
}

/**
 * Queries an OSRM-compatible routing endpoint for driving distance,
 * travel duration, and route geometry.
 *
 * @param {object} pickup - { latitude/lat, longitude/lon }
 * @param {object} destination - { latitude/lat, longitude/lon }
 * @param {object} [options]
 * @param {string} [options.baseUrl] - Base URL of OSRM engine (overrides config.routingServiceUrl)
 * @param {number} [options.timeoutMs] - Request timeout in milliseconds (capped at 2500ms)
 * @param {Function} [options.fetchFn] - Custom fetch function for dependency injection / testing
 * @returns {Promise<object>}
 */
export async function calculateRoadRoute(pickup, destination, options = {}) {
  const fetchFn = options.fetchFn || globalThis.fetch;
  const timeoutMs = Math.min(
    Number(options.timeoutMs) || DEFAULT_ROUTING_TIMEOUT_MS,
    MAX_ROUTING_TIMEOUT_MS,
  );

  // 1. Validate input coordinates
  const pCoords = extractCoordinates(pickup);
  const dCoords = extractCoordinates(destination);

  if (!pCoords || !dCoords) {
    return {
      success: false,
      reason: 'INVALID_COORDINATES',
      ...calculateFallbackRoute(pickup, destination),
    };
  }

  // 2. Validate routing base URL (protocol, format, presence)
  const rawBaseUrl = options.baseUrl ?? config.routingServiceUrl;
  const urlValidation = validateRoutingBaseUrl(rawBaseUrl);

  if (!urlValidation.valid) {
    return {
      success: false,
      reason: urlValidation.reason,
      ...calculateFallbackRoute(pickup, destination),
    };
  }

  // 3. Construct OSRM v1 driving route query URL
  // Format: {baseUrl}/route/v1/driving/{lon1},{lat1};{lon2},{lat2}?overview=full&geometries=geojson
  const url = `${urlValidation.url}/route/v1/driving/${pCoords.lon},${pCoords.lat};${dCoords.lon},${dCoords.lat}?overview=full&geometries=geojson`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MOVEX-Routing-Service/1.0',
      },
      signal: controller.signal,
    });

    clearTimeout(timer);

    // 4. Validate HTTP response status
    if (!response || !response.ok) {
      return {
        success: false,
        reason: 'HTTP_ERROR',
        statusCode: response?.status ?? 0,
        ...calculateFallbackRoute(pickup, destination),
      };
    }

    // 5. Parse JSON payload
    let data;
    try {
      data = await response.json();
    } catch {
      return {
        success: false,
        reason: 'INVALID_JSON',
        ...calculateFallbackRoute(pickup, destination),
      };
    }

    // 6. Validate OSRM response structure
    if (!data || data.code !== 'Ok' || !Array.isArray(data.routes) || data.routes.length === 0) {
      return {
        success: false,
        reason: data?.code ? `OSRM_${data.code}` : 'NO_ROUTE_FOUND',
        ...calculateFallbackRoute(pickup, destination),
      };
    }

    const primaryRoute = data.routes[0];
    const rawDistanceMeters = primaryRoute.distance;
    const rawDurationSeconds = primaryRoute.duration;

    if (
      typeof rawDistanceMeters !== 'number' ||
      isNaN(rawDistanceMeters) ||
      rawDistanceMeters < 0 ||
      typeof rawDurationSeconds !== 'number' ||
      isNaN(rawDurationSeconds) ||
      rawDurationSeconds < 0
    ) {
      return {
        success: false,
        reason: 'MALFORMED_ROUTE_METRICS',
        ...calculateFallbackRoute(pickup, destination),
      };
    }

    // 7. Convert meters to kilometers (rounded to 1 decimal place, bounded)
    const rawKm = rawDistanceMeters / 1000;
    const boundedKm = Math.max(
      RIDE_LIMITS.MIN_DISTANCE_KM,
      Math.min(RIDE_LIMITS.MAX_DISTANCE_KM, Math.round(rawKm * 10) / 10),
    );

    // 8. Convert seconds to minutes (minimum 1 minute)
    const durationMin = Math.max(1, Math.round(rawDurationSeconds / 60));

    // 9. Extract and transform GeoJSON coordinates [lon, lat] -> Leaflet [lat, lon]
    let geometry = null;
    if (
      primaryRoute.geometry &&
      primaryRoute.geometry.type === 'LineString' &&
      Array.isArray(primaryRoute.geometry.coordinates)
    ) {
      const validPoints = primaryRoute.geometry.coordinates
        .filter(
          (pt) =>
            Array.isArray(pt) &&
            pt.length >= 2 &&
            typeof pt[0] === 'number' &&
            typeof pt[1] === 'number' &&
            !isNaN(pt[0]) &&
            !isNaN(pt[1]) &&
            pt[1] >= -90 &&
            pt[1] <= 90 &&
            pt[0] >= -180 &&
            pt[0] <= 180,
        )
        .map(([lon, lat]) => [lat, lon]);

      // A usable polyline preview requires at least two distinct valid points
      if (validPoints.length >= 2) {
        geometry = validPoints;
      }
    }

    return {
      success: true,
      distanceKm: boundedKm,
      durationMinutes: durationMin,
      geometry,
      source: 'OSRM',
      isPrototypeDistance: false,
      fallback: false,
    };
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err?.name === 'AbortError' || err?.code === 20;
    return {
      success: false,
      reason: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
      error: err?.message || 'Unknown network error',
      ...calculateFallbackRoute(pickup, destination),
    };
  }
}

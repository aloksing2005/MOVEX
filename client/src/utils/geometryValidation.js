/**
 * MOVEX — Road Route Geometry Validation Utilities (Phase 10.4)
 *
 * Client-side validation and extraction for backend-provided road-route geometry.
 *
 * Requirements:
 * - Accept only a valid array of coordinate pairs in [latitude, longitude] order.
 * - Validate numeric finite values and geographic bounds: lat [-90, 90], lon [-180, 180].
 * - Require at least two valid points before drawing a road polyline.
 * - Do not reverse coordinate order a second time (backend already converts OSRM for Leaflet).
 * - Safe fallback to direct distance when geometry is absent, invalid, or stale.
 */

/**
 * Validates road route geometry array.
 *
 * @param {any} rawGeometry - Candidate geometry from fare estimate or props
 * @returns {Array<[number, number]>|null} Validated array of [lat, lon] pairs, or null if invalid / < 2 points
 */
export function validateRoadGeometry(rawGeometry) {
  if (!Array.isArray(rawGeometry) || rawGeometry.length < 2) {
    return null;
  }

  const validPoints = [];
  for (let i = 0; i < rawGeometry.length; i++) {
    const point = rawGeometry[i];
    if (!Array.isArray(point) || point.length < 2) {
      // Fail-closed: malformed point structure invalidates candidate road geometry
      // to avoid drawing false straight shortcuts across missing road turns
      return null;
    }

    const lat = point[0];
    const lon = point[1];

    if (
      typeof lat !== 'number' ||
      typeof lon !== 'number' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      // Fail-closed: invalid or out-of-bounds coordinate invalidates candidate road geometry
      return null;
    }

    validPoints.push([lat, lon]);
  }

  if (validPoints.length < 2) {
    return null;
  }

  return validPoints;
}

/**
 * Safely extracts geometry from various possible nesting levels in estimate response or props.
 *
 * @param {any} routeGeometry - Direct routeGeometry prop
 * @param {any} estimates - Estimates object from API client
 * @returns {any} Raw candidate geometry or null
 */
export function extractGeometry(routeGeometry, estimates) {
  if (routeGeometry) {
    return routeGeometry;
  }
  if (!estimates || typeof estimates !== 'object') {
    return null;
  }
  if (Array.isArray(estimates)) {
    return estimates;
  }
  if (estimates.geometry !== undefined && estimates.geometry !== null) {
    return estimates.geometry;
  }
  if (estimates.data?.geometry !== undefined && estimates.data?.geometry !== null) {
    return estimates.data.geometry;
  }
  return null;
}

/**
 * Determines whether the displayed road geometry is stale and should be suppressed
 * in favor of the direct distance preview.
 *
 * @param {object} params
 * @param {object|null} [params.estimates] - Current fare estimates object
 * @param {object|null} [params.pickupCoords] - Current pickup { lat, lon }
 * @param {object|null} [params.destCoords] - Current destination { lat, lon }
 * @param {string} [params.selectionMode] - 'VIEW_ONLY' | 'SELECT_PICKUP' | 'SELECT_DEST'
 * @param {boolean} [params.isRouteStale] - Explicit stale flag
 * @param {string} [params.pickupAddress] - Current pickup address text
 * @param {string} [params.destAddress] - Current destination address text
 * @param {boolean} [params.estimating] - Whether an estimate request is currently in-flight
 * @returns {boolean} True if stale and road route should be hidden
 */
export function isGeometryStale({
  estimates = null,
  pickupCoords = null,
  destCoords = null,
  selectionMode = 'VIEW_ONLY',
  isRouteStale = false,
  pickupAddress = '',
  destAddress = '',
  estimating = false,
} = {}) {
  // If explicitly flagged stale, or estimating in-flight, or currently in selection mode
  if (isRouteStale || estimating || selectionMode !== 'VIEW_ONLY') {
    return true;
  }

  // If estimates object is present, check against current coordinates and addresses
  if (estimates && typeof estimates === 'object') {
    // Check address divergence if both are strings
    if (
      typeof pickupAddress === 'string' &&
      pickupAddress.trim() &&
      estimates.pickup?.address &&
      typeof estimates.pickup.address === 'string' &&
      pickupAddress.trim() !== estimates.pickup.address.trim()
    ) {
      return true;
    }

    if (
      typeof destAddress === 'string' &&
      destAddress.trim() &&
      estimates.destination?.address &&
      typeof estimates.destination.address === 'string' &&
      destAddress.trim() !== estimates.destination.address.trim()
    ) {
      return true;
    }

    // Check pickup coordinates divergence
    if (
      pickupCoords &&
      typeof pickupCoords.lat === 'number' &&
      typeof pickupCoords.lon === 'number' &&
      estimates.pickup?.latitude != null &&
      estimates.pickup?.longitude != null
    ) {
      if (
        Math.abs(pickupCoords.lat - estimates.pickup.latitude) > 0.0001 ||
        Math.abs(pickupCoords.lon - estimates.pickup.longitude) > 0.0001
      ) {
        return true;
      }
    }

    // Check destination coordinates divergence
    if (
      destCoords &&
      typeof destCoords.lat === 'number' &&
      typeof destCoords.lon === 'number' &&
      estimates.destination?.latitude != null &&
      estimates.destination?.longitude != null
    ) {
      if (
        Math.abs(destCoords.lat - estimates.destination.latitude) > 0.0001 ||
        Math.abs(destCoords.lon - estimates.destination.longitude) > 0.0001
      ) {
        return true;
      }
    }
  }

  return false;
}

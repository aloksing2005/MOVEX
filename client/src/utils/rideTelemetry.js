/**
 * MOVEX — Passenger Booking Telemetry & Socket State Utilities (Phase 12.1)
 *
 * Pure state-management and synchronization helpers for:
 *  - Component-mount Socket.IO connection tracking independent of activeRide
 *  - Ride-ID-scoped driver GPS validation, monotonic timestamp comparison,
 *    and newest-location resolution across Socket.IO and REST channels
 */

/**
 * Creates a ref-counted external store for tracking Socket.IO connection state
 * across component mounts and React StrictMode double-invocations without
 * dropping pre-booking `'connect'` transitions or disconnecting the shared socket.
 *
 * @param {() => import('socket.io-client').Socket|null} getSocketFn
 * @returns {{
 *   subscribe: (onStoreChange: () => void) => () => void,
 *   getSnapshot: () => boolean,
 *   resync: () => void,
 * }}
 */
export function createSocketConnectionStore(getSocketFn) {
  let trackedSocket = null;
  let attachCount = 0;
  let activeHandler = null;
  const listeners = new Set();

  const notifyAll = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const detachCurrentSocket = () => {
    if (trackedSocket && activeHandler) {
      trackedSocket.off('connect', activeHandler);
      trackedSocket.off('disconnect', activeHandler);
    }
    trackedSocket = null;
    activeHandler = null;
  };

  const ensureAttached = () => {
    const socket = typeof getSocketFn === 'function' ? getSocketFn() : null;
    if (!socket) {
      if (trackedSocket) {
        detachCurrentSocket();
        return true;
      }
      return false;
    }

    if (trackedSocket === socket && activeHandler) {
      return false;
    }

    const prevConnected = Boolean(trackedSocket?.connected);
    if (trackedSocket && activeHandler) {
      trackedSocket.off('connect', activeHandler);
      trackedSocket.off('disconnect', activeHandler);
    }

    const handleChange = () => {
      notifyAll();
    };

    trackedSocket = socket;
    activeHandler = handleChange;

    const beforeAttach = Boolean(socket.connected);
    socket.on('connect', handleChange);
    socket.on('disconnect', handleChange);
    const afterAttach = Boolean(socket.connected);

    return afterAttach !== beforeAttach || afterAttach !== prevConnected;
  };

  const subscribe = (onStoreChange) => {
    listeners.add(onStoreChange);
    attachCount += 1;

    const changed = ensureAttached();
    if (changed) {
      onStoreChange();
    }

    return () => {
      listeners.delete(onStoreChange);
      attachCount = Math.max(0, attachCount - 1);
      if (attachCount === 0) {
        detachCurrentSocket();
      }
    };
  };

  const getSnapshot = () => Boolean(trackedSocket?.connected);

  const resync = () => {
    if (attachCount > 0) {
      ensureAttached();
      notifyAll();
    }
  };

  return { subscribe, getSnapshot, resync };
}

/**
 * Parses a driver location timestamp into finite epoch milliseconds,
 * returning null if absent or malformed.
 *
 * @param {any} value
 * @returns {number|null}
 */
export function parseLocationTimestamp(value) {
  if (value == null || value === '' || typeof value === 'boolean') {
    return null;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/**
 * Validates and normalizes a driver GPS coordinate object.
 * Treats Mongoose defaults ({ latitude: null, longitude: null }),
 * missing/non-number fields, NaN, Infinity, and out-of-range coordinates as unavailable (null).
 *
 * @param {any} rawLocation
 * @returns {object|null}
 */
export function normalizeDriverLocation(rawLocation) {
  if (!rawLocation || typeof rawLocation !== 'object' || Array.isArray(rawLocation)) {
    return null;
  }

  const rawLat = rawLocation.latitude !== undefined ? rawLocation.latitude : rawLocation.lat;
  const rawLon = rawLocation.longitude !== undefined ? rawLocation.longitude : rawLocation.lon;

  if (
    rawLat === null ||
    rawLon === null ||
    rawLat === '' ||
    rawLon === '' ||
    typeof rawLat === 'boolean' ||
    typeof rawLon === 'boolean'
  ) {
    return null;
  }

  const latitude = typeof rawLat === 'number' ? rawLat : Number(rawLat);
  const longitude = typeof rawLon === 'number' ? rawLon : Number(rawLon);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  return {
    ...rawLocation,
    latitude,
    longitude,
    lat: latitude,
    lon: longitude,
  };
}

/**
 * Determines whether an incoming valid location should replace an existing valid location
 * for the same ride. Untimestamped data never overwrites timestamped data, and REST
 * snapshots without strictly newer timestamps do not downgrade Socket.IO updates.
 *
 * @param {object} existingLocation
 * @param {object} incomingLocation
 * @param {'SOCKET'|'REST'|'UPDATE'} [existingSource='UPDATE']
 * @param {'SOCKET'|'REST'|'UPDATE'} [incomingSource='UPDATE']
 * @returns {boolean}
 */
export function shouldPreferIncomingLocation(
  existingLocation,
  incomingLocation,
  existingSource = 'UPDATE',
  incomingSource = 'UPDATE'
) {
  const existingTime = parseLocationTimestamp(existingLocation?.updatedAt);
  const incomingTime = parseLocationTimestamp(incomingLocation?.updatedAt);

  if (existingTime !== null && incomingTime !== null) {
    if (incomingTime > existingTime) return true;
    if (incomingTime < existingTime) return false;
    return !(existingSource === 'SOCKET' && incomingSource === 'REST');
  }

  if (incomingTime !== null && existingTime === null) {
    return true;
  }

  if (incomingTime === null && existingTime !== null) {
    return false;
  }

  // Neither candidate carries a timestamp: prevent REST snapshot from overwriting SOCKET stream
  if (existingSource === 'SOCKET' && incomingSource === 'REST') {
    return false;
  }

  return true;
}

/**
 * Safely merges a ride-scoped driver GPS update into state.
 * Rejects updates for non-matching rideIds or invalid/null coordinates,
 * replaces prior ride state if switching rides, and enforces monotonic timestamp ordering.
 *
 * @param {{ rideId: string, location: object, source?: string }|null} prevState
 * @param {{
 *   rideId: string|null|undefined,
 *   location: any,
 *   activeRideId?: string|null,
 *   source?: 'SOCKET'|'REST'|'UPDATE'
 * }} update
 * @returns {{ rideId: string, location: object, source: string }|null}
 */
export function mergeDriverLocationState(
  prevState,
  { rideId, location, activeRideId, source = 'UPDATE' }
) {
  if (!rideId) {
    return prevState;
  }

  const targetRideId = String(rideId);

  // Drop delayed async responses / packets belonging to another ride when activeRideId is known
  if (activeRideId !== undefined) {
    if (!activeRideId) {
      return null;
    }
    if (String(activeRideId) !== targetRideId) {
      return prevState;
    }
  }

  // Reject payloads that internally tag a different rideId
  if (location?.rideId != null && String(location.rideId) !== targetRideId) {
    return prevState;
  }

  const normalizedIncoming = normalizeDriverLocation(location);
  if (!normalizedIncoming) {
    return prevState;
  }

  const prevMatchesRide =
    prevState != null &&
    prevState.rideId != null &&
    String(prevState.rideId) === targetRideId;
  const prevNormalized = prevMatchesRide ? normalizeDriverLocation(prevState.location) : null;

  if (!prevMatchesRide || !prevNormalized) {
    return {
      rideId: targetRideId,
      location: normalizedIncoming,
      source,
    };
  }

  const shouldReplace = shouldPreferIncomingLocation(
    prevNormalized,
    normalizedIncoming,
    prevState.source || 'UPDATE',
    source
  );

  if (!shouldReplace) {
    return prevState;
  }

  return {
    rideId: targetRideId,
    location: normalizedIncoming,
    source,
  };
}

/**
 * Resolves the authoritative driver location to render for the current activeRide.
 * Isolates coordinates strictly to `activeRide.id`, validates finite numeric bounds,
 * and selects whichever valid candidate has the newer timestamp.
 *
 * @param {{
 *   driverLocationState: { rideId?: string|null, location?: any, source?: string }|null,
 *   activeRide: { id?: string, lastDriverLocation?: any }|null
 * }} params
 * @returns {object|null}
 */
export function resolveEffectiveDriverLocation({ driverLocationState, activeRide }) {
  const currentRideId = activeRide?.id;
  if (!currentRideId) {
    return null;
  }

  const normalizedRideId = String(currentRideId);
  const storedMatchesRide =
    driverLocationState != null &&
    driverLocationState.rideId != null &&
    String(driverLocationState.rideId) === normalizedRideId;

  const storedLocation = storedMatchesRide
    ? normalizeDriverLocation(driverLocationState.location)
    : null;
  const snapshotLocation = normalizeDriverLocation(activeRide?.lastDriverLocation);

  if (!storedLocation && !snapshotLocation) {
    return null;
  }
  if (storedLocation && !snapshotLocation) {
    return storedLocation;
  }
  if (!storedLocation && snapshotLocation) {
    return snapshotLocation;
  }

  const storedTime = parseLocationTimestamp(storedLocation.updatedAt);
  const snapshotTime = parseLocationTimestamp(snapshotLocation.updatedAt);

  if (storedTime !== null && snapshotTime !== null) {
    return snapshotTime > storedTime ? snapshotLocation : storedLocation;
  }

  if (snapshotTime !== null && storedTime === null) {
    return snapshotLocation;
  }

  return storedLocation;
}

/**
 * Generates sanitized HTML / plain-text content for driver map marker tooltips and popups.
 * Invariants:
 *  - Strips all passenger OTP (rideOtp)
 *  - Strips driver personal phone number and personal home address
 *  - Displays operational vehicle info (category, make/model, masked plate)
 *  - Explicitly tags DEMO/Simulated telemetry when isDemoMode or simulation flag is active
 *
 * @param {object} params
 * @param {object|null} [params.driver] - Driver object or profile
 * @param {object|null} [params.assignedVehicle] - Vehicle details
 * @param {object|null} [params.driverLocation] - Driver coordinates & telemetry
 * @param {boolean} [params.isStale=false] - Whether GPS signal is stale
 * @param {boolean} [params.isDemoMode=true] - Whether platform is in DEMO_MODE or simulated
 * @returns {string} Sanitized HTML tooltip content
 */
export function formatDriverMapTooltip({
  driver = null,
  assignedVehicle = null,
  driverLocation = null,
  isStale = false,
  isDemoMode = true,
} = {}) {
  const driverName = driver?.name || driver?.firstName || 'Assigned Driver';
  const vehicleName = assignedVehicle?.model || assignedVehicle?.make || 'Fleet Vehicle';
  const rawReg = assignedVehicle?.plateNumber || assignedVehicle?.registrationNumber || '';
  let maskedReg = '';
  if (rawReg && typeof rawReg === 'string') {
    const clean = rawReg.trim();
    const match = clean.match(/^([A-Za-z]{2}[-\s]?\d{2})[-\s]?[A-Za-z0-9\s-]+?([A-Za-z0-9]{4})$/);
    if (match) {
      maskedReg = `${match[1]}-••-${match[2]}`;
    } else if (clean.length >= 8) {
      maskedReg = `${clean.slice(0, 5)}-••-${clean.slice(-4)}`;
    } else {
      maskedReg = clean;
    }
  }

  const statusLabel = isStale ? '⚠️ Signal Stale (>45s)' : '🟢 Active Signal';
  const demoBadge = isDemoMode
    ? '<div style="font-size:10px;color:#d97706;font-weight:700;margin-top:2px;">[DEMO / SIMULATED TELEMETRY]</div>'
    : '';

  const timeLabel = driverLocation?.updatedAt
    ? new Date(driverLocation.updatedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Live';

  return `
    <div style="font-family:sans-serif;font-size:12px;line-height:1.4;min-width:140px;">
      <div style="font-weight:700;color:#1e293b;font-size:13px;">${driverName}</div>
      <div style="color:#475569;">${vehicleName}${maskedReg ? ` • ${maskedReg}` : ''}</div>
      <div style="margin-top:4px;display:flex;align-items:center;gap:4px;font-size:11px;font-weight:600;color:${isStale ? '#b45309' : '#047857'};">
        <span>${statusLabel}</span>
        <span style="color:#64748b;font-weight:400;">(${timeLabel})</span>
      </div>
      ${demoBadge}
    </div>
  `.trim();
}

/**
 * Resolves the active approach polyline endpoints based on ride status and telemetry freshness.
 * - ACCEPTED or ARRIVING: Driver -> Pickup
 * - IN_PROGRESS: Driver -> Destination
 * - Other states: null
 *
 * @param {object} params
 * @param {string} params.status - Ride lifecycle status
 * @param {object|null} params.driverCoords - Normalized driver coordinates
 * @param {object|null} params.pickupCoords - Normalized pickup coordinates
 * @param {object|null} params.destCoords - Normalized destination coordinates
 * @returns {Array<[number, number]>|null} Array of [lat, lon] tuples or null
 */
export function resolveTrackingPolyline({ status, driverCoords, pickupCoords, destCoords }) {
  if (!driverCoords) {
    return null;
  }

  const dLat = driverCoords.lat !== undefined ? driverCoords.lat : driverCoords.latitude;
  const dLon = driverCoords.lon !== undefined ? driverCoords.lon : driverCoords.longitude;

  if (dLat == null || dLon == null || !Number.isFinite(dLat) || !Number.isFinite(dLon)) {
    return null;
  }

  if (status === 'ACCEPTED' || status === 'ARRIVING') {
    if (!pickupCoords) return null;
    const pLat = pickupCoords.lat !== undefined ? pickupCoords.lat : pickupCoords.latitude;
    const pLon = pickupCoords.lon !== undefined ? pickupCoords.lon : pickupCoords.longitude;
    if (pLat == null || pLon == null || !Number.isFinite(pLat) || !Number.isFinite(pLon)) {
      return null;
    }
    return [
      [dLat, dLon],
      [pLat, pLon],
    ];
  }

  if (status === 'IN_PROGRESS') {
    if (!destCoords) return null;
    const destLat = destCoords.lat !== undefined ? destCoords.lat : destCoords.latitude;
    const destLon = destCoords.lon !== undefined ? destCoords.lon : destCoords.longitude;
    if (destLat == null || destLon == null || !Number.isFinite(destLat) || !Number.isFinite(destLon)) {
      return null;
    }
    return [
      [dLat, dLon],
      [destLat, destLon],
    ];
  }

  return null;
}

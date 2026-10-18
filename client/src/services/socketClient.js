/**
 * MOVEX — Frontend Socket.IO Client Service
 *
 * Singleton client wrapper for authenticated real-time communication.
 * Provides:
 *  - Lazy singleton connection with JWT handshake
 *  - Safe room joining (`ride:join`)
 *  - Event subscription with automatic listener cleanup
 *  - Driver live coordinate transmission
 *  - Clean disconnection on logout / unmount
 */

import { io } from 'socket.io-client';

export const SOCKET_EVENTS = Object.freeze({
  CLIENT_JOIN: 'ride:join',
  CLIENT_LOCATION_UPDATE: 'driver:location:update',
  CLIENT_HEARTBEAT: 'driver:heartbeat',
  SERVER_STATUS: 'ride:status',
  SERVER_DRIVER_LOCATION: 'ride:driver-location',
  SERVER_DRIVER_OFFER: 'driver:offer',
  SERVER_DRIVER_OFFER_REVOKED: 'driver:offer:revoked',
  SERVER_HEARTBEAT_ACK: 'driver:heartbeat:ack',
  SERVER_ERROR: 'ride:error',
  SERVER_JOINED: 'ride:joined',
});

/**
 * Resolves the Socket.IO server URL.
 * Prefers VITE_SOCKET_URL. If unset, checks if VITE_API_URL is an absolute HTTP/HTTPS URL
 * (stripping /api and trailing slashes). Defaults to http://localhost:5000 for local dev.
 *
 * @param {string} [customSocketUrl]
 * @param {string} [customApiUrl]
 * @returns {string}
 */
export function resolveSocketUrl(customSocketUrl, customApiUrl) {
  const isProd =
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.PROD) ||
    (typeof process !== 'undefined' && process?.env && process.env.NODE_ENV === 'production');

  const socketUrl =
    typeof customSocketUrl === 'string'
      ? customSocketUrl
      : (typeof import.meta !== 'undefined' && import.meta.env
          ? import.meta.env.VITE_SOCKET_URL
          : (typeof process !== 'undefined' && process?.env ? process.env.VITE_SOCKET_URL : undefined));

  const isBrowserLocalHost =
    typeof window !== 'undefined' &&
    window.location &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  if (socketUrl && socketUrl.trim()) {
    const trimmed = socketUrl.trim().replace(/\/+$/, '');
    if (isProd && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(trimmed)) {
      if (!isBrowserLocalHost) {
        throw new Error(
          `ERR_INVALID_PROD_SOCKET_URL: Production VITE_SOCKET_URL cannot point to localhost on non-local deployment: ${trimmed}`
        );
      }
    }
    return trimmed;
  }

  const apiUrl =
    typeof customApiUrl === 'string'
      ? customApiUrl
      : (typeof import.meta !== 'undefined' && import.meta.env
          ? import.meta.env.VITE_API_URL
          : (typeof process !== 'undefined' && process?.env ? process.env.VITE_API_URL : undefined));

  if (apiUrl && apiUrl.trim()) {
    const trimmed = apiUrl.trim().replace(/\/+$/, '');
    if (/^https?:\/\//i.test(trimmed)) {
      if (isProd && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(trimmed)) {
        if (!isBrowserLocalHost) {
          throw new Error(
            `ERR_INVALID_PROD_SOCKET_URL: Production VITE_API_URL fallback cannot point to localhost on non-local deployment: ${trimmed}`
          );
        }
      }
      return trimmed.replace(/\/api$/i, '');
    }
  }

  if (isProd) {
    // If in production browser without explicit socket host, same-origin is used on non-localhost domains
    if (
      typeof window !== 'undefined' &&
      window.location?.origin &&
      !isBrowserLocalHost
    ) {
      return window.location.origin;
    }
    // If running local preview on localhost, safely default to local backend port 5000
    if (isBrowserLocalHost) {
      return 'http://localhost:5000';
    }
    throw new Error(
      'ERR_MISSING_PROD_SOCKET_CONFIG: VITE_SOCKET_URL or VITE_API_URL must be configured in production. Silent fallback to localhost is prohibited.'
    );
  }

  return 'http://localhost:5000';
}

// Backend Socket.IO server URL (defaults to localhost:5000 in dev)
export const SOCKET_SERVER_URL = resolveSocketUrl();

let socketInstance = null;
let currentToken = null;
const activeRooms = new Set();

/**
 * Initializes or returns the existing Socket.IO connection.
 * Authenticates using the current JWT token in localStorage.
 *
 * @param {string} [overrideToken] - Optional explicit JWT
 * @returns {import('socket.io-client').Socket|null}
 */
export function getSocket(overrideToken = null) {
  const token = overrideToken || localStorage.getItem('movex_token');

  if (!token) {
    if (socketInstance) {
      socketInstance.disconnect();
      socketInstance = null;
    }
    currentToken = null;
    activeRooms.clear();
    return null;
  }

  // If already connected with the same token, reuse existing socket
  if (socketInstance && currentToken === token) {
    if (!socketInstance.connected) {
      socketInstance.connect();
    }
    return socketInstance;
  }

  // If token changed, disconnect old instance
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }

  currentToken = token;

  socketInstance = io(SOCKET_SERVER_URL, {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
    auth: {
      token,
    },
  });

  socketInstance.on('connect', () => {
    // Phase 7F.12: Auto-recover authorized active rooms on socket reconnect
    if (activeRooms.size > 0) {
      for (const rideId of activeRooms) {
        socketInstance.emit(SOCKET_EVENTS.CLIENT_JOIN, { rideId }, (res) => {
          if (res?.error) {
            console.warn(`[MOVEX Socket] Room recovery rejected for ride ${rideId}:`, res.error);
            activeRooms.delete(rideId);
          }
        });
      }
    }
  });

  socketInstance.on('connect_error', (err) => {
    console.warn('[MOVEX Socket] Connection error:', err.message);
  });

  socketInstance.on('disconnect', (_reason) => {
    // Disconnected
  });

  // Handle exhaustion of reconnection attempts (Phase 8.8)
  socketInstance.io.on('reconnect_failed', () => {
    console.warn('[MOVEX Socket] Reconnection attempts exhausted.');
    for (const cb of reconnectFailedCallbacks) {
      try {
        cb();
      } catch (err) {
        console.warn('[MOVEX Socket] Reconnect callback error:', err);
      }
    }
  });

  return socketInstance;
}

const reconnectFailedCallbacks = new Set();

/**
 * Registers a callback invoked when Socket.IO reconnection attempts have been exhausted.
 * @param {() => void} callback
 * @returns {() => void} Unsubscribe cleanup function
 */
export function onReconnectFailed(callback) {
  if (typeof callback !== 'function') return () => {};
  reconnectFailedCallbacks.add(callback);
  return () => {
    reconnectFailedCallbacks.delete(callback);
  };
}

/**
 * Manually forces or resets a socket reconnection attempt (user-triggered retry).
 * Resets socket.io manager internal reconnect counters and begins connection.
 *
 * @returns {import('socket.io-client').Socket|null}
 */
export function reconnectSocket() {
  if (socketInstance) {
    if (!socketInstance.connected) {
      socketInstance.connect();
    }
    return socketInstance;
  }
  return getSocket();
}

/**
 * Returns a list of currently tracked active rooms.
 * @returns {string[]}
 */
export function getActiveRooms() {
  return Array.from(activeRooms);
}

/**
 * Joins a private ride room for real-time tracking updates.
 * Tracks the room locally so it can be reliably re-joined on reconnect.
 *
 * @param {string} rideId
 * @param {function} [onAck] - Callback with acknowledgement { success, room, status }
 */
export function joinRideRoom(rideId, onAck) {
  const socket = getSocket();
  if (!socket || !rideId) return;

  activeRooms.add(rideId);

  socket.emit(SOCKET_EVENTS.CLIENT_JOIN, { rideId }, (res) => {
    if (res?.error) {
      activeRooms.delete(rideId);
    }
    if (typeof onAck === 'function') {
      onAck(res);
    }
  });
}

/**
 * Unsubscribes from and leaves a private ride room.
 *
 * @param {string} rideId
 */
export function leaveRideRoom(rideId) {
  activeRooms.delete(rideId);
  if (socketInstance && socketInstance.connected && rideId) {
    socketInstance.emit('ride:leave', { rideId });
  }
}

/**
 * Subscribes to ride status lifecycle transitions (`ride:status`).
 * Returns an unsubscribe cleanup function to prevent memory leaks.
 *
 * @param {function(object): void} callback
 * @returns {function(): void} Unsubscribe cleanup function
 */
export function onRideStatus(callback) {
  const socket = getSocket();
  if (!socket || typeof callback !== 'function') return () => {};

  socket.on(SOCKET_EVENTS.SERVER_STATUS, callback);
  return () => {
    socket.off(SOCKET_EVENTS.SERVER_STATUS, callback);
  };
}

/**
 * Subscribes to live driver telemetry broadcasts (`ride:driver-location`).
 * Returns an unsubscribe cleanup function to prevent memory leaks.
 *
 * @param {function(object): void} callback
 * @returns {function(): void} Unsubscribe cleanup function
 */
export function onDriverLocation(callback) {
  const socket = getSocket();
  if (!socket || typeof callback !== 'function') return () => {};

  socket.on(SOCKET_EVENTS.SERVER_DRIVER_LOCATION, callback);
  return () => {
    socket.off(SOCKET_EVENTS.SERVER_DRIVER_LOCATION, callback);
  };
}

/**
 * Subscribes to server error notifications (`ride:error`).
 *
 * @param {function(object): void} callback
 * @returns {function(): void} Unsubscribe cleanup function
 */
export function onSocketError(callback) {
  const socket = getSocket();
  if (!socket || typeof callback !== 'function') return () => {};

  socket.on(SOCKET_EVENTS.SERVER_ERROR, callback);
  return () => {
    socket.off(SOCKET_EVENTS.SERVER_ERROR, callback);
  };
}

/**
 * Subscribes to targeted real-time ride offers (`driver:offer`).
 * Returns an unsubscribe cleanup function to prevent memory leaks.
 *
 * @param {function(object): void} callback
 * @returns {function(): void} Unsubscribe cleanup function
 */
export function onDriverOffer(callback) {
  const socket = getSocket();
  if (!socket || typeof callback !== 'function') return () => {};

  socket.on(SOCKET_EVENTS.SERVER_DRIVER_OFFER, callback);
  return () => {
    socket.off(SOCKET_EVENTS.SERVER_DRIVER_OFFER, callback);
  };
}

/**
 * Subscribes to ride offer revocation broadcasts (`driver:offer:revoked`).
 * Returns an unsubscribe cleanup function to prevent memory leaks.
 *
 * @param {function(object): void} callback
 * @returns {function(): void} Unsubscribe cleanup function
 */
export function onDriverOfferRevoked(callback) {
  const socket = getSocket();
  if (!socket || typeof callback !== 'function') return () => {};

  socket.on(SOCKET_EVENTS.SERVER_DRIVER_OFFER_REVOKED, callback);
  return () => {
    socket.off(SOCKET_EVENTS.SERVER_DRIVER_OFFER_REVOKED, callback);
  };
}

/**
 * Transmits driver coordinates to the server via WebSocket.
 * Includes accuracy and client timestamp for monotonic sequence verification.
 *
 * @param {{ rideId: string, latitude: number, longitude: number, accuracy?: number, clientTimestamp?: number|string }} data
 * @param {function} [onAck]
 */
export function emitDriverLocationUpdate({ rideId, latitude, longitude, accuracy, clientTimestamp }, onAck) {
  const socket = getSocket();
  if (!socket) return;

  socket.emit(
    SOCKET_EVENTS.CLIENT_LOCATION_UPDATE,
    {
      rideId,
      latitude,
      longitude,
      accuracy,
      clientTimestamp: clientTimestamp || Date.now(),
    },
    (res) => {
      if (typeof onAck === 'function') onAck(res);
    },
  );
}

/**
 * Emits driver presence heartbeat to the server.
 *
 * @param {function} [onAck]
 */
export function emitDriverHeartbeat(onAck) {
  const socket = getSocket();
  if (!socket) return;

  socket.emit(SOCKET_EVENTS.CLIENT_HEARTBEAT, {}, (res) => {
    if (typeof onAck === 'function') onAck(res);
  });
}

/**
 * Disconnects and cleans up the active socket instance.
 * Safe to call idempotently on logout or unmount.
 */
export function disconnectSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
  currentToken = null;
  activeRooms.clear();
  reconnectFailedCallbacks.clear();
}

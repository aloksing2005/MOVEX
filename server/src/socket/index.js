/**
 * MOVEX — Socket.IO Server Foundation
 *
 * Phase 6 Real-Time Telemetry & Event Dispatcher
 *
 * Architecture:
 *  - Integrates with the existing Express HTTP server on the same port
 *  - Strict JWT handshake authentication verifying User model in MongoDB
 *  - Manages singleton Socket.IO instance and public dispatch helpers
 *  - Delegates room and telemetry events to rideSocket.js
 */

import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import User from '../models/User.js';
import { setupRideSocket } from './rideSocket.js';
import { SOCKET_EVENTS } from '../config/socketConstants.js';

let ioInstance = null;

/**
 * Initializes and binds the Socket.IO server to the HTTP server instance.
 *
 * @param {import('http').Server} httpServer
 * @returns {SocketIOServer}
 */
export function initSocketServer(httpServer) {
  if (ioInstance) {
    return ioInstance;
  }

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: config.corsOrigins,
      methods: ['GET', 'POST', 'PATCH'],
      credentials: true,
    },
    pingTimeout: 30000,
    pingInterval: 10000,
  });

  // ── Authentication Handshake Middleware ─────────────────────────
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

      if (!token) {
        return next(new Error('Authentication required. Missing token.'));
      }

      const decoded = jwt.verify(token, config.jwtSecret);
      if (!decoded?.id) {
        return next(new Error('Invalid token payload.'));
      }

      const user = await User.findById(decoded.id).select('-password');
      if (!user || !user.isActive) {
        return next(new Error('User account not found or deactivated.'));
      }

      // Attach verified user profile directly to the authenticated socket
      socket.user = user;
      next();
    } catch (err) {
      return next(new Error('Invalid authentication token: ' + err.message));
    }
  });

  // ── Connection Handler ──────────────────────────────────────────
  io.on('connection', (socket) => {
    setupRideSocket(io, socket);
  });

  ioInstance = io;
  return ioInstance;
}

/**
 * Retrieves the active singleton Socket.IO server instance.
 *
 * @returns {SocketIOServer|null}
 */
export function getIO() {
  return ioInstance;
}

/**
 * Broadcasts an authoritative ride status update to the designated ride room.
 *
 * @param {string} rideId
 * @param {object} payload - Safe status details { rideId, status, updatedAt }
 */
export function emitRideStatus(rideId, payload) {
  if (!ioInstance || !rideId) return;
  ioInstance.to(`ride:${rideId}`).emit(SOCKET_EVENTS.SERVER_STATUS, payload);
}

/**
 * Broadcasts driver coordinates to the designated ride room.
 *
 * @param {string} rideId
 * @param {object} payload - Safe coordinates { rideId, latitude, longitude, updatedAt }
 */
export function emitDriverLocation(rideId, payload) {
  if (!ioInstance || !rideId) return;
  ioInstance.to(`ride:${rideId}`).emit(SOCKET_EVENTS.SERVER_DRIVER_LOCATION, payload);
}

/**
 * Dispatches a targeted real-time ride offer to an eligible driver's private room.
 *
 * @param {string} driverUserId
 * @param {object} payload - Safe offer details without customer PII
 */
export function emitDriverOffer(driverUserId, payload) {
  if (!ioInstance || !driverUserId || !payload) return;
  ioInstance.to(`driver:${driverUserId}`).emit(SOCKET_EVENTS.SERVER_DRIVER_OFFER, payload);
}

/**
 * Revokes an offer from a specific driver or broadcasts revocation across drivers.
 *
 * @param {string|null} driverUserId
 * @param {object} payload - { rideId, reason }
 */
export function emitDriverOfferRevoked(driverUserId, payload) {
  if (!ioInstance || !payload) return;
  if (driverUserId) {
    ioInstance.to(`driver:${driverUserId}`).emit(SOCKET_EVENTS.SERVER_DRIVER_OFFER_REVOKED, payload);
  } else {
    ioInstance.emit(SOCKET_EVENTS.SERVER_DRIVER_OFFER_REVOKED, payload);
  }
}

/**
 * Closes the active Socket.IO server (useful for tests and graceful shutdown).
 */
export function closeSocketServer() {
  if (ioInstance) {
    ioInstance.close();
    ioInstance = null;
  }
}

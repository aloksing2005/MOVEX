/**
 * MOVEX — Ride Socket Handlers
 *
 * Phase 6 Real-Time Ride Progress & Live Location Handler
 *
 * Implements:
 *  - Private, strictly-authorized ride room joining (`ride:join`)
 *  - Driver live coordinate streaming (`driver:location:update`)
 *  - Telemetry validation, rate limiting, and room broadcasts
 */

import mongoose from 'mongoose';
import RideRequest from '../models/RideRequest.js';
import {
  SOCKET_EVENTS,
  LOCATION_UPDATE_MIN_INTERVAL_MS,
} from '../config/socketConstants.js';
import { updateDriverLiveLocation } from '../services/rideService.js';
import {
  registerDriverSocket,
  unregisterDriverSocket,
  touchDriverPresence,
  handleDriverDisconnect,
} from '../services/driverPresenceService.js';
import { config } from '../config/env.js';

// Per-driver throttle memory map to prevent rapid telemetry flood
const locationThrottleMap = new Map();

/**
 * Registers real-time event handlers on an authenticated client socket.
 *
 * @param {import('socket.io').Server} io
 * @param {import('socket.io').Socket} socket
 */
export function setupRideSocket(io, socket) {
  const userId = socket.user._id.toString();
  const userRole = socket.user.role;

  // Phase 7F.13 & 7F.14: Authenticated drivers join their private targeted offer stream
  // and register presence session
  if (userRole === 'driver') {
    socket.join(`driver:${userId}`);
    registerDriverSocket(userId, socket.id);
    touchDriverPresence(userId).catch((err) => {
      console.warn('Could not touch driver presence on connect:', err.message);
    });
  }

  // ── 1. Join Private Ride Room (`ride:join`) ─────────────────────
  socket.on(SOCKET_EVENTS.CLIENT_JOIN, async (data, ack) => {
    try {
      const { rideId } = data || {};

      if (!rideId || !mongoose.Types.ObjectId.isValid(rideId)) {
        const error = { code: 'INVALID_ID', message: 'Invalid ride request ID.' };
        socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
        if (typeof ack === 'function') ack({ success: false, ...error });
        return;
      }

      const ride = await RideRequest.findById(rideId);
      if (!ride) {
        const error = { code: 'NOT_FOUND', message: 'Ride request not found.' };
        socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
        if (typeof ack === 'function') ack({ success: false, ...error });
        return;
      }

      // Authorization verification:
      // - Passenger can only join their own ride
      // - Driver can only join a ride where they are the assigned matchedDriver
      let isAuthorized = false;

      if (userRole === 'passenger') {
        isAuthorized = ride.passenger.toString() === userId;
      } else if (userRole === 'driver') {
        isAuthorized =
          ride.matchedDriver &&
          ride.matchedDriver.toString() === userId;
      }

      if (!isAuthorized) {
        const error = {
          code: 'FORBIDDEN',
          message: 'You do not have permission to join this ride room.',
        };
        socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
        if (typeof ack === 'function') ack({ success: false, ...error });
        return;
      }

      const roomName = `ride:${rideId}`;
      socket.join(roomName);

      const response = {
        success: true,
        rideId,
        room: roomName,
        status: ride.status,
      };

      socket.emit(SOCKET_EVENTS.SERVER_JOINED, response);
      if (typeof ack === 'function') ack(response);
    } catch (err) {
      const error = { code: 'SERVER_ERROR', message: err.message };
      socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
      if (typeof ack === 'function') ack({ success: false, ...error });
    }
  });

  // ── 2. Driver Live Location Update (`driver:location:update`) ──
  socket.on(SOCKET_EVENTS.CLIENT_LOCATION_UPDATE, async (data, ack) => {
    try {
      // Role enforcement: Passengers cannot send driver telemetry
      if (userRole !== 'driver') {
        const error = {
          code: 'FORBIDDEN',
          message: 'Only active drivers are authorized to transmit location coordinates.',
        };
        socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
        if (typeof ack === 'function') ack({ success: false, ...error });
        return;
      }

      const { rideId, latitude, longitude, accuracy, clientTimestamp } = data || {};

      if (!rideId || !mongoose.Types.ObjectId.isValid(rideId)) {
        const error = { code: 'INVALID_ID', message: 'Valid rideId is required for location tracking.' };
        socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
        if (typeof ack === 'function') ack({ success: false, ...error });
        return;
      }

      // Coordinate boundary validation
      if (latitude === undefined || longitude === undefined || latitude === null || longitude === null) {
        const error = { code: 'INVALID_COORDINATES', message: 'Both latitude and longitude are required.' };
        socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
        if (typeof ack === 'function') ack({ success: false, ...error });
        return;
      }

      const lat = Number(latitude);
      const lon = Number(longitude);

      if (isNaN(lat) || lat < -90 || lat > 90) {
        const error = { code: 'INVALID_COORDINATES', message: 'Latitude must be a valid number between -90 and 90.' };
        socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
        if (typeof ack === 'function') ack({ success: false, ...error });
        return;
      }

      if (isNaN(lon) || lon < -180 || lon > 180) {
        const error = { code: 'INVALID_COORDINATES', message: 'Longitude must be a valid number between -180 and 180.' };
        socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
        if (typeof ack === 'function') ack({ success: false, ...error });
        return;
      }

      // Accuracy validation (Phase 7F.14)
      let parsedAccuracy = null;
      if (accuracy !== undefined && accuracy !== null) {
        const acc = Number(accuracy);
        if (isNaN(acc) || acc < 0 || typeof accuracy === 'boolean') {
          const error = {
            code: 'INVALID_ACCURACY',
            message: 'Accuracy must be a valid non-negative number.',
          };
          socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
          if (typeof ack === 'function') ack({ success: false, ...error });
          return;
        }
        parsedAccuracy = acc;
      }

      // Rate limit throttling
      const now = Date.now();
      const lastUpdate = locationThrottleMap.get(userId) || 0;
      if (now - lastUpdate < LOCATION_UPDATE_MIN_INTERVAL_MS) {
        const error = {
          code: 'RATE_LIMITED',
          message: `Location updates are throttled. Please wait at least ${LOCATION_UPDATE_MIN_INTERVAL_MS}ms between updates.`,
        };
        socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
        if (typeof ack === 'function') ack({ success: false, ...error });
        return;
      }
      locationThrottleMap.set(userId, now);

      // Persist to database and broadcast to the authorized ride room
      const result = await updateDriverLiveLocation(userId, {
        rideId,
        latitude: lat,
        longitude: lon,
        accuracy: parsedAccuracy,
        clientTimestamp,
      });

      // Maintain server-authoritative driver presence on active telemetry
      touchDriverPresence(userId).catch(() => {});

      if (typeof ack === 'function') {
        ack({
          success: true,
          latitude: result.latitude,
          longitude: result.longitude,
          accuracy: result.accuracy,
          updatedAt: result.updatedAt,
          staleDropped: Boolean(result.staleDropped),
        });
      }
    } catch (err) {
      const error = { code: 'LOCATION_ERROR', message: err.message };
      socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
      if (typeof ack === 'function') ack({ success: false, ...error });
    }
  });

  // ── 3. Driver Presence Heartbeat (`driver:heartbeat`) ───────────
  socket.on(SOCKET_EVENTS.CLIENT_HEARTBEAT, async (data, ack) => {
    try {
      if (userRole !== 'driver') {
        const error = {
          code: 'FORBIDDEN',
          message: 'Only active drivers are authorized to transmit presence heartbeats.',
        };
        socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
        if (typeof ack === 'function') ack({ success: false, ...error });
        return;
      }

      const serverTime = await touchDriverPresence(userId);

      const response = {
        success: true,
        timestamp: Date.now(),
        serverTime: serverTime ? serverTime.toISOString() : new Date().toISOString(),
        intervalMs: config.presence?.heartbeatIntervalMs || 15000,
      };

      socket.emit(SOCKET_EVENTS.SERVER_HEARTBEAT_ACK, response);
      if (typeof ack === 'function') ack(response);
    } catch (err) {
      const error = { code: 'HEARTBEAT_ERROR', message: err.message };
      socket.emit(SOCKET_EVENTS.SERVER_ERROR, error);
      if (typeof ack === 'function') ack({ success: false, ...error });
    }
  });

  // ── Clean Up on Disconnect ──────────────────────────────────────
  socket.on('disconnect', () => {
    if (userRole === 'driver') {
      const { allDisconnected } = unregisterDriverSocket(userId, socket.id);
      if (allDisconnected) {
        // Driver has zero active socket sessions left across all tabs
        locationThrottleMap.delete(userId);
        handleDriverDisconnect(userId).catch((err) => {
          console.warn('Could not update driver disconnect presence:', err.message);
        });
      }
    }
  });
}

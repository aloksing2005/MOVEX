/**
 * MOVEX — Real-Time Tracking & Socket.IO Constants
 *
 * Phase 6 Real-Time Communication Configuration
 *
 * Design Principles:
 *  - Deterministic event naming contract
 *  - Strict forward ride state transitions
 *  - Rate-limiting threshold for live driver telemetry
 */

import { RIDE_STATUS } from '../models/RideRequest.js';

export const LOCATION_UPDATE_MIN_INTERVAL_MS = 1000; // 1 second throttle

export const SOCKET_EVENTS = Object.freeze({
  // Client -> Server
  CLIENT_JOIN: 'ride:join',
  CLIENT_JOIN_RIDE: 'ride:join',
  CLIENT_LOCATION_UPDATE: 'driver:location:update',
  CLIENT_HEARTBEAT: 'driver:heartbeat',

  // Server -> Client
  SERVER_STATUS: 'ride:status',
  SERVER_RIDE_STATUS: 'ride:status',
  SERVER_DRIVER_LOCATION: 'ride:driver-location',
  SERVER_DRIVER_OFFER: 'driver:offer',
  SERVER_DRIVER_OFFER_REVOKED: 'driver:offer:revoked',
  SERVER_HEARTBEAT_ACK: 'driver:heartbeat:ack',
  SERVER_ERROR: 'ride:error',
  SERVER_JOINED: 'ride:joined',
});

/**
 * Valid forward ride status transitions.
 * Transitions outside these exact pairs are rejected with HTTP 400.
 */
export const VALID_FORWARD_STATUS_TRANSITIONS = Object.freeze({
  [RIDE_STATUS.ACCEPTED]: [RIDE_STATUS.ARRIVING],
  [RIDE_STATUS.ARRIVING]: [RIDE_STATUS.IN_PROGRESS],
  [RIDE_STATUS.IN_PROGRESS]: [RIDE_STATUS.COMPLETED],
});

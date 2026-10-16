/**
 * MOVEX — Driver Presence & Heartbeat Service
 *
 * Phase 7F.14 Real-Device GPS & Driver Presence Reliability
 *
 * Architecture & Guarantees:
 *  - Server-authoritative last-seen tracking (never trusts client timestamps)
 *  - Multi-tab / multi-socket session tracking per driver (closing one tab does not drop presence if another tab is active)
 *  - Disconnect handling: when all sessions close, marks driver presence inactive
 *  - Stale presence detection: drivers inactive beyond DRIVER_STALE_TIMEOUT_MS are excluded from matching
 *  - Active ride safety: presence timeouts and socket disconnects NEVER corrupt or cancel active accepted trips
 *  - Graceful shutdown lifecycle hooks
 */

import mongoose from 'mongoose';
import DriverProfile from '../models/DriverProfile.js';
import { config } from '../config/env.js';

// Map<string, Set<string>>: driverUserId -> Set<socketId>
const driverSocketSessions = new Map();

let presenceWorkerInterval = null;
let isCycleRunning = false;
let isPresenceReconciled = true;
let reconciliationError = null;

/**
 * Returns the current startup presence reconciliation state.
 *
 * @returns {{ reconciled: boolean, error: string|null }}
 */
export function getPresenceReconciliationState() {
  return {
    reconciled: isPresenceReconciled,
    error: reconciliationError,
  };
}

/**
 * Sets presence reconciliation state (used for testing).
 *
 * @param {boolean} [reconciled=false]
 * @param {string|null} [error=null]
 */
export function setPresenceReconciliationForTest(reconciled = false, error = null) {
  isPresenceReconciled = reconciled;
  reconciliationError = error;
}

/**
 * Normalizes an ObjectId or string driver ID to a clean string.
 *
 * @param {string|mongoose.Types.ObjectId} id
 * @returns {string}
 */
function normalizeId(id) {
  if (!id) return '';
  return id.toString();
}

/**
 * Registers an active socket session for an authenticated driver.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @param {string} socketId
 * @returns {{ socketCount: number }}
 */
export function registerDriverSocket(driverUserId, socketId) {
  const uid = normalizeId(driverUserId);
  if (!uid || !socketId) return { socketCount: 0 };

  if (!driverSocketSessions.has(uid)) {
    driverSocketSessions.set(uid, new Set());
  }

  const sessions = driverSocketSessions.get(uid);
  sessions.add(socketId);

  return { socketCount: sessions.size };
}

/**
 * Unregisters a socket session when a socket disconnects.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @param {string} socketId
 * @returns {{ socketCount: number, allDisconnected: boolean }}
 */
export function unregisterDriverSocket(driverUserId, socketId) {
  const uid = normalizeId(driverUserId);
  if (!uid || !socketId) return { socketCount: 0, allDisconnected: true };

  const sessions = driverSocketSessions.get(uid);
  if (!sessions) {
    return { socketCount: 0, allDisconnected: true };
  }

  sessions.delete(socketId);
  if (sessions.size === 0) {
    driverSocketSessions.delete(uid);
    return { socketCount: 0, allDisconnected: true };
  }

  return { socketCount: sessions.size, allDisconnected: false };
}

/**
 * Gets the number of active socket sessions for a driver.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @returns {number}
 */
export function getDriverSocketCount(driverUserId) {
  const uid = normalizeId(driverUserId);
  const sessions = driverSocketSessions.get(uid);
  return sessions ? sessions.size : 0;
}

/**
 * Checks whether a driver has at least one active socket session connected.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @returns {boolean}
 */
export function isDriverSocketConnected(driverUserId) {
  return getDriverSocketCount(driverUserId) > 0;
}

/**
 * Clears all active socket sessions (used for test teardown).
 */
export function clearAllDriverSocketSessions() {
  driverSocketSessions.clear();
}

/**
 * Server-authoritatively updates the driver's lastSeenAt timestamp.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @param {Date} [serverTime=new Date()]
 * @returns {Promise<Date>}
 */
export async function touchDriverPresence(driverUserId, serverTime = new Date()) {
  const uid = normalizeId(driverUserId);
  if (!uid || !mongoose.Types.ObjectId.isValid(uid)) {
    return null;
  }

  const effectiveTime = serverTime instanceof Date ? serverTime : new Date();

  await DriverProfile.updateOne(
    { user: uid },
    { $set: { lastSeenAt: effectiveTime } },
  );

  return effectiveTime;
}

/**
 * Handles complete disconnection of all socket sessions for a driver.
 * Sets lastSeenAt to null to immediately exclude from new offer dispatch.
 * Does NOT touch active trips or alter availability toggle.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @returns {Promise<void>}
 */
export async function handleDriverDisconnect(driverUserId) {
  const uid = normalizeId(driverUserId);
  if (!uid || !mongoose.Types.ObjectId.isValid(uid)) {
    return;
  }

  await DriverProfile.updateOne(
    { user: uid },
    { $set: { lastSeenAt: null } },
  );
}

/**
 * Checks whether a driver's presence is considered fresh based on configured timeout.
 *
 * @param {object} profile - DriverProfile document or safe object
 * @param {object} [options={}]
 * @param {number} [options.staleTimeoutMs]
 * @returns {boolean}
 */
export function isDriverFresh(profile, options = {}) {
  if (!profile || !profile.lastSeenAt) {
    return false;
  }

  const timeoutMs = options.staleTimeoutMs || config.presence.staleTimeoutMs || 45000;
  const lastSeenMs = new Date(profile.lastSeenAt).getTime();
  if (isNaN(lastSeenMs)) {
    return false;
  }

  return Date.now() - lastSeenMs <= timeoutMs;
}

/**
 * Performs a single presence sweep cycle: identifies stale online drivers.
 * Note: Only logs and inspects stale counts; does NOT cancel active trips.
 *
 * @returns {Promise<{ staleCount: number, checkedCount: number }>}
 */
export async function sweepStaleDrivers() {
  const staleThreshold = new Date(Date.now() - config.presence.staleTimeoutMs);

  const staleProfiles = await DriverProfile.find({
    isAvailable: true,
    $or: [
      { lastSeenAt: null },
      { lastSeenAt: { $lt: staleThreshold } },
    ],
  }).select('_id user lastSeenAt isAvailable');

  return {
    staleCount: staleProfiles.length,
    checkedCount: staleProfiles.length,
  };
}

/**
 * Starts the periodic presence worker to monitor stale driver presence.
 *
 * @param {object} [options={}]
 * @param {number} [options.intervalMs]
 * @returns {{ active: boolean, intervalMs: number }}
 */
export function startPresenceWorker(options = {}) {
  const intervalMs =
    options.intervalMs ||
    config.presence?.sweepIntervalMs ||
    30000;

  if (presenceWorkerInterval) {
    return { active: true, intervalMs, message: 'Presence worker already running' };
  }

  presenceWorkerInterval = setInterval(async () => {
    if (isCycleRunning) return;
    isCycleRunning = true;
    try {
      await sweepStaleDrivers();
    } catch (err) {
      console.warn('[DriverPresenceWorker] Sweep cycle error:', err.message);
    } finally {
      isCycleRunning = false;
    }
  }, intervalMs);

  // Unref in Node to prevent keeping event loop alive during test runs
  if (presenceWorkerInterval && typeof presenceWorkerInterval.unref === 'function') {
    presenceWorkerInterval.unref();
  }

  return { active: true, intervalMs, message: 'Presence worker started' };
}

/**
 * Stops the background presence worker cleanly (for tests or graceful shutdown).
 */
export function stopPresenceWorker() {
  if (presenceWorkerInterval) {
    clearInterval(presenceWorkerInterval);
    presenceWorkerInterval = null;
  }
  isCycleRunning = false;
}

/**
 * Safely reconciles driver presence state during server startup.
 *
 * Problem it solves (Phase 7F.15 Audit & Phase 7F.16 Hardening):
 *  - After an unexpected server crash or reboot, drivers who were marked online
 *    in a prior process still have a recent lastSeenAt timestamp in MongoDB.
 *  - For up to DRIVER_STALE_TIMEOUT_MS (45s), matchingService might select these
 *    drivers and dispatch offers to empty Socket.IO rooms on the new process.
 *
 * Guarantees:
 *  - Sets lastSeenAt = null for drivers who do not have an active socket on this process.
 *  - Preserves driver isAvailable toggle setting (does not turn offline drivers online or vice-versa).
 *  - Does NOT touch, cancel, or modify any active RideRequest (ACCEPTED, ARRIVING, IN_PROGRESS).
 *  - Fully idempotent: can be executed multiple times without side effects.
 *  - Must be called on server bootstrap AFTER connectDB() and BEFORE httpServer.listen().
 *  - If database operations fail, logs safe operational error, keeps reconciled = false, and blocks unsafe readiness.
 *
 * @returns {Promise<{ success: boolean, reconciledCount: number, error?: string }>}
 */
export async function reconcileStartupDriverPresence() {
  try {
    // If database connection is not ready, fail fast
    if (mongoose.connection.readyState !== 1) {
      const msg = 'Cannot reconcile driver presence: MongoDB is not connected.';
      isPresenceReconciled = false;
      reconciliationError = msg;
      console.error(`[PresenceReconciliation] ❌ ${msg}`);
      return { success: false, reconciledCount: 0, error: msg };
    }

    // Identify all drivers who currently have active in-memory sockets on this process
    const activeDriverIds = Array.from(driverSocketSessions.keys());
    const activeObjectIds = activeDriverIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    // Drivers with NO active socket on this new process must have lastSeenAt set to null.
    // This requires them to establish a fresh socket connection (which calls touchDriverPresence)
    // or send a fresh REST heartbeat before receiving new offers.
    const query = {
      isAvailable: true,
      lastSeenAt: { $ne: null },
    };

    if (activeObjectIds.length > 0) {
      query.user = { $nin: activeObjectIds };
    }

    const result = await DriverProfile.updateMany(query, {
      $set: { lastSeenAt: null },
    });

    isPresenceReconciled = true;
    reconciliationError = null;

    console.log(
      `[PresenceReconciliation] ✅ Startup presence reconciliation complete: reset lastSeenAt for ${result.modifiedCount} driver(s).`,
    );

    return {
      success: true,
      reconciledCount: result.modifiedCount,
    };
  } catch (err) {
    isPresenceReconciled = false;
    reconciliationError = err.message;
    console.error('[PresenceReconciliation] ❌ Error during startup presence reconciliation:', err.message);
    return {
      success: false,
      reconciledCount: 0,
      error: err.message,
    };
  }
}


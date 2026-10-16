/**
 * MOVEX — Scheduled Dispatch Service & Worker
 * Phase 7B.3 Crash Recovery Hardening, Safe Retries & Matching Reliability
 *
 * Responsibilities:
 *  - Deterministic 15-minute dispatch window evaluation:
 *      dispatchDueAt = scheduledPickupTime - 15 minutes
 *  - MongoDB-backed atomic conditional transitions (SCHEDULED -> MATCHING)
 *  - Explicit matching operation state and bounded lease management:
 *      (IDLE -> MATCHING_IN_PROGRESS -> COMPLETED / FAILED)
 *  - Expired lease detection and safe resumption of interrupted matching work
 *  - Idempotent retries without incrementing matchingAttempts or duplicating audit history
 *  - Lifecycle & cancellation race protection (terminal states never overwritten)
 *  - Deterministic integration with rankDriversForRide from matchingService
 *  - Honest no-driver handling (retains MATCHING without fabrication or auto-acceptance)
 *  - Missed/past pickup time protection (remains pending in SCHEDULED as OVERDUE_PENDING)
 *  - Socket.IO emission only after successful DB state persistence
 *  - Clean background timer management with deterministic manual clock testability
 */

import crypto from 'crypto';
import mongoose from 'mongoose';
import RideRequest, {
  BOOKING_TYPE,
  RIDE_STATUS,
} from '../models/RideRequest.js';
import { rankDriversForRide } from './matchingService.js';

export const SCHEDULED_DISPATCH_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const DEFAULT_LEASE_DURATION_MS = 30 * 1000; // 30 seconds
export const DEFAULT_POLL_INTERVAL_MS = 10000; // 10 seconds

export const MATCHING_OP_STATE = {
  IDLE: 'IDLE',
  DISPATCHING: 'DISPATCHING',
  MATCHING_IN_PROGRESS: 'MATCHING_IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
};

let workerInterval = null;
let isCycleRunning = false;
let isShuttingDown = false;

/**
 * Evaluates whether a given scheduled ride is eligible for automatic initial dispatch.
 *
 * @param {object} ride
 * @param {Date|number} [currentTime=new Date()]
 * @returns {boolean}
 */
export function isRideEligibleForDispatch(ride, currentTime = new Date()) {
  if (!ride) return false;
  if (ride.bookingType !== BOOKING_TYPE.SCHEDULED) return false;
  if (ride.status !== RIDE_STATUS.SCHEDULED) return false;
  if (!ride.scheduledPickupTime) return false;

  const now = currentTime instanceof Date ? currentTime.getTime() : new Date(currentTime).getTime();
  const schedTime = new Date(ride.scheduledPickupTime).getTime();

  if (isNaN(schedTime)) return false;

  // Window: dispatchDueAt <= now < scheduledPickupTime
  const dispatchDueAt = schedTime - SCHEDULED_DISPATCH_WINDOW_MS;
  return now >= dispatchDueAt && now < schedTime;
}

/**
 * Atomically claims a scheduled ride from SCHEDULED to MATCHING with a bounded lease.
 *
 * @param {string|mongoose.Types.ObjectId} rideId
 * @param {Date|number} [currentTime=new Date()]
 * @param {object} [options={}]
 * @param {number} [options.leaseDurationMs=DEFAULT_LEASE_DURATION_MS]
 * @param {string} [options.operationId]
 * @returns {Promise<{ success: boolean, claimedRide?: object, operationId?: string, reason?: string }>}
 */
export async function claimScheduledRideForDispatch(rideId, currentTime = new Date(), options = {}) {
  if (!mongoose.Types.ObjectId.isValid(rideId)) {
    return { success: false, reason: 'INVALID_ID' };
  }

  const now = currentTime instanceof Date ? currentTime : new Date(currentTime);
  const nowMs = now.getTime();
  const leaseDurationMs = options.leaseDurationMs || DEFAULT_LEASE_DURATION_MS;
  const leaseExpiresAt = new Date(nowMs + leaseDurationMs);
  const operationId = options.operationId || crypto.randomUUID();
  const windowThreshold = new Date(nowMs + SCHEDULED_DISPATCH_WINDOW_MS);

  const claimedRide = await RideRequest.findOneAndUpdate(
    {
      _id: rideId,
      status: RIDE_STATUS.SCHEDULED,
      bookingType: BOOKING_TYPE.SCHEDULED,
      scheduledPickupTime: {
        $lte: windowThreshold,
        $gt: now, // Must not have already passed
      },
    },
    {
      $set: {
        status: RIDE_STATUS.MATCHING,
        autoDispatchedAt: now,
        'matchingOperation.state': MATCHING_OP_STATE.MATCHING_IN_PROGRESS,
        'matchingOperation.operationId': operationId,
        'matchingOperation.leaseExpiresAt': leaseExpiresAt,
        'matchingOperation.lastError': null,
      },
      $inc: { matchingAttempts: 1 },
      $push: {
        matchingHistory: {
          action: 'INITIAL_MATCHING',
          timestamp: now,
          details: 'Automatically dispatched by scheduled ride worker (15m window)',
        },
      },
    },
    { returnDocument: 'after' },
  );

  if (!claimedRide) {
    return { success: false, reason: 'CLAIM_FAILED' };
  }

  return { success: true, claimedRide, operationId };
}

/**
 * Atomically acquires or recovers an expired or failed lease on a ride already in MATCHING.
 * Does NOT re-increment matchingAttempts or duplicate INITIAL_MATCHING audit entries.
 *
 * @param {string|mongoose.Types.ObjectId} rideId
 * @param {Date|number} [currentTime=new Date()]
 * @param {object} [options={}]
 * @param {number} [options.leaseDurationMs=DEFAULT_LEASE_DURATION_MS]
 * @param {string} [options.operationId]
 * @returns {Promise<{ success: boolean, claimedRide?: object, operationId?: string, reason?: string }>}
 */
export async function claimExpiredMatchingLease(rideId, currentTime = new Date(), options = {}) {
  if (!mongoose.Types.ObjectId.isValid(rideId)) {
    return { success: false, reason: 'INVALID_ID' };
  }

  const now = currentTime instanceof Date ? currentTime : new Date(currentTime);
  const nowMs = now.getTime();
  const leaseDurationMs = options.leaseDurationMs || DEFAULT_LEASE_DURATION_MS;
  const leaseExpiresAt = new Date(nowMs + leaseDurationMs);
  const operationId = options.operationId || crypto.randomUUID();

  const claimedRide = await RideRequest.findOneAndUpdate(
    {
      _id: rideId,
      status: RIDE_STATUS.MATCHING,
      bookingType: BOOKING_TYPE.SCHEDULED,
      $or: [
        {
          'matchingOperation.state': {
            $in: [
              MATCHING_OP_STATE.DISPATCHING,
              MATCHING_OP_STATE.MATCHING_IN_PROGRESS,
              MATCHING_OP_STATE.FAILED,
            ],
          },
          'matchingOperation.leaseExpiresAt': { $lte: now },
        },
        {
          'matchingOperation.state': {
            $in: [
              MATCHING_OP_STATE.DISPATCHING,
              MATCHING_OP_STATE.MATCHING_IN_PROGRESS,
            ],
          },
          'matchingOperation.leaseExpiresAt': null,
        },
        {
          'matchingOperation.state': { $exists: false },
        },
      ],
    },
    {
      $set: {
        'matchingOperation.state': MATCHING_OP_STATE.MATCHING_IN_PROGRESS,
        'matchingOperation.operationId': operationId,
        'matchingOperation.leaseExpiresAt': leaseExpiresAt,
        'matchingOperation.lastError': null,
      },
      $inc: { 'matchingOperation.recoveryCount': 1 },
      $push: {
        matchingHistory: {
          action: 'LEASE_RECOVERED',
          timestamp: now,
          details: 'Recovered interrupted matching operation lease',
        },
      },
    },
    { returnDocument: 'after' },
  );

  if (!claimedRide) {
    return { success: false, reason: 'LEASE_CLAIM_FAILED' };
  }

  return { success: true, claimedRide, operationId };
}

/**
 * Executes driver candidate ranking and commits the matching operation completion.
 * Protected against concurrent cancellation: final update requires status === 'MATCHING'.
 *
 * @param {string|mongoose.Types.ObjectId} rideId
 * @param {string} operationId
 * @param {Date|number} [currentTime=new Date()]
 * @param {object} [options={}]
 * @returns {Promise<{ success: boolean, candidateCount?: number, ride?: object, reason?: string, error?: string }>}
 */
export async function executeMatchingWorkflow(rideId, operationId, currentTime = new Date(), options = {}) {
  const now = currentTime instanceof Date ? currentTime : new Date(currentTime);

  let candidates = [];
  try {
    // Deterministic ranking of available drivers via matchingService
    candidates = await rankDriversForRide(rideId);
  } catch (err) {
    // If matching computation throws, record FAILED and release lease immediately for safe retry
    await RideRequest.findOneAndUpdate(
      {
        _id: rideId,
        status: RIDE_STATUS.MATCHING,
        'matchingOperation.operationId': operationId,
      },
      {
        $set: {
          'matchingOperation.state': MATCHING_OP_STATE.FAILED,
          'matchingOperation.lastError': err.message,
          'matchingOperation.leaseExpiresAt': now, // release lease so next cycle or manual call can retry
        },
      },
    );
    return { success: false, reason: 'MATCHING_ENGINE_ERROR', error: err.message };
  }

  // Atomically finalize matching operation state.
  // CRITICAL: Filter ensures status is still MATCHING (protects against cancellation race).
  const finalRide = await RideRequest.findOneAndUpdate(
    {
      _id: rideId,
      status: RIDE_STATUS.MATCHING,
      'matchingOperation.operationId': operationId,
    },
    {
      $set: {
        'matchingOperation.state': MATCHING_OP_STATE.COMPLETED,
        'matchingOperation.completedAt': now,
        'matchingOperation.leaseExpiresAt': null,
        'matchingOperation.candidateCount': candidates ? candidates.length : 0,
        'matchingOperation.lastError': null,
      },
    },
    { returnDocument: 'after' },
  );

  if (!finalRide) {
    // Status changed (e.g. passenger cancelled during ranking) or lease expired and was claimed by another worker
    return { success: false, reason: 'STATE_CHANGED_OR_LEASE_LOST' };
  }

  // Emit Socket.IO event ONLY after database persistence has succeeded
  try {
    const { emitRideStatus } = await import('../socket/index.js');
    emitRideStatus(finalRide._id.toString(), {
      rideId: finalRide._id.toString(),
      status: RIDE_STATUS.MATCHING,
      bookingType: BOOKING_TYPE.SCHEDULED,
      scheduledPickupTime: finalRide.scheduledPickupTime,
      autoDispatchedAt: finalRide.autoDispatchedAt,
      matchingOperation: {
        state: finalRide.matchingOperation.state,
        candidateCount: finalRide.matchingOperation.candidateCount,
        completedAt: finalRide.matchingOperation.completedAt,
        recoveryCount: finalRide.matchingOperation.recoveryCount,
      },
      candidateCount: candidates ? candidates.length : 0,
      updatedAt: finalRide.updatedAt,
    });
  } catch (err) {
    console.warn(`[ScheduledDispatchWorker] Socket emit warning for ride ${rideId}:`, err.message);
  }

  // Phase 7F.13: Dispatch real-time offers to eligible candidates
  try {
    const { dispatchOffersForRide } = await import('./matchingService.js');
    await dispatchOffersForRide(finalRide);
  } catch (err) {
    console.warn(`[ScheduledDispatchWorker] Real-time offer dispatch warning for ride ${rideId}:`, err.message);
  }

  return {
    success: true,
    candidateCount: candidates ? candidates.length : 0,
    ride: finalRide.toSafeObject(),
  };
}

/**
 * Dispatches a scheduled ride with full crash recovery hardening and lease protection.
 *
 * @param {string|mongoose.Types.ObjectId} rideId
 * @param {Date|number} [currentTime=new Date()]
 * @param {object} [options={}]
 * @returns {Promise<{ success: boolean, reason?: string, ride?: object, candidateCount?: number }>}
 */
export async function dispatchScheduledRide(rideId, currentTime = new Date(), options = {}) {
  if (!mongoose.Types.ObjectId.isValid(rideId)) {
    return { success: false, reason: 'INVALID_ID' };
  }

  const now = currentTime instanceof Date ? currentTime : new Date(currentTime);
  const nowMs = now.getTime();

  // 1. Attempt initial claim (SCHEDULED -> MATCHING)
  const initialClaim = await claimScheduledRideForDispatch(rideId, now, options);

  if (initialClaim.success) {
    // Execute matching workflow with acquired lease
    const workflowResult = await executeMatchingWorkflow(rideId, initialClaim.operationId, now, options);
    return workflowResult;
  }

  // 2. If not eligible for initial claim, check if ride is already in MATCHING with expired/failed lease
  const expiredClaim = await claimExpiredMatchingLease(rideId, now, options);
  if (expiredClaim.success) {
    const workflowResult = await executeMatchingWorkflow(rideId, expiredClaim.operationId, now, options);
    return workflowResult;
  }

  // 3. Diagnostic checks for reporting exact status
  const existing = await RideRequest.findById(rideId).select(
    'status bookingType scheduledPickupTime matchingOperation',
  );
  if (!existing) {
    return { success: false, reason: 'NOT_FOUND' };
  }
  if (existing.bookingType !== BOOKING_TYPE.SCHEDULED) {
    return { success: false, reason: 'NOT_SCHEDULED_TYPE' };
  }
  if (existing.status !== RIDE_STATUS.SCHEDULED) {
    return { success: false, reason: 'ALREADY_DISPATCHED_OR_TERMINAL', status: existing.status };
  }

  const schedMs = new Date(existing.scheduledPickupTime).getTime();
  if (nowMs >= schedMs) {
    return { success: false, reason: 'PICKUP_TIME_PASSED' };
  }
  if (nowMs < schedMs - SCHEDULED_DISPATCH_WINDOW_MS) {
    return { success: false, reason: 'TOO_EARLY' };
  }

  return { success: false, reason: 'CLAIM_FAILED' };
}

/**
 * Safely retries a failed or expired matching operation on an already-dispatched ride in MATCHING.
 * Does not re-increment matchingAttempts or duplicate INITIAL_MATCHING audit entries.
 *
 * @param {string|mongoose.Types.ObjectId} rideId
 * @param {Date|number} [currentTime=new Date()]
 * @param {object} [options={}]
 * @returns {Promise<{ success: boolean, reason?: string, ride?: object }>}
 */
export async function retryFailedMatchingOperation(rideId, currentTime = new Date(), options = {}) {
  const now = currentTime instanceof Date ? currentTime : new Date(currentTime);
  const leaseClaim = await claimExpiredMatchingLease(rideId, now, options);

  if (!leaseClaim.success) {
    return { success: false, reason: 'LEASE_NOT_AVAILABLE', details: leaseClaim.reason };
  }

  return executeMatchingWorkflow(rideId, leaseClaim.operationId, now, options);
}

/**
 * Periodically or manually scans MongoDB for:
 *   1. Eligible SCHEDULED rides to dispatch
 *   2. Interrupted/stuck MATCHING rides with expired leases to recover
 *
 * @param {Date|number} [currentTime=new Date()]
 * @param {object} [options={}]
 * @returns {Promise<{ checkedAt: Date, dueCount: number, dispatchedCount: number, recoveredCount: number, results: Array<object> }>}
 */
export async function processDueScheduledRides(currentTime = new Date(), options = {}) {
  const now = currentTime instanceof Date ? currentTime : new Date(currentTime);
  const nowMs = now.getTime();
  const windowThreshold = new Date(nowMs + SCHEDULED_DISPATCH_WINDOW_MS);

  if (isShuttingDown) {
    return {
      checkedAt: now,
      dueCount: 0,
      dispatchedCount: 0,
      recoveredCount: 0,
      results: [],
      shutdown: true,
    };
  }

  // 1. Query eligible SCHEDULED rides within the 15-minute window
  const dueRides = await RideRequest.find({
    status: RIDE_STATUS.SCHEDULED,
    bookingType: BOOKING_TYPE.SCHEDULED,
    scheduledPickupTime: {
      $lte: windowThreshold,
      $gt: now, // Must not be past pickup time
    },
  }).select('_id scheduledPickupTime');

  // 2. Query interrupted/stuck MATCHING rides with expired leases or failed states
  const expiredLeaseRides = await RideRequest.find({
    status: RIDE_STATUS.MATCHING,
    bookingType: BOOKING_TYPE.SCHEDULED,
    $or: [
      {
        'matchingOperation.state': {
          $in: [
            MATCHING_OP_STATE.DISPATCHING,
            MATCHING_OP_STATE.MATCHING_IN_PROGRESS,
            MATCHING_OP_STATE.FAILED,
          ],
        },
        'matchingOperation.leaseExpiresAt': { $lte: now },
      },
      {
        'matchingOperation.state': {
          $in: [
            MATCHING_OP_STATE.DISPATCHING,
            MATCHING_OP_STATE.MATCHING_IN_PROGRESS,
          ],
        },
        'matchingOperation.leaseExpiresAt': null,
      },
      {
        'matchingOperation.state': { $exists: false },
      },
    ],
  }).select('_id scheduledPickupTime');

  const results = [];
  let dispatchedCount = 0;
  let recoveredCount = 0;

  // Process initial dispatches
  for (const ride of dueRides) {
    if (isShuttingDown) {
      break;
    }
    try {
      const outcome = await dispatchScheduledRide(ride._id, now, options);
      if (outcome.success) {
        dispatchedCount++;
      }
      results.push({ rideId: ride._id.toString(), type: 'INITIAL_DISPATCH', ...outcome });
    } catch (err) {
      console.error(`[ScheduledDispatchWorker] Error dispatching ride ${ride._id}:`, err.message);
      results.push({ rideId: ride._id.toString(), type: 'INITIAL_DISPATCH', success: false, error: err.message });
    }
  }

  // Process expired lease recoveries
  for (const ride of expiredLeaseRides) {
    if (isShuttingDown) {
      break;
    }
    try {
      const outcome = await retryFailedMatchingOperation(ride._id, now, options);
      if (outcome.success) {
        recoveredCount++;
      }
      results.push({ rideId: ride._id.toString(), type: 'LEASE_RECOVERY', ...outcome });
    } catch (err) {
      console.error(`[ScheduledDispatchWorker] Error recovering lease for ride ${ride._id}:`, err.message);
      results.push({ rideId: ride._id.toString(), type: 'LEASE_RECOVERY', success: false, error: err.message });
    }
  }

  return {
    checkedAt: now,
    dueCount: dueRides.length,
    dispatchedCount,
    recoveredCount,
    results,
  };
}

/**
 * Starts the background scheduled dispatch worker interval.
 *
 * @param {object} [options={}]
 * @param {number} [options.intervalMs]
 * @returns {object} Worker status
 */
export function startScheduledDispatchWorker(options = {}) {
  const intervalMs =
    options.intervalMs ||
    Number(process.env.SCHEDULED_DISPATCH_POLL_INTERVAL_MS) ||
    DEFAULT_POLL_INTERVAL_MS;

  if (workerInterval) {
    return { active: true, intervalMs, message: 'Worker is already running' };
  }

  // Periodic poll loop with concurrency protection
  workerInterval = setInterval(async () => {
    if (isCycleRunning) return;
    isCycleRunning = true;
    try {
      const result = await processDueScheduledRides();
      if (result.dispatchedCount > 0 || result.recoveredCount > 0) {
        console.log(
          `[ScheduledDispatchWorker] Dispatched ${result.dispatchedCount}, Recovered ${result.recoveredCount} scheduled ride(s).`,
        );
      }
    } catch (err) {
      console.error('[ScheduledDispatchWorker] Worker cycle error:', err.message);
    } finally {
      isCycleRunning = false;
    }
  }, intervalMs);

  // Immediate initial run for restart recovery
  processDueScheduledRides().then((res) => {
    if (res.dispatchedCount > 0 || res.recoveredCount > 0) {
      console.log(
        `[ScheduledDispatchWorker] Restart recovery dispatched ${res.dispatchedCount}, recovered ${res.recoveredCount} ride(s).`,
      );
    }
  }).catch((err) => {
    console.error('[ScheduledDispatchWorker] Initial recovery error:', err.message);
  });

  return { active: true, intervalMs, message: 'Worker started successfully' };
}

/**
 * Stops the background scheduled dispatch worker interval cleanly.
 *
 * @param {object} [options={}]
 * @param {boolean} [options.shuttingDown=false] When true, sets isShuttingDown to halt active loops
 */
export function stopScheduledDispatchWorker(options = {}) {
  if (workerInterval) {
    clearInterval(workerInterval);
    workerInterval = null;
  }
  if (options.shuttingDown) {
    isShuttingDown = true;
  }
}

/**
 * Waits for any currently active dispatch cycle to complete up to maxWaitMs.
 * If the cycle does not complete within maxWaitMs, returns false (relying on lease expiration).
 *
 * @param {number} [maxWaitMs=3000]
 * @returns {Promise<boolean>}
 */
export async function waitForActiveCycle(maxWaitMs = 3000) {
  if (!isCycleRunning) return true;
  const start = Date.now();
  while (isCycleRunning && Date.now() - start < maxWaitMs) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return !isCycleRunning;
}

/**
 * Resets worker state and flags (useful for test isolation).
 */
export function resetWorkerState() {
  if (workerInterval) {
    clearInterval(workerInterval);
    workerInterval = null;
  }
  isCycleRunning = false;
  isShuttingDown = false;
}

/**
 * Returns current worker status.
 */
export function getScheduledDispatchWorkerStatus() {
  return {
    active: Boolean(workerInterval),
    isCycleRunning,
    isShuttingDown,
  };
}


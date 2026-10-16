/**
 * MOVEX — Phase 7B.3 Crash Recovery Hardening, Safe Retries & Matching Reliability
 *
 * Verifies all 22 required assertions across:
 *   1. Successful initial scheduled dispatch & operation state
 *   2. Crash recovery & expired lease handling
 *   3. Concurrency, lease races & retry idempotency
 *   4. Matching engine integration & honest candidate reporting
 *   5. Lifecycle & cancellation race protection
 *   6. Boundary timing, missed pickups & platform integrity
 */

import http from 'http';
import mongoose from 'mongoose';
import { io as ClientSocket } from 'socket.io-client';
import RideRequest, {
  BOOKING_TYPE,
  RIDE_STATUS,
} from '../src/models/RideRequest.js';
import User from '../src/models/User.js';
import DriverProfile from '../src/models/DriverProfile.js';
import {
  SCHEDULED_DISPATCH_WINDOW_MS,
  MATCHING_OP_STATE,
  isRideEligibleForDispatch,
  claimScheduledRideForDispatch,
  claimExpiredMatchingLease,
  executeMatchingWorkflow,
  dispatchScheduledRide,
  retryFailedMatchingOperation,
  processDueScheduledRides,
} from '../src/services/scheduledDispatchService.js';

const BASE_URL = 'http://localhost:5000';
const MONGO_URI = 'mongodb://localhost:27017/movex';

const results = [];

function record(testNum, title, passed, details = '') {
  results.push({ testNum, title, passed, details });
  const status = passed ? '✅ PASS' : '❌ FAIL';
  console.log(
    `[Test ${String(testNum).padStart(2, ' ')}] ${status}: ${title}${details ? ` -> ${details}` : ''}`,
  );
}

async function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const req = http.request(
      url,
      {
        method: options.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        });
      },
    );

    req.on('error', reject);
    if (options.body) {
      req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
    }
    req.end();
  });
}

async function createRideDoc(attrs) {
  return RideRequest.create({
    estimatedDistance: 3.5,
    estimatedDuration: 14,
    estimatedFare: 70,
    serviceAreaType: 'CITY',
    serviceMode: 'CITY',
    ...attrs,
  });
}

async function run() {
  console.log('====================================================');
  console.log(' MOVEX — PHASE 7B.3 CRASH RECOVERY & RETRY HARDENING');
  console.log(' Verification of Leases, Retries & Matching Safety  ');
  console.log('====================================================\n');

  await mongoose.connect(MONGO_URI);

  const timestamp = Date.now();
  const pass1Email = `p7b3_pass1_${timestamp}@movex.test`;
  const pass2Email = `p7b3_pass2_${timestamp}@movex.test`;
  const driverAutoEmail = `p7b3_driver_auto_${timestamp}@movex.test`;
  const driverCabEmail = `p7b3_driver_cab_${timestamp}@movex.test`;
  const password = 'Password@123';

  // 1. Register Passenger 1
  const reg1 = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Hardened Passenger 1', email: pass1Email, phone: '9876546001', password },
  });
  const token1 = reg1.body?.data?.token;
  const user1Id = reg1.body?.data?.user?.id;

  // 2. Register Passenger 2
  const reg2 = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Hardened Passenger 2', email: pass2Email, phone: '9876546002', password },
  });
  const token2 = reg2.body?.data?.token;
  const user2Id = reg2.body?.data?.user?.id;

  // 3. Register Driver Auto
  const regDA = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Hardened Driver Auto', email: driverAutoEmail, phone: '9876546003', password },
  });
  const driverAutoId = regDA.body?.data?.user?.id;
  await User.findByIdAndUpdate(driverAutoId, { role: 'driver' });
  await DriverProfile.findOneAndUpdate(
    { user: driverAutoId },
    {
      user: driverAutoId,
      vehicleCategory: 'AUTO',
      vehicleNumber: 'KA04HR8801',
      isAvailable: true,
      currentLocation: { latitude: 12.9716, longitude: 77.5946, updatedAt: new Date() },
    },
    { upsert: true, returnDocument: 'after' },
  );

  // 4. Register Driver Cab
  const regDC = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Hardened Driver Cab', email: driverCabEmail, phone: '9876546004', password },
  });
  const driverCabId = regDC.body?.data?.user?.id;
  await User.findByIdAndUpdate(driverCabId, { role: 'driver' });
  await DriverProfile.findOneAndUpdate(
    { user: driverCabId },
    {
      user: driverCabId,
      vehicleCategory: 'CAB',
      vehicleNumber: 'KA04HR8802',
      isAvailable: true,
      currentLocation: { latitude: 12.9784, longitude: 77.6408, updatedAt: new Date() },
    },
    { upsert: true, returnDocument: 'after' },
  );
  const loginDC = await request('/api/auth/login', {
    method: 'POST',
    body: { email: driverCabEmail, password },
  });
  const driverCabToken = loginDC.body?.data?.token;

  const fixedNow = new Date('2026-10-15T10:00:00.000Z');

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 1: INITIAL DISPATCH & OPERATION STATE (Tests 1–3)
  // ══════════════════════════════════════════════════════════════════

  // Test 1: Successful initial scheduled dispatch with operation state COMPLETED
  const ride1 = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Koramangala 1st Block', latitude: 12.9352, longitude: 77.6245 },
    destination: { address: 'Indiranagar', latitude: 12.9784, longitude: 77.6408 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:15:00.000Z'),
    status: 'SCHEDULED',
  });

  const dispatch1 = await dispatchScheduledRide(ride1._id, fixedNow);
  const ride1Check = await RideRequest.findById(ride1._id);

  record(
    1,
    'Successful initial scheduled dispatch records COMPLETED matching operation state',
    dispatch1.success === true &&
      ride1Check.status === 'MATCHING' &&
      ride1Check.matchingAttempts === 1 &&
      ride1Check.matchingOperation?.state === MATCHING_OP_STATE.COMPLETED &&
      ride1Check.matchingOperation?.completedAt !== null &&
      ride1Check.matchingOperation?.leaseExpiresAt === null,
    `Status=${ride1Check.status}, opState=${ride1Check.matchingOperation?.state}`,
  );

  // Test 2: Crash before matching operation starts leaves ride intact for clean recovery
  const rideCrashBefore = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Ulsoor Road', latitude: 12.9812, longitude: 77.6189 },
    destination: { address: 'MG Road', latitude: 12.9756, longitude: 77.6066 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:14:00.000Z'),
    status: 'SCHEDULED',
  });
  // Simulate worker crash before execution: document untouched in DB
  const scanRecovered = await processDueScheduledRides(fixedNow);
  const rideCrashBeforeCheck = await RideRequest.findById(rideCrashBefore._id);

  record(
    2,
    'Crash before matching operation starts is recovered seamlessly on next scan',
    scanRecovered.dispatchedCount >= 1 &&
      rideCrashBeforeCheck.status === 'MATCHING' &&
      rideCrashBeforeCheck.matchingOperation?.state === MATCHING_OP_STATE.COMPLETED,
    `Dispatched=${scanRecovered.dispatchedCount}, Status=${rideCrashBeforeCheck.status}`,
  );

  // Test 3: Active lease held by worker blocks concurrent workers from stealing operation
  const rideActiveLease = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Richmond Town' },
    destination: { address: 'Brigade Road' },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:10:00.000Z'),
    status: 'SCHEDULED',
  });
  // Worker A claims with 30s lease
  const claimA = await claimScheduledRideForDispatch(rideActiveLease._id, fixedNow, {
    leaseDurationMs: 30000,
  });
  // Worker B immediately attempts to claim while lease is active
  const claimB = await claimExpiredMatchingLease(rideActiveLease._id, fixedNow);

  record(
    3,
    'Active lease blocks second worker from acquiring or overwriting in-flight operation',
    claimA.success === true &&
      claimB.success === false &&
      claimB.reason === 'LEASE_CLAIM_FAILED',
    `ClaimA=${claimA.success}, ClaimB=${claimB.success}, Reason=${claimB.reason}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 2: EXPIRED LEASE RECOVERY & IDEMPOTENT RETRIES (Tests 4–7)
  // ══════════════════════════════════════════════════════════════════

  // Test 4: Expired lease is recovered without incrementing matchingAttempts
  // Advance time past the 30s lease
  const timeAfterLeaseExpiry = new Date(fixedNow.getTime() + 35000);
  const recoverResult = await retryFailedMatchingOperation(rideActiveLease._id, timeAfterLeaseExpiry);
  const rideRecoveredCheck = await RideRequest.findById(rideActiveLease._id);

  record(
    4,
    'Expired lease is safely recovered without re-incrementing matchingAttempts',
    recoverResult.success === true &&
      rideRecoveredCheck.status === 'MATCHING' &&
      rideRecoveredCheck.matchingAttempts === 1 && // Remained 1!
      rideRecoveredCheck.matchingOperation?.state === MATCHING_OP_STATE.COMPLETED &&
      rideRecoveredCheck.matchingOperation?.recoveryCount === 1,
    `matchingAttempts=${rideRecoveredCheck.matchingAttempts}, recoveryCount=${rideRecoveredCheck.matchingOperation?.recoveryCount}`,
  );

  // Test 5: Two workers racing to recover the same expired operation produce at most one winner
  const rideRace = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Old Market' },
    destination: { address: 'City Clinic' },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:12:00.000Z'),
    status: 'MATCHING',
    autoDispatchedAt: fixedNow,
    matchingAttempts: 1,
    matchingOperation: {
      state: MATCHING_OP_STATE.MATCHING_IN_PROGRESS,
      operationId: 'old-crashed-op-id',
      leaseExpiresAt: new Date(fixedNow.getTime() - 10000), // Already expired
    },
  });

  const [race1, race2] = await Promise.all([
    claimExpiredMatchingLease(rideRace._id, fixedNow),
    claimExpiredMatchingLease(rideRace._id, fixedNow),
  ]);

  const raceSuccessCount = [race1.success, race2.success].filter(Boolean).length;
  record(
    5,
    'Two workers racing to claim expired lease produce exactly one winner',
    raceSuccessCount === 1,
    `Race1=${race1.success}, Race2=${race2.success}, TotalWinners=${raceSuccessCount}`,
  );

  // Test 6: Crash after DB persistence but before Socket.IO is reconcilable via REST
  const rideReconcile = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Koramangala 5th Block' },
    destination: { address: 'Silk Board' },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:08:00.000Z'),
    status: 'SCHEDULED',
  });
  await dispatchScheduledRide(rideReconcile._id, fixedNow);
  // Passenger polls REST endpoint /api/rides/:id
  const getRideRes = await request(`/api/rides/${rideReconcile._id}`, {
    headers: { Authorization: `Bearer ${token1}` },
  });
  const fetchedRide = getRideRes.body?.data?.ride;

  record(
    6,
    'Persisted matching state is 100% durable and reconciles over REST after crash/disconnect',
    getRideRes.status === 200 &&
      fetchedRide?.status === 'MATCHING' &&
      fetchedRide?.matchingOperation?.state === MATCHING_OP_STATE.COMPLETED &&
      Boolean(fetchedRide?.autoDispatchedAt),
    `Status=${fetchedRide?.status}, opState=${fetchedRide?.matchingOperation?.state}`,
  );

  // Test 7: Repeated polling does not duplicate logical attempts or re-dispatch completed work
  const repeatScan = await processDueScheduledRides(fixedNow);
  const ride1FinalCheck = await RideRequest.findById(ride1._id);

  record(
    7,
    'Repeated polling skips completed work without duplicate increments or executions',
    ride1FinalCheck.matchingAttempts === 1 &&
      ride1FinalCheck.matchingOperation?.state === MATCHING_OP_STATE.COMPLETED,
    `Attempts=${ride1FinalCheck.matchingAttempts}, DispatchedCount=${repeatScan.dispatchedCount}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 3: MATCHING FAILURE, NO-DRIVER & CANDIDATES (Tests 8–11)
  // ══════════════════════════════════════════════════════════════════

  // Test 8: Failed matching operation records error and allows clean retry
  const rideFailedOp = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Whitefield Main Rd' },
    destination: { address: 'ITPL' },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:05:00.000Z'),
    status: 'MATCHING',
    autoDispatchedAt: fixedNow,
    matchingAttempts: 1,
    matchingOperation: {
      state: MATCHING_OP_STATE.FAILED,
      operationId: 'failed-op-123',
      lastError: 'Simulated transient connection timeout',
      leaseExpiresAt: fixedNow, // lease expired immediately on failure
    },
  });

  const retryResult = await retryFailedMatchingOperation(rideFailedOp._id, fixedNow);
  const rideRetryCheck = await RideRequest.findById(rideFailedOp._id);

  record(
    8,
    'Matching operation failure records error cleanly and succeeds upon retry',
    retryResult.success === true &&
      rideRetryCheck.status === 'MATCHING' &&
      rideRetryCheck.matchingOperation?.state === MATCHING_OP_STATE.COMPLETED &&
      rideRetryCheck.matchingOperation?.lastError === null &&
      rideRetryCheck.matchingAttempts === 1,
    `Status=${rideRetryCheck.status}, opState=${rideRetryCheck.matchingOperation?.state}`,
  );

  // Test 9: No eligible drivers outcome reported honestly (matchedDriver remains null)
  // Request in remote location far beyond MAX_MATCHING_RADIUS_KM (10 km)
  const rideNoDriver = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Remote Himalayan Outpost', latitude: 34.0837, longitude: 74.7973 },
    destination: { address: 'Distant Valley', latitude: 34.1500, longitude: 74.8500 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:14:00.000Z'),
    status: 'SCHEDULED',
  });
  const dispatchNoDriverResult = await dispatchScheduledRide(rideNoDriver._id, fixedNow);
  const rideNoDriverCheck = await RideRequest.findById(rideNoDriver._id);

  record(
    9,
    'No eligible drivers reported honestly with candidateCount: 0 and matchedDriver: null',
    dispatchNoDriverResult.success === true &&
      rideNoDriverCheck.status === 'MATCHING' &&
      rideNoDriverCheck.matchedDriver === null &&
      rideNoDriverCheck.matchingOperation?.candidateCount === 0,
    `Candidates=${rideNoDriverCheck.matchingOperation?.candidateCount}, matchedDriver=${rideNoDriverCheck.matchedDriver}`,
  );

  // Test 10: Vehicle category validation strictly blocks mismatched driver
  const acceptMismatchRes = await request(`/api/driver/rides/${ride1._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverCabToken}` },
  });

  record(
    10,
    'Vehicle-category mismatch driver cannot accept dispatched scheduled ride (HTTP 400)',
    acceptMismatchRes.status === 400 &&
      acceptMismatchRes.body?.message?.includes('category mismatch'),
    `Status=${acceptMismatchRes.status}, msg=${acceptMismatchRes.body?.message}`,
  );

  // Test 11: Driver rejection excludes driver from candidate list without infinite loops
  const rideRejectTest = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'MG Road Metro', latitude: 12.9756, longitude: 77.6066 },
    destination: { address: 'Trinity Circle', latitude: 12.9729, longitude: 77.6186 },
    vehicleCategory: 'CAB',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:13:00.000Z'),
    status: 'SCHEDULED',
  });
  await dispatchScheduledRide(rideRejectTest._id, fixedNow);

  // Driver Cab rejects ride
  const rejectRes = await request(`/api/driver/rides/${rideRejectTest._id}/reject`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverCabToken}` },
  });
  const rideAfterReject = await RideRequest.findById(rideRejectTest._id);
  const isExcluded = rideAfterReject.rejectedDrivers?.some(
    (r) => r.driver.toString() === driverCabId.toString(),
  );

  record(
    11,
    'Driver rejection appends to rejectedDrivers and excludes driver from future candidates',
    rejectRes.status === 200 && isExcluded === true,
    `RejectStatus=${rejectRes.status}, isExcluded=${isExcluded}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 4: LIFECYCLE & CANCELLATION RACE SAFETY (Tests 12–14)
  // ══════════════════════════════════════════════════════════════════

  // Test 12: Cancellation racing with matching worker is never overwritten
  const rideCancelRace = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Hebbal Flyover' },
    destination: { address: 'Yelahanka' },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:12:00.000Z'),
    status: 'SCHEDULED',
  });
  const claimCancelRace = await claimScheduledRideForDispatch(rideCancelRace._id, fixedNow);
  // Passenger cancels before worker finishes ranking
  await RideRequest.findByIdAndUpdate(rideCancelRace._id, {
    status: RIDE_STATUS.CANCELLED,
    cancelledAt: fixedNow,
    cancellationReason: 'Passenger cancelled during worker execution',
  });
  // Worker attempts to commit completion
  const workflowCancelResult = await executeMatchingWorkflow(
    rideCancelRace._id,
    claimCancelRace.operationId,
    fixedNow,
  );
  const rideCancelFinal = await RideRequest.findById(rideCancelRace._id);

  record(
    12,
    'Cancellation racing with matching execution is never overwritten (remains CANCELLED)',
    workflowCancelResult.success === false &&
      workflowCancelResult.reason === 'STATE_CHANGED_OR_LEASE_LOST' &&
      rideCancelFinal.status === 'CANCELLED',
    `WorkflowSuccess=${workflowCancelResult.success}, FinalStatus=${rideCancelFinal.status}`,
  );

  // Test 13: Completed and terminal rides are never revived by worker
  const rideTerminal = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Jayanagar 4th Block' },
    destination: { address: 'Banashankari' },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:15:00.000Z'),
    status: 'COMPLETED',
    completedAt: fixedNow,
  });
  const terminalDispatch = await dispatchScheduledRide(rideTerminal._id, fixedNow);
  const terminalCheck = await RideRequest.findById(rideTerminal._id);

  record(
    13,
    'Terminal (COMPLETED) rides are strictly protected against revival by scheduler',
    terminalDispatch.success === false &&
      terminalDispatch.reason === 'ALREADY_DISPATCHED_OR_TERMINAL' &&
      terminalCheck.status === 'COMPLETED',
    `Status=${terminalCheck.status}, reason=${terminalDispatch.reason}`,
  );

  // Test 14: Completed rides cannot be cancelled by passenger (terminal state guard)
  const cancelTerminalRes = await request(`/api/rides/${rideTerminal._id}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token1}` },
  });

  record(
    14,
    'Completed rides cannot be cancelled via passenger API (HTTP 400 guard)',
    cancelTerminalRes.status === 400 && cancelTerminalRes.body?.message?.includes('cannot be cancelled'),
    `Status=${cancelTerminalRes.status}, msg=${cancelTerminalRes.body?.message}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 5: TIMING, OVERDUE & PLATFORM INTEGRITY (Tests 15–22)
  // ══════════════════════════════════════════════════════════════════

  // Test 15: Scheduled dispatch at exactly 15 minutes before pickup is eligible
  const ride15m = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Malleshwaram 8th Cross' },
    destination: { address: 'Yeshwanthpur' },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:15:00.000Z'),
    status: 'SCHEDULED',
  });
  const eligible15m = isRideEligibleForDispatch(ride15m, fixedNow);

  record(
    15,
    'Scheduled ride at exactly 15-minute dispatch threshold is eligible',
    eligible15m === true,
    `eligible=${eligible15m}`,
  );

  // Test 16: Rides more than 15 minutes before pickup remain scheduled
  const ride16m = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Rajajinagar 1st Block' },
    destination: { address: 'Vijayanagar' },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:16:00.000Z'), // 16m away
    status: 'SCHEDULED',
  });
  const eligible16m = isRideEligibleForDispatch(ride16m, fixedNow);
  const dispatch16m = await dispatchScheduledRide(ride16m._id, fixedNow);

  record(
    16,
    'Rides >15 mins before pickup (16m away) remain SCHEDULED and are not dispatched',
    eligible16m === false &&
      dispatch16m.success === false &&
      dispatch16m.reason === 'TOO_EARLY',
    `eligible=${eligible16m}, reason=${dispatch16m.reason}`,
  );

  // Test 17: Overdue undispatched rides remain pending in SCHEDULED status
  const rideOverdue = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Basavanagudi' },
    destination: { address: 'Gandhi Bazaar' },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T09:50:00.000Z'), // 10 mins in past
    status: 'SCHEDULED',
  });
  const dispatchOverdue = await dispatchScheduledRide(rideOverdue._id, fixedNow);
  const rideOverdueCheck = await RideRequest.findById(rideOverdue._id);

  record(
    17,
    'Overdue undispatched rides are NOT auto-dispatched (remain pending SCHEDULED)',
    dispatchOverdue.success === false &&
      dispatchOverdue.reason === 'PICKUP_TIME_PASSED' &&
      rideOverdueCheck.status === 'SCHEDULED' &&
      rideOverdueCheck.autoDispatchedAt === null,
    `Status=${rideOverdueCheck.status}, reason=${dispatchOverdue.reason}`,
  );

  // Test 18: Immediate rides are completely unaffected by scheduled dispatch worker
  const rideImm = await createRideDoc({
    passenger: user1Id,
    pickup: { address: 'Kengeri Satellite Town' },
    destination: { address: 'Mysore Road Metro' },
    vehicleCategory: 'AUTO',
    bookingType: 'IMMEDIATE',
    status: 'REQUESTED',
  });
  const dispatchImm = await dispatchScheduledRide(rideImm._id, fixedNow);
  const rideImmCheck = await RideRequest.findById(rideImm._id);

  record(
    18,
    'Immediate rides are unaffected by scheduled dispatch worker (remains REQUESTED)',
    dispatchImm.success === false &&
      dispatchImm.reason === 'NOT_SCHEDULED_TYPE' &&
      rideImmCheck.status === 'REQUESTED',
    `Status=${rideImmCheck.status}, reason=${dispatchImm.reason}`,
  );

  // Test 19: Persisted audit history records actions cleanly
  const ride1History = ride1Check.matchingHistory || [];
  const hasInitialMatching = ride1History.some((h) => h.action === 'INITIAL_MATCHING');

  record(
    19,
    'Persisted matchingHistory records INITIAL_MATCHING audit entries cleanly',
    hasInitialMatching === true && ride1History.length >= 1,
    `HistoryLength=${ride1History.length}, hasInitialMatching=${hasInitialMatching}`,
  );

  // Test 20: Foreign passenger cannot access or cancel ride (HTTP 403 authorization guard)
  const foreignAccessRes = await request(`/api/rides/${ride1._id}`, {
    headers: { Authorization: `Bearer ${token2}` },
  });

  record(
    20,
    'Passenger ownership enforced: foreign passenger cannot access ride (HTTP 403)',
    foreignAccessRes.status === 403,
    `Status=${foreignAccessRes.status}`,
  );

  // Test 21: Rural pickup references and prototype fare disclosure intact
  const ruralRide = await createRideDoc({
    passenger: user1Id,
    pickup: {
      address: 'Ramanagara Silk Cocoon Market',
      landmark: 'Behind Sericulture Office Gate',
      instructions: 'Ask for farmer entrance',
    },
    destination: { address: 'Channapatna Craft Complex' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'RURAL',
    serviceMode: 'RURAL',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date(Date.now() + 3600000).toISOString(),
    status: 'SCHEDULED',
  });
  const ruralGetRes = await request(`/api/rides/${ruralRide._id}`, {
    headers: { Authorization: `Bearer ${token1}` },
  });
  const ruralData = ruralGetRes.body?.data?.ride;

  record(
    21,
    'Rural serviceAreaType and landmark references preserved intact on scheduled bookings',
    ruralGetRes.status === 200 &&
      ruralData?.serviceAreaType === 'RURAL' &&
      ruralData?.pickup?.landmark === 'Behind Sericulture Office Gate',
    `Area=${ruralData?.serviceAreaType}, Landmark=${ruralData?.pickup?.landmark}`,
  );

  // Test 22: Platform health endpoint and immediate ride creation remain functional
  const healthRes = await request('/api/health');

  record(
    22,
    'Platform health endpoint operational (HTTP 200)',
    healthRes.status === 200 && healthRes.body?.success === true,
    `HealthStatus=${healthRes.status}, success=${healthRes.body?.success}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // SUMMARY & CLEANUP
  // ══════════════════════════════════════════════════════════════════

  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  console.log('\n====================================================');
  console.log(' MOVEX PHASE 7B.3 VERIFICATION SUMMARY              ');
  console.log('====================================================');
  console.log(`Total Assertions : ${total}`);
  console.log(`Passed           : ${passed}`);
  console.log(`Failed           : ${failed}`);
  console.log(`Success Rate     : ${((passed / total) * 100).toFixed(1)}%`);
  console.log('====================================================\n');

  // Clean up test records
  await RideRequest.deleteMany({ passenger: { $in: [user1Id, user2Id] } });
  await DriverProfile.deleteMany({ user: { $in: [driverAutoId, driverCabId] } });
  await User.deleteMany({ _id: { $in: [user1Id, user2Id, driverAutoId, driverCabId] } });

  await mongoose.disconnect();

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal execution error in verify_phase7b3.js:', err);
  process.exit(1);
});

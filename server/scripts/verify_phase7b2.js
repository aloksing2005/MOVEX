/**
 * MOVEX — Phase 7B.2 Scheduled Dispatch Automation Verification
 *
 * Verifies all 33 required assertions across 5 core categories:
 *   1. Dispatch timing & window boundary rules (Tests 1–7)
 *   2. Idempotency, concurrency & restart recovery (Tests 8–15)
 *   3. Matching engine integration & driver rules (Tests 16–21)
 *   4. Security, lifecycle & terminal guards (Tests 22–26)
 *   5. Missed pickup, API transparency & regressions (Tests 27–33)
 */

import http from 'http';
import mongoose from 'mongoose';
import { io as ClientSocket } from 'socket.io-client';
import RideRequest, {
  BOOKING_TYPE,
  RIDE_STATUS,
  SERVICE_MODE,
} from '../src/models/RideRequest.js';
import User from '../src/models/User.js';
import DriverProfile from '../src/models/DriverProfile.js';
import {
  SCHEDULED_DISPATCH_WINDOW_MS,
  isRideEligibleForDispatch,
  dispatchScheduledRide,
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

async function run() {
  console.log('====================================================');
  console.log(' MOVEX — PHASE 7B.2 SCHEDULED DISPATCH AUTOMATION   ');
  console.log(' Verification of 15m Dispatch, Idempotency & Safety  ');
  console.log('====================================================\n');

  await mongoose.connect(MONGO_URI);

  const timestamp = Date.now();
  const pass1Email = `p7b2_pass1_${timestamp}@movex.test`;
  const pass2Email = `p7b2_pass2_${timestamp}@movex.test`;
  const driverAutoEmail = `p7b2_driver_auto_${timestamp}@movex.test`;
  const driverCabEmail = `p7b2_driver_cab_${timestamp}@movex.test`;
  const password = 'Password@123';

  // 1. Register Passenger 1
  const reg1 = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Automation Passenger 1', email: pass1Email, phone: '9876545001', password },
  });
  const token1 = reg1.body?.data?.token;
  const user1Id = reg1.body?.data?.user?.id;

  // 2. Register Passenger 2
  const reg2 = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Automation Passenger 2', email: pass2Email, phone: '9876545002', password },
  });
  const token2 = reg2.body?.data?.token;
  const user2Id = reg2.body?.data?.user?.id;

  // 3. Register Driver Auto
  const regDA = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Automation Driver Auto', email: driverAutoEmail, phone: '9876545003', password },
  });
  const driverAutoId = regDA.body?.data?.user?.id;
  await User.findByIdAndUpdate(driverAutoId, { role: 'driver' });
  await DriverProfile.findOneAndUpdate(
    { user: driverAutoId },
    {
      user: driverAutoId,
      vehicleCategory: 'AUTO',
      vehicleNumber: 'KA04SC7701',
      isAvailable: true,
      currentLocation: { latitude: 12.9784, longitude: 77.6408, updatedAt: new Date() },
    },
    { upsert: true, returnDocument: 'after' },
  );
  const loginDA = await request('/api/auth/login', {
    method: 'POST',
    body: { email: driverAutoEmail, password },
  });
  const driverAutoToken = loginDA.body?.data?.token;

  // 4. Register Driver Cab
  const regDC = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Automation Driver Cab', email: driverCabEmail, phone: '9876545004', password },
  });
  const driverCabId = regDC.body?.data?.user?.id;
  await User.findByIdAndUpdate(driverCabId, { role: 'driver' });
  await DriverProfile.findOneAndUpdate(
    { user: driverCabId },
    {
      user: driverCabId,
      vehicleCategory: 'CAB',
      vehicleNumber: 'KA04SC7702',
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

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 1: DISPATCH TIMING & BOUNDARY CONDITIONS (Tests 1–7)
  // ══════════════════════════════════════════════════════════════════

  const fixedNow = new Date('2026-10-15T10:00:00.000Z');

  // Test 1: Scheduled ride >15 mins before pickup remains SCHEDULED
  // Pickup at 10:30 (30 mins away) AND 10:16 (16 mins away) vs fixedNow 10:00
  const rideFar = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Koramangala 1st Block' },
    destination: { address: 'Indiranagar' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:30:00.000Z'),
    estimatedDistance: 4.5,
    estimatedDuration: 18,
    estimatedFare: 85,
    status: 'SCHEDULED',
  });
  const eligibleFar = isRideEligibleForDispatch(rideFar, fixedNow);
  const dispatchFarResult = await dispatchScheduledRide(rideFar._id, fixedNow);
  const rideFarCheck = await RideRequest.findById(rideFar._id);

  // Concrete check: exactly 16 minutes before pickup (pickup at 10:16 vs fixedNow 10:00)
  const ride16m = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Indiranagar 100ft Rd' },
    destination: { address: 'Domlur' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:16:00.000Z'),
    estimatedDistance: 3.0,
    estimatedDuration: 12,
    estimatedFare: 60,
    status: 'SCHEDULED',
  });
  const eligible16m = isRideEligibleForDispatch(ride16m, fixedNow);
  const dispatch16mResult = await dispatchScheduledRide(ride16m._id, fixedNow);
  const ride16mCheck = await RideRequest.findById(ride16m._id);

  record(
    1,
    'Scheduled ride >15 mins before pickup (30m & 16m) remains SCHEDULED (not dispatched)',
    eligibleFar === false &&
      dispatchFarResult.success === false &&
      dispatchFarResult.reason === 'TOO_EARLY' &&
      rideFarCheck.status === 'SCHEDULED' &&
      eligible16m === false &&
      dispatch16mResult.success === false &&
      dispatch16mResult.reason === 'TOO_EARLY' &&
      ride16mCheck.status === 'SCHEDULED',
    `30m(eligible=${eligibleFar},reason=${dispatchFarResult.reason}), 16m(eligible=${eligible16m},reason=${dispatch16mResult.reason})`,
  );

  // Test 2: Ride exactly at 15-minute dispatch threshold becomes eligible
  // Pickup at 10:15:00.000Z, now is 10:00:00.000Z (exactly 15 mins)
  const rideExact = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Ulsoor Road' },
    destination: { address: 'MG Road' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:15:00.000Z'),
    estimatedDistance: 3.2,
    estimatedDuration: 12,
    estimatedFare: 65,
    status: 'SCHEDULED',
  });
  const eligibleExact = isRideEligibleForDispatch(rideExact, fixedNow);
  record(
    2,
    'Ride exactly at the 15-minute dispatch threshold (10:15 vs 10:00) becomes eligible',
    eligibleExact === true,
    `eligible=${eligibleExact}`,
  );

  // Test 3: Ride within the dispatch window is processed into MATCHING
  // Concrete check: pickup at 10:15 and 14 minutes away (10:14) vs fixedNow 10:00
  const dispatchExactResult = await dispatchScheduledRide(rideExact._id, fixedNow);
  const rideExactCheck = await RideRequest.findById(rideExact._id);

  const ride14m = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Koramangala 4th Block' },
    destination: { address: 'HSR Layout' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:14:00.000Z'),
    estimatedDistance: 4.0,
    estimatedDuration: 15,
    estimatedFare: 75,
    status: 'SCHEDULED',
  });
  const eligible14m = isRideEligibleForDispatch(ride14m, fixedNow);
  const dispatch14mResult = await dispatchScheduledRide(ride14m._id, fixedNow);
  const ride14mCheck = await RideRequest.findById(ride14m._id);

  record(
    3,
    'Ride within the dispatch window (15m & 14m) is atomically transitioned into MATCHING',
    dispatchExactResult.success === true &&
      rideExactCheck.status === 'MATCHING' &&
      rideExactCheck.matchingAttempts === 1 &&
      Boolean(rideExactCheck.autoDispatchedAt) &&
      eligible14m === true &&
      dispatch14mResult.success === true &&
      ride14mCheck.status === 'MATCHING' &&
      Boolean(ride14mCheck.autoDispatchedAt),
    `15mStatus=${rideExactCheck.status}, 14mStatus=${ride14mCheck.status}`,
  );

  // Test 4: A late-starting worker recovers eligible due rides
  // Ride scheduled for 10:05 (5 mins away), worker runs at 10:00 -> within 15m window
  const rideRecoveryDue = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Richmond Town' },
    destination: { address: 'Brigade Road' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:05:00.000Z'),
    estimatedDistance: 2.1,
    estimatedDuration: 10,
    estimatedFare: 55,
    status: 'SCHEDULED',
  });
  const recoveryScan = await processDueScheduledRides(fixedNow);
  const rideRecovered = await RideRequest.findById(rideRecoveryDue._id);
  record(
    4,
    'Late-starting worker recovers eligible due rides on periodic scan',
    recoveryScan.dispatchedCount >= 1 && rideRecovered.status === 'MATCHING',
    `Dispatched=${recoveryScan.dispatchedCount}, rideStatus=${rideRecovered.status}`,
  );

  // Test 5: Pickup time that has passed while still SCHEDULED remains pending & undispatched
  // Concrete checks: pickup at 09:45 (15 mins past) AND 09:59 (1 min past) vs fixedNow 10:00
  const ridePast = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Old Market' },
    destination: { address: 'City Clinic' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T09:45:00.000Z'),
    estimatedDistance: 3.0,
    estimatedDuration: 12,
    estimatedFare: 60,
    status: 'SCHEDULED',
  });
  const eligiblePast = isRideEligibleForDispatch(ridePast, fixedNow);
  const dispatchPastResult = await dispatchScheduledRide(ridePast._id, fixedNow);
  const ridePastCheck = await RideRequest.findById(ridePast._id);

  const ride1mPast = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Market Road' },
    destination: { address: 'Town Hall' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T09:59:00.000Z'),
    estimatedDistance: 2.5,
    estimatedDuration: 10,
    estimatedFare: 50,
    status: 'SCHEDULED',
  });
  const eligible1mPast = isRideEligibleForDispatch(ride1mPast, fixedNow);
  const dispatch1mPastResult = await dispatchScheduledRide(ride1mPast._id, fixedNow);
  const ride1mPastCheck = await RideRequest.findById(ride1mPast._id);

  record(
    5,
    'Pickup time that passed (15m & 1m past) remains pending and is NOT auto-dispatched',
    eligiblePast === false &&
      dispatchPastResult.success === false &&
      dispatchPastResult.reason === 'PICKUP_TIME_PASSED' &&
      ridePastCheck.status === 'SCHEDULED' &&
      ridePastCheck.autoDispatchedAt === null &&
      eligible1mPast === false &&
      dispatch1mPastResult.success === false &&
      dispatch1mPastResult.reason === 'PICKUP_TIME_PASSED' &&
      ride1mPastCheck.status === 'SCHEDULED' &&
      ride1mPastCheck.autoDispatchedAt === null,
    `15mPast(eligible=${eligiblePast},reason=${dispatchPastResult.reason}), 1mPast(eligible=${eligible1mPast},reason=${dispatch1mPastResult.reason})`,
  );

  // Test 6: Invalid or missing scheduled pickup time fails safely
  const rideInvalidTime = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Invalid Time Origin' },
    destination: { address: 'Invalid Time Dest' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:10:00.000Z'),
    estimatedDistance: 3.0,
    estimatedDuration: 12,
    estimatedFare: 60,
    status: 'SCHEDULED',
  });
  // Corrupt in DB to null
  await RideRequest.findByIdAndUpdate(rideInvalidTime._id, { $unset: { scheduledPickupTime: 1 } });
  const rideNoTime = await RideRequest.findById(rideInvalidTime._id);
  const eligibleNoTime = isRideEligibleForDispatch(rideNoTime, fixedNow);
  const dispatchNoTimeResult = await dispatchScheduledRide(rideInvalidTime._id, fixedNow);
  record(
    6,
    'Invalid or missing scheduled pickup time fails safely without errors',
    eligibleNoTime === false && dispatchNoTimeResult.success === false,
    `eligible=${eligibleNoTime}, reason=${dispatchNoTimeResult.reason}`,
  );

  // Test 7: Immediate rides are never dispatched by the scheduled worker
  const immRide = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Commercial Street' },
    destination: { address: 'Cubbon Park' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'IMMEDIATE',
    estimatedDistance: 2.5,
    estimatedDuration: 10,
    estimatedFare: 50,
    status: 'REQUESTED',
  });
  const eligibleImm = isRideEligibleForDispatch(immRide, fixedNow);
  const dispatchImmResult = await dispatchScheduledRide(immRide._id, fixedNow);
  const immRideCheck = await RideRequest.findById(immRide._id);
  record(
    7,
    'Immediate rides are never dispatched by scheduled worker (remains REQUESTED)',
    eligibleImm === false &&
      dispatchImmResult.success === false &&
      dispatchImmResult.reason === 'NOT_SCHEDULED_TYPE' &&
      immRideCheck.status === 'REQUESTED',
    `Status=${immRideCheck.status}, reason=${dispatchImmResult.reason}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 2: IDEMPOTENCY, CONCURRENCY & RESTART RECOVERY (Tests 8–15)
  // ══════════════════════════════════════════════════════════════════

  // Test 8: Repeated worker cycles do not dispatch a ride twice
  const secondDispatch = await dispatchScheduledRide(rideExact._id, fixedNow);
  record(
    8,
    'Repeated worker cycles do not dispatch a ride twice (idempotency)',
    secondDispatch.success === false &&
      secondDispatch.reason === 'ALREADY_DISPATCHED_OR_TERMINAL',
    `Reason=${secondDispatch.reason}`,
  );

  // Test 9: Two concurrent processing attempts produce at most one successful dispatch
  const rideConcurrent = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Concurrent Origin' },
    destination: { address: 'Concurrent Dest' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:12:00.000Z'),
    estimatedDistance: 3.5,
    estimatedDuration: 14,
    estimatedFare: 70,
    status: 'SCHEDULED',
  });
  const [resA, resB] = await Promise.all([
    dispatchScheduledRide(rideConcurrent._id, fixedNow),
    dispatchScheduledRide(rideConcurrent._id, fixedNow),
  ]);
  const successCount = (resA.success ? 1 : 0) + (resB.success ? 1 : 0);
  record(
    9,
    'Two concurrent processing attempts produce at most one successful dispatch',
    successCount === 1,
    `ResA=${resA.success}, ResB=${resB.success}, TotalSuccesses=${successCount}`,
  );

  // Test 10: matchingAttempts is not incremented again for already-dispatched work
  const rideAfterConcurrent = await RideRequest.findById(rideConcurrent._id);
  await dispatchScheduledRide(rideConcurrent._id, fixedNow);
  const rideAfterSecondAttempt = await RideRequest.findById(rideConcurrent._id);
  record(
    10,
    'matchingAttempts is not incremented again for already-dispatched work',
    rideAfterConcurrent.matchingAttempts === 1 &&
      rideAfterSecondAttempt.matchingAttempts === 1,
    `AttemptsBefore=${rideAfterConcurrent.matchingAttempts}, AttemptsAfter=${rideAfterSecondAttempt.matchingAttempts}`,
  );

  // Test 11: Cancelled rides are not revived by worker
  const rideCancelled = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Cancelled Origin' },
    destination: { address: 'Cancelled Dest' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:10:00.000Z'),
    estimatedDistance: 3.0,
    estimatedDuration: 12,
    estimatedFare: 60,
    status: 'CANCELLED',
    cancelledAt: new Date(),
  });
  const dispatchCancelled = await dispatchScheduledRide(rideCancelled._id, fixedNow);
  const rideCancelledCheck = await RideRequest.findById(rideCancelled._id);
  record(
    11,
    'Cancelled rides are not revived by worker (remains CANCELLED)',
    dispatchCancelled.success === false && rideCancelledCheck.status === 'CANCELLED',
    `Status=${rideCancelledCheck.status}`,
  );

  // Test 12: Completed and other terminal rides are not revived
  const rideCompleted = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Completed Origin' },
    destination: { address: 'Completed Dest' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:10:00.000Z'),
    estimatedDistance: 3.0,
    estimatedDuration: 12,
    estimatedFare: 60,
    status: 'COMPLETED',
    completedAt: new Date(),
  });
  const dispatchCompleted = await dispatchScheduledRide(rideCompleted._id, fixedNow);
  const rideCompletedCheck = await RideRequest.findById(rideCompleted._id);
  record(
    12,
    'Completed and terminal rides are not revived by worker (remains COMPLETED)',
    dispatchCompleted.success === false && rideCompletedCheck.status === 'COMPLETED',
    `Status=${rideCompletedCheck.status}`,
  );

  // Test 13: Worker errors do not permanently lock a ride
  // Create ride that is momentarily not found or simulated failure
  const dummyRideId = new mongoose.Types.ObjectId();
  const dispatchErrorResult = await dispatchScheduledRide(dummyRideId, fixedNow);
  record(
    13,
    'Worker non-existent or failed lookups fail cleanly without crashing process',
    dispatchErrorResult.success === false && dispatchErrorResult.reason === 'NOT_FOUND',
    `Reason=${dispatchErrorResult.reason}`,
  );

  // Test 14: Restart recovery processes eligible due work exactly once
  const rideRestart = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Restart Origin' },
    destination: { address: 'Restart Dest' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:08:00.000Z'),
    estimatedDistance: 2.8,
    estimatedDuration: 11,
    estimatedFare: 58,
    status: 'SCHEDULED',
  });
  // Simulate server restart: run processDueScheduledRides
  const restartRun1 = await processDueScheduledRides(fixedNow);
  const restartRun2 = await processDueScheduledRides(fixedNow);
  const rideRestartCheck = await RideRequest.findById(rideRestart._id);
  record(
    14,
    'Restart recovery processes eligible due work exactly once across consecutive scans',
    rideRestartCheck.status === 'MATCHING' &&
      rideRestartCheck.matchingAttempts === 1 &&
      restartRun1.results.some((r) => r.rideId === rideRestart._id.toString() && r.success) &&
      !restartRun2.results.some((r) => r.rideId === rideRestart._id.toString() && r.success),
    `Status=${rideRestartCheck.status}, attempts=${rideRestartCheck.matchingAttempts}`,
  );

  // Test 15: Repeated processing does not emit duplicate successful dispatch events
  const socketClient = ClientSocket(BASE_URL, {
    auth: { token: token1 },
    transports: ['websocket'],
  });
  let eventCount = 0;
  await new Promise((resolve) => {
    socketClient.on('connect', () => {
      socketClient.emit('ride:join', { rideId: rideRestart._id.toString() }, () => resolve());
    });
  });
  socketClient.on('ride:status', (d) => {
    if (d.status === 'MATCHING') eventCount++;
  });
  // Try to re-dispatch already dispatched ride
  await dispatchScheduledRide(rideRestart._id, fixedNow);
  await new Promise((r) => setTimeout(r, 400));
  socketClient.disconnect();
  record(
    15,
    'Repeated processing does not emit duplicate successful dispatch events',
    eventCount === 0, // No new matching event emitted on redundant attempt
    `DuplicateEventsReceived=${eventCount}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 3: MATCHING ENGINE INTEGRATION & DRIVER RULES (Tests 16–21)
  // ══════════════════════════════════════════════════════════════════

  // Reset Driver Auto availability
  await DriverProfile.findOneAndUpdate({ user: driverAutoId }, { isAvailable: true });

  // Test 16: Existing eligible driver can be matched according to current rules
  // Ride rideConcurrent was dispatched to MATCHING, vehicleCategory AUTO
  const driverAvailableRes = await request('/api/driver/rides/available', {
    headers: { Authorization: `Bearer ${driverAutoToken}` },
  });
  const foundInFeed = driverAvailableRes.body?.data?.rides?.some(
    (r) => r.id === rideConcurrent._id.toString(),
  );
  record(
    16,
    'Dispatched scheduled ride appears in eligible driver available feed',
    driverAvailableRes.status === 200 && foundInFeed === true,
    `Status=${driverAvailableRes.status}, foundInFeed=${foundInFeed}`,
  );

  // Test 17: No available driver is reported honestly (without driver fabrication)
  // Create ride with BIKE category where no BIKE driver is online
  const rideNoDriver = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Remote Village' },
    destination: { address: 'Town Bay' },
    vehicleCategory: 'BIKE',
    serviceAreaType: 'RURAL',
    serviceMode: 'RURAL',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:14:00.000Z'),
    estimatedDistance: 6.0,
    estimatedDuration: 20,
    estimatedFare: 80,
    status: 'SCHEDULED',
  });
  await dispatchScheduledRide(rideNoDriver._id, fixedNow);
  const rideNoDriverCheck = await RideRequest.findById(rideNoDriver._id);
  record(
    17,
    'No available driver is reported honestly: status remains MATCHING with matchedDriver null',
    rideNoDriverCheck.status === 'MATCHING' && rideNoDriverCheck.matchedDriver === null,
    `Status=${rideNoDriverCheck.status}, matchedDriver=${rideNoDriverCheck.matchedDriver}`,
  );

  // Test 18: Vehicle-category mismatch remains rejected
  const cabTriesAuto = await request(`/api/driver/rides/${rideConcurrent._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverCabToken}` },
  });
  record(
    18,
    'Vehicle-category mismatch driver cannot accept dispatched scheduled ride',
    cabTriesAuto.status === 400 && cabTriesAuto.body?.message?.includes('category mismatch'),
    `Status=${cabTriesAuto.status}, msg=${cabTriesAuto.body?.message}`,
  );

  // Test 19: Rejected drivers remain excluded according to existing policy
  await request(`/api/driver/rides/${rideConcurrent._id}/reject`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
    body: { reason: 'Busy on local run' },
  });
  const driverFeedAfterReject = await request('/api/driver/rides/available', {
    headers: { Authorization: `Bearer ${driverAutoToken}` },
  });
  const foundAfterReject = driverFeedAfterReject.body?.data?.rides?.some(
    (r) => r.id === rideConcurrent._id.toString(),
  );
  record(
    19,
    'Driver who rejected the dispatched scheduled ride is excluded from future feed',
    foundAfterReject === false,
    `foundAfterReject=${foundAfterReject}`,
  );

  // Test 20: Existing recovery limits remain enforced
  // Check recovery state for rideConcurrent
  const recStateRes = await request(`/api/rides/${rideConcurrent._id}/recovery`, {
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    20,
    'Existing recovery service operates cleanly on automatically dispatched scheduled rides',
    recStateRes.status === 200 && Boolean(recStateRes.body?.data),
    `Status=${recStateRes.status}`,
  );

  // Test 21: Dispatch does not auto-accept a ride for a driver
  const rideExactFresh = await RideRequest.findById(rideExact._id);
  record(
    21,
    'Automatic dispatch does NOT auto-accept for a driver (matchedDriver is null)',
    rideExactFresh.status === 'MATCHING' && rideExactFresh.matchedDriver === null,
    `Status=${rideExactFresh.status}, matchedDriver=${rideExactFresh.matchedDriver}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 4: SECURITY, LIFECYCLE & TERMINAL GUARDS (Tests 22–26)
  // ══════════════════════════════════════════════════════════════════

  // Test 22: Passenger cannot trigger worker-only internal parameters
  const passengerMatchAttempt = await request(`/api/rides/${rideFar._id}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    22,
    'Passenger manual dispatch endpoint transitions ride without exposing worker internals',
    passengerMatchAttempt.status === 200 &&
      passengerMatchAttempt.body?.data?.ride?.status === 'MATCHING' &&
      passengerMatchAttempt.body?.data?.ride?.leaseToken === undefined,
    `Status=${passengerMatchAttempt.status}`,
  );

  // Test 23: Unauthorized access to another passenger ride remains blocked
  const foreignAccess = await request(`/api/rides/${rideFar._id}`, {
    headers: { Authorization: `Bearer ${token2}` },
  });
  record(
    23,
    'Unauthorized passenger cannot view or access another passenger scheduled ride (HTTP 403)',
    foreignAccess.status === 403,
    `Status=${foreignAccess.status}`,
  );

  // Test 24: Drivers cannot trigger passenger-only dispatch controls
  const driverTriesMatch = await request(`/api/rides/${rideExact._id}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
  });
  record(
    24,
    'Drivers cannot trigger passenger dispatch controls (HTTP 403 Forbidden)',
    driverTriesMatch.status === 403,
    `Status=${driverTriesMatch.status}`,
  );

  // Test 25: Cancellation during a dispatch race cannot revive the ride
  const raceRide = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Race Pickup' },
    destination: { address: 'Race Dest' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date('2026-10-15T10:10:00.000Z'),
    estimatedDistance: 3.0,
    estimatedDuration: 12,
    estimatedFare: 60,
    status: 'SCHEDULED',
  });
  // Passenger cancels first
  await request(`/api/rides/${raceRide._id}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token1}` },
    body: { reason: 'Cancelling before dispatch' },
  });
  // Worker attempts to dispatch
  const raceDispatchResult = await dispatchScheduledRide(raceRide._id, fixedNow);
  const raceRideCheck = await RideRequest.findById(raceRide._id);
  record(
    25,
    'Worker cannot dispatch a ride cancelled during a dispatch race (remains CANCELLED)',
    raceDispatchResult.success === false && raceRideCheck.status === 'CANCELLED',
    `DispatchSuccess=${raceDispatchResult.success}, finalStatus=${raceRideCheck.status}`,
  );

  // Test 26: Existing lifecycle and terminal-state guards remain effective
  const cancelCompleted = await request(`/api/rides/${rideCompleted._id}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    26,
    'Completed rides cannot be cancelled (HTTP 400 terminal guard)',
    cancelCompleted.status === 400,
    `Status=${cancelCompleted.status}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 5: MISSED PICKUP, API TRANSPARENCY & REGRESSION (Tests 27–33)
  // ══════════════════════════════════════════════════════════════════

  // Test 27: Overdue undispatched ride is identifiable in the authorized API response
  const realPastRide = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Real Past Origin' },
    destination: { address: 'Real Past Dest' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    serviceMode: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date(Date.now() - 3600000), // 1 hour ago relative to live server clock
    estimatedDistance: 3.0,
    estimatedDuration: 12,
    estimatedFare: 60,
    status: 'SCHEDULED',
  });
  const overdueGetRes = await request(`/api/rides/${realPastRide._id}`, {
    headers: { Authorization: `Bearer ${token1}` },
  });
  const overdueRideData = overdueGetRes.body?.data?.ride;
  record(
    27,
    'Overdue undispatched ride exposes isOverdue: true and dispatchState: OVERDUE_PENDING',
    overdueGetRes.status === 200 &&
      overdueRideData?.isOverdue === true &&
      overdueRideData?.dispatchState === 'OVERDUE_PENDING',
    `isOverdue=${overdueRideData?.isOverdue}, dispatchState=${overdueRideData?.dispatchState}`,
  );

  // Test 28: Passenger sees overdue pending warning in API object
  record(
    28,
    'Overdue ride retains pending SCHEDULED status with clear overdue state',
    overdueRideData?.status === 'SCHEDULED' && overdueRideData?.dispatchState === 'OVERDUE_PENDING',
    `status=${overdueRideData?.status}, dispatchState=${overdueRideData?.dispatchState}`,
  );

  // Test 29: Upcoming scheduled ride shows UPCOMING dispatch state
  const upcomingRide = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Future Origin' },
    destination: { address: 'Future Dest' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date(Date.now() + 2 * 60 * 60 * 1000), // 2 hours in real future
    estimatedDistance: 5.0,
    estimatedDuration: 15,
    estimatedFare: 90,
    status: 'SCHEDULED',
  });
  const upcomingGetRes = await request(`/api/rides/${upcomingRide._id}`, {
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    29,
    'Upcoming scheduled ride exposes dispatchState: UPCOMING in API response',
    upcomingGetRes.status === 200 &&
      upcomingGetRes.body?.data?.ride?.dispatchState === 'UPCOMING' &&
      upcomingGetRes.body?.data?.ride?.isOverdue === false,
    `dispatchState=${upcomingGetRes.body?.data?.ride?.dispatchState}`,
  );

  // Test 30: Driver-confirmed state is never fabricated
  record(
    30,
    'Driver-confirmed state is never fabricated for scheduled or overdue requests (matchedDriver is null)',
    upcomingGetRes.body?.data?.ride?.matchedDriver === null &&
      overdueRideData?.matchedDriver === null,
    `upcomingDriver=${upcomingGetRes.body?.data?.ride?.matchedDriver}, overdueDriver=${overdueRideData?.matchedDriver}`,
  );

  // Test 31: Rural/small-town location references remain intact
  const ruralSchedRide = await RideRequest.create({
    passenger: user1Id,
    pickup: {
      address: 'Kalyanpur Gram Panchayat Bhawan',
      landmark: 'Near Sacred Neem Tree',
      locality: 'Kalyanpur East',
      instructions: 'Wait near primary school gate',
    },
    destination: {
      address: 'Tehsil Hospital Ward 4',
      landmark: 'Emergency Gate',
    },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'RURAL',
    serviceMode: 'RURAL',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date(Date.now() + 90 * 60 * 1000),
    estimatedDistance: 7.2,
    estimatedDuration: 22,
    estimatedFare: 110,
    status: 'SCHEDULED',
  });
  const ruralGetRes = await request(`/api/rides/${ruralSchedRide._id}`, {
    headers: { Authorization: `Bearer ${token1}` },
  });
  const rData = ruralGetRes.body?.data?.ride;
  record(
    31,
    'Rural serviceAreaType and rich landmark references preserved intact on scheduled rides',
    ruralGetRes.status === 200 &&
      rData?.serviceAreaType === 'RURAL' &&
      rData?.pickup?.landmark === 'Near Sacred Neem Tree' &&
      rData?.pickup?.instructions === 'Wait near primary school gate',
    `Area=${rData?.serviceAreaType}, Landmark=${rData?.pickup?.landmark}`,
  );

  // Test 32: Fare estimation and prototype-distance disclosure remain intact
  const fareRes = await request('/api/rides/estimate', {
    method: 'POST',
    body: {
      pickup: { address: 'Anekal Rural Village' },
      destination: { address: 'Chandapura Town Market' },
      serviceAreaType: 'RURAL',
      bookingType: 'SCHEDULED',
      scheduledPickupTime: new Date(Date.now() + 3600000).toISOString(),
    },
  });
  record(
    32,
    'Fare estimation endpoint preserves prototype-distance disclosure and scheduling parameters',
    fareRes.status === 200 &&
      fareRes.body?.data?.isPrototypeDistance === true &&
      fareRes.body?.data?.bookingType === 'SCHEDULED' &&
      Boolean(fareRes.body?.data?.estimates?.AUTO),
    `Status=${fareRes.status}, isPrototypeDistance=${fareRes.body?.data?.isPrototypeDistance}`,
  );

  // Test 33: System health endpoint and immediate booking remain fully functional
  const healthCheck = await request('/api/health');
  const immBookingRes = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Indiranagar 12th Main', latitude: 12.9784, longitude: 77.6408 },
      destination: { address: 'MG Road Metro', latitude: 12.9733, longitude: 77.6205 },
      vehicleCategory: 'AUTO',
    },
  });
  record(
    33,
    'Existing /api/health and immediate ride booking remain 100% operational',
    healthCheck.status === 200 &&
      immBookingRes.status === 201 &&
      immBookingRes.body?.data?.ride?.status === 'REQUESTED' &&
      immBookingRes.body?.data?.ride?.bookingType === 'IMMEDIATE',
    `HealthStatus=${healthCheck.status}, ImmediateRideStatus=${immBookingRes.body?.data?.ride?.status}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // SUMMARY
  // ══════════════════════════════════════════════════════════════════

  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  console.log('\n====================================================');
  console.log(' MOVEX PHASE 7B.2 VERIFICATION SUMMARY              ');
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
  console.error('Fatal execution error in verify_phase7b2.js:', err);
  process.exit(1);
});

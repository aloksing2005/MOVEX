/**
 * MOVEX — Phase 7B.1 Scheduled Dispatch Audit & Validation Script
 *
 * Comprehensive validation across 30 targeted assertions:
 *   Section 1: Dispatch behavior, authorization, and trigger matrix (Tests 1–9)
 *   Section 2: 30-minute early progression rule and safe failure modes (Tests 10–18)
 *   Section 3: Dispatch & acceptance bypass prevention (Tests 19–21)
 *   Section 4: Lifecycle & cancellation policy matrix (Tests 22–28)
 *   Section 5: Past-time durability & Socket.IO consistency (Tests 29–30)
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
  console.log(' MOVEX — PHASE 7B.1 SCHEDULED DISPATCH AUDIT        ');
  console.log(' Verification of Dispatch, 30m Rule & Lifecycle     ');
  console.log('====================================================\n');

  await mongoose.connect(MONGO_URI);

  // Test 1: System health
  const healthRes = await request('/api/health');
  record(
    1,
    'GET /api/health succeeds',
    healthRes.status === 200 && healthRes.body?.success === true,
    `Status ${healthRes.status}`,
  );

  // Setup test passengers & drivers
  const timestamp = Date.now();
  const pass1Email = `p7b1_pass1_${timestamp}@movex.test`;
  const pass2Email = `p7b1_pass2_${timestamp}@movex.test`;
  const driverAutoEmail = `p7b1_driver_auto_${timestamp}@movex.test`;
  const driverCabEmail = `p7b1_driver_cab_${timestamp}@movex.test`;
  const password = 'Password@123';

  // 1. Register Passenger 1
  const reg1 = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Audit Passenger 1', email: pass1Email, phone: '9876544001', password },
  });
  const token1 = reg1.body?.data?.token;
  const user1Id = reg1.body?.data?.user?.id;

  // 2. Register Passenger 2
  const reg2 = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Audit Passenger 2', email: pass2Email, phone: '9876544002', password },
  });
  const token2 = reg2.body?.data?.token;
  const user2Id = reg2.body?.data?.user?.id;

  // 3. Register Driver Auto
  const regDA = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Audit Driver Auto', email: driverAutoEmail, phone: '9876544003', password },
  });
  const driverAutoId = regDA.body?.data?.user?.id;
  await User.findByIdAndUpdate(driverAutoId, { role: 'driver' });
  await DriverProfile.findOneAndUpdate(
    { user: driverAutoId },
    {
      user: driverAutoId,
      vehicleCategory: 'AUTO',
      vehicleNumber: 'KA04SC8801',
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
    body: { name: 'Audit Driver Cab', email: driverCabEmail, phone: '9876544004', password },
  });
  const driverCabId = regDC.body?.data?.user?.id;
  await User.findByIdAndUpdate(driverCabId, { role: 'driver' });
  await DriverProfile.findOneAndUpdate(
    { user: driverCabId },
    {
      user: driverCabId,
      vehicleCategory: 'CAB',
      vehicleNumber: 'KA04SC8802',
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
  // SECTION 1: DISPATCH BEHAVIOR & AUTHORIZATION MATRIX
  // ══════════════════════════════════════════════════════════════════

  // Create a scheduled ride for Passenger 1 (+2 hours in the future)
  const futureTime2h = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  const createSchedRes = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Koramangala 4th Block', latitude: 12.9345, longitude: 77.6256 },
      destination: { address: 'MG Road Metro', latitude: 12.9756, longitude: 77.6067 },
      vehicleCategory: 'AUTO',
      serviceAreaType: 'CITY',
      bookingType: 'SCHEDULED',
      scheduledPickupTime: futureTime2h,
    },
  });
  const schedRide1 = createSchedRes.body?.data?.ride;

  // Test 2: Scheduled ride creation in SCHEDULED status
  record(
    2,
    'Scheduled ride created with status SCHEDULED and valid future time',
    createSchedRes.status === 201 &&
      schedRide1?.status === 'SCHEDULED' &&
      schedRide1?.bookingType === 'SCHEDULED',
    `Status ${createSchedRes.status}, rideStatus=${schedRide1?.status}`,
  );

  // Test 3: Unauthenticated dispatch rejected (HTTP 401)
  const unauthDispatch = await request(`/api/rides/${schedRide1.id}/match`, {
    method: 'POST',
  });
  record(
    3,
    'Unauthenticated dispatch rejected (HTTP 401)',
    unauthDispatch.status === 401,
    `Status ${unauthDispatch.status}`,
  );

  // Test 4: Foreign passenger dispatch rejected (HTTP 403)
  const foreignDispatch = await request(`/api/rides/${schedRide1.id}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token2}` },
  });
  record(
    4,
    'Foreign passenger dispatch rejected (HTTP 403 Forbidden)',
    foreignDispatch.status === 403,
    `Status ${foreignDispatch.status}`,
  );

  // Test 5: Driver dispatch attempt rejected (HTTP 403)
  const driverDispatch = await request(`/api/rides/${schedRide1.id}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
  });
  record(
    5,
    'Driver dispatch attempt rejected (HTTP 403 - driver is not passenger)',
    driverDispatch.status === 403,
    `Status ${driverDispatch.status}`,
  );

  // Test 6: Authorized passenger dispatch succeeds (SCHEDULED -> MATCHING)
  const authDispatch = await request(`/api/rides/${schedRide1.id}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    6,
    'Authorized passenger dispatch moves SCHEDULED ride into MATCHING',
    authDispatch.status === 200 &&
      authDispatch.body?.data?.ride?.status === 'MATCHING' &&
      authDispatch.body?.data?.ride?.matchingAttempts >= 1,
    `Status ${authDispatch.status}, rideStatus=${authDispatch.body?.data?.ride?.status}`,
  );

  // Test 7: Idempotent re-dispatch from MATCHING succeeds safely
  const reDispatch = await request(`/api/rides/${schedRide1.id}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    7,
    'Re-dispatch from MATCHING status is idempotent and increments attempts',
    reDispatch.status === 200 &&
      reDispatch.body?.data?.ride?.status === 'MATCHING' &&
      reDispatch.body?.data?.ride?.matchingAttempts === 2,
    `Status ${reDispatch.status}, attempts=${reDispatch.body?.data?.ride?.matchingAttempts}`,
  );

  // Test 8: Dispatch from CANCELLED status rejected (HTTP 400)
  const cancelRideRes = await request(`/api/rides/${schedRide1.id}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token1}` },
    body: { reason: 'Cancelling for test' },
  });
  const dispatchCancelled = await request(`/api/rides/${schedRide1.id}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    8,
    'Dispatch from CANCELLED status rejected (HTTP 400)',
    dispatchCancelled.status === 400,
    `Status ${dispatchCancelled.status}, msg=${dispatchCancelled.body?.message}`,
  );

  // Test 9: Dispatch from COMPLETED status rejected (HTTP 400)
  // Create a separate dummy ride set to COMPLETED directly in DB
  const completedRideDoc = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Test Origin' },
    destination: { address: 'Test Dest' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'CITY',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date(Date.now() + 3600000),
    estimatedDistance: 5.0,
    estimatedDuration: 15,
    estimatedFare: 99,
    status: 'COMPLETED',
    completedAt: new Date(),
  });
  const dispatchCompleted = await request(`/api/rides/${completedRideDoc._id}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    9,
    'Dispatch from COMPLETED status rejected (HTTP 400)',
    dispatchCompleted.status === 400,
    `Status ${dispatchCompleted.status}, msg=${dispatchCompleted.body?.message}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // SECTION 2: 30-MINUTE EARLY PROGRESSION RULE & CLOCK VALIDATION
  // ══════════════════════════════════════════════════════════════════

  // Create a scheduled ride +2 hours away, dispatch it to MATCHING, driver accepts
  const createSched2h = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Indiranagar 100ft Road', latitude: 12.9784, longitude: 77.6408 },
      destination: { address: 'Koramangala Sony World', latitude: 12.9345, longitude: 77.6256 },
      vehicleCategory: 'AUTO',
      serviceAreaType: 'CITY',
      bookingType: 'SCHEDULED',
      scheduledPickupTime: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    },
  });
  const ride2hId = createSched2h.body?.data?.ride?.id;
  await request(`/api/rides/${ride2hId}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
  });
  const accept2h = await request(`/api/driver/rides/${ride2hId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
  });

  // Test 10: Scheduled ride >30 mins ahead accepted by eligible driver
  record(
    10,
    'Scheduled ride (+2 hours ahead) successfully accepted by driver (status ACCEPTED)',
    accept2h.status === 200 && accept2h.body?.data?.ride?.status === 'ACCEPTED',
    `Status ${accept2h.status}`,
  );

  // Test 11: Driver cannot mark ARRIVING >30 mins before pickup
  const earlyArrive = await request(`/api/driver/rides/${ride2hId}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
    body: { status: 'ARRIVING' },
  });
  record(
    11,
    'Premature ARRIVING transition rejected when >30 mins before pickup (HTTP 400)',
    earlyArrive.status === 400 && earlyArrive.body?.message?.includes('prematurely'),
    `Status ${earlyArrive.status}, msg=${earlyArrive.body?.message}`,
  );

  // Test 12: Driver cannot mark IN_PROGRESS prematurely
  const earlyInProgress = await request(`/api/driver/rides/${ride2hId}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
    body: { status: 'IN_PROGRESS' },
  });
  record(
    12,
    'Premature IN_PROGRESS transition rejected when >30 mins before pickup (HTTP 400)',
    earlyInProgress.status === 400,
    `Status ${earlyInProgress.status}`,
  );

  // Test 13: Scheduled ride with null scheduledPickupTime fails safely (HTTP 400)
  // Temporarily corrupt scheduledPickupTime to null in DB
  await RideRequest.findByIdAndUpdate(ride2hId, { $unset: { scheduledPickupTime: 1 } });
  const missingTimeTransition = await request(`/api/driver/rides/${ride2hId}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
    body: { status: 'ARRIVING' },
  });
  record(
    13,
    'Scheduled ride with missing scheduledPickupTime fails safely (HTTP 400)',
    missingTimeTransition.status === 400 &&
      missingTimeTransition.body?.message?.includes('missing or invalid'),
    `Status ${missingTimeTransition.status}, msg=${missingTimeTransition.body?.message}`,
  );

  // Test 14: Scheduled ride with invalid date scheduledPickupTime fails safely (HTTP 400)
  await mongoose.connection.db
    .collection('riderequests')
    .updateOne({ _id: new mongoose.Types.ObjectId(ride2hId) }, { $set: { scheduledPickupTime: 'invalid-date' } });
  const invalidDateTransition = await request(`/api/driver/rides/${ride2hId}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
    body: { status: 'ARRIVING' },
  });
  record(
    14,
    'Scheduled ride with invalid scheduledPickupTime date fails safely (HTTP 400)',
    invalidDateTransition.status === 400 &&
      invalidDateTransition.body?.message?.includes('missing or invalid'),
    `Status ${invalidDateTransition.status}, msg=${invalidDateTransition.body?.message}`,
  );

  // Test 15: Scheduled ride within 30-min window (+15 minutes ahead) allows ARRIVING
  const windowTime = new Date(Date.now() + 15 * 60 * 1000);
  await RideRequest.findByIdAndUpdate(ride2hId, { scheduledPickupTime: windowTime });
  const windowArrive = await request(`/api/driver/rides/${ride2hId}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
    body: { status: 'ARRIVING' },
  });
  record(
    15,
    'ARRIVING transition permitted when pickup time is within 30-min window (+15 mins)',
    windowArrive.status === 200 && windowArrive.body?.data?.ride?.status === 'ARRIVING',
    `Status ${windowArrive.status}, rideStatus=${windowArrive.body?.data?.ride?.status}`,
  );

  // Test 16: IN_PROGRESS permitted within window
  const windowInProgress = await request(`/api/driver/rides/${ride2hId}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
    body: { status: 'IN_PROGRESS' },
  });
  record(
    16,
    'IN_PROGRESS transition permitted after arrival within window',
    windowInProgress.status === 200 && windowInProgress.body?.data?.ride?.status === 'IN_PROGRESS',
    `Status ${windowInProgress.status}`,
  );

  // Test 17: COMPLETED succeeds
  const windowCompleted = await request(`/api/driver/rides/${ride2hId}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
    body: { status: 'COMPLETED' },
  });
  record(
    17,
    'COMPLETED transition permitted at trip end',
    windowCompleted.status === 200 && windowCompleted.body?.data?.ride?.status === 'COMPLETED',
    `Status ${windowCompleted.status}`,
  );

  // Reset driver availability before immediate ride test
  await DriverProfile.findOneAndUpdate({ user: driverAutoId }, { isAvailable: true });

  // Test 18: Immediate ride is completely unaffected by 30-minute rule
  const immCreate = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Ulsoor Lake', latitude: 12.9824, longitude: 77.6208 },
      destination: { address: 'Commercial Street', latitude: 12.9815, longitude: 77.6083 },
      vehicleCategory: 'AUTO',
    },
  });
  const immRideId = immCreate.body?.data?.ride?.id;
  await request(`/api/rides/${immRideId}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
  });
  await request(`/api/driver/rides/${immRideId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
  });
  const immArrive = await request(`/api/driver/rides/${immRideId}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
    body: { status: 'ARRIVING' },
  });
  record(
    18,
    'Immediate ride lifecycle is completely unaffected by 30-minute early progression rule',
    immArrive.status === 200 && immArrive.body?.data?.ride?.status === 'ARRIVING',
    `Status ${immArrive.status}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // SECTION 3: DISPATCH & ACCEPTANCE BYPASS PREVENTION
  // ══════════════════════════════════════════════════════════════════

  // Create another scheduled ride
  const bypassRideRes = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Jayanagar 4th Block', latitude: 12.9299, longitude: 77.5824 },
      destination: { address: 'Lalbagh West Gate', latitude: 12.9507, longitude: 77.5848 },
      vehicleCategory: 'AUTO',
      bookingType: 'SCHEDULED',
      scheduledPickupTime: new Date(Date.now() + 90 * 60 * 1000).toISOString(),
    },
  });
  const bypassRideId = bypassRideRes.body?.data?.ride?.id;

  // Ensure driver is online
  await DriverProfile.findOneAndUpdate({ user: driverAutoId }, { isAvailable: true });

  // Test 19: Driver cannot accept ride while still in SCHEDULED status
  const acceptWhileScheduled = await request(`/api/driver/rides/${bypassRideId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
  });
  record(
    19,
    'Driver cannot accept ride while in SCHEDULED status (must be MATCHING)',
    acceptWhileScheduled.status === 400 &&
      acceptWhileScheduled.body?.message?.includes('SCHEDULED'),
    `Status ${acceptWhileScheduled.status}, msg=${acceptWhileScheduled.body?.message}`,
  );

  // Test 20: Driver cannot update status of a SCHEDULED ride directly
  const statusOnScheduled = await request(`/api/driver/rides/${bypassRideId}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
    body: { status: 'ARRIVING' },
  });
  record(
    20,
    'Driver cannot advance status of a SCHEDULED ride directly (HTTP 403/400)',
    statusOnScheduled.status >= 400,
    `Status ${statusOnScheduled.status}`,
  );

  // Transition bypassRide to MATCHING
  await request(`/api/rides/${bypassRideId}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
  });

  // Test 21: Mismatched vehicle category driver cannot accept ride
  const cabTriesAutoRide = await request(`/api/driver/rides/${bypassRideId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverCabToken}` },
  });
  record(
    21,
    'Driver with vehicle category mismatch (CAB driver on AUTO ride) cannot accept',
    cabTriesAutoRide.status === 400 &&
      cabTriesAutoRide.body?.message?.includes('category mismatch'),
    `Status ${cabTriesAutoRide.status}, msg=${cabTriesAutoRide.body?.message}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // SECTION 4: LIFECYCLE & CANCELLATION POLICY MATRIX
  // ══════════════════════════════════════════════════════════════════

  // Create a fresh scheduled ride for cancellation tests
  const cancelTestRes = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Malleshwaram 8th Cross', latitude: 12.9984, longitude: 77.5708 },
      destination: { address: 'Yeshwanthpur Railway Station', latitude: 13.0238, longitude: 77.5503 },
      vehicleCategory: 'AUTO',
      bookingType: 'SCHEDULED',
      scheduledPickupTime: new Date(Date.now() + 180 * 60 * 1000).toISOString(),
    },
  });
  const cancelRideId = cancelTestRes.body?.data?.ride?.id;

  // Test 22: Passenger can cancel scheduled ride in SCHEDULED status
  const cancelInScheduled = await request(`/api/rides/${cancelRideId}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token1}` },
    body: { reason: 'Plans changed ahead of time' },
  });
  record(
    22,
    'Passenger can cancel ride in SCHEDULED status (HTTP 200, status CANCELLED)',
    cancelInScheduled.status === 200 &&
      cancelInScheduled.body?.data?.ride?.status === 'CANCELLED',
    `Status ${cancelInScheduled.status}`,
  );

  // Test 23: Passenger can cancel scheduled ride in MATCHING status
  const matchingCancelRes = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Domlur Flyover', latitude: 12.9609, longitude: 77.6387 },
      destination: { address: 'HAL Airport', latitude: 12.9501, longitude: 77.6682 },
      vehicleCategory: 'AUTO',
      bookingType: 'SCHEDULED',
      scheduledPickupTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    },
  });
  const matchingCancelId = matchingCancelRes.body?.data?.ride?.id;
  await request(`/api/rides/${matchingCancelId}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
  });
  const cancelInMatching = await request(`/api/rides/${matchingCancelId}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token1}` },
    body: { reason: 'Found alternative ride' },
  });
  record(
    23,
    'Passenger can cancel scheduled ride after dispatch in MATCHING status (HTTP 200)',
    cancelInMatching.status === 200 &&
      cancelInMatching.body?.data?.ride?.status === 'CANCELLED',
    `Status ${cancelInMatching.status}`,
  );

  // Test 24: Passenger cancellation of ACCEPTED ride according to existing policy
  // Under MOVEX existing lifecycle policy, ACCEPTED rides cannot be cancelled via /api/rides/:id/cancel
  const acceptCancelRes = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Hebbal Flyover', latitude: 13.0358, longitude: 77.597 },
      destination: { address: 'Manyata Tech Park', latitude: 13.0475, longitude: 77.6197 },
      vehicleCategory: 'AUTO',
      bookingType: 'SCHEDULED',
      scheduledPickupTime: new Date(Date.now() + 45 * 60 * 1000).toISOString(),
    },
  });
  const acceptCancelId = acceptCancelRes.body?.data?.ride?.id;
  await DriverProfile.findOneAndUpdate({ user: driverAutoId }, { isAvailable: true });
  await request(`/api/rides/${acceptCancelId}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
  });
  await request(`/api/driver/rides/${acceptCancelId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
  });
  const cancelInAccepted = await request(`/api/rides/${acceptCancelId}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    24,
    'Passenger cancellation of ACCEPTED ride is rejected according to existing policy (HTTP 400)',
    cancelInAccepted.status === 400 &&
      cancelInAccepted.body?.message?.includes('cannot be cancelled at this stage'),
    `Status ${cancelInAccepted.status}, msg=${cancelInAccepted.body?.message}`,
  );

  // Test 25: Passenger cancellation of COMPLETED ride rejected (HTTP 400)
  const cancelInCompleted = await request(`/api/rides/${ride2hId}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    25,
    'Passenger cancellation of COMPLETED ride rejected (HTTP 400)',
    cancelInCompleted.status === 400,
    `Status ${cancelInCompleted.status}, msg=${cancelInCompleted.body?.message}`,
  );

  // Test 26: Double cancellation rejected (HTTP 400)
  const doubleCancel = await request(`/api/rides/${cancelRideId}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    26,
    'Double cancellation of already cancelled scheduled ride rejected (HTTP 400)',
    doubleCancel.status === 400 &&
      doubleCancel.body?.message?.includes('already cancelled'),
    `Status ${doubleCancel.status}, msg=${doubleCancel.body?.message}`,
  );

  // Test 27: Driver cannot cancel passenger's scheduled ride via passenger endpoint
  const driverCancel = await request(`/api/rides/${bypassRideId}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
  });
  record(
    27,
    'Driver cannot cancel passenger scheduled ride via passenger route (HTTP 403)',
    driverCancel.status === 403,
    `Status ${driverCancel.status}`,
  );

  // Test 28: Cancelled scheduled ride cannot be accepted by driver
  const acceptCancelled = await request(`/api/driver/rides/${cancelRideId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
  });
  record(
    28,
    'Cancelled scheduled ride cannot be accepted by driver (HTTP 400)',
    acceptCancelled.status === 400,
    `Status ${acceptCancelled.status}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // SECTION 5: PAST-TIME DURABILITY & SOCKET.IO CONSISTENCY
  // ══════════════════════════════════════════════════════════════════

  // Test 29: Scheduled ride with past pickup time in MongoDB remains durable & queryable
  const pastPickupTime = new Date(Date.now() - 3600000); // 1 hour ago
  const staleRideDoc = await RideRequest.create({
    passenger: user1Id,
    pickup: { address: 'Old Market Road', landmark: 'Old Clock Tower' },
    destination: { address: 'Community Clinic' },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'RURAL',
    serviceMode: 'RURAL',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: pastPickupTime,
    estimatedDistance: 8.5,
    estimatedDuration: 22,
    estimatedFare: 145,
    status: 'SCHEDULED',
  });
  const fetchStale = await request(`/api/rides/${staleRideDoc._id}`, {
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    29,
    'Scheduled ride with past pickup time remains safely stored in DB without crashing',
    fetchStale.status === 200 &&
      fetchStale.body?.data?.ride?.status === 'SCHEDULED' &&
      new Date(fetchStale.body?.data?.ride?.scheduledPickupTime).getTime() === pastPickupTime.getTime(),
    `Status ${fetchStale.status}, pickupTime=${fetchStale.body?.data?.ride?.scheduledPickupTime}`,
  );

  // Test 30: Socket.IO receives consistent status event for scheduled ride dispatch
  let socketEventReceived = false;
  let socketPayload = null;
  const socketClient = ClientSocket(BASE_URL, {
    auth: { token: token1 },
    transports: ['websocket'],
  });

  await new Promise((resolve) => {
    socketClient.on('connect', () => {
      socketClient.emit('ride:join', { rideId: bypassRideId }, () => {
        resolve();
      });
    });
  });

  socketClient.on('ride:status', (data) => {
    socketEventReceived = true;
    socketPayload = data;
  });

  // Ensure driver is online to accept bypassRide
  await DriverProfile.findOneAndUpdate({ user: driverAutoId }, { isAvailable: true });

  // Accept bypassRide as driver
  await request(`/api/driver/rides/${bypassRideId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAutoToken}` },
  });

  // Give 500ms for websocket event delivery
  await new Promise((r) => setTimeout(r, 500));
  socketClient.disconnect();

  record(
    30,
    'Passenger receives live Socket.IO ride:status event on scheduled ride acceptance',
    socketEventReceived === true && socketPayload?.status === 'ACCEPTED',
    `EventReceived=${socketEventReceived}, status=${socketPayload?.status}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // SUMMARY
  // ══════════════════════════════════════════════════════════════════

  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  console.log('\n====================================================');
  console.log(' MOVEX PHASE 7B.1 AUDIT VERIFICATION SUMMARY        ');
  console.log('====================================================');
  console.log(`Total Assertions : ${total}`);
  console.log(`Passed           : ${passed}`);
  console.log(`Failed           : ${failed}`);
  console.log(`Success Rate     : ${((passed / total) * 100).toFixed(1)}%`);
  console.log('====================================================\n');

  await mongoose.disconnect();

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal execution error in verify_phase7b1.js:', err);
  process.exit(1);
});

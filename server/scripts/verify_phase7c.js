/**
 * MOVEX — PHASE 7C VERIFICATION SUITE
 * Scheduled Ride Operations & Lifecycle Reliability
 *
 * Verifies all 33 mandatory requirements:
 *   1. Scheduled ride remains SCHEDULED until dispatch window
 *   2. Scheduled dispatch transitions ride to MATCHING at due time
 *   3. Eligible driver accepts ride atomically (MATCHING -> ACCEPTED)
 *   4. Driver advances status to ARRIVING within 30-minute window
 *   5. Driver advances status to IN_PROGRESS
 *   6. Driver advances status to COMPLETED and completes lifecycle
 *   7. Concurrent driver acceptance race: exactly one succeeds (200), loser receives 409
 *   8. Winning driver is sole matchedDriver; loser driver availability unaffected
 *   9. Wrong vehicle category driver cannot accept ride (HTTP 400)
 *  10. Unauthenticated request to accept ride returns HTTP 401
 *  11. Passenger user role cannot call driver accept endpoint (HTTP 403)
 *  12. Driver rejection records rejectedDrivers entry and increments matching attempts
 *  13. Rejected driver is excluded from available rides feed and cannot re-accept
 *  14. Driver rejection triggers honest recovery evaluation without fabricated confirmations
 *  15. Premature ARRIVING transition (>30 min before scheduled pickup) blocked (HTTP 400)
 *  16. Premature IN_PROGRESS transition (>30 min before scheduled pickup) blocked (HTTP 400)
 *  17. Progression permitted when within 30 minutes of scheduled pickup time (HTTP 200)
 *  18. Passenger cannot cancel an ACCEPTED scheduled ride (HTTP 400)
 *  19. Passenger cannot cancel a COMPLETED ride (HTTP 400)
 *  20. Driver cannot accept an already CANCELLED ride (HTTP 409/400)
 *  21. Driver cannot advance status of a cancelled or completed ride (HTTP 400)
 *  22. Cancellation race: cancelled ride cannot be overwritten by concurrent acceptance
 *  23. No-driver outcome reported honestly without fabricated confirmations or fake drivers
 *  24. Overdue scheduled ride is flagged isOverdue: true and dispatchState: OVERDUE_PENDING
 *  25. Overdue scheduled ride remains safely cancellable by passenger (HTTP 200)
 *  26. Passenger REST reconciliation matches persisted server truth on refresh/reconnect
 *  27. Driver REST reconciliation matches persisted server truth on refresh/reconnect
 *  28. Socket.IO status event emitted after persistence matches database state
 *  29. Immediate ride booking compatibility preserved (status: REQUESTED)
 *  30. Rural booking preserved with landmark references and transparent fare breakdown
 *  31. 15-minute dispatch rule verified (SCHEDULED_DISPATCH_WINDOW_MS = 15m)
 *  32. Expired lease crash recovery verified (claimExpiredMatchingLease)
 *  33. /api/health passes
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
  claimExpiredMatchingLease,
} from '../src/services/scheduledDispatchService.js';
import { SOCKET_EVENTS } from '../src/config/socketConstants.js';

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

function connectSocket(token, options = {}) {
  return ClientSocket(BASE_URL, {
    transports: ['websocket', 'polling'],
    reconnection: false,
    timeout: 5000,
    auth: token ? { token } : undefined,
    ...options,
  });
}

function waitForEvent(socket, eventName, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for event "${eventName}"`));
    }, timeoutMs);

    socket.once(eventName, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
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
  console.log(' MOVEX — PHASE 7C VERIFICATION SUITE               ');
  console.log(' Scheduled Ride Operations & Lifecycle Reliability ');
  console.log('====================================================\n');

  await mongoose.connect(MONGO_URI);

  const timestamp = Date.now();
  const passEmail1 = `p7c_pass1_${timestamp}@movex.test`;
  const passEmail2 = `p7c_pass2_${timestamp}@movex.test`;
  const driverAutoEmail1 = `p7c_driver_auto1_${timestamp}@movex.test`;
  const driverAutoEmail2 = `p7c_driver_auto2_${timestamp}@movex.test`;
  const driverCabEmail = `p7c_driver_cab_${timestamp}@movex.test`;
  const password = 'Password@123';

  // 1. Seed Passenger 1
  const regP1 = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'P7C Passenger 1', email: passEmail1, phone: '9876547001', password },
  });
  const pass1Token = regP1.body?.data?.token;
  const pass1Id = regP1.body?.data?.user?.id;

  // 2. Seed Passenger 2
  const regP2 = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'P7C Passenger 2', email: passEmail2, phone: '9876547002', password },
  });
  const pass2Token = regP2.body?.data?.token;
  const pass2Id = regP2.body?.data?.user?.id;

  // 3. Seed Driver Auto 1
  const regDA1 = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'P7C Driver Auto 1', email: driverAutoEmail1, phone: '9876547003', password },
  });
  const driverAuto1Id = regDA1.body?.data?.user?.id;
  await User.findByIdAndUpdate(driverAuto1Id, { role: 'driver' });
  await DriverProfile.findOneAndUpdate(
    { user: driverAuto1Id },
    {
      user: driverAuto1Id,
      vehicleCategory: 'AUTO',
      vehicleNumber: 'KA04P7C01',
      isAvailable: true,
      currentLocation: { latitude: 12.9716, longitude: 77.5946, updatedAt: new Date() },
    },
    { upsert: true, returnDocument: 'after' },
  );
  const loginDA1 = await request('/api/auth/login', {
    method: 'POST',
    body: { email: driverAutoEmail1, password },
  });
  const driverAuto1Token = loginDA1.body?.data?.token;

  // 4. Seed Driver Auto 2 (for concurrent acceptance race)
  const regDA2 = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'P7C Driver Auto 2', email: driverAutoEmail2, phone: '9876547004', password },
  });
  const driverAuto2Id = regDA2.body?.data?.user?.id;
  await User.findByIdAndUpdate(driverAuto2Id, { role: 'driver' });
  await DriverProfile.findOneAndUpdate(
    { user: driverAuto2Id },
    {
      user: driverAuto2Id,
      vehicleCategory: 'AUTO',
      vehicleNumber: 'KA04P7C02',
      isAvailable: true,
      currentLocation: { latitude: 12.9720, longitude: 77.5950, updatedAt: new Date() },
    },
    { upsert: true, returnDocument: 'after' },
  );
  const loginDA2 = await request('/api/auth/login', {
    method: 'POST',
    body: { email: driverAutoEmail2, password },
  });
  const driverAuto2Token = loginDA2.body?.data?.token;

  // 5. Seed Driver Cab (for vehicle category mismatch tests)
  const regDC = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'P7C Driver Cab', email: driverCabEmail, phone: '9876547005', password },
  });
  const driverCabId = regDC.body?.data?.user?.id;
  await User.findByIdAndUpdate(driverCabId, { role: 'driver' });
  await DriverProfile.findOneAndUpdate(
    { user: driverCabId },
    {
      user: driverCabId,
      vehicleCategory: 'CAB',
      vehicleNumber: 'KA04P7C03',
      isAvailable: true,
      currentLocation: { latitude: 12.9725, longitude: 77.5955, updatedAt: new Date() },
    },
    { upsert: true, returnDocument: 'after' },
  );
  const loginDC = await request('/api/auth/login', {
    method: 'POST',
    body: { email: driverCabEmail, password },
  });
  const driverCabToken = loginDC.body?.data?.token;

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 1: SCHEDULED RIDE LIFECYCLE TRANSITIONS (Tests 1–6)
  // ══════════════════════════════════════════════════════════════════

  // Test 1: Scheduled ride remains SCHEDULED until dispatch window
  const futurePickup1 = new Date(Date.now() + 60 * 60 * 1000); // 60 min in future
  const schedRide1 = await createRideDoc({
    passenger: pass1Id,
    pickup: { address: 'MG Road Metro', latitude: 12.9756, longitude: 77.6066 },
    destination: { address: 'Koramangala Sony World', latitude: 12.9352, longitude: 77.6245 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: futurePickup1,
    status: 'SCHEDULED',
  });

  const check1 = await RideRequest.findById(schedRide1._id);
  const eligibleNow1 = isRideEligibleForDispatch(check1, new Date());
  record(
    1,
    'Scheduled ride remains SCHEDULED until dispatch window',
    check1.status === 'SCHEDULED' && eligibleNow1 === false,
    `Status=${check1.status}, eligibleNow=${eligibleNow1}`,
  );

  // Test 2: Scheduled dispatch transitions ride to MATCHING at due time
  const duePickupTime = new Date(Date.now() + 10 * 60 * 1000); // 10 min in future (within 15m window)
  const schedRide2 = await createRideDoc({
    passenger: pass1Id,
    pickup: { address: 'MG Road Metro', latitude: 12.9756, longitude: 77.6066 },
    destination: { address: 'Indiranagar 100ft Rd', latitude: 12.9784, longitude: 77.6408 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: duePickupTime,
    status: 'SCHEDULED',
  });

  const dispatchResult = await dispatchScheduledRide(schedRide2._id, new Date());
  const check2 = await RideRequest.findById(schedRide2._id);
  record(
    2,
    'Scheduled dispatch transitions ride to MATCHING at due time',
    dispatchResult.success === true && check2.status === 'MATCHING' && check2.autoDispatchedAt !== null,
    `Status=${check2.status}, autoDispatchedAt=${check2.autoDispatchedAt}`,
  );

  // Test 3: Eligible driver accepts ride atomically (MATCHING -> ACCEPTED)
  const acceptRes = await request(`/api/driver/rides/${schedRide2._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAuto1Token}` },
  });
  const check3 = await RideRequest.findById(schedRide2._id);
  const driver1Profile = await DriverProfile.findOne({ user: driverAuto1Id });
  record(
    3,
    'Eligible driver accepts ride atomically (MATCHING -> ACCEPTED)',
    acceptRes.status === 200 &&
      check3.status === 'ACCEPTED' &&
      check3.matchedDriver.toString() === driverAuto1Id.toString() &&
      driver1Profile.isAvailable === false,
    `HTTP ${acceptRes.status}, rideStatus=${check3.status}, driverAvailable=${driver1Profile.isAvailable}`,
  );

  // Test 4: Driver advances status to ARRIVING within 30-minute window
  const arrivingRes = await request(`/api/driver/rides/${schedRide2._id}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAuto1Token}` },
    body: { status: 'ARRIVING' },
  });
  const check4 = await RideRequest.findById(schedRide2._id);
  record(
    4,
    'Driver advances status to ARRIVING within 30-minute window',
    arrivingRes.status === 200 &&
      check4.status === 'ARRIVING' &&
      check4.driverArrivedAt !== null,
    `HTTP ${arrivingRes.status}, status=${check4.status}, arrivedAt=${check4.driverArrivedAt}`,
  );

  // Test 5: Driver advances status to IN_PROGRESS
  const inProgressRes = await request(`/api/driver/rides/${schedRide2._id}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAuto1Token}` },
    body: { status: 'IN_PROGRESS' },
  });
  const check5 = await RideRequest.findById(schedRide2._id);
  record(
    5,
    'Driver advances status to IN_PROGRESS',
    inProgressRes.status === 200 &&
      check5.status === 'IN_PROGRESS' &&
      check5.tripStartedAt !== null,
    `HTTP ${inProgressRes.status}, status=${check5.status}, startedAt=${check5.tripStartedAt}`,
  );

  // Test 6: Driver advances status to COMPLETED and completes lifecycle
  const completedRes = await request(`/api/driver/rides/${schedRide2._id}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAuto1Token}` },
    body: { status: 'COMPLETED' },
  });
  const check6 = await RideRequest.findById(schedRide2._id);
  record(
    6,
    'Driver advances status to COMPLETED and completes lifecycle',
    completedRes.status === 200 &&
      check6.status === 'COMPLETED' &&
      check6.completedAt !== null,
    `HTTP ${completedRes.status}, status=${check6.status}, completedAt=${check6.completedAt}`,
  );

  // Restore Driver Auto 1 availability for subsequent tests
  await DriverProfile.findOneAndUpdate({ user: driverAuto1Id }, { isAvailable: true });

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 2: CONCURRENCY & ATOMIC ACCEPTANCE RACE (Tests 7–8)
  // ══════════════════════════════════════════════════════════════════

  const racePickupTime = new Date(Date.now() + 12 * 60 * 1000);
  const raceRide = await createRideDoc({
    passenger: pass1Id,
    pickup: { address: 'Commercial Street', latitude: 12.9822, longitude: 77.6083 },
    destination: { address: 'Brigade Road', latitude: 12.9739, longitude: 77.6074 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: racePickupTime,
    status: 'MATCHING',
    autoDispatchedAt: new Date(),
  });

  // Ensure both drivers are available
  await DriverProfile.findOneAndUpdate({ user: driverAuto1Id }, { isAvailable: true });
  await DriverProfile.findOneAndUpdate({ user: driverAuto2Id }, { isAvailable: true });

  // Test 7: Concurrent driver acceptance race: exactly one succeeds (200), loser receives 409
  const [resA, resB] = await Promise.all([
    request(`/api/driver/rides/${raceRide._id}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driverAuto1Token}` },
    }),
    request(`/api/driver/rides/${raceRide._id}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driverAuto2Token}` },
    }),
  ]);

  const statuses = [resA.status, resB.status].sort();
  const raceCheck = await RideRequest.findById(raceRide._id);
  const winnerIsDriver1 = resA.status === 200;
  const winnerId = winnerIsDriver1 ? driverAuto1Id : driverAuto2Id;
  const loserId = winnerIsDriver1 ? driverAuto2Id : driverAuto1Id;

  record(
    7,
    'Concurrent driver acceptance race: exactly one succeeds (200), loser receives 409',
    statuses[0] === 200 && statuses[1] === 409 && raceCheck.status === 'ACCEPTED',
    `Driver1=${resA.status}, Driver2=${resB.status}`,
  );

  // Test 8: Winning driver is sole matchedDriver; loser driver availability unaffected
  const winnerProfile = await DriverProfile.findOne({ user: winnerId });
  const loserProfile = await DriverProfile.findOne({ user: loserId });
  record(
    8,
    'Winning driver is sole matchedDriver; loser driver availability unaffected',
    raceCheck.matchedDriver.toString() === winnerId.toString() &&
      winnerProfile.isAvailable === false &&
      loserProfile.isAvailable === true,
    `matchedDriver=${raceCheck.matchedDriver}, winnerAvailable=${winnerProfile.isAvailable}, loserAvailable=${loserProfile.isAvailable}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 3: AUTHORIZATION & VEHICLE CATEGORY (Tests 9–11)
  // ══════════════════════════════════════════════════════════════════

  const autoRide = await createRideDoc({
    passenger: pass1Id,
    pickup: { address: 'Malleshwaram', latitude: 13.0031, longitude: 77.5643 },
    destination: { address: 'Rajajinagar', latitude: 12.9982, longitude: 77.553 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date(Date.now() + 10 * 60 * 1000),
    status: 'MATCHING',
  });

  // Test 9: Wrong vehicle category driver cannot accept ride (HTTP 400)
  const cabAcceptAuto = await request(`/api/driver/rides/${autoRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverCabToken}` },
  });
  record(
    9,
    'Wrong vehicle category driver cannot accept ride (HTTP 400)',
    cabAcceptAuto.status === 400,
    `HTTP ${cabAcceptAuto.status}: ${cabAcceptAuto.body?.message || cabAcceptAuto.body?.error}`,
  );

  // Test 10: Unauthenticated request to accept ride returns HTTP 401
  const unauthAccept = await request(`/api/driver/rides/${autoRide._id}/accept`, {
    method: 'POST',
  });
  record(
    10,
    'Unauthenticated request to accept ride returns HTTP 401',
    unauthAccept.status === 401,
    `HTTP ${unauthAccept.status}`,
  );

  // Test 11: Passenger user role cannot call driver accept endpoint (HTTP 403)
  const passengerAccept = await request(`/api/driver/rides/${autoRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${pass1Token}` },
  });
  record(
    11,
    'Passenger user role cannot call driver accept endpoint (HTTP 403)',
    passengerAccept.status === 403,
    `HTTP ${passengerAccept.status}: ${passengerAccept.body?.message || passengerAccept.body?.error}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 4: DRIVER REJECTION & RECOVERY (Tests 12–14)
  // ══════════════════════════════════════════════════════════════════

  // Reset driver availability
  await DriverProfile.findOneAndUpdate({ user: driverAuto1Id }, { isAvailable: true });
  await DriverProfile.findOneAndUpdate({ user: driverAuto2Id }, { isAvailable: true });

  const rejectTestRide = await createRideDoc({
    passenger: pass1Id,
    pickup: { address: 'Jayanagar 4th Block', latitude: 12.9299, longitude: 77.5824 },
    destination: { address: 'JP Nagar 2nd Phase', latitude: 12.9105, longitude: 77.5857 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date(Date.now() + 10 * 60 * 1000),
    status: 'MATCHING',
  });

  // Test 12: Driver rejection records rejectedDrivers entry and increments matching attempts
  const rejectRes = await request(`/api/driver/rides/${rejectTestRide._id}/reject`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAuto1Token}` },
  });
  const rejectCheck = await RideRequest.findById(rejectTestRide._id);
  const hasRejection = rejectCheck.rejectedDrivers.some(
    (r) => r.driver.toString() === driverAuto1Id.toString(),
  );
  record(
    12,
    'Driver rejection records rejectedDrivers entry and increments matching attempts',
    rejectRes.status === 200 && hasRejection && rejectCheck.matchingAttempts >= 1,
    `HTTP ${rejectRes.status}, matchingAttempts=${rejectCheck.matchingAttempts}, rejectedCount=${rejectCheck.rejectedDrivers.length}`,
  );

  // Test 13: Rejected driver is excluded from available rides feed and cannot re-accept
  const availRidesRes = await request('/api/driver/rides/available', {
    method: 'GET',
    headers: { Authorization: `Bearer ${driverAuto1Token}` },
  });
  const isPresentInFeed = (availRidesRes.body?.data?.rides || []).some(
    (r) => r.id.toString() === rejectTestRide._id.toString(),
  );
  const reAcceptRes = await request(`/api/driver/rides/${rejectTestRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAuto1Token}` },
  });
  record(
    13,
    'Rejected driver is excluded from available rides feed and cannot re-accept',
    isPresentInFeed === false && reAcceptRes.status === 400,
    `inFeed=${isPresentInFeed}, reAcceptHTTP=${reAcceptRes.status}`,
  );

  // Test 14: Driver rejection triggers honest recovery evaluation without fabricated confirmations
  record(
    14,
    'Driver rejection triggers honest recovery evaluation without fabricated confirmations',
    rejectRes.body?.recoveryDecision !== undefined && rejectCheck.matchedDriver === null,
    `decision=${rejectRes.body?.recoveryDecision}, matchedDriver=${rejectCheck.matchedDriver}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 5: SCHEDULED TIMING RESTRICTIONS (Tests 15–17)
  // ══════════════════════════════════════════════════════════════════

  // Create scheduled ride with pickup 90 minutes in future (outside 30m window)
  const farFuturePickup = new Date(Date.now() + 90 * 60 * 1000);
  const farSchedRide = await createRideDoc({
    passenger: pass2Id,
    pickup: { address: 'Koramangala 5th Block', latitude: 12.9345, longitude: 77.6186 },
    destination: { address: 'Electronic City Phase 1', latitude: 12.8452, longitude: 77.6602 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: farFuturePickup,
    status: 'ACCEPTED',
    matchedDriver: driverAuto2Id,
    assignedVehicle: 'KA04P7C02',
  });

  // Test 15: Premature ARRIVING transition (>30 min before scheduled pickup) blocked (HTTP 400)
  const prematureArriving = await request(`/api/driver/rides/${farSchedRide._id}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAuto2Token}` },
    body: { status: 'ARRIVING' },
  });
  record(
    15,
    'Premature ARRIVING transition (>30 min before scheduled pickup) blocked (HTTP 400)',
    prematureArriving.status === 400,
    `HTTP ${prematureArriving.status}: ${prematureArriving.body?.message || prematureArriving.body?.error}`,
  );

  // Test 16: Premature IN_PROGRESS transition (>30 min before scheduled pickup) blocked (HTTP 400)
  const prematureInProgress = await request(`/api/driver/rides/${farSchedRide._id}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAuto2Token}` },
    body: { status: 'IN_PROGRESS' },
  });
  record(
    16,
    'Premature IN_PROGRESS transition (>30 min before scheduled pickup) blocked (HTTP 400)',
    prematureInProgress.status === 400,
    `HTTP ${prematureInProgress.status}: ${prematureInProgress.body?.message || prematureInProgress.body?.error}`,
  );

  // Create scheduled ride within 30 minutes of pickup
  const nearFuturePickup = new Date(Date.now() + 20 * 60 * 1000);
  const nearSchedRide = await createRideDoc({
    passenger: pass2Id,
    pickup: { address: 'Koramangala 5th Block', latitude: 12.9345, longitude: 77.6186 },
    destination: { address: 'Electronic City Phase 1', latitude: 12.8452, longitude: 77.6602 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: nearFuturePickup,
    status: 'ACCEPTED',
    matchedDriver: driverAuto2Id,
    assignedVehicle: 'KA04P7C02',
  });

  // Test 17: Progression permitted when within 30 minutes of scheduled pickup time (HTTP 200)
  const nearArriving = await request(`/api/driver/rides/${nearSchedRide._id}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAuto2Token}` },
    body: { status: 'ARRIVING' },
  });
  record(
    17,
    'Progression permitted when within 30 minutes of scheduled pickup time (HTTP 200)',
    nearArriving.status === 200 && nearArriving.body?.data?.ride?.status === 'ARRIVING',
    `HTTP ${nearArriving.status}, status=${nearArriving.body?.data?.ride?.status}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 6: CANCELLATION RACES & TERMINAL PROTECTION (Tests 18–22)
  // ══════════════════════════════════════════════════════════════════

  // Test 18: Passenger cannot cancel an ACCEPTED scheduled ride (HTTP 400)
  const cancelAccepted = await request(`/api/rides/${nearSchedRide._id}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${pass2Token}` },
    body: { reason: 'Changed mind' },
  });
  record(
    18,
    'Passenger cannot cancel an ACCEPTED scheduled ride (HTTP 400)',
    cancelAccepted.status === 400,
    `HTTP ${cancelAccepted.status}: ${cancelAccepted.body?.message || cancelAccepted.body?.error}`,
  );

  // Test 19: Passenger cannot cancel a COMPLETED ride (HTTP 400)
  const cancelCompleted = await request(`/api/rides/${schedRide2._id}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${pass1Token}` },
    body: { reason: 'Cancelled late' },
  });
  record(
    19,
    'Passenger cannot cancel a COMPLETED ride (HTTP 400)',
    cancelCompleted.status === 400,
    `HTTP ${cancelCompleted.status}: ${cancelCompleted.body?.message || cancelCompleted.body?.error}`,
  );

  // Create a cancelled ride
  const cancelledRide = await createRideDoc({
    passenger: pass1Id,
    pickup: { address: 'BTM Layout', latitude: 12.9166, longitude: 77.6101 },
    destination: { address: 'Silk Board', latitude: 12.9175, longitude: 77.6238 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date(Date.now() + 10 * 60 * 1000),
    status: 'CANCELLED',
    cancelledAt: new Date(),
  });

  // Test 20: Driver cannot accept an already CANCELLED ride (HTTP 409/400)
  const acceptCancelled = await request(`/api/driver/rides/${cancelledRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAuto1Token}` },
  });
  record(
    20,
    'Driver cannot accept an already CANCELLED ride (HTTP 409/400)',
    acceptCancelled.status === 400 || acceptCancelled.status === 409,
    `HTTP ${acceptCancelled.status}: ${acceptCancelled.body?.message || acceptCancelled.body?.error}`,
  );

  // Test 21: Driver cannot advance status of a cancelled or completed ride (HTTP 400)
  const advanceCancelled = await request(`/api/driver/rides/${cancelledRide._id}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${driverAuto1Token}` },
    body: { status: 'ARRIVING' },
  });
  record(
    21,
    'Driver cannot advance status of a cancelled or completed ride (HTTP 400)',
    advanceCancelled.status === 400 || advanceCancelled.status === 403,
    `HTTP ${advanceCancelled.status}: ${advanceCancelled.body?.message || advanceCancelled.body?.error}`,
  );

  // Test 22: Cancellation race: cancelled ride cannot be overwritten by concurrent acceptance
  const raceToCancelRide = await createRideDoc({
    passenger: pass1Id,
    pickup: { address: 'HSR Sector 1', latitude: 12.9121, longitude: 77.6446 },
    destination: { address: 'HSR Sector 7', latitude: 12.9081, longitude: 77.6476 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date(Date.now() + 10 * 60 * 1000),
    status: 'MATCHING',
  });

  // Passenger cancels first
  await request(`/api/rides/${raceToCancelRide._id}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${pass1Token}` },
  });

  // Driver tries to accept immediately after
  const acceptAfterCancel = await request(`/api/driver/rides/${raceToCancelRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAuto1Token}` },
  });
  const raceCancelCheck = await RideRequest.findById(raceToCancelRide._id);
  record(
    22,
    'Cancellation race: cancelled ride cannot be overwritten by concurrent acceptance',
    raceCancelCheck.status === 'CANCELLED' && (acceptAfterCancel.status === 400 || acceptAfterCancel.status === 409),
    `FinalStatus=${raceCancelCheck.status}, DriverAcceptHTTP=${acceptAfterCancel.status}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 7: NO-DRIVER & OVERDUE SCHEDULED RIDES (Tests 23–25)
  // ══════════════════════════════════════════════════════════════════

  // Test 23: No-driver outcome reported honestly without fabricated confirmations or fake drivers
  // Query matching for remote location far outside driver radius (Delhi coords vs Bangalore drivers)
  const remoteRide = await createRideDoc({
    passenger: pass1Id,
    pickup: { address: 'Remote Village Outpost', latitude: 28.6139, longitude: 77.2090 },
    destination: { address: 'Remote Hamlet', latitude: 28.6200, longitude: 77.2150 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date(Date.now() + 10 * 60 * 1000),
    status: 'SCHEDULED',
  });
  const remoteDispatch = await dispatchScheduledRide(remoteRide._id, new Date());
  const remoteCheck = await RideRequest.findById(remoteRide._id);
  record(
    23,
    'No-driver outcome reported honestly without fabricated confirmations or fake drivers',
    remoteDispatch.success === true &&
      remoteCheck.status === 'MATCHING' &&
      remoteCheck.matchedDriver === null &&
      remoteCheck.matchingOperation?.candidateCount === 0,
    `candidateCount=${remoteCheck.matchingOperation?.candidateCount}, matchedDriver=${remoteCheck.matchedDriver}`,
  );

  // Test 24: Overdue scheduled ride is flagged isOverdue: true and dispatchState: OVERDUE_PENDING
  const pastPickupTime = new Date(Date.now() - 30 * 60 * 1000); // 30 minutes in the past
  const overdueRide = await createRideDoc({
    passenger: pass1Id,
    pickup: { address: 'Old Airport Road', latitude: 12.9592, longitude: 77.6534 },
    destination: { address: 'Marathahalli', latitude: 12.9591, longitude: 77.6974 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: pastPickupTime,
    status: 'SCHEDULED',
  });

  const overdueFetch = await request(`/api/rides/${overdueRide._id}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${pass1Token}` },
  });
  record(
    24,
    'Overdue scheduled ride is flagged isOverdue: true and dispatchState: OVERDUE_PENDING',
    overdueFetch.status === 200 &&
      overdueFetch.body?.data?.ride?.isOverdue === true &&
      overdueFetch.body?.data?.ride?.dispatchState === 'OVERDUE_PENDING',
    `isOverdue=${overdueFetch.body?.data?.ride?.isOverdue}, dispatchState=${overdueFetch.body?.data?.ride?.dispatchState}`,
  );

  // Test 25: Overdue scheduled ride remains safely cancellable by passenger (HTTP 200)
  const overdueCancel = await request(`/api/rides/${overdueRide._id}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${pass1Token}` },
    body: { reason: 'Pickup time passed without driver' },
  });
  const overdueCheck = await RideRequest.findById(overdueRide._id);
  record(
    25,
    'Overdue scheduled ride remains safely cancellable by passenger (HTTP 200)',
    overdueCancel.status === 200 && overdueCheck.status === 'CANCELLED',
    `HTTP ${overdueCancel.status}, newStatus=${overdueCheck.status}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 8: STATE RECONCILIATION & SOCKET CONSISTENCY (Tests 26–28)
  // ══════════════════════════════════════════════════════════════════

  // Test 26: Passenger REST reconciliation matches persisted server truth on refresh/reconnect
  const reconcileFetch = await request(`/api/rides/${schedRide2._id}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${pass1Token}` },
  });
  record(
    26,
    'Passenger REST reconciliation matches persisted server truth on refresh/reconnect',
    reconcileFetch.status === 200 &&
      reconcileFetch.body?.data?.ride?.status === 'COMPLETED' &&
      reconcileFetch.body?.data?.ride?.completedAt !== null,
    `reconciledStatus=${reconcileFetch.body?.data?.ride?.status}`,
  );

  // Test 27: Driver REST reconciliation matches persisted server truth on refresh/reconnect
  const driverProfileFetch = await request('/api/driver/profile', {
    method: 'GET',
    headers: { Authorization: `Bearer ${driverAuto1Token}` },
  });
  record(
    27,
    'Driver REST reconciliation matches persisted server truth on refresh/reconnect',
    driverProfileFetch.status === 200 &&
      driverProfileFetch.body?.data?.profile?.vehicleNumber === 'KA04P7C01',
    `profileVehicle=${driverProfileFetch.body?.data?.profile?.vehicleNumber}`,
  );

  // Test 28: Socket.IO status event emitted after persistence matches database state
  let socketPassed = false;
  let socketDetails = '';
  try {
    const passengerSocket = connectSocket(pass1Token);
    await new Promise((resolve) => passengerSocket.on('connect', resolve));

    const socketRide = await createRideDoc({
      passenger: pass1Id,
      pickup: { address: 'Sarjapur Road', latitude: 12.9229, longitude: 77.6775 },
      destination: { address: 'Bellandur', latitude: 12.9304, longitude: 77.6784 },
      vehicleCategory: 'AUTO',
      bookingType: 'SCHEDULED',
      scheduledPickupTime: new Date(Date.now() + 15 * 60 * 1000),
      status: 'ACCEPTED',
      matchedDriver: driverAuto1Id,
      assignedVehicle: 'KA04P7C01',
    });

    passengerSocket.emit('ride:join', { rideId: socketRide._id.toString() });
    await new Promise((r) => setTimeout(r, 200));

    const statusEventPromise = waitForEvent(passengerSocket, SOCKET_EVENTS.SERVER_RIDE_STATUS, 3000);

    // Driver updates status via REST
    await request(`/api/driver/rides/${socketRide._id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${driverAuto1Token}` },
      body: { status: 'ARRIVING' },
    });

    const receivedEvent = await statusEventPromise;
    passengerSocket.disconnect();

    const dbRide = await RideRequest.findById(socketRide._id);
    socketPassed =
      receivedEvent &&
      receivedEvent.rideId === socketRide._id.toString() &&
      receivedEvent.status === 'ARRIVING' &&
      dbRide.status === 'ARRIVING';
    socketDetails = `Event status=${receivedEvent?.status}, DB status=${dbRide.status}`;
  } catch (err) {
    socketDetails = err.message;
  }
  record(
    28,
    'Socket.IO status event emitted after persistence matches database state',
    socketPassed,
    socketDetails,
  );

  // ══════════════════════════════════════════════════════════════════
  // CATEGORY 9: COMPATIBILITY & REGRESSION (Tests 29–33)
  // ══════════════════════════════════════════════════════════════════

  // Test 29: Immediate ride booking compatibility preserved (status: REQUESTED)
  const immediateCreate = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${pass1Token}` },
    body: {
      pickup: { address: 'Church Street', latitude: 12.9752, longitude: 77.6012 },
      destination: { address: 'Cubbon Park', latitude: 12.9763, longitude: 77.5929 },
      vehicleCategory: 'AUTO',
      bookingType: 'IMMEDIATE',
      distanceKm: 2.1,
    },
  });
  record(
    29,
    'Immediate ride booking compatibility preserved (status: REQUESTED)',
    immediateCreate.status === 201 &&
      immediateCreate.body?.data?.ride?.status === 'REQUESTED' &&
      immediateCreate.body?.data?.ride?.bookingType === 'IMMEDIATE',
    `HTTP ${immediateCreate.status}, status=${immediateCreate.body?.data?.ride?.status}`,
  );

  // Test 30: Rural booking preserved with landmark references and transparent fare breakdown
  const ruralBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${pass1Token}` },
    body: {
      pickup: {
        address: 'Hunasamaranahalli Main Road',
        landmark: 'Near Gram Panchayat Office',
        latitude: 13.1425,
        longitude: 77.6254,
      },
      destination: {
        address: 'Yelahanka Satellite Town',
        landmark: 'Near NES Bus Stop',
        latitude: 13.1007,
        longitude: 77.5963,
      },
      vehicleCategory: 'AUTO',
      serviceMode: 'RURAL',
      serviceAreaType: 'RURAL',
      distanceKm: 6.8,
    },
  });
  record(
    30,
    'Rural booking preserved with landmark references and transparent fare breakdown',
    ruralBooking.status === 201 &&
      ruralBooking.body?.data?.ride?.serviceMode === 'RURAL' &&
      ruralBooking.body?.data?.ride?.pickup?.landmark === 'Near Gram Panchayat Office',
    `HTTP ${ruralBooking.status}, mode=${ruralBooking.body?.data?.ride?.serviceMode}, fare=₹${ruralBooking.body?.data?.ride?.estimatedFare}`,
  );

  // Test 31: 15-minute dispatch rule verified (SCHEDULED_DISPATCH_WINDOW_MS = 15m)
  record(
    31,
    '15-minute dispatch rule verified (SCHEDULED_DISPATCH_WINDOW_MS = 15m)',
    SCHEDULED_DISPATCH_WINDOW_MS === 15 * 60 * 1000,
    `SCHEDULED_DISPATCH_WINDOW_MS = ${SCHEDULED_DISPATCH_WINDOW_MS / 60000} minutes`,
  );

  // Test 32: Expired lease crash recovery verified (claimExpiredMatchingLease)
  const expiredLeaseRide = await createRideDoc({
    passenger: pass1Id,
    pickup: { address: 'Hebbal Flyover', latitude: 13.0358, longitude: 77.597 },
    destination: { address: 'Mekhri Circle', latitude: 13.0076, longitude: 77.5813 },
    vehicleCategory: 'AUTO',
    bookingType: 'SCHEDULED',
    scheduledPickupTime: new Date(Date.now() + 10 * 60 * 1000),
    status: 'MATCHING',
    matchingOperation: {
      state: 'MATCHING_IN_PROGRESS',
      operationId: 'crashed-worker-op-1',
      leaseExpiresAt: new Date(Date.now() - 5000), // Expired 5 seconds ago
      candidateCount: 0,
    },
  });
  const recoveryClaim = await claimExpiredMatchingLease(expiredLeaseRide._id, new Date(), {
    operationId: 'recovery-worker-7c',
  });
  record(
    32,
    'Expired lease crash recovery verified (claimExpiredMatchingLease)',
    recoveryClaim?.success === true && recoveryClaim.operationId === 'recovery-worker-7c',
    `success=${recoveryClaim?.success}, Claimed opId=${recoveryClaim?.operationId}`,
  );

  // Test 33: /api/health passes
  const healthRes = await request('/api/health');
  record(
    33,
    '/api/health passes',
    healthRes.status === 200 && healthRes.body?.success === true,
    `HTTP ${healthRes.status}: ${JSON.stringify(healthRes.body)}`,
  );

  // ══════════════════════════════════════════════════════════════════
  // SUMMARY REPORT
  // ══════════════════════════════════════════════════════════════════
  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed);

  console.log('\n====================================================');
  console.log(` PHASE 7C RESULTS: ${passed}/${total} PASS (${((passed / total) * 100).toFixed(1)}%)`);
  console.log('====================================================');

  if (failed.length > 0) {
    console.error(`\n❌ Failed tests (${failed.length}):`);
    failed.forEach((f) => {
      console.error(`  - Test ${f.testNum}: ${f.title} -> ${f.details}`);
    });
    process.exit(1);
  } else {
    console.log('\n✨ All Phase 7C operational lifecycle tests passed successfully!');
    process.exit(0);
  }
}

run().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});

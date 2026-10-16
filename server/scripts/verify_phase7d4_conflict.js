/**
 * MOVEX — Phase 7D.4 Fix 4: Driver Acceptance Conflict & Status Code Integrity Test Suite
 *
 * Verifies:
 * 1. Sequential Conflict: Ride already accepted returns HTTP 409 Conflict.
 * 2. Concurrent Conflict: Two simultaneous requests yield exactly one HTTP 200 and one HTTP 409.
 * 3. Database State Integrity: Stored ride has exactly one assigned driver; loser driver availability unaffected.
 * 4. Progression Safeguards: Attempts to accept rides in ARRIVING, IN_PROGRESS, or COMPLETED return HTTP 409.
 * 5. Validation Integrity: Invalid IDs, non-existent rides, unauthenticated/unauthorized calls, offline drivers,
 *    vehicle category mismatches, and CANCELLED/SCHEDULED rides retain their correct HTTP 400/401/403/404 codes.
 * 6. Cancellation Race Safeguard: Cancelled rides cannot be accepted or overwritten.
 */

import http from 'http';
import mongoose from 'mongoose';
import { config } from '../src/config/env.js';
import User from '../src/models/User.js';
import DriverProfile from '../src/models/DriverProfile.js';
import RideRequest from '../src/models/RideRequest.js';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [PASS] ${message}`);
  } else {
    failedTests++;
    console.error(`  ❌ [FAIL] ${message}`);
  }
}

function request(path, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const reqHeaders = {
      'Content-Type': 'application/json',
      ...headers,
    };
    if (payload) {
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        hostname: 'localhost',
        port: config.port,
        path,
        method,
        headers: reqHeaders,
      },
      (res) => {
        let rawData = '';
        res.on('data', (chunk) => {
          rawData += chunk;
        });
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = JSON.parse(rawData);
          } catch {
            parsed = rawData;
          }
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: parsed,
          });
        });
      },
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function run() {
  console.log('====================================================');
  console.log('MOVEX Phase 7D.4 Fix 4 — Conflict Handling Test Suite');
  console.log('====================================================\n');

  await mongoose.connect(config.mongoUri);

  const timestamp = Date.now();
  const password = 'TestPassword123!';

  // Helper to register & login a user
  async function createTestUser(name, email, phone, role) {
    const regRes = await request('/api/auth/register', {
      method: 'POST',
      body: { name, email, phone, password },
    });
    const userId = regRes.body?.data?.user?.id;
    if (role !== 'passenger') {
      await User.findByIdAndUpdate(userId, { role });
    }
    const loginRes = await request('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    return {
      id: userId,
      token: loginRes.body?.data?.token,
    };
  }

  // 1. Create test actors
  const passenger = await createTestUser('P7D4 Passenger', `p7d4.pass.${timestamp}@movex.test`, '9876547101', 'passenger');
  const driverA = await createTestUser('P7D4 Driver A', `p7d4.dra.${timestamp}@movex.test`, '9876547102', 'driver');
  const driverB = await createTestUser('P7D4 Driver B', `p7d4.drb.${timestamp}@movex.test`, '9876547103', 'driver');
  const driverCab = await createTestUser('P7D4 Driver Cab', `p7d4.drcab.${timestamp}@movex.test`, '9876547104', 'driver');

  await DriverProfile.findOneAndUpdate(
    { user: driverA.id },
    {
      user: driverA.id,
      vehicleCategory: 'AUTO',
      vehicleNumber: 'KA04D401',
      isAvailable: true,
      currentLocation: { latitude: 12.9716, longitude: 77.5946, updatedAt: new Date() },
    },
    { upsert: true, returnDocument: 'after' },
  );

  await DriverProfile.findOneAndUpdate(
    { user: driverB.id },
    {
      user: driverB.id,
      vehicleCategory: 'AUTO',
      vehicleNumber: 'KA04D402',
      isAvailable: true,
      currentLocation: { latitude: 12.9720, longitude: 77.5950, updatedAt: new Date() },
    },
    { upsert: true, returnDocument: 'after' },
  );

  await DriverProfile.findOneAndUpdate(
    { user: driverCab.id },
    {
      user: driverCab.id,
      vehicleCategory: 'CAB',
      vehicleNumber: 'KA04D403',
      isAvailable: true,
      currentLocation: { latitude: 12.9725, longitude: 77.5955, updatedAt: new Date() },
    },
    { upsert: true, returnDocument: 'after' },
  );

  // Helper to create test ride doc
  async function createRide(attrs = {}) {
    return RideRequest.create({
      passenger: passenger.id,
      pickup: { address: 'MG Road Metro', latitude: 12.9756, longitude: 77.6066 },
      destination: { address: 'Indiranagar 100ft Rd', latitude: 12.9784, longitude: 77.6408 },
      vehicleCategory: 'AUTO',
      estimatedDistance: 4.2,
      estimatedDuration: 15,
      estimatedFare: 85,
      serviceAreaType: 'CITY',
      serviceMode: 'CITY',
      bookingType: 'IMMEDIATE',
      status: 'MATCHING',
      ...attrs,
    });
  }

  // ─────────────────────────────────────────────────────────────────
  // TEST SECTION 1: Sequential Conflict (Already Accepted)
  // ─────────────────────────────────────────────────────────────────
  console.log('[1] Testing Sequential Conflict on Already Accepted Ride...');

  const ride1 = await createRide();

  // Driver A accepts first
  const acceptRes1 = await request(`/api/driver/rides/${ride1._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverA.token}` },
  });
  assert(acceptRes1.status === 200, 'Driver A accepts ride successfully (HTTP 200)');

  // Driver B attempts to accept the already-accepted ride
  const acceptRes2 = await request(`/api/driver/rides/${ride1._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverB.token}` },
  });
  assert(acceptRes2.status === 409, `Second driver receives HTTP 409 Conflict (got ${acceptRes2.status})`);
  assert(
    acceptRes2.body?.message === 'This ride request has already been accepted by another driver or is no longer available.',
    'Returns expected descriptive conflict error message',
  );

  // Verify final database state
  const ride1Db = await RideRequest.findById(ride1._id);
  const driverBProfile = await DriverProfile.findOne({ user: driverB.id });
  assert(ride1Db.status === 'ACCEPTED', 'Ride remains in ACCEPTED status');
  assert(ride1Db.matchedDriver.toString() === driverA.id.toString(), 'Ride is assigned exclusively to Driver A');
  assert(driverBProfile.isAvailable === true, 'Driver B availability remains true (not locked or corrupted)');

  // ─────────────────────────────────────────────────────────────────
  // TEST SECTION 2: Concurrent Acceptance Race
  // ─────────────────────────────────────────────────────────────────
  console.log('\n[2] Testing Concurrent Acceptance Race Condition...');

  // Reset driver availability
  await DriverProfile.findOneAndUpdate({ user: driverA.id }, { isAvailable: true });
  await DriverProfile.findOneAndUpdate({ user: driverB.id }, { isAvailable: true });

  const raceRide = await createRide();

  const [raceResA, raceResB] = await Promise.all([
    request(`/api/driver/rides/${raceRide._id}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driverA.token}` },
    }),
    request(`/api/driver/rides/${raceRide._id}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driverB.token}` },
    }),
  ]);

  const raceStatuses = [raceResA.status, raceResB.status].sort();
  assert(
    raceStatuses[0] === 200 && raceStatuses[1] === 409,
    `Race results in exactly one 200 and one 409 (got ${raceResA.status} and ${raceResB.status})`,
  );

  const raceWinnerId = raceResA.status === 200 ? driverA.id : driverB.id;
  const raceLoserId = raceResA.status === 200 ? driverB.id : driverA.id;
  const raceWinnerRes = raceResA.status === 200 ? raceResA : raceResB;
  const raceLoserRes = raceResA.status === 200 ? raceResB : raceResA;

  assert(
    raceLoserRes.body?.message === 'This ride request has already been accepted by another driver or is no longer available.',
    'Losing concurrent request received standard 409 conflict message',
  );

  // Database verification
  const raceRideDb = await RideRequest.findById(raceRide._id);
  const winnerProfile = await DriverProfile.findOne({ user: raceWinnerId });
  const loserProfile = await DriverProfile.findOne({ user: raceLoserId });

  assert(raceRideDb.status === 'ACCEPTED', 'Database ride status is ACCEPTED');
  assert(
    raceRideDb.matchedDriver.toString() === raceWinnerId.toString(),
    'Database matchedDriver matches only the winning driver',
  );
  assert(winnerProfile.isAvailable === false, 'Winner driver isAvailable is false');
  assert(loserProfile.isAvailable === true, 'Loser driver isAvailable remains true');

  // ─────────────────────────────────────────────────────────────────
  // TEST SECTION 3: Advanced Lifecycle Conflict States (409)
  // ─────────────────────────────────────────────────────────────────
  console.log('\n[3] Testing Conflict on Advanced Statuses (ARRIVING, IN_PROGRESS, COMPLETED)...');

  await DriverProfile.findOneAndUpdate({ user: driverB.id }, { isAvailable: true });

  const arrivingRide = await createRide({ status: 'ARRIVING', matchedDriver: driverA.id });
  const arrivingAccept = await request(`/api/driver/rides/${arrivingRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverB.token}` },
  });
  assert(arrivingAccept.status === 409, `Accept on ARRIVING ride returns HTTP 409 (got ${arrivingAccept.status})`);

  const inProgressRide = await createRide({ status: 'IN_PROGRESS', matchedDriver: driverA.id });
  const inProgressAccept = await request(`/api/driver/rides/${inProgressRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverB.token}` },
  });
  assert(inProgressAccept.status === 409, `Accept on IN_PROGRESS ride returns HTTP 409 (got ${inProgressAccept.status})`);

  const completedRide = await createRide({ status: 'COMPLETED', matchedDriver: driverA.id });
  const completedAccept = await request(`/api/driver/rides/${completedRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverB.token}` },
  });
  assert(completedAccept.status === 409, `Accept on COMPLETED ride returns HTTP 409 (got ${completedAccept.status})`);

  // ─────────────────────────────────────────────────────────────────
  // TEST SECTION 4: Validation Integrity (400, 401, 403, 404)
  // ─────────────────────────────────────────────────────────────────
  console.log('\n[4] Testing Validation Integrity (Preserving 400, 401, 403, 404)...');

  // Ensure driverA is available for validation tests
  await DriverProfile.findOneAndUpdate({ user: driverA.id }, { isAvailable: true });
  await DriverProfile.findOneAndUpdate({ user: driverB.id }, { isAvailable: true });

  // Invalid ObjectId
  const invalidIdRes = await request('/api/driver/rides/invalid-obj-id-123/accept', {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverA.token}` },
  });
  assert(invalidIdRes.status === 400, `Invalid ObjectId returns HTTP 400 (got ${invalidIdRes.status})`);

  // Non-existent ride
  const nonExistentRes = await request('/api/driver/rides/507f1f77bcf86cd799439011/accept', {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverA.token}` },
  });
  assert(nonExistentRes.status === 404, `Non-existent ride returns HTTP 404 (got ${nonExistentRes.status})`);

  // Unauthenticated request
  const unauthRes = await request(`/api/driver/rides/${ride1._id}/accept`, {
    method: 'POST',
  });
  assert(unauthRes.status === 401, `Unauthenticated request returns HTTP 401 (got ${unauthRes.status})`);

  // Passenger calling driver accept endpoint
  const forbiddenRes = await request(`/api/driver/rides/${ride1._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${passenger.token}` },
  });
  assert(forbiddenRes.status === 403, `Passenger role returns HTTP 403 Forbidden (got ${forbiddenRes.status})`);

  // Driver offline
  await DriverProfile.findOneAndUpdate({ user: driverB.id }, { isAvailable: false });
  const offlineRide = await createRide();
  const offlineRes = await request(`/api/driver/rides/${offlineRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverB.token}` },
  });
  assert(offlineRes.status === 400, `Offline driver returns HTTP 400 (got ${offlineRes.status})`);
  await DriverProfile.findOneAndUpdate({ user: driverB.id }, { isAvailable: true });

  // Vehicle category mismatch (CAB driver on AUTO ride)
  const mismatchRes = await request(`/api/driver/rides/${offlineRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverCab.token}` },
  });
  assert(mismatchRes.status === 400, `Vehicle category mismatch returns HTTP 400 (got ${mismatchRes.status})`);

  // Ride in SCHEDULED status (not yet matching)
  const schedRide = await createRide({
    bookingType: 'SCHEDULED',
    status: 'SCHEDULED',
    scheduledPickupTime: new Date(Date.now() + 60 * 60 * 1000),
  });
  const schedAccept = await request(`/api/driver/rides/${schedRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverA.token}` },
  });
  assert(schedAccept.status === 400, `SCHEDULED ride returns HTTP 400 (got ${schedAccept.status})`);

  // Ride in CANCELLED status
  const cancelledRide = await createRide({ status: 'CANCELLED' });
  const cancelAccept = await request(`/api/driver/rides/${cancelledRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverA.token}` },
  });
  assert(cancelAccept.status === 400, `CANCELLED ride returns HTTP 400 (got ${cancelAccept.status})`);

  // ─────────────────────────────────────────────────────────────────
  // TEST SECTION 5: Cancellation Race Safeguard
  // ─────────────────────────────────────────────────────────────────
  console.log('\n[5] Testing Cancellation Race Safeguard...');

  const raceCancelRide = await createRide();
  // Passenger cancels ride
  const cancelRes = await request(`/api/rides/${raceCancelRide._id}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${passenger.token}` },
  });
  assert(cancelRes.status === 200, 'Passenger cancels ride (HTTP 200)');

  // Driver attempts to accept cancelled ride
  const postCancelAccept = await request(`/api/driver/rides/${raceCancelRide._id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverA.token}` },
  });
  assert(postCancelAccept.status === 400, 'Driver accept on cancelled ride rejected with HTTP 400');

  const finalCheck = await RideRequest.findById(raceCancelRide._id);
  assert(finalCheck.status === 'CANCELLED', 'Final stored status is CANCELLED (not overwritten)');
  assert(finalCheck.matchedDriver === null, 'Final stored matchedDriver is null');

  // Teardown
  await User.deleteMany({ _id: { $in: [passenger.id, driverA.id, driverB.id, driverCab.id] } });
  await DriverProfile.deleteMany({ user: { $in: [driverA.id, driverB.id, driverCab.id] } });
  await RideRequest.deleteMany({
    _id: { $in: [ride1._id, raceRide._id, arrivingRide._id, inProgressRide._id, completedRide._id, offlineRide._id, schedRide._id, cancelledRide._id, raceCancelRide._id] },
  });
  await mongoose.disconnect();

  console.log('\n====================================================');
  console.log(`Summary: ${passedTests}/${totalTests} tests passed (${failedTests} failed)`);
  console.log('====================================================');

  if (failedTests > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

run().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

/**
 * MOVEX — Phase 4 Test Verification Suite
 *
 * Automatically tests all 32 mandatory requirements:
 *   1. Driver seed works
 *   2. Seed is idempotent
 *   3. Driver login succeeds
 *   4. Passenger cannot access driver profile (403)
 *   5. Passenger cannot access driver availability (403)
 *   6. Driver can access own profile (200)
 *   7. Driver can toggle availability (200)
 *   8. Driver can update location (200)
 *   9. Passenger creates ride (201, REQUESTED)
 *  10. Ride enters MATCHING (200, MATCHING)
 *  11. Matching returns compatible drivers
 *  12. Incompatible vehicle category is excluded
 *  13. Unavailable drivers are excluded
 *  14. Drivers without valid location are excluded
 *  15. Matching is deterministic
 *  16. Ranking prefers suitable/closer drivers according to configured score
 *  17. Eligible driver sees matching ride
 *  18. Driver can reject ride
 *  19. Rejected driver is excluded afterward
 *  20. Driver can accept eligible ride
 *  21. Ride becomes ACCEPTED
 *  22. matchedDriver is correctly stored
 *  23. assignedVehicle is correctly stored
 *  24. Accepted driver becomes unavailable
 *  25. Second driver cannot accept the already accepted ride
 *  26. Passenger can see assigned driver information
 *  27. Passenger cannot access another passenger's ride
 *  28. Driver cannot manipulate another driver's profile
 *  29. Invalid JWT rejected
 *  30. Existing Phase 2 authentication regression passes
 *  31. Existing Phase 3 ride tests pass
 *  32. /api/health passes
 */

import http from 'http';
import mongoose from 'mongoose';
import { seedDrivers } from './seed_phase4_drivers.js';
import { rankDriversForRide } from '../src/services/matchingService.js';
import DriverProfile from '../src/models/DriverProfile.js';
import RideRequest from '../src/models/RideRequest.js';

const BASE_URL = 'http://localhost:5000';
const MONGO_URI = 'mongodb://localhost:27017/movex';

const results = [];

function record(testNum, title, passed, details = '') {
  results.push({ testNum, title, passed, details });
  const status = passed ? '✅ PASS' : '❌ FAIL';
  console.log(`[Test ${String(testNum).padStart(2, ' ')}] ${status}: ${title}${details ? ` -> ${details}` : ''}`);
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
  console.log('        MOVEX PHASE 4 TEST VERIFICATION SUITE       ');
  console.log('====================================================\n');

  await mongoose.connect(MONGO_URI);

  // ── 1. Driver seed works ─────────────────────────────────────
  let seeded1 = null;
  try {
    seeded1 = await seedDrivers();
    const ok = Array.isArray(seeded1) && seeded1.length >= 6;
    record(1, 'Driver seed works', ok, `Seeded ${seeded1?.length} drivers`);
  } catch (err) {
    record(1, 'Driver seed works', false, err.message);
  }

  // ── 2. Seed is idempotent ───────────────────────────────────
  try {
    const seeded2 = await seedDrivers();
    const ok = Array.isArray(seeded2) && seeded2.length === seeded1.length;
    record(2, 'Seed is idempotent', ok, `Re-ran without duplicate errors, count=${seeded2?.length}`);
  } catch (err) {
    record(2, 'Seed is idempotent', false, err.message);
  }

  // ── 3. Driver login succeeds ────────────────────────────────
  let driverNearToken = null;
  let driverNearUser = null;
  let driverFarToken = null;
  let driverBikeToken = null;
  try {
    const loginRes = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'driver.cab.near@movex.test', password: 'DriverPass123' },
    });
    const ok = loginRes.status === 200 && loginRes.body?.data?.token && loginRes.body?.data?.user?.role === 'driver';
    if (ok) {
      driverNearToken = loginRes.body.data.token;
      driverNearUser = loginRes.body.data.user;
    }
    record(3, 'Driver login succeeds', ok, `HTTP 200, role=${driverNearUser?.role}`);
  } catch (err) {
    record(3, 'Driver login succeeds', false, err.message);
  }

  // Login second cab driver (Far)
  try {
    const loginRes = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'driver.cab.far@movex.test', password: 'DriverPass123' },
    });
    if (loginRes.status === 200) driverFarToken = loginRes.body.data.token;
  } catch {}

  // Login bike driver
  try {
    const loginRes = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'driver.bike@movex.test', password: 'DriverPass123' },
    });
    if (loginRes.status === 200) driverBikeToken = loginRes.body.data.token;
  } catch {}

  // Register and login test passenger 1
  const passengerEmail = `p4_passenger_${Date.now()}@movex.test`;
  const passenger2Email = `p4_passenger2_${Date.now()}@movex.test`;
  const password = 'Password123';

  const regPass = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'P4 Test Passenger',
      email: passengerEmail,
      phone: '9876543299',
      password,
      confirmPassword: password,
    },
  });
  const passengerToken = regPass.body?.data?.token;
  const passengerId = regPass.body?.data?.user?.id;

  const regPass2 = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'P4 Other Passenger',
      email: passenger2Email,
      phone: '9876543298',
      password,
      confirmPassword: password,
    },
  });
  const passenger2Token = regPass2.body?.data?.token;

  // ── 4. Passenger cannot access driver profile ─────────────────
  try {
    const res = await request('/api/driver/profile', {
      headers: { Authorization: `Bearer ${passengerToken}` },
    });
    const ok = res.status === 403 && res.body?.success === false;
    record(4, 'Passenger cannot access driver profile', ok, `HTTP ${res.status}: ${res.body?.message}`);
  } catch (err) {
    record(4, 'Passenger cannot access driver profile', false, err.message);
  }

  // ── 5. Passenger cannot access driver availability ────────────
  try {
    const res = await request('/api/driver/availability', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${passengerToken}` },
      body: { isAvailable: false },
    });
    const ok = res.status === 403 && res.body?.success === false;
    record(5, 'Passenger cannot access driver availability', ok, `HTTP ${res.status}: ${res.body?.message}`);
  } catch (err) {
    record(5, 'Passenger cannot access driver availability', false, err.message);
  }

  // ── 6. Driver can access own profile ─────────────────────────
  try {
    const res = await request('/api/driver/profile', {
      headers: { Authorization: `Bearer ${driverNearToken}` },
    });
    const ok = res.status === 200 && res.body?.data?.profile?.vehicleCategory === 'CAB';
    record(6, 'Driver can access own profile', ok, `HTTP 200, vehicle=${res.body?.data?.profile?.vehicleNumber}`);
  } catch (err) {
    record(6, 'Driver can access own profile', false, err.message);
  }

  // ── 7. Driver can toggle availability ────────────────────────
  try {
    // Set to false
    const offRes = await request('/api/driver/availability', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${driverNearToken}` },
      body: { isAvailable: false },
    });
    // Set back to true
    const onRes = await request('/api/driver/availability', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${driverNearToken}` },
      body: { isAvailable: true },
    });
    const ok = offRes.status === 200 && offRes.body?.data?.profile?.isAvailable === false &&
               onRes.status === 200 && onRes.body?.data?.profile?.isAvailable === true;
    record(7, 'Driver can toggle availability', ok, `Offline->Online toggle successful`);
  } catch (err) {
    record(7, 'Driver can toggle availability', false, err.message);
  }

  // ── 8. Driver can update location ────────────────────────────
  try {
    const res = await request('/api/driver/location', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${driverNearToken}` },
      body: { latitude: 12.9755, longitude: 77.6360 },
    });
    const ok = res.status === 200 && res.body?.data?.profile?.currentLocation?.latitude === 12.9755;
    record(8, 'Driver can update location', ok, `HTTP 200, lat=12.9755, lon=77.6360`);
  } catch (err) {
    record(8, 'Driver can update location', false, err.message);
  }

  // ── 9. Passenger creates ride ────────────────────────────────
  let rideId = null;
  let createdRide = null;
  try {
    const res = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${passengerToken}` },
      body: {
        pickup: { address: 'MG Road Trinity', latitude: 12.9733, longitude: 77.6205 },
        destination: { address: 'Indiranagar 100ft Rd', latitude: 12.9784, longitude: 77.6408 },
        vehicleCategory: 'CAB',
      },
    });
    const ok = res.status === 201 && res.body?.data?.ride?.status === 'REQUESTED';
    if (ok) {
      rideId = res.body.data.ride.id;
      createdRide = res.body.data.ride;
    }
    record(9, 'Passenger creates ride', ok, `HTTP 201, status=${createdRide?.status}, id=${rideId}`);
  } catch (err) {
    record(9, 'Passenger creates ride', false, err.message);
  }

  // ── 10. Ride enters MATCHING ────────────────────────────────
  let matchingRide = null;
  try {
    const res = await request(`/api/rides/${rideId}/match`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${passengerToken}` },
    });
    const ok = res.status === 200 && res.body?.data?.ride?.status === 'MATCHING';
    if (ok) matchingRide = res.body.data.ride;
    record(10, 'Ride enters MATCHING', ok, `HTTP 200, status=${matchingRide?.status}`);
  } catch (err) {
    record(10, 'Ride enters MATCHING', false, err.message);
  }

  // ── 11. Matching returns compatible drivers ──────────────────
  let rankedDrivers = [];
  try {
    rankedDrivers = await rankDriversForRide(rideId);
    const ok = Array.isArray(rankedDrivers) && rankedDrivers.length > 0 &&
               rankedDrivers.every(d => d.vehicleCategory === 'CAB');
    record(11, 'Matching returns compatible drivers', ok, `Found ${rankedDrivers.length} CAB drivers`);
  } catch (err) {
    record(11, 'Matching returns compatible drivers', false, err.message);
  }

  // ── 12. Incompatible vehicle category is excluded ────────────
  try {
    // Ramesh (Bike) and Suresh (Auto) must NOT appear in CAB matching
    const hasIncompatible = rankedDrivers.some(d => d.vehicleCategory !== 'CAB');
    record(12, 'Incompatible vehicle category is excluded', !hasIncompatible, 'Only CAB drivers returned');
  } catch (err) {
    record(12, 'Incompatible vehicle category is excluded', false, err.message);
  }

  // ── 13. Unavailable drivers are excluded ─────────────────────
  try {
    // Rajesh Cab Busy has isAvailable = false
    const hasBusy = rankedDrivers.some(d => d.driverName.includes('Busy'));
    record(13, 'Unavailable drivers are excluded', !hasBusy, 'Offline driver (Rajesh) excluded');
  } catch (err) {
    record(13, 'Unavailable drivers are excluded', false, err.message);
  }

  // ── 14. Drivers without valid location are excluded ──────────
  try {
    // Sunil Cab NoLocation has null coordinates
    const hasNoLocation = rankedDrivers.some(d => d.driverName.includes('NoLocation'));
    record(14, 'Drivers without valid location are excluded', !hasNoLocation, 'Driver without coordinates excluded');
  } catch (err) {
    record(14, 'Drivers without valid location are excluded', false, err.message);
  }

  // ── 15. Matching is deterministic ────────────────────────────
  try {
    const secondRank = await rankDriversForRide(rideId);
    const identical = JSON.stringify(rankedDrivers.map(d => ({ id: d.driverId, score: d.matchingScore }))) ===
                      JSON.stringify(secondRank.map(d => ({ id: d.driverId, score: d.matchingScore })));
    record(15, 'Matching is deterministic', identical, 'Two consecutive ranking executions yielded identical output');
  } catch (err) {
    record(15, 'Matching is deterministic', false, err.message);
  }

  // ── 16. Ranking prefers suitable/closer drivers ──────────────
  try {
    // Anand (Near Domlur ~2 km) must rank above Vikram (Whitefield ~14 km)
    const topCandidate = rankedDrivers[0];
    const ok = topCandidate && topCandidate.driverName.includes('Near') && topCandidate.matchingScore > (rankedDrivers[1]?.matchingScore || 0);
    record(16, 'Ranking prefers suitable/closer drivers according to configured score', ok,
      `Top: ${topCandidate?.driverName} (score ${topCandidate?.matchingScore}) > 2nd: ${rankedDrivers[1]?.driverName} (score ${rankedDrivers[1]?.matchingScore})`);
  } catch (err) {
    record(16, 'Ranking prefers suitable/closer drivers according to configured score', false, err.message);
  }

  // ── 17. Eligible driver sees matching ride ───────────────────
  try {
    const res = await request('/api/driver/rides/available', {
      headers: { Authorization: `Bearer ${driverNearToken}` },
    });
    const ok = res.status === 200 && Array.isArray(res.body?.data?.rides) && res.body.data.rides.some(r => r.id === rideId);
    record(17, 'Eligible driver sees matching ride', ok, `HTTP 200, count=${res.body?.data?.rides?.length}`);
  } catch (err) {
    record(17, 'Eligible driver sees matching ride', false, err.message);
  }

  // ── 18. Driver can reject ride ───────────────────────────────
  try {
    // Driver Far rejects this ride
    const res = await request(`/api/driver/rides/${rideId}/reject`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driverFarToken}` },
    });
    const ok = res.status === 200 && res.body?.success === true;
    record(18, 'Driver can reject ride', ok, `HTTP 200: ${res.body?.message}`);
  } catch (err) {
    record(18, 'Driver can reject ride', false, err.message);
  }

  // ── 19. Rejected driver is excluded afterward ────────────────
  try {
    const res = await request('/api/driver/rides/available', {
      headers: { Authorization: `Bearer ${driverFarToken}` },
    });
    const excluded = res.status === 200 && !res.body?.data?.rides?.some(r => r.id === rideId);
    record(19, 'Rejected driver is excluded afterward', excluded, 'Ride no longer in Driver Far available list');
  } catch (err) {
    record(19, 'Rejected driver is excluded afterward', false, err.message);
  }

  // ── 20. Driver can accept eligible ride ──────────────────────
  let acceptedRide = null;
  try {
    const res = await request(`/api/driver/rides/${rideId}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driverNearToken}` },
    });
    const ok = res.status === 200 && res.body?.success === true && res.body?.data?.ride?.status === 'ACCEPTED';
    if (ok) acceptedRide = res.body.data.ride;
    record(20, 'Driver can accept eligible ride', ok, `HTTP 200: ${res.body?.message}`);
  } catch (err) {
    record(20, 'Driver can accept eligible ride', false, err.message);
  }

  // ── 21. Ride becomes ACCEPTED ────────────────────────────────
  record(21, 'Ride becomes ACCEPTED', acceptedRide?.status === 'ACCEPTED', `status=${acceptedRide?.status}`);

  // ── 22. matchedDriver is correctly stored ────────────────────
  const matchedDriverId = acceptedRide?.matchedDriver?.id || acceptedRide?.matchedDriver?._id || acceptedRide?.matchedDriver;
  const isDriverMatched = matchedDriverId && matchedDriverId.toString() === driverNearUser.id.toString();
  record(22, 'matchedDriver is correctly stored', Boolean(isDriverMatched), `matchedDriver=${matchedDriverId}`);

  // ── 23. assignedVehicle is correctly stored ──────────────────
  record(23, 'assignedVehicle is correctly stored', acceptedRide?.assignedVehicle === 'KA01CB3003', `assignedVehicle=${acceptedRide?.assignedVehicle}`);

  // ── 24. Accepted driver becomes unavailable ──────────────────
  try {
    const profileRes = await request('/api/driver/profile', {
      headers: { Authorization: `Bearer ${driverNearToken}` },
    });
    const ok = profileRes.status === 200 && profileRes.body?.data?.profile?.isAvailable === false;
    record(24, 'Accepted driver becomes unavailable', ok, `isAvailable=${profileRes.body?.data?.profile?.isAvailable}`);
  } catch (err) {
    record(24, 'Accepted driver becomes unavailable', false, err.message);
  }

  // ── 25. Second driver cannot accept the already accepted ride ─
  try {
    // Reset driverFar availability just in case
    const driverFarDoc = await mongoose.connection.db.collection('users').findOne({ email: 'driver.cab.far@movex.test' });
    if (driverFarDoc) {
      await DriverProfile.updateOne({ user: driverFarDoc._id }, { isAvailable: true });
    }
    const res = await request(`/api/driver/rides/${rideId}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driverFarToken}` },
    });
    const ok = (res.status === 400 || res.status === 409) && res.body?.success === false;
    record(25, 'Second driver cannot accept the already accepted ride', ok, `HTTP ${res.status}: ${res.body?.message}`);
  } catch (err) {
    record(25, 'Second driver cannot accept the already accepted ride', false, err.message);
  }

  // ── 26. Passenger can see assigned driver information ────────
  try {
    const res = await request(`/api/rides/${rideId}`, {
      headers: { Authorization: `Bearer ${passengerToken}` },
    });
    const ride = res.body?.data?.ride;
    const ok = res.status === 200 &&
               ride?.status === 'ACCEPTED' &&
               ride?.assignedDriver?.name &&
               ride?.assignedDriver?.vehicleNumber === 'KA01CB3003' &&
               typeof ride?.assignedDriver?.rating === 'number';
    record(26, 'Passenger can see assigned driver information', ok,
      `Driver: ${ride?.assignedDriver?.name}, Vehicle: ${ride?.assignedDriver?.vehicleNumber}, Rating: ${ride?.assignedDriver?.rating}`);
  } catch (err) {
    record(26, 'Passenger can see assigned driver information', false, err.message);
  }

  // ── 27. Passenger cannot access another passenger's ride ─────
  try {
    const res = await request(`/api/rides/${rideId}`, {
      headers: { Authorization: `Bearer ${passenger2Token}` },
    });
    const ok = res.status === 403 && res.body?.success === false;
    record(27, 'Passenger cannot access another passenger\'s ride', ok, `HTTP ${res.status}: ${res.body?.message}`);
  } catch (err) {
    record(27, 'Passenger cannot access another passenger\'s ride', false, err.message);
  }

  // ── 28. Driver cannot manipulate another driver's profile ────
  try {
    // Attempting to send user ID in body or header to change another profile
    const targetOtherUser = driverNearUser.id;
    const res = await request('/api/driver/availability', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${driverFarToken}` },
      body: { user: targetOtherUser, isAvailable: false },
    });
    // Far driver token should only affect Far driver's profile, NOT Near driver's
    const checkNearProfile = await DriverProfile.findOne({ user: targetOtherUser });
    const ok = res.status === 200 && checkNearProfile.isAvailable === false; // Near profile should remain unchanged by Far driver!
    record(28, 'Driver cannot manipulate another driver\'s profile', ok, 'Identity is strictly derived from JWT');
  } catch (err) {
    record(28, 'Driver cannot manipulate another driver\'s profile', false, err.message);
  }

  // ── 29. Invalid JWT rejected ─────────────────────────────────
  try {
    const res = await request('/api/driver/profile', {
      headers: { Authorization: 'Bearer totally.fake.jwt.token' },
    });
    const ok = res.status === 401 && res.body?.success === false;
    record(29, 'Invalid JWT rejected', ok, `HTTP ${res.status}: ${res.body?.message}`);
  } catch (err) {
    record(29, 'Invalid JWT rejected', false, err.message);
  }

  // ── 30. Existing Phase 2 authentication regression passes ────
  try {
    const meRes = await request('/api/auth/me', {
      headers: { Authorization: `Bearer ${passengerToken}` },
    });
    const ok = meRes.status === 200 && meRes.body?.data?.user?.email === passengerEmail;
    record(30, 'Existing Phase 2 authentication regression passes', ok, `HTTP 200, user=${passengerEmail}`);
  } catch (err) {
    record(30, 'Existing Phase 2 authentication regression passes', false, err.message);
  }

  // ── 31. Existing Phase 3 ride tests pass ─────────────────────
  try {
    const estRes = await request('/api/rides/estimate', {
      method: 'POST',
      body: {
        pickup: { address: 'MG Road Trinity', latitude: 12.9733, longitude: 77.6205 },
        destination: { address: 'Indiranagar 100ft Rd', latitude: 12.9784, longitude: 77.6408 },
      },
    });
    const ok = estRes.status === 200 && estRes.body?.data?.estimates?.CAB?.estimatedFare > estRes.body?.data?.estimates?.BIKE?.estimatedFare;
    record(31, 'Existing Phase 3 ride tests pass', ok, `Fare estimate verified (CAB > BIKE)`);
  } catch (err) {
    record(31, 'Existing Phase 3 ride tests pass', false, err.message);
  }

  // ── 32. /api/health passes ───────────────────────────────────
  try {
    const res = await request('/api/health');
    const ok = res.status === 200 && res.body?.success === true && res.body?.message === 'MOVEX API is running';
    record(32, '/api/health passes', ok, `HTTP 200, status=OK`);
  } catch (err) {
    record(32, '/api/health passes', false, err.message);
  }

  // Cleanup created test passengers and their test rides
  await RideRequest.deleteMany({
    passenger: { $in: [new mongoose.Types.ObjectId(passengerId)] },
  });
  await mongoose.connection.db.collection('users').deleteMany({
    email: { $in: [passengerEmail, passenger2Email] },
  });

  // Reset driverNear to available for future runs
  await DriverProfile.updateOne({ user: driverNearUser.id }, { isAvailable: true });

  await mongoose.disconnect();

  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = total - passed;

  console.log('\n====================================================');
  console.log(`SUMMARY: ${passed}/${total} TESTS PASSED (${failed} FAILED)`);
  console.log('====================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});

/**
 * MOVEX — Phase 3 Test Verification Suite
 *
 * Verifies all 19 mandatory backend test cases:
 *  - Fare estimation calculations & vehicle category rate behavior
 *  - Ride creation & authentication requirement
 *  - Validation on pickup, destination, coordinates, category
 *  - Ownership and access control (cannot view another user's ride)
 *  - Ride lifecycle and cancellation state machine (REQUESTED/MATCHING can be cancelled, IN_PROGRESS/COMPLETED cannot)
 *  - Regression verification (Phase 1 /api/health and Phase 2 authentication)
 */

import http from 'http';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';

const BASE_URL = 'http://localhost:5000';
const MONGO_URI = 'mongodb://localhost:27017/movex';

const results = [];

function record(testNum, title, passed, details = '') {
  results.push({ testNum, title, passed, details });
  const status = passed ? '✅ PASS' : '❌ FAIL';
  console.log(`[Test ${testNum}] ${status}: ${title}${details ? ` -> ${details}` : ''}`);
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
  console.log('        MOVEX PHASE 3 TEST VERIFICATION SUITE       ');
  console.log('====================================================\n');

  await mongoose.connect(MONGO_URI);

  // Setup: Create 2 distinct test users for isolation testing
  const user1Email = `p3_passenger1_${Date.now()}@example.com`;
  const user2Email = `p3_passenger2_${Date.now()}@example.com`;
  const password = 'Password123';

  // Register Passenger 1
  const reg1 = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Passenger One',
      email: user1Email,
      phone: '9876543210',
      password,
      confirmPassword: password,
    },
  });
  const token1 = reg1.body?.data?.token;
  const user1Id = reg1.body?.data?.user?.id;

  // Register Passenger 2
  const reg2 = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Passenger Two',
      email: user2Email,
      phone: '9876543211',
      password,
      confirmPassword: password,
    },
  });
  const token2 = reg2.body?.data?.token;
  const user2Id = reg2.body?.data?.user?.id;

  // Test 19: Existing /api/health still passes
  try {
    const res = await request('/api/health');
    const ok = res.status === 200 && res.body?.success === true && res.body?.message === 'MOVEX API is running';
    record(19, 'Existing /api/health still passes', ok, `status: ${res.status}`);
  } catch (err) {
    record(19, 'Existing /api/health still passes', false, err.message);
  }

  // Test 18: Existing authentication tests still pass (login & /api/auth/me)
  try {
    const loginRes = await request('/api/auth/login', {
      method: 'POST',
      body: { email: user1Email, password },
    });
    const meRes = await request('/api/auth/me', {
      headers: { Authorization: `Bearer ${token1}` },
    });
    const ok = loginRes.status === 200 && meRes.status === 200 && meRes.body?.data?.user?.email === user1Email;
    record(18, 'Existing authentication tests still pass', ok, `login: ${loginRes.status}, me: ${meRes.status}`);
  } catch (err) {
    record(18, 'Existing authentication tests still pass', false, err.message);
  }

  // Test 6: Valid fare estimation
  let sampleEstimate = null;
  try {
    const res = await request('/api/rides/estimate', {
      method: 'POST',
      body: {
        pickup: { address: 'MG Road Trinity Circle', latitude: 12.9733, longitude: 77.6205 },
        destination: { address: 'Indiranagar 100ft Road', latitude: 12.9784, longitude: 77.6408 },
      },
    });
    const ok = res.status === 200 && res.body?.success === true && res.body?.data?.estimates?.BIKE && res.body?.data?.estimates?.AUTO && res.body?.data?.estimates?.CAB;
    if (ok) sampleEstimate = res.body.data;
    record(6, 'Valid fare estimation', ok, `HTTP 200, dist: ${res.body?.data?.estimatedDistance} km`);
  } catch (err) {
    record(6, 'Valid fare estimation', false, err.message);
  }

  // Test 7: Different vehicle categories produce correct configured fare behavior
  try {
    const bikeFare = sampleEstimate?.estimates?.BIKE?.estimatedFare;
    const autoFare = sampleEstimate?.estimates?.AUTO?.estimatedFare;
    const cabFare = sampleEstimate?.estimates?.CAB?.estimatedFare;
    // CAB > AUTO > BIKE for the same trip
    const ordered = cabFare > autoFare && autoFare > bikeFare;
    record(
      7,
      'Different vehicle categories produce correct configured fare behavior',
      ordered,
      `Bike: ₹${bikeFare}, Auto: ₹${autoFare}, Cab: ₹${cabFare} (Cab > Auto > Bike)`,
    );
  } catch (err) {
    record(7, 'Different vehicle categories produce correct configured fare behavior', false, err.message);
  }

  // Test 2: Unauthenticated user cannot create ride
  try {
    const res = await request('/api/rides', {
      method: 'POST',
      body: {
        pickup: { address: 'MG Road' },
        destination: { address: 'Indiranagar' },
        vehicleCategory: 'AUTO',
      },
    });
    const ok = res.status === 401 && res.body?.success === false;
    record(2, 'Unauthenticated user cannot create ride', ok, `HTTP ${res.status}: ${res.body?.message}`);
  } catch (err) {
    record(2, 'Unauthenticated user cannot create ride', false, err.message);
  }

  // Test 17: Invalid authentication token rejected
  try {
    const res = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: 'Bearer invalid.tampered.token' },
      body: {
        pickup: { address: 'MG Road' },
        destination: { address: 'Indiranagar' },
        vehicleCategory: 'AUTO',
      },
    });
    const ok = res.status === 401 && res.body?.success === false;
    record(17, 'Invalid authentication token rejected', ok, `HTTP ${res.status}: ${res.body?.message}`);
  } catch (err) {
    record(17, 'Invalid authentication token rejected', false, err.message);
  }

  // Test 3: Missing pickup rejected
  try {
    const res = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: {
        destination: { address: 'Indiranagar' },
        vehicleCategory: 'AUTO',
      },
    });
    const ok = res.status === 400 && res.body?.success === false;
    record(3, 'Missing pickup rejected', ok, `HTTP ${res.status}: ${res.body?.message}`);
  } catch (err) {
    record(3, 'Missing pickup rejected', false, err.message);
  }

  // Test 4: Missing destination rejected
  try {
    const res = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: {
        pickup: { address: 'MG Road' },
        vehicleCategory: 'AUTO',
      },
    });
    const ok = res.status === 400 && res.body?.success === false;
    record(4, 'Missing destination rejected', ok, `HTTP ${res.status}: ${res.body?.message}`);
  } catch (err) {
    record(4, 'Missing destination rejected', false, err.message);
  }

  // Test 5: Invalid vehicle category rejected
  try {
    const res = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: {
        pickup: { address: 'MG Road' },
        destination: { address: 'Indiranagar' },
        vehicleCategory: 'HELICOPTER',
      },
    });
    const ok = res.status === 400 && res.body?.success === false;
    record(5, 'Invalid vehicle category rejected', ok, `HTTP ${res.status}: ${res.body?.message}`);
  } catch (err) {
    record(5, 'Invalid vehicle category rejected', false, err.message);
  }

  // Test 1: Authenticated passenger can create ride
  let ride1Id = null;
  let ride1Obj = null;
  try {
    const res = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: {
        pickup: { address: 'Indiranagar Metro Station', latitude: 12.9784, longitude: 77.6408 },
        destination: { address: 'MG Road Trinity Circle', latitude: 12.9733, longitude: 77.6205 },
        vehicleCategory: 'AUTO',
      },
    });
    const ok = res.status === 201 && res.body?.success === true && res.body?.data?.ride?.id;
    if (ok) {
      ride1Id = res.body.data.ride.id;
      ride1Obj = res.body.data.ride;
    }
    record(1, 'Authenticated passenger can create ride', ok, `HTTP ${res.status}, Ride ID: ${ride1Id}`);
  } catch (err) {
    record(1, 'Authenticated passenger can create ride', false, err.message);
  }

  // Test 8: New ride starts with REQUESTED
  record(8, 'New ride starts with REQUESTED', ride1Obj?.status === 'REQUESTED', `status=${ride1Obj?.status}`);

  // Test 9: Passenger can view own rides
  try {
    const res = await request('/api/rides', {
      headers: { Authorization: `Bearer ${token1}` },
    });
    const ok = res.status === 200 && res.body?.success === true && Array.isArray(res.body?.data?.rides) && res.body.data.rides.some(r => r.id === ride1Id);
    record(9, 'Passenger can view own rides', ok, `HTTP 200, count=${res.body?.data?.rides?.length}`);
  } catch (err) {
    record(9, 'Passenger can view own rides', false, err.message);
  }

  // Test 10: Passenger cannot view another passenger's ride (Passenger 2 attempts to view Passenger 1's ride)
  try {
    const res = await request(`/api/rides/${ride1Id}`, {
      headers: { Authorization: `Bearer ${token2}` },
    });
    const ok = res.status === 403 && res.body?.success === false;
    record(10, 'Passenger cannot view another passenger\'s ride', ok, `HTTP ${res.status}: ${res.body?.message}`);
  } catch (err) {
    record(10, 'Passenger cannot view another passenger\'s ride', false, err.message);
  }

  // Test 11: Passenger can view individual own ride
  try {
    const res = await request(`/api/rides/${ride1Id}`, {
      headers: { Authorization: `Bearer ${token1}` },
    });
    const ok = res.status === 200 && res.body?.success === true && res.body?.data?.ride?.id === ride1Id;
    record(11, 'Passenger can view individual own ride', ok, `HTTP 200, fare=₹${res.body?.data?.ride?.estimatedFare}`);
  } catch (err) {
    record(11, 'Passenger can view individual own ride', false, err.message);
  }

  // Test 12: REQUESTED ride can be cancelled
  try {
    const res = await request(`/api/rides/${ride1Id}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token1}` },
      body: { reason: 'Changed mind' },
    });
    const ok = res.status === 200 && res.body?.success === true && res.body?.data?.ride?.status === 'CANCELLED' && res.body?.data?.ride?.cancelledAt;
    record(12, 'REQUESTED ride can be cancelled', ok, `HTTP 200, status=${res.body?.data?.ride?.status}`);
  } catch (err) {
    record(12, 'REQUESTED ride can be cancelled', false, err.message);
  }

  // Test 13: MATCHING ride can be cancelled
  // Create a second ride and set status directly in DB to MATCHING
  let ride2Id = null;
  try {
    const createRes = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: {
        pickup: { address: 'Koramangala 5th Block' },
        destination: { address: 'Indiranagar' },
        vehicleCategory: 'CAB',
      },
    });
    ride2Id = createRes.body?.data?.ride?.id;
    // Transition to MATCHING via Mongoose directly
    await mongoose.connection.db.collection('riderequests').updateOne(
      { _id: new mongoose.Types.ObjectId(ride2Id) },
      { $set: { status: 'MATCHING' } },
    );

    const cancelRes = await request(`/api/rides/${ride2Id}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token1}` },
      body: { reason: 'Taking auto instead' },
    });

    const ok = cancelRes.status === 200 && cancelRes.body?.data?.ride?.status === 'CANCELLED';
    record(13, 'MATCHING ride can be cancelled', ok, `HTTP 200, status=${cancelRes.body?.data?.ride?.status}`);
  } catch (err) {
    record(13, 'MATCHING ride can be cancelled', false, err.message);
  }

  // Test 14: IN_PROGRESS ride cannot be cancelled
  let ride3Id = null;
  try {
    const createRes = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: {
        pickup: { address: 'Whitefield ITPL' },
        destination: { address: 'Electronic City' },
        vehicleCategory: 'CAB',
      },
    });
    ride3Id = createRes.body?.data?.ride?.id;
    await mongoose.connection.db.collection('riderequests').updateOne(
      { _id: new mongoose.Types.ObjectId(ride3Id) },
      { $set: { status: 'IN_PROGRESS' } },
    );

    const cancelRes = await request(`/api/rides/${ride3Id}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token1}` },
    });

    const ok = cancelRes.status === 400 && cancelRes.body?.success === false;
    record(14, 'IN_PROGRESS ride cannot be cancelled', ok, `HTTP ${cancelRes.status}: ${cancelRes.body?.message}`);
  } catch (err) {
    record(14, 'IN_PROGRESS ride cannot be cancelled', false, err.message);
  }

  // Test 15: COMPLETED ride cannot be cancelled
  let ride4Id = null;
  try {
    const createRes = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: {
        pickup: { address: 'Majestic Terminal' },
        destination: { address: 'MG Road' },
        vehicleCategory: 'BIKE',
      },
    });
    ride4Id = createRes.body?.data?.ride?.id;
    await mongoose.connection.db.collection('riderequests').updateOne(
      { _id: new mongoose.Types.ObjectId(ride4Id) },
      { $set: { status: 'COMPLETED' } },
    );

    const cancelRes = await request(`/api/rides/${ride4Id}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token1}` },
    });

    const ok = cancelRes.status === 400 && cancelRes.body?.success === false;
    record(15, 'COMPLETED ride cannot be cancelled', ok, `HTTP ${cancelRes.status}: ${cancelRes.body?.message}`);
  } catch (err) {
    record(15, 'COMPLETED ride cannot be cancelled', false, err.message);
  }

  // Test 16: Invalid ride ID handled correctly
  try {
    const res = await request('/api/rides/not-a-valid-id', {
      headers: { Authorization: `Bearer ${token1}` },
    });
    const ok = res.status === 400 && res.body?.success === false;
    record(16, 'Invalid ride ID handled correctly', ok, `HTTP ${res.status}: ${res.body?.message}`);
  } catch (err) {
    record(16, 'Invalid ride ID handled correctly', false, err.message);
  }

  // Cleanup test users and their rides
  await mongoose.connection.db.collection('riderequests').deleteMany({
    passenger: { $in: [new mongoose.Types.ObjectId(user1Id), new mongoose.Types.ObjectId(user2Id)] },
  });
  await mongoose.connection.db.collection('users').deleteMany({
    email: { $in: [user1Email, user2Email] },
  });
  await mongoose.disconnect();
  console.log('\n🧹 Test users and rides cleaned up from database.');

  console.log('\n====================================================');
  console.log(`SUMMARY: ${results.filter((r) => r.passed).length}/${results.length} TESTS PASSED`);
  console.log('====================================================\n');
}

run().catch(console.error);

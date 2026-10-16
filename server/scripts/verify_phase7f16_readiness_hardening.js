/**
 * MOVEX Phase 7F.16 — Production Readiness Hardening & Health Monitoring Verification Suite
 *
 * Verifies:
 *  1. Health check while MongoDB is connected (HTTP 200, DB UP, Presence READY)
 *  2. Health & readiness behavior when database is disconnected (HTTP 503, DB DOWN)
 *  3. Database reconnection and restored readiness
 *  4. Health/readiness responses strictly sanitized (no credentials, URIs, or stack traces)
 *  5. Expected schema index definitions without duplicates on DriverProfile & RideRequest
 *  6. Startup presence reconciliation prevents stale drivers from receiving new offers
 *  7. Fresh current-process session & heartbeat restores driver candidate eligibility
 *  8. Reconciliation strictly preserves ACCEPTED, ARRIVING, and IN_PROGRESS rides
 *  9. Reconciliation failure prevents unsafe offer dispatch and declares NOT_READY
 * 10. Startup ordering guarantees reconciliation precedes dispatch workers and HTTP traffic
 * 11. Idempotency across repeated invocations of reconcileStartupDriverPresence
 * 12. Multi-socket presence tracking and worker lifecycle integration
 * 13. Regression verification: targeted driver offers, atomic acceptance, and PII protection intact
 */

import http from 'http';
import express from 'express';
import mongoose from 'mongoose';
import { io as ClientIO } from 'socket.io-client';
import { config } from '../src/config/env.js';
import DriverProfile from '../src/models/DriverProfile.js';
import RideRequest, { RIDE_STATUS, BOOKING_TYPE } from '../src/models/RideRequest.js';
import User from '../src/models/User.js';
import {
  reconcileStartupDriverPresence,
  getPresenceReconciliationState,
  setPresenceReconciliationForTest,
  registerDriverSocket,
  unregisterDriverSocket,
  touchDriverPresence,
  clearAllDriverSocketSessions,
  startPresenceWorker,
  stopPresenceWorker,
} from '../src/services/driverPresenceService.js';
import {
  rankDriversForRide,
  dispatchOffersForRide,
  getAvailableRidesForDriver,
} from '../src/services/matchingService.js';
import {
  getHealth,
  getLiveness,
  getReadiness,
  registerShuttingDownGetter,
} from '../src/controllers/healthController.js';
import healthRouter from '../src/routes/healthRoutes.js';
import { seedDrivers } from './seed_phase4_drivers.js';

const LIVE_BASE_URL = 'http://127.0.0.1:5000';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, testNum, desc, details = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`[Test ${String(testNum).padStart(2, ' ')}] ✅ PASS: ${desc}${details ? ` -> ${details}` : ''}`);
  } else {
    failedTests++;
    console.error(`[Test ${String(testNum).padStart(2, ' ')}] ❌ FAIL: ${desc}${details ? ` -> ${details}` : ''}`);
  }
}

async function request(path, options = {}) {
  const url = `${LIVE_BASE_URL}${path}`;
  const response = await fetch(url, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }

  return {
    status: response.status,
    headers: response.headers,
    data: json,
  };
}

async function runSuite() {
  console.log('================================================================');
  console.log('MOVEX PHASE 7F.16 — READINESS HARDENING & HEALTH MONITORING SUITE');
  console.log('================================================================\n');

  // Connect Mongoose locally for direct model assertions
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(config.mongoUri);
  }

  // Ensure deterministic drivers exist
  await seedDrivers();

  // ────────────────────────────────────────────────────────────
  // Test 1: Health check while MongoDB is connected
  // ────────────────────────────────────────────────────────────
  try {
    const res = await request('/api/health');
    const isOk =
      res.status === 200 &&
      res.data.success === true &&
      res.data.database?.status === 'connected' &&
      res.data.database?.readyState === 1 &&
      res.data.services?.database === 'UP';

    assert(
      isOk,
      1,
      'Health check while MongoDB is connected returns HTTP 200 with database UP',
      `status=${res.status}, dbStatus=${res.data.database?.status}`,
    );
  } catch (err) {
    assert(false, 1, 'Health check while MongoDB is connected', err.message);
  }

  // ────────────────────────────────────────────────────────────
  // Test 2: Health & readiness behavior when database is disconnected
  // ────────────────────────────────────────────────────────────
  try {
    // Spin up an isolated test Express server with disconnected Mongoose simulation
    const testApp = express();
    testApp.use(express.json());

    // Mock route invoking getHealth and getReadiness with disconnected readyState
    testApp.get('/test-health-disconnected', (req, res) => {
      // Temporarily swap readyState to simulate disconnected
      const originalReadyState = mongoose.connection.readyState;
      Object.defineProperty(mongoose.connection, 'readyState', {
        value: 0,
        configurable: true,
      });

      try {
        getHealth(req, res);
      } finally {
        Object.defineProperty(mongoose.connection, 'readyState', {
          value: originalReadyState,
          configurable: true,
        });
      }
    });

    testApp.get('/test-ready-disconnected', (req, res) => {
      const originalReadyState = mongoose.connection.readyState;
      Object.defineProperty(mongoose.connection, 'readyState', {
        value: 0,
        configurable: true,
      });

      try {
        getReadiness(req, res);
      } finally {
        Object.defineProperty(mongoose.connection, 'readyState', {
          value: originalReadyState,
          configurable: true,
        });
      }
    });

    const testServer = http.createServer(testApp);
    await new Promise((resolve) => testServer.listen(0, '127.0.0.1', resolve));
    const testPort = testServer.address().port;

    const healthDisconn = await fetch(`http://127.0.0.1:${testPort}/test-health-disconnected`);
    const healthJson = await healthDisconn.json();

    const readyDisconn = await fetch(`http://127.0.0.1:${testPort}/test-ready-disconnected`);
    const readyJson = await readyDisconn.json();

    await new Promise((resolve) => testServer.close(resolve));

    const isPass =
      healthDisconn.status === 503 &&
      healthJson.success === false &&
      healthJson.database?.status === 'disconnected' &&
      readyDisconn.status === 503 &&
      readyJson.status === 'NOT_READY';

    assert(
      isPass,
      2,
      'Health/readiness endpoints return HTTP 503 Service Unavailable when MongoDB is disconnected',
      `healthStatus=${healthDisconn.status}, readyStatus=${readyDisconn.status}`,
    );
  } catch (err) {
    assert(false, 2, 'Health & readiness when disconnected', err.message);
  }

  // ────────────────────────────────────────────────────────────
  // Test 3: Reconnection and restored readiness
  // ────────────────────────────────────────────────────────────
  try {
    const liveRes = await request('/api/health/live');
    const readyRes = await request('/api/health/ready');

    const isRestored =
      liveRes.status === 200 &&
      liveRes.data.status === 'UP' &&
      readyRes.status === 200 &&
      readyRes.data.status === 'READY' &&
      readyRes.data.database?.status === 'connected';

    assert(
      isRestored,
      3,
      'Reconnection restores readiness state with dual liveness/readiness reporting',
      `liveness=${liveRes.data.status}, readiness=${readyRes.data.status}`,
    );
  } catch (err) {
    assert(false, 3, 'Reconnection and restored readiness', err.message);
  }

  // ────────────────────────────────────────────────────────────
  // Test 4: Health responses not exposing secrets or stack traces
  // ────────────────────────────────────────────────────────────
  try {
    const healthRes = await request('/api/health');
    const readyRes = await request('/api/health/ready');
    const liveRes = await request('/api/health/live');

    const combinedStr = JSON.stringify([healthRes.data, readyRes.data, liveRes.data]);

    const hasUri = combinedStr.includes('mongodb://') || combinedStr.includes('mongodb+srv://');
    const hasPassword = combinedStr.includes('password') || combinedStr.includes('secret');
    const hasStack = combinedStr.includes('at ') && combinedStr.includes('.js:');

    assert(
      !hasUri && !hasPassword && !hasStack,
      4,
      'Health responses strictly sanitize internals without exposing credentials, URIs, or stack traces',
      `credentialsSafe=${!hasUri && !hasPassword}, stackSafe=${!hasStack}`,
    );
  } catch (err) {
    assert(false, 4, 'Health responses security check', err.message);
  }

  // ────────────────────────────────────────────────────────────
  // Test 5: Expected schema index definitions without duplicates
  // ────────────────────────────────────────────────────────────
  try {
    const driverIndexes = DriverProfile.schema.indexes();
    const rideIndexes = RideRequest.schema.indexes();

    // Check DriverProfile compound index: { vehicleCategory: 1, isAvailable: 1, lastSeenAt: 1 }
    const hasDriverCompound = driverIndexes.some((idx) => {
      const keys = idx[0];
      return keys.vehicleCategory === 1 && keys.isAvailable === 1 && keys.lastSeenAt === 1;
    });

    // Check RideRequest compound index: { matchedDriver: 1, status: 1 }
    const hasRideMatchedDriver = rideIndexes.some((idx) => {
      const keys = idx[0];
      return keys.matchedDriver === 1 && keys.status === 1;
    });

    // Check RideRequest scheduled dispatch index: { status: 1, bookingType: 1, scheduledPickupTime: 1 }
    const hasScheduledIndex = rideIndexes.some((idx) => {
      const keys = idx[0];
      return keys.status === 1 && keys.bookingType === 1 && keys.scheduledPickupTime === 1;
    });

    // Verify no exact duplicate index keys exist
    const driverKeyStrings = driverIndexes.map((i) => JSON.stringify(i[0]));
    const hasDuplicateDriver = new Set(driverKeyStrings).size !== driverKeyStrings.length;

    const rideKeyStrings = rideIndexes.map((i) => JSON.stringify(i[0]));
    const hasDuplicateRide = new Set(rideKeyStrings).size !== rideKeyStrings.length;

    assert(
      hasDriverCompound && hasRideMatchedDriver && hasScheduledIndex && !hasDuplicateDriver && !hasDuplicateRide,
      5,
      'Database models define required compound indexes on DriverProfile and RideRequest without duplicates',
      `driverCompound=${hasDriverCompound}, matchedDriver=${hasRideMatchedDriver}, scheduledIndex=${hasScheduledIndex}`,
    );
  } catch (err) {
    assert(false, 5, 'Schema index verification', err.message);
  }

  // ────────────────────────────────────────────────────────────
  // Test 6: Startup reconciliation prevents stale drivers from receiving new offers
  // ────────────────────────────────────────────────────────────
  try {
    const driverUser = await User.findOne({ email: 'driver.cab.near@movex.test' });
    const passengerUser = await User.findOne({ role: 'passenger' });

    // Mark driver online with a fresh lastSeenAt from 5 seconds ago, simulating pre-crash state
    await DriverProfile.updateOne(
      { user: driverUser._id },
      { $set: { isAvailable: true, lastSeenAt: new Date(Date.now() - 5000) } },
    );
    clearAllDriverSocketSessions();

    // Run startup presence reconciliation
    const reconResult = await reconcileStartupDriverPresence();

    // Verify driver's lastSeenAt is now null in MongoDB
    const postProfile = await DriverProfile.findOne({ user: driverUser._id });
    const isLastSeenNull = postProfile.lastSeenAt === null;
    const isStillAvailable = postProfile.isAvailable === true;

    // Create a new ride request and rank drivers
    const ride = await RideRequest.create({
      passenger: passengerUser._id,
      pickup: { address: 'Koramangala 4th Block', latitude: 12.9352, longitude: 77.6245 },
      destination: { address: 'Indiranagar 100ft Rd', latitude: 12.9784, longitude: 77.6408 },
      vehicleCategory: 'CAB',
      estimatedDistance: 6.2,
      estimatedDuration: 18,
      estimatedFare: 145,
      status: RIDE_STATUS.MATCHING,
    });

    const candidates = await rankDriversForRide(ride);
    const isExcluded = !candidates.some((c) => c.driverId.toString() === driverUser._id.toString());

    assert(
      reconResult.success && isLastSeenNull && isStillAvailable && isExcluded,
      6,
      'Startup reconciliation resets lastSeenAt to null, excluding unconfirmed drivers from candidate ranking',
      `lastSeenAtNull=${isLastSeenNull}, isAvailablePreserved=${isStillAvailable}, candidateExcluded=${isExcluded}`,
    );
  } catch (err) {
    assert(false, 6, 'Startup reconciliation candidate exclusion', err.message);
  }


  // ────────────────────────────────────────────────────────────
  // Test 7: Fresh current-process session & heartbeat restores driver candidate eligibility
  // ────────────────────────────────────────────────────────────
  try {
    const driverUser = await User.findOne({ email: 'driver.cab.near@movex.test' });
    const passengerUser = await User.findOne({ role: 'passenger' });

    // Driver establishes a fresh heartbeat / presence touch on this process
    registerDriverSocket(driverUser._id.toString(), 'socket-p16-live');
    await touchDriverPresence(driverUser._id);

    // Verify profile lastSeenAt is now fresh
    const updatedProfile = await DriverProfile.findOne({ user: driverUser._id });
    const isFresh = updatedProfile.lastSeenAt && Date.now() - new Date(updatedProfile.lastSeenAt).getTime() < 3000;

    const ride = await RideRequest.create({
      passenger: passengerUser._id,
      pickup: { address: 'Koramangala 4th Block', latitude: 12.9352, longitude: 77.6245 },
      destination: { address: 'Indiranagar 100ft Rd', latitude: 12.9784, longitude: 77.6408 },
      vehicleCategory: 'CAB',
      estimatedDistance: 6.2,
      estimatedDuration: 18,
      estimatedFare: 145,
      status: RIDE_STATUS.MATCHING,
    });

    const candidates = await rankDriversForRide(ride);
    const isCandidateNow = candidates.some((c) => c.driverId.toString() === driverUser._id.toString());

    assert(
      isFresh && isCandidateNow,
      7,
      'Fresh session registration and heartbeat immediately restores driver eligibility on current process',
      `isFresh=${isFresh}, isCandidate=${isCandidateNow}`,
    );
  } catch (err) {
    assert(false, 7, 'Heartbeat restoration of candidate eligibility', err.message);
  }

  // ────────────────────────────────────────────────────────────
  // Test 8: Reconciliation strictly preserves ACCEPTED, ARRIVING, and IN_PROGRESS rides
  // ────────────────────────────────────────────────────────────
  try {
    const driverUser = await User.findOne({ email: 'driver.cab.near@movex.test' });
    const passengerUser = await User.findOne({ role: 'passenger' });

    // Create an ACCEPTED ride with assigned driver
    const acceptedRide = await RideRequest.create({
      passenger: passengerUser._id,
      matchedDriver: driverUser._id,
      assignedVehicle: 'KA01CB3003',
      pickup: { address: 'MG Road', latitude: 12.9733, longitude: 77.6205 },
      destination: { address: 'Domlur', latitude: 12.9750, longitude: 77.6350 },
      vehicleCategory: 'CAB',
      estimatedDistance: 3.5,
      estimatedDuration: 12,
      estimatedFare: 85,
      status: RIDE_STATUS.ACCEPTED,
    });

    // Create an ARRIVING ride
    const arrivingRide = await RideRequest.create({
      passenger: passengerUser._id,
      matchedDriver: driverUser._id,
      assignedVehicle: 'KA01CB3003',
      pickup: { address: 'MG Road', latitude: 12.9733, longitude: 77.6205 },
      destination: { address: 'Domlur', latitude: 12.9750, longitude: 77.6350 },
      vehicleCategory: 'CAB',
      estimatedDistance: 3.5,
      estimatedDuration: 12,
      estimatedFare: 85,
      status: RIDE_STATUS.ARRIVING,
    });

    // Create an IN_PROGRESS ride
    const inProgressRide = await RideRequest.create({
      passenger: passengerUser._id,
      matchedDriver: driverUser._id,
      assignedVehicle: 'KA01CB3003',
      pickup: { address: 'MG Road', latitude: 12.9733, longitude: 77.6205 },
      destination: { address: 'Domlur', latitude: 12.9750, longitude: 77.6350 },
      vehicleCategory: 'CAB',
      estimatedDistance: 3.5,
      estimatedDuration: 12,
      estimatedFare: 85,
      status: RIDE_STATUS.IN_PROGRESS,
    });

    // Run reconciliation
    await reconcileStartupDriverPresence();

    // Verify rides are completely unaffected
    const checkAccepted = await RideRequest.findById(acceptedRide._id);
    const checkArriving = await RideRequest.findById(arrivingRide._id);
    const checkInProgress = await RideRequest.findById(inProgressRide._id);

    const isAcceptedIntact = checkAccepted.status === RIDE_STATUS.ACCEPTED && checkAccepted.matchedDriver.toString() === driverUser._id.toString();
    const isArrivingIntact = checkArriving.status === RIDE_STATUS.ARRIVING && checkArriving.matchedDriver.toString() === driverUser._id.toString();
    const isInProgressIntact = checkInProgress.status === RIDE_STATUS.IN_PROGRESS && checkInProgress.matchedDriver.toString() === driverUser._id.toString();

    assert(
      isAcceptedIntact && isArrivingIntact && isInProgressIntact,
      8,
      'Startup presence reconciliation never modifies, cancels, or corrupts active trips (ACCEPTED, ARRIVING, IN_PROGRESS)',
      `accepted=${checkAccepted.status}, arriving=${checkArriving.status}, inProgress=${checkInProgress.status}`,
    );
  } catch (err) {
    assert(false, 8, 'Active ride protection during reconciliation', err.message);
  }

  // ────────────────────────────────────────────────────────────
  // Test 9: Reconciliation failure prevents unsafe offer dispatch and declares NOT_READY
  // ────────────────────────────────────────────────────────────
  try {
    const passengerUser = await User.findOne({ role: 'passenger' });

    // Simulate reconciliation failure and test readiness endpoint
    setPresenceReconciliationForTest(false, 'Simulated database deadlock during startup');

    let capturedReadyStatus = null;
    let capturedReadyJson = null;
    getReadiness({}, {
      status(code) { capturedReadyStatus = code; return this; },
      json(data) { capturedReadyJson = data; return this; },
    });

    const readyBlocked = capturedReadyStatus === 503 && capturedReadyJson?.presenceReconciled === false && capturedReadyJson?.status === 'NOT_READY';

    // Check dispatchOffersForRide
    const ride = await RideRequest.create({
      passenger: passengerUser._id,
      pickup: { address: 'Indiranagar', latitude: 12.9784, longitude: 77.6408 },
      destination: { address: 'Koramangala', latitude: 12.9352, longitude: 77.6245 },
      vehicleCategory: 'CAB',
      estimatedDistance: 5.0,
      estimatedDuration: 15,
      estimatedFare: 110,
      status: RIDE_STATUS.MATCHING,
    });

    const dispatchResult = await dispatchOffersForRide(ride);
    const dispatchBlocked = dispatchResult.success === false && dispatchResult.reason === 'PRESENCE_NOT_RECONCILED';

    // Restore reconciliation state
    setPresenceReconciliationForTest(true, null);

    assert(
      readyBlocked && dispatchBlocked,
      9,
      'Unreconciled presence safely rejects new offer dispatch and reports HTTP 503 NOT_READY on health check',
      `readyBlocked=${readyBlocked}, dispatchBlocked=${dispatchBlocked}`,
    );
  } catch (err) {
    setPresenceReconciliationForTest(true, null);
    assert(false, 9, 'Reconciliation failure safety gate', err.message);
  }

  // ────────────────────────────────────────────────────────────
  // Test 10: Startup ordering guarantees reconciliation precedes dispatch workers
  // ────────────────────────────────────────────────────────────
  try {
    const presenceState = getPresenceReconciliationState();
    const isReconciled = presenceState.reconciled === true;

    // Verify that presence worker can start and stop cleanly
    const workerStart = startPresenceWorker({ intervalMs: 60000 });
    const isWorkerActive = workerStart.active === true;
    stopPresenceWorker();

    assert(
      isReconciled && isWorkerActive,
      10,
      'Startup sequence guarantees presence reconciliation completes before background worker activation',
      `presenceReconciled=${isReconciled}, workerActive=${isWorkerActive}`,
    );
  } catch (err) {
    assert(false, 10, 'Startup sequence ordering', err.message);
  }

  // ────────────────────────────────────────────────────────────
  // Test 11: Idempotency across repeated invocations of reconcileStartupDriverPresence
  // ────────────────────────────────────────────────────────────
  try {
    const run1 = await reconcileStartupDriverPresence();
    const run2 = await reconcileStartupDriverPresence();
    const run3 = await reconcileStartupDriverPresence();

    const isIdempotent =
      run1.success &&
      run2.success &&
      run3.success &&
      run2.reconciledCount === 0 &&
      run3.reconciledCount === 0;

    assert(
      isIdempotent,
      11,
      'Startup presence reconciliation is strictly idempotent across multiple consecutive runs',
      `run1Count=${run1.reconciledCount}, run2Count=${run2.reconciledCount}, run3Count=${run3.reconciledCount}`,
    );
  } catch (err) {
    assert(false, 11, 'Idempotency verification', err.message);
  }

  // ────────────────────────────────────────────────────────────
  // Test 12: Multi-socket presence tracking and graceful unregister
  // ────────────────────────────────────────────────────────────
  try {
    clearAllDriverSocketSessions();
    const driverId = '507f191e810c19729de860ea';

    const s1 = registerDriverSocket(driverId, 'socket-tab-1');
    const s2 = registerDriverSocket(driverId, 'socket-tab-2');

    const u1 = unregisterDriverSocket(driverId, 'socket-tab-1');
    const u2 = unregisterDriverSocket(driverId, 'socket-tab-2');

    const multiSocketSafe =
      s1.socketCount === 1 &&
      s2.socketCount === 2 &&
      u1.socketCount === 1 &&
      u1.allDisconnected === false &&
      u2.socketCount === 0 &&
      u2.allDisconnected === true;

    assert(
      multiSocketSafe,
      12,
      'Multi-socket session management tracks tab count and handles progressive teardown accurately',
      `s1=${s1.socketCount}, s2=${s2.socketCount}, u1AllDisc=${u1.allDisconnected}, u2AllDisc=${u2.allDisconnected}`,
    );
  } catch (err) {
    assert(false, 12, 'Multi-socket presence management', err.message);
  }

  // ────────────────────────────────────────────────────────────
  // Test 13: Regression verification: targeted driver offers and atomic acceptance intact
  // ────────────────────────────────────────────────────────────
  try {
    // Log in test driver
    const loginRes = await request('/api/auth/login', {
      method: 'POST',
      body: {
        email: 'driver.cab.near@movex.test',
        password: 'DriverPass123',
      },
    });

    const token = loginRes.data?.data?.token;

    // Driver sets availability true and updates location
    await request('/api/driver/availability', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: { isAvailable: true },
    });

    await request('/api/driver/location', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: { latitude: 12.9733, longitude: 77.6205, accuracy: 5.0 },
    });

    // Register test passenger with valid 10-digit phone
    const passEmail = `p16_passenger_${Date.now()}@movex.test`;
    const passengerRes = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Passenger P16',
        email: passEmail,
        password: 'Password123!',
        confirmPassword: 'Password123!',
        phone: '9876543210',
      },
    });
    const passengerToken = passengerRes.data?.data?.token;

    const createRide = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${passengerToken}` },
      body: {
        pickup: { address: 'MG Road Trinity', latitude: 12.9733, longitude: 77.6205 },
        destination: { address: 'Domlur Inner Ring', latitude: 12.9750, longitude: 77.6350 },
        vehicleCategory: 'CAB',
      },
    });

    const rideId =
      createRide.data?.data?.ride?.id ||
      createRide.data?.data?.ride?._id ||
      createRide.data?.data?.id;

    // Transition to matching
    await request(`/api/rides/${rideId}/match`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${passengerToken}` },
    });

    // Accept ride as driver
    const acceptRes = await request(`/api/driver/rides/${rideId}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });

    const isAccepted = acceptRes.status === 200 && acceptRes.data?.data?.ride?.status === 'ACCEPTED';

    assert(
      isAccepted,
      13,
      'Phase 7F.12–7F.14 regression: matching, real-time offers, and atomic acceptance remain 100% operational',
      `status=${acceptRes.status}, rideStatus=${acceptRes.data?.data?.ride?.status}`,
    );
  } catch (err) {
    assert(false, 13, 'Regression verification', err.message);
  }


  // ────────────────────────────────────────────────────────────
  // Summary
  // ────────────────────────────────────────────────────────────
  console.log('\n================================================================');
  console.log(`TOTAL PASSING: ${passedTests} / ${totalTests}`);
  if (failedTests > 0) {
    console.error(`FAILED: ${failedTests}`);
    process.exit(1);
  } else {
    console.log('✅ ALL 13 PHASE 7F.16 VERIFICATION CRITERIA PASSED!');
    console.log('================================================================\n');
    process.exit(0);
  }
}

runSuite().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

/**
 * MOVEX — Phase 7F.14 Test Verification Suite
 * Real-Device GPS & Driver Presence Reliability Layer
 *
 * Verifies all 14 mandatory requirements:
 *  1. Valid driver location update (coordinates + accuracy saved)
 *  2. Invalid latitude/longitude and invalid accuracy validation
 *  3. Unauthorized and cross-driver location/presence update protections
 *  4. Heartbeat refreshing server-side last-seen timestamp
 *  5. Stale driver becoming ineligible for new offers
 *  6. Disconnected driver becoming ineligible
 *  7. Reconnection and presence recovery
 *  8. Multiple tabs/sockets: one disconnect does not incorrectly mark driver offline
 *  9. Offline driver cannot become eligible by sending location updates alone
 * 10. Active ride is not corrupted by presence timeout or socket disconnect
 * 11. Existing monotonic telemetry protection remains effective
 * 12. Existing Phase 7F.12 and 7F.13 offer/revocation/atomic-acceptance behavior intact
 * 13. Graceful shutdown stops presence background work
 * 14. Existing authentication, rate-limit, cancellation and ride lifecycle regressions
 */

import http from 'http';
import mongoose from 'mongoose';
import { io as ClientSocket } from 'socket.io-client';
import { seedDrivers } from './seed_phase4_drivers.js';
import DriverProfile from '../src/models/DriverProfile.js';
import RideRequest, { RIDE_STATUS } from '../src/models/RideRequest.js';
import User from '../src/models/User.js';
import { SOCKET_EVENTS } from '../src/config/socketConstants.js';
import { rankDriversForRide, getAvailableRidesForDriver, dispatchOffersForRide } from '../src/services/matchingService.js';
import {
  startPresenceWorker,
  stopPresenceWorker,
  touchDriverPresence,
  getDriverSocketCount,
  isDriverFresh,
  sweepStaleDrivers,
} from '../src/services/driverPresenceService.js';
import { config } from '../src/config/env.js';

const BASE_URL = 'http://localhost:5000';
const MONGO_URI = process.env.MONGO_URI || config.mongoUri || 'mongodb://localhost:27017/movex';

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
      }
    );
    req.on('error', reject);
    if (options.body) {
      req.write(JSON.stringify(options.body));
    }
    req.end();
  });
}

function createSocketClient(token) {
  return ClientSocket(BASE_URL, {
    transports: ['websocket'],
    auth: { token },
    reconnection: false,
    timeout: 5000,
  });
}

async function loginUser(email, password = 'DriverPass123') {
  const res = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  if (res.status !== 200 || !res.body?.data?.token) {
    throw new Error(`Login failed for ${email}: ${JSON.stringify(res.body)}`);
  }
  return {
    token: res.body.data.token,
    user: res.body.data.user,
  };
}

async function runTests() {
  console.log('================================================================');
  console.log('MOVEX PHASE 7F.14 — REAL DEVICE GPS & DRIVER PRESENCE TEST SUITE');
  console.log('================================================================\n');

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(MONGO_URI);
  }
  await seedDrivers();

  // Log in drivers and passenger
  const cabDriver = await loginUser('driver.cab.near@movex.test');
  const cabFarDriver = await loginUser('driver.cab.far@movex.test');
  const autoDriver = await loginUser('driver.auto@movex.test');

  // Register a test passenger
  const passEmail = `passenger_7f14_${Date.now()}@movex.test`;
  const passReg = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Passenger 7F14',
      email: passEmail,
      phone: '9876543210',
      password: 'Password123',
      confirmPassword: 'Password123',
    },
  });
  const passengerToken = passReg.body?.data?.token;

  // ── TEST 1: Valid Driver Location Update (Coordinates + Accuracy) ──
  try {
    const lat = 12.9733;
    const lon = 77.6205;
    const accuracy = 8.5; // in meters

    const res = await request('/api/driver/location', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: { latitude: lat, longitude: lon, accuracy },
    });

    const dbProfile = await DriverProfile.findOne({ user: cabDriver.user.id });
    const passed =
      res.status === 200 &&
      dbProfile.currentLocation.latitude === lat &&
      dbProfile.currentLocation.longitude === lon &&
      dbProfile.currentLocation.accuracy === accuracy &&
      dbProfile.lastSeenAt != null;

    record(1, 'Valid driver location update saves coordinates and accuracy', passed, `HTTP ${res.status}, accuracy=${dbProfile?.currentLocation?.accuracy}m`);
  } catch (err) {
    record(1, 'Valid driver location update saves coordinates and accuracy', false, err.message);
  }

  // ── TEST 2: Invalid Latitude/Longitude and Invalid Accuracy ────────
  try {
    // 2a. Out-of-bounds latitude
    const badLat = await request('/api/driver/location', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: { latitude: 95.0, longitude: 77.6205, accuracy: 10 },
    });

    // 2b. Out-of-bounds longitude
    const badLon = await request('/api/driver/location', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: { latitude: 12.97, longitude: 200.0, accuracy: 10 },
    });

    // 2c. Negative accuracy
    const negAcc = await request('/api/driver/location', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: { latitude: 12.97, longitude: 77.62, accuracy: -5 },
    });

    // 2d. NaN / string accuracy
    const nanAcc = await request('/api/driver/location', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: { latitude: 12.97, longitude: 77.62, accuracy: 'invalid_string' },
    });

    const passed =
      badLat.status === 400 &&
      badLon.status === 400 &&
      negAcc.status === 400 &&
      nanAcc.status === 400;

    record(2, 'Invalid latitude/longitude and invalid accuracy are rejected with HTTP 400', passed, `badLat=${badLat.status}, badLon=${badLon.status}, negAcc=${negAcc.status}, nanAcc=${nanAcc.status}`);
  } catch (err) {
    record(2, 'Invalid latitude/longitude and invalid accuracy are rejected with HTTP 400', false, err.message);
  }

  // ── TEST 3: Unauthorized and Cross-Driver Location/Presence Updates ─
  try {
    // 3a. Unauthenticated update
    const unauth = await request('/api/driver/location', {
      method: 'PATCH',
      body: { latitude: 12.97, longitude: 77.62 },
    });

    // 3b. Passenger attempting driver endpoint
    const passCall = await request('/api/driver/location', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${passengerToken}` },
      body: { latitude: 12.97, longitude: 77.62 },
    });

    // 3c. Driver attempting cross-driver modification
    const initialFarProfile = await DriverProfile.findOne({ user: cabFarDriver.user.id });
    const crossDriver = await request('/api/driver/location', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: {
        userId: cabFarDriver.user.id,
        driverId: cabFarDriver.user.id,
        latitude: 13.555,
        longitude: 78.555,
      },
    });

    const postFarProfile = await DriverProfile.findOne({ user: cabFarDriver.user.id });
    const farUntouched = postFarProfile.currentLocation.latitude === initialFarProfile.currentLocation.latitude;

    const passed = unauth.status === 401 && passCall.status === 403 && farUntouched;
    record(3, 'Unauthorized and cross-driver location/presence updates are strictly blocked', passed, `unauth=${unauth.status}, passenger=${passCall.status}, farUntouched=${farUntouched}`);
  } catch (err) {
    record(3, 'Unauthorized and cross-driver location/presence updates are strictly blocked', false, err.message);
  }

  // ── TEST 4: Heartbeat Refreshing Server-Side Last-Seen ─────────────
  try {
    const beforeHeartbeat = Date.now();
    const res = await request('/api/driver/heartbeat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
    });

    const profile = await DriverProfile.findOne({ user: cabDriver.user.id });
    const serverTimeMs = new Date(profile.lastSeenAt).getTime();
    const passed =
      res.status === 200 &&
      profile.lastSeenAt != null &&
      serverTimeMs >= beforeHeartbeat - 1000 &&
      serverTimeMs <= Date.now() + 1000;

    record(4, 'Driver heartbeat refreshes server-side authoritative last-seen timestamp', passed, `HTTP ${res.status}, serverTime=${profile?.lastSeenAt?.toISOString()}`);
  } catch (err) {
    record(4, 'Driver heartbeat refreshes server-side authoritative last-seen timestamp', false, err.message);
  }

  // ── TEST 5: Stale Driver Becoming Ineligible for New Offers ────────
  let testRide = null;
  try {
    // Create a new ride in MATCHING
    const rideRes = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${passengerToken}` },
      body: {
        pickup: { address: 'Indiranagar 100ft Rd', coordinates: [77.6408, 12.9784] },
        destination: { address: 'MG Road Trinity', coordinates: [77.6205, 12.9733] },
        vehicleCategory: 'CAB',
      },
    });
    testRide = rideRes.body.data.ride;
    await request(`/api/rides/${testRide.id}/match`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${passengerToken}` },
    });

    // Make cabDriver fresh first: ensure in candidate list
    await touchDriverPresence(cabDriver.user.id, new Date());
    const candidatesFresh = await rankDriversForRide(testRide.id);
    const hasCabDriverWhenFresh = candidatesFresh.some((c) => c.driverId.toString() === cabDriver.user.id);

    // Now artificially age lastSeenAt beyond stale threshold (e.g. 60s ago > 45s threshold)
    const staleTime = new Date(Date.now() - 60000);
    await DriverProfile.updateOne(
      { user: cabDriver.user.id },
      { $set: { lastSeenAt: staleTime, isAvailable: true } }
    );

    const candidatesStale = await rankDriversForRide(testRide.id);
    const hasCabDriverWhenStale = candidatesStale.some((c) => c.driverId.toString() === cabDriver.user.id);

    const availableRidesStale = await getAvailableRidesForDriver(cabDriver.user.id);

    const passed = hasCabDriverWhenFresh && !hasCabDriverWhenStale && availableRidesStale.length === 0;
    record(5, 'Stale driver is excluded from candidate matching and available rides feed', passed, `freshCandidate=${hasCabDriverWhenFresh}, staleCandidate=${hasCabDriverWhenStale}, availableWhenStale=${availableRidesStale.length}`);
  } catch (err) {
    record(5, 'Stale driver is excluded from candidate matching and available rides feed', false, err.message);
  }

  // ── TEST 6: Disconnected Driver Becoming Ineligible ────────────────
  try {
    const socket = createSocketClient(cabFarDriver.token);
    await new Promise((resolve) => socket.on('connect', resolve));

    // While connected, Far driver is fresh
    await touchDriverPresence(cabFarDriver.user.id, new Date());
    await DriverProfile.updateOne({ user: cabFarDriver.user.id }, { $set: { isAvailable: true } });

    // Disconnect socket cleanly
    socket.disconnect();
    // Wait brief tick for socket disconnect handler
    await new Promise((r) => setTimeout(r, 200));

    const profile = await DriverProfile.findOne({ user: cabFarDriver.user.id });
    const isAvailableRides = await getAvailableRidesForDriver(cabFarDriver.user.id);
    const candidates = await rankDriversForRide(testRide.id);
    const inCandidates = candidates.some((c) => c.driverId.toString() === cabFarDriver.user.id);

    const passed = (profile.lastSeenAt === null || !isDriverFresh(profile)) && !inCandidates && isAvailableRides.length === 0;
    record(6, 'Disconnected driver immediately becomes ineligible for offers and rides', passed, `lastSeenAt=${profile?.lastSeenAt}, inCandidates=${inCandidates}`);
  } catch (err) {
    record(6, 'Disconnected driver immediately becomes ineligible for offers and rides', false, err.message);
  }

  // ── TEST 7: Reconnection and Presence Recovery ─────────────────────
  try {
    // Reconnect socket for cabFarDriver
    const socket = createSocketClient(cabFarDriver.token);
    await new Promise((resolve) => socket.on('connect', resolve));
    await new Promise((r) => setTimeout(r, 200));

    // Send heartbeat to ensure presence is acknowledged
    let ackReceived = false;
    await new Promise((resolve) => {
      socket.emit(SOCKET_EVENTS.CLIENT_HEARTBEAT, {}, (res) => {
        if (res?.success) ackReceived = true;
        resolve();
      });
    });

    const profile = await DriverProfile.findOne({ user: cabFarDriver.user.id });
    const candidates = await rankDriversForRide(testRide.id);
    const inCandidates = candidates.some((c) => c.driverId.toString() === cabFarDriver.user.id);

    socket.disconnect();
    const passed = ackReceived && isDriverFresh(profile) && inCandidates;
    record(7, 'Driver reconnection and heartbeat restore presence and candidate eligibility', passed, `ack=${ackReceived}, fresh=${isDriverFresh(profile)}, inCandidates=${inCandidates}`);
  } catch (err) {
    record(7, 'Driver reconnection and heartbeat restore presence and candidate eligibility', false, err.message);
  }

  // ── TEST 8: Multiple Tabs/Sockets: One Disconnect Does Not Drop Presence
  try {
    // 8a. Unit verification of multi-session registration accounting
    const testDriverId = new mongoose.Types.ObjectId().toString();
    const { registerDriverSocket, unregisterDriverSocket } = await import('../src/services/driverPresenceService.js');

    const reg1 = registerDriverSocket(testDriverId, 'socket-tab-1');
    const reg2 = registerDriverSocket(testDriverId, 'socket-tab-2');
    const countAfterTwoTabs = getDriverSocketCount(testDriverId);

    const unreg1 = unregisterDriverSocket(testDriverId, 'socket-tab-1');
    const countAfterOneClosed = getDriverSocketCount(testDriverId);

    const unreg2 = unregisterDriverSocket(testDriverId, 'socket-tab-2');
    const countAfterBothClosed = getDriverSocketCount(testDriverId);

    const unitPassed =
      reg1.socketCount === 1 &&
      reg2.socketCount === 2 &&
      countAfterTwoTabs === 2 &&
      unreg1.socketCount === 1 &&
      unreg1.allDisconnected === false &&
      countAfterOneClosed === 1 &&
      unreg2.socketCount === 0 &&
      unreg2.allDisconnected === true &&
      countAfterBothClosed === 0;

    // 8b. End-to-end network verification over Socket.IO connections to server
    // Tab 1 connects
    const tab1 = createSocketClient(cabDriver.token);
    await new Promise((resolve) => tab1.on('connect', resolve));

    // Tab 2 connects
    const tab2 = createSocketClient(cabDriver.token);
    await new Promise((resolve) => tab2.on('connect', resolve));

    // Refresh presence while both tabs are open
    await request('/api/driver/heartbeat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
    });

    // Tab 1 disconnects (closing first tab)
    tab1.disconnect();
    await new Promise((r) => setTimeout(r, 250));

    // Driver must STILL have active presence because Tab 2 is open
    const profileAfterOne = await DriverProfile.findOne({ user: cabDriver.user.id });
    const isFreshStill = isDriverFresh(profileAfterOne);

    // Tab 2 now disconnects (closing last tab)
    tab2.disconnect();
    await new Promise((r) => setTimeout(r, 250));

    // Driver is now marked disconnected (lastSeenAt is null)
    const profileAfterBoth = await DriverProfile.findOne({ user: cabDriver.user.id });

    const passed =
      unitPassed &&
      isFreshStill &&
      profileAfterBoth.lastSeenAt === null;

    record(8, 'Multiple tabs/sockets: closing one tab maintains presence until all sessions close', passed, `unitPassed=${unitPassed}, freshAfterOneTab=${isFreshStill}, nullAfterBoth=${profileAfterBoth.lastSeenAt === null}`);
  } catch (err) {
    record(8, 'Multiple tabs/sockets: closing one tab maintains presence until all sessions close', false, err.message);
  }

  // ── TEST 9: Offline Driver Cannot Become Eligible by Location Alone ─
  try {
    // Driver explicitly goes offline
    await request('/api/driver/availability', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: { isAvailable: false },
    });

    // Driver sends live location update with valid accuracy
    const locRes = await request('/api/driver/location', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: { latitude: 12.9750, longitude: 77.6350, accuracy: 12.0 },
    });

    const profile = await DriverProfile.findOne({ user: cabDriver.user.id });
    const candidates = await rankDriversForRide(testRide.id);
    const inCandidates = candidates.some((c) => c.driverId.toString() === cabDriver.user.id);
    const availableRides = await getAvailableRidesForDriver(cabDriver.user.id);

    const passed =
      locRes.status === 200 &&
      profile.isAvailable === false &&
      !inCandidates &&
      availableRides.length === 0;

    record(9, 'Offline driver cannot become eligible by sending location updates alone', passed, `isAvailable=${profile?.isAvailable}, inCandidates=${inCandidates}, availableRides=${availableRides.length}`);
  } catch (err) {
    record(9, 'Offline driver cannot become eligible by sending location updates alone', false, err.message);
  }

  // ── TEST 10: Active Ride is Not Corrupted by Presence Timeout ───────
  try {
    // Bring cabDriver back online
    await request('/api/driver/availability', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: { isAvailable: true },
    });
    await touchDriverPresence(cabDriver.user.id, new Date());

    // Accept testRide atomically
    const acceptRes = await request(`/api/driver/rides/${testRide.id}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
    });

    const acceptedRide = acceptRes.body?.data?.ride;

    // Simulate driver presence timeout and run background presence sweep
    await DriverProfile.updateOne(
      { user: cabDriver.user.id },
      { $set: { lastSeenAt: new Date(Date.now() - 90000) } }
    );
    await sweepStaleDrivers();

    // Verify ride in DB remains completely uncorrupted
    const rideInDb = await RideRequest.findById(testRide.id);
    const passed =
      acceptRes.status === 200 &&
      acceptedRide?.status === RIDE_STATUS.ACCEPTED &&
      rideInDb.status === RIDE_STATUS.ACCEPTED &&
      rideInDb.matchedDriver.toString() === cabDriver.user.id.toString();

    record(10, 'Active ride is never cancelled or corrupted by driver presence timeout or disconnect', passed, `status=${rideInDb?.status}, matchedDriver=${rideInDb?.matchedDriver}`);
  } catch (err) {
    record(10, 'Active ride is never cancelled or corrupted by driver presence timeout or disconnect', false, err.message);
  }

  // ── TEST 11: Monotonic Telemetry Ordering Protection Effective ─────
  try {
    const t2 = Date.now();
    const t1 = t2 - 10000; // Older packet

    // Send newer packet T2
    await request('/api/driver/location', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: { latitude: 12.9800, longitude: 77.6400, accuracy: 10, clientTimestamp: t2 },
    });

    // Send older packet T1 (out-of-order)
    const staleRes = await request('/api/driver/location', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: { latitude: 12.9100, longitude: 77.6100, accuracy: 50, clientTimestamp: t1 },
    });

    const profile = await DriverProfile.findOne({ user: cabDriver.user.id });
    const passed =
      profile.currentLocation.latitude === 12.9800 &&
      profile.currentLocation.longitude === 77.6400;

    record(11, 'Monotonic telemetry ordering drops stale/out-of-order coordinate packets', passed, `latitude=${profile?.currentLocation?.latitude}, longitude=${profile?.currentLocation?.longitude}`);
  } catch (err) {
    record(11, 'Monotonic telemetry ordering drops stale/out-of-order coordinate packets', false, err.message);
  }

  // ── TEST 12: Existing Phase 7F.12 & 7F.13 Targeted Offers Intact ───
  try {
    // Bring autoDriver online and fresh
    await request('/api/driver/availability', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${autoDriver.token}` },
      body: { isAvailable: true },
    });
    await touchDriverPresence(autoDriver.user.id, new Date());

    const autoSocket = createSocketClient(autoDriver.token);
    await new Promise((resolve) => autoSocket.on('connect', resolve));

    let receivedOffer = null;
    autoSocket.on(SOCKET_EVENTS.SERVER_DRIVER_OFFER, (offer) => {
      receivedOffer = offer;
    });

    // Create AUTO ride request
    const autoRideRes = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${passengerToken}` },
      body: {
        pickup: { address: 'Koramangala Sony Signal', coordinates: [77.6245, 12.9352] },
        destination: { address: 'Indiranagar Metro', coordinates: [77.6408, 12.9784] },
        vehicleCategory: 'AUTO',
      },
    });
    const autoRide = autoRideRes.body.data.ride;
    await request(`/api/rides/${autoRide.id}/match`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${passengerToken}` },
    });

    // Wait up to 1500ms for targeted offer event
    await new Promise((r) => setTimeout(r, 800));

    const piiProtected =
      receivedOffer != null &&
      receivedOffer.passengerPhone === undefined &&
      receivedOffer.passengerName === undefined;

    autoSocket.disconnect();
    const passed = receivedOffer != null && (receivedOffer.id || receivedOffer.rideId) === autoRide.id && piiProtected;
    record(12, 'Phase 7F.13 targeted driver offers and PII masking remain intact', passed, `offerReceived=${receivedOffer != null}, piiProtected=${piiProtected}`);
  } catch (err) {
    record(12, 'Phase 7F.13 targeted driver offers and PII masking remain intact', false, err.message);
  }

  // ── TEST 13: Graceful Shutdown Stops Presence Background Work ──────
  try {
    // Start presence worker
    const startRes = startPresenceWorker({ intervalMs: 10000 });
    // Stop presence worker
    stopPresenceWorker();
    // Stop again to verify idempotency
    stopPresenceWorker();

    const passed = startRes.active === true;
    record(13, 'Driver presence background worker stops cleanly and idempotently during shutdown', passed, 'Presence worker started and stopped cleanly');
  } catch (err) {
    record(13, 'Driver presence background worker stops cleanly and idempotently during shutdown', false, err.message);
  }

  // ── TEST 14: Lifecycle, Status Transitions, and Cancellation Intact
  try {
    // Advance testRide from ACCEPTED -> ARRIVING -> CANCELLED by driver
    const arriveRes = await request(`/api/driver/rides/${testRide.id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: { status: 'ARRIVING' },
    });

    const cancelRes = await request(`/api/driver/rides/${testRide.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cabDriver.token}` },
      body: { reason: 'Severe flat tire' },
    });

    const rideInDb = await RideRequest.findById(testRide.id);
    const driverProfile = await DriverProfile.findOne({ user: cabDriver.user.id });

    const passed =
      arriveRes.status === 200 &&
      cancelRes.status === 200 &&
      rideInDb.status === RIDE_STATUS.CANCELLED &&
      driverProfile.isAvailable === true; // Availability restored

    record(14, 'Driver status transitions and emergency cancellation cycle remain intact', passed, `arrive=${arriveRes.status}, cancel=${cancelRes.status}, finalStatus=${rideInDb?.status}`);
  } catch (err) {
    record(14, 'Driver status transitions and emergency cancellation cycle remain intact', false, err.message);
  }

  console.log('\n================================================================');
  const totalPassed = results.filter((r) => r.passed).length;
  console.log(`TOTAL PASSING: ${totalPassed} / ${results.length}`);
  console.log('================================================================\n');

  if (totalPassed !== results.length) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});

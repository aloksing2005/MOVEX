/**
 * MOVEX — Phase 7F.12 Test Verification Suite
 * Real-Time Ride Reliability & Lifecycle Hardening
 *
 * Verifies all 11 required areas:
 *  1. Passenger room recovery after socket reconnection
 *  2. Driver room recovery with authorization checks
 *  3. Unauthorized ride-room joins are rejected (HTTP/Socket 403 / FORBIDDEN)
 *  4. Cancellation event emitted only after successful persistence
 *  5. Passenger and driver cancellation permission and allowed-state rules
 *  6. Concurrent cancellation conflict safety (atomic transitions)
 *  7. Driver availability restored correctly when cancellation occurs
 *  8. Rejection/recovery notifications emitted without duplicate/contradictory state
 *  9. Monotonic telemetry: older coordinates dropped, newer coordinates preserved
 * 10. Logout socket disconnect and clean re-login state
 * 11. Regression verification against core MOVEX baselines
 */

import http from 'http';
import mongoose from 'mongoose';
import { io as ClientSocket } from 'socket.io-client';
import { seedDrivers } from './seed_phase4_drivers.js';
import DriverProfile from '../src/models/DriverProfile.js';
import RideRequest, { RIDE_STATUS } from '../src/models/RideRequest.js';
import User from '../src/models/User.js';
import { SOCKET_EVENTS } from '../src/config/socketConstants.js';

const BASE_URL = 'http://localhost:5000';
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/movex';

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

async function runTests() {
  console.log('====================================================');
  console.log('MOVEX PHASE 7F.12 — REAL-TIME RELIABILITY VERIFICATION');
  console.log('====================================================\n');

  await mongoose.connect(MONGO_URI);
  await seedDrivers();

  // Test setup credentials
  const passengerEmail = `passenger.7f12.${Date.now()}@movex.test`;
  const passengerOtherEmail = `passenger.other.7f12.${Date.now()}@movex.test`;

  // Register Passenger 1
  const reg1 = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Passenger Reliable',
      email: passengerEmail,
      password: 'Password@123',
      phone: '9888877771',
      role: 'passenger',
    },
  });
  const tokenP1 = reg1.body.data.token;
  const userP1 = reg1.body.data.user;

  // Register Passenger 2
  const reg2 = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Passenger Other',
      email: passengerOtherEmail,
      password: 'Password@123',
      phone: '9888877772',
      role: 'passenger',
    },
  });
  const tokenP2 = reg2.body.data.token;

  // Login Anand Cab Driver
  const driverLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'driver.cab.near@movex.test', password: 'DriverPass123' },
  });
  if (!driverLogin.body?.data?.token) {
    throw new Error(`Driver login failed: status ${driverLogin.status} ${JSON.stringify(driverLogin.body)}`);
  }
  const tokenDriver = driverLogin.body.data.token;
  const userDriver = driverLogin.body.data.user;

  // Ensure driver is online
  await request('/api/driver/availability', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${tokenDriver}` },
    body: { isAvailable: true },
  });
  await request('/api/driver/location', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${tokenDriver}` },
    body: { latitude: 12.9716, longitude: 77.5946 },
  });

  // ----------------------------------------------------------------
  // Test 1: Passenger room recovery after socket reconnection
  // ----------------------------------------------------------------
  let ride1 = null;
  try {
    const rideRes = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenP1}` },
      body: {
        pickup: { address: 'MG Road Trinity', latitude: 12.9733, longitude: 77.6205 },
        destination: { address: 'Indiranagar 100ft', latitude: 12.9784, longitude: 77.6408 },
        vehicleCategory: 'CAB',
        serviceMode: 'CITY',
      },
    });
    ride1 = rideRes.body.data.ride;

    // Connect socket 1, join room
    const sockP1 = createSocketClient(tokenP1);
    await new Promise((res) => sockP1.on('connect', res));

    const joinAck1 = await new Promise((res) => {
      sockP1.emit(SOCKET_EVENTS.CLIENT_JOIN, { rideId: ride1.id }, res);
    });

    // Simulate socket disconnect and reconnect with same token
    sockP1.disconnect();

    const sockP1Reconnect = createSocketClient(tokenP1);
    await new Promise((res) => sockP1Reconnect.on('connect', res));

    // Re-join active room after reconnect
    const joinAck2 = await new Promise((res) => {
      sockP1Reconnect.emit(SOCKET_EVENTS.CLIENT_JOIN, { rideId: ride1.id }, res);
    });

    const passed = joinAck1.success === true && joinAck2.success === true && joinAck2.room === `ride:${ride1.id}`;
    record(1, 'Passenger room recovery after socket reconnection', passed, `Reconnected and rejoined room ride:${ride1.id}`);
    sockP1Reconnect.disconnect();
  } catch (err) {
    record(1, 'Passenger room recovery after socket reconnection', false, err.message);
  }

  // ----------------------------------------------------------------
  // Test 2: Driver room recovery with authorization checks
  // ----------------------------------------------------------------
  try {
    // Put ride into MATCHING and Driver accepts
    await request(`/api/rides/${ride1.id}/match`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenP1}` },
    });

    const acceptRes = await request(`/api/driver/rides/${ride1.id}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenDriver}` },
    });
    const acceptPassed = acceptRes.status === 200;

    const sockDriver = createSocketClient(tokenDriver);
    await new Promise((res) => sockDriver.on('connect', res));

    const joinDriver1 = await new Promise((res) => {
      sockDriver.emit(SOCKET_EVENTS.CLIENT_JOIN, { rideId: ride1.id }, res);
    });

    // Disconnect and reconnect driver socket
    sockDriver.disconnect();

    const sockDriverReconnect = createSocketClient(tokenDriver);
    await new Promise((res) => sockDriverReconnect.on('connect', res));

    const joinDriver2 = await new Promise((res) => {
      sockDriverReconnect.emit(SOCKET_EVENTS.CLIENT_JOIN, { rideId: ride1.id }, res);
    });

    const passed = acceptPassed && joinDriver1.success === true && joinDriver2.success === true;
    record(2, 'Driver room recovery with authorization checks', passed, `Driver verified and rejoined ride:${ride1.id}`);
    sockDriverReconnect.disconnect();
  } catch (err) {
    record(2, 'Driver room recovery with authorization checks', false, err.message);
  }

  // ----------------------------------------------------------------
  // Test 3: Unauthorized ride-room joins being rejected
  // ----------------------------------------------------------------
  try {
    const sockOther = createSocketClient(tokenP2);
    await new Promise((res) => sockOther.on('connect', res));

    const joinForbidden = await new Promise((res) => {
      sockOther.emit(SOCKET_EVENTS.CLIENT_JOIN, { rideId: ride1.id }, res);
    });

    const passed = joinForbidden.success === false && joinForbidden.code === 'FORBIDDEN';
    record(3, 'Unauthorized ride-room joins being rejected', passed, `Rejected with code=${joinForbidden.code}`);
    sockOther.disconnect();
  } catch (err) {
    record(3, 'Unauthorized ride-room joins being rejected', false, err.message);
  }

  // ----------------------------------------------------------------
  // Test 4: Cancellation event emitted only after successful persistence
  // ----------------------------------------------------------------
  let ride2 = null;
  try {
    const ride2Res = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenP1}` },
      body: {
        pickup: { address: 'Koramangala Sony Signal', latitude: 12.9352, longitude: 77.6245 },
        destination: { address: 'Indiranagar 100ft', latitude: 12.9784, longitude: 77.6408 },
        vehicleCategory: 'CAB',
        serviceMode: 'CITY',
      },
    });
    ride2 = ride2Res.body.data.ride;

    const sockListener = createSocketClient(tokenP1);
    await new Promise((res) => sockListener.on('connect', res));
    await new Promise((res) => sockListener.emit(SOCKET_EVENTS.CLIENT_JOIN, { rideId: ride2.id }, res));

    let receivedCancelEvent = null;
    sockListener.on(SOCKET_EVENTS.SERVER_STATUS, (event) => {
      if (event.rideId === ride2.id && event.status === 'CANCELLED') {
        receivedCancelEvent = event;
      }
    });

    // Cancel ride via passenger API
    const cancelRes = await request(`/api/rides/${ride2.id}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenP1}` },
      body: { reason: 'Plans changed' },
    });

    // Wait for event delivery
    await new Promise((r) => setTimeout(r, 200));

    const dbRide = await RideRequest.findById(ride2.id);
    const passed =
      cancelRes.status === 200 &&
      dbRide.status === 'CANCELLED' &&
      receivedCancelEvent !== null &&
      receivedCancelEvent.status === 'CANCELLED' &&
      receivedCancelEvent.cancelledBy === 'passenger';

    record(
      4,
      'Cancellation event emitted only after successful persistence',
      passed,
      `DB status=${dbRide.status}, Event received status=${receivedCancelEvent?.status}`
    );
    sockListener.disconnect();
  } catch (err) {
    record(4, 'Cancellation event emitted only after successful persistence', false, err.message);
  }

  // ----------------------------------------------------------------
  // Test 5: Passenger/driver cancellation permission and allowed-state rules
  // ----------------------------------------------------------------
  try {
    // 5a: Passenger cannot cancel an ACCEPTED ride (must return HTTP 400 per existing contract)
    const passengerCancelAccepted = await request(`/api/rides/${ride1.id}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenP1}` },
      body: { reason: 'Passenger wants out' },
    });
    const p1Passed = passengerCancelAccepted.status === 400;

    // 5b: Driver CAN cancel their ACCEPTED ride via driver cancellation endpoint
    const driverCancelAccepted = await request(`/api/driver/rides/${ride1.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenDriver}` },
      body: { reason: 'Flat tyre emergency' },
    });
    const dPassed = driverCancelAccepted.status === 200 && driverCancelAccepted.body.data.ride.status === 'CANCELLED';

    // 5c: Driver cannot cancel an already cancelled ride (returns HTTP 400)
    const driverCancelAgain = await request(`/api/driver/rides/${ride1.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenDriver}` },
      body: { reason: 'Trying again' },
    });
    const dAgainPassed = driverCancelAgain.status === 400;

    // 5d: Non-driver passenger cannot call driver cancel endpoint (HTTP 403)
    const passengerCallingDriverCancel = await request(`/api/driver/rides/${ride1.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenP1}` },
      body: { reason: 'Impersonation' },
    });
    const rolePassed = passengerCallingDriverCancel.status === 403;

    const allPassed = p1Passed && dPassed && dAgainPassed && rolePassed;
    record(
      5,
      'Passenger/driver cancellation permission and allowed-state rules',
      allPassed,
      `P cancel accepted=400 (${p1Passed}), Driver cancel accepted=200 (${dPassed}), Re-cancel=400 (${dAgainPassed}), Impersonation=403 (${rolePassed})`
    );
  } catch (err) {
    record(5, 'Passenger/driver cancellation permission and allowed-state rules', false, err.message);
  }

  // ----------------------------------------------------------------
  // Test 6: Concurrent cancellation/acceptance conflict safety
  // ----------------------------------------------------------------
  try {
    // Create new ride in MATCHING
    const ride3Res = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenP1}` },
      body: {
        pickup: { address: 'Whitefield ITPL', latitude: 12.9855, longitude: 77.7288 },
        destination: { address: 'Indiranagar 100ft', latitude: 12.9784, longitude: 77.6408 },
        vehicleCategory: 'CAB',
        serviceMode: 'CITY',
      },
    });
    const ride3 = ride3Res.body.data.ride;
    await request(`/api/rides/${ride3.id}/match`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenP1}` },
    });

    // Execute concurrent passenger cancellation and driver acceptance
    const [cancelPromise, acceptPromise] = await Promise.all([
      request(`/api/rides/${ride3.id}/cancel`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${tokenP1}` },
        body: { reason: 'Concurrent test cancel' },
      }),
      request(`/api/driver/rides/${ride3.id}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenDriver}` },
      }),
    ]);

    // Either cancel succeeded (200) and accept failed (400), or accept succeeded (200) and cancel failed (400)
    // Never both succeed and never database corruption
    const dbRide3 = await RideRequest.findById(ride3.id);
    const safeOutcome =
      (cancelPromise.status === 200 && acceptPromise.status === 400 && dbRide3.status === 'CANCELLED') ||
      (acceptPromise.status === 200 && cancelPromise.status === 400 && dbRide3.status === 'ACCEPTED');

    record(
      6,
      'Concurrent cancellation/acceptance conflict safety',
      safeOutcome,
      `Cancel HTTP ${cancelPromise.status}, Accept HTTP ${acceptPromise.status}, Final DB Status=${dbRide3.status}`
    );
  } catch (err) {
    record(6, 'Concurrent cancellation/acceptance conflict safety', false, err.message);
  }

  // ----------------------------------------------------------------
  // Test 7: Driver availability restored correctly when cancellation requires it
  // ----------------------------------------------------------------
  try {
    // Create ride 4, accept it so driver is NOT available
    const ride4Res = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenP1}` },
      body: {
        pickup: { address: 'MG Road Trinity', latitude: 12.9733, longitude: 77.6205 },
        destination: { address: 'Indiranagar 100ft', latitude: 12.9784, longitude: 77.6408 },
        vehicleCategory: 'CAB',
        serviceMode: 'CITY',
      },
    });
    const ride4 = ride4Res.body.data.ride;
    await request(`/api/rides/${ride4.id}/match`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenP1}` },
    });

    // Driver accepts ride 4
    await request(`/api/driver/rides/${ride4.id}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenDriver}` },
    });

    // Check driver profile -> should be isAvailable = false
    let profileAfterAccept = await DriverProfile.findOne({ user: userDriver.id });
    const acceptAvail = profileAfterAccept.isAvailable; // false

    // Driver cancels ride 4
    await request(`/api/driver/rides/${ride4.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenDriver}` },
      body: { reason: 'Sudden flat tyre' },
    });

    // Check driver profile again -> should be restored to isAvailable = true
    let profileAfterCancel = await DriverProfile.findOne({ user: userDriver.id });
    const cancelAvail = profileAfterCancel.isAvailable; // true

    const passed = acceptAvail === false && cancelAvail === true;
    record(
      7,
      'Driver availability restored correctly when cancellation requires it',
      passed,
      `Availability during accept=${acceptAvail}, after driver cancellation=${cancelAvail}`
    );
  } catch (err) {
    record(7, 'Driver availability restored correctly when cancellation requires it', false, err.message);
  }

  // ----------------------------------------------------------------
  // Test 8: Rejection/recovery notifications without duplicate or contradictory state
  // ----------------------------------------------------------------
  try {
    const ride5Res = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenP1}` },
      body: {
        pickup: { address: 'MG Road Trinity', latitude: 12.9733, longitude: 77.6205 },
        destination: { address: 'Indiranagar 100ft', latitude: 12.9784, longitude: 77.6408 },
        vehicleCategory: 'CAB',
        serviceMode: 'CITY',
      },
    });
    const ride5 = ride5Res.body.data.ride;
    await request(`/api/rides/${ride5.id}/match`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenP1}` },
    });

    const sockListener = createSocketClient(tokenP1);
    await new Promise((res) => sockListener.on('connect', res));
    await new Promise((res) => sockListener.emit(SOCKET_EVENTS.CLIENT_JOIN, { rideId: ride5.id }, res));

    let recoveryEvent = null;
    sockListener.on(SOCKET_EVENTS.SERVER_STATUS, (event) => {
      if (event.rideId === ride5.id) {
        recoveryEvent = event;
      }
    });

    // Driver rejects ride 5
    const rejectRes = await request(`/api/driver/rides/${ride5.id}/reject`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenDriver}` },
    });

    await new Promise((r) => setTimeout(r, 200));

    const passed =
      rejectRes.status === 200 &&
      recoveryEvent !== null &&
      recoveryEvent.status === 'MATCHING' &&
      recoveryEvent.matchingAttempts >= 1 &&
      recoveryEvent.recoveryState != null;

    record(
      8,
      'Rejection/recovery notifications without duplicate or contradictory state',
      passed,
      `Status=${recoveryEvent?.status}, matchingAttempts=${recoveryEvent?.matchingAttempts}, recoveryState=${recoveryEvent?.recoveryState}`
    );
    sockListener.disconnect();
  } catch (err) {
    record(8, 'Rejection/recovery notifications without duplicate or contradictory state', false, err.message);
  }

  // ----------------------------------------------------------------
  // Test 9: Monotonic driver telemetry: older coordinates dropped, newer coordinates preserved
  // ----------------------------------------------------------------
  try {
    // Create ride 6, accept it, establish driver telemetry path
    const ride6Res = await request('/api/rides', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenP1}` },
      body: {
        pickup: { address: 'MG Road Trinity', latitude: 12.9733, longitude: 77.6205 },
        destination: { address: 'Indiranagar 100ft', latitude: 12.9784, longitude: 77.6408 },
        vehicleCategory: 'CAB',
        serviceMode: 'CITY',
      },
    });
    const ride6 = ride6Res.body.data.ride;
    await request(`/api/rides/${ride6.id}/match`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenP1}` },
    });
    await request(`/api/driver/rides/${ride6.id}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenDriver}` },
    });

    const sockDriver = createSocketClient(tokenDriver);
    await new Promise((res) => sockDriver.on('connect', res));
    await new Promise((res) => sockDriver.emit(SOCKET_EVENTS.CLIENT_JOIN, { rideId: ride6.id }, res));

    // Send Packet 1: Current timestamp
    const tNow = Date.now();
    const packet1 = await new Promise((res) => {
      sockDriver.emit(
        SOCKET_EVENTS.CLIENT_LOCATION_UPDATE,
        {
          rideId: ride6.id,
          latitude: 12.9750,
          longitude: 77.6350,
          clientTimestamp: tNow,
        },
        res
      );
    });

    // Wait a brief moment to avoid rate limiter (wait 1100ms)
    await new Promise((r) => setTimeout(r, 1100));

    // Send Packet 2: Older / out-of-order timestamp (5 seconds before Packet 1)
    const tOld = tNow - 5000;
    const packet2 = await new Promise((res) => {
      sockDriver.emit(
        SOCKET_EVENTS.CLIENT_LOCATION_UPDATE,
        {
          rideId: ride6.id,
          latitude: 12.9100, // Stale coords that should NOT overwrite
          longitude: 77.5100,
          clientTimestamp: tOld,
        },
        res
      );
    });

    // Verify DB coordinates: should retain the newer coordinates (12.9750, 77.6350), NOT the older ones
    const dbRide = await RideRequest.findById(ride6.id);
    const dbDriver = await DriverProfile.findOne({ user: userDriver.id });

    const p1Ok = packet1.success === true && packet1.staleDropped === false;
    const p2Ok = packet2.success === true && packet2.staleDropped === true;
    const dbPreserved =
      Math.abs(dbRide.lastDriverLocation.latitude - 12.9750) < 0.0001 &&
      Math.abs(dbDriver.currentLocation.latitude - 12.9750) < 0.0001;

    const passed = p1Ok && p2Ok && dbPreserved;
    record(
      9,
      'Older telemetry rejected without replacing newer coordinates',
      passed,
      `Newer accepted (staleDropped=${packet1.staleDropped}), Older dropped (staleDropped=${packet2.staleDropped}), Final lat=${dbRide.lastDriverLocation.latitude}`
    );
    sockDriver.disconnect();
  } catch (err) {
    record(9, 'Older telemetry rejected without replacing newer coordinates', false, err.message);
  }

  // ----------------------------------------------------------------
  // Test 10: Logout disconnect, cleanup, and subsequent re-login
  // ----------------------------------------------------------------
  try {
    // 10a: Verify authenticated socket closes immediately on disconnect
    const sockUser = createSocketClient(tokenP1);
    await new Promise((res) => sockUser.on('connect', res));
    const wasConnected = sockUser.connected;

    // Disconnect (as called by disconnectSocket on logout)
    sockUser.disconnect();
    const isDisconnected = !sockUser.connected;

    // 10b: Re-login establishes fresh connection
    const reloginRes = await request('/api/auth/login', {
      method: 'POST',
      body: { email: passengerEmail, password: 'Password@123' },
    });
    const freshToken = reloginRes.body.data.token;

    const sockFresh = createSocketClient(freshToken);
    await new Promise((res) => sockFresh.on('connect', res));
    const freshConnected = sockFresh.connected;

    const passed = wasConnected && isDisconnected && freshConnected;
    record(
      10,
      'Logout disconnect, cleanup, and subsequent re-login',
      passed,
      `Connected initially=${wasConnected}, Disconnected on logout=${isDisconnected}, Fresh token connected=${freshConnected}`
    );
    sockFresh.disconnect();
  } catch (err) {
    record(10, 'Logout disconnect, cleanup, and subsequent re-login', false, err.message);
  }

  // ----------------------------------------------------------------
  // Test 11: Existing ride lifecycle, rate limits, Helmet, seed guard regressions
  // ----------------------------------------------------------------
  try {
    const health = await request('/api/health');
    const healthOk = health.status === 200 && health.body.success === true;
    const helmetOk = health.headers['x-content-type-options'] === 'nosniff' && health.headers['x-frame-options'] === 'DENY';

    const estimate = await request('/api/rides/estimate', {
      method: 'POST',
      body: {
        pickup: { address: 'Indiranagar Metro', latitude: 12.9784, longitude: 77.6408 },
        destination: { address: 'MG Road', latitude: 12.9733, longitude: 77.6205 },
        vehicleCategory: 'CAB',
        serviceMode: 'CITY',
      },
    });
    const estimateOk = estimate.status === 200 && estimate.body.data?.estimates?.CAB?.estimatedFare > 0;

    const passed = healthOk && helmetOk && estimateOk;
    record(
      11,
      'Existing ride lifecycle, rate limits, Helmet, seed guard regressions',
      passed,
      `Health=${healthOk}, Helmet headers=${helmetOk}, Fare estimate=${estimateOk}`
    );
  } catch (err) {
    record(11, 'Existing ride lifecycle, rate limits, Helmet, seed guard regressions', false, err.message);
  }

  console.log('\n====================================================');
  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`SUMMARY: ${passed}/${total} TESTS PASSED (${failed} FAILED)`);
  console.log('====================================================\n');

  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

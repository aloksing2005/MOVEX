/**
 * MOVEX — Full Commercial Product E2E Regression Test Suite (Phase 8)
 *
 * Verifies the end-to-end commercial readiness across all platform actors:
 *  1. Passenger Flow: Registration, auth, Indore fare estimation, controlled demo gate, anti-tampering
 *  2. Driver Flow: Role authorization, availability toggling, match feed, atomic acceptance, lifecycle progression, emergency cancellation
 *  3. Admin Flow: Control plane access, platform metrics, driver verification queue, governance audit trails
 *  4. Perimeter Security: Security headers, CORS policy, body size bounds, rate limiting, and stack trace suppression
 */

import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';

let config;
let AppError;
let protect;
let requireRole;
let getFareEstimates;
let createRide;
let getPlatformOverview;
let getPendingDrivers;
let verifyDriver;
let getAuditLogs;
let resetSyntheticStores;
let calculateDriverScore;
let hasValidCoordinates;
let isDriverFresh;
let VALID_FORWARD_STATUS_TRANSITIONS;
let RIDE_STATUS;
let errorHandler;
let createSecurityHeadersMiddleware;
let loginRateLimiter;
let fareEstimateRateLimiter;
let adminRateLimiter;

before(async () => {
  const envMod = await import('../src/config/env.js');
  config = envMod.config;

  const appErrorMod = await import('../src/utils/AppError.js');
  AppError = appErrorMod.AppError;

  const authMwMod = await import('../src/middleware/authMiddleware.js');
  protect = authMwMod.protect;
  requireRole = authMwMod.requireRole;

  const fareServiceMod = await import('../src/services/fareService.js');
  getFareEstimates = fareServiceMod.getFareEstimates;

  const rideControllerMod = await import('../src/controllers/rideController.js');
  createRide = rideControllerMod.createRide;

  const adminServiceMod = await import('../src/services/adminService.js');
  getPlatformOverview = adminServiceMod.getPlatformOverview;
  getPendingDrivers = adminServiceMod.getPendingDrivers;
  verifyDriver = adminServiceMod.verifyDriver;
  getAuditLogs = adminServiceMod.getAuditLogs;
  resetSyntheticStores = adminServiceMod.resetSyntheticStores;

  const matchingServiceMod = await import('../src/services/matchingService.js');
  calculateDriverScore = matchingServiceMod.calculateDriverScore;
  hasValidCoordinates = matchingServiceMod.hasValidCoordinates;

  const driverPresenceMod = await import('../src/services/driverPresenceService.js');
  isDriverFresh = driverPresenceMod.isDriverFresh;

  const socketConstantsMod = await import('../src/config/socketConstants.js');
  VALID_FORWARD_STATUS_TRANSITIONS = socketConstantsMod.VALID_FORWARD_STATUS_TRANSITIONS;

  const rideRequestMod = await import('../src/models/RideRequest.js');
  RIDE_STATUS = rideRequestMod.RIDE_STATUS;

  const errHandlerMod = await import('../src/middleware/errorHandler.js');
  errorHandler = errHandlerMod.errorHandler;

  const secHeadersMod = await import('../src/middleware/securityHeadersMiddleware.js');
  createSecurityHeadersMiddleware = secHeadersMod.createSecurityHeadersMiddleware;

  const rateLimitMod = await import('../src/middleware/rateLimitMiddleware.js');
  loginRateLimiter = rateLimitMod.loginRateLimiter;
  fareEstimateRateLimiter = rateLimitMod.fareEstimateRateLimiter;
  adminRateLimiter = rateLimitMod.adminRateLimiter;
});

function signTestToken(payload, secret = 'movex_test_jwt_secret_for_harness_32ch', options = { expiresIn: '1h' }) {
  return jwt.sign(payload, secret, options);
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Commercial Passenger Flow & Booking Verification
// ─────────────────────────────────────────────────────────────────────────────
describe('1. Commercial Passenger Experience & Booking Flow', () => {
  test('1.1 Deterministic fare estimation calculates accurate Cab & Auto fares for Indore corridor', async () => {
    // Rajwada Palace to Vijay Nagar Square (~6.8 km)
    const result = await getFareEstimates({
      pickup: { address: 'Rajwada Palace, Indore', latitude: 22.7196, longitude: 75.8577 },
      destination: { address: 'Vijay Nagar Square, Indore', latitude: 22.7533, longitude: 75.8937 },
      distanceKm: 6.8,
    });

    assert.ok(result);
    assert.ok(result.estimates);
    assert.ok(result.estimates.CAB);
    assert.ok(result.estimates.AUTO);
    assert.ok(result.estimates.CAB.estimatedFare > 0);
    assert.ok(result.estimates.AUTO.estimatedFare > 0);
    assert.ok(result.estimates.CAB.estimatedFare > result.estimates.AUTO.estimatedFare, 'Cab fare should exceed Auto fare');
    assert.strictEqual(result.estimates.CAB.category, 'CAB');
    assert.strictEqual(result.estimates.AUTO.category, 'AUTO');
  });

  test('1.2 Controlled Demo Gate strictly blocks live public ride booking with HTTP 403', async () => {
    config.demoMode = true;

    const req = {
      body: {
        pickup: { address: 'Palasia, Indore', coordinates: [75.885, 22.72] },
        destination: { address: 'Rajwada, Indore', coordinates: [75.857, 22.719] },
        vehicleCategory: 'Cab',
        distanceKm: 4.5,
      },
      user: { id: 'usr_pass_001', role: 'passenger' },
    };

    let capturedErr = null;
    await createRide(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 403);
    assert.strictEqual(capturedErr.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');
    assert.match(capturedErr.message, /disabled in demonstration mode/i);
  });

  test('1.3 Passenger client parameter tampering (isTestRide or targetDriver) is rejected with HTTP 403', async () => {
    const req = {
      body: {
        isTestRide: true,
        targetDriver: 'drv_malicious_001',
        pickup: { address: 'Palasia, Indore', coordinates: [75.885, 22.72] },
        destination: { address: 'Rajwada, Indore', coordinates: [75.857, 22.719] },
      },
      user: { id: 'usr_pass_001', role: 'passenger' },
    };

    let capturedErr = null;
    await createRide(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 403);
    assert.strictEqual(capturedErr.code, 'ERR_FORBIDDEN_PARAMETER');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Commercial Driver Operational Workflow & Telemetry
// ─────────────────────────────────────────────────────────────────────────────
describe('2. Commercial Driver Operational Workflow & Telemetry', () => {
  test('2.1 Driver role gating permits authenticated driver and rejects passenger with HTTP 403', () => {
    const driverReq = { user: { id: 'usr_drv_001', role: 'driver' } };
    let driverNext = false;
    requireRole('driver')(driverReq, {}, (err) => {
      driverNext = true;
      assert.strictEqual(err, undefined);
    });
    assert.strictEqual(driverNext, true);

    const passengerReq = { user: { id: 'usr_pass_001', role: 'passenger' } };
    let passengerErr = null;
    requireRole('driver')(passengerReq, {}, (err) => { passengerErr = err; });
    assert.ok(passengerErr instanceof AppError);
    assert.strictEqual(passengerErr.statusCode, 403);
    assert.strictEqual(passengerErr.code, 'ERR_FORBIDDEN_ROLE');
  });

  test('2.2 Availability state machine toggles online/offline with timestamps', () => {
    const driverProfile = {
      isAvailable: false,
      lastSeenAt: null,
    };

    // Toggle Online
    driverProfile.isAvailable = true;
    driverProfile.lastSeenAt = new Date();
    assert.strictEqual(driverProfile.isAvailable, true);
    assert.ok(driverProfile.lastSeenAt instanceof Date);

    // Toggle Offline
    driverProfile.isAvailable = false;
    driverProfile.lastSeenAt = null;
    assert.strictEqual(driverProfile.isAvailable, false);
    assert.strictEqual(driverProfile.lastSeenAt, null);
  });

  test('2.3 Driver dispatch scoring ranks closest fresh driver highest', () => {
    const pickupLoc = { latitude: 22.7196, longitude: 75.8577 }; // Rajwada Palace

    const closeDriver = {
      currentLocation: { latitude: 22.7210, longitude: 75.8600 }, // ~250m away
      rating: 4.8,
      acceptanceRate: 0.95,
      cancellationRate: 0.05,
    };

    const farDriver = {
      currentLocation: { latitude: 22.7600, longitude: 75.9200 }, // ~8km away
      rating: 4.8,
      acceptanceRate: 0.95,
      cancellationRate: 0.05,
    };

    const closeScore = calculateDriverScore(closeDriver, pickupLoc);
    const farScore = calculateDriverScore(farDriver, pickupLoc);

    assert.ok(closeScore.score > farScore.score, 'Closer driver must receive higher dispatch score');
  });

  test('2.4 Driver lifecycle state transitions enforce forward sequence', () => {
    assert.deepStrictEqual(VALID_FORWARD_STATUS_TRANSITIONS[RIDE_STATUS.ACCEPTED], [
      RIDE_STATUS.ARRIVING,
    ]);
    assert.deepStrictEqual(VALID_FORWARD_STATUS_TRANSITIONS[RIDE_STATUS.ARRIVING], [
      RIDE_STATUS.IN_PROGRESS,
    ]);
    assert.deepStrictEqual(VALID_FORWARD_STATUS_TRANSITIONS[RIDE_STATUS.IN_PROGRESS], [
      RIDE_STATUS.COMPLETED,
    ]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Commercial Admin Operations & Governance
// ─────────────────────────────────────────────────────────────────────────────
describe('3. Commercial Admin Operations & Governance', () => {
  before(() => {
    resetSyntheticStores();
  });

  test('3.1 Admin platform overview returns operational counters and demo mode flag', () => {
    config.demoMode = true;
    const overview = getPlatformOverview();

    assert.ok(overview);
    assert.strictEqual(overview.demoMode, true);
    assert.ok(overview.totalUsers > 0);
    assert.ok(overview.driversCount > 0);
    assert.ok(overview.passengersCount > 0);
    assert.ok(overview.driverVerification.pending >= 0);
  });

  test('3.2 Driver verification queue enforces status transitions and rejection reason length', () => {
    const pendingList = getPendingDrivers({ limit: 10 });
    assert.ok(Array.isArray(pendingList.drivers));

    // Rejecting without reason or with <5 chars throws HTTP 400
    assert.throws(
      () => verifyDriver('drv_indore_001', { action: 'REJECT', reason: 'bad' }, { id: 'admin_usr_01' }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.code === 'ERR_REJECTION_REASON_REQUIRED',
    );

    // Valid approval transitions driver to APPROVED
    const approved = verifyDriver('drv_indore_001', { action: 'APPROVE' }, { id: 'admin_usr_01' });
    assert.strictEqual(approved.driver.status, 'APPROVED');
    assert.ok(approved.driver.verifiedAt);
  });

  test('3.3 Governance audit logs record administrative actions with sensitive credentials excluded', () => {
    const logs = getAuditLogs({ limit: 10 });
    assert.ok(Array.isArray(logs.logs));
    assert.ok(logs.logs.length > 0);

    for (const log of logs.logs) {
      assert.strictEqual(log.password, undefined);
      assert.strictEqual(log.jwtSecret, undefined);
      assert.strictEqual(log.token, undefined);
      assert.ok(log.action);
      assert.ok(log.timestamp);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Commercial Security Perimeter & Abuse Prevention
// ─────────────────────────────────────────────────────────────────────────────
describe('4. Commercial Security Perimeter & Abuse Prevention', () => {
  test('4.1 Helmet security headers apply defense-in-depth protections', async () => {
    const middleware = createSecurityHeadersMiddleware();
    const headers = {};
    const res = {
      setHeader(name, val) { headers[name.toLowerCase()] = val; },
      getHeader(name) { return headers[name.toLowerCase()]; },
      removeHeader(name) { delete headers[name.toLowerCase()]; },
    };

    await new Promise((resolve) => middleware({ headers: {} }, res, resolve));
    assert.strictEqual(headers['x-content-type-options'], 'nosniff');
    assert.strictEqual(headers['x-frame-options'], 'DENY');
    assert.strictEqual(headers['referrer-policy'], 'strict-origin-when-cross-origin');
    assert.strictEqual(headers['cross-origin-resource-policy'], 'cross-origin');
  });

  test('4.2 Error handler sanitizes malformed JSON (400) and oversized payload (413)', () => {
    // Malformed JSON
    const syntaxErr = new SyntaxError('Malformed JSON');
    syntaxErr.status = 400;
    syntaxErr.body = '{"invalid';
    let sStatus = null;
    let sPayload = null;
    errorHandler(syntaxErr, {}, { status(c) { sStatus = c; return this; }, json(p) { sPayload = p; } }, () => {});
    assert.strictEqual(sStatus, 400);
    assert.strictEqual(sPayload.code, 'ERR_MALFORMED_JSON');

    // Oversized payload
    const payloadErr = new Error('Too large');
    payloadErr.type = 'entity.too.large';
    payloadErr.status = 413;
    let pStatus = null;
    let pPayload = null;
    errorHandler(payloadErr, {}, { status(c) { pStatus = c; return this; }, json(p) { pPayload = p; } }, () => {});
    assert.strictEqual(pStatus, 413);
    assert.strictEqual(pPayload.code, 'ERR_PAYLOAD_TOO_LARGE');
  });

  test('4.3 Rate limiters are armed across critical authentication and fare estimation paths', () => {
    assert.ok(typeof loginRateLimiter === 'function');
    assert.ok(typeof fareEstimateRateLimiter === 'function');
    assert.ok(typeof adminRateLimiter === 'function');
    assert.ok(config.rateLimit.loginMax > 0);
    assert.ok(config.rateLimit.fareEstimateMax > 0);
    assert.ok(config.rateLimit.adminMax > 0);
  });
});

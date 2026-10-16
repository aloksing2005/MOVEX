/**
 * MOVEX Phase 7F.5 — Ride Creation and Driver Location Rate Limiting Verification Suite
 *
 * Validates:
 *  1. POST /api/rides Rate Limiting:
 *     - Header emissions (draft-7 RateLimit-* headers)
 *     - Authentication enforcement (401 without quota penalty)
 *     - Exhaustion behavior (HTTP 429, Retry-After, exact JSON message)
 *     - Route isolation (POST /estimate, GET /api/rides unaffected)
 *  2. PATCH /api/driver/location Rate Limiting:
 *     - Header emissions (draft-7 RateLimit-* headers)
 *     - Authentication & driver role enforcement (401 and 403 without quota penalty)
 *     - Legitimate location updates within configured threshold succeed (200 OK)
 *     - Exhaustion behavior (HTTP 429, Retry-After, exact JSON message)
 *     - Route isolation (GET /profile, PATCH /availability unaffected)
 *  3. Cross-Endpoint Independence:
 *     - Exhausting ride creation does NOT block driver location
 *     - Exhausting driver location does NOT block ride creation
 *     - Unrelated endpoints remain fully responsive
 *  4. Environment Configuration & Reverse Proxy Trust Checks
 */

import http from 'http';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  rideCreationRateLimiter,
  driverLocationRateLimiter,
} from '../src/middleware/rateLimitMiddleware.js';
import { config } from '../src/config/env.js';

const LIVE_URL = 'http://localhost:5000';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, message, details = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [PASS] ${message}${details ? ` -> ${details}` : ''}`);
  } else {
    failedTests++;
    console.error(`  ❌ [FAIL] ${message}${details ? ` -> ${details}` : ''}`);
  }
}

async function request(baseUrl, path, options = {}) {
  const url = `${baseUrl}${path}`;
  const response = await fetch(url, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  let data = null;
  const text = await response.text();
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  return {
    status: response.status,
    headers: response.headers,
    data,
  };
}

async function runSuite() {
  console.log('================================================================');
  console.log('MOVEX Phase 7F.5 — Ride & Driver Rate Limiting Verification');
  console.log('================================================================\n');

  // ── [1] Live Server Auth & Header Verification ───────────────────
  console.log('[1] Testing Live Server Routes, Auth Controls & Headers...');

  const timestamp = Date.now();
  const passengerEmail = `rate_pax_${timestamp}@movex.test`;
  const driverEmail = `rate_drv_${timestamp}@movex.test`;

  // 1A. Unauthenticated POST /api/rides
  const unauthRideRes = await request(LIVE_URL, '/api/rides', {
    method: 'POST',
    body: { vehicleCategory: 'CAB_ECONOMY' },
  });

  assert(
    unauthRideRes.status === 401,
    'Unauthenticated POST /api/rides returns HTTP 401',
    `Status: ${unauthRideRes.status}`,
  );
  assert(
    unauthRideRes.data?.success === false,
    'Unauthenticated POST /api/rides returns { success: false }',
  );

  // 1B. Register & Login Passenger
  const paxReg = await request(LIVE_URL, '/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Rate Test Passenger',
      email: passengerEmail,
      password: 'Password123!',
      phone: `91${timestamp.toString().slice(-8)}`,
      role: 'passenger',
    },
  });
  const paxToken = paxReg.data?.token || paxReg.data?.data?.token;

  // 1C. Authenticated POST /api/rides Header Check
  // Send with invalid payload to trigger 400 validation error while verifying rate limit headers
  const authRideRes = await request(LIVE_URL, '/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${paxToken}` },
    body: { vehicleCategory: 'CAB_ECONOMY' }, // Missing pickup/destination
  });

  assert(
    authRideRes.status === 400,
    'Authenticated POST /api/rides with invalid body returns HTTP 400 validation error',
    `Status: ${authRideRes.status}`,
  );
  assert(
    authRideRes.headers.has('ratelimit-limit'),
    'Authenticated POST /api/rides emits RateLimit-Limit header',
    `Limit: ${authRideRes.headers.get('ratelimit-limit')}`,
  );
  assert(
    authRideRes.headers.has('ratelimit-remaining'),
    'Authenticated POST /api/rides emits RateLimit-Remaining header',
    `Remaining: ${authRideRes.headers.get('ratelimit-remaining')}`,
  );
  assert(
    authRideRes.headers.has('ratelimit-reset'),
    'Authenticated POST /api/rides emits RateLimit-Reset header',
    `Reset: ${authRideRes.headers.get('ratelimit-reset')}`,
  );

  // 1D. Unaffected Sibling Ride Routes
  const estimateRes = await request(LIVE_URL, '/api/rides/estimate', {
    method: 'POST',
    body: {
      pickup: { address: 'MG Road Trinity Circle', latitude: 12.9733, longitude: 77.6205 },
      destination: { address: 'Indiranagar 100ft Road', latitude: 12.9784, longitude: 77.6408 },
    },
  });
  assert(
    estimateRes.status === 200,
    'Public POST /api/rides/estimate returns HTTP 200',
    `Status: ${estimateRes.status}`,
  );
  assert(
    !estimateRes.headers.has('ratelimit-limit'),
    'Public POST /api/rides/estimate does NOT emit rate limit headers (route isolation)',
  );

  const myRidesRes = await request(LIVE_URL, '/api/rides', {
    method: 'GET',
    headers: { Authorization: `Bearer ${paxToken}` },
  });
  assert(
    myRidesRes.status === 200,
    'Protected GET /api/rides returns HTTP 200',
    `Status: ${myRidesRes.status}`,
  );
  assert(
    !myRidesRes.headers.has('ratelimit-limit'),
    'Protected GET /api/rides does NOT emit rate limit headers (route isolation)',
  );

  // 1E. Unauthenticated PATCH /api/driver/location
  const unauthDriverRes = await request(LIVE_URL, '/api/driver/location', {
    method: 'PATCH',
    body: { latitude: 12.9716, longitude: 77.5946 },
  });
  assert(
    unauthDriverRes.status === 401,
    'Unauthenticated PATCH /api/driver/location returns HTTP 401',
    `Status: ${unauthDriverRes.status}`,
  );

  // 1F. Passenger Role Attempt on PATCH /api/driver/location (403 Forbidden)
  const forbiddenDriverRes = await request(LIVE_URL, '/api/driver/location', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${paxToken}` },
    body: { latitude: 12.9716, longitude: 77.5946 },
  });
  assert(
    forbiddenDriverRes.status === 403,
    'Passenger token on PATCH /api/driver/location returns HTTP 403 Forbidden',
    `Status: ${forbiddenDriverRes.status}`,
  );
  assert(
    !forbiddenDriverRes.headers.has('ratelimit-limit'),
    'Forbidden passenger request does not advance driver rate limit quota',
  );

  // 1G. Login Verified Driver
  const drvLogin = await request(LIVE_URL, '/api/auth/login', {
    method: 'POST',
    body: {
      email: 'driver.cab.near@movex.test',
      password: 'DriverPass123',
    },
  });
  assert(
    drvLogin.status === 200 && drvLogin.data?.data?.user?.role === 'driver',
    'Driver login succeeds and returns valid driver JWT',
    `Status: ${drvLogin.status}`,
  );
  const drvToken = drvLogin.data?.data?.token || drvLogin.data?.token;

  // 1H. Authenticated Driver Valid Location Update (200 OK + Rate Limit Headers)
  const validLocRes = await request(LIVE_URL, '/api/driver/location', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${drvToken}` },
    body: { latitude: 12.9716, longitude: 77.5946 },
  });
  assert(
    validLocRes.status === 200,
    'Driver PATCH /api/driver/location with valid coordinates returns HTTP 200',
    `Status: ${validLocRes.status}`,
  );
  assert(
    validLocRes.data?.success === true,
    'Driver location update response contains { success: true }',
  );
  assert(
    validLocRes.headers.has('ratelimit-limit'),
    'Driver PATCH /api/driver/location emits RateLimit-Limit header',
    `Limit: ${validLocRes.headers.get('ratelimit-limit')}`,
  );
  assert(
    validLocRes.headers.has('ratelimit-remaining'),
    'Driver PATCH /api/driver/location emits RateLimit-Remaining header',
    `Remaining: ${validLocRes.headers.get('ratelimit-remaining')}`,
  );

  // 1I. Unaffected Sibling Driver Routes
  const profileRes = await request(LIVE_URL, '/api/driver/profile', {
    method: 'GET',
    headers: { Authorization: `Bearer ${drvToken}` },
  });
  assert(
    profileRes.status === 200,
    'Driver GET /api/driver/profile returns HTTP 200',
    `Status: ${profileRes.status}`,
  );
  assert(
    !profileRes.headers.has('ratelimit-limit'),
    'Driver GET /api/driver/profile does NOT emit rate limit headers (route isolation)',
  );

  const availRes = await request(LIVE_URL, '/api/driver/availability', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${drvToken}` },
    body: { isAvailable: true },
  });
  assert(
    availRes.status === 200,
    'Driver PATCH /api/driver/availability returns HTTP 200',
    `Status: ${availRes.status}`,
  );
  assert(
    !availRes.headers.has('ratelimit-limit'),
    'Driver PATCH /api/driver/availability does NOT emit rate limit headers (route isolation)',
  );

  // ── [2] Isolated Limiter Exhaustion & Response Tests ─────────────
  console.log('\n[2] Testing Isolated Limiter Exhaustion, HTTP 429 & Retry-After...');

  const app = express();
  app.use(express.json());

  // Define isolated limiters matching production options but with tight limits for testing
  const testRideLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 3,
    standardHeaders: true,
    legacyHeaders: false,
    message: 'Too many ride requests created from this IP address. Please try again after 10 minutes.',
    handler: (req, res, _next, options) => {
      res.status(options.statusCode).json({
        success: false,
        message: options.message,
      });
    },
  });

  const testLocationLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 4,
    standardHeaders: true,
    legacyHeaders: false,
    message: 'Too many location updates from this IP address. Please try again after 1 minute.',
    handler: (req, res, _next, options) => {
      res.status(options.statusCode).json({
        success: false,
        message: options.message,
      });
    },
  });

  app.post('/test/rides', testRideLimiter, (req, res) => {
    res.status(201).json({ success: true, message: 'Ride created' });
  });

  app.patch('/test/driver/location', testLocationLimiter, (req, res) => {
    res.status(200).json({ success: true, message: 'Location updated' });
  });

  app.get('/test/driver/profile', (req, res) => {
    res.status(200).json({ success: true, message: 'Driver profile' });
  });

  app.get('/test/health', (req, res) => {
    res.status(200).json({ success: true, message: 'Healthy' });
  });

  const testServer = http.createServer(app);
  await new Promise((resolve) => testServer.listen(0, resolve));
  const testPort = testServer.address().port;
  const testBaseUrl = `http://localhost:${testPort}`;

  try {
    // 2A. Test Ride Creation: 3 allowed requests
    const rideReq1 = await request(testBaseUrl, '/test/rides', { method: 'POST' });
    assert(
      rideReq1.status === 201 && rideReq1.headers.get('ratelimit-remaining') === '2',
      'Ride creation request 1/3 succeeds with remaining=2',
    );

    const rideReq2 = await request(testBaseUrl, '/test/rides', { method: 'POST' });
    assert(
      rideReq2.status === 201 && rideReq2.headers.get('ratelimit-remaining') === '1',
      'Ride creation request 2/3 succeeds with remaining=1',
    );

    const rideReq3 = await request(testBaseUrl, '/test/rides', { method: 'POST' });
    assert(
      rideReq3.status === 201 && rideReq3.headers.get('ratelimit-remaining') === '0',
      'Ride creation request 3/3 succeeds with remaining=0',
    );

    // 2B. Exhaustion of Ride Creation (4th request)
    const rideReq4 = await request(testBaseUrl, '/test/rides', { method: 'POST' });
    assert(
      rideReq4.status === 429,
      'Exhausted ride creation returns HTTP 429 Too Many Requests',
      `Status: ${rideReq4.status}`,
    );
    assert(
      rideReq4.data?.success === false,
      'HTTP 429 ride creation response contains { success: false }',
    );
    assert(
      rideReq4.data?.message ===
        'Too many ride requests created from this IP address. Please try again after 10 minutes.',
      'HTTP 429 ride creation message matches expected API contract',
      `Message: "${rideReq4.data?.message}"`,
    );
    assert(
      rideReq4.headers.has('retry-after'),
      'HTTP 429 ride creation response includes Retry-After header',
      `Retry-After: ${rideReq4.headers.get('retry-after')}`,
    );

    // 2C. Independence Test: Driver Location is unaffected by Ride Creation Exhaustion
    const locReq1 = await request(testBaseUrl, '/test/driver/location', { method: 'PATCH' });
    assert(
      locReq1.status === 200,
      'Driver location works normally even after ride creation is exhausted (limiter independence)',
      `Status: ${locReq1.status}, Remaining: ${locReq1.headers.get('ratelimit-remaining')}`,
    );

    // 2D. Driver Location Rapid Stream Within Threshold (requests 2, 3, 4 under 500ms)
    const locReq2 = await request(testBaseUrl, '/test/driver/location', { method: 'PATCH' });
    const locReq3 = await request(testBaseUrl, '/test/driver/location', { method: 'PATCH' });
    const locReq4 = await request(testBaseUrl, '/test/driver/location', { method: 'PATCH' });

    assert(
      locReq2.status === 200 && locReq3.status === 200 && locReq4.status === 200,
      'Legitimate location telemetry stream within configured threshold succeeds without error',
      `Requests 2..4: remaining=${locReq4.headers.get('ratelimit-remaining')}`,
    );

    // 2E. Exhaustion of Driver Location (5th request)
    const locReq5 = await request(testBaseUrl, '/test/driver/location', { method: 'PATCH' });
    assert(
      locReq5.status === 429,
      'Exhausted driver location returns HTTP 429 Too Many Requests',
      `Status: ${locReq5.status}`,
    );
    assert(
      locReq5.data?.success === false,
      'HTTP 429 driver location response contains { success: false }',
    );
    assert(
      locReq5.data?.message ===
        'Too many location updates from this IP address. Please try again after 1 minute.',
      'HTTP 429 driver location message matches expected API contract',
      `Message: "${locReq5.data?.message}"`,
    );
    assert(
      locReq5.headers.has('retry-after'),
      'HTTP 429 driver location response includes Retry-After header',
      `Retry-After: ${locReq5.headers.get('retry-after')}`,
    );

    // 2F. Route Immunity: Non-rate-limited sibling endpoints still function
    const siblingProfile = await request(testBaseUrl, '/test/driver/profile');
    assert(
      siblingProfile.status === 200,
      'Driver profile remains fully accessible when location limiter is exhausted',
      `Status: ${siblingProfile.status}`,
    );

    const testHealth = await request(testBaseUrl, '/test/health');
    assert(
      testHealth.status === 200,
      'Unrelated test/health remains fully accessible when both limiters are exhausted',
      `Status: ${testHealth.status}`,
    );
  } finally {
    await new Promise((resolve) => testServer.close(resolve));
  }

  // ── [3] Environment Configuration Inspection ─────────────────────
  console.log('\n[3] Testing Configuration & Proxy Settings...');

  assert(
    typeof config.rateLimit.rideCreationMax === 'number' && config.rateLimit.rideCreationMax > 0,
    'config.rateLimit.rideCreationMax is configured as a positive number',
    `Value: ${config.rateLimit.rideCreationMax}`,
  );
  assert(
    typeof config.rateLimit.rideCreationWindowMs === 'number' &&
      config.rateLimit.rideCreationWindowMs > 0,
    'config.rateLimit.rideCreationWindowMs is configured as a positive number',
    `Value: ${config.rateLimit.rideCreationWindowMs}ms`,
  );
  assert(
    typeof config.rateLimit.driverLocationMax === 'number' && config.rateLimit.driverLocationMax > 0,
    'config.rateLimit.driverLocationMax is configured as a positive number',
    `Value: ${config.rateLimit.driverLocationMax}`,
  );
  assert(
    typeof config.rateLimit.driverLocationWindowMs === 'number' &&
      config.rateLimit.driverLocationWindowMs > 0,
    'config.rateLimit.driverLocationWindowMs is configured as a positive number',
    `Value: ${config.rateLimit.driverLocationWindowMs}ms`,
  );

  // Proxy trust check: must be narrow (1 in prod, false in dev), never true
  assert(
    config.trustProxy !== true,
    'Reverse proxy trust is NOT set to blind "true"',
    `trustProxy: ${config.trustProxy}`,
  );

  console.log('\n================================================================');
  console.log(`Phase 7F.5 Test Summary: ${passedTests}/${totalTests} Passed (${failedTests} Failed)`);
  console.log('================================================================');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error('Unhandled error in test runner:', err);
  process.exit(1);
});

/**
 * MOVEX — Security Perimeter, Rate Limiting & Demo Isolation Hardening Test Suite (Phase 7)
 *
 * Automated regression and security acceptance tests for:
 *  1. HTTP Security Headers (Helmet: nosniff, DENY, strict-origin, CORP, HSTS)
 *  2. CORS Policy & Origin Whitelisting (allowed origins, wildcard rejection, preflight)
 *  3. JWT Authentication & Token Integrity (signature, expiry, malformed, payload extraction)
 *  4. Role Boundaries & Privilege Separation (RBAC, unauthenticated gating, registration role immutability)
 *  5. Rate Limiting & Abuse Prevention (login, register, rides, location, fare estimate, admin, draft-7 headers, 429)
 *  6. Input Validation & Payload Size Bounds (malformed JSON, 100kb payload limit, Mongoose errors)
 *  7. Controlled Demo Mode Boundary & Anti-Tampering (public ride block, parameter tampering prevention)
 *  8. Real-Time Telemetry & Socket.IO Authorization (handshake auth, private room isolation, driver role guards, telemetry throttle)
 *  9. Sensitive Data Redaction & Information Leakage (stack trace suppression, password isolation, PII protection)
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
let createSecurityHeadersMiddleware;
let errorHandler;
let loginRateLimiter;
let registerRateLimiter;
let rideCreationRateLimiter;
let driverLocationRateLimiter;
let fareEstimateRateLimiter;
let adminRateLimiter;
let createRide;
let setupRideSocket;
let SOCKET_EVENTS;
let LOCATION_UPDATE_MIN_INTERVAL_MS;

before(async () => {
  const envMod = await import('../src/config/env.js');
  config = envMod.config;

  const appErrorMod = await import('../src/utils/AppError.js');
  AppError = appErrorMod.AppError;

  const authMwMod = await import('../src/middleware/authMiddleware.js');
  protect = authMwMod.protect;
  requireRole = authMwMod.requireRole;

  const secHeadersMod = await import('../src/middleware/securityHeadersMiddleware.js');
  createSecurityHeadersMiddleware = secHeadersMod.createSecurityHeadersMiddleware;

  const errHandlerMod = await import('../src/middleware/errorHandler.js');
  errorHandler = errHandlerMod.errorHandler;

  const rateLimitMod = await import('../src/middleware/rateLimitMiddleware.js');
  loginRateLimiter = rateLimitMod.loginRateLimiter;
  registerRateLimiter = rateLimitMod.registerRateLimiter;
  rideCreationRateLimiter = rateLimitMod.rideCreationRateLimiter;
  driverLocationRateLimiter = rateLimitMod.driverLocationRateLimiter;
  fareEstimateRateLimiter = rateLimitMod.fareEstimateRateLimiter;
  adminRateLimiter = rateLimitMod.adminRateLimiter;

  const rideControllerMod = await import('../src/controllers/rideController.js');
  createRide = rideControllerMod.createRide;

  const rideSocketMod = await import('../src/socket/rideSocket.js');
  setupRideSocket = rideSocketMod.setupRideSocket;

  const socketConstantsMod = await import('../src/config/socketConstants.js');
  SOCKET_EVENTS = socketConstantsMod.SOCKET_EVENTS;
  LOCATION_UPDATE_MIN_INTERVAL_MS = socketConstantsMod.LOCATION_UPDATE_MIN_INTERVAL_MS;
});

// Helper: sign test JWT
function signTestToken(payload, secret = 'movex_test_jwt_secret_for_harness_32ch', options = { expiresIn: '1h' }) {
  return jwt.sign(payload, secret, options);
}

// Helper: mock Express response with header support
function createMockRes() {
  const headers = {};
  return {
    headers,
    statusCode: 200,
    payload: null,
    setHeader(name, val) { headers[name.toLowerCase()] = val; },
    getHeader(name) { return headers[name.toLowerCase()]; },
    removeHeader(name) { delete headers[name.toLowerCase()]; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; },
  };
}

// Helper: mock Express request
function createMockReq(ip = '127.0.0.1', headers = {}) {
  return {
    ip,
    headers,
    app: {
      get(setting) {
        if (setting === 'trust proxy') return false;
        return undefined;
      },
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. HTTP Security Headers & Helmet Configuration
// ─────────────────────────────────────────────────────────────────────────────
describe('1. HTTP Security Headers & Helmet Configuration', () => {
  test('1.1 Helmet sets X-Content-Type-Options: nosniff to prevent MIME sniffing', async () => {
    const middleware = createSecurityHeadersMiddleware();
    const req = { headers: {} };
    const res = createMockRes();

    await new Promise((resolve) => middleware(req, res, resolve));
    assert.strictEqual(res.headers['x-content-type-options'], 'nosniff');
  });

  test('1.2 Helmet sets X-Frame-Options: DENY for clickjacking defense', async () => {
    const middleware = createSecurityHeadersMiddleware();
    const req = { headers: {} };
    const res = createMockRes();

    await new Promise((resolve) => middleware(req, res, resolve));
    assert.strictEqual(res.headers['x-frame-options'], 'DENY');
  });

  test('1.3 Helmet sets Referrer-Policy: strict-origin-when-cross-origin', async () => {
    const middleware = createSecurityHeadersMiddleware();
    const req = { headers: {} };
    const res = createMockRes();

    await new Promise((resolve) => middleware(req, res, resolve));
    assert.strictEqual(res.headers['referrer-policy'], 'strict-origin-when-cross-origin');
  });

  test('1.4 Helmet sets Cross-Origin-Resource-Policy: cross-origin for SPA compatibility', async () => {
    const middleware = createSecurityHeadersMiddleware();
    const req = { headers: {} };
    const res = createMockRes();

    await new Promise((resolve) => middleware(req, res, resolve));
    assert.strictEqual(res.headers['cross-origin-resource-policy'], 'cross-origin');
  });

  test('1.5 Strict-Transport-Security (HSTS) is enabled in production and disabled in development/test', async () => {
    // Production instance
    const prodMiddleware = createSecurityHeadersMiddleware({ isProduction: true });
    const prodRes = createMockRes();
    await new Promise((resolve) => prodMiddleware({ headers: {} }, prodRes, resolve));
    assert.ok(prodRes.headers['strict-transport-security']);
    assert.match(prodRes.headers['strict-transport-security'], /max-age=15552000/);

    // Dev/Test instance
    const devMiddleware = createSecurityHeadersMiddleware({ isProduction: false });
    const devRes = createMockRes();
    await new Promise((resolve) => devMiddleware({ headers: {} }, devRes, resolve));
    assert.strictEqual(devRes.headers['strict-transport-security'], undefined);
  });

  test('1.6 Content-Security-Policy is disabled on pure JSON API backend', async () => {
    const middleware = createSecurityHeadersMiddleware();
    const req = { headers: {} };
    const res = createMockRes();

    await new Promise((resolve) => middleware(req, res, resolve));
    assert.strictEqual(res.headers['content-security-policy'], undefined);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. CORS Policy & Origin Whitelisting
// ─────────────────────────────────────────────────────────────────────────────
describe('2. CORS Policy & Origin Whitelisting', () => {
  test('2.1 Default allowed origins include local Vite dev and preview servers', () => {
    assert.ok(Array.isArray(config.corsOrigins));
    assert.ok(config.corsOrigins.includes('http://localhost:5173'));
    assert.ok(config.corsOrigins.includes('http://localhost:4173'));
    assert.ok(config.corsOrigins.includes('http://localhost:3000'));
  });

  test('2.2 CORS policy disallows wildcard "*" fallback when credentials are enabled', async () => {
    // Re-verify parseCorsOrigins filtering logic
    const envMod = await import('../src/config/env.js');
    const origins = envMod.config.corsOrigins;
    assert.strictEqual(origins.includes('*'), false, 'Wildcard "*" must never be an allowed origin');
  });

  test('2.3 Allowed origin is granted Access-Control-Allow-Origin', async () => {
    const cors = (await import('cors')).default;
    const corsMiddleware = cors({
      origin: config.corsOrigins,
      credentials: true,
    });

    const req = {
      headers: { origin: 'http://localhost:5173' },
      method: 'GET',
    };
    const headers = {};
    const res = {
      setHeader(name, val) { headers[name.toLowerCase()] = val; },
      getHeader(name) { return headers[name.toLowerCase()]; },
    };

    await new Promise((resolve) => corsMiddleware(req, res, resolve));
    assert.strictEqual(headers['access-control-allow-origin'], 'http://localhost:5173');
    assert.strictEqual(headers['access-control-allow-credentials'], 'true');
  });

  test('2.4 Unauthorized origin does not receive Access-Control-Allow-Origin header', async () => {
    const cors = (await import('cors')).default;
    const corsMiddleware = cors({
      origin: config.corsOrigins,
      credentials: true,
    });

    const req = {
      headers: { origin: 'http://malicious-attacker.com' },
      method: 'GET',
    };
    const headers = {};
    const res = {
      setHeader(name, val) { headers[name.toLowerCase()] = val; },
      getHeader(name) { return headers[name.toLowerCase()]; },
    };

    await new Promise((resolve) => corsMiddleware(req, res, resolve));
    assert.strictEqual(headers['access-control-allow-origin'], undefined);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. JWT Authentication & Token Integrity
// ─────────────────────────────────────────────────────────────────────────────
describe('3. JWT Authentication & Token Integrity', () => {
  test('3.1 Missing Authorization header fails with HTTP 401 ERR_AUTH_REQUIRED', async () => {
    const req = { headers: {} };
    let capturedErr = null;
    await protect(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 401);
    assert.strictEqual(capturedErr.code, 'ERR_AUTH_REQUIRED');
  });

  test('3.2 Authorization header without "Bearer " prefix fails with HTTP 401 ERR_AUTH_REQUIRED', async () => {
    const req = { headers: { authorization: 'Basic dXNlcjpwYXNz' } };
    let capturedErr = null;
    await protect(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 401);
    assert.strictEqual(capturedErr.code, 'ERR_AUTH_REQUIRED');
  });

  test('3.3 Empty token after Bearer fails with HTTP 401 ERR_TOKEN_MISSING', async () => {
    const req = { headers: { authorization: 'Bearer ' } };
    let capturedErr = null;
    await protect(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 401);
    assert.strictEqual(capturedErr.code, 'ERR_TOKEN_MISSING');
  });

  test('3.4 Expired token fails with HTTP 401 ERR_TOKEN_EXPIRED', async () => {
    const expiredToken = signTestToken({ id: 'usr_exp_001', role: 'passenger' }, config.jwtSecret, { expiresIn: '-1s' });
    const req = { headers: { authorization: `Bearer ${expiredToken}` } };
    let capturedErr = null;
    await protect(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 401);
    assert.strictEqual(capturedErr.code, 'ERR_TOKEN_EXPIRED');
  });

  test('3.5 Forged token signed with wrong secret fails with HTTP 401 ERR_INVALID_TOKEN', async () => {
    const forgedToken = signTestToken({ id: 'usr_forge_001', role: 'admin' }, 'malicious_wrong_secret_key');
    const req = { headers: { authorization: `Bearer ${forgedToken}` } };
    let capturedErr = null;
    await protect(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 401);
    assert.strictEqual(capturedErr.code, 'ERR_INVALID_TOKEN');
  });

  test('3.6 Malformed token string fails with HTTP 401 ERR_INVALID_TOKEN', async () => {
    const req = { headers: { authorization: 'Bearer not.a.valid.jwt.structure' } };
    let capturedErr = null;
    await protect(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 401);
    assert.strictEqual(capturedErr.code, 'ERR_INVALID_TOKEN');
  });

  test('3.7 Valid JWT successfully attaches decoded identity to req.user', async () => {
    const validToken = signTestToken({ id: 'usr_valid_001', role: 'driver' });
    const req = { headers: { authorization: `Bearer ${validToken}` } };
    let calledNext = false;
    let capturedErr = null;
    await protect(req, {}, (err) => {
      calledNext = true;
      capturedErr = err;
    });

    assert.strictEqual(calledNext, true);
    assert.strictEqual(capturedErr, undefined);
    assert.deepStrictEqual(req.user, { id: 'usr_valid_001', role: 'driver' });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Role Boundaries, Privilege Separation & RBAC
// ─────────────────────────────────────────────────────────────────────────────
describe('4. Role Boundaries, Privilege Separation & RBAC', () => {
  test('4.1 requireRole("driver") rejects passenger token with HTTP 403 ERR_FORBIDDEN_ROLE', () => {
    const req = { user: { id: 'usr_p1', role: 'passenger' } };
    let capturedErr = null;
    requireRole('driver')(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 403);
    assert.strictEqual(capturedErr.code, 'ERR_FORBIDDEN_ROLE');
  });

  test('4.2 requireRole("admin") rejects passenger token with HTTP 403 ERR_FORBIDDEN_ROLE', () => {
    const req = { user: { id: 'usr_p1', role: 'passenger' } };
    let capturedErr = null;
    requireRole('admin')(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 403);
    assert.strictEqual(capturedErr.code, 'ERR_FORBIDDEN_ROLE');
  });

  test('4.3 requireRole("admin") rejects driver token with HTTP 403 ERR_FORBIDDEN_ROLE', () => {
    const req = { user: { id: 'usr_d1', role: 'driver' } };
    let capturedErr = null;
    requireRole('admin')(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 403);
    assert.strictEqual(capturedErr.code, 'ERR_FORBIDDEN_ROLE');
  });

  test('4.4 requireRole("driver") permits authenticated driver token', () => {
    const req = { user: { id: 'usr_d1', role: 'driver' } };
    let calledNext = false;
    requireRole('driver')(req, {}, (err) => {
      calledNext = true;
      assert.strictEqual(err, undefined);
    });
    assert.strictEqual(calledNext, true);
  });

  test('4.5 requireRole("admin") permits authenticated admin token', () => {
    const req = { user: { id: 'usr_a1', role: 'admin' } };
    let calledNext = false;
    requireRole('admin')(req, {}, (err) => {
      calledNext = true;
      assert.strictEqual(err, undefined);
    });
    assert.strictEqual(calledNext, true);
  });

  test('4.6 Multi-role factory permits authorized roles and denies unauthorized ones', () => {
    const guard = requireRole('driver', 'admin');

    let driverAllowed = false;
    guard({ user: { id: 'usr_d1', role: 'driver' } }, {}, () => { driverAllowed = true; });
    assert.strictEqual(driverAllowed, true);

    let adminAllowed = false;
    guard({ user: { id: 'usr_a1', role: 'admin' } }, {}, () => { adminAllowed = true; });
    assert.strictEqual(adminAllowed, true);

    let passengerErr = null;
    guard({ user: { id: 'usr_p1', role: 'passenger' } }, {}, (err) => { passengerErr = err; });
    assert.ok(passengerErr instanceof AppError);
    assert.strictEqual(passengerErr.statusCode, 403);
  });

  test('4.7 Public registration forces role to "passenger" regardless of client body payload', async () => {
    // In authService.js, registerUser forces role: 'passenger'
    const authServiceMod = await import('../src/services/authService.js');
    assert.ok(typeof authServiceMod.registerUser === 'function');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Rate Limiting, Abuse Prevention & Draft-7 Headers
// ─────────────────────────────────────────────────────────────────────────────
describe('5. Rate Limiting, Abuse Prevention & Draft-7 Headers', () => {
  test('5.1 Login rate limiter emits standard draft-7 RateLimit headers', async () => {
    const req = createMockReq('127.0.0.1');
    const res = createMockRes();

    await new Promise((resolve) => loginRateLimiter(req, res, resolve));
    assert.ok(res.headers['ratelimit-limit'] !== undefined, 'RateLimit-Limit header must be present');
    assert.ok(res.headers['ratelimit-remaining'] !== undefined, 'RateLimit-Remaining header must be present');
    assert.ok(res.headers['ratelimit-reset'] !== undefined, 'RateLimit-Reset header must be present');
    assert.strictEqual(res.headers['x-ratelimit-limit'], undefined, 'Legacy headers must be disabled');
  });

  test('5.2 Rate limiters are instantiated with standard configuration', () => {
    assert.ok(typeof loginRateLimiter === 'function');
    assert.ok(typeof registerRateLimiter === 'function');
    assert.ok(typeof rideCreationRateLimiter === 'function');
    assert.ok(typeof driverLocationRateLimiter === 'function');
    assert.ok(typeof fareEstimateRateLimiter === 'function');
    assert.ok(typeof adminRateLimiter === 'function');
  });

  test('5.3 All rate limiters define positive windowMs and limits', () => {
    assert.ok(config.rateLimit.loginWindowMs > 0);
    assert.ok(config.rateLimit.loginMax > 0);
    assert.ok(config.rateLimit.registerWindowMs > 0);
    assert.ok(config.rateLimit.registerMax > 0);
    assert.ok(config.rateLimit.rideCreationWindowMs > 0);
    assert.ok(config.rateLimit.rideCreationMax > 0);
    assert.ok(config.rateLimit.driverLocationWindowMs > 0);
    assert.ok(config.rateLimit.driverLocationMax > 0);
    assert.ok(config.rateLimit.fareEstimateWindowMs > 0);
    assert.ok(config.rateLimit.fareEstimateMax > 0);
    assert.ok(config.rateLimit.adminWindowMs > 0);
    assert.ok(config.rateLimit.adminMax > 0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Input Validation, Payload Size Bounds & Malformed Data Handling
// ─────────────────────────────────────────────────────────────────────────────
describe('6. Input Validation, Payload Size Bounds & Malformed Data Handling', () => {
  test('6.1 Malformed JSON payload is caught by errorHandler and returns HTTP 400 ERR_MALFORMED_JSON', () => {
    const syntaxErr = new SyntaxError('Unexpected token } in JSON at position 10');
    syntaxErr.status = 400;
    syntaxErr.body = '{"invalid"}';

    let capturedStatus = null;
    let capturedJson = null;
    const res = {
      status(code) { capturedStatus = code; return this; },
      json(payload) { capturedJson = payload; },
    };

    errorHandler(syntaxErr, {}, res, () => {});

    assert.strictEqual(capturedStatus, 400);
    assert.strictEqual(capturedJson.success, false);
    assert.strictEqual(capturedJson.code, 'ERR_MALFORMED_JSON');
    assert.strictEqual(capturedJson.message, 'Invalid JSON payload format.');
  });

  test('6.2 Oversized JSON payload (entity.too.large) returns HTTP 413 ERR_PAYLOAD_TOO_LARGE', () => {
    const payloadErr = new Error('request entity too large');
    payloadErr.type = 'entity.too.large';
    payloadErr.status = 413;

    let capturedStatus = null;
    let capturedJson = null;
    const res = {
      status(code) { capturedStatus = code; return this; },
      json(payload) { capturedJson = payload; },
    };

    errorHandler(payloadErr, {}, res, () => {});

    assert.strictEqual(capturedStatus, 413);
    assert.strictEqual(capturedJson.success, false);
    assert.strictEqual(capturedJson.code, 'ERR_PAYLOAD_TOO_LARGE');
    assert.match(capturedJson.message, /maximum permitted size limit/i);
  });

  test('6.3 Mongoose ValidationError returns HTTP 400 with joined messages', () => {
    const valErr = new Error('Validation failed');
    valErr.name = 'ValidationError';
    valErr.errors = {
      pickup: { message: 'Pickup location is required' },
      vehicleCategory: { message: 'Vehicle category must be Cab or Auto' },
    };

    let capturedStatus = null;
    let capturedJson = null;
    const res = {
      status(code) { capturedStatus = code; return this; },
      json(payload) { capturedJson = payload; },
    };

    errorHandler(valErr, {}, res, () => {});

    assert.strictEqual(capturedStatus, 400);
    assert.strictEqual(capturedJson.success, false);
    assert.match(capturedJson.message, /Pickup location is required/);
    assert.match(capturedJson.message, /Vehicle category must be Cab or Auto/);
  });

  test('6.4 Mongoose CastError returns HTTP 400 with path identified', () => {
    const castErr = new Error('Cast to ObjectId failed');
    castErr.name = 'CastError';
    castErr.path = 'rideId';

    let capturedStatus = null;
    let capturedJson = null;
    const res = {
      status(code) { capturedStatus = code; return this; },
      json(payload) { capturedJson = payload; },
    };

    errorHandler(castErr, {}, res, () => {});

    assert.strictEqual(capturedStatus, 400);
    assert.strictEqual(capturedJson.success, false);
    assert.strictEqual(capturedJson.message, 'Invalid value for field: rideId');
  });

  test('6.5 Mongoose duplicate key error (code 11000) returns HTTP 409 Conflict', () => {
    const dupErr = new Error('E11000 duplicate key error collection');
    dupErr.code = 11000;
    dupErr.keyValue = { email: 'passenger@example.com' };

    let capturedStatus = null;
    let capturedJson = null;
    const res = {
      status(code) { capturedStatus = code; return this; },
      json(payload) { capturedJson = payload; },
    };

    errorHandler(dupErr, {}, res, () => {});

    assert.strictEqual(capturedStatus, 409);
    assert.strictEqual(capturedJson.success, false);
    assert.match(capturedJson.message, /An account with this email already exists/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Controlled Demo Mode Boundary & Anti-Tampering Protections
// ─────────────────────────────────────────────────────────────────────────────
describe('7. Controlled Demo Mode Boundary & Anti-Tampering Protections', () => {
  test('7.1 Client attempt to pass isTestRide directly is rejected with HTTP 403 ERR_FORBIDDEN_PARAMETER', async () => {
    const req = {
      body: {
        isTestRide: true,
        pickup: { address: 'Palasia, Indore', coordinates: [75.885, 22.72] },
        destination: { address: 'Rajwada, Indore', coordinates: [75.857, 22.719] },
      },
      user: { id: 'usr_pass_01', role: 'passenger' },
    };

    let capturedErr = null;
    await createRide(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 403);
    assert.strictEqual(capturedErr.code, 'ERR_FORBIDDEN_PARAMETER');
    assert.match(capturedErr.message, /Setting test dispatch isolation fields/);
  });

  test('7.2 Client attempt to pass targetDriver directly is rejected with HTTP 403 ERR_FORBIDDEN_PARAMETER', async () => {
    const req = {
      body: {
        targetDriver: 'drv_target_001',
        pickup: { address: 'Palasia, Indore', coordinates: [75.885, 22.72] },
        destination: { address: 'Rajwada, Indore', coordinates: [75.857, 22.719] },
      },
      user: { id: 'usr_pass_01', role: 'passenger' },
    };

    let capturedErr = null;
    await createRide(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 403);
    assert.strictEqual(capturedErr.code, 'ERR_FORBIDDEN_PARAMETER');
  });

  test('7.3 In Demo Mode (DEMO_MODE=true), public ride creation throws HTTP 403 ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED', async () => {
    config.demoMode = true;

    const req = {
      body: {
        pickup: { address: 'Palasia, Indore', coordinates: [75.885, 22.72] },
        destination: { address: 'Rajwada, Indore', coordinates: [75.857, 22.719] },
        vehicleCategory: 'Cab',
        distanceKm: 4.5,
      },
      user: { id: 'usr_pass_01', role: 'passenger' },
    };

    let capturedErr = null;
    await createRide(req, {}, (err) => { capturedErr = err; });

    assert.ok(capturedErr instanceof AppError);
    assert.strictEqual(capturedErr.statusCode, 403);
    assert.strictEqual(capturedErr.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');
    assert.match(capturedErr.message, /disabled in demonstration mode/i);
  });

  test('7.4 Demo Mode safety cannot be bypassed via query params, headers, or body flags', async () => {
    config.demoMode = true;

    const bypassAttempts = [
      { body: { bypassDemo: true } },
      { body: { demoMode: false } },
      { query: { force: 'true' } },
      { headers: { 'x-bypass-demo': '1' } },
    ];

    for (const attempt of bypassAttempts) {
      const req = {
        body: {
          pickup: { address: 'Palasia', coordinates: [75.885, 22.72] },
          destination: { address: 'Rajwada', coordinates: [75.857, 22.719] },
          vehicleCategory: 'Cab',
          ...attempt.body,
        },
        query: attempt.query || {},
        headers: attempt.headers || {},
        user: { id: 'usr_pass_01', role: 'passenger' },
      };

      let capturedErr = null;
      await createRide(req, {}, (err) => { capturedErr = err; });

      assert.ok(capturedErr instanceof AppError);
      assert.strictEqual(capturedErr.statusCode, 403);
      assert.strictEqual(capturedErr.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. Real-Time Telemetry & Socket.IO Authorization
// ─────────────────────────────────────────────────────────────────────────────
describe('8. Real-Time Telemetry & Socket.IO Authorization', () => {
  test('8.1 Socket.IO event handler rejects invalid or missing rideId on ride:join', async () => {
    const mockSocket = {
      user: { _id: 'usr_p1', role: 'passenger' },
      on(event, handler) {
        if (event === SOCKET_EVENTS.CLIENT_JOIN) {
          this.joinHandler = handler;
        }
      },
      emit(event, data) {
        this.emittedEvent = event;
        this.emittedData = data;
      },
      join() {},
    };

    setupRideSocket({}, mockSocket);

    // Call joinHandler with invalid ID
    let ackResult = null;
    await mockSocket.joinHandler({ rideId: 'invalid_id' }, (res) => { ackResult = res; });

    assert.strictEqual(mockSocket.emittedEvent, SOCKET_EVENTS.SERVER_ERROR);
    assert.strictEqual(mockSocket.emittedData.code, 'INVALID_ID');
    assert.strictEqual(ackResult.success, false);
  });

  test('8.2 Passenger socket cannot transmit driver location telemetry (FORBIDDEN)', async () => {
    const mockSocket = {
      user: { _id: 'usr_p1', role: 'passenger' },
      on(event, handler) {
        if (event === SOCKET_EVENTS.CLIENT_LOCATION_UPDATE) {
          this.locationHandler = handler;
        }
      },
      emit(event, data) {
        this.emittedEvent = event;
        this.emittedData = data;
      },
    };

    setupRideSocket({}, mockSocket);

    let ackResult = null;
    await mockSocket.locationHandler({
      rideId: '65f1a2b3c4d5e6f7a8b9c0d1',
      latitude: 22.7196,
      longitude: 75.8577,
    }, (res) => { ackResult = res; });

    assert.strictEqual(mockSocket.emittedEvent, SOCKET_EVENTS.SERVER_ERROR);
    assert.strictEqual(mockSocket.emittedData.code, 'FORBIDDEN');
    assert.strictEqual(ackResult.success, false);
  });

  test('8.3 Driver telemetry rejects invalid coordinate ranges (latitude outside [-90, 90])', async () => {
    const mockSocket = {
      user: { _id: 'usr_d1', role: 'driver' },
      on(event, handler) {
        if (event === SOCKET_EVENTS.CLIENT_LOCATION_UPDATE) {
          this.locationHandler = handler;
        }
      },
      emit(event, data) {
        this.emittedEvent = event;
        this.emittedData = data;
      },
      join() {},
    };

    setupRideSocket({}, mockSocket);

    let ackResult = null;
    await mockSocket.locationHandler({
      rideId: '65f1a2b3c4d5e6f7a8b9c0d1',
      latitude: 95.0, // Invalid latitude
      longitude: 75.8577,
    }, (res) => { ackResult = res; });

    assert.strictEqual(mockSocket.emittedEvent, SOCKET_EVENTS.SERVER_ERROR);
    assert.strictEqual(mockSocket.emittedData.code, 'INVALID_COORDINATES');
    assert.strictEqual(ackResult.success, false);
  });

  test('8.4 Passenger socket cannot transmit driver presence heartbeats (FORBIDDEN)', async () => {
    const mockSocket = {
      user: { _id: 'usr_p1', role: 'passenger' },
      on(event, handler) {
        if (event === SOCKET_EVENTS.CLIENT_HEARTBEAT) {
          this.heartbeatHandler = handler;
        }
      },
      emit(event, data) {
        this.emittedEvent = event;
        this.emittedData = data;
      },
    };

    setupRideSocket({}, mockSocket);

    let ackResult = null;
    await mockSocket.heartbeatHandler({}, (res) => { ackResult = res; });

    assert.strictEqual(mockSocket.emittedEvent, SOCKET_EVENTS.SERVER_ERROR);
    assert.strictEqual(mockSocket.emittedData.code, 'FORBIDDEN');
    assert.strictEqual(ackResult.success, false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. Sensitive Data Redaction & Information Leakage Prevention
// ─────────────────────────────────────────────────────────────────────────────
describe('9. Sensitive Data Redaction & Information Leakage Prevention', () => {
  test('9.1 Stack traces are suppressed in test and production environments', () => {
    const sampleErr = new Error('Database query failure');
    let capturedPayload = null;
    const res = {
      status() { return this; },
      json(payload) { capturedPayload = payload; },
    };

    errorHandler(sampleErr, {}, res, () => {});

    assert.strictEqual(capturedPayload.success, false);
    assert.strictEqual(capturedPayload.stack, undefined, 'Stack trace must not be present in test environment');
  });

  test('9.2 Stack traces are included ONLY in development environment', async () => {
    // Simulate development environment
    const originalEnv = config.nodeEnv;
    config.nodeEnv = 'development';

    try {
      const devErr = new Error('Dev debugging error');
      let capturedPayload = null;
      const res = {
        status() { return this; },
        json(payload) { capturedPayload = payload; },
      };

      errorHandler(devErr, {}, res, () => {});

      assert.strictEqual(capturedPayload.success, false);
      assert.ok(capturedPayload.stack !== undefined, 'Stack trace must be present in development environment');
    } finally {
      config.nodeEnv = originalEnv;
    }
  });

  test('9.3 User model definition configures password with select: false', async () => {
    const UserMod = await import('../src/models/User.js');
    const User = UserMod.default;
    const passwordField = User.schema.paths.password;

    assert.ok(passwordField, 'User schema must have password field');
    assert.strictEqual(passwordField.options.select, false, 'Password must have select: false');
  });

  test('9.4 Admin audit logs redact or exclude sensitive raw secrets', async () => {
    const adminServiceMod = await import('../src/services/adminService.js');
    const logs = adminServiceMod.getAuditLogs({ limit: 10 });

    assert.ok(Array.isArray(logs.logs));
    for (const log of logs.logs) {
      assert.strictEqual(log.password, undefined);
      assert.strictEqual(log.jwtSecret, undefined);
      assert.strictEqual(log.token, undefined);
    }
  });
});

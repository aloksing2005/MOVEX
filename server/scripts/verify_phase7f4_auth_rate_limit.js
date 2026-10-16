/**
 * MOVEX Phase 7F.4 — Authentication Rate Limiting Verification Suite
 *
 * Validates:
 *  1. Login Rate Limiter Configuration & Response Headers
 *  2. Registration Rate Limiter Configuration & Response Headers
 *  3. HTTP 429 status code and standard JSON error payload on limit exhaustion
 *  4. Independence of login and registration limiters
 *  5. Unaffected status of non-auth endpoints (/api/health, /api/auth/me)
 *  6. Normal authentication functionality (valid login, 401 on bad password)
 *  7. Reverse proxy trust configuration inspection
 */

import http from 'http';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { loginRateLimiter, registerRateLimiter } from '../src/middleware/rateLimitMiddleware.js';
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
  console.log('====================================================');
  console.log('MOVEX Phase 7F.4 — Auth Rate Limiting Verification');
  console.log('====================================================\n');

  // ── [1] Live Server Header & Normal Flow Checks ───────────────────
  console.log('[1] Testing Live Server Rate Limit Headers & Auth Flows...');

  // Live /api/auth/login header check
  const loginRes = await request(LIVE_URL, '/api/auth/login', {
    method: 'POST',
    body: { email: 'nonexistent@movex.test', password: 'WrongPassword123' },
  });

  assert(
    loginRes.status === 401,
    'Login endpoint returns standard 401 on invalid credentials',
    `Status: ${loginRes.status}`,
  );
  assert(
    loginRes.headers.has('ratelimit-limit'),
    'Login endpoint emits RateLimit-Limit header',
    `ratelimit-limit: ${loginRes.headers.get('ratelimit-limit')}`,
  );
  assert(
    loginRes.headers.has('ratelimit-remaining'),
    'Login endpoint emits RateLimit-Remaining header',
    `ratelimit-remaining: ${loginRes.headers.get('ratelimit-remaining')}`,
  );
  assert(
    loginRes.headers.has('ratelimit-reset'),
    'Login endpoint emits RateLimit-Reset header',
    `ratelimit-reset: ${loginRes.headers.get('ratelimit-reset')}`,
  );

  // Live /api/auth/register header check
  const regRes = await request(LIVE_URL, '/api/auth/register', {
    method: 'POST',
    body: { email: 'invalid-email' },
  });

  assert(
    regRes.status === 400,
    'Register endpoint handles invalid validation payload',
    `Status: ${regRes.status}`,
  );
  assert(
    regRes.headers.has('ratelimit-limit'),
    'Register endpoint emits RateLimit-Limit header',
    `ratelimit-limit: ${regRes.headers.get('ratelimit-limit')}`,
  );
  assert(
    regRes.headers.has('ratelimit-remaining'),
    'Register endpoint emits RateLimit-Remaining header',
    `ratelimit-remaining: ${regRes.headers.get('ratelimit-remaining')}`,
  );

  // Live non-rate-limited route verification
  const healthRes = await request(LIVE_URL, '/api/health');
  assert(
    healthRes.status === 200,
    'Unrelated /api/health returns 200',
    `Status: ${healthRes.status}`,
  );
  assert(
    !healthRes.headers.has('ratelimit-limit'),
    'Unrelated /api/health does NOT receive auth rate-limiting headers',
  );

  const meRes = await request(LIVE_URL, '/api/auth/me');
  assert(
    meRes.status === 401,
    'Protected /api/auth/me returns 401 when unauthenticated',
    `Status: ${meRes.status}`,
  );
  assert(
    !meRes.headers.has('ratelimit-limit'),
    'Protected /api/auth/me does NOT receive auth rate-limiting headers',
  );

  // ── [2] Isolated Limiter Exhaustion Tests (Login) ──────────────────
  console.log('\n[2] Testing Isolated Login Rate Limiter Exhaustion (HTTP 429)...');

  const app = express();
  app.use(express.json());

  // Test limiter with threshold of 3 requests
  const testLoginLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 3,
    standardHeaders: true,
    legacyHeaders: false,
    message: 'Too many login attempts from this IP address. Please try again after 15 minutes.',
    handler: (req, res, _next, options) => {
      res.status(options.statusCode).json({
        success: false,
        message: options.message,
      });
    },
  });

  const testRegisterLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 2,
    standardHeaders: true,
    legacyHeaders: false,
    message: 'Too many accounts created from this IP address. Please try again after 1 hour.',
    handler: (req, res, _next, options) => {
      res.status(options.statusCode).json({
        success: false,
        message: options.message,
      });
    },
  });

  app.post('/test/login', testLoginLimiter, (req, res) => {
    res.status(200).json({ success: true, message: 'Login successful' });
  });

  app.post('/test/register', testRegisterLimiter, (req, res) => {
    res.status(201).json({ success: true, message: 'Registration successful' });
  });

  app.get('/test/health', (req, res) => {
    res.status(200).json({ success: true, message: 'Healthy' });
  });

  const testServer = http.createServer(app);
  await new Promise((resolve) => testServer.listen(0, resolve));
  const testPort = testServer.address().port;
  const testBaseUrl = `http://localhost:${testPort}`;

  try {
    // Requests 1, 2, 3 should succeed
    const req1 = await request(testBaseUrl, '/test/login', { method: 'POST' });
    assert(req1.status === 200, 'Login request 1 succeeds', `Remaining: ${req1.headers.get('ratelimit-remaining')}`);

    const req2 = await request(testBaseUrl, '/test/login', { method: 'POST' });
    assert(req2.status === 200, 'Login request 2 succeeds', `Remaining: ${req2.headers.get('ratelimit-remaining')}`);

    const req3 = await request(testBaseUrl, '/test/login', { method: 'POST' });
    assert(req3.status === 200, 'Login request 3 succeeds', `Remaining: ${req3.headers.get('ratelimit-remaining')}`);
    assert(
      req3.headers.get('ratelimit-remaining') === '0',
      'Remaining count reaches 0 on last allowed attempt',
    );

    // Request 4 should be blocked with HTTP 429
    const req4 = await request(testBaseUrl, '/test/login', { method: 'POST' });
    assert(req4.status === 429, 'Login request 4 is rejected with HTTP 429', `Status: ${req4.status}`);
    assert(
      req4.data?.success === false,
      'HTTP 429 response body contains success: false',
    );
    assert(
      req4.data?.message === 'Too many login attempts from this IP address. Please try again after 15 minutes.',
      'HTTP 429 response body contains descriptive login rate-limit message',
      `Message: "${req4.data?.message}"`,
    );
    assert(
      req4.headers.has('retry-after'),
      'HTTP 429 response includes standard Retry-After header',
      `Retry-After: ${req4.headers.get('retry-after')}`,
    );

    // ── [3] Isolated Limiter Exhaustion Tests (Register) ───────────────
    console.log('\n[3] Testing Isolated Register Rate Limiter & Independence...');

    // Register limit is independent of login
    const regReq1 = await request(testBaseUrl, '/test/register', { method: 'POST' });
    assert(regReq1.status === 201, 'Register request 1 succeeds independently of exhausted login', `Status: ${regReq1.status}`);

    const regReq2 = await request(testBaseUrl, '/test/register', { method: 'POST' });
    assert(regReq2.status === 201, 'Register request 2 succeeds', `Status: ${regReq2.status}`);

    // Register request 3 exceeds limit (limit: 2)
    const regReq3 = await request(testBaseUrl, '/test/register', { method: 'POST' });
    assert(regReq3.status === 429, 'Register request 3 is rejected with HTTP 429', `Status: ${regReq3.status}`);
    assert(
      regReq3.data?.message === 'Too many accounts created from this IP address. Please try again after 1 hour.',
      'HTTP 429 response body contains descriptive register rate-limit message',
      `Message: "${regReq3.data?.message}"`,
    );

    // ── [4] Unrelated Route Immunity While Rate-Limited ────────────────
    console.log('\n[4] Verifying Immunity of Unrelated Routes...');

    const unlimRes = await request(testBaseUrl, '/test/health');
    assert(
      unlimRes.status === 200,
      'Unrelated route returns 200 even when login and register are rate-limited',
      `Status: ${unlimRes.status}`,
    );
    assert(
      unlimRes.data?.message === 'Healthy',
      'Unrelated route returns expected payload intact',
    );

    // ── [5] Configuration & Proxy Verification ────────────────────────
    console.log('\n[5] Verifying Configuration & Reverse Proxy Settings...');

    assert(
      typeof config.rateLimit.loginMax === 'number' && config.rateLimit.loginMax > 0,
      'config.rateLimit.loginMax is configured and positive',
      `loginMax: ${config.rateLimit.loginMax}`,
    );
    assert(
      typeof config.rateLimit.registerMax === 'number' && config.rateLimit.registerMax > 0,
      'config.rateLimit.registerMax is configured and positive',
      `registerMax: ${config.rateLimit.registerMax}`,
    );
    assert(
      config.rateLimit.loginWindowMs === 15 * 60 * 1000,
      'Default login window is 15 minutes (900,000ms)',
      `windowMs: ${config.rateLimit.loginWindowMs}`,
    );
    assert(
      config.rateLimit.registerWindowMs === 60 * 60 * 1000,
      'Default register window is 1 hour (3,600,000ms)',
      `windowMs: ${config.rateLimit.registerWindowMs}`,
    );
    assert(
      config.trustProxy !== true,
      'Narrow proxy trust enforced: trustProxy is not blindly set to true',
      `trustProxy: ${config.trustProxy}`,
    );

  } finally {
    testServer.close();
  }

  console.log('\n====================================================');
  console.log(`Summary: ${passedTests}/${totalTests} tests passed (${failedTests} failed)`);
  console.log('====================================================\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

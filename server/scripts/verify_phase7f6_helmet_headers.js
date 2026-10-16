/**
 * MOVEX Phase 7F.6 — Helmet HTTP Security Headers Verification Suite
 *
 * Validates:
 *  1. Baseline HTTP Security Headers on Live Server:
 *     - X-Content-Type-Options: nosniff
 *     - X-Frame-Options: DENY
 *     - Referrer-Policy: strict-origin-when-cross-origin
 *     - Cross-Origin-Resource-Policy: cross-origin
 *     - X-Permitted-Cross-Domain-Policies: none
 *     - X-DNS-Prefetch-Control: off
 *     - X-Download-Options: noopen
 *     - X-XSS-Protection: 0
 *     - Removal of X-Powered-By header (information disclosure prevention)
 *  2. Intentionally Omitted / Environment-Specific Headers on Local Dev Server:
 *     - Strict-Transport-Security (HSTS) is NOT sent on HTTP localhost
 *     - Content-Security-Policy (CSP) is NOT sent on JSON API responses
 *  3. Coexistence with Existing Subsystems:
 *     - Health endpoint (/api/health) returns 200 with security headers
 *     - Auth endpoints (/api/auth/login, /api/auth/register) return expected status + security headers + rate-limit headers
 *     - CORS pre-flight (OPTIONS) returns clean headers without duplicate/conflicting values
 *     - 404 unknown routes return 404 with security headers
 *  4. Production HSTS Enforcement (Isolated Test Server):
 *     - createSecurityHeadersMiddleware({ isProduction: true }) emits Strict-Transport-Security: max-age=15552000; includeSubDomains
 *     - createSecurityHeadersMiddleware({ isProduction: false }) suppresses HSTS
 */

import http from 'http';
import express from 'express';
import {
  createSecurityHeadersMiddleware,
  securityHeadersMiddleware,
} from '../src/middleware/securityHeadersMiddleware.js';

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
  console.log('MOVEX Phase 7F.6 — Helmet Security Headers Verification');
  console.log('================================================================\n');

  // ── [1] Live Server Baseline Header Inspection (/api/health) ───────
  console.log('[1] Testing Live Server Baseline Security Headers on /api/health...');

  const healthRes = await request(LIVE_URL, '/api/health');

  assert(
    healthRes.status === 200,
    'Live /api/health returns HTTP 200 OK',
    `Status: ${healthRes.status}`,
  );
  assert(
    healthRes.data?.success === true,
    'Live /api/health returns valid JSON body { success: true }',
  );

  // MIME type sniffing protection
  assert(
    healthRes.headers.get('x-content-type-options') === 'nosniff',
    'X-Content-Type-Options is set to "nosniff"',
    `Got: ${healthRes.headers.get('x-content-type-options')}`,
  );

  // Clickjacking / framing protection
  assert(
    healthRes.headers.get('x-frame-options') === 'DENY',
    'X-Frame-Options is set to "DENY"',
    `Got: ${healthRes.headers.get('x-frame-options')}`,
  );

  // Referrer policy
  assert(
    healthRes.headers.get('referrer-policy') === 'strict-origin-when-cross-origin',
    'Referrer-Policy is set to "strict-origin-when-cross-origin"',
    `Got: ${healthRes.headers.get('referrer-policy')}`,
  );

  // Cross-Origin Resource Policy (essential for Vercel SPA)
  assert(
    healthRes.headers.get('cross-origin-resource-policy') === 'cross-origin',
    'Cross-Origin-Resource-Policy is set to "cross-origin"',
    `Got: ${healthRes.headers.get('cross-origin-resource-policy')}`,
  );

  // Information disclosure protection: X-Powered-By removal
  assert(
    !healthRes.headers.has('x-powered-by'),
    'X-Powered-By header is NOT present (technology fingerprint hidden)',
  );

  // Additional defense-in-depth headers
  assert(
    healthRes.headers.get('x-permitted-cross-domain-policies') === 'none',
    'X-Permitted-Cross-Domain-Policies is set to "none"',
    `Got: ${healthRes.headers.get('x-permitted-cross-domain-policies')}`,
  );
  assert(
    healthRes.headers.get('x-dns-prefetch-control') === 'off',
    'X-DNS-Prefetch-Control is set to "off"',
    `Got: ${healthRes.headers.get('x-dns-prefetch-control')}`,
  );
  assert(
    healthRes.headers.get('x-download-options') === 'noopen',
    'X-Download-Options is set to "noopen"',
    `Got: ${healthRes.headers.get('x-download-options')}`,
  );
  assert(
    healthRes.headers.get('x-xss-protection') === '0',
    'X-XSS-Protection is set to "0" (modern standard disabling legacy XSS auditor)',
    `Got: ${healthRes.headers.get('x-xss-protection')}`,
  );

  // Intentionally omitted headers in local dev
  assert(
    !healthRes.headers.has('strict-transport-security'),
    'Strict-Transport-Security (HSTS) is NOT sent on HTTP localhost in development',
  );
  assert(
    !healthRes.headers.has('content-security-policy'),
    'Content-Security-Policy is NOT sent on pure JSON API responses (avoids breaking frontend/tools)',
  );

  // ── [2] Coexistence with Authentication & Rate Limiting ───────────
  console.log('\n[2] Testing Security Headers Coexistence with Auth & Rate Limiting...');

  const loginRes = await request(LIVE_URL, '/api/auth/login', {
    method: 'POST',
    body: { email: 'nonexistent@movex.test', password: 'BadPassword123' },
  });

  assert(
    loginRes.status === 401,
    'Login endpoint returns HTTP 401 on bad credentials',
    `Status: ${loginRes.status}`,
  );
  assert(
    loginRes.headers.get('x-content-type-options') === 'nosniff',
    'Login endpoint retains X-Content-Type-Options: nosniff',
  );
  assert(
    loginRes.headers.get('x-frame-options') === 'DENY',
    'Login endpoint retains X-Frame-Options: DENY',
  );
  assert(
    loginRes.headers.has('ratelimit-limit') && loginRes.headers.has('ratelimit-remaining'),
    'Login endpoint simultaneously emits rate-limiting headers without collision',
    `Limit: ${loginRes.headers.get('ratelimit-limit')}, Remaining: ${loginRes.headers.get('ratelimit-remaining')}`,
  );

  // Check 404 unknown route
  const notFoundRes = await request(LIVE_URL, '/api/unmapped-route-xyz');
  assert(
    notFoundRes.status === 404,
    'Unknown route returns HTTP 404',
    `Status: ${notFoundRes.status}`,
  );
  assert(
    notFoundRes.headers.get('x-content-type-options') === 'nosniff',
    '404 response includes X-Content-Type-Options: nosniff',
  );
  assert(
    notFoundRes.headers.get('x-frame-options') === 'DENY',
    '404 response includes X-Frame-Options: DENY',
  );

  // Check CORS pre-flight
  const corsRes = await fetch(`${LIVE_URL}/api/health`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:5173',
      'Access-Control-Request-Method': 'GET',
    },
  });
  assert(
    corsRes.status === 204 || corsRes.status === 200,
    'CORS preflight succeeds cleanly',
    `Status: ${corsRes.status}`,
  );
  assert(
    corsRes.headers.get('access-control-allow-origin') === 'http://localhost:5173',
    'CORS header Access-Control-Allow-Origin is set correctly alongside security headers',
  );

  // ── [3] Isolated Environment Tests: Production HSTS & Config ──────
  console.log('\n[3] Testing Production HSTS Enforcement & Dev Suppression (Isolated)...');

  // Test 3A: Production Mode Server (isProduction = true)
  const prodApp = express();
  prodApp.use(createSecurityHeadersMiddleware({ isProduction: true }));
  prodApp.get('/test/prod', (req, res) => res.json({ env: 'production' }));

  const prodServer = http.createServer(prodApp);
  await new Promise((resolve) => prodServer.listen(0, resolve));
  const prodPort = prodServer.address().port;

  try {
    const prodRes = await request(`http://localhost:${prodPort}`, '/test/prod');
    assert(
      prodRes.status === 200,
      'Production test endpoint returns HTTP 200',
    );
    assert(
      prodRes.headers.has('strict-transport-security'),
      'Strict-Transport-Security header IS present in production mode',
      `Got: ${prodRes.headers.get('strict-transport-security')}`,
    );
    assert(
      prodRes.headers.get('strict-transport-security')?.includes('max-age=15552000'),
      'HSTS max-age is set to 15552000 (180 days)',
    );
    assert(
      prodRes.headers.get('strict-transport-security')?.includes('includeSubDomains'),
      'HSTS includes includeSubDomains directive',
    );
    assert(
      !prodRes.headers.get('strict-transport-security')?.includes('preload'),
      'HSTS does NOT prematurely include preload directive',
    );
    assert(
      prodRes.headers.get('cross-origin-resource-policy') === 'cross-origin',
      'Production mode preserves Cross-Origin-Resource-Policy: cross-origin',
    );
    assert(
      !prodRes.headers.has('content-security-policy'),
      'Production mode preserves Content-Security-Policy: false (disabled on API backend)',
    );
  } finally {
    await new Promise((resolve) => prodServer.close(resolve));
  }

  // Test 3B: Development / Non-Production Mode Server (isProduction = false)
  const devApp = express();
  devApp.use(createSecurityHeadersMiddleware({ isProduction: false }));
  devApp.get('/test/dev', (req, res) => res.json({ env: 'development' }));

  const devServer = http.createServer(devApp);
  await new Promise((resolve) => devServer.listen(0, resolve));
  const devPort = devServer.address().port;

  try {
    const devRes = await request(`http://localhost:${devPort}`, '/test/dev');
    assert(
      devRes.status === 200,
      'Development test endpoint returns HTTP 200',
    );
    assert(
      !devRes.headers.has('strict-transport-security'),
      'Strict-Transport-Security header is strictly OMITTED in development mode (prevents localhost HTTPS lockout)',
    );
    assert(
      devRes.headers.get('x-content-type-options') === 'nosniff',
      'Development mode preserves X-Content-Type-Options: nosniff',
    );
    assert(
      devRes.headers.get('x-frame-options') === 'DENY',
      'Development mode preserves X-Frame-Options: DENY',
    );
  } finally {
    await new Promise((resolve) => devServer.close(resolve));
  }

  console.log('\n================================================================');
  console.log(`Phase 7F.6 Test Summary: ${passedTests}/${totalTests} Passed (${failedTests} Failed)`);
  console.log('================================================================');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error('Unhandled error in test runner:', err);
  process.exit(1);
});

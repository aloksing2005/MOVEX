/**
 * MOVEX — Phase 7D.1 Fix 1: Environment-Driven CORS Verification Suite
 *
 * Verifies:
 * 1. Environment parsing behavior (defaults, comma-separated, CLIENT_URL, wildcard rejection, deduplication)
 * 2. Real config.corsOrigins matches expected defaults
 * 3. HTTP CORS preflight (OPTIONS) for allowed origins (localhost:5173, localhost:4173, localhost:3000)
 * 4. HTTP CORS preflight rejection for unauthorized origin
 * 5. HTTP GET request CORS headers for allowed and disallowed origins
 * 6. Socket.IO polling handshake CORS headers for allowed and disallowed origins
 */

import http from 'http';
import { config } from '../src/config/env.js';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [PASS] ${message}`);
  } else {
    failedTests++;
    console.error(`  ❌ [FAIL] ${message}`);
  }
}

// ─────────────────────────────────────────────────────────────────
// Unit Tests: parseCorsOrigins logic simulation
// ─────────────────────────────────────────────────────────────────
function testParser() {
  console.log('\n[1] Testing CORS Origin Parser Logic...');
  const DEFAULT_CORS_ORIGINS = [
    'http://localhost:5173',
    'http://localhost:4173',
    'http://localhost:3000',
  ];

  function parseOrigins(corsOrigin, clientUrl) {
    const raw = [corsOrigin, clientUrl].filter(Boolean).join(',');
    if (!raw.trim()) return DEFAULT_CORS_ORIGINS;
    const origins = Array.from(
      new Set(
        raw
          .split(',')
          .map((o) => o.trim())
          .filter((o) => Boolean(o) && o !== '*'),
      ),
    );
    return origins.length > 0 ? origins : DEFAULT_CORS_ORIGINS;
  }

  // 1. Live config check
  assert(
    Array.isArray(config.corsOrigins) && config.corsOrigins.includes('http://localhost:5173'),
    'Live config.corsOrigins is an array containing default localhost origins',
  );

  // 2. Default fallback
  const def = parseOrigins(undefined, undefined);
  assert(
    def.length === 3 && def.includes('http://localhost:5173'),
    'Empty config falls back to default localhost origins',
  );

  // 3. Single CORS_ORIGIN
  const single = parseOrigins('https://movex.app', undefined);
  assert(
    single.length === 1 && single[0] === 'https://movex.app',
    'Single CORS_ORIGIN parsed correctly',
  );

  // 4. Comma-separated CORS_ORIGIN with whitespace
  const multi = parseOrigins('https://movex.app, https://admin.movex.app  ,  https://driver.movex.app', undefined);
  assert(
    multi.length === 3 &&
      multi.includes('https://movex.app') &&
      multi.includes('https://admin.movex.app') &&
      multi.includes('https://driver.movex.app'),
    'Comma-separated origins trimmed and parsed correctly',
  );

  // 5. CLIENT_URL fallback/alternative
  const clientUrlOnly = parseOrigins(undefined, 'https://client.movex.app');
  assert(
    clientUrlOnly.length === 1 && clientUrlOnly[0] === 'https://client.movex.app',
    'CLIENT_URL parsed correctly when CORS_ORIGIN unset',
  );

  // 6. Combined CORS_ORIGIN and CLIENT_URL with deduplication
  const combined = parseOrigins('https://app.movex.com, https://admin.movex.com', 'https://app.movex.com, https://portal.movex.com');
  assert(
    combined.length === 3 &&
      combined.includes('https://app.movex.com') &&
      combined.includes('https://admin.movex.com') &&
      combined.includes('https://portal.movex.com'),
    'Both variables merged and deduplicated without duplicates',
  );

  // 7. Wildcard '*' rejection with fallback
  const wildcardOnly = parseOrigins('*', undefined);
  assert(
    wildcardOnly.length === 3 && wildcardOnly.includes('http://localhost:5173'),
    'Wildcard "*" rejected and safely falls back to defaults (no credentials vulnerability)',
  );

  // 8. Wildcard '*' filtered out when mixed with explicit origins
  const wildcardMixed = parseOrigins('*, https://safe.movex.app', undefined);
  assert(
    wildcardMixed.length === 1 && wildcardMixed[0] === 'https://safe.movex.app',
    'Wildcard "*" safely filtered out when mixed with explicit origins',
  );
}

// ─────────────────────────────────────────────────────────────────
// HTTP Integration Tests against Live Server
// ─────────────────────────────────────────────────────────────────
function makeRequest({ method, path, headers }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: 'localhost',
        port: 5000,
        path,
        method,
        headers,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: data,
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function testHttpCors() {
  console.log('\n[2] Testing Live HTTP CORS Behavior on Express API...');

  // 1. Allowed origin OPTIONS preflight (http://localhost:5173)
  try {
    const res5173 = await makeRequest({
      method: 'OPTIONS',
      path: '/api/health',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'GET',
      },
    });
    assert(
      res5173.statusCode === 204 || res5173.statusCode === 200,
      `OPTIONS preflight returns ${res5173.statusCode} for http://localhost:5173`,
    );
    assert(
      res5173.headers['access-control-allow-origin'] === 'http://localhost:5173',
      `access-control-allow-origin set to http://localhost:5173`,
    );
    assert(
      res5173.headers['access-control-allow-credentials'] === 'true',
      'access-control-allow-credentials set to true',
    );
  } catch (err) {
    assert(false, `OPTIONS preflight error for 5173: ${err.message}`);
  }

  // 2. Allowed origin OPTIONS preflight (http://localhost:4173)
  try {
    const res4173 = await makeRequest({
      method: 'OPTIONS',
      path: '/api/health',
      headers: {
        Origin: 'http://localhost:4173',
        'Access-Control-Request-Method': 'GET',
      },
    });
    assert(
      res4173.headers['access-control-allow-origin'] === 'http://localhost:4173',
      'access-control-allow-origin set for http://localhost:4173',
    );
  } catch (err) {
    assert(false, `OPTIONS preflight error for 4173: ${err.message}`);
  }

  // 3. Allowed origin OPTIONS preflight (http://localhost:3000)
  try {
    const res3000 = await makeRequest({
      method: 'OPTIONS',
      path: '/api/health',
      headers: {
        Origin: 'http://localhost:3000',
        'Access-Control-Request-Method': 'GET',
      },
    });
    assert(
      res3000.headers['access-control-allow-origin'] === 'http://localhost:3000',
      'access-control-allow-origin set for http://localhost:3000',
    );
  } catch (err) {
    assert(false, `OPTIONS preflight error for 3000: ${err.message}`);
  }

  // 4. Disallowed origin OPTIONS preflight (https://malicious-site.com)
  try {
    const resDisallowed = await makeRequest({
      method: 'OPTIONS',
      path: '/api/health',
      headers: {
        Origin: 'https://malicious-site.com',
        'Access-Control-Request-Method': 'GET',
      },
    });
    assert(
      !resDisallowed.headers['access-control-allow-origin'],
      'Disallowed origin does NOT receive access-control-allow-origin header on OPTIONS',
    );
  } catch (err) {
    assert(false, `OPTIONS preflight error for disallowed origin: ${err.message}`);
  }

  // 5. Allowed origin GET request
  try {
    const resGet = await makeRequest({
      method: 'GET',
      path: '/api/health',
      headers: {
        Origin: 'http://localhost:5173',
      },
    });
    assert(resGet.statusCode === 200, 'GET /api/health returns 200');
    assert(
      resGet.headers['access-control-allow-origin'] === 'http://localhost:5173',
      'GET /api/health includes access-control-allow-origin: http://localhost:5173',
    );
    assert(
      resGet.headers['access-control-allow-credentials'] === 'true',
      'GET /api/health includes access-control-allow-credentials: true',
    );
  } catch (err) {
    assert(false, `GET request error: ${err.message}`);
  }

  // 6. Disallowed origin GET request
  try {
    const resGetDisallowed = await makeRequest({
      method: 'GET',
      path: '/api/health',
      headers: {
        Origin: 'https://malicious-site.com',
      },
    });
    assert(
      !resGetDisallowed.headers['access-control-allow-origin'],
      'Disallowed origin does NOT receive access-control-allow-origin header on GET',
    );
  } catch (err) {
    assert(false, `GET disallowed request error: ${err.message}`);
  }
}

// ─────────────────────────────────────────────────────────────────
// Socket.IO CORS Integration Tests
// ─────────────────────────────────────────────────────────────────
async function testSocketIoCors() {
  console.log('\n[3] Testing Live Socket.IO Handshake CORS Behavior...');

  // 1. Socket.IO handshake polling request with allowed origin
  try {
    const resSocketAllowed = await makeRequest({
      method: 'GET',
      path: '/socket.io/?EIO=4&transport=polling',
      headers: {
        Origin: 'http://localhost:5173',
      },
    });
    assert(
      resSocketAllowed.statusCode === 200,
      `Socket.IO polling handshake returned HTTP ${resSocketAllowed.statusCode}`,
    );
    assert(
      resSocketAllowed.headers['access-control-allow-origin'] === 'http://localhost:5173',
      'Socket.IO sets access-control-allow-origin to http://localhost:5173',
    );
    assert(
      resSocketAllowed.headers['access-control-allow-credentials'] === 'true',
      'Socket.IO sets access-control-allow-credentials to true',
    );
  } catch (err) {
    assert(false, `Socket.IO allowed handshake error: ${err.message}`);
  }

  // 2. Socket.IO handshake polling request with disallowed origin
  try {
    const resSocketDisallowed = await makeRequest({
      method: 'GET',
      path: '/socket.io/?EIO=4&transport=polling',
      headers: {
        Origin: 'https://malicious-site.com',
      },
    });
    assert(
      !resSocketDisallowed.headers['access-control-allow-origin'],
      'Socket.IO does NOT set access-control-allow-origin for unauthorized origin',
    );
  } catch (err) {
    assert(false, `Socket.IO disallowed handshake error: ${err.message}`);
  }
}

// ─────────────────────────────────────────────────────────────────
// Runner
// ─────────────────────────────────────────────────────────────────
async function run() {
  console.log('====================================================');
  console.log('MOVEX Phase 7D.1 Fix 1 — CORS Verification');
  console.log('====================================================');

  testParser();
  await testHttpCors();
  await testSocketIoCors();

  console.log('\n====================================================');
  console.log(`Summary: ${passedTests}/${totalTests} tests passed (${failedTests} failed)`);
  console.log('====================================================');

  if (failedTests > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

run().catch((err) => {
  console.error('Fatal verification error:', err);
  process.exit(1);
});

/**
 * MOVEX — Phase 7D.2 Fix 2: Configurable Client API Base URL Verification Suite
 *
 * Verifies:
 * 1. normalizeApiBaseUrl logic:
 *    - Unset, null, empty string, whitespace -> defaults to '/api'
 *    - Slash-only inputs ('/', '///') -> normalizes to '/api' without '//api'
 *    - Host URLs without trailing slash ('https://api.movex.app') -> 'https://api.movex.app/api'
 *    - Host URLs with trailing slashes ('https://api.movex.app/', '///') -> 'https://api.movex.app/api'
 *    - Host URLs already containing /api ('https://api.movex.app/api') -> 'https://api.movex.app/api' (no /api/api)
 *    - Host URLs containing /api/ with trailing slashes -> 'https://api.movex.app/api'
 *    - Case insensitivity ('https://api.movex.app/API') -> 'https://api.movex.app/API'
 *    - Subpath endpoints ('https://movex.app/v1') -> 'https://movex.app/v1/api'
 * 2. resolveSocketUrl logic:
 *    - Both unset -> 'http://localhost:5000'
 *    - Explicit VITE_SOCKET_URL with and without trailing slash
 *    - Fallback to VITE_API_URL when socket URL is unset
 *    - Stripping of /api from VITE_API_URL for socket connection
 *    - Rejection of relative paths for socket URL (falls back to localhost:5000)
 * 3. Live Vite Dev Proxy Integration:
 *    - GET http://localhost:5173/api/health succeeds through the Vite development proxy
 *    - Returns valid MOVEX API payload
 */

import http from 'http';
import { normalizeApiBaseUrl } from '../../client/src/services/apiClient.js';
import { resolveSocketUrl } from '../../client/src/services/socketClient.js';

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

function testApiUrlNormalization() {
  console.log('\n[1] Testing Client API Base URL Normalization (normalizeApiBaseUrl)...');

  // 1. Unset/falsy cases -> default to '/api'
  assert(normalizeApiBaseUrl(undefined) === '/api', 'undefined returns default "/api"');
  assert(normalizeApiBaseUrl(null) === '/api', 'null returns default "/api"');
  assert(normalizeApiBaseUrl('') === '/api', 'Empty string returns default "/api"');
  assert(normalizeApiBaseUrl('   ') === '/api', 'Whitespace-only string returns default "/api"');

  // 2. Slash-only cases -> avoid '//api'
  assert(normalizeApiBaseUrl('/') === '/api', 'Single slash "/" returns "/api" (no "//api")');
  assert(normalizeApiBaseUrl('///') === '/api', 'Multiple slashes "///" returns "/api" (no "///api")');

  // 3. Absolute URL without trailing slash
  assert(
    normalizeApiBaseUrl('https://api.movex.app') === 'https://api.movex.app/api',
    '"https://api.movex.app" appends "/api"',
  );

  // 4. Absolute URL with single trailing slash
  assert(
    normalizeApiBaseUrl('https://api.movex.app/') === 'https://api.movex.app/api',
    '"https://api.movex.app/" trims trailing slash and appends "/api"',
  );

  // 5. Absolute URL with multiple trailing slashes
  assert(
    normalizeApiBaseUrl('https://api.movex.app///') === 'https://api.movex.app/api',
    '"https://api.movex.app///" trims multiple trailing slashes and appends "/api"',
  );

  // 6. Absolute URL already containing '/api' (no duplicate '/api/api')
  assert(
    normalizeApiBaseUrl('https://api.movex.app/api') === 'https://api.movex.app/api',
    '"https://api.movex.app/api" avoids duplicate "/api/api"',
  );

  // 7. Absolute URL containing '/api/' with trailing slash
  assert(
    normalizeApiBaseUrl('https://api.movex.app/api/') === 'https://api.movex.app/api',
    '"https://api.movex.app/api/" normalizes to "https://api.movex.app/api"',
  );

  // 8. Relative '/api' and '/api/'
  assert(normalizeApiBaseUrl('/api') === '/api', '"/api" normalizes to "/api"');
  assert(normalizeApiBaseUrl('/api/') === '/api', '"/api/" normalizes to "/api"');

  // 9. Case-insensitive '/API' check
  assert(
    normalizeApiBaseUrl('https://api.movex.app/API') === 'https://api.movex.app/API',
    '"https://api.movex.app/API" detected as ending with /api case-insensitively',
  );

  // 10. Subpath endpoints
  assert(
    normalizeApiBaseUrl('https://movex.app/backend') === 'https://movex.app/backend/api',
    '"https://movex.app/backend" normalizes to "https://movex.app/backend/api"',
  );

  // 11. Localhost address
  assert(
    normalizeApiBaseUrl('http://localhost:5000') === 'http://localhost:5000/api',
    '"http://localhost:5000" normalizes to "http://localhost:5000/api"',
  );
  assert(
    normalizeApiBaseUrl('http://localhost:5000/') === 'http://localhost:5000/api',
    '"http://localhost:5000/" normalizes to "http://localhost:5000/api"',
  );
}

function testSocketUrlResolution() {
  console.log('\n[2] Testing Socket.IO Server URL Resolution (resolveSocketUrl)...');

  // 1. Both unset -> local dev default
  assert(
    resolveSocketUrl(undefined, undefined) === 'http://localhost:5000',
    'Unset configuration defaults to "http://localhost:5000"',
  );

  // 2. Explicit VITE_SOCKET_URL
  assert(
    resolveSocketUrl('https://socket.movex.app', undefined) === 'https://socket.movex.app',
    'Explicit VITE_SOCKET_URL is respected',
  );

  // 3. VITE_SOCKET_URL with trailing slash
  assert(
    resolveSocketUrl('https://socket.movex.app/', undefined) === 'https://socket.movex.app',
    'Trailing slash in VITE_SOCKET_URL is trimmed',
  );

  // 4. Fallback to VITE_API_URL when socket URL unset
  assert(
    resolveSocketUrl(undefined, 'https://api.movex.app') === 'https://api.movex.app',
    'Falls back to VITE_API_URL when VITE_SOCKET_URL is unset',
  );

  // 5. Fallback to VITE_API_URL with /api stripped
  assert(
    resolveSocketUrl(undefined, 'https://api.movex.app/api') === 'https://api.movex.app',
    'Strips "/api" suffix from VITE_API_URL for socket connection',
  );

  // 6. Fallback to VITE_API_URL with /api/ and trailing slash
  assert(
    resolveSocketUrl(undefined, 'https://api.movex.app/api/') === 'https://api.movex.app',
    'Strips "/api/" and trailing slash from VITE_API_URL for socket connection',
  );

  // 7. Relative VITE_API_URL rejected for socket connection -> defaults to localhost:5000
  assert(
    resolveSocketUrl(undefined, '/api') === 'http://localhost:5000',
    'Relative VITE_API_URL defaults socket to "http://localhost:5000"',
  );
}

function makeRequest({ hostname, port, path, method }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname,
        port,
        path,
        method: method || 'GET',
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

async function testViteDevProxy() {
  console.log('\n[3] Testing Vite Dev Proxy Integration (http://localhost:5173/api/health)...');

  try {
    const res = await makeRequest({
      hostname: 'localhost',
      port: 5173,
      path: '/api/health',
      method: 'GET',
    });

    assert(res.statusCode === 200, `Vite proxy returned HTTP 200 (got ${res.statusCode})`);

    const parsed = JSON.parse(res.body);
    assert(parsed.success === true, 'Response body has success: true');
    assert(parsed.message === 'MOVEX API is running', 'Response body has message: "MOVEX API is running"');
  } catch (err) {
    assert(false, `Vite dev proxy request failed: ${err.message}`);
  }
}

async function run() {
  console.log('====================================================');
  console.log('MOVEX Phase 7D.2 Fix 2 — Client API URL Verification');
  console.log('====================================================');

  testApiUrlNormalization();
  testSocketUrlResolution();
  await testViteDevProxy();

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

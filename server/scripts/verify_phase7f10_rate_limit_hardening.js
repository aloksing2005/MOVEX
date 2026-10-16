/**
 * MOVEX Phase 7F.10 — Production Rate-Limit Configuration Hardening Verification Suite
 *
 * Validates:
 *  1. Environment Detection Normalization:
 *     - Case-insensitive ('production', 'Production', 'PRODUCTION', ' Production ')
 *     - Whitespace-trimmed ('  production  ', '  development  ', '  test  ')
 *     - Safe defaulting for empty / undefined / null to 'development'
 *     - Fail-fast rejection of invalid/unsupported environments ('prod', 'staging', 'qa')
 *       with code ERR_INVALID_NODE_ENV
 *  2. Strict Positive Integer Rate-Limit Override Validation:
 *     - Accepts only valid positive integers (/^[1-9]\d*$/ && Number.isSafeInteger)
 *     - Preserves defaults when variables are genuinely absent (undefined)
 *     - Rejects malformed values: 'abc', '15abc', 'abc15'
 *     - Rejects non-positive numbers: '0', '-5', '-100'
 *     - Rejects decimals: '15.5', '0.5'
 *     - Rejects empty explicit overrides: ''
 *     - Rejects unsafe numbers: '9999999999999999999999999'
 *     - Throws ERR_INVALID_RATE_LIMIT_CONFIG identifying variable name without exposing secrets
 *  3. Default Rate Limits Preservation:
 *     - Production defaults:
 *       * Login: 15 / 15m (900000ms)
 *       * Register: 10 / 1h (3600000ms)
 *       * Ride creation: 15 / 10m (600000ms)
 *       * Driver location updates: 60 / 1m (60000ms)
 *     - Development defaults:
 *       * Login: 100 / 15m
 *       * Register: 100 / 1h
 *       * Ride creation: 100 / 10m
 *       * Driver location updates: 120 / 1m
 *  4. Valid Explicit Overrides & Aliases:
 *     - Valid positive integer overrides are correctly applied
 *     - Ride creation alias (RATE_LIMIT_RIDE_CREATION_MAX / WINDOW_MS) works
 *     - Driver location alias (RATE_LIMIT_DRIVER_LOCATION_MAX / WINDOW_MS) works
 *  5. Reverse Proxy Trust (TRUST_PROXY) Configuration:
 *     - Production default: 1 hop
 *     - Development/test default: false
 *     - 'true' coerces to 1 hop
 *     - 'false' and '0' coerce to false
 *     - Numeric strings (e.g. '2') parse to number 2
 *     - Invalid values fail fast with ERR_INVALID_TRUST_PROXY_CONFIG
 *  6. Isolated Subprocess Fail-Fast Tests:
 *     - Verifies child processes exit with code 1 and descriptive fatal errors
 *       when given invalid rate limit or trust proxy variables
 *     - Verifies secrets are never printed or leaked in error messages
 *  7. Live Server Route Contracts & Invariants:
 *     - /api/health returns normalized environment
 *     - /api/auth/login includes standard rate-limit headers
 *     - /api/rides unauthenticated 401
 *     - /api/driver/location unauthenticated 401
 */

import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  parseNodeEnv,
  parsePositiveInt,
  parseTrustProxy,
  resolveAliasedEnv,
} from '../src/config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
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

/**
 * Spawns a child node process with custom environment variables to evaluate
 * configuration loading in isolation.
 */
function runConfigEval(envOverrides = {}, evalExpression = 'console.log(JSON.stringify(config))') {
  return new Promise((resolve) => {
    const code = `
      import { config } from './src/config/env.js';
      ${evalExpression};
    `;
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], {
      cwd: path.resolve(__dirname, '..'),
      env: {
        ...process.env,
        ...envOverrides,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('close', (code) => {
      resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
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
  console.log('MOVEX Phase 7F.10 — Production Rate-Limit Hardening Verification');
  console.log('================================================================\n');

  // ─────────────────────────────────────────────────────────────
  // 1. Environment Detection Normalization Unit Tests
  // ─────────────────────────────────────────────────────────────
  console.log('── [1] Environment Detection Normalization ─────────────────────');

  const prodVariations = ['production', 'Production', 'PRODUCTION', ' Production ', '  production  '];
  for (const val of prodVariations) {
    const parsed = parseNodeEnv(val);
    assert(
      parsed === 'production',
      `parseNodeEnv('${val}') normalizes to 'production'`,
      `result=${parsed}`
    );
  }

  const devVariations = ['development', 'Development', 'DEVELOPMENT', '  development  '];
  for (const val of devVariations) {
    const parsed = parseNodeEnv(val);
    assert(
      parsed === 'development',
      `parseNodeEnv('${val}') normalizes to 'development'`,
      `result=${parsed}`
    );
  }

  const testVariations = ['test', 'Test', 'TEST', '  test  '];
  for (const val of testVariations) {
    const parsed = parseNodeEnv(val);
    assert(
      parsed === 'test',
      `parseNodeEnv('${val}') normalizes to 'test'`,
      `result=${parsed}`
    );
  }

  // Safe defaults for absent / empty
  assert(parseNodeEnv(undefined) === 'development', 'parseNodeEnv(undefined) safely defaults to development');
  assert(parseNodeEnv(null) === 'development', 'parseNodeEnv(null) safely defaults to development');
  assert(parseNodeEnv('') === 'development', 'parseNodeEnv("") safely defaults to development');
  assert(parseNodeEnv('   ') === 'development', 'parseNodeEnv("   ") safely defaults to development');

  // Unsupported environments fail fast
  const unsupportedEnvs = ['prod', 'staging', 'qa', 'local', 'unknown'];
  for (const val of unsupportedEnvs) {
    let failedFast = false;
    let errCode = null;
    try {
      parseNodeEnv(val);
    } catch (err) {
      failedFast = true;
      errCode = err.code;
    }
    assert(
      failedFast && errCode === 'ERR_INVALID_NODE_ENV',
      `Unsupported NODE_ENV='${val}' throws ERR_INVALID_NODE_ENV`,
      `code=${errCode}`
    );
  }

  // ─────────────────────────────────────────────────────────────
  // 2. Strict Rate-Limit Positive Integer Parsing Unit Tests
  // ─────────────────────────────────────────────────────────────
  console.log('\n── [2] Strict Rate-Limit Override Validation ───────────────────');

  // Preserves default when undefined
  assert(
    parsePositiveInt(undefined, 15, 'AUTH_RATE_LIMIT_LOGIN_MAX') === 15,
    'parsePositiveInt preserves default 15 when variable is undefined'
  );
  assert(
    parsePositiveInt(undefined, 900000, 'AUTH_RATE_LIMIT_LOGIN_WINDOW_MS') === 900000,
    'parsePositiveInt preserves default 900000 when variable is undefined'
  );

  // Parses valid integers
  assert(
    parsePositiveInt('25', 15, 'AUTH_RATE_LIMIT_LOGIN_MAX') === 25,
    'parsePositiveInt parses string "25" to number 25'
  );
  assert(
    parsePositiveInt('  50  ', 15, 'AUTH_RATE_LIMIT_LOGIN_MAX') === 50,
    'parsePositiveInt handles surrounding whitespace "  50  "'
  );
  assert(
    parsePositiveInt(100, 15, 'AUTH_RATE_LIMIT_LOGIN_MAX') === 100,
    'parsePositiveInt accepts valid numeric literal 100'
  );

  // Rejects invalid inputs
  const invalidOverrides = [
    { val: '', label: 'empty string' },
    { val: '   ', label: 'whitespace only' },
    { val: '0', label: 'zero "0"' },
    { val: 0, label: 'zero number 0' },
    { val: '-1', label: 'negative string "-1"' },
    { val: -15, label: 'negative number -15' },
    { val: '15.5', label: 'decimal "15.5"' },
    { val: '0.9', label: 'decimal "0.9"' },
    { val: 'abc', label: 'alphabetic string "abc"' },
    { val: '15abc', label: 'trailing alphanumeric "15abc"' },
    { val: 'abc15', label: 'leading alphanumeric "abc15"' },
    { val: '15 20', label: 'spaced numbers "15 20"' },
    { val: 'true', label: 'boolean string "true"' },
    { val: 'false', label: 'boolean string "false"' },
    { val: '999999999999999999999999999', label: 'unsafe integer' },
  ];

  for (const { val, label } of invalidOverrides) {
    let failedFast = false;
    let errCode = null;
    let errMsg = '';
    try {
      parsePositiveInt(val, 15, 'TEST_VAR');
    } catch (err) {
      failedFast = true;
      errCode = err.code;
      errMsg = err.message;
    }
    assert(
      failedFast && errCode === 'ERR_INVALID_RATE_LIMIT_CONFIG',
      `parsePositiveInt strictly rejects ${label}`,
      `code=${errCode}`
    );
    assert(
      errMsg.includes('TEST_VAR'),
      `Error message explicitly names the invalid variable for ${label}`
    );
  }

  // ─────────────────────────────────────────────────────────────
  // 3. Reverse Proxy Trust (TRUST_PROXY) Unit Tests
  // ─────────────────────────────────────────────────────────────
  console.log('\n── [3] Reverse Proxy Trust Configuration ───────────────────────');

  assert(parseTrustProxy(true, undefined) === 1, 'Production default TRUST_PROXY is 1 (hop)');
  assert(parseTrustProxy(false, undefined) === false, 'Development/test default TRUST_PROXY is false');
  assert(parseTrustProxy(true, '1') === 1, 'Explicit TRUST_PROXY=1 parses to 1');
  assert(parseTrustProxy(true, '2') === 2, 'Explicit TRUST_PROXY=2 parses to 2');
  assert(parseTrustProxy(true, 'true') === 1, "TRUST_PROXY='true' coerces safely to 1 hop");
  assert(parseTrustProxy(true, 'false') === false, "TRUST_PROXY='false' coerces to false");
  assert(parseTrustProxy(true, '0') === false, "TRUST_PROXY='0' coerces to false");

  const invalidTrustProxies = ['abc', '-1', '1.5', '', '  '];
  for (const val of invalidTrustProxies) {
    let failedFast = false;
    let errCode = null;
    try {
      parseTrustProxy(true, val);
    } catch (err) {
      failedFast = true;
      errCode = err.code;
    }
    assert(
      failedFast && errCode === 'ERR_INVALID_TRUST_PROXY_CONFIG',
      `parseTrustProxy rejects invalid value '${val}' with ERR_INVALID_TRUST_PROXY_CONFIG`,
      `code=${errCode}`
    );
  }

  // ─────────────────────────────────────────────────────────────
  // 4. Subprocess Configuration: Intended Defaults & Whitespace Safety
  // ─────────────────────────────────────────────────────────────
  console.log('\n── [4] Subprocess Configuration Defaults (Isolated Processes) ──');

  // Test Production Defaults
  const prodResult = await runConfigEval(
    {
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb://localhost:27017/movex_dummy',
      JWT_SECRET: 'dummy_production_secret_min32chars_abcdefghijk',
      AUTH_RATE_LIMIT_LOGIN_MAX: undefined,
      AUTH_RATE_LIMIT_LOGIN_WINDOW_MS: undefined,
      AUTH_RATE_LIMIT_REGISTER_MAX: undefined,
      AUTH_RATE_LIMIT_REGISTER_WINDOW_MS: undefined,
      RIDE_CREATION_RATE_LIMIT_MAX: undefined,
      RIDE_CREATION_RATE_LIMIT_WINDOW_MS: undefined,
      DRIVER_LOCATION_RATE_LIMIT_MAX: undefined,
      DRIVER_LOCATION_RATE_LIMIT_WINDOW_MS: undefined,
      TRUST_PROXY: undefined,
    },
    'console.log(JSON.stringify({ rateLimit: config.rateLimit, trustProxy: config.trustProxy, nodeEnv: config.nodeEnv }))'
  );

  assert(prodResult.code === 0, 'Production config evaluation process exited cleanly with code 0');
  const prodConfig = prodResult.stdout ? JSON.parse(prodResult.stdout) : {};

  assert(prodConfig.nodeEnv === 'production', 'Subprocess normalized NODE_ENV is production');
  assert(prodConfig.rateLimit?.loginMax === 15, 'Production loginMax default is 15', `got ${prodConfig.rateLimit?.loginMax}`);
  assert(prodConfig.rateLimit?.loginWindowMs === 900000, 'Production loginWindowMs default is 900000 (15m)');
  assert(prodConfig.rateLimit?.registerMax === 10, 'Production registerMax default is 10', `got ${prodConfig.rateLimit?.registerMax}`);
  assert(prodConfig.rateLimit?.registerWindowMs === 3600000, 'Production registerWindowMs default is 3600000 (1h)');
  assert(prodConfig.rateLimit?.rideCreationMax === 15, 'Production rideCreationMax default is 15', `got ${prodConfig.rateLimit?.rideCreationMax}`);
  assert(prodConfig.rateLimit?.rideCreationWindowMs === 600000, 'Production rideCreationWindowMs default is 600000 (10m)');
  assert(prodConfig.rateLimit?.driverLocationMax === 60, 'Production driverLocationMax default is 60', `got ${prodConfig.rateLimit?.driverLocationMax}`);
  assert(prodConfig.rateLimit?.driverLocationWindowMs === 60000, 'Production driverLocationWindowMs default is 60000 (1m)');
  assert(prodConfig.trustProxy === 1, 'Production trustProxy default is 1');

  // Test Mixed-Case & Whitespace Production Variant (' Production ')
  const mixedProdResult = await runConfigEval(
    {
      NODE_ENV: '  Production  ',
      MONGODB_URI: 'mongodb://localhost:27017/movex_dummy',
      JWT_SECRET: 'dummy_production_secret_min32chars_abcdefghijk',
      AUTH_RATE_LIMIT_LOGIN_MAX: undefined,
    },
    'console.log(JSON.stringify({ rateLimit: config.rateLimit, nodeEnv: config.nodeEnv }))'
  );

  assert(mixedProdResult.code === 0, 'Whitespace/mixed-case NODE_ENV="  Production  " exited code 0');
  const mixedProdConfig = mixedProdResult.stdout ? JSON.parse(mixedProdResult.stdout) : {};
  assert(mixedProdConfig.nodeEnv === 'production', 'Normalized environment is strictly "production"');
  assert(
    mixedProdConfig.rateLimit?.loginMax === 15 && mixedProdConfig.rateLimit?.registerMax === 10,
    'Whitespace/mixed-case Production receives strict production limits (15 & 10), NEVER dev defaults (100)'
  );

  // Test Development Defaults
  const devResult = await runConfigEval(
    {
      NODE_ENV: 'development',
      MONGODB_URI: 'mongodb://localhost:27017/movex_dummy',
      JWT_SECRET: 'dummy_dev_secret_min32chars_abcdefghijk',
      AUTH_RATE_LIMIT_LOGIN_MAX: undefined,
      AUTH_RATE_LIMIT_REGISTER_MAX: undefined,
      RIDE_CREATION_RATE_LIMIT_MAX: undefined,
      DRIVER_LOCATION_RATE_LIMIT_MAX: undefined,
      TRUST_PROXY: undefined,
    },
    'console.log(JSON.stringify({ rateLimit: config.rateLimit, trustProxy: config.trustProxy, nodeEnv: config.nodeEnv }))'
  );

  assert(devResult.code === 0, 'Development config evaluation process exited cleanly with code 0');
  const devConfig = devResult.stdout ? JSON.parse(devResult.stdout) : {};
  assert(devConfig.nodeEnv === 'development', 'Subprocess normalized NODE_ENV is development');
  assert(devConfig.rateLimit?.loginMax === 100, 'Development loginMax default is 100');
  assert(devConfig.rateLimit?.registerMax === 100, 'Development registerMax default is 100');
  assert(devConfig.rateLimit?.rideCreationMax === 100, 'Development rideCreationMax default is 100');
  assert(devConfig.rateLimit?.driverLocationMax === 120, 'Development driverLocationMax default is 120');
  assert(devConfig.trustProxy === false, 'Development trustProxy default is false');

  // ─────────────────────────────────────────────────────────────
  // 5. Valid Explicit Overrides & Aliases in Subprocess
  // ─────────────────────────────────────────────────────────────
  console.log('\n── [5] Valid Explicit Overrides & Aliases ──────────────────────');

  const overrideResult = await runConfigEval(
    {
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb://localhost:27017/movex_dummy',
      JWT_SECRET: 'dummy_production_secret_min32chars_abcdefghijk',
      AUTH_RATE_LIMIT_LOGIN_MAX: '25',
      AUTH_RATE_LIMIT_LOGIN_WINDOW_MS: '300000',
      AUTH_RATE_LIMIT_REGISTER_MAX: '5',
      AUTH_RATE_LIMIT_REGISTER_WINDOW_MS: '1800000',
      // Primary name for ride creation:
      RIDE_CREATION_RATE_LIMIT_MAX: '30',
      RIDE_CREATION_RATE_LIMIT_WINDOW_MS: '120000',
      // Alias name for driver location:
      RATE_LIMIT_DRIVER_LOCATION_MAX: '75',
      RATE_LIMIT_DRIVER_LOCATION_WINDOW_MS: '45000',
      TRUST_PROXY: '3',
    },
    'console.log(JSON.stringify({ rateLimit: config.rateLimit, trustProxy: config.trustProxy }))'
  );

  assert(overrideResult.code === 0, 'Valid overrides process exited cleanly with code 0');
  const overrideConfig = overrideResult.stdout ? JSON.parse(overrideResult.stdout) : {};
  assert(overrideConfig.rateLimit?.loginMax === 25, 'AUTH_RATE_LIMIT_LOGIN_MAX override 25 applied');
  assert(overrideConfig.rateLimit?.loginWindowMs === 300000, 'AUTH_RATE_LIMIT_LOGIN_WINDOW_MS override 300000 applied');
  assert(overrideConfig.rateLimit?.registerMax === 5, 'AUTH_RATE_LIMIT_REGISTER_MAX override 5 applied');
  assert(overrideConfig.rateLimit?.registerWindowMs === 1800000, 'AUTH_RATE_LIMIT_REGISTER_WINDOW_MS override 1800000 applied');
  assert(overrideConfig.rateLimit?.rideCreationMax === 30, 'RIDE_CREATION_RATE_LIMIT_MAX override 30 applied');
  assert(overrideConfig.rateLimit?.rideCreationWindowMs === 120000, 'RIDE_CREATION_RATE_LIMIT_WINDOW_MS override 120000 applied');
  assert(overrideConfig.rateLimit?.driverLocationMax === 75, 'RATE_LIMIT_DRIVER_LOCATION_MAX alias override 75 applied');
  assert(overrideConfig.rateLimit?.driverLocationWindowMs === 45000, 'RATE_LIMIT_DRIVER_LOCATION_WINDOW_MS alias override 45000 applied');
  assert(overrideConfig.trustProxy === 3, 'TRUST_PROXY override 3 hops applied');

  // ─────────────────────────────────────────────────────────────
  // 6. Subprocess Fail-Fast Tests for Invalid Overrides
  // ─────────────────────────────────────────────────────────────
  console.log('\n── [6] Subprocess Fail-Fast on Invalid Configuration ───────────');

  const failFastCases = [
    {
      env: { AUTH_RATE_LIMIT_LOGIN_MAX: 'abc' },
      expectedVar: 'AUTH_RATE_LIMIT_LOGIN_MAX',
      label: 'malformed string "abc"',
    },
    {
      env: { AUTH_RATE_LIMIT_LOGIN_MAX: '15abc' },
      expectedVar: 'AUTH_RATE_LIMIT_LOGIN_MAX',
      label: 'trailing alphanumeric "15abc"',
    },
    {
      env: { AUTH_RATE_LIMIT_REGISTER_MAX: '0' },
      expectedVar: 'AUTH_RATE_LIMIT_REGISTER_MAX',
      label: 'zero "0"',
    },
    {
      env: { AUTH_RATE_LIMIT_REGISTER_MAX: '-10' },
      expectedVar: 'AUTH_RATE_LIMIT_REGISTER_MAX',
      label: 'negative "-10"',
    },
    {
      env: { AUTH_RATE_LIMIT_LOGIN_WINDOW_MS: '15.5' },
      expectedVar: 'AUTH_RATE_LIMIT_LOGIN_WINDOW_MS',
      label: 'decimal "15.5"',
    },
    {
      env: { RIDE_CREATION_RATE_LIMIT_MAX: '' },
      expectedVar: 'RIDE_CREATION_RATE_LIMIT_MAX',
      label: 'empty string override ""',
    },
    {
      env: { RATE_LIMIT_DRIVER_LOCATION_MAX: 'notanumber' },
      expectedVar: 'RATE_LIMIT_DRIVER_LOCATION_MAX',
      label: 'alias with invalid non-numeric string',
    },
    {
      env: { TRUST_PROXY: 'untrusted_hops' },
      expectedVar: 'TRUST_PROXY',
      label: 'invalid TRUST_PROXY string',
    },
    {
      env: { NODE_ENV: 'staging' },
      expectedVar: 'NODE_ENV',
      label: 'unsupported NODE_ENV="staging"',
    },
  ];

  for (const { env, expectedVar, label } of failFastCases) {
    const res = await runConfigEval({
      NODE_ENV: env.NODE_ENV || 'production',
      MONGODB_URI: 'mongodb://localhost:27017/movex_dummy',
      JWT_SECRET: 'dummy_production_secret_min32chars_abcdefghijk',
      ...env,
    });

    assert(
      res.code !== 0,
      `Process fails fast with non-zero exit code on ${label}`,
      `exitCode=${res.code}`
    );
    assert(
      res.stderr.includes(expectedVar),
      `Stderr identifies invalid variable '${expectedVar}' for ${label}`
    );
    // Credential hygiene check: ensure secrets are NEVER printed in error outputs
    assert(
      !res.stderr.includes('dummy_production_secret') && !res.stderr.includes('mongodb://'),
      `Stderr does not leak secrets during fatal error for ${label}`
    );
  }

  // ─────────────────────────────────────────────────────────────
  // 7. Live Server Route Contracts & Invariants
  // ─────────────────────────────────────────────────────────────
  console.log('\n── [7] Live Server Integration & Route Invariants ──────────────');

  // Health endpoint test
  const healthRes = await request(LIVE_URL, '/api/health');
  assert(healthRes.status === 200, '/api/health responds with HTTP 200');
  assert(
    healthRes.data?.environment === 'development',
    `/api/health exposes normalized environment: '${healthRes.data?.environment}'`
  );

  // Rate limit headers on /api/auth/login
  const loginRes = await request(LIVE_URL, '/api/auth/login', {
    method: 'POST',
    body: { email: 'test@example.com', password: 'wrongpassword' },
  });
  assert(
    loginRes.status === 401,
    '/api/auth/login returns 401 on invalid credentials'
  );
  const ratelimitLimit = loginRes.headers.get('ratelimit-limit');
  const ratelimitRemaining = loginRes.headers.get('ratelimit-remaining');
  const ratelimitReset = loginRes.headers.get('ratelimit-reset');

  assert(
    ratelimitLimit !== null && ratelimitRemaining !== null,
    'Login endpoint returns standard RateLimit-Limit and RateLimit-Remaining headers',
    `limit=${ratelimitLimit}, remaining=${ratelimitRemaining}, reset=${ratelimitReset}`
  );

  // POST /api/rides requires authentication (401 without token)
  const rideRes = await request(LIVE_URL, '/api/rides', {
    method: 'POST',
    body: { pickup: { address: 'A' }, dropoff: { address: 'B' } },
  });
  assert(
    rideRes.status === 401,
    'POST /api/rides returns 401 Unauthorized when unauthenticated'
  );

  // PATCH /api/driver/location requires authentication (401 without token)
  const driverLocRes = await request(LIVE_URL, '/api/driver/location', {
    method: 'PATCH',
    body: { latitude: 28.6139, longitude: 77.209 },
  });
  assert(
    driverLocRes.status === 401,
    'PATCH /api/driver/location returns 401 Unauthorized when unauthenticated'
  );

  // ─────────────────────────────────────────────────────────────
  // Summary
  // ─────────────────────────────────────────────────────────────
  console.log('\n================================================================');
  console.log('Verification Summary:');
  console.log(`  Total Assertions : ${totalTests}`);
  console.log(`  Passed           : ${passedTests}`);
  console.log(`  Failed           : ${failedTests}`);
  console.log('================================================================\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});

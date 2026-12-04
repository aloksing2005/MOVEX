/**
 * MOVEX — Environment Configuration
 *
 * Centralises all environment variable reads.
 * Import from this module instead of accessing process.env directly.
 */

import dotenv from 'dotenv';
dotenv.config();

const DEFAULT_CORS_ORIGINS = [
  'http://localhost:5173', // Vite default dev server
  'http://localhost:4173', // Vite preview
  'http://localhost:3000', // Standard React dev server
];

/**
 * Parses allowed CORS origins from environment variables (CORS_ORIGIN and/or CLIENT_URL).
 * Supports comma-separated origins. Falls back to localhost dev origins when unset.
 * Disallows wildcard '*' fallback when credentials are enabled.
 *
 * @returns {string[]} Array of allowed origin URLs
 */
function parseCorsOrigins() {
  const raw = [process.env.CORS_ORIGIN, process.env.CLIENT_URL]
    .filter(Boolean)
    .join(',');

  if (!raw.trim()) {
    return DEFAULT_CORS_ORIGINS;
  }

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

/**
 * Normalizes and validates the runtime environment string.
 * Trims and lowercases the input.
 * Supported standard environments: 'development', 'production', 'test'.
 * If absent, null, or empty string, defaults safely to 'development'.
 * If unsupported non-empty string, fails fast to prevent weakening production security.
 *
 * @param {string} [rawEnv=process.env.NODE_ENV]
 * @returns {'development'|'production'|'test'} Normalized environment name
 */
export function parseNodeEnv(rawEnv = process.env.NODE_ENV) {
  if (rawEnv === undefined || rawEnv === null || String(rawEnv).trim() === '') {
    return 'development';
  }
  const normalized = String(rawEnv).trim().toLowerCase();
  const SUPPORTED_ENVS = ['development', 'production', 'test'];
  if (!SUPPORTED_ENVS.includes(normalized)) {
    const msg = `FATAL: Unsupported NODE_ENV value '${rawEnv}'. Expected one of: ${SUPPORTED_ENVS.join(', ')}.`;
    console.error(`❌ ${msg}`);
    const err = new Error(msg);
    err.code = 'ERR_INVALID_NODE_ENV';
    throw err;
  }
  return normalized;
}

/**
 * Validates and parses a positive integer configuration value.
 * Accepts strictly digits /^[1-9]\d*$/ (safe integers > 0).
 * If genuinely absent (undefined), returns the fallback default.
 * If provided and invalid (empty string, 0, negative, decimal, non-numeric, unsafe),
 * throws an explicit Error identifying the variable name without exposing secrets.
 *
 * @param {string|number|undefined} raw
 * @param {number} defaultVal
 * @param {string} varName
 * @returns {number}
 */
export function parsePositiveInt(raw, defaultVal, varName) {
  if (raw === undefined) {
    return defaultVal;
  }
  const str = String(raw).trim();
  if (!/^[1-9]\d*$/.test(str)) {
    const msg = `FATAL: Invalid environment variable ${varName}. Expected a positive integer, received '${str}'.`;
    console.error(`❌ ${msg}`);
    const err = new Error(msg);
    err.code = 'ERR_INVALID_RATE_LIMIT_CONFIG';
    throw err;
  }
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num <= 0) {
    const msg = `FATAL: Invalid environment variable ${varName}. Expected a safe positive integer, received '${str}'.`;
    console.error(`❌ ${msg}`);
    const err = new Error(msg);
    err.code = 'ERR_INVALID_RATE_LIMIT_CONFIG';
    throw err;
  }
  return num;
}

/**
 * Resolves an environment variable that may have an alias.
 * Returns the raw value and the name of the variable that provided it.
 *
 * @param {string} primaryName
 * @param {string} aliasName
 * @returns {{ val: string|undefined, name: string }}
 */
export function resolveAliasedEnv(primaryName, aliasName) {
  if (process.env[primaryName] !== undefined) {
    return { val: process.env[primaryName], name: primaryName };
  }
  if (process.env[aliasName] !== undefined) {
    return { val: process.env[aliasName], name: aliasName };
  }
  return { val: undefined, name: primaryName };
}

/**
 * Parses and validates reverse proxy trust configuration.
 *
 * @param {boolean} isProduction
 * @param {string|undefined} [raw=process.env.TRUST_PROXY]
 * @returns {number|boolean}
 */
export function parseTrustProxy(isProduction, raw = process.env.TRUST_PROXY) {
  if (raw === undefined) {
    return isProduction ? 1 : false;
  }
  const str = String(raw).trim().toLowerCase();
  if (str === 'true') {
    return 1;
  }
  if (str === 'false' || str === '0') {
    return false;
  }
  if (/^[1-9]\d*$/.test(str)) {
    const num = Number(str);
    if (Number.isSafeInteger(num) && num > 0) {
      return num;
    }
  }
  const msg = `FATAL: Invalid environment variable TRUST_PROXY. Expected 'true', 'false', or a positive integer of hops (e.g., 1), received '${raw}'.`;
  console.error(`❌ ${msg}`);
  const err = new Error(msg);
  err.code = 'ERR_INVALID_TRUST_PROXY_CONFIG';
  throw err;
}

/**
 * Parses and validates the DEMO_MODE boolean flag.
 *
 * Rules:
 *  - 'true', '1', 'yes', true  -> true
 *  - 'false', '0', 'no', false -> false
 *  - Absent / empty string:
 *      * In production: FAILS SAFE to true (demo mode active / public rides blocked)
 *      * In development/test: defaults to false (unrestricted local development)
 *  - Non-empty invalid string (e.g. 'maybe', '2'):
 *      * Throws fatal ERR_INVALID_DEMO_MODE_CONFIG to prevent misconfigurations
 *
 * @param {string|boolean|undefined} [raw=process.env.DEMO_MODE]
 * @param {boolean} [isProd=isProduction]
 * @returns {boolean}
 */
export function parseDemoMode(raw = process.env.DEMO_MODE, isProd = isProduction) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return Boolean(isProd);
  }
  if (typeof raw === 'boolean') {
    return raw;
  }
  const val = String(raw).trim().toLowerCase();
  if (['true', '1', 'yes'].includes(val)) return true;
  if (['false', '0', 'no'].includes(val)) return false;

  const msg = `FATAL: Invalid environment variable DEMO_MODE. Expected boolean ('true' or 'false'), received '${raw}'.`;
  console.error(`❌ ${msg}`);
  const err = new Error(msg);
  err.code = 'ERR_INVALID_DEMO_MODE_CONFIG';
  throw err;
}

const nodeEnv = parseNodeEnv();
const isProduction = nodeEnv === 'production';

const rideCreationMaxResolved = resolveAliasedEnv(
  'RIDE_CREATION_RATE_LIMIT_MAX',
  'RATE_LIMIT_RIDE_CREATION_MAX',
);
const rideCreationWindowResolved = resolveAliasedEnv(
  'RIDE_CREATION_RATE_LIMIT_WINDOW_MS',
  'RATE_LIMIT_RIDE_CREATION_WINDOW_MS',
);
const driverLocationMaxResolved = resolveAliasedEnv(
  'DRIVER_LOCATION_RATE_LIMIT_MAX',
  'RATE_LIMIT_DRIVER_LOCATION_MAX',
);
const driverLocationWindowResolved = resolveAliasedEnv(
  'DRIVER_LOCATION_RATE_LIMIT_WINDOW_MS',
  'RATE_LIMIT_DRIVER_LOCATION_WINDOW_MS',
);

export const config = {
  nodeEnv,
  demoMode: parseDemoMode(process.env.DEMO_MODE, isProduction),
  port: parsePositiveInt(process.env.PORT, 5000, 'PORT'),

  // ── Database ──────────────────────────────────────────────────
  mongoUri: process.env.MONGODB_URI || '',

  // ── JWT ───────────────────────────────────────────────────────
  jwtSecret:
    process.env.JWT_SECRET ||
    (nodeEnv === 'test' ? 'movex_test_jwt_secret_for_harness_32ch' : ''),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  // ── CORS & Client URLs ────────────────────────────────────────
  corsOrigins: parseCorsOrigins(),

  // ── Rate Limiting (Phase 7F.4, Phase 7F.5, Phase 7F.10) ────────
  rateLimit: {
    loginWindowMs: parsePositiveInt(
      process.env.AUTH_RATE_LIMIT_LOGIN_WINDOW_MS,
      15 * 60 * 1000,
      'AUTH_RATE_LIMIT_LOGIN_WINDOW_MS',
    ),
    loginMax: parsePositiveInt(
      process.env.AUTH_RATE_LIMIT_LOGIN_MAX,
      isProduction ? 15 : 100,
      'AUTH_RATE_LIMIT_LOGIN_MAX',
    ),
    registerWindowMs: parsePositiveInt(
      process.env.AUTH_RATE_LIMIT_REGISTER_WINDOW_MS,
      60 * 60 * 1000,
      'AUTH_RATE_LIMIT_REGISTER_WINDOW_MS',
    ),
    registerMax: parsePositiveInt(
      process.env.AUTH_RATE_LIMIT_REGISTER_MAX,
      isProduction ? 10 : 100,
      'AUTH_RATE_LIMIT_REGISTER_MAX',
    ),
    rideCreationWindowMs: parsePositiveInt(
      rideCreationWindowResolved.val,
      10 * 60 * 1000,
      rideCreationWindowResolved.name,
    ),
    rideCreationMax: parsePositiveInt(
      rideCreationMaxResolved.val,
      isProduction ? 15 : 100,
      rideCreationMaxResolved.name,
    ),
    driverLocationWindowMs: parsePositiveInt(
      driverLocationWindowResolved.val,
      60 * 1000,
      driverLocationWindowResolved.name,
    ),
    driverLocationMax: parsePositiveInt(
      driverLocationMaxResolved.val,
      isProduction ? 60 : 120,
      driverLocationMaxResolved.name,
    ),
    fareEstimateWindowMs: parsePositiveInt(
      process.env.FARE_ESTIMATE_RATE_LIMIT_WINDOW_MS,
      60 * 1000,
      'FARE_ESTIMATE_RATE_LIMIT_WINDOW_MS',
    ),
    fareEstimateMax: parsePositiveInt(
      process.env.FARE_ESTIMATE_RATE_LIMIT_MAX,
      isProduction ? 30 : 120,
      'FARE_ESTIMATE_RATE_LIMIT_MAX',
    ),
    adminWindowMs: parsePositiveInt(
      process.env.ADMIN_RATE_LIMIT_WINDOW_MS,
      15 * 60 * 1000,
      'ADMIN_RATE_LIMIT_WINDOW_MS',
    ),
    adminMax: parsePositiveInt(
      process.env.ADMIN_RATE_LIMIT_MAX,
      isProduction ? 60 : 200,
      'ADMIN_RATE_LIMIT_MAX',
    ),
  },

  // ── Reverse Proxy Trust ───────────────────────────────────────
  trustProxy: parseTrustProxy(isProduction),

  // ── Graceful Shutdown (Phase 7F.7) ────────────────────────────
  shutdownTimeoutMs: parsePositiveInt(
    process.env.SHUTDOWN_TIMEOUT_MS,
    10000,
    'SHUTDOWN_TIMEOUT_MS',
  ),

  // ── Driver Presence & Heartbeat (Phase 7F.14) ────────────────
  presence: {
    heartbeatIntervalMs: parsePositiveInt(
      process.env.DRIVER_HEARTBEAT_INTERVAL_MS,
      15000,
      'DRIVER_HEARTBEAT_INTERVAL_MS',
    ),
    staleTimeoutMs: parsePositiveInt(
      process.env.DRIVER_STALE_TIMEOUT_MS,
      45000,
      'DRIVER_STALE_TIMEOUT_MS',
    ),
    sweepIntervalMs: parsePositiveInt(
      process.env.DRIVER_PRESENCE_SWEEP_INTERVAL_MS,
      30000,
      'DRIVER_PRESENCE_SWEEP_INTERVAL_MS',
    ),
  },

  // ── Routing & External Services ───────────────────────────────
  routingServiceUrl: (
    process.env.ROUTING_SERVICE_URL ||
    (nodeEnv === 'test' || Boolean(process.env.NODE_TEST_CONTEXT)
      ? ''
      : 'https://router.project-osrm.org')
  ).trim(),
  geocodingServiceUrl: (
    process.env.GEOCODING_SERVICE_URL ||
    (nodeEnv === 'test' || Boolean(process.env.NODE_TEST_CONTEXT)
      ? ''
      : 'https://nominatim.openstreetmap.org')
  ).trim(),

  // ── Future integrations ───────────────────────────────────────
  // mapsApiKey: process.env.MAPS_API_KEY,
  // paymentSecretKey: process.env.PAYMENT_SECRET_KEY,
  // mlServiceUrl: process.env.ML_SERVICE_URL,
};

// Fail fast at startup if critical secrets are missing in non-test environments
if (config.nodeEnv !== 'test') {
  if (!config.mongoUri) {
    console.error('❌ FATAL: MONGODB_URI is not set in environment variables.');
    process.exit(1);
  }
  if (!config.jwtSecret) {
    console.error('❌ FATAL: JWT_SECRET is not set in environment variables.');
    process.exit(1);
  }
}

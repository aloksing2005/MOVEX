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
 * Parses a strict boolean environment flag without silent surprises.
 *
 * @param {string|boolean|undefined} raw
 * @param {boolean} defaultValue
 * @param {string} varName
 * @returns {boolean}
 */
export function parseStrictBoolean(raw, defaultValue = false, varName = 'FLAG') {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return Boolean(defaultValue);
  }
  if (typeof raw === 'boolean') {
    return raw;
  }
  const val = String(raw).trim().toLowerCase();
  if (['true', '1', 'yes'].includes(val)) return true;
  if (['false', '0', 'no'].includes(val)) return false;

  const msg = `FATAL: Invalid environment variable ${varName}. Expected boolean ('true' or 'false'), received '${raw}'.`;
  console.error(`❌ ${msg}`);
  const err = new Error(msg);
  err.code = `ERR_INVALID_${varName}_CONFIG`;
  throw err;
}

/**
 * Parses and validates the DEMO_MODE boolean flag.
 *
 * Rules (Phase 2 Root-Cause Fix):
 *  - 'true', '1', 'yes', true  -> true
 *  - 'false', '0', 'no', false -> false
 *  - Absent / empty string -> false (NO silent fallback that unexpectedly activates demo mode!)
 *    Note: In strict production startup (validateStartupConfig), omitting DEMO_MODE throws
 *    ERR_MISSING_DEMO_MODE_CONFIG so production deployments must explicitly declare DEMO_MODE.
 *  - Non-empty invalid string -> throws fatal ERR_INVALID_DEMO_MODE_CONFIG
 *
 * @param {string|boolean|undefined} [raw=process.env.DEMO_MODE]
 * @returns {boolean}
 */
export function parseDemoMode(raw = process.env.DEMO_MODE) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return false;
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

/**
 * Normalizes application stage ('development' | 'staging' | 'production' | 'test').
 * Keeps Staging clearly distinguished from Production even when NODE_ENV=production.
 */
export function parseAppStage(rawStage = process.env.APP_STAGE, fallbackEnv = 'development') {
  if (rawStage === undefined || rawStage === null || String(rawStage).trim() === '') {
    return fallbackEnv;
  }
  const norm = String(rawStage).trim().toLowerCase();
  if (['development', 'staging', 'production', 'test'].includes(norm)) {
    return norm;
  }
  const msg = `FATAL: Unsupported APP_STAGE value '${rawStage}'. Expected 'development', 'staging', 'production', or 'test'.`;
  const err = new Error(msg);
  err.code = 'ERR_INVALID_APP_STAGE';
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

const AUTHORIZED_SUPER_ADMIN_EMAIL = 'aloksingh10082005@gmail.com';
const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

export function parseAdminEmailConfig(rawEmail = process.env.ADMIN_EMAIL) {
  if (rawEmail === undefined || rawEmail === null || String(rawEmail).trim() === '') {
    return AUTHORIZED_SUPER_ADMIN_EMAIL;
  }
  const normalized = String(rawEmail).trim().toLowerCase();
  if (normalized !== AUTHORIZED_SUPER_ADMIN_EMAIL) {
    const msg = `FATAL: ADMIN_EMAIL must match authorized Super Admin email '${AUTHORIZED_SUPER_ADMIN_EMAIL}'.`;
    console.error(`❌ ${msg}`);
    const err = new Error(msg);
    err.code = 'ERR_INVALID_ADMIN_EMAIL_ALLOWLIST';
    throw err;
  }
  return AUTHORIZED_SUPER_ADMIN_EMAIL;
}

export function parseAdminPasswordHash(rawHash = process.env.ADMIN_PASSWORD_HASH) {
  if (rawHash === undefined || rawHash === null || String(rawHash).trim() === '') {
    return '';
  }
  const trimmed = String(rawHash).trim();
  if (!BCRYPT_HASH_PATTERN.test(trimmed)) {
    const msg = 'FATAL: ADMIN_PASSWORD_HASH must be a valid bcrypt hash (never a plaintext password).';
    console.error(`❌ ${msg}`);
    const err = new Error(msg);
    err.code = 'ERR_INVALID_ADMIN_PASSWORD_HASH';
    throw err;
  }
  return trimmed;
}

const demoModeFlag = parseDemoMode(process.env.DEMO_MODE);
const aggregatorLicenseVerified = parseStrictBoolean(
  process.env.AGGREGATOR_LICENSE_VERIFIED,
  false,
  'AGGREGATOR_LICENSE_VERIFIED',
);
const commercialDispatchEnvFlag = parseStrictBoolean(
  process.env.COMMERCIAL_DISPATCH_ENABLED,
  false,
  'COMMERCIAL_DISPATCH_ENABLED',
);

export function buildRuntimeConfig(envSource = process.env) {
  const envNode = parseNodeEnv(envSource.NODE_ENV);
  const envDemo = parseDemoMode(envSource.DEMO_MODE);
  const envLicense = parseStrictBoolean(
    envSource.AGGREGATOR_LICENSE_VERIFIED,
    false,
    'AGGREGATOR_LICENSE_VERIFIED',
  );
  const envCommercialFlag = parseStrictBoolean(
    envSource.COMMERCIAL_DISPATCH_ENABLED,
    false,
    'COMMERCIAL_DISPATCH_ENABLED',
  );

  return {
    nodeEnv: envNode,
    appStage: parseAppStage(envSource.APP_STAGE, envNode),
    demoMode: envDemo,
    commercial: {
      aggregatorLicenseVerified: envLicense,
      dispatchEnabled: envCommercialFlag,
      dispatchAuthorized: Boolean(!envDemo && envLicense && envCommercialFlag),
      licenseConfigured: Boolean(envSource.AGGREGATOR_LICENSE_NUMBER && String(envSource.AGGREGATOR_LICENSE_NUMBER).trim()),
    },
    driverWorkflow: {
      registrationEnabled: parseStrictBoolean(envSource.DRIVER_REGISTRATION_ENABLED, true, 'DRIVER_REGISTRATION_ENABLED'),
      mobileOtpRequired: parseStrictBoolean(envSource.DRIVER_MOBILE_OTP_REQUIRED, true, 'DRIVER_MOBILE_OTP_REQUIRED'),
      dpdpConsentRequired: parseStrictBoolean(envSource.DRIVER_DPDP_CONSENT_REQUIRED, true, 'DRIVER_DPDP_CONSENT_REQUIRED'),
      adminApprovalRequired: parseStrictBoolean(envSource.DRIVER_ADMIN_APPROVAL_REQUIRED, true, 'DRIVER_ADMIN_APPROVAL_REQUIRED'),
      verificationRequired: true,
      loginRequiresApproval: true,
    },
  };
}

export function validateStartupConfig(envSource = process.env) {
  const runtime = buildRuntimeConfig(envSource);
  if (runtime.nodeEnv === 'production') {
    if (envSource.DEMO_MODE === undefined || String(envSource.DEMO_MODE).trim() === '') {
      const msg = "FATAL: DEMO_MODE must be explicitly set ('true' or 'false') in production environments.";
      const err = new Error(msg);
      err.code = 'ERR_MISSING_DEMO_MODE_CONFIG';
      throw err;
    }
    if (!envSource.MONGODB_URI || !String(envSource.MONGODB_URI).trim()) {
      const err = new Error('FATAL: MONGODB_URI is not set in environment variables.');
      err.code = 'ERR_MISSING_MONGODB_URI';
      throw err;
    }
    if (!envSource.JWT_SECRET || !String(envSource.JWT_SECRET).trim()) {
      const err = new Error('FATAL: JWT_SECRET is not set in environment variables.');
      err.code = 'ERR_MISSING_JWT_SECRET';
      throw err;
    }
  }
  return runtime;
}

export const config = {
  nodeEnv,
  appStage: parseAppStage(process.env.APP_STAGE, nodeEnv),
  demoMode: demoModeFlag,
  port: parsePositiveInt(process.env.PORT, 5000, 'PORT'),

  // ── Separated Commercial & Driver Governance Controls ─────────
  commercial: {
    aggregatorLicenseVerified,
    dispatchEnabled: commercialDispatchEnvFlag,
    get dispatchAuthorized() {
      return Boolean(!config.demoMode && config.commercial.aggregatorLicenseVerified && config.commercial.dispatchEnabled);
    },
    licenseConfigured: Boolean(process.env.AGGREGATOR_LICENSE_NUMBER && String(process.env.AGGREGATOR_LICENSE_NUMBER).trim()),
  },
  driverWorkflow: {
    registrationEnabled: parseStrictBoolean(process.env.DRIVER_REGISTRATION_ENABLED, true, 'DRIVER_REGISTRATION_ENABLED'),
    mobileOtpRequired: parseStrictBoolean(process.env.DRIVER_MOBILE_OTP_REQUIRED, true, 'DRIVER_MOBILE_OTP_REQUIRED'),
    dpdpConsentRequired: parseStrictBoolean(process.env.DRIVER_DPDP_CONSENT_REQUIRED, true, 'DRIVER_DPDP_CONSENT_REQUIRED'),
    adminApprovalRequired: parseStrictBoolean(process.env.DRIVER_ADMIN_APPROVAL_REQUIRED, true, 'DRIVER_ADMIN_APPROVAL_REQUIRED'),
    verificationRequired: true,
    loginRequiresApproval: true,
  },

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

  // ── Super Admin Security Configuration ─────────────────────────
  adminAuth: {
    authorizedEmail: parseAdminEmailConfig(process.env.ADMIN_EMAIL),
    passwordHash: parseAdminPasswordHash(process.env.ADMIN_PASSWORD_HASH),
    sessionCookieName: 'movex_session',
    sessionExpiresIn: '12h',
    sessionMaxAgeMs: 12 * 60 * 60 * 1000,
    lockoutMaxAttempts: parsePositiveInt(
      process.env.ADMIN_LOGIN_LOCKOUT_MAX_ATTEMPTS,
      5,
      'ADMIN_LOGIN_LOCKOUT_MAX_ATTEMPTS',
    ),
    lockoutDurationMs: parsePositiveInt(
      process.env.ADMIN_LOGIN_LOCKOUT_WINDOW_MS,
      15 * 60 * 1000,
      'ADMIN_LOGIN_LOCKOUT_WINDOW_MS',
    ),
  },

  // ── Future integrations ───────────────────────────────────────
  // mapsApiKey: process.env.MAPS_API_KEY,
  // paymentSecretKey: process.env.PAYMENT_SECRET_KEY,
  // mlServiceUrl: process.env.ML_SERVICE_URL,
};

export function getPublicRuntimeConfig(targetConfig = config) {
  const isDemo = Boolean(targetConfig?.demoMode);
  const licenseVerified = Boolean(targetConfig?.commercial?.aggregatorLicenseVerified);
  const dispatchEnabled = Boolean(targetConfig?.commercial?.dispatchEnabled);
  const dispatchAuthorized = Boolean(!isDemo && targetConfig?.commercial?.dispatchAuthorized);
  const workflow = targetConfig?.driverWorkflow || {};

  return {
    environment: targetConfig?.nodeEnv || 'development',
    appStage: targetConfig?.appStage || targetConfig?.nodeEnv || 'development',
    demoMode: isDemo,
    commercialDispatchAuthorized: dispatchAuthorized,
    aggregatorLicenseVerified: licenseVerified,
    commercial: {
      aggregatorLicenseVerified: licenseVerified,
      dispatchEnabled,
      dispatchAuthorized,
    },
    driverWorkflow: {
      registrationEnabled: workflow.registrationEnabled !== false,
      mobileOtpRequired: workflow.mobileOtpRequired !== false,
      dpdpConsentRequired: workflow.dpdpConsentRequired !== false,
      adminApprovalRequired: workflow.adminApprovalRequired !== false,
    },
    features: {
      driverRegistrationEnabled: workflow.registrationEnabled !== false,
      driverVerificationRequired: true,
      driverLoginRequiresApproval: true,
      commercialPassengerDispatch: dispatchAuthorized,
      publicBookings: dispatchAuthorized,
    },
  };
}

// Fail fast at startup if critical secrets are missing in non-test environments
if (config.nodeEnv !== 'test' && !process.env.NODE_TEST_CONTEXT) {
  if (!config.mongoUri) {
    console.error('❌ FATAL: MONGODB_URI is not set in environment variables.');
    process.exit(1);
  }
  if (!config.jwtSecret) {
    console.error('❌ FATAL: JWT_SECRET is not set in environment variables.');
    process.exit(1);
  }
}

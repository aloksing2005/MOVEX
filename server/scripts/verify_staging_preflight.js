/**
 * MOVEX — Offline Verification Suite for Dedicated Read-Only Staging Preflight
 *
 * Phase 13.8 Hardened Offline Verification Suite
 *
 * PURPOSE:
 *  Validates all 5 gates, environment refusal guards, fail-closed behaviors,
 *  driver readiness assertions, passenger conflict queries, and read-only URI
 *  enforcement of preflight_staging_test_ride.js completely offline using in-memory
 *  mocks, stubs, and isolated child processes.
 *
 * ZERO-NETWORK GUARANTEE:
 *  - Uses in-memory collection stubs; does NOT connect to MongoDB Atlas or localhost.
 *  - Subprocess invocations pass MONGODB_URI: 'mock-disabled://no-connection' to ensure
 *    synchronous parser rejection even if guards were bypassed.
 */

import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

import {
  executePreflight,
  assertPreflightEnvironment,
  assertPreflightMode,
  assertStagingDatabase,
  hasValidCoordinates,
  isDriverPresenceFresh,
  REQUIRED_DB_NAME,
  TARGET_DRIVER_ID,
  TARGET_DRIVER_EMAIL,
  DESIGNATED_PASSENGER_ID,
  REQUIRED_VEHICLE_CATEGORY,
  DEFAULT_STALE_TIMEOUT_MS,
  ACTIVE_RIDE_STATUSES,
  MONGOOSE_CONNECT_OPTIONS,
} from './preflight_staging_test_ride.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PREFLIGHT_SCRIPT_PATH = path.resolve(__dirname, 'preflight_staging_test_ride.js');

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;
const testDetails = [];

function assert(condition, message, detail = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [PASS] ${message}${detail ? ` -> ${detail}` : ''}`);
  } else {
    failedTests++;
    console.error(`  ❌ [FAIL] ${message}${detail ? ` -> ${detail}` : ''}`);
    testDetails.push(`FAIL: ${message} ${detail}`);
  }
}

/**
 * Spawns the preflight CLI in an isolated child process with environment overrides.
 */
function runCliSubprocess(envOverrides = {}, args = []) {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(process.execPath, [PREFLIGHT_SCRIPT_PATH, ...args], {
      env: {
        ...process.env,
        ...envOverrides,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });

    child.on('close', (code) => {
      resolve({
        code,
        stdout,
        stderr,
        combined: stdout + stderr,
        durationMs: Date.now() - start,
      });
    });
  });
}

/**
 * Builds a deterministic mock database connection for preflight gate testing.
 */
function createMockDbConnection(overrides = {}) {
  const driverObjectId = new mongoose.Types.ObjectId(TARGET_DRIVER_ID);
  const passengerObjectId = new mongoose.Types.ObjectId(DESIGNATED_PASSENGER_ID);

  const defaultDriverUser = {
    _id: driverObjectId,
    email: TARGET_DRIVER_EMAIL,
    name: 'Staging Test Driver',
    role: 'driver',
    isActive: true,
  };

  const defaultDriverProfile = {
    _id: new mongoose.Types.ObjectId(),
    user: driverObjectId,
    vehicleCategory: REQUIRED_VEHICLE_CATEGORY,
    vehicleNumber: 'KA-01-MOVEX-99',
    isAvailable: true,
    currentLocation: { latitude: 12.9784, longitude: 77.6408 },
    lastSeenAt: new Date(Date.now() - 5000), // Fresh (5 seconds ago)
  };

  const defaultPassengerUser = {
    _id: passengerObjectId,
    email: 'staging.passenger@movex.test',
    role: 'passenger',
    isActive: true,
  };

  const collections = {
    users: {
      findOne: (query) => {
        if (overrides.driverUser !== undefined && query._id?.toString() === driverObjectId.toString()) {
          return Promise.resolve(overrides.driverUser);
        }
        if (overrides.passengerUser !== undefined && query._id?.toString() === passengerObjectId.toString()) {
          return Promise.resolve(overrides.passengerUser);
        }
        if (query._id?.toString() === driverObjectId.toString()) {
          return Promise.resolve(defaultDriverUser);
        }
        if (query._id?.toString() === passengerObjectId.toString()) {
          return Promise.resolve(defaultPassengerUser);
        }
        return Promise.resolve(null);
      },
      countDocuments: (query) => {
        if (overrides.driverUserCount !== undefined && query.email === TARGET_DRIVER_EMAIL) {
          return Promise.resolve(overrides.driverUserCount);
        }
        return Promise.resolve(1);
      },
    },
    driverprofiles: {
      find: (query) => ({
        toArray: () => {
          if (overrides.driverProfiles !== undefined) {
            return Promise.resolve(overrides.driverProfiles);
          }
          return Promise.resolve([defaultDriverProfile]);
        },
      }),
    },
    riderequests: {
      find: (query) => {
        if (overrides.rideQueryThrows) {
          return {
            toArray: () => Promise.reject(new Error('Simulated database network timeout')),
          };
        }
        return {
          toArray: () => {
            if (overrides.activeRides !== undefined) {
              return Promise.resolve(overrides.activeRides);
            }
            return Promise.resolve([]);
          },
        };
      },
    },
  };

  return {
    readyState: 1,
    name: overrides.dbName !== undefined ? overrides.dbName : REQUIRED_DB_NAME,
    db: {
      databaseName: overrides.dbName !== undefined ? overrides.dbName : REQUIRED_DB_NAME,
      collection: (name) => collections[name] || {
        findOne: () => Promise.resolve(null),
        find: () => ({ toArray: () => Promise.resolve([]) }),
        countDocuments: () => Promise.resolve(0),
      },
    },
  };
}

async function runAllSuites() {
  console.log('================================================================');
  console.log('MOVEX Phase 13.8 — Hardened Staging Preflight Verification Suite');
  console.log('================================================================\n');

  const subprocessMockEnv = {
    MONGODB_URI: 'mock-disabled://no-connection',
    STAGING_READONLY_MONGODB_URI: 'mock-disabled://no-connection',
    JWT_SECRET: 'mock_jwt_secret_for_offline_harness_32_characters_minimum',
  };

  // ── [1] Subprocess Production & Preflight Mode Refusal Guards ─────
  console.log('[1] Testing Subprocess Execution Guards...');

  const prodSub = await runCliSubprocess({
    NODE_ENV: 'production',
    STAGING_PREFLIGHT_MODE: 'true',
    ...subprocessMockEnv,
  });
  assert(
    prodSub.code === 1,
    'Subprocess with NODE_ENV="production" exits with code 1',
    `Exit code: ${prodSub.code}`
  );
  assert(
    prodSub.combined.includes('[PREFLIGHT GUARD]') && prodSub.combined.includes('cannot be executed in production'),
    'Subprocess output contains [PREFLIGHT GUARD] production refusal banner'
  );
  assert(
    prodSub.durationMs < 3000,
    'Subprocess terminated rapidly prior to any database network I/O',
    `Duration: ${prodSub.durationMs}ms`
  );

  const prodUpperSub = await runCliSubprocess({
    NODE_ENV: 'PRODUCTION',
    STAGING_PREFLIGHT_MODE: 'true',
    ...subprocessMockEnv,
  });
  assert(
    prodUpperSub.code === 1 && prodUpperSub.combined.includes('[PREFLIGHT GUARD]'),
    'NODE_ENV="PRODUCTION" (uppercase) is safely blocked with exit code 1'
  );

  const prodWhitespaceSub = await runCliSubprocess({
    NODE_ENV: '  production  ',
    STAGING_PREFLIGHT_MODE: 'true',
    ...subprocessMockEnv,
  });
  assert(
    prodWhitespaceSub.code === 1 && prodWhitespaceSub.combined.includes('[PREFLIGHT GUARD]'),
    'NODE_ENV="  production  " (whitespace-padded) is safely blocked with exit code 1'
  );

  const missingModeSub = await runCliSubprocess({
    NODE_ENV: 'test',
    STAGING_PREFLIGHT_MODE: '',
    ...subprocessMockEnv,
  });
  assert(
    missingModeSub.code === 1 && missingModeSub.combined.includes('STAGING_PREFLIGHT_MODE="true" is required'),
    'Subprocess without STAGING_PREFLIGHT_MODE="true" exits with code 1 and required message'
  );

  const missingReadOnlyUriSub = await runCliSubprocess({
    NODE_ENV: 'test',
    STAGING_PREFLIGHT_MODE: 'true',
    STAGING_READONLY_MONGODB_URI: '',
    MONGODB_URI: 'mongodb://should_never_be_accessed:27017/movex_staging',
  });
  assert(
    missingReadOnlyUriSub.code === 1 &&
      missingReadOnlyUriSub.combined.includes('STAGING_READONLY_MONGODB_URI is not configured') &&
      missingReadOnlyUriSub.combined.includes('refuses fallback to the application read-write MONGODB_URI'),
    'Subprocess refuses execution when STAGING_READONLY_MONGODB_URI is missing and refuses fallback to MONGODB_URI'
  );

  // ── [2] Unit Tests: Environment & Preflight Mode Guard Logic ───────
  console.log('\n[2] Testing Environment & Preflight Mode Guard Logic...');

  let prodErrThrown = false;
  try {
    assertPreflightEnvironment('production');
  } catch (err) {
    prodErrThrown = err.code === 'ERR_PRODUCTION_PREFLIGHT_BLOCKED';
  }
  assert(prodErrThrown, 'assertPreflightEnvironment throws ERR_PRODUCTION_PREFLIGHT_BLOCKED for production');

  let devPassed = false;
  try {
    assertPreflightEnvironment('development');
    assertPreflightEnvironment('test');
    assertPreflightEnvironment('staging');
    devPassed = true;
  } catch {
    devPassed = false;
  }
  assert(devPassed, 'assertPreflightEnvironment allows development, test, and staging environments');

  let modeErrThrown = false;
  try {
    assertPreflightMode('');
  } catch (err) {
    modeErrThrown = err.code === 'ERR_PREFLIGHT_MODE_REQUIRED';
  }
  assert(modeErrThrown, 'assertPreflightMode throws ERR_PREFLIGHT_MODE_REQUIRED when mode is undefined');

  let modeFalseErrThrown = false;
  try {
    assertPreflightMode('false');
  } catch (err) {
    modeFalseErrThrown = err.code === 'ERR_PREFLIGHT_MODE_REQUIRED';
  }
  assert(modeFalseErrThrown, 'assertPreflightMode throws ERR_PREFLIGHT_MODE_REQUIRED when mode is "false"');

  let modeValidPassed = false;
  try {
    assertPreflightMode('true');
    assertPreflightMode('  true  ');
    modeValidPassed = true;
  } catch {
    modeValidPassed = false;
  }
  assert(modeValidPassed, 'assertPreflightMode accepts "true" and trimmed "  true  "');

  // ── [3] Gate 1: Database Name Guard Tests ────────────────────────
  console.log('\n[3] Testing Gate 1: Database Name Guard...');

  let wrongDbProd = false;
  try {
    assertStagingDatabase('movex_production');
  } catch (err) {
    wrongDbProd = err.code === 'ERR_WRONG_DATABASE_BLOCKED';
  }
  assert(wrongDbProd, 'assertStagingDatabase rejects "movex_production"');

  let wrongDbGeneric = false;
  try {
    assertStagingDatabase('movex');
  } catch (err) {
    wrongDbGeneric = err.code === 'ERR_WRONG_DATABASE_BLOCKED';
  }
  assert(wrongDbGeneric, 'assertStagingDatabase rejects generic "movex" default database');

  let wrongDbNull = false;
  try {
    assertStagingDatabase(null);
  } catch (err) {
    wrongDbNull = err.code === 'ERR_WRONG_DATABASE_BLOCKED';
  }
  assert(wrongDbNull, 'assertStagingDatabase rejects null / undefined database name');

  let correctDbPassed = false;
  try {
    assertStagingDatabase('movex_staging');
    correctDbPassed = true;
  } catch {
    correctDbPassed = false;
  }
  assert(correctDbPassed, 'assertStagingDatabase strictly accepts exact "movex_staging"');

  // ── [4] Gate 2: Dedicated Staging Driver Account Tests ───────────
  console.log('\n[4] Testing Gate 2: Dedicated Staging Driver Account Verification...');

  let missingDriverErr = false;
  try {
    const mockConn = createMockDbConnection({ driverUser: null });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    missingDriverErr = err.code === 'ERR_DRIVER_GATE_FAILED' && err.message.includes('not found');
  }
  assert(missingDriverErr, 'Gate 2 fails closed if driver user document does not exist');

  let wrongEmailErr = false;
  try {
    const mockConn = createMockDbConnection({
      driverUser: {
        _id: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
        email: 'attacker@movex.test',
        role: 'driver',
        isActive: true,
      },
    });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    wrongEmailErr = err.code === 'ERR_DRIVER_GATE_FAILED' && err.message.includes('email mismatch');
  }
  assert(wrongEmailErr, 'Gate 2 fails closed if driver email does not match staging.driver@movex.test');

  let wrongRoleErr = false;
  try {
    const mockConn = createMockDbConnection({
      driverUser: {
        _id: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
        email: TARGET_DRIVER_EMAIL,
        role: 'passenger',
        isActive: true,
      },
    });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    wrongRoleErr = err.code === 'ERR_DRIVER_GATE_FAILED' && err.message.includes('role mismatch');
  }
  assert(wrongRoleErr, 'Gate 2 fails closed if driver role is not "driver"');

  let inactiveDriverErr = false;
  try {
    const mockConn = createMockDbConnection({
      driverUser: {
        _id: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
        email: TARGET_DRIVER_EMAIL,
        role: 'driver',
        isActive: false,
      },
    });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    inactiveDriverErr = err.code === 'ERR_DRIVER_GATE_FAILED' && err.message.includes('not active');
  }
  assert(inactiveDriverErr, 'Gate 2 fails closed if driver account has isActive: false');

  let ambiguousDriverErr = false;
  try {
    const mockConn = createMockDbConnection({ driverUserCount: 2 });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    ambiguousDriverErr = err.code === 'ERR_DRIVER_GATE_FAILED' && err.message.includes('Ambiguous driver accounts');
  }
  assert(ambiguousDriverErr, 'Gate 2 fails closed if multiple user documents exist for target email');

  // ── [5] Gate 3: Hardened Driver Profile & Readiness Tests ─────────
  console.log('\n[5] Testing Gate 3: Hardened Driver Profile Readiness (Availability, GPS, Freshness)...');

  let missingProfileErr = false;
  try {
    const mockConn = createMockDbConnection({ driverProfiles: [] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    missingProfileErr = err.code === 'ERR_DRIVER_PROFILE_GATE_FAILED' && err.message.includes('not found');
  }
  assert(missingProfileErr, 'Gate 3 fails closed if no DriverProfile exists for target driver');

  let multipleProfilesErr = false;
  try {
    const p1 = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
      vehicleCategory: 'CAB',
      isAvailable: true,
      currentLocation: { latitude: 12.9784, longitude: 77.6408 },
      lastSeenAt: new Date(),
    };
    const p2 = { ...p1, _id: new mongoose.Types.ObjectId() };
    const mockConn = createMockDbConnection({ driverProfiles: [p1, p2] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    multipleProfilesErr = err.code === 'ERR_DRIVER_PROFILE_GATE_FAILED' && err.message.includes('Multiple DriverProfiles');
  }
  assert(multipleProfilesErr, 'Gate 3 fails closed if duplicate DriverProfiles exist for target driver');

  let wrongCategoryErr = false;
  try {
    const badCategoryProfile = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
      vehicleCategory: 'AUTO',
      isAvailable: true,
      currentLocation: { latitude: 12.9784, longitude: 77.6408 },
      lastSeenAt: new Date(),
    };
    const mockConn = createMockDbConnection({ driverProfiles: [badCategoryProfile] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    wrongCategoryErr = err.code === 'ERR_DRIVER_PROFILE_GATE_FAILED' && err.message.includes('Vehicle category mismatch');
  }
  assert(wrongCategoryErr, 'Gate 3 fails closed if driver vehicleCategory is not "CAB"');

  // Hardened 1: Driver unavailable (isAvailable === false)
  let unavailableDriverErr = false;
  try {
    const unavailableProfile = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
      vehicleCategory: 'CAB',
      isAvailable: false,
      currentLocation: { latitude: 12.9784, longitude: 77.6408 },
      lastSeenAt: new Date(),
    };
    const mockConn = createMockDbConnection({ driverProfiles: [unavailableProfile] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    unavailableDriverErr = err.code === 'ERR_DRIVER_PROFILE_GATE_FAILED' && err.message.includes('marked unavailable');
  }
  assert(unavailableDriverErr, 'Gate 3 fails closed if driver is marked unavailable (isAvailable === false)');

  // Hardened 2: Missing GPS coordinates (currentLocation is null / undefined)
  let missingLocationErr = false;
  try {
    const noLocProfile = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
      vehicleCategory: 'CAB',
      isAvailable: true,
      currentLocation: null,
      lastSeenAt: new Date(),
    };
    const mockConn = createMockDbConnection({ driverProfiles: [noLocProfile] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    missingLocationErr = err.code === 'ERR_DRIVER_PROFILE_GATE_FAILED' && err.message.includes('GPS coordinates');
  }
  assert(missingLocationErr, 'Gate 3 fails closed if driver currentLocation is null / missing');

  // Hardened 3: Invalid GPS coordinates (latitude out of range)
  let invalidLatErr = false;
  try {
    const badLatProfile = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
      vehicleCategory: 'CAB',
      isAvailable: true,
      currentLocation: { latitude: 95.0, longitude: 77.6408 }, // Latitude > 90
      lastSeenAt: new Date(),
    };
    const mockConn = createMockDbConnection({ driverProfiles: [badLatProfile] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    invalidLatErr = err.code === 'ERR_DRIVER_PROFILE_GATE_FAILED' && err.message.includes('GPS coordinates');
  }
  assert(invalidLatErr, 'Gate 3 fails closed if driver latitude is outside [-90, 90]');

  // Hardened 4: Non-finite GPS coordinates (NaN / Infinity)
  let nonFiniteCoordErr = false;
  try {
    const infCoordProfile = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
      vehicleCategory: 'CAB',
      isAvailable: true,
      currentLocation: { latitude: Infinity, longitude: 77.6408 },
      lastSeenAt: new Date(),
    };
    const mockConn = createMockDbConnection({ driverProfiles: [infCoordProfile] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    nonFiniteCoordErr = err.code === 'ERR_DRIVER_PROFILE_GATE_FAILED' && err.message.includes('GPS coordinates');
  }
  assert(nonFiniteCoordErr, 'Gate 3 fails closed if driver coordinates are non-finite (Infinity or NaN)');

  // Hardened 5: Missing lastSeenAt (null)
  let missingLastSeenErr = false;
  try {
    const noLastSeenProfile = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
      vehicleCategory: 'CAB',
      isAvailable: true,
      currentLocation: { latitude: 12.9784, longitude: 77.6408 },
      lastSeenAt: null,
    };
    const mockConn = createMockDbConnection({ driverProfiles: [noLastSeenProfile] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    missingLastSeenErr = err.code === 'ERR_DRIVER_PROFILE_GATE_FAILED' && err.message.includes('stale or invalid');
  }
  assert(missingLastSeenErr, 'Gate 3 fails closed if driver lastSeenAt is null');

  // Hardened 6: Stale lastSeenAt (> 45000ms ago)
  let stalePresenceErr = false;
  try {
    const staleProfile = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
      vehicleCategory: 'CAB',
      isAvailable: true,
      currentLocation: { latitude: 12.9784, longitude: 77.6408 },
      lastSeenAt: new Date(Date.now() - 60000), // 60 seconds ago (> 45000ms)
    };
    const mockConn = createMockDbConnection({ driverProfiles: [staleProfile] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    stalePresenceErr = err.code === 'ERR_DRIVER_PROFILE_GATE_FAILED' && err.message.includes('stale or invalid');
  }
  assert(stalePresenceErr, 'Gate 3 fails closed if driver presence is stale (> 45000ms timeout)');

  // ── [6] Gate 4: Designated Staging Passenger Tests ───────────────
  console.log('\n[6] Testing Gate 4: Designated Staging Passenger Verification...');

  let missingPassengerErr = false;
  try {
    const mockConn = createMockDbConnection({ passengerUser: null });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    missingPassengerErr = err.code === 'ERR_PASSENGER_GATE_FAILED' && err.message.includes('not found');
  }
  assert(missingPassengerErr, 'Gate 4 fails closed if designated passenger user does not exist');

  let wrongPassengerRoleErr = false;
  try {
    const mockConn = createMockDbConnection({
      passengerUser: {
        _id: new mongoose.Types.ObjectId(DESIGNATED_PASSENGER_ID),
        email: 'passenger@movex.test',
        role: 'driver',
        isActive: true,
      },
    });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    wrongPassengerRoleErr = err.code === 'ERR_PASSENGER_GATE_FAILED' && err.message.includes('role mismatch');
  }
  assert(wrongPassengerRoleErr, 'Gate 4 fails closed if passenger role is not "passenger"');

  let inactivePassengerErr = false;
  try {
    const mockConn = createMockDbConnection({
      passengerUser: {
        _id: new mongoose.Types.ObjectId(DESIGNATED_PASSENGER_ID),
        email: 'passenger@movex.test',
        role: 'passenger',
        isActive: false,
      },
    });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    inactivePassengerErr = err.code === 'ERR_PASSENGER_GATE_FAILED' && err.message.includes('not active');
  }
  assert(inactivePassengerErr, 'Gate 4 fails closed if passenger account has isActive: false');

  // ── [7] Gate 5: Hardened Active Ride & Passenger Conflict Tests ──
  console.log('\n[7] Testing Gate 5: Hardened Active Ride & Passenger Conflict Protection...');

  let activeTestRideErr = false;
  try {
    const activeTestRide = {
      _id: new mongoose.Types.ObjectId(),
      status: 'MATCHING',
      isTestRide: true,
      targetDriver: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
    };
    const mockConn = createMockDbConnection({ activeRides: [activeTestRide] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    activeTestRideErr = err.code === 'ERR_ACTIVE_RIDE_CONFLICT';
  }
  assert(activeTestRideErr, 'Gate 5 fails closed if an active test ride in MATCHING status exists');

  let activeTargetRideErr = false;
  try {
    const activeTargetRide = {
      _id: new mongoose.Types.ObjectId(),
      status: 'REQUESTED',
      isTestRide: true,
      targetDriver: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
    };
    const mockConn = createMockDbConnection({ activeRides: [activeTargetRide] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    activeTargetRideErr = err.code === 'ERR_ACTIVE_RIDE_CONFLICT';
  }
  assert(activeTargetRideErr, 'Gate 5 fails closed if a ride targeted to the driver is in REQUESTED status');

  let activeAcceptedRideErr = false;
  try {
    const activeAcceptedRide = {
      _id: new mongoose.Types.ObjectId(),
      status: 'ACCEPTED',
      matchedDriver: new mongoose.Types.ObjectId(TARGET_DRIVER_ID),
    };
    const mockConn = createMockDbConnection({ activeRides: [activeAcceptedRide] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    activeAcceptedRideErr = err.code === 'ERR_ACTIVE_RIDE_CONFLICT';
  }
  assert(activeAcceptedRideErr, 'Gate 5 fails closed if driver is currently matched to an active ACCEPTED ride');

  // Hardened: Active NON-TEST ride belonging to designated passenger
  let activePassengerRideErr = false;
  try {
    const passengerActiveRide = {
      _id: new mongoose.Types.ObjectId(),
      status: 'MATCHING',
      isTestRide: false, // Normal passenger ride
      passenger: new mongoose.Types.ObjectId(DESIGNATED_PASSENGER_ID),
    };
    const mockConn = createMockDbConnection({ activeRides: [passengerActiveRide] });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    activePassengerRideErr =
      err.code === 'ERR_ACTIVE_RIDE_CONFLICT' && err.message.includes('blocking new staging test ride');
  }
  assert(
    activePassengerRideErr,
    'Gate 5 fails closed if the designated passenger has an active non-test ride (isTestRide: false)'
  );

  // Hardened: Database query error fails closed
  let queryErrorFailClosed = false;
  try {
    const mockConn = createMockDbConnection({ rideQueryThrows: true });
    await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
  } catch (err) {
    queryErrorFailClosed = err.code === 'ERR_ACTIVE_RIDE_QUERY_FAILED';
  }
  assert(queryErrorFailClosed, 'Gate 5 fails closed with ERR_ACTIVE_RIDE_QUERY_FAILED if database query throws an error');

  let terminalRidesPass = false;
  try {
    const mockConn = createMockDbConnection({ activeRides: [] });
    const res = await executePreflight({
      dbConnection: mockConn,
      skipDbConnect: true,
      env: 'test',
      preflightMode: 'true',
    });
    terminalRidesPass = res.success === true && res.activeRidesCount === 0;
  } catch {
    terminalRidesPass = false;
  }
  assert(terminalRidesPass, 'Gate 5 passes when zero active rides exist (all historical rides terminal)');

  // ── [8] Configuration, Options & Read-Only Credential Safety ─────
  console.log('\n[8] Testing Configuration, Options & Read-Only Credential Safety...');

  assert(
    MONGOOSE_CONNECT_OPTIONS.autoIndex === false,
    'MONGOOSE_CONNECT_OPTIONS explicitly disables autoIndex (autoIndex: false)'
  );

  assert(
    REQUIRED_DB_NAME === 'movex_staging',
    'REQUIRED_DB_NAME is strictly defined as "movex_staging"'
  );

  assert(
    TARGET_DRIVER_EMAIL === 'staging.driver@movex.test',
    'TARGET_DRIVER_EMAIL is strictly defined as "staging.driver@movex.test"'
  );

  assert(
    REQUIRED_VEHICLE_CATEGORY === 'CAB',
    'REQUIRED_VEHICLE_CATEGORY is strictly defined as "CAB"'
  );

  assert(
    DEFAULT_STALE_TIMEOUT_MS === 45000,
    'DEFAULT_STALE_TIMEOUT_MS is strictly defined as 45000ms (matching engine semantics)'
  );

  const expectedActiveStatuses = ['REQUESTED', 'SCHEDULED', 'MATCHING', 'ACCEPTED', 'ARRIVING', 'IN_PROGRESS'];
  const statusCoverage = expectedActiveStatuses.every((s) => ACTIVE_RIDE_STATUSES.includes(s));
  assert(statusCoverage, 'ACTIVE_RIDE_STATUSES contains all active ride lifecycle statuses');

  // Pure function utility tests: hasValidCoordinates
  assert(
    hasValidCoordinates({ latitude: 12.9784, longitude: 77.6408 }),
    'hasValidCoordinates accepts valid Bengaluru coordinates'
  );
  assert(
    !hasValidCoordinates({ latitude: 91, longitude: 77.6408 }),
    'hasValidCoordinates rejects latitude > 90'
  );
  assert(
    !hasValidCoordinates({ latitude: 12.9784, longitude: 181 }),
    'hasValidCoordinates rejects longitude > 180'
  );
  assert(
    !hasValidCoordinates({ latitude: NaN, longitude: 77.6408 }),
    'hasValidCoordinates rejects NaN latitude'
  );
  assert(
    !hasValidCoordinates(null),
    'hasValidCoordinates rejects null location'
  );

  // Pure function utility tests: isDriverPresenceFresh
  const freshTime = new Date(Date.now() - 10000); // 10s ago
  assert(
    isDriverPresenceFresh(freshTime, 45000),
    'isDriverPresenceFresh accepts timestamp 10s ago within 45s threshold'
  );
  const staleTime = new Date(Date.now() - 50000); // 50s ago
  assert(
    !isDriverPresenceFresh(staleTime, 45000),
    'isDriverPresenceFresh rejects timestamp 50s ago (> 45s threshold)'
  );
  assert(
    !isDriverPresenceFresh(null, 45000),
    'isDriverPresenceFresh rejects null timestamp'
  );
  assert(
    !isDriverPresenceFresh('invalid-timestamp', 45000),
    'isDriverPresenceFresh rejects invalid timestamp string'
  );

  // Critical Safety: Missing STAGING_READONLY_MONGODB_URI refuses connection without fallback
  let missingReadOnlyUriErr = false;
  try {
    await executePreflight({
      dbConnection: null,
      skipDbConnect: false,
      env: 'test',
      preflightMode: 'true',
      readOnlyUri: '',
      // Even if MONGODB_URI exists in environment, preflight refuses to fall back
    });
  } catch (err) {
    missingReadOnlyUriErr =
      err.code === 'ERR_READONLY_URI_REQUIRED' &&
      err.message.includes('STAGING_READONLY_MONGODB_URI is not configured') &&
      err.message.includes('refuses fallback to the application read-write MONGODB_URI') &&
      !err.message.includes('mongodb://');
  }
  assert(
    missingReadOnlyUriErr,
    'Missing STAGING_READONLY_MONGODB_URI throws ERR_READONLY_URI_REQUIRED and refuses fallback to MONGODB_URI'
  );

  // ── [9] Full End-to-End Clean Preflight Run (All 5 Hardened Gates) ─
  console.log('\n[9] Testing Full Clean Preflight Execution (All 5 Gates Pass)...');

  const cleanConn = createMockDbConnection();
  const cleanResult = await executePreflight({
    dbConnection: cleanConn,
    skipDbConnect: true,
    env: 'test',
    preflightMode: 'true',
  });

  assert(cleanResult.success === true, 'Clean preflight execution returns success: true');
  assert(cleanResult.gatesPassed === 5, 'Clean preflight execution reports gatesPassed: 5');
  assert(cleanResult.database === 'movex_staging', 'Clean preflight execution confirms database: "movex_staging"');
  assert(cleanResult.driver.id === TARGET_DRIVER_ID, 'Clean preflight returns verified driver ID');
  assert(cleanResult.driver.email === TARGET_DRIVER_EMAIL, 'Clean preflight returns verified driver email');
  assert(cleanResult.driver.vehicleCategory === 'CAB', 'Clean preflight returns vehicleCategory: "CAB"');
  assert(cleanResult.driver.isAvailable === true, 'Clean preflight returns driver isAvailable: true');
  assert(hasValidCoordinates(cleanResult.driver.location), 'Clean preflight returns verified finite driver coordinates');
  assert(isDriverPresenceFresh(cleanResult.driver.lastSeenAt), 'Clean preflight returns verified fresh driver presence');
  assert(cleanResult.passenger.id === DESIGNATED_PASSENGER_ID, 'Clean preflight returns verified passenger ID');
  assert(cleanResult.activeRidesCount === 0, 'Clean preflight confirms activeRidesCount: 0');

  // ── Summary & Verdict ─────────────────────────────────────────────
  console.log('\n================================================================');
  console.log('Hardened Staging Preflight Verification Suite Complete:');
  console.log(`  Total Asserts: ${totalTests}`);
  console.log(`  Passed:        ${passedTests}`);
  console.log(`  Failed:        ${failedTests}`);
  console.log('================================================================\n');

  if (failedTests > 0) {
    console.error('FAILED ASSERTIONS:');
    testDetails.forEach((d) => console.error(`  - ${d}`));
    process.exit(1);
  }
}

runAllSuites().catch((err) => {
  console.error('\n❌ Unhandled error in preflight verification suite:', err);
  process.exit(1);
});

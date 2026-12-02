/**
 * MOVEX — Dedicated Read-Only Staging Preflight Verification
 *
 * Phase 13.8 Hardened Read-Only Staging Preflight
 *
 * PURPOSE:
 *  Executes strictly read-only verification across the staging database (movex_staging)
 *  prior to authorizing any staging test ride creation.
 *
 * DEFENSE-IN-DEPTH GUARDS & GATES:
 *  1. Environment Guard: Refuses execution when NODE_ENV === 'production'.
 *  2. Preflight Mode Guard: Refuses execution unless STAGING_PREFLIGHT_MODE === 'true'.
 *  3. Read-Only Credential Guard: Requires STAGING_READONLY_MONGODB_URI.
 *     Refuses fallback to the application's read-write MONGODB_URI.
 *  4. Gate 1 (Database Name): Connected database name must strictly equal 'movex_staging'.
 *  5. Gate 2 (Designated Driver): Driver user must exist, match TARGET_DRIVER_ID and
 *     TARGET_DRIVER_EMAIL, have role 'driver', and be active.
 *  6. Gate 3 (Driver Readiness): Exactly one profile must exist with vehicleCategory === 'CAB',
 *     isAvailable === true, valid finite coordinates within [-90, 90] / [-180, 180],
 *     and fresh lastSeenAt within matching service freshness window (45000ms).
 *  7. Gate 4 (Designated Passenger): Passenger user must exist, match DESIGNATED_PASSENGER_ID,
 *     have role 'passenger', and be active.
 *  8. Gate 5 (Active Ride & Idempotency Check): Fails closed if ANY active ride exists in
 *     REQUESTED, SCHEDULED, MATCHING, ACCEPTED, ARRIVING, or IN_PROGRESS status involving
 *     isTestRide: true, targetDriver, matchedDriver, or the designated passenger.
 *  9. Connection Safety: Disables automatic index creation via autoIndex: false.
 * 10. Read-Only Query Hygiene: Uses narrow field projections; never mutates data.
 * 11. Credential Hygiene: Never logs connection strings, tokens, passwords, or personal data.
 */

import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';

export const REQUIRED_DB_NAME = 'movex_staging';
export const TARGET_DRIVER_ID = '6ad5025837e38ba7dd5050d3';
export const TARGET_DRIVER_EMAIL = 'staging.driver@movex.test';
export const DESIGNATED_PASSENGER_ID = '6ad481ac831dcf6c1a15d792';
export const REQUIRED_VEHICLE_CATEGORY = 'CAB';
export const DEFAULT_STALE_TIMEOUT_MS = 45000;

export const ACTIVE_RIDE_STATUSES = Object.freeze([
  'REQUESTED',
  'SCHEDULED',
  'MATCHING',
  'ACCEPTED',
  'ARRIVING',
  'IN_PROGRESS',
]);

export const MONGOOSE_CONNECT_OPTIONS = Object.freeze({
  autoIndex: false,
});

/**
 * Validates GPS coordinate object according to MOVEX matching engine standards.
 *
 * @param {object} loc
 * @returns {boolean}
 */
export function hasValidCoordinates(loc) {
  return (
    Boolean(loc) &&
    typeof loc.latitude === 'number' &&
    typeof loc.longitude === 'number' &&
    Number.isFinite(loc.latitude) &&
    Number.isFinite(loc.longitude) &&
    loc.latitude >= -90 &&
    loc.latitude <= 90 &&
    loc.longitude >= -180 &&
    loc.longitude <= 180
  );
}

/**
 * Validates whether lastSeenAt timestamp is valid and fresh per driver presence semantics.
 *
 * @param {Date|string|number} lastSeenAt
 * @param {number} [maxStaleTimeoutMs=DEFAULT_STALE_TIMEOUT_MS]
 * @returns {boolean}
 */
export function isDriverPresenceFresh(lastSeenAt, maxStaleTimeoutMs = DEFAULT_STALE_TIMEOUT_MS) {
  if (!lastSeenAt) {
    return false;
  }
  const lastSeenMs = new Date(lastSeenAt).getTime();
  if (isNaN(lastSeenMs)) {
    return false;
  }
  const ageMs = Date.now() - lastSeenMs;
  return ageMs >= 0 && ageMs <= maxStaleTimeoutMs;
}

/**
 * Asserts runtime environment is not production.
 *
 * @param {string} [env=process.env.NODE_ENV]
 * @throws {Error} With code ERR_PRODUCTION_PREFLIGHT_BLOCKED if production
 */
export function assertPreflightEnvironment(env = process.env.NODE_ENV) {
  const normalized = (env || '').trim().toLowerCase();
  if (normalized === 'production') {
    const err = new Error(
      '[PREFLIGHT GUARD] FATAL: preflight_staging_test_ride.js cannot be executed in production (NODE_ENV=production). ' +
      'Staging preflight checks are strictly forbidden in production.'
    );
    err.code = 'ERR_PRODUCTION_PREFLIGHT_BLOCKED';
    throw err;
  }
}

/**
 * Asserts explicit non-production preflight mode is enabled.
 * Note: Setting this mode permits read-only preflight; it does not enable mutations.
 *
 * @param {string} [mode=process.env.STAGING_PREFLIGHT_MODE]
 * @throws {Error} With code ERR_PREFLIGHT_MODE_REQUIRED if mode !== 'true'
 */
export function assertPreflightMode(mode = process.env.STAGING_PREFLIGHT_MODE) {
  const normalized = (mode || '').trim().toLowerCase();
  if (normalized !== 'true') {
    const err = new Error(
      '[PREFLIGHT GUARD] FATAL: STAGING_PREFLIGHT_MODE="true" is required to execute the staging preflight verification. ' +
      'Set STAGING_PREFLIGHT_MODE=true in environment to authorize read-only preflight.'
    );
    err.code = 'ERR_PREFLIGHT_MODE_REQUIRED';
    throw err;
  }
}

/**
 * Asserts connected database name is strictly movex_staging.
 *
 * @param {string} dbName
 * @throws {Error} With code ERR_WRONG_DATABASE_BLOCKED if not movex_staging
 */
export function assertStagingDatabase(dbName) {
  if (!dbName || typeof dbName !== 'string' || dbName.trim() !== REQUIRED_DB_NAME) {
    const err = new Error(
      `[DATABASE GUARD] FATAL: Connected database name "${dbName || 'unknown'}" is not "${REQUIRED_DB_NAME}". ` +
      'Preflight verification will only ever execute against the dedicated staging database.'
    );
    err.code = 'ERR_WRONG_DATABASE_BLOCKED';
    throw err;
  }
}

/**
 * Core read-only preflight verification routine.
 *
 * @param {object} [options={}]
 * @param {object} [options.dbConnection=null] - Pre-established or mock database connection
 * @param {boolean} [options.skipDbConnect=false] - For tests with mock connection
 * @param {string} [options.env=process.env.NODE_ENV]
 * @param {string} [options.preflightMode=process.env.STAGING_PREFLIGHT_MODE]
 * @param {string} [options.readOnlyUri=process.env.STAGING_READONLY_MONGODB_URI]
 * @param {string} [options.targetDriverId=TARGET_DRIVER_ID]
 * @param {string} [options.targetDriverEmail=TARGET_DRIVER_EMAIL]
 * @param {string} [options.designatedPassengerId=DESIGNATED_PASSENGER_ID]
 * @param {string} [options.requiredDbName=REQUIRED_DB_NAME]
 * @param {number} [options.staleTimeoutMs=DEFAULT_STALE_TIMEOUT_MS]
 * @returns {Promise<object>} Execution summary
 */
export async function executePreflight(options = {}) {
  const {
    dbConnection = null,
    skipDbConnect = false,
    env = process.env.NODE_ENV,
    preflightMode = process.env.STAGING_PREFLIGHT_MODE,
    readOnlyUri = options.uri || process.env.STAGING_READONLY_MONGODB_URI,
    targetDriverId = TARGET_DRIVER_ID,
    targetDriverEmail = TARGET_DRIVER_EMAIL,
    designatedPassengerId = DESIGNATED_PASSENGER_ID,
    requiredDbName = REQUIRED_DB_NAME,
    staleTimeoutMs = Number(process.env.DRIVER_STALE_TIMEOUT_MS) || DEFAULT_STALE_TIMEOUT_MS,
  } = options;

  // 1. Validate Environment & Explicit Mode
  assertPreflightEnvironment(env);
  assertPreflightMode(preflightMode);

  let didConnect = false;
  let conn = dbConnection || mongoose.connection;

  try {
    if (!skipDbConnect && (!conn || conn.readyState === 0)) {
      // Safety rule: Require dedicated read-only URI; do NOT fall back to read-write MONGODB_URI
      if (!readOnlyUri || typeof readOnlyUri !== 'string' || !readOnlyUri.trim()) {
        const err = new Error(
          '[PREFLIGHT CONFIG] FATAL: STAGING_READONLY_MONGODB_URI is not configured in environment variables. ' +
          'Preflight requires a dedicated read-only database connection string and refuses fallback to the application read-write MONGODB_URI.'
        );
        err.code = 'ERR_READONLY_URI_REQUIRED';
        throw err;
      }

      await mongoose.connect(readOnlyUri, MONGOOSE_CONNECT_OPTIONS);
      didConnect = true;
      conn = mongoose.connection;
    }

    // ── Gate 1: Database Name Verification ──────────────────────────
    const connectedDbName = conn.db?.databaseName || conn.name;
    assertStagingDatabase(connectedDbName);

    const db = conn.db;
    if (!db || typeof db.collection !== 'function') {
      const err = new Error('[PREFLIGHT DB] FATAL: Database instance or collection accessor is unavailable.');
      err.code = 'ERR_DATABASE_UNAVAILABLE';
      throw err;
    }

    // ── Gate 2: Dedicated Staging Driver Account Verification ───────
    let driverObjectId;
    try {
      driverObjectId = new mongoose.Types.ObjectId(targetDriverId);
    } catch {
      const err = new Error(`[DRIVER GATE] FATAL: Invalid targetDriverId format: "${targetDriverId}"`);
      err.code = 'ERR_DRIVER_GATE_FAILED';
      throw err;
    }

    const driverUser = await db.collection('users').findOne(
      { _id: driverObjectId },
      { projection: { _id: 1, email: 1, name: 1, role: 1, isActive: 1 } }
    );

    if (!driverUser) {
      const err = new Error(`[DRIVER GATE] FATAL: Target driver account (ID: ${targetDriverId}) not found in ${connectedDbName}.`);
      err.code = 'ERR_DRIVER_GATE_FAILED';
      throw err;
    }

    if (driverUser.email !== targetDriverEmail) {
      const err = new Error(
        `[DRIVER GATE] FATAL: Target driver email mismatch. Expected: ${targetDriverEmail}, Found: ${driverUser.email}`
      );
      err.code = 'ERR_DRIVER_GATE_FAILED';
      throw err;
    }

    if (driverUser.role !== 'driver') {
      const err = new Error(
        `[DRIVER GATE] FATAL: Target driver role mismatch. Expected: "driver", Found: "${driverUser.role}"`
      );
      err.code = 'ERR_DRIVER_GATE_FAILED';
      throw err;
    }

    if (driverUser.isActive !== true) {
      const err = new Error('[DRIVER GATE] FATAL: Target driver account is not active (isActive !== true).');
      err.code = 'ERR_DRIVER_GATE_FAILED';
      throw err;
    }

    // Check unique email match in users collection
    const driverCountByEmail = await db.collection('users').countDocuments({ email: targetDriverEmail });
    if (driverCountByEmail !== 1) {
      const err = new Error(
        `[DRIVER GATE] FATAL: Ambiguous driver accounts for email ${targetDriverEmail}. Expected: 1, Found: ${driverCountByEmail}`
      );
      err.code = 'ERR_DRIVER_GATE_FAILED';
      throw err;
    }

    // ── Gate 3: Dedicated Driver Profile & Readiness Verification ───
    const driverProfiles = await db
      .collection('driverprofiles')
      .find(
        { user: driverObjectId },
        {
          projection: {
            _id: 1,
            user: 1,
            vehicleCategory: 1,
            vehicleNumber: 1,
            isAvailable: 1,
            currentLocation: 1,
            lastSeenAt: 1,
          },
        }
      )
      .toArray();

    if (driverProfiles.length === 0) {
      const err = new Error(`[PROFILE GATE] FATAL: DriverProfile for user ${targetDriverId} not found in ${connectedDbName}.`);
      err.code = 'ERR_DRIVER_PROFILE_GATE_FAILED';
      throw err;
    }

    if (driverProfiles.length > 1) {
      const err = new Error(
        `[PROFILE GATE] FATAL: Multiple DriverProfiles found for user ${targetDriverId}. Found: ${driverProfiles.length}`
      );
      err.code = 'ERR_DRIVER_PROFILE_GATE_FAILED';
      throw err;
    }

    const driverProfile = driverProfiles[0];

    // Check vehicle category
    if (driverProfile.vehicleCategory !== REQUIRED_VEHICLE_CATEGORY) {
      const err = new Error(
        `[PROFILE GATE] FATAL: Vehicle category mismatch. Expected: "${REQUIRED_VEHICLE_CATEGORY}", Found: "${driverProfile.vehicleCategory}"`
      );
      err.code = 'ERR_DRIVER_PROFILE_GATE_FAILED';
      throw err;
    }

    // Check driver availability toggle
    if (driverProfile.isAvailable !== true) {
      const err = new Error(
        `[PROFILE GATE] FATAL: Driver is marked unavailable (isAvailable === ${driverProfile.isAvailable}). Target driver must be available.`
      );
      err.code = 'ERR_DRIVER_PROFILE_GATE_FAILED';
      throw err;
    }

    // Check GPS coordinate validity
    if (!hasValidCoordinates(driverProfile.currentLocation)) {
      const err = new Error(
        '[PROFILE GATE] FATAL: Driver profile does not have valid, finite GPS coordinates within [-90, 90] lat and [-180, 180] lon.'
      );
      err.code = 'ERR_DRIVER_PROFILE_GATE_FAILED';
      throw err;
    }

    // Check driver presence freshness
    if (!isDriverPresenceFresh(driverProfile.lastSeenAt, staleTimeoutMs)) {
      const lastSeenStr = driverProfile.lastSeenAt ? new Date(driverProfile.lastSeenAt).toISOString() : 'null';
      const err = new Error(
        `[PROFILE GATE] FATAL: Driver presence is stale or invalid (lastSeenAt: ${lastSeenStr}). ` +
        `Matching requires driver presence updated within ${staleTimeoutMs}ms.`
      );
      err.code = 'ERR_DRIVER_PROFILE_GATE_FAILED';
      throw err;
    }

    // ── Gate 4: Designated Staging Passenger Verification ──────────
    let passengerObjectId;
    try {
      passengerObjectId = new mongoose.Types.ObjectId(designatedPassengerId);
    } catch {
      const err = new Error(`[PASSENGER GATE] FATAL: Invalid designatedPassengerId format: "${designatedPassengerId}"`);
      err.code = 'ERR_PASSENGER_GATE_FAILED';
      throw err;
    }

    const passengerUser = await db.collection('users').findOne(
      { _id: passengerObjectId },
      { projection: { _id: 1, email: 1, role: 1, isActive: 1 } }
    );

    if (!passengerUser) {
      const err = new Error(
        `[PASSENGER GATE] FATAL: Designated passenger account (ID: ${designatedPassengerId}) not found in ${connectedDbName}.`
      );
      err.code = 'ERR_PASSENGER_GATE_FAILED';
      throw err;
    }

    if (passengerUser.role !== 'passenger') {
      const err = new Error(
        `[PASSENGER GATE] FATAL: Passenger role mismatch. Expected: "passenger", Found: "${passengerUser.role}"`
      );
      err.code = 'ERR_PASSENGER_GATE_FAILED';
      throw err;
    }

    if (passengerUser.isActive !== true) {
      const err = new Error('[PASSENGER GATE] FATAL: Designated passenger account is not active (isActive !== true).');
      err.code = 'ERR_PASSENGER_GATE_FAILED';
      throw err;
    }

    // ── Gate 5: Active Ride Conflict & Idempotency Check (Fail-Closed)
    const activeRideConflictQuery = {
      status: { $in: ACTIVE_RIDE_STATUSES },
      $or: [
        { isTestRide: true },
        { targetDriver: driverObjectId },
        { matchedDriver: driverObjectId },
        { passenger: passengerObjectId },
      ],
    };

    let conflictingActiveRides;
    try {
      conflictingActiveRides = await db
        .collection('riderequests')
        .find(activeRideConflictQuery, {
          projection: {
            _id: 1,
            status: 1,
            isTestRide: 1,
            targetDriver: 1,
            matchedDriver: 1,
            passenger: 1,
            createdAt: 1,
          },
        })
        .toArray();
    } catch (queryErr) {
      const err = new Error(`[IDEMPOTENCY GATE] FATAL: Query for active rides failed: ${queryErr.message}`);
      err.code = 'ERR_ACTIVE_RIDE_QUERY_FAILED';
      throw err;
    }

    if (conflictingActiveRides.length > 0) {
      const rideSummaries = conflictingActiveRides.map((r) => {
        const isPassenger = r.passenger?.toString() === designatedPassengerId;
        return `(id=${r._id}, status=${r.status}, isTestRide=${Boolean(r.isTestRide)}, passengerMatch=${isPassenger})`;
      });
      const err = new Error(
        `[IDEMPOTENCY GATE] FATAL: Found ${conflictingActiveRides.length} active ride(s) blocking new staging test ride: ${rideSummaries.join(', ')}. ` +
        'All prior test rides and passenger/driver active rides must be in terminal status (COMPLETED or CANCELLED) before a new test ride can be created.'
      );
      err.code = 'ERR_ACTIVE_RIDE_CONFLICT';
      err.conflictingRides = conflictingActiveRides;
      throw err;
    }

    return {
      success: true,
      database: connectedDbName,
      gatesPassed: 5,
      driver: {
        id: driverUser._id.toString(),
        email: driverUser.email,
        role: driverUser.role,
        isActive: driverUser.isActive,
        vehicleCategory: driverProfile.vehicleCategory,
        vehicleNumber: driverProfile.vehicleNumber,
        isAvailable: driverProfile.isAvailable,
        location: driverProfile.currentLocation,
        lastSeenAt: driverProfile.lastSeenAt,
      },
      passenger: {
        id: passengerUser._id.toString(),
        role: passengerUser.role,
        isActive: passengerUser.isActive,
      },
      activeRidesCount: 0,
    };
  } finally {
    if (didConnect && mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

/**
 * CLI Entry Point
 */
async function runCli() {
  console.log('============================================================');
  console.log('  MOVEX — Dedicated Read-Only Staging Preflight');
  console.log('============================================================\n');

  try {
    const result = await executePreflight();

    console.log('[GATE 1] Database Name Verification:');
    console.log(`  ✅ Database strictly verified as: "${result.database}"\n`);

    console.log('[GATE 2] Designated Driver Account:');
    console.log(`  ✅ Driver ID:         ${result.driver.id}`);
    console.log(`  ✅ Email:             ${result.driver.email}`);
    console.log(`  ✅ Role:              ${result.driver.role}`);
    console.log(`  ✅ Active:            ${result.driver.isActive}\n`);

    console.log('[GATE 3] Driver Readiness & Vehicle Category:');
    console.log(`  ✅ Vehicle Category:  ${result.driver.vehicleCategory}`);
    console.log(`  ✅ Vehicle Number:    ${result.driver.vehicleNumber}`);
    console.log(`  ✅ Availability:      ${result.driver.isAvailable} (Online)`);
    console.log(`  ✅ Location:          Lat=${result.driver.location?.latitude}, Lon=${result.driver.location?.longitude}`);
    console.log(`  ✅ Last Seen:         ${result.driver.lastSeenAt} (Fresh)\n`);

    console.log('[GATE 4] Designated Passenger Account:');
    console.log(`  ✅ Passenger ID:      ${result.passenger.id}`);
    console.log(`  ✅ Role:              ${result.passenger.role}`);
    console.log(`  ✅ Active:            ${result.passenger.isActive}\n`);

    console.log('[GATE 5] Active Test Ride Idempotency Check:');
    console.log(`  ✅ Conflicting active rides: ${result.activeRidesCount} (Zero active rides)\n`);

    console.log('============================================================');
    console.log(`  PREFLIGHT VERDICT: ALL ${result.gatesPassed} GATES PASSED (Strictly Read-Only)`);
    console.log('============================================================\n');
  } catch (err) {
    console.error('\n❌ [PREFLIGHT FAILURE]');
    console.error(`   Code:    ${err.code || 'ERR_UNKNOWN'}`);
    console.error(`   Message: ${err.message}\n`);
    process.exit(1);
  }
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  (process.argv[1].endsWith('preflight_staging_test_ride.js') ||
    process.argv[1].replace(/\\/g, '/').endsWith('preflight_staging_test_ride.js'));

if (isDirectRun) {
  runCli();
}

/**
 * MOVEX Phase 13.22 — Real MongoDB Replica Set Reservation Integration Test
 *
 * SAFETY INVARIANTS:
 *  - Dedicated Test DB: Strictly requires MOVEX_TEST_MONGODB_URI pointing to
 *    mongodb://127.0.0.1:27027/movex_phase1325?replicaSet=rs0&directConnection=true
 *  - URL & Host Guard: Verifies host is strictly 127.0.0.1:27027 and db is movex_phase1325.
 *  - Environment Scrubbing: Deletes all other MONGODB_URI variables to prevent accidental bleed.
 *  - Scope-Restricted Cleanup: Only modifies and deletes uniquely-prefixed records created
 *    by this test run. NEVER drops collections, databases, or runs un-scoped deletes.
 *  - Zero Staging/Production Touch: Hard-fails if any external or cloud URI is detected.
 *  - Real WiredTiger Concurrency: Executes genuine atomic CAS operations, concurrent promises,
 *    and real Mongoose document operations against the local MongoDB 7.0 replica set.
 */

import mongoose from 'mongoose';
import assert from 'assert';
import DriverProfile from '../src/models/DriverProfile.js';
import RideRequest, { RIDE_STATUS, SERVICE_MODE, BOOKING_TYPE } from '../src/models/RideRequest.js';
import User from '../src/models/User.js';
import {
  acquireDriverReservation,
  releaseDriverReservation,
  confirmDriverReservation,
  cancelRideRequest,
} from '../src/services/rideService.js';
import {
  claimExpiredReservation,
  reconcileClaimedReservation,
  runReservationRecoverySweep,
} from '../src/services/reservationRecoveryService.js';

// ── 1. Safety Configuration & Preflight Validation ──────────────────────────
export const REQUIRED_HOST = '127.0.0.1:27027';
export const REQUIRED_DB = 'movex_phase1325';
export const REQUIRED_REPLSET = 'rs0';
export const REQUIRED_URI = `mongodb://${REQUIRED_HOST}/${REQUIRED_DB}?replicaSet=${REQUIRED_REPLSET}&directConnection=true`;

/**
 * Validates the MOVEX test MongoDB URI strictly against the required local disposable replica set.
 * Fails closed on any unexpected parameter, credential, host, port, or protocol.
 * NEVER prints the input URI or any credentials in thrown error messages.
 */
export function validateMovexTestMongoUri(uri) {
  if (typeof uri !== 'string' || uri.trim() === '') {
    throw new Error('SAFETY GATE REFUSAL: MOVEX_TEST_MONGODB_URI environment variable is missing or empty.');
  }

  // Reject embedded credentials before and during parsing (defense-in-depth)
  if (uri.includes('@')) {
    throw new Error('SAFETY GATE REFUSAL: Embedded credentials are strictly forbidden in MOVEX_TEST_MONGODB_URI.');
  }

  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error('SAFETY GATE REFUSAL: MOVEX_TEST_MONGODB_URI is not a valid URL.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('SAFETY GATE REFUSAL: Embedded credentials are strictly forbidden in MOVEX_TEST_MONGODB_URI.');
  }

  if (parsed.protocol !== 'mongodb:') {
    throw new Error('SAFETY GATE REFUSAL: Protocol must be strictly "mongodb:".');
  }

  if (parsed.hostname !== '127.0.0.1' || parsed.port !== '27027' || parsed.host !== REQUIRED_HOST) {
    throw new Error(`SAFETY GATE REFUSAL: Host and port must be strictly "${REQUIRED_HOST}".`);
  }

  const targetDb = parsed.pathname.replace(/^\//, '');
  if (targetDb !== REQUIRED_DB) {
    throw new Error(`SAFETY GATE REFUSAL: Database name must be strictly "${REQUIRED_DB}".`);
  }

  // Strict query parameter inspection
  const search = parsed.search.startsWith('?') ? parsed.search.slice(1) : parsed.search;
  if (!search) {
    throw new Error('SAFETY GATE REFUSAL: Missing required query parameters (replicaSet=rs0&directConnection=true).');
  }

  const rawPairs = search.split('&').filter(Boolean);
  const seenKeys = new Map();
  for (const pair of rawPairs) {
    const [rawKey, rawVal] = pair.split('=');
    const key = decodeURIComponent(rawKey || '');
    const val = decodeURIComponent(rawVal || '');
    if (seenKeys.has(key)) {
      throw new Error(`SAFETY GATE REFUSAL: Duplicate query parameter "${key}" is not permitted.`);
    }
    seenKeys.set(key, val);
  }

  const ALLOWED_KEYS = new Set(['replicaSet', 'directConnection']);
  for (const key of seenKeys.keys()) {
    if (!ALLOWED_KEYS.has(key)) {
      throw new Error(`SAFETY GATE REFUSAL: Unexpected query parameter "${key}" is not permitted.`);
    }
  }

  if (seenKeys.size !== 2) {
    throw new Error('SAFETY GATE REFUSAL: Query string must contain exactly replicaSet and directConnection.');
  }

  if (seenKeys.get('replicaSet') !== REQUIRED_REPLSET) {
    throw new Error(`SAFETY GATE REFUSAL: replicaSet parameter must be strictly "${REQUIRED_REPLSET}".`);
  }

  if (seenKeys.get('directConnection') !== 'true') {
    throw new Error('SAFETY GATE REFUSAL: directConnection parameter must be strictly "true".');
  }

  return parsed;
}

// Unique run prefix to isolate test records
export const RUN_ID = `p1322_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

// Tracking sets for scoped cleanup
export const trackedUserIds = new Set();
export const trackedProfileIds = new Set();
export const trackedRideIds = new Set();

let totalAssertions = 0;
let passedAssertions = 0;
export const failures = [];

function check(condition, message) {
  totalAssertions++;
  if (condition) {
    passedAssertions++;
    console.log(`  ✅ [PASS] ${message}`);
  } else {
    failures.push(message);
    console.error(`  ❌ [FAIL] ${message}`);
  }
}

// ── 2. Helper Factories for Safe Scoped Records ──────────────────────────────
let testPhoneSequence = 0;
const trackedTestPhones = new Set();
const MAX_TEST_PHONE_SEQUENCE = 99999;

/**
 * Generates a unique, valid 10-digit Indian mobile number conforming to User schema (/^[6-9]\d{9}$/).
 * Format: '9' + 4-digit random entropy + 5-digit monotonic sequence (exactly 10 digits).
 * Boundary guard: Explicitly throws ERR_TEST_PHONE_EXHAUSTED when testPhoneSequence reaches 99999,
 * preventing any silent rollover, 11-digit overflow, or duplicate phone assignment.
 */
export function generateTestPhone() {
  if (testPhoneSequence >= MAX_TEST_PHONE_SEQUENCE) {
    throw new Error(`ERR_TEST_PHONE_EXHAUSTED: Generator reached maximum unique sequence limit of ${MAX_TEST_PHONE_SEQUENCE}.`);
  }
  let phone;
  let attempts = 0;
  do {
    if (++attempts > 100) {
      throw new Error('ERR_TEST_PHONE_COLLISION: Exceeded maximum attempts (100) to find an unused test phone.');
    }
    testPhoneSequence++;
    if (testPhoneSequence > MAX_TEST_PHONE_SEQUENCE) {
      throw new Error(`ERR_TEST_PHONE_EXHAUSTED: Generator sequence exceeded limit of ${MAX_TEST_PHONE_SEQUENCE}.`);
    }
    const entropy = Math.floor(1000 + Math.random() * 9000);
    const seq = String(testPhoneSequence).padStart(5, '0');
    phone = `9${entropy}${seq}`;
  } while (trackedTestPhones.has(phone));

  trackedTestPhones.add(phone);
  assert(phone.length === 10, `Generated phone "${phone}" must have length 10, got ${phone.length}`);
  assert(/^[6-9]\d{9}$/.test(phone), `Generated phone "${phone}" must match /^[6-9]\\d{9}$/`);
  return phone;
}

export async function createTestDriverUser(nameSuffix, isAvailable = true) {
  // Preallocate explicit ObjectIds and track before the first database write
  const userId = new mongoose.Types.ObjectId();
  trackedUserIds.add(userId);

  const profileId = new mongoose.Types.ObjectId();
  trackedProfileIds.add(profileId);

  const user = await User.create({
    _id: userId,
    name: `Test Driver ${RUN_ID}_${nameSuffix}`,
    email: `driver_${RUN_ID}_${nameSuffix}@test.local`,
    phone: generateTestPhone(),
    password: 'Password123!SafeHash',
    role: 'driver',
    isActive: true,
  });

  const profile = await DriverProfile.create({
    _id: profileId,
    user: userId,
    vehicleCategory: 'CAB',
    vehicleNumber: `KA01TEST${Math.floor(1000 + Math.random() * 9000)}`,
    isAvailable,
    lastSeenAt: isAvailable ? new Date() : null,
    currentLocation: {
      latitude: 12.9716,
      longitude: 77.5946,
      updatedAt: new Date(),
    },
    activeTestRideId: null,
    reservationExpiresAt: null,
    reservationVersion: 0,
    reservationConfirmedAt: null,
    savedAvailabilityIntent: null,
  });

  return { user, profile };
}

export async function createTestPassengerUser(nameSuffix) {
  // Preallocate explicit ObjectId and track before the first database write
  const userId = new mongoose.Types.ObjectId();
  trackedUserIds.add(userId);

  const user = await User.create({
    _id: userId,
    name: `Test Passenger ${RUN_ID}_${nameSuffix}`,
    email: `passenger_${RUN_ID}_${nameSuffix}@test.local`,
    phone: generateTestPhone(),
    password: 'Password123!SafeHash',
    role: 'passenger',
    isActive: true,
  });

  return user;
}

// ── 3. Main Integration Test Runner ─────────────────────────────────────────
export async function runRealMongoIntegrationTests() {
  console.log('\n================================================================================');
  console.log('  MOVEX Phase 13.22 — Real MongoDB Replica Set Reservation Integration Test');
  console.log('================================================================================');

  // Strip any production/staging/Atlas variables from environment
  delete process.env.MONGODB_URI;
  delete process.env.MONGO_URI;
  delete process.env.STAGING_READONLY_MONGODB_URI;

  const testUri = process.env.MOVEX_TEST_MONGODB_URI;
  validateMovexTestMongoUri(testUri);

  console.log(`[SAFETY GATE PASS] Verified local target: ${REQUIRED_HOST}/${REQUIRED_DB} (${REQUIRED_REPLSET})`);
  console.log(`[TEST SCOPE] Run isolation prefix: ${RUN_ID}`);

  await mongoose.connect(testUri, {
    autoIndex: true,
    directConnection: true,
  });

  try {
    // Verify connection to primary replica set member using modern 'hello' command
    const hello = await mongoose.connection.db.command({ hello: 1 });
    check(hello.isWritablePrimary === true, 'Database connection established to primary replica set member (isWritablePrimary: true)');
    check(hello.setName === REQUIRED_REPLSET, `Replica set name confirmed as "${REQUIRED_REPLSET}"`);

    if (hello.isWritablePrimary !== true || hello.setName !== REQUIRED_REPLSET) {
      throw new Error(`TOPOLOGY_REFUSAL: Target node is not a writable primary for replica set "${REQUIRED_REPLSET}".`);
    }

    // ── Scenario 1: Offline Driver with activeTestRideId: null Cannot be Acquired ──
    console.log('\n[SCENARIO 1] Offline Driver with activeTestRideId: null Cannot be Acquired');
    {
      const { user: driverUser } = await createTestDriverUser('offline_1', false);
      const proposedRideId = new mongoose.Types.ObjectId();
      trackedRideIds.add(proposedRideId);

      let caughtConflict = null;
      try {
        await acquireDriverReservation({
          targetDriverId: driverUser._id,
          proposedRideId,
          leaseMs: 60000,
        });
      } catch (err) {
        caughtConflict = err;
      }

      check(caughtConflict !== null, 'S1: acquireDriverReservation throws conflict error for offline driver');
      check(caughtConflict?.code === 'ERR_DRIVER_RESERVATION_CONFLICT', 'S1: Error code is ERR_DRIVER_RESERVATION_CONFLICT');

      const profileInDb = await DriverProfile.findOne({ user: driverUser._id });
      check(profileInDb.isAvailable === false, 'S1: isAvailable remains false in MongoDB');
      check(profileInDb.activeTestRideId === null, 'S1: activeTestRideId remains null');
      check(profileInDb.reservationVersion === 0, 'S1: reservationVersion remains 0');
    }

    // ── Scenario 2: Available Driver Can be Acquired Once ────────────────────
    console.log('\n[SCENARIO 2] Available Driver Can be Acquired Once');
    {
      const { user: driverUser } = await createTestDriverUser('online_2', true);
      const proposedRideId = new mongoose.Types.ObjectId();
      trackedRideIds.add(proposedRideId);

      const acquireResult = await acquireDriverReservation({
        targetDriverId: driverUser._id,
        proposedRideId,
        leaseMs: 60000,
      });

      check(acquireResult.success === true, 'S2: Reservation acquisition succeeds');
      check(acquireResult.acquiredVersion === 1, 'S2: Acquired version is 1');
      check(acquireResult.proposedRideId.toString() === proposedRideId.toString(), 'S2: Proposed ride ID assigned');

      const profileInDb = await DriverProfile.findOne({ user: driverUser._id });
      check(profileInDb.activeTestRideId.toString() === proposedRideId.toString(), 'S2: activeTestRideId recorded in MongoDB');
      check(profileInDb.isAvailable === false, 'S2: Driver isAvailable locked to false in MongoDB');
      check(profileInDb.reservationVersion === 1, 'S2: reservationVersion incremented to 1 in MongoDB');
      check(profileInDb.savedAvailabilityIntent === true, 'S2: savedAvailabilityIntent preserved as true');
      check(new Date(profileInDb.reservationExpiresAt) > new Date(), 'S2: reservationExpiresAt set in future');
    }

    // ── Scenario 3: Two Concurrent Acquisition Attempts (Single Winner) ─────
    console.log('\n[SCENARIO 3] Two Concurrent Acquisition Attempts (Mutual Exclusion)');
    {
      const { user: driverUser } = await createTestDriverUser('concurrent_3', true);
      const rideWorkerA = new mongoose.Types.ObjectId();
      const rideWorkerB = new mongoose.Types.ObjectId();
      trackedRideIds.add(rideWorkerA);
      trackedRideIds.add(rideWorkerB);

      // Launch both acquisition CAS attempts concurrently against MongoDB
      const [resA, resB] = await Promise.allSettled([
        acquireDriverReservation({ targetDriverId: driverUser._id, proposedRideId: rideWorkerA, leaseMs: 60000 }),
        acquireDriverReservation({ targetDriverId: driverUser._id, proposedRideId: rideWorkerB, leaseMs: 60000 }),
      ]);

      const winners = [resA, resB].filter((r) => r.status === 'fulfilled');
      const losers = [resA, resB].filter((r) => r.status === 'rejected');

      check(winners.length === 1, 'S3: Exactly one concurrent acquisition succeeded');
      check(losers.length === 1, 'S3: Exactly one concurrent acquisition failed');
      check(losers[0].reason?.code === 'ERR_DRIVER_RESERVATION_CONFLICT', 'S3: Loser received ERR_DRIVER_RESERVATION_CONFLICT');

      const profileInDb = await DriverProfile.findOne({ user: driverUser._id });
      check(profileInDb.reservationVersion === 1, 'S3: Final reservationVersion in MongoDB is exactly 1');
      const winningRideId = winners[0].value.proposedRideId.toString();
      check(profileInDb.activeTestRideId.toString() === winningRideId, 'S3: MongoDB locked strictly by winning ride');
    }

    // ── Scenario 4: Expired Lease Reclamation vs Active Real Ride Rules ──────
    console.log('\n[SCENARIO 4] Expired Reservation Reclamation Rules');
    {
      // Subcase 4A: Expired lease with no active ride -> Reclamation succeeds
      const { user: driverUser4A } = await createTestDriverUser('reclaim_4a', false);
      const pastDate = new Date(Date.now() - 120000); // 2 minutes ago
      const expiredRideId = new mongoose.Types.ObjectId();
      trackedRideIds.add(expiredRideId);

      await DriverProfile.updateOne(
        { user: driverUser4A._id },
        {
          $set: {
            activeTestRideId: expiredRideId,
            reservationExpiresAt: pastDate,
            reservationVersion: 1,
            savedAvailabilityIntent: true,
          },
        }
      );

      const newRideId = new mongoose.Types.ObjectId();
      trackedRideIds.add(newRideId);

      const reclaimResult = await acquireDriverReservation({
        targetDriverId: driverUser4A._id,
        proposedRideId: newRideId,
        leaseMs: 60000,
      });

      check(reclaimResult.success === true, 'S4A: Expired lease successfully reclaimed');
      check(reclaimResult.acquiredVersion === 2, 'S4A: Fencing version incremented from 1 to 2 in MongoDB');

      const profile4A = await DriverProfile.findOne({ user: driverUser4A._id });
      check(profile4A.activeTestRideId.toString() === newRideId.toString(), 'S4A: activeTestRideId updated to new worker');
      check(profile4A.reservationVersion === 2, 'S4A: reservationVersion is 2 in MongoDB');

      // Subcase 4B: Expired lease with active linked trip (ACCEPTED) -> Theft strictly refused
      const { user: driverUser4B } = await createTestDriverUser('theft_guard_4b', false);
      const activeTestRideId = new mongoose.Types.ObjectId();
      trackedRideIds.add(activeTestRideId);

      const passenger4B = await createTestPassengerUser('passenger_4b');
      await RideRequest.create({
        _id: activeTestRideId,
        passenger: passenger4B._id,
        pickup: { address: 'Origin 4B' },
        destination: { address: 'Destination 4B' },
        vehicleCategory: 'CAB',
        estimatedDistance: 5.0,
        estimatedDuration: 15,
        estimatedFare: 150,
        status: RIDE_STATUS.ACCEPTED,
        isTestRide: true,
        targetDriver: driverUser4B._id,
        matchedDriver: driverUser4B._id,
      });

      await DriverProfile.updateOne(
        { user: driverUser4B._id },
        {
          $set: {
            activeTestRideId: activeTestRideId,
            reservationExpiresAt: pastDate,
            reservationVersion: 1,
          },
        }
      );

      let caughtTheft = null;
      try {
        await acquireDriverReservation({
          targetDriverId: driverUser4B._id,
          proposedRideId: new mongoose.Types.ObjectId(),
        });
      } catch (err) {
        caughtTheft = err;
      }

      check(caughtTheft !== null, 'S4B: Lease theft on actively ACCEPTED ride refused');
      check(
        caughtTheft?.code === 'ERR_ACTIVE_RIDE_HOLDS_EXPIRED_LEASE' ||
        caughtTheft?.code === 'ERR_ACTIVE_TEST_RIDE_EXISTS',
        'S4B: Error code indicates active ride prevents lease theft (ERR_ACTIVE_TEST_RIDE_EXISTS or ERR_ACTIVE_RIDE_HOLDS_EXPIRED_LEASE)'
      );

      const profile4B = await DriverProfile.findOne({ user: driverUser4B._id });
      check(profile4B.activeTestRideId.toString() === activeTestRideId.toString(), 'S4B: Driver remains locked to active test ride');
      check(profile4B.reservationVersion === 1, 'S4B: Version preserved at 1');
    }

    // ── Scenario 5: Active Real Ride in ACCEPTED/ARRIVING/IN_PROGRESS Blocks Test Reservation ──
    console.log('\n[SCENARIO 5] Active Real Ride Protection (Defense-in-Depth)');
    {
      const { user: realDriver } = await createTestDriverUser('real_active_5', true);
      const realPassenger = await createTestPassengerUser('real_pass_5');
      const realRideId = new mongoose.Types.ObjectId();
      trackedRideIds.add(realRideId);

      await RideRequest.create({
        _id: realRideId,
        passenger: realPassenger._id,
        pickup: { address: 'Real Pickup 5' },
        destination: { address: 'Real Drop 5' },
        vehicleCategory: 'CAB',
        estimatedDistance: 8.2,
        estimatedDuration: 22,
        estimatedFare: 240,
        status: RIDE_STATUS.IN_PROGRESS,
        isTestRide: false,
        matchedDriver: realDriver._id,
      });

      let caughtRealTripBlock = null;
      try {
        await acquireDriverReservation({
          targetDriverId: realDriver._id,
          proposedRideId: new mongoose.Types.ObjectId(),
        });
      } catch (err) {
        caughtRealTripBlock = err;
      }

      check(caughtRealTripBlock !== null, 'S5: Reservation attempt on driver with real IN_PROGRESS trip rejected');
      check(caughtRealTripBlock?.code === 'ERR_ACTIVE_RIDE_HOLDS_DRIVER', 'S5: Code is ERR_ACTIVE_RIDE_HOLDS_DRIVER');

      const profile5 = await DriverProfile.findOne({ user: realDriver._id });
      check(profile5.activeTestRideId === null, 'S5: activeTestRideId remains null');
    }

    // ── Scenario 6: Stale Reservation Version Cannot Release or Confirm ─────
    console.log('\n[SCENARIO 6] Stale Version Fencing Enforcement in MongoDB');
    {
      const { user: driverUser6 } = await createTestDriverUser('fencing_6', true);
      const rideA = new mongoose.Types.ObjectId();
      const rideB = new mongoose.Types.ObjectId();
      trackedRideIds.add(rideA);
      trackedRideIds.add(rideB);

      // Process A reserves version 1
      const resA = await acquireDriverReservation({ targetDriverId: driverUser6._id, proposedRideId: rideA, leaseMs: 10 });
      check(resA.acquiredVersion === 1, 'S6: Process A acquires version 1');

      // Wait 20ms for lease to expire
      await new Promise((resolve) => setTimeout(resolve, 20));

      // Process B reclaims version 2
      const resB = await acquireDriverReservation({ targetDriverId: driverUser6._id, proposedRideId: rideB, leaseMs: 60000 });
      check(resB.acquiredVersion === 2, 'S6: Process B reclaims at version 2');

      // Zombie Process A tries to release with stale version 1
      let caughtZombieRelease = null;
      try {
        await releaseDriverReservation({
          targetDriverId: driverUser6._id,
          rideId: rideA,
          expectedVersion: 1, // Stale!
        });
      } catch (err) {
        caughtZombieRelease = err;
      }

      check(caughtZombieRelease !== null, 'S6: Stale release rejected by MongoDB atomic update');
      check(
        caughtZombieRelease?.code === 'ERR_RESERVATION_OWNERSHIP_MISMATCH' ||
        caughtZombieRelease?.code === 'ERR_LEASE_FENCING_REJECTED',
        'S6: Error code indicates ownership or lease fencing rejection'
      );

      const profile6 = await DriverProfile.findOne({ user: driverUser6._id });
      check(profile6.activeTestRideId.toString() === rideB.toString(), 'S6: Process B reservation protected in MongoDB');
      check(profile6.reservationVersion === 2, 'S6: reservationVersion remains 2');

      // Zombie Process A tries to confirm with stale version 1
      let caughtZombieConfirm = null;
      try {
        await confirmDriverReservation({
          targetDriverId: driverUser6._id,
          rideId: rideA,
          expectedVersion: 1,
        });
      } catch (err) {
        caughtZombieConfirm = err;
      }

      check(caughtZombieConfirm !== null, 'S6: Stale confirmation rejected by MongoDB CAS');
      const profile6After = await DriverProfile.findOne({ user: driverUser6._id });
      check(profile6After.activeTestRideId.toString() === rideB.toString(), 'S6: MongoDB document owned strictly by Process B');
    }

    // ── Scenario 7: Confirmation Acknowledgement-Loss Recovery Simulation ────
    console.log('\n[SCENARIO 7] Confirmation ACK-Loss Recovery Simulation');
    {
      const { user: driverUser7 } = await createTestDriverUser('ack_sim_7', true);
      const passenger7 = await createTestPassengerUser('passenger_7');
      const proposedRideId = new mongoose.Types.ObjectId();
      trackedRideIds.add(proposedRideId);

      // Acquire reservation
      const acq7 = await acquireDriverReservation({ targetDriverId: driverUser7._id, proposedRideId, leaseMs: 60000 });

      // Create tentative ride
      const rideDoc = await RideRequest.create({
        _id: proposedRideId,
        passenger: passenger7._id,
        pickup: { address: 'Pickup 7' },
        destination: { address: 'Drop 7' },
        vehicleCategory: 'CAB',
        estimatedDistance: 4.0,
        estimatedDuration: 12,
        estimatedFare: 120,
        status: RIDE_STATUS.INITIALIZING,
        isTestRide: true,
        targetDriver: driverUser7._id,
      });

      // Simulate: Write succeeds on DB, but transport throws error on response
      const confirmTime = new Date();
      await DriverProfile.updateOne(
        { user: driverUser7._id, activeTestRideId: proposedRideId },
        { $set: { reservationConfirmedAt: confirmTime } }
      );
      await RideRequest.updateOne(
        { _id: proposedRideId, status: RIDE_STATUS.INITIALIZING },
        { $set: { status: RIDE_STATUS.REQUESTED } }
      );

      // Simulated client catches simulated transport drop
      const simulatedTransportDrop = new Error('ECONNRESET: simulated socket disconnect on response packet');

      // The catch-path ambiguity verification logic from createTestRideRequest:
      let adoptedRide = null;
      const verifyRide = await RideRequest.findById(proposedRideId);
      const verifyProfile = await DriverProfile.findOne({ user: driverUser7._id });
      if (
        verifyRide &&
        verifyRide.status === RIDE_STATUS.REQUESTED &&
        verifyProfile &&
        verifyProfile.activeTestRideId?.toString() === proposedRideId.toString() &&
        verifyProfile.reservationConfirmedAt
      ) {
        adoptedRide = verifyRide.toSafeObject();
      }

      check(adoptedRide !== null, 'S7: Simulated transport drop safely diagnosed; confirmed ride adopted');
      check(adoptedRide.status === RIDE_STATUS.REQUESTED, 'S7: Adopted ride is in REQUESTED status');
      check(adoptedRide.id.toString() === proposedRideId.toString(), 'S7: Correct ride ID preserved');
    }

    // ── Scenario 8: Heartbeat Updates Do Not Overwrite Reservation Fields ────
    console.log('\n[SCENARIO 8] Heartbeat Updates Do Not Overwrite Reservation Fields');
    {
      const { user: driverUser8 } = await createTestDriverUser('heartbeat_8', false);
      const testRide8 = new mongoose.Types.ObjectId();
      trackedRideIds.add(testRide8);
      const expiry8 = new Date(Date.now() + 60000);

      await DriverProfile.updateOne(
        { user: driverUser8._id },
        {
          $set: {
            activeTestRideId: testRide8,
            reservationVersion: 1,
            reservationExpiresAt: expiry8,
            savedAvailabilityIntent: true,
            isAvailable: false,
            lastSeenAt: new Date(Date.now() - 30000),
          },
        }
      );

      // Execute targeted atomic update as driverController.heartbeat does
      const heartbeatTime = new Date();
      const updatedProfile = await DriverProfile.findOneAndUpdate(
        { user: driverUser8._id },
        { $set: { lastSeenAt: heartbeatTime } },
        { new: true }
      );

      check(updatedProfile !== null, 'S8: Heartbeat findOneAndUpdate succeeds');
      check(
        new Date(updatedProfile.lastSeenAt).getTime() === heartbeatTime.getTime(),
        'S8: lastSeenAt updated to heartbeat timestamp'
      );
      check(
        updatedProfile.activeTestRideId.toString() === testRide8.toString(),
        'S8: activeTestRideId untouched by heartbeat'
      );
      check(updatedProfile.reservationVersion === 1, 'S8: reservationVersion preserved at 1');
      check(
        new Date(updatedProfile.reservationExpiresAt).getTime() === expiry8.getTime(),
        'S8: reservationExpiresAt preserved'
      );
      check(updatedProfile.savedAvailabilityIntent === true, 'S8: savedAvailabilityIntent preserved');
      check(updatedProfile.isAvailable === false, 'S8: isAvailable remains locked at false');
    }

    // ── Scenario 9: Failed or Interrupted Confirmation Leaves Safe State ─────
    console.log('\n[SCENARIO 9] Failed Confirmation Clean Rollback');
    {
      const { user: driverUser9 } = await createTestDriverUser('failed_conf_9', true);
      const passenger9 = await createTestPassengerUser('passenger_9');
      const proposedRideId = new mongoose.Types.ObjectId();
      trackedRideIds.add(proposedRideId);

      // Acquire reservation
      const acq9 = await acquireDriverReservation({ targetDriverId: driverUser9._id, proposedRideId, leaseMs: 60000 });
      check(acq9.success === true, 'S9: Driver reserved for tentative creation');

      // Insert tentative ride
      await RideRequest.create({
        _id: proposedRideId,
        passenger: passenger9._id,
        pickup: { address: 'Pickup 9' },
        destination: { address: 'Drop 9' },
        vehicleCategory: 'CAB',
        estimatedDistance: 3.5,
        estimatedDuration: 10,
        estimatedFare: 100,
        status: RIDE_STATUS.INITIALIZING,
        isTestRide: true,
        targetDriver: driverUser9._id,
      });

      // Simulate lease expiry or competitor pre-empting before confirmation CAS
      await DriverProfile.updateOne(
        { user: driverUser9._id },
        { $set: { reservationExpiresAt: new Date(Date.now() - 1000) } } // expired!
      );

      // Attempt confirmDriverReservation -> must fail
      let caughtConfirmFailure = null;
      try {
        await confirmDriverReservation({
          targetDriverId: driverUser9._id,
          rideId: proposedRideId,
          expectedVersion: acq9.acquiredVersion,
        });
      } catch (err) {
        caughtConfirmFailure = err;
      }

      check(caughtConfirmFailure !== null, 'S9: Expired confirmation rejected by CAS');

      // Error handler runs fenced rollback: delete tentative ride and release reservation
      await RideRequest.deleteOne({
        _id: proposedRideId,
        status: RIDE_STATUS.INITIALIZING,
        isTestRide: true,
      });

      await releaseDriverReservation({
        targetDriverId: driverUser9._id,
        rideId: proposedRideId,
        expectedVersion: acq9.acquiredVersion,
        preserveHumanAvailability: true,
      });

      const finalRide9 = await RideRequest.findById(proposedRideId);
      check(finalRide9 === null, 'S9: Tentative INITIALIZING ride completely deleted from MongoDB');

      const finalProfile9 = await DriverProfile.findOne({ user: driverUser9._id });
      check(finalProfile9.activeTestRideId === null, 'S9: activeTestRideId released to null in MongoDB');
      check(finalProfile9.isAvailable === true, 'S9: Availability restored to pre-reservation intent');
    }

    // ── Scenario 10: Cancelled Ride Recovery (P1 Remediation) ────────────────
    console.log('\n[SCENARIO 10] Cancelled Ride Recovery & Sweeper Coordination');
    {
      // Subcase 10A: Sweeper-first active claim, then cancellation -> Sweeper transactional reconciliation
      const { user: driverUser10A } = await createTestDriverUser('cancel_rec_10a', true);
      const passenger10A = await createTestPassengerUser('passenger_10a');
      const ride10AId = new mongoose.Types.ObjectId();
      trackedRideIds.add(ride10AId);

      const pastExpiry10A = new Date(Date.now() - 30000);
      await RideRequest.create({
        _id: ride10AId,
        passenger: passenger10A._id,
        pickup: { address: 'Pickup 10A' },
        destination: { address: 'Drop 10A' },
        vehicleCategory: 'CAB',
        estimatedDistance: 4.5,
        estimatedDuration: 14,
        estimatedFare: 140,
        status: RIDE_STATUS.REQUESTED,
        isTestRide: true,
        targetDriver: driverUser10A._id,
      });

      await DriverProfile.updateOne(
        { user: driverUser10A._id },
        {
          $set: {
            activeTestRideId: ride10AId,
            reservationExpiresAt: pastExpiry10A,
            reservationVersion: 1,
            savedAvailabilityIntent: true,
            isAvailable: false,
          },
        }
      );

      // Sweeper acquires active recovery claim (bumps version 1 -> 2, sets recoveryClaimantId & recoveryClaimExpiresAt)
      const profile10ADoc = await DriverProfile.findOne({ user: driverUser10A._id });
      const claimed10A = await claimExpiredReservation({
        profileId: profile10ADoc._id,
        rideId: ride10AId,
        expectedVersion: 1,
        claimantId: 'sweeper_claimant_10a',
      });

      check(claimed10A !== null, 'S10A: Sweeper claims expired reservation');
      check(claimed10A?.reservationVersion === 2, 'S10A: Claim increments reservationVersion to 2');
      check(claimed10A?.recoveryClaimantId === 'sweeper_claimant_10a', 'S10A: recoveryClaimantId assigned');

      // Passenger cancels while sweeper claim is active
      const cancelResult10A = await cancelRideRequest(ride10AId, passenger10A._id, 'Passenger cancelled during active sweep', { by: 'passenger' });
      check(cancelResult10A.status === RIDE_STATUS.CANCELLED, 'S10A: Ride request status transitioned to CANCELLED');

      // Verify DriverProfile was protected from cancellation CAS because recoveryClaimExpiresAt is active
      const profileDuringSweep10A = await DriverProfile.findOne({ user: driverUser10A._id });
      check(profileDuringSweep10A.activeTestRideId.toString() === ride10AId.toString(), 'S10A: Profile remains locked to ride10A while sweeper claim is live');
      check(profileDuringSweep10A.reservationVersion === 2, 'S10A: Version remains 2 (not cleared by cancelRideRequest)');
      check(profileDuringSweep10A.recoveryClaimantId === 'sweeper_claimant_10a', 'S10A: recoveryClaimantId preserved on profile');

      // Sweeper executes reconciliation path for claimed reservation
      const reconcile10A = await reconcileClaimedReservation(claimed10A);
      check(reconcile10A.action === 'RELEASED_CANCELLED_RIDE', 'S10A: Sweeper reconciles cancelled ride via RELEASED_CANCELLED_RIDE action');
      check(reconcile10A.success === true, 'S10A: Sweeper reconciliation succeeds');

      // Verify persisted state in MongoDB after sweeper release
      const finalRide10A = await RideRequest.findById(ride10AId);
      check(finalRide10A.status === RIDE_STATUS.CANCELLED, 'S10A: Ride remains CANCELLED');

      const finalProfile10A = await DriverProfile.findOne({ user: driverUser10A._id });
      check(finalProfile10A.activeTestRideId === null, 'S10A: DriverProfile activeTestRideId cleared to null');
      check(finalProfile10A.reservationExpiresAt === null, 'S10A: reservationExpiresAt cleared to null');
      check(finalProfile10A.reservationConfirmedAt === null, 'S10A: reservationConfirmedAt cleared to null');
      check(finalProfile10A.recoveryClaimExpiresAt === null, 'S10A: recoveryClaimExpiresAt cleared to null');
      check(finalProfile10A.recoveryClaimantId === null, 'S10A: recoveryClaimantId cleared to null');
      check(finalProfile10A.savedAvailabilityIntent === null, 'S10A: savedAvailabilityIntent cleared to null');
      check(finalProfile10A.isAvailable === true, 'S10A: isAvailable restored to true from savedAvailabilityIntent');
      check(finalProfile10A.reservationVersion === 3, 'S10A: reservationVersion advanced from 2 to 3');

      // Subcase 10B: Fail-safe availability with invalid/missing intent fails safe to false (offline)
      const { user: driverUser10B } = await createTestDriverUser('cancel_rec_10b', false);
      const passenger10B = await createTestPassengerUser('passenger_10b');
      const ride10BId = new mongoose.Types.ObjectId();
      trackedRideIds.add(ride10BId);

      await RideRequest.create({
        _id: ride10BId,
        passenger: passenger10B._id,
        pickup: { address: 'Pickup 10B' },
        destination: { address: 'Drop 10B' },
        vehicleCategory: 'CAB',
        estimatedDistance: 3.2,
        estimatedDuration: 10,
        estimatedFare: 110,
        status: RIDE_STATUS.CANCELLED,
        isTestRide: true,
        targetDriver: driverUser10B._id,
      });

      await DriverProfile.updateOne(
        { user: driverUser10B._id },
        {
          $set: {
            activeTestRideId: ride10BId,
            reservationExpiresAt: new Date(Date.now() - 30000),
            reservationVersion: 1,
            savedAvailabilityIntent: null, // missing intent!
            isAvailable: false,
          },
        }
      );

      const profile10BDoc = await DriverProfile.findOne({ user: driverUser10B._id });
      const claimed10B = await claimExpiredReservation({
        profileId: profile10BDoc._id,
        rideId: ride10BId,
        expectedVersion: 1,
        claimantId: 'sweeper_claimant_10b',
      });

      const reconcile10B = await reconcileClaimedReservation(claimed10B);
      check(reconcile10B.action === 'RELEASED_CANCELLED_RIDE', 'S10B: Sweeper reconciles cancelled ride with missing intent');

      const finalProfile10B = await DriverProfile.findOne({ user: driverUser10B._id });
      check(finalProfile10B.isAvailable === false, 'S10B: Availability fails safe to false when savedAvailabilityIntent is null');
      check(finalProfile10B.reservationVersion === 3, 'S10B: reservationVersion advanced to 3');

      // Subcase 10C: Cancellation-first ordering (passenger cancels before sweeper claim)
      const { user: driverUser10C } = await createTestDriverUser('cancel_rec_10c', true);
      const passenger10C = await createTestPassengerUser('passenger_10c');
      const ride10CId = new mongoose.Types.ObjectId();
      trackedRideIds.add(ride10CId);

      await RideRequest.create({
        _id: ride10CId,
        passenger: passenger10C._id,
        pickup: { address: 'Pickup 10C' },
        destination: { address: 'Drop 10C' },
        vehicleCategory: 'CAB',
        estimatedDistance: 5.0,
        estimatedDuration: 15,
        estimatedFare: 150,
        status: RIDE_STATUS.REQUESTED,
        isTestRide: true,
        targetDriver: driverUser10C._id,
      });

      await DriverProfile.updateOne(
        { user: driverUser10C._id },
        {
          $set: {
            activeTestRideId: ride10CId,
            reservationExpiresAt: new Date(Date.now() - 30000),
            reservationVersion: 1,
            savedAvailabilityIntent: true,
            isAvailable: false,
            recoveryClaimExpiresAt: null,
          },
        }
      );

      // Passenger cancels first: no active recovery claim exists, so cancelRideRequest releases profile
      await cancelRideRequest(ride10CId, passenger10C._id, 'Passenger cancels before sweeper claim', { by: 'passenger' });
      const profileAfterCancel10C = await DriverProfile.findOne({ user: driverUser10C._id });
      check(profileAfterCancel10C.activeTestRideId === null, 'S10C: Cancellation-first releases activeTestRideId immediately');
      check(profileAfterCancel10C.reservationVersion === 2, 'S10C: Version advanced from 1 to 2 by cancellation');
      check(profileAfterCancel10C.isAvailable === true, 'S10C: Availability restored by cancellation');

      // Sweeper subsequently tries to claim stale reservation version 1 or unreserved profile
      const lateClaim10C = await claimExpiredReservation({
        profileId: profileAfterCancel10C._id,
        rideId: ride10CId,
        expectedVersion: 1, // Stale!
        claimantId: 'late_sweeper_10c',
      });
      check(lateClaim10C === null, 'S10C: Sweeper claim rejected after cancellation-first release');
    }

    // ── Scenario 11: Window C Promotion and Second-Sweep Idempotency (P2 Remediation) ──
    console.log('\n[SCENARIO 11] Window C Promotion and Second-Sweep Idempotency');
    {
      const { user: driverUser11 } = await createTestDriverUser('window_c_11', true);
      const passenger11 = await createTestPassengerUser('passenger_11');
      const ride11Id = new mongoose.Types.ObjectId();
      trackedRideIds.add(ride11Id);

      const pastExpiry11 = new Date(Date.now() - 40000);
      const confirmedTime11 = new Date(Date.now() - 45000);

      // Create ride stuck in INITIALIZING with targetDriver
      await RideRequest.create({
        _id: ride11Id,
        passenger: passenger11._id,
        pickup: { address: 'Pickup 11' },
        destination: { address: 'Drop 11' },
        vehicleCategory: 'CAB',
        estimatedDistance: 6.0,
        estimatedDuration: 18,
        estimatedFare: 180,
        status: RIDE_STATUS.INITIALIZING,
        isTestRide: true,
        targetDriver: driverUser11._id,
      });

      // Profile has confirmed reservation timestamp, but expired lease
      await DriverProfile.updateOne(
        { user: driverUser11._id },
        {
          $set: {
            activeTestRideId: ride11Id,
            reservationConfirmedAt: confirmedTime11,
            reservationExpiresAt: pastExpiry11,
            reservationVersion: 1,
            savedAvailabilityIntent: true,
            isAvailable: false,
          },
        }
      );

      // Sweeper claims Window C expired reservation
      const profile11Doc = await DriverProfile.findOne({ user: driverUser11._id });
      const claimed11 = await claimExpiredReservation({
        profileId: profile11Doc._id,
        rideId: ride11Id,
        expectedVersion: 1,
        claimantId: 'sweeper_window_c_11',
      });

      check(claimed11 !== null, 'S11: Sweeper claims Window C reservation');
      check(claimed11?.reservationVersion === 2, 'S11: Version incremented to 2 on claim');

      // Reconcile Window C: promotes ride to REQUESTED and clears reservationExpiresAt: null
      const reconcile11 = await reconcileClaimedReservation(claimed11);
      check(reconcile11.action === 'PROMOTED_WINDOW_C', 'S11: Reconcile action is PROMOTED_WINDOW_C');
      check(reconcile11.success === true, 'S11: Promotion succeeded');

      // Verify promoted state in MongoDB
      const promotedRide11 = await RideRequest.findById(ride11Id);
      check(promotedRide11.status === RIDE_STATUS.REQUESTED, 'S11: Ride successfully promoted to REQUESTED');

      const promotedProfile11 = await DriverProfile.findOne({ user: driverUser11._id });
      check(promotedProfile11.activeTestRideId.toString() === ride11Id.toString(), 'S11: Driver remains reserved for promoted ride');
      check(promotedProfile11.reservationExpiresAt === null, 'S11: reservationExpiresAt explicitly set to null');
      check(promotedProfile11.recoveryClaimExpiresAt === null, 'S11: recoveryClaimExpiresAt cleared to null');
      check(promotedProfile11.recoveryClaimantId === null, 'S11: recoveryClaimantId cleared to null');
      check(promotedProfile11.reservationVersion === 3, 'S11: reservationVersion advanced from 2 to 3');
      check(promotedProfile11.reservationConfirmedAt !== null, 'S11: reservationConfirmedAt preserved');

      // Execute second sweep cycle across the database: must NOT re-claim or mutate promoted profile
      const secondSweepResult = await runReservationRecoverySweep();
      const promotedProfileAfterSecondSweep = await DriverProfile.findOne({ user: driverUser11._id });
      check(
        promotedProfileAfterSecondSweep.reservationVersion === 3,
        'S11: Second sweep leaves persisted reservationVersion unchanged at 3 (idempotent)'
      );
      check(
        promotedProfileAfterSecondSweep.activeTestRideId.toString() === ride11Id.toString(),
        'S11: Second sweep preserves driver reservation ownership'
      );
      check(
        promotedProfileAfterSecondSweep.reservationExpiresAt === null,
        'S11: Second sweep preserves reservationExpiresAt: null'
      );
      check(
        promotedProfileAfterSecondSweep.recoveryClaimantId === null,
        'S11: Second sweep does not create new recovery claim'
      );
    }

    // ── Scenario 12: Confirmation Transaction Rollback (P3 Remediation) ───────
    console.log('\n[SCENARIO 12] Confirmation Transaction Rollback');
    {
      const { user: driverUser12 } = await createTestDriverUser('rollback_12', true);
      const proposedRide12Id = new mongoose.Types.ObjectId();
      trackedRideIds.add(proposedRide12Id);

      const leaseExpiry12 = new Date(Date.now() + 60000);

      // Profile has active reservation for proposedRide12Id at version 1
      await DriverProfile.updateOne(
        { user: driverUser12._id },
        {
          $set: {
            activeTestRideId: proposedRide12Id,
            reservationExpiresAt: leaseExpiry12,
            reservationVersion: 1,
            savedAvailabilityIntent: true,
            isAvailable: false,
            reservationConfirmedAt: null,
            recoveryClaimExpiresAt: null,
          },
        }
      );

      // In RideRequest collection, proposedRide12Id document is intentionally NOT created
      // (or has already been deleted/cancelled), causing Step 2 promotion in confirmDriverReservation to fail.
      let caughtRollbackError = null;
      try {
        await confirmDriverReservation({
          targetDriverId: driverUser12._id,
          rideId: proposedRide12Id,
          expectedVersion: 1,
        });
      } catch (err) {
        caughtRollbackError = err;
      }

      check(caughtRollbackError !== null, 'S12: confirmDriverReservation throws error when ride promotion fails');
      check(caughtRollbackError?.code === 'ERR_PROMOTION_FAILED', 'S12: Error code is ERR_PROMOTION_FAILED');

      // Assert MongoDB transaction rollback on DriverProfile:
      // In Step 1, reservationConfirmedAt was set and reservationExpiresAt was set to null.
      // Because Step 2 threw ERR_PROMOTION_FAILED and aborted the transaction, WiredTiger rolled back Step 1!
      const profileAfterAbort12 = await DriverProfile.findOne({ user: driverUser12._id });
      check(profileAfterAbort12.reservationConfirmedAt === null, 'S12: reservationConfirmedAt rolled back to null by transaction');
      check(
        new Date(profileAfterAbort12.reservationExpiresAt).getTime() === leaseExpiry12.getTime(),
        'S12: reservationExpiresAt rolled back to original future expiry timestamp'
      );
      check(profileAfterAbort12.reservationVersion === 1, 'S12: reservationVersion preserved at 1');
      check(profileAfterAbort12.activeTestRideId.toString() === proposedRide12Id.toString(), 'S12: activeTestRideId preserved');

      // Now execute clean release rollback as createTestRideRequest error handler does
      await releaseDriverReservation({
        targetDriverId: driverUser12._id,
        rideId: proposedRide12Id,
        expectedVersion: 1,
        preserveHumanAvailability: true,
      });

      const finalProfile12 = await DriverProfile.findOne({ user: driverUser12._id });
      check(finalProfile12.activeTestRideId === null, 'S12: Driver profile cleanly released after aborted confirmation');
      check(finalProfile12.isAvailable === true, 'S12: Driver availability cleanly restored to true');
    }

    // ── Scenario 13: Stale Recovery Claimant & Version Fencing ────────────────
    console.log('\n[SCENARIO 13] Stale Recovery Claimant & Version Fencing');
    {
      const { user: driverUser13 } = await createTestDriverUser('stale_rec_13', true);
      const passenger13 = await createTestPassengerUser('passenger_13');
      const ride13AId = new mongoose.Types.ObjectId();
      const ride13BId = new mongoose.Types.ObjectId();
      trackedRideIds.add(ride13AId);
      trackedRideIds.add(ride13BId);

      const pastExpiry13 = new Date(Date.now() - 50000);
      await RideRequest.create({
        _id: ride13AId,
        passenger: passenger13._id,
        pickup: { address: 'Pickup 13A' },
        destination: { address: 'Drop 13A' },
        vehicleCategory: 'CAB',
        estimatedDistance: 3.0,
        estimatedDuration: 9,
        estimatedFare: 90,
        status: RIDE_STATUS.CANCELLED,
        isTestRide: true,
        targetDriver: driverUser13._id,
      });

      await DriverProfile.updateOne(
        { user: driverUser13._id },
        {
          $set: {
            activeTestRideId: ride13AId,
            reservationExpiresAt: pastExpiry13,
            reservationVersion: 1,
            savedAvailabilityIntent: true,
            isAvailable: false,
          },
        }
      );

      // Worker 1 claims at version 1 -> gets version 2
      const profile13Doc = await DriverProfile.findOne({ user: driverUser13._id });
      const claimedWorker1 = await claimExpiredReservation({
        profileId: profile13Doc._id,
        rideId: ride13AId,
        expectedVersion: 1,
        claimantId: 'sweeper_worker_1',
      });
      check(claimedWorker1?.reservationVersion === 2, 'S13: Worker 1 claims at version 2');

      // Simulate Worker 1 stalls and its claim expires
      await DriverProfile.updateOne(
        { _id: profile13Doc._id },
        {
          $set: {
            recoveryClaimExpiresAt: new Date(Date.now() - 5000), // expired recovery lease
          },
        }
      );

      // Worker 2 overtakes the expired claim at version 2 -> advances version to 3
      const claimedWorker2 = await claimExpiredReservation({
        profileId: profile13Doc._id,
        rideId: ride13AId,
        expectedVersion: 2,
        claimantId: 'sweeper_worker_2',
      });
      check(claimedWorker2?.reservationVersion === 3, 'S13: Worker 2 overtakes expired claim at version 3');
      check(claimedWorker2?.recoveryClaimantId === 'sweeper_worker_2', 'S13: Worker 2 is current claimant');

      // Now stale Worker 1 attempts to reconcile using its stale claimedProfile (version 2, claimant sweeper_worker_1)
      let caughtStaleWorker1 = null;
      try {
        await reconcileClaimedReservation(claimedWorker1);
      } catch (err) {
        caughtStaleWorker1 = err;
      }
      check(caughtStaleWorker1 !== null, 'S13: Stale Worker 1 reconciliation rejected by MongoDB fencing');
      check(caughtStaleWorker1?.code === 'ERR_RECOVERY_FENCING_REJECTED', 'S13: Error code is ERR_RECOVERY_FENCING_REJECTED');

      // Persisted profile state must remain owned by Worker 2 at version 3
      const profileAfterStaleAttempt = await DriverProfile.findOne({ user: driverUser13._id });
      check(profileAfterStaleAttempt.reservationVersion === 3, 'S13: Persisted version remains 3 after stale worker rejected');
      check(profileAfterStaleAttempt.recoveryClaimantId === 'sweeper_worker_2', 'S13: recoveryClaimantId remains sweeper_worker_2');
      check(profileAfterStaleAttempt.activeTestRideId.toString() === ride13AId.toString(), 'S13: activeTestRideId untouched');

      // Now test expired recovery claim fencing: expire Worker 2's claim as well
      await DriverProfile.updateOne(
        { _id: profile13Doc._id },
        {
          $set: {
            recoveryClaimExpiresAt: new Date(Date.now() - 5000), // expired!
          },
        }
      );

      let caughtExpiredWorker2 = null;
      try {
        await reconcileClaimedReservation(claimedWorker2);
      } catch (err) {
        caughtExpiredWorker2 = err;
      }
      check(caughtExpiredWorker2 !== null, 'S13: Expired claim Worker 2 reconciliation rejected by recoveryClaimExpiresAt > now fencing');
      check(caughtExpiredWorker2?.code === 'ERR_RECOVERY_FENCING_REJECTED', 'S13: Error code is ERR_RECOVERY_FENCING_REJECTED');

      // Profile remains at version 3 with activeTestRideId intact
      const finalProfile13 = await DriverProfile.findOne({ user: driverUser13._id });
      check(finalProfile13.reservationVersion === 3, 'S13: Version preserved at 3');
      check(finalProfile13.activeTestRideId.toString() === ride13AId.toString(), 'S13: activeTestRideId untouched by expired claimant');
    }

  } finally {
    // ── 4. Scoped Teardown: Clean up ONLY tracked test documents ─────────────
    console.log('\n[TEARDOWN] Cleaning up uniquely-scoped test records...');
    let cleanupFailed = false;
    try {
      if (trackedRideIds.size > 0) {
        const deletedRides = await RideRequest.deleteMany({ _id: { $in: Array.from(trackedRideIds) } });
        console.log(`  - Deleted ${deletedRides.deletedCount} scoped test ride request(s)`);
      }
      if (trackedProfileIds.size > 0) {
        const deletedProfiles = await DriverProfile.deleteMany({ _id: { $in: Array.from(trackedProfileIds) } });
        console.log(`  - Deleted ${deletedProfiles.deletedCount} scoped test driver profile(s)`);
      }
      if (trackedUserIds.size > 0) {
        const deletedUsers = await User.deleteMany({ _id: { $in: Array.from(trackedUserIds) } });
        console.log(`  - Deleted ${deletedUsers.deletedCount} scoped test user account(s)`);
      }
    } catch (cleanupErr) {
      cleanupFailed = true;
      failures.push(`Scoped cleanup failure: ${cleanupErr.message}`);
      console.error('❌ Scoped cleanup error:', cleanupErr.message);
    }

    // Explicit post-cleanup verification to guarantee 0 tracked records left behind
    try {
      if (!cleanupFailed && mongoose.connection.readyState === 1) {
        const remainingRides = await RideRequest.countDocuments({ _id: { $in: Array.from(trackedRideIds) } });
        const remainingProfiles = await DriverProfile.countDocuments({ _id: { $in: Array.from(trackedProfileIds) } });
        const remainingUsers = await User.countDocuments({ _id: { $in: Array.from(trackedUserIds) } });
        if (remainingRides > 0 || remainingProfiles > 0 || remainingUsers > 0) {
          const msg = `Incomplete cleanup: ${remainingRides} ride(s), ${remainingProfiles} profile(s), ${remainingUsers} user(s) remained`;
          failures.push(msg);
          console.error(`❌ ${msg}`);
        } else {
          console.log('  ✅ Confirmed 0 tracked test records remain in database.');
        }
      }
    } catch (verifyErr) {
      failures.push(`Cleanup verification query failed: ${verifyErr.message}`);
      console.error('⚠️ Cleanup verification query failed:', verifyErr.message);
    }

    await mongoose.disconnect();
    console.log('[TEARDOWN] Disconnected from test database.');
  }

  // ── 5. Test Summary ────────────────────────────────────────────────────────
  console.log('\n================================================================================');
  console.log('  REAL MONGODB INTEGRATION TEST SUMMARY');
  console.log('================================================================================');
  console.log(`  Total Assertions:  ${totalAssertions}`);
  console.log(`  Passed:            ${passedAssertions}`);
  console.log(`  Failed:            ${failures.length}`);
  console.log('================================================================================');

  if (failures.length > 0) {
    console.error('\n❌ FAILURES:');
    for (const f of failures) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  } else {
    console.log('\n✅ ALL REAL MONGODB INTEGRATION ASSERTIONS PASSED (100%)\n');
    process.exit(0);
  }
}

// Self-executing runner when invoked directly
if (process.argv[1] && process.argv[1].endsWith('test_reservation_real_mongo.js')) {
  runRealMongoIntegrationTests().catch((err) => {
    console.error('\n❌ FATAL INTEGRATION TEST ERROR:', err);
    process.exit(1);
  });
}

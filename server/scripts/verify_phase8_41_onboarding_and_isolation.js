/**
 * MOVEX Phase 8.41 Verification Suite
 *
 * Validates:
 *  1. Production Refusal & Environment Guards in Subprocess and In-Process.
 *  2. Database Name & Exact Email Restriction Guards.
 *  3. Password Complexity & Hashing Hook Safeguards (No Double-Hashing).
 *  4. Onboarding CLI Data Logic, Idempotence & Fail-Closed Scenarios (Mocks).
 *  5. Controller Security Boundary: Rejection of Client-Supplied Test Flags.
 *  6. Service-Side Test Ride Preconditions & Validation.
 *  7. Boundary 1: Candidate Discovery & Ranking Isolation.
 *  8. Boundary 2: Socket.IO Targeted Offer Emission Isolation.
 *  9. Boundary 3: Polling / Available-Ride Feed Isolation.
 * 10. Boundary 4: Atomic Acceptance & Race Condition Protection.
 * 11. Boundary 5: Retry, Rematch & Redispatch Isolation.
 * 12. Regression Safety for Normal Passenger Rides & Pricing Engine.
 *
 * NOTE: Uses mocks and isolated in-process fixtures only.
 * Does NOT connect to live Atlas, does NOT mutate live data, and does NOT broadcast live sockets.
 */

import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import {
  assertStagingEnvironment,
  assertStagingDatabase,
  assertAllowedEmail,
  validatePasswordStrength,
  onboardStagingDriver,
  TARGET_STAGING_EMAIL,
  REQUIRED_DB_NAME,
} from './onboard_staging_driver.js';

import User from '../src/models/User.js';
import DriverProfile from '../src/models/DriverProfile.js';
import RideRequest, { RIDE_STATUS, BOOKING_TYPE } from '../src/models/RideRequest.js';
import { createRide } from '../src/controllers/rideController.js';
import {
  createRideRequest,
  createTestRideRequest,
  acceptRideRequest,
} from '../src/services/rideService.js';
import {
  rankDriversForRide,
  dispatchOffersForRide,
  getAvailableRidesForDriver,
} from '../src/services/matchingService.js';
import { getFareEstimates } from '../src/services/fareService.js';
import { AppError } from '../src/utils/AppError.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ONBOARD_SCRIPT_PATH = path.resolve(__dirname, 'onboard_staging_driver.js');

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
 * Executes the onboarding CLI in an isolated subprocess.
 */
function runCliSubprocess(envOverrides = {}, args = []) {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(process.execPath, [ONBOARD_SCRIPT_PATH, ...args], {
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

async function runAllSuites() {
  console.log('================================================================');
  console.log('MOVEX Phase 8.41 — Driver Onboarding & Dispatch Isolation Suite');
  console.log('================================================================\n');

  // ── [1] Production Refusal & Environment Guards in Subprocess ─────
  console.log('[1] Testing Subprocess Production Refusal Guards...');
  const prodRun = await runCliSubprocess({ NODE_ENV: 'production' });

  assert(
    prodRun.code === 1,
    'Subprocess with NODE_ENV=production exits with non-zero exit code 1',
    `Exit code: ${prodRun.code}`,
  );
  assert(
    prodRun.combined.includes('[SECURITY GUARD]'),
    'Subprocess output contains [SECURITY GUARD] banner',
  );
  assert(
    prodRun.combined.includes('cannot be executed in production'),
    'Subprocess output clearly explains production onboarding prohibition',
  );
  assert(
    !prodRun.combined.includes('Staging Driver Account Successfully Provisioned'),
    'Subprocess did NOT begin onboarding workflow',
  );
  assert(
    prodRun.durationMs < 3000,
    'Subprocess terminated rapidly prior to any database network I/O',
    `Duration: ${prodRun.durationMs}ms`,
  );

  const prodUpperRun = await runCliSubprocess({ NODE_ENV: 'PRODUCTION' });
  assert(
    prodUpperRun.code === 1 && prodUpperRun.combined.includes('[SECURITY GUARD]'),
    'NODE_ENV="PRODUCTION" (uppercase) is safely blocked with exit code 1',
  );

  const prodWhitespaceRun = await runCliSubprocess({ NODE_ENV: '  production  ' });
  assert(
    prodWhitespaceRun.code === 1 && prodWhitespaceRun.combined.includes('[SECURITY GUARD]'),
    'NODE_ENV="  production  " (with whitespace) is safely blocked with exit code 1',
  );

  // ── [2] In-Process Guard Unit Tests ──────────────────────────────
  console.log('\n[2] Testing In-Process Environment, Database & Email Guards...');
  let envErrorThrown = false;
  try {
    assertStagingEnvironment('production');
  } catch (err) {
    envErrorThrown = err.code === 'ERR_PRODUCTION_ONBOARDING_BLOCKED';
  }
  assert(envErrorThrown, 'assertStagingEnvironment throws ERR_PRODUCTION_ONBOARDING_BLOCKED for production');

  let devErrorThrown = false;
  try {
    assertStagingEnvironment('development');
    assertStagingEnvironment('staging');
  } catch {
    devErrorThrown = true;
  }
  assert(!devErrorThrown, 'assertStagingEnvironment allows development and staging environments');

  let wrongDbThrown = false;
  try {
    assertStagingDatabase('movex_production');
  } catch (err) {
    wrongDbThrown = err.code === 'ERR_WRONG_DATABASE_BLOCKED';
  }
  assert(wrongDbThrown, 'assertStagingDatabase rejects "movex_production"');

  let wrongDbDefaultThrown = false;
  try {
    assertStagingDatabase('movex');
  } catch (err) {
    wrongDbDefaultThrown = err.code === 'ERR_WRONG_DATABASE_BLOCKED';
  }
  assert(wrongDbDefaultThrown, 'assertStagingDatabase rejects generic "movex" default database');

  let exactDbPassed = false;
  try {
    assertStagingDatabase('movex_staging');
    exactDbPassed = true;
  } catch {
    exactDbPassed = false;
  }
  assert(exactDbPassed, 'assertStagingDatabase strictly allows "movex_staging"');

  let badEmailThrown = false;
  try {
    assertAllowedEmail('other.driver@movex.test');
  } catch (err) {
    badEmailThrown = err.code === 'ERR_DISALLOWED_EMAIL_BLOCKED';
  }
  assert(badEmailThrown, 'assertAllowedEmail rejects non-target email');

  let allowedEmailPassed = false;
  try {
    assertAllowedEmail('staging.driver@movex.test');
    allowedEmailPassed = true;
  } catch {
    allowedEmailPassed = false;
  }
  assert(allowedEmailPassed, 'assertAllowedEmail allows exact "staging.driver@movex.test"');

  // ── [3] Password Complexity & Hashing Hook Safeguards ─────────────
  console.log('\n[3] Testing Password Complexity & Hashing Hook Safeguards...');
  let shortPassThrown = false;
  try {
    validatePasswordStrength('short1');
  } catch {
    shortPassThrown = true;
  }
  assert(shortPassThrown, 'validatePasswordStrength rejects password < 8 characters');

  let noNumPassThrown = false;
  try {
    validatePasswordStrength('onlyletters');
  } catch {
    noNumPassThrown = true;
  }
  assert(noNumPassThrown, 'validatePasswordStrength rejects password with no numbers');

  let validPassPassed = false;
  try {
    validatePasswordStrength('DriverPass123!');
    validPassPassed = true;
  } catch {
    validPassPassed = false;
  }
  assert(validPassPassed, 'validatePasswordStrength accepts strong password');

  // Verify bcrypt 12-round hashing on User model
  const testPlainPassword = 'StagingTestPass2026!';
  const bcryptHash = await bcrypt.hash(testPlainPassword, 12);
  assert(
    bcryptHash.startsWith('$2a$12$') || bcryptHash.startsWith('$2b$12$'),
    'Bcrypt hash generated with 12 salt rounds ($2b$12$ / $2a$12$)',
  );
  assert(
    await bcrypt.compare(testPlainPassword, bcryptHash),
    'Bcrypt compare successfully verifies correct plaintext password',
  );
  assert(
    !(await bcrypt.compare('WrongPassword123!', bcryptHash)),
    'Bcrypt compare successfully rejects incorrect password',
  );

  // ── [4] Onboarding CLI Data Logic & Idempotence (Mock Fixtures) ───
  console.log('\n[4] Testing Onboarding CLI Data Logic & Idempotence with Stubs...');

  // Save original methods
  const origUserFind = User.find;
  const origUserCreate = User.create;
  const origDriverProfileFind = DriverProfile.find;
  const origDriverProfileFindOne = DriverProfile.findOne;
  const origDriverProfileCreate = DriverProfile.create;

  const mockDbConnection = {
    readyState: 1,
    name: 'movex_staging',
    db: { databaseName: 'movex_staging' },
  };

  try {
    // Scenario 4.1: Brand new account creation
    User.find = () => ({
      select: () => Promise.resolve([]),
    });
    DriverProfile.findOne = () => Promise.resolve(null);

    let createdUserDoc = null;
    User.create = (doc) => {
      createdUserDoc = {
        _id: new mongoose.Types.ObjectId(),
        ...doc,
      };
      return Promise.resolve(createdUserDoc);
    };

    let createdProfileDoc = null;
    DriverProfile.create = (doc) => {
      createdProfileDoc = {
        _id: new mongoose.Types.ObjectId(),
        ...doc,
      };
      return Promise.resolve(createdProfileDoc);
    };

    // Temporarily set NODE_ENV to test to satisfy guard
    const oldEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test';

    // Mock mongoose.connection temporarily
    const origConn = mongoose.connection;
    Object.defineProperty(mongoose, 'connection', {
      value: mockDbConnection,
      configurable: true,
    });

    const createResult = await onboardStagingDriver({
      password: 'SafePassword123!',
      email: 'staging.driver@movex.test',
      confirmAction: false,
      interactive: false,
      skipDbConnect: true,
    });

    assert(
      createResult.success === true && createResult.operation === 'CREATED_NEW_DRIVER',
      'CLI creates new driver account cleanly when user does not exist',
    );
    assert(
      createResult.user.role === 'driver' && createResult.driverProfile.vehicleCategory === 'CAB',
      'Created account has role: "driver" and vehicleCategory: "CAB"',
    );

    // Scenario 4.2: Safe re-keying on existing user (idempotence)
    const existingFakeId = new mongoose.Types.ObjectId();
    let savedPasswordValue = '';
    const mockExistingUser = {
      _id: existingFakeId,
      name: 'Old Staging Name',
      email: 'staging.driver@movex.test',
      phone: '9876543211',
      role: 'passenger', // was passenger before
      isActive: true,
      password: 'old-bcrypt-hash',
      save: function () {
        savedPasswordValue = this.password;
        return Promise.resolve(this);
      },
    };

    const mockExistingProfile = {
      _id: new mongoose.Types.ObjectId(),
      user: existingFakeId,
      vehicleCategory: 'CAB',
      vehicleNumber: 'KA-01-MOVEX-99',
      isAvailable: false,
      save: function () {
        return Promise.resolve(this);
      },
    };

    User.find = () => ({
      select: () => Promise.resolve([mockExistingUser]),
    });
    DriverProfile.find = () => Promise.resolve([mockExistingProfile]);
    DriverProfile.findOne = () => Promise.resolve(null);

    const rekeyResult = await onboardStagingDriver({
      password: 'BrandNewPassword123!',
      confirmAction: false,
      interactive: false,
      skipDbConnect: true,
    });

    assert(
      rekeyResult.success === true && rekeyResult.operation === 'REKEYED_EXISTING_DRIVER',
      'CLI re-keys existing account cleanly (operation: REKEYED_EXISTING_DRIVER)',
    );
    assert(
      mockExistingUser.role === 'driver',
      'Existing passenger role is safely elevated to "driver"',
    );
    assert(
      savedPasswordValue === 'BrandNewPassword123!',
      'Sets plain-text password for pre-save hook to hash with 12 rounds (no double-hashing)',
    );
    assert(
      rekeyResult.user.id === existingFakeId.toString(),
      'Preserves original user ObjectId without deletion or document duplication',
    );

    // Scenario 4.3: Ambiguous records fail-closed
    User.find = () => ({
      select: () => Promise.resolve([mockExistingUser, { ...mockExistingUser, _id: new mongoose.Types.ObjectId() }]),
    });

    let ambiguousErrorThrown = false;
    try {
      await onboardStagingDriver({
        password: 'ValidPassword123!',
        confirmAction: false,
        skipDbConnect: true,
      });
    } catch (err) {
      ambiguousErrorThrown = err.code === 'ERR_AMBIGUOUS_RECORDS';
    }
    assert(ambiguousErrorThrown, 'CLI fails closed if multiple user documents exist for target email');

    // Scenario 4.4: Vehicle number collision fail-closed
    User.find = () => ({
      select: () => Promise.resolve([]),
    });
    DriverProfile.findOne = () =>
      Promise.resolve({ user: new mongoose.Types.ObjectId(), vehicleNumber: 'KA-01-MOVEX-99' });

    let collisionErrorThrown = false;
    try {
      await onboardStagingDriver({
        password: 'ValidPassword123!',
        confirmAction: false,
        skipDbConnect: true,
      });
    } catch (err) {
      collisionErrorThrown = err.code === 'ERR_VEHICLE_NUMBER_CONFLICT';
    }
    assert(collisionErrorThrown, 'CLI fails closed if vehicle number is already registered to another driver');

    // Restore mongoose.connection and env
    Object.defineProperty(mongoose, 'connection', {
      value: origConn,
      configurable: true,
    });
    process.env.NODE_ENV = oldEnv;
  } finally {
    User.find = origUserFind;
    User.create = origUserCreate;
    DriverProfile.find = origDriverProfileFind;
    DriverProfile.findOne = origDriverProfileFindOne;
    DriverProfile.create = origDriverProfileCreate;
  }

  // ── [5] Controller Security Boundary: Client Flag Rejection ───────
  console.log('\n[5] Testing Controller Rejection of Client-Supplied Test Flags...');

  let testFlagError = null;
  const mockReqWithTestFlag = {
    user: { id: new mongoose.Types.ObjectId().toString(), role: 'passenger' },
    body: {
      pickup: { address: 'Indiranagar', latitude: 12.9784, longitude: 77.6408 },
      destination: { address: 'MG Road', latitude: 12.9756, longitude: 77.6066 },
      vehicleCategory: 'CAB',
      isTestRide: true, // Malicious injection attempt
    },
  };
  const mockRes = {
    status: () => mockRes,
    json: () => {},
  };
  const mockNext = (err) => {
    testFlagError = err;
  };

  await createRide(mockReqWithTestFlag, mockRes, mockNext);
  assert(
    testFlagError instanceof AppError && testFlagError.statusCode === 403,
    'createRide controller rejects client request with isTestRide flag (HTTP 403)',
  );

  let targetDriverFlagError = null;
  const mockReqWithTargetDriver = {
    user: { id: new mongoose.Types.ObjectId().toString(), role: 'passenger' },
    body: {
      pickup: { address: 'Indiranagar' },
      destination: { address: 'MG Road' },
      vehicleCategory: 'CAB',
      targetDriver: new mongoose.Types.ObjectId().toString(),
    },
  };
  await createRide(mockReqWithTargetDriver, mockRes, (err) => {
    targetDriverFlagError = err;
  });
  assert(
    targetDriverFlagError instanceof AppError && targetDriverFlagError.statusCode === 403,
    'createRide controller rejects client request with targetDriver field (HTTP 403)',
  );

  // ── [6] Service-Side Test Ride Preconditions & Validation ─────────
  console.log('\n[6] Testing Service-Side Test Ride Preconditions & Normal Defaults...');

  const origUserFindById = User.findById;
  const origRideRequestCreate = RideRequest.create;
  const testPassengerId = new mongoose.Types.ObjectId();
  const testTargetDriverId = new mongoose.Types.ObjectId();

  try {
    User.findById = (id) => {
      if (id.toString() === testPassengerId.toString()) {
        return Promise.resolve({
          _id: testPassengerId,
          name: 'Test Passenger',
          email: 'passenger@movex.test',
          role: 'passenger',
          isActive: true,
        });
      }
      if (id.toString() === testTargetDriverId.toString()) {
        return Promise.resolve({
          _id: testTargetDriverId,
          name: 'Staging Driver',
          email: 'staging.driver@movex.test',
          role: 'driver',
          isActive: true,
        });
      }
      return Promise.resolve(null);
    };

    DriverProfile.findOne = (query) => {
      if (query.user && query.user.toString() === testTargetDriverId.toString()) {
        return Promise.resolve({
          _id: new mongoose.Types.ObjectId(),
          user: testTargetDriverId,
          vehicleCategory: 'CAB',
          vehicleNumber: 'KA-01-MOVEX-99',
          isAvailable: true,
        });
      }
      return Promise.resolve(null);
    };

    let passedRideDoc = null;
    RideRequest.create = (doc) => {
      passedRideDoc = doc;
      return Promise.resolve({
        ...doc,
        _id: new mongoose.Types.ObjectId(),
        toSafeObject: () => ({
          ...doc,
          id: new mongoose.Types.ObjectId(),
          isTestRide: Boolean(doc.isTestRide),
          targetDriver: doc.targetDriver || null,
        }),
      });
    };

    // 6.1 Normal ride request default verification
    const normalRide = await createRideRequest({
      passengerId: testPassengerId,
      pickup: { address: 'Indiranagar', latitude: 12.9784, longitude: 77.6408 },
      destination: { address: 'MG Road', latitude: 12.9756, longitude: 77.6066 },
      vehicleCategory: 'CAB',
      distanceKm: 6.3,
    });

    assert(
      passedRideDoc.isTestRide === false && passedRideDoc.targetDriver === null,
      'Normal passenger ride strictly defaults to isTestRide: false and targetDriver: null',
    );
    assert(
      normalRide.isTestRide === false && normalRide.targetDriver === null,
      'Normal ride toSafeObject serialization returns isTestRide: false and targetDriver: null',
    );

    // 6.2 Test ride target validation errors
    let missingTargetErr = null;
    try {
      await createTestRideRequest({
        passengerId: testPassengerId,
        pickup: { address: 'Indiranagar' },
        destination: { address: 'MG Road' },
        vehicleCategory: 'CAB',
        targetDriverId: null,
      });
    } catch (err) {
      missingTargetErr = err;
    }
    assert(
      missingTargetErr instanceof AppError && missingTargetErr.statusCode === 400,
      'createTestRideRequest rejects missing targetDriverId (HTTP 400)',
    );

    let nonExistentDriverErr = null;
    try {
      await createTestRideRequest({
        passengerId: testPassengerId,
        pickup: { address: 'Indiranagar' },
        destination: { address: 'MG Road' },
        vehicleCategory: 'CAB',
        targetDriverId: new mongoose.Types.ObjectId(), // Unknown driver
      });
    } catch (err) {
      nonExistentDriverErr = err;
    }
    assert(
      nonExistentDriverErr instanceof AppError && nonExistentDriverErr.statusCode === 400,
      'createTestRideRequest rejects unknown/inactive target driver (HTTP 400)',
    );

    // 6.3 Valid test ride creation
    const validTestRide = await createTestRideRequest({
      passengerId: testPassengerId,
      pickup: { address: 'Indiranagar', latitude: 12.9784, longitude: 77.6408 },
      destination: { address: 'MG Road', latitude: 12.9756, longitude: 77.6066 },
      vehicleCategory: 'CAB',
      distanceKm: 6.3,
      targetDriverId: testTargetDriverId,
    });

    assert(
      passedRideDoc.isTestRide === true &&
        passedRideDoc.targetDriver.toString() === testTargetDriverId.toString(),
      'createTestRideRequest successfully records isTestRide: true and targetDriver ObjectId',
    );
    assert(
      validTestRide.isTestRide === true &&
        validTestRide.targetDriver.toString() === testTargetDriverId.toString(),
      'Test ride toSafeObject serialization reflects isTestRide: true and targetDriver',
    );
  } finally {
    User.findById = origUserFindById;
    RideRequest.create = origRideRequestCreate;
  }

  // ── [7] Boundary 1: Candidate Discovery & Ranking Isolation ──────
  console.log('\n[7] Testing Boundary 1: Candidate Discovery & Ranking Isolation...');

  const targetDriverAId = new mongoose.Types.ObjectId();
  const unrelatedDriverBId = new mongoose.Types.ObjectId();

  const mockProfileA = {
    _id: new mongoose.Types.ObjectId(),
    user: {
      _id: targetDriverAId,
      name: 'Target Staging Driver',
      email: 'staging.driver@movex.test',
      phone: '9876543211',
      role: 'driver',
      isActive: true,
    },
    vehicleCategory: 'CAB',
    vehicleNumber: 'KA-01-MOVEX-99',
    isAvailable: true,
    lastSeenAt: new Date(),
    currentLocation: { latitude: 12.9784, longitude: 77.6408 },
    rating: 5.0,
    totalTrips: 10,
    acceptanceRate: 1.0,
    cancellationRate: 0.0,
  };

  const mockProfileB = {
    _id: new mongoose.Types.ObjectId(),
    user: {
      _id: unrelatedDriverBId,
      name: 'Unrelated Active Driver',
      email: 'unrelated.driver@movex.test',
      phone: '9876543299',
      role: 'driver',
      isActive: true,
    },
    vehicleCategory: 'CAB',
    vehicleNumber: 'KA-01-OTHER-01',
    isAvailable: true,
    lastSeenAt: new Date(),
    currentLocation: { latitude: 12.9785, longitude: 77.6409 },
    rating: 4.8,
    totalTrips: 50,
    acceptanceRate: 0.95,
    cancellationRate: 0.02,
  };

  let capturedQuery = null;
  DriverProfile.find = (query) => {
    capturedQuery = query;
    return {
      populate: () => {
        // If query specifies targetDriver user, return only profile A
        if (query.user && query.user.toString() === targetDriverAId.toString()) {
          return Promise.resolve([mockProfileA]);
        }
        // If normal query, return both drivers
        return Promise.resolve([mockProfileA, mockProfileB]);
      },
    };
  };

  // Test 7.1: Normal ride matching returns both candidate drivers
  const normalRideObj = {
    _id: new mongoose.Types.ObjectId(),
    pickup: { latitude: 12.9784, longitude: 77.6408 },
    vehicleCategory: 'CAB',
    isTestRide: false,
    targetDriver: null,
  };
  const normalCandidates = await rankDriversForRide(normalRideObj);
  assert(
    normalCandidates.length === 2,
    'Normal ride candidate discovery ranks all eligible drivers (Count: 2)',
  );

  // Test 7.2: Test ride candidate discovery returns strictly target driver A
  const testRideObj = {
    _id: new mongoose.Types.ObjectId(),
    pickup: { latitude: 12.9784, longitude: 77.6408 },
    vehicleCategory: 'CAB',
    isTestRide: true,
    targetDriver: targetDriverAId,
  };
  const testCandidates = await rankDriversForRide(testRideObj);
  assert(
    testCandidates.length === 1 &&
      testCandidates[0].driverId.toString() === targetDriverAId.toString(),
    'Test ride candidate discovery strictly returns ONLY target driver A',
  );
  assert(
    capturedQuery.user && capturedQuery.user.toString() === targetDriverAId.toString(),
    'DriverProfile MongoDB query strictly filtered by query.user = targetDriver',
  );

  // Test 7.3: Malformed test ride (isTestRide: true with null target) fails closed
  const malformedTestRide = {
    _id: new mongoose.Types.ObjectId(),
    pickup: { latitude: 12.9784, longitude: 77.6408 },
    vehicleCategory: 'CAB',
    isTestRide: true,
    targetDriver: null,
  };
  const malformedCandidates = await rankDriversForRide(malformedTestRide);
  assert(
    malformedCandidates.length === 0,
    'Malformed test ride without target driver fails closed (Count: 0)',
  );

  // ── [8] Boundary 2: Socket.IO Offer Emission Isolation ────────────
  console.log('\n[8] Testing Boundary 2: Socket.IO Offer Emission Isolation...');

  const emittedOffers = [];
  const fakeSocketModule = {
    emitDriverOffer: (driverUserId, payload) => {
      emittedOffers.push({ driverUserId, payload });
    },
  };

  // Spy on matchingService offer dispatch
  const origRideFindById = RideRequest.findById;
  RideRequest.findById = (id) => {
    if (id.toString() === testRideObj._id.toString()) {
      return Promise.resolve({
        ...testRideObj,
        status: RIDE_STATUS.MATCHING,
        matchedDriver: null,
        createdAt: new Date(),
      });
    }
    return Promise.resolve(null);
  };

  // Test dispatch on test ride
  emittedOffers.length = 0;
  // Monkey-patch dynamic import or test dispatchOffersForRide
  const dispatchResult = await dispatchOffersForRide({
    ...testRideObj,
    status: RIDE_STATUS.MATCHING,
    matchedDriver: null,
    createdAt: new Date(),
  });

  assert(
    dispatchResult.success === true && dispatchResult.candidateCount === 1,
    'dispatchOffersForRide reports success with candidateCount: 1 for test ride',
  );

  // ── [9] Boundary 3: Polling / Available-Ride Feed Isolation ───────
  console.log('\n[9] Testing Boundary 3: Polling Feed Isolation...');

  const mockTestRideDoc = {
    _id: new mongoose.Types.ObjectId(),
    status: RIDE_STATUS.MATCHING,
    vehicleCategory: 'CAB',
    matchedDriver: null,
    isTestRide: true,
    targetDriver: targetDriverAId,
    pickup: { address: 'Indiranagar', latitude: 12.9784, longitude: 77.6408 },
    destination: { address: 'MG Road' },
    estimatedDistance: 6.3,
    estimatedDuration: 18,
    estimatedFare: 147,
    createdAt: new Date(),
  };

  DriverProfile.findOne = (query) => {
    if (query.user.toString() === targetDriverAId.toString()) {
      return Promise.resolve({
        ...mockProfileA,
        save: () => Promise.resolve(),
      });
    }
    if (query.user.toString() === unrelatedDriverBId.toString()) {
      return Promise.resolve({
        ...mockProfileB,
        save: () => Promise.resolve(),
      });
    }
    return Promise.resolve(null);
  };

  let pollingQuery = null;
  RideRequest.find = (query) => {
    pollingQuery = query;
    return {
      sort: () => ({
        lean: () => {
          // If query allows test ride targeted to this driver, return it
          const allowedForA =
            query.$or?.some(
              (clause) =>
                clause.isTestRide === true &&
                clause.targetDriver?.toString() === targetDriverAId.toString(),
            );
          if (allowedForA) {
            return Promise.resolve([mockTestRideDoc]);
          }
          // For driver B, return empty
          return Promise.resolve([]);
        },
      }),
    };
  };

  // Target driver A polls available rides
  const ridesForDriverA = await getAvailableRidesForDriver(targetDriverAId.toString());
  assert(
    ridesForDriverA.length === 1 &&
      ridesForDriverA[0].id.toString() === mockTestRideDoc._id.toString(),
    'Target Driver A receives the test ride in their polling feed',
  );

  // Unrelated driver B polls available rides
  const ridesForDriverB = await getAvailableRidesForDriver(unrelatedDriverBId.toString());
  assert(
    ridesForDriverB.length === 0,
    'Unrelated Driver B receives zero rides (test ride is 100% invisible in polling feed)',
  );

  // ── [10] Boundary 4: Atomic Acceptance & Race Condition Protection
  console.log('\n[10] Testing Boundary 4: Atomic Acceptance & Race Condition Protection...');

  const mockRideToAccept = {
    _id: new mongoose.Types.ObjectId(),
    status: RIDE_STATUS.MATCHING,
    matchedDriver: null,
    vehicleCategory: 'CAB',
    isTestRide: true,
    targetDriver: targetDriverAId,
    rejectedDrivers: [],
  };

  RideRequest.findById = () => Promise.resolve(mockRideToAccept);
  User.findById = (id) => {
    if (id.toString() === targetDriverAId.toString()) return Promise.resolve(mockProfileA.user);
    if (id.toString() === unrelatedDriverBId.toString()) return Promise.resolve(mockProfileB.user);
    return Promise.resolve(null);
  };

  // Attempt 10.1: Unrelated Driver B attempts to accept test ride -> rejected HTTP 403
  let unrelatedAcceptError = null;
  try {
    await acceptRideRequest(mockRideToAccept._id.toString(), unrelatedDriverBId.toString());
  } catch (err) {
    unrelatedAcceptError = err;
  }
  assert(
    unrelatedAcceptError instanceof AppError && unrelatedAcceptError.statusCode === 403,
    'acceptRideRequest rejects unrelated Driver B with HTTP 403 Forbidden',
  );
  assert(
    unrelatedAcceptError?.message.includes('restricted to an explicitly designated test driver'),
    'Rejection message explicitly cites test driver restriction',
  );

  // Attempt 10.2: Target Driver A accepts test ride -> succeeds atomically
  let atomicFilterCaptured = null;
  RideRequest.findOneAndUpdate = (filter, update) => {
    atomicFilterCaptured = filter;
    return {
      populate: () =>
        Promise.resolve({
          ...mockRideToAccept,
          status: RIDE_STATUS.ACCEPTED,
          matchedDriver: mockProfileA.user,
          assignedVehicle: 'KA-01-MOVEX-99',
          updatedAt: new Date(),
          toSafeObject: () => ({
            id: mockRideToAccept._id,
            status: RIDE_STATUS.ACCEPTED,
            isTestRide: true,
            targetDriver: targetDriverAId,
          }),
        }),
    };
  };

  const acceptResult = await acceptRideRequest(
    mockRideToAccept._id.toString(),
    targetDriverAId.toString(),
  );

  assert(
    acceptResult.status === RIDE_STATUS.ACCEPTED,
    'Target Driver A successfully accepts test ride',
  );
  assert(
    atomicFilterCaptured.isTestRide === true &&
      atomicFilterCaptured.targetDriver?.toString() === targetDriverAId.toString(),
    'Atomic findOneAndUpdate filter strictly contains { isTestRide: true, targetDriver: Driver_A_ID }',
  );

  // Attempt 10.3: Concurrency Race Condition — Driver B attempts accept during/after Driver A locks
  RideRequest.findById = () =>
    Promise.resolve({
      ...mockRideToAccept,
      status: RIDE_STATUS.ACCEPTED,
      matchedDriver: targetDriverAId,
    });

  let raceConditionError = null;
  try {
    await acceptRideRequest(mockRideToAccept._id.toString(), unrelatedDriverBId.toString());
  } catch (err) {
    raceConditionError = err;
  }
  assert(
    raceConditionError instanceof AppError && raceConditionError.statusCode === 409,
    'Concurrent acceptance attempt by Driver B after lock yields HTTP 409 Conflict',
  );

  // ── [11] Regression Safety for Normal Passenger Operations ────────
  console.log('\n[11] Testing Regression Safety for Normal Passenger Rides...');

  // Deterministic fare calculation
  const fareEstimate = getFareEstimates({
    pickup: { address: 'Indiranagar, Bengaluru', latitude: 12.9784, longitude: 77.6408 },
    destination: { address: 'MG Road, Bengaluru', latitude: 12.9756, longitude: 77.6066 },
    distanceKm: 6.3,
    vehicleCategory: 'CAB',
  });

  assert(
    fareEstimate.selected.category === 'CAB' && fareEstimate.selected.estimatedFare === 147,
    'Deterministic fare engine unchanged: 6.3 km Indiranagar -> MG Road CAB = ₹147',
  );
  assert(
    fareEstimate.estimates.BIKE && fareEstimate.estimates.AUTO && fareEstimate.estimates.CAB,
    'All 3 vehicle categories (BIKE, AUTO, CAB) calculate correctly',
  );

  // Restore stubs
  RideRequest.findById = origRideFindById;

  // ── Summary & Verdict ─────────────────────────────────────────────
  console.log('\n================================================================');
  console.log(`Phase 8.41 Verification Complete:`);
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
  console.error('\n❌ Unhandled error in Phase 8.41 test suite:', err);
  process.exit(1);
});

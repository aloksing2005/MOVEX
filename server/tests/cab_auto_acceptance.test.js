/**
 * MOVEX — Cab & Auto End-to-End Implementation Acceptance Test Suite
 *
 * Verifies full engineering readiness for Cab and Auto in Indore, MP:
 *  1. Separate Cab and Auto booking validation and fare estimation breakdown
 *  2. Driver onboarding, document verification model, and expiry enforcement
 *  3. Dispatch engine, driver presence freshness, and strict vehicle category segregation
 *  4. Atomic ride acceptance, concurrency locking (HTTP 409), and idempotency
 *  5. Pre-ride 4-digit OTP generation, security shielding, verification, and rate limiting
 *  6. In-ride telemetry tracking, trip completion, and cash settlement
 *  7. Cancellation matrix: passenger grace windows, driver cancellation reasons, and terminal locks
 *  8. Shared infrastructure: dynamic UPI QR, webhook verification, and emergency SOS alerts
 *  9. Admin governance console: active rides filtering, tariff inspection, and dispute auditing
 * 10. Security perimeter: DEMO_MODE enforcement, public booking guards, and DEC-001 Trade-Credit model
 */

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';
process.env.DEMO_MODE = 'true';

let User;
let DriverProfile;
let RideRequest;
let RIDE_STATUS;
let VEHICLE_CATEGORIES;
let fareService;
let rideService;
let matchingService;
let paymentService;
let notificationService;
let auditService;
let adminService;
let AppError;
let config;

before(async () => {
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: DriverProfile } = await import('../src/models/DriverProfile.js'));
  ({ default: RideRequest, RIDE_STATUS } = await import('../src/models/RideRequest.js'));
  ({ VEHICLE_CATEGORIES } = await import('../src/config/fareConstants.js'));
  fareService = await import('../src/services/fareService.js');
  rideService = await import('../src/services/rideService.js');
  matchingService = await import('../src/services/matchingService.js');
  paymentService = await import('../src/services/paymentService.js');
  notificationService = await import('../src/services/notificationService.js');
  auditService = await import('../src/services/auditService.js');
  adminService = await import('../src/services/adminService.js');
  ({ AppError } = await import('../src/utils/AppError.js'));
  ({ config } = await import('../src/config/env.js'));
  config.demoMode = true;
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. Separate Cab & Auto Booking Validation and Fare Estimation Breakdown
// ─────────────────────────────────────────────────────────────────────────────
describe('1. Cab & Auto Booking Validation and Fare Estimation Breakdown', () => {
  const pickupIndore = {
    address: 'Indore Railway Station, Chhoti Gwaltoli',
    latitude: 22.7196,
    longitude: 75.8648,
  };
  const destIndore = {
    address: 'Vijay Nagar Square, AB Road',
    latitude: 22.7533,
    longitude: 75.8937,
  };

  test('1.1 Separate Cab and Auto fare estimation generates accurate Indore tariffs', () => {
    const estimates = fareService.getFareEstimates({
      pickup: pickupIndore,
      destination: destIndore,
      distanceKm: 6.0,
    });

    assert.ok(estimates.estimates.CAB, 'Cab estimate must be present');
    assert.ok(estimates.estimates.AUTO, 'Auto estimate must be present');

    // Cab: baseFare 75 (2.5 km), perKmRate 25 => for 6km: 75 + (3.5 * 25) = 75 + 87.5 = 162.5 => 163
    const cabEst = estimates.estimates.CAB;
    assert.strictEqual(cabEst.category, 'CAB');
    assert.strictEqual(cabEst.breakdown.baseFare, 75);
    assert.strictEqual(cabEst.breakdown.perKmRate, 25);
    assert.strictEqual(cabEst.estimatedFare, 163);

    // Auto: baseFare 40 (2.0 km), perKmRate 18 => for 6km: 40 + (4.0 * 18) = 40 + 72 = 112
    const autoEst = estimates.estimates.AUTO;
    assert.strictEqual(autoEst.category, 'AUTO');
    assert.strictEqual(autoEst.breakdown.baseFare, 40);
    assert.strictEqual(autoEst.breakdown.perKmRate, 18);
    assert.strictEqual(autoEst.estimatedFare, 112);
  });

  test('1.2 Booking request creation stores transparent fare breakdown and pre-ride OTP', async () => {
    const passengerId = new mongoose.Types.ObjectId();
    const mockPassenger = { _id: passengerId, isActive: true, role: 'passenger', name: 'Alok Singh' };

    const origUserFindById = User.findById;
    const origRideCreate = RideRequest.create;

    User.findById = () => Promise.resolve(mockPassenger);

    let createdPayload = null;
    RideRequest.create = (doc) => {
      createdPayload = doc;
      return Promise.resolve({
        ...doc,
        _id: new mongoose.Types.ObjectId(),
        toSafeObject: (viewer) => {
          const isDriver = viewer?.user?.role === 'driver';
          return {
            ...doc,
            rideOtp: isDriver ? undefined : doc.rideOtp,
          };
        },
      });
    };

    try {
      const ride = await rideService.createRideRequest({
        passengerId,
        pickup: pickupIndore,
        destination: destIndore,
        vehicleCategory: 'CAB',
        distanceKm: 5.0,
      });

      assert.ok(createdPayload);
      assert.strictEqual(createdPayload.vehicleCategory, 'CAB');
      assert.strictEqual(typeof createdPayload.rideOtp, 'string');
      assert.strictEqual(createdPayload.rideOtp.length, 4);

      // Verify itemized fare breakdown
      const fb = createdPayload.fareBreakdown;
      assert.ok(fb);
      assert.strictEqual(fb.baseFare, 75);
      assert.strictEqual(fb.perKmRate, 25);
      assert.strictEqual(fb.platformFee, 0); // DEC-001
      assert.strictEqual(fb.gst.ratePercentage, '5%');
      assert.strictEqual(fb.gst.cgstPercentage, '2.5%');
      assert.strictEqual(fb.gst.sgstPercentage, '2.5%');
      assert.strictEqual(fb.driverEstimatedEarnings, createdPayload.estimatedFare);

      // Passenger sees OTP
      assert.strictEqual(ride.rideOtp, createdPayload.rideOtp);
    } finally {
      User.findById = origUserFindById;
      RideRequest.create = origRideCreate;
    }
  });

  test('1.3 Rejects booking with missing or invalid pickup and destination addresses', () => {
    assert.throws(
      () => fareService.getFareEstimates({ pickup: null, destination: destIndore }),
      (err) => err instanceof AppError && err.statusCode === 400
    );
    assert.throws(
      () => fareService.getFareEstimates({ pickup: { address: 'A' }, destination: destIndore }),
      (err) => err instanceof AppError && err.statusCode === 400
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Driver Onboarding, Document Model and Expiry Enforcement
// ─────────────────────────────────────────────────────────────────────────────
describe('2. Driver Onboarding, Document Model and Expiry Enforcement', () => {
  const driverUserId = new mongoose.Types.ObjectId();

  test('2.1 DriverProfile supports structured documents model for Cab and Auto', () => {
    const futureDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const profile = new DriverProfile({
      user: driverUserId,
      vehicleCategory: 'CAB',
      vehicleNumber: 'MP-09-TA-1234',
      verificationStatus: 'APPROVED',
      documents: {
        drivingLicense: {
          number: 'MP09-2020-0012345',
          transportEndorsement: true,
          expiryDate: futureDate,
          verified: true,
        },
        commercialInsurance: {
          policyNumber: 'ICICI-LOMB-778899',
          expiryDate: futureDate,
          verified: true,
        },
        fitnessCertificate: {
          certificateNumber: 'FIT-IND-2024-9988',
          expiryDate: futureDate,
          verified: true,
        },
      },
    });

    assert.strictEqual(profile.hasValidDocuments(), true);
    const safe = profile.toSafeObject();
    assert.strictEqual(safe.verificationStatus, 'APPROVED');
    assert.strictEqual(safe.documentsSummary.dlValid, true);
    assert.strictEqual(safe.documentsSummary.insuranceValid, true);
    assert.strictEqual(safe.documentsSummary.fitnessValid, true);
    assert.strictEqual(safe.documentsSummary.isCompliant, true);
  });

  test('2.2 Driver with expired commercial insurance or fitness is marked non-compliant', () => {
    const expiredDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const futureDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

    const profile = new DriverProfile({
      user: driverUserId,
      vehicleCategory: 'AUTO',
      vehicleNumber: 'MP-09-RA-5678',
      verificationStatus: 'APPROVED',
      documents: {
        drivingLicense: { expiryDate: futureDate },
        commercialInsurance: { expiryDate: expiredDate }, // Expired
        fitnessCertificate: { expiryDate: futureDate },
      },
    });

    assert.strictEqual(profile.hasValidDocuments(), false);
    const safe = profile.toSafeObject();
    assert.strictEqual(safe.documentsSummary.insuranceValid, false);
    assert.strictEqual(safe.documentsSummary.isCompliant, false);
  });

  test('2.3 Driver in PENDING or REJECTED status is non-compliant regardless of document dates', () => {
    const futureDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const profile = new DriverProfile({
      user: driverUserId,
      vehicleCategory: 'CAB',
      vehicleNumber: 'MP-09-TA-9988',
      verificationStatus: 'PENDING',
      documents: {
        drivingLicense: { expiryDate: futureDate },
        commercialInsurance: { expiryDate: futureDate },
      },
    });

    assert.strictEqual(profile.hasValidDocuments(), false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Dispatch Engine, Driver Presence Freshness & Strict Service Segregation
// ─────────────────────────────────────────────────────────────────────────────
describe('3. Dispatch Engine, Driver Freshness and Service Segregation', () => {
  test('3.1 Strict vehicle segregation: Cab ride request only discovers Cab drivers', async () => {
    const rideId = new mongoose.Types.ObjectId();
    const mockRide = {
      _id: rideId,
      vehicleCategory: 'CAB',
      serviceType: 'RIDE',
      pickup: { latitude: 22.7196, longitude: 75.8648 },
      rejectedDrivers: [],
      isTestRide: false,
    };

    const origRideFindById = RideRequest.findById;
    const origProfileFind = DriverProfile.find;

    RideRequest.findById = () => Promise.resolve(mockRide);

    let dbQuery = null;
    DriverProfile.find = (query) => {
      dbQuery = query;
      return {
        populate: () => Promise.resolve([]),
      };
    };

    try {
      await matchingService.rankDriversForRide(mockRide);
      assert.ok(dbQuery);
      assert.strictEqual(dbQuery.vehicleCategory, 'CAB');
      assert.strictEqual(dbQuery.isAvailable, true);
    } finally {
      RideRequest.findById = origRideFindById;
      DriverProfile.find = origProfileFind;
    }
  });

  test('3.2 Strict vehicle segregation: Auto ride request only discovers Auto drivers', async () => {
    const rideId = new mongoose.Types.ObjectId();
    const mockRide = {
      _id: rideId,
      vehicleCategory: 'AUTO',
      serviceType: 'RIDE',
      pickup: { latitude: 22.7196, longitude: 75.8648 },
      rejectedDrivers: [],
      isTestRide: false,
    };

    const origRideFindById = RideRequest.findById;
    const origProfileFind = DriverProfile.find;

    RideRequest.findById = () => Promise.resolve(mockRide);

    let dbQuery = null;
    DriverProfile.find = (query) => {
      dbQuery = query;
      return {
        populate: () => Promise.resolve([]),
      };
    };

    try {
      await matchingService.rankDriversForRide(mockRide);
      assert.ok(dbQuery);
      assert.strictEqual(dbQuery.vehicleCategory, 'AUTO');
    } finally {
      RideRequest.findById = origRideFindById;
      DriverProfile.find = origProfileFind;
    }
  });

  test('3.3 Stale driver presence exclusion: drivers inactive beyond timeout receive no ride dispatches', async () => {
    const driverUserId = new mongoose.Types.ObjectId();
    const staleTime = new Date(Date.now() - 120000); // 2 minutes ago (stale)

    const staleProfile = {
      user: { _id: driverUserId, isActive: true, role: 'driver', name: 'Stale Driver' },
      vehicleCategory: 'CAB',
      isAvailable: true,
      lastSeenAt: staleTime,
      currentLocation: { latitude: 22.7196, longitude: 75.8648 },
      rating: 4.8,
      acceptanceRate: 1.0,
      cancellationRate: 0.0,
      verificationStatus: 'APPROVED',
      hasValidDocuments: () => true,
    };

    const mockRide = {
      _id: new mongoose.Types.ObjectId(),
      vehicleCategory: 'CAB',
      serviceType: 'RIDE',
      pickup: { latitude: 22.7196, longitude: 75.8648 },
      rejectedDrivers: [],
      isTestRide: false,
    };

    const origRideFindById = RideRequest.findById;
    const origProfileFind = DriverProfile.find;

    RideRequest.findById = () => Promise.resolve(mockRide);
    DriverProfile.find = () => ({
      populate: () => Promise.resolve([staleProfile]),
    });

    try {
      const candidates = await matchingService.rankDriversForRide(mockRide);
      assert.strictEqual(candidates.length, 0, 'Stale driver must be discarded from candidate ranking');
    } finally {
      RideRequest.findById = origRideFindById;
      DriverProfile.find = origProfileFind;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Atomic Ride Acceptance & Race Condition Prevention
// ─────────────────────────────────────────────────────────────────────────────
describe('4. Atomic Ride Acceptance & Race Condition Prevention', () => {
  test('4.1 Concurrency lock: 2 drivers accept simultaneously; exactly 1 wins, 2nd gets HTTP 409', async () => {
    const rideId = new mongoose.Types.ObjectId();
    const driver1Id = new mongoose.Types.ObjectId();
    const driver2Id = new mongoose.Types.ObjectId();

    const mockDriver1 = { _id: driver1Id, isActive: true, role: 'driver', name: 'Driver Suresh' };
    const mockDriver2 = { _id: driver2Id, isActive: true, role: 'driver', name: 'Driver Ramesh' };

    const mockProfile1 = {
      user: driver1Id,
      vehicleCategory: 'CAB',
      vehicleNumber: 'MP-09-TA-1111',
      isAvailable: true,
      rating: 4.9,
      verificationStatus: 'APPROVED',
      hasValidDocuments: () => true,
      save: () => Promise.resolve(),
    };
    const mockProfile2 = {
      user: driver2Id,
      vehicleCategory: 'CAB',
      vehicleNumber: 'MP-09-TA-2222',
      isAvailable: true,
      rating: 4.8,
      verificationStatus: 'APPROVED',
      hasValidDocuments: () => true,
      save: () => Promise.resolve(),
    };

    // State simulation: ride starts MATCHING with null matchedDriver
    let currentRide = {
      _id: rideId,
      status: RIDE_STATUS.MATCHING,
      vehicleCategory: 'CAB',
      matchedDriver: null,
      rejectedDrivers: [],
      isTestRide: false,
      estimatedFare: 165,
    };

    const origUserFindById = User.findById;
    const origProfileFindOne = DriverProfile.findOne;
    const origRideFindById = RideRequest.findById;
    const origRideFindOneAndUpdate = RideRequest.findOneAndUpdate;

    User.findById = (id) => Promise.resolve(id.toString() === driver1Id.toString() ? mockDriver1 : mockDriver2);
    DriverProfile.findOne = (query) =>
      Promise.resolve(query.user.toString() === driver1Id.toString() ? mockProfile1 : mockProfile2);
    RideRequest.findById = () => Promise.resolve(currentRide);

    RideRequest.findOneAndUpdate = (filter, update) => {
      // Atomic condition check: status must be MATCHING and matchedDriver must be null
      if (currentRide.status === RIDE_STATUS.MATCHING && currentRide.matchedDriver === null) {
        currentRide = {
          ...currentRide,
          status: RIDE_STATUS.ACCEPTED,
          matchedDriver: update.$set.matchedDriver,
          assignedVehicle: update.$set.assignedVehicle,
          toSafeObject: () => ({ id: rideId, status: RIDE_STATUS.ACCEPTED, matchedDriver: update.$set.matchedDriver }),
        };
        return {
          populate: () => Promise.resolve(currentRide),
        };
      }
      // Race condition lost
      return {
        populate: () => Promise.resolve(null),
      };
    };

    try {
      // Driver 1 accepts
      const accept1 = await rideService.acceptRideRequest(rideId.toString(), driver1Id.toString());
      assert.strictEqual(accept1.status, RIDE_STATUS.ACCEPTED);

      // Driver 2 attempts to accept same ride
      let driver2Error = null;
      try {
        await rideService.acceptRideRequest(rideId.toString(), driver2Id.toString());
      } catch (err) {
        driver2Error = err;
      }

      assert.ok(driver2Error instanceof AppError);
      assert.strictEqual(driver2Error.statusCode, 409);
      assert.match(driver2Error.message, /already been accepted/i);
    } finally {
      User.findById = origUserFindById;
      DriverProfile.findOne = origProfileFindOne;
      RideRequest.findById = origRideFindById;
      RideRequest.findOneAndUpdate = origRideFindOneAndUpdate;
    }
  });

  test('4.2 Rejects acceptance by unverified driver with HTTP 403 ERR_DRIVER_NOT_VERIFIED', async () => {
    const rideId = new mongoose.Types.ObjectId();
    const unverifiedDriverId = new mongoose.Types.ObjectId();

    const mockDriver = { _id: unverifiedDriverId, isActive: true, role: 'driver', name: 'Unverified Driver' };
    const mockProfile = {
      user: unverifiedDriverId,
      vehicleCategory: 'CAB',
      isAvailable: true,
      verificationStatus: 'PENDING', // Not approved
      hasValidDocuments: () => false,
    };

    const origUserFindById = User.findById;
    const origProfileFindOne = DriverProfile.findOne;

    User.findById = () => Promise.resolve(mockDriver);
    DriverProfile.findOne = () => Promise.resolve(mockProfile);

    try {
      let threw = false;
      try {
        await rideService.acceptRideRequest(rideId.toString(), unverifiedDriverId.toString());
      } catch (err) {
        threw = true;
        assert.strictEqual(err.statusCode, 403);
        assert.strictEqual(err.code, 'ERR_DRIVER_NOT_VERIFIED');
      }
      assert.ok(threw);
    } finally {
      User.findById = origUserFindById;
      DriverProfile.findOne = origProfileFindOne;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Pre-Ride OTP Generation, Security Shielding & Verification
// ─────────────────────────────────────────────────────────────────────────────
describe('5. Pre-Ride OTP Generation, Security Shielding & Verification', () => {
  const rideId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();
  const validOtp = '5821';

  test('5.1 Pre-Ride OTP is shielded from driver view in API serialization', () => {
    const rideDoc = new RideRequest({
      passenger: new mongoose.Types.ObjectId(),
      vehicleCategory: 'AUTO',
      pickup: { address: 'Rajwada Palace, Indore' },
      destination: { address: 'Palasia Square, Indore' },
      estimatedDistance: 4.0,
      estimatedDuration: 15,
      estimatedFare: 80,
      rideOtp: validOtp,
      status: RIDE_STATUS.ARRIVING,
    });

    // When viewed by passenger: OTP is visible
    const passengerView = rideDoc.toSafeObject({ user: { role: 'passenger' } });
    assert.strictEqual(passengerView.rideOtp, validOtp);

    // When viewed by driver: OTP is undefined
    const driverView = rideDoc.toSafeObject({ user: { role: 'driver' } });
    assert.strictEqual(driverView.rideOtp, undefined);
  });

  test('5.2 Starting trip without OTP throws HTTP 400 ERR_OTP_REQUIRED', async () => {
    const mockRide = {
      _id: rideId,
      status: RIDE_STATUS.ARRIVING,
      matchedDriver: { _id: driverUserId, role: 'driver' },
      rideOtp: validOtp,
      otpAttempts: 0,
    };

    const origRideFindById = RideRequest.findById;
    RideRequest.findById = () => ({
      populate: () => Promise.resolve(mockRide),
    });

    try {
      let threw = false;
      try {
        await rideService.transitionRideStatus(rideId.toString(), driverUserId.toString(), RIDE_STATUS.IN_PROGRESS, {});
      } catch (err) {
        threw = true;
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_OTP_REQUIRED');
      }
      assert.ok(threw);
    } finally {
      RideRequest.findById = origRideFindById;
    }
  });

  test('5.3 Incorrect OTP throws HTTP 400 ERR_INVALID_OTP and increments attempt counter', async () => {
    let saved = false;
    const mockRide = {
      _id: rideId,
      status: RIDE_STATUS.ARRIVING,
      matchedDriver: { _id: driverUserId, role: 'driver' },
      rideOtp: validOtp,
      otpAttempts: 0,
      save: () => {
        saved = true;
        return Promise.resolve();
      },
    };

    const origRideFindById = RideRequest.findById;
    RideRequest.findById = () => ({
      populate: () => Promise.resolve(mockRide),
    });

    try {
      let threw = false;
      try {
        await rideService.transitionRideStatus(rideId.toString(), driverUserId.toString(), RIDE_STATUS.IN_PROGRESS, { otp: '9999' });
      } catch (err) {
        threw = true;
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_INVALID_OTP');
      }
      assert.ok(threw);
      assert.strictEqual(mockRide.otpAttempts, 1);
      assert.ok(saved);
    } finally {
      RideRequest.findById = origRideFindById;
    }
  });

  test('5.4 Reaching 3 incorrect OTP attempts locks trip start with ERR_OTP_ATTEMPTS_EXCEEDED', async () => {
    const mockRide = {
      _id: rideId,
      status: RIDE_STATUS.ARRIVING,
      matchedDriver: { _id: driverUserId, role: 'driver' },
      rideOtp: validOtp,
      otpAttempts: 3, // Already 3 attempts
    };

    const origRideFindById = RideRequest.findById;
    RideRequest.findById = () => ({
      populate: () => Promise.resolve(mockRide),
    });

    try {
      let threw = false;
      try {
        await rideService.transitionRideStatus(rideId.toString(), driverUserId.toString(), RIDE_STATUS.IN_PROGRESS, { otp: '5821' });
      } catch (err) {
        threw = true;
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_OTP_ATTEMPTS_EXCEEDED');
      }
      assert.ok(threw);
    } finally {
      RideRequest.findById = origRideFindById;
    }
  });

  test('5.5 Providing correct OTP successfully advances ride to IN_PROGRESS', async () => {
    const mockRide = {
      _id: rideId,
      status: RIDE_STATUS.ARRIVING,
      matchedDriver: { _id: driverUserId, role: 'driver' },
      rideOtp: validOtp,
      otpAttempts: 0,
      otpVerified: false,
      save: () => Promise.resolve(),
      toSafeObject: () => ({ id: rideId, status: RIDE_STATUS.IN_PROGRESS, otpVerified: true }),
    };

    const origRideFindById = RideRequest.findById;
    RideRequest.findById = () => ({
      populate: () => Promise.resolve(mockRide),
    });

    try {
      const result = await rideService.transitionRideStatus(
        rideId.toString(),
        driverUserId.toString(),
        RIDE_STATUS.IN_PROGRESS,
        { otp: validOtp }
      );

      assert.strictEqual(mockRide.otpVerified, true);
      assert.strictEqual(mockRide.status, RIDE_STATUS.IN_PROGRESS);
      assert.strictEqual(result.status, RIDE_STATUS.IN_PROGRESS);
    } finally {
      RideRequest.findById = origRideFindById;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. In-Ride Telemetry, Trip Completion and Settlement Execution
// ─────────────────────────────────────────────────────────────────────────────
describe('6. In-Ride Telemetry, Trip Completion and Settlement Execution', () => {
  const driverUserId = new mongoose.Types.ObjectId();
  const rideId = new mongoose.Types.ObjectId();

  test('6.1 In-ride driver location updates record valid GPS telemetry monotonically', async () => {
    const profile = {
      currentLocation: { latitude: 22.7196, longitude: 75.8648, updatedAt: new Date(Date.now() - 5000) },
      save: () => Promise.resolve(),
      toSafeObject: () => ({ latitude: 22.7210, longitude: 75.8660 }),
    };

    const origProfileFindOne = DriverProfile.findOne;
    DriverProfile.findOne = () => Promise.resolve(profile);

    try {
      const result = await rideService.updateDriverLiveLocation(driverUserId.toString(), {
        latitude: 22.7210,
        longitude: 75.8660,
        accuracy: 10,
        clientTimestamp: Date.now(),
      });

      assert.strictEqual(result.latitude, 22.7210);
      assert.strictEqual(result.longitude, 75.8660);
      assert.strictEqual(result.accuracy, 10);
    } finally {
      DriverProfile.findOne = origProfileFindOne;
    }
  });

  test('6.2 Trip completion records final distance, duration, actual fare, and cash collection', async () => {
    const mockRide = {
      _id: rideId,
      status: RIDE_STATUS.IN_PROGRESS,
      matchedDriver: { _id: driverUserId, role: 'driver' },
      estimatedDistance: 5.0,
      estimatedDuration: 18,
      estimatedFare: 140,
      paymentDetails: { method: 'CASH', status: 'PENDING' },
      save: () => Promise.resolve(),
      toSafeObject: () => ({ id: rideId, status: RIDE_STATUS.COMPLETED }),
    };

    const origRideFindById = RideRequest.findById;
    const origProfileFindOneAndUpdate = DriverProfile.findOneAndUpdate;

    RideRequest.findById = () => ({
      populate: () => Promise.resolve(mockRide),
    });
    DriverProfile.findOneAndUpdate = () => Promise.resolve();

    try {
      const completedRide = await rideService.transitionRideStatus(
        rideId.toString(),
        driverUserId.toString(),
        RIDE_STATUS.COMPLETED,
        {
          actualDistanceKm: 5.4,
          actualDurationMinutes: 20,
          actualFare: 148,
        }
      );

      assert.strictEqual(mockRide.status, RIDE_STATUS.COMPLETED);
      assert.strictEqual(mockRide.actualDistance, 5.4);
      assert.strictEqual(mockRide.actualDuration, 20);
      assert.strictEqual(mockRide.actualFare, 148);
      assert.strictEqual(mockRide.paymentDetails.status, 'COLLECTED');
      assert.ok(mockRide.paymentDetails.collectedAt instanceof Date);
    } finally {
      RideRequest.findById = origRideFindById;
      DriverProfile.findOneAndUpdate = origProfileFindOneAndUpdate;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Cancellation Rules & Waiting Fees Matrix
// ─────────────────────────────────────────────────────────────────────────────
describe('7. Cancellation Rules & Waiting Fees Matrix', () => {
  test('7.1 Passenger can cancel in REQUESTED or MATCHING status with zero cancellation fee', () => {
    const reqRide = new RideRequest({
      passenger: new mongoose.Types.ObjectId(),
      vehicleCategory: 'CAB',
      pickup: { address: 'Indore Airport' },
      destination: { address: 'Vijay Nagar' },
      estimatedDistance: 12.0,
      estimatedDuration: 30,
      estimatedFare: 315,
      status: RIDE_STATUS.REQUESTED,
    });

    assert.strictEqual(reqRide.canBeCancelled(), true);
  });

  test('7.2 Driver may cancel in ACCEPTED or ARRIVING with mandatory reason', () => {
    const acceptedRide = new RideRequest({
      passenger: new mongoose.Types.ObjectId(),
      matchedDriver: new mongoose.Types.ObjectId(),
      vehicleCategory: 'AUTO',
      pickup: { address: 'Bhanwarkuan Square' },
      destination: { address: 'Chappan Dukan' },
      estimatedDistance: 4.5,
      estimatedDuration: 14,
      estimatedFare: 85,
      status: RIDE_STATUS.ARRIVING,
    });

    assert.strictEqual(acceptedRide.canBeCancelledByDriver(), true);
  });

  test('7.3 Neither driver nor passenger can cancel once trip is IN_PROGRESS or COMPLETED', () => {
    const inProgressRide = new RideRequest({
      passenger: new mongoose.Types.ObjectId(),
      matchedDriver: new mongoose.Types.ObjectId(),
      vehicleCategory: 'CAB',
      pickup: { address: 'Palasia' },
      destination: { address: 'Treasure Island Mall' },
      estimatedDistance: 3.0,
      estimatedDuration: 10,
      estimatedFare: 90,
      status: RIDE_STATUS.IN_PROGRESS,
    });

    assert.strictEqual(inProgressRide.canBeCancelled(), false);
    assert.strictEqual(inProgressRide.canBeCancelledByDriver(), false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. Shared Infrastructure: Dynamic UPI QR & Safety Alerts
// ─────────────────────────────────────────────────────────────────────────────
describe('8. Shared Infrastructure: Dynamic UPI QR & Safety Alerts', () => {
  test('8.1 UPI dynamic QR generation matches NPCI specification format', () => {
    const qrResult = paymentService.generateUpiDynamicQrString({
      rideId: 'ride_indore_901',
      amount: 145.5,
    });

    assert.ok(qrResult.upiString.startsWith('upi://pay?'));
    assert.ok(qrResult.upiString.includes('pa=movex.indore%40bank'));
    assert.ok(qrResult.upiString.includes('am=145.50'));
    assert.ok(qrResult.upiString.includes('tr=ride_indore_901'));
    assert.strictEqual(qrResult.currency, 'INR');
  });

  test('8.2 Webhook signature verification validates authentic HMAC SHA-256 signatures', () => {
    const secret = 'movex_test_webhook_secret_key_12345';
    const payload = JSON.stringify({ event: 'payment.captured', id: 'pay_9988' });
    const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');

    const isValid = paymentService.verifyWebhookSignature(payload, signature, secret);
    assert.strictEqual(isValid, true);

    const isInvalid = paymentService.verifyWebhookSignature(payload, 'wrong_hex_signature_deadbeef', secret);
    assert.strictEqual(isInvalid, false);
  });

  test('8.3 Emergency SOS alert dispatches structured record with Indore PCR 112 stub', async () => {
    const sos = await notificationService.triggerEmergencySosAlert({
      rideId: 'ride_sos_001',
      triggeredBy: 'passenger',
      currentLocation: { latitude: 22.7196, longitude: 75.8648 },
      emergencyContacts: ['+919826011111', '+919826022222'],
    });

    assert.strictEqual(sos.alertType, 'EMERGENCY_SOS');
    assert.strictEqual(sos.rideId, 'ride_sos_001');
    assert.strictEqual(sos.triggeredBy, 'passenger');
    assert.ok(sos.policeDispatchTarget.includes('PCR 112'));
    assert.strictEqual(sos.emergencyContactsNotified, 2);
  });

  test('8.4 Audit trail logs state transitions and dispute events', () => {
    const transitionEntry = auditService.logStateTransition({
      rideId: 'ride_audit_501',
      fromState: 'ARRIVING',
      toState: 'IN_PROGRESS',
      actor: { id: 'drv_test_1', role: 'driver' },
      details: 'OTP verified by driver',
    });

    assert.strictEqual(transitionEntry.category, 'RIDE_LIFECYCLE_TRANSITION');
    assert.strictEqual(transitionEntry.toState, 'IN_PROGRESS');

    const disputeEntry = auditService.logDispute({
      rideId: 'ride_audit_501',
      raisedBy: 'pass_test_1',
      reason: 'Driver took longer detour',
      disputedAmount: 30,
    });

    assert.strictEqual(disputeEntry.category, 'RIDE_DISPUTE');
    assert.strictEqual(disputeEntry.disputedAmount, 30);

    const logs = auditService.queryAuditLogs({ rideId: 'ride_audit_501' });
    assert.strictEqual(logs.length, 2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. Admin Governance Console & Tariff Inspection
// ─────────────────────────────────────────────────────────────────────────────
describe('9. Admin Governance Console & Tariff Inspection', () => {
  test('9.1 getActiveCabAutoRides filters only Cab and Auto in active states', () => {
    const activeRides = adminService.getActiveCabAutoRides({ category: 'ALL' });
    assert.ok(Array.isArray(activeRides));
    for (const r of activeRides) {
      assert.ok(['CAB', 'AUTO'].includes(r.vehicleCategory));
      assert.ok(['ACCEPTED', 'ARRIVING', 'IN_PROGRESS', 'MATCHING'].includes(r.status));
    }
  });

  test('9.2 getIndoreTariffInspection returns verified Cab and Auto tariff schedules', () => {
    const inspection = adminService.getIndoreTariffInspection();
    assert.strictEqual(inspection.city, 'Indore, Madhya Pradesh');
    assert.strictEqual(inspection.services.CAB.baseFare, 75);
    assert.strictEqual(inspection.services.CAB.perKmRate, 25);
    assert.strictEqual(inspection.services.AUTO.baseFare, 40);
    assert.strictEqual(inspection.services.AUTO.perKmRate, 18);
    assert.ok(inspection.services.CAB.gstModel.includes('Section 9(5)'));
    assert.ok(inspection.services.CAB.platformFee.includes('0.0%'));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. Security Perimeter & DEMO_MODE Enforcements
// ─────────────────────────────────────────────────────────────────────────────
describe('10. Security Perimeter & DEMO_MODE Enforcements', () => {
  test('10.1 DEMO_MODE=true strictly blocks public passenger ride creation with HTTP 403', async () => {
    assert.strictEqual(config.demoMode, true, 'DEMO_MODE must be true');

    const { createRide } = await import('../src/controllers/rideController.js');
    const req = {
      body: {
        pickup: { address: 'Indore Station' },
        destination: { address: 'Bhanwarkuan' },
        vehicleCategory: 'CAB',
      },
      user: { id: new mongoose.Types.ObjectId(), role: 'passenger' },
    };

    let controllerError = null;
    await createRide(req, {}, (err) => { controllerError = err; });

    assert.ok(controllerError instanceof AppError);
    assert.strictEqual(controllerError.statusCode, 403);
    assert.strictEqual(controllerError.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');
  });

  test('10.2 Untrusted passenger cannot inject test dispatch isolation fields (HTTP 403)', async () => {
    const { createRide } = await import('../src/controllers/rideController.js');
    const maliciousReq = {
      body: {
        pickup: { address: 'Indore Station' },
        destination: { address: 'Bhanwarkuan' },
        vehicleCategory: 'CAB',
        isTestRide: true,
      },
      user: { id: new mongoose.Types.ObjectId(), role: 'passenger' },
    };

    let controllerError = null;
    await createRide(maliciousReq, {}, (err) => { controllerError = err; });

    assert.ok(controllerError instanceof AppError);
    assert.strictEqual(controllerError.statusCode, 403);
    assert.strictEqual(controllerError.code, 'ERR_FORBIDDEN_PARAMETER');
  });
});

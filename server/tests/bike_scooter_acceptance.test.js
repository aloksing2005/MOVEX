/**
 * MOVEX — Bike Taxi & Scooter Taxi End-to-End Implementation Acceptance Test Suite
 *
 * Verifies full engineering readiness for Bike Taxi and Scooter Taxi in Indore, MP:
 *  1. Dedicated Passenger Booking & Fare Estimation Breakdown (Bike vs Scooter)
 *  2. Two-Wheeler Driver Onboarding, Vehicle Eligibility & Document Verification
 *  3. Dispatch Engine, Driver Presence Freshness & Strict Vehicle Category Segregation
 *  4. Women-Commuter Preference Prioritization & Graceful Fallback (Scooter Taxi)
 *  5. Pre-Ride Verification, Controlled Temporary Lockout & Passenger OTP Recovery
 *  6. In-Ride Telemetry Tracking, Trip Completion & Cash Settlement
 *  7. Cancellation Matrix: Passenger Grace Windows, Driver Cancellation & Terminal Locks
 *  8. Shared Infrastructure: Dynamic UPI QR, Webhook Replay Protection & Notification Resilience
 *  9. Audit Trail Tamper-Evidence: PII Masking & SHA-256 Hash Chaining
 * 10. Security Perimeter: DEMO_MODE Enforcement & DEC-001 Commission Invariants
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
let normalizeVehicleCategory;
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
  ({ VEHICLE_CATEGORIES, normalizeVehicleCategory } = await import('../src/config/fareConstants.js'));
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
// 1. Dedicated Passenger Booking & Fare Estimation Breakdown (Bike vs Scooter)
// ─────────────────────────────────────────────────────────────────────────────
describe('1. Dedicated Passenger Booking & Fare Estimation Breakdown', () => {
  const pickup = {
    latitude: 22.7196,
    longitude: 75.8577,
    address: 'Rajwada Palace, MG Road, Indore, MP',
  };
  const destination = {
    latitude: 22.7533,
    longitude: 75.8937,
    address: 'Vijay Nagar Square, AB Road, Indore, MP',
  };

  test('1.1 Computes deterministic Bike Taxi tariff (₹25 base, ₹12/km, ₹30 min fare)', () => {
    const estimates = fareService.getFareEstimates({
      pickup,
      destination,
      distanceKm: 5.0,
      vehicleCategory: 'BIKE',
    });

    assert.ok(estimates.estimates);
    const bikeEstimate = estimates.estimates.BIKE;
    assert.ok(bikeEstimate, 'Bike estimate must exist');
    assert.strictEqual(bikeEstimate.category, 'BIKE');
    assert.strictEqual(bikeEstimate.capacity, '1 Passenger');
    // Base 25 + (5 - 1.5) * 12 = 25 + 42 = 67
    assert.strictEqual(bikeEstimate.estimatedFare, 67);
    assert.strictEqual(bikeEstimate.breakdown.baseFare, 25);
    assert.strictEqual(bikeEstimate.breakdown.perKmRate, 12);
    assert.strictEqual(bikeEstimate.breakdown.minimumFare, 30);
  });

  test('1.2 Computes deterministic Scooter Taxi tariff (₹22 base, ₹11/km, ₹28 min fare)', () => {
    const estimates = fareService.getFareEstimates({
      pickup,
      destination,
      distanceKm: 5.0,
      vehicleCategory: 'SCOOTER',
    });

    assert.ok(estimates.estimates);
    const scooterEstimate = estimates.estimates.SCOOTER;
    assert.ok(scooterEstimate, 'Scooter estimate must exist');
    assert.strictEqual(scooterEstimate.category, 'SCOOTER');
    assert.strictEqual(scooterEstimate.capacity, '1 Passenger');
    // Base 22 + (5 - 1.5) * 11 = 22 + 38.5 = 60.5 -> round 61
    assert.strictEqual(scooterEstimate.estimatedFare, 61);
    assert.strictEqual(scooterEstimate.breakdown.baseFare, 22);
    assert.strictEqual(scooterEstimate.breakdown.perKmRate, 11);
    assert.strictEqual(scooterEstimate.breakdown.minimumFare, 28);
  });

  test('1.3 Normalizes legacy aliases MOTORCYCLE/BIKE_TAXI to BIKE and SCOOTER_TAXI to SCOOTER', () => {
    assert.strictEqual(normalizeVehicleCategory('BIKE_TAXI'), 'BIKE');
    assert.strictEqual(normalizeVehicleCategory('MOTORCYCLE'), 'BIKE');
    assert.strictEqual(normalizeVehicleCategory('bike'), 'BIKE');
    assert.strictEqual(normalizeVehicleCategory('SCOOTER_TAXI'), 'SCOOTER');
    assert.strictEqual(normalizeVehicleCategory('scooter'), 'SCOOTER');
  });

  test('1.4 Generates specialized fareBreakdown with Section 9(5) CGST and DEC-001 model', async () => {
    const passengerId = new mongoose.Types.ObjectId();
    const mockPassenger = { _id: passengerId, role: 'passenger', isActive: true };

    const origUserFindById = User.findById;
    const origRideCreate = RideRequest.create;

    User.findById = () => Promise.resolve(mockPassenger);

    let createdPayload = null;
    RideRequest.create = (payload) => {
      createdPayload = payload;
      return Promise.resolve({
        ...payload,
        _id: new mongoose.Types.ObjectId(),
        toSafeObject: () => payload,
      });
    };

    try {
      await rideService.createRideRequest({
        passengerId: passengerId.toString(),
        pickup,
        destination,
        distanceKm: 10,
        vehicleCategory: 'BIKE',
      });

      assert.ok(createdPayload);
      assert.strictEqual(createdPayload.vehicleCategory, 'BIKE');
      assert.ok(createdPayload.fareBreakdown);
      assert.strictEqual(createdPayload.fareBreakdown.baseFare, 25);
      assert.strictEqual(createdPayload.fareBreakdown.perKmRate, 12);
      assert.strictEqual(createdPayload.fareBreakdown.waitingChargePerMinute, 0.75);
      assert.strictEqual(createdPayload.fareBreakdown.platformFee, 0);
      assert.strictEqual(createdPayload.fareBreakdown.platformFeeModel, 'DEC-001 (0% Aggregator Commission)');
      assert.strictEqual(createdPayload.fareBreakdown.gst.statutorySection, 'Section 9(5) CGST Act 2017 (Aggregator Remittance)');
    } finally {
      User.findById = origUserFindById;
      RideRequest.create = origRideCreate;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Two-Wheeler Driver Onboarding, Vehicle Eligibility & Document Verification
// ─────────────────────────────────────────────────────────────────────────────
describe('2. Two-Wheeler Driver Onboarding, Vehicle Eligibility & Document Verification', () => {
  test('2.1 DriverProfile models two-wheeler specialization and equipment attributes', () => {
    const profile = new DriverProfile({
      user: new mongoose.Types.ObjectId(),
      vehicleCategory: 'BIKE',
      vehicleNumber: 'MP-09-BK-1001',
      vehicleModel: 'Hero Splendor Plus',
      twoWheelerType: 'GEARED_MOTORCYCLE',
      engineCc: 125,
      isElectric: false,
      twoHelmetsVerified: true,
      firstAidKitVerified: true,
      driverGender: 'MALE',
      isAvailable: true,
      currentLocation: { latitude: 22.7196, longitude: 75.8577 },
    });

    const safe = profile.toSafeObject();
    assert.strictEqual(safe.vehicleCategory, 'BIKE');
    assert.strictEqual(safe.twoWheelerType, 'GEARED_MOTORCYCLE');
    assert.strictEqual(safe.engineCc, 125);
    assert.strictEqual(safe.isElectric, false);
    assert.strictEqual(safe.twoHelmetsVerified, true);
    assert.strictEqual(safe.driverGender, 'MALE');
  });

  test('2.2 DriverProfile models gearless EV scooter specialization', () => {
    const profile = new DriverProfile({
      user: new mongoose.Types.ObjectId(),
      vehicleCategory: 'SCOOTER',
      vehicleNumber: 'MP-09-EV-2002',
      vehicleModel: 'Ather 450X Gen 3',
      twoWheelerType: 'ELECTRIC_SCOOTER',
      engineCc: null,
      isElectric: true,
      twoHelmetsVerified: true,
      firstAidKitVerified: true,
      driverGender: 'FEMALE',
      isAvailable: true,
      currentLocation: { latitude: 22.7196, longitude: 75.8577 },
    });

    const safe = profile.toSafeObject();
    assert.strictEqual(safe.vehicleCategory, 'SCOOTER');
    assert.strictEqual(safe.twoWheelerType, 'ELECTRIC_SCOOTER');
    assert.strictEqual(safe.isElectric, true);
    assert.strictEqual(safe.driverGender, 'FEMALE');
  });

  test('2.3 hasValidDocuments enforces document expiry on two-wheeler drivers', () => {
    const futureDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const validDriver = new DriverProfile({
      user: new mongoose.Types.ObjectId(),
      vehicleCategory: 'BIKE',
      vehicleNumber: 'MP-09-BK-3003',
      verificationStatus: 'APPROVED',
      documents: {
        drivingLicense: { expiryDate: futureDate, verified: true },
        commercialInsurance: { expiryDate: futureDate, verified: true },
        fitnessCertificate: { expiryDate: futureDate, verified: true },
      },
    });
    assert.strictEqual(validDriver.hasValidDocuments(), true);

    const expiredDriver = new DriverProfile({
      user: new mongoose.Types.ObjectId(),
      vehicleCategory: 'BIKE',
      vehicleNumber: 'MP-09-BK-3004',
      verificationStatus: 'APPROVED',
      documents: {
        drivingLicense: { expiryDate: pastDate, verified: true },
        commercialInsurance: { expiryDate: futureDate, verified: true },
        fitnessCertificate: { expiryDate: futureDate, verified: true },
      },
    });
    assert.strictEqual(expiredDriver.hasValidDocuments(), false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Dispatch Engine, Driver Presence Freshness & Strict Vehicle Category Segregation
// ─────────────────────────────────────────────────────────────────────────────
describe('3. Dispatch Engine, Driver Presence Freshness & Strict Vehicle Category Segregation', () => {
  const pickup = { latitude: 22.7196, longitude: 75.8577, address: 'Rajwada, Indore' };

  test('3.1 Strict vehicleCategory segregation: Bike request matches only Bike drivers', async () => {
    const bikeDriverId = new mongoose.Types.ObjectId();
    const scooterDriverId = new mongoose.Types.ObjectId();
    const cabDriverId = new mongoose.Types.ObjectId();

    const bikeRide = {
      _id: new mongoose.Types.ObjectId(),
      vehicleCategory: 'BIKE',
      pickup,
      rejectedDrivers: [],
      preferences: { womenDriverPreference: false },
    };

    const origDriverFind = DriverProfile.find;
    DriverProfile.find = (query) => {
      assert.strictEqual(query.vehicleCategory, 'BIKE');
      return {
        populate: () =>
          Promise.resolve([
            {
              _id: new mongoose.Types.ObjectId(),
              user: { _id: bikeDriverId, name: 'Ramesh Bike', phone: '9826011111', role: 'driver', isActive: true },
              vehicleCategory: 'BIKE',
              vehicleNumber: 'MP-09-BK-1111',
              twoHelmetsVerified: true,
              isAvailable: true,
              rating: 4.8,
              totalTrips: 150,
              acceptanceRate: 0.95,
              cancellationRate: 0.02,
              lastSeenAt: new Date(),
              currentLocation: { latitude: 22.721, longitude: 75.859 },
              verificationStatus: 'APPROVED',
              hasValidDocuments: () => true,
            },
          ]),
      };
    };

    try {
      const candidates = await matchingService.rankDriversForRide(bikeRide);
      assert.strictEqual(candidates.length, 1);
      assert.strictEqual(candidates[0].vehicleCategory, 'BIKE');
      assert.strictEqual(candidates[0].driverName, 'Ramesh Bike');
    } finally {
      DriverProfile.find = origDriverFind;
    }
  });

  test('3.2 Strict vehicleCategory segregation: Scooter request matches only Scooter drivers', async () => {
    const scooterDriverId = new mongoose.Types.ObjectId();

    const scooterRide = {
      _id: new mongoose.Types.ObjectId(),
      vehicleCategory: 'SCOOTER',
      pickup,
      rejectedDrivers: [],
      preferences: { womenDriverPreference: false },
    };

    const origDriverFind = DriverProfile.find;
    DriverProfile.find = (query) => {
      assert.strictEqual(query.vehicleCategory, 'SCOOTER');
      return {
        populate: () =>
          Promise.resolve([
            {
              _id: new mongoose.Types.ObjectId(),
              user: { _id: scooterDriverId, name: 'Sunita Scooter', phone: '9826022222', role: 'driver', isActive: true },
              vehicleCategory: 'SCOOTER',
              vehicleNumber: 'MP-09-SC-2222',
              twoHelmetsVerified: true,
              isAvailable: true,
              rating: 4.9,
              totalTrips: 210,
              acceptanceRate: 0.98,
              cancellationRate: 0.01,
              lastSeenAt: new Date(),
              currentLocation: { latitude: 22.721, longitude: 75.859 },
              verificationStatus: 'APPROVED',
              hasValidDocuments: () => true,
            },
          ]),
      };
    };

    try {
      const candidates = await matchingService.rankDriversForRide(scooterRide);
      assert.strictEqual(candidates.length, 1);
      assert.strictEqual(candidates[0].vehicleCategory, 'SCOOTER');
      assert.strictEqual(candidates[0].driverName, 'Sunita Scooter');
    } finally {
      DriverProfile.find = origDriverFind;
    }
  });

  test('3.3 Two-wheeler safety gate: Rejects drivers without verified dual helmets', async () => {
    const driverId = new mongoose.Types.ObjectId();
    const bikeRide = {
      _id: new mongoose.Types.ObjectId(),
      vehicleCategory: 'BIKE',
      pickup,
      rejectedDrivers: [],
      preferences: { womenDriverPreference: false },
    };

    const origDriverFind = DriverProfile.find;
    DriverProfile.find = () => ({
      populate: () =>
        Promise.resolve([
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: driverId, name: 'No Helmet Driver', phone: '9826033333', role: 'driver', isActive: true },
            vehicleCategory: 'BIKE',
            vehicleNumber: 'MP-09-BK-3333',
            twoHelmetsVerified: false, // VIOLATION
            isAvailable: true,
            rating: 4.5,
            lastSeenAt: new Date(),
            currentLocation: { latitude: 22.721, longitude: 75.859 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
        ]),
    });

    try {
      const candidates = await matchingService.rankDriversForRide(bikeRide);
      assert.strictEqual(candidates.length, 0, 'Driver without dual helmets must be excluded');
    } finally {
      DriverProfile.find = origDriverFind;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Women-Commuter Preference Prioritization & Graceful Fallback (Scooter Taxi)
// ─────────────────────────────────────────────────────────────────────────────
describe('4. Women-Commuter Preference Prioritization & Graceful Fallback', () => {
  const pickup = { latitude: 22.7196, longitude: 75.8577, address: 'Palasia Square, Indore' };

  test('4.1 Prioritizes female scooter driver to rank 1 when womenDriverPreference is enabled', async () => {
    const maleDriverId = new mongoose.Types.ObjectId();
    const femaleDriverId = new mongoose.Types.ObjectId();

    const scooterRide = {
      _id: new mongoose.Types.ObjectId(),
      vehicleCategory: 'SCOOTER',
      pickup,
      rejectedDrivers: [],
      preferences: { womenDriverPreference: true },
    };

    const origDriverFind = DriverProfile.find;
    DriverProfile.find = () => ({
      populate: () =>
        Promise.resolve([
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: maleDriverId, name: 'Rahul Male (Closer)', phone: '9826044441', role: 'driver', isActive: true },
            vehicleCategory: 'SCOOTER',
            vehicleNumber: 'MP-09-SC-4441',
            driverGender: 'MALE',
            twoHelmetsVerified: true,
            isAvailable: true,
            rating: 4.9,
            lastSeenAt: new Date(),
            currentLocation: { latitude: 22.7198, longitude: 75.8578 }, // ~50m away
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: femaleDriverId, name: 'Pooja Female (Further)', phone: '9826044442', role: 'driver', isActive: true },
            vehicleCategory: 'SCOOTER',
            vehicleNumber: 'MP-09-SC-4442',
            driverGender: 'FEMALE',
            twoHelmetsVerified: true,
            isAvailable: true,
            rating: 4.8,
            lastSeenAt: new Date(),
            currentLocation: { latitude: 22.724, longitude: 75.862 }, // ~700m away
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
        ]),
    });

    try {
      const candidates = await matchingService.rankDriversForRide(scooterRide);
      assert.strictEqual(candidates.length, 2);
      // Even though Rahul is closer, Pooja is female and must be prioritized at Rank 1
      assert.strictEqual(candidates[0].driverName, 'Pooja Female (Further)');
      assert.strictEqual(candidates[0].isPreferredGenderMatch, true);
      assert.strictEqual(candidates[1].driverName, 'Rahul Male (Closer)');
      assert.strictEqual(candidates[1].isPreferredGenderMatch, false);
    } finally {
      DriverProfile.find = origDriverFind;
    }
  });

  test('4.2 Gracefully falls back to available drivers when no female driver is within range', async () => {
    const maleDriverId = new mongoose.Types.ObjectId();

    const scooterRide = {
      _id: new mongoose.Types.ObjectId(),
      vehicleCategory: 'SCOOTER',
      pickup,
      rejectedDrivers: [],
      preferences: { womenDriverPreference: true },
    };

    const origDriverFind = DriverProfile.find;
    DriverProfile.find = () => ({
      populate: () =>
        Promise.resolve([
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: maleDriverId, name: 'Amit Male', phone: '9826055551', role: 'driver', isActive: true },
            vehicleCategory: 'SCOOTER',
            vehicleNumber: 'MP-09-SC-5551',
            driverGender: 'MALE',
            twoHelmetsVerified: true,
            isAvailable: true,
            rating: 4.7,
            lastSeenAt: new Date(),
            currentLocation: { latitude: 22.721, longitude: 75.859 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
        ]),
    });

    try {
      const candidates = await matchingService.rankDriversForRide(scooterRide);
      assert.strictEqual(candidates.length, 1);
      assert.strictEqual(candidates[0].driverName, 'Amit Male');
      assert.strictEqual(candidates[0].isPreferredGenderMatch, false);
      // Dispatch continues smoothly without failing or throwing error
    } finally {
      DriverProfile.find = origDriverFind;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Pre-Ride Verification, Controlled Temporary Lockout & Passenger OTP Recovery
// ─────────────────────────────────────────────────────────────────────────────
describe('5. Pre-Ride Verification, Controlled Temporary Lockout & Passenger OTP Recovery', () => {
  const rideId = new mongoose.Types.ObjectId();
  const passengerUserId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();
  const validOtp = '4829';

  test('5.1 Pre-ride 4-digit OTP is shielded from Driver view and visible to Passenger', () => {
    const ride = new RideRequest({
      passenger: passengerUserId,
      vehicleCategory: 'BIKE',
      pickup: { address: 'Indore Junction' },
      destination: { address: 'Bhawarkua' },
      estimatedFare: 45,
      rideOtp: validOtp,
      matchedDriver: driverUserId,
    });

    const passengerView = ride.toSafeObject({ user: { _id: passengerUserId, role: 'passenger' } });
    assert.strictEqual(passengerView.rideOtp, validOtp, 'Passenger must see OTP');

    const driverView = ride.toSafeObject({ user: { _id: driverUserId, role: 'driver' } });
    assert.strictEqual(driverView.rideOtp, undefined, 'Driver must NEVER see OTP');
  });

  test('5.2 Valid OTP advances ride to IN_PROGRESS and clears attempts', async () => {
    const mockRide = {
      _id: rideId,
      status: RIDE_STATUS.ARRIVING,
      matchedDriver: { _id: driverUserId, role: 'driver' },
      rideOtp: validOtp,
      otpAttempts: 1,
      otpVerified: false,
      save: () => Promise.resolve(),
      toSafeObject: () => ({ status: RIDE_STATUS.IN_PROGRESS, otpVerified: true }),
    };

    const origRideFindById = RideRequest.findById;
    RideRequest.findById = () => ({
      populate: () => Promise.resolve(mockRide),
    });

    try {
      const res = await rideService.transitionRideStatus(
        rideId.toString(),
        driverUserId.toString(),
        RIDE_STATUS.IN_PROGRESS,
        { otp: validOtp },
      );
      assert.strictEqual(mockRide.otpVerified, true);
      assert.strictEqual(mockRide.otpAttempts, 0);
      assert.strictEqual(mockRide.otpLockedUntil, null);
    } finally {
      RideRequest.findById = origRideFindById;
    }
  });

  test('5.3 Incorrect OTP increments attempts and throws ERR_INVALID_OTP', async () => {
    const mockRide = {
      _id: rideId,
      status: RIDE_STATUS.ARRIVING,
      matchedDriver: { _id: driverUserId, role: 'driver' },
      rideOtp: validOtp,
      otpAttempts: 0,
      save: () => Promise.resolve(),
    };

    const origRideFindById = RideRequest.findById;
    RideRequest.findById = () => ({
      populate: () => Promise.resolve(mockRide),
    });

    try {
      let threw = false;
      try {
        await rideService.transitionRideStatus(
          rideId.toString(),
          driverUserId.toString(),
          RIDE_STATUS.IN_PROGRESS,
          { otp: '0000' },
        );
      } catch (err) {
        threw = true;
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_INVALID_OTP');
      }
      assert.ok(threw);
      assert.strictEqual(mockRide.otpAttempts, 1);
    } finally {
      RideRequest.findById = origRideFindById;
    }
  });

  test('5.4 Reaching 3 failed attempts activates temporary 2-minute lockout', async () => {
    const mockRide = {
      _id: rideId,
      status: RIDE_STATUS.ARRIVING,
      matchedDriver: { _id: driverUserId, role: 'driver' },
      rideOtp: validOtp,
      otpAttempts: 2, // 2 prior failed attempts
      save: () => Promise.resolve(),
    };

    const origRideFindById = RideRequest.findById;
    RideRequest.findById = () => ({
      populate: () => Promise.resolve(mockRide),
    });

    try {
      let threw = false;
      try {
        await rideService.transitionRideStatus(
          rideId.toString(),
          driverUserId.toString(),
          RIDE_STATUS.IN_PROGRESS,
          { otp: '1111' }, // 3rd wrong attempt
        );
      } catch (err) {
        threw = true;
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_OTP_ATTEMPTS_EXCEEDED');
      }
      assert.ok(threw);
      assert.strictEqual(mockRide.otpAttempts, 3);
      assert.ok(mockRide.otpLockedUntil instanceof Date);
      assert.ok(mockRide.otpLockedUntil.getTime() > Date.now());
    } finally {
      RideRequest.findById = origRideFindById;
    }
  });

  test('5.5 Active lockout blocks further attempts with ERR_OTP_TEMPORARY_LOCKOUT', async () => {
    const mockRide = {
      _id: rideId,
      status: RIDE_STATUS.ARRIVING,
      matchedDriver: { _id: driverUserId, role: 'driver' },
      rideOtp: validOtp,
      otpAttempts: 3,
      otpLockedUntil: new Date(Date.now() + 90 * 1000), // 90 seconds remaining
      save: () => Promise.resolve(),
    };

    const origRideFindById = RideRequest.findById;
    RideRequest.findById = () => ({
      populate: () => Promise.resolve(mockRide),
    });

    try {
      let threw = false;
      try {
        await rideService.transitionRideStatus(
          rideId.toString(),
          driverUserId.toString(),
          RIDE_STATUS.IN_PROGRESS,
          { otp: '2222' },
        );
      } catch (err) {
        threw = true;
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_OTP_TEMPORARY_LOCKOUT');
      }
      assert.ok(threw);
    } finally {
      RideRequest.findById = origRideFindById;
    }
  });

  test('5.6 Passenger recoverRideOtp resets lockout, generates fresh OTP and resets attempts', async () => {
    let savedRide = null;
    const mockRide = {
      _id: rideId,
      passenger: passengerUserId,
      status: RIDE_STATUS.ARRIVING,
      rideOtp: 'OLD_OTP',
      otpAttempts: 3,
      otpLockedUntil: new Date(Date.now() + 100000),
      save: function () {
        savedRide = this;
        return Promise.resolve();
      },
      toSafeObject: function () {
        return {
          id: this._id,
          rideOtp: this.rideOtp,
          otpAttempts: this.otpAttempts,
          otpLockedUntil: this.otpLockedUntil,
          otpRecoveredAt: this.otpRecoveredAt,
        };
      },
    };

    const origRideFindById = RideRequest.findById;
    RideRequest.findById = () => Promise.resolve(mockRide);

    try {
      const recovered = await rideService.recoverRideOtp(rideId.toString(), passengerUserId.toString());
      assert.ok(recovered);
      assert.notStrictEqual(recovered.rideOtp, 'OLD_OTP');
      assert.strictEqual(recovered.rideOtp.length, 4);
      assert.strictEqual(mockRide.otpAttempts, 0);
      assert.strictEqual(mockRide.otpLockedUntil, null);
      assert.ok(mockRide.otpRecoveredAt instanceof Date);
    } finally {
      RideRequest.findById = origRideFindById;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. In-Ride Telemetry Tracking, Trip Completion & Cash Settlement
// ─────────────────────────────────────────────────────────────────────────────
describe('6. In-Ride Telemetry Tracking, Trip Completion & Cash Settlement', () => {
  const rideId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();

  test('6.1 Records driver GPS heartbeat coordinates during two-wheeler trip', async () => {
    const mockProfile = {
      _id: new mongoose.Types.ObjectId(),
      user: driverUserId,
      vehicleCategory: 'BIKE',
      currentLocation: {},
      save: () => Promise.resolve(),
      toSafeObject: () => ({ vehicleCategory: 'BIKE' }),
    };

    const origDriverFindOne = DriverProfile.findOne;
    DriverProfile.findOne = () => Promise.resolve(mockProfile);

    try {
      const result = await rideService.updateDriverLiveLocation(driverUserId.toString(), {
        latitude: 22.7205,
        longitude: 75.8585,
        accuracy: 10.5,
        clientTimestamp: Date.now(),
      });

      assert.strictEqual(result.latitude, 22.7205);
      assert.strictEqual(result.longitude, 75.8585);
      assert.strictEqual(result.accuracy, 10.5);
    } finally {
      DriverProfile.findOne = origDriverFindOne;
    }
  });

  test('6.2 Completes trip and settles cash under DEC-001 (driver keeps 100% of tariff)', () => {
    const settlement = paymentService.recordCashTripSettlement({
      rideId: rideId.toString(),
      driverId: driverUserId.toString(),
      collectedAmount: 67,
      platformFeeRate: 0.0,
    });

    assert.strictEqual(settlement.grossCollected, 67);
    assert.strictEqual(settlement.platformFee, 0);
    assert.strictEqual(settlement.driverNetEarnings, 67);
    assert.strictEqual(settlement.status, 'SETTLED');
    assert.strictEqual(settlement.currency, 'INR');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Cancellation Matrix: Passenger Grace Windows, Driver Cancellation & Terminal Locks
// ─────────────────────────────────────────────────────────────────────────────
describe('7. Cancellation Matrix & Terminal Locks', () => {
  const passengerUserId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();

  test('7.1 Passenger can cancel two-wheeler ride when in REQUESTED status without penalty', () => {
    const bikeRide = new RideRequest({
      passenger: passengerUserId,
      vehicleCategory: 'BIKE',
      pickup: { address: 'Palasia' },
      destination: { address: 'Bhawarkua' },
      estimatedDistance: 5.0,
      estimatedDuration: 15,
      estimatedFare: 67,
      status: RIDE_STATUS.REQUESTED,
    });
    assert.strictEqual(bikeRide.canBeCancelled(), true);

    const scooterRide = new RideRequest({
      passenger: passengerUserId,
      vehicleCategory: 'SCOOTER',
      pickup: { address: 'Rajwada' },
      destination: { address: 'Geeta Bhawan' },
      estimatedDistance: 4.0,
      estimatedDuration: 12,
      estimatedFare: 50,
      status: RIDE_STATUS.REQUESTED,
    });
    assert.strictEqual(scooterRide.canBeCancelled(), true);
  });

  test('7.2 Driver may cancel two-wheeler in ACCEPTED or ARRIVING with reason', () => {
    const acceptedRide = new RideRequest({
      passenger: passengerUserId,
      matchedDriver: driverUserId,
      vehicleCategory: 'BIKE',
      status: RIDE_STATUS.ARRIVING,
    });
    assert.strictEqual(acceptedRide.canBeCancelledByDriver(), true);
  });

  test('7.3 Terminal lock: Cannot cancel or modify ride after IN_PROGRESS or COMPLETED', () => {
    const inProgressRide = new RideRequest({
      passenger: passengerUserId,
      matchedDriver: driverUserId,
      vehicleCategory: 'SCOOTER',
      status: RIDE_STATUS.IN_PROGRESS,
    });
    assert.strictEqual(inProgressRide.canBeCancelled(), false);

    const completedRide = new RideRequest({
      passenger: passengerUserId,
      matchedDriver: driverUserId,
      vehicleCategory: 'BIKE',
      status: RIDE_STATUS.COMPLETED,
    });
    assert.strictEqual(completedRide.canBeCancelled(), false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. Shared Infrastructure: Dynamic UPI QR, Webhook Replay Protection & Notification Resilience
// ─────────────────────────────────────────────────────────────────────────────
describe('8. Shared Infrastructure Hardening', () => {
  const rideId = new mongoose.Types.ObjectId();

  test('8.1 Generates NPCI-compliant UPI Dynamic QR string with rideId reference', () => {
    const upiResult = paymentService.generateUpiDynamicQrString({
      rideId: rideId.toString(),
      amount: 45.0,
      merchantVpa: 'movex.indore@bank',
      merchantName: 'MOVEX Indore',
    });

    assert.ok(upiResult.upiString);
    assert.ok(upiResult.upiString.startsWith('upi://pay?'));
    assert.ok(upiResult.upiString.includes('pa=movex.indore%40bank'));
    assert.ok(upiResult.upiString.includes('am=45.00'));
    assert.strictEqual(upiResult.currency, 'INR');
  });

  test('8.2 Webhook Replay Protection: Rejects expired webhook timestamps (> 5 min)', () => {
    const expiredTimestamp = Date.now() - 6 * 60 * 1000; // 6 minutes ago
    assert.throws(
      () => {
        paymentService.handlePaymentWebhook({
          event: { id: 'evt_expired_1', type: 'PAYMENT_CAPTURED' },
          signature: 'dummy_sig',
          timestamp: expiredTimestamp,
        });
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_WEBHOOK_TIMESTAMP_EXPIRED');
        return true;
      },
    );
  });

  test('8.3 Webhook Replay Protection: Deduplicates previously processed webhook event IDs', () => {
    paymentService.resetProcessedWebhookIds();
    const eventId = 'evt_test_dedup_1001';

    const firstCall = paymentService.handlePaymentWebhook({
      event: { id: eventId, type: 'PAYMENT_CAPTURED' },
      signature: 'dummy_sig',
      timestamp: Date.now(),
    });
    assert.strictEqual(firstCall.received, true);

    // Replay attempt with same event ID
    const replayCall = paymentService.handlePaymentWebhook({
      event: { id: eventId, type: 'PAYMENT_CAPTURED' },
      signature: 'dummy_sig',
      timestamp: Date.now(),
    });
    assert.strictEqual(replayCall.deduplicated, true);
    assert.strictEqual(replayCall.status, 'ALREADY_PROCESSED');
  });

  test('8.4 Notification Resilience: Degrades gracefully to in-app socket when external gateway fails', async () => {
    const receipt = await notificationService.sendPassengerStatusUpdate({
      passengerId: 'p_101',
      rideId: rideId.toString(),
      status: 'ACCEPTED',
      simulateFailure: true, // Simulates SMS gateway outage
    });

    assert.strictEqual(receipt.success, true);
    assert.strictEqual(receipt.fallbackActivated, true);
    assert.ok(receipt.channels.includes('IN_APP_SOCKET'));
    assert.ok(receipt.warning.includes('safely degraded to in-app notification'));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. Audit Trail Tamper-Evidence: PII Masking & SHA-256 Hash Chaining
// ─────────────────────────────────────────────────────────────────────────────
describe('9. Audit Trail Tamper-Evidence: PII Masking & SHA-256 Hash Chaining', () => {
  beforeEach(() => {
    auditService.resetAuditLogs();
  });

  test('9.1 PII Masking: Redacts Indian mobile numbers and email addresses', () => {
    const maskedPhone = auditService.maskPii('Driver mobile is 9826012345, please call.');
    assert.strictEqual(maskedPhone, 'Driver mobile is +91 982****345, please call.');

    const maskedEmail = auditService.maskPii('Passenger email: alok.singh@example.com for receipt.');
    assert.ok(maskedEmail.includes('***'));
    assert.strictEqual(maskedEmail.includes('alok.singh'), false);
    assert.ok(maskedEmail.includes('@example.com'));
  });

  test('9.2 Cryptographic Hash Chaining: Produces verifiable SHA-256 tamper-evident log chain', () => {
    const rideId = new mongoose.Types.ObjectId();
    const entry1 = auditService.logStateTransition({
      rideId: rideId.toString(),
      fromState: 'REQUESTED',
      toState: 'MATCHING',
      actor: { id: 'u1', role: 'system' },
      details: 'Started matching for driver 9826011111',
    });

    const entry2 = auditService.logStateTransition({
      rideId: rideId.toString(),
      fromState: 'MATCHING',
      toState: 'ACCEPTED',
      actor: { id: 'd1', role: 'driver' },
      details: 'Driver accepted ride',
    });

    assert.strictEqual(entry1.prevHash, '0'.repeat(64));
    assert.strictEqual(entry2.prevHash, entry1.hash);
    assert.ok(entry1.hash && entry1.hash.length === 64);
    assert.ok(entry2.hash && entry2.hash.length === 64);
    assert.ok(entry1.details.includes('+91 982****111'));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. Security Perimeter: DEMO_MODE Enforcement & DEC-001 Commission Invariants
// ─────────────────────────────────────────────────────────────────────────────
describe('10. Security Perimeter & Governance Invariants', () => {
  test('10.1 DEMO_MODE=true invariant is enforced across environment', () => {
    assert.strictEqual(config.demoMode, true);
    assert.strictEqual(process.env.DEMO_MODE, 'true');
  });

  test('10.2 Public ride creation blocks live bookings under DEMO_MODE', async () => {
    const { createRide } = await import('../src/controllers/rideController.js');

    const req = {
      user: { id: 'p_101', role: 'passenger' },
      body: {
        pickup: { address: 'Indore' },
        destination: { address: 'Dewas' },
        vehicleCategory: 'BIKE',
      },
    };
    const res = {};
    let caughtError = null;
    const next = (err) => {
      caughtError = err;
    };

    await createRide(req, res, next);
    assert.ok(caughtError);
    assert.strictEqual(caughtError.statusCode, 403);
    assert.strictEqual(caughtError.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');
  });

  test('10.3 Untrusted passenger test dispatch fields are blocked with ERR_FORBIDDEN_PARAMETER', async () => {
    const { createRide } = await import('../src/controllers/rideController.js');

    const req = {
      user: { id: 'p_101', role: 'passenger' },
      body: {
        isTestRide: true,
        targetDriver: 'd_101',
      },
    };
    let caughtError = null;
    const next = (err) => {
      caughtError = err;
    };

    await createRide(req, {}, next);
    assert.ok(caughtError);
    assert.strictEqual(caughtError.statusCode, 403);
    assert.strictEqual(caughtError.code, 'ERR_FORBIDDEN_PARAMETER');
  });
});

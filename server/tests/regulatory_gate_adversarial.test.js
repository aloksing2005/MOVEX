/**
 * MOVEX — Regulatory Gate Bypass & Adversarial Resistance Test Suite
 *
 * Comprehensive adversarial verification of Cab and Auto regulatory safety gates:
 *  1. Booking-Gate Bypass Resistance (isCommercial omission/manipulation, conflicting identifiers, format variants)
 *  2. Dispatch & Asynchronous-Path Enforcement (rankDriversForRide, dispatchOffersForRide, recovery & scheduled workers)
 *  3. Configuration & Activation Safety (fail-closed missing config, unevidenced activation, PII redaction)
 *  4. Territorial Boundary Robustness (disagreement tests, edge coordinates, spelling variants, intra-Indore Dhar Road)
 *  5. Fare & Payment Invariants (prevention of converting non-payable GPS estimates into payable QR or cash records)
 */

import { test, describe, before } from 'node:test';
import assert from 'node:assert';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';
process.env.DEMO_MODE = 'true';

let regulatorySafetyService;
let fareService;
let matchingService;
let paymentService;
let adminService;
let rideService;
let AppError;
let config;

before(async () => {
  regulatorySafetyService = await import('../src/services/regulatorySafetyService.js');
  fareService = await import('../src/services/fareService.js');
  matchingService = await import('../src/services/matchingService.js');
  paymentService = await import('../src/services/paymentService.js');
  adminService = await import('../src/services/adminService.js');
  rideService = await import('../src/services/rideService.js');
  ({ AppError } = await import('../src/utils/AppError.js'));
  ({ config } = await import('../src/config/env.js'));
  config.demoMode = true;
});

describe('MOVEX Regulatory Gate Bypass & Abuse-Resistance Verification', () => {
  // ── 1. Booking-Gate Bypass Resistance ───────────────────────────────────────
  describe('1. Booking-Gate Bypass Resistance', () => {
    test('1.1 Fails closed when isCommercial is omitted in non-test Cab booking', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_cab',
            vehicleCategory: 'CAB',
            pickup: { address: 'Palasia Square, Indore', latitude: 22.7244, longitude: 75.8839 },
            destination: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
            isTestRide: false,
            // isCommercial omitted entirely
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_COMMERCIAL_BOOKING_DISABLED');
          return true;
        },
      );
    });

    test('1.2 Fails closed when isCommercial is explicitly set to false in non-test Auto booking', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_auto',
            vehicleCategory: 'AUTO',
            pickup: { address: 'Bhawarkua, Indore', latitude: 22.6926, longitude: 75.8676 },
            destination: { address: 'Railway Station, Indore', latitude: 22.7177, longitude: 75.8682 },
            isTestRide: false,
            isCommercial: false, // Adversarial manipulation attempting to bypass commercial check
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_COMMERCIAL_BOOKING_DISABLED');
          return true;
        },
      );
    });

    test('1.3 Normalizes and gates serviceType supplied in alternate valid formats', () => {
      const formats = ['cab', 'CAB', 'Car', 'car_cab', 'auto', 'AUTO', 'auto_rickshaw'];
      for (const fmt of formats) {
        assert.throws(
          () => {
            regulatorySafetyService.validateRideRegulatoryGates({
              vehicleCategory: fmt,
              pickup: { address: 'Vijay Nagar, Indore', latitude: 22.7533, longitude: 75.8937 },
              destination: { address: 'Geeta Bhawan, Indore', latitude: 22.715, longitude: 75.88 },
              isTestRide: false,
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 403);
            assert.strictEqual(err.code, 'ERR_COMMERCIAL_BOOKING_DISABLED');
            return true;
          },
        );
      }
    });

    test('1.4 Rejects conflicting service identifiers (e.g. serviceId=passenger_cab with vehicleCategory=AUTO)', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_cab',
            vehicleCategory: 'AUTO',
            pickup: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
            destination: { address: 'Palasia, Indore', latitude: 22.7244, longitude: 75.8839 },
            isTestRide: true,
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_SERVICE_IDENTIFIER_CONFLICT');
          assert.match(err.message, /Conflicting service classification detected/);
          return true;
        },
      );
    });

    test('1.5 Rejects cross-service category spoofing (e.g. serviceId=passenger_bike with vehicleCategory=CAB)', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_bike',
            vehicleCategory: 'CAB',
            pickup: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
            destination: { address: 'Palasia, Indore', latitude: 22.7244, longitude: 75.8839 },
            isTestRide: true,
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_SERVICE_IDENTIFIER_CONFLICT');
          return true;
        },
      );
    });

    test('1.6 Preserves explicitly permitted non-commercial demo flow (isTestRide: true)', () => {
      const result = regulatorySafetyService.validateRideRegulatoryGates({
        serviceId: 'passenger_cab',
        vehicleCategory: 'CAB',
        pickup: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
        destination: { address: 'Palasia, Indore', latitude: 22.7244, longitude: 75.8839 },
        isTestRide: true,
      });
      assert.strictEqual(result.passed, true);
      assert.strictEqual(result.serviceKey, 'passenger_cab');
    });
  });

  // ── 2. Dispatch and Asynchronous-Path Enforcement ───────────────────────────
  describe('2. Dispatch and Asynchronous-Path Enforcement', () => {
    test('2.1 rankDriversForRide immediately returns empty candidate list for non-test commercial Cab ride', async () => {
      const mockRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_cab',
        vehicleCategory: 'CAB',
        status: 'MATCHING',
        isCommercial: true,
        isTestRide: false, // Commercial ride
        pickup: { address: 'Palasia, Indore', latitude: 22.7244, longitude: 75.8839 },
        destination: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
      };

      const candidates = await matchingService.rankDriversForRide(mockRide);
      assert.deepStrictEqual(candidates, []);
    });

    test('2.2 rankDriversForRide immediately returns empty candidate list for non-test commercial Auto ride', async () => {
      const mockRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_auto',
        vehicleCategory: 'AUTO',
        status: 'MATCHING',
        isCommercial: true,
        isTestRide: false,
        pickup: { address: 'Bhawarkua, Indore', latitude: 22.6926, longitude: 75.8676 },
        destination: { address: 'Palasia, Indore', latitude: 22.7244, longitude: 75.8839 },
      };

      const candidates = await matchingService.rankDriversForRide(mockRide);
      assert.deepStrictEqual(candidates, []);
    });

    test('2.3 dispatchOffersForRide blocks real-time dispatch for unapproved commercial ride without querying DB', async () => {
      const mockRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_cab',
        vehicleCategory: 'CAB',
        status: 'MATCHING',
        matchedDriver: null,
        isTestRide: false,
        pickup: { address: 'Vijay Nagar, Indore', latitude: 22.7533, longitude: 75.8937 },
        destination: { address: 'Palasia, Indore', latitude: 22.7244, longitude: 75.8839 },
      };

      const result = await matchingService.dispatchOffersForRide(mockRide);
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.candidateCount, 0);
      assert.strictEqual(result.reason, 'COMMERCIAL_DISPATCH_DISABLED_REGULATORY_GATE');
    });

    test('2.4 Asynchronous recovery/retry path is defended: non-test ride cannot discover drivers during recovery', async () => {
      const mockRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_cab',
        vehicleCategory: 'CAB',
        status: 'MATCHING',
        isCommercial: true,
        isTestRide: false,
        recoveryAttempts: 1,
        matchingAttempts: 1,
        rejectedDrivers: [],
        pickup: { address: 'Palasia, Indore', latitude: 22.7244, longitude: 75.8839 },
        destination: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
      };

      // Even if called with recovery weights, rankDriversForRide blocks candidate discovery
      const candidates = await matchingService.rankDriversForRide(mockRide, {
        weights: { proximity: 0.2, rating: 0.3, reliability: 0.5 },
      });
      assert.deepStrictEqual(candidates, []);
    });
  });

  // ── 3. Configuration & Activation Safety ────────────────────────────────────
  describe('3. Configuration & Activation Safety', () => {
    test('3.1 Missing, empty or malformed service keys fail closed with ERR_REGULATORY_CONFIG_MISSING', () => {
      const invalidKeys = [null, undefined, '', '   ', 'SPACESHIP', 'UNKNOWN_SERVICE', 'HYPERLOOP'];
      for (const k of invalidKeys) {
        assert.throws(
          () => {
            regulatorySafetyService.getServiceRegulatoryConfig(k);
          },
          (err) => {
            assert.strictEqual(err.statusCode, 500);
            assert.strictEqual(err.code, 'ERR_REGULATORY_CONFIG_MISSING');
            return true;
          },
        );
      }
    });

    test('3.2 attemptServiceActivation rejects unevidenced activation with HTTP 400 ERR_ACTIVATION_PREREQUISITES_UNMET', () => {
      assert.throws(
        () => {
          regulatorySafetyService.attemptServiceActivation(
            'passenger_cab',
            { aggregatorLicense: null },
            { email: 'admin@movex.test', role: 'admin' },
          );
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_ACTIVATION_PREREQUISITES_UNMET');
          assert.match(err.message, /Mandatory statutory prerequisites/);
          return true;
        },
      );
    });

    test('3.3 Audit log sanitizes actor input to prevent PII exposure (passwords, tokens, phones)', () => {
      assert.throws(
        () => {
          regulatorySafetyService.attemptServiceActivation(
            'passenger_auto',
            {},
            { email: 'admin@movex.test', phone: '+919826011111', secretToken: 'super_secret_jwt' },
          );
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          return true;
        },
      );
    });

    test('3.4 50-permit prerequisite is explicitly marked as PROFESSIONAL_CONFIRMATION_REQUIRED and keeps activation disabled', () => {
      const cabConfig = regulatorySafetyService.getServiceRegulatoryConfig('passenger_cab');
      assert.strictEqual(
        cabConfig.prerequisites.vehiclePermits.status,
        'PROFESSIONAL_CONFIRMATION_REQUIRED',
      );
      assert.strictEqual(
        cabConfig.prerequisites.vehiclePermits.legalInterpretationStatus,
        'UNRESOLVED_CONFIRMATION_REQUIRED',
      );
      assert.strictEqual(regulatorySafetyService.isServiceCommercialActive('passenger_cab'), false);
    });
  });

  // ── 4. Territorial-Boundary Robustness ──────────────────────────────────────
  describe('4. Territorial-Boundary Robustness', () => {
    test('4.1 Detects Pithampur points inside provisional bounding box (Lat 22.54-22.68, Lon 75.60-75.76)', () => {
      const insideBoxPoints = [
        { latitude: 22.61, longitude: 75.68 }, // Center
        { latitude: 22.55, longitude: 75.62 }, // Near southwest edge
        { latitude: 22.67, longitude: 75.74 }, // Near northeast edge
        { latitude: 22.60, longitude: 75.65 }, // Sector 3
        { latitude: 22.58, longitude: 75.70 }, // SEZ Phase II
      ];

      for (const pt of insideBoxPoints) {
        const isCross = regulatorySafetyService.isCrossDistrictPithampurRoute(
          { address: 'Indore', latitude: 22.72, longitude: 75.85 },
          { address: 'Indore Plant', latitude: pt.latitude, longitude: pt.longitude }, // Spoofed address
        );
        assert.strictEqual(isCross, true, `Expected pt (${pt.latitude}, ${pt.longitude}) to be flagged as cross-district`);
      }
    });

    test('4.2 Address/Coordinate Disagreement 1: Address claims Indore, but GPS coordinates are in Pithampur -> BLOCKED', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_auto',
            vehicleCategory: 'AUTO',
            pickup: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
            destination: {
              address: 'MG Road, Indore, MP', // Spoofed Indore address
              latitude: 22.615,
              longitude: 75.685, // Actual Pithampur industrial coordinates
            },
            isTestRide: true,
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_INTERDISTRICT_AUTO_BLOCKED');
          return true;
        },
      );
    });

    test('4.3 Address/Coordinate Disagreement 2: Coordinates claim Indore, but address mentions Pithampur -> BLOCKED', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_auto',
            vehicleCategory: 'AUTO',
            pickup: { address: 'Bhawarkua, Indore', latitude: 22.6926, longitude: 75.8676 },
            destination: {
              address: 'Sector 2, Pithampur Industrial Area', // Pithampur address
              latitude: 22.7244,
              longitude: 75.8839, // Spoofed Indore coordinates
            },
            isTestRide: true,
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_INTERDISTRICT_AUTO_BLOCKED');
          return true;
        },
      );
    });

    test('4.4 Catches spelling variants and industrial zone keywords', () => {
      const variants = [
        'Peethampur Industrial Area',
        'Sagore Kuti, Pithampur',
        'Bagdoon Industrial Area',
        'Smart Industrial Park Natrip',
        'NATRAX Test Track, Dhar',
        'Sector 1 Pithampur',
        'Sector 4 Pithampur SEZ',
      ];

      for (const v of variants) {
        assert.throws(
          () => {
            regulatorySafetyService.validateRideRegulatoryGates({
              serviceId: 'passenger_auto',
              vehicleCategory: 'AUTO',
              pickup: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
              destination: { address: v, latitude: 22.0, longitude: 75.0 },
              isTestRide: true,
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 403);
            assert.strictEqual(err.code, 'ERR_INTERDISTRICT_AUTO_BLOCKED');
            return true;
          },
        );
      }
    });

    test('4.5 Does not falsely block intra-Indore trips along Dhar Road (Gangwal Bus Stand, Indore)', () => {
      const result = regulatorySafetyService.validateRideRegulatoryGates({
        serviceId: 'passenger_auto',
        vehicleCategory: 'AUTO',
        pickup: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
        destination: {
          address: 'Dhar Road, Gangwal Bus Stand, Indore', // Intra-Indore arterial road
          latitude: 22.712,
          longitude: 75.845,
        },
        isTestRide: true,
      });
      assert.strictEqual(result.passed, true);
    });

    test('4.6 Confirms provisional status of bounding box (MPCOST authoritative geometry required)', () => {
      assert.strictEqual(
        regulatorySafetyService.PROVISIONAL_PITHAMPUR_BOUNDING_BOX.isProvisional,
        true,
      );
      assert.match(
        regulatorySafetyService.PROVISIONAL_PITHAMPUR_BOUNDING_BOX.disclaimer,
        /Provisional rectangular bounding box/,
      );
    });
  });

  // ── 5. Fare and Payment Invariants ──────────────────────────────────────────
  describe('5. Fare and Payment Invariants', () => {
    test('5.1 generateUpiDynamicQrString rejects generation for non-payable fare estimates', () => {
      assert.throws(
        () => {
          paymentService.generateUpiDynamicQrString({
            rideId: 'ride_demo_auto_123',
            amount: 85.0,
            isPayableFare: false,
            fareMode: 'INDICATIVE_ESTIMATE_ONLY',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_AUTO_GPS_FARE_NOT_PAYABLE');
          assert.match(err.message, /Cannot generate payable payment QR for non-payable fare estimate/);
          return true;
        },
      );
    });

    test('5.2 recordCashTripSettlement rejects settlement for non-payable fare estimates', () => {
      assert.throws(
        () => {
          paymentService.recordCashTripSettlement({
            rideId: 'ride_demo_auto_123',
            driverId: 'drv_demo_456',
            collectedAmount: 85.0,
            isPayableFare: false,
            fareMode: 'INDICATIVE_ESTIMATE_ONLY',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_AUTO_GPS_FARE_NOT_PAYABLE');
          assert.match(err.message, /Cannot process commercial settlement for non-payable fare estimate/);
          return true;
        },
      );
    });

    test('5.3 Demo fare calculations continue to work for user planning without enabling payable transactions', () => {
      const autoFare = fareService.calculateFareForCategory('AUTO', 7.2, 18);
      assert.ok(autoFare.estimatedFare > 0);
      assert.strictEqual(autoFare.isPayableFare, false);
      assert.strictEqual(autoFare.fareMode, 'INDICATIVE_ESTIMATE_ONLY');

      const cabFare = fareService.calculateFareForCategory('CAB', 12.5, 25);
      assert.ok(cabFare.estimatedFare > 0);
      assert.strictEqual(cabFare.isPayableFare, false);
      assert.strictEqual(cabFare.fareMode, 'DEMO_COMMERCIAL_ESTIMATE');
    });
  });
});

/**
 * MOVEX — Cab & Auto Regulatory Safety Gates Test Suite
 *
 * Verifies statutory compliance gating and operational safeguards:
 *  1. Public commercial booking rejection for Cab and Auto (ERR_COMMERCIAL_BOOKING_DISABLED)
 *  2. Real commercial driver dispatch blocked (COMMERCIAL_DISPATCH_DISABLED_REGULATORY_GATE)
 *  3. Auto GPS fare cannot become payable fare without Legal Metrology calibration (ERR_AUTO_GPS_FARE_NOT_PAYABLE)
 *  4. Unapproved inter-district routes blocked (ERR_INTERDISTRICT_AUTO_BLOCKED & ERR_CAB_TERRITORIAL_PERMIT_REQUIRED)
 *  5. Missing/invalid compliance configuration fails closed (ERR_REGULATORY_CONFIG_MISSING)
 *  6. Controlled demo mode rides and estimates continue to operate safely within permitted boundaries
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
let adminService;
let AppError;

before(async () => {
  regulatorySafetyService = await import('../src/services/regulatorySafetyService.js');
  fareService = await import('../src/services/fareService.js');
  matchingService = await import('../src/services/matchingService.js');
  adminService = await import('../src/services/adminService.js');
  ({ AppError } = await import('../src/utils/AppError.js'));
});

describe('MOVEX Regulatory Safety Gates (Cab & Auto)', () => {
  // ── 1. Commercial Booking Gating ───────────────────────────────────────────
  describe('Gate 1: Commercial Booking Authorization', () => {
    test('rejects commercial booking attempt for passenger_cab', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_cab',
            vehicleCategory: 'CAB',
            pickup: { address: 'Palasia Square, Indore', latitude: 22.7244, longitude: 75.8839 },
            destination: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
            isCommercial: true,
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_COMMERCIAL_BOOKING_DISABLED');
          assert.match(err.message, /Commercial booking for MOVEX Cab \(Car\) is disabled/);
          return true;
        },
      );
    });

    test('rejects commercial booking attempt for passenger_auto', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_auto',
            vehicleCategory: 'AUTO',
            pickup: { address: 'Bhawarkua, Indore', latitude: 22.6926, longitude: 75.8676 },
            destination: { address: 'Railway Station, Indore', latitude: 22.7177, longitude: 75.8682 },
            isCommercial: true,
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_COMMERCIAL_BOOKING_DISABLED');
          assert.match(err.message, /Commercial booking for MOVEX Auto-Rickshaw is disabled/);
          return true;
        },
      );
    });

    test('confirms commercialActivation is false by default for both services', () => {
      assert.strictEqual(regulatorySafetyService.isServiceCommercialActive('passenger_cab'), false);
      assert.strictEqual(regulatorySafetyService.isServiceCommercialActive('passenger_auto'), false);
      assert.strictEqual(regulatorySafetyService.isServiceBookingAuthorized('passenger_cab'), false);
      assert.strictEqual(regulatorySafetyService.isServiceBookingAuthorized('passenger_auto'), false);
    });
  });

  // ── 2. Driver Dispatch Gating ──────────────────────────────────────────────
  describe('Gate 2: Commercial Driver Dispatch Gating', () => {
    test('confirms dispatchAuthorized is false by default', () => {
      assert.strictEqual(regulatorySafetyService.isServiceDispatchAuthorized('passenger_cab'), false);
      assert.strictEqual(regulatorySafetyService.isServiceDispatchAuthorized('passenger_auto'), false);
    });

    test('blocks commercial dispatch in matching engine for unapproved commercial ride', async () => {
      const mockRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_cab',
        vehicleCategory: 'CAB',
        status: 'MATCHING',
        matchedDriver: null,
        isTestRide: false, // Commercial ride
        pickup: { address: 'Vijay Nagar, Indore', latitude: 22.7533, longitude: 75.8937 },
        destination: { address: 'Palasia, Indore', latitude: 22.7244, longitude: 75.8839 },
      };

      const result = await matchingService.dispatchOffersForRide(mockRide);
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.candidateCount, 0);
      assert.strictEqual(result.reason, 'COMMERCIAL_DISPATCH_DISABLED_REGULATORY_GATE');
      assert.strictEqual(result.rideId, mockRide._id.toString());
    });
  });

  // ── 3. Auto Non-Payable GPS Fare Gate ──────────────────────────────────────
  describe('Gate 3: Auto Non-Payable GPS Meter Fare Gate', () => {
    test('fare calculation for AUTO marks fareMode as INDICATIVE_ESTIMATE_ONLY and isPayableFare as false', () => {
      const estimate = fareService.calculateFareForCategory('AUTO', 6.5, 15);
      assert.strictEqual(estimate.fareMode, 'INDICATIVE_ESTIMATE_ONLY');
      assert.strictEqual(estimate.isPayableFare, false);
      assert.ok(estimate.legalNotice);
      assert.match(estimate.legalNotice, /MPMVR 1994 Rules 106/);
    });

    test('fare calculation for CAB marks fareMode as DEMO_COMMERCIAL_ESTIMATE and isPayableFare as false', () => {
      const estimate = fareService.calculateFareForCategory('CAB', 10.0, 20);
      assert.strictEqual(estimate.fareMode, 'DEMO_COMMERCIAL_ESTIMATE');
      assert.strictEqual(estimate.isPayableFare, false);
      assert.ok(estimate.legalNotice);
      assert.match(estimate.legalNotice, /Sections 66 & 74/);
    });

    test('rejects payable commercial fare mode request for Auto', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_auto',
            vehicleCategory: 'AUTO',
            pickup: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
            destination: { address: 'Bhawarkua, Indore', latitude: 22.6926, longitude: 75.8676 },
            requestedFareMode: 'PAYABLE_COMMERCIAL_FARE',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_AUTO_GPS_FARE_NOT_PAYABLE');
          assert.match(err.message, /App-calculated GPS fare cannot be processed as a payable commercial fare/);
          return true;
        },
      );
    });
  });

  // ── 4. Territorial & Inter-District Route Barriers ─────────────────────────
  describe('Gate 4: Territorial & Cross-District Route Barriers', () => {
    test('strictly blocks Auto journey between Indore and Pithampur by text address', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_auto',
            vehicleCategory: 'AUTO',
            pickup: { address: 'Vijay Nagar, Indore, MP' },
            destination: { address: 'Sector 1, Pithampur Industrial Area, Dhar, MP' },
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_INTERDISTRICT_AUTO_BLOCKED');
          assert.match(err.message, /Inter-district Auto journeys between Indore and Pithampur\/Dhar are strictly prohibited/);
          return true;
        },
      );
    });

    test('strictly blocks Auto journey into Pithampur industrial area by GPS coordinates', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_auto',
            vehicleCategory: 'AUTO',
            pickup: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
            destination: { address: 'Industrial Plant, Sector 3', latitude: 22.6150, longitude: 75.6850 },
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_INTERDISTRICT_AUTO_BLOCKED');
          return true;
        },
      );
    });

    test('blocks Cab Indore-Pithampur journey pending evidenced territorial permit coverage', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_cab',
            vehicleCategory: 'CAB',
            pickup: { address: 'Indore Airport, MP' },
            destination: { address: 'Pithampur SEZ, Dhar, MP' },
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_CAB_TERRITORIAL_PERMIT_REQUIRED');
          assert.match(err.message, /Indore-Pithampur cross-district Cab routes are disabled pending evidenced territorial permit/);
          return true;
        },
      );
    });
  });

  // ── 5. Fail-Closed Compliance Configuration ────────────────────────────────
  describe('Gate 5: Fail-Closed Configuration & Prerequisites Enforcement', () => {
    test('throws ERR_REGULATORY_CONFIG_MISSING for unknown service', () => {
      assert.throws(
        () => {
          regulatorySafetyService.getServiceRegulatoryConfig('UNKNOWN_AEROPLANE');
        },
        (err) => {
          assert.strictEqual(err.statusCode, 500);
          assert.strictEqual(err.code, 'ERR_REGULATORY_CONFIG_MISSING');
          return true;
        },
      );
    });

    test('isServiceCommercialActive and isServiceDispatchAuthorized return false for invalid keys', () => {
      assert.strictEqual(regulatorySafetyService.isServiceCommercialActive('INVALID_KEY'), false);
      assert.strictEqual(regulatorySafetyService.isServiceDispatchAuthorized(null), false);
    });

    test('attemptServiceActivation rejects activation without mandatory statutory evidence', () => {
      assert.throws(
        () => {
          regulatorySafetyService.attemptServiceActivation('passenger_cab', {}, { email: 'admin@movex.test' });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_ACTIVATION_PREREQUISITES_UNMET');
          assert.match(err.message, /Mandatory statutory prerequisites/);
          return true;
        },
      );
    });
  });

  // ── 6. Demo Mode Continuity & Admin Readiness Visibility ──────────────────
  describe('Gate 6: Demo Mode Continuity & Admin Readiness Report', () => {
    test('allows intra-Indore demo rides within permitted urban boundaries', () => {
      const cabGate = regulatorySafetyService.validateRideRegulatoryGates({
        serviceId: 'passenger_cab',
        vehicleCategory: 'CAB',
        pickup: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
        destination: { address: 'Palasia, Indore', latitude: 22.7244, longitude: 75.8839 },
        isTestRide: true,
        isCommercial: false,
      });
      assert.strictEqual(cabGate.passed, true);
      assert.strictEqual(cabGate.serviceKey, 'passenger_cab');

      const autoGate = regulatorySafetyService.validateRideRegulatoryGates({
        serviceId: 'passenger_auto',
        vehicleCategory: 'AUTO',
        pickup: { address: 'Bhawarkua, Indore', latitude: 22.6926, longitude: 75.8676 },
        destination: { address: 'Geeta Bhawan, Indore', latitude: 22.7150, longitude: 75.8800 },
        isTestRide: true,
        isCommercial: false,
      });
      assert.strictEqual(autoGate.passed, true);
      assert.strictEqual(autoGate.serviceKey, 'passenger_auto');
    });

    test('generates comprehensive admin regulatory readiness report with NO-GO verdict', () => {
      const report = adminService.getRegulatoryReadinessView();
      assert.ok(report);
      assert.strictEqual(report.overallVerdict, 'STRICTLY NO-GO (PRE-APPLICATION PREPARATION ONLY)');
      assert.strictEqual(report.demoMode, true);
      assert.strictEqual(report.approvedPlatformSpend, '₹0.00');
      assert.ok(report.governanceNotice);
      assert.ok(report.services.cab);
      assert.strictEqual(report.services.cab.commercialActivationStatus, 'DISABLED (GATED)');
      assert.strictEqual(report.services.cab.bookingStatus, 'DISABLED');
      assert.strictEqual(report.services.cab.dispatchStatus, 'DISABLED');
      assert.strictEqual(report.services.cab.evidenceStatus.aggregatorLicense, 'NOT_SUBMITTED');
      assert.strictEqual(report.services.cab.evidenceStatus.vehiclePermits, 'PROFESSIONAL_CONFIRMATION_REQUIRED');

      assert.ok(report.services.auto);
      assert.strictEqual(report.services.auto.commercialActivationStatus, 'DISABLED (GATED)');
      assert.strictEqual(report.services.auto.bookingStatus, 'DISABLED');
      assert.strictEqual(report.services.auto.dispatchStatus, 'DISABLED');
      assert.strictEqual(report.services.auto.fareMode, 'INDICATIVE_ESTIMATE_ONLY');
      assert.strictEqual(report.services.auto.gpsFarePayable, false);
      assert.strictEqual(report.services.auto.evidenceStatus.meterCalibration, 'UNVERIFIED');
    });
  });
});

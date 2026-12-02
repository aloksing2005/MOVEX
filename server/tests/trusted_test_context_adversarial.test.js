/**
 * MOVEX — Trusted Test Context & Payment Boundary Security Verification Test Suite
 *
 * Exhaustive adversarial verification covering:
 *  1. isTestRide Trust Boundary & Client Perimeter Verification (body, query, headers, socket, conflicting flags)
 *  2. DEMO_MODE Server-Side Enforcement Audit Across Lifecycles (rides, parcels, freight, dispatch, acceptance)
 *  3. Cab & Auto Payment Boundary Invariants & Webhook Security (UPI QR, cash, non-payable invoices, demo webhooks)
 *  4. Admin Activation Evidence Workflow & Regulatory Gate Hardening (auth, boolean rejection, review separation, audit redaction)
 */

import { test, describe, before } from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';
process.env.DEMO_MODE = 'true';

let regulatorySafetyService;
let rideController;
let parcelController;
let freightController;
let matchingService;
let rideService;
let paymentService;
let adminService;
let auditService;
let authMiddleware;
let AppError;
let config;

before(async () => {
  regulatorySafetyService = await import('../src/services/regulatorySafetyService.js');
  rideController = await import('../src/controllers/rideController.js');
  parcelController = await import('../src/controllers/parcelController.js');
  freightController = await import('../src/controllers/freightController.js');
  matchingService = await import('../src/services/matchingService.js');
  rideService = await import('../src/services/rideService.js');
  paymentService = await import('../src/services/paymentService.js');
  adminService = await import('../src/services/adminService.js');
  auditService = await import('../src/services/auditService.js');
  authMiddleware = await import('../src/middleware/authMiddleware.js');
  ({ AppError } = await import('../src/utils/AppError.js'));
  ({ config } = await import('../src/config/env.js'));
  config.demoMode = true;
});

describe('MOVEX — Trusted Test Context & Payment Boundary Security Verification', () => {
  // ── 1. isTestRide Trust Boundary & Client Perimeter Verification ──────────
  describe('1. isTestRide Trust Boundary & Client Perimeter Verification', () => {
    const mockUser = { _id: new mongoose.Types.ObjectId(), id: 'pass_123', email: 'passenger@example.com', role: 'passenger' };

    test('1.1 Public ride creation rejects body.isTestRide=true with HTTP 403 ERR_FORBIDDEN_PARAMETER', async () => {
      const req = {
        headers: {},
        query: {},
        body: {
          isTestRide: true,
          serviceId: 'passenger_cab',
          pickup: { address: 'Palasia Square, Indore', latitude: 22.7244, longitude: 75.8839 },
          destination: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
        },
        user: mockUser,
      };
      let capturedError = null;
      await rideController.createRide(req, {}, (err) => { capturedError = err; });
      assert.ok(capturedError);
      assert.strictEqual(capturedError.statusCode, 403);
      assert.strictEqual(capturedError.code, 'ERR_FORBIDDEN_PARAMETER');
    });

    test('1.2 Public ride creation rejects query.isTestRide and query["is-test-ride"] with HTTP 403', async () => {
      const req1 = {
        headers: {},
        query: { isTestRide: 'true' },
        body: { serviceId: 'passenger_cab' },
        user: mockUser,
      };
      let err1 = null;
      await rideController.createRide(req1, {}, (err) => { err1 = err; });
      assert.ok(err1);
      assert.strictEqual(err1.statusCode, 403);
      assert.strictEqual(err1.code, 'ERR_FORBIDDEN_PARAMETER');

      const req2 = {
        headers: {},
        query: { 'is-test-ride': '1' },
        body: { serviceId: 'passenger_cab' },
        user: mockUser,
      };
      let err2 = null;
      await rideController.createRide(req2, {}, (err) => { err2 = err; });
      assert.ok(err2);
      assert.strictEqual(err2.statusCode, 403);
      assert.strictEqual(err2.code, 'ERR_FORBIDDEN_PARAMETER');
    });

    test('1.3 Public ride creation rejects client headers x-test-ride and is-test-ride with HTTP 403', async () => {
      const req1 = {
        headers: { 'x-test-ride': 'true' },
        query: {},
        body: { serviceId: 'passenger_cab' },
        user: mockUser,
      };
      let err1 = null;
      await rideController.createRide(req1, {}, (err) => { err1 = err; });
      assert.ok(err1);
      assert.strictEqual(err1.statusCode, 403);
      assert.strictEqual(err1.code, 'ERR_FORBIDDEN_PARAMETER');

      const req2 = {
        headers: { 'is-test-ride': 'true' },
        query: {},
        body: { serviceId: 'passenger_cab' },
        user: mockUser,
      };
      let err2 = null;
      await rideController.createRide(req2, {}, (err) => { err2 = err; });
      assert.ok(err2);
      assert.strictEqual(err2.statusCode, 403);
      assert.strictEqual(err2.code, 'ERR_FORBIDDEN_PARAMETER');
    });

    test('1.4 Public parcel creation rejects client test/commercial injection with HTTP 403', async () => {
      const req = {
        headers: { 'x-test-ride': 'true' },
        query: {},
        body: { serviceId: 'parcel_two_wheeler' },
        user: mockUser,
      };
      let capturedError = null;
      await parcelController.createParcel(req, {}, (err) => { capturedError = err; });
      assert.ok(capturedError);
      assert.strictEqual(capturedError.statusCode, 403);
      assert.strictEqual(capturedError.code, 'ERR_FORBIDDEN_PARAMETER');
    });

    test('1.5 Public freight creation rejects client test/commercial injection with HTTP 403', async () => {
      const req = {
        headers: {},
        query: { isCommercial: 'true' },
        body: { serviceId: 'freight_mini_truck' },
        user: mockUser,
      };
      let capturedError = null;
      await freightController.createFreight(req, {}, (err) => { capturedError = err; });
      assert.ok(capturedError);
      assert.strictEqual(capturedError.statusCode, 403);
      assert.strictEqual(capturedError.code, 'ERR_FORBIDDEN_PARAMETER');
    });

    test('1.6 Conflicting demo/test flags (isTestRide: true && isCommercial: true) throws HTTP 400 ERR_CONFLICTING_DEMO_FLAGS', () => {
      assert.throws(
        () => {
          regulatorySafetyService.validateRideRegulatoryGates({
            serviceId: 'passenger_cab',
            vehicleCategory: 'CAB',
            pickup: { address: 'Palasia Square, Indore', latitude: 22.7244, longitude: 75.8839 },
            destination: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
            isTestRide: true,
            isCommercial: true,
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_CONFLICTING_DEMO_FLAGS');
          return true;
        },
      );
    });

    test('1.7 Untrusted test context: isTestRide=true without trusted context throws HTTP 403 ERR_UNTRUSTED_TEST_CONTEXT', () => {
      const origEnv = process.env.NODE_ENV;
      try {
        process.env.NODE_ENV = 'production';
        assert.throws(
          () => {
            regulatorySafetyService.validateRideRegulatoryGates({
              serviceId: 'passenger_cab',
              vehicleCategory: 'CAB',
              pickup: { address: 'Palasia Square, Indore', latitude: 22.7244, longitude: 75.8839 },
              destination: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
              isTestRide: true,
              isCommercial: false,
              trustedTestContext: false,
              actor: 'PUBLIC_CLIENT_ATTEMPT',
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 403);
            assert.strictEqual(err.code, 'ERR_UNTRUSTED_TEST_CONTEXT');
            return true;
          },
        );
      } finally {
        process.env.NODE_ENV = origEnv;
      }
    });

    test('1.8 Target driver isolation: test ride candidate discovery without targetDriver returns empty []', async () => {
      const mockTestRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_cab',
        vehicleCategory: 'CAB',
        isTestRide: true,
        targetDriver: null, // Missing designated target driver
        pickup: { latitude: 22.7244, longitude: 75.8839 },
        rejectedDrivers: [],
      };

      const candidates = await matchingService.rankDriversForRide(mockTestRide);
      assert.deepStrictEqual(candidates, []);
    });
  });

  // ── 2. Complete DEMO_MODE Enforcement Audit ─────────────────────────────────
  describe('2. Complete DEMO_MODE Enforcement Audit Across Core Lifecycles', () => {
    const mockUser = { _id: new mongoose.Types.ObjectId(), id: 'pass_456', email: 'passenger@example.com', role: 'passenger' };

    test('2.1 Public ride booking is blocked server-side when DEMO_MODE=true (ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED, HTTP 403)', async () => {
      const req = {
        headers: {},
        query: {},
        body: {
          serviceId: 'passenger_cab',
          vehicleCategory: 'CAB',
          pickup: { address: 'Palasia Square, Indore', latitude: 22.7244, longitude: 75.8839 },
          destination: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8554 },
        },
        user: mockUser,
      };
      let capturedError = null;
      await rideController.createRide(req, {}, (err) => { capturedError = err; });
      assert.ok(capturedError);
      assert.strictEqual(capturedError.statusCode, 403);
      assert.strictEqual(capturedError.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');
    });

    test('2.2 Public parcel booking is blocked server-side when DEMO_MODE=true (ERR_DEMO_MODE_PUBLIC_PARCELS_DISABLED, HTTP 403)', async () => {
      const req = {
        headers: {},
        query: {},
        body: {
          serviceId: 'parcel_two_wheeler',
          pickup: { address: 'Vijay Nagar, Indore', latitude: 22.7533, longitude: 75.8937 },
          dropoff: { address: 'Palasia Square, Indore', latitude: 22.7244, longitude: 75.8839 },
        },
        user: mockUser,
      };
      let capturedError = null;
      await parcelController.createParcel(req, {}, (err) => { capturedError = err; });
      assert.ok(capturedError);
      assert.strictEqual(capturedError.statusCode, 403);
      assert.strictEqual(capturedError.code, 'ERR_DEMO_MODE_PUBLIC_PARCELS_DISABLED');
    });

    test('2.3 Public freight booking is blocked server-side when DEMO_MODE=true (ERR_DEMO_MODE_PUBLIC_FREIGHT_DISABLED, HTTP 403)', async () => {
      const req = {
        headers: {},
        query: {},
        body: {
          serviceId: 'freight_mini_truck',
          pickupLocation: { address: 'Industrial Area, Indore', latitude: 22.7196, longitude: 75.8577 },
          deliveryLocation: { address: 'Pithampur Sector 1', latitude: 22.6139, longitude: 75.6828 },
        },
        user: mockUser,
      };
      let capturedError = null;
      await freightController.createFreight(req, {}, (err) => { capturedError = err; });
      assert.ok(capturedError);
      assert.strictEqual(capturedError.statusCode, 403);
      assert.strictEqual(capturedError.code, 'ERR_DEMO_MODE_PUBLIC_FREIGHT_DISABLED');
    });

    test('2.4 Driver matching blocks commercial Cab/Auto dispatch when commercial dispatch is not authorized', async () => {
      const mockCommercialRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_cab',
        vehicleCategory: 'CAB',
        isCommercial: true,
        isTestRide: false,
        pickup: { latitude: 22.7244, longitude: 75.8839 },
        rejectedDrivers: [],
      };

      const candidates = await matchingService.rankDriversForRide(mockCommercialRide);
      assert.deepStrictEqual(candidates, []);
    });

    test('2.5 Driver acceptance blocks commercial Cab/Auto ride acceptance when commercial dispatch is not authorized', async () => {
      const { default: User } = await import('../src/models/User.js');
      const { default: DriverProfile } = await import('../src/models/DriverProfile.js');
      const { default: RideRequest, RIDE_STATUS } = await import('../src/models/RideRequest.js');

      const driverId = new mongoose.Types.ObjectId();
      const rideId = new mongoose.Types.ObjectId();

      const origUserFindById = User.findById;
      const origProfileFindOne = DriverProfile.findOne;
      const origRideFindById = RideRequest.findById;

      User.findById = () => Promise.resolve({ _id: driverId, isActive: true, role: 'driver', name: 'Authorized Driver' });
      DriverProfile.findOne = () => Promise.resolve({
        user: driverId,
        isAvailable: true,
        verificationStatus: 'APPROVED',
        hasValidDocuments: () => true,
      });
      RideRequest.findById = () => Promise.resolve({
        _id: rideId,
        status: RIDE_STATUS.MATCHING,
        serviceId: 'passenger_cab',
        vehicleCategory: 'CAB',
        isCommercial: true,
        isTestRide: false,
      });

      try {
        await assert.rejects(
          async () => {
            await rideService.acceptRideRequest(rideId.toString(), driverId.toString());
          },
          (err) => {
            assert.strictEqual(err.statusCode, 403);
            assert.strictEqual(err.code, 'ERR_COMMERCIAL_DISPATCH_DISABLED_REGULATORY_GATE');
            return true;
          },
        );
      } finally {
        User.findById = origUserFindById;
        DriverProfile.findOne = origProfileFindOne;
        RideRequest.findById = origRideFindById;
      }
    });
  });

  // ── 3. Cab & Auto Payment Boundary Invariants & Webhook Security ────────────
  describe('3. Cab and Auto Payment Boundary Invariants & Webhook Security', () => {
    test('3.1 Dynamic UPI QR generation strictly rejects Auto rides with GPS estimates (ERR_AUTO_GPS_FARE_NOT_PAYABLE)', async () => {
      const autoRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_auto',
        vehicleCategory: 'AUTO',
        estimatedFare: 65,
        fareMode: 'GPS_METER_ESTIMATE',
      };

      await assert.rejects(
        async () => {
          await paymentService.generateUpiDynamicQrString(autoRide);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_AUTO_GPS_FARE_NOT_PAYABLE');
          return true;
        },
      );
    });

    test('3.2 Dynamic UPI QR generation strictly rejects Cab rides with demo estimates (ERR_CAB_DEMO_FARE_NOT_PAYABLE)', async () => {
      const cabRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_cab',
        vehicleCategory: 'CAB',
        estimatedFare: 175,
        fareMode: 'DEMO_ESTIMATE_NON_PAYABLE',
      };

      await assert.rejects(
        async () => {
          await paymentService.generateUpiDynamicQrString(cabRide);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_CAB_DEMO_FARE_NOT_PAYABLE');
          return true;
        },
      );
    });

    test('3.3 Dynamic UPI QR generation strictly rejects rides flagged isPayable: false (ERR_FARE_NOT_PAYABLE)', async () => {
      const nonPayableRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_bike',
        vehicleCategory: 'BIKE',
        estimatedFare: 40,
        isPayable: false,
      };

      await assert.rejects(
        async () => {
          await paymentService.generateUpiDynamicQrString(nonPayableRide);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_FARE_NOT_PAYABLE');
          return true;
        },
      );
    });

    test('3.4 Cash trip settlement strictly rejects Auto rides with non-payable GPS estimates', async () => {
      const autoRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_auto',
        vehicleCategory: 'AUTO',
        estimatedFare: 65,
        fareMode: 'GPS_METER_ESTIMATE',
      };

      await assert.rejects(
        async () => {
          await paymentService.recordCashTripSettlement(autoRide, 65, new mongoose.Types.ObjectId());
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_AUTO_GPS_FARE_NOT_PAYABLE');
          return true;
        },
      );
    });

    test('3.5 Cash trip settlement strictly rejects Cab rides with non-payable demo estimates', async () => {
      const cabRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_cab',
        vehicleCategory: 'CAB',
        estimatedFare: 150,
        fareMode: 'DEMO_ESTIMATE_NON_PAYABLE',
      };

      await assert.rejects(
        async () => {
          await paymentService.recordCashTripSettlement(cabRide, 150, new mongoose.Types.ObjectId());
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_CAB_DEMO_FARE_NOT_PAYABLE');
          return true;
        },
      );
    });

    test('3.6 Invoice generation marks demo rides as non-payable with amountDue: 0 and DEMO_ESTIMATE_NON_PAYABLE status', async () => {
      const demoRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_cab',
        vehicleCategory: 'CAB',
        estimatedFare: 165,
        isTestRide: true,
        fareBreakdown: {
          baseFare: 75,
          perKmRate: 25,
          totalCustomerFare: 165,
        },
      };

      const invoice = await paymentService.generateRideInvoiceOrReceipt(demoRide);
      assert.strictEqual(invoice.isPayable, false);
      assert.strictEqual(invoice.amountDue, 0);
      assert.strictEqual(invoice.status, 'DEMO_ESTIMATE_NON_PAYABLE');
      assert.ok(invoice.nonPayableNotice);
    });

    test('3.7 Invoice generation with requirePayable: true throws HTTP 403 ERR_DEMO_INVOICE_NOT_PAYABLE for demo estimates', async () => {
      const demoRide = {
        _id: new mongoose.Types.ObjectId(),
        serviceId: 'passenger_auto',
        vehicleCategory: 'AUTO',
        estimatedFare: 80,
        isTestRide: true,
      };

      await assert.rejects(
        async () => {
          await paymentService.generateRideInvoiceOrReceipt(demoRide, { requirePayable: true });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_DEMO_INVOICE_NOT_PAYABLE');
          return true;
        },
      );
    });

    test('3.8 Payment webhook processing rejects settlement for demo rides with REJECTED_DEMO_RIDE', async () => {
      const secret = config.upiWebhookSecret || 'movex_test_webhook_secret_key_128bit';
      const eventId = `evt_${Date.now()}_${Math.random()}`;
      const payload = {
        eventId,
        rideId: new mongoose.Types.ObjectId().toString(),
        isDemoRide: true,
        amount: 150,
        currency: 'INR',
        paymentStatus: 'SUCCESS',
        timestamp: new Date().toISOString(),
      };

      const rawBody = JSON.stringify(payload);
      const signature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

      const result = await paymentService.handlePaymentWebhook({
        headers: { 'x-movex-signature': signature },
        rawBody,
        payload,
      });

      assert.strictEqual(result.received, true);
      assert.strictEqual(result.status, 'REJECTED_DEMO_RIDE');
      assert.strictEqual(result.reason, 'Settlement rejected: live payments are disabled for demo/test rides.');
    });

    test('3.9 Payment webhook processing rejects invalid/forged signature with HTTP 400 ERR_WEBHOOK_SIGNATURE_INVALID', async () => {
      const payload = {
        eventId: 'evt_adversarial_tampered',
        rideId: 'ride_123',
        amount: 200,
      };
      const rawBody = JSON.stringify(payload);
      const forgedSignature = 'bad000000000000000000000000000000000000000000000000000000000cafe';

      await assert.rejects(
        async () => {
          await paymentService.handlePaymentWebhook({
            headers: { 'x-movex-signature': forgedSignature },
            rawBody,
            payload,
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_WEBHOOK_SIGNATURE_INVALID');
          return true;
        },
      );
    });
  });

  // ── 4. Admin Activation Evidence Workflow & Regulatory Gate Security ────────
  describe('4. Admin Activation Evidence Workflow & Regulatory Gate Security', () => {
    test('4.1 Admin activation rejects unauthenticated requests with HTTP 401', async () => {
      const req = { headers: {} };
      let capturedError = null;
      await authMiddleware.protect(req, {}, (err) => { capturedError = err; });
      assert.ok(capturedError);
      assert.strictEqual(capturedError.statusCode, 401);
      assert.strictEqual(capturedError.code, 'ERR_AUTH_REQUIRED');
    });

    test('4.2 Admin activation rejects non-admin users (passenger role) with HTTP 403', () => {
      const req = { user: { role: 'passenger' } };
      let capturedError = null;
      const middleware = authMiddleware.requireRole('admin');
      middleware(req, {}, (err) => { capturedError = err; });
      assert.ok(capturedError);
      assert.strictEqual(capturedError.statusCode, 403);
      assert.strictEqual(capturedError.code, 'ERR_FORBIDDEN_ROLE');
    });

    test('4.3 Client-supplied boolean evidence (e.g. { aggregatorLicense: true }) is strictly rejected with HTTP 400', () => {
      assert.throws(
        () => {
          regulatorySafetyService.attemptServiceActivation(
            'passenger_cab',
            { aggregatorLicense: true },
            { email: 'admin@movex.in' },
          );
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_BOOLEAN_EVIDENCE_REJECTED');
          return true;
        },
      );
    });

    test('4.4 Submitting documentary evidence deposits record with SUBMITTED_PENDING_REVIEW status', () => {
      const submission = regulatorySafetyService.submitServiceEvidence(
        'passenger_cab',
        'aggregatorLicense',
        {
          documentReference: 'DOC-MP-AGG-2026-001',
          source: 'STA Madhya Pradesh',
          documentType: 'APPLICATION_ACK',
        },
        { email: 'compliance@movex.in' },
      );

      assert.strictEqual(submission.status, 'SUBMITTED_PENDING_REVIEW');
      assert.strictEqual(submission.documentReference, 'DOC-MP-AGG-2026-001');
      assert.strictEqual(submission.serviceKey, 'passenger_cab');
    });

    test('4.5 Service activation blocked when legal interpretation status is UNRESOLVED_CONFIRMATION_REQUIRED', () => {
      assert.throws(
        () => {
          regulatorySafetyService.attemptServiceActivation(
            'passenger_cab',
            {
              aggregatorLicense: {
                status: 'VERIFIED',
                verifiedBy: 'counsel@movex.in',
                reviewTimestamp: new Date().toISOString(),
                documentReference: 'LIC-2026',
              },
              vehiclePermits: {
                status: 'VERIFIED',
                verifiedBy: 'counsel@movex.in',
                reviewTimestamp: new Date().toISOString(),
                documentReference: 'PERM-2026',
                // legalInterpretationResolved omitted / not true
              },
              insurancePolicy: {
                status: 'VERIFIED',
                verifiedBy: 'broker@movex.in',
                reviewTimestamp: new Date().toISOString(),
                documentReference: 'INS-2026',
              },
              taxOpinion: {
                status: 'VERIFIED',
                verifiedBy: 'ca@movex.in',
                reviewTimestamp: new Date().toISOString(),
                documentReference: 'TAX-2026',
              },
              hubInspection: {
                status: 'VERIFIED',
                verifiedBy: 'ops@movex.in',
                reviewTimestamp: new Date().toISOString(),
                documentReference: 'HUB-2026',
              },
            },
            { email: 'admin@movex.in' },
          );
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_ACTIVATION_PREREQUISITES_UNMET');
          assert.ok(err.message.includes('UNRESOLVED_CONFIRMATION_REQUIRED'));
          return true;
        },
      );
    });

    test('4.6 Audit logging strictly redacts actor PII (phones and email handles)', () => {
      const maskedEmail = auditService.maskPii('secret.agent@movex.in');
      const maskedPhone = auditService.maskPii('+91 9876543210');
      const maskedDetails = auditService.maskPii('Customer mobile 9876543210 booked for driver john.doe@example.com');

      assert.ok(maskedEmail.includes('***'));
      assert.ok(!maskedEmail.includes('agent'));
      assert.ok(maskedEmail.endsWith('@movex.in'));
      assert.ok(!maskedPhone.includes('9876543210'));
      assert.ok(maskedPhone.includes('****'));
      assert.ok(!maskedDetails.includes('9876543210'));
      assert.ok(!maskedDetails.includes('john.doe@example.com'));
    });
  });
});

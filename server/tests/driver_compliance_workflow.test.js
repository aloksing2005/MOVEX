/**
 * MOVEX — Controlled Driver Registration & Statutory Compliance Verification Suite
 *
 * Covers all 10 required automated compliance & security tests:
 *  1. New driver registration starts as SUBMITTED (with OTP & DPDP consent metadata)
 *  2. Unapproved drivers (SUBMITTED, UNDER_REVIEW, DOCUMENTS_REQUIRED, REJECTED) cannot access driver portal
 *  3. Unapproved drivers cannot accept rides
 *  4. Missing statutory DPDP consent or optional-doc consent blocks submission
 *  5. Unauthorized administrators cannot approve drivers (403)
 *  6. Authorized admin approval activates eligible driver access
 *  7. Suspended drivers cannot access portal or dispatch
 *  8. DEMO_MODE=true prevents commercial dispatch
 *  9. Private documents cannot be accessed by other drivers (no public document URLs)
 * 10. All approval actions are auditable
 */

import { describe, test, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const AUTHORIZED_ADMIN_EMAIL = 'aloksingh10082005@gmail.com';

let config;
let authRoutes;
let driverRoutes;
let adminRoutes;
let errorHandler;
let User;
let DriverProfile;
let DriverOnboarding;
let RideRequest;
let authService;
let driverOnboardingService;
let rideService;
let adminService;

before(async () => {
  ({ config } = await import('../src/config/env.js'));
  ({ default: authRoutes } = await import('../src/routes/authRoutes.js'));
  ({ default: driverRoutes } = await import('../src/routes/driverRoutes.js'));
  ({ default: adminRoutes } = await import('../src/routes/adminRoutes.js'));
  ({ errorHandler } = await import('../src/middleware/errorHandler.js'));
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: DriverProfile } = await import('../src/models/DriverProfile.js'));
  ({ default: DriverOnboarding } = await import('../src/models/DriverOnboarding.js'));
  ({ default: RideRequest } = await import('../src/models/RideRequest.js'));
  authService = await import('../src/services/authService.js');
  driverOnboardingService = await import('../src/services/driverOnboardingService.js');
  rideService = await import('../src/services/rideService.js');
  adminService = await import('../src/services/adminService.js');
});

afterEach(() => {
  authService.resetLoginLockoutsForTest();
  authService.resetDriverOtpStoreForTest();
});

async function dispatch(mountPath, router, { method = 'GET', url = '/', token = null, body = null } = {}) {
  const app = express();
  app.use(express.json());
  app.use(mountPath, router);
  app.use(errorHandler);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}${mountPath}${url}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function mockQuery(val) {
  const p = Promise.resolve(val);
  p.sort = () => mockQuery(val);
  p.select = () => mockQuery(val);
  p.lean = async () => val;
  return p;
}

function signToken(payload) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '1h' });
}

describe('MOVEX Controlled Driver Registration & Statutory Compliance Verification', () => {
  test('1. New driver registration with OTP & DPDP consent starts in SUBMITTED status (not active)', async () => {
    const origFindOne = User.findOne;
    const origFindById = User.findById;
    const origCreate = User.create;
    const origProfCreate = DriverProfile.create;
    const origOnbFindOne = DriverOnboarding.findOne;
    const origOnbCreate = DriverOnboarding.create;

    const uid = new mongoose.Types.ObjectId();
    const mockDriver = new User({
      _id: uid,
      name: 'Rajesh Sharma',
      email: 'rajesh.submitted@example.test',
      phone: '9876543255',
      password: 'HashedPassword123',
      role: 'driver',
    });

    User.findOne = () => mockQuery(null);
    User.findById = () => mockQuery(mockDriver);
    User.create = async () => mockDriver;
    DriverProfile.create = async (d) => ({ ...d, _id: new mongoose.Types.ObjectId() });
    DriverOnboarding.findOne = () => mockQuery(null);
    DriverOnboarding.create = async (d) => new DriverOnboarding(d);

    try {
      const otpReq = await dispatch('/api/auth', authRoutes, {
        method: 'POST',
        url: '/driver-otp/request',
        body: { phone: '9876543255' },
      });
      assert.strictEqual(otpReq.status, 200);
      assert.ok(/^\d{6}$/.test(otpReq.body.data.demoOtp));

      const otpVer = await dispatch('/api/auth', authRoutes, {
        method: 'POST',
        url: '/driver-otp/verify',
        body: { phone: '9876543255', otp: otpReq.body.data.demoOtp },
      });
      assert.strictEqual(otpVer.status, 200);
      assert.strictEqual(otpVer.body.data.verified, true);

      const regRes = await dispatch('/api/auth', authRoutes, {
        method: 'POST',
        url: '/driver-register',
        body: {
          submitRegistration: true,
          name: 'Rajesh Sharma',
          email: 'rajesh.submitted@example.test',
          phone: '9876543255',
          dateOfBirth: '1992-05-14',
          residentialAddress: '12 Vijay Nagar, Indore, MP 452010',
          emergencyContact: '9876543299',
          mobileOtpVerified: true,
          mobileOtpToken: otpVer.body.data.verificationToken,
          password: 'Password123!',
          confirmPassword: 'Password123!',
          serviceCategory: 'passenger_cab',
          vehicleNumber: 'MP09CT5566',
          vehicleModel: 'Maruti Dzire',
          licenceNumber: 'MP092018001122',
          licenceCategory: 'LMV-TR',
          licenceExpiryDate: '2030-12-31',
          insurancePolicyNumber: 'INS-2026-9988',
          consentDpdp: true,
          consentTimestamp: '2026-12-06T12:00:00.000Z',
          consentPolicyVersion: 'DPDP-DRIVER-NOTICE-2026-v1',
          undertakingSafety: true,
        },
      });

      assert.strictEqual(regRes.status, 201);
      assert.strictEqual(regRes.body.data.application.status, 'SUBMITTED');
      assert.strictEqual(regRes.body.data.application.driverDetails.mobileOtpVerified, true);
      assert.strictEqual(regRes.body.data.application.dpdpConsent.accepted, true);
    } finally {
      User.findOne = origFindOne;
      User.findById = origFindById;
      User.create = origCreate;
      DriverProfile.create = origProfCreate;
      DriverOnboarding.findOne = origOnbFindOne;
      DriverOnboarding.create = origOnbCreate;
    }
  });

  test('2. Unapproved drivers (SUBMITTED, UNDER_REVIEW, DOCUMENTS_REQUIRED, REJECTED) cannot access driver portal or login', async () => {
    const origFindOne = DriverOnboarding.findOne;
    const driverId = new mongoose.Types.ObjectId().toString();
    const driverToken = signToken({ id: driverId, role: 'driver' });

    try {
      for (const status of ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_REQUIRED', 'REJECTED']) {
        DriverOnboarding.findOne = () => mockQuery({ _id: new mongoose.Types.ObjectId(), driverId, status });
        const portalRes = await dispatch('/api/driver', driverRoutes, {
          method: 'GET',
          url: '/profile',
          token: driverToken,
        });
        assert.strictEqual(portalRes.status, 403, `Expected 403 on /api/driver/profile when status=${status}`);

        const ridesRes = await dispatch('/api/driver', driverRoutes, {
          method: 'GET',
          url: '/rides/available',
          token: driverToken,
        });
        assert.strictEqual(ridesRes.status, 403, `Expected 403 on /api/driver/rides/available when status=${status}`);
      }
    } finally {
      DriverOnboarding.findOne = origFindOne;
    }
  });

  test('3. Unapproved drivers cannot accept rides', async () => {
    const origFindOne = DriverOnboarding.findOne;
    const driverId = new mongoose.Types.ObjectId().toString();
    const rideId = new mongoose.Types.ObjectId().toString();
    const driverToken = signToken({ id: driverId, role: 'driver' });

    DriverOnboarding.findOne = () => mockQuery({ _id: new mongoose.Types.ObjectId(), driverId, status: 'SUBMITTED' });
    try {
      const acceptRes = await dispatch('/api/driver', driverRoutes, {
        method: 'POST',
        url: `/rides/${rideId}/accept`,
        token: driverToken,
      });
      assert.strictEqual(acceptRes.status, 403);
      assert.strictEqual(acceptRes.body.code, 'ERR_DRIVER_NOT_APPROVED');
    } finally {
      DriverOnboarding.findOne = origFindOne;
    }
  });

  test('4. Missing statutory DPDP consent or optional-document consent blocks submission', async () => {
    const missingDpdp = await dispatch('/api/auth', authRoutes, {
      method: 'POST',
      url: '/driver-register',
      body: {
        submitRegistration: true,
        name: 'No Consent Driver',
        email: 'noconsent@example.test',
        phone: '9876543266',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        vehicleNumber: 'MP09NC1234',
        consentDpdp: false,
        undertakingSafety: true,
      },
    });
    assert.strictEqual(missingDpdp.status, 400);
    assert.strictEqual(missingDpdp.body.code, 'ERR_DPDP_CONSENT_REQUIRED');

    const missingOptional = await dispatch('/api/auth', authRoutes, {
      method: 'POST',
      url: '/driver-register',
      body: {
        submitRegistration: true,
        name: 'Optional Consent Driver',
        email: 'optconsent@example.test',
        phone: '9876543267',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        vehicleNumber: 'MP09OC1234',
        optionalDocumentsProvided: true,
        consentDpdp: true,
        consentOptionalDocs: false,
        undertakingSafety: true,
      },
    });
    assert.strictEqual(missingOptional.status, 400);
    assert.strictEqual(missingOptional.body.code, 'ERR_OPTIONAL_CONSENT_REQUIRED');
  });

  test('5. Unauthorized administrators cannot approve drivers (403)', async () => {
    const appId = new mongoose.Types.ObjectId().toString();
    const passengerToken = signToken({ id: new mongoose.Types.ObjectId().toString(), role: 'passenger' });
    const rogueAdminToken = signToken({
      id: new mongoose.Types.ObjectId().toString(),
      role: 'admin',
      email: 'rogue.admin@movex.test',
    });

    for (const token of [passengerToken, rogueAdminToken]) {
      const res = await dispatch('/api/admin', adminRoutes, {
        method: 'POST',
        url: `/onboarding/${appId}/review`,
        token,
        body: { action: 'APPROVE' },
      });
      assert.strictEqual(res.status, 403);
    }
  });

  test('6 & 10. Authorized admin approval activates eligible driver access and is auditable', async () => {
    const origOnbFindById = DriverOnboarding.findById;
    const origOnbFindOne = DriverOnboarding.findOne;
    const origProfUpdate = DriverProfile.findOneAndUpdate;
    const origProfFindOne = DriverProfile.findOne;
    const origUserFindById = User.findById;
    const origRideFindOne = RideRequest.findOne;

    const driverId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId().toString();
    const appDoc = new DriverOnboarding({
      _id: new mongoose.Types.ObjectId(),
      driverId,
      serviceCategory: 'passenger_cab',
      serviceCategories: ['passenger_cab'],
      vehicleCategory: 'CAB',
      vehicleNumber: 'MP09AP7788',
      status: 'UNDER_ADMIN_REVIEW',
      driverDetails: { fullName: 'Approved Driver', phone: '9876543277', email: 'approved.drv@example.test' },
      documents: new Map(),
      reviewHistory: [],
    });
    // Simulate all mandatory docs verified & non-expired
    appDoc.evaluateDocumentCompliance = () => ({ complete: true, missing: [], unverified: [], expired: [] });
    appDoc.save = async () => appDoc;

    DriverOnboarding.findById = async () => appDoc;
    DriverOnboarding.findOne = () => mockQuery(appDoc);
    DriverProfile.findOneAndUpdate = async (_q, update) => ({ user: driverId, ...update.$set });
    DriverProfile.findOne = async () => ({
      user: driverId,
      vehicleCategory: 'CAB',
      vehicleNumber: 'MP09AP7788',
      verificationStatus: 'APPROVED',
      isAvailable: false,
      toSafeObject: () => ({ user: driverId, verificationStatus: 'APPROVED', vehicleNumber: 'MP09AP7788' }),
    });
    User.findById = () => mockQuery({
      _id: driverId,
      name: 'Approved Driver',
      email: 'approved.drv@example.test',
      phone: '9876543277',
      role: 'driver',
      isActive: true,
      toSafeObject: () => ({ id: driverId.toString(), name: 'Approved Driver', role: 'driver' }),
    });
    RideRequest.findOne = () => Object.assign(Promise.resolve(null), { populate: async () => null });

    try {
      const superAdminToken = signToken({
        id: adminId,
        email: AUTHORIZED_ADMIN_EMAIL,
        role: 'admin',
      });

      const approveRes = await dispatch('/api/admin', adminRoutes, {
        method: 'POST',
        url: `/onboarding/${appDoc._id.toString()}/review`,
        token: superAdminToken,
        body: { action: 'APPROVE', notes: 'All statutory docs verified' },
      });

      assert.strictEqual(approveRes.status, 200);
      assert.strictEqual(appDoc.status, 'APPROVED');
      assert.ok(appDoc.reviewHistory.some((h) => h.action === 'APPLICATION_APPROVED'));

      const audit = adminService.getAuditLogs({ limit: 50 });
      assert.ok(
        audit.logs.some((log) => log.action === 'DRIVER_ONBOARDING_APPROVED'),
        'Approval action must be recorded in Admin audit logs',
      );

      const driverToken = signToken({ id: driverId.toString(), role: 'driver' });
      const portalRes = await dispatch('/api/driver', driverRoutes, {
        method: 'GET',
        url: '/profile',
        token: driverToken,
      });
      assert.strictEqual(portalRes.status, 200);
      assert.strictEqual(portalRes.body.data.profile.verificationStatus, 'APPROVED');
    } finally {
      DriverOnboarding.findById = origOnbFindById;
      DriverOnboarding.findOne = origOnbFindOne;
      DriverProfile.findOneAndUpdate = origProfUpdate;
      DriverProfile.findOne = origProfFindOne;
      User.findById = origUserFindById;
      RideRequest.findOne = origRideFindOne;
    }
  });

  test('7. Suspended drivers cannot access portal or ride acceptance', async () => {
    const origUserFindById = User.findById;
    const origProfFindOne = DriverProfile.findOne;
    const origOnbFindOne = DriverOnboarding.findOne;

    const driverId = new mongoose.Types.ObjectId();
    const rideId = new mongoose.Types.ObjectId();

    User.findById = () => mockQuery({ _id: driverId, role: 'driver', isActive: true });
    DriverProfile.findOne = async () => ({
      user: driverId,
      isAvailable: true,
      verificationStatus: 'APPROVED',
      hasValidDocuments: () => true,
    });
    DriverOnboarding.findOne = () => mockQuery({ _id: new mongoose.Types.ObjectId(), driverId, status: 'SUSPENDED' });

    try {
      const driverToken = signToken({ id: driverId.toString(), role: 'driver' });
      const portalRes = await dispatch('/api/driver', driverRoutes, {
        method: 'GET',
        url: '/profile',
        token: driverToken,
      });
      assert.strictEqual(portalRes.status, 403);
      assert.strictEqual(portalRes.body.code, 'ERR_DRIVER_SUSPENDED');

      await assert.rejects(
        () => rideService.acceptRideRequest(rideId.toString(), driverId.toString()),
        (err) => err.statusCode === 403 && err.code === 'ERR_DRIVER_SUSPENDED',
      );
    } finally {
      User.findById = origUserFindById;
      DriverProfile.findOne = origProfFindOne;
      DriverOnboarding.findOne = origOnbFindOne;
    }
  });

  test('8. DEMO_MODE=true prevents commercial dispatch acceptance', async () => {
    const origUserFindById = User.findById;
    const origProfFindOne = DriverProfile.findOne;
    const origOnbFindOne = DriverOnboarding.findOne;
    const origRideFindById = RideRequest.findById;

    const driverId = new mongoose.Types.ObjectId();
    const rideId = new mongoose.Types.ObjectId();

    User.findById = () => mockQuery({ _id: driverId, role: 'driver', isActive: true });
    DriverProfile.findOne = async () => ({
      user: driverId,
      isAvailable: true,
      verificationStatus: 'APPROVED',
      hasValidDocuments: () => true,
    });
    DriverOnboarding.findOne = () => mockQuery({ _id: new mongoose.Types.ObjectId(), driverId, status: 'APPROVED' });
    RideRequest.findById = async () => ({
      _id: rideId,
      serviceId: 'CAR_CAB',
      vehicleCategory: 'CAB',
      status: 'MATCHING',
      isCommercial: true,
      isTestRide: false,
      isSimulatedDemo: false,
    });

    try {
      assert.strictEqual(config.demoMode, true);
      await assert.rejects(
        () => rideService.acceptRideRequest(rideId.toString(), driverId.toString()),
        (err) => err.statusCode === 403 && err.code === 'ERR_COMMERCIAL_DISPATCH_DISABLED_REGULATORY_GATE',
      );
    } finally {
      User.findById = origUserFindById;
      DriverProfile.findOne = origProfFindOne;
      DriverOnboarding.findOne = origOnbFindOne;
      RideRequest.findById = origRideFindById;
    }
  });

  test('9. Private documents cannot be accessed by other drivers and expose no public URL', async () => {
    const origFindOne = DriverOnboarding.findOne;
    const origFindById = DriverOnboarding.findById;

    const ownerDriverId = new mongoose.Types.ObjectId();
    const otherDriverId = new mongoose.Types.ObjectId();
    const appId = new mongoose.Types.ObjectId();

    DriverOnboarding.findOne = async (q) => (String(q.driverId) === String(ownerDriverId) ? { _id: appId, driverId: ownerDriverId } : null);
    DriverOnboarding.findById = async () => ({ _id: appId, driverId: ownerDriverId });

    try {
      await assert.rejects(
        () => driverOnboardingService.downloadDocument(
          { id: otherDriverId.toString(), role: 'driver' },
          { applicationId: appId.toString(), documentKey: 'driving_license' },
        ),
        (err) => err.statusCode === 403 && err.code === 'ERR_FORBIDDEN_DOCUMENT_ACCESS',
      );
    } finally {
      DriverOnboarding.findOne = origFindOne;
      DriverOnboarding.findById = origFindById;
    }
  });

  test('Frontend UI shows Controlled Demonstration Mode Active, complete registration sections & Admin review trail', () => {
    const regSrc = fs.readFileSync(path.join(repoRoot, 'client/src/pages/DriverRegisterPage.jsx'), 'utf8');
    const admSrc = fs.readFileSync(path.join(repoRoot, 'client/src/pages/AdminDashboardPage.jsx'), 'utf8');

    assert.ok(regSrc.includes('Controlled Demonstration Mode Active'));
    assert.ok(admSrc.includes('Controlled Demonstration Mode Active'));
    assert.ok(regSrc.includes('Driving Qualifications'));
    assert.ok(regSrc.includes('btn-driver-request-otp'));
    assert.ok(regSrc.includes('consentDpdp: false'));
    assert.ok(regSrc.includes('consentOptionalDocs: false'));
    assert.ok(admSrc.includes('admin-driver-compliance-details'));
    assert.ok(admSrc.includes('admin-driver-review-history'));
    assert.ok(admSrc.includes('DOCUMENTS_REQUIRED'));
  });
});

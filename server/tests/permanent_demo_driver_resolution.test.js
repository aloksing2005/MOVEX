/**
 * MOVEX — Permanent Driver Registration & DEMO_MODE Root-Cause Verification Suite
 *
 * Covers all 12 permanent regression & compliance invariants:
 *  1. Runtime config with DEMO_MODE=true
 *  2. Runtime config with DEMO_MODE=false in production (no silent demo fallback)
 *  3. Production startup fails fast with ERR_MISSING_DEMO_MODE_CONFIG when DEMO_MODE is unset
 *  4. Simulated server restart preserves DEMO_MODE=false without reverting to demo mode
 *  5. GET /api/config/public exposes safe flags and excludes secrets/PII
 *  6. Driver registration succeeds when DEMO_MODE=false with verified OTP & DPDP consent
 *  7. Driver registration fails when mobile OTP is unverified (ERR_MOBILE_OTP_REQUIRED)
 *  8. Driver registration fails when DPDP consent is unchecked (ERR_DPDP_CONSENT_REQUIRED)
 *  9. Pending / Under Review / Rejected drivers are blocked from login and Driver Portal
 * 10. Admin workflow (PENDING -> UNDER_REVIEW -> APPROVED) unlocks Driver login & portal
 * 11. Non-admin actors are strictly blocked (HTTP 403) from driver onboarding approval
 * 12. Commercial dispatch remains locked when DEMO_MODE=false until AGGREGATOR_LICENSE_VERIFIED=true
 *     AND COMMERCIAL_DISPATCH_ENABLED=true; PII & secrets stay redacted
 */

import { describe, test, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'false';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';
process.env.AGGREGATOR_LICENSE_VERIFIED = 'false';
process.env.COMMERCIAL_DISPATCH_ENABLED = 'false';

let buildRuntimeConfig;
let validateStartupConfig;
let getPublicRuntimeConfig;
let config;
let configRouter;
let User;
let DriverProfile;
let DriverOnboarding;
let RideRequest;
let requestDriverPhoneOtp;
let verifyDriverPhoneOtp;
let registerDriver;
let loginUser;
let resetDriverOtpStoreForTest;
let resetLoginLockoutsForTest;
let requireApprovedDriver;
let assignReviewer;
let reviewDocument;
let reviewApplication;
let acceptRideRequest;
let recordAdminActivity;
let getAuditLogs;

const restorers = [];

function trackRestore(obj, key) {
  const original = obj[key];
  restorers.push(() => {
    obj[key] = original;
  });
}

async function invokeRouter(basePath, router, { method = 'GET', url = '/', body = {}, headers = {} } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const req = {
      method,
      url,
      originalUrl: `${basePath}${url}`,
      path: url,
      body,
      headers,
      query: {},
      params: {},
    };
    const res = {
      statusCode: 200,
      headers: {},
      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader(k, v) {
        this.headers[k] = v;
      },
      json(payload) {
        settled = true;
        resolve({ status: this.statusCode, body: payload });
        return this;
      },
    };
    router.handle(req, res, (err) => {
      if (!settled) {
        resolve({
          status: err?.statusCode || 500,
          body: { success: false, message: err?.message, code: err?.code },
        });
      }
    });
  });
}

before(async () => {
  ({
    buildRuntimeConfig,
    validateStartupConfig,
    getPublicRuntimeConfig,
    config,
  } = await import('../src/config/env.js'));
  configRouter = (await import('../src/routes/configRoutes.js')).default;
  User = (await import('../src/models/User.js')).default;
  DriverProfile = (await import('../src/models/DriverProfile.js')).default;
  DriverOnboarding = (await import('../src/models/DriverOnboarding.js')).default;
  RideRequest = (await import('../src/models/RideRequest.js')).default;
  ({
    requestDriverPhoneOtp,
    verifyDriverPhoneOtp,
    registerDriver,
    loginUser,
    resetDriverOtpStoreForTest,
    resetLoginLockoutsForTest,
  } = await import('../src/services/authService.js'));
  ({ requireApprovedDriver } = await import('../src/middleware/authMiddleware.js'));
  ({
    assignReviewer,
    reviewDocument,
    reviewApplication,
  } = await import('../src/services/driverOnboardingService.js'));
  ({ acceptRideRequest } = await import('../src/services/rideService.js'));
  ({ recordAdminActivity, getAuditLogs } = await import('../src/services/adminService.js'));
});

afterEach(() => {
  while (restorers.length > 0) {
    const restore = restorers.pop();
    restore();
  }
  resetDriverOtpStoreForTest();
  resetLoginLockoutsForTest();
  config.demoMode = false;
  config.commercial.aggregatorLicenseVerified = false;
  config.commercial.dispatchEnabled = false;
});

describe('Permanent DEMO_MODE & Driver Onboarding Root-Cause Fix', () => {
  test('1. Runtime config parses DEMO_MODE=true explicitly and keeps commercial dispatch locked', () => {
    const cfg = buildRuntimeConfig({
      NODE_ENV: 'production',
      DEMO_MODE: 'true',
      MONGODB_URI: 'mongodb+srv://prod.example.com/movex',
      JWT_SECRET: 'super_secret_prod_signing_key_32chars',
    });
    assert.strictEqual(cfg.demoMode, true);
    assert.strictEqual(cfg.commercial.dispatchAuthorized, false);
    assert.strictEqual(cfg.driverWorkflow.dpdpConsentRequired, true);
  });

  test('2. Runtime config parses DEMO_MODE=false cleanly in production without silent fallback', () => {
    const cfg = buildRuntimeConfig({
      NODE_ENV: 'production',
      DEMO_MODE: 'false',
      APP_STAGE: 'production',
      AGGREGATOR_LICENSE_VERIFIED: 'false',
      COMMERCIAL_DISPATCH_ENABLED: 'false',
      MONGODB_URI: 'mongodb+srv://prod.example.com/movex',
      JWT_SECRET: 'super_secret_prod_signing_key_32chars',
    });
    assert.strictEqual(cfg.demoMode, false);
    assert.strictEqual(cfg.appStage, 'production');
    assert.strictEqual(cfg.commercial.aggregatorLicenseVerified, false);
    assert.strictEqual(cfg.commercial.dispatchEnabled, false);
    assert.strictEqual(cfg.commercial.dispatchAuthorized, false);
  });

  test('3. validateStartupConfig rejects production startup when DEMO_MODE is unset or empty', () => {
    assert.throws(
      () => validateStartupConfig({ NODE_ENV: 'production', DEMO_MODE: '' }),
      (err) => err.code === 'ERR_MISSING_DEMO_MODE_CONFIG',
    );
    assert.throws(
      () => validateStartupConfig({ NODE_ENV: 'production' }),
      (err) => err.code === 'ERR_MISSING_DEMO_MODE_CONFIG',
    );
  });

  test('4. Simulated server restarts preserve DEMO_MODE=false without reverting to demo mode', () => {
    const prodEnvSnapshot = {
      NODE_ENV: 'production',
      DEMO_MODE: 'false',
      APP_STAGE: 'production',
      AGGREGATOR_LICENSE_VERIFIED: 'false',
      COMMERCIAL_DISPATCH_ENABLED: 'false',
      MONGODB_URI: 'mongodb+srv://prod.example.com/movex',
      JWT_SECRET: 'super_secret_prod_signing_key_32chars',
    };
    const boot1 = validateStartupConfig(prodEnvSnapshot);
    const boot2 = validateStartupConfig(prodEnvSnapshot);
    assert.strictEqual(boot1.demoMode, false);
    assert.strictEqual(boot2.demoMode, false);
    assert.strictEqual(boot2.commercial.dispatchAuthorized, false);
  });

  test('5. GET /api/config/public exposes safe flags and strictly excludes secrets and PII', async () => {
    config.demoMode = false;
    const response = await invokeRouter('/api/config', configRouter, { method: 'GET', url: '/public' });
    assert.strictEqual(response.status, 200);
    assert.strictEqual(response.body.success, true);
    assert.strictEqual(response.body.data.demoMode, false);
    assert.strictEqual(response.body.data.commercial.dispatchAuthorized, false);
    assert.strictEqual(response.body.data.driverWorkflow.registrationEnabled, true);

    const serialized = JSON.stringify(response.body);
    assert.ok(!serialized.includes('jwtSecret'), 'Must never expose jwtSecret');
    assert.ok(!serialized.includes('mongodbUri'), 'Must never expose mongodbUri');
    assert.ok(!serialized.includes('passwordHash'), 'Must never expose passwordHash');
    assert.ok(!serialized.includes('aloksingh10082005'), 'Must never expose admin email');
  });

  test('6. Driver registration succeeds when DEMO_MODE=false with verified mobile OTP & DPDP consent', async () => {
    config.demoMode = false;
    const phone = '9826012345';
    const otpIssued = requestDriverPhoneOtp({ phone });
    const otpVerified = verifyDriverPhoneOtp({ phone, otp: otpIssued.demoOtp });
    assert.strictEqual(otpVerified.verified, true);
    assert.ok(otpVerified.verificationToken);

    const createdUserId = new mongoose.Types.ObjectId();
    trackRestore(User, 'findOne');
    trackRestore(User, 'findById');
    trackRestore(User, 'create');
    trackRestore(DriverProfile, 'create');
    trackRestore(DriverOnboarding, 'findOne');
    trackRestore(DriverOnboarding, 'create');

    User.findOne = async () => null;
    User.findById = async () => ({
      _id: createdUserId,
      name: 'Rajesh Patidar',
      email: 'rajesh.patidar@example.com',
      phone,
      role: 'driver',
      isActive: true,
    });
    User.create = async (doc) => ({
      _id: createdUserId,
      ...doc,
      toSafeObject: () => ({ id: createdUserId.toString(), name: doc.name, email: doc.email, role: 'driver' }),
    });
    DriverProfile.create = async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc });
    DriverOnboarding.findOne = () => ({
      sort: async () => null,
      then: (resolve, reject) => Promise.resolve(null).then(resolve, reject),
    });
    DriverOnboarding.create = async (doc) => ({
      _id: new mongoose.Types.ObjectId(),
      ...doc,
      documents: new Map(),
      save: async function () { return this; },
      toSafeObject: function () {
        return {
          id: this._id.toString(),
          status: this.status,
          serviceCategory: this.serviceCategory,
          driverDetails: this.driverDetails,
        };
      },
    });

    const result = await registerDriver({
      name: 'Rajesh Patidar',
      email: 'rajesh.patidar@example.com',
      phone,
      password: 'DriverPass123!',
      mobileOtpToken: otpVerified.verificationToken,
      serviceCategory: 'passenger_cab',
      vehicleCategory: 'CAB',
      vehicleNumber: 'MP-09-TA-4422',
      vehicleModel: 'Maruti Dzire',
      consentDpdp: true,
      undertakingSafety: true,
      submitRegistration: true,
    });

    assert.strictEqual(result.user.role, 'driver');
    assert.strictEqual(result.application.status, 'SUBMITTED');
  });

  test('7. Driver registration rejects unverified mobile OTP when MOBILE_OTP_REQUIRED=true', async () => {
    config.demoMode = false;
    await assert.rejects(
      () => registerDriver({
        name: 'Unverified Mobile',
        email: 'unverified.mob@example.com',
        phone: '9826099988',
        password: 'DriverPass123!',
        serviceCategory: 'passenger_cab',
        consentDpdp: true,
        undertakingSafety: true,
        submitRegistration: true,
      }),
      (err) => err.statusCode === 400 && err.code === 'ERR_MOBILE_OTP_REQUIRED',
    );
  });

  test('8. Driver registration rejects unchecked DPDP Act 2023 consent', async () => {
    config.demoMode = false;
    const phone = '9826055566';
    const otpIssued = requestDriverPhoneOtp({ phone });
    const otpVerified = verifyDriverPhoneOtp({ phone, otp: otpIssued.demoOtp });

    await assert.rejects(
      () => registerDriver({
        name: 'No Consent Driver',
        email: 'noconsent@example.com',
        phone,
        password: 'DriverPass123!',
        mobileOtpToken: otpVerified.verificationToken,
        consentDpdp: false,
        undertakingSafety: true,
      }),
      (err) => err.statusCode === 400 && err.code === 'ERR_DPDP_CONSENT_REQUIRED',
    );
  });

  test('9. PENDING, UNDER_REVIEW, and REJECTED drivers are blocked from login and Driver Portal', async () => {
    const drvId = new mongoose.Types.ObjectId();
    trackRestore(User, 'findOne');
    trackRestore(DriverOnboarding, 'findOne');

    User.findOne = () => ({
      select: async () => ({
        _id: drvId,
        email: 'gated.driver@example.com',
        role: 'driver',
        isActive: true,
        comparePassword: async (pw) => pw === 'CorrectDriver123!',
      }),
    });

    for (const [status, expectedLoginCode, expectedPortalCode] of [
      ['PENDING', 'ERR_DRIVER_PENDING', 'ERR_DRIVER_PENDING'],
      ['UNDER_REVIEW', 'ERR_DRIVER_UNDER_REVIEW', 'ERR_DRIVER_NOT_APPROVED'],
      ['REJECTED', 'ERR_DRIVER_REJECTED', 'ERR_DRIVER_REJECTED'],
    ]) {
      DriverOnboarding.findOne = () => ({
        sort: async () => ({
          status,
          rejectionReason: status === 'REJECTED' ? 'Insurance policy expired' : null,
        }),
      });

      await assert.rejects(
        () => loginUser({ email: 'gated.driver@example.com', password: 'CorrectDriver123!' }),
        (err) => err.statusCode === 403 && err.code === expectedLoginCode,
      );

      let portalErr = null;
      await requireApprovedDriver({ user: { id: drvId.toString(), role: 'driver' } }, {}, (e) => { portalErr = e; });
      assert.strictEqual(portalErr.statusCode, 403);
      assert.strictEqual(portalErr.code, expectedPortalCode);
    }
  });

  test('10. Admin PENDING -> UNDER_REVIEW -> APPROVED workflow unlocks Driver login & portal', async () => {
    const appId = new mongoose.Types.ObjectId();
    const drvId = new mongoose.Types.ObjectId();
    const docsMap = new Map([
      ['COMMERCIAL_DRIVING_LICENSE', { verificationStatus: 'PENDING_VERIFICATION', documentNumber: 'MP09-2024-001122' }],
    ]);

    const appRecord = {
      _id: appId,
      driverId: drvId,
      status: 'PENDING',
      serviceCategory: 'passenger_cab',
      vehicleCategory: 'CAB',
      vehicleNumber: 'MP-09-TA-9090',
      submissionVersion: 1,
      documents: docsMap,
      reviewHistory: [],
      evaluateDocumentCompliance: () => {
        const allVerified = Array.from(docsMap.values()).every((d) => d.verificationStatus === 'VERIFIED');
        return {
          complete: allVerified,
          missing: [],
          unverified: allVerified ? [] : ['COMMERCIAL_DRIVING_LICENSE'],
          expired: [],
        };
      },
      save: async function () { return this; },
      toSafeObject: function () {
        return { id: this._id.toString(), status: this.status, vehicleNumber: this.vehicleNumber };
      },
    };

    trackRestore(DriverOnboarding, 'findById');
    trackRestore(DriverOnboarding, 'findOne');
    trackRestore(DriverProfile, 'findOneAndUpdate');
    trackRestore(User, 'findOne');

    DriverOnboarding.findById = async (id) => (id === appId.toString() ? appRecord : null);
    DriverProfile.findOneAndUpdate = async () => ({ verificationStatus: 'APPROVED' });

    const adminActor = { id: 'admin_1', role: 'admin', name: 'Super Admin', email: 'aloksingh10082005@gmail.com' };

    const assigned = await assignReviewer(appId.toString(), adminActor);
    assert.strictEqual(assigned.status, 'UNDER_REVIEW');

    await reviewDocument(appId.toString(), adminActor, { documentKey: 'COMMERCIAL_DRIVING_LICENSE', action: 'VERIFY' });
    const approved = await reviewApplication(appId.toString(), adminActor, { action: 'APPROVE', notes: 'All docs valid' });
    assert.strictEqual(approved.status, 'APPROVED');

    User.findOne = () => ({
      select: async () => ({
        _id: drvId,
        email: 'approved.driver@example.com',
        role: 'driver',
        isActive: true,
        comparePassword: async () => true,
        toSafeObject: () => ({ id: drvId.toString(), email: 'approved.driver@example.com', role: 'driver' }),
      }),
    });
    DriverOnboarding.findOne = () => ({
      sort: async () => appRecord,
    });

    const loginResult = await loginUser({ email: 'approved.driver@example.com', password: 'CorrectDriver123!' });
    assert.ok(loginResult.token);

    let portalErr = null;
    await requireApprovedDriver({ user: { id: drvId.toString(), role: 'driver' } }, {}, (e) => { portalErr = e ?? null; });
    assert.strictEqual(portalErr, null);
  });

  test('11. Non-admin actor is strictly blocked (HTTP 403) from approving or reviewing driver onboarding', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    await assert.rejects(
      () => reviewApplication(fakeId, { id: 'usr_pass_1', role: 'passenger' }, { action: 'APPROVE' }),
      (err) => err.statusCode === 403,
    );
    await assert.rejects(
      () => assignReviewer(fakeId, { id: 'usr_drv_1', role: 'driver' }),
      (err) => err.statusCode === 403,
    );
  });

  test('12. Commercial dispatch remains locked when DEMO_MODE=false without verified aggregator license & PII stays masked', async () => {
    config.demoMode = false;
    config.commercial.aggregatorLicenseVerified = false;
    config.commercial.dispatchEnabled = false;

    const rideId = new mongoose.Types.ObjectId();
    const drvId = new mongoose.Types.ObjectId();

    trackRestore(User, 'findById');
    trackRestore(DriverProfile, 'findOne');
    trackRestore(DriverOnboarding, 'findOne');
    trackRestore(RideRequest, 'findById');

    User.findById = async () => ({ _id: drvId, role: 'driver', isActive: true });
    DriverProfile.findOne = async () => ({
      _id: new mongoose.Types.ObjectId(),
      user: drvId,
      vehicleCategory: 'CAB',
      isAvailable: true,
      verificationStatus: 'APPROVED',
      hasValidDocuments: () => true,
    });
    DriverOnboarding.findOne = () => ({
      sort: async () => ({
        status: 'APPROVED',
        evaluateDocumentCompliance: () => ({ complete: true, expired: [] }),
        isServiceApproved: () => true,
      }),
    });
    RideRequest.findById = async () => ({
      _id: rideId,
      status: 'MATCHING',
      vehicleCategory: 'CAB',
      serviceId: 'CAR_CAB',
      isCommercial: true,
      isTestRide: false,
      isSimulatedDemo: false,
    });

    await assert.rejects(
      () => acceptRideRequest(rideId.toString(), drvId.toString()),
      (err) => err.statusCode === 403 && err.code === 'ERR_COMMERCIAL_DISPATCH_DISABLED_REGULATORY_GATE',
    );

    const logEntry = recordAdminActivity({
      action: 'SECURITY_REDACTION_CHECK',
      actor: { id: 'admin_1', role: 'admin', email: 'driver.pii@example.com' },
      details: { phone: '9826011223', password: 'PlaintextPassword123!' },
    });
    const logs = getAuditLogs({ limit: 5 });
    const serialized = JSON.stringify(logEntry) + JSON.stringify(logs);
    assert.ok(!serialized.includes('PlaintextPassword123!'));
    assert.ok(!serialized.includes('9826011223'));
  });
});

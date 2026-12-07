/**
 * MOVEX — Driver Registration DPDP Act 2023 Consent Verification Suite
 *
 * Tests all required consent UI & backend validation behaviors:
 *  1. Consent unchecked -> registration blocked with clear inline message
 *  2. Consent checked -> consent validation passes & payload submits consentDpdp + metadata
 *  3. Missing/null/non-boolean consent in API request -> backend rejects (400 ERR_DPDP_CONSENT_REQUIRED)
 *  4. consentDpdp: false in API request -> backend rejects (400 ERR_DPDP_CONSENT_REQUIRED)
 *  5. Valid consent -> registration succeeds and persists consent timestamp & policy version
 *  6. Initial/reload state -> consentDpdp defaults strictly to false (never auto-checked)
 *  7. All 14 service selections remain intact and DPDP notice is separate from safety undertaking
 */

import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import http from 'node:http';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

let authRoutes;
let errorHandler;
let authService;
let User;
let DriverProfile;
let DriverOnboarding;

before(async () => {
  ({ default: authRoutes } = await import('../src/routes/authRoutes.js'));
  ({ errorHandler } = await import('../src/middleware/errorHandler.js'));
  authService = await import('../src/services/authService.js');
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: DriverProfile } = await import('../src/models/DriverProfile.js'));
  ({ default: DriverOnboarding } = await import('../src/models/DriverOnboarding.js'));
});

async function postDriverRegister(body) {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use(errorHandler);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/auth/driver-register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const VALID_DRIVER_BASE = {
  name: 'Ramesh Patidar',
  email: 'ramesh.dpdp@example.test',
  phone: '9876543219',
  password: 'DriverPassword123',
  confirmPassword: 'DriverPassword123',
  serviceCategory: 'CAR_CAB',
  serviceCategories: ['CAR_CAB'],
  vehicleCategory: 'CAB',
  vehicleNumber: 'MP09AB4567',
  vehicleModel: 'Maruti Dzire',
  city: 'Indore, MP',
  experienceYears: 4,
  undertakingSafety: true,
};

describe('1. Backend API Validation for DPDP Act 2023 Driver Consent', () => {
  test('1.1 Missing consentDpdp in POST /api/auth/driver-register is rejected with HTTP 400', async () => {
    const res = await postDriverRegister({ ...VALID_DRIVER_BASE });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'ERR_DPDP_CONSENT_REQUIRED');
    assert.match(res.body.message, /DPDP Act 2023/i);
  });

  test('1.2 Explicit consentDpdp: false, null, or string "true" is rejected with HTTP 400', async () => {
    for (const badConsent of [false, null, 'true', 1, 0, '']) {
      const res = await postDriverRegister({
        ...VALID_DRIVER_BASE,
        consentDpdp: badConsent,
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.code, 'ERR_DPDP_CONSENT_REQUIRED');
      assert.strictEqual(res.body.field, 'consentDpdp');
    }
  });

  test('1.2b Unchecked or missing undertakingSafety is rejected with clear safety message and field metadata', async () => {
    for (const badSafety of [undefined, false, null, 'true', 1]) {
      const res = await postDriverRegister({
        ...VALID_DRIVER_BASE,
        consentDpdp: true,
        undertakingSafety: badSafety,
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.code, 'ERR_SAFETY_UNDERTAKING_REQUIRED');
      assert.strictEqual(res.body.field, 'undertakingSafety');
      assert.match(res.body.message, /safety/i);
    }
  });

  test('1.2c With both checkboxes checked, registration proceeds past consent to next validation step (OTP / registration)', async () => {
    const res = await postDriverRegister({
      ...VALID_DRIVER_BASE,
      consentDpdp: true,
      undertakingSafety: true,
      submitRegistration: true,
    });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'ERR_MOBILE_OTP_REQUIRED');
    assert.ok(!/DPDP/i.test(res.body.message), 'Must NOT return DPDP consent error when both consents are true');
  });

  test('1.2d Single-service carpooling registration enforces non-commercial undertaking', async () => {
    const missingNonComm = await postDriverRegister({
      ...VALID_DRIVER_BASE,
      serviceCategory: 'carpooling',
      serviceCategories: ['carpooling'],
      consentDpdp: true,
      undertakingSafety: true,
      undertakingNonCommercial: false,
      submitRegistration: true,
    });
    assert.strictEqual(missingNonComm.status, 400);
    assert.strictEqual(missingNonComm.body.code, 'ERR_NON_COMMERCIAL_UNDERTAKING_REQUIRED');
    assert.strictEqual(missingNonComm.body.field, 'undertakingNonCommercial');
  });

  test('1.3 Valid boolean consentDpdp: true persists timestamp & policy version on DriverOnboarding draft', async () => {
    const origUserFindOne = User.findOne;
    const origUserFindById = User.findById;
    const origUserCreate = User.create;
    const origProfileCreate = DriverProfile.create;
    const origOnbFindOne = DriverOnboarding.findOne;
    const origOnbCreate = DriverOnboarding.create;

    const userId = new mongoose.Types.ObjectId();
    const mockDriverUser = new User({
      _id: userId,
      name: VALID_DRIVER_BASE.name,
      email: VALID_DRIVER_BASE.email,
      phone: VALID_DRIVER_BASE.phone,
      password: 'HashedPassword123!',
      role: 'driver',
    });

    User.findOne = () => Promise.resolve(null);
    User.findById = () => Promise.resolve(mockDriverUser);
    User.create = async () => mockDriverUser;
    DriverProfile.create = async (doc) => ({ ...doc, _id: new mongoose.Types.ObjectId() });
    DriverOnboarding.findOne = () => Object.assign(Promise.resolve(null), { sort: async () => null });
    DriverOnboarding.create = async (doc) => new DriverOnboarding(doc);

    const consentTs = '2026-12-06T12:00:00.000Z';

    try {
      const httpRes = await postDriverRegister({
        ...VALID_DRIVER_BASE,
        consentDpdp: true,
        consentTimestamp: consentTs,
        consentPolicyVersion: 'DPDP-DRIVER-NOTICE-2026-v1',
      });

      assert.strictEqual(httpRes.status, 201);
      assert.strictEqual(httpRes.body.data.user.role, 'driver');
      assert.ok(httpRes.body.data.application);
      assert.strictEqual(httpRes.body.data.application.dpdpConsent.accepted, true);
      assert.strictEqual(
        httpRes.body.data.application.dpdpConsent.policyVersion,
        'DPDP-DRIVER-NOTICE-2026-v1',
      );
      assert.strictEqual(
        new Date(httpRes.body.data.application.dpdpConsent.consentTimestamp).toISOString(),
        consentTs,
      );
      assert.strictEqual(httpRes.body.data.application.dpdpConsent.undertakingSafetyAccepted, true);
    } finally {
      User.findOne = origUserFindOne;
      User.findById = origUserFindById;
      User.create = origUserCreate;
      DriverProfile.create = origProfileCreate;
      DriverOnboarding.findOne = origOnbFindOne;
      DriverOnboarding.create = origOnbCreate;
    }
  });
});

describe('2. Frontend DriverRegisterPage Consent UI & Payload Integrity', () => {
  test('2.1 Consent checkbox starts unchecked, displays separate notice & label, and sends consentDpdp in payload', () => {
    const src = fs.readFileSync(
      path.join(repoRoot, 'client/src/pages/DriverRegisterPage.jsx'),
      'utf8',
    );

    // Must initialize unchecked
    assert.strictEqual(src.includes('consentDpdp: false'), true);
    assert.strictEqual(src.includes('consentDpdp: true'), false);

    // Exact label and inline error copy
    assert.strictEqual(
      src.includes('I have read and agree to the Driver Personal Data Processing Notice.'),
      true,
    );
    assert.strictEqual(
      src.includes('Please provide consent before submitting your driver registration.'),
      true,
    );

    // Separate DPDP processing notice & non-combined safety declaration
    assert.strictEqual(src.includes('id="driver-dpdp-processing-notice"'), true);
    assert.strictEqual(src.includes('id="driver-consent-dpdp"'), true);
    assert.strictEqual(src.includes('name="consentDpdp"'), true);
    assert.strictEqual(src.includes('id="driver-undertaking-safety"'), true);
    assert.strictEqual(src.includes('name="undertakingSafety"'), true);
    assert.strictEqual(src.includes('id="driver-consent-error"'), true);
    assert.strictEqual(src.includes('id="driver-safety-error"'), true);
    assert.strictEqual(src.includes("errCode === 'ERR_DPDP_CONSENT_REQUIRED'"), true);
    assert.strictEqual(src.includes("errCode === 'ERR_SAFETY_UNDERTAKING_REQUIRED'"), true);

    // Submitted API payload includes consent field, timestamp, and policy version
    assert.strictEqual(src.includes('consentDpdp: form.consentDpdp === true'), true);
    assert.strictEqual(src.includes('consentTimestamp: new Date().toISOString()'), true);
    assert.strictEqual(src.includes("consentPolicyVersion: 'DPDP-DRIVER-NOTICE-2026-v1'"), true);
    assert.strictEqual(src.includes('undertakingSafety: form.undertakingSafety === true'), true);

    // Validation errors preserve consent state (setForm is never reset inside catch or validate)
    assert.strictEqual(src.includes('setErrors(validation);'), true);

    // All 14 services intact in fallback list
    const serviceCategoryMatches = src.match(/serviceId:\s*'[A-Z_]+'/g) || [];
    assert.strictEqual(serviceCategoryMatches.length, 14);
  });
});

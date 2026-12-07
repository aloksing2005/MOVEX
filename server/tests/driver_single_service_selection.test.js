/**
 * MOVEX — Driver Registration Single-Service Selection Verification Suite
 *
 * Verifies:
 *  1. Backend rejects multiple services, empty service arrays, non-arrays, and missing service IDs
 *  2. Backend rejects invalid/unrecognized service IDs and mismatched serviceCategory/serviceCategories
 *  3. All 14 MOVEX services are accepted individually and persist exactly 1 service on DriverOnboarding
 *  4. DriverRegisterPage uses exclusive radio controls, single-service headings, clear button text, and zero multi-service copy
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
let User;
let DriverProfile;
let DriverOnboarding;
let getAllServiceRegistryDefinitions;

before(async () => {
  ({ default: authRoutes } = await import('../src/routes/authRoutes.js'));
  ({ errorHandler } = await import('../src/middleware/errorHandler.js'));
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: DriverProfile } = await import('../src/models/DriverProfile.js'));
  ({ default: DriverOnboarding } = await import('../src/models/DriverOnboarding.js'));
  ({ getAllServiceRegistryDefinitions } = await import('../src/config/driverDocumentRegistry.js'));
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

const VALID_BASE = {
  name: 'Amit Verma',
  email: 'amit.single@movex.test',
  phone: '9826011223',
  password: 'DriverPassword123',
  confirmPassword: 'DriverPassword123',
  vehicleNumber: 'MP09AB1234',
  vehicleModel: 'Hero Splendor',
  city: 'Indore, MP',
  experienceYears: 3,
  consentDpdp: true,
  undertakingSafety: true,
};

describe('1. Backend Single-Service Enforcement on Driver Registration', () => {
  test('1.1 Rejects multiple services in serviceCategories with HTTP 400 ERR_MULTIPLE_SERVICES_NOT_ALLOWED', async () => {
    const res = await postDriverRegister({
      ...VALID_BASE,
      serviceCategory: 'passenger_cab',
      serviceCategories: ['passenger_cab', 'passenger_bike'],
    });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'ERR_MULTIPLE_SERVICES_NOT_ALLOWED');
    assert.strictEqual(res.body.field, 'serviceCategory');
  });

  test('1.2 Rejects mismatched serviceCategory and serviceCategories[0] with HTTP 400', async () => {
    const res = await postDriverRegister({
      ...VALID_BASE,
      serviceCategory: 'passenger_cab',
      serviceCategories: ['passenger_bike'],
    });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'ERR_MULTIPLE_SERVICES_NOT_ALLOWED');
    assert.strictEqual(res.body.field, 'serviceCategory');
  });

  test('1.3 Rejects empty array, non-array, or omitted services with HTTP 400 ERR_SINGLE_SERVICE_REQUIRED', async () => {
    for (const badPayload of [
      { ...VALID_BASE, serviceCategories: [] },
      { ...VALID_BASE, serviceCategories: 'passenger_cab' },
      { ...VALID_BASE },
    ]) {
      const res = await postDriverRegister(badPayload);
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.code, 'ERR_SINGLE_SERVICE_REQUIRED');
      assert.strictEqual(res.body.field, 'serviceCategory');
    }
  });

  test('1.4 Rejects unrecognized or invalid service IDs with HTTP 400 ERR_INVALID_SERVICE_CATEGORY', async () => {
    for (const badService of ['SPACE_SHUTTLE', 'INVALID_SVC']) {
      const res = await postDriverRegister({
        ...VALID_BASE,
        serviceCategory: badService,
        serviceCategories: [badService],
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.code, 'ERR_INVALID_SERVICE_CATEGORY');
      assert.strictEqual(res.body.field, 'serviceCategory');
    }
  });

  test('1.5 All 14 MOVEX services are accepted individually and persist exactly 1 service', async () => {
    const defs = getAllServiceRegistryDefinitions();
    assert.strictEqual(defs.length, 14);

    const origUserFindOne = User.findOne;
    const origUserFindById = User.findById;
    const origUserCreate = User.create;
    const origProfileCreate = DriverProfile.create;
    const origOnbFindOne = DriverOnboarding.findOne;
    const origOnbCreate = DriverOnboarding.create;

    try {
      for (let i = 0; i < defs.length; i += 1) {
        const def = defs[i];
        const uid = new mongoose.Types.ObjectId();
        const mockUser = new User({
          _id: uid,
          name: `Driver ${i}`,
          phone: `98260110${String(i).padStart(2, '0')}`,
          email: `single.svc.${i}@movex.test`,
          password: 'HashedPassword123!',
          role: 'driver',
        });

        User.findOne = () => Promise.resolve(null);
        User.findById = () => Promise.resolve(mockUser);
        User.create = async () => mockUser;
        DriverProfile.create = async (doc) => ({ ...doc, _id: new mongoose.Types.ObjectId() });
        DriverOnboarding.findOne = () => Object.assign(Promise.resolve(null), { sort: async () => null });
        DriverOnboarding.create = async (doc) => new DriverOnboarding(doc);

        const res = await postDriverRegister({
          ...VALID_BASE,
          email: `single.svc.${i}@movex.test`,
          phone: `98260110${String(i).padStart(2, '0')}`,
          vehicleNumber: `MP09AB10${String(i).padStart(2, '0')}`,
          serviceCategory: def.serviceCategory,
          serviceCategories: [def.serviceCategory],
        });

        assert.strictEqual(res.status, 201, `Service ${def.serviceCategory} should succeed with 201`);
        assert.strictEqual(res.body.data.application.serviceCategory, def.serviceCategory);
        assert.deepStrictEqual(res.body.data.application.serviceCategories, [def.serviceCategory]);
      }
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

describe('2. Frontend DriverRegisterPage Single-Service Radio UI Contract', () => {
  test('2.1 Uses exclusive radio controls, single-service heading, clear CTA & zero multi-service copy', () => {
    const src = fs.readFileSync(
      path.join(repoRoot, 'client/src/pages/DriverRegisterPage.jsx'),
      'utf8',
    );

    assert.strictEqual(src.includes('type="radio"'), true);
    assert.strictEqual(src.includes('name="driverServiceSelection"'), true);
    assert.strictEqual(src.includes('role="radiogroup"'), true);
    assert.strictEqual(src.includes('1. Select MOVEX Service ('), true);
    assert.strictEqual(src.includes('Apply for 1 or multiple eligible services'), false);
    assert.strictEqual(src.includes('Register for Selected Service'), true);
    assert.strictEqual(src.includes('Please select exactly one MOVEX service to apply for.'), true);

    const serviceCategoryMatches = src.match(/serviceId:\s*'[A-Z_]+'/g) || [];
    assert.strictEqual(serviceCategoryMatches.length, 14);
  });
});

/**
 * MOVEX — Admin Panel Existence Audit & Implementation Test Suite
 *
 * Verifies:
 *  1. Dedicated POST /api/auth/admin/login authenticates aloksingh10082005@gmail.com via ADMIN_PASSWORD_HASH,
 *     sets HttpOnly cookie, and records ADMIN_LOGIN_SUCCESS in audit logs.
 *  2. Non-allowlisted / passenger / driver emails calling POST /api/auth/admin/login are rejected with HTTP 403
 *     and recorded as ADMIN_LOGIN_DENIED in audit logs.
 *  3. All newly implemented Admin endpoints (/parcels, /freight-shifting, /tariffs, /reports/transactions,
 *     /cancellations-complaints, /complaints/:id/resolve, /support, /support/:id/resolve, /notifications/broadcast)
 *     enforce 401 when unauthenticated, 403 for customer/driver JWTs, and 200/201 for Super Admin JWTs.
 *  4. Admin actions (complaint resolution, support ticket resolution, advisory broadcast) appear in GET /api/admin/audit-logs.
 *  5. Frontend routes & pages expose dedicated /admin/login without hardcoded passwords and render all 12 admin modules.
 */

import { describe, test, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

const AUTHORIZED_EMAIL = 'aloksingh10082005@gmail.com';
const TEST_ADMIN_PASSWORD = `MovexAuditAdmin#${Date.now()}!`;
const TEST_ADMIN_HASH = bcrypt.hashSync(TEST_ADMIN_PASSWORD, 10);

let config;
let authRoutes;
let adminRoutes;
let errorHandler;
let User;
let authService;
let clearRevokedSessionsForTest;

before(async () => {
  ({ config } = await import('../src/config/env.js'));
  ({ default: authRoutes } = await import('../src/routes/authRoutes.js'));
  ({ default: adminRoutes } = await import('../src/routes/adminRoutes.js'));
  ({ errorHandler } = await import('../src/middleware/errorHandler.js'));
  ({ default: User } = await import('../src/models/User.js'));
  authService = await import('../src/services/authService.js');
  ({ clearRevokedSessionsForTest } = await import('../src/middleware/authMiddleware.js'));
});

afterEach(() => {
  delete process.env.ADMIN_PASSWORD_HASH;
  authService.resetLoginLockoutsForTest();
  clearRevokedSessionsForTest();
});

async function startTestServer() {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use(errorHandler);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

function signToken(payload) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '1h' });
}

describe('MOVEX Admin Panel Existence Audit & Gap-Closure Verification', () => {
  test('1. POST /api/auth/admin/login authenticates allowlisted Super Admin & records ADMIN_LOGIN_SUCCESS', async () => {
    process.env.ADMIN_PASSWORD_HASH = TEST_ADMIN_HASH;
    const origFindOne = User.findOne;
    const adminId = new mongoose.Types.ObjectId();

    User.findOne = (query) => {
      assert.strictEqual(query.email, AUTHORIZED_EMAIL);
      return {
        select: async () => ({
          _id: adminId,
          name: 'Alok Singh',
          email: AUTHORIZED_EMAIL,
          phone: '9000000000',
          role: 'admin',
          isActive: true,
          comparePassword: async () => false,
          toSafeObject: () => ({
            id: adminId,
            name: 'Alok Singh',
            email: AUTHORIZED_EMAIL,
            role: 'admin',
          }),
        }),
      };
    };

    const { server, baseUrl } = await startTestServer();
    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: AUTHORIZED_EMAIL, password: TEST_ADMIN_PASSWORD }),
      });
      const loginJson = await loginRes.json();
      assert.strictEqual(loginRes.status, 200);
      assert.strictEqual(loginJson.success, true);
      assert.strictEqual(loginJson.data.user.email, AUTHORIZED_EMAIL);
      assert.strictEqual(loginJson.data.user.role, 'admin');

      const setCookie = loginRes.headers.get('set-cookie') || '';
      assert.ok(setCookie.includes('movex_session='), 'Expected HttpOnly movex_session cookie');
      assert.ok(setCookie.toLowerCase().includes('httponly'), 'Cookie must be HttpOnly');

      const cookiePair = setCookie.split(';')[0];
      const auditRes = await fetch(`${baseUrl}/api/admin/audit-logs?limit=25`, {
        headers: { Cookie: cookiePair },
      });
      const auditJson = await auditRes.json();
      assert.strictEqual(auditRes.status, 200);
      const loginLog = (auditJson.data.logs || []).find((entry) => entry.action === 'ADMIN_LOGIN_SUCCESS');
      assert.ok(loginLog, 'Expected ADMIN_LOGIN_SUCCESS to be recorded in GET /api/admin/audit-logs');
    } finally {
      User.findOne = origFindOne;
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('2. POST /api/auth/admin/login rejects non-allowlisted / passenger / driver emails with HTTP 403 & records ADMIN_LOGIN_DENIED', async () => {
    process.env.ADMIN_PASSWORD_HASH = TEST_ADMIN_HASH;
    const { server, baseUrl } = await startTestServer();
    try {
      for (const badEmail of ['passenger@example.com', 'driver@example.com', 'other.admin@movex.in']) {
        const res = await fetch(`${baseUrl}/api/auth/admin/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: badEmail, password: TEST_ADMIN_PASSWORD }),
        });
        const json = await res.json();
        assert.strictEqual(res.status, 403);
        assert.strictEqual(json.code, 'ERR_ADMIN_EMAIL_RESTRICTED');
      }

      const adminToken = signToken({
        id: new mongoose.Types.ObjectId().toString(),
        email: AUTHORIZED_EMAIL,
        role: 'admin',
      });
      const auditRes = await fetch(`${baseUrl}/api/admin/audit-logs?limit=25`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const auditJson = await auditRes.json();
      assert.strictEqual(auditRes.status, 200);
      const deniedLog = (auditJson.data.logs || []).find((entry) => entry.action === 'ADMIN_LOGIN_DENIED');
      assert.ok(deniedLog, 'Expected ADMIN_LOGIN_DENIED to be recorded in audit logs');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('3. All 9 new Admin routes enforce 401 unauth, 403 customer/driver, and 200/201 Super Admin with audit logging', async () => {
    const { server, baseUrl } = await startTestServer();
    const customerToken = signToken({
      id: new mongoose.Types.ObjectId().toString(),
      email: 'customer@example.com',
      role: 'customer',
    });
    const driverToken = signToken({
      id: new mongoose.Types.ObjectId().toString(),
      email: 'driver@example.com',
      role: 'driver',
    });
    const adminToken = signToken({
      id: new mongoose.Types.ObjectId().toString(),
      email: AUTHORIZED_EMAIL,
      role: 'admin',
    });

    const endpoints = [
      { method: 'GET', path: '/api/admin/parcels', expectedStatus: 200 },
      { method: 'GET', path: '/api/admin/freight-shifting', expectedStatus: 200 },
      { method: 'GET', path: '/api/admin/tariffs', expectedStatus: 200 },
      { method: 'GET', path: '/api/admin/reports/transactions', expectedStatus: 200 },
      { method: 'GET', path: '/api/admin/cancellations-complaints', expectedStatus: 200 },
      {
        method: 'POST',
        path: '/api/admin/complaints/CMP-2026-001/resolve',
        body: { resolutionNotes: 'Verified route calculation and issued simulated credit.' },
        expectedStatus: 200,
      },
      { method: 'GET', path: '/api/admin/support', expectedStatus: 200 },
      {
        method: 'POST',
        path: '/api/admin/support/SUP-2026-001/resolve',
        body: { resolutionNotes: 'Sent accepted permit PDF specifications to driver.' },
        expectedStatus: 200,
      },
      {
        method: 'POST',
        path: '/api/admin/notifications/broadcast',
        body: {
          audience: 'ALL_USERS',
          title: 'Scheduled Safety Audit',
          message: 'Simulated platform check active under DEMO_MODE=true.',
        },
        expectedStatus: 201,
      },
    ];

    try {
      for (const ep of endpoints) {
        const initBase = {
          method: ep.method,
          headers: { 'Content-Type': 'application/json' },
          ...(ep.body ? { body: JSON.stringify(ep.body) } : {}),
        };

        const unauthRes = await fetch(`${baseUrl}${ep.path}`, initBase);
        assert.strictEqual(unauthRes.status, 401, `${ep.method} ${ep.path} must return 401 unauthenticated`);

        const custRes = await fetch(`${baseUrl}${ep.path}`, {
          ...initBase,
          headers: { ...initBase.headers, Authorization: `Bearer ${customerToken}` },
        });
        assert.strictEqual(custRes.status, 403, `${ep.method} ${ep.path} must return 403 for customer`);

        const drvRes = await fetch(`${baseUrl}${ep.path}`, {
          ...initBase,
          headers: { ...initBase.headers, Authorization: `Bearer ${driverToken}` },
        });
        assert.strictEqual(drvRes.status, 403, `${ep.method} ${ep.path} must return 403 for driver`);

        const admRes = await fetch(`${baseUrl}${ep.path}`, {
          ...initBase,
          headers: { ...initBase.headers, Authorization: `Bearer ${adminToken}` },
        });
        const admJson = await admRes.json();
        assert.strictEqual(admRes.status, ep.expectedStatus, `${ep.method} ${ep.path} must succeed for Super Admin`);
        assert.strictEqual(admJson.success, true);
      }

      const auditRes = await fetch(`${baseUrl}/api/admin/audit-logs?limit=50`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const auditJson = await auditRes.json();
      assert.strictEqual(auditRes.status, 200);
      const actions = new Set((auditJson.data.logs || []).map((entry) => entry.action));
      assert.ok(actions.has('COMPLAINT_RESOLVED'), 'Audit log should contain COMPLAINT_RESOLVED');
      assert.ok(actions.has('SUPPORT_TICKET_RESOLVED'), 'Audit log should contain SUPPORT_TICKET_RESOLVED');
      assert.ok(actions.has('ADMIN_ADVISORY_BROADCAST'), 'Audit log should contain ADMIN_ADVISORY_BROADCAST');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('4. Frontend exposes dedicated /admin/login route without secrets and renders all 12 Admin Dashboard sections', () => {
    const appSrc = fs.readFileSync(path.join(repoRoot, 'client/src/App.jsx'), 'utf8');
    const adminLoginSrc = fs.readFileSync(path.join(repoRoot, 'client/src/pages/AdminLoginPage.jsx'), 'utf8');
    const adminDashSrc = fs.readFileSync(path.join(repoRoot, 'client/src/pages/AdminDashboardPage.jsx'), 'utf8');

    assert.ok(appSrc.includes('path="/admin/login"'), 'App.jsx must mount /admin/login route');
    assert.ok(adminLoginSrc.includes('adminLogin('), 'AdminLoginPage must submit through AuthContext.adminLogin');
    assert.ok(!adminLoginSrc.includes('register'), 'AdminLoginPage must not include public admin registration');
    assert.ok(!/\$2[aby]\$/.test(adminLoginSrc), 'AdminLoginPage must contain zero bcrypt hashes');

    for (const sectionId of [
      'admin-section-overview',
      'admin-section-customers',
      'admin-section-onboarding',
      'admin-section-verification',
      'admin-section-regulatory',
      'admin-section-rides',
      'admin-section-parcels',
      'admin-section-freight-shifting',
      'admin-section-tariffs',
      'admin-section-revenue-reports',
      'admin-section-complaints',
      'admin-section-support',
      'admin-section-audit',
    ]) {
      assert.ok(adminDashSrc.includes(sectionId), `AdminDashboardPage.jsx must render #${sectionId}`);
    }
  });
});

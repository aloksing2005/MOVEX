/**
 * MOVEX — Secure Super Admin Authentication Verification Suite
 *
 * Verifies:
 *  1. Authorized admin email (aloksingh10082005@gmail.com) + correct bcrypt secret hash -> Admin access granted + HttpOnly cookie set
 *  2. Same authorized email + incorrect password -> Denied (401) + lockout after repeated failures (429)
 *  3. Any other email -> Admin login & API access denied (403 ERR_ADMIN_EMAIL_RESTRICTED)
 *  4. Customer account -> Admin API routes return HTTP 403
 *  5. Driver account -> Admin API routes return HTTP 403
 *  6. Direct /api/admin/* request without authorization -> HTTP 401; with unauthorized admin JWT -> HTTP 403
 *  7. Logout -> Invalidates active admin session & clears cookie; replaying old cookie/JWT fails with 401 ERR_SESSION_REVOKED
 *  8. No hardcoded admin credentials/digests in frontend & no client-side admin bypass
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
const ROTATED_TEST_PASSWORD = `MovexSuperAdmin#${Date.now()}!`;
const ROTATED_BCRYPT_HASH = bcrypt.hashSync(ROTATED_TEST_PASSWORD, 10);

let config;
let parseAdminEmailConfig;
let parseAdminPasswordHash;
let authRoutes;
let adminRoutes;
let errorHandler;
let User;
let authService;
let clearRevokedSessionsForTest;

before(async () => {
  ({
    config,
    parseAdminEmailConfig,
    parseAdminPasswordHash,
  } = await import('../src/config/env.js'));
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

describe('MOVEX Super Admin Security Controls', () => {
  test('1. Authorized email + rotated bcrypt ADMIN_PASSWORD_HASH grants Super Admin session & sets HttpOnly cookie', async () => {
    process.env.ADMIN_PASSWORD_HASH = ROTATED_BCRYPT_HASH;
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
          comparePassword: async () => false, // Even stale DB password cannot bypass ADMIN_PASSWORD_HASH
          toSafeObject: () => ({
            id: adminId,
            name: 'Alok Singh',
            email: AUTHORIZED_EMAIL,
            role: 'admin',
            isActive: true,
          }),
        }),
      };
    };

    const { server, baseUrl } = await startTestServer();
    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: AUTHORIZED_EMAIL, password: ROTATED_TEST_PASSWORD }),
      });
      const loginJson = await loginRes.json();

      assert.strictEqual(loginRes.status, 200);
      assert.strictEqual(loginJson.data.user.email, AUTHORIZED_EMAIL);
      assert.strictEqual(loginJson.data.user.role, 'admin');

      const setCookie = loginRes.headers.get('set-cookie') || '';
      assert.match(setCookie, /movex_session=/);
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /SameSite=Lax/i);

      const cookiePair = setCookie.split(';')[0];
      const adminOverviewRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Cookie: cookiePair },
      });
      assert.strictEqual(adminOverviewRes.status, 200);
    } finally {
      User.findOne = origFindOne;
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('2. Same authorized email with wrong password is denied (401) and locks out after 5 failed attempts (429)', async () => {
    process.env.ADMIN_PASSWORD_HASH = ROTATED_BCRYPT_HASH;
    const origFindOne = User.findOne;
    const adminId = new mongoose.Types.ObjectId();

    User.findOne = () => ({
      select: async () => ({
        _id: adminId,
        email: AUTHORIZED_EMAIL,
        role: 'admin',
        isActive: true,
        comparePassword: async () => true,
      }),
    });

    const { server, baseUrl } = await startTestServer();
    try {
      for (let i = 0; i < 5; i += 1) {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: AUTHORIZED_EMAIL, password: 'WrongPassword!123' }),
        });
        assert.strictEqual(res.status, 401);
      }

      // 6th attempt even with valid password is temporarily locked out
      const lockedRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: AUTHORIZED_EMAIL, password: ROTATED_TEST_PASSWORD }),
      });
      const lockedJson = await lockedRes.json();
      assert.strictEqual(lockedRes.status, 429);
      assert.strictEqual(lockedJson.code, 'ERR_LOGIN_LOCKED');
    } finally {
      User.findOne = origFindOne;
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('3. Any other email (even with admin role in payload/DB) is denied (403) and secondary admin creation blocked', async () => {
    const origFindOne = User.findOne;
    User.findOne = () => ({
      select: async () => ({
        _id: new mongoose.Types.ObjectId(),
        email: 'rogueadmin@movex.test',
        role: 'admin',
        isActive: true,
        comparePassword: async () => true,
      }),
    });

    const { server, baseUrl } = await startTestServer();
    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'rogueadmin@movex.test', password: ROTATED_TEST_PASSWORD }),
      });
      assert.strictEqual(loginRes.status, 403);

      // Even with a rogue admin JWT signed directly, requireSuperAdmin blocks /api/admin/*
      const rogueToken = jwt.sign(
        { id: new mongoose.Types.ObjectId().toString(), role: 'admin', email: 'rogueadmin@movex.test' },
        config.jwtSecret,
        { expiresIn: '1h' },
      );
      const apiRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Authorization: `Bearer ${rogueToken}` },
      });
      assert.strictEqual(apiRes.status, 403);

      // User schema pre-save rejects assigning admin role to another email
      const unauthorizedDoc = new User({
        name: 'Rogue Admin',
        email: 'rogue@movex.test',
        phone: '9876543210',
        password: 'ValidPassword123',
        role: 'admin',
      });
      await assert.rejects(async () => unauthorizedDoc.save(), /authorized Super Admin/i);
    } finally {
      User.findOne = origFindOne;
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('4 & 5 & 6. Customer, Driver, and Unauthenticated requests receive HTTP 401/403 on /api/admin/*', async () => {
    const customerToken = jwt.sign(
      { id: new mongoose.Types.ObjectId().toString(), role: 'passenger' },
      config.jwtSecret,
      { expiresIn: '1h' },
    );
    const driverToken = jwt.sign(
      { id: new mongoose.Types.ObjectId().toString(), role: 'driver' },
      config.jwtSecret,
      { expiresIn: '1h' },
    );

    const { server, baseUrl } = await startTestServer();
    try {
      const unauth = await fetch(`${baseUrl}/api/admin/overview`);
      assert.strictEqual(unauth.status, 401);

      const custRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Authorization: `Bearer ${customerToken}` },
      });
      assert.strictEqual(custRes.status, 403);

      const drvRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Authorization: `Bearer ${driverToken}` },
      });
      assert.strictEqual(drvRes.status, 403);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('7. Logout revokes admin session token and clears HttpOnly cookie (replay rejected with 401)', async () => {
    process.env.ADMIN_PASSWORD_HASH = ROTATED_BCRYPT_HASH;
    const origFindOne = User.findOne;
    const adminId = new mongoose.Types.ObjectId();

    User.findOne = () => ({
      select: async () => ({
        _id: adminId,
        name: 'Alok Singh',
        email: AUTHORIZED_EMAIL,
        role: 'admin',
        isActive: true,
        comparePassword: async () => false,
        toSafeObject: () => ({ id: adminId, email: AUTHORIZED_EMAIL, role: 'admin', isActive: true }),
      }),
    });

    const { server, baseUrl } = await startTestServer();
    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: AUTHORIZED_EMAIL, password: ROTATED_TEST_PASSWORD }),
      });
      const cookiePair = (loginRes.headers.get('set-cookie') || '').split(';')[0];

      const beforeLogout = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Cookie: cookiePair },
      });
      assert.strictEqual(beforeLogout.status, 200);

      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: cookiePair },
      });
      assert.strictEqual(logoutRes.status, 200);
      assert.match(logoutRes.headers.get('set-cookie') || '', /movex_session=;/);

      // Replaying captured cookie after logout fails with 401 ERR_SESSION_REVOKED
      const replayRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Cookie: cookiePair },
      });
      const replayJson = await replayRes.json();
      assert.strictEqual(replayRes.status, 401);
      assert.strictEqual(replayJson.code, 'ERR_SESSION_REVOKED');
    } finally {
      User.findOne = origFindOne;
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('8. Frontend eliminates client-side admin passwords/digests/bypasses & env guards enforce bcrypt hash', () => {
    const adminAuthSrc = fs.readFileSync(path.join(repoRoot, 'client/src/utils/adminAuth.js'), 'utf8');
    const authCtxSrc = fs.readFileSync(path.join(repoRoot, 'client/src/context/AuthContext.jsx'), 'utf8');
    const adminPageSrc = fs.readFileSync(path.join(repoRoot, 'client/src/pages/AdminDashboardPage.jsx'), 'utf8');
    const protectedSrc = fs.readFileSync(path.join(repoRoot, 'client/src/components/ProtectedRoute.jsx'), 'utf8');

    assert.strictEqual(adminAuthSrc.includes('ADMIN_CREDENTIAL_DIGEST'), false);
    assert.strictEqual(adminAuthSrc.includes('verifyAuthorizedAdminCredentials'), false);
    assert.strictEqual(adminAuthSrc.includes('DEMO_ADMIN_TOKEN'), false);
    assert.strictEqual(authCtxSrc.includes('verifyAuthorizedAdminCredentials'), false);
    assert.strictEqual(authCtxSrc.includes('DEMO_ADMIN_TOKEN'), false);
    assert.strictEqual(adminPageSrc.includes('isDemoAdminSession'), false);
    assert.strictEqual(protectedSrc.includes('isAuthorizedAdminEmail'), true);

    assert.throws(() => parseAdminPasswordHash('PlaintextNotAllowed123'), /bcrypt hash/i);
    assert.throws(() => parseAdminEmailConfig('attacker@evil.com'), /authorized Super Admin email/i);
  });
});

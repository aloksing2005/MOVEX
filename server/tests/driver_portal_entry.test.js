/**
 * MOVEX — Homepage Driver Portal Entry & Security Verification Suite
 *
 * Verifies:
 *  1. Homepage header navigation exposes dedicated Driver Portal button (desktop + mobile drawer) with steering-wheel icon
 *  2. Homepage Drive with MOVEX section includes description, all 5 vehicle types, Driver Login & Become a Driver / Register CTAs
 *  3. LoginPage supports ?role=driver context while reusing existing single auth flow
 *  4. Role & approval security: passengers cannot access /driver/dashboard or /api/driver/*; failed/unapproved driver logins are rejected
 */

import { describe, test, before } from 'node:test';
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

let config;
let authRoutes;
let driverRoutes;
let errorHandler;
let User;
let DriverOnboarding;

before(async () => {
  ({ config } = await import('../src/config/env.js'));
  ({ default: authRoutes } = await import('../src/routes/authRoutes.js'));
  ({ default: driverRoutes } = await import('../src/routes/driverRoutes.js'));
  ({ errorHandler } = await import('../src/middleware/errorHandler.js'));
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: DriverOnboarding } = await import('../src/models/DriverOnboarding.js'));
});

async function invokeRouter(mountPath, router, { method = 'GET', url = '/', token = null, body = null } = {}) {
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

describe('1. Homepage Driver Portal Navigation & Partner Card Contracts', () => {
  test('1.1 Navbar includes Driver Portal button with steering-wheel icon on desktop and mobile menu', () => {
    const navSrc = fs.readFileSync(path.join(repoRoot, 'client/src/components/Navbar.jsx'), 'utf8');
    assert.strictEqual(navSrc.includes('id="nav-driver-portal-btn"'), true);
    assert.strictEqual(navSrc.includes('id="nav-mobile-driver-portal-link"'), true);
    assert.strictEqual(navSrc.includes('<SteeringWheelIcon />'), true);
    assert.strictEqual(navSrc.includes('to="/login?role=driver"'), true);
    assert.strictEqual(navSrc.includes('>Driver Portal<'), true);
  });

  test('1.2 HomePage Drive with MOVEX card displays required heading, description, 5 vehicle types, and CTAs', () => {
    const homeSrc = fs.readFileSync(path.join(repoRoot, 'client/src/pages/HomePage.jsx'), 'utf8');
    assert.strictEqual(homeSrc.includes('Drive with MOVEX'), true);
    assert.strictEqual(
      homeSrc.includes('Join MOVEX as a Driver Partner and start earning with your vehicle.'),
      true,
    );
    for (const label of [
      'Bike Driver',
      'Auto Driver',
      'Car Driver',
      'Electric Rickshaw Driver',
      'Mini Truck / Parcel Driver',
    ]) {
      assert.strictEqual(homeSrc.includes(label), true, `Missing vehicle type: ${label}`);
    }
    assert.strictEqual(homeSrc.includes('id="homepage-driver-login-cta"'), true);
    assert.strictEqual(homeSrc.includes('id="homepage-driver-register-cta"'), true);
    assert.strictEqual(homeSrc.includes('to="/login?role=driver"'), true);
    assert.strictEqual(homeSrc.includes('to="/driver/register"'), true);
  });

  test('1.3 LoginPage reuses single auth flow while highlighting Driver Partner Portal when role=driver', () => {
    const loginSrc = fs.readFileSync(path.join(repoRoot, 'client/src/pages/LoginPage.jsx'), 'utf8');
    assert.strictEqual(loginSrc.includes("get('role') === 'driver'"), true);
    assert.strictEqual(loginSrc.includes('id="login-driver-portal-badge"'), true);
    assert.strictEqual(loginSrc.includes("loggedUser?.role === 'driver'"), true);
    assert.strictEqual(loginSrc.includes("navigate('/driver/dashboard', { replace: true })"), true);
  });
});

describe('2. Driver Portal Auth, Approval Gate & Role Isolation Security', () => {
  test('2.1 Passenger token cannot access /api/driver/* endpoints (HTTP 403 ERR_FORBIDDEN_ROLE)', async () => {
    const passengerToken = jwt.sign(
      { id: new mongoose.Types.ObjectId().toString(), role: 'passenger' },
      config.jwtSecret,
      { expiresIn: '1h' },
    );

    const profileRes = await invokeRouter('/api/driver', driverRoutes, {
      method: 'GET',
      url: '/profile',
      token: passengerToken,
    });
    assert.strictEqual(profileRes.status, 403);
    assert.strictEqual(profileRes.body.code, 'ERR_FORBIDDEN_ROLE');
  });

  test('2.2 Unapproved driver login fails with HTTP 403 and wrong password fails with HTTP 401', async () => {
    const origFindOne = User.findOne;
    const origOnbFindOne = DriverOnboarding.findOne;
    const drvId = new mongoose.Types.ObjectId();

    User.findOne = () => ({
      select: async () => ({
        _id: drvId,
        email: 'unapproved.driver@movex.test',
        role: 'driver',
        isActive: true,
        comparePassword: async (pw) => pw === 'CorrectDriver123!',
      }),
    });
    DriverOnboarding.findOne = () => ({
      sort: async () => ({ status: 'UNDER_REVIEW' }),
    });

    try {
      const badPw = await invokeRouter('/api/auth', authRoutes, {
        method: 'POST',
        url: '/login',
        body: { email: 'unapproved.driver@movex.test', password: 'WrongPassword123!' },
      });
      assert.strictEqual(badPw.status, 401);

      const unapproved = await invokeRouter('/api/auth', authRoutes, {
        method: 'POST',
        url: '/login',
        body: { email: 'unapproved.driver@movex.test', password: 'CorrectDriver123!' },
      });
      assert.strictEqual(unapproved.status, 403);
      assert.strictEqual(unapproved.body.code, 'ERR_DRIVER_UNDER_REVIEW');
    } finally {
      User.findOne = origFindOne;
      DriverOnboarding.findOne = origOnbFindOne;
    }
  });
});

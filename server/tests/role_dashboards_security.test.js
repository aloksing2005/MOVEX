/**
 * MOVEX — Role-Separated Dashboards & Backend API Enforcement Test Suite
 *
 * Verifies Customer, Driver, and Admin dashboard isolation, API role enforcement,
 * DEMO_ONLY driver earnings boundaries, mass-assignment prevention on profile updates,
 * and UI route/navigation separation contracts.
 */

import { describe, test, before, beforeEach } from 'node:test';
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
let protect;
let requireRole;
let rideRoutes;
let parcelRoutes;
let freightRoutes;
let driverRoutes;
let adminRoutes;
let authRoutes;
let errorHandler;
let User;
let authService;
let getCustomersDirectory;
let getAdminServicesOverview;
let getAdminSystemConfig;

before(async () => {
  ({ config } = await import('../src/config/env.js'));
  ({ protect, requireRole } = await import('../src/middleware/authMiddleware.js'));
  ({ default: rideRoutes } = await import('../src/routes/rideRoutes.js'));
  ({ default: parcelRoutes } = await import('../src/routes/parcelRoutes.js'));
  ({ default: freightRoutes } = await import('../src/routes/freightRoutes.js'));
  ({ default: driverRoutes } = await import('../src/routes/driverRoutes.js'));
  ({ default: adminRoutes } = await import('../src/routes/adminRoutes.js'));
  ({ default: authRoutes } = await import('../src/routes/authRoutes.js'));
  ({ errorHandler } = await import('../src/middleware/errorHandler.js'));
  ({ default: User } = await import('../src/models/User.js'));
  authService = await import('../src/services/authService.js');
  ({
    getCustomersDirectory,
    getAdminServicesOverview,
    getAdminSystemConfig,
  } = await import('../src/services/adminService.js'));
});

function signRoleToken(payload) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '1h' });
}

async function dispatchApp(mountPath, router, { method = 'GET', url = '/', token = null, body = null } = {}) {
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

describe('1. Backend Role Enforcement Across Customer, Driver, and Admin Routes', () => {
  beforeEach(() => {
    authService.resetLoginLockoutsForTest();
  });

  test('1.1 Customer booking/cancellation endpoints reject driver and admin tokens with HTTP 403', async () => {
    const driverToken = signRoleToken({ id: new mongoose.Types.ObjectId().toString(), role: 'driver' });
    const adminToken = signRoleToken({
      id: new mongoose.Types.ObjectId().toString(),
      role: 'admin',
      email: 'aloksingh10082005@gmail.com',
    });

    const rideDriverRes = await dispatchApp('/api/rides', rideRoutes, {
      method: 'GET',
      url: '/',
      token: driverToken,
    });
    assert.strictEqual(rideDriverRes.status, 403);

    const rideAdminRes = await dispatchApp('/api/rides', rideRoutes, {
      method: 'POST',
      url: '/',
      token: adminToken,
      body: { pickup: { address: 'Indore' }, destination: { address: 'Pithampur' } },
    });
    assert.strictEqual(rideAdminRes.status, 403);

    const parcelDriverRes = await dispatchApp('/api/parcels', parcelRoutes, {
      method: 'POST',
      url: '/',
      token: driverToken,
      body: {},
    });
    assert.strictEqual(parcelDriverRes.status, 403);

    const freightDriverRes = await dispatchApp('/api/freight', freightRoutes, {
      method: 'POST',
      url: '/',
      token: driverToken,
      body: {},
    });
    assert.strictEqual(freightDriverRes.status, 403);
  });

  test('1.2 Driver /api/driver/jobs returns DEMO ONLY earnings and blocks customer/admin roles', async () => {
    const passengerToken = signRoleToken({ id: new mongoose.Types.ObjectId().toString(), role: 'passenger' });
    const driverToken = signRoleToken({ id: new mongoose.Types.ObjectId().toString(), role: 'driver' });

    const forbidden = await dispatchApp('/api/driver', driverRoutes, {
      method: 'GET',
      url: '/jobs',
      token: passengerToken,
    });
    assert.strictEqual(forbidden.status, 403);

    const allowed = await dispatchApp('/api/driver', driverRoutes, {
      method: 'GET',
      url: '/jobs',
      token: driverToken,
    });
    assert.strictEqual(allowed.status, 200);
    assert.strictEqual(allowed.body.data.earnings.isDemoOnly, true);
    assert.strictEqual(allowed.body.data.earnings.payoutsEnabled, false);
    assert.strictEqual(allowed.body.data.earnings.commercialDispatchEnabled, false);
    assert.match(allowed.body.data.earnings.badge, /DEMO ONLY/i);
  });

  test('1.3 Admin /api/admin/customers, /services, /config block non-admin roles and return safe 14-service lock state', async () => {
    const passengerToken = signRoleToken({ id: new mongoose.Types.ObjectId().toString(), role: 'passenger' });
    const superAdminToken = signRoleToken({
      id: new mongoose.Types.ObjectId().toString(),
      role: 'admin',
      email: 'aloksingh10082005@gmail.com',
    });

    const denied = await dispatchApp('/api/admin', adminRoutes, {
      method: 'GET',
      url: '/customers',
      token: passengerToken,
    });
    assert.strictEqual(denied.status, 403);

    const customersRes = await dispatchApp('/api/admin', adminRoutes, {
      method: 'GET',
      url: '/customers',
      token: superAdminToken,
    });
    assert.strictEqual(customersRes.status, 200);
    assert.ok(Array.isArray(customersRes.body.data.customers));
    for (const c of customersRes.body.data.customers) {
      assert.strictEqual(c.password, undefined);
      assert.strictEqual(c.passwordResetTokenHash, undefined);
    }

    const servicesRes = await dispatchApp('/api/admin', adminRoutes, {
      method: 'GET',
      url: '/services',
      token: superAdminToken,
    });
    assert.strictEqual(servicesRes.status, 200);
    assert.strictEqual(servicesRes.body.data.services.length, 14);
    assert.strictEqual(servicesRes.body.data.commercialLock.publicBookingBlocked, true);
    assert.strictEqual(servicesRes.body.data.commercialLock.realPaymentsBlocked, true);

    const configRes = await dispatchApp('/api/admin', adminRoutes, {
      method: 'GET',
      url: '/config',
      token: superAdminToken,
    });
    assert.strictEqual(configRes.status, 200);
    assert.strictEqual(configRes.body.data.demoMode, true);
    assert.strictEqual(configRes.body.data.commercialSafeguards.realPayoutsEnabled, false);
  });

  test('1.4 PATCH /api/auth/me updates name/phone cleanly and blocks role/isActive escalation', async () => {
    const mockId = new mongoose.Types.ObjectId();
    const passengerToken = signRoleToken({ id: mockId.toString(), role: 'passenger' });

    const escalationRes = await dispatchApp('/api/auth', authRoutes, {
      method: 'PATCH',
      url: '/me',
      token: passengerToken,
      body: { name: 'Attacker', role: 'admin' },
    });
    assert.strictEqual(escalationRes.status, 403);
    assert.strictEqual(escalationRes.body.code, 'ERR_PROFILE_PROTECTED_FIELD');

    const origFindById = User.findById;
    const fakeUser = {
      _id: mockId,
      name: 'Old Name',
      email: 'cust@movex.test',
      phone: '9876543210',
      role: 'passenger',
      isActive: true,
      save: async () => {},
      toSafeObject() {
        return {
          id: this._id,
          name: this.name,
          email: this.email,
          phone: this.phone,
          role: this.role,
          isActive: this.isActive,
        };
      },
    };
    User.findById = async () => fakeUser;

    try {
      const okRes = await dispatchApp('/api/auth', authRoutes, {
        method: 'PATCH',
        url: '/me',
        token: passengerToken,
        body: { name: 'Aarav Updated', phone: '9876543211' },
      });
      assert.strictEqual(okRes.status, 200);
      assert.strictEqual(okRes.body.data.user.name, 'Aarav Updated');
      assert.strictEqual(okRes.body.data.user.phone, '9876543211');
      assert.strictEqual(okRes.body.data.user.role, 'passenger');
    } finally {
      User.findById = origFindById;
    }
  });

  test('1.5 Admin service helpers enforce synthetic/safe boundaries cleanly', async () => {
    const dir = await getCustomersDirectory();
    assert.ok(Array.isArray(dir.customers));
    const srvOverview = getAdminServicesOverview();
    assert.strictEqual(srvOverview.totalServices, 14);
    const sysCfg = getAdminSystemConfig();
    assert.strictEqual(sysCfg.demoMode, true);
    assert.strictEqual(sysCfg.jwtSecret, undefined);
  });
});

describe('2. Frontend Route Separation, Role Navigation, and Dashboard Contracts', () => {
  test('2.1 App.jsx configures separate Customer, Driver, and Admin role routes', () => {
    const appSrc = fs.readFileSync(path.join(repoRoot, 'client/src/App.jsx'), 'utf8');
    assert.strictEqual(appSrc.includes('path="/customer/dashboard"'), true);
    assert.strictEqual(appSrc.includes('path="/driver/dashboard"'), true);
    assert.strictEqual(appSrc.includes('path="/admin/dashboard"'), true);
    assert.strictEqual(appSrc.includes('<ProtectedRoute requiredRole="passenger">'), true);
    assert.strictEqual(appSrc.includes('<ProtectedRoute requiredRole="driver">'), true);
    assert.strictEqual(appSrc.includes('<ProtectedRoute requiredRole="admin">'), true);
  });

  test('2.2 Navbar.jsx renders separate navigation items per role', () => {
    const navSrc = fs.readFileSync(path.join(repoRoot, 'client/src/components/Navbar.jsx'), 'utf8');
    // Customer nav
    assert.strictEqual(navSrc.includes("to: '/customer/dashboard?tab=home'"), true);
    assert.strictEqual(navSrc.includes("to: '/customer/dashboard?tab=services'"), true);
    assert.strictEqual(navSrc.includes("to: '/customer/dashboard?tab=bookings'"), true);
    assert.strictEqual(navSrc.includes("to: '/customer/dashboard?tab=profile'"), true);
    // Driver nav
    assert.strictEqual(navSrc.includes("to: '/driver/dashboard?tab=dashboard'"), true);
    assert.strictEqual(navSrc.includes("to: '/driver/dashboard?tab=applications'"), true);
    assert.strictEqual(navSrc.includes("to: '/driver/dashboard?tab=documents'"), true);
    assert.strictEqual(navSrc.includes("to: '/driver/dashboard?tab=jobs'"), true);
    assert.strictEqual(navSrc.includes("to: '/driver/dashboard?tab=profile'"), true);
    // Admin nav
    assert.strictEqual(navSrc.includes("to: '/admin/dashboard?tab=overview'"), true);
    assert.strictEqual(navSrc.includes("to: '/admin/dashboard?tab=customers'"), true);
    assert.strictEqual(navSrc.includes("to: '/admin/dashboard?tab=drivers'"), true);
    assert.strictEqual(navSrc.includes("to: '/admin/dashboard?tab=services'"), true);
    assert.strictEqual(navSrc.includes("to: '/admin/dashboard?tab=bookings'"), true);
    assert.strictEqual(navSrc.includes("to: '/admin/dashboard?tab=reports'"), true);
    assert.strictEqual(navSrc.includes("to: '/admin/dashboard?tab=settings'"), true);
  });

  test('2.3 Customer DashboardPage removes all driver and admin links and supports services/bookings/profile/support', () => {
    const dashSrc = fs.readFileSync(path.join(repoRoot, 'client/src/pages/DashboardPage.jsx'), 'utf8');
    assert.strictEqual(dashSrc.includes('/driver/dashboard'), false);
    assert.strictEqual(dashSrc.includes('/admin/dashboard'), false);
    assert.strictEqual(dashSrc.includes('customer-services-section'), true);
    assert.strictEqual(dashSrc.includes('customer-bookings-section'), true);
    assert.strictEqual(dashSrc.includes('customer-profile-edit-form'), true);
    assert.strictEqual(dashSrc.includes('customer-help-support-card'), true);
  });

  test('2.4 DriverDashboardPage includes Applications, Documents, Jobs, Profile tabs and DEMO ONLY earnings', () => {
    const drvSrc = fs.readFileSync(path.join(repoRoot, 'client/src/pages/DriverDashboardPage.jsx'), 'utf8');
    assert.strictEqual(drvSrc.includes("id: 'applications'"), true);
    assert.strictEqual(drvSrc.includes("id: 'documents'"), true);
    assert.strictEqual(drvSrc.includes("id: 'jobs'"), true);
    assert.strictEqual(drvSrc.includes("id: 'profile'"), true);
    assert.strictEqual(drvSrc.includes('driver-tab-'), true);
    assert.strictEqual(drvSrc.includes('DEMO ONLY'), true);
  });

  test('2.5 AdminDashboardPage exposes Customers, Drivers, Services, Bookings, Reports, Settings sections', () => {
    const admSrc = fs.readFileSync(path.join(repoRoot, 'client/src/pages/AdminDashboardPage.jsx'), 'utf8');
    assert.strictEqual(admSrc.includes('admin-section-customers'), true);
    assert.strictEqual(admSrc.includes('admin-section-onboarding'), true);
    assert.strictEqual(admSrc.includes('admin-section-regulatory'), true);
    assert.strictEqual(admSrc.includes('admin-section-rides'), true);
    assert.strictEqual(admSrc.includes('admin-section-audit'), true);
    assert.strictEqual(admSrc.includes('admin-section-settings'), true);
  });
});

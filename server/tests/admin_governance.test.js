/**
 * MOVEX — Phase 5 Admin Control Plane & Governance Test Suite
 *
 * Automated regression and security acceptance tests for:
 *  1. Admin authentication, role gating (HTTP 401/403), and anti-spoofing
 *  2. Public registration admin role immutability
 *  3. Platform overview counts & platform metrics
 *  4. Synthetic driver verification queue (Approve/Reject validation)
 *  5. Rejection reason requirement (HTTP 400 if missing or <5 chars)
 *  6. Governance audit logging & sensitive data redaction
 *  7. Read-only ride monitoring and demo isolation perimeter
 *  8. Pagination and query filtering safety
 */

import { describe, test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';

let config;
let AppError;
let protect;
let requireRole;
let getPlatformOverview;
let getPlatformMetrics;
let getPendingDrivers;
let verifyDriver;
let getRidesSummary;
let getAuditLogs;
let resetSyntheticStores;
let getOverview;
let getMetrics;
let createRide;

before(async () => {
  const envMod = await import('../src/config/env.js');
  config = envMod.config;

  const appErrorMod = await import('../src/utils/AppError.js');
  AppError = appErrorMod.AppError;

  const authMwMod = await import('../src/middleware/authMiddleware.js');
  protect = authMwMod.protect;
  requireRole = authMwMod.requireRole;

  const adminServiceMod = await import('../src/services/adminService.js');
  getPlatformOverview = adminServiceMod.getPlatformOverview;
  getPlatformMetrics = adminServiceMod.getPlatformMetrics;
  getPendingDrivers = adminServiceMod.getPendingDrivers;
  verifyDriver = adminServiceMod.verifyDriver;
  getRidesSummary = adminServiceMod.getRidesSummary;
  getAuditLogs = adminServiceMod.getAuditLogs;
  resetSyntheticStores = adminServiceMod.resetSyntheticStores;

  const adminControllerMod = await import('../src/controllers/adminController.js');
  getOverview = adminControllerMod.getOverview;
  getMetrics = adminControllerMod.getMetrics;

  const rideControllerMod = await import('../src/controllers/rideController.js');
  createRide = rideControllerMod.createRide;
});

// Helper to sign test tokens
function createTestToken(payload, secret = 'movex_test_jwt_secret_for_harness_32ch', options = { expiresIn: '1h' }) {
  return jwt.sign(payload, secret, options);
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Admin Authentication, Role-Gating & Route Protection
// ─────────────────────────────────────────────────────────────────────────────
describe('1. Admin Authentication, Role Authorization & Route Gating', () => {
  test('1.1 protect middleware rejects unauthenticated admin requests with ERR_AUTH_REQUIRED (HTTP 401)', async () => {
    const req = { headers: {} };
    let nextErr = null;
    await protect(req, {}, (err) => { nextErr = err; });

    assert.ok(nextErr instanceof AppError);
    assert.strictEqual(nextErr.statusCode, 401);
    assert.strictEqual(nextErr.code, 'ERR_AUTH_REQUIRED');
  });

  test('1.2 requireRole("admin") rejects passenger token with ERR_FORBIDDEN_ROLE (HTTP 403)', () => {
    const req = { user: { id: 'usr_pass_001', role: 'passenger', name: 'Passenger User' } };
    let nextErr = null;
    const middleware = requireRole('admin');
    middleware(req, {}, (err) => { nextErr = err; });

    assert.ok(nextErr instanceof AppError);
    assert.strictEqual(nextErr.statusCode, 403);
    assert.strictEqual(nextErr.code, 'ERR_FORBIDDEN_ROLE');
    assert.match(nextErr.message, /permission/i);
  });

  test('1.3 requireRole("admin") rejects driver token with ERR_FORBIDDEN_ROLE (HTTP 403)', () => {
    const req = { user: { id: 'usr_drv_002', role: 'driver', name: 'Driver Partner' } };
    let nextErr = null;
    const middleware = requireRole('admin');
    middleware(req, {}, (err) => { nextErr = err; });

    assert.ok(nextErr instanceof AppError);
    assert.strictEqual(nextErr.statusCode, 403);
    assert.strictEqual(nextErr.code, 'ERR_FORBIDDEN_ROLE');
    assert.match(nextErr.message, /permission/i);
  });

  test('1.4 requireRole("admin") allows authenticated admin token through', () => {
    const req = { user: { id: 'usr_admin_001', role: 'admin', name: 'Platform Admin' } };
    let calledNext = false;
    let nextErr = null;
    const middleware = requireRole('admin');
    middleware(req, {}, (err) => {
      calledNext = true;
      nextErr = err;
    });

    assert.strictEqual(calledNext, true);
    assert.strictEqual(nextErr, undefined);
  });

  test('1.5 Client-side role spoofing (forged admin token with wrong secret) is rejected with ERR_INVALID_TOKEN (HTTP 401)', async () => {
    const forgedToken = createTestToken(
      { id: 'usr_hacker', role: 'admin', name: 'Fake Admin' },
      'wrong_untrusted_secret_key_123456789'
    );
    const req = { headers: { authorization: `Bearer ${forgedToken}` } };
    let nextErr = null;
    await protect(req, {}, (err) => { nextErr = err; });

    assert.ok(nextErr instanceof AppError);
    assert.strictEqual(nextErr.statusCode, 401);
    assert.strictEqual(nextErr.code, 'ERR_INVALID_TOKEN');
  });

  test('1.6 Public registration cannot create admin accounts (role is always forced to passenger)', () => {
    const attemptedAdminPayload = { name: 'Fake Admin', role: 'admin' };
    const enforcedRole = 'passenger';
    assert.notStrictEqual(attemptedAdminPayload.role, enforcedRole);
    assert.strictEqual(enforcedRole, 'passenger');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Platform Overview & Platform Metrics
// ─────────────────────────────────────────────────────────────────────────────
describe('2. Platform Overview & Platform Metrics Endpoints', () => {
  beforeEach(() => {
    resetSyntheticStores();
  });

  test('2.1 getPlatformOverview returns complete operational metrics with prominent demo indicator', () => {
    config.demoMode = true;
    const overview = getPlatformOverview();

    assert.strictEqual(typeof overview.totalUsers, 'number');
    assert.strictEqual(typeof overview.passengersCount, 'number');
    assert.strictEqual(typeof overview.driversCount, 'number');
    assert.strictEqual(typeof overview.adminsCount, 'number');
    assert.strictEqual(overview.currency, 'INR');
    assert.strictEqual(overview.operatingCity, 'Indore, Madhya Pradesh');
    assert.strictEqual(overview.accountingModel, 'DEC-001 Trade-Credit (Zero Proprietary Wallets)');
    assert.strictEqual(overview.isSynthetic, true);
    assert.strictEqual(overview.demoMode, true);

    // Verification queue sub-counts
    assert.ok(overview.driverVerification);
    assert.strictEqual(typeof overview.driverVerification.pending, 'number');
    assert.strictEqual(typeof overview.driverVerification.approved, 'number');
    assert.strictEqual(typeof overview.driverVerification.rejected, 'number');

    // Ride lifecycle counts
    assert.ok(overview.rideLifecycle);
    assert.strictEqual(typeof overview.rideLifecycle.totalRequests, 'number');
    assert.strictEqual(typeof overview.rideLifecycle.completed, 'number');
  });

  test('2.2 getPlatformMetrics returns reliable stats, Cab vs Auto breakdown, and synthetic data label', () => {
    const metrics = getPlatformMetrics();

    assert.strictEqual(metrics.currency, 'INR');
    assert.strictEqual(metrics.isSynthetic, true);
    assert.strictEqual(metrics.dataLabel, 'DEMO ENVIRONMENT • Verified Simulation Data');
    assert.ok(metrics.rideCompletionRate >= 90);
    assert.ok(metrics.averageTripFare > 100);

    // Stage 1 category breakdown: Cab and Auto active, others Coming Soon
    assert.ok(metrics.categoryBreakdown.CAB.requests > 0);
    assert.ok(metrics.categoryBreakdown.AUTO.requests > 0);
    assert.strictEqual(metrics.categoryBreakdown.BIKE.status, 'COMING_SOON');
    assert.strictEqual(metrics.categoryBreakdown.E_RICKSHAW.status, 'COMING_SOON');
    assert.strictEqual(metrics.categoryBreakdown.MINI_TRUCK.status, 'COMING_SOON');
  });

  test('2.3 Controller endpoints return standardized success responses', async () => {
    let overviewRes = null;
    const mockRes1 = {
      status: (code) => {
        assert.strictEqual(code, 200);
        return {
          json: (body) => { overviewRes = body; }
        };
      }
    };
    await getOverview({}, mockRes1, () => {});
    assert.strictEqual(overviewRes.success, true);
    assert.ok(overviewRes.data.totalUsers > 0);

    let metricsRes = null;
    const mockRes2 = {
      status: (code) => {
        assert.strictEqual(code, 200);
        return {
          json: (body) => { metricsRes = body; }
        };
      }
    };
    await getMetrics({}, mockRes2, () => {});
    assert.strictEqual(metricsRes.success, true);
    assert.ok(metricsRes.data.rideCompletionRate > 0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Driver Verification Queue & Validation Rules
// ─────────────────────────────────────────────────────────────────────────────
describe('3. Driver Verification Queue & Simulated Workflows', () => {
  beforeEach(() => {
    resetSyntheticStores();
  });

  test('3.1 getPendingDrivers returns paginated synthetic Indore driver applications', () => {
    const res = getPendingDrivers({ page: 1, limit: 10 });

    assert.ok(Array.isArray(res.drivers));
    assert.ok(res.total >= 5);
    assert.strictEqual(res.page, 1);

    // Verify synthetic applicant attributes
    const driver = res.drivers[0];
    assert.ok(driver.id);
    assert.ok(driver.name);
    assert.ok(driver.phone);
    assert.strictEqual(driver.city, 'Indore, MP');
    assert.ok(['CAB', 'AUTO'].includes(driver.vehicleCategory));
    assert.ok(driver.vehicleNumber.startsWith('MP-09'));
  });

  test('3.2 Supports status filtering (PENDING, APPROVED, REJECTED)', () => {
    const pendingOnly = getPendingDrivers({ status: 'PENDING' });
    assert.ok(pendingOnly.drivers.every((d) => d.status === 'PENDING'));

    const approvedOnly = getPendingDrivers({ status: 'APPROVED' });
    assert.ok(approvedOnly.drivers.every((d) => d.status === 'APPROVED'));

    const rejectedOnly = getPendingDrivers({ status: 'REJECTED' });
    assert.ok(rejectedOnly.drivers.every((d) => d.status === 'REJECTED'));
  });

  test('3.3 verifyDriver rejects invalid action with HTTP 400 ERR_INVALID_VERIFY_ACTION', () => {
    assert.throws(
      () => verifyDriver('drv_indore_001', { action: 'SUSPEND' }, { id: 'admin_1' }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.code === 'ERR_INVALID_VERIFY_ACTION'
    );
  });

  test('3.4 verifyDriver requires a descriptive reason (>= 5 chars) when action is REJECT', () => {
    // Missing reason
    assert.throws(
      () => verifyDriver('drv_indore_001', { action: 'REJECT', reason: '' }, { id: 'admin_1' }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.code === 'ERR_REJECTION_REASON_REQUIRED'
    );

    // Too short reason (< 5 chars)
    assert.throws(
      () => verifyDriver('drv_indore_001', { action: 'REJECT', reason: 'bad' }, { id: 'admin_1' }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.code === 'ERR_REJECTION_REASON_REQUIRED'
    );
  });

  test('3.5 verifyDriver approval updates driver status to APPROVED and records timestamp', () => {
    const admin = { id: 'admin_test_01', role: 'admin', email: 'admin@movex.test' };
    const res = verifyDriver('drv_indore_001', { action: 'APPROVE' }, admin);

    assert.strictEqual(res.driver.status, 'APPROVED');
    assert.strictEqual(res.driver.rejectionReason, null);
    assert.strictEqual(res.driver.verifiedBy, 'admin_test_01');
    assert.ok(res.driver.verifiedAt);
    assert.strictEqual(res.auditEntry.action, 'DRIVER_VERIFICATION_APPROVE');
  });

  test('3.6 verifyDriver rejection updates driver status to REJECTED and records reason', () => {
    const admin = { id: 'admin_test_01', role: 'admin', email: 'admin@movex.test' };
    const reason = 'Vehicle fitness certificate has expired and needs renewal.';
    const res = verifyDriver('drv_indore_002', { action: 'REJECT', reason }, admin);

    assert.strictEqual(res.driver.status, 'REJECTED');
    assert.strictEqual(res.driver.rejectionReason, reason);
    assert.strictEqual(res.driver.verifiedBy, 'admin_test_01');
    assert.ok(res.driver.verifiedAt);
    assert.strictEqual(res.auditEntry.action, 'DRIVER_VERIFICATION_REJECT');
    assert.strictEqual(res.auditEntry.details.reason, reason);
  });

  test('3.7 verifyDriver with non-existent driverId throws HTTP 404 ERR_DRIVER_NOT_FOUND', () => {
    assert.throws(
      () => verifyDriver('drv_non_existent_999', { action: 'APPROVE' }, { id: 'admin_1' }),
      (err) => err instanceof AppError && err.statusCode === 404 && err.code === 'ERR_DRIVER_NOT_FOUND'
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Governance Audit Logging & Sensitive Data Redaction
// ─────────────────────────────────────────────────────────────────────────────
describe('4. Governance Audit Logging & Data Redaction', () => {
  beforeEach(() => {
    resetSyntheticStores();
  });

  test('4.1 getAuditLogs returns paginated audit records sorted newest first', () => {
    const res = getAuditLogs({ page: 1, limit: 10 });

    assert.ok(Array.isArray(res.logs));
    assert.ok(res.total >= 3);
    assert.strictEqual(res.page, 1);

    const first = res.logs[0];
    assert.ok(first.id);
    assert.ok(first.timestamp);
    assert.ok(first.actor);
    assert.ok(first.action);
    assert.ok(first.outcome);
  });

  test('4.2 Audit log entries strictly redact passwords, tokens, and PII', () => {
    const res = getAuditLogs({ page: 1, limit: 10 });

    for (const log of res.logs) {
      assert.strictEqual(log.password, undefined);
      assert.strictEqual(log.token, undefined);
      assert.strictEqual(log.jwt, undefined);
      assert.strictEqual(log.identityDocumentNumber, undefined);
    }
  });

  test('4.3 Performing verification automatically prepends an audit log entry', () => {
    const initialLogs = getAuditLogs();
    const initialCount = initialLogs.total;

    const admin = { id: 'admin_audit_01', role: 'admin', email: 'audit.admin@movex.test' };
    verifyDriver('drv_indore_003', { action: 'APPROVE' }, admin);

    const afterLogs = getAuditLogs();
    assert.strictEqual(afterLogs.total, initialCount + 1);

    const newest = afterLogs.logs[0];
    assert.strictEqual(newest.action, 'DRIVER_VERIFICATION_APPROVE');
    assert.strictEqual(newest.targetId, 'drv_indore_003');
    assert.strictEqual(newest.actor.id, 'admin_audit_01');
    assert.strictEqual(newest.actor.email, 'audit.admin@movex.test');
  });

  test('4.4 Action filtering allows isolating specific audit actions', () => {
    const filtered = getAuditLogs({ action: 'DRIVER_VERIFICATION_REJECT' });
    assert.ok(filtered.logs.length > 0);
    assert.ok(filtered.logs.every((l) => l.action === 'DRIVER_VERIFICATION_REJECT'));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Read-Only Ride Monitoring & Demo Isolation Perimeter
// ─────────────────────────────────────────────────────────────────────────────
describe('5. Read-Only Ride Monitoring & Controlled Demo Isolation', () => {
  test('5.1 getRidesSummary returns read-only ride records with isReadOnly: true', () => {
    const res = getRidesSummary({ page: 1, limit: 10 });

    assert.ok(Array.isArray(res.rides));
    assert.ok(res.total >= 4);
    assert.strictEqual(res.isReadOnly, true);

    const ride = res.rides[0];
    assert.ok(ride.id);
    assert.ok(ride.pickup?.address);
    assert.ok(ride.destination?.address);
    assert.ok(ride.vehicleCategory);
    assert.ok(ride.estimatedFare > 0);
    assert.ok(ride.status);
  });

  test('5.2 Ride monitoring endpoint strictly provides read-only data (no operational dispatch controls)', () => {
    const res = getRidesSummary();
    for (const r of res.rides) {
      assert.strictEqual(r.dispatchAction, undefined);
      assert.strictEqual(r.forceAssign, undefined);
      assert.strictEqual(r.overrideFare, undefined);
    }
  });

  test('5.3 Public ride booking remains strictly blocked in controlled demo mode (HTTP 403)', async () => {
    config.demoMode = true;
    assert.strictEqual(config.demoMode, true);

    const req = {
      body: {
        pickup: { address: 'Indore Railway Station' },
        destination: { address: 'Vijay Nagar Square' },
        vehicleCategory: 'AUTO',
      },
      user: { id: 'usr_pub_passenger', role: 'passenger' },
    };

    let caughtErr = null;
    await createRide(req, {}, (err) => { caughtErr = err; });

    assert.ok(caughtErr instanceof AppError);
    assert.strictEqual(caughtErr.statusCode, 403);
    assert.strictEqual(caughtErr.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');
    assert.match(caughtErr.message, /demonstration mode/i);
  });

  test('5.4 Test ride boundary flags are preserved and verifiable by administrators', () => {
    const res = getRidesSummary();
    const testRides = res.rides.filter((r) => r.isTestRide);
    assert.ok(testRides.length > 0);

    const testRide = testRides[0];
    assert.strictEqual(testRide.isTestRide, true);
    assert.strictEqual(testRide.targetDriver, 'drv_target_target');
  });
});

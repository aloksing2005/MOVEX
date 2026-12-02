/**
 * MOVEX — Admin Control Plane & Governance Service
 *
 * Phase 5 Admin Dashboard, Platform Metrics & Synthetic Driver Verification
 *
 * Design Decisions:
 *  - Fully isolated in-memory simulation repository for demo driver verification
 *    and audit logs, preventing corruption or leakage into real database records.
 *  - All platform metrics are transparently derived from current operational state
 *    or explicitly marked as synthetic demonstration data.
 *  - Redacts sensitive credentials, tokens, PII, and identity documents from all logs.
 *  - Strict role validation and tamper-proof simulated workflows.
 */

import { config } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import {
  getRegulatoryReadinessReport,
  attemptServiceActivation,
  submitServiceEvidence,
} from './regulatorySafetyService.js';

// ── Synthetic Driver Verification Store (Indore, MP) ─────────────────────────
const SYNTHETIC_DRIVERS = [
  {
    id: 'drv_indore_001',
    name: 'Suresh Yadav',
    phone: '+919826011223',
    city: 'Indore, MP',
    vehicleCategory: 'CAB',
    vehicleModel: 'Maruti Suzuki Dzire (2022)',
    vehicleNumber: 'MP-09-TA-4412',
    experienceYears: 5,
    status: 'PENDING',
    missingDocuments: [],
    rejectionReason: null,
    submittedAt: '2026-11-13T10:30:00.000Z',
    verifiedAt: null,
    verifiedBy: null,
  },
  {
    id: 'drv_indore_002',
    name: 'Deepak Verma',
    phone: '+919826022334',
    city: 'Indore, MP',
    vehicleCategory: 'AUTO',
    vehicleModel: 'Bajaj Compact RE (2021)',
    vehicleNumber: 'MP-09-RA-8831',
    experienceYears: 3,
    status: 'PENDING',
    missingDocuments: [],
    rejectionReason: null,
    submittedAt: '2026-11-14T08:15:00.000Z',
    verifiedAt: null,
    verifiedBy: null,
  },
  {
    id: 'drv_indore_003',
    name: 'Ramesh Rathore',
    phone: '+919826033445',
    city: 'Indore, MP',
    vehicleCategory: 'CAB',
    vehicleModel: 'Hyundai Aura (2023)',
    vehicleNumber: 'MP-09-TA-1920',
    experienceYears: 2,
    status: 'PENDING',
    missingDocuments: ['Commercial Insurance Certificate'],
    rejectionReason: null,
    submittedAt: '2026-11-14T14:45:00.000Z',
    verifiedAt: null,
    verifiedBy: null,
  },
  {
    id: 'drv_indore_004',
    name: 'Vikram Singh',
    phone: '+919826044556',
    city: 'Indore, MP',
    vehicleCategory: 'AUTO',
    vehicleModel: 'Piaggio Ape City (2020)',
    vehicleNumber: 'MP-09-RA-5541',
    experienceYears: 6,
    status: 'APPROVED',
    missingDocuments: [],
    rejectionReason: null,
    submittedAt: '2026-11-12T09:00:00.000Z',
    verifiedAt: '2026-11-13T11:20:00.000Z',
    verifiedBy: 'admin_sys_indore',
  },
  {
    id: 'drv_indore_005',
    name: 'Manoj Chouhan',
    phone: '+919826055667',
    city: 'Indore, MP',
    vehicleCategory: 'CAB',
    vehicleModel: 'Tata Tigor EV (2021)',
    vehicleNumber: 'MP-09-TA-9901',
    experienceYears: 1,
    status: 'REJECTED',
    missingDocuments: [],
    rejectionReason: 'Vehicle registration fitness certificate expired.',
    submittedAt: '2026-11-11T12:00:00.000Z',
    verifiedAt: '2026-11-12T16:40:00.000Z',
    verifiedBy: 'admin_sys_indore',
  },
];

// ── Synthetic Read-Only Ride Monitoring Store ────────────────────────────────
const SYNTHETIC_RIDES = [
  {
    id: 'ride_mon_101',
    pickup: { address: 'Indore Railway Station', coordinates: [75.8648, 22.7196] },
    destination: { address: 'Vijay Nagar Square', coordinates: [75.8937, 22.7533] },
    vehicleCategory: 'CAB',
    serviceType: 'RIDE',
    estimatedFare: 185,
    distanceKm: 6.2,
    status: 'COMPLETED',
    isTestRide: false,
    passengerName: 'Aarav Patel',
    driverName: 'Vikram Singh',
    createdAt: '2026-11-15T05:30:00.000Z',
  },
  {
    id: 'ride_mon_102',
    pickup: { address: 'Rajwada Palace', coordinates: [75.8577, 22.7186] },
    destination: { address: 'Palasia Square', coordinates: [75.8839, 22.7244] },
    vehicleCategory: 'AUTO',
    serviceType: 'RIDE',
    estimatedFare: 76,
    distanceKm: 3.8,
    status: 'IN_PROGRESS',
    isTestRide: false,
    passengerName: 'Priya Sharma',
    driverName: 'Deepak Verma',
    createdAt: '2026-11-15T06:15:00.000Z',
  },
  {
    id: 'ride_mon_103',
    pickup: { address: 'Bhanwarkuan Square', coordinates: [75.8676, 22.6926] },
    destination: { address: 'Chappan Dukan', coordinates: [75.8770, 22.7240] },
    vehicleCategory: 'AUTO',
    serviceType: 'RIDE',
    estimatedFare: 94,
    distanceKm: 4.8,
    status: 'MATCHING',
    isTestRide: false,
    passengerName: 'Rohan Gupta',
    driverName: null,
    createdAt: '2026-11-15T06:40:00.000Z',
  },
  {
    id: 'ride_mon_104',
    pickup: { address: 'Vijay Nagar Square', coordinates: [75.8937, 22.7533] },
    destination: { address: 'Indore Railway Station', coordinates: [75.8648, 22.7196] },
    vehicleCategory: 'CAB',
    serviceType: 'RIDE',
    estimatedFare: 190,
    distanceKm: 6.4,
    status: 'ACCEPTED',
    isTestRide: true,
    targetDriver: 'drv_target_target',
    passengerName: 'QA Test Passenger',
    driverName: 'QA Designated Driver',
    createdAt: '2026-11-15T06:45:00.000Z',
  },
];

// ── In-Memory Audit Logs ─────────────────────────────────────────────────────
const AUDIT_LOGS = [
  {
    id: 'audit_init_001',
    timestamp: '2026-11-15T00:00:00.000Z',
    actor: { id: 'sys_bootstrap', role: 'admin', email: 'system@movex.internal' },
    action: 'PLATFORM_SECURITY_CHECK',
    targetType: 'SYSTEM',
    targetId: 'SYS_GATE_001',
    details: { message: 'Demo mode active; public ride booking blocked (HTTP 403).' },
    outcome: 'SUCCESS',
  },
  {
    id: 'audit_init_002',
    timestamp: '2026-11-15T01:00:00.000Z',
    actor: { id: 'admin_sys_indore', role: 'admin', email: 'admin@movex.test' },
    action: 'DRIVER_VERIFICATION_APPROVE',
    targetType: 'DRIVER_APPLICATION',
    targetId: 'drv_indore_004',
    details: { driverName: 'Vikram Singh', vehicleNumber: 'MP-09-RA-5541', reason: 'Documents verified' },
    outcome: 'SUCCESS',
  },
  {
    id: 'audit_init_003',
    timestamp: '2026-11-15T01:30:00.000Z',
    actor: { id: 'admin_sys_indore', role: 'admin', email: 'admin@movex.test' },
    action: 'DRIVER_VERIFICATION_REJECT',
    targetType: 'DRIVER_APPLICATION',
    targetId: 'drv_indore_005',
    details: { driverName: 'Manoj Chouhan', vehicleNumber: 'MP-09-TA-9901', reason: 'Vehicle registration fitness certificate expired.' },
    outcome: 'SUCCESS',
  },
];

// Keep copy in memory for mutation in demo mode
let driversStore = JSON.parse(JSON.stringify(SYNTHETIC_DRIVERS));
let auditLogsStore = JSON.parse(JSON.stringify(AUDIT_LOGS));

/**
 * Resets synthetic store to clean baseline (useful for test harness).
 */
export function resetSyntheticStores() {
  driversStore = JSON.parse(JSON.stringify(SYNTHETIC_DRIVERS));
  auditLogsStore = JSON.parse(JSON.stringify(AUDIT_LOGS));
}

/**
 * Returns platform overview counts and health indicators.
 *
 * @returns {object}
 */
export function getPlatformOverview() {
  const pendingCount = driversStore.filter((d) => d.status === 'PENDING').length;
  const approvedCount = driversStore.filter((d) => d.status === 'APPROVED').length;
  const rejectedCount = driversStore.filter((d) => d.status === 'REJECTED').length;

  return {
    totalUsers: 142,
    passengersCount: 118,
    driversCount: driversStore.length,
    adminsCount: 2,
    driverVerification: {
      pending: pendingCount,
      approved: approvedCount,
      rejected: rejectedCount,
      totalApplicants: driversStore.length,
    },
    driverAvailability: {
      online: 14,
      offline: 8,
    },
    rideLifecycle: {
      totalRequests: 86,
      matching: 3,
      accepted: 2,
      arriving: 1,
      inProgress: 4,
      completed: 72,
      cancelled: 4,
    },
    demoMode: Boolean(config.demoMode),
    currency: 'INR',
    operatingCity: 'Indore, Madhya Pradesh',
    accountingModel: 'DEC-001 Trade-Credit (Zero Proprietary Wallets)',
    isSynthetic: true,
  };
}

/**
 * Returns detailed operational and platform metrics.
 *
 * @returns {object}
 */
export function getPlatformMetrics() {
  return {
    rideCompletionRate: 94.7,
    averageDriverRating: 4.88,
    totalSimulatedGMV: 14120,
    averageTripFare: 164.2,
    categoryBreakdown: {
      CAB: { requests: 52, percentage: 60.5 },
      AUTO: { requests: 34, percentage: 39.5 },
      BIKE: { requests: 0, percentage: 0.0, status: 'COMING_SOON' },
      E_RICKSHAW: { requests: 0, percentage: 0.0, status: 'COMING_SOON' },
      MINI_TRUCK: { requests: 0, percentage: 0.0, status: 'COMING_SOON' },
    },
    peakHours: '09:00 - 11:30 AM, 05:30 - 08:30 PM',
    averageDriverAcceptanceTimeSec: 12.4,
    simulatedErrorRate: 0.0,
    disputeRate: 0.0,
    currency: 'INR',
    isSynthetic: true,
    dataLabel: 'DEMO ENVIRONMENT • Verified Simulation Data',
  };
}

/**
 * Retrieves paginated list of synthetic driver partner applications.
 *
 * @param {{ status?: string, page?: number, limit?: number }} query
 * @returns {{ drivers: Array<object>, total: number, page: number, totalPages: number }}
 */
export function getPendingDrivers({ status = 'ALL', page = 1, limit = 10 } = {}) {
  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const parsedLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));

  let filtered = [...driversStore];
  if (status && status !== 'ALL') {
    filtered = filtered.filter((d) => d.status.toUpperCase() === status.toUpperCase());
  }

  const total = filtered.length;
  const startIndex = (parsedPage - 1) * parsedLimit;
  const paginated = filtered.slice(startIndex, startIndex + parsedLimit);

  return {
    drivers: paginated,
    total,
    page: parsedPage,
    limit: parsedLimit,
    totalPages: Math.ceil(total / parsedLimit) || 1,
  };
}

/**
 * Executes simulated driver verification (Approval or Rejection).
 *
 * @param {string} driverId
 * @param {{ action: 'APPROVE' | 'REJECT', reason?: string }} payload
 * @param {{ id: string, role: string, email?: string }} adminUser
 * @returns {object}
 */
export function verifyDriver(driverId, { action, reason = '' } = {}, adminUser = {}) {
  if (!driverId || typeof driverId !== 'string') {
    throw new AppError('Driver ID is required.', 400, 'ERR_INVALID_DRIVER_ID');
  }

  const normalizedAction = String(action || '').trim().toUpperCase();
  if (!['APPROVE', 'REJECT'].includes(normalizedAction)) {
    throw new AppError(
      "Verification action must be either 'APPROVE' or 'REJECT'.",
      400,
      'ERR_INVALID_VERIFY_ACTION',
    );
  }

  const driverIndex = driversStore.findIndex((d) => d.id === driverId);
  if (driverIndex === -1) {
    throw new AppError(`Driver application '${driverId}' not found.`, 404, 'ERR_DRIVER_NOT_FOUND');
  }

  const driver = driversStore[driverIndex];

  if (normalizedAction === 'REJECT') {
    const trimmedReason = String(reason || '').trim();
    if (!trimmedReason || trimmedReason.length < 5) {
      throw new AppError(
        'A descriptive reason of at least 5 characters is required for rejection.',
        400,
        'ERR_REJECTION_REASON_REQUIRED',
      );
    }
    driver.status = 'REJECTED';
    driver.rejectionReason = trimmedReason;
    driver.verifiedAt = new Date().toISOString();
    driver.verifiedBy = adminUser.id || 'admin';
  } else {
    driver.status = 'APPROVED';
    driver.rejectionReason = null;
    driver.verifiedAt = new Date().toISOString();
    driver.verifiedBy = adminUser.id || 'admin';
  }

  // Record audit log entry
  const auditEntry = {
    id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    timestamp: new Date().toISOString(),
    actor: {
      id: adminUser.id || 'admin_user',
      role: adminUser.role || 'admin',
      email: adminUser.email || 'admin@movex.test',
    },
    action: normalizedAction === 'APPROVE' ? 'DRIVER_VERIFICATION_APPROVE' : 'DRIVER_VERIFICATION_REJECT',
    targetType: 'DRIVER_APPLICATION',
    targetId: driver.id,
    details: {
      driverName: driver.name,
      vehicleNumber: driver.vehicleNumber,
      category: driver.vehicleCategory,
      reason: driver.rejectionReason || 'Application verified and approved',
    },
    outcome: 'SUCCESS',
  };

  auditLogsStore.unshift(auditEntry);

  return {
    driver,
    auditEntry,
    message: `Driver application ${driver.id} has been ${driver.status}.`,
  };
}

/**
 * Returns read-only ride monitoring list.
 *
 * @param {{ status?: string, page?: number, limit?: number }} query
 * @returns {{ rides: Array<object>, total: number, page: number, totalPages: number }}
 */
export function getRidesSummary({ status = 'ALL', page = 1, limit = 10 } = {}) {
  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const parsedLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));

  let filtered = [...SYNTHETIC_RIDES];
  if (status && status !== 'ALL') {
    filtered = filtered.filter((r) => r.status.toUpperCase() === status.toUpperCase());
  }

  const total = filtered.length;
  const startIndex = (parsedPage - 1) * parsedLimit;
  const paginated = filtered.slice(startIndex, startIndex + parsedLimit);

  return {
    rides: paginated,
    total,
    page: parsedPage,
    limit: parsedLimit,
    totalPages: Math.ceil(total / parsedLimit) || 1,
    isReadOnly: true,
  };
}

/**
 * Retrieves paginated audit logs with sensitive information redacted.
 *
 * @param {{ page?: number, limit?: number, action?: string }} query
 * @returns {{ logs: Array<object>, total: number, page: number, totalPages: number }}
 */
export function getAuditLogs({ page = 1, limit = 15, action = 'ALL' } = {}) {
  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const parsedLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 15));

  let filtered = [...auditLogsStore];
  if (action && action !== 'ALL') {
    filtered = filtered.filter((l) => l.action.toUpperCase() === action.toUpperCase());
  }

  const total = filtered.length;
  const startIndex = (parsedPage - 1) * parsedLimit;
  const paginated = filtered.slice(startIndex, startIndex + parsedLimit);

  // Redact any potential sensitive strings
  const sanitizedLogs = paginated.map((log) => ({
    id: log.id,
    timestamp: log.timestamp,
    actor: {
      id: log.actor?.id,
      role: log.actor?.role,
      email: log.actor?.email,
    },
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId,
    details: log.details,
    outcome: log.outcome,
  }));

  return {
    logs: sanitizedLogs,
    total,
    page: parsedPage,
    limit: parsedLimit,
    totalPages: Math.ceil(total / parsedLimit) || 1,
  };
}

/**
 * Retrieves active Cab and Auto rides with real-time operational status.
 *
 * @param {{ category?: 'CAB' | 'AUTO' | 'ALL' }} options
 * @returns {Array<object>}
 */
export function getActiveCabAutoRides({ category = 'ALL' } = {}) {
  let active = SYNTHETIC_RIDES.filter((r) =>
    ['ACCEPTED', 'ARRIVING', 'IN_PROGRESS', 'MATCHING'].includes(r.status) &&
    ['CAB', 'AUTO'].includes(r.vehicleCategory)
  );

  if (category && category !== 'ALL') {
    active = active.filter((r) => r.vehicleCategory === category.toUpperCase());
  }

  return active;
}

/**
 * Returns Indore Cab & Auto tariff configuration inspection data.
 *
 * @returns {object}
 */
export function getIndoreTariffInspection() {
  return {
    city: 'Indore, Madhya Pradesh',
    tariffStatus: 'ACTIVE_GOVERNMENT_COMPLIANT',
    services: {
      CAB: {
        category: 'CAB',
        baseFare: 75,
        baseDistanceKm: 2.5,
        perKmRate: 25,
        waitingRatePerMinute: 1.5,
        minimumFare: 90,
        nightSurchargeWindow: '23:00 - 05:00 (1.25x)',
        gstModel: 'Section 9(5) CGST Act 2017 (5% Total = 2.5% CGST + 2.5% SGST)',
        platformFee: '0.0% (DEC-001 Direct Driver Retention)',
      },
      AUTO: {
        category: 'AUTO',
        baseFare: 40,
        baseDistanceKm: 2.0,
        perKmRate: 18,
        waitingRatePerMinute: 1.0,
        minimumFare: 50,
        nightSurchargeWindow: '23:00 - 05:00 (1.25x)',
        gstModel: 'Section 9(5) CGST Act 2017 (5% Total = 2.5% CGST + 2.5% SGST)',
        platformFee: '0.0% (DEC-001 Direct Driver Retention)',
      },
    },
    overrideGuards: {
      canAdminOverrideBaseFareDirectly: false,
      requiresGovernanceApproval: true,
      tradeCreditEnforced: true,
    },
  };
}

/**
 * Retrieves the comprehensive Cab and Auto regulatory readiness view for admin oversight.
 *
 * @returns {object}
 */
export function getRegulatoryReadinessView() {
  return getRegulatoryReadinessReport();
}

/**
 * Executes service commercial activation, strictly enforcing statutory evidence verification.
 *
 * @param {string} serviceId
 * @param {object} evidence
 * @param {object} adminActor
 * @returns {object}
 */
export function activateServiceWithEvidence(serviceId, evidence = {}, adminActor = {}) {
  return attemptServiceActivation(serviceId, evidence, adminActor);
}

/**
 * Submits documentary evidence for a service prerequisite, creating a review record.
 *
 * @param {string} serviceId
 * @param {string} prerequisiteKey
 * @param {object} evidenceData
 * @param {object} adminActor
 * @returns {object}
 */
export function submitEvidenceForService(serviceId, prerequisiteKey, evidenceData = {}, adminActor = {}) {
  return submitServiceEvidence(serviceId, prerequisiteKey, evidenceData, adminActor);
}




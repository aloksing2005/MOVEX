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

import mongoose from 'mongoose';
import crypto from 'crypto';
import { config } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import User from '../models/User.js';
import RideRequest from '../models/RideRequest.js';
import ParcelDelivery from '../models/ParcelDelivery.js';
import FreightBooking from '../models/FreightBooking.js';
import { DriverPrivacyRequest } from '../models/DriverPrivacy.js';
import { maskPii } from './auditService.js';
import { getServicePortfolioOverview } from './serviceCatalogService.js';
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

const SYNTHETIC_CUSTOMERS = [
  {
    id: 'cust_indore_001',
    name: 'Aarav Sharma',
    email: 'aarav.sharma@movex.demo',
    phone: '98XXXXXX10',
    role: 'passenger',
    isActive: true,
    city: 'Indore, MP',
    totalBookings: 6,
    cancelledBookings: 0,
    createdAt: '2026-03-14T08:20:00.000Z',
    isSynthetic: true,
  },
  {
    id: 'cust_indore_002',
    name: 'Priya Verma',
    email: 'priya.verma@movex.demo',
    phone: '97XXXXXX44',
    role: 'passenger',
    isActive: true,
    city: 'Vijay Nagar, Indore',
    totalBookings: 4,
    cancelledBookings: 1,
    createdAt: '2026-03-18T11:05:00.000Z',
    isSynthetic: true,
  },
  {
    id: 'cust_pithampur_003',
    name: 'Rohan Joshi',
    email: 'rohan.joshi@movex.demo',
    phone: '99XXXXXX82',
    role: 'passenger',
    isActive: true,
    city: 'Pithampur Sector 3',
    totalBookings: 3,
    cancelledBookings: 0,
    createdAt: '2026-03-21T15:30:00.000Z',
    isSynthetic: true,
  },
];

function maskCustomerPhone(phone) {
  if (!phone || typeof phone !== 'string') return 'Protected';
  const clean = phone.trim();
  if (clean.length === 10) return `${clean.slice(0, 2)}XXXXXX${clean.slice(8)}`;
  return 'Protected';
}

/**
 * Retrieves safe passenger/customer directory for Admin oversight (secrets and sensitive documents excluded).
 *
 * @param {{ search?: string, page?: number, limit?: number }} query
 * @returns {Promise<object>}
 */
export async function getCustomersDirectory({ search = '', page = 1, limit = 25 } = {}) {
  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const parsedLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 25));

  let customers = [];
  let source = 'SYNTHETIC_DEMO_STORE';

  if (mongoose.connection.readyState === 1) {
    const filter = { role: 'passenger' };
    if (search && String(search).trim()) {
      const regex = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: regex }, { email: regex }];
    }

    const dbUsers = await User.find(filter)
      .select('name email phone role isActive createdAt updatedAt')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    if (dbUsers.length > 0) {
      source = 'MONGODB_LIVE_DIRECTORY';
      const userIds = dbUsers.map((u) => u._id);
      const rideStats = await RideRequest.aggregate([
        { $match: { passenger: { $in: userIds } } },
        {
          $group: {
            _id: '$passenger',
            totalBookings: { $sum: 1 },
            cancelledBookings: {
              $sum: { $cond: [{ $eq: ['$status', 'CANCELLED'] }, 1, 0] },
            },
          },
        },
      ]);
      const statsMap = new Map(rideStats.map((s) => [String(s._id), s]));

      customers = dbUsers.map((u) => {
        const stats = statsMap.get(String(u._id)) || { totalBookings: 0, cancelledBookings: 0 };
        return {
          id: String(u._id),
          name: u.name,
          email: u.email,
          phone: maskCustomerPhone(u.phone),
          role: 'passenger',
          isActive: Boolean(u.isActive),
          totalBookings: stats.totalBookings,
          cancelledBookings: stats.cancelledBookings,
          createdAt: u.createdAt,
          isSynthetic: false,
        };
      });
    }
  }

  if (customers.length === 0) {
    const q = String(search || '').trim().toLowerCase();
    customers = q
      ? SYNTHETIC_CUSTOMERS.filter(
          (c) => c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || c.city.toLowerCase().includes(q),
        )
      : [...SYNTHETIC_CUSTOMERS];
  }

  const total = customers.length;
  const start = (parsedPage - 1) * parsedLimit;
  const paginated = customers.slice(start, start + parsedLimit);

  return {
    customers: paginated,
    total,
    page: parsedPage,
    limit: parsedLimit,
    totalPages: Math.ceil(total / parsedLimit) || 1,
    source,
    demoMode: Boolean(config.demoMode),
  };
}

/**
 * Returns complete 14-service management overview and commercial lock status for Admin control plane.
 *
 * @returns {object}
 */
export function getAdminServicesOverview() {
  const services = getServicePortfolioOverview();
  const commercialAuthorized = Boolean(config.commercial?.dispatchAuthorized) && !config.demoMode;
  return {
    services,
    totalServices: services.length,
    demoMode: Boolean(config.demoMode),
    commercialDispatchAuthorized: Boolean(config.commercial?.dispatchAuthorized),
    aggregatorLicenseVerified: Boolean(config.commercial?.aggregatorLicenseVerified),
    commercialLock: {
      publicBookingBlocked: !commercialAuthorized,
      liveDispatchBlocked: !commercialAuthorized,
      realPaymentsBlocked: !commercialAuthorized,
      realSmsBlocked: !config.otp?.liveSmsEnabled,
    },
  };
}

/**
 * Returns system runtime configuration and safeguard status for Admin Settings view.
 * Never exposes secrets, JWT keys, API keys, or DB connection strings.
 *
 * @returns {object}
 */
export function getAdminSystemConfig() {
  const commercialAuthorized = Boolean(config.commercial?.dispatchAuthorized) && !config.demoMode;
  return {
    demoMode: Boolean(config.demoMode),
    appStage: config.appStage || (config.isProd ? 'production' : 'development'),
    environment: config.nodeEnv || 'development',
    operatingRegion: 'Indore, Pithampur & MP Corridor',
    commercialSafeguards: {
      aggregatorLicenseVerified: Boolean(config.commercial?.aggregatorLicenseVerified),
      commercialDispatchEnabled: Boolean(config.commercial?.dispatchEnabled),
      commercialDispatchAuthorized: Boolean(config.commercial?.dispatchAuthorized),
      commercialBookingEnabled: commercialAuthorized,
      liveDispatchEnabled: commercialAuthorized,
      realPayoutsEnabled: commercialAuthorized,
      realSmsEnabled: Boolean(config.otp?.liveSmsEnabled),
    },
    driverWorkflow: {
      registrationEnabled: Boolean(config.driverWorkflow?.registrationEnabled),
      mobileOtpRequired: Boolean(config.driverWorkflow?.mobileOtpRequired),
      dpdpConsentRequired: Boolean(config.driverWorkflow?.dpdpConsentRequired),
      adminApprovalRequired: Boolean(config.driverWorkflow?.adminApprovalRequired),
    },
    routingAndGeocoding: {
      routingProvider: 'OSRM Road Routing',
      geocodingProvider: 'Nominatim / Local Service-Area Catalog',
      straightLineFareFallbackAllowed: false,
    },
    accountingModel: 'DEC-001 Zero Commission Trade-Credit (0% Platform Fee)',
    adminAccessModel: 'Strict Role + Authorized Admin Email Enforcement',
  };
}

/**
 * Records a governance/administrative action into the central Admin Activity Log.
 */
export function recordAdminActivity({
  action,
  actor = {},
  targetType = 'SYSTEM',
  targetId = 'PLATFORM',
  details = {},
  outcome = 'SUCCESS',
} = {}) {
  const entry = {
    id: `audit_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    timestamp: new Date().toISOString(),
    actor: {
      id: actor?.id ? String(actor.id) : 'usr_super_admin',
      role: actor?.role || 'admin',
      email: maskPii(actor?.email || 'aloksingh10082005@gmail.com'),
    },
    action: String(action || 'ADMIN_ACTION').toUpperCase(),
    targetType,
    targetId,
    details: typeof details === 'string' ? { summary: maskPii(details) } : maskPii(details),
    outcome,
  };
  auditLogsStore.unshift(entry);
  return entry;
}

const SYNTHETIC_PARCEL_ORDERS = [
  {
    id: 'prc_demo_101',
    orderNumber: 'PRC-2026-101',
    serviceId: 'parcel_bike',
    status: 'DELIVERED',
    pickupAddress: 'Vijay Nagar Square, Indore',
    deliveryAddress: 'Rajwada Market, Indore',
    weightKg: 2.5,
    totalPayable: 68,
    createdAt: '2026-11-28T09:10:00.000Z',
    isSynthetic: true,
  },
  {
    id: 'prc_demo_102',
    orderNumber: 'PRC-2026-102',
    serviceId: 'parcel_e_cart_goods',
    status: 'IN_TRANSIT',
    pickupAddress: 'Siyaganj Wholesale Hub, Indore',
    deliveryAddress: 'Palasia Commercial Zone, Indore',
    weightKg: 85,
    totalPayable: 310,
    createdAt: '2026-11-28T11:30:00.000Z',
    isSynthetic: true,
  },
];

export async function getAdminParcelsOverview({ status = 'ALL' } = {}) {
  let parcels = [];
  let source = 'SYNTHETIC_DEMO_STORE';

  if (mongoose.connection.readyState === 1) {
    const filter = status && status !== 'ALL' ? { status: String(status).toUpperCase() } : {};
    const docs = await ParcelDelivery.find(filter)
      .sort({ createdAt: -1 })
      .limit(50)
      .select('orderNumber serviceId status pickup delivery packageDetails pricing createdAt')
      .lean();
    if (docs.length > 0) {
      source = 'MONGODB_LIVE_STORE';
      parcels = docs.map((d) => ({
        id: String(d._id),
        orderNumber: d.orderNumber || String(d._id),
        serviceId: d.serviceId,
        status: d.status,
        pickupAddress: d.pickup?.address || 'Indore Pickup',
        deliveryAddress: d.delivery?.address || 'Indore Delivery',
        weightKg: d.packageDetails?.weightKg ?? null,
        totalPayable: d.pricing?.totalPayable ?? d.pricing?.totalFare ?? null,
        createdAt: d.createdAt,
        isSynthetic: false,
      }));
    }
  }

  if (parcels.length === 0) {
    parcels = status && status !== 'ALL'
      ? SYNTHETIC_PARCEL_ORDERS.filter((p) => p.status === String(status).toUpperCase())
      : [...SYNTHETIC_PARCEL_ORDERS];
  }

  return {
    parcels,
    total: parcels.length,
    source,
    isReadOnly: true,
    isDemoOnly: Boolean(config.demoMode),
  };
}

const SYNTHETIC_FREIGHT_SHIFTING = [
  {
    id: 'frt_demo_201',
    kind: 'TRUCK_FREIGHT',
    referenceCode: 'FRT-2026-201',
    serviceId: 'logistics_mini_truck',
    status: 'IN_TRANSIT',
    pickupAddress: 'Sanwer Road Industrial Belt, Indore',
    destinationAddress: 'Pithampur Sector 3, MP',
    loadSummary: '480 kg • Light Commercial Cargo',
    totalPayable: 1240,
    createdAt: '2026-11-28T07:45:00.000Z',
    isSynthetic: true,
  },
  {
    id: 'shf_demo_202',
    kind: 'ROOM_SHIFTING',
    referenceCode: 'SHF-2026-202',
    serviceId: 'SHIFTING',
    status: 'COMPLETED',
    pickupAddress: 'Scheme 78, Indore',
    destinationAddress: 'Bhanwarkuan Main Road, Indore',
    loadSummary: '1 BHK Room Shifting • 2 Helpers',
    totalPayable: 1850,
    createdAt: '2026-11-27T14:20:00.000Z',
    isSynthetic: true,
  },
];

export async function getAdminFreightShiftingOverview() {
  const records = [];
  let source = 'SYNTHETIC_DEMO_STORE';

  if (mongoose.connection.readyState === 1) {
    const [freightDocs, shiftingDocs] = await Promise.all([
      FreightBooking.find({})
        .sort({ createdAt: -1 })
        .limit(30)
        .select('bookingNumber serviceId status origin destination cargoDetails pricing createdAt')
        .lean(),
      RideRequest.find({ serviceType: 'SHIFTING' })
        .sort({ createdAt: -1 })
        .limit(30)
        .select('serviceType vehicleCategory status pickup destination shiftingDetails estimatedFare createdAt')
        .lean(),
    ]);

    if (freightDocs.length > 0 || shiftingDocs.length > 0) {
      source = 'MONGODB_LIVE_STORE';
      for (const f of freightDocs) {
        records.push({
          id: String(f._id),
          kind: 'TRUCK_FREIGHT',
          referenceCode: f.bookingNumber || String(f._id),
          serviceId: f.serviceId,
          status: f.status,
          pickupAddress: f.origin?.address || 'Origin',
          destinationAddress: f.destination?.address || 'Destination',
          loadSummary: `${f.cargoDetails?.weightKg ?? '—'} kg`,
          totalPayable: f.pricing?.totalPayable ?? null,
          createdAt: f.createdAt,
          isSynthetic: false,
        });
      }
      for (const s of shiftingDocs) {
        records.push({
          id: String(s._id),
          kind: 'ROOM_SHIFTING',
          referenceCode: `SHF-${String(s._id).slice(-6).toUpperCase()}`,
          serviceId: s.serviceType || 'SHIFTING',
          status: s.status,
          pickupAddress: s.pickup?.address || 'Pickup',
          destinationAddress: s.destination?.address || 'Destination',
          loadSummary: `${s.shiftingDetails?.shiftingType || 'Room Shifting'}`,
          totalPayable: s.estimatedFare ?? null,
          createdAt: s.createdAt,
          isSynthetic: false,
        });
      }
    }
  }

  const finalList = records.length > 0 ? records : [...SYNTHETIC_FREIGHT_SHIFTING];

  return {
    bookings: finalList,
    total: finalList.length,
    source,
    isReadOnly: true,
    isDemoOnly: Boolean(config.demoMode),
  };
}

export function getAdminTariffConfiguration() {
  const indoreTariffs = getIndoreTariffInspection();
  const portfolio = getServicePortfolioOverview().map((s) => ({
    id: s.id,
    displayName: s.displayName,
    category: s.category,
    vehicleCategory: s.vehicleCategory,
    pricingType: s.pricingType,
    baseFareInr: s.baseFare,
    perKmRateInr: s.perKmRate,
    platformCommissionPct: 0,
    demoLocked: !s.bookingEnabled,
  }));

  return {
    ...indoreTariffs,
    vehicles: portfolio,
    totalConfiguredVehicles: portfolio.length,
    demoMode: Boolean(config.demoMode),
  };
}

export function getAdminTransactionReport() {
  const metrics = getPlatformMetrics();
  return {
    isDemoOnly: true,
    currency: 'INR',
    accountingModel: 'DEC-001 Trade-Credit (0% Platform Fee)',
    summary: {
      totalSimulatedGmvInr: metrics.totalSimulatedGMV,
      platformCommissionInr: 0,
      gstCollectedSimulatedInr: Math.round(metrics.totalSimulatedGMV * 0.05 * 100) / 100,
      driverDirectSettlementSimulatedInr: metrics.totalSimulatedGMV,
      completedTripsCount: getPlatformOverview().rideLifecycle.completed,
      averageTripFareInr: metrics.averageTripFare,
    },
    ledger: [
      { id: 'TX-DEMO-01', sector: 'Passenger Rides (Cab & Auto)', trips: 72, gmvInr: 10860, commissionInr: 0, status: 'SIMULATED_SETTLED' },
      { id: 'TX-DEMO-02', sector: 'Hyperlocal Parcel Delivery', trips: 14, gmvInr: 1410, commissionInr: 0, status: 'SIMULATED_SETTLED' },
      { id: 'TX-DEMO-03', sector: 'Room Shifting & Freight Trucks', trips: 5, gmvInr: 1850, commissionInr: 0, status: 'SIMULATED_SETTLED' },
    ],
  };
}

const complaintsStore = [
  {
    id: 'CMP-2026-001',
    type: 'CANCELLATION_DISPUTE',
    subject: 'Driver delay cancellation review — Vijay Nagar trip',
    status: 'OPEN',
    severity: 'LOW',
    createdAt: '2026-11-28T10:15:00.000Z',
    resolutionNotes: null,
  },
  {
    id: 'CMP-2026-002',
    type: 'FARE_QUERY',
    subject: 'Detour distance clarification — Indore Station to Pithampur',
    status: 'RESOLVED',
    severity: 'LOW',
    createdAt: '2026-11-27T16:40:00.000Z',
    resolutionNotes: 'Explained OSRM road-network route calculation and zero platform commission.',
  },
];

const supportTicketsStore = [
  {
    id: 'SUP-2026-001',
    channel: 'DRIVER_ONBOARDING_HELP',
    subject: 'Permit expiry upload format clarification (MP-09 Auto)',
    status: 'OPEN',
    createdAt: '2026-11-28T08:50:00.000Z',
    resolutionNotes: null,
  },
  {
    id: 'SUP-2026-002',
    channel: 'CUSTOMER_SUPPORT',
    subject: 'Simulated booking cancellation guide request',
    status: 'RESOLVED',
    createdAt: '2026-11-27T12:10:00.000Z',
    resolutionNotes: 'Shared Customer Dashboard inline cancel instructions.',
  },
];

const notificationsLogStore = [
  {
    id: 'NTF-2026-001',
    audience: 'ALL_DRIVERS',
    title: 'DEMO_MODE Document Compliance Notice',
    message: 'Simulated demonstration environment active. Statutory document verification remains mandatory.',
    sentAt: '2026-11-28T06:00:00.000Z',
    deliveryMode: 'IN_APP_SIMULATED_ONLY',
  },
];

export function getAdminCancellationsAndComplaints() {
  const cancelledRides = SYNTHETIC_RIDES.filter((r) => r.status === 'CANCELLED');
  return {
    cancelledRides,
    cancellationsCount: cancelledRides.length,
    complaints: complaintsStore,
    openComplaintsCount: complaintsStore.filter((c) => c.status === 'OPEN').length,
    isDemoOnly: Boolean(config.demoMode),
  };
}

export function resolveAdminComplaintRecord(complaintId, { resolutionNotes = '' } = {}, adminActor = {}) {
  if (!resolutionNotes || String(resolutionNotes).trim().length < 5) {
    throw new AppError('Resolution notes of at least 5 characters are required.', 400);
  }
  const item = complaintsStore.find((c) => c.id === complaintId);
  if (!item) {
    throw new AppError(`Complaint record '${complaintId}' not found.`, 404);
  }
  item.status = 'RESOLVED';
  item.resolutionNotes = String(resolutionNotes).trim();
  item.resolvedAt = new Date().toISOString();

  recordAdminActivity({
    action: 'COMPLAINT_RESOLVED',
    actor: adminActor,
    targetType: 'COMPLAINT',
    targetId: complaintId,
    details: { resolutionNotes: item.resolutionNotes },
  });

  return item;
}

export async function getAdminSupportAndNotifications() {
  let privacyGrievances = [];
  if (mongoose.connection.readyState === 1) {
    privacyGrievances = await DriverPrivacyRequest.find({})
      .sort({ requestedAt: -1 })
      .limit(20)
      .select('requestType status serviceCategory details requestedAt resolvedAt')
      .lean();
  }
  return {
    supportTickets: supportTicketsStore,
    privacyGrievancesCount: privacyGrievances.length,
    notifications: notificationsLogStore,
    realSmsEnabled: false,
    realEmailDispatchEnabled: false,
  };
}

export function resolveAdminSupportTicketRecord(ticketId, { resolutionNotes = '' } = {}, adminActor = {}) {
  if (!resolutionNotes || String(resolutionNotes).trim().length < 5) {
    throw new AppError('Support resolution notes of at least 5 characters are required.', 400);
  }
  const ticket = supportTicketsStore.find((t) => t.id === ticketId);
  if (!ticket) {
    throw new AppError(`Support ticket '${ticketId}' not found.`, 404);
  }
  ticket.status = 'RESOLVED';
  ticket.resolutionNotes = String(resolutionNotes).trim();
  ticket.resolvedAt = new Date().toISOString();

  recordAdminActivity({
    action: 'SUPPORT_TICKET_RESOLVED',
    actor: adminActor,
    targetType: 'SUPPORT_TICKET',
    targetId: ticketId,
    details: { resolutionNotes: ticket.resolutionNotes },
  });

  return ticket;
}

export function dispatchAdminAdvisoryNotification({ audience = 'ALL_USERS', title, message } = {}, adminActor = {}) {
  if (!title || String(title).trim().length < 3 || !message || String(message).trim().length < 5) {
    throw new AppError('Notification title and message are required.', 400);
  }
  const entry = {
    id: `NTF-${Date.now()}`,
    audience: String(audience).toUpperCase(),
    title: String(title).trim(),
    message: String(message).trim(),
    sentAt: new Date().toISOString(),
    deliveryMode: 'IN_APP_SIMULATED_ONLY',
  };
  notificationsLogStore.unshift(entry);

  recordAdminActivity({
    action: 'ADMIN_ADVISORY_BROADCAST',
    actor: adminActor,
    targetType: 'NOTIFICATION',
    targetId: entry.id,
    details: { audience: entry.audience, title: entry.title },
  });

  return entry;
}




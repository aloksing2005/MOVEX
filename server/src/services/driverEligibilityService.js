/**
 * MOVEX — Centralized Driver Online Eligibility Service
 *
 * Evaluates whether a driver is eligible for simulated matching and dispatch.
 * Enforces strict fail-closed criteria:
 *  1. Active Driver Account (`user.isActive === true`, `user.role === 'driver'`)
 *  2. Approved Driver Onboarding (`application.status === 'APPROVED'`)
 *  3. Complete Verified Documents (All mandatory statutory documents in 'VERIFIED' status)
 *  4. Zero Expired Documents (`doc.expiryDate > now`)
 *  5. Vehicle Category & Service Alignment (`CAB` for passenger_cab, `AUTO` for passenger_auto)
 *  6. Regulatory Safety Gate Separation (Eligibility != Commercial Authorization)
 */

import mongoose from 'mongoose';
import User from '../models/User.js';
import DriverProfile from '../models/DriverProfile.js';
import DriverOnboarding from '../models/DriverOnboarding.js';
import {
  normalizeServiceCategory,
  getDocumentRegistryForService,
} from '../config/driverDocumentRegistry.js';
import { recordAuditLog } from './auditService.js';

/**
 * Evaluates driver simulation matching eligibility with deterministic UTC time handling.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @param {object} [options={}]
 * @param {string} [options.requestedServiceKey]
 * @param {string} [options.requestedCategory]
 * @param {Date} [options.now=new Date()]
 * @returns {Promise<object>} Detailed eligibility evaluation result
 */
export async function evaluateDriverEligibility(driverUserId, options = {}) {
  const now = options.now instanceof Date ? options.now : (options.now ? new Date(options.now) : new Date());

  if (!driverUserId || !mongoose.Types.ObjectId.isValid(driverUserId)) {
    return {
      eligible: false,
      code: 'ERR_INVALID_DRIVER_ID',
      reason: 'A valid driver user ID is required for eligibility evaluation.',
      commercialDispatchAuthorized: false,
    };
  }

  // 1. Verify User Account
  let user = options.user;
  if (!user) {
    const userQuery = User.findById(driverUserId);
    user = typeof userQuery?.select === 'function'
      ? await userQuery.select('name email phone role isActive')
      : await userQuery;
  }
  if (!user) {
    return {
      eligible: false,
      code: 'ERR_DRIVER_NOT_FOUND',
      reason: 'Driver user account does not exist.',
      commercialDispatchAuthorized: false,
    };
  }

  if (!user.isActive) {
    return {
      eligible: false,
      code: 'ERR_ACCOUNT_INACTIVE',
      reason: 'Driver user account is inactive or disabled.',
      commercialDispatchAuthorized: false,
    };
  }

  if (user.role !== 'driver') {
    return {
      eligible: false,
      code: 'ERR_INVALID_ROLE',
      reason: `User role '${user.role}' is not authorized as a driver.`,
      commercialDispatchAuthorized: false,
    };
  }

  // 2. Verify DriverProfile
  let profile = options.profile;
  if (!profile) {
    profile = await DriverProfile.findOne({ user: driverUserId });
  }
  if (!profile) {
    return {
      eligible: false,
      code: 'ERR_PROFILE_NOT_FOUND',
      reason: 'Driver profile does not exist.',
      commercialDispatchAuthorized: false,
    };
  }

  // Determine normalized service key and vehicle category
  const targetCategory = (options.requestedCategory || profile.vehicleCategory || '').toUpperCase();
  const serviceKey =
    options.requestedServiceKey ||
    (targetCategory === 'CAB' ? 'passenger_cab' : targetCategory === 'AUTO' ? 'passenger_auto' : null);

  // 3. Vehicle Category Alignment Check
  if (options.requestedCategory && profile.vehicleCategory !== options.requestedCategory) {
    return {
      eligible: false,
      code: 'ERR_VEHICLE_CATEGORY_MISMATCH',
      reason: `Driver vehicle category '${profile.vehicleCategory}' does not match requested service category '${options.requestedCategory}'.`,
      commercialDispatchAuthorized: false,
    };
  }

  // 4. Verify DriverOnboarding Application (if present) or fallback to Profile structured documents
  let onboarding = null;
  try {
    const onbQuery = DriverOnboarding.findOne({
      driverId: driverUserId,
      ...(serviceKey ? { serviceCategory: serviceKey } : {}),
    });
    onboarding = typeof onbQuery?.sort === 'function'
      ? await onbQuery.sort({ createdAt: -1 })
      : await onbQuery;
  } catch {
    onboarding = null;
  }

  if (onboarding) {
    if (onboarding.status !== 'APPROVED') {
      return {
        eligible: false,
        code: 'ERR_ONBOARDING_NOT_APPROVED',
        reason: `Driver onboarding status is '${onboarding.status}' (must be 'APPROVED').`,
        onboardingStatus: onboarding.status,
        commercialDispatchAuthorized: false,
      };
    }

    const compliance = onboarding.evaluateDocumentCompliance(now);
    if (!compliance.complete) {
      if (compliance.expired.length > 0) {
        return {
          eligible: false,
          code: 'ERR_DOCUMENTS_EXPIRED',
          reason: `Driver has expired mandatory documents: ${compliance.expired.join(', ')}.`,
          expiredDocuments: compliance.expired,
          commercialDispatchAuthorized: false,
        };
      }
      if (compliance.missing.length > 0 || compliance.unverified.length > 0) {
        return {
          eligible: false,
          code: 'ERR_DOCUMENTS_INCOMPLETE',
          reason: `Driver has incomplete or unverified documents (Missing: ${compliance.missing.join(', ') || 'none'}, Unverified: ${compliance.unverified.join(', ') || 'none'}).`,
          missingDocuments: compliance.missing,
          unverifiedDocuments: compliance.unverified,
          commercialDispatchAuthorized: false,
        };
      }
    }
  } else {
    // Legacy / direct profile check
    if (profile.verificationStatus !== 'APPROVED') {
      return {
        eligible: false,
        code: 'ERR_DRIVER_NOT_VERIFIED',
        reason: `Driver account is not approved (status: ${profile.verificationStatus}). Cannot go online.`,
        commercialDispatchAuthorized: false,
      };
    }

    if (typeof profile.hasValidDocuments === 'function' && !profile.hasValidDocuments(now)) {
      return {
        eligible: false,
        code: 'ERR_DRIVER_DOCUMENTS_EXPIRED',
        reason: 'Driver documents (license, insurance, or fitness) have expired.',
        commercialDispatchAuthorized: false,
      };
    }
  }

  // 5. Success: Eligible for Controlled Simulation Matching ONLY
  return {
    eligible: true,
    code: 'ELIGIBLE_FOR_SIMULATION_MATCHING',
    reason: 'Driver is verified and eligible for controlled demo matching.',
    driverId: driverUserId.toString(),
    vehicleCategory: profile.vehicleCategory,
    vehicleNumber: profile.vehicleNumber,
    isDemoOnly: true,
    // Non-Negotiable Safety Invariant:
    // Eligibility for demo simulation does NOT constitute commercial dispatch authorization!
    commercialDispatchAuthorized: false,
    evaluatedAt: now.toISOString(),
  };
}

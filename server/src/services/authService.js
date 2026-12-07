/**
 * MOVEX — Auth Service
 *
 * Business logic for authentication.
 * Controllers call these functions; this layer handles DB interactions and JWT.
 *
 * Security rules enforced here:
 *  - Public registration cannot set role to 'admin' or 'driver' directly.
 *    Default role is 'passenger'. Drivers go through a separate onboarding flow (Phase 4).
 *  - Invalid credentials return a generic message — never reveal which field is wrong.
 *  - JWT payload contains only id and role (never sensitive personal data).
 *  - Passwords are never returned or logged.
 */

import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import DriverProfile from '../models/DriverProfile.js';
import DriverOnboarding from '../models/DriverOnboarding.js';
import {
  config,
  parseAdminEmailConfig,
  parseAdminPasswordHash,
} from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import {
  ONBOARDING_STATUS,
  normalizeServiceCategory,
  getDocumentRegistryForService,
} from '../config/driverDocumentRegistry.js';
import { createOrGetDraftApplication, uploadDocument } from './driverOnboardingService.js';
import { recordAdminActivity } from './adminService.js';
import { maskPii, recordAuditLog } from './auditService.js';

const driverPhoneOtpStore = new Map(); // normalizedPhone -> { otpHash, expiresAt, attempts, verified, verifiedAt, verificationToken }

export function resetDriverOtpStoreForTest() {
  driverPhoneOtpStore.clear();
}

const failedLoginAttempts = new Map(); // normalizedEmail -> { count, firstFailedAt, lockedUntil }

export function resetLoginLockoutsForTest() {
  failedLoginAttempts.clear();
}

function assertLoginNotLocked(normalizedEmail) {
  const entry = failedLoginAttempts.get(normalizedEmail);
  if (!entry || !entry.lockedUntil) return;
  if (entry.lockedUntil > Date.now()) {
    throw new AppError(
      'Too many failed login attempts. Account access is temporarily locked. Please try again later.',
      429,
      'ERR_LOGIN_LOCKED',
    );
  }
  failedLoginAttempts.delete(normalizedEmail);
}

function recordFailedLoginAttempt(normalizedEmail) {
  if (!normalizedEmail) return;
  const now = Date.now();
  const windowMs = config.adminAuth?.lockoutDurationMs || 15 * 60 * 1000;
  const maxAttempts = config.adminAuth?.lockoutMaxAttempts || 5;

  const existing = failedLoginAttempts.get(normalizedEmail);
  if (!existing || now - existing.firstFailedAt > windowMs) {
    failedLoginAttempts.set(normalizedEmail, { count: 1, firstFailedAt: now, lockedUntil: null });
    return;
  }

  const nextCount = existing.count + 1;
  failedLoginAttempts.set(normalizedEmail, {
    count: nextCount,
    firstFailedAt: existing.firstFailedAt,
    lockedUntil: nextCount >= maxAttempts ? now + windowMs : null,
  });
}

function clearLoginLockout(normalizedEmail) {
  if (normalizedEmail) {
    failedLoginAttempts.delete(normalizedEmail);
  }
}

/**
 * Generates a signed JWT for a user.
 * Payload: { id, role } (plus allowlisted admin email for Super Admin verification) and unique `jti`.
 *
 * @param {object} user - Mongoose User document
 * @returns {string} Signed JWT
 */
function signToken(user) {
  const payload =
    user.role === 'admin'
      ? { id: user._id, role: user.role, email: user.email }
      : { id: user._id, role: user.role };

  return jwt.sign(
    payload,
    config.jwtSecret,
    {
      expiresIn: user.role === 'admin' ? config.adminAuth?.sessionExpiresIn || '12h' : config.jwtExpiresIn,
      jwtid: crypto.randomUUID(),
    },
  );
}

/**
 * Validates registration input fields.
 * Throws AppError if validation fails.
 *
 * @param {{ name, email, phone, password, confirmPassword }} fields
 */
function validateRegistrationInput({ name, email, phone, password, confirmPassword }) {
  if (!name || !email || !phone || !password) {
    throw new AppError('Name, email, phone, and password are required.', 400);
  }

  if (typeof name !== 'string' || name.trim().length < 2) {
    throw new AppError('Name must be at least 2 characters.', 400);
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    throw new AppError('Please provide a valid email address.', 400);
  }

  const phoneRegex = /^[6-9]\d{9}$/;
  if (!phoneRegex.test(phone)) {
    throw new AppError(
      'Please provide a valid 10-digit Indian mobile number (starting with 6-9).',
      400,
    );
  }

  if (password.length < 8) {
    throw new AppError('Password must be at least 8 characters.', 400);
  }

  // Enforce at least one letter and one digit for basic strength
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    throw new AppError('Password must contain at least one letter and one number.', 400);
  }

  if (confirmPassword !== undefined && password !== confirmPassword) {
    throw new AppError('Passwords do not match.', 400);
  }
}

/**
 * Registers a new user.
 * Role is always forced to 'passenger' for public registrations.
 *
 * @param {{ name, email, phone, password, confirmPassword }} body
 * @returns {{ user: object, token: string }}
 */
export async function registerUser({ name, email, phone, password, confirmPassword }) {
  validateRegistrationInput({ name, email, phone, password, confirmPassword });

  // Check for duplicate email (case-insensitive — model lowercases automatically)
  const existing = await User.findOne({ email: email.toLowerCase().trim() });
  if (existing) {
    throw new AppError('An account with this email address already exists.', 409);
  }

  // Force role to 'passenger' — admin accounts cannot be created via public API
  const user = await User.create({
    name: name.trim(),
    email: email.toLowerCase().trim(),
    phone: phone.trim(),
    password, // The pre-save hook hashes this
    role: 'passenger',
  });

  const token = signToken(user);

  return { user: user.toSafeObject(), token };
}

/**
 * Authenticates an existing user.
 *
 * @param {{ email, password }} credentials
 * @returns {{ user: object, token: string }}
 */
const DEFAULT_AUTHORIZED_ADMIN_EMAIL = 'aloksingh10082005@gmail.com';
const AUTHORIZED_ADMIN_EMAIL_ALIAS = 'aloksingh10082005@gmail';

/**
 * Normalizes login email (mapping the founder's @gmail shorthand to @gmail.com).
 *
 * @param {string} rawEmail
 * @returns {string}
 */
function normalizeLoginEmail(rawEmail) {
  const normalized = String(rawEmail || '').trim().toLowerCase();
  if (normalized === AUTHORIZED_ADMIN_EMAIL_ALIAS) {
    return DEFAULT_AUTHORIZED_ADMIN_EMAIL;
  }
  return normalized;
}

export async function loginUser({ email, password }) {
  if (!email || !password) {
    throw new AppError('Email and password are required.', 400);
  }

  const normalizedEmail = normalizeLoginEmail(email);
  assertLoginNotLocked(normalizedEmail);

  // Explicitly select the password field (excluded by default)
  const user = await User.findOne({ email: normalizedEmail }).select('+password');

  // Use a generic error message — do not reveal whether email or password is wrong
  const authError = new AppError('Invalid email or password.', 401);

  if (!user) {
    recordFailedLoginAttempt(normalizedEmail);
    throw authError;
  }

  const allowedAdminEmail = parseAdminEmailConfig(
    process.env.ADMIN_EMAIL || config.adminAuth?.authorizedEmail || DEFAULT_AUTHORIZED_ADMIN_EMAIL,
  );

  // Restrict Admin login strictly to the sole authorized Super Admin email allowlist
  if (user.role === 'admin') {
    if (String(user.email || '').toLowerCase().trim() !== allowedAdminEmail) {
      throw new AppError(
        'Admin access is restricted to the authorized administrator account.',
        403,
        'ERR_ADMIN_EMAIL_RESTRICTED',
      );
    }

    const configuredAdminHash = parseAdminPasswordHash(
      process.env.ADMIN_PASSWORD_HASH || config.adminAuth?.passwordHash,
    );

    if (configuredAdminHash) {
      const hashMatch = await bcrypt.compare(password, configuredAdminHash);
      if (!hashMatch) {
        recordFailedLoginAttempt(normalizedEmail);
        throw authError;
      }
    } else if (config.nodeEnv === 'test') {
      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        recordFailedLoginAttempt(normalizedEmail);
        throw authError;
      }
    } else {
      throw new AppError(
        'Super Admin authentication is locked until ADMIN_PASSWORD_HASH server secret is provisioned.',
        503,
        'ERR_ADMIN_SECRET_NOT_CONFIGURED',
      );
    }
  } else {
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      recordFailedLoginAttempt(normalizedEmail);
      throw authError;
    }
  }

  if (!user.isActive) {
    throw new AppError('Your account has been deactivated. Please contact support.', 403);
  }

  clearLoginLockout(normalizedEmail);

  // Mandatory Driver Approval & Verification Gate
  if (user.role === 'driver') {
    const onboarding = await DriverOnboarding.findOne({ driverId: user._id }).sort({ createdAt: -1 });
    if (!onboarding || onboarding.status === 'NOT_REGISTERED') {
      throw new AppError(
        'Your driver account is not registered. Please complete driver onboarding registration.',
        403,
        'ERR_DRIVER_NOT_REGISTERED',
      );
    }

    if (['APPLICATION_DRAFT', 'DRAFT'].includes(onboarding.status)) {
      throw new AppError(
        'Your driver onboarding application is still a draft. Please complete and submit all required statutory documents.',
        403,
        'ERR_DRIVER_APPLICATION_DRAFT',
      );
    }

    if (['DOCUMENTS_PENDING', 'DOCUMENTS_REQUIRED'].includes(onboarding.status)) {
      throw new AppError(
        'Additional statutory documents have been requested by the administrator. Please upload requested documents.',
        403,
        onboarding.status === 'DOCUMENTS_REQUIRED'
          ? 'ERR_DRIVER_DOCUMENTS_REQUIRED'
          : 'ERR_DRIVER_DOCUMENTS_PENDING',
      );
    }

    if (onboarding.status === 'PENDING') {
      throw new AppError(
        'Your driver registration is pending administrative verification. Portal access will be enabled once your application and documents are approved.',
        403,
        'ERR_DRIVER_PENDING',
      );
    }

    if (['SUBMITTED', 'UNDER_ADMIN_REVIEW', 'UNDER_REVIEW'].includes(onboarding.status)) {
      throw new AppError(
        'Your driver onboarding application is currently under administrative review. Access will be enabled upon explicit approval.',
        403,
        'ERR_DRIVER_UNDER_REVIEW',
      );
    }

    if (onboarding.status === 'REJECTED') {
      const reason = onboarding.rejectionReason ? `: ${onboarding.rejectionReason}` : '.';
      throw new AppError(
        `Your driver application has been rejected${reason} Please submit a new application with compliant documents.`,
        403,
        'ERR_DRIVER_REJECTED',
      );
    }

    if (onboarding.status === 'SUSPENDED') {
      const reason = onboarding.suspensionReason ? `: ${onboarding.suspensionReason}` : '.';
      throw new AppError(
        `Your driver account has been suspended${reason} Please contact Movex support.`,
        403,
        'ERR_DRIVER_SUSPENDED',
      );
    }

    if (onboarding.status === 'EXPIRED') {
      throw new AppError(
        'Your statutory onboarding documents have expired. Please renew and upload your valid documents.',
        403,
        'ERR_DRIVER_EXPIRED',
      );
    }

    if (onboarding.status !== 'APPROVED') {
      throw new AppError(
        'Driver account is not approved. Access will be granted once administrative approval is complete.',
        403,
        'ERR_DRIVER_NOT_APPROVED',
      );
    }

    // Explicit check for expired documents even in APPROVED state
    if (typeof onboarding.evaluateDocumentCompliance === 'function') {
      const compliance = onboarding.evaluateDocumentCompliance();
      if (compliance.expired && compliance.expired.length > 0) {
        throw new AppError(
          `Driver access blocked due to expired statutory documents: ${compliance.expired.join(', ')}. Please renew your documents.`,
          403,
          'ERR_DRIVER_DOCUMENTS_EXPIRED',
        );
      }
    }
  }

  const token = signToken(user);

  return { user: user.toSafeObject(), token };
}

export function requestDriverPhoneOtp({ phone } = {}) {
  const cleanPhone = String(phone || '').trim();
  if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
    throw new AppError('Enter a valid 10-digit Indian mobile number (starting with 6-9).', 400);
  }

  const otp = String(crypto.randomInt(100000, 999999));
  const otpHash = crypto.createHash('sha256').update(otp).digest('hex');

  driverPhoneOtpStore.set(cleanPhone, {
    otpHash,
    expiresAt: Date.now() + 10 * 60 * 1000,
    attempts: 0,
    verified: false,
    verifiedAt: null,
    verificationToken: null,
  });

  recordAuditLog({
    action: 'DRIVER_MOBILE_OTP_REQUESTED',
    actor: maskPii(cleanPhone),
    details: 'Driver onboarding mobile OTP issued (value withheld from logs).',
    category: 'DRIVER_ONBOARDING',
  });

  return {
    message: 'Mobile verification OTP generated.',
    expiresInMinutes: 10,
    demoMode: Boolean(config.demoMode),
    ...(config.demoMode || config.nodeEnv !== 'production' ? { demoOtp: otp } : {}),
  };
}

export function verifyDriverPhoneOtp({ phone, otp } = {}) {
  const cleanPhone = String(phone || '').trim();
  const cleanOtp = String(otp || '').trim();

  if (!/^[6-9]\d{9}$/.test(cleanPhone) || !/^\d{6}$/.test(cleanOtp)) {
    throw new AppError('Valid 10-digit phone number and 6-digit OTP are required.', 400);
  }

  const entry = driverPhoneOtpStore.get(cleanPhone);
  if (!entry || entry.expiresAt <= Date.now()) {
    throw new AppError('OTP has expired or was not requested. Please request a new OTP.', 400, 'ERR_OTP_EXPIRED');
  }

  if (entry.attempts >= 5) {
    throw new AppError('Too many failed OTP attempts. Please request a new OTP.', 429, 'ERR_OTP_LOCKED');
  }

  const candidateHash = crypto.createHash('sha256').update(cleanOtp).digest('hex');
  const storedBuf = Buffer.from(entry.otpHash, 'hex');
  const candidateBuf = Buffer.from(candidateHash, 'hex');

  if (storedBuf.length !== candidateBuf.length || !crypto.timingSafeEqual(storedBuf, candidateBuf)) {
    entry.attempts += 1;
    throw new AppError('Invalid mobile OTP code.', 400, 'ERR_INVALID_OTP');
  }

  const verifiedAt = new Date();
  const verificationToken = crypto.randomBytes(16).toString('hex');
  entry.verified = true;
  entry.verifiedAt = verifiedAt;
  entry.verificationToken = verificationToken;

  recordAuditLog({
    action: 'DRIVER_MOBILE_OTP_VERIFIED',
    actor: maskPii(cleanPhone),
    details: 'Driver mobile number OTP verified cleanly.',
    category: 'DRIVER_ONBOARDING',
  });

  return {
    verified: true,
    verifiedAt: verifiedAt.toISOString(),
    verificationToken,
    message: 'Mobile number verified successfully.',
  };
}

/**
 * Registers a new driver partner application for one or more of the 14 MOVEX services.
 * Creates driver User account and initial DriverOnboarding application.
 * Note: Does not grant active driver session until explicitly approved by an administrator.
 *
 * @param {object} payload
 * @returns {Promise<object>}
 */
function resolveSingleRegistrationService(serviceCategory, serviceCategories) {
  if (serviceCategories !== undefined) {
    if (!Array.isArray(serviceCategories) || serviceCategories.length === 0) {
      throw new AppError(
        'Please select exactly one MOVEX service per registration application.',
        400,
        'ERR_SINGLE_SERVICE_REQUIRED',
        'serviceCategory',
      );
    }
    if (serviceCategories.length > 1) {
      throw new AppError(
        'Only one MOVEX service may be selected per registration application. Please submit separate applications for additional services.',
        400,
        'ERR_MULTIPLE_SERVICES_NOT_ALLOWED',
        'serviceCategory',
      );
    }
  }

  const rawFromArray = Array.isArray(serviceCategories) ? serviceCategories[0] : undefined;
  const rawFromSingle =
    serviceCategory !== undefined && serviceCategory !== null && String(serviceCategory).trim() !== ''
      ? serviceCategory
      : undefined;

  if (rawFromArray === undefined && rawFromSingle === undefined) {
    throw new AppError(
      'Please select exactly one MOVEX service per registration application.',
      400,
      'ERR_SINGLE_SERVICE_REQUIRED',
      'serviceCategory',
    );
  }

  const normArray = rawFromArray !== undefined ? normalizeServiceCategory(rawFromArray) : null;
  if (rawFromArray !== undefined && !normArray) {
    throw new AppError(
      `Invalid or unsupported MOVEX service '${rawFromArray}'.`,
      400,
      'ERR_INVALID_SERVICE_CATEGORY',
      'serviceCategory',
    );
  }

  const normSingle = rawFromSingle !== undefined ? normalizeServiceCategory(rawFromSingle) : null;
  if (rawFromSingle !== undefined && !normSingle) {
    throw new AppError(
      `Invalid or unsupported MOVEX service '${rawFromSingle}'.`,
      400,
      'ERR_INVALID_SERVICE_CATEGORY',
      'serviceCategory',
    );
  }

  if (normArray && normSingle && normArray !== normSingle) {
    throw new AppError(
      'Only one MOVEX service may be selected per registration application.',
      400,
      'ERR_MULTIPLE_SERVICES_NOT_ALLOWED',
      'serviceCategory',
    );
  }

  const primaryService = normArray || normSingle;
  const regDef = getDocumentRegistryForService(primaryService);
  return { primaryService, regDef };
}

export async function registerDriver(payload = {}) {
  const {
    name,
    email,
    phone,
    password,
    confirmPassword,
    dateOfBirth,
    residentialAddress,
    emergencyContact,
    mobileOtpVerified,
    mobileOtpToken,
    licenceNumber,
    licenceCategory,
    licenceExpiryDate,
    vehicleAuthorization,
    otherQualifications,
    serviceCategories,
    serviceCategory,
    vehicleCategory,
    vehicleNumber,
    vehicleModel,
    insurancePolicyNumber,
    insuranceProvider,
    insuranceExpiryDate,
    fitnessCertificateNumber,
    fitnessExpiryDate,
    permitNumber,
    permitType,
    permitExpiryDate,
    city,
    experienceYears,
    consentDpdp,
    consentOptionalDocs,
    consentTimestamp,
    consentPolicyVersion,
    undertakingSafety,
    undertakingNonCommercial,
    submitRegistration,
    documents,
  } = payload;

  if (consentDpdp !== true) {
    throw new AppError(
      'Statutory consent under DPDP Act 2023 is mandatory to process driver documents.',
      400,
      'ERR_DPDP_CONSENT_REQUIRED',
      'consentDpdp',
    );
  }

  if (undertakingSafety !== true) {
    throw new AppError(
      'Statutory safety and regulatory compliance undertaking is mandatory.',
      400,
      'ERR_SAFETY_UNDERTAKING_REQUIRED',
      'undertakingSafety',
    );
  }

  const normalizedDocsList = Array.isArray(documents) ? documents : [];
  const hasOptionalDocsRequested =
    payload.optionalDocumentsProvided === true ||
    normalizedDocsList.some((d) => d && d.optional === true);

  if (hasOptionalDocsRequested && consentOptionalDocs !== true) {
    throw new AppError(
      'Optional statutory documents cannot be processed without explicit DPDP optional-document consent.',
      400,
      'ERR_OPTIONAL_CONSENT_REQUIRED',
      'consentOptionalDocs',
    );
  }

  const { primaryService, regDef } = resolveSingleRegistrationService(serviceCategory, serviceCategories);
  const normalizedCategories = [primaryService];

  if (submitRegistration === true && primaryService === 'carpooling' && undertakingNonCommercial !== true) {
    throw new AppError(
      'Non-commercial cost-sharing undertaking is mandatory when registering for Carpooling.',
      400,
      'ERR_NON_COMMERCIAL_UNDERTAKING_REQUIRED',
      'undertakingNonCommercial',
    );
  }

  // Verify phone OTP if token supplied
  let isPhoneOtpConfirmed = false;
  let phoneOtpConfirmedAt = null;
  const cleanPhone = String(phone || '').trim();
  const otpRecord = driverPhoneOtpStore.get(cleanPhone);
  if (otpRecord?.verified && (!mobileOtpToken || otpRecord.verificationToken === mobileOtpToken)) {
    isPhoneOtpConfirmed = true;
    phoneOtpConfirmedAt = otpRecord.verifiedAt || new Date();
  } else if (mobileOtpVerified === true && mobileOtpToken && otpRecord?.verificationToken === mobileOtpToken) {
    isPhoneOtpConfirmed = true;
    phoneOtpConfirmedAt = otpRecord.verifiedAt || new Date();
  }

  if (submitRegistration === true && config.driverWorkflow?.mobileOtpRequired !== false && !isPhoneOtpConfirmed) {
    throw new AppError(
      'Mobile number OTP verification is mandatory before submitting driver registration.',
      400,
      'ERR_MOBILE_OTP_REQUIRED',
    );
  }

  const parsedConsentDate =
    consentTimestamp && !Number.isNaN(Date.parse(consentTimestamp))
      ? new Date(consentTimestamp)
      : new Date();
  const normalizedPolicyVersion =
    typeof consentPolicyVersion === 'string' && consentPolicyVersion.trim()
      ? consentPolicyVersion.trim().slice(0, 64)
      : 'DPDP-DRIVER-NOTICE-2026-v1';

  validateRegistrationInput({ name, email, phone, password, confirmPassword });

  const existingEmail = await User.findOne({ email: email.toLowerCase().trim() });
  if (existingEmail) {
    throw new AppError('An account with this email address already exists.', 409);
  }

  const existingPhone = await User.findOne({ phone: cleanPhone });
  if (existingPhone) {
    throw new AppError('An account with this phone number already exists.', 409);
  }

  // Create User with role 'driver' (never active for portal/dispatch until admin approves)
  const user = await User.create({
    name: name.trim(),
    email: email.toLowerCase().trim(),
    phone: cleanPhone,
    password,
    role: 'driver',
  });

  let application;
  let targetInitialStatus;

  try {
    const targetVehicleCategory = vehicleCategory || regDef.vehicleCategory || 'CAB';

    // Initialize DriverProfile
    await DriverProfile.create({
      user: user._id,
      vehicleCategory: targetVehicleCategory,
      vehicleNumber: vehicleNumber ? vehicleNumber.trim().toUpperCase() : 'PENDING-REG-001',
      verificationStatus: 'PENDING',
      isAvailable: false,
    });

    targetInitialStatus = submitRegistration === true
      ? ONBOARDING_STATUS.SUBMITTED
      : ONBOARDING_STATUS.DRAFT;

    // Initialize Onboarding Application (DRAFT or SUBMITTED depending on submission completion)
    application = await createOrGetDraftApplication(user._id, {
      initialStatus: targetInitialStatus,
      serviceCategory: primaryService,
      serviceCategories: normalizedCategories,
      vehicleCategory: targetVehicleCategory,
      vehicleNumber: vehicleNumber || 'TEMP-DRAFT-001',
      vehicleModel: vehicleModel || '',
      driverDetails: {
        fullName: name.trim(),
        phone: cleanPhone,
        email: email.toLowerCase().trim(),
        city: city || 'Indore, MP',
        dateOfBirth: dateOfBirth ? String(dateOfBirth).trim() : '',
        residentialAddress: residentialAddress ? String(residentialAddress).trim() : '',
        emergencyContact: emergencyContact ? String(emergencyContact).trim() : '',
        mobileOtpVerified: isPhoneOtpConfirmed,
        mobileOtpVerifiedAt: phoneOtpConfirmedAt,
        experienceYears: Number(experienceYears) || 1,
      },
      drivingQualifications: {
        licenceNumber: licenceNumber ? String(licenceNumber).trim().toUpperCase() : '',
        licenceCategory: licenceCategory ? String(licenceCategory).trim() : '',
        licenceExpiryDate:
          licenceExpiryDate && !Number.isNaN(Date.parse(licenceExpiryDate))
            ? new Date(licenceExpiryDate)
            : null,
        vehicleAuthorization: vehicleAuthorization ? String(vehicleAuthorization).trim() : '',
        otherQualifications: otherQualifications ? String(otherQualifications).trim() : '',
      },
      vehicleDetails: {
        insurancePolicyNumber: insurancePolicyNumber ? String(insurancePolicyNumber).trim().toUpperCase() : '',
        insuranceProvider: insuranceProvider ? String(insuranceProvider).trim() : '',
        insuranceExpiryDate:
          insuranceExpiryDate && !Number.isNaN(Date.parse(insuranceExpiryDate))
            ? new Date(insuranceExpiryDate)
            : null,
        fitnessCertificateNumber: fitnessCertificateNumber ? String(fitnessCertificateNumber).trim().toUpperCase() : '',
        fitnessExpiryDate:
          fitnessExpiryDate && !Number.isNaN(Date.parse(fitnessExpiryDate))
            ? new Date(fitnessExpiryDate)
            : null,
        permitNumber: permitNumber ? String(permitNumber).trim().toUpperCase() : '',
        permitType: permitType ? String(permitType).trim() : '',
        permitExpiryDate:
          permitExpiryDate && !Number.isNaN(Date.parse(permitExpiryDate))
            ? new Date(permitExpiryDate)
            : null,
      },
      dpdpConsent: {
        accepted: true,
        consentTimestamp: parsedConsentDate,
        policyVersion: normalizedPolicyVersion,
        optionalDocumentsConsent: consentOptionalDocs === true,
        optionalDocumentsConsentTimestamp: consentOptionalDocs === true ? parsedConsentDate : null,
        undertakingSafetyAccepted: undertakingSafety === true,
        undertakingNonCommercialAccepted: undertakingNonCommercial === true,
      },
    });

    // Encrypt & store any submitted onboarding documents cleanly in private vault
    for (const docItem of normalizedDocsList) {
      if (!docItem || !docItem.documentKey || !docItem.documentNumber) continue;
      application = await uploadDocument(user._id, {
        applicationId: application.id,
        documentKey: docItem.documentKey,
        documentNumber: docItem.documentNumber,
        issuingAuthority: docItem.issuingAuthority || '',
        issueDate: docItem.issueDate || null,
        expiryDate: docItem.expiryDate || null,
        fileMimeType: docItem.fileMimeType || 'application/pdf',
        fileSizeBytes: Number(docItem.fileSizeBytes) || 1024,
        fileContentBase64: docItem.fileContentBase64 || null,
        optionalDocumentConsent: consentOptionalDocs === true,
      });
    }
  } catch (onboardingError) {
    if (mongoose.connection.readyState === 1) {
      try { await DriverOnboarding.deleteMany({ driverId: user._id }); } catch {}
      try { await DriverProfile.deleteMany({ user: user._id }); } catch {}
      try { await User.deleteOne({ _id: user._id }); } catch {}
    }
    throw onboardingError;
  }

  recordAuditLog({
    action:
      targetInitialStatus === ONBOARDING_STATUS.SUBMITTED
        ? 'DRIVER_ONBOARDING_SUBMITTED'
        : 'DRIVER_ONBOARDING_REGISTERED',
    actor: user._id.toString(),
    details: `Driver onboarding registered with status ${application.status} (consent recorded under ${normalizedPolicyVersion}).`,
    category: 'DRIVER_ONBOARDING',
  });

  return {
    user: user.toSafeObject(),
    application,
    message: 'Driver registration submitted successfully. Administrative document review is required before portal access.',
  };
}

/**
 * Checks driver onboarding status by email, phone, or applicationId without requiring prior login.
 *
 * @param {object} query
 * @returns {Promise<object>}
 */
export async function getDriverOnboardingStatus(query = {}) {
  let driverUser = null;
  if (query.applicationId) {
    const app = await DriverOnboarding.findById(query.applicationId);
    if (!app) throw new AppError('Application not found with provided ID.', 404);
    return app.toSafeObject();
  }

  if (query.email) {
    driverUser = await User.findOne({ email: query.email.toLowerCase().trim(), role: 'driver' });
  } else if (query.phone) {
    driverUser = await User.findOne({ phone: query.phone.trim(), role: 'driver' });
  }

  if (!driverUser) {
    throw new AppError('No driver registration found with the provided details.', 404);
  }

  const application = await DriverOnboarding.findOne({ driverId: driverUser._id }).sort({ createdAt: -1 });
  if (!application) {
    return {
      status: 'NOT_REGISTERED',
      driver: driverUser.toSafeObject(),
      message: 'No onboarding application on file for this driver.',
    };
  }

  return application.toSafeObject();
}

/**
 * Initiates a password reset flow by generating a short-lived 6-digit code
 * and storing only its SHA-256 hash on the User document.
 *
 * Security rules:
 *  - Admin accounts cannot be reset via public self-service endpoints.
 *  - Anti-enumeration: non-existent accounts return the same generic 200 message.
 *  - Reset codes are never returned in production HTTP responses.
 *
 * @param {{ email: string }} payload
 * @returns {Promise<{ message: string, expiresInMinutes: number, demoResetCode?: string }>}
 */
export async function requestPasswordReset({ email } = {}) {
  const normalizedEmail = normalizeLoginEmail(email);
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new AppError('Please provide a valid registered email address.', 400);
  }

  const allowedAdminEmail = (
    process.env.ADMIN_EMAIL || DEFAULT_AUTHORIZED_ADMIN_EMAIL
  )
    .toLowerCase()
    .trim();

  if (normalizedEmail === allowedAdminEmail) {
    throw new AppError(
      'Administrator password reset is disabled via self-service. Use platform infrastructure CLI.',
      403,
      'ERR_ADMIN_RESET_FORBIDDEN',
    );
  }

  const user = await User.findOne({ email: normalizedEmail }).select(
    '+passwordResetTokenHash +passwordResetExpiresAt',
  );

  const genericResponse = {
    message: 'If an account matches this email, a 6-digit password reset code has been generated.',
    expiresInMinutes: 15,
  };

  if (!user || !user.isActive) {
    return genericResponse;
  }

  if (user.role === 'admin') {
    throw new AppError(
      'Administrator password reset is disabled via self-service. Use platform infrastructure CLI.',
      403,
      'ERR_ADMIN_RESET_FORBIDDEN',
    );
  }

  const resetCode = String(crypto.randomInt(100000, 999999));
  const tokenHash = crypto.createHash('sha256').update(resetCode).digest('hex');

  user.passwordResetTokenHash = tokenHash;
  user.passwordResetExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await user.save();

  if (config.nodeEnv !== 'production') {
    return { ...genericResponse, demoResetCode: resetCode };
  }

  return genericResponse;
}

/**
 * Completes a password reset using a valid 6-digit reset code.
 *
 * @param {{ email: string, resetCode: string, newPassword: string, confirmPassword?: string }} payload
 * @returns {Promise<{ message: string }>}
 */
export async function resetPassword({ email, resetCode, newPassword, confirmPassword } = {}) {
  const normalizedEmail = normalizeLoginEmail(email);
  if (!normalizedEmail || !resetCode || !newPassword) {
    throw new AppError('Email, reset code, and new password are required.', 400);
  }

  if (newPassword.length < 8) {
    throw new AppError('Password must be at least 8 characters.', 400);
  }

  if (!/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
    throw new AppError('Password must contain at least one letter and one number.', 400);
  }

  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    throw new AppError('Passwords do not match.', 400);
  }

  const allowedAdminEmail = (
    process.env.ADMIN_EMAIL || DEFAULT_AUTHORIZED_ADMIN_EMAIL
  )
    .toLowerCase()
    .trim();

  if (normalizedEmail === allowedAdminEmail) {
    throw new AppError(
      'Administrator password reset is disabled via self-service. Use platform infrastructure CLI.',
      403,
      'ERR_ADMIN_RESET_FORBIDDEN',
    );
  }

  const user = await User.findOne({ email: normalizedEmail }).select(
    '+password +passwordResetTokenHash +passwordResetExpiresAt',
  );

  const invalidCodeError = new AppError('Invalid or expired password reset code.', 400, 'ERR_INVALID_RESET_CODE');

  if (!user || !user.isActive || !user.passwordResetTokenHash || !user.passwordResetExpiresAt) {
    throw invalidCodeError;
  }

  if (user.role === 'admin') {
    throw new AppError(
      'Administrator password reset is disabled via self-service. Use platform infrastructure CLI.',
      403,
      'ERR_ADMIN_RESET_FORBIDDEN',
    );
  }

  if (new Date(user.passwordResetExpiresAt).getTime() <= Date.now()) {
    throw invalidCodeError;
  }

  const candidateHash = crypto.createHash('sha256').update(String(resetCode).trim()).digest('hex');
  const storedBuf = Buffer.from(user.passwordResetTokenHash, 'hex');
  const candidateBuf = Buffer.from(candidateHash, 'hex');

  if (storedBuf.length !== candidateBuf.length || !crypto.timingSafeEqual(storedBuf, candidateBuf)) {
    throw invalidCodeError;
  }

  user.password = newPassword; // Pre-save hook hashes with bcrypt
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  await user.save();

  return {
    message: 'Password updated successfully. Please sign in with your new password.',
  };
}

/**
 * Retrieves the authenticated user's safe profile.
 *
 * @param {string} userId - From the verified JWT payload
 * @returns {object} Safe user object
 */
export async function getAuthenticatedUser(userId) {
  const user = await User.findById(userId);
  if (!user || !user.isActive) {
    throw new AppError('User not found or deactivated.', 404);
  }
  const allowedAdminEmail = parseAdminEmailConfig(
    process.env.ADMIN_EMAIL || config.adminAuth?.authorizedEmail || DEFAULT_AUTHORIZED_ADMIN_EMAIL,
  );
  if (user.role === 'admin' && String(user.email || '').toLowerCase().trim() !== allowedAdminEmail) {
    throw new AppError(
      'Admin access is restricted to the authorized administrator account.',
      403,
      'ERR_ADMIN_EMAIL_RESTRICTED',
    );
  }
  return user.toSafeObject();
}

/**
 * Updates allowed self-service profile fields (name and phone only).
 * Explicitly blocks privilege escalation / protected fields (role, isActive, email, password).
 *
 * @param {string} userId
 * @param {{ name?: string, phone?: string }} payload
 * @returns {Promise<object>} Updated safe user object
 */
export async function updateUserProfile(userId, payload = {}) {
  if (!payload || typeof payload !== 'object') {
    throw new AppError('Invalid profile update payload.', 400);
  }

  const forbiddenFields = ['role', 'isActive', 'email', 'password', 'passwordResetTokenHash'];
  for (const field of forbiddenFields) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      throw new AppError(
        `Modifying protected field '${field}' via profile settings is prohibited.`,
        403,
        'ERR_PROFILE_PROTECTED_FIELD',
      );
    }
  }

  const user = await User.findById(userId);
  if (!user || !user.isActive) {
    throw new AppError('User not found or deactivated.', 404);
  }

  let modified = false;

  if (payload.name !== undefined) {
    if (typeof payload.name !== 'string' || payload.name.trim().length < 2) {
      throw new AppError('Name must be at least 2 characters.', 400);
    }
    user.name = payload.name.trim();
    modified = true;
  }

  if (payload.phone !== undefined) {
    const phoneRegex = /^[6-9]\d{9}$/;
    if (!phoneRegex.test(String(payload.phone).trim())) {
      throw new AppError(
        'Please provide a valid 10-digit Indian mobile number (starting with 6-9).',
        400,
      );
    }
    user.phone = String(payload.phone).trim();
    modified = true;
  }

  if (!modified) {
    throw new AppError('Provide at least one editable profile field (name or phone).', 400);
  }

  await user.save();
  return user.toSafeObject();
}

/**
 * Dedicated Super Admin login flow (used exclusively by POST /api/auth/admin/login).
 * Explicitly rejects non-allowlisted emails and non-admin accounts and records audit events.
 *
 * @param {{ email: string, password: string }} credentials
 * @returns {Promise<{ user: object, token: string }>}
 */
export async function loginAdmin({ email, password } = {}) {
  if (!email || !password) {
    throw new AppError('Authorized admin email and password are required.', 400);
  }

  const normalizedEmail = normalizeLoginEmail(email);
  const allowedAdminEmail = parseAdminEmailConfig(
    process.env.ADMIN_EMAIL || config.adminAuth?.authorizedEmail || DEFAULT_AUTHORIZED_ADMIN_EMAIL,
  );

  if (normalizedEmail !== allowedAdminEmail) {
    recordAdminActivity({
      action: 'ADMIN_LOGIN_DENIED',
      actor: { id: 'UNVERIFIED', role: 'guest', email: normalizedEmail },
      targetType: 'AUTH_PORTAL',
      targetId: '/api/auth/admin/login',
      details: { reason: 'Non-allowlisted admin email attempt' },
      outcome: 'DENIED',
    });
    throw new AppError(
      'Admin login is strictly restricted to the authorized Super Admin account.',
      403,
      'ERR_ADMIN_EMAIL_RESTRICTED',
    );
  }

  const result = await loginUser({ email: normalizedEmail, password });
  if (result?.user?.role !== 'admin') {
    throw new AppError(
      'Account does not hold Super Admin privileges.',
      403,
      'ERR_FORBIDDEN_ROLE',
    );
  }

  recordAdminActivity({
    action: 'ADMIN_LOGIN_SUCCESS',
    actor: { id: result.user.id, role: 'admin', email: result.user.email },
    targetType: 'AUTH_PORTAL',
    targetId: '/api/auth/admin/login',
    details: { method: 'BACKEND_BCRYPT_AND_HTTPONLY_SESSION' },
    outcome: 'SUCCESS',
  });

  return result;
}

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
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import DriverProfile from '../models/DriverProfile.js';
import DriverOnboarding from '../models/DriverOnboarding.js';
import { config } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { normalizeServiceCategory, getDocumentRegistryForService } from '../config/driverDocumentRegistry.js';
import { createOrGetDraftApplication } from './driverOnboardingService.js';

/**
 * Generates a signed JWT for a user.
 * Payload: { id, role }
 *
 * @param {object} user - Mongoose User document
 * @returns {string} Signed JWT
 */
function signToken(user) {
  return jwt.sign(
    { id: user._id, role: user.role },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn },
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

  // Explicitly select the password field (excluded by default)
  const user = await User.findOne({ email: normalizedEmail }).select('+password');

  // Use a generic error message — do not reveal whether email or password is wrong
  const authError = new AppError('Invalid email or password.', 401);

  if (!user) throw authError;

  const isMatch = await user.comparePassword(password);
  if (!isMatch) throw authError;

  if (!user.isActive) {
    throw new AppError('Your account has been deactivated. Please contact support.', 403);
  }

  // Restrict Admin login to the sole authorized administrator email
  if (user.role === 'admin') {
    const allowedAdminEmail = (
      process.env.ADMIN_EMAIL || DEFAULT_AUTHORIZED_ADMIN_EMAIL
    )
      .toLowerCase()
      .trim();
    if (String(user.email || '').toLowerCase().trim() !== allowedAdminEmail) {
      throw new AppError(
        'Admin access is restricted to the authorized administrator account.',
        403,
        'ERR_ADMIN_EMAIL_RESTRICTED',
      );
    }
  }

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

    if (onboarding.status === 'DOCUMENTS_PENDING') {
      throw new AppError(
        'Additional statutory documents have been requested by the administrator. Please upload requested documents.',
        403,
        'ERR_DRIVER_DOCUMENTS_PENDING',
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

/**
 * Registers a new driver partner application for one or more of the 14 MOVEX services.
 * Creates driver User account and initial DriverOnboarding draft application.
 * Note: Does not grant active driver session until explicitly approved by an administrator.
 *
 * @param {object} payload
 * @returns {Promise<object>}
 */
export async function registerDriver(payload = {}) {
  const {
    name,
    email,
    phone,
    password,
    confirmPassword,
    serviceCategories,
    serviceCategory,
    vehicleCategory,
    vehicleNumber,
    vehicleModel,
    city,
    experienceYears,
    consentDpdp,
    undertakingSafety,
  } = payload;

  if (!consentDpdp) {
    throw new AppError('Statutory consent under DPDP Act 2023 is mandatory to process driver documents.', 400);
  }

  if (!undertakingSafety) {
    throw new AppError('Statutory safety and regulatory compliance undertaking is mandatory.', 400);
  }

  validateRegistrationInput({ name, email, phone, password, confirmPassword });

  const existingEmail = await User.findOne({ email: email.toLowerCase().trim() });
  if (existingEmail) {
    throw new AppError('An account with this email address already exists.', 409);
  }

  const existingPhone = await User.findOne({ phone: phone.trim() });
  if (existingPhone) {
    throw new AppError('An account with this phone number already exists.', 409);
  }

  // Create User with role 'driver'
  const user = await User.create({
    name: name.trim(),
    email: email.toLowerCase().trim(),
    phone: phone.trim(),
    password,
    role: 'driver',
  });

  // Determine categories
  const rawCategories = Array.isArray(serviceCategories) && serviceCategories.length > 0
    ? serviceCategories
    : (serviceCategory ? [serviceCategory] : ['passenger_cab']);

  const normalizedCategories = rawCategories.map((c) => normalizeServiceCategory(c) || c);
  const primaryService = normalizedCategories[0];
  const regDef = getDocumentRegistryForService(primaryService);
  const targetVehicleCategory = vehicleCategory || regDef.vehicleCategory || 'CAB';

  // Initialize DriverProfile
  await DriverProfile.create({
    user: user._id,
    vehicleCategory: targetVehicleCategory,
    vehicleNumber: vehicleNumber ? vehicleNumber.trim().toUpperCase() : 'PENDING-REG-001',
    verificationStatus: 'PENDING',
    isAvailable: false,
  });

  // Initialize Onboarding Application Draft
  const application = await createOrGetDraftApplication(user._id, {
    serviceCategory: primaryService,
    serviceCategories: normalizedCategories,
    vehicleCategory: targetVehicleCategory,
    vehicleNumber: vehicleNumber || 'TEMP-DRAFT-001',
    vehicleModel: vehicleModel || '',
    driverDetails: {
      fullName: name.trim(),
      phone: phone.trim(),
      email: email.toLowerCase().trim(),
      city: city || 'Indore, MP',
      experienceYears: Number(experienceYears) || 1,
    },
  });

  return {
    user: user.toSafeObject(),
    application,
    message: 'Driver registration submitted successfully. Please upload statutory documents to complete onboarding.',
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
  return user.toSafeObject();
}

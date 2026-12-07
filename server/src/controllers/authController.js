/**
 * MOVEX — Auth Controller
 *
 * Thin HTTP layer: extracts request data, calls the auth service,
 * and returns structured JSON responses.
 *
 * All business logic lives in authService.js.
 * All error handling flows through next(err) to the global errorHandler.
 */

import { config } from '../config/env.js';
import {
  extractRequestToken,
  revokeSessionToken,
} from '../middleware/authMiddleware.js';
import {
  registerUser,
  loginUser,
  loginAdmin as loginAdminService,
  getAuthenticatedUser,
  updateUserProfile,
  requestPasswordReset as requestPasswordResetService,
  resetPassword as resetPasswordService,
  registerDriver as registerDriverService,
  getDriverOnboardingStatus as getDriverOnboardingStatusService,
  requestDriverPhoneOtp as requestDriverPhoneOtpService,
  verifyDriverPhoneOtp as verifyDriverPhoneOtpService,
} from '../services/authService.js';

function getSessionCookieOptions(user) {
  const isProd = config.nodeEnv === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: user?.role === 'admin'
      ? config.adminAuth?.sessionMaxAgeMs || 12 * 60 * 60 * 1000
      : 7 * 24 * 60 * 60 * 1000,
  };
}

function attachSessionCookie(res, token, user) {
  if (typeof res?.cookie === 'function' && token) {
    res.cookie(config.adminAuth?.sessionCookieName || 'movex_session', token, getSessionCookieOptions(user));
  }
}

/**
 * POST /api/auth/register
 * Public — creates a new passenger account.
 *
 * @type {import('express').RequestHandler}
 */
export async function register(req, res, next) {
  try {
    const { name, email, phone, password, confirmPassword } = req.body;

    const { user, token } = await registerUser({ name, email, phone, password, confirmPassword });
    attachSessionCookie(res, token, user);

    res.status(201).json({
      success: true,
      message: 'Registration successful',
      data: { user, token },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/login
 * Public — authenticates an existing user and issues an HttpOnly session cookie + JWT.
 *
 * @type {import('express').RequestHandler}
 */
export async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    const { user, token } = await loginUser({ email, password });
    attachSessionCookie(res, token, user);

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: { user, token },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/admin/login
 * Dedicated Super Admin authentication endpoint enforcing allowlist & bcrypt verification.
 *
 * @type {import('express').RequestHandler}
 */
export async function adminLogin(req, res, next) {
  try {
    const { email, password } = req.body || {};

    const { user, token } = await loginAdminService({ email, password });
    attachSessionCookie(res, token, user);

    res.status(200).json({
      success: true,
      message: 'Super Admin authentication successful',
      data: { user, token },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/logout
 * Invalidates the active session token on the server and clears the HttpOnly session cookie.
 *
 * @type {import('express').RequestHandler}
 */
export async function logout(req, res, next) {
  try {
    try {
      const token = extractRequestToken(req);
      revokeSessionToken(token);
    } catch {
      // Logout stays idempotent even if no active cookie/header token is present
    }

    if (typeof res?.clearCookie === 'function') {
      res.clearCookie(config.adminAuth?.sessionCookieName || 'movex_session', {
        httpOnly: true,
        secure: config.nodeEnv === 'production',
        sameSite: 'lax',
        path: '/',
      });
    }

    res.status(200).json({
      success: true,
      message: 'Logged out successfully. Session invalidated.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/forgot-password
 * Public — generates a time-bounded password reset code for non-admin accounts.
 *
 * @type {import('express').RequestHandler}
 */
export async function forgotPassword(req, res, next) {
  try {
    const result = await requestPasswordResetService({ email: req.body?.email });
    res.status(200).json({
      success: true,
      message: result.message,
      data: result.demoResetCode ? { demoResetCode: result.demoResetCode } : {},
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/reset-password
 * Public — resets a user's password after verifying the reset code.
 *
 * @type {import('express').RequestHandler}
 */
export async function resetPassword(req, res, next) {
  try {
    const { email, resetCode, newPassword, confirmPassword } = req.body || {};
    const result = await resetPasswordService({ email, resetCode, newPassword, confirmPassword });
    res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/auth/me
 * Protected (requires valid JWT) — returns the authenticated user's safe profile.
 *
 * @type {import('express').RequestHandler}
 */
export async function getMe(req, res, next) {
  try {
    // req.user.id is set by the protect middleware — never trust client input for this
    const user = await getAuthenticatedUser(req.user.id);

    res.status(200).json({
      success: true,
      data: { user },
    });
  } catch (error) {
    next(error);
  }
}

export async function requestDriverOtp(req, res, next) {
  try {
    const result = requestDriverPhoneOtpService({ phone: req.body?.phone });
    res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyDriverOtp(req, res, next) {
  try {
    const result = verifyDriverPhoneOtpService({
      phone: req.body?.phone,
      otp: req.body?.otp,
    });
    res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/driver-register
 * Public — creates a driver account and initial draft onboarding application.
 *
 * @type {import('express').RequestHandler}
 */
export async function registerDriver(req, res, next) {
  try {
    const result = await registerDriverService(req.body);
    res.status(201).json({
      success: true,
      message: result.message,
      data: {
        user: result.user,
        application: result.application,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/auth/driver-onboarding-status
 * Public — checks onboarding status by email, phone, or applicationId.
 *
 * @type {import('express').RequestHandler}
 */
export async function getDriverOnboardingStatus(req, res, next) {
  try {
    const { email, phone, applicationId } = req.query;
    const application = await getDriverOnboardingStatusService({ email, phone, applicationId });
    res.status(200).json({
      success: true,
      message: 'Driver onboarding status retrieved successfully',
      data: { application },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/auth/me
 * Protected — updates authenticated user's safe profile fields (name, phone).
 *
 * @type {import('express').RequestHandler}
 */
export async function updateMe(req, res, next) {
  try {
    const user = await updateUserProfile(req.user.id, req.body);
    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      data: { user },
    });
  } catch (error) {
    next(error);
  }
}

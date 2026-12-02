/**
 * MOVEX — Auth Controller
 *
 * Thin HTTP layer: extracts request data, calls the auth service,
 * and returns structured JSON responses.
 *
 * All business logic lives in authService.js.
 * All error handling flows through next(err) to the global errorHandler.
 */

import {
  registerUser,
  loginUser,
  getAuthenticatedUser,
  registerDriver as registerDriverService,
  getDriverOnboardingStatus as getDriverOnboardingStatusService,
} from '../services/authService.js';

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
 * Public — authenticates an existing user and returns a JWT.
 *
 * @type {import('express').RequestHandler}
 */
export async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    const { user, token } = await loginUser({ email, password });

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

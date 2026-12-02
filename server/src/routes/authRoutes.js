/**
 * MOVEX — Auth Routes
 *
 * Mounted at /api/auth in routes/index.js.
 *
 * Public endpoints:
 *   POST /api/auth/register
 *   POST /api/auth/login
 *
 * Protected endpoints:
 *   GET  /api/auth/me    (requires valid JWT via `protect` middleware)
 */

import { Router } from 'express';
import {
  register,
  login,
  getMe,
  registerDriver,
  getDriverOnboardingStatus,
} from '../controllers/authController.js';
import {
  getAllServicesRegistry,
  getDriverSecurityGate,
} from '../controllers/driverController.js';
import { protect } from '../middleware/authMiddleware.js';
import {
  loginRateLimiter,
  registerRateLimiter,
} from '../middleware/rateLimitMiddleware.js';

const router = Router();

// ── Public (Rate-Limited) ─────────────────────────────────────
router.post('/register', registerRateLimiter, register);
router.post('/login', loginRateLimiter, login);
router.post('/driver-register', registerRateLimiter, registerDriver);
router.get('/driver-onboarding-status', getDriverOnboardingStatus);
router.get('/driver-services', getAllServicesRegistry);
router.get('/driver-security-gate', getDriverSecurityGate);

// ── Protected ─────────────────────────────────────────────────
router.get('/me', protect, getMe);

export default router;

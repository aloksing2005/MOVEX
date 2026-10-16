/**
 * MOVEX — Ride Routes
 *
 * Mounted at /api/rides in routes/index.js.
 *
 * Public endpoints:
 *   POST /api/rides/estimate       — Deterministic fare estimation
 *
 * Protected endpoints (require valid JWT via `protect` middleware):
 *   POST  /api/rides               — Submit a ride request (starts as REQUESTED)
 *   GET   /api/rides               — Retrieve authenticated passenger's ride history
 *   GET   /api/rides/:id           — Retrieve a specific ride request
 *   PATCH /api/rides/:id/cancel    — Cancel a ride request (if REQUESTED or MATCHING)
 */

import { Router } from 'express';
import {
  estimateRide,
  createRide,
  getMyRides,
  getRide,
  cancelRide,
  startMatching,
  getRecovery,
  triggerRecovery,
} from '../controllers/rideController.js';
import { protect } from '../middleware/authMiddleware.js';
import { rideCreationRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

// ── Public Fare Estimation ─────────────────────────────────────
router.post('/estimate', estimateRide);

// ── Protected Passenger Endpoints ──────────────────────────────
router.post('/', protect, rideCreationRateLimiter, createRide);
router.get('/', protect, getMyRides);
router.get('/:id', protect, getRide);
router.patch('/:id/cancel', protect, cancelRide);
router.post('/:id/match', protect, startMatching);
router.patch('/:id/matching', protect, startMatching);

// ── Phase 5 Recovery Endpoints ─────────────────────────────────
router.get('/:id/recovery', protect, getRecovery);
router.post('/:id/recover', protect, triggerRecovery);

export default router;

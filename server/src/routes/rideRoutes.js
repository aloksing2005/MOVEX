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
  geocodeLocations,
  reverseGeocodeLocation,
  getNearbyLocations,
  createRide,
  getMyRides,
  getRide,
  cancelRide,
  startMatching,
  getRecovery,
  triggerRecovery,
  getServiceCatalogList,
  getServiceCatalogDetail,
  recoverOtp,
  reserveCarpool,
  cancelCarpool,
} from '../controllers/rideController.js';
import { protect, requireRole } from '../middleware/authMiddleware.js';
import {
  rideCreationRateLimiter,
  fareEstimateRateLimiter,
} from '../middleware/rateLimitMiddleware.js';

const router = Router();

// ── Public Fare Estimation, Geocoding & Service Catalog ──────
router.get('/geocode', fareEstimateRateLimiter, geocodeLocations);
router.get('/reverse-geocode', fareEstimateRateLimiter, reverseGeocodeLocation);
router.get('/nearby', fareEstimateRateLimiter, getNearbyLocations);
router.post('/estimate', fareEstimateRateLimiter, estimateRide);
router.get('/services', getServiceCatalogList);
router.get('/services/:serviceId', getServiceCatalogDetail);

// ── Protected Passenger Endpoints ──────────────────────────────
router.post('/', protect, requireRole('passenger'), rideCreationRateLimiter, createRide);
router.get('/', protect, requireRole('passenger'), getMyRides);
router.get('/:id', protect, getRide);
router.patch('/:id/cancel', protect, requireRole('passenger'), cancelRide);
router.post('/:id/match', protect, requireRole('passenger'), startMatching);
router.patch('/:id/matching', protect, requireRole('passenger'), startMatching);

// ── Phase 5 Recovery Endpoints ─────────────────────────────────
router.get('/:id/recovery', protect, requireRole('passenger'), getRecovery);
router.post('/:id/recover', protect, requireRole('passenger'), triggerRecovery);
router.post('/:id/recover-otp', protect, requireRole('passenger'), recoverOtp);

// ── Wave 2 Carpooling Endpoints ────────────────────────────────
router.post('/:id/carpool/reserve', protect, requireRole('passenger'), reserveCarpool);
router.post('/:id/carpool/cancel', protect, requireRole('passenger'), cancelCarpool);

export default router;

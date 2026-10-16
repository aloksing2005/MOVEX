/**
 * MOVEX — Driver Routes
 *
 * Mounted at /api/driver in routes/index.js.
 *
 * ALL endpoints strictly require:
 *  1. Valid Bearer JWT (`protect` middleware)
 *  2. Authenticated role === 'driver' (`requireRole('driver')` middleware)
 *
 * Endpoints:
 *  GET   /api/driver/profile           — Fetch driver operational profile
 *  PATCH /api/driver/availability      — Toggle available (online) / unavailable (offline)
 *  PATCH /api/driver/location          — Update current GPS coordinates
 *  GET   /api/driver/rides/available   — Fetch feed of eligible MATCHING rides
 *  POST  /api/driver/rides/:id/accept  — Accept an eligible MATCHING ride request
 *  POST  /api/driver/rides/:id/reject  — Reject an eligible MATCHING ride request
 */

import { Router } from 'express';
import {
  getProfile,
  updateAvailability,
  updateLocation,
  heartbeat,
  getAvailableRides,
  acceptRide,
  rejectRide,
  updateRideStatus,
  cancelAssignedRide,
} from '../controllers/driverController.js';
import { protect, requireRole } from '../middleware/authMiddleware.js';
import { driverLocationRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

// Apply authentication and role check to ALL driver routes
router.use(protect);
router.use(requireRole('driver'));

// ── Profile, Status & Location Management ─────────────────────
router.get('/profile', getProfile);
router.patch('/availability', updateAvailability);
router.patch('/location', driverLocationRateLimiter, updateLocation);
router.post('/heartbeat', heartbeat);

// ── Ride Matching & Acceptance Workflow ────────────────────────
router.get('/rides/available', getAvailableRides);
router.post('/rides/:id/accept', acceptRide);
router.post('/rides/:id/reject', rejectRide);
router.post('/rides/:id/cancel', cancelAssignedRide);

// ── Real-time Ride Lifecycle Progression (Phase 6) ─────────────
router.patch('/rides/:id/status', updateRideStatus);

export default router;

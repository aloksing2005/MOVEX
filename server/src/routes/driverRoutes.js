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
  getOnboardingStatus,
  createDraftOnboarding,
  uploadOnboardingDocument,
  submitOnboarding,
  resubmitOnboarding,
  getEligibilityStatus,
  downloadOnboardingDocument,
  createPrivacyRequest,
  getPrivacyRequests,
  getAllServicesRegistry,
  getDriverSecurityGate,
  getDriverJobs,
} from '../controllers/driverController.js';
import { protect, requireRole, requireApprovedDriver } from '../middleware/authMiddleware.js';
import { driverLocationRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

// Apply authentication and role check to ALL driver routes
router.use(protect);
router.use(requireRole('driver'));

// ── Profile, Status & Location Management (Approved Drivers Only) ──
router.get('/profile', requireApprovedDriver, getProfile);
router.get('/jobs', requireApprovedDriver, getDriverJobs);
router.patch('/availability', requireApprovedDriver, updateAvailability);
router.patch('/location', requireApprovedDriver, driverLocationRateLimiter, updateLocation);
router.post('/heartbeat', requireApprovedDriver, heartbeat);

// ── Ride Matching & Acceptance Workflow (Approved Drivers Only) ───
router.get('/rides/available', requireApprovedDriver, getAvailableRides);
router.post('/rides/:id/accept', requireApprovedDriver, acceptRide);
router.post('/rides/:id/reject', requireApprovedDriver, rejectRide);
router.post('/rides/:id/cancel', requireApprovedDriver, cancelAssignedRide);

// ── Real-time Ride Lifecycle Progression (Approved Drivers Only) ──
router.patch('/rides/:id/status', requireApprovedDriver, updateRideStatus);

// ── Cab & Auto Driver Onboarding & Document Verification ──────
router.get('/onboarding', getOnboardingStatus);
router.get('/onboarding/all-services', getAllServicesRegistry);
router.get('/onboarding/security-gate', getDriverSecurityGate);
router.post('/onboarding/draft', createDraftOnboarding);
router.post('/onboarding/documents', uploadOnboardingDocument);
router.get('/onboarding/documents/:documentKey/download', downloadOnboardingDocument);
router.post('/onboarding/submit', submitOnboarding);
router.post('/onboarding/resubmit', resubmitOnboarding);
router.get('/eligibility', getEligibilityStatus);

// ── Privacy Lifecycle & Grievance Endpoints (DPDP Act 2023) ───
router.post('/privacy/request', createPrivacyRequest);
router.get('/privacy/requests', getPrivacyRequests);

export default router;

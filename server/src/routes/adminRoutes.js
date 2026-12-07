/**
 * MOVEX — Admin Routes
 *
 * Phase 5 Governance & Control Plane Endpoints:
 *  - Platform overview & health metrics
 *  - Synthetic driver verification queue (Approve / Reject)
 *  - Read-only ride monitoring overview
 *  - Redacted governance audit trail
 *
 * Security:
 *  - All endpoints are strictly gated by `protect` and `requireRole('admin')`.
 *  - Passenger and driver tokens receive HTTP 403.
 *  - Unauthenticated requests receive HTTP 401.
 */

import { Router } from 'express';
import { protect, requireRole, requireSuperAdmin } from '../middleware/authMiddleware.js';
import { adminRateLimiter } from '../middleware/rateLimitMiddleware.js';
import {
  getOverview,
  getMetrics,
  getPendingDrivers,
  verifyDriver,
  getRidesSummary,
  getAuditLogs,
  getRegulatoryReadiness,
  activateService,
  submitEvidence,
  getAdminCustomers,
  getAdminServices,
  getAdminConfig,
  getAdminParcels,
  getAdminFreightShifting,
  getAdminTariffs,
  getAdminTransactionReports,
  getAdminCancellationsComplaints,
  resolveAdminComplaintHandler,
  getAdminSupport,
  resolveAdminSupportTicketHandler,
  sendAdminNotification,
  getAdminOnboardingList,
  getAdminOnboardingDetails,
  assignAdminOnboardingReviewer,
  reviewAdminOnboardingDocument,
  reviewAdminOnboardingApplication,
  reviewAdminOnboardingService,
  requestAdminOnboardingDocuments,
  suspendAdminOnboarding,
  getAdminSecurityGate,
  getAdminExpiringDocuments,
  sweepAdminExpiringDocuments,
  downloadAdminOnboardingDocument,
  setAdminLegalHold,
  purgeAdminDocument,
  getAdminPrivacyRequestsList,
  resolveAdminPrivacyRequest,
  getAdminEvidenceList,
  createAdminEvidenceRecord,
  getAdminEvidenceDetails,
  reviewAdminEvidenceRecord,
  flagAdminEvidenceRecord,
  getAdminEvidenceHistory,
  acceptAdminBlockerOwnership,
} from '../controllers/adminController.js';

const router = Router();

// Global admin authorization gate & abuse rate limiter
router.use(protect, requireRole('admin'), requireSuperAdmin, adminRateLimiter);

router.get('/overview', getOverview);
router.get('/metrics', getMetrics);
router.get('/customers', getAdminCustomers);
router.get('/services', getAdminServices);
router.get('/tariffs', getAdminTariffs);
router.get('/config', getAdminConfig);
router.get('/parcels', getAdminParcels);
router.get('/freight-shifting', getAdminFreightShifting);
router.get('/reports/transactions', getAdminTransactionReports);
router.get('/cancellations-complaints', getAdminCancellationsComplaints);
router.post('/complaints/:id/resolve', resolveAdminComplaintHandler);
router.get('/support', getAdminSupport);
router.post('/support/:id/resolve', resolveAdminSupportTicketHandler);
router.post('/notifications/broadcast', sendAdminNotification);
router.get('/drivers/pending', getPendingDrivers);
router.post('/drivers/:id/verify', verifyDriver);
router.get('/rides', getRidesSummary);
router.get('/audit-logs', getAuditLogs);
router.get('/regulatory-readiness', getRegulatoryReadiness);
router.post('/services/:serviceId/evidence', submitEvidence);
router.post('/services/:serviceId/activate', activateService);

// ── Cab & Auto Driver Onboarding Verification Console ─────────
router.get('/onboarding', getAdminOnboardingList);
router.get('/onboarding/security-gate', getAdminSecurityGate);
router.get('/onboarding/expiring-documents', getAdminExpiringDocuments);
router.post('/onboarding/sweep-expiries', sweepAdminExpiringDocuments);
router.get('/onboarding/:id', getAdminOnboardingDetails);
router.get('/onboarding/:id/documents/:documentKey/download', downloadAdminOnboardingDocument);
router.post('/onboarding/:id/assign', assignAdminOnboardingReviewer);
router.post('/onboarding/:id/document-review', reviewAdminOnboardingDocument);
router.post('/onboarding/:id/review', reviewAdminOnboardingApplication);
router.post('/onboarding/:id/service-review', reviewAdminOnboardingService);
router.post('/onboarding/:id/request-documents', requestAdminOnboardingDocuments);
router.post('/onboarding/:id/suspend', suspendAdminOnboarding);
router.post('/onboarding/:id/legal-hold', setAdminLegalHold);
router.delete('/onboarding/:id/documents/:documentKey', purgeAdminDocument);

// ── Privacy Governance & Grievance Console (DPDP Act 2023) ─────
router.get('/privacy/requests', getAdminPrivacyRequestsList);
router.post('/privacy/requests/:id/resolve', resolveAdminPrivacyRequest);

// ── Stage 1 Evidence Governance & Owner Execution Console ─────────
router.get('/evidence', getAdminEvidenceList);
router.post('/evidence', createAdminEvidenceRecord);
router.get('/evidence/:id', getAdminEvidenceDetails);
router.post('/evidence/:id/review', reviewAdminEvidenceRecord);
router.post('/evidence/:id/flag', flagAdminEvidenceRecord);
router.post('/evidence/:id/accept-ownership', acceptAdminBlockerOwnership);
router.get('/evidence/:id/history', getAdminEvidenceHistory);

export default router;


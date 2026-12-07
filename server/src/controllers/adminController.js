/**
 * MOVEX — Admin Controller
 *
 * Exposes management, oversight, and verification endpoints for authorized administrators.
 * Delegates all logic to adminService.
 */

import {
  getPlatformOverview,
  getPlatformMetrics,
  getPendingDrivers as getPendingDriversService,
  verifyDriver as verifyDriverService,
  getRidesSummary as getRidesSummaryService,
  getAuditLogs as getAuditLogsService,
  getRegulatoryReadinessView,
  activateServiceWithEvidence,
  submitEvidenceForService,
  getCustomersDirectory,
  getAdminServicesOverview,
  getAdminSystemConfig,
  getAdminParcelsOverview,
  getAdminFreightShiftingOverview,
  getAdminTariffConfiguration,
  getAdminTransactionReport,
  getAdminCancellationsAndComplaints,
  resolveAdminComplaintRecord,
  getAdminSupportAndNotifications,
  resolveAdminSupportTicketRecord,
  dispatchAdminAdvisoryNotification,
  recordAdminActivity,
} from '../services/adminService.js';
import DriverOnboarding from '../models/DriverOnboarding.js';
import {
  getAdminApplications,
  assignReviewer,
  reviewDocument,
  reviewApplication,
  reviewService,
  requestDocuments,
  suspendDriverOnboarding,
  getExpiringDocuments,
  checkAndSuspendExpiredDrivers,
  downloadDocument,
  setLegalHold,
  purgeDocument,
  getAdminPrivacyRequests,
  resolveDriverPrivacyRequest,
} from '../services/driverOnboardingService.js';
import { verifyDocumentSecurityGate } from '../config/driverDocumentRegistry.js';
import {
  getEvidenceRegister,
  getEvidenceById,
  recordEvidenceMetadata,
  reviewEvidenceRecord,
  flagEvidenceRecord,
  getEvidenceHistory,
  acceptBlockerOwnership,
} from '../services/evidenceGovernanceService.js';
import { AppError } from '../utils/AppError.js';

/**
 * GET /api/admin/overview
 * Protected — admin only.
 *
 * @type {import('express').RequestHandler}
 */
export async function getOverview(_req, res, next) {
  try {
    const data = getPlatformOverview();
    res.status(200).json({
      success: true,
      message: 'Platform overview retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/metrics
 * Protected — admin only.
 *
 * @type {import('express').RequestHandler}
 */
export async function getMetrics(_req, res, next) {
  try {
    const data = getPlatformMetrics();
    res.status(200).json({
      success: true,
      message: 'Platform metrics retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/drivers/pending
 * Protected — admin only. Retrieves pending driver verification list.
 *
 * @type {import('express').RequestHandler}
 */
export async function getPendingDrivers(req, res, next) {
  try {
    const { status, page, limit } = req.query;
    const data = getPendingDriversService({ status, page, limit });
    res.status(200).json({
      success: true,
      message: 'Driver applications retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/drivers/:id/verify
 * Protected — admin only. Approves or rejects a driver partner application.
 *
 * @type {import('express').RequestHandler}
 */
export async function verifyDriver(req, res, next) {
  try {
    const { id } = req.params;
    const { action, reason } = req.body;
    const result = verifyDriverService(id, { action, reason }, req.user);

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
 * GET /api/admin/rides
 * Protected — admin only. Read-only ride monitoring overview.
 *
 * @type {import('express').RequestHandler}
 */
export async function getRidesSummary(req, res, next) {
  try {
    const { status, page, limit } = req.query;
    const data = getRidesSummaryService({ status, page, limit });
    res.status(200).json({
      success: true,
      message: 'Ride monitoring records retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/audit-logs
 * Protected — admin only. Retrieves governance audit trail.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAuditLogs(req, res, next) {
  try {
    const { page, limit, action } = req.query;
    const data = getAuditLogsService({ page, limit, action });
    res.status(200).json({
      success: true,
      message: 'Governance audit logs retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/regulatory-readiness
 * Protected — admin only. Retrieves regulatory readiness and safety gating status.
 *
 * @type {import('express').RequestHandler}
 */
export async function getRegulatoryReadiness(_req, res, next) {
  try {
    const data = getRegulatoryReadinessView();
    res.status(200).json({
      success: true,
      message: 'Regulatory readiness report retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/services/:serviceId/activate
 * Protected — admin only. Attempts commercial service activation, strictly enforcing statutory evidence gates.
 *
 * @type {import('express').RequestHandler}
 */
export async function activateService(req, res, next) {
  try {
    const { serviceId } = req.params;
    const { evidence } = req.body || {};
    const result = activateServiceWithEvidence(serviceId, evidence, req.user);
    res.status(200).json({
      success: true,
      message: `${serviceId} commercially activated successfully`,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/services/:serviceId/evidence
 * Protected — admin only. Submits documentary evidence for review.
 *
 * @type {import('express').RequestHandler}
 */
export async function submitEvidence(req, res, next) {
  try {
    const { serviceId } = req.params;
    const { prerequisiteKey, evidenceData } = req.body || {};
    const result = submitEvidenceForService(serviceId, prerequisiteKey, evidenceData, req.user);
    res.status(200).json({
      success: true,
      message: `Documentary evidence for ${serviceId} [${prerequisiteKey}] submitted for review`,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/onboarding
 * Protected — admin only. Retrieves paginated list of driver onboarding applications.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAdminOnboardingList(req, res, next) {
  try {
    const { serviceCategory, status, vehicleNumber, search, page, limit } = req.query;
    const data = await getAdminApplications({
      serviceCategory,
      status,
      vehicleNumber,
      search,
      page,
      limit,
    });

    res.status(200).json({
      success: true,
      message: 'Onboarding applications retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/onboarding/expiring-documents
 * Protected — admin only. Retrieves list of expiring documents across approved applications.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAdminExpiringDocuments(req, res, next) {
  try {
    const { daysThreshold, serviceCategory } = req.query;
    const data = await getExpiringDocuments({ daysThreshold, serviceCategory });

    res.status(200).json({
      success: true,
      message: 'Expiring documents retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/onboarding/sweep-expiries
 * Protected — admin only. Triggers sweep to suspend drivers with expired mandatory documents.
 *
 * @type {import('express').RequestHandler}
 */
export async function sweepAdminExpiringDocuments(req, res, next) {
  try {
    const checkDate = req.body?.now ? new Date(req.body.now) : new Date();
    const data = await checkAndSuspendExpiredDrivers(checkDate);

    res.status(200).json({
      success: true,
      message: `Document expiry sweep executed: ${data.suspendedCount} driver(s) suspended.`,
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/onboarding/:id
 * Protected — admin only. Retrieves single onboarding application details with unmasked admin view.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAdminOnboardingDetails(req, res, next) {
  try {
    const { id } = req.params;
    const application = await DriverOnboarding.findById(id);
    if (!application) {
      throw new AppError('Onboarding application not found.', 404);
    }

    res.status(200).json({
      success: true,
      data: application.toSafeObject({ role: 'admin' }),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/onboarding/:id/assign
 * Protected — admin only. Assigns an admin reviewer to the application.
 *
 * @type {import('express').RequestHandler}
 */
export async function assignAdminOnboardingReviewer(req, res, next) {
  try {
    const { id } = req.params;
    const application = await assignReviewer(id, req.user);

    res.status(200).json({
      success: true,
      message: 'Reviewer assigned successfully',
      data: application,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/onboarding/:id/document-review
 * Protected — admin only. Reviews an individual document (VERIFY / REJECT).
 *
 * @type {import('express').RequestHandler}
 */
export async function reviewAdminOnboardingDocument(req, res, next) {
  try {
    const { id } = req.params;
    const application = await reviewDocument(id, req.user, req.body);

    res.status(200).json({
      success: true,
      message: 'Document review recorded successfully',
      data: application,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/onboarding/:id/review
 * Protected — admin only. Completes overall application review (APPROVE / REJECT).
 *
 * @type {import('express').RequestHandler}
 */
export async function reviewAdminOnboardingApplication(req, res, next) {
  try {
    const { id } = req.params;
    const application = await reviewApplication(id, req.user, req.body);

    recordAdminActivity({
      action:
        application.status === 'APPROVED'
          ? 'DRIVER_ONBOARDING_APPROVED'
          : 'DRIVER_ONBOARDING_REJECTED',
      actor: req.user,
      targetType: 'DRIVER_ONBOARDING',
      targetId: id,
      details: {
        status: application.status,
        serviceCategory: application.serviceCategory,
      },
    });

    res.status(200).json({
      success: true,
      message: `Onboarding application ${application.status.toLowerCase()} successfully`,
      data: application,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/onboarding/:id/service-review
 * Protected — admin only. Reviews an individual service category within a multi-service application.
 *
 * @type {import('express').RequestHandler}
 */
export async function reviewAdminOnboardingService(req, res, next) {
  try {
    const { id } = req.params;
    const application = await reviewService(id, req.user, req.body);

    recordAdminActivity({
      action: 'DRIVER_SERVICE_REVIEWED',
      actor: req.user,
      targetType: 'DRIVER_ONBOARDING',
      targetId: id,
      details: {
        serviceCategory: req.body?.serviceCategory,
        decision: req.body?.action,
      },
    });

    res.status(200).json({
      success: true,
      message: `Service category review recorded successfully`,
      data: application,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/onboarding/:id/request-documents
 * Protected — admin only. Requests additional documents from driver (transitions to DOCUMENTS_PENDING).
 *
 * @type {import('express').RequestHandler}
 */
export async function requestAdminOnboardingDocuments(req, res, next) {
  try {
    const { id } = req.params;
    const application = await requestDocuments(id, req.user, req.body);

    recordAdminActivity({
      action: 'DRIVER_ONBOARDING_DOCUMENTS_REQUESTED',
      actor: req.user,
      targetType: 'DRIVER_ONBOARDING',
      targetId: id,
      details: { status: application.status },
    });

    res.status(200).json({
      success: true,
      message: 'Additional documents requested successfully',
      data: application,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/onboarding/:id/suspend
 * Protected — admin only. Suspends driver onboarding and linked profile with reason.
 *
 * @type {import('express').RequestHandler}
 */
export async function suspendAdminOnboarding(req, res, next) {
  try {
    const { id } = req.params;
    const application = await suspendDriverOnboarding(id, req.user, req.body);

    recordAdminActivity({
      action: 'DRIVER_ONBOARDING_SUSPENDED',
      actor: req.user,
      targetType: 'DRIVER_ONBOARDING',
      targetId: id,
      details: { status: application.status },
    });

    res.status(200).json({
      success: true,
      message: 'Driver onboarding suspended successfully',
      data: application,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/onboarding/security-gate
 * Protected — admin only. Retrieves document security perimeter status.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAdminSecurityGate(_req, res, next) {
  try {
    const data = verifyDocumentSecurityGate();
    res.status(200).json({
      success: true,
      message: 'Document security perimeter status retrieved',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/onboarding/:id/documents/:documentKey/download
 * Protected — admin only. Downloads document from vault.
 *
 * @type {import('express').RequestHandler}
 */
export async function downloadAdminOnboardingDocument(req, res, next) {
  try {
    const { id, documentKey } = req.params;
    const docResult = await downloadDocument(req.user, {
      applicationId: id,
      documentKey,
    });

    res.setHeader('Content-Type', docResult.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${docResult.filename}"`);
    res.setHeader('X-Document-Checksum', docResult.fileChecksum);
    res.setHeader('X-Document-Version', String(docResult.version));
    res.status(200).send(docResult.buffer);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/onboarding/:id/legal-hold
 * Protected — admin only. Configures or releases legal hold on application or document.
 *
 * @type {import('express').RequestHandler}
 */
export async function setAdminLegalHold(req, res, next) {
  try {
    const { id } = req.params;
    const { documentKey, legalHold, reason } = req.body;
    const application = await setLegalHold(req.user, {
      applicationId: id,
      documentKey,
      legalHold,
      reason,
    });

    res.status(200).json({
      success: true,
      message: `Legal hold ${legalHold ? 'applied' : 'released'} successfully.`,
      data: application,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/admin/onboarding/:id/documents/:documentKey
 * Protected — admin only. Purges document from vault and database.
 * Blocked if legal hold is active.
 *
 * @type {import('express').RequestHandler}
 */
export async function purgeAdminDocument(req, res, next) {
  try {
    const { id, documentKey } = req.params;
    const { force } = req.query;
    const result = await purgeDocument(req.user, {
      applicationId: id,
      documentKey,
      force: force === 'true',
    });

    res.status(200).json({
      success: true,
      message: `Document '${documentKey}' purged successfully from vault.`,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/privacy/requests
 * Protected — admin only. Lists driver privacy requests.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAdminPrivacyRequestsList(req, res, next) {
  try {
    const requests = await getAdminPrivacyRequests(req.user, req.query);
    res.status(200).json({
      success: true,
      data: requests,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/privacy/requests/:id/resolve
 * Protected — admin only. Resolves or rejects driver privacy request.
 *
 * @type {import('express').RequestHandler}
 */
export async function resolveAdminPrivacyRequest(req, res, next) {
  try {
    const { id } = req.params;
    const request = await resolveDriverPrivacyRequest(req.user, id, req.body);
    res.status(200).json({
      success: true,
      message: 'Privacy request updated successfully.',
      data: request,
    });
  } catch (error) {
    next(error);
  }
}

// ─────────────────────────────────────────────────────────────
// STAGE 1 EVIDENCE GOVERNANCE & OWNER EXECUTION CONTROLLERS
// ─────────────────────────────────────────────────────────────

/**
 * GET /api/admin/evidence
 * Protected — admin only. Retrieves paginated list of evidence records with summary counts.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAdminEvidenceList(req, res, next) {
  try {
    const { status, blockerId, isOwnerReported, flag, page, limit } = req.query;
    const data = getEvidenceRegister({ status, blockerId, isOwnerReported, flag, page, limit });
    res.status(200).json({
      success: true,
      message: 'Evidence register retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/evidence
 * Protected — admin only. Records evidence metadata and source (rejects binary uploads).
 *
 * @type {import('express').RequestHandler}
 */
export async function createAdminEvidenceRecord(req, res, next) {
  try {
    const data = recordEvidenceMetadata(req.body, req.user);
    res.status(201).json({
      success: true,
      message: `Evidence record for ${data.blockerId} recorded successfully`,
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/evidence/:id
 * Protected — admin only. Retrieves single evidence record.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAdminEvidenceDetails(req, res, next) {
  try {
    const { id } = req.params;
    const data = getEvidenceById(id);
    res.status(200).json({
      success: true,
      message: 'Evidence record details retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/evidence/:id/review
 * Protected — admin only. Reviews evidence record, recording reviewer, date, status, notes, or rejection reason.
 *
 * @type {import('express').RequestHandler}
 */
export async function reviewAdminEvidenceRecord(req, res, next) {
  try {
    const { id } = req.params;
    const data = reviewEvidenceRecord(id, req.body, req.user);
    res.status(200).json({
      success: true,
      message: `Evidence review updated to '${data.status}'`,
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/evidence/:id/flag
 * Protected — admin only. Flags evidence as EXPIRED, INCOMPLETE, CONFLICTING, or SUPERSEDED.
 *
 * @type {import('express').RequestHandler}
 */
export async function flagAdminEvidenceRecord(req, res, next) {
  try {
    const { id } = req.params;
    const data = flagEvidenceRecord(id, req.body, req.user);
    res.status(200).json({
      success: true,
      message: `Evidence record flagged as '${data.flag}'`,
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/evidence/:id/history
 * Protected — admin only. Retrieves version history and audit trail for an evidence record.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAdminEvidenceHistory(req, res, next) {
  try {
    const { id } = req.params;
    const data = getEvidenceHistory(id);
    res.status(200).json({
      success: true,
      message: 'Evidence history retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/evidence/:id/accept-ownership
 * Protected — admin only. Formally assigns and accepts named individual blocker ownership.
 *
 * @type {import('express').RequestHandler}
 */
export async function acceptAdminBlockerOwnership(req, res, next) {
  try {
    const { id } = req.params;
    const data = acceptBlockerOwnership(id, req.body, req.user);
    res.status(200).json({
      success: true,
      message: `Blocker ownership accepted by '${data.namedOwner}'`,
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/customers
 * Protected — admin only. Retrieves passenger customer directory (secrets & private docs excluded).
 *
 * @type {import('express').RequestHandler}
 */
export async function getAdminCustomers(req, res, next) {
  try {
    const { search, page, limit } = req.query;
    const data = await getCustomersDirectory({ search, page, limit });
    res.status(200).json({
      success: true,
      message: 'Customer directory retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/services
 * Protected — admin only. Retrieves all 14 services management and demo-lock overview.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAdminServices(_req, res, next) {
  try {
    const data = getAdminServicesOverview();
    res.status(200).json({
      success: true,
      message: 'Admin services overview retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/config
 * Protected — admin only. Retrieves safe platform configuration & DEMO_MODE safeguard status.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAdminConfig(_req, res, next) {
  try {
    const data = getAdminSystemConfig();
    res.status(200).json({
      success: true,
      message: 'Admin system configuration retrieved successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function getAdminParcels(req, res, next) {
  try {
    const data = await getAdminParcelsOverview({ status: req.query.status });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getAdminFreightShifting(_req, res, next) {
  try {
    const data = await getAdminFreightShiftingOverview();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getAdminTariffs(_req, res, next) {
  try {
    const data = getAdminTariffConfiguration();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getAdminTransactionReports(_req, res, next) {
  try {
    const data = getAdminTransactionReport();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getAdminCancellationsComplaints(_req, res, next) {
  try {
    const data = getAdminCancellationsAndComplaints();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function resolveAdminComplaintHandler(req, res, next) {
  try {
    const data = resolveAdminComplaintRecord(req.params.id, req.body, req.user);
    res.status(200).json({ success: true, message: 'Complaint resolved successfully', data });
  } catch (error) {
    next(error);
  }
}

export async function getAdminSupport(_req, res, next) {
  try {
    const data = await getAdminSupportAndNotifications();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function resolveAdminSupportTicketHandler(req, res, next) {
  try {
    const data = resolveAdminSupportTicketRecord(req.params.id, req.body, req.user);
    res.status(200).json({ success: true, message: 'Support ticket resolved', data });
  } catch (error) {
    next(error);
  }
}

export async function sendAdminNotification(req, res, next) {
  try {
    const data = dispatchAdminAdvisoryNotification(req.body, req.user);
    res.status(201).json({ success: true, message: 'In-app advisory logged (DEMO ONLY)', data });
  } catch (error) {
    next(error);
  }
}




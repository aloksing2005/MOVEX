/**
 * MOVEX — Driver Onboarding Service
 *
 * Implements the server-side lifecycle and administrative review workflow for
 * Stage 1 Cab (passenger_cab) and Auto (passenger_auto) driver & vehicle onboarding:
 *
 *   DRAFT → SUBMITTED → UNDER_REVIEW → APPROVED / REJECTED
 *   REJECTED → RESUBMITTED (version incremented, audit trail preserved)
 *   EXPIRED → SUSPENDED (fail-closed suspension upon document expiry)
 *
 * Enforces:
 *  - Configurable statutory document requirements per service category
 *  - Cryptographic checksum and MIME/size validation
 *  - Individual document verification by admin reviewers (no auto-verification)
 *  - Strict rejection of client-supplied boolean flags (e.g. { verified: true })
 *  - Automatic suspension when documents expire without silent restoration
 *  - PII masking pursuant to DPDP Act 2023
 *  - Non-negotiable safety invariant: DEMO_MODE matching eligibility != commercial authorization
 */

import crypto from 'node:crypto';
import mongoose from 'mongoose';
import DriverOnboarding from '../models/DriverOnboarding.js';
import DriverProfile from '../models/DriverProfile.js';
import User from '../models/User.js';
import {
  ONBOARDING_STATUS,
  DOCUMENT_VERIFICATION_STATUS,
  normalizeServiceCategory,
  getDocumentRegistryForService,
  getMandatoryDocumentKeys,
  validateDocumentMetadata,
  verifyDocumentSecurityGate,
} from '../config/driverDocumentRegistry.js';
import { recordAuditLog } from './auditService.js';
import { AppError } from '../utils/AppError.js';
import {
  saveDocumentToVault,
  retrieveDocumentFromVault,
  deleteDocumentFromVault,
} from './documentVaultService.js';
import {
  DOCUMENT_RETENTION_POLICIES,
  PRIVACY_REQUEST_TYPES,
  PRIVACY_REQUEST_STATUS,
} from '../config/driverDocumentRetention.js';
import {
  DriverPrivacyRequest,
  SecurityIncidentRecord,
} from '../models/DriverPrivacy.js';

/**
 * Normalizes vehicle registration number string (e.g. "mp 09 ab 1234" -> "MP-09-AB-1234").
 *
 * @param {string} rawNumber
 * @returns {string}
 */
export function normalizeVehicleNumber(rawNumber) {
  if (!rawNumber || typeof rawNumber !== 'string') return '';
  return rawNumber
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-');
}

/**
 * Computes SHA-256 checksum for string or buffer payload.
 *
 * @param {string|Buffer} content
 * @returns {string}
 */
export function computeSha256(content) {
  return crypto.createHash('sha256').update(content).digest('hex');
}

/**
 * Creates or retrieves an existing draft onboarding application for a driver.
 * Prevents conflicting active applications.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @param {object} payload
 * @returns {Promise<object>} Safe DriverOnboarding representation
 */
export async function createOrGetDraftApplication(driverUserId, payload = {}) {
  if (!driverUserId || !mongoose.Types.ObjectId.isValid(driverUserId)) {
    throw new AppError('Valid driver user ID is required.', 400);
  }

  const driver = await User.findById(driverUserId);
  if (!driver || driver.role !== 'driver') {
    throw new AppError('Driver account not found or unauthorized.', 403);
  }

  // Handle multi-service selection or single serviceCategory
  const rawCategories = Array.isArray(payload.serviceCategories) && payload.serviceCategories.length > 0
    ? payload.serviceCategories
    : (payload.serviceCategory ? [payload.serviceCategory] : []);

  if (rawCategories.length === 0) {
    throw new AppError('At least one valid service category is required.', 400);
  }

  const normalizedCategories = [];
  for (const rawCat of rawCategories) {
    const norm = normalizeServiceCategory(rawCat);
    if (!norm) {
      throw new AppError(
        `Invalid or unsupported service category '${rawCat}'. Must be one of the 14 supported MOVEX services.`,
        400,
      );
    }
    if (!normalizedCategories.includes(norm)) {
      normalizedCategories.push(norm);
    }
  }

  const serviceCategory = normalizedCategories[0];
  const regDef = getDocumentRegistryForService(serviceCategory);
  const vehicleCategory = payload.vehicleCategory || regDef.vehicleCategory;
  const vehicleNumber = normalizeVehicleNumber(payload.vehicleNumber);

  // Check for existing applications for this driver in any of these services
  const existingApp = await DriverOnboarding.findOne({
    driverId: driverUserId,
    $or: [
      { serviceCategory: { $in: normalizedCategories } },
      { serviceCategories: { $in: normalizedCategories } },
    ],
    status: { $in: [ONBOARDING_STATUS.DRAFT, ONBOARDING_STATUS.APPLICATION_DRAFT, ONBOARDING_STATUS.SUBMITTED, ONBOARDING_STATUS.UNDER_REVIEW, ONBOARDING_STATUS.UNDER_ADMIN_REVIEW, ONBOARDING_STATUS.APPROVED] },
  }).sort({ createdAt: -1 });

  if (existingApp) {
    // If it's a DRAFT, allow updating draft metadata and service categories
    if (existingApp.status === ONBOARDING_STATUS.DRAFT || existingApp.status === ONBOARDING_STATUS.APPLICATION_DRAFT) {
      if (vehicleNumber) existingApp.vehicleNumber = vehicleNumber;
      if (payload.vehicleModel) existingApp.vehicleModel = payload.vehicleModel.trim();
      if (payload.driverDetails) {
        existingApp.driverDetails = {
          fullName: payload.driverDetails.fullName || existingApp.driverDetails?.fullName || driver.name,
          phone: payload.driverDetails.phone || existingApp.driverDetails?.phone || driver.phone,
          email: payload.driverDetails.email || existingApp.driverDetails?.email || driver.email || '',
          city: payload.driverDetails.city || existingApp.driverDetails?.city || 'Indore, MP',
          dateOfBirth: payload.driverDetails.dateOfBirth || existingApp.driverDetails?.dateOfBirth || '',
          residentialAddress: payload.driverDetails.residentialAddress || existingApp.driverDetails?.residentialAddress || '',
          emergencyContact: payload.driverDetails.emergencyContact || existingApp.driverDetails?.emergencyContact || '',
          mobileOtpVerified: Boolean(
            payload.driverDetails.mobileOtpVerified ?? existingApp.driverDetails?.mobileOtpVerified,
          ),
          mobileOtpVerifiedAt:
            payload.driverDetails.mobileOtpVerifiedAt || existingApp.driverDetails?.mobileOtpVerifiedAt || null,
          experienceYears: Number(payload.driverDetails.experienceYears) || existingApp.driverDetails?.experienceYears || 1,
        };
      }
      if (payload.drivingQualifications) {
        existingApp.drivingQualifications = {
          ...(existingApp.drivingQualifications || {}),
          ...payload.drivingQualifications,
        };
      }
      if (payload.vehicleDetails) {
        existingApp.vehicleDetails = {
          ...(existingApp.vehicleDetails || {}),
          ...payload.vehicleDetails,
        };
      }
      // Merge service categories
      const currentCats = new Set(existingApp.serviceCategories || [existingApp.serviceCategory]);
      normalizedCategories.forEach((c) => currentCats.add(c));
      existingApp.serviceCategories = Array.from(currentCats);

      // Initialize service approvals for new categories
      if (!existingApp.serviceApprovals) {
        existingApp.serviceApprovals = new Map();
      }
      for (const cat of existingApp.serviceCategories) {
        if (!existingApp.serviceApprovals.has(cat)) {
          existingApp.serviceApprovals.set(cat, {
            status: 'PENDING',
            approvedAt: null,
            approvedBy: null,
            rejectionReason: null,
            notes: null,
          });
        }
      }

      if (payload.dpdpConsent?.accepted) {
        existingApp.dpdpConsent = {
          accepted: true,
          consentTimestamp: payload.dpdpConsent.consentTimestamp || new Date(),
          policyVersion: payload.dpdpConsent.policyVersion || 'DPDP-DRIVER-NOTICE-2026-v1',
          optionalDocumentsConsent: Boolean(payload.dpdpConsent.optionalDocumentsConsent),
          optionalDocumentsConsentTimestamp: payload.dpdpConsent.optionalDocumentsConsent
            ? (payload.dpdpConsent.optionalDocumentsConsentTimestamp || new Date())
            : null,
          undertakingSafetyAccepted: Boolean(payload.dpdpConsent.undertakingSafetyAccepted),
          undertakingNonCommercialAccepted: Boolean(payload.dpdpConsent.undertakingNonCommercialAccepted),
        };
      }

      await existingApp.save();
      return existingApp.toSafeObject({ role: 'driver' });
    }

    // Otherwise, an active application already exists
    throw new AppError(
      `An active onboarding application (${existingApp.status}) already exists for this service category.`,
      409,
      'ERR_ACTIVE_ONBOARDING_EXISTS',
    );
  }

  // Check if this vehicle is already attached to another driver
  if (vehicleNumber) {
    const vehicleInUse = await DriverOnboarding.findOne({
      vehicleNumber,
      driverId: { $ne: driverUserId },
      status: { $in: [ONBOARDING_STATUS.SUBMITTED, ONBOARDING_STATUS.UNDER_REVIEW, ONBOARDING_STATUS.UNDER_ADMIN_REVIEW, ONBOARDING_STATUS.APPROVED] },
    });
    if (vehicleInUse) {
      throw new AppError(
        `Vehicle registration number '${vehicleNumber}' is already registered with another active driver application.`,
        409,
        'ERR_VEHICLE_ALREADY_REGISTERED',
      );
    }
  }

  const initialApprovals = new Map();
  for (const cat of normalizedCategories) {
    initialApprovals.set(cat, {
      status: 'PENDING',
      approvedAt: null,
      approvedBy: null,
      rejectionReason: null,
      notes: null,
    });
  }

  const initialStatus =
    payload.initialStatus === ONBOARDING_STATUS.SUBMITTED
      ? ONBOARDING_STATUS.SUBMITTED
      : ONBOARDING_STATUS.DRAFT;
  const submittedTimestamp =
    initialStatus === ONBOARDING_STATUS.SUBMITTED ? new Date() : null;

  const newApp = await DriverOnboarding.create({
    driverId: driverUserId,
    serviceCategory,
    serviceCategories: normalizedCategories,
    serviceApprovals: initialApprovals,
    vehicleCategory,
    vehicleNumber: vehicleNumber || 'TEMP-DRAFT-001',
    vehicleModel: payload.vehicleModel ? payload.vehicleModel.trim() : '',
    driverDetails: {
      fullName: payload.driverDetails?.fullName || driver.name,
      phone: payload.driverDetails?.phone || driver.phone,
      email: payload.driverDetails?.email || driver.email || '',
      city: payload.driverDetails?.city || 'Indore, MP',
      dateOfBirth: payload.driverDetails?.dateOfBirth || '',
      residentialAddress: payload.driverDetails?.residentialAddress || '',
      emergencyContact: payload.driverDetails?.emergencyContact || '',
      mobileOtpVerified: Boolean(payload.driverDetails?.mobileOtpVerified),
      mobileOtpVerifiedAt: payload.driverDetails?.mobileOtpVerifiedAt || null,
      experienceYears: Number(payload.driverDetails?.experienceYears) || 1,
    },
    drivingQualifications: payload.drivingQualifications || undefined,
    vehicleDetails: payload.vehicleDetails || undefined,
    status: initialStatus,
    submissionVersion: 1,
    submittedAt: submittedTimestamp,
    isDemoOnly: true,
    dpdpConsent: payload.dpdpConsent
      ? {
          accepted: Boolean(payload.dpdpConsent.accepted),
          consentTimestamp: payload.dpdpConsent.consentTimestamp || new Date(),
          policyVersion: payload.dpdpConsent.policyVersion || 'DPDP-DRIVER-NOTICE-2026-v1',
          optionalDocumentsConsent: Boolean(payload.dpdpConsent.optionalDocumentsConsent),
          optionalDocumentsConsentTimestamp: payload.dpdpConsent.optionalDocumentsConsent
            ? (payload.dpdpConsent.optionalDocumentsConsentTimestamp || new Date())
            : null,
          undertakingSafetyAccepted: Boolean(payload.dpdpConsent.undertakingSafetyAccepted),
          undertakingNonCommercialAccepted: Boolean(payload.dpdpConsent.undertakingNonCommercialAccepted),
        }
      : { accepted: false, consentTimestamp: null, policyVersion: null, undertakingSafetyAccepted: false },
    documents: new Map(),
    reviewHistory: [
      {
        version: 1,
        action: initialStatus === ONBOARDING_STATUS.SUBMITTED ? 'APPLICATION_SUBMITTED' : 'DRAFT_CREATED',
        actor: { id: driverUserId.toString(), role: 'driver', email: driver.email },
        notes:
          initialStatus === ONBOARDING_STATUS.SUBMITTED
            ? `Onboarding application submitted for ${normalizedCategories.join(', ')}`
            : `Draft onboarding initialized for ${normalizedCategories.join(', ')}`,
        timestamp: new Date(),
      },
    ],
  });

  return newApp.toSafeObject({ role: 'driver' });
}

/**
 * Uploads or updates document metadata for a driver onboarding application.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @param {object} payload
 * @returns {Promise<object>} Safe DriverOnboarding representation
 */
export async function uploadDocument(driverUserId, payload = {}) {
  const {
    applicationId,
    serviceCategory: rawServiceCategory,
    documentKey,
    documentNumber,
    issuingAuthority,
    issueDate,
    expiryDate,
    fileReference,
    fileChecksum,
    fileMimeType,
    fileSizeBytes,
    fileContentBase64,
  } = payload;

  // Document security perimeter gate check
  const securityGate = verifyDocumentSecurityGate();
  if (!securityGate.allowSyntheticUploads && !securityGate.allowRealUploads) {
    throw new AppError(
      'Document security gate failed: real document uploads are disabled until secure storage, encryption, and audit controls are verified.',
      403,
      'ERR_DOCUMENT_SECURITY_GATE_FAILED',
    );
  }

  const query = applicationId
    ? { _id: applicationId, driverId: driverUserId }
    : {
        driverId: driverUserId,
        status: {
          $in: [
            ONBOARDING_STATUS.DRAFT,
            ONBOARDING_STATUS.APPLICATION_DRAFT,
            ONBOARDING_STATUS.SUBMITTED,
            ONBOARDING_STATUS.DOCUMENTS_PENDING,
            ONBOARDING_STATUS.DOCUMENTS_REQUIRED,
            ONBOARDING_STATUS.REJECTED,
            ONBOARDING_STATUS.SUSPENDED,
          ],
        },
      };

  const application = await DriverOnboarding.findOne(query).sort({ createdAt: -1 });
  if (!application) {
    throw new AppError('No editable onboarding application found for this driver.', 404);
  }

  const servicesToCheck = Array.isArray(application.serviceCategories) && application.serviceCategories.length > 0
    ? application.serviceCategories
    : [application.serviceCategory];

  let docDef = null;
  let matchedService = application.serviceCategory;
  for (const svc of servicesToCheck) {
    try {
      const reg = getDocumentRegistryForService(svc);
      if (reg.documents[documentKey]) {
        docDef = reg.documents[documentKey];
        matchedService = svc;
        break;
      }
    } catch {}
  }

  if (!docDef) {
    throw new AppError(
      `Invalid document key '${documentKey}' for service categories '${servicesToCheck.join(', ')}'.`,
      400,
    );
  }

  // Enforce explicit consent before processing optional documents (DPDP Act 2023)
  if (
    !docDef.mandatory &&
    !application.dpdpConsent?.optionalDocumentsConsent &&
    payload.optionalDocumentConsent !== true
  ) {
    throw new AppError(
      `Explicit DPDP optional-document processing consent is required before uploading optional document '${documentKey}'.`,
      400,
      'ERR_OPTIONAL_CONSENT_REQUIRED',
    );
  }

  // Validate metadata constraints
  const valResult = validateDocumentMetadata(matchedService, documentKey, {
    documentNumber,
    expiryDate,
    fileMimeType,
    fileSizeBytes,
  });

  if (!valResult.valid) {
    throw new AppError(`Document validation failed: ${valResult.errors.join(' ')}`, 400);
  }

  const docsMap = application.documents instanceof Map
    ? application.documents
    : new Map(Object.entries(application.documents || {}));

  // Check if replacing an existing document
  const existingDoc = docsMap.get(documentKey);
  const nextDocVersion = existingDoc
    ? (existingDoc.version || existingDoc.submissionVersion || 1) + 1
    : 1;

  const history = existingDoc && Array.isArray(existingDoc.history)
    ? [...existingDoc.history]
    : [];

  if (existingDoc) {
    history.push({
      version: existingDoc.version || existingDoc.submissionVersion || 1,
      documentNumber: existingDoc.documentNumber,
      vaultKey: existingDoc.vaultKey,
      fileReference: existingDoc.fileReference,
      fileChecksum: existingDoc.fileChecksum,
      fileMimeType: existingDoc.fileMimeType,
      fileSizeBytes: existingDoc.fileSizeBytes,
      uploadedAt: existingDoc.uploadedAt || application.updatedAt || new Date(),
      supersededAt: new Date(),
      supersededBy: driverUserId.toString(),
    });
  }

  // Document retention calculation
  const retentionPolicy = DOCUMENT_RETENTION_POLICIES[docDef.category];
  const retentionYears = retentionPolicy?.retentionYears || 3;
  const retentionExpiresAt = new Date(Date.now() + retentionYears * 365.25 * 24 * 60 * 60 * 1000);

  // Vault storage execution
  let bufferToStore = null;
  if (Buffer.isBuffer(payload.fileBuffer)) {
    bufferToStore = payload.fileBuffer;
  } else if (fileContentBase64) {
    bufferToStore = Buffer.from(fileContentBase64, 'base64');
  } else {
    // Generate valid minimal PDF representation if metadata-only payload was provided
    bufferToStore = Buffer.from(`%PDF-1.4\n%MOVEX-METADATA-DOC-${documentKey}\n${documentNumber}\n%%EOF`);
  }

  const vaultStorage = await saveDocumentToVault(bufferToStore, {
    claimedMimeType: fileMimeType || 'application/pdf',
    originalFilename: fileReference || `${documentKey}.pdf`,
    scannerOptions: payload.scannerOptions,
  });

  const finalChecksum = payload.fileChecksum || vaultStorage.fileChecksum;
  const finalMimeType = vaultStorage.fileMimeType || fileMimeType || 'application/pdf';
  const finalSizeBytes = vaultStorage.fileSizeBytes || fileSizeBytes || bufferToStore.length;

  // Store new/updated document item
  docsMap.set(documentKey, {
    key: documentKey,
    label: docDef.label,
    documentNumber: documentNumber.trim(),
    issuingAuthority: issuingAuthority ? issuingAuthority.trim() : docDef.issuingAuthority,
    issueDate: issueDate ? new Date(issueDate) : null,
    expiryDate: expiryDate ? new Date(expiryDate) : null,
    fileReference: fileReference ? fileReference.trim() : `uploads/docs/${application._id}/${documentKey}.pdf`,
    fileChecksum: finalChecksum,
    fileMimeType: finalMimeType,
    fileSizeBytes: finalSizeBytes,
    vaultKey: vaultStorage.vaultKey,
    version: nextDocVersion,
    submissionVersion: application.submissionVersion,
    verificationStatus: DOCUMENT_VERIFICATION_STATUS.PENDING_REVIEW,
    reviewerNotes: null,
    rejectionReason: null,
    verifiedBy: null,
    verifiedAt: null,
    legalHold: false,
    legalHoldReason: null,
    retentionCategory: docDef.category,
    retentionYears,
    retentionExpiresAt,
    history,
  });

  application.documents = docsMap;
  application.reviewHistory.push({
    version: application.submissionVersion,
    action: existingDoc ? 'DOCUMENT_REPLACED' : 'DOCUMENT_UPLOADED',
    actor: { id: driverUserId.toString(), role: 'driver' },
    documentKey,
    notes: `Document '${docDef.label}' (v${nextDocVersion}) uploaded to secure vault for review`,
    timestamp: new Date(),
  });

  await application.save();
  return application.toSafeObject({ role: 'driver' });
}

/**
 * Submits a draft application for formal admin review.
 * Verifies that all mandatory documents are present before transitioning to SUBMITTED.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @param {object} [options={}]
 * @returns {Promise<object>} Safe DriverOnboarding representation
 */
export async function submitApplication(driverUserId, options = {}) {
  const query = options.applicationId
    ? { _id: options.applicationId, driverId: driverUserId }
    : { driverId: driverUserId, status: { $in: [ONBOARDING_STATUS.DRAFT, ONBOARDING_STATUS.APPLICATION_DRAFT, ONBOARDING_STATUS.DOCUMENTS_PENDING] } };

  const application = await DriverOnboarding.findOne(query).sort({ createdAt: -1 });
  if (!application) {
    throw new AppError('No draft or pending application available for submission.', 404);
  }

  if (![ONBOARDING_STATUS.DRAFT, ONBOARDING_STATUS.APPLICATION_DRAFT, ONBOARDING_STATUS.DOCUMENTS_PENDING].includes(application.status)) {
    throw new AppError(
      `Application is in '${application.status}' state and cannot be submitted.`,
      400,
    );
  }

  // Check mandatory documents across all selected service categories
  const servicesToCheck = Array.isArray(application.serviceCategories) && application.serviceCategories.length > 0
    ? application.serviceCategories
    : [application.serviceCategory];

  const mandatoryKeysSet = new Set();
  for (const svc of servicesToCheck) {
    try {
      getMandatoryDocumentKeys(svc).forEach((k) => mandatoryKeysSet.add(k));
    } catch {}
  }
  const mandatoryKeys = Array.from(mandatoryKeysSet);
  const docsMap = application.documents instanceof Map
    ? application.documents
    : new Map(Object.entries(application.documents || {}));

  const missing = [];
  for (const key of mandatoryKeys) {
    const doc = docsMap.get(key);
    if (!doc || !doc.documentNumber || !doc.fileReference) {
      missing.push(key);
    }
  }

  if (missing.length > 0) {
    throw new AppError(
      `Cannot submit application. Missing mandatory documents: ${missing.join(', ')}.`,
      400,
      'ERR_MANDATORY_DOCUMENTS_MISSING',
    );
  }

  // Validate vehicle registration format
  if (!application.vehicleNumber || application.vehicleNumber.startsWith('TEMP-DRAFT')) {
    throw new AppError('A valid vehicle registration number is required before submission.', 400);
  }

  application.status = ONBOARDING_STATUS.SUBMITTED;
  application.submittedAt = new Date();
  application.reviewHistory.push({
    version: application.submissionVersion,
    action: 'APPLICATION_SUBMITTED',
    actor: { id: driverUserId.toString(), role: 'driver' },
    notes: `Application v${application.submissionVersion} submitted with ${docsMap.size} documents`,
    timestamp: new Date(),
  });

  await application.save();

  recordAuditLog({
    action: 'DRIVER_ONBOARDING_SUBMITTED',
    actor: driverUserId.toString(),
    details: `Driver submitted onboarding application ${application._id} for ${application.serviceCategory}`,
    category: 'DRIVER_ONBOARDING',
  });

  return application.toSafeObject({ role: 'driver' });
}

/**
 * Assigns an administrative reviewer to an application.
 *
 * @param {string} applicationId
 * @param {object} reviewerAdminUser
 * @returns {Promise<object>} Safe DriverOnboarding representation
 */
export async function assignReviewer(applicationId, reviewerAdminUser) {
  if (!reviewerAdminUser || reviewerAdminUser.role !== 'admin') {
    throw new AppError('Only administrators may assign or review onboarding applications.', 403);
  }

  const application = await DriverOnboarding.findById(applicationId);
  if (!application) {
    throw new AppError('Onboarding application not found.', 404);
  }

  if (![ONBOARDING_STATUS.PENDING, ONBOARDING_STATUS.SUBMITTED, ONBOARDING_STATUS.UNDER_REVIEW, ONBOARDING_STATUS.UNDER_ADMIN_REVIEW].includes(application.status)) {
    throw new AppError(
      `Cannot assign reviewer to application in '${application.status}' state.`,
      400,
    );
  }

  application.assignedReviewer = {
    reviewerId: reviewerAdminUser.id || reviewerAdminUser._id.toString(),
    name: reviewerAdminUser.name || 'Admin Reviewer',
    email: reviewerAdminUser.email || '',
    assignedAt: new Date(),
  };

  application.status = ONBOARDING_STATUS.UNDER_REVIEW;
  application.reviewHistory.push({
    version: application.submissionVersion,
    action: 'REVIEWER_ASSIGNED',
    actor: { id: reviewerAdminUser.id, role: 'admin', email: reviewerAdminUser.email },
    notes: `Assigned reviewer: ${reviewerAdminUser.name || reviewerAdminUser.email}`,
    timestamp: new Date(),
  });

  await application.save();
  return application.toSafeObject({ role: 'admin' });
}

/**
 * Reviews a single document within an application.
 *
 * Rejects client-supplied booleans (e.g. { verified: true }).
 * Requires explicit action: 'VERIFY' or 'REJECT'.
 *
 * @param {string} applicationId
 * @param {object} reviewerAdminUser
 * @param {object} reviewData
 * @returns {Promise<object>} Safe DriverOnboarding representation
 */
export async function reviewDocument(applicationId, reviewerAdminUser, reviewData = {}) {
  if (!reviewerAdminUser || reviewerAdminUser.role !== 'admin') {
    throw new AppError('Only administrators may verify documents.', 403);
  }

  // Security: Reject client-supplied booleans
  if (reviewData.verified !== undefined || reviewData.approved !== undefined) {
    throw new AppError(
      "Client boolean flags ('verified', 'approved') are strictly rejected. Supply explicit 'action' ('VERIFY' | 'REJECT').",
      400,
      'ERR_FORBIDDEN_BOOLEAN_FLAG',
    );
  }

  const { documentKey, action, notes, rejectionReason } = reviewData;
  if (!documentKey || typeof documentKey !== 'string') {
    throw new AppError('Valid documentKey is required.', 400);
  }

  const normalizedAction = String(action || '').trim().toUpperCase();
  if (!['VERIFY', 'REJECT'].includes(normalizedAction)) {
    throw new AppError("Action must be either 'VERIFY' or 'REJECT'.", 400);
  }

  if (normalizedAction === 'REJECT') {
    if (!rejectionReason || typeof rejectionReason !== 'string' || rejectionReason.trim().length < 5) {
      throw new AppError(
        'A mandatory rejectionReason of at least 5 characters is required when rejecting a document.',
        400,
        'ERR_REJECTION_REASON_REQUIRED',
      );
    }
  }

  const application = await DriverOnboarding.findById(applicationId);
  if (!application) {
    throw new AppError('Onboarding application not found.', 404);
  }

  const docsMap = application.documents instanceof Map
    ? application.documents
    : new Map(Object.entries(application.documents || {}));

  const doc = docsMap.get(documentKey);
  if (!doc) {
    throw new AppError(`Document '${documentKey}' has not been uploaded for this application.`, 404);
  }

  const isVerified = normalizedAction === 'VERIFY';
  doc.verificationStatus = isVerified
    ? DOCUMENT_VERIFICATION_STATUS.VERIFIED
    : DOCUMENT_VERIFICATION_STATUS.REJECTED;
  doc.verifiedBy = reviewerAdminUser.id || reviewerAdminUser._id.toString();
  doc.verifiedAt = new Date();
  doc.reviewerNotes = notes ? notes.trim() : null;
  doc.rejectionReason = isVerified ? null : rejectionReason.trim();

  docsMap.set(documentKey, doc);
  application.documents = docsMap;

  // Move application to UNDER_REVIEW if currently SUBMITTED
  if (application.status === ONBOARDING_STATUS.SUBMITTED) {
    application.status = ONBOARDING_STATUS.UNDER_REVIEW;
  }

  const checksumSummary = (doc.fileChecksum || '').slice(0, 12);
  const versionReviewed = doc.version || doc.submissionVersion || 1;

  application.reviewHistory.push({
    version: application.submissionVersion,
    action: isVerified ? 'DOCUMENT_VERIFIED' : 'DOCUMENT_REJECTED',
    actor: { id: reviewerAdminUser.id, role: 'admin', email: reviewerAdminUser.email },
    documentKey,
    notes: isVerified
      ? (notes ? `${notes} [v${versionReviewed}, sha256:${checksumSummary}...]` : `Document v${versionReviewed} verified [sha256:${checksumSummary}...]`)
      : `Document v${versionReviewed} rejected: ${rejectionReason.trim()} [sha256:${checksumSummary}...]`,
    timestamp: new Date(),
  });

  await application.save();

  recordAuditLog({
    action: isVerified ? 'DOCUMENT_VERIFIED' : 'DOCUMENT_REJECTED',
    actor: reviewerAdminUser.id || 'ADMIN',
    details: `Admin ${reviewerAdminUser.email} reviewed doc '${documentKey}' (v${versionReviewed}) on application ${applicationId}: ${normalizedAction}`,
    category: 'DRIVER_ONBOARDING',
  });

  return application.toSafeObject({ role: 'admin' });
}

/**
 * Reviews the overall driver onboarding application.
 *
 * Rejects client-supplied booleans (e.g. { approved: true }).
 * Requires explicit action: 'APPROVE' or 'REJECT'.
 * Approval requires that ALL mandatory documents are in VERIFIED status and not expired.
 *
 * @param {string} applicationId
 * @param {object} reviewerAdminUser
 * @param {object} reviewData
 * @returns {Promise<object>} Safe DriverOnboarding representation
 */
export async function reviewApplication(applicationId, reviewerAdminUser, reviewData = {}) {
  if (!reviewerAdminUser || reviewerAdminUser.role !== 'admin') {
    throw new AppError('Only administrators may approve or reject onboarding applications.', 403);
  }

  // Security: Reject client-supplied booleans
  if (reviewData.approved !== undefined || reviewData.verified !== undefined) {
    throw new AppError(
      "Client boolean flags ('approved', 'verified') are strictly rejected. Supply explicit 'action' ('APPROVE' | 'REJECT').",
      400,
      'ERR_FORBIDDEN_BOOLEAN_FLAG',
    );
  }

  const { action, notes, rejectionReason } = reviewData;
  const normalizedAction = String(action || '').trim().toUpperCase();
  if (!['APPROVE', 'REJECT'].includes(normalizedAction)) {
    throw new AppError("Action must be either 'APPROVE' or 'REJECT'.", 400);
  }

  const application = await DriverOnboarding.findById(applicationId);
  if (!application) {
    throw new AppError('Onboarding application not found.', 404);
  }

  if (normalizedAction === 'APPROVE') {
    // Validate document compliance: all mandatory documents must be verified and not expired
    const compliance = application.evaluateDocumentCompliance();
    if (!compliance.complete) {
      const issues = [];
      if (compliance.missing.length > 0) issues.push(`Missing: ${compliance.missing.join(', ')}`);
      if (compliance.unverified.length > 0) issues.push(`Unverified: ${compliance.unverified.join(', ')}`);
      if (compliance.expired.length > 0) issues.push(`Expired: ${compliance.expired.join(', ')}`);

      throw new AppError(
        `Cannot approve application with incomplete document verification. ${issues.join(' | ')}.`,
        400,
        'ERR_DOCUMENTS_INCOMPLETE',
      );
    }

    application.status = ONBOARDING_STATUS.APPROVED;
    application.approvedAt = new Date();
    application.approvedBy = reviewerAdminUser.id || reviewerAdminUser._id.toString();
    application.rejectionReason = null;

    application.reviewHistory.push({
      version: application.submissionVersion,
      action: 'APPLICATION_APPROVED',
      actor: { id: reviewerAdminUser.id, role: 'admin', email: reviewerAdminUser.email },
      notes: notes ? notes.trim() : 'Application approved following statutory document verification',
      timestamp: new Date(),
    });

    await application.save();

    // Synchronize approval to linked DriverProfile
    await DriverProfile.findOneAndUpdate(
      { user: application.driverId },
      {
        $set: {
          verificationStatus: 'APPROVED',
          vehicleCategory: application.vehicleCategory,
          vehicleNumber: application.vehicleNumber,
          verificationReason: `Statutory onboarding verified by admin ${reviewerAdminUser.email}`,
        },
      },
      { new: true, upsert: true },
    );

    recordAuditLog({
      action: 'DRIVER_ONBOARDING_APPROVED',
      actor: reviewerAdminUser.id,
      details: `Application ${applicationId} for driver ${application.driverId} APPROVED for service ${application.serviceCategory}`,
      category: 'DRIVER_ONBOARDING',
    });

    return application.toSafeObject({ role: 'admin' });
  }

  // Handle REJECT
  if (!rejectionReason || typeof rejectionReason !== 'string' || rejectionReason.trim().length < 5) {
    throw new AppError(
      'A mandatory rejectionReason of at least 5 characters is required when rejecting an application.',
      400,
      'ERR_REJECTION_REASON_REQUIRED',
    );
  }

  application.status = ONBOARDING_STATUS.REJECTED;
  application.rejectionReason = rejectionReason.trim();

  application.reviewHistory.push({
    version: application.submissionVersion,
    action: 'APPLICATION_REJECTED',
    actor: { id: reviewerAdminUser.id, role: 'admin', email: reviewerAdminUser.email },
    notes: rejectionReason.trim(),
    timestamp: new Date(),
  });

  await application.save();

  // Sync rejection to DriverProfile
  await DriverProfile.findOneAndUpdate(
    { user: application.driverId },
    {
      $set: {
        verificationStatus: 'REJECTED',
        verificationReason: rejectionReason.trim(),
      },
    },
  );

  recordAuditLog({
    action: 'DRIVER_ONBOARDING_REJECTED',
    actor: reviewerAdminUser.id,
    details: `Application ${applicationId} REJECTED: ${rejectionReason.trim()}`,
    category: 'DRIVER_ONBOARDING',
  });

  return application.toSafeObject({ role: 'admin' });
}

/**
 * Reviews a specific service category within an onboarding application.
 * Allows multi-service drivers to be approved or rejected on a per-service basis.
 *
 * @param {string} applicationId
 * @param {object} reviewerAdminUser
 * @param {object} reviewData - { serviceCategory, action: 'APPROVE'|'REJECT', reason, notes }
 * @returns {Promise<object>}
 */
export async function reviewService(applicationId, reviewerAdminUser, reviewData = {}) {
  if (!reviewerAdminUser || reviewerAdminUser.role !== 'admin') {
    throw new AppError('Only administrators may review service categories.', 403);
  }

  if (reviewData.approved !== undefined || reviewData.verified !== undefined) {
    throw new AppError(
      "Client boolean flags are strictly rejected. Supply explicit 'action' ('APPROVE' | 'REJECT').",
      400,
      'ERR_FORBIDDEN_BOOLEAN_FLAG',
    );
  }

  const { serviceCategory: rawServiceCategory, action, reason, notes } = reviewData;
  const normalizedAction = String(action || '').trim().toUpperCase();
  if (!['APPROVE', 'REJECT'].includes(normalizedAction)) {
    throw new AppError("Action must be either 'APPROVE' or 'REJECT'.", 400);
  }

  const serviceCategory = normalizeServiceCategory(rawServiceCategory);
  if (!serviceCategory) {
    throw new AppError(`Invalid serviceCategory '${rawServiceCategory}'.`, 400);
  }

  const application = await DriverOnboarding.findById(applicationId);
  if (!application) {
    throw new AppError('Onboarding application not found.', 404);
  }

  if (normalizedAction === 'REJECT') {
    if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
      throw new AppError(
        'A mandatory reason of at least 5 characters is required when rejecting a service category.',
        400,
        'ERR_REJECTION_REASON_REQUIRED',
      );
    }
  }

  if (normalizedAction === 'APPROVE') {
    // Validate document compliance for this specific service
    const compliance = application.evaluateDocumentCompliance(new Date(), serviceCategory);
    if (!compliance.complete) {
      const issues = [];
      if (compliance.missing.length > 0) issues.push(`Missing: ${compliance.missing.join(', ')}`);
      if (compliance.unverified.length > 0) issues.push(`Unverified: ${compliance.unverified.join(', ')}`);
      if (compliance.expired.length > 0) issues.push(`Expired: ${compliance.expired.join(', ')}`);

      throw new AppError(
        `Cannot approve service '${serviceCategory}' with incomplete documents. ${issues.join(' | ')}.`,
        400,
        'ERR_DOCUMENTS_INCOMPLETE',
      );
    }
  }

  if (!application.serviceApprovals) {
    application.serviceApprovals = new Map();
  }

  application.serviceApprovals.set(serviceCategory, {
    serviceCategory,
    status: normalizedAction === 'APPROVE' ? 'APPROVED' : 'REJECTED',
    approvedAt: normalizedAction === 'APPROVE' ? new Date() : null,
    approvedBy: normalizedAction === 'APPROVE' ? (reviewerAdminUser.id || reviewerAdminUser._id.toString()) : null,
    rejectionReason: normalizedAction === 'REJECT' ? reason.trim() : null,
    notes: notes ? notes.trim() : null,
  });

  application.reviewHistory.push({
    version: application.submissionVersion,
    action: normalizedAction === 'APPROVE' ? 'SERVICE_APPROVED' : 'SERVICE_REJECTED',
    actor: { id: reviewerAdminUser.id, role: 'admin', email: reviewerAdminUser.email },
    notes: `Service '${serviceCategory}' ${normalizedAction === 'APPROVE' ? 'approved' : 'rejected: ' + reason.trim()}`,
    timestamp: new Date(),
  });

  await application.save();

  recordAuditLog({
    action: normalizedAction === 'APPROVE' ? 'DRIVER_SERVICE_APPROVED' : 'DRIVER_SERVICE_REJECTED',
    actor: reviewerAdminUser.id,
    details: `Admin ${reviewerAdminUser.email} ${normalizedAction} service '${serviceCategory}' on application ${applicationId}`,
    category: 'DRIVER_ONBOARDING',
  });

  return application.toSafeObject({ role: 'admin' });
}

/**
 * Transitions an application to DOCUMENTS_PENDING when admin requests additional documents.
 *
 * @param {string} applicationId
 * @param {object} reviewerAdminUser
 * @param {object} requestData - { requestedDocuments: string[], reason: string, notes: string }
 * @returns {Promise<object>}
 */
export async function requestDocuments(applicationId, reviewerAdminUser, requestData = {}) {
  if (!reviewerAdminUser || reviewerAdminUser.role !== 'admin') {
    throw new AppError('Only administrators may request documents.', 403);
  }

  const { requestedDocuments, reason, notes } = requestData;
  if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
    throw new AppError(
      'A mandatory reason of at least 5 characters is required when requesting documents.',
      400,
      'ERR_REASON_REQUIRED',
    );
  }

  const application = await DriverOnboarding.findById(applicationId);
  if (!application) {
    throw new AppError('Onboarding application not found.', 404);
  }

  application.status =
    requestData.targetStatus === ONBOARDING_STATUS.DOCUMENTS_REQUIRED
      ? ONBOARDING_STATUS.DOCUMENTS_REQUIRED
      : ONBOARDING_STATUS.DOCUMENTS_PENDING;

  const docList = Array.isArray(requestedDocuments) && requestedDocuments.length > 0
    ? requestedDocuments.join(', ')
    : 'Additional documents required';

  application.reviewHistory.push({
    version: application.submissionVersion,
    action: 'DOCUMENTS_REQUESTED',
    actor: { id: reviewerAdminUser.id, role: 'admin', email: reviewerAdminUser.email },
    notes: `${reason.trim()} (Requested: ${docList})`,
    timestamp: new Date(),
  });

  await application.save();

  recordAuditLog({
    action: 'DRIVER_ONBOARDING_DOCUMENTS_REQUESTED',
    actor: reviewerAdminUser.id,
    details: `Admin requested documents for application ${applicationId}: ${reason.trim()}`,
    category: 'DRIVER_ONBOARDING',
  });

  return application.toSafeObject({ role: 'admin' });
}

/**
 * Suspends an active driver onboarding application and linked driver profile.
 *
 * @param {string} applicationId
 * @param {object} reviewerAdminUser
 * @param {object} suspendData - { reason: string }
 * @returns {Promise<object>}
 */
export async function suspendDriverOnboarding(applicationId, reviewerAdminUser, suspendData = {}) {
  if (!reviewerAdminUser || reviewerAdminUser.role !== 'admin') {
    throw new AppError('Only administrators may suspend driver onboarding.', 403);
  }

  const { reason } = suspendData;
  if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
    throw new AppError(
      'A mandatory suspension reason of at least 5 characters is required.',
      400,
      'ERR_SUSPENSION_REASON_REQUIRED',
    );
  }

  const application = await DriverOnboarding.findById(applicationId);
  if (!application) {
    throw new AppError('Onboarding application not found.', 404);
  }

  application.status = ONBOARDING_STATUS.SUSPENDED;
  application.suspendedAt = new Date();
  application.suspensionReason = reason.trim();

  application.reviewHistory.push({
    version: application.submissionVersion,
    action: 'APPLICATION_SUSPENDED',
    actor: { id: reviewerAdminUser.id, role: 'admin', email: reviewerAdminUser.email },
    notes: `Application suspended: ${reason.trim()}`,
    timestamp: new Date(),
  });

  await application.save();

  // Sync suspension to linked DriverProfile
  await DriverProfile.findOneAndUpdate(
    { user: application.driverId },
    {
      $set: {
        verificationStatus: 'SUSPENDED',
        verificationReason: reason.trim(),
      },
    },
  );

  recordAuditLog({
    action: 'DRIVER_ONBOARDING_SUSPENDED',
    actor: reviewerAdminUser.id,
    details: `Application ${applicationId} suspended: ${reason.trim()}`,
    category: 'DRIVER_ONBOARDING',
  });

  return application.toSafeObject({ role: 'admin' });
}

/**
 * Resubmits a previously rejected onboarding application.
 * Increments submissionVersion and preserves complete review history.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @param {object} payload
 * @returns {Promise<object>} Safe DriverOnboarding representation
 */
export async function resubmitApplication(driverUserId, payload = {}) {
  const query = payload.applicationId
    ? { _id: payload.applicationId, driverId: driverUserId }
    : { driverId: driverUserId, status: ONBOARDING_STATUS.REJECTED };

  const application = await DriverOnboarding.findOne(query).sort({ createdAt: -1 });
  if (!application) {
    throw new AppError('No rejected application found for resubmission.', 404);
  }

  if (application.status !== ONBOARDING_STATUS.REJECTED) {
    throw new AppError(
      `Application is in '${application.status}' state and cannot be resubmitted.`,
      400,
    );
  }

  // Increment version
  const newVersion = (application.submissionVersion || 1) + 1;
  application.submissionVersion = newVersion;
  application.status = ONBOARDING_STATUS.SUBMITTED;
  application.submittedAt = new Date();
  application.rejectionReason = null;

  application.reviewHistory.push({
    version: newVersion,
    action: 'APPLICATION_RESUBMITTED',
    actor: { id: driverUserId.toString(), role: 'driver' },
    notes: payload.notes ? payload.notes.trim() : `Resubmitted for review (v${newVersion})`,
    timestamp: new Date(),
  });

  await application.save();

  recordAuditLog({
    action: 'DRIVER_ONBOARDING_RESUBMITTED',
    actor: driverUserId.toString(),
    details: `Driver resubmitted application ${application._id} (version ${newVersion})`,
    category: 'DRIVER_ONBOARDING',
  });

  return application.toSafeObject({ role: 'driver' });
}

/**
 * Renews an expiring or expired document.
 * Updating a document does NOT auto-reinstate APPROVED status if the application was suspended.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @param {object} payload
 * @returns {Promise<object>} Safe DriverOnboarding representation
 */
export async function renewDocument(driverUserId, payload = {}) {
  return uploadDocument(driverUserId, payload);
}

/**
 * Retrieves paginated driver onboarding applications for the admin console.
 *
 * @param {object} [filter={}]
 * @returns {Promise<object>} { applications, total, page, limit }
 */
export async function getAdminApplications(filter = {}) {
  const page = Math.max(1, Number(filter.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(filter.limit) || 20));
  const skip = (page - 1) * limit;

  const mongoQuery = {};

  if (filter.status) {
    const rawStatus = filter.status.trim().toUpperCase();
    if (rawStatus === 'PENDING' || rawStatus === 'SUBMITTED') {
      mongoQuery.status = { $in: [ONBOARDING_STATUS.PENDING, ONBOARDING_STATUS.SUBMITTED] };
    } else if (rawStatus === 'UNDER_REVIEW' || rawStatus === 'UNDER_ADMIN_REVIEW') {
      mongoQuery.status = { $in: [ONBOARDING_STATUS.UNDER_REVIEW, ONBOARDING_STATUS.UNDER_ADMIN_REVIEW] };
    } else {
      mongoQuery.status = rawStatus;
    }
  }

  if (filter.vehicleNumber) {
    mongoQuery.vehicleNumber = new RegExp(filter.vehicleNumber.trim(), 'i');
  }

  const andClauses = [];

  if (filter.serviceCategory) {
    const norm = normalizeServiceCategory(filter.serviceCategory) || filter.serviceCategory;
    andClauses.push({
      $or: [
        { serviceCategory: norm },
        { serviceCategories: norm },
      ],
    });
  }

  if (filter.search) {
    const s = filter.search.trim();
    andClauses.push({
      $or: [
        { 'driverDetails.fullName': new RegExp(s, 'i') },
        { 'driverDetails.phone': new RegExp(s, 'i') },
        { vehicleNumber: new RegExp(s, 'i') },
      ],
    });
  }

  if (andClauses.length > 0) {
    mongoQuery.$and = andClauses;
  }

  const [applications, total] = await Promise.all([
    DriverOnboarding.find(mongoQuery)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    DriverOnboarding.countDocuments(mongoQuery),
  ]);

  return {
    applications: applications.map((app) => app.toSafeObject({ role: 'admin' })),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/**
 * Retrieves expiring documents across approved applications.
 *
 * @param {object} [options={}]
 * @param {number} [options.daysThreshold=30]
 * @param {string} [options.serviceCategory]
 * @returns {Promise<Array<object>>} List of expiring document records
 */
export async function getExpiringDocuments(options = {}) {
  const daysThreshold = Math.max(1, Number(options.daysThreshold) || 30);
  const now = new Date();
  const thresholdDate = new Date(now.getTime() + daysThreshold * 24 * 60 * 60 * 1000);

  const query = { status: ONBOARDING_STATUS.APPROVED };
  if (options.serviceCategory) {
    query.serviceCategory = normalizeServiceCategory(options.serviceCategory);
  }

  const applications = await DriverOnboarding.find(query);
  const expiring = [];

  for (const app of applications) {
    const docsMap = app.documents instanceof Map
      ? app.documents
      : new Map(Object.entries(app.documents || {}));

    for (const [key, doc] of docsMap.entries()) {
      if (doc.expiryDate) {
        const exp = new Date(doc.expiryDate);
        if (exp > now && exp <= thresholdDate) {
          expiring.push({
            applicationId: app._id.toString(),
            driverId: app.driverId.toString(),
            driverName: app.driverDetails?.fullName || 'Driver',
            driverPhone: app.driverDetails?.phone || '',
            serviceCategory: app.serviceCategory,
            vehicleNumber: app.vehicleNumber,
            documentKey: key,
            documentLabel: doc.label,
            documentNumber: doc.documentNumber,
            expiryDate: doc.expiryDate,
            daysRemaining: Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)),
          });
        }
      }
    }
  }

  return expiring.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

/**
 * Sweeps all APPROVED applications and suspends drivers whose mandatory documents have expired.
 * Fail-closed automatic protection.
 *
 * @param {Date} [now=new Date()]
 * @returns {Promise<object>} Summary of suspended drivers
 */
export async function checkAndSuspendExpiredDrivers(now = new Date()) {
  const checkDate = now instanceof Date ? now : new Date(now);
  const approvedApps = await DriverOnboarding.find({ status: ONBOARDING_STATUS.APPROVED });

  const suspendedList = [];

  for (const app of approvedApps) {
    const compliance = app.evaluateDocumentCompliance(checkDate);
    if (!compliance.complete && compliance.expired.length > 0) {
      app.status = ONBOARDING_STATUS.SUSPENDED;
      app.suspendedAt = checkDate;
      app.suspensionReason = `Mandatory document(s) expired: ${compliance.expired.join(', ')}`;

      app.reviewHistory.push({
        version: app.submissionVersion,
        action: 'APPLICATION_SUSPENDED_DOCUMENT_EXPIRY',
        actor: { id: 'SYSTEM', role: 'system' },
        notes: `Automatically suspended due to expired documents: ${compliance.expired.join(', ')}`,
        timestamp: checkDate,
      });

      await app.save();

      // Also suspend DriverProfile
      await DriverProfile.findOneAndUpdate(
        { user: app.driverId },
        {
          $set: {
            verificationStatus: 'SUSPENDED',
            verificationReason: `Documents expired: ${compliance.expired.join(', ')}`,
          },
        },
      );

      recordAuditLog({
        action: 'DRIVER_SUSPENDED_DOCUMENT_EXPIRY',
        actor: 'SYSTEM',
        details: `Driver ${app.driverId} suspended due to expired documents: ${compliance.expired.join(', ')}`,
        category: 'DRIVER_ONBOARDING',
      });

      suspendedList.push({
        applicationId: app._id.toString(),
        driverId: app.driverId.toString(),
        expiredDocuments: compliance.expired,
      });
    }
  }

  return {
    scannedCount: approvedApps.length,
    suspendedCount: suspendedList.length,
    suspended: suspendedList,
  };
}

/**
 * Authorizes and downloads a document from the private document vault.
 *
 * Rules:
 *  - Driver can only download their own application's documents.
 *  - Admin can download documents for any application.
 *  - Other roles receive 403.
 *  - Access is logged to audit trail without sensitive bytes or raw storage paths.
 *
 * @param {object} user - Authenticated user { id, role, email }
 * @param {object} params - { applicationId, documentKey }
 * @returns {Promise<{ buffer: Buffer, mimeType: string, filename: string, fileChecksum: string, fileSizeBytes: number, version: number }>}
 */
export async function downloadDocument(user, { applicationId, documentKey }) {
  if (!user || !user.role) {
    throw new AppError('Authentication required to access document vault.', 401, 'ERR_UNAUTHORIZED');
  }

  if (!applicationId || !documentKey) {
    throw new AppError('Both applicationId and documentKey are required.', 400, 'ERR_INVALID_DOWNLOAD_REQUEST');
  }

  const isAdmin = user.role === 'admin';
  const isDriver = user.role === 'driver';

  if (!isAdmin && !isDriver) {
    throw new AppError('Forbidden: Unauthorized role for document access.', 403, 'ERR_FORBIDDEN_DOCUMENT_ACCESS');
  }

  const query = isAdmin
    ? { _id: applicationId }
    : { _id: applicationId, driverId: user.id || user._id };

  const application = await DriverOnboarding.findOne(query);

  if (!application) {
    if (isDriver) {
      // Check if application belongs to another driver
      const existsForOther = await DriverOnboarding.findById(applicationId);
      if (existsForOther) {
        throw new AppError('Forbidden: Driver does not own this application document.', 403, 'ERR_FORBIDDEN_DOCUMENT_ACCESS');
      }
    }
    throw new AppError('Onboarding application not found.', 404, 'ERR_APPLICATION_NOT_FOUND');
  }

  const docsMap = application.documents instanceof Map
    ? application.documents
    : new Map(Object.entries(application.documents || {}));

  const doc = docsMap.get(documentKey);
  if (!doc) {
    throw new AppError(`Document '${documentKey}' not found in this application.`, 404, 'ERR_DOCUMENT_NOT_FOUND');
  }

  if (!doc.vaultKey) {
    throw new AppError(`Document '${documentKey}' has no associated file stored in vault.`, 404, 'ERR_DOCUMENT_FILE_NOT_FOUND');
  }

  // Retrieve bytes with cryptographic checksum verification
  const vaultData = await retrieveDocumentFromVault(doc.vaultKey, doc.fileChecksum);

  // Safe access audit log (actor, role, docKey, application, outcome; NO sensitive content or raw storage path)
  recordAuditLog({
    action: 'DOCUMENT_VAULT_DOWNLOAD',
    actor: user.id || user._id?.toString() || 'SYSTEM',
    details: `User (${user.role}) downloaded document '${documentKey}' (v${doc.version || 1}) from application ${application._id}`,
    category: 'DOCUMENT_VAULT',
  });

  const ext = doc.fileMimeType === 'image/jpeg' ? 'jpg' : (doc.fileMimeType === 'image/png' ? 'png' : 'pdf');
  const filename = `${documentKey}_v${doc.version || 1}.${ext}`;

  return {
    buffer: vaultData.buffer,
    mimeType: doc.fileMimeType || 'application/pdf',
    filename,
    fileChecksum: doc.fileChecksum,
    fileSizeBytes: vaultData.fileSizeBytes,
    version: doc.version || 1,
  };
}

/**
 * Applies or releases a legal hold on an application or individual document.
 * While a legal hold is active, documents cannot be purged or deleted.
 *
 * @param {object} adminUser - Authenticated admin user
 * @param {object} payload - { applicationId, documentKey, legalHold, reason }
 * @returns {Promise<object>}
 */
export async function setLegalHold(adminUser, payload = {}) {
  if (!adminUser || adminUser.role !== 'admin') {
    throw new AppError('Only administrators may apply or release legal holds.', 403, 'ERR_FORBIDDEN_ADMIN_ONLY');
  }

  const { applicationId, documentKey, legalHold, reason } = payload;
  if (!applicationId) {
    throw new AppError('applicationId is required to set legal hold.', 400);
  }

  const isHoldActive = Boolean(legalHold);
  if (isHoldActive && (!reason || typeof reason !== 'string' || !reason.trim())) {
    throw new AppError('A valid reason is required when applying a legal hold.', 400, 'ERR_LEGAL_HOLD_REASON_REQUIRED');
  }

  const application = await DriverOnboarding.findById(applicationId);
  if (!application) {
    throw new AppError('Onboarding application not found.', 404);
  }

  const docsMap = application.documents instanceof Map
    ? application.documents
    : new Map(Object.entries(application.documents || {}));

  if (documentKey) {
    const doc = docsMap.get(documentKey);
    if (!doc) {
      throw new AppError(`Document '${documentKey}' not found in this application.`, 404);
    }
    doc.legalHold = isHoldActive;
    doc.legalHoldReason = isHoldActive ? reason.trim() : null;
    doc.legalHoldAppliedAt = isHoldActive ? new Date() : null;
    doc.legalHoldAppliedBy = isHoldActive ? (adminUser.id || 'admin') : null;
    docsMap.set(documentKey, doc);
    application.documents = docsMap;

    application.reviewHistory.push({
      version: application.submissionVersion,
      action: isHoldActive ? 'DOCUMENT_LEGAL_HOLD_APPLIED' : 'DOCUMENT_LEGAL_HOLD_RELEASED',
      actor: { id: adminUser.id, role: 'admin', email: adminUser.email },
      documentKey,
      notes: isHoldActive ? `Legal hold applied: ${reason.trim()}` : 'Legal hold released',
      timestamp: new Date(),
    });
  } else {
    application.legalHold = isHoldActive;
    application.legalHoldReason = isHoldActive ? reason.trim() : null;
    application.legalHoldAppliedAt = isHoldActive ? new Date() : null;
    application.legalHoldAppliedBy = isHoldActive ? (adminUser.id || 'admin') : null;

    application.reviewHistory.push({
      version: application.submissionVersion,
      action: isHoldActive ? 'APPLICATION_LEGAL_HOLD_APPLIED' : 'APPLICATION_LEGAL_HOLD_RELEASED',
      actor: { id: adminUser.id, role: 'admin', email: adminUser.email },
      notes: isHoldActive ? `Application legal hold applied: ${reason.trim()}` : 'Application legal hold released',
      timestamp: new Date(),
    });
  }

  await application.save();

  recordAuditLog({
    action: isHoldActive ? 'LEGAL_HOLD_APPLIED' : 'LEGAL_HOLD_RELEASED',
    actor: adminUser.id || 'ADMIN',
    details: `Admin ${adminUser.email} set legalHold=${isHoldActive} on application ${applicationId}${documentKey ? ` doc '${documentKey}'` : ''}`,
    category: 'DRIVER_ONBOARDING',
  });

  return application.toSafeObject({ role: 'admin' });
}

/**
 * Permanently purges a document and its stored vault bytes.
 * Strictly blocked if an active legal hold is present on either the document or application.
 *
 * @param {object} adminUser - Authenticated admin
 * @param {object} payload - { applicationId, documentKey, force }
 * @returns {Promise<{ success: boolean, purgedKey: string }>}
 */
export async function purgeDocument(adminUser, payload = {}) {
  if (!adminUser || adminUser.role !== 'admin') {
    throw new AppError('Only administrators may purge onboarding documents.', 403, 'ERR_FORBIDDEN_ADMIN_ONLY');
  }

  const { applicationId, documentKey, force = false } = payload;
  const application = await DriverOnboarding.findById(applicationId);
  if (!application) {
    throw new AppError('Onboarding application not found.', 404);
  }

  // 1. Enforce Application-level Legal Hold
  if (application.legalHold) {
    throw new AppError(
      `Cannot purge document: Active legal hold on application (${application.legalHoldReason || 'Statutory Retention'}).`,
      409,
      'ERR_LEGAL_HOLD_ACTIVE',
    );
  }

  const docsMap = application.documents instanceof Map
    ? application.documents
    : new Map(Object.entries(application.documents || {}));

  const doc = docsMap.get(documentKey);
  if (!doc) {
    throw new AppError(`Document '${documentKey}' not found in this application.`, 404);
  }

  // 2. Enforce Document-level Legal Hold
  if (doc.legalHold) {
    throw new AppError(
      `Cannot purge document: Active legal hold on document '${documentKey}' (${doc.legalHoldReason || 'Statutory Retention'}).`,
      409,
      'ERR_LEGAL_HOLD_ACTIVE',
    );
  }

  // 3. Retention period check
  if (doc.retentionExpiresAt && new Date() < new Date(doc.retentionExpiresAt) && !force) {
    throw new AppError(
      `Document retention period expires on ${new Date(doc.retentionExpiresAt).toISOString().split('T')[0]}. Purge rejected.`,
      400,
      'ERR_RETENTION_PERIOD_ACTIVE',
    );
  }

  // 4. Delete physical vault files (current + history)
  if (doc.vaultKey) {
    await deleteDocumentFromVault(doc.vaultKey);
  }
  if (Array.isArray(doc.history)) {
    for (const hist of doc.history) {
      if (hist.vaultKey) {
        await deleteDocumentFromVault(hist.vaultKey);
      }
    }
  }

  docsMap.delete(documentKey);
  application.documents = docsMap;

  application.reviewHistory.push({
    version: application.submissionVersion,
    action: 'DOCUMENT_PURGED',
    actor: { id: adminUser.id, role: 'admin', email: adminUser.email },
    documentKey,
    notes: `Document '${documentKey}' purged from vault pursuant to DPDP Act retention lifecycle.`,
    timestamp: new Date(),
  });

  await application.save();

  recordAuditLog({
    action: 'DOCUMENT_PURGED',
    actor: adminUser.id || 'ADMIN',
    details: `Admin ${adminUser.email} purged document '${documentKey}' from application ${applicationId}`,
    category: 'DOCUMENT_VAULT',
  });

  return { success: true, purgedKey: documentKey };
}

/**
 * Creates a driver privacy request (DPDP Act 2023).
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @param {object} payload - { requestType, details, serviceCategory }
 * @returns {Promise<object>}
 */
export async function createDriverPrivacyRequest(driverUserId, payload = {}) {
  const { requestType, details, serviceCategory } = payload;

  if (!requestType || !Object.values(PRIVACY_REQUEST_TYPES).includes(requestType)) {
    throw new AppError(
      `Invalid privacy requestType. Must be one of: ${Object.values(PRIVACY_REQUEST_TYPES).join(', ')}.`,
      400,
      'ERR_INVALID_PRIVACY_REQUEST_TYPE',
    );
  }

  if (!details || typeof details !== 'string' || !details.trim()) {
    throw new AppError('Request details or explanation are required.', 400);
  }

  // Check if driver has an onboarding application with active legal hold
  const app = await DriverOnboarding.findOne({ driverId: driverUserId }).sort({ createdAt: -1 });
  const hasAppHold = Boolean(app?.legalHold);
  const docsList = app ? Array.from(app.documents?.values?.() || []) : [];
  const hasDocHold = docsList.some((d) => d.legalHold);

  const isLegalHoldEnforced = requestType === PRIVACY_REQUEST_TYPES.DATA_DELETION && (hasAppHold || hasDocHold);
  const holdReason = isLegalHoldEnforced
    ? (app?.legalHoldReason || 'Statutory retention requirement under Section 74 Motor Vehicles Act 1988')
    : null;

  const privacyRequest = await DriverPrivacyRequest.create({
    driverId: driverUserId,
    requestType,
    serviceCategory: serviceCategory || app?.serviceCategory || 'passenger_cab',
    details: details.trim(),
    status: isLegalHoldEnforced ? PRIVACY_REQUEST_STATUS.UNDER_INVESTIGATION : PRIVACY_REQUEST_STATUS.PENDING,
    legalHoldEnforced: isLegalHoldEnforced,
    legalHoldReason: holdReason,
  });

  recordAuditLog({
    action: 'DRIVER_PRIVACY_REQUEST_CREATED',
    actor: driverUserId.toString(),
    details: `Driver created privacy request '${requestType}' (${privacyRequest._id}); legalHoldEnforced=${isLegalHoldEnforced}`,
    category: 'PRIVACY_LIFECYCLE',
  });

  return privacyRequest;
}

/**
 * Retrieves privacy requests for a driver.
 *
 * @param {string|mongoose.Types.ObjectId} driverUserId
 * @returns {Promise<Array<object>>}
 */
export async function getDriverPrivacyRequests(driverUserId) {
  return DriverPrivacyRequest.find({ driverId: driverUserId }).sort({ createdAt: -1 });
}

/**
 * Retrieves privacy requests for administrative governance review.
 *
 * @param {object} adminUser
 * @param {object} [filter={}]
 * @returns {Promise<Array<object>>}
 */
export async function getAdminPrivacyRequests(adminUser, filter = {}) {
  if (!adminUser || adminUser.role !== 'admin') {
    throw new AppError('Only administrators may view privacy request registers.', 403, 'ERR_FORBIDDEN_ADMIN_ONLY');
  }
  return DriverPrivacyRequest.find(filter).sort({ createdAt: -1 });
}

/**
 * Resolves or rejects a driver privacy request.
 *
 * @param {object} adminUser
 * @param {string} requestId
 * @param {object} resolutionData - { action, resolutionNotes }
 * @returns {Promise<object>}
 */
export async function resolveDriverPrivacyRequest(adminUser, requestId, resolutionData = {}) {
  if (!adminUser || adminUser.role !== 'admin') {
    throw new AppError('Only administrators may resolve privacy requests.', 403, 'ERR_FORBIDDEN_ADMIN_ONLY');
  }

  const { action, resolutionNotes } = resolutionData;
  const request = await DriverPrivacyRequest.findById(requestId);
  if (!request) {
    throw new AppError('Driver privacy request not found.', 404);
  }

  const normAction = String(action || '').toUpperCase();
  const isResolve = ['RESOLVE', 'RESOLVED', 'APPROVE', 'APPROVED'].includes(normAction);

  request.status = isResolve ? PRIVACY_REQUEST_STATUS.RESOLVED : PRIVACY_REQUEST_STATUS.REJECTED;
  request.resolvedAt = new Date();
  request.resolvedBy = adminUser.id || 'admin';
  request.resolutionNotes = resolutionNotes ? resolutionNotes.trim() : null;

  await request.save();

  recordAuditLog({
    action: 'DRIVER_PRIVACY_REQUEST_RESOLVED',
    actor: adminUser.id || 'ADMIN',
    details: `Admin resolved privacy request ${requestId} as '${request.status}'`,
    category: 'PRIVACY_LIFECYCLE',
  });

  return request;
}

/**
 * Records a cybersecurity or privacy incident pursuant to CERT-In 2022 directions.
 *
 * @param {object} payload - { severity, category, affectedDriverId, details, containmentAction, certInReportable, recordedBy }
 * @returns {Promise<object>}
 */
export async function recordSecurityIncident(payload = {}) {
  const {
    severity,
    category,
    affectedDriverId,
    details,
    containmentAction,
    certInReportable = false,
    recordedBy = 'SYSTEM',
  } = payload;

  const incidentId = `INC-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  const record = await SecurityIncidentRecord.create({
    incidentId,
    severity: severity || 'MEDIUM',
    category: category || 'UNAUTHORIZED_ACCESS_ATTEMPT',
    affectedDriverId: affectedDriverId || null,
    details: details || 'Security perimeter event recorded.',
    contained: true,
    containmentAction: containmentAction || 'Access blocked and logged.',
    certInReportable: Boolean(certInReportable),
    recordedBy,
    recordedAt: new Date(),
  });

  recordAuditLog({
    action: 'SECURITY_INCIDENT_RECORDED',
    actor: recordedBy,
    details: `Incident ${incidentId} (${severity}/${category}) recorded; CERT-In reportable=${certInReportable}`,
    category: 'CYBERSECURITY_GOVERNANCE',
  });

  return record;
}

/**
 * MOVEX — Driver Onboarding & Document Verification Model
 *
 * Implements server-side onboarding lifecycle:
 *   DRAFT → SUBMITTED → UNDER_REVIEW → APPROVED / REJECTED
 *   With REJECTED → RESUBMITTED (new submission version, historical trail preserved)
 *   With EXPIRED → SUSPENDED (automatic ineligibility upon document expiry)
 *
 * Persists document-by-document verification status, cryptographic checksums,
 * review history, and PII protection under the DPDP Act 2023.
 */

import mongoose from 'mongoose';
import {
  ONBOARDING_STATUS_LIST,
  DOCUMENT_VERIFICATION_STATUS_LIST,
  getMandatoryDocumentKeys,
  getDocumentRegistryForService,
} from '../config/driverDocumentRegistry.js';
import { maskPii } from '../services/auditService.js';

const documentItemSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: [true, 'Document key is required'],
      trim: true,
    },
    label: {
      type: String,
      trim: true,
      default: '',
    },
    documentNumber: {
      type: String,
      required: [true, 'Document reference number is required'],
      trim: true,
    },
    issuingAuthority: {
      type: String,
      trim: true,
      default: '',
    },
    issueDate: {
      type: Date,
      default: null,
    },
    expiryDate: {
      type: Date,
      default: null,
    },
    fileReference: {
      type: String,
      trim: true,
      default: null,
    },
    fileChecksum: {
      type: String,
      trim: true,
      default: null,
    },
    fileMimeType: {
      type: String,
      trim: true,
      default: null,
    },
    fileSizeBytes: {
      type: Number,
      default: 0,
    },
    submissionVersion: {
      type: Number,
      default: 1,
    },
    verificationStatus: {
      type: String,
      enum: DOCUMENT_VERIFICATION_STATUS_LIST,
      default: 'PENDING_REVIEW',
    },
    reviewerNotes: {
      type: String,
      trim: true,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: null,
    },
    verifiedBy: {
      type: String,
      trim: true,
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    vaultKey: {
      type: String,
      trim: true,
      default: null,
    },
    version: {
      type: Number,
      default: 1,
    },
    legalHold: {
      type: Boolean,
      default: false,
    },
    legalHoldReason: {
      type: String,
      trim: true,
      default: null,
    },
    legalHoldAppliedAt: {
      type: Date,
      default: null,
    },
    legalHoldAppliedBy: {
      type: String,
      trim: true,
      default: null,
    },
    retentionCategory: {
      type: String,
      trim: true,
      default: null,
    },
    retentionYears: {
      type: Number,
      default: null,
    },
    retentionExpiresAt: {
      type: Date,
      default: null,
    },
    history: {
      type: [
        new mongoose.Schema(
          {
            version: { type: Number, required: true },
            documentNumber: { type: String, default: null },
            vaultKey: { type: String, default: null },
            fileReference: { type: String, default: null },
            fileChecksum: { type: String, default: null },
            fileMimeType: { type: String, default: null },
            fileSizeBytes: { type: Number, default: 0 },
            uploadedAt: { type: Date, default: Date.now },
            supersededAt: { type: Date, default: Date.now },
            supersededBy: { type: String, default: null },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  { _id: false },
);

const reviewHistoryItemSchema = new mongoose.Schema(
  {
    version: {
      type: Number,
      required: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    actor: {
      id: { type: String, default: 'SYSTEM' },
      role: { type: String, default: 'admin' },
      email: { type: String, default: '' },
    },
    documentKey: {
      type: String,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false },
);

const driverOnboardingSchema = new mongoose.Schema(
  {
    driverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Driver User ID reference is required'],
      index: true,
    },

    serviceCategory: {
      type: String,
      required: [true, 'Service category is required'],
      index: true,
    },

    serviceCategories: {
      type: [String],
      default: function () {
        return this.serviceCategory ? [this.serviceCategory] : [];
      },
      index: true,
    },

    serviceApprovals: {
      type: Map,
      of: new mongoose.Schema(
        {
          status: {
            type: String,
            enum: ['PENDING', 'APPROVED', 'REJECTED'],
            default: 'PENDING',
          },
          approvedAt: { type: Date, default: null },
          approvedBy: { type: String, default: null },
          rejectionReason: { type: String, default: null },
          notes: { type: String, default: null },
        },
        { _id: false },
      ),
      default: () => new Map(),
    },

    vehicleCategory: {
      type: String,
      required: [true, 'Vehicle category is required'],
      index: true,
    },

    vehicleNumber: {
      type: String,
      required: [true, 'Vehicle registration number is required'],
      trim: true,
      uppercase: true,
      index: true,
    },

    vehicleModel: {
      type: String,
      trim: true,
      default: '',
    },

    driverDetails: {
      fullName: {
        type: String,
        required: [true, 'Driver full name is required'],
        trim: true,
      },
      phone: {
        type: String,
        required: [true, 'Driver phone number is required'],
        trim: true,
      },
      email: {
        type: String,
        trim: true,
        default: '',
      },
      city: {
        type: String,
        trim: true,
        default: 'Indore, MP',
      },
      dateOfBirth: {
        type: String,
        trim: true,
        default: '',
      },
      residentialAddress: {
        type: String,
        trim: true,
        default: '',
      },
      emergencyContact: {
        type: String,
        trim: true,
        default: '',
      },
      mobileOtpVerified: {
        type: Boolean,
        default: false,
      },
      mobileOtpVerifiedAt: {
        type: Date,
        default: null,
      },
      experienceYears: {
        type: Number,
        default: 1,
      },
    },

    drivingQualifications: {
      licenceNumber: { type: String, trim: true, default: '' },
      licenceCategory: { type: String, trim: true, default: '' },
      licenceExpiryDate: { type: Date, default: null },
      vehicleAuthorization: { type: String, trim: true, default: '' },
      otherQualifications: { type: String, trim: true, default: '' },
    },

    vehicleDetails: {
      insurancePolicyNumber: { type: String, trim: true, default: '' },
      insuranceProvider: { type: String, trim: true, default: '' },
      insuranceExpiryDate: { type: Date, default: null },
      fitnessCertificateNumber: { type: String, trim: true, default: '' },
      fitnessExpiryDate: { type: Date, default: null },
      permitNumber: { type: String, trim: true, default: '' },
      permitType: { type: String, trim: true, default: '' },
      permitExpiryDate: { type: Date, default: null },
    },

    status: {
      type: String,
      enum: ONBOARDING_STATUS_LIST,
      default: 'DRAFT',
      index: true,
    },

    submissionVersion: {
      type: Number,
      default: 1,
    },

    submittedAt: {
      type: Date,
      default: null,
    },

    isDemoOnly: {
      type: Boolean,
      default: true,
    },

    assignedReviewer: {
      reviewerId: { type: String, default: null },
      name: { type: String, default: null },
      email: { type: String, default: null },
      assignedAt: { type: Date, default: null },
    },

    documents: {
      type: Map,
      of: documentItemSchema,
      default: new Map(),
    },

    reviewHistory: {
      type: [reviewHistoryItemSchema],
      default: [],
    },

    rejectionReason: {
      type: String,
      trim: true,
      default: null,
    },

    approvedAt: {
      type: Date,
      default: null,
    },

    approvedBy: {
      type: String,
      default: null,
    },

    suspendedAt: {
      type: Date,
      default: null,
    },

    suspensionReason: {
      type: String,
      trim: true,
      default: null,
    },

    legalHold: {
      type: Boolean,
      default: false,
      index: true,
    },

    legalHoldReason: {
      type: String,
      trim: true,
      default: null,
    },

    legalHoldAppliedAt: {
      type: Date,
      default: null,
    },

    legalHoldAppliedBy: {
      type: String,
      trim: true,
      default: null,
    },

    dpdpConsent: {
      accepted: { type: Boolean, default: false },
      consentTimestamp: { type: Date, default: null },
      policyVersion: { type: String, trim: true, default: null },
      optionalDocumentsConsent: { type: Boolean, default: false },
      optionalDocumentsConsentTimestamp: { type: Date, default: null },
      withdrawnAt: { type: Date, default: null },
      withdrawalReason: { type: String, trim: true, default: null },
      undertakingSafetyAccepted: { type: Boolean, default: false },
      undertakingNonCommercialAccepted: { type: Boolean, default: false },
    },
  },
  {
    timestamps: true,
  },
);

// Compound index to quickly find applications by service and status
driverOnboardingSchema.index({ serviceCategory: 1, status: 1 });
driverOnboardingSchema.index({ driverId: 1, vehicleNumber: 1 });

/**
 * Checks whether all mandatory documents for this service are verified and not expired.
 *
 * @param {Date} [now=new Date()]
 * @param {string} [targetService=null] - Optional specific service category to check
 * @returns {{ complete: boolean, missing: string[], unverified: string[], expired: string[] }}
 */
driverOnboardingSchema.methods.evaluateDocumentCompliance = function (now = new Date(), targetService = null) {
  const checkDate = now instanceof Date ? now : new Date(now);
  const servicesToCheck = targetService
    ? [targetService]
    : (Array.isArray(this.serviceCategories) && this.serviceCategories.length > 0
        ? this.serviceCategories
        : [this.serviceCategory]);

  const mandatoryKeysSet = new Set();
  for (const svc of servicesToCheck) {
    try {
      const keys = getMandatoryDocumentKeys(svc);
      keys.forEach((k) => mandatoryKeysSet.add(k));
    } catch {
      // Fallback if category key is not in registry
    }
  }
  const mandatoryKeys = Array.from(mandatoryKeysSet);

  const missing = [];
  const unverified = [];
  const expired = [];

  const docsMap = this.documents instanceof Map ? this.documents : new Map(Object.entries(this.documents || {}));

  for (const key of mandatoryKeys) {
    const doc = docsMap.get(key);
    if (!doc || !doc.documentNumber) {
      missing.push(key);
      continue;
    }

    if (doc.verificationStatus !== 'VERIFIED') {
      unverified.push(key);
      continue;
    }

    if (doc.expiryDate && new Date(doc.expiryDate) <= checkDate) {
      expired.push(key);
    }
  }

  return {
    complete: missing.length === 0 && unverified.length === 0 && expired.length === 0,
    missing,
    unverified,
    expired,
  };
};

/**
 * Masks sensitive document reference numbers (e.g. DL, Aadhaar) for non-admin viewers.
 *
 * @param {string} docNum
 * @returns {string}
 */
function maskDocumentNumber(docNum) {
  if (!docNum || typeof docNum !== 'string') return '';
  const trimmed = docNum.trim();
  if (trimmed.length <= 4) return '****';
  return `${trimmed.slice(0, 2)}****${trimmed.slice(-2)}`;
}

/**
 * Produces a sanitized, PII-protected safe representation of the application.
 *
 * @param {object} [viewer={}]
 * @returns {object}
 */
driverOnboardingSchema.methods.toSafeObject = function (viewer = {}) {
  const isAdmin = viewer.role === 'admin';
  const rawDetails = this.driverDetails || {};
  const compliance = this.evaluateDocumentCompliance();

  const docsMap = this.documents instanceof Map ? this.documents : new Map(Object.entries(this.documents || {}));
  const sanitizedDocs = {};

  for (const [key, doc] of docsMap.entries()) {
    sanitizedDocs[key] = {
      key: doc.key,
      label: doc.label,
      documentNumber: isAdmin ? doc.documentNumber : maskDocumentNumber(doc.documentNumber),
      issuingAuthority: doc.issuingAuthority,
      issueDate: doc.issueDate,
      expiryDate: doc.expiryDate,
      fileReference: isAdmin ? doc.fileReference : (doc.fileReference ? '[REDACTED_ACCESS_RESTRICTED]' : null),
      fileChecksum: doc.fileChecksum,
      fileMimeType: doc.fileMimeType,
      fileSizeBytes: doc.fileSizeBytes,
      submissionVersion: doc.submissionVersion,
      version: doc.version || doc.submissionVersion || 1,
      verificationStatus: doc.verificationStatus,
      reviewerNotes: doc.reviewerNotes,
      rejectionReason: doc.rejectionReason,
      verifiedBy: doc.verifiedBy,
      verifiedAt: doc.verifiedAt,
      isExpired: Boolean(doc.expiryDate && new Date(doc.expiryDate) <= new Date()),
      legalHold: Boolean(doc.legalHold || this.legalHold),
      legalHoldReason: isAdmin ? (doc.legalHoldReason || this.legalHoldReason) : null,
      historyCount: Array.isArray(doc.history) ? doc.history.length : 0,
    };
  }

  const serviceApprovalsObj = {};
  if (this.serviceApprovals) {
    const approvalsMap = this.serviceApprovals instanceof Map
      ? this.serviceApprovals
      : new Map(Object.entries(this.serviceApprovals || {}));
    for (const [sKey, sVal] of approvalsMap.entries()) {
      if (sVal) {
        serviceApprovalsObj[sKey] = {
          serviceCategory: sKey,
          status: sVal.status || 'PENDING',
          approvedAt: sVal.approvedAt || null,
          approvedBy: isAdmin ? sVal.approvedBy : null,
          rejectionReason: sVal.rejectionReason || null,
          notes: sVal.notes || null,
        };
      }
    }
  }

  const safeServiceCategories = Array.isArray(this.serviceCategories) && this.serviceCategories.length > 0
    ? this.serviceCategories
    : (this.serviceCategory ? [this.serviceCategory] : []);

  return {
    id: this._id.toString(),
    driverId: this.driverId?.toString ? this.driverId.toString() : this.driverId,
    serviceCategory: this.serviceCategory,
    serviceCategories: safeServiceCategories,
    serviceApprovals: serviceApprovalsObj,
    vehicleCategory: this.vehicleCategory,
    vehicleNumber: this.vehicleNumber,
    vehicleModel: this.vehicleModel,
    driverDetails: {
      fullName: rawDetails.fullName,
      phone: isAdmin ? rawDetails.phone : maskPii(rawDetails.phone),
      email: isAdmin ? rawDetails.email : maskPii(rawDetails.email),
      city: rawDetails.city,
      dateOfBirth: isAdmin ? (rawDetails.dateOfBirth || '') : (rawDetails.dateOfBirth ? '[REDACTED_DOB]' : ''),
      residentialAddress: isAdmin
        ? (rawDetails.residentialAddress || '')
        : (rawDetails.residentialAddress ? '[REDACTED_ADDRESS]' : ''),
      emergencyContact: isAdmin
        ? (rawDetails.emergencyContact || '')
        : maskPii(rawDetails.emergencyContact || ''),
      mobileOtpVerified: Boolean(rawDetails.mobileOtpVerified),
      mobileOtpVerifiedAt: rawDetails.mobileOtpVerifiedAt || null,
      experienceYears: rawDetails.experienceYears,
    },
    drivingQualifications: this.drivingQualifications
      ? {
          licenceNumber: isAdmin
            ? (this.drivingQualifications.licenceNumber || '')
            : maskDocumentNumber(this.drivingQualifications.licenceNumber || ''),
          licenceCategory: this.drivingQualifications.licenceCategory || '',
          licenceExpiryDate: this.drivingQualifications.licenceExpiryDate || null,
          vehicleAuthorization: this.drivingQualifications.vehicleAuthorization || '',
          otherQualifications: this.drivingQualifications.otherQualifications || '',
        }
      : null,
    vehicleDetails: this.vehicleDetails
      ? {
          insurancePolicyNumber: isAdmin
            ? (this.vehicleDetails.insurancePolicyNumber || '')
            : maskDocumentNumber(this.vehicleDetails.insurancePolicyNumber || ''),
          insuranceProvider: this.vehicleDetails.insuranceProvider || '',
          insuranceExpiryDate: this.vehicleDetails.insuranceExpiryDate || null,
          fitnessCertificateNumber: isAdmin
            ? (this.vehicleDetails.fitnessCertificateNumber || '')
            : maskDocumentNumber(this.vehicleDetails.fitnessCertificateNumber || ''),
          fitnessExpiryDate: this.vehicleDetails.fitnessExpiryDate || null,
          permitNumber: isAdmin
            ? (this.vehicleDetails.permitNumber || '')
            : maskDocumentNumber(this.vehicleDetails.permitNumber || ''),
          permitType: this.vehicleDetails.permitType || '',
          permitExpiryDate: this.vehicleDetails.permitExpiryDate || null,
        }
      : null,
    status: this.status,
    submissionVersion: this.submissionVersion,
    submittedAt: this.submittedAt,
    isDemoOnly: this.isDemoOnly,
    legalHold: Boolean(this.legalHold),
    legalHoldReason: isAdmin ? this.legalHoldReason : (this.legalHold ? '[LEGAL_HOLD_ACTIVE]' : null),
    legalHoldAppliedAt: isAdmin ? this.legalHoldAppliedAt : null,
    dpdpConsent: this.dpdpConsent
      ? {
          accepted: Boolean(this.dpdpConsent.accepted),
          consentTimestamp: this.dpdpConsent.consentTimestamp || null,
          policyVersion: this.dpdpConsent.policyVersion || null,
          optionalDocumentsConsent: Boolean(this.dpdpConsent.optionalDocumentsConsent),
          optionalDocumentsConsentTimestamp: this.dpdpConsent.optionalDocumentsConsentTimestamp || null,
          withdrawnAt: this.dpdpConsent.withdrawnAt || null,
          withdrawalReason: this.dpdpConsent.withdrawalReason || null,
          undertakingSafetyAccepted: Boolean(this.dpdpConsent.undertakingSafetyAccepted),
        }
      : null,
    assignedReviewer: this.assignedReviewer?.reviewerId
      ? {
          reviewerId: this.assignedReviewer.reviewerId,
          name: this.assignedReviewer.name,
          email: maskPii(this.assignedReviewer.email),
          assignedAt: this.assignedReviewer.assignedAt,
        }
      : null,
    documents: sanitizedDocs,
    complianceSummary: {
      isCompliant: compliance.complete,
      missingCount: compliance.missing.length,
      unverifiedCount: compliance.unverified.length,
      expiredCount: compliance.expired.length,
      missingKeys: compliance.missing,
      unverifiedKeys: compliance.unverified,
      expiredKeys: compliance.expired,
    },
    rejectionReason: this.rejectionReason,
    approvedAt: this.approvedAt,
    approvedBy: this.approvedBy,
    suspendedAt: this.suspendedAt,
    suspensionReason: this.suspensionReason,
    reviewHistory: isAdmin
      ? this.reviewHistory.map((item) => ({
          version: item.version,
          action: item.action,
          actor: {
            id: item.actor?.id,
            role: item.actor?.role,
            email: maskPii(item.actor?.email),
          },
          documentKey: item.documentKey,
          notes: item.notes,
          timestamp: item.timestamp,
        }))
      : [],
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

const DriverOnboarding = mongoose.model('DriverOnboarding', driverOnboardingSchema);

export default DriverOnboarding;

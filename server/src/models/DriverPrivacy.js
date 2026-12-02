/**
 * MOVEX — Driver Privacy Lifecycle & Security Incident Models
 *
 * Implements DPDP Act 2023 compliance data structures:
 *  - DriverPrivacyRequest: Driver data access, correction, deletion, and grievance workflows
 *  - SecurityIncidentRecord: CERT-In 2022 cybersecurity incident tracking and breach logs
 */

import mongoose from 'mongoose';
import {
  PRIVACY_REQUEST_TYPES,
  PRIVACY_REQUEST_STATUS,
} from '../config/driverDocumentRetention.js';

const driverPrivacyRequestSchema = new mongoose.Schema(
  {
    driverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Driver User ID reference is required'],
      index: true,
    },
    requestType: {
      type: String,
      required: [true, 'Privacy request type is required'],
      enum: Object.values(PRIVACY_REQUEST_TYPES),
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(PRIVACY_REQUEST_STATUS),
      default: PRIVACY_REQUEST_STATUS.PENDING,
      index: true,
    },
    serviceCategory: {
      type: String,
      enum: ['passenger_cab', 'passenger_auto'],
      default: 'passenger_cab',
    },
    details: {
      type: String,
      required: [true, 'Request details or explanation are required'],
      trim: true,
      maxlength: 2000,
    },
    requestedAt: {
      type: Date,
      default: Date.now,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    resolvedBy: {
      type: String,
      trim: true,
      default: null,
    },
    resolutionNotes: {
      type: String,
      trim: true,
      default: null,
    },
    legalHoldEnforced: {
      type: Boolean,
      default: false,
    },
    legalHoldReason: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

driverPrivacyRequestSchema.index({ driverId: 1, requestType: 1, status: 1 });

const securityIncidentRecordSchema = new mongoose.Schema(
  {
    incidentId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    severity: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: [
        'UNAUTHORIZED_ACCESS_ATTEMPT',
        'MIME_SPOOFING_SPIKE',
        'MALWARE_DETECTED',
        'INTEGRITY_MISMATCH',
        'DATA_BREACH_SUSPICION',
        'SYSTEM_ANOMALY',
      ],
      required: true,
      index: true,
    },
    affectedDriverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    details: {
      type: String,
      required: true,
      trim: true,
    },
    contained: {
      type: Boolean,
      default: true,
    },
    containmentAction: {
      type: String,
      required: true,
      trim: true,
    },
    certInReportable: {
      type: Boolean,
      default: false,
    },
    recordedBy: {
      type: String,
      default: 'SYSTEM',
    },
    recordedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

export const DriverPrivacyRequest = mongoose.model('DriverPrivacyRequest', driverPrivacyRequestSchema);
export const SecurityIncidentRecord = mongoose.model('SecurityIncidentRecord', securityIncidentRecordSchema);

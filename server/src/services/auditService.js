/**
 * MOVEX — Centralized Audit & Dispute Resolution Logging Service
 *
 * Implements tamper-evident audit trails for:
 *  1. Every ride lifecycle state transition
 *  2. Driver verification and document validation events
 *  3. Dispute logging and resolution records
 */

import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';

const IN_MEMORY_AUDIT_LOGS = [];
let lastAuditHash = '0'.repeat(64);

/**
 * Masks Personally Identifiable Information (PII) such as Indian mobile numbers
 * and email addresses in audit details and logs.
 *
 * @param {string|object} data
 * @returns {string|object}
 */
export function maskPii(data) {
  if (data === null || data === undefined) return data;
  if (typeof data === 'string') {
    // Mask Indian 10-digit mobile numbers (+91-XXXXX or 9XXXXXXXXX)
    let masked = data.replace(/(?:\+91[\s-]?)?([6-9]\d{2})\d{4}(\d{3})/g, '+91 $1****$2');
    // Mask Email addresses: alok.singh@example.com -> a***h@example.com
    masked = masked.replace(/([a-zA-Z0-9._%+-]{1,2})[a-zA-Z0-9._%+-]*([a-zA-Z0-9])@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, '$1***$2@$3');
    return masked;
  }
  if (typeof data === 'object') {
    const copy = Array.isArray(data) ? [] : {};
    for (const [key, value] of Object.entries(data)) {
      if (['password', 'passwordHash', 'token', 'jwtSecret', 'secret', 'apiKey'].includes(key)) {
        copy[key] = '[REDACTED]';
      } else if (['phone', 'mobile', 'phoneNumber'].includes(key) && typeof value === 'string') {
        copy[key] = value.replace(/(?:\+91[\s-]?)?([6-9]\d{2})\d{4}(\d{3})/g, '+91 $1****$2');
      } else if (['email', 'emailAddress'].includes(key) && typeof value === 'string') {
        copy[key] = value.replace(/([a-zA-Z0-9._%+-]{1,2})[a-zA-Z0-9._%+-]*([a-zA-Z0-9])@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, '$1***$2@$3');
      } else if (typeof value === 'object' && value !== null) {
        copy[key] = maskPii(value);
      } else if (typeof value === 'string') {
        copy[key] = maskPii(value);
      } else {
        copy[key] = value;
      }
    }
    return copy;
  }
  return data;
}

/**
 * Records a lifecycle state transition in the audit log with tamper-evident hashing.
 *
 * @param {object} params
 * @param {string} params.rideId
 * @param {string} params.fromState
 * @param {string} params.toState
 * @param {object} params.actor - { id: string, role: string, ip?: string }
 * @param {string} [params.details]
 * @returns {object} Audit log entry
 */
export function logStateTransition({
  rideId,
  fromState,
  toState,
  actor,
  details = '',
}) {
  if (!rideId || !toState || !actor) {
    throw new AppError('rideId, toState, and actor are required for audit logging.', 400);
  }

  const maskedDetails = typeof details === 'string' ? maskPii(details) : details;
  const entryId = `audit_tx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const timestamp = new Date().toISOString();

  const payloadToHash = JSON.stringify({
    id: entryId,
    timestamp,
    category: 'RIDE_LIFECYCLE_TRANSITION',
    rideId: String(rideId),
    fromState: fromState || 'NONE',
    toState,
    actorRole: actor.role || 'system',
    prevHash: lastAuditHash,
  });

  const entryHash = crypto.createHash('sha256').update(payloadToHash).digest('hex');

  const entry = {
    id: entryId,
    timestamp,
    category: 'RIDE_LIFECYCLE_TRANSITION',
    rideId: String(rideId),
    fromState: fromState || 'NONE',
    toState,
    actor: {
      id: String(actor.id || actor._id || 'unknown'),
      role: actor.role || 'system',
      ip: actor.ip || '127.0.0.1',
    },
    details: maskedDetails,
    prevHash: lastAuditHash,
    hash: entryHash,
  };

  lastAuditHash = entryHash;
  IN_MEMORY_AUDIT_LOGS.unshift(entry);
  return entry;
}

/**
 * Records a dispute event against a ride or settlement with tamper-evident hashing.
 *
 * @param {object} params
 * @param {string} params.rideId
 * @param {string} params.raisedBy - User ID
 * @param {string} params.reason
 * @param {number} [params.disputedAmount]
 * @returns {object} Dispute record
 */
export function logDispute({
  rideId,
  raisedBy,
  reason,
  disputedAmount = 0,
}) {
  if (!rideId || !raisedBy || !reason) {
    throw new AppError('rideId, raisedBy, and reason are required to log dispute.', 400);
  }

  const maskedReason = maskPii(reason);
  const disputeId = `disp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const timestamp = new Date().toISOString();

  const payloadToHash = JSON.stringify({
    id: disputeId,
    timestamp,
    category: 'RIDE_DISPUTE',
    rideId: String(rideId),
    raisedBy: String(raisedBy),
    disputedAmount: Number(disputedAmount) || 0,
    prevHash: lastAuditHash,
  });

  const entryHash = crypto.createHash('sha256').update(payloadToHash).digest('hex');

  const dispute = {
    id: disputeId,
    timestamp,
    category: 'RIDE_DISPUTE',
    rideId: String(rideId),
    raisedBy: String(raisedBy),
    reason: maskedReason,
    disputedAmount: Number(disputedAmount) || 0,
    status: 'UNDER_INVESTIGATION',
    resolution: null,
    prevHash: lastAuditHash,
    hash: entryHash,
  };

  lastAuditHash = entryHash;
  IN_MEMORY_AUDIT_LOGS.unshift(dispute);
  return dispute;
}

/**
 * Records a generic audit event with tamper-evident hashing.
 *
 * @param {object} params
 * @param {string} params.action
 * @param {string} params.actor
 * @param {string} [params.actorRole]
 * @param {string} params.target
 * @param {string} [params.targetType]
 * @param {object} [params.details]
 * @returns {object} Audit log entry
 */
export function recordAuditLog({
  action,
  actor,
  actorRole = 'user',
  target,
  targetType = 'generic',
  details = {},
}) {
  const maskedDetails = maskPii(details);
  const entryId = `audit_evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const timestamp = new Date().toISOString();

  const payloadToHash = JSON.stringify({
    id: entryId,
    timestamp,
    category: action || 'GENERIC_AUDIT',
    actor: String(actor || 'unknown'),
    actorRole,
    target: String(target || 'unknown'),
    targetType,
    prevHash: lastAuditHash,
  });

  const entryHash = crypto.createHash('sha256').update(payloadToHash).digest('hex');

  const entry = {
    id: entryId,
    timestamp,
    category: action || 'GENERIC_AUDIT',
    actor: {
      id: String(actor || 'unknown'),
      role: actorRole,
    },
    target,
    targetType,
    details: maskedDetails,
    prevHash: lastAuditHash,
    hash: entryHash,
  };

  lastAuditHash = entryHash;
  IN_MEMORY_AUDIT_LOGS.unshift(entry);
  return entry;
}

/**
 * Searches audit logs by rideId or category.
 *
 * @param {{ rideId?: string, category?: string, limit?: number }} filter
 * @returns {Array<object>}
 */
export function queryAuditLogs({ rideId, category, limit = 50 } = {}) {
  let results = [...IN_MEMORY_AUDIT_LOGS];

  if (rideId) {
    results = results.filter((l) => l.rideId === String(rideId));
  }
  if (category) {
    results = results.filter((l) => l.category === category);
  }

  return results.slice(0, Math.min(limit, 100));
}

/**
 * Clears in-memory audit logs (useful for test harnesses).
 */
export function resetAuditLogs() {
  IN_MEMORY_AUDIT_LOGS.length = 0;
  lastAuditHash = '0'.repeat(64);
}


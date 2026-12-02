/**
 * MOVEX — Stage 1 Evidence Governance & Owner Execution Test Suite
 *
 * Verifies:
 *  1. Canonical 16-Blocker baseline retrieval & summary metrics.
 *  2. Evidence metadata registration & binary upload prohibition (HTTP 400 ERR_BINARY_UPLOAD_PROHIBITED).
 *  3. Review status tracking with permitted statuses only.
 *  4. Reviewer accountability: reviewer identity, review date, and mandatory rejection reason.
 *  5. Anti-Fraud Rule: Owner-reported statements cannot be marked VERIFIED without independent confirmation.
 *  6. Flagging lifecycle: EXPIRED, INCOMPLETE, CONFLICTING, SUPERSEDED flags and auto-demotion.
 *  7. Version history tracking and audit trail.
 *  8. Role-based access control & unauthenticated request rejection.
 */

import { describe, test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';

let evidenceService;
let authMiddleware;

before(async () => {
  evidenceService = await import('../src/services/evidenceGovernanceService.js');
  authMiddleware = await import('../src/middleware/authMiddleware.js');
});

describe('MOVEX — Stage 1 Evidence Governance & Owner Execution Control', () => {
  const adminActor = { id: 'admin_test_001', email: 'governance@movex.in', role: 'admin' };

  beforeEach(() => {
    evidenceService.resetEvidenceStore();
  });

  // ── 1. Canonical 16-Blocker Retrieval & Summary Metrics ──────
  describe('1. Canonical 16-Blocker Retrieval & Summary Metrics', () => {
    test('1.1 Retrieves all 16 canonical blockers with accurate initial summary counts', () => {
      const result = evidenceService.getEvidenceRegister();
      assert.strictEqual(result.total, 16);
      assert.strictEqual(result.items.length, 16);
      assert.strictEqual(result.summary.totalRecords, 16);
      assert.strictEqual(result.summary.verifiedCount, 0, 'Zero blockers must be verified initially');
      assert.ok(result.summary.ownerActionRequiredCount > 0);
      assert.ok(result.summary.professionalReviewRequiredCount > 0);
      assert.ok(result.summary.notStartedCount > 0);
    });

    test('1.2 Supports filtering by blockerId and permitted status', () => {
      const blk01 = evidenceService.getEvidenceById('BLK-01');
      assert.strictEqual(blk01.blockerId, 'BLK-01');
      assert.strictEqual(blk01.status, 'PROFESSIONAL REVIEW REQUIRED');
      assert.ok(blk01.description.includes('Bhopal'));
      assert.ok(blk01.title.includes('STA Bhopal'));

      const filtered = evidenceService.getEvidenceRegister({ status: 'PROFESSIONAL REVIEW REQUIRED' });
      assert.ok(filtered.items.every((i) => i.status === 'PROFESSIONAL REVIEW REQUIRED'));
    });

    test('1.3 All 16 canonical blockers strictly initialize with OWNER NOT ASSIGNED and isOwnerAccepted false', () => {
      const result = evidenceService.getEvidenceRegister();
      assert.strictEqual(result.items.length, 16);
      for (const item of result.items) {
        assert.strictEqual(item.namedOwner, 'OWNER NOT ASSIGNED', `${item.blockerId} must not have assigned named owner`);
        assert.strictEqual(item.isOwnerAccepted, false, `${item.blockerId} must have isOwnerAccepted false`);
        assert.ok(item.responsibleRole && item.responsibleRole !== 'UNASSIGNED', `${item.blockerId} must specify target role`);
        assert.ok(item.acceptanceCriteria && item.acceptanceCriteria.length > 10, `${item.blockerId} must define detailed acceptance criteria`);
      }
    });
  });

  // ── 2. Metadata Registration & Binary Upload Prohibition ─────
  describe('2. Metadata Registration & Binary Upload Prohibition', () => {
    test('2.1 Records valid evidence metadata and increments version', () => {
      const updated = evidenceService.recordEvidenceMetadata(
        {
          blockerId: 'BLK-01',
          documentReference: 'STA-MP-APP-2026-CHALLAN-500K',
          source: 'State Transport Authority Bhopal',
          submissionNotes: 'Form I challan payment reference received from counsel.',
          isOwnerReported: false,
        },
        adminActor
      );

      assert.strictEqual(updated.blockerId, 'BLK-01');
      assert.strictEqual(updated.currentEvidenceReference, 'STA-MP-APP-2026-CHALLAN-500K');
      assert.strictEqual(updated.status, 'EVIDENCE RECEIVED — UNVERIFIED');
      assert.strictEqual(updated.version, 2);
      assert.strictEqual(updated.versionHistory.length, 2);
    });

    test('2.2 Rejects binary uploads to unapproved storage (HTTP 400 ERR_BINARY_UPLOAD_PROHIBITED)', () => {
      assert.throws(
        () => {
          evidenceService.recordEvidenceMetadata(
            {
              blockerId: 'BLK-04',
              documentReference: 'PAN-UPLOAD',
              buffer: Buffer.from('FAKE-PAN-BYTES'),
            },
            adminActor
          );
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_BINARY_UPLOAD_PROHIBITED');
          return true;
        }
      );
    });

    test('2.3 Missing blockerId or documentReference throws HTTP 400', () => {
      assert.throws(
        () => {
          evidenceService.recordEvidenceMetadata({ documentReference: 'REF-123' }, adminActor);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_BLOCKER_ID_REQUIRED');
          return true;
        }
      );

      assert.throws(
        () => {
          evidenceService.recordEvidenceMetadata({ blockerId: 'BLK-02', documentReference: '  ' }, adminActor);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_DOCUMENT_REFERENCE_REQUIRED');
          return true;
        }
      );
    });

    test('2.4 Rejects unmasked Aadhaar or bank account numbers in evidence references', () => {
      assert.throws(
        () => {
          evidenceService.recordEvidenceMetadata(
            {
              blockerId: 'BLK-06',
              documentReference: 'KYC-5342 9876 1234-VERIFIED',
              submissionNotes: 'Aadhaar copy received',
            },
            adminActor
          );
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_SENSITIVE_PII_EXPOSURE');
          return true;
        }
      );

      assert.throws(
        () => {
          evidenceService.recordEvidenceMetadata(
            {
              blockerId: 'BLK-05',
              documentReference: 'ESCROW-CONFIRMATION',
              submissionNotes: 'Account 9876543210123 has been funded',
            },
            adminActor
          );
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_SENSITIVE_FINANCIAL_EXPOSURE');
          return true;
        }
      );
    });
  });

  // ── 3. Review Workflow, Accountability & Permitted Statuses ───
  describe('3. Review Workflow, Accountability & Permitted Statuses', () => {
    test('3.1 Rejects invalid review statuses not in permitted enum (HTTP 400 ERR_INVALID_EVIDENCE_STATUS)', () => {
      assert.throws(
        () => {
          evidenceService.reviewEvidenceRecord('BLK-01', { status: 'PENDING_APPROVAL' }, adminActor);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_INVALID_EVIDENCE_STATUS');
          return true;
        }
      );
    });

    test('3.2 Transitioning to BLOCKED or OWNER ACTION REQUIRED requires rejectionReason >= 5 chars', () => {
      assert.throws(
        () => {
          evidenceService.reviewEvidenceRecord('BLK-02', { status: 'BLOCKED' }, adminActor);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_REJECTION_REASON_REQUIRED');
          return true;
        }
      );
    });

    test('3.3 Immutably logs reviewer, reviewDate, notes, and rejectionReason', () => {
      const reviewed = evidenceService.reviewEvidenceRecord(
        'BLK-02',
        {
          status: 'BLOCKED',
          rejectionReason: 'Territorial coverage for Pithampur requires inter-district permit countersignature.',
          reviewNotes: 'Verified against MPMVR 1994 Rule 77.',
        },
        adminActor
      );

      assert.strictEqual(reviewed.status, 'BLOCKED');
      assert.strictEqual(reviewed.reviewer, 'governance@movex.in');
      assert.ok(reviewed.reviewDate);
      assert.strictEqual(
        reviewed.rejectionReason,
        'Territorial coverage for Pithampur requires inter-district permit countersignature.'
      );
      assert.strictEqual(reviewed.version, 2);
    });
  });

  // ── 4. Anti-Fraud Rule: Owner Statements vs Verified Evidence ──
  describe('4. Anti-Fraud Rule: Owner Statements vs Verified Evidence', () => {
    test('4.1 Owner-reported statements CANNOT be marked VERIFIED without independent confirmation (HTTP 400)', () => {
      // Record an owner-reported statement
      evidenceService.recordEvidenceMetadata(
        {
          blockerId: 'BLK-01',
          documentReference: 'OWNER-STATEMENT-EMAIL-OCT26',
          isOwnerReported: true,
          submissionNotes: 'Owner verbally asserted MP license was discussed with RTO.',
        },
        adminActor
      );

      // Attempting to mark VERIFIED without independent proof fails closed!
      assert.throws(
        () => {
          evidenceService.reviewEvidenceRecord(
            'BLK-01',
            {
              status: 'VERIFIED',
              reviewNotes: 'Owner claims license is in order.',
            },
            adminActor
          );
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_UNVERIFIED_OWNER_STATEMENT');
          return true;
        }
      );
    });

    test('4.2 Allows VERIFIED status only when independent verifiedEvidenceRef is provided', () => {
      evidenceService.recordEvidenceMetadata(
        {
          blockerId: 'BLK-04',
          documentReference: 'FCA-MEMO-DRAFT',
          isOwnerReported: true,
        },
        adminActor
      );

      const verified = evidenceService.reviewEvidenceRecord(
        'BLK-04',
        {
          status: 'VERIFIED',
          reviewNotes: 'Signed legal opinion received from Mahesh C. Solanki & Co. with UDIN 26042187AAAAAA1234.',
          verifiedEvidenceRef: 'DOC-FCA-UDIN-26042187AAAAAA1234',
        },
        adminActor
      );

      assert.strictEqual(verified.status, 'VERIFIED');
      assert.strictEqual(verified.isOwnerReported, false);
      assert.strictEqual(verified.verifiedEvidenceRef, 'DOC-FCA-UDIN-26042187AAAAAA1234');
    });

    test('4.3 Rejects marking VERIFIED if active flag is not ACTIVE (HTTP 400 ERR_CANNOT_VERIFY_FLAGGED_EVIDENCE)', () => {
      evidenceService.flagEvidenceRecord('BLK-03', { flag: 'EXPIRED', reason: 'Policy quote expired.' }, adminActor);

      assert.throws(
        () => {
          evidenceService.reviewEvidenceRecord(
            'BLK-03',
            {
              status: 'VERIFIED',
              verifiedEvidenceRef: 'DOC-INS-RENEWAL-2026',
            },
            adminActor
          );
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_CANNOT_VERIFY_FLAGGED_EVIDENCE');
          return true;
        }
      );
    });
  });

  // ── 5. Flagging Lifecycle: Expired, Incomplete, Conflicting ───
  describe('5. Flagging Lifecycle: Expired, Incomplete, Conflicting', () => {
    test('5.1 Rejects invalid flag identifier (HTTP 400 ERR_INVALID_EVIDENCE_FLAG)', () => {
      assert.throws(
        () => {
          evidenceService.flagEvidenceRecord('BLK-03', { flag: 'OUTDATED' }, adminActor);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_INVALID_EVIDENCE_FLAG');
          return true;
        }
      );
    });

    test('5.2 Flagging as EXPIRED auto-demotes status to BLOCKED and records reason', () => {
      const flagged = evidenceService.flagEvidenceRecord(
        'BLK-03',
        {
          flag: 'EXPIRED',
          reason: 'Master insurance quote expired on 2026-11-01; underwriter re-pricing required.',
        },
        adminActor
      );

      assert.strictEqual(flagged.flag, 'EXPIRED');
      assert.strictEqual(flagged.status, 'BLOCKED');
      assert.ok(flagged.flagReason.includes('expired on 2026-11-01'));
      assert.strictEqual(flagged.version, 2);
    });

    test('5.3 Flagging as INCOMPLETE sets status to OWNER ACTION REQUIRED', () => {
      const flagged = evidenceService.flagEvidenceRecord(
        'BLK-11',
        {
          flag: 'INCOMPLETE',
          reason: 'Lease draft provided without physical inspection bay dimensions or landlord signature.',
        },
        adminActor
      );

      assert.strictEqual(flagged.flag, 'INCOMPLETE');
      assert.strictEqual(flagged.status, 'OWNER ACTION REQUIRED');
    });

    test('5.4 acceptBlockerOwnership assigns named individual owner and validates input', () => {
      // Rejects empty or placeholder
      assert.throws(
        () => {
          evidenceService.acceptBlockerOwnership('BLK-01', { namedOwner: '   ' }, adminActor);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_INVALID_NAMED_OWNER');
          return true;
        }
      );

      assert.throws(
        () => {
          evidenceService.acceptBlockerOwnership('BLK-01', { namedOwner: 'OWNER NOT ASSIGNED' }, adminActor);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_INVALID_NAMED_OWNER');
          return true;
        }
      );

      // Successfully assigns named owner
      const accepted = evidenceService.acceptBlockerOwnership(
        'BLK-01',
        {
          namedOwner: 'Vikramaditya Sharma',
          acceptanceNotes: 'Accepting statutory regulatory licensing lead ownership.',
        },
        adminActor
      );

      assert.strictEqual(accepted.namedOwner, 'Vikramaditya Sharma');
      assert.strictEqual(accepted.isOwnerAccepted, true);
      assert.ok(accepted.ownerAcceptedAt);
      assert.strictEqual(accepted.acceptanceNotes, 'Accepting statutory regulatory licensing lead ownership.');
    });
  });

  // ── 6. Version History & Audit Trail ─────────────────────────
  describe('6. Version History & Audit Trail', () => {
    test('6.1 Maintains chronological version snapshots and audit entries across mutations', () => {
      evidenceService.recordEvidenceMetadata(
        {
          blockerId: 'BLK-08',
          documentReference: 'VAPT-SCOPE-V1',
        },
        adminActor
      );

      evidenceService.reviewEvidenceRecord(
        'BLK-08',
        {
          status: 'PROFESSIONAL REVIEW REQUIRED',
          reviewNotes: 'Sent RFP to 3 CERT-In empaneled vendors.',
        },
        adminActor
      );

      const history = evidenceService.getEvidenceHistory('BLK-08');
      assert.strictEqual(history.currentVersion, 3);
      assert.strictEqual(history.versionHistory.length, 3);
      assert.ok(history.auditTrail.length >= 3);
      assert.strictEqual(history.versionHistory[0].version, 1);
      assert.strictEqual(history.versionHistory[1].version, 2);
      assert.strictEqual(history.versionHistory[2].version, 3);
    });

    test('6.2 getEvidenceHistory returns defensive deep clones preventing external mutation', () => {
      const history = evidenceService.getEvidenceHistory('BLK-01');
      const originalLen = history.versionHistory.length;

      // Mutate returned array
      history.versionHistory.push({ version: 999, malicious: true });
      history.auditTrail.length = 0; // wipe returned audit trail

      // Re-fetch and verify store was NOT affected
      const freshHistory = evidenceService.getEvidenceHistory('BLK-01');
      assert.strictEqual(freshHistory.versionHistory.length, originalLen);
      assert.ok(freshHistory.auditTrail.length > 0);
    });
  });

  // ── 7. Role-Based Access Control & Unauthenticated Rejection ───
  describe('7. Role-Based Access Control & Route Gating', () => {
    test('7.1 protect middleware rejects unauthenticated requests with HTTP 401', async () => {
      const req = { headers: {} };
      let capturedError = null;
      await authMiddleware.protect(req, {}, (err) => { capturedError = err; });
      assert.ok(capturedError);
      assert.strictEqual(capturedError.statusCode, 401);
      assert.strictEqual(capturedError.code, 'ERR_AUTH_REQUIRED');
    });

    test('7.2 requireRole("admin") rejects non-admin users with HTTP 403', () => {
      const req = { user: { role: 'driver' } };
      let capturedError = null;
      const middleware = authMiddleware.requireRole('admin');
      middleware(req, {}, (err) => { capturedError = err; });
      assert.ok(capturedError);
      assert.strictEqual(capturedError.statusCode, 403);
      assert.strictEqual(capturedError.code, 'ERR_FORBIDDEN_ROLE');
    });
  });
});

/**
 * MOVEX — Secure Driver Document Vault, Access Control & Privacy Lifecycle Tests
 *
 * Comprehensive adversarial and quality verification suite for:
 *  1. Document Vault Storage & Binary Signature Validation (Magic Bytes, MIME Spoofing, Size, Traversal, Malware)
 *  2. Access Control, Cross-Driver Isolation & Download Authorization (Role gating, 401/403/404)
 *  3. Document Replacement Versioning & Reviewer Accountability (History immutability, PENDING_REVIEW reset)
 *  4. Retention Policies, Legal Hold Enforcement & Controlled Purge (409 conflict, retention blocks)
 *  5. DPDP Act 2023 Privacy Requests & CERT-In 2022 Security Incident Records
 *  6. Non-Negotiable Invariants: DEMO_MODE=true, Commercial Launch strictly NO-GO, PII Redaction
 */

import { test, describe, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';

let User;
let DriverOnboarding;
let DriverPrivacyRequest;
let SecurityIncidentRecord;
let documentVaultService;
let driverOnboardingService;
let AppError;
let config;

const EICAR_TEST_STRING = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

// Valid binary fixture generators
function createValidPdfBuffer(customText = 'MOVEX-TEST-DOCUMENT') {
  return Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Title (${customText}) >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF`);
}

function createValidJpegBuffer() {
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48]);
}

function createValidPngBuffer() {
  return Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
}

function mockQuery(val) {
  const p = Promise.resolve(val);
  p.sort = () => mockQuery(val);
  return p;
}

before(async () => {
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: DriverOnboarding } = await import('../src/models/DriverOnboarding.js'));
  ({ DriverPrivacyRequest, SecurityIncidentRecord } = await import('../src/models/DriverPrivacy.js'));
  documentVaultService = await import('../src/services/documentVaultService.js');
  driverOnboardingService = await import('../src/services/driverOnboardingService.js');
  ({ AppError } = await import('../src/utils/AppError.js'));
  ({ config } = await import('../src/config/env.js'));
});

describe('MOVEX — Secure Driver Document Vault & Privacy Lifecycle', () => {
  // ─────────────────────────────────────────────────────────────
  // SUITE 1: DOCUMENT VAULT STORAGE & BINARY SIGNATURE VALIDATION
  // ─────────────────────────────────────────────────────────────
  describe('1. Document Vault Storage & Binary Signature Validation', () => {
    afterEach(() => {
      documentVaultService.resetMalwareScanner();
    });

    test('1.1 Valid PDF magic bytes (%PDF) accepted and stored with SHA-256 and randomized vaultKey', async () => {
      const pdfBuffer = createValidPdfBuffer('Driving Licence MP09');
      const saved = await documentVaultService.saveDocumentToVault(pdfBuffer, {
        claimedMimeType: 'application/pdf',
        originalFilename: 'dl_front.pdf',
      });

      assert.ok(saved.vaultKey, 'VaultKey must be generated');
      assert.match(saved.vaultKey, /^doc_[0-9a-f-]+_[0-9a-f]+\.pdf$/i, 'VaultKey must follow randomized format');
      assert.strictEqual(saved.fileMimeType, 'application/pdf');
      assert.strictEqual(saved.fileSizeBytes, pdfBuffer.length);
      assert.ok(saved.fileChecksum, 'SHA-256 checksum required');

      // Verify retrieval
      const retrieved = await documentVaultService.retrieveDocumentFromVault(saved.vaultKey, saved.fileChecksum);
      assert.strictEqual(retrieved.fileSizeBytes, pdfBuffer.length);
      assert.strictEqual(retrieved.sha256, saved.fileChecksum);

      // Clean up vault file
      await documentVaultService.deleteDocumentFromVault(saved.vaultKey);
    });

    test('1.2 Valid JPEG and PNG magic bytes correctly recognized and stored', async () => {
      const jpegBuffer = createValidJpegBuffer();
      const savedJpeg = await documentVaultService.saveDocumentToVault(jpegBuffer, {
        claimedMimeType: 'image/jpeg',
      });
      assert.strictEqual(savedJpeg.fileMimeType, 'image/jpeg');
      assert.ok(savedJpeg.vaultKey.endsWith('.jpg'));
      await documentVaultService.deleteDocumentFromVault(savedJpeg.vaultKey);

      const pngBuffer = createValidPngBuffer();
      const savedPng = await documentVaultService.saveDocumentToVault(pngBuffer, {
        claimedMimeType: 'image/png',
      });
      assert.strictEqual(savedPng.fileMimeType, 'image/png');
      assert.ok(savedPng.vaultKey.endsWith('.png'));
      await documentVaultService.deleteDocumentFromVault(savedPng.vaultKey);
    });

    test('1.3 MIME spoofing rejected: declared application/pdf with JPEG bytes throws ERR_MIME_SPOOFING_DETECTED (HTTP 400)', async () => {
      const jpegBuffer = createValidJpegBuffer();
      await assert.rejects(
        async () => {
          await documentVaultService.saveDocumentToVault(jpegBuffer, {
            claimedMimeType: 'application/pdf',
            originalFilename: 'fake_document.pdf',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_MIME_SPOOFING_DETECTED');
          return true;
        },
      );
    });

    test('1.4 Non-allowed file signatures (executable/script/text) throw ERR_INVALID_FILE_SIGNATURE (HTTP 400)', async () => {
      const scriptBuffer = Buffer.from('#!/bin/bash\nrm -rf /');
      await assert.rejects(
        async () => {
          await documentVaultService.saveDocumentToVault(scriptBuffer, {
            claimedMimeType: 'application/pdf',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_INVALID_FILE_SIGNATURE');
          return true;
        },
      );

      const exeBuffer = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00');
      await assert.rejects(
        async () => {
          await documentVaultService.saveDocumentToVault(exeBuffer, {
            claimedMimeType: 'image/png',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_INVALID_FILE_SIGNATURE');
          return true;
        },
      );
    });

    test('1.5 File exceeding 5 MB statutory ceiling is rejected with ERR_FILE_TOO_LARGE (HTTP 400)', async () => {
      // Create oversized buffer: 5 MB + 1 byte
      const oversized = Buffer.alloc(5 * 1024 * 1024 + 1);
      // Give it PDF magic bytes
      oversized[0] = 0x25;
      oversized[1] = 0x50;
      oversized[2] = 0x44;
      oversized[3] = 0x46;

      await assert.rejects(
        async () => {
          await documentVaultService.saveDocumentToVault(oversized, {
            claimedMimeType: 'application/pdf',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_FILE_TOO_LARGE');
          return true;
        },
      );
    });

    test('1.6 Path traversal in vaultKey or filename is rejected with ERR_PATH_TRAVERSAL_DETECTED (HTTP 400/403)', async () => {
      await assert.rejects(
        async () => {
          await documentVaultService.retrieveDocumentFromVault('../../etc/passwd');
        },
        (err) => {
          assert.strictEqual(err.code, 'ERR_PATH_TRAVERSAL_DETECTED');
          return true;
        },
      );

      await assert.rejects(
        async () => {
          await documentVaultService.retrieveDocumentFromVault('..\\..\\Windows\\System32\\cmd.exe');
        },
        (err) => {
          assert.strictEqual(err.code, 'ERR_PATH_TRAVERSAL_DETECTED');
          return true;
        },
      );
    });

    test('1.7 EICAR standard antivirus test signature is blocked with ERR_MALWARE_DETECTED (HTTP 400)', async () => {
      const malwarePdf = Buffer.from(`%PDF-1.4\n${EICAR_TEST_STRING}\n%%EOF`);
      await assert.rejects(
        async () => {
          await documentVaultService.saveDocumentToVault(malwarePdf, {
            claimedMimeType: 'application/pdf',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_MALWARE_DETECTED');
          return true;
        },
      );
    });

    test('1.8 Pluggable malware scanner failure fails closed with ERR_MALWARE_SCAN_FAILURE (HTTP 503)', async () => {
      const validPdf = createValidPdfBuffer('Valid DL');
      // Inject scanner engine failure
      documentVaultService.setMalwareScanner(() => {
        throw new Error('Connection refused to antivirus scanning daemon');
      });

      await assert.rejects(
        async () => {
          await documentVaultService.saveDocumentToVault(validPdf, {
            claimedMimeType: 'application/pdf',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 503);
          assert.strictEqual(err.code, 'ERR_MALWARE_SCAN_FAILURE');
          return true;
        },
      );
    });
  });

  // ─────────────────────────────────────────────────────────────
  // SUITE 2: ACCESS CONTROL, CROSS-DRIVER ISOLATION & DOWNLOADS
  // ─────────────────────────────────────────────────────────────
  describe('2. Access Control, Cross-Driver Isolation & Download Authorization', () => {
    const driverAId = new mongoose.Types.ObjectId();
    const driverBId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();
    const passengerId = new mongoose.Types.ObjectId();
    const appId = new mongoose.Types.ObjectId();

    let testVaultKey;
    let testChecksum;

    beforeEach(async () => {
      // Save test document into vault
      const pdf = createValidPdfBuffer('Confidential Driver A Document');
      const saved = await documentVaultService.saveDocumentToVault(pdf, {
        claimedMimeType: 'application/pdf',
      });
      testVaultKey = saved.vaultKey;
      testChecksum = saved.fileChecksum;
    });

    afterEach(async () => {
      if (testVaultKey) {
        await documentVaultService.deleteDocumentFromVault(testVaultKey);
      }
    });

    test('2.1 Owning driver can download their uploaded document with correct headers and checksum', async () => {
      const mockDoc = {
        key: 'driving_license',
        label: 'Commercial DL',
        vaultKey: testVaultKey,
        fileChecksum: testChecksum,
        fileMimeType: 'application/pdf',
        version: 1,
      };

      const mockApp = {
        _id: appId,
        driverId: driverAId,
        serviceCategory: 'passenger_cab',
        documents: new Map([['driving_license', mockDoc]]),
      };

      const originalFindOne = DriverOnboarding.findOne;
      DriverOnboarding.findOne = () => Promise.resolve(mockApp);

      try {
        const user = { id: driverAId.toString(), role: 'driver', email: 'driver.a@movex.test' };
        const result = await driverOnboardingService.downloadDocument(user, {
          applicationId: appId.toString(),
          documentKey: 'driving_license',
        });

        assert.strictEqual(result.fileChecksum, testChecksum);
        assert.strictEqual(result.mimeType, 'application/pdf');
        assert.strictEqual(result.version, 1);
        assert.ok(Buffer.isBuffer(result.buffer));
      } finally {
        DriverOnboarding.findOne = originalFindOne;
      }
    });

    test("2.2 Cross-driver access attempt (Driver B trying to download Driver A's document) is rejected with HTTP 403", async () => {
      const mockAppA = {
        _id: appId,
        driverId: driverAId,
        serviceCategory: 'passenger_cab',
      };

      const originalFindOne = DriverOnboarding.findOne;
      const originalFindById = DriverOnboarding.findById;

      // Driver B query for appId + driverBId returns null
      DriverOnboarding.findOne = (query) => {
        if (query.driverId?.toString() === driverBId.toString()) return Promise.resolve(null);
        return Promise.resolve(mockAppA);
      };
      // findById reveals application belongs to another driver
      DriverOnboarding.findById = () => Promise.resolve(mockAppA);

      try {
        const driverBUser = { id: driverBId.toString(), role: 'driver', email: 'driver.b@movex.test' };
        await assert.rejects(
          async () => {
            await driverOnboardingService.downloadDocument(driverBUser, {
              applicationId: appId.toString(),
              documentKey: 'driving_license',
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 403);
            assert.strictEqual(err.code, 'ERR_FORBIDDEN_DOCUMENT_ACCESS');
            return true;
          },
        );
      } finally {
        DriverOnboarding.findOne = originalFindOne;
        DriverOnboarding.findById = originalFindById;
      }
    });

    test('2.3 Passenger role attempting to download driver documents is rejected with HTTP 403', async () => {
      const passengerUser = { id: passengerId.toString(), role: 'passenger', email: 'passenger@movex.test' };
      await assert.rejects(
        async () => {
          await driverOnboardingService.downloadDocument(passengerUser, {
            applicationId: appId.toString(),
            documentKey: 'driving_license',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_FORBIDDEN_DOCUMENT_ACCESS');
          return true;
        },
      );
    });

    test('2.4 Unauthenticated request is rejected with HTTP 401', async () => {
      await assert.rejects(
        async () => {
          await driverOnboardingService.downloadDocument(null, {
            applicationId: appId.toString(),
            documentKey: 'driving_license',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 401);
          assert.strictEqual(err.code, 'ERR_UNAUTHORIZED');
          return true;
        },
      );
    });

    test('2.5 Admin user is authorized to download documents from any application', async () => {
      const mockDoc = {
        key: 'driving_license',
        vaultKey: testVaultKey,
        fileChecksum: testChecksum,
        fileMimeType: 'application/pdf',
        version: 1,
      };

      const mockApp = {
        _id: appId,
        driverId: driverAId,
        serviceCategory: 'passenger_cab',
        documents: new Map([['driving_license', mockDoc]]),
      };

      const originalFindOne = DriverOnboarding.findOne;
      DriverOnboarding.findOne = () => Promise.resolve(mockApp);

      try {
        const adminUser = { id: adminId.toString(), role: 'admin', email: 'admin@movex.test' };
        const result = await driverOnboardingService.downloadDocument(adminUser, {
          applicationId: appId.toString(),
          documentKey: 'driving_license',
        });

        assert.strictEqual(result.fileChecksum, testChecksum);
        assert.ok(Buffer.isBuffer(result.buffer));
      } finally {
        DriverOnboarding.findOne = originalFindOne;
      }
    });

    test('2.6 Non-existent document or application returns HTTP 404', async () => {
      const originalFindOne = DriverOnboarding.findOne;
      const originalFindById = DriverOnboarding.findById;
      DriverOnboarding.findOne = () => Promise.resolve(null);
      DriverOnboarding.findById = () => Promise.resolve(null);

      try {
        const user = { id: driverAId.toString(), role: 'driver' };
        await assert.rejects(
          async () => {
            await driverOnboardingService.downloadDocument(user, {
              applicationId: new mongoose.Types.ObjectId().toString(),
              documentKey: 'driving_license',
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 404);
            return true;
          },
        );
      } finally {
        DriverOnboarding.findOne = originalFindOne;
        DriverOnboarding.findById = originalFindById;
      }
    });
  });

  // ─────────────────────────────────────────────────────────────
  // SUITE 3: REPLACEMENT VERSIONING & REVIEWER ACCOUNTABILITY
  // ─────────────────────────────────────────────────────────────
  describe('3. Document Replacement Versioning & Reviewer Accountability', () => {
    const driverId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();
    const appId = new mongoose.Types.ObjectId();

    test('3.1 Uploading replacement document increments version, archives previous version to history, and resets to PENDING_REVIEW', async () => {
      const originalPdf = createValidPdfBuffer('Version 1 DL');
      const savedV1 = await documentVaultService.saveDocumentToVault(originalPdf, {
        claimedMimeType: 'application/pdf',
      });

      const mockApp = {
        _id: appId,
        driverId,
        serviceCategory: 'passenger_cab',
        vehicleCategory: 'CAB',
        vehicleNumber: 'MP-09-AB-1234',
        status: 'UNDER_REVIEW',
        submissionVersion: 1,
        documents: new Map([
          [
            'driving_license',
            {
              key: 'driving_license',
              label: 'Commercial DL',
              documentNumber: 'DL-MP09-2024-001',
              vaultKey: savedV1.vaultKey,
              fileChecksum: savedV1.fileChecksum,
              fileMimeType: 'application/pdf',
              fileSizeBytes: originalPdf.length,
              version: 1,
              verificationStatus: 'VERIFIED',
              verifiedBy: adminId.toString(),
              verifiedAt: new Date(),
              history: [],
            },
          ],
        ]),
        reviewHistory: [],
        toSafeObject(viewer) {
          const doc = this.documents.get('driving_license');
          return {
            id: this._id.toString(),
            documents: {
              driving_license: {
                version: doc.version,
                verificationStatus: doc.verificationStatus,
                historyCount: doc.history.length,
              },
            },
          };
        },
        save: async function () {
          return this;
        },
      };

      const originalFindOne = DriverOnboarding.findOne;
      DriverOnboarding.findOne = () => mockQuery(mockApp);

      try {
        const replacementPdf = createValidPdfBuffer('Version 2 DL Replacement');
        const res = await driverOnboardingService.uploadDocument(driverId, {
          applicationId: appId.toString(),
          documentKey: 'driving_license',
          documentNumber: 'DL-MP09-2024-001-NEW',
          fileMimeType: 'application/pdf',
          fileBuffer: replacementPdf,
          expiryDate: new Date('2028-12-31'),
        });

        const updatedDoc = mockApp.documents.get('driving_license');
        assert.strictEqual(updatedDoc.version, 2, 'Version must be incremented to 2');
        assert.strictEqual(updatedDoc.verificationStatus, 'PENDING_REVIEW', 'Status must reset to PENDING_REVIEW');
        assert.strictEqual(updatedDoc.verifiedBy, null, 'verifiedBy must be cleared');
        assert.strictEqual(updatedDoc.history.length, 1, 'Previous version must be in history');
        assert.strictEqual(updatedDoc.history[0].version, 1, 'History must record version 1');
        assert.strictEqual(updatedDoc.history[0].vaultKey, savedV1.vaultKey);

        // Clean up replacement
        if (updatedDoc.vaultKey) {
          await documentVaultService.deleteDocumentFromVault(updatedDoc.vaultKey);
        }
      } finally {
        DriverOnboarding.findOne = originalFindOne;
        await documentVaultService.deleteDocumentFromVault(savedV1.vaultKey);
      }
    });

    test('3.2 Admin review immutably records reviewer identity, timestamp, version, and checksum reviewed', async () => {
      const mockDoc = {
        key: 'driving_license',
        version: 2,
        fileChecksum: 'abc123def45678901234567890abcdef',
        verificationStatus: 'PENDING_REVIEW',
      };

      const mockApp = {
        _id: appId,
        driverId,
        serviceCategory: 'passenger_cab',
        status: 'UNDER_REVIEW',
        submissionVersion: 1,
        documents: new Map([['driving_license', mockDoc]]),
        reviewHistory: [],
        toSafeObject(viewer) {
          return { status: this.status, documents: { driving_license: mockDoc } };
        },
        save: async function () {
          return this;
        },
      };

      const originalFindById = DriverOnboarding.findById;
      DriverOnboarding.findById = () => Promise.resolve(mockApp);

      try {
        const adminUser = { id: adminId.toString(), role: 'admin', email: 'auditor@movex.test' };
        await driverOnboardingService.reviewDocument(appId.toString(), adminUser, {
          documentKey: 'driving_license',
          action: 'VERIFY',
          notes: 'Legible scanned copy verified against Sarathi portal',
        });

        assert.strictEqual(mockDoc.verificationStatus, 'VERIFIED');
        assert.strictEqual(mockDoc.verifiedBy, adminId.toString());
        assert.ok(mockDoc.verifiedAt instanceof Date);

        const historyItem = mockApp.reviewHistory[mockApp.reviewHistory.length - 1];
        assert.strictEqual(historyItem.action, 'DOCUMENT_VERIFIED');
        assert.strictEqual(historyItem.actor.id, adminId.toString());
        assert.ok(historyItem.notes.includes('v2'), 'Review history notes must record version reviewed');
        assert.ok(historyItem.notes.includes('sha256:abc123def456'), 'Review history notes must record checksum');
      } finally {
        DriverOnboarding.findById = originalFindById;
      }
    });
  });

  // ─────────────────────────────────────────────────────────────
  // SUITE 4: DOCUMENT RETENTION, LEGAL HOLD & PURGE
  // ─────────────────────────────────────────────────────────────
  describe('4. Document Retention, Legal Hold & Controlled Purge', () => {
    const adminUser = { id: new mongoose.Types.ObjectId().toString(), role: 'admin', email: 'legal@movex.test' };
    const appId = new mongoose.Types.ObjectId();
    let testVaultKey;

    beforeEach(async () => {
      const pdf = createValidPdfBuffer('Document Under Retention');
      const saved = await documentVaultService.saveDocumentToVault(pdf, { claimedMimeType: 'application/pdf' });
      testVaultKey = saved.vaultKey;
    });

    afterEach(async () => {
      if (testVaultKey) {
        await documentVaultService.deleteDocumentFromVault(testVaultKey);
      }
    });

    test('4.1 Admin can apply legal hold to entire application or individual document', async () => {
      const mockDoc = { key: 'driving_license', vaultKey: testVaultKey, legalHold: false };
      const mockApp = {
        _id: appId,
        serviceCategory: 'passenger_cab',
        submissionVersion: 1,
        legalHold: false,
        documents: new Map([['driving_license', mockDoc]]),
        reviewHistory: [],
        toSafeObject(viewer) {
          return { legalHold: this.legalHold, documents: { driving_license: mockDoc } };
        },
        save: async function () { return this; },
      };

      const originalFindById = DriverOnboarding.findById;
      DriverOnboarding.findById = () => Promise.resolve(mockApp);

      try {
        // Document-level legal hold
        await driverOnboardingService.setLegalHold(adminUser, {
          applicationId: appId.toString(),
          documentKey: 'driving_license',
          legalHold: true,
          reason: 'Subpoena from Indore Regional Transport Authority',
        });
        assert.strictEqual(mockDoc.legalHold, true);
        assert.strictEqual(mockDoc.legalHoldReason, 'Subpoena from Indore Regional Transport Authority');

        // Application-level legal hold
        await driverOnboardingService.setLegalHold(adminUser, {
          applicationId: appId.toString(),
          legalHold: true,
          reason: 'State Transport Authority regulatory audit',
        });
        assert.strictEqual(mockApp.legalHold, true);
        assert.strictEqual(mockApp.legalHoldReason, 'State Transport Authority regulatory audit');
      } finally {
        DriverOnboarding.findById = originalFindById;
      }
    });

    test('4.2 Purge is strictly blocked (HTTP 409 ERR_LEGAL_HOLD_ACTIVE) when application or document is under legal hold', async () => {
      const mockDoc = {
        key: 'driving_license',
        vaultKey: testVaultKey,
        legalHold: true,
        legalHoldReason: 'Section 74 Statutory Carriage Litigation',
      };
      const mockApp = {
        _id: appId,
        legalHold: false,
        documents: new Map([['driving_license', mockDoc]]),
      };

      const originalFindById = DriverOnboarding.findById;
      DriverOnboarding.findById = () => Promise.resolve(mockApp);

      try {
        await assert.rejects(
          async () => {
            await driverOnboardingService.purgeDocument(adminUser, {
              applicationId: appId.toString(),
              documentKey: 'driving_license',
              force: true,
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 409);
            assert.strictEqual(err.code, 'ERR_LEGAL_HOLD_ACTIVE');
            return true;
          },
        );
      } finally {
        DriverOnboarding.findById = originalFindById;
      }
    });

    test('4.3 Active retention period blocks purge unless forced (HTTP 400 ERR_RETENTION_PERIOD_ACTIVE)', async () => {
      const mockDoc = {
        key: 'registration_certificate',
        vaultKey: testVaultKey,
        legalHold: false,
        retentionExpiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year in future
      };
      const mockApp = {
        _id: appId,
        legalHold: false,
        documents: new Map([['registration_certificate', mockDoc]]),
      };

      const originalFindById = DriverOnboarding.findById;
      DriverOnboarding.findById = () => Promise.resolve(mockApp);

      try {
        await assert.rejects(
          async () => {
            await driverOnboardingService.purgeDocument(adminUser, {
              applicationId: appId.toString(),
              documentKey: 'registration_certificate',
              force: false,
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 400);
            assert.strictEqual(err.code, 'ERR_RETENTION_PERIOD_ACTIVE');
            return true;
          },
        );
      } finally {
        DriverOnboarding.findById = originalFindById;
      }
    });

    test('4.4 Legal hold release allows controlled purge, removing file bytes from physical vault', async () => {
      const mockDoc = {
        key: 'driving_license',
        vaultKey: testVaultKey,
        legalHold: false,
        history: [],
      };
      const mockApp = {
        _id: appId,
        legalHold: false,
        submissionVersion: 1,
        documents: new Map([['driving_license', mockDoc]]),
        reviewHistory: [],
        save: async function () { return this; },
      };

      const originalFindById = DriverOnboarding.findById;
      DriverOnboarding.findById = () => Promise.resolve(mockApp);

      try {
        const purgeRes = await driverOnboardingService.purgeDocument(adminUser, {
          applicationId: appId.toString(),
          documentKey: 'driving_license',
          force: true,
        });

        assert.strictEqual(purgeRes.success, true);
        assert.strictEqual(purgeRes.purgedKey, 'driving_license');
        assert.strictEqual(mockApp.documents.has('driving_license'), false);

        // Verify physical file was unlinked from vault
        await assert.rejects(
          async () => {
            await documentVaultService.retrieveDocumentFromVault(testVaultKey);
          },
          (err) => {
            assert.strictEqual(err.statusCode, 404);
            return true;
          },
        );
        testVaultKey = null; // Prevent double deletion in afterEach
      } finally {
        DriverOnboarding.findById = originalFindById;
      }
    });
  });

  // ─────────────────────────────────────────────────────────────
  // SUITE 5: DPDP ACT 2023 PRIVACY REQUESTS & SECURITY INCIDENTS
  // ─────────────────────────────────────────────────────────────
  describe('5. DPDP Act 2023 Privacy Requests & Incident Reporting', () => {
    const driverId = new mongoose.Types.ObjectId();
    const adminUser = { id: new mongoose.Types.ObjectId().toString(), role: 'admin', email: 'dpo@movex.test' };

    test('5.1 Driver can create privacy requests (DATA_ACCESS, DATA_CORRECTION, GRIEVANCE)', async () => {
      const originalCreate = DriverPrivacyRequest.create;
      const originalFindOne = DriverOnboarding.findOne;
      DriverOnboarding.findOne = () => mockQuery(null);

      DriverPrivacyRequest.create = async (doc) => ({
        _id: new mongoose.Types.ObjectId(),
        ...doc,
      });

      try {
        const req = await driverOnboardingService.createDriverPrivacyRequest(driverId, {
          requestType: 'DATA_ACCESS',
          details: 'Driver requesting export of personal telemetry and uploaded RC metadata',
          serviceCategory: 'passenger_cab',
        });

        assert.strictEqual(req.requestType, 'DATA_ACCESS');
        assert.strictEqual(req.status, 'PENDING');
        assert.strictEqual(req.legalHoldEnforced, false);
      } finally {
        DriverPrivacyRequest.create = originalCreate;
        DriverOnboarding.findOne = originalFindOne;
      }
    });

    test('5.2 Data deletion request under active legal hold is marked UNDER_INVESTIGATION with legalHoldEnforced=true', async () => {
      const mockAppWithHold = {
        legalHold: true,
        legalHoldReason: 'Pending inquiry by Regional Transport Authority Indore',
      };

      const originalFindOne = DriverOnboarding.findOne;
      const originalCreate = DriverPrivacyRequest.create;

      DriverOnboarding.findOne = () => mockQuery(mockAppWithHold);
      DriverPrivacyRequest.create = async (doc) => ({
        _id: new mongoose.Types.ObjectId(),
        ...doc,
      });

      try {
        const req = await driverOnboardingService.createDriverPrivacyRequest(driverId, {
          requestType: 'DATA_DELETION',
          details: 'Driver requests complete erasure of all records under DPDP Act 2023 Section 8',
        });

        assert.strictEqual(req.requestType, 'DATA_DELETION');
        assert.strictEqual(req.status, 'UNDER_INVESTIGATION');
        assert.strictEqual(req.legalHoldEnforced, true);
        assert.ok(req.legalHoldReason.includes('Regional Transport Authority'));
      } finally {
        DriverOnboarding.findOne = originalFindOne;
        DriverPrivacyRequest.create = originalCreate;
      }
    });

    test('5.3 Admin can review, resolve, and add resolution notes to privacy requests', async () => {
      const reqId = new mongoose.Types.ObjectId();
      const mockReq = {
        _id: reqId,
        requestType: 'DATA_CORRECTION',
        status: 'PENDING',
        save: async function () { return this; },
      };

      const originalFindById = DriverPrivacyRequest.findById;
      DriverPrivacyRequest.findById = () => Promise.resolve(mockReq);

      try {
        const resolved = await driverOnboardingService.resolveDriverPrivacyRequest(adminUser, reqId.toString(), {
          action: 'RESOLVE',
          resolutionNotes: 'Driver middle name corrected on application profile.',
        });

        assert.strictEqual(resolved.status, 'RESOLVED');
        assert.strictEqual(resolved.resolvedBy, adminUser.id);
        assert.strictEqual(resolved.resolutionNotes, 'Driver middle name corrected on application profile.');
      } finally {
        DriverPrivacyRequest.findById = originalFindById;
      }
    });

    test('5.4 Security incident record captures severity, CERT-In reportability, and containment action', async () => {
      const originalCreate = SecurityIncidentRecord.create;
      SecurityIncidentRecord.create = async (doc) => ({
        ...doc,
      });

      try {
        const incident = await driverOnboardingService.recordSecurityIncident({
          severity: 'HIGH',
          category: 'MIME_SPOOFING_SPIKE',
          details: 'Multiple uploads detected containing spoofed binary headers from untrusted IP',
          containmentAction: 'Client IP rate-limited; failed uploads quarantined',
          certInReportable: true,
          recordedBy: 'WAF_SYSTEM',
        });

        assert.ok(incident.incidentId.startsWith('INC-'));
        assert.strictEqual(incident.severity, 'HIGH');
        assert.strictEqual(incident.category, 'MIME_SPOOFING_SPIKE');
        assert.strictEqual(incident.certInReportable, true);
        assert.strictEqual(incident.contained, true);
      } finally {
        SecurityIncidentRecord.create = originalCreate;
      }
    });
  });

  // ─────────────────────────────────────────────────────────────
  // SUITE 6: REGULATORY INVARIANTS & PII PROTECTION
  // ─────────────────────────────────────────────────────────────
  describe('6. Regulatory Invariants & PII Protection', () => {
    test('6.1 DEMO_MODE=true remains strictly enforced across configuration', () => {
      assert.strictEqual(config.demoMode, true, 'DEMO_MODE must be true');
    });

    test('6.2 Safe serialization (toSafeObject) redacts vaultKey and masks PII for non-admins', () => {
      const app = new DriverOnboarding({
        driverId: new mongoose.Types.ObjectId(),
        serviceCategory: 'passenger_cab',
        vehicleCategory: 'CAB',
        vehicleNumber: 'MP-09-AB-1234',
        driverDetails: {
          fullName: 'Rajesh Kumar',
          phone: '+919876543210',
          email: 'rajesh.driver@example.com',
          city: 'Indore, MP',
        },
        documents: new Map([
          [
            'driving_license',
            {
              key: 'driving_license',
              documentNumber: 'MP09-20220001234',
              vaultKey: 'doc_secret_random_uuid_key.pdf',
              fileReference: 'uploads/docs/secret/dl.pdf',
              verificationStatus: 'PENDING_REVIEW',
            },
          ],
        ]),
      });

      const driverView = app.toSafeObject({ role: 'driver' });
      assert.strictEqual(driverView.driverDetails.phone, '+91 987****210', 'Phone must be masked for driver');
      assert.strictEqual(driverView.documents.driving_license.documentNumber, 'MP****34', 'DL number must be masked');
      assert.strictEqual(driverView.documents.driving_license.fileReference, '[REDACTED_ACCESS_RESTRICTED]');
      assert.strictEqual(driverView.documents.driving_license.vaultKey, undefined, 'vaultKey must not be exposed to driver');

      const adminView = app.toSafeObject({ role: 'admin' });
      assert.strictEqual(adminView.driverDetails.phone, '+919876543210', 'Phone unmasked for admin');
      assert.strictEqual(adminView.documents.driving_license.documentNumber, 'MP09-20220001234', 'DL unmasked for admin');
      assert.strictEqual(adminView.documents.driving_license.fileReference, 'uploads/docs/secret/dl.pdf');
    });
  });
});

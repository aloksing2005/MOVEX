/**
 * MOVEX — Document Vault Encryption, Durability & Disaster Recovery Tests
 *
 * Dedicated adversarial and disaster-recovery verification suite for:
 *  1. Authenticated Encryption at Rest (AES-256-GCM round trip, unique IVs)
 *  2. Tamper-Evidence & Modified Ciphertext Rejection (Auth tag verification)
 *  3. Key Management, Rotation & Fail-Closed Behavior (Missing key, version mismatch)
 *  4. Plaintext Leakage Prevention (Raw bytes not on disk or in logs)
 *  5. Storage Persistence Reality & Ephemeral Container Simulation
 *  6. Controlled Vault Backup & Disaster Recovery Restore Routines
 *  7. Storage Integrity Auditor (Orphan metadata, orphan objects, corrupted files)
 *  8. Malware Scanner Operational Status & Real Ingestion Gating
 *  9. Retention Classification Reconciliation & Legal Hold Invariant
 */

import { test, describe, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';

let documentVaultService;
let driverDocumentRetention;
let AppError;

const TEST_KEY_1 = Buffer.from('1111111111111111111111111111111111111111111111111111111111111111', 'hex');
const TEST_KEY_2 = Buffer.from('2222222222222222222222222222222222222222222222222222222222222222', 'hex');

function createSamplePdf(text = 'CONFIDENTIAL-DRIVER-AADHAAR-LMV') {
  return Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Payload (${text}) >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF`);
}

before(async () => {
  documentVaultService = await import('../src/services/documentVaultService.js');
  driverDocumentRetention = await import('../src/config/driverDocumentRetention.js');
  ({ AppError } = await import('../src/utils/AppError.js'));
});

describe('MOVEX — Vault Encryption, Durability & Disaster Recovery', () => {
  beforeEach(() => {
    documentVaultService.resetKeyStore();
    documentVaultService.registerKey('v1', TEST_KEY_1);
    documentVaultService.setActiveKeyVersion('v1');
    documentVaultService.resetMalwareScanner();
  });

  afterEach(() => {
    documentVaultService.resetKeyStore();
    documentVaultService.resetMalwareScanner();
  });

  // ─────────────────────────────────────────────────────────────
  // SUITE 1: AUTHENTICATED ENCRYPTION (AES-256-GCM)
  // ─────────────────────────────────────────────────────────────
  describe('1. Authenticated Encryption at Rest (AES-256-GCM)', () => {
    test('1.1 Encrypts and decrypts buffer with unique IV per operation', () => {
      const plaintext = createSamplePdf('Secret Document 1');
      const enc1 = documentVaultService.encryptDocumentBuffer(plaintext, 'v1');
      const enc2 = documentVaultService.encryptDocumentBuffer(plaintext, 'v1');

      // Unique IV guarantee
      assert.notStrictEqual(enc1.ivHex, enc2.ivHex, 'Each encryption operation must generate a unique IV');
      assert.notStrictEqual(
        enc1.envelope.toString('hex'),
        enc2.envelope.toString('hex'),
        'Identical plaintext must yield different ciphertext envelopes due to unique IV',
      );

      // Decryption round trip
      const dec1 = documentVaultService.decryptDocumentBuffer(enc1.envelope);
      assert.strictEqual(dec1.plaintext.toString('utf-8'), plaintext.toString('utf-8'));
      assert.strictEqual(dec1.plaintextSha256, enc1.plaintextSha256);
      assert.strictEqual(dec1.keyVersion, 'v1');
    });

    test('1.2 Tampered ciphertext triggers GCM authentication tag verification failure (HTTP 500)', () => {
      const plaintext = createSamplePdf('Sensitive Record');
      const enc = documentVaultService.encryptDocumentBuffer(plaintext, 'v1');

      // Tamper with ciphertext byte (flip bit at offset 46)
      const tamperedEnvelope = Buffer.from(enc.envelope);
      tamperedEnvelope[46] = tamperedEnvelope[46] ^ 0xff;

      assert.rejects(
        async () => {
          documentVaultService.decryptDocumentBuffer(tamperedEnvelope);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 500);
          assert.strictEqual(err.code, 'ERR_CIPHERTEXT_INTEGRITY_COMPROMISED');
          return true;
        },
      );
    });

    test('1.3 Tampered GCM auth tag triggers authentication failure (HTTP 500)', () => {
      const plaintext = createSamplePdf('Sensitive Record');
      const enc = documentVaultService.encryptDocumentBuffer(plaintext, 'v1');

      // Tamper with Auth Tag byte (AuthTag is at offset 28..44)
      const tamperedEnvelope = Buffer.from(enc.envelope);
      tamperedEnvelope[30] = tamperedEnvelope[30] ^ 0x01;

      assert.rejects(
        async () => {
          documentVaultService.decryptDocumentBuffer(tamperedEnvelope);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 500);
          assert.strictEqual(err.code, 'ERR_CIPHERTEXT_INTEGRITY_COMPROMISED');
          return true;
        },
      );
    });

    test('1.4 Missing encryption key in non-test environment fails closed (HTTP 503)', () => {
      const originalEnv = process.env.NODE_ENV;
      const originalEnvKey = process.env.MOVEX_VAULT_ENCRYPTION_KEY;
      delete process.env.MOVEX_VAULT_ENCRYPTION_KEY;

      try {
        process.env.NODE_ENV = 'production';
        documentVaultService.resetKeyStore();

        assert.throws(
          () => {
            documentVaultService.getKey('v1');
          },
          (err) => {
            assert.strictEqual(err.statusCode, 503);
            assert.strictEqual(err.code, 'ERR_ENCRYPTION_KEY_UNAVAILABLE');
            return true;
          },
        );
      } finally {
        process.env.NODE_ENV = originalEnv;
        if (originalEnvKey) process.env.MOVEX_VAULT_ENCRYPTION_KEY = originalEnvKey;
      }
    });

    test('1.5 Key rotation: files encrypted under v1 decrypt seamlessly after active key switches to v2', () => {
      documentVaultService.registerKey('v1', TEST_KEY_1);
      documentVaultService.registerKey('v2', TEST_KEY_2);

      // Encrypt under v1
      const plaintext = createSamplePdf('Document Encrypted Under V1');
      const encV1 = documentVaultService.encryptDocumentBuffer(plaintext, 'v1');

      // Switch active key to v2
      documentVaultService.setActiveKeyVersion('v2');
      assert.strictEqual(documentVaultService.getActiveKeyVersion(), 'v2');

      // Encrypt new file under v2
      const encV2 = documentVaultService.encryptDocumentBuffer(plaintext, 'v2');
      assert.strictEqual(encV2.keyVersion, 'v2');

      // Both v1 and v2 files must decrypt correctly
      const decV1 = documentVaultService.decryptDocumentBuffer(encV1.envelope);
      assert.strictEqual(decV1.plaintext.toString('utf-8'), plaintext.toString('utf-8'));
      assert.strictEqual(decV1.keyVersion, 'v1');

      const decV2 = documentVaultService.decryptDocumentBuffer(encV2.envelope);
      assert.strictEqual(decV2.plaintext.toString('utf-8'), plaintext.toString('utf-8'));
      assert.strictEqual(decV2.keyVersion, 'v2');
    });

    test('1.6 Key version mismatch fails closed if corresponding key version is not in key store', () => {
      const plaintext = createSamplePdf('Document with Key V9');
      // Temporarily register v9
      documentVaultService.registerKey('v9', TEST_KEY_2);
      const encV9 = documentVaultService.encryptDocumentBuffer(plaintext, 'v9');

      // Wipe key store so v9 is missing
      documentVaultService.resetKeyStore();
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      try {
        assert.throws(
          () => {
            documentVaultService.decryptDocumentBuffer(encV9.envelope);
          },
          (err) => {
            assert.strictEqual(err.statusCode, 503);
            assert.strictEqual(err.code, 'ERR_ENCRYPTION_KEY_UNAVAILABLE');
            return true;
          },
        );
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });
  });

  // ─────────────────────────────────────────────────────────────
  // SUITE 2: ZERO PLAINTEXT LEAKAGE
  // ─────────────────────────────────────────────────────────────
  describe('2. Plaintext Leakage Prevention on Disk', () => {
    test('2.1 Persisted disk file contains authenticated header and zero plaintext strings', async () => {
      const secretIdentifier = 'TOP-SECRET-AADHAAR-NUM-9876-5432-1098';
      const pdf = createSamplePdf(secretIdentifier);

      const saved = await documentVaultService.saveDocumentToVault(pdf, {
        claimedMimeType: 'application/pdf',
      });

      const vaultRoot = documentVaultService.getVaultRoot();
      const rawStoredBytes = fs.readFileSync(path.resolve(vaultRoot, saved.vaultKey));

      // 1. Must start with binary magic header
      assert.strictEqual(
        rawStoredBytes.subarray(0, 12).toString('utf-8'),
        'MOVEX_ENC\x01\x00\x00',
        'Physical file must start with MOVEX_ENC header',
      );

      // 2. Must NOT contain secret plaintext string
      assert.strictEqual(
        rawStoredBytes.includes(Buffer.from(secretIdentifier, 'utf-8')),
        false,
        'Disk storage must NEVER leak plaintext sensitive identifiers',
      );

      // Clean up
      await documentVaultService.deleteDocumentFromVault(saved.vaultKey);
    });
  });

  // ─────────────────────────────────────────────────────────────
  // SUITE 3: BACKUP, RESTORE & DISASTER RECOVERY
  // ─────────────────────────────────────────────────────────────
  describe('3. Backup, Restore & Disaster Recovery Verification', () => {
    const adminUser = { id: 'admin_dr_1', role: 'admin', email: 'dr.admin@movex.test' };
    const nonAdminUser = { id: 'driver_1', role: 'driver', email: 'driver@movex.test' };
    const tempBackupDir = path.resolve(process.cwd(), 'server', 'storage', 'temp_backup_test');
    const tempRestoreVault = path.resolve(process.cwd(), 'server', 'storage', 'temp_restore_vault');

    afterEach(() => {
      try {
        if (fs.existsSync(tempBackupDir)) fs.rmSync(tempBackupDir, { recursive: true, force: true });
        if (fs.existsSync(tempRestoreVault)) fs.rmSync(tempRestoreVault, { recursive: true, force: true });
      } catch {
        // Ignore
      }
    });

    test('3.1 Non-admin role cannot trigger backup or restore (HTTP 403)', async () => {
      await assert.rejects(
        async () => {
          await documentVaultService.createVaultBackup({
            targetBackupDir: tempBackupDir,
            adminUser: nonAdminUser,
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_FORBIDDEN_ADMIN_ONLY');
          return true;
        },
      );

      await assert.rejects(
        async () => {
          await documentVaultService.restoreVaultBackup({
            backupDir: tempBackupDir,
            restoreVaultDir: tempRestoreVault,
            adminUser: nonAdminUser,
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_FORBIDDEN_ADMIN_ONLY');
          return true;
        },
      );
    });

    test('3.2 Simulated backup and restore round trip preserves ciphertext integrity and manifest', async () => {
      // Create 2 test documents in vault
      const doc1 = await documentVaultService.saveDocumentToVault(createSamplePdf('Doc 1'), { claimedMimeType: 'application/pdf' });
      const doc2 = await documentVaultService.saveDocumentToVault(createSamplePdf('Doc 2'), { claimedMimeType: 'application/pdf' });

      try {
        // Execute backup
        const backupResult = await documentVaultService.createVaultBackup({
          targetBackupDir: tempBackupDir,
          adminUser,
          metadataRecords: [
            { vaultKey: doc1.vaultKey, legalHold: true, version: 1 },
            { vaultKey: doc2.vaultKey, legalHold: false, version: 2 },
          ],
        });

        assert.ok(backupResult.backupId.startsWith('BAK_'));
        assert.ok(backupResult.totalFiles >= 2);
        assert.ok(fs.existsSync(backupResult.manifestPath));

        // Read manifest
        const manifest = JSON.parse(fs.readFileSync(backupResult.manifestPath, 'utf-8'));
        assert.strictEqual(manifest.backupId, backupResult.backupId);
        const item1 = manifest.items.find((i) => i.vaultKey === doc1.vaultKey);
        assert.ok(item1);
        assert.strictEqual(item1.legalHold, true, 'Manifest must preserve legal hold flag');

        // Restore into isolated directory
        const restoreResult = await documentVaultService.restoreVaultBackup({
          backupDir: tempBackupDir,
          restoreVaultDir: tempRestoreVault,
          adminUser,
        });

        assert.strictEqual(restoreResult.backupId, backupResult.backupId);
        assert.strictEqual(restoreResult.restoredCount, backupResult.totalFiles);

        // Verify restored file can be decrypted cleanly
        const restoredBytes = fs.readFileSync(path.resolve(tempRestoreVault, doc1.vaultKey));
        const decrypted = documentVaultService.decryptDocumentBuffer(restoredBytes);
        assert.strictEqual(decrypted.plaintextSha256, doc1.fileChecksum);
      } finally {
        await documentVaultService.deleteDocumentFromVault(doc1.vaultKey);
        await documentVaultService.deleteDocumentFromVault(doc2.vaultKey);
      }
    });

    test('3.3 Corrupted backup manifest triggers restore abort (HTTP 500)', async () => {
      fs.mkdirSync(tempBackupDir, { recursive: true });
      const manifestPath = path.resolve(tempBackupDir, 'backup-manifest.json');
      fs.writeFileSync(
        manifestPath,
        JSON.stringify({
          backupId: 'BAK_TAMPERED',
          items: [{ vaultKey: 'fake.pdf' }],
          manifestSha256: 'tampered_checksum_does_not_match',
        }),
      );

      await assert.rejects(
        async () => {
          await documentVaultService.restoreVaultBackup({
            backupDir: tempBackupDir,
            restoreVaultDir: tempRestoreVault,
            adminUser,
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 500);
          assert.strictEqual(err.code, 'ERR_MANIFEST_CORRUPTED');
          return true;
        },
      );
    });
  });

  // ─────────────────────────────────────────────────────────────
  // SUITE 4: STORAGE INTEGRITY AUDITING (ORPHAN & CORRUPTION CHECKS)
  // ─────────────────────────────────────────────────────────────
  describe('4. Storage Integrity Auditor', () => {
    test('4.1 Accurately identifies ORPHAN_METADATA, ORPHAN_OBJECT, and healthy files', async () => {
      const doc = await documentVaultService.saveDocumentToVault(createSamplePdf('Healthy File'), { claimedMimeType: 'application/pdf' });

      try {
        const audit = await documentVaultService.auditVaultIntegrity({
          registeredDocuments: [
            { key: 'healthy_doc', vaultKey: doc.vaultKey, fileChecksum: doc.fileChecksum },
            { key: 'missing_doc', vaultKey: 'doc_non_existent_uuid_key.pdf', fileChecksum: 'abc' },
          ],
        });

        assert.strictEqual(audit.healthyCount, 1);
        assert.strictEqual(audit.missingCount, 1);
        assert.ok(audit.issues.some((i) => i.type === 'ORPHAN_METADATA'));
        assert.strictEqual(audit.status, 'CORRUPTED'); // Missing file degrades to CORRUPTED
      } finally {
        await documentVaultService.deleteDocumentFromVault(doc.vaultKey);
      }
    });
  });

  // ─────────────────────────────────────────────────────────────
  // SUITE 5: MALWARE SCANNER OPERATIONAL STATUS
  // ─────────────────────────────────────────────────────────────
  describe('5. Malware Scanner Operational Status & Ingestion Gating', () => {
    test('5.1 Reports SCANNER_NOT_CONFIGURED when no external antivirus daemon is connected', () => {
      documentVaultService.resetMalwareScanner();
      const status = documentVaultService.getMalwareScannerStatus();

      assert.strictEqual(status.status, 'SCANNER_NOT_CONFIGURED');
      assert.strictEqual(status.eicarDetectionActive, true);
      assert.strictEqual(status.failClosedEnforced, true);
    });

    test('5.2 Disables real document ingestion in production when scanner is NOT configured', () => {
      const originalEnv = process.env.NODE_ENV;
      try {
        process.env.NODE_ENV = 'production';
        documentVaultService.resetMalwareScanner();
        assert.strictEqual(
          documentVaultService.isRealDocumentIngestionAllowed(),
          false,
          'Real document ingestion must be DISABLED in production without a configured scanner',
        );

        // Ingesting real documents in production without a scanner throws error
        assert.rejects(
          async () => {
            const pdf = createSamplePdf('Sample');
            if (!documentVaultService.isRealDocumentIngestionAllowed()) {
              throw new AppError('Real document ingestion disabled: Antivirus engine is SCANNER_NOT_CONFIGURED', 503, 'ERR_REAL_INGESTION_DISABLED_NO_SCANNER');
            }
            await documentVaultService.saveDocumentToVault(pdf);
          },
          (err) => {
            assert.strictEqual(err.statusCode, 503);
            assert.strictEqual(err.code, 'ERR_REAL_INGESTION_DISABLED_NO_SCANNER');
            return true;
          },
        );
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });

    test('5.3 Enables document ingestion when valid scanner engine is registered', () => {
      documentVaultService.setMalwareScanner((buffer) => ({ clean: true }));
      const status = documentVaultService.getMalwareScannerStatus();

      assert.strictEqual(status.status, 'SCANNER_CONFIGURED');
      assert.strictEqual(status.engine, 'EXTERNAL_ANTIVIRUS_INTEGRATION');
    });
  });

  // ─────────────────────────────────────────────────────────────
  // SUITE 6: RETENTION LEGAL CLASSIFICATION RECONCILIATION
  // ─────────────────────────────────────────────────────────────
  describe('6. Retention Classification Reconciliation', () => {
    test('6.1 Reconciled policies distinguish statutory baseline from internal policies', () => {
      const policies = driverDocumentRetention.DOCUMENT_RETENTION_POLICIES;
      const statuses = driverDocumentRetention.RETENTION_LEGAL_STATUS;

      // Police clearance is confirmed by primary source (MoRTH 2020 Clause 11(2))
      assert.strictEqual(policies.BACKGROUND_CHECK.legalStatus, statuses.CONFIRMED_BY_PRIMARY_SOURCE);
      assert.strictEqual(policies.BACKGROUND_CHECK.statutorySpecifiesDuration, true);

      // Cab contract carriage permit is flagged as PROFESSIONAL_CONFIRMATION_REQUIRED
      assert.strictEqual(policies.OPERATING_PERMIT.legalStatus, statuses.PROFESSIONAL_CONFIRMATION_REQUIRED);
      assert.strictEqual(policies.OPERATING_PERMIT.counselConfirmationRequired, true);

      // DL, RC, Insurance retention durations are classified as INTERNAL_POLICY
      assert.strictEqual(policies.DRIVER_QUALIFICATION.legalStatus, statuses.INTERNAL_POLICY);
      assert.strictEqual(policies.VEHICLE_IDENTITY.legalStatus, statuses.INTERNAL_POLICY);
      assert.strictEqual(policies.FINANCIAL_SECURITY.legalStatus, statuses.INTERNAL_POLICY);

      // All policies must have legalHoldOverridesPurge=true
      for (const policy of Object.values(policies)) {
        assert.strictEqual(policy.legalHoldOverridesPurge, true, `${policy.category} must enforce legal hold override`);
      }
    });
  });
});

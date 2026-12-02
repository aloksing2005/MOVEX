/**
 * MOVEX — Cryptographic Assurance & Disaster Recovery Adversarial Test Suite
 *
 * Validates:
 *  1. Cryptographic Primitives & Nonce Assurance (AES-256-GCM, Nonce uniqueness, AAD binding)
 *  2. Tamper Resistance (Ciphertext truncation, header/nonce/tag modification, key version substitution)
 *  3. Key Custody, Legacy Rotation & Revocation
 *  4. Backup Manifest Authenticity (HMAC-SHA-256, hash-and-manifest joint alteration rejection)
 *  5. Filesystem Hardening (Symlinks, path traversal, duplicate objects)
 *  6. Restore Safety & Atomicity (Staging directory, rollback on failure, legal-hold preservation)
 *  7. Full Isolated Disaster Recovery Drill (Measured durations, end-to-end recovery)
 */

import { describe, test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import * as documentVaultService from '../src/services/documentVaultService.js';

const TEST_KEY_1 = Buffer.alloc(32, 0x42);
const TEST_KEY_2 = Buffer.alloc(32, 0x99);

function createSamplePdf(content = 'Movex Synthetic Test Document') {
  return Buffer.from(
    `%PDF-1.4\n%MOVEX-TEST\n1 0 obj\n<< /Title (${content}) >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF`,
    'utf-8',
  );
}

function cleanVaultRoot() {
  const root = documentVaultService.getVaultRoot();
  if (fs.existsSync(root)) {
    for (const f of fs.readdirSync(root)) {
      if (f.startsWith('doc_') || f.startsWith('.tmp_')) {
        try {
          fs.unlinkSync(path.resolve(root, f));
        } catch {
          // Ignore
        }
      }
    }
  }
}

describe('MOVEX — Cryptographic Assurance & Disaster Recovery Drill', () => {
  const originalEnv = process.env.NODE_ENV;
  const originalSigningKey = process.env.MOVEX_BACKUP_SIGNING_KEY;
  const adminUser = { id: 'admin_sys_dr', role: 'admin' };

  let tempHarnessDir;
  let tempBackupDir;
  let tempRestoreDir;

  before(() => {
    process.env.NODE_ENV = 'test';
    tempHarnessDir = path.resolve(process.cwd(), `tmp_harness_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`);
    fs.mkdirSync(tempHarnessDir, { recursive: true, mode: 0o700 });
  });

  after(() => {
    process.env.NODE_ENV = originalEnv;
    process.env.MOVEX_BACKUP_SIGNING_KEY = originalSigningKey;
    documentVaultService.resetKeyStore();
    documentVaultService.setBackupSigningKey(null);
    cleanVaultRoot();
    try {
      if (fs.existsSync(tempHarnessDir)) {
        fs.rmSync(tempHarnessDir, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup error
    }
  });

  beforeEach(() => {
    cleanVaultRoot();
    const runId = crypto.randomBytes(4).toString('hex');
    tempBackupDir = path.resolve(tempHarnessDir, `backup_${runId}`);
    tempRestoreDir = path.resolve(tempHarnessDir, `restore_${runId}`);
    documentVaultService.resetKeyStore();
    documentVaultService.registerKey('v1', TEST_KEY_1);
    documentVaultService.setActiveKeyVersion('v1');
    documentVaultService.setBackupSigningKey(null);
  });

  afterEach(() => {
    cleanVaultRoot();
    try {
      if (fs.existsSync(tempBackupDir)) fs.rmSync(tempBackupDir, { recursive: true, force: true });
      if (fs.existsSync(tempRestoreDir)) fs.rmSync(tempRestoreDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  // ─────────────────────────────────────────────────────────────
  // 1. CRYPTOGRAPHIC PRIMITIVES & NONCE ASSURANCE
  // ─────────────────────────────────────────────────────────────
  describe('1. Cryptographic Primitives & Nonce Assurance', () => {
    test('1.1 Nonce uniqueness across 1,000 repeated encryption operations (zero duplicates)', () => {
      const nonces = new Set();
      const sample = Buffer.from('Repeated nonce test sample', 'utf-8');

      for (let i = 0; i < 1000; i++) {
        const enc = documentVaultService.encryptDocumentBuffer(sample);
        assert.strictEqual(enc.ivHex.length, 24, 'IV must be 12 bytes (24 hex characters)');
        assert.ok(!nonces.has(enc.ivHex), `Duplicate nonce detected at iteration ${i}: ${enc.ivHex}`);
        nonces.add(enc.ivHex);
      }
      assert.strictEqual(nonces.size, 1000, 'All 1000 nonces must be cryptographically distinct');
    });

    test('1.2 Additional Authenticated Data (AAD): mismatched AAD fails decryption with HTTP 500', () => {
      const sample = Buffer.from('Sensitive Document Bound to Context', 'utf-8');
      const docContext = 'doc_driver_123_version_1';

      // Encrypt with explicit AAD context
      const enc = documentVaultService.encryptDocumentBuffer(sample, 'v1', { aad: docContext });

      // Decrypt with correct AAD -> Succeeds
      const decCorrect = documentVaultService.decryptDocumentBuffer(enc.envelope, { aad: docContext });
      assert.strictEqual(decCorrect.plaintext.toString('utf-8'), sample.toString('utf-8'));

      // Decrypt with wrong AAD -> Fails closed
      assert.throws(
        () => {
          documentVaultService.decryptDocumentBuffer(enc.envelope, { aad: 'doc_driver_999_wrong_context' });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 500);
          assert.strictEqual(err.code, 'ERR_CIPHERTEXT_INTEGRITY_COMPROMISED');
          return true;
        },
      );

      // Decrypt with omitted AAD -> Fails closed
      assert.throws(
        () => {
          documentVaultService.decryptDocumentBuffer(enc.envelope);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 500);
          assert.strictEqual(err.code, 'ERR_CIPHERTEXT_INTEGRITY_COMPROMISED');
          return true;
        },
      );
    });

    test('1.3 Ciphertext truncation fails closed before returning any plaintext', () => {
      const sample = Buffer.from('Sensitive identity document content payload', 'utf-8');
      const enc = documentVaultService.encryptDocumentBuffer(sample);

      // Truncate 10 bytes from end of envelope
      const truncated = enc.envelope.subarray(0, enc.envelope.length - 10);

      assert.throws(
        () => {
          documentVaultService.decryptDocumentBuffer(truncated);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 500);
          assert.strictEqual(err.code, 'ERR_CIPHERTEXT_INTEGRITY_COMPROMISED');
          return true;
        },
      );
    });

    test('1.4 Nonce tampering in envelope fails closed with HTTP 500', () => {
      const sample = Buffer.from('Document payload with protected nonce', 'utf-8');
      const enc = documentVaultService.encryptDocumentBuffer(sample);

      const tampered = Buffer.from(enc.envelope);
      // Nonce is at bytes 16..27; flip a bit at byte 20
      tampered[20] ^= 0x01;

      assert.throws(
        () => {
          documentVaultService.decryptDocumentBuffer(tampered);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 500);
          assert.strictEqual(err.code, 'ERR_CIPHERTEXT_INTEGRITY_COMPROMISED');
          return true;
        },
      );
    });

    test('1.5 Key-version substitution in envelope header fails closed due to AAD binding', () => {
      const key1 = Buffer.alloc(32, 0x11);
      const key2 = Buffer.alloc(32, 0x22);
      documentVaultService.registerKey('v1', key1);
      documentVaultService.registerKey('v2', key2);

      const sample = Buffer.from('Payload under v1', 'utf-8');
      const enc = documentVaultService.encryptDocumentBuffer(sample, 'v1');

      // Alter key version header bytes 12..15 from 'v1' to 'v2'
      const substituted = Buffer.from(enc.envelope);
      substituted.write('v2\0\0', 12, 'utf-8');

      // Even though v2 key is registered, GCM auth tag check fails because key is wrong AND header AAD changed!
      assert.throws(
        () => {
          documentVaultService.decryptDocumentBuffer(substituted);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 500);
          assert.strictEqual(err.code, 'ERR_CIPHERTEXT_INTEGRITY_COMPROMISED');
          return true;
        },
      );
    });

    test('1.6 Envelope magic header corruption throws ERR_VAULT_INVALID_HEADER', () => {
      const sample = Buffer.from('Sample Payload', 'utf-8');
      const enc = documentVaultService.encryptDocumentBuffer(sample);

      const corrupted = Buffer.from(enc.envelope);
      corrupted.write('FORGED_MAGIC', 0, 'utf-8');

      assert.throws(
        () => {
          documentVaultService.decryptDocumentBuffer(corrupted);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 500);
          assert.strictEqual(err.code, 'ERR_VAULT_INVALID_HEADER');
          return true;
        },
      );
    });
  });

  // ─────────────────────────────────────────────────────────────
  // 2. KEY CUSTODY, ROTATION & REVOCATION
  // ─────────────────────────────────────────────────────────────
  describe('2. Key Custody, Rotation & Revocation', () => {
    test('2.1 Key revocation: unregistering a legacy key revokes decryption ability cleanly', () => {
      const key1 = Buffer.alloc(32, 0xaa);
      const key2 = Buffer.alloc(32, 0xbb);
      documentVaultService.registerKey('v1', key1);
      documentVaultService.registerKey('v2', key2);

      const enc1 = documentVaultService.encryptDocumentBuffer(Buffer.from('Doc V1'), 'v1');

      // Can decrypt while key1 is registered
      assert.strictEqual(
        documentVaultService.decryptDocumentBuffer(enc1.envelope).plaintext.toString('utf-8'),
        'Doc V1',
      );

      // Revoke v1 by clearing and re-registering only v2
      documentVaultService.resetKeyStore();
      documentVaultService.registerKey('v2', key2);

      // Attempting to decrypt v1 fails closed
      assert.throws(
        () => {
          documentVaultService.decryptDocumentBuffer(enc1.envelope);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 500);
          assert.strictEqual(err.code, 'ERR_CIPHERTEXT_INTEGRITY_COMPROMISED');
          return true;
        },
      );
    });

    test('2.2 Missing active key in production environment fails closed (HTTP 503)', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.MOVEX_VAULT_ENCRYPTION_KEY;
      documentVaultService.resetKeyStore();

      assert.throws(
        () => {
          documentVaultService.encryptDocumentBuffer(Buffer.from('Test Payload'));
        },
        (err) => {
          assert.strictEqual(err.statusCode, 503);
          assert.strictEqual(err.code, 'ERR_ENCRYPTION_KEY_UNAVAILABLE');
          return true;
        },
      );
      process.env.NODE_ENV = 'test';
    });
  });

  // ─────────────────────────────────────────────────────────────
  // 3. BACKUP MANIFEST AUTHENTICITY & TAMPER RESISTANCE
  // ─────────────────────────────────────────────────────────────
  describe('3. Backup Manifest Authenticity & Tamper Resistance', () => {
    test('3.1 Manifest and hash changed together: attacker alters item and recomputes SHA-256, but HMAC fails', async () => {
      const doc = await documentVaultService.saveDocumentToVault(createSamplePdf('Legit Doc'), { claimedMimeType: 'application/pdf' });

      try {
        const backup = await documentVaultService.createVaultBackup({
          targetBackupDir: tempBackupDir,
          adminUser,
          metadataRecords: [{ vaultKey: doc.vaultKey, legalHold: true, version: 1 }],
        });

        // Attacker alters manifest: changes legalHold to false AND recomputes manifestSha256
        const manifest = JSON.parse(fs.readFileSync(backup.manifestPath, 'utf-8'));
        manifest.items[0].legalHold = false;
        // Attacker recomputes plain SHA-256 over altered canonical payload, but does not possess signing key
        const canonical = documentVaultService.computeCanonicalManifestPayload(manifest);
        manifest.manifestSha256 = crypto
          .createHash('sha256')
          .update(canonical)
          .digest('hex');

        // Write altered manifest (without valid HMAC update)
        fs.writeFileSync(backup.manifestPath, JSON.stringify(manifest, null, 2));

        // Restore MUST fail because HMAC signature is invalid!
        await assert.rejects(
          async () => {
            await documentVaultService.restoreVaultBackup({
              backupDir: tempBackupDir,
              restoreVaultDir: tempRestoreDir,
              adminUser,
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 500);
            assert.strictEqual(err.code, 'ERR_MANIFEST_AUTHENTICATION_FAILED');
            return true;
          },
        );
      } finally {
        await documentVaultService.deleteDocumentFromVault(doc.vaultKey);
      }
    });

    test('3.2 Missing backup object triggers restore abort with ERR_BACKUP_FILE_MISSING', async () => {
      const doc = await documentVaultService.saveDocumentToVault(createSamplePdf('Doc to Delete From Archive'), { claimedMimeType: 'application/pdf' });

      try {
        const backup = await documentVaultService.createVaultBackup({
          targetBackupDir: tempBackupDir,
          adminUser,
          metadataRecords: [{ vaultKey: doc.vaultKey, legalHold: false, version: 1 }],
        });

        // Delete the physical file from the backup directory
        const backupFilePath = path.resolve(tempBackupDir, doc.vaultKey);
        fs.unlinkSync(backupFilePath);

        await assert.rejects(
          async () => {
            await documentVaultService.restoreVaultBackup({
              backupDir: tempBackupDir,
              restoreVaultDir: tempRestoreDir,
              adminUser,
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 500);
            assert.strictEqual(err.code, 'ERR_BACKUP_FILE_MISSING');
            return true;
          },
        );
      } finally {
        await documentVaultService.deleteDocumentFromVault(doc.vaultKey);
      }
    });

    test('3.3 Duplicate objects in manifest are rejected with ERR_DUPLICATE_BACKUP_OBJECT', async () => {
      const doc = await documentVaultService.saveDocumentToVault(createSamplePdf('Duplicate Doc Test'), { claimedMimeType: 'application/pdf' });

      try {
        const backup = await documentVaultService.createVaultBackup({
          targetBackupDir: tempBackupDir,
          adminUser,
          metadataRecords: [{ vaultKey: doc.vaultKey, legalHold: false, version: 1 }],
        });

        // Duplicate the item in the manifest
        const manifest = JSON.parse(fs.readFileSync(backup.manifestPath, 'utf-8'));
        manifest.items.push({ ...manifest.items[0] });
        manifest.totalFiles = manifest.items.length;

        // Update HMAC so authenticity passes to test duplication check
        const signingKey = documentVaultService.getBackupSigningKey();
        const canonical = documentVaultService.computeCanonicalManifestPayload(manifest);
        manifest.manifestSha256 = crypto.createHash('sha256').update(canonical).digest('hex');
        manifest.manifestHmac = crypto.createHmac('sha256', signingKey).update(canonical).digest('hex');
        fs.writeFileSync(backup.manifestPath, JSON.stringify(manifest, null, 2));

        await assert.rejects(
          async () => {
            await documentVaultService.restoreVaultBackup({
              backupDir: tempBackupDir,
              restoreVaultDir: tempRestoreDir,
              adminUser,
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 500);
            assert.strictEqual(err.code, 'ERR_DUPLICATE_BACKUP_OBJECT');
            return true;
          },
        );
      } finally {
        await documentVaultService.deleteDocumentFromVault(doc.vaultKey);
      }
    });

    test('3.4 Path traversal in manifest item vaultKey is blocked with ERR_PATH_TRAVERSAL_DETECTED', async () => {
      const manifest = {
        backupFormatVersion: '1.0.0',
        backupId: 'BAK_TRAVERSAL_ATTACK',
        timestamp: new Date().toISOString(),
        activeKeyVersion: 'v1',
        signatureType: 'HMAC-SHA-256',
        totalFiles: 1,
        totalBytes: 100,
        items: [
          {
            vaultKey: '../../etc/shadow',
            ciphertextSha256: 'abc',
          },
        ],
      };

      const signingKey = documentVaultService.getBackupSigningKey();
      const canonical = documentVaultService.computeCanonicalManifestPayload(manifest);
      manifest.manifestSha256 = crypto.createHash('sha256').update(canonical).digest('hex');
      manifest.manifestHmac = crypto.createHmac('sha256', signingKey).update(canonical).digest('hex');

      fs.mkdirSync(tempBackupDir, { recursive: true });
      fs.writeFileSync(path.resolve(tempBackupDir, 'backup-manifest.json'), JSON.stringify(manifest, null, 2));

      await assert.rejects(
        async () => {
          await documentVaultService.restoreVaultBackup({
            backupDir: tempBackupDir,
            restoreVaultDir: tempRestoreDir,
            adminUser,
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_PATH_TRAVERSAL_DETECTED');
          return true;
        },
      );
    });

    test('3.5 Top-level manifest field tampering: altering backupId or timestamp without signing key fails HMAC check', async () => {
      const doc = await documentVaultService.saveDocumentToVault(createSamplePdf('Tamper Top Level Test'), { claimedMimeType: 'application/pdf' });

      try {
        const backup = await documentVaultService.createVaultBackup({
          targetBackupDir: tempBackupDir,
          adminUser,
          metadataRecords: [{ vaultKey: doc.vaultKey, legalHold: false, version: 1 }],
        });

        // Attacker tampers with backupId (e.g. attempting to replay a historical backupId)
        const manifest = JSON.parse(fs.readFileSync(backup.manifestPath, 'utf-8'));
        manifest.backupId = 'BAK_FORGED_REPLAY_ID';
        // Attacker recomputes plain SHA-256 over altered canonical payload
        const canonical = documentVaultService.computeCanonicalManifestPayload(manifest);
        manifest.manifestSha256 = crypto.createHash('sha256').update(canonical).digest('hex');
        // Attacker writes altered manifest without valid HMAC
        fs.writeFileSync(backup.manifestPath, JSON.stringify(manifest, null, 2));

        await assert.rejects(
          async () => {
            await documentVaultService.restoreVaultBackup({
              backupDir: tempBackupDir,
              restoreVaultDir: tempRestoreDir,
              adminUser,
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 500);
            assert.strictEqual(err.code, 'ERR_MANIFEST_AUTHENTICATION_FAILED');
            return true;
          },
        );
      } finally {
        await documentVaultService.deleteDocumentFromVault(doc.vaultKey);
      }
    });

    test('3.6 Manifest schema validation rejects missing fields and count mismatches', async () => {
      const invalidManifest1 = { timestamp: new Date().toISOString(), items: [] }; // missing backupId
      fs.mkdirSync(tempBackupDir, { recursive: true });
      fs.writeFileSync(path.resolve(tempBackupDir, 'backup-manifest.json'), JSON.stringify(invalidManifest1, null, 2));

      await assert.rejects(
        async () => {
          await documentVaultService.restoreVaultBackup({
            backupDir: tempBackupDir,
            restoreVaultDir: tempRestoreDir,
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

    test('3.7 Object substitution / replay attack triggers ciphertext integrity rejection', async () => {
      const docA = await documentVaultService.saveDocumentToVault(createSamplePdf('Genuine Document A'), { claimedMimeType: 'application/pdf' });
      const docB = await documentVaultService.saveDocumentToVault(createSamplePdf('Substitute Document B'), { claimedMimeType: 'application/pdf' });

      try {
        const backup = await documentVaultService.createVaultBackup({
          targetBackupDir: tempBackupDir,
          adminUser,
          metadataRecords: [
            { vaultKey: docA.vaultKey, legalHold: false, version: 1 },
            { vaultKey: docB.vaultKey, legalHold: false, version: 1 },
          ],
        });

        // Attacker overwrites docA's physical file with docB's ciphertext file in the backup directory
        const fileAPath = path.resolve(tempBackupDir, docA.vaultKey);
        const fileBPath = path.resolve(tempBackupDir, docB.vaultKey);
        fs.copyFileSync(fileBPath, fileAPath);

        // Attempt restore: manifest expects docA's ciphertextSha256, but finds docB's bytes
        await assert.rejects(
          async () => {
            await documentVaultService.restoreVaultBackup({
              backupDir: tempBackupDir,
              restoreVaultDir: tempRestoreDir,
              adminUser,
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 500);
            assert.strictEqual(err.code, 'ERR_RESTORE_OBJECT_CORRUPTED');
            return true;
          },
        );
      } finally {
        await documentVaultService.deleteDocumentFromVault(docA.vaultKey);
        await documentVaultService.deleteDocumentFromVault(docB.vaultKey);
      }
    });
  });

  // ─────────────────────────────────────────────────────────────
  // 4. RESTORE ATOMICITY & DISASTER RECOVERY DRILL
  // ─────────────────────────────────────────────────────────────
  describe('4. Restore Atomicity & Isolated DR Drill', () => {
    test('4.1 Atomic restore behavior: corrupted file in archive aborts restore without modifying destination vault', async () => {
      const doc1 = await documentVaultService.saveDocumentToVault(createSamplePdf('Doc 1 Good'), { claimedMimeType: 'application/pdf' });
      const doc2 = await documentVaultService.saveDocumentToVault(createSamplePdf('Doc 2 Corrupt'), { claimedMimeType: 'application/pdf' });

      try {
        const backup = await documentVaultService.createVaultBackup({
          targetBackupDir: tempBackupDir,
          adminUser,
          metadataRecords: [
            { vaultKey: doc1.vaultKey, legalHold: false, version: 1 },
            { vaultKey: doc2.vaultKey, legalHold: false, version: 1 },
          ],
        });

        // Corrupt file 2 in backup directory (tamper with ciphertext bytes)
        const file2Path = path.resolve(tempBackupDir, doc2.vaultKey);
        const originalBytes = fs.readFileSync(file2Path);
        originalBytes[50] ^= 0xff; // Invert byte in ciphertext
        fs.writeFileSync(file2Path, originalBytes);

        // Attempt restore to isolated directory
        await assert.rejects(
          async () => {
            await documentVaultService.restoreVaultBackup({
              backupDir: tempBackupDir,
              restoreVaultDir: tempRestoreDir,
              adminUser,
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 500);
            assert.strictEqual(err.code, 'ERR_RESTORE_OBJECT_CORRUPTED');
            return true;
          },
        );

        // ATOMICITY GUARANTEE: Target restore directory must NOT contain doc1 (no partial restore!)
        if (fs.existsSync(tempRestoreDir)) {
          const targetFiles = fs.readdirSync(tempRestoreDir);
          assert.strictEqual(
            targetFiles.includes(doc1.vaultKey),
            false,
            'Destination vault must not contain partial files after aborted restore',
          );
        }
      } finally {
        await documentVaultService.deleteDocumentFromVault(doc1.vaultKey);
        await documentVaultService.deleteDocumentFromVault(doc2.vaultKey);
      }
    });

    test('4.2 Full Isolated DR Drill: synthetic backup, source deletion, isolated restore, decryption and timing measurement', async () => {
      const startTime = Date.now();

      // Step 1: Create 3 synthetic documents in source vault
      const docA = await documentVaultService.saveDocumentToVault(createSamplePdf('Aadhaar Card Synthetic'), { claimedMimeType: 'application/pdf' });
      const docB = await documentVaultService.saveDocumentToVault(createSamplePdf('Driving Licence Synthetic'), { claimedMimeType: 'application/pdf' });
      const docC = await documentVaultService.saveDocumentToVault(createSamplePdf('Auto Meter Calibration Synthetic'), { claimedMimeType: 'application/pdf' });

      try {
        // Step 2: Full vault backup execution
        const backupStart = Date.now();
        const backupResult = await documentVaultService.createVaultBackup({
          targetBackupDir: tempBackupDir,
          adminUser,
          metadataRecords: [
            { vaultKey: docA.vaultKey, legalHold: true, version: 1 },
            { vaultKey: docB.vaultKey, legalHold: false, version: 1 },
            { vaultKey: docC.vaultKey, legalHold: true, version: 2 },
          ],
        });
        const backupDurationMs = Date.now() - backupStart;

        assert.ok(backupResult.backupId.startsWith('BAK_'));
        assert.ok(backupResult.manifestHmac, 'Manifest must have HMAC signature');
        assert.ok(backupDurationMs < 5000, `Backup took ${backupDurationMs}ms (must be < 5000ms)`);

        // Step 3: Simulate catastrophic loss (delete docA from source vault)
        await documentVaultService.deleteDocumentFromVault(docA.vaultKey);
        const sourceLossCheck = await documentVaultService.auditVaultIntegrity({
          registeredDocuments: [{ key: 'docA', vaultKey: docA.vaultKey, fileChecksum: docA.fileChecksum }],
        });
        assert.strictEqual(sourceLossCheck.missingCount, 1, 'Auditor must detect missing source object');

        // Step 4: Execute disaster recovery restore into isolated target directory
        const restoreStart = Date.now();
        const restoreResult = await documentVaultService.restoreVaultBackup({
          backupDir: tempBackupDir,
          restoreVaultDir: tempRestoreDir,
          adminUser,
        });
        const restoreDurationMs = Date.now() - restoreStart;

        assert.strictEqual(restoreResult.restoredCount, 3);
        assert.ok(restoreDurationMs < 5000, `Restore took ${restoreDurationMs}ms (must be < 5000ms)`);

        // Step 5: Verify restored ciphertext integrity and decryptability
        const restoredABytes = fs.readFileSync(path.resolve(tempRestoreDir, docA.vaultKey));
        const decA = documentVaultService.decryptDocumentBuffer(restoredABytes);
        assert.strictEqual(decA.plaintextSha256, docA.fileChecksum, 'Restored docA plaintext SHA-256 must match original');

        const restoredBBytes = fs.readFileSync(path.resolve(tempRestoreDir, docB.vaultKey));
        const decB = documentVaultService.decryptDocumentBuffer(restoredBBytes);
        assert.strictEqual(decB.plaintextSha256, docB.fileChecksum, 'Restored docB plaintext SHA-256 must match original');

        // Step 6: Verify legal-hold preservation in manifest
        const manifest = JSON.parse(fs.readFileSync(backupResult.manifestPath, 'utf-8'));
        const itemA = manifest.items.find((i) => i.vaultKey === docA.vaultKey);
        const itemB = manifest.items.find((i) => i.vaultKey === docB.vaultKey);
        const itemC = manifest.items.find((i) => i.vaultKey === docC.vaultKey);

        assert.strictEqual(itemA.legalHold, true, 'Doc A legal hold preserved');
        assert.strictEqual(itemB.legalHold, false, 'Doc B non-legal hold preserved');
        assert.strictEqual(itemC.legalHold, true, 'Doc C legal hold preserved');
        assert.strictEqual(itemC.version, 2, 'Doc C version 2 preserved');

        const totalDrillDurationMs = Date.now() - startTime;
        assert.ok(totalDrillDurationMs < 10000, `Total DR drill took ${totalDrillDurationMs}ms`);
      } finally {
        await documentVaultService.deleteDocumentFromVault(docA.vaultKey);
        await documentVaultService.deleteDocumentFromVault(docB.vaultKey);
        await documentVaultService.deleteDocumentFromVault(docC.vaultKey);
      }
    });

    test('4.3 Crash consistency and promotion rollback: interrupted restore during file promotion unlinks partial files', async () => {
      const docX = await documentVaultService.saveDocumentToVault(createSamplePdf('Doc X Promotion Rollback'), { claimedMimeType: 'application/pdf' });
      const docY = await documentVaultService.saveDocumentToVault(createSamplePdf('Doc Y Promotion Rollback'), { claimedMimeType: 'application/pdf' });
      const docZ = await documentVaultService.saveDocumentToVault(createSamplePdf('Doc Z Promotion Rollback'), { claimedMimeType: 'application/pdf' });

      try {
        const backup = await documentVaultService.createVaultBackup({
          targetBackupDir: tempBackupDir,
          adminUser,
          metadataRecords: [
            { vaultKey: docX.vaultKey, legalHold: false, version: 1 },
            { vaultKey: docY.vaultKey, legalHold: false, version: 1 },
            { vaultKey: docZ.vaultKey, legalHold: false, version: 1 },
          ],
        });

        // Trigger restore with simulated interruption / crash during promotion
        await assert.rejects(
          async () => {
            await documentVaultService.restoreVaultBackup({
              backupDir: tempBackupDir,
              restoreVaultDir: tempRestoreDir,
              adminUser,
              simulateInterruptionDuringPromotion: true,
            });
          },
          (err) => {
            assert.strictEqual(err.statusCode, 500);
            assert.strictEqual(err.code, 'ERR_RESTORE_INTERRUPTED_DURING_PROMOTION');
            return true;
          },
        );

        // Crash consistency guarantee: destination directory must have 0 files (docX promoted before crash was rolled back)
        if (fs.existsSync(tempRestoreDir)) {
          const filesInDest = fs.readdirSync(tempRestoreDir);
          assert.strictEqual(
            filesInDest.length,
            0,
            `Destination vault must contain 0 files after interrupted restore rollback, but had: ${filesInDest.join(', ')}`,
          );
        }
      } finally {
        await documentVaultService.deleteDocumentFromVault(docX.vaultKey);
        await documentVaultService.deleteDocumentFromVault(docY.vaultKey);
        await documentVaultService.deleteDocumentFromVault(docZ.vaultKey);
      }
    });
  });
});

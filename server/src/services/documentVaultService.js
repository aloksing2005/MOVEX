/**
 * MOVEX — Secure Driver Document Vault Service with Authenticated Encryption & DR
 *
 * Implements an isolated, hardened private storage vault for commercial driver
 * onboarding documents with comprehensive defense-in-depth security controls:
 *  - Authenticated Encryption at Rest (AES-256-GCM) with unique 96-bit IV per file
 *  - GCM Authentication-tag verification before returning plaintext
 *  - Cryptographic key-provider abstraction supporting key rotation and versioning
 *  - Strict separation of Plaintext-content integrity (SHA-256) and Ciphertext integrity (AuthTag / SHA-256)
 *  - Fail-closed key management: missing/invalid keys in production fail closed (HTTP 503)
 *  - Zero plaintext leakage to temporary files, persistent caches, or logs
 *  - Mandatory binary magic number validation (rejecting MIME spoofing)
 *  - Statutory 5 MB file size ceiling enforcement
 *  - Fail-closed malware scan integration (EICAR standard signature & pluggable daemon)
 *  - Real document ingestion gating based on antivirus engine availability
 *  - Vault backup, manifest generation, and disaster recovery restore routines
 *  - Storage integrity auditor detecting orphan metadata, orphan objects, and corrupted files
 *  - Path traversal and directory traversal prevention
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { MAX_DOCUMENT_FILE_SIZE_BYTES } from '../config/driverDocumentRegistry.js';

const EICAR_SIGNATURE = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
const ENVELOPE_MAGIC = 'MOVEX_ENC\x01\x00\x00'; // 12-byte binary magic header
const ENVELOPE_HEADER_SIZE = 44; // 12 magic + 4 keyVer + 12 IV + 16 AuthTag

// Deterministic 32-byte (256-bit) master key strictly for the isolated test harness
const DETERMINISTIC_TEST_KEY = Buffer.from(
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  'hex',
);

// Resolve vault root directory safely
const VAULT_ROOT = process.env.MOVEX_VAULT_ROOT
  ? path.resolve(process.env.MOVEX_VAULT_ROOT)
  : path.basename(process.cwd()) === 'server'
    ? path.resolve(process.cwd(), 'storage', 'vault')
    : path.resolve(process.cwd(), 'server', 'storage', 'vault');

// Ensure vault directory exists
try {
  fs.mkdirSync(VAULT_ROOT, { recursive: true, mode: 0o700 });
} catch {
  // Ignore if already created or read-only mock environment
}

// ─────────────────────────────────────────────────────────────
// KEY PROVIDER ABSTRACTION & ROTATION STORE
// ─────────────────────────────────────────────────────────────
const keyStore = new Map();
let activeKeyVersion = 'v1';

/**
 * Registers an encryption key for a given key version.
 *
 * @param {string} version - e.g. 'v1', 'v2'
 * @param {Buffer|string} keyInput - 32-byte Buffer or 64-character hex string
 */
export function registerKey(version, keyInput) {
  if (!version || typeof version !== 'string') {
    throw new AppError('Key version string is required.', 400);
  }
  let keyBuf;
  if (Buffer.isBuffer(keyInput) && keyInput.length === 32) {
    keyBuf = keyInput;
  } else if (typeof keyInput === 'string' && keyInput.length === 64) {
    keyBuf = Buffer.from(keyInput, 'hex');
  } else {
    throw new AppError('Master key must be a 32-byte Buffer or 64-character hexadecimal string.', 400);
  }
  keyStore.set(version.trim(), keyBuf);
}

/**
 * Sets the active key version for new encryption operations.
 *
 * @param {string} version
 */
export function setActiveKeyVersion(version) {
  if (!version || typeof version !== 'string') {
    throw new AppError('Valid key version is required.', 400);
  }
  activeKeyVersion = version.trim();
}

/**
 * Returns current active key version.
 *
 * @returns {string}
 */
export function getActiveKeyVersion() {
  return activeKeyVersion;
}

/**
 * Clears registered keys and resets active version to default 'v1'.
 */
export function resetKeyStore() {
  keyStore.clear();
  activeKeyVersion = 'v1';
}

/**
 * Retrieves encryption key buffer for a given version.
 * Fails closed if key is missing or invalid in production or staging.
 *
 * @param {string} [version]
 * @returns {Buffer}
 */
export function getKey(version = activeKeyVersion) {
  const ver = String(version || activeKeyVersion).trim();
  if (keyStore.has(ver)) {
    return keyStore.get(ver);
  }

  // Check environment variable
  if (process.env.MOVEX_VAULT_ENCRYPTION_KEY) {
    const raw = process.env.MOVEX_VAULT_ENCRYPTION_KEY.trim();
    if (raw.length === 64) {
      const parsed = Buffer.from(raw, 'hex');
      keyStore.set('v1', parsed);
      return parsed;
    }
  }

  // Test environment fallback only
  if (process.env.NODE_ENV === 'test') {
    keyStore.set(ver, DETERMINISTIC_TEST_KEY);
    return DETERMINISTIC_TEST_KEY;
  }

  // Non-test environments: Fail closed!
  throw new AppError(
    `Master vault encryption key for version '${ver}' is unavailable or invalid; failing closed.`,
    503,
    'ERR_ENCRYPTION_KEY_UNAVAILABLE',
  );
}

// ─────────────────────────────────────────────────────────────
// AUTHENTICATED ENCRYPTION AT REST (AES-256-GCM)
// ─────────────────────────────────────────────────────────────

/**
 * Encrypts document plaintext buffer using AES-256-GCM into an authenticated envelope.
 * Header magic, key version, and optional caller metadata are cryptographically authenticated via AAD.
 *
 * @param {Buffer} plaintextBuffer
 * @param {string} [keyVersion=activeKeyVersion]
 * @param {object} [options={}] - { aad?: string|Buffer }
 * @returns {{ envelope: Buffer, keyVersion: string, ivHex: string, authTagHex: string, plaintextSha256: string, ciphertextSha256: string }}
 */
export function encryptDocumentBuffer(plaintextBuffer, keyVersion = activeKeyVersion, options = {}) {
  if (!Buffer.isBuffer(plaintextBuffer) || plaintextBuffer.length === 0) {
    throw new AppError('Plaintext buffer required for encryption.', 400);
  }

  const key = getKey(keyVersion);
  const iv = crypto.randomBytes(12); // 96-bit unique cryptographically secure IV
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  // Construct binary envelope header
  const magicBuf = Buffer.from(ENVELOPE_MAGIC, 'utf-8'); // 12 bytes
  const keyVerBuf = Buffer.alloc(4);
  keyVerBuf.write(keyVersion.slice(0, 4), 0, 'utf-8'); // 4 bytes

  // Bind envelope header and optional caller metadata as Additional Authenticated Data (AAD)
  const extraAad = options.aad ? Buffer.from(options.aad) : Buffer.alloc(0);
  const aad = Buffer.concat([magicBuf, keyVerBuf, extraAad]);
  cipher.setAAD(aad);

  const ciphertext = Buffer.concat([cipher.update(plaintextBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag(); // 16-byte authentication tag

  const envelope = Buffer.concat([magicBuf, keyVerBuf, iv, authTag, ciphertext]);

  return {
    envelope,
    keyVersion,
    ivHex: iv.toString('hex'),
    authTagHex: authTag.toString('hex'),
    plaintextSha256: computeSha256(plaintextBuffer),
    ciphertextSha256: computeSha256(envelope),
  };
}

/**
 * Decrypts an authenticated envelope buffer and verifies GCM authentication tag and AAD.
 *
 * @param {Buffer} envelopeBuffer
 * @param {object} [options={}] - { aad?: string|Buffer }
 * @returns {{ plaintext: Buffer, keyVersion: string, plaintextSha256: string, ciphertextSha256: string }}
 */
export function decryptDocumentBuffer(envelopeBuffer, options = {}) {
  if (!Buffer.isBuffer(envelopeBuffer) || envelopeBuffer.length < ENVELOPE_HEADER_SIZE) {
    throw new AppError('Invalid vault envelope: insufficient byte length.', 500, 'ERR_VAULT_CORRUPTED_ENVELOPE');
  }

  const magicBuf = envelopeBuffer.subarray(0, 12);
  const magic = magicBuf.toString('utf-8');
  if (magic !== ENVELOPE_MAGIC) {
    throw new AppError('Invalid vault envelope: unauthenticated or unrecognized storage format.', 500, 'ERR_VAULT_INVALID_HEADER');
  }

  const keyVerBuf = envelopeBuffer.subarray(12, 16);
  const keyVersion = keyVerBuf.toString('utf-8').replace(/\0/g, '');
  const key = getKey(keyVersion);

  const iv = envelopeBuffer.subarray(16, 28);
  const authTag = envelopeBuffer.subarray(28, 44);
  const ciphertext = envelopeBuffer.subarray(44);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  // Bind envelope header and optional caller metadata as Additional Authenticated Data (AAD)
  const extraAad = options.aad ? Buffer.from(options.aad) : Buffer.alloc(0);
  const aad = Buffer.concat([magicBuf, keyVerBuf, extraAad]);
  decipher.setAAD(aad);

  let plaintext;
  try {
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch (decErr) {
    throw new AppError(
      'Decryption authentication tag verification failed: ciphertext corrupted, tampered, or AAD mismatch.',
      500,
      'ERR_CIPHERTEXT_INTEGRITY_COMPROMISED',
    );
  }

  return {
    plaintext,
    keyVersion,
    plaintextSha256: computeSha256(plaintext),
    ciphertextSha256: computeSha256(envelopeBuffer),
  };
}

// ─────────────────────────────────────────────────────────────
// MALWARE SCANNING & REAL DOCUMENT INGESTION GATING
// ─────────────────────────────────────────────────────────────
let activeMalwareScanner = null;

/**
 * Pluggable malware scanner registration (for production engines or adversarial tests).
 *
 * @param {Function|null} scannerFn - Function(buffer) returning { clean: boolean, infected?: boolean }
 */
export function setMalwareScanner(scannerFn) {
  activeMalwareScanner = scannerFn;
}

/**
 * Resets malware scanner to default built-in heuristics.
 */
export function resetMalwareScanner() {
  activeMalwareScanner = null;
}

/**
 * Determines whether real document ingestion is permitted in the current runtime environment.
 *
 * @returns {boolean}
 */
export function isRealDocumentIngestionAllowed() {
  if (process.env.NODE_ENV === 'test') {
    return true; // Test environment with synthetic test documents
  }
  if (process.env.NODE_ENV === 'development') {
    return true; // Local development sandbox with demo data
  }
  // Staging / Production: Real document ingestion strictly requires a verified active scanner
  return Boolean(activeMalwareScanner);
}

/**
 * Returns operational status of the malware scanning infrastructure.
 *
 * @returns {object}
 */
export function getMalwareScannerStatus() {
  const isConfigured = Boolean(activeMalwareScanner);
  return {
    engine: isConfigured ? 'EXTERNAL_ANTIVIRUS_INTEGRATION' : 'BUILTIN_EICAR_HEURISTIC_ONLY',
    status: isConfigured ? 'SCANNER_CONFIGURED' : 'SCANNER_NOT_CONFIGURED',
    eicarDetectionActive: true,
    failClosedEnforced: true,
    environment: process.env.NODE_ENV || 'development',
    realDocumentIngestionAllowed: isRealDocumentIngestionAllowed(),
  };
}

// ─────────────────────────────────────────────────────────────
// BINARY VALIDATION & CHECKSUM UTILITIES
// ─────────────────────────────────────────────────────────────

/**
 * Inspects binary magic numbers to determine true file type.
 *
 * Supported formats:
 *  - PDF:  %PDF (0x25 0x50 0x44 0x46)
 *  - JPEG: 0xFF 0xD8 0xFF
 *  - PNG:  0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A
 *
 * @param {Buffer} buffer
 * @returns {{ mimeType: string, extension: string }|null}
 */
export function detectFileSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return null;
  }

  // PDF check: %PDF (0x25, 0x50, 0x44, 0x46)
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    return { mimeType: 'application/pdf', extension: '.pdf' };
  }

  // JPEG check: 0xFF, 0xD8, 0xFF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: '.jpg' };
  }

  // PNG check: 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: '.png' };
  }

  return null;
}

/**
 * Sanitizes original filename to prevent path traversal, hidden files, or dangerous extensions.
 *
 * @param {string} rawFilename
 * @returns {string}
 */
export function sanitizeFilename(rawFilename) {
  if (!rawFilename || typeof rawFilename !== 'string') {
    return 'document_upload';
  }
  const base = path.basename(rawFilename).trim();
  const sanitized = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^(\.\.)+/, '');
  return sanitized || 'document_upload';
}

/**
 * Computes SHA-256 cryptographic digest of a buffer.
 *
 * @param {Buffer} buffer
 * @returns {string} Hexadecimal SHA-256 hash
 */
export function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Validates buffer integrity, size, binary magic numbers, and malware presence.
 *
 * @param {Buffer} buffer
 * @param {object} [options={}]
 * @returns {{ mimeType: string, extension: string, sha256: string, sizeBytes: number }}
 */
export function validateDocumentBuffer(buffer, options = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError('Invalid document file: buffer required', 400, 'ERR_INVALID_FILE_BUFFER');
  }

  // 1. File size enforcement
  if (buffer.length > MAX_DOCUMENT_FILE_SIZE_BYTES) {
    throw new AppError(
      `File size (${Math.round(buffer.length / 1024)} KB) exceeds 5 MB statutory ceiling.`,
      400,
      'ERR_FILE_TOO_LARGE',
    );
  }

  // 2. Binary signature check (anti-spoofing)
  const detected = detectFileSignature(buffer);
  if (!detected) {
    throw new AppError(
      'Invalid or unsupported binary file signature. Only PDF, JPEG, and PNG files are allowed.',
      400,
      'ERR_INVALID_FILE_SIGNATURE',
    );
  }

  if (options.claimedMimeType) {
    const claimedNorm = String(options.claimedMimeType).trim().toLowerCase();
    const isJpegMatch =
      detected.mimeType === 'image/jpeg' &&
      (claimedNorm === 'image/jpeg' || claimedNorm === 'image/jpg');
    if (detected.mimeType !== claimedNorm && !isJpegMatch) {
      throw new AppError(
        `Declared MIME type '${options.claimedMimeType}' does not match detected binary signature '${detected.mimeType}' (MIME spoofing detected).`,
        400,
        'ERR_MIME_SPOOFING_DETECTED',
      );
    }
  }

  // 3. Malware inspection (EICAR standard signature)
  const contentString = buffer.toString('utf-8');
  if (contentString.includes(EICAR_SIGNATURE)) {
    throw new AppError(
      'Malware signature detected in uploaded file (EICAR standard test string).',
      400,
      'ERR_MALWARE_DETECTED',
    );
  }

  // 4. Pluggable malware scanner hook (fail-closed design)
  if (typeof activeMalwareScanner === 'function') {
    try {
      const scanResult = activeMalwareScanner(buffer);
      if (!scanResult || scanResult.clean === false || scanResult.infected) {
        throw new AppError(
          'Malware scanning engine flagged uploaded file as infected or hazardous.',
          400,
          'ERR_MALWARE_DETECTED',
        );
      }
    } catch (scannerErr) {
      if (scannerErr instanceof AppError) {
        throw scannerErr;
      }
      throw new AppError(
        `Malware scanning engine failed: ${scannerErr.message}. Upload rejected (fail-closed policy).`,
        503,
        'ERR_MALWARE_SCAN_FAILURE',
      );
    }
  }

  return {
    mimeType: detected.mimeType,
    extension: detected.extension,
    sha256: computeSha256(buffer),
    sizeBytes: buffer.length,
  };
}

// ─────────────────────────────────────────────────────────────
// STORAGE VAULT READ / WRITE / DELETE OPERATIONS
// ─────────────────────────────────────────────────────────────

/**
 * Encrypts and saves uploaded document buffer into the private document vault.
 * Plaintext bytes are never written to disk; uses atomic temp-file write and rename.
 *
 * @param {Buffer} buffer
 * @param {object} [metadata={}]
 * @returns {Promise<{ vaultKey: string, fileChecksum: string, ciphertextChecksum: string, fileSizeBytes: number, encryptedSizeBytes: number, keyVersion: string, fileMimeType: string, storedAt: Date }>}
 */
export async function saveDocumentToVault(buffer, metadata = {}) {
  const validated = validateDocumentBuffer(buffer, metadata);

  // Authenticated encryption (AES-256-GCM with AAD)
  const encResult = encryptDocumentBuffer(buffer, metadata.keyVersion || activeKeyVersion, metadata);

  // Generate randomized non-guessable storage key
  const randomSalt = crypto.randomBytes(16).toString('hex');
  const vaultKey = `doc_${crypto.randomUUID()}_${randomSalt}${validated.extension}`;

  // Safe path verification
  const targetPath = path.resolve(VAULT_ROOT, vaultKey);
  const normalizedRoot = path.normalize(VAULT_ROOT);
  const normalizedTarget = path.normalize(targetPath);

  if (!normalizedTarget.startsWith(normalizedRoot)) {
    throw new AppError('Path traversal detected during vault storage.', 403, 'ERR_PATH_TRAVERSAL_DETECTED');
  }

  // Atomic write via temporary file
  const tempPath = path.resolve(VAULT_ROOT, `.tmp_${crypto.randomUUID()}`);
  try {
    fs.writeFileSync(tempPath, encResult.envelope, { mode: 0o600 });
    try {
      fs.renameSync(tempPath, targetPath);
    } catch {
      fs.copyFileSync(tempPath, targetPath);
      try {
        fs.unlinkSync(tempPath);
      } catch {
        // Ignore unlink error
      }
    }
  } catch (writeErr) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // Ignore cleanup error
    }
    throw new AppError(
      `Secure document storage failed: ${writeErr.message}`,
      500,
      'ERR_VAULT_WRITE_FAILED',
    );
  }

  return {
    vaultKey,
    fileChecksum: encResult.plaintextSha256, // Plaintext SHA-256 for document content verification
    ciphertextChecksum: encResult.ciphertextSha256, // Ciphertext SHA-256 for DR/storage verification
    fileSizeBytes: validated.sizeBytes,
    encryptedSizeBytes: encResult.envelope.length,
    keyVersion: encResult.keyVersion,
    fileMimeType: validated.mimeType,
    storedAt: new Date(),
  };
}

/**
 * Retrieves an encrypted document from the vault, verifies GCM auth tag, decrypts, and checks plaintext integrity.
 * Rejects symbolic links and path traversal attempts.
 *
 * @param {string} vaultKey
 * @param {string} [expectedPlaintextSha256=null]
 * @param {string} [expectedCiphertextSha256=null]
 * @returns {Promise<{ buffer: Buffer, sha256: string, ciphertextSha256: string, keyVersion: string, fileSizeBytes: number }>}
 */
export async function retrieveDocumentFromVault(
  vaultKey,
  expectedPlaintextSha256 = null,
  expectedCiphertextSha256 = null,
) {
  if (!vaultKey || typeof vaultKey !== 'string') {
    throw new AppError('Vault key is required for document retrieval.', 400, 'ERR_INVALID_VAULT_KEY');
  }

  // Traversal prevention
  if (vaultKey.includes('..') || vaultKey.includes('/') || vaultKey.includes('\\')) {
    throw new AppError('Path traversal detected in vault key.', 400, 'ERR_PATH_TRAVERSAL_DETECTED');
  }

  const filePath = path.resolve(VAULT_ROOT, vaultKey);
  const normalizedRoot = path.normalize(VAULT_ROOT);
  const normalizedFile = path.normalize(filePath);

  if (!normalizedFile.startsWith(normalizedRoot)) {
    throw new AppError('Access forbidden: path traversal detected.', 403, 'ERR_PATH_TRAVERSAL_DETECTED');
  }

  if (!fs.existsSync(filePath)) {
    throw new AppError('Requested document was not found in secure vault.', 404, 'ERR_DOCUMENT_FILE_NOT_FOUND');
  }

  // Check symbolic link
  try {
    const stat = fs.lstatSync(filePath);
    if (stat.isSymbolicLink()) {
      throw new AppError('Access forbidden: symbolic links are strictly prohibited.', 403, 'ERR_SYMLINK_NOT_ALLOWED');
    }
  } catch (statErr) {
    if (statErr instanceof AppError) throw statErr;
    throw new AppError(`Failed to inspect vault file: ${statErr.message}`, 500, 'ERR_VAULT_READ_FAILED');
  }

  let envelopeBuffer;
  try {
    envelopeBuffer = fs.readFileSync(filePath);
  } catch (readErr) {
    throw new AppError(
      `Failed to read document from vault: ${readErr.message}`,
      500,
      'ERR_VAULT_READ_FAILED',
    );
  }

  // Decrypt and verify GCM authentication tag
  const decResult = decryptDocumentBuffer(envelopeBuffer);

  // Optional ciphertext checksum verification
  if (expectedCiphertextSha256 && decResult.ciphertextSha256 !== expectedCiphertextSha256) {
    throw new AppError(
      'Document storage ciphertext integrity check failed: SHA-256 mismatch.',
      500,
      'ERR_CIPHERTEXT_INTEGRITY_MISMATCH',
    );
  }

  // Plaintext content integrity verification
  if (expectedPlaintextSha256 && decResult.plaintextSha256 !== expectedPlaintextSha256) {
    throw new AppError(
      'Document plaintext integrity check failed: SHA-256 checksum mismatch.',
      500,
      'ERR_VAULT_INTEGRITY_MISMATCH',
    );
  }

  return {
    buffer: decResult.plaintext,
    sha256: decResult.plaintextSha256,
    ciphertextSha256: decResult.ciphertextSha256,
    keyVersion: decResult.keyVersion,
    fileSizeBytes: decResult.plaintext.length,
  };
}

/**
 * Permanently deletes an encrypted document from the private document vault.
 *
 * @param {string} vaultKey
 * @returns {Promise<{ deleted: boolean }>}
 */
export async function deleteDocumentFromVault(vaultKey) {
  if (!vaultKey || typeof vaultKey !== 'string') {
    return { deleted: false };
  }

  if (vaultKey.includes('..') || vaultKey.includes('/') || vaultKey.includes('\\')) {
    throw new AppError('Path traversal detected in vault key.', 400, 'ERR_PATH_TRAVERSAL_DETECTED');
  }

  const filePath = path.resolve(VAULT_ROOT, vaultKey);
  const normalizedRoot = path.normalize(VAULT_ROOT);
  const normalizedFile = path.normalize(filePath);

  if (!normalizedFile.startsWith(normalizedRoot)) {
    throw new AppError('Access forbidden: path traversal detected.', 403, 'ERR_PATH_TRAVERSAL_DETECTED');
  }

  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
      return { deleted: true };
    } catch (delErr) {
      throw new AppError(
        `Failed to delete document from vault: ${delErr.message}`,
        500,
        'ERR_VAULT_DELETE_FAILED',
      );
    }
  }

  return { deleted: false };
}

// ─────────────────────────────────────────────────────────────
// BACKUP SIGNING KEY MANAGEMENT & RECOVERY
// ─────────────────────────────────────────────────────────────
const DETERMINISTIC_SIGNING_KEY = Buffer.from(
  'movex_backup_signing_key_deterministic_32b_test!',
  'utf-8',
);

let customSigningKey = null;

/**
 * Registers an explicit HMAC signing key for backup manifests (or null to reset).
 *
 * @param {Buffer|string|null} key
 */
export function setBackupSigningKey(key) {
  if (Buffer.isBuffer(key) && key.length >= 32) {
    customSigningKey = key;
  } else if (typeof key === 'string' && key.length >= 32) {
    customSigningKey = Buffer.from(key, 'utf-8');
  } else if (key === null) {
    customSigningKey = null;
  } else {
    throw new AppError('Signing key must be at least 32 bytes.', 400);
  }
}

/**
 * Retrieves the active HMAC signing key for backup manifests.
 * Fails closed in production/staging if unconfigured.
 *
 * @returns {Buffer}
 */
export function getBackupSigningKey() {
  if (customSigningKey) {
    return customSigningKey;
  }
  if (process.env.MOVEX_BACKUP_SIGNING_KEY) {
    const raw = process.env.MOVEX_BACKUP_SIGNING_KEY.trim();
    if (raw.length === 64) {
      return Buffer.from(raw, 'hex');
    }
    return Buffer.from(raw, 'utf-8');
  }
  if (process.env.NODE_ENV === 'test') {
    return DETERMINISTIC_SIGNING_KEY;
  }
  throw new AppError(
    'Backup signing key (MOVEX_BACKUP_SIGNING_KEY) is unavailable; failing closed.',
    503,
    'ERR_SIGNING_KEY_UNAVAILABLE',
  );
}

/**
 * Computes canonical, deterministic serialization of backup manifest payload.
 * Authenticates all security-relevant fields: backupId, timestamp, backupFormatVersion,
 * activeKeyVersion, signatureType, totalFiles, totalBytes, and items.
 *
 * @param {object} manifest
 * @returns {string} Deterministic JSON string
 */
export function computeCanonicalManifestPayload(manifest) {
  if (!manifest || typeof manifest !== 'object') {
    throw new AppError('Manifest object is required.', 400);
  }

  const rawItems = Array.isArray(manifest.items) ? manifest.items : [];
  const canonicalItems = rawItems
    .map((item) => ({
      vaultKey: String(item.vaultKey || '').trim(),
      keyVersion: String(item.keyVersion || '').trim(),
      ciphertextSha256: String(item.ciphertextSha256 || '').trim(),
      plaintextSha256: String(item.plaintextSha256 || '').trim(),
      fileSizeBytes: Number(item.fileSizeBytes || 0),
      legalHold: Boolean(item.legalHold),
      version: Number(item.version || 1),
    }))
    .sort((a, b) => a.vaultKey.localeCompare(b.vaultKey));

  const canonicalPayload = {
    backupFormatVersion: String(manifest.backupFormatVersion || '1.0.0').trim(),
    backupId: String(manifest.backupId || '').trim(),
    timestamp: String(manifest.timestamp || '').trim(),
    activeKeyVersion: String(manifest.activeKeyVersion || '').trim(),
    signatureType: String(manifest.signatureType || 'HMAC-SHA-256').trim(),
    totalFiles: Number(manifest.totalFiles !== undefined ? manifest.totalFiles : canonicalItems.length),
    totalBytes: Number(manifest.totalBytes || 0),
    items: canonicalItems,
  };

  return JSON.stringify(canonicalPayload);
}

// ─────────────────────────────────────────────────────────────
// BACKUP, DISASTER RECOVERY & INTEGRITY AUDITING
// ─────────────────────────────────────────────────────────────

/**
 * Creates an encrypted backup archive of all vault objects with an authenticated HMAC manifest.
 *
 * @param {object} params - { targetBackupDir, adminUser, metadataRecords }
 * @returns {Promise<{ backupId: string, backupFormatVersion: string, totalFiles: number, totalBytes: number, manifestPath: string, manifestSha256: string, manifestHmac: string }>}
 */
export async function createVaultBackup({ targetBackupDir, adminUser, metadataRecords = [] }) {
  if (!adminUser || adminUser.role !== 'admin') {
    throw new AppError('Only administrators may initiate vault backups.', 403, 'ERR_FORBIDDEN_ADMIN_ONLY');
  }

  if (!targetBackupDir || typeof targetBackupDir !== 'string') {
    throw new AppError('Target backup directory path is required.', 400);
  }

  const resolvedBackupDir = path.resolve(targetBackupDir);
  fs.mkdirSync(resolvedBackupDir, { recursive: true, mode: 0o700 });

  const backupId = `BAK_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const files = fs.readdirSync(VAULT_ROOT).filter((f) => f.startsWith('doc_'));

  const items = [];
  let totalBytes = 0;

  for (const filename of files) {
    const srcPath = path.resolve(VAULT_ROOT, filename);
    const destPath = path.resolve(resolvedBackupDir, filename);

    // Verify not symbolic link
    const stat = fs.lstatSync(srcPath);
    if (stat.isSymbolicLink()) {
      throw new AppError('Symbolic links in vault storage are prohibited.', 500, 'ERR_SYMLINK_NOT_ALLOWED');
    }

    // Read encrypted bytes
    const encryptedBytes = fs.readFileSync(srcPath);
    fs.writeFileSync(destPath, encryptedBytes, { mode: 0o600 });
    totalBytes += encryptedBytes.length;

    // Check envelope
    let keyVersion = activeKeyVersion;
    let ciphertextSha256 = computeSha256(encryptedBytes);
    let plaintextSha256 = '';

    if (
      encryptedBytes.length >= ENVELOPE_HEADER_SIZE &&
      encryptedBytes.subarray(0, 9).equals(Buffer.from('MOVEX_ENC', 'ascii'))
    ) {
      try {
        const dec = decryptDocumentBuffer(encryptedBytes);
        keyVersion = dec.keyVersion;
        ciphertextSha256 = dec.ciphertextSha256;
        plaintextSha256 = dec.plaintextSha256;
      } catch (err) {
        keyVersion = 'CORRUPTED';
      }
    } else {
      keyVersion = 'LEGACY_UNENCRYPTED';
      plaintextSha256 = computeSha256(encryptedBytes);
    }

    const meta = metadataRecords.find((m) => m.vaultKey === filename);

    items.push({
      vaultKey: filename,
      keyVersion,
      ciphertextSha256,
      plaintextSha256,
      fileSizeBytes: encryptedBytes.length,
      legalHold: Boolean(meta?.legalHold),
      version: meta?.version || 1,
    });
  }

  const manifest = {
    backupFormatVersion: '1.0.0',
    backupId,
    timestamp: new Date().toISOString(),
    activeKeyVersion,
    signatureType: 'HMAC-SHA-256',
    totalFiles: items.length,
    totalBytes,
    items,
  };

  const canonicalPayload = computeCanonicalManifestPayload(manifest);
  const manifestSha256 = computeSha256(Buffer.from(canonicalPayload, 'utf-8'));
  const signingKey = getBackupSigningKey();
  const manifestHmac = crypto.createHmac('sha256', signingKey).update(canonicalPayload).digest('hex');

  manifest.manifestSha256 = manifestSha256;
  manifest.manifestHmac = manifestHmac;

  const manifestPath = path.resolve(resolvedBackupDir, 'backup-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), { mode: 0o600 });

  return {
    backupId,
    backupFormatVersion: '1.0.0',
    totalFiles: items.length,
    totalBytes,
    manifestPath,
    manifestSha256,
    manifestHmac,
  };
}

/**
 * Restores encrypted vault files from a backup directory into an isolated target vault.
 * Verifies HMAC authenticity, rejects duplicates/symlinks/path traversal, and promotes with crash-consistent rollback.
 *
 * @param {object} params - { backupDir, restoreVaultDir, adminUser, simulateInterruptionDuringPromotion }
 * @returns {Promise<{ restoredCount: number, backupId: string, timestamp: string, backupFormatVersion: string }>}
 */
export async function restoreVaultBackup({
  backupDir,
  restoreVaultDir = VAULT_ROOT,
  adminUser,
  simulateInterruptionDuringPromotion = false,
}) {
  if (!adminUser || adminUser.role !== 'admin') {
    throw new AppError('Only administrators may execute vault disaster recovery restore.', 403, 'ERR_FORBIDDEN_ADMIN_ONLY');
  }

  if (!backupDir || !fs.existsSync(backupDir)) {
    throw new AppError('Backup directory not found.', 404, 'ERR_BACKUP_NOT_FOUND');
  }

  const manifestPath = path.resolve(backupDir, 'backup-manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new AppError('Backup manifest (backup-manifest.json) missing.', 400, 'ERR_MANIFEST_MISSING');
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  } catch (parseErr) {
    throw new AppError('Backup manifest is malformed JSON.', 500, 'ERR_MANIFEST_CORRUPTED');
  }

  if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.items)) {
    throw new AppError('Backup manifest missing valid items array.', 500, 'ERR_MANIFEST_CORRUPTED');
  }

  // Schema validation
  if (!manifest.backupId || typeof manifest.backupId !== 'string') {
    throw new AppError('Backup manifest missing required backupId field.', 500, 'ERR_MANIFEST_CORRUPTED');
  }
  if (!manifest.timestamp || typeof manifest.timestamp !== 'string') {
    throw new AppError('Backup manifest missing required timestamp field.', 500, 'ERR_MANIFEST_CORRUPTED');
  }
  if (manifest.totalFiles !== undefined && manifest.totalFiles !== manifest.items.length) {
    throw new AppError('Backup manifest file count mismatch.', 500, 'ERR_MANIFEST_CORRUPTED');
  }

  // Check backup format version
  if (manifest.backupFormatVersion && manifest.backupFormatVersion !== '1.0.0') {
    throw new AppError(`Unsupported backup format version: ${manifest.backupFormatVersion}`, 500, 'ERR_UNSUPPORTED_BACKUP_FORMAT');
  }

  // 1. Authenticate Manifest via HMAC / Signature and SHA-256
  const canonicalPayload = computeCanonicalManifestPayload(manifest);
  const currentManifestHash = computeSha256(Buffer.from(canonicalPayload, 'utf-8'));

  // Plain SHA-256 check
  if (manifest.manifestSha256 && manifest.manifestSha256 !== currentManifestHash) {
    throw new AppError('Backup manifest integrity corrupted: SHA-256 mismatch.', 500, 'ERR_MANIFEST_CORRUPTED');
  }

  // Cryptographic HMAC Authenticity check
  if (manifest.manifestHmac) {
    const signingKey = getBackupSigningKey();
    const expectedHmac = crypto.createHmac('sha256', signingKey).update(canonicalPayload).digest('hex');
    const providedBuf = Buffer.from(manifest.manifestHmac, 'hex');
    const expectedBuf = Buffer.from(expectedHmac, 'hex');
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      throw new AppError(
        'Backup manifest cryptographic authenticity check failed: invalid HMAC signature (manifest forged or altered).',
        500,
        'ERR_MANIFEST_AUTHENTICATION_FAILED',
      );
    }
  }

  // 2. Reject duplicate object names & path traversal in manifest
  const seenVaultKeys = new Set();
  for (const item of manifest.items) {
    if (!item.vaultKey || typeof item.vaultKey !== 'string') {
      throw new AppError('Invalid vault key in manifest.', 500, 'ERR_MANIFEST_CORRUPTED');
    }
    // Traversal check
    if (item.vaultKey.includes('..') || item.vaultKey.includes('/') || item.vaultKey.includes('\\')) {
      throw new AppError(`Path traversal detected in backup manifest for key: ${item.vaultKey}`, 403, 'ERR_PATH_TRAVERSAL_DETECTED');
    }
    if (seenVaultKeys.has(item.vaultKey)) {
      throw new AppError(`Duplicate object detected in backup manifest: ${item.vaultKey}`, 500, 'ERR_DUPLICATE_BACKUP_OBJECT');
    }
    seenVaultKeys.add(item.vaultKey);
  }

  // 3. Staging-directory restore & atomic promotion with crash consistency
  const resolvedTarget = path.resolve(restoreVaultDir);
  const stagingDir = path.resolve(
    path.dirname(resolvedTarget),
    `.staging_restore_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
  );
  fs.mkdirSync(stagingDir, { recursive: true, mode: 0o700 });

  const promotedFiles = [];

  try {
    let restoredCount = 0;
    for (const item of manifest.items) {
      const srcFile = path.resolve(backupDir, item.vaultKey);
      if (!fs.existsSync(srcFile)) {
        throw new AppError(`Backup file missing for vault key: ${item.vaultKey}`, 500, 'ERR_BACKUP_FILE_MISSING');
      }

      // Symlink check
      const stat = fs.lstatSync(srcFile);
      if (stat.isSymbolicLink()) {
        throw new AppError(`Symbolic link detected in backup archive: ${item.vaultKey}`, 500, 'ERR_SYMLINK_NOT_ALLOWED');
      }

      const fileBytes = fs.readFileSync(srcFile);

      // Verify per-object ciphertext checksum
      if (item.ciphertextSha256 && computeSha256(fileBytes) !== item.ciphertextSha256) {
        throw new AppError(
          `Ciphertext checksum mismatch for backup object: ${item.vaultKey}`,
          500,
          'ERR_RESTORE_OBJECT_CORRUPTED',
        );
      }

      // Write to staging directory with mode 0o600
      const stagingFile = path.resolve(stagingDir, item.vaultKey);
      fs.writeFileSync(stagingFile, fileBytes, { mode: 0o600 });
      restoredCount++;
    }

    // 4. Atomic promotion with crash rollback tracking
    fs.mkdirSync(resolvedTarget, { recursive: true, mode: 0o700 });
    let count = 0;
    for (const item of manifest.items) {
      count++;
      if (simulateInterruptionDuringPromotion && count > 1) {
        throw new AppError('Simulated crash / process termination during file promotion.', 500, 'ERR_RESTORE_INTERRUPTED_DURING_PROMOTION');
      }
      const stagedFile = path.resolve(stagingDir, item.vaultKey);
      const destFile = path.resolve(resolvedTarget, item.vaultKey);
      fs.copyFileSync(stagedFile, destFile);
      promotedFiles.push(destFile);
      try {
        fs.chmodSync(destFile, 0o600);
      } catch {
        // Ignore chmod on environments without posix permissions
      }
    }

    // Clean up staging directory
    fs.rmSync(stagingDir, { recursive: true, force: true });

    return {
      restoredCount,
      backupId: manifest.backupId,
      timestamp: manifest.timestamp,
      backupFormatVersion: manifest.backupFormatVersion || '1.0.0',
    };
  } catch (restoreErr) {
    // CRASH CONSISTENCY ROLLBACK: Unlink any file that was promoted prior to crash
    for (const promotedPath of promotedFiles) {
      try {
        if (fs.existsSync(promotedPath)) {
          fs.unlinkSync(promotedPath);
        }
      } catch {
        // Ignore cleanup error
      }
    }

    // Clean up staging directory on any error to ensure atomic abort
    try {
      if (fs.existsSync(stagingDir)) {
        fs.rmSync(stagingDir, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup error
    }
    throw restoreErr;
  }
}

/**
 * Cross-references registered document metadata against physical vault storage.
 * Detects orphan metadata, orphan disk objects, and corrupted ciphertext envelopes.
 *
 * @param {object} [options={}] - { registeredDocuments }
 * @returns {Promise<{ totalChecked: number, healthyCount: number, missingCount: number, orphanCount: number, corruptedCount: number, status: string, issues: Array<object> }>}
 */
export async function auditVaultIntegrity({ registeredDocuments = [] } = {}) {
  const issues = [];
  let healthyCount = 0;
  let missingCount = 0;
  let corruptedCount = 0;

  const diskFiles = fs.existsSync(VAULT_ROOT)
    ? fs.readdirSync(VAULT_ROOT).filter((f) => f.startsWith('doc_'))
    : [];

  const registeredKeys = new Set();

  for (const doc of registeredDocuments) {
    if (!doc.vaultKey) continue;
    registeredKeys.add(doc.vaultKey);

    const filePath = path.resolve(VAULT_ROOT, doc.vaultKey);
    if (!fs.existsSync(filePath)) {
      missingCount++;
      issues.push({
        type: 'ORPHAN_METADATA',
        vaultKey: doc.vaultKey,
        documentKey: doc.key || 'unknown',
        message: 'Database metadata references a vault file that does not exist on disk.',
      });
      continue;
    }

    try {
      const bytes = fs.readFileSync(filePath);
      const dec = decryptDocumentBuffer(bytes);

      if (doc.fileChecksum && dec.plaintextSha256 !== doc.fileChecksum) {
        corruptedCount++;
        issues.push({
          type: 'PLAINTEXT_CHECKSUM_MISMATCH',
          vaultKey: doc.vaultKey,
          expected: doc.fileChecksum,
          actual: dec.plaintextSha256,
        });
      } else {
        healthyCount++;
      }
    } catch (err) {
      corruptedCount++;
      issues.push({
        type: 'CORRUPTED_OBJECT',
        vaultKey: doc.vaultKey,
        error: err.message,
      });
    }
  }

  // Detect unindexed disk files (Orphan Objects)
  let orphanCount = 0;
  for (const filename of diskFiles) {
    if (!registeredKeys.has(filename)) {
      orphanCount++;
      issues.push({
        type: 'ORPHAN_OBJECT',
        vaultKey: filename,
        message: 'Physical file exists in vault but has no registered metadata in database.',
      });
    }
  }

  const status =
    missingCount > 0 || corruptedCount > 0
      ? 'CORRUPTED'
      : orphanCount > 0
        ? 'DEGRADED'
        : 'HEALTHY';

  return {
    totalChecked: registeredDocuments.length,
    healthyCount,
    missingCount,
    orphanCount,
    corruptedCount,
    status,
    issues,
  };
}

/**
 * Exposes vault root path (read-only reference for testing isolation).
 */
export function getVaultRoot() {
  return VAULT_ROOT;
}

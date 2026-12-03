/**
 * MOVEX — Authorized Admin Credential & Identity Utilities
 *
 * Ensures Admin Dashboard access is strictly scoped to the authorized
 * administrator account (`aloksingh10082005@gmail.com` / alias `aloksingh10082005@gmail`)
 * and verifies credentials via SHA-256 digest in offline/static demo environments
 * without storing plaintext passwords in client source.
 */

export const AUTHORIZED_ADMIN_EMAIL = 'aloksingh10082005@gmail.com';
export const AUTHORIZED_ADMIN_ALIAS = 'aloksingh10082005@gmail';
export const DEMO_ADMIN_TOKEN = 'demo_alok_admin_verified';
export const DEMO_ADMIN_EMAIL_KEY = 'movex_demo_admin_email';

const ADMIN_CREDENTIAL_SALT = 'movex-admin-v1';
const ADMIN_CREDENTIAL_DIGEST =
  'd62f55f0821db62540d484773d2f07c3012dac242ab6ebeb438198c4aef76273';

/**
 * Pure-JS SHA-256 (UTF-8) implementation that works in all contexts
 * (HTTP, HTTPS, localhost, and test runtimes without crypto.subtle).
 *
 * @param {string} message
 * @returns {string} lowercase 64-char hex digest
 */
export function sha256Hex(message) {
  const utf8 = unescape(encodeURIComponent(String(message)));
  const bytes = [];
  for (let i = 0; i < utf8.length; i++) {
    bytes.push(utf8.charCodeAt(i));
  }

  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while ((bytes.length % 64) !== 56) {
    bytes.push(0);
  }
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  bytes.push((highBits >>> 24) & 0xff, (highBits >>> 16) & 0xff, (highBits >>> 8) & 0xff, highBits & 0xff);
  bytes.push((lowBits >>> 24) & 0xff, (lowBits >>> 16) & 0xff, (lowBits >>> 8) & 0xff, lowBits & 0xff);

  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];

  const rotr = (n, x) => (x >>> n) | (x << (32 - n));

  for (let i = 0; i < bytes.length; i += 64) {
    const W = new Array(64);
    for (let t = 0; t < 16; t++) {
      const idx = i + t * 4;
      W[t] = (bytes[idx] << 24) | (bytes[idx + 1] << 16) | (bytes[idx + 2] << 8) | bytes[idx + 3];
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, W[t - 15]) ^ rotr(18, W[t - 15]) ^ (W[t - 15] >>> 3);
      const s1 = rotr(17, W[t - 2]) ^ rotr(19, W[t - 2]) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ ((~e) & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) | 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }

    H[0] = (H[0] + a) | 0;
    H[1] = (H[1] + b) | 0;
    H[2] = (H[2] + c) | 0;
    H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0;
    H[5] = (H[5] + f) | 0;
    H[6] = (H[6] + g) | 0;
    H[7] = (H[7] + h) | 0;
  }

  return H.map((val) => (val >>> 0).toString(16).padStart(8, '0')).join('');
}

/**
 * Normalizes login identifier so both `aloksingh10082005@gmail` and
 * `aloksingh10082005@gmail.com` resolve cleanly to the authorized admin email.
 *
 * @param {string} rawEmail
 * @returns {string}
 */
export function normalizeAdminLoginEmail(rawEmail) {
  const normalized = String(rawEmail || '').trim().toLowerCase();
  if (normalized === AUTHORIZED_ADMIN_ALIAS) {
    return AUTHORIZED_ADMIN_EMAIL;
  }
  return normalized;
}

/**
 * Checks whether an email matches the sole authorized Admin identity.
 *
 * @param {string} email
 * @returns {boolean}
 */
export function isAuthorizedAdminEmail(email) {
  return normalizeAdminLoginEmail(email) === AUTHORIZED_ADMIN_EMAIL;
}

/**
 * Verifies authorized Admin credentials using salted SHA-256 digest comparison.
 *
 * @param {string} email
 * @param {string} password
 * @returns {boolean}
 */
export function verifyAuthorizedAdminCredentials(email, password) {
  const normEmail = normalizeAdminLoginEmail(email);
  if (normEmail !== AUTHORIZED_ADMIN_EMAIL || typeof password !== 'string' || !password) {
    return false;
  }
  const digest = sha256Hex(`${ADMIN_CREDENTIAL_SALT}:${normEmail}:${password}`);
  if (digest.length !== ADMIN_CREDENTIAL_DIGEST.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < digest.length; i++) {
    diff |= digest.charCodeAt(i) ^ ADMIN_CREDENTIAL_DIGEST.charCodeAt(i);
  }
  return diff === 0;
}

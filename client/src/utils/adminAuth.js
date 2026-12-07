/**
 * MOVEX — Authorized Super Admin Identity Helper
 *
 * Strictly scopes Admin UI routing checks to the sole authorized Super Admin
 * email (`aloksingh10082005@gmail.com`). All credential verification,
 * password hashing, session issuance, and authorization enforcement occur
 * exclusively on the backend.
 */

export const AUTHORIZED_ADMIN_EMAIL = 'aloksingh10082005@gmail.com';
export const AUTHORIZED_ADMIN_ALIAS = 'aloksingh10082005@gmail';

/**
 * Normalizes login identifier so accidental `@gmail` shorthand maps cleanly
 * to the sole authorized Super Admin address (`aloksingh10082005@gmail.com`).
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
 * Checks whether an email matches the sole authorized Super Admin identity.
 *
 * @param {string} email
 * @returns {boolean}
 */
export function isAuthorizedAdminEmail(email) {
  return String(email || '').trim().toLowerCase() === AUTHORIZED_ADMIN_EMAIL;
}


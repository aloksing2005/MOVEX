/**
 * Trusted user profile avatar & display helpers.
 * Never reads or exposes tokens, passwords, or sensitive session fields.
 */

const SAFE_AVATAR_FIELDS = [
  'profilePhoto',
  'profileImage',
  'avatarUrl',
  'avatar',
  'photoUrl',
  'picture',
  'photoURL',
  'image',
];

/**
 * Extracts and validates a safe profile image URL from an authenticated user object.
 * Accepts relative root paths (`/uploads/...`) or explicit `http:` / `https:` URLs only.
 * Rejects protocol-relative URLs (`//...`) and executable schemes (`javascript:`, etc.).
 *
 * @param {Record<string, unknown> | null | undefined} user
 * @returns {string | null}
 */
export function getSafeAvatarUrl(user) {
  if (!user || typeof user !== 'object') {
    return null;
  }

  for (const field of SAFE_AVATAR_FIELDS) {
    const raw = user[field];
    if (typeof raw !== 'string') continue;

    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
      return trimmed;
    }

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return trimmed;
      }
    } catch {
      // Ignore malformed URLs and continue checking fallback fields
    }
  }

  return null;
}

/**
 * Builds clean 1-2 character uppercase initials from a display name.
 * Returns an empty string when no alphabetic/numeric name is available so UI can render a neutral icon.
 *
 * @param {string | null | undefined} name
 * @returns {string}
 */
export function getUserInitials(name) {
  if (typeof name !== 'string') return '';
  const cleaned = name.replace(/\([^)]*\)/g, ' ');
  const parts = cleaned.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) {
    return parts[0].charAt(0).toUpperCase();
  }
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

/**
 * Projects only non-sensitive identity metadata safe for rendering in the header dropdown.
 *
 * @param {Record<string, unknown> | null | undefined} user
 * @returns {{ displayName: string, email: string, roleLabel: string }}
 */
export function getSafeProfileSummary(user) {
  if (!user || typeof user !== 'object') {
    return { displayName: 'Account', email: '', roleLabel: '' };
  }

  const displayName =
    typeof user.name === 'string' && user.name.trim() ? user.name.trim() : 'Account';
  const email = typeof user.email === 'string' && user.email.trim() ? user.email.trim() : '';

  let roleLabel = '';
  if (user.role === 'admin') roleLabel = 'Admin';
  else if (user.role === 'driver') roleLabel = 'Driver Partner';
  else if (user.role === 'user' || user.role === 'passenger') roleLabel = 'Customer';

  return { displayName, email, roleLabel };
}

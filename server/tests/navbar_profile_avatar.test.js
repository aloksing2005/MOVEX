/**
 * MOVEX — Navbar Profile Avatar & Sign-Out Dropdown Verification Suite
 *
 * Runs with Node native test runner:
 * node --test server/tests/navbar_profile_avatar.test.js
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  getSafeAvatarUrl,
  getSafeProfileSummary,
  getUserInitials,
} from '../../client/src/utils/userAvatar.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const navbarPath = path.resolve(__dirname, '../../client/src/components/Navbar.jsx');
const navbarSource = fs.readFileSync(navbarPath, 'utf8');

describe('1. Trusted Profile Avatar URL Resolution & Fallback Helpers', () => {
  test('1.1 Extracts trusted http/https and relative profile photo URLs', () => {
    assert.equal(
      getSafeAvatarUrl({ profilePhoto: 'https://cdn.movex.example/u/alok.png' }),
      'https://cdn.movex.example/u/alok.png'
    );
    assert.equal(
      getSafeAvatarUrl({ profileImage: 'http://localhost:5000/uploads/avatar.jpg' }),
      'http://localhost:5000/uploads/avatar.jpg'
    );
    assert.equal(
      getSafeAvatarUrl({ avatarUrl: '/uploads/profiles/driver-1.webp' }),
      '/uploads/profiles/driver-1.webp'
    );
    assert.equal(
      getSafeAvatarUrl({ picture: 'https://lh3.googleusercontent.com/a/google-oauth-photo' }),
      'https://lh3.googleusercontent.com/a/google-oauth-photo'
    );
    assert.equal(
      getSafeAvatarUrl({ photoURL: 'https://lh3.googleusercontent.com/a/photo-url' }),
      'https://lh3.googleusercontent.com/a/photo-url'
    );
  });

  test('1.2 Rejects unsafe schemes, protocol-relative URLs, and empty values', () => {
    assert.equal(getSafeAvatarUrl(null), null);
    assert.equal(getSafeAvatarUrl({}), null);
    assert.equal(getSafeAvatarUrl({ profilePhoto: '   ' }), null);
    assert.equal(getSafeAvatarUrl({ profilePhoto: 'javascript:alert(1)' }), null);
    assert.equal(getSafeAvatarUrl({ avatarUrl: 'data:text/html,<script>alert(1)</script>' }), null);
    assert.equal(getSafeAvatarUrl({ avatar: '//evil.example/avatar.png' }), null);
  });

  test('1.3 Computes clean initials and falls back to empty string when nameless', () => {
    assert.equal(getUserInitials('Alok'), 'A');
    assert.equal(getUserInitials('Alok Singh'), 'AS');
    assert.equal(getUserInitials('  Priya Sharma Verma  '), 'PV');
    assert.equal(getUserInitials('Aarav Sharma (Demo Customer)'), 'AS');
    assert.equal(getUserInitials(''), '');
    assert.equal(getUserInitials('   '), '');
    assert.equal(getUserInitials(null), '');
  });

  test('1.4 Projects only safe profile fields without exposing tokens or secrets', () => {
    const summary = getSafeProfileSummary({
      id: 'user-1',
      name: 'Alok Singh',
      email: 'alok@movex.test',
      role: 'admin',
      token: 'secret-jwt-token',
      password: 'hashed-password',
    });

    assert.deepEqual(summary, {
      displayName: 'Alok Singh',
      email: 'alok@movex.test',
      roleLabel: 'Admin',
    });
    assert.equal('token' in summary, false);
    assert.equal('password' in summary, false);
  });
});

describe('2. Navbar Profile Avatar Menu & Sign-Out UI Contract', () => {
  test('2.1 Removes separate permanent Sign Out button and renders top-right avatar trigger', () => {
    assert.equal(navbarSource.includes('id="nav-logout-btn"'), false);
    assert.equal(navbarSource.includes('id="nav-dashboard-link"'), false);
    assert.equal(navbarSource.includes('id="nav-user-menu"'), true);
    assert.equal(navbarSource.includes('id="nav-user-avatar-btn"'), true);
    assert.equal(navbarSource.includes('id="nav-profile-dropdown"'), true);
    assert.equal(navbarSource.includes('id="nav-dropdown-logout-btn"'), true);
  });

  test('2.2 Enforces image error fallback, chevron, dropdown items, ARIA semantics, and logout guard', () => {
    assert.equal(navbarSource.includes('onImageError={() => setFailedAvatarUrl(safeAvatarUrl)}'), true);
    assert.equal(navbarSource.includes('onError={onImageError}'), true);
    assert.equal(navbarSource.includes('<ChevronDownIcon rotated={profileMenuOpen} />'), true);
    assert.equal(navbarSource.includes('id="nav-profile-dropdown-avatar"'), true);
    assert.equal(navbarSource.includes('id="nav-dropdown-profile-link"'), true);
    assert.equal(navbarSource.includes('id="nav-dropdown-settings-link"'), true);
    assert.equal(navbarSource.includes('id="nav-dropdown-rides-link"'), true);
    assert.equal(navbarSource.includes('movex-profile-dropdown'), true);
    assert.equal(navbarSource.includes("objectFit: 'cover'"), true);
    assert.equal(navbarSource.includes('aria-haspopup="menu"'), true);
    assert.equal(navbarSource.includes('aria-expanded={profileMenuOpen}'), true);
    assert.equal(navbarSource.includes('role="menu"'), true);
    assert.equal(navbarSource.includes('role="menuitem"'), true);
    assert.equal(navbarSource.includes("event.key === 'Escape'"), true);
    assert.equal(navbarSource.includes('if (loggingOut) return;'), true);
  });
});

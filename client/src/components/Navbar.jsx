/**
 * MOVEX — Premium Navbar Component (Phase 8.1)
 *
 * Top navigation bar with clean consumer-grade mobility aesthetics.
 * Features:
 *  - Elevated white surface with subtle border and shadow
 *  - High-contrast typography (Inter & Space Grotesk)
 *  - Full touch-target compliance (>= 44px)
 *  - Accessible mobile drawer with explicit ARIA attributes
 *  - Auth-aware with clear role separation (Passenger vs Driver)
 */

import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth.js';
import {
  getSafeAvatarUrl,
  getSafeProfileSummary,
  getUserInitials,
} from '../utils/userAvatar.js';

function NeutralUserIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function SignOutIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

function Navbar() {
  const [openDrawerPath, setOpenDrawerPath] = useState(null);
  const [openProfilePath, setOpenProfilePath] = useState(null);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const { isAuthenticated, user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const profileMenuRef = useRef(null);
  const avatarButtonRef = useRef(null);
  const dropdownRef = useRef(null);

  const menuOpen = openDrawerPath === pathname;
  const profileMenuOpen = openProfilePath === pathname;

  function setMenuOpen(next) {
    setOpenDrawerPath((prevPath) => {
      const isCurrentlyOpen = prevPath === pathname;
      const shouldOpen = typeof next === 'function' ? next(isCurrentlyOpen) : Boolean(next);
      return shouldOpen ? pathname : null;
    });
  }

  function setProfileMenuOpen(next) {
    setOpenProfilePath((prevPath) => {
      const isCurrentlyOpen = prevPath === pathname;
      const shouldOpen = typeof next === 'function' ? next(isCurrentlyOpen) : Boolean(next);
      return shouldOpen ? pathname : null;
    });
  }

  const isDriver = user?.role === 'driver';
  const isAdmin = user?.role === 'admin';
  const safeAvatarUrl = getSafeAvatarUrl(user);
  const showAvatarImage = Boolean(safeAvatarUrl) && failedAvatarUrl !== safeAvatarUrl;
  const userInitials = getUserInitials(user?.name);
  const { displayName, email, roleLabel } = getSafeProfileSummary(user);

  useEffect(() => {
    if (!profileMenuOpen) return undefined;

    function handleOutsidePointer(event) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setOpenProfilePath(null);
      }
    }

    function handleEscapeKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpenProfilePath(null);
        avatarButtonRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handleOutsidePointer);
    document.addEventListener('touchstart', handleOutsidePointer);
    document.addEventListener('keydown', handleEscapeKey);

    return () => {
      document.removeEventListener('mousedown', handleOutsidePointer);
      document.removeEventListener('touchstart', handleOutsidePointer);
      document.removeEventListener('keydown', handleEscapeKey);
    };
  }, [profileMenuOpen]);

  const links = [
    { label: 'Home', to: '/' },
    ...(isAuthenticated
      ? isAdmin
        ? [
            { label: 'Admin Console', to: '/admin/dashboard' },
            { label: 'Services', to: '/services' },
            { label: 'About', to: '/#about' },
            { label: 'Contact', to: '/#contact' },
          ]
        : isDriver
        ? [
            { label: 'Driver Console', to: '/driver/dashboard' },
            { label: 'Services', to: '/services' },
            { label: 'About', to: '/#about' },
            { label: 'Contact', to: '/#contact' },
          ]
        : [
            { label: 'Book a Ride', to: '/book-ride' },
            { label: 'My Rides', to: '/my-rides' },
            { label: 'Services', to: '/services' },
            { label: 'About', to: '/#about' },
            { label: 'Contact', to: '/#contact' },
          ]
      : [
          { label: 'Services', to: '/services' },
          { label: 'How It Works', to: '/#how-it-works' },
          { label: 'Why MOVEX', to: '/#why-movex' },
          { label: 'Drive with Us', to: '/#driver-partner' },
          { label: 'About', to: '/#about' },
          { label: 'Contact', to: '/#contact' },
        ]),
  ];

  const dashboardTarget = isAdmin ? '/admin/dashboard' : isDriver ? '/driver/dashboard' : '/dashboard';
  const dashboardLabel = isAdmin ? 'Admin Console' : isDriver ? 'Driver Console' : 'My Dashboard';

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setProfileMenuOpen(false);
    setMenuOpen(false);

    try {
      await Promise.resolve(logout());
      navigate('/');
    } finally {
      setLoggingOut(false);
    }
  }

  function handleAvatarToggle() {
    setMenuOpen(false);
    setProfileMenuOpen((prev) => !prev);
  }

  function handleMobileMenuToggle() {
    setProfileMenuOpen(false);
    setMenuOpen((prev) => !prev);
  }

  function handleDropdownKeyDown(event) {
    if (!dropdownRef.current) return;
    const items = Array.from(dropdownRef.current.querySelectorAll('[role="menuitem"]:not(:disabled)'));
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = items[(currentIndex + 1) % items.length];
      next?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = items[(currentIndex - 1 + items.length) % items.length];
      prev?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  function handleNavClick(to) {
    setMenuOpen(false);
    if (to.startsWith('/#')) {
      const id = to.slice(2);
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }

  return (
    <header style={{ position: 'sticky', top: 0, zIndex: 100, width: '100%' }}>
      {/* Persistent Demo Notice Banner (Phase 8.57) */}
      <aside
        id="demo-environment-banner"
        aria-label="Demonstration Notice"
        style={{
          backgroundColor: '#fffbeb',
          borderBottom: '1px solid #fde68a',
          padding: '0.45rem 1rem',
          textAlign: 'center',
          fontSize: '0.8rem',
          color: '#92400e',
          fontWeight: '500',
          lineHeight: '1.4',
        }}
      >
        <strong style={{ fontWeight: '700', marginRight: '0.4rem' }}>[DEMO ENVIRONMENT]</strong>
        Demonstration environment — public ride booking is disabled. Fare values are estimates; no payment is processed.
      </aside>

      <nav
        id="main-nav"
        style={{
          backgroundColor: '#ffffff',
          borderBottom: '1px solid var(--color-brand-border)',
          boxShadow: 'var(--shadow-sm)',
          width: '100%',
        }}
      >
      <div
        style={{
          maxWidth: '1200px',
          margin: '0 auto',
          padding: '0 1.25rem',
          height: '68px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        {/* Brand Logo */}
        <Link
          to="/"
          id="nav-logo"
          style={{
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            minHeight: '44px',
            flexShrink: 0,
          }}
        >
          <span
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: 'linear-gradient(135deg, var(--color-brand-primary), #0ea5e9)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.15rem',
              fontWeight: '900',
              color: '#ffffff',
              fontFamily: 'var(--font-heading)',
              boxShadow: '0 2px 8px rgba(37, 99, 235, 0.25)',
            }}
          >
            M
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.35rem' }}>
            <span
              style={{
                fontFamily: 'var(--font-heading)',
                fontWeight: '800',
                fontSize: '1.35rem',
                color: 'var(--color-text-primary)',
                letterSpacing: '-0.03em',
              }}
            >
              MOVEX
            </span>
            {isDriver && (
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  padding: '0.12rem 0.45rem',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: '#ecfdf5',
                  color: '#059669',
                  border: '1px solid #a7f3d0',
                }}
              >
                Partner
              </span>
            )}
          </div>
        </Link>

        {/* Desktop Nav Links */}
        <div
          style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}
          className="nav-desktop-group"
        >
          {links.map(({ label, to }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => handleNavClick(to)}
              style={({ isActive }) => {
                const isHash = to.startsWith('/#');
                const active = !isHash && isActive;
                return {
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: '44px',
                  padding: '0.5rem 0.65rem',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.88rem',
                  fontWeight: active ? '600' : '500',
                  color: active ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
                  backgroundColor: active ? 'rgba(13, 148, 136, 0.08)' : 'transparent',
                  textDecoration: 'none',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.15s ease',
                };
              }}
            >
              {label}
            </NavLink>
          ))}
        </div>

        {/* Right Header Controls: Unauthenticated Desktop CTAs + Authenticated Avatar Menu + Mobile Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexShrink: 0 }}>
          {!isAuthenticated && (
            <div
              style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexShrink: 0 }}
              className="nav-desktop-group"
            >
              <Link
                to="/login"
                id="nav-cta-signin"
                className="btn-ghost"
                style={{ padding: '0.5rem 1rem', fontSize: '0.88rem', whiteSpace: 'nowrap' }}
              >
                Sign In
              </Link>
              <Link
                to="/register"
                id="nav-cta-register"
                className="btn-primary"
                style={{ padding: '0.5rem 1.05rem', fontSize: '0.88rem', whiteSpace: 'nowrap' }}
              >
                Get Started
              </Link>
            </div>
          )}

          {isAuthenticated && (
            <div
              ref={profileMenuRef}
              id="nav-user-menu"
              style={{ position: 'relative', display: 'flex', alignItems: 'center', flexShrink: 0 }}
            >
              <button
                ref={avatarButtonRef}
                id="nav-user-avatar-btn"
                type="button"
                onClick={handleAvatarToggle}
                aria-label={`Account menu for ${displayName}`}
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                aria-controls="nav-profile-dropdown"
                title={displayName}
                style={{
                  width: '44px',
                  height: '44px',
                  padding: '2px',
                  borderRadius: '9999px',
                  border: profileMenuOpen
                    ? '2px solid var(--color-brand-primary)'
                    : '2px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: profileMenuOpen
                    ? '0 0 0 3px rgba(13, 148, 136, 0.16)'
                    : '0 1px 3px rgba(15, 23, 42, 0.08)',
                  transition: 'border-color 0.15s ease, box-shadow 0.15s ease, transform 0.1s ease',
                  overflow: 'hidden',
                }}
              >
                {showAvatarImage ? (
                  <img
                    src={safeAvatarUrl}
                    alt={`${displayName} profile photo`}
                    onError={() => setFailedAvatarUrl(safeAvatarUrl)}
                    style={{
                      width: '100%',
                      height: '100%',
                      borderRadius: '9999px',
                      objectFit: 'cover',
                      display: 'block',
                    }}
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    style={{
                      width: '100%',
                      height: '100%',
                      borderRadius: '9999px',
                      background:
                        'linear-gradient(135deg, var(--color-brand-primary) 0%, var(--color-navy-hero) 100%)',
                      color: '#ffffff',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontFamily: 'var(--font-heading)',
                      fontSize: '0.875rem',
                      fontWeight: '700',
                      letterSpacing: '0.02em',
                    }}
                  >
                    {userInitials || <NeutralUserIcon />}
                  </span>
                )}
              </button>

              {profileMenuOpen && (
                <div
                  ref={dropdownRef}
                  id="nav-profile-dropdown"
                  role="menu"
                  aria-labelledby="nav-user-avatar-btn"
                  onKeyDown={handleDropdownKeyDown}
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 0.5rem)',
                    right: 0,
                    width: 'min(264px, calc(100vw - 1.5rem))',
                    backgroundColor: '#ffffff',
                    border: '1px solid var(--color-brand-border)',
                    borderRadius: '14px',
                    boxShadow:
                      '0 14px 32px -6px rgba(15, 23, 42, 0.16), 0 4px 12px -2px rgba(15, 23, 42, 0.06)',
                    padding: '0.5rem',
                    zIndex: 80,
                  }}
                >
                  <div
                    style={{
                      padding: '0.625rem 0.75rem',
                      borderBottom: '1px solid #f1f5f9',
                      marginBottom: '0.375rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                      }}
                    >
                      <span
                        id="nav-profile-display-name"
                        style={{
                          fontFamily: 'var(--font-heading)',
                          fontSize: '0.9375rem',
                          fontWeight: '700',
                          color: 'var(--color-text-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {displayName}
                      </span>
                      {roleLabel && (
                        <span
                          style={{
                            flexShrink: 0,
                            padding: '0.125rem 0.5rem',
                            borderRadius: '9999px',
                            backgroundColor: '#f0fdfa',
                            border: '1px solid #99f6e4',
                            color: '#0f766e',
                            fontSize: '0.6875rem',
                            fontWeight: '700',
                            textTransform: 'uppercase',
                            letterSpacing: '0.03em',
                          }}
                        >
                          {roleLabel}
                        </span>
                      )}
                    </div>
                    {email && (
                      <p
                        id="nav-profile-email"
                        style={{
                          marginTop: '0.2rem',
                          fontSize: '0.8125rem',
                          color: 'var(--color-text-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {email}
                      </p>
                    )}
                  </div>

                  <Link
                    to={dashboardTarget}
                    id="nav-dropdown-dashboard-link"
                    role="menuitem"
                    onClick={() => setProfileMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      minHeight: '42px',
                      padding: '0.5rem 0.75rem',
                      borderRadius: '10px',
                      color: 'var(--color-text-primary)',
                      textDecoration: 'none',
                      fontSize: '0.875rem',
                      fontWeight: '600',
                      transition: 'background-color 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#f8fafc';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    <span>{dashboardLabel}</span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                      &rarr;
                    </span>
                  </Link>

                  <div
                    role="separator"
                    style={{
                      height: '1px',
                      backgroundColor: '#f1f5f9',
                      margin: '0.375rem 0',
                    }}
                  />

                  <button
                    id="nav-dropdown-logout-btn"
                    type="button"
                    role="menuitem"
                    disabled={loggingOut}
                    onClick={handleLogout}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.625rem',
                      minHeight: '42px',
                      padding: '0.5rem 0.75rem',
                      borderRadius: '10px',
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: '#dc2626',
                      fontFamily: 'var(--font-body)',
                      fontSize: '0.875rem',
                      fontWeight: '600',
                      textAlign: 'left',
                      cursor: loggingOut ? 'not-allowed' : 'pointer',
                      transition: 'background-color 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      if (!loggingOut) e.currentTarget.style.backgroundColor = '#fef2f2';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    <SignOutIcon />
                    <span>{loggingOut ? 'Signing Out...' : 'Sign Out'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Mobile Hamburger Button */}
          <button
            id="nav-hamburger"
            onClick={handleMobileMenuToggle}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            style={{
              background: '#ffffff',
              border: '1px solid var(--color-brand-border-strong)',
              color: 'var(--color-text-primary)',
              width: '44px',
              height: '44px',
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
              transition: 'background-color 0.15s ease',
            }}
            className="nav-mobile-toggle"
          >
            {menuOpen ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="3" y1="12" x2="21" y2="12"></line>
                <line x1="3" y1="6" x2="21" y2="6"></line>
                <line x1="3" y1="18" x2="21" y2="18"></line>
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {menuOpen && (
        <div
          id="mobile-menu"
          className="nav-mobile-drawer"
          style={{
            backgroundColor: '#ffffff',
            borderTop: '1px solid var(--color-brand-border)',
            boxShadow: 'var(--shadow-lg)',
            padding: '1.25rem 1.25rem 1.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
            maxHeight: 'calc(100vh - 80px)',
            overflowY: 'auto',
          }}
        >
          {links.map(({ label, to }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => handleNavClick(to)}
              style={({ isActive }) => {
                const isHash = to.startsWith('/#');
                const active = !isHash && isActive;
                return {
                  display: 'flex',
                  alignItems: 'center',
                  minHeight: '44px',
                  padding: '0.75rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '1rem',
                  fontWeight: active ? '600' : '500',
                  color: active ? 'var(--color-brand-primary)' : 'var(--color-text-primary)',
                  backgroundColor: active ? 'rgba(13, 148, 136, 0.08)' : 'transparent',
                  textDecoration: 'none',
                };
              }}
            >
              {label}
            </NavLink>
          ))}

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              marginTop: '0.75rem',
              paddingTop: '0.75rem',
              borderTop: '1px solid var(--color-brand-border)',
            }}
          >
            {isAuthenticated ? (
              <Link
                to={dashboardTarget}
                className="btn-ghost"
                onClick={() => setMenuOpen(false)}
                style={{ width: '100%', textAlign: 'center', justifyContent: 'center' }}
              >
                {dashboardLabel}
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="btn-ghost"
                  onClick={() => setMenuOpen(false)}
                  style={{ width: '100%', textAlign: 'center', justifyContent: 'center' }}
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="btn-primary"
                  onClick={() => setMenuOpen(false)}
                  style={{ width: '100%', textAlign: 'center', justifyContent: 'center' }}
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </nav>
  </header>
);
}

export default Navbar;

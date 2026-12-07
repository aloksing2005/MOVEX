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
import { usePublicConfig } from '../context/PublicConfigContext.jsx';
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

function ChevronDownIcon({ rotated = false }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{
        transition: 'transform 0.18s ease',
        transform: rotated ? 'rotate(180deg)' : 'rotate(0deg)',
        color: '#475569',
        flexShrink: 0,
      }}
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

function UserProfileIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function SettingsCogIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function RideHistoryIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15 14" />
    </svg>
  );
}

function SteeringWheelIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2.2" />
      <path d="M12 14.2v6.8" />
      <path d="M3.4 9.5l6.6 2.1" />
      <path d="M20.6 9.5l-6.6 2.1" />
    </svg>
  );
}

function AvatarVisual({ showImage, src, alt, initials, onImageError, sizePx = 36, fontSize = '0.82rem' }) {
  if (showImage) {
    return (
      <img
        src={src}
        alt={alt}
        onError={onImageError}
        style={{
          width: `${sizePx}px`,
          height: `${sizePx}px`,
          borderRadius: '9999px',
          objectFit: 'cover',
          display: 'block',
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      style={{
        width: `${sizePx}px`,
        height: `${sizePx}px`,
        borderRadius: '9999px',
        background:
          'linear-gradient(135deg, var(--color-brand-primary) 0%, var(--color-navy-hero) 100%)',
        color: '#ffffff',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'var(--font-heading)',
        fontSize,
        fontWeight: '700',
        letterSpacing: '0.02em',
        flexShrink: 0,
      }}
    >
      {initials || <NeutralUserIcon />}
    </span>
  );
}

function Navbar() {
  const [openDrawerPath, setOpenDrawerPath] = useState(null);
  const [openProfilePath, setOpenProfilePath] = useState(null);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const { isAuthenticated, user, logout } = useAuth();
  const { demoMode } = usePublicConfig();
  const navigate = useNavigate();
  const location = useLocation();
  const { pathname } = location;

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
    ...(isAuthenticated
      ? isAdmin
        ? [
            { label: 'Overview', to: '/admin/dashboard?tab=overview' },
            { label: 'Customers', to: '/admin/dashboard?tab=customers' },
            { label: 'Drivers', to: '/admin/dashboard?tab=drivers' },
            { label: 'Services', to: '/admin/dashboard?tab=services' },
            { label: 'Bookings', to: '/admin/dashboard?tab=bookings' },
            { label: 'Reports', to: '/admin/dashboard?tab=reports' },
            { label: 'Settings', to: '/admin/dashboard?tab=settings' },
          ]
        : isDriver
        ? [
            { label: 'Dashboard', to: '/driver/dashboard?tab=dashboard' },
            { label: 'Applications', to: '/driver/dashboard?tab=applications' },
            { label: 'Documents', to: '/driver/dashboard?tab=documents' },
            { label: 'Jobs', to: '/driver/dashboard?tab=jobs' },
            { label: 'Profile', to: '/driver/dashboard?tab=profile' },
          ]
        : [
            { label: 'Home', to: '/customer/dashboard?tab=home' },
            { label: 'Services', to: '/customer/dashboard?tab=services' },
            { label: 'My Bookings', to: '/customer/dashboard?tab=bookings' },
            { label: 'Profile', to: '/customer/dashboard?tab=profile' },
          ]
      : [
          { label: 'Home', to: '/' },
          { label: 'Services', to: '/services' },
          { label: 'About Us', to: '/#about' },
          { label: 'Contact', to: '/#contact' },
        ]),
  ];

  const dashboardTarget = isAdmin ? '/admin/dashboard' : isDriver ? '/driver/dashboard' : '/customer/dashboard';
  const dashboardLabel = isAdmin ? 'Admin Dashboard' : isDriver ? 'Driver Dashboard' : 'Customer Dashboard';
  const isPublicHomePage = !isAuthenticated && location.pathname === '/';

  function isNavItemActive(to) {
    if (!to || to.startsWith('/#')) return false;
    const [targetPath, targetSearch] = to.split('?');
    if (location.pathname !== targetPath) return false;
    if (!targetSearch) return true;
    const targetTab = new URLSearchParams(targetSearch).get('tab');
    const currentTab = new URLSearchParams(location.search).get('tab');
    if (!currentTab) {
      return targetTab === 'home' || targetTab === 'dashboard' || targetTab === 'overview';
    }
    return currentTab === targetTab;
  }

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
      {/* Persistent Demo Notice Banner — strictly gated by backend DEMO_MODE */}
      {demoMode && (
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
      )}

      <nav
        id="main-nav"
        style={{
          position: 'relative',
          backgroundColor: isPublicHomePage ? 'rgba(255, 253, 245, 0.96)' : '#ffffff',
          backdropFilter: isPublicHomePage ? 'blur(10px)' : undefined,
          WebkitBackdropFilter: isPublicHomePage ? 'blur(10px)' : undefined,
          borderBottom: isPublicHomePage ? '1px solid #EFE4C4' : '1px solid var(--color-brand-border)',
          boxShadow: 'var(--shadow-sm)',
          width: '100%',
        }}
      >
      <div
        style={{
          maxWidth: '1200px',
          margin: '0 auto',
          padding: '0 clamp(0.65rem, 3vw, 1.25rem)',
          height: '68px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.4rem',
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
            gap: 'clamp(0.4rem, 1.8vw, 0.65rem)',
            minHeight: '44px',
            flexShrink: 0,
          }}
        >
          <span
            style={{
              width: 'clamp(32px, 8vw, 36px)',
              height: 'clamp(32px, 8vw, 36px)',
              borderRadius: '10px',
              background: 'linear-gradient(135deg, var(--color-brand-primary), #0ea5e9)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.1rem',
              fontWeight: '900',
              color: '#ffffff',
              fontFamily: 'var(--font-heading)',
              boxShadow: '0 2px 8px rgba(37, 99, 235, 0.25)',
              flexShrink: 0,
            }}
          >
            M
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.35rem' }}>
            <span
              style={{
                fontFamily: 'var(--font-heading)',
                fontWeight: '800',
                fontSize: 'clamp(1.1rem, 3.8vw, 1.35rem)',
                color: isPublicHomePage ? '#172033' : 'var(--color-text-primary)',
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
          {links.map(({ label, to }) => {
            const active = isNavItemActive(to);
            return (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={() => handleNavClick(to)}
                style={() => ({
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
                })}
              >
                {label}
              </NavLink>
            );
          })}
        </div>

        {/* Right Header Controls: Driver Portal CTA + Unauthenticated Desktop CTAs + Authenticated Avatar Menu + Mobile Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
          {!isAuthenticated && (
            <>
              <Link
                to="/admin/login"
                id="nav-admin-login-link"
                className="nav-desktop-group"
                style={{
                  alignItems: 'center',
                  minHeight: '40px',
                  padding: '0.4rem 0.65rem',
                  borderRadius: 'var(--radius-md)',
                  color: '#475569',
                  fontSize: '0.82rem',
                  fontWeight: '600',
                  textDecoration: 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                Admin Login
              </Link>

              <Link
                to="/login?role=driver"
                id="nav-driver-portal-btn"
                className="movex-driver-portal-btn"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  minHeight: '40px',
                  padding: '0.4rem clamp(0.55rem, 2.2vw, 0.85rem)',
                  borderRadius: '9999px',
                  background: 'linear-gradient(135deg, var(--color-navy-hero), #0f766e)',
                  color: '#ffffff',
                  border: '1px solid rgba(20, 184, 166, 0.45)',
                  fontSize: 'clamp(0.72rem, 2.5vw, 0.82rem)',
                  fontWeight: '700',
                  textDecoration: 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                <SteeringWheelIcon />
                <span>Driver Portal</span>
              </Link>

              <div
                style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexShrink: 0 }}
                className="nav-desktop-group"
              >
                <Link
                  to="/login"
                  id="nav-cta-signin"
                  className="btn-ghost"
                  style={{ padding: '0.5rem 0.9rem', fontSize: '0.86rem', whiteSpace: 'nowrap' }}
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  id="nav-cta-register"
                  className="btn-primary"
                  style={{ padding: '0.5rem 1rem', fontSize: '0.86rem', whiteSpace: 'nowrap' }}
                >
                  Sign Up
                </Link>
              </div>
            </>
          )}

          {isAuthenticated && (
            <div
              ref={profileMenuRef}
              id="nav-user-menu"
              className="nav-user-menu"
            >
              <button
                ref={avatarButtonRef}
                id="nav-user-avatar-btn"
                type="button"
                className="movex-avatar-trigger"
                onClick={handleAvatarToggle}
                aria-label={`Account menu for ${displayName}`}
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                aria-controls="nav-profile-dropdown"
                title={displayName}
                style={{
                  minHeight: '44px',
                  padding: '3px 9px 3px 3px',
                  borderRadius: '9999px',
                  border: profileMenuOpen
                    ? '1.5px solid var(--color-brand-primary)'
                    : '1.5px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: profileMenuOpen
                    ? '0 0 0 3px rgba(13, 148, 136, 0.16)'
                    : '0 1px 3px rgba(15, 23, 42, 0.08)',
                }}
              >
                <AvatarVisual
                  showImage={showAvatarImage}
                  src={safeAvatarUrl}
                  alt={`${displayName} profile photo`}
                  initials={userInitials}
                  onImageError={() => setFailedAvatarUrl(safeAvatarUrl)}
                  sizePx={36}
                  fontSize="0.82rem"
                />
                <ChevronDownIcon rotated={profileMenuOpen} />
              </button>

              {profileMenuOpen && (
                <div
                  ref={dropdownRef}
                  id="nav-profile-dropdown"
                  className="movex-profile-dropdown"
                  role="menu"
                  aria-labelledby="nav-user-avatar-btn"
                  onKeyDown={handleDropdownKeyDown}
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 0.55rem)',
                    right: 0,
                    width: 'min(292px, calc(100vw - 1.5rem))',
                    maxWidth: 'calc(100vw - 1.5rem)',
                    backgroundColor: '#ffffff',
                    border: '1px solid var(--color-brand-border)',
                    borderRadius: '16px',
                    boxShadow:
                      '0 18px 40px -8px rgba(15, 23, 42, 0.18), 0 6px 14px -3px rgba(15, 23, 42, 0.07)',
                    padding: '0.625rem',
                    zIndex: 140,
                  }}
                >
                  {/* Larger Avatar + Name + Email Header */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.55rem 0.625rem 0.75rem',
                      borderBottom: '1px solid #f1f5f9',
                      marginBottom: '0.4rem',
                    }}
                  >
                    <div
                      id="nav-profile-dropdown-avatar"
                      style={{
                        borderRadius: '9999px',
                        border: '2px solid #e2e8f0',
                        padding: '1px',
                        flexShrink: 0,
                      }}
                    >
                      <AvatarVisual
                        showImage={showAvatarImage}
                        src={safeAvatarUrl}
                        alt={`${displayName} larger avatar`}
                        initials={userInitials}
                        onImageError={() => setFailedAvatarUrl(safeAvatarUrl)}
                        sizePx={48}
                        fontSize="1rem"
                      />
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '0.35rem',
                        }}
                      >
                        <span
                          id="nav-profile-display-name"
                          style={{
                            fontFamily: 'var(--font-heading)',
                            fontSize: '0.94rem',
                            fontWeight: '700',
                            color: 'var(--color-text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: '100%',
                          }}
                        >
                          {displayName}
                        </span>
                        {roleLabel && (
                          <span
                            style={{
                              flexShrink: 0,
                              padding: '0.08rem 0.45rem',
                              borderRadius: '9999px',
                              backgroundColor: '#f0fdfa',
                              border: '1px solid #99f6e4',
                              color: '#0f766e',
                              fontSize: '0.62rem',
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
                            marginTop: '0.15rem',
                            fontSize: '0.8rem',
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
                  </div>

                  {/* Role-Safe Existing Destinations */}
                  <Link
                    to={isAdmin ? '/admin/dashboard?tab=overview' : isDriver ? '/driver/dashboard?tab=profile' : '/customer/dashboard?tab=profile'}
                    id="nav-dropdown-profile-link"
                    className="movex-dropdown-item"
                    role="menuitem"
                    onClick={() => setProfileMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.625rem',
                      minHeight: '42px',
                      padding: '0.5rem 0.75rem',
                      borderRadius: '10px',
                      color: 'var(--color-text-primary)',
                      textDecoration: 'none',
                      fontSize: '0.875rem',
                      fontWeight: '600',
                    }}
                  >
                    <UserProfileIcon />
                    <span style={{ flex: 1 }}>My Profile</span>
                  </Link>

                  <Link
                    to={isAdmin ? '/admin/dashboard?tab=settings' : isDriver ? '/driver/dashboard?tab=profile' : '/customer/dashboard?tab=profile#customer-profile-edit-form'}
                    id="nav-dropdown-settings-link"
                    className="movex-dropdown-item"
                    role="menuitem"
                    onClick={() => setProfileMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.625rem',
                      minHeight: '42px',
                      padding: '0.5rem 0.75rem',
                      borderRadius: '10px',
                      color: 'var(--color-text-primary)',
                      textDecoration: 'none',
                      fontSize: '0.875rem',
                      fontWeight: '600',
                    }}
                  >
                    <SettingsCogIcon />
                    <span style={{ flex: 1 }}>Account Settings</span>
                  </Link>

                  <Link
                    to={isAdmin ? '/admin/dashboard?tab=bookings' : isDriver ? '/driver/dashboard?tab=jobs' : '/my-rides'}
                    id="nav-dropdown-rides-link"
                    className="movex-dropdown-item"
                    role="menuitem"
                    onClick={() => setProfileMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.625rem',
                      minHeight: '42px',
                      padding: '0.5rem 0.75rem',
                      borderRadius: '10px',
                      color: 'var(--color-text-primary)',
                      textDecoration: 'none',
                      fontSize: '0.875rem',
                      fontWeight: '600',
                    }}
                  >
                    <RideHistoryIcon />
                    <span style={{ flex: 1 }}>
                      {isAdmin ? 'Bookings Monitor' : isDriver ? 'Simulation Jobs' : 'My Rides'}
                    </span>
                  </Link>

                  <div
                    role="separator"
                    style={{
                      height: '1px',
                      backgroundColor: '#f1f5f9',
                      margin: '0.4rem 0',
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
                      backgroundColor: loggingOut ? '#fef2f2' : 'transparent',
                      color: '#dc2626',
                      fontFamily: 'var(--font-body)',
                      fontSize: '0.875rem',
                      fontWeight: '600',
                      textAlign: 'left',
                      cursor: loggingOut ? 'not-allowed' : 'pointer',
                      opacity: loggingOut ? 0.8 : 1,
                      transition: 'background-color 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      if (!loggingOut) e.currentTarget.style.backgroundColor = '#fef2f2';
                    }}
                    onMouseLeave={(e) => {
                      if (!loggingOut) e.currentTarget.style.backgroundColor = 'transparent';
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
            backgroundColor: isPublicHomePage ? '#FFFDF5' : '#ffffff',
            borderTop: isPublicHomePage ? '1px solid #EFE4C4' : '1px solid var(--color-brand-border)',
            boxShadow: 'var(--shadow-lg)',
            padding: '1.15rem 1rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
            maxHeight: 'calc(100vh - 80px)',
            overflowY: 'auto',
          }}
        >
          {links.map(({ label, to }) => {
            const active = isNavItemActive(to);
            return (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={() => handleNavClick(to)}
                style={() => ({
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
                })}
              >
                {label}
              </NavLink>
            );
          })}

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
                  to="/login?role=driver"
                  id="nav-mobile-driver-portal-link"
                  className="movex-driver-portal-btn"
                  onClick={() => setMenuOpen(false)}
                  style={{
                    width: '100%',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem',
                    minHeight: '44px',
                    padding: '0.65rem 1rem',
                    borderRadius: 'var(--radius-md)',
                    background: 'linear-gradient(135deg, var(--color-navy-hero), #0f766e)',
                    color: '#ffffff',
                    border: '1px solid rgba(20, 184, 166, 0.45)',
                    fontWeight: '700',
                    fontSize: '0.95rem',
                    textDecoration: 'none',
                  }}
                >
                  <SteeringWheelIcon />
                  <span>Driver Portal</span>
                </Link>
                <Link
                  to="/admin/login"
                  id="nav-mobile-admin-login-link"
                  className="btn-ghost"
                  onClick={() => setMenuOpen(false)}
                  style={{ width: '100%', textAlign: 'center', justifyContent: 'center' }}
                >
                  Admin Login
                </Link>
                <Link
                  to="/login"
                  className="btn-ghost"
                  onClick={() => setMenuOpen(false)}
                  style={{ width: '100%', textAlign: 'center', justifyContent: 'center' }}
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  className="btn-primary"
                  onClick={() => setMenuOpen(false)}
                  style={{ width: '100%', textAlign: 'center', justifyContent: 'center' }}
                >
                  Sign Up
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

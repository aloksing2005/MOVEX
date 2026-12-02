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

import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useAuth } from '../hooks/useAuth.js';

function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { isAuthenticated, user, logout } = useAuth();
  const navigate = useNavigate();

  const isDriver = user?.role === 'driver';
  const isAdmin = user?.role === 'admin';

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

  function handleLogout() {
    logout();
    navigate('/');
    setMenuOpen(false);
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

        {/* Desktop Auth Actions */}
        <div
          style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexShrink: 0 }}
          className="nav-desktop-group"
        >
          {isAuthenticated ? (
            <>
              <Link
                to={dashboardTarget}
                id="nav-dashboard-link"
                className="btn-ghost"
                style={{
                  padding: '0.5rem 1.15rem',
                  fontSize: '0.9rem',
                }}
              >
                <span
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    backgroundColor: '#eff6ff',
                    color: 'var(--color-brand-primary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.75rem',
                    fontWeight: '700',
                  }}
                >
                  {user?.name?.[0]?.toUpperCase() || 'U'}
                </span>
                <span>{user?.name?.split(' ')[0] || 'Dashboard'}</span>
              </Link>
              <button
                id="nav-logout-btn"
                onClick={handleLogout}
                className="btn-ghost"
                style={{
                  padding: '0.5rem 1.15rem',
                  fontSize: '0.9rem',
                  borderColor: '#fecaca',
                  color: '#dc2626',
                }}
              >
                Sign Out
              </button>
            </>
          ) : (
            <>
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
            </>
          )}
        </div>

        {/* Mobile Hamburger Button */}
        <button
          id="nav-hamburger"
          onClick={() => setMenuOpen(!menuOpen)}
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
              <>
                <Link
                  to={dashboardTarget}
                  className="btn-ghost"
                  onClick={() => setMenuOpen(false)}
                  style={{ width: '100%', textAlign: 'center', justifyContent: 'center' }}
                >
                  👤 {user?.name?.split(' ')[0] || 'Dashboard'}
                </Link>
                <button
                  onClick={handleLogout}
                  className="btn-ghost"
                  style={{
                    width: '100%',
                    textAlign: 'center',
                    justifyContent: 'center',
                    color: '#dc2626',
                    borderColor: '#fecaca',
                  }}
                >
                  Sign Out
                </button>
              </>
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

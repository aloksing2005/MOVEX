/**
 * MOVEX — Premium Mobility Footer Component
 *
 * Modern Indian mobility platform footer with comprehensive navigation,
 * operating market disclosures, and controlled demonstration notices.
 */

import { Link, useLocation } from 'react-router-dom';
import { usePublicConfig } from '../context/PublicConfigContext.jsx';
import { useAuth } from '../hooks/useAuth.js';

const CURRENT_YEAR = new Date().getFullYear();

function Footer() {
  const year = CURRENT_YEAR;
  const location = useLocation();
  const { demoMode, commercial } = usePublicConfig();
  const { isAuthenticated } = useAuth();
  const isPublicHomePage = !isAuthenticated && location.pathname === '/';

  function handleHomeAnchorClick(id) {
    if (location.pathname === '/') {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }

  return (
    <footer
      id="site-footer"
      style={{
        backgroundColor: isPublicHomePage ? '#FFFDF5' : '#070d1e',
        borderTop: isPublicHomePage ? '1px solid #EFE4C4' : '1px solid rgba(255, 255, 255, 0.1)',
        padding: 'clamp(2.5rem, 5vw, 3.5rem) clamp(1rem, 3vw, 1.5rem) 2rem',
        color: isPublicHomePage ? '#64748B' : '#94a3b8',
        fontSize: '0.875rem',
        width: '100%',
      }}
    >
      <div
        style={{
          maxWidth: '1200px',
          margin: '0 auto',
        }}
      >
        {/* Top Grid: Brand & Link Columns */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
            gap: '2.25rem',
            marginBottom: '2.75rem',
          }}
        >
          {/* Column 1: Brand Info */}
          <div style={{ maxWidth: '340px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1rem' }}>
              <span
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  background: 'linear-gradient(135deg, #0d9488, #10b981)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1rem',
                  fontWeight: '900',
                  color: '#ffffff',
                  fontFamily: 'var(--font-heading)',
                  boxShadow: '0 2px 8px rgba(13, 148, 136, 0.4)',
                }}
              >
                M
              </span>
              <strong
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontWeight: '800',
                  color: isPublicHomePage ? '#172033' : '#ffffff',
                  letterSpacing: '-0.02em',
                  fontSize: '1.25rem',
                }}
              >
                MOVEX
              </strong>
            </div>
            <p style={{ color: isPublicHomePage ? '#64748B' : '#94a3b8', lineHeight: '1.65', fontSize: '0.875rem', marginBottom: '1.25rem' }}>
              All-in-one Indian mobility, hyperlocal parcel, and commercial freight platform across cities, towns, and rural routes.{demoMode ? ' Operating in controlled demonstration mode.' : ' Built with verified driver onboarding and DPDP Act 2023 compliance.'}
            </p>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.35rem 0.75rem',
                borderRadius: 'var(--radius-full)',
                backgroundColor: isPublicHomePage ? '#FFFFFF' : 'rgba(13, 148, 136, 0.15)',
                border: isPublicHomePage ? '1px solid #E5D9B6' : '1px solid rgba(13, 148, 136, 0.3)',
                color: isPublicHomePage ? '#0f766e' : '#2dd4bf',
                fontSize: '0.78rem',
                fontWeight: '600',
              }}
            >
              <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: isPublicHomePage ? '#0d9488' : '#2dd4bf' }} />
              Operating Hub: Indore, MP
            </div>
          </div>

          {/* Column 2: Mobility Services */}
          <div>
            <h4
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '0.9rem',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: isPublicHomePage ? '#172033' : '#ffffff',
                marginBottom: '1rem',
              }}
            >
              All 14 Services
            </h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <li>
                <Link to="/services" style={{ color: isPublicHomePage ? '#0f766e' : '#2dd4bf', textDecoration: 'none', transition: 'color 0.15s', fontWeight: '700' }}>
                  🚗 Passenger Mobility (7 Services)
                </Link>
              </li>
              <li>
                <Link to="/services" style={{ color: isPublicHomePage ? '#0f766e' : '#2dd4bf', textDecoration: 'none', transition: 'color 0.15s', fontWeight: '700' }}>
                  📦 Hyperlocal Parcel (3 Services)
                </Link>
              </li>
              <li>
                <Link to="/services" style={{ color: isPublicHomePage ? '#0f766e' : '#2dd4bf', textDecoration: 'none', transition: 'color 0.15s', fontWeight: '700' }}>
                  🚚 Freight &amp; Logistics (4 Services)
                </Link>
              </li>
              <li>
                <Link to="/services" style={{ color: isPublicHomePage ? '#1d4ed8' : '#38bdf8', textDecoration: 'none', transition: 'color 0.15s', fontWeight: '600' }}>
                  Explore 14-Service Catalogue →
                </Link>
              </li>
              <li>
                <Link to="/book-ride" style={{ color: isPublicHomePage ? '#059669' : '#34d399', textDecoration: 'none', transition: 'color 0.15s', fontWeight: '600' }}>
                  Launch Simulation Booking →
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Platform & Legal */}
          <div>
            <h4
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '0.9rem',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: isPublicHomePage ? '#172033' : '#ffffff',
                marginBottom: '1rem',
              }}
            >
              Company &amp; Access
            </h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <li>
                <Link to="/#about" onClick={() => handleHomeAnchorClick('about')} style={{ color: isPublicHomePage ? '#475569' : '#cbd5e1', textDecoration: 'none' }}>
                  About MOVEX
                </Link>
              </li>
              <li>
                <Link to="/#contact" onClick={() => handleHomeAnchorClick('contact')} style={{ color: isPublicHomePage ? '#475569' : '#cbd5e1', textDecoration: 'none' }}>
                  Contact Us
                </Link>
              </li>
              <li>
                <Link to="/help" style={{ color: isPublicHomePage ? '#475569' : '#cbd5e1', textDecoration: 'none' }}>
                  Help &amp; Support
                </Link>
              </li>
              <li>
                <Link to="/terms" style={{ color: isPublicHomePage ? '#475569' : '#cbd5e1', textDecoration: 'none' }}>
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>
                <Link to="/privacy" style={{ color: isPublicHomePage ? '#475569' : '#cbd5e1', textDecoration: 'none' }}>
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/login" style={{ color: isPublicHomePage ? '#2563eb' : '#60a5fa', textDecoration: 'none', fontWeight: '700' }}>
                  Passenger Login →
                </Link>
              </li>
              <li>
                <Link to="/login?role=driver" style={{ color: isPublicHomePage ? '#0f766e' : '#38bdf8', textDecoration: 'none', fontWeight: '700' }}>
                  Driver Portal →
                </Link>
              </li>
              <li>
                <Link to="/admin/login" style={{ color: isPublicHomePage ? '#64748B' : '#94a3b8', textDecoration: 'none', fontWeight: '600' }}>
                  Admin Login →
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 4: Contact & Disclosures */}
          <div id="contact">
            <h4
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '0.9rem',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: isPublicHomePage ? '#172033' : '#ffffff',
                marginBottom: '1rem',
              }}
            >
              Contact & Inquiry
            </h4>
            <p style={{ color: isPublicHomePage ? '#64748B' : '#94a3b8', fontSize: '0.85rem', lineHeight: '1.6', marginBottom: '0.75rem' }}>
              Founder & Project Representative:<br />
              <strong style={{ color: isPublicHomePage ? '#172033' : '#ffffff' }}>Alok Singh</strong>
            </p>
            <p style={{ color: isPublicHomePage ? '#64748B' : '#94a3b8', fontSize: '0.85rem', lineHeight: '1.6', marginBottom: '0.75rem' }}>
              Direct Inquiry Channel:<br />
              <a href="mailto:aloksingh10082005@gmail.com" style={{ color: isPublicHomePage ? '#0f766e' : '#2dd4bf', textDecoration: 'none', wordBreak: 'break-word' }}>
                aloksingh10082005@gmail.com
              </a>
            </p>
            <p style={{ color: isPublicHomePage ? '#64748B' : '#64748b', fontSize: '0.78rem', lineHeight: '1.5' }}>
              Initial Target Market: Indore District, Madhya Pradesh, India.
            </p>
          </div>
        </div>

        {/* Controlled Demo Notice Banner in Footer */}
        <div
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: isPublicHomePage ? '#FFFFFF' : 'rgba(15, 23, 42, 0.7)',
            border: isPublicHomePage ? '1px solid #E5D9B6' : '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.75rem',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <span style={{ fontSize: '0.72rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', color: demoMode ? '#b45309' : '#047857', backgroundColor: demoMode ? (isPublicHomePage ? '#FEF3C7' : 'rgba(245, 158, 11, 0.15)') : (isPublicHomePage ? '#D1FAE5' : 'rgba(16, 185, 129, 0.15)'), padding: '0.2rem 0.55rem', borderRadius: '4px' }}>
            {demoMode ? 'Demo Mode' : (commercial?.dispatchAuthorized ? 'Commercial Operations' : 'Compliance & Onboarding')}
          </span>
          <p style={{ color: isPublicHomePage ? '#64748B' : '#94a3b8', fontSize: '0.8125rem', lineHeight: '1.5', margin: 0 }}>
            {demoMode
              ? 'MOVEX is currently in controlled demonstration mode. Fares shown are estimates; live commercial bookings and real payments are disabled.'
              : (commercial?.dispatchAuthorized
                ? 'MOVEX commercial operations are active under verified statutory licensing and DPDP Act 2023 compliance.'
                : 'Driver partner onboarding and statutory verification are active under DPDP Act 2023. Live commercial passenger dispatch remains locked pending statutory aggregator licensing.')}
          </p>
        </div>

        {/* Bottom Bar: Copyright */}
        <div
          style={{
            borderTop: isPublicHomePage ? '1px solid #EFE4C4' : '1px solid rgba(255, 255, 255, 0.08)',
            paddingTop: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
            fontSize: '0.8rem',
            color: isPublicHomePage ? '#64748B' : '#64748b',
          }}
        >
          <div>
            © {year} MOVEX. All rights reserved.
          </div>
          <div>
            Indore District, Madhya Pradesh • Mobility, Parcel &amp; Freight
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;

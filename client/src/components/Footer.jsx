/**
 * MOVEX — Premium Mobility Footer Component
 *
 * Modern Indian mobility platform footer with comprehensive navigation,
 * operating market disclosures, and controlled demonstration notices.
 */

import { Link, useLocation } from 'react-router-dom';

const CURRENT_YEAR = new Date().getFullYear();

function Footer() {
  const year = CURRENT_YEAR;
  const location = useLocation();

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
        backgroundColor: '#070d1e',
        borderTop: '1px solid rgba(255, 255, 255, 0.1)',
        padding: '3.5rem 1.5rem 2rem',
        color: '#94a3b8',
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
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '2.5rem',
            marginBottom: '3rem',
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
                  color: '#ffffff',
                  letterSpacing: '-0.02em',
                  fontSize: '1.25rem',
                }}
              >
                MOVEX
              </strong>
            </div>
            <p style={{ color: '#94a3b8', lineHeight: '1.65', fontSize: '0.875rem', marginBottom: '1.25rem' }}>
              All-in-one Indian mobility, hyperlocal parcel, and commercial freight platform across cities, towns, and rural routes. Operating in controlled demonstration mode.
            </p>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.35rem 0.75rem',
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'rgba(13, 148, 136, 0.15)',
                border: '1px solid rgba(13, 148, 136, 0.3)',
                color: '#2dd4bf',
                fontSize: '0.78rem',
                fontWeight: '600',
              }}
            >
              <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#2dd4bf' }} />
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
                color: '#ffffff',
                marginBottom: '1rem',
              }}
            >
              All 14 Services
            </h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <li>
                <Link to="/services" style={{ color: '#2dd4bf', textDecoration: 'none', transition: 'color 0.15s', fontWeight: '700' }}>
                  🚗 Passenger Mobility (7 Services)
                </Link>
              </li>
              <li>
                <Link to="/services" style={{ color: '#2dd4bf', textDecoration: 'none', transition: 'color 0.15s', fontWeight: '700' }}>
                  📦 Hyperlocal Parcel (3 Services)
                </Link>
              </li>
              <li>
                <Link to="/services" style={{ color: '#2dd4bf', textDecoration: 'none', transition: 'color 0.15s', fontWeight: '700' }}>
                  🚚 Freight &amp; Logistics (4 Services)
                </Link>
              </li>
              <li>
                <Link to="/services" style={{ color: '#38bdf8', textDecoration: 'none', transition: 'color 0.15s', fontWeight: '600' }}>
                  Explore 14-Service Catalogue →
                </Link>
              </li>
              <li>
                <Link to="/book-ride" style={{ color: '#34d399', textDecoration: 'none', transition: 'color 0.15s', fontWeight: '600' }}>
                  Launch Simulation Booking →
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Platform & Features */}
          <div>
            <h4
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '0.9rem',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: '#ffffff',
                marginBottom: '1rem',
              }}
            >
              Explore MOVEX
            </h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <li>
                <Link to="/#how-it-works" onClick={() => handleHomeAnchorClick('how-it-works')} style={{ color: '#94a3b8', textDecoration: 'none' }}>
                  How It Works
                </Link>
              </li>
              <li>
                <Link to="/#why-movex" onClick={() => handleHomeAnchorClick('why-movex')} style={{ color: '#94a3b8', textDecoration: 'none' }}>
                  Why MOVEX
                </Link>
              </li>
              <li>
                <Link to="/#driver-partner" onClick={() => handleHomeAnchorClick('driver-partner')} style={{ color: '#94a3b8', textDecoration: 'none' }}>
                  Drive with MOVEX
                </Link>
              </li>
              <li>
                <Link to="/#about" onClick={() => handleHomeAnchorClick('about')} style={{ color: '#94a3b8', textDecoration: 'none' }}>
                  Regional Coverage
                </Link>
              </li>
              <li>
                <Link to="/book-ride" style={{ color: '#2dd4bf', textDecoration: 'none', fontWeight: '600' }}>
                  Open Trip Simulator →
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
                color: '#ffffff',
                marginBottom: '1rem',
              }}
            >
              Contact & Inquiry
            </h4>
            <p style={{ color: '#94a3b8', fontSize: '0.85rem', lineHeight: '1.6', marginBottom: '0.75rem' }}>
              Founder & Project Representative:<br />
              <strong style={{ color: '#ffffff' }}>Alok Singh</strong>
            </p>
            <p style={{ color: '#94a3b8', fontSize: '0.85rem', lineHeight: '1.6', marginBottom: '0.75rem' }}>
              Direct Inquiry Channel:<br />
              <a href="mailto:aloksingh10082005@gmail.com" style={{ color: '#2dd4bf', textDecoration: 'none' }}>
                aloksingh10082005@gmail.com
              </a>
            </p>
            <p style={{ color: '#64748b', fontSize: '0.78rem', lineHeight: '1.5' }}>
              Initial Target Market: Indore District, Madhya Pradesh, India.
            </p>
          </div>
        </div>

        {/* Controlled Demo Notice Banner in Footer */}
        <div
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: 'rgba(15, 23, 42, 0.7)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.75rem',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <span style={{ fontSize: '0.72rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#f59e0b', backgroundColor: 'rgba(245, 158, 11, 0.15)', padding: '0.2rem 0.55rem', borderRadius: '4px' }}>
            Demo Mode
          </span>
          <p style={{ color: '#94a3b8', fontSize: '0.8125rem', lineHeight: '1.5', margin: 0 }}>
            MOVEX is currently in controlled demonstration mode. Fares shown are estimates; live commercial bookings and real payments are disabled.
          </p>
        </div>

        {/* Bottom Bar: Copyright */}
        <div
          style={{
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            paddingTop: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
            fontSize: '0.8rem',
            color: '#64748b',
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

/**
 * MOVEX — Footer Component (Phase 8.1)
 *
 * Clean consumer-grade mobility footer with high-contrast text and responsive layout.
 */

const CURRENT_YEAR = new Date().getFullYear();

function Footer() {
  const year = CURRENT_YEAR;

  return (
    <footer
      id="site-footer"
      style={{
        backgroundColor: '#ffffff',
        borderTop: '1px solid var(--color-brand-border)',
        padding: '2.5rem 1.5rem',
        color: 'var(--color-text-secondary)',
        fontSize: '0.875rem',
        width: '100%',
      }}
    >
      <div
        style={{
          maxWidth: '1200px',
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span
            style={{
              width: '24px',
              height: '24px',
              borderRadius: '6px',
              background: 'linear-gradient(135deg, var(--color-brand-primary), #0ea5e9)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.75rem',
              fontWeight: '900',
              color: '#ffffff',
              fontFamily: 'var(--font-heading)',
            }}
          >
            M
          </span>
          <strong
            style={{
              fontFamily: 'var(--font-heading)',
              fontWeight: '800',
              color: 'var(--color-text-primary)',
              letterSpacing: '-0.02em',
              fontSize: '1rem',
            }}
          >
            MOVEX
          </strong>
          <span style={{ color: 'var(--color-text-faint)' }}>•</span>
          <span style={{ color: 'var(--color-text-muted)' }}>
            Smart Integrated Mobility & Logistics Platform
          </span>
        </div>

        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.8125rem' }}>
          Deterministic matching, verified vehicle fleets, transparent fares, and rural connectivity.
        </p>

        <p style={{ color: 'var(--color-text-faint)', fontSize: '0.75rem', marginTop: '0.5rem' }}>
          © {year} MOVEX. Built as an academic major project. All rights reserved.
        </p>
      </div>
    </footer>
  );
}

export default Footer;

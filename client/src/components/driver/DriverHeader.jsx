/**
 * MOVEX — DriverHeader (Phase 8.5)
 *
 * Dedicated control banner for verified Driver Partners:
 * - Prominent, high-contrast Online / Offline availability toggle
 * - Authoritative operational status text and role badge
 * - Accessible, dismissible action (status) and error (alert) notification banners
 * - Preserves all existing DOM IDs for regression and automated testing compatibility
 */

function DriverHeader({
  user,
  profile,
  onToggleAvailability,
  actionMessage,
  onDismissActionMessage,
  error,
  onDismissError,
}) {
  const isOnline = Boolean(profile?.isAvailable);

  return (
    <div style={{ marginBottom: '1.75rem' }}>
      {/* Hero Header Bar */}
      <div
        className="hero-dark-surface"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1.25rem',
          marginBottom: '1.25rem',
          padding: '1.75rem clamp(1.25rem, 3vw, 2rem)',
          borderRadius: 'var(--radius-xl)',
          color: '#ffffff',
          boxShadow: '0 20px 40px -15px rgba(15, 23, 42, 0.28)',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
            <span className="pill-badge-teal">Partner Console</span>
            <span style={{ color: 'rgba(255,255,255,0.35)' }}>•</span>
            <span style={{ fontSize: '0.82rem', color: '#94a3b8', fontWeight: '600' }}>
              Deterministic Rule Engine v4.0
            </span>
          </div>

          <h1
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(1.65rem, 3.5vw, 2.15rem)',
              fontWeight: '800',
              letterSpacing: '-0.025em',
              margin: 0,
              color: '#ffffff',
            }}
          >
            Driver Dashboard
          </h1>

          <p style={{ color: '#94a3b8', fontSize: '0.92rem', marginTop: '0.3rem' }}>
            Welcome back, <strong style={{ color: '#5eead4' }}>{user?.name || 'Driver Partner'}</strong>
          </p>
        </div>

        {/* Global Online / Offline Toggle Card */}
        <div
          className="card-navy-glass"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '1.25rem',
            flexWrap: 'wrap',
            background: isOnline ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.12)',
            border: `1px solid ${isOnline ? 'rgba(52, 211, 153, 0.35)' : 'rgba(251, 191, 36, 0.35)'}`,
            padding: '0.85rem 1.25rem',
            borderRadius: 'var(--radius-lg)',
          }}
        >
          <div style={{ textAlign: 'right' }}>
            <div
              id="driver-status-text"
              style={{
                fontSize: '0.84rem',
                fontWeight: '800',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: isOnline ? '#6ee7b7' : '#fcd34d',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: '0.45rem',
              }}
            >
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: isOnline ? '#34d399' : '#fbbf24',
                  boxShadow: isOnline ? '0 0 10px #34d399' : '0 0 10px #fbbf24',
                  display: 'inline-block',
                }}
              />
              <span>{isOnline ? 'Online & Available' : 'Offline / Unavailable'}</span>
            </div>
            <div style={{ fontSize: '0.74rem', color: '#cbd5e1', marginTop: '0.2rem' }}>
              {isOnline ? 'Receiving eligible matching offers' : 'Ride matching requests paused'}
            </div>
          </div>

          <button
            id="driver-availability-toggle"
            type="button"
            onClick={onToggleAvailability}
            style={{
              minHeight: '44px',
              minWidth: '124px',
              padding: '0.7rem 1.35rem',
              borderRadius: 'var(--radius-md)',
              fontWeight: '800',
              fontSize: '0.92rem',
              cursor: 'pointer',
              border: 'none',
              background: isOnline
                ? 'linear-gradient(135deg, #ef4444, #dc2626)'
                : 'linear-gradient(135deg, #10b981, #0d9488)',
              color: '#ffffff',
              boxShadow: isOnline
                ? '0 6px 16px rgba(220, 38, 38, 0.35)'
                : '0 6px 16px rgba(13, 148, 136, 0.35)',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {isOnline ? 'Go Offline' : 'Go Online'}
          </button>
        </div>
      </div>

      {/* Action / Success Banner */}
      {actionMessage && (
        <div
          id="driver-action-message"
          role="status"
          style={{
            padding: '0.85rem 1.25rem',
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            borderRadius: 'var(--radius-md)',
            color: '#047857',
            fontWeight: '600',
            fontSize: '0.9rem',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span>✓</span>
            <span>{actionMessage}</span>
          </div>
          <button
            type="button"
            onClick={onDismissActionMessage}
            aria-label="Dismiss action notice"
            style={{
              background: 'none',
              border: 'none',
              color: 'inherit',
              cursor: 'pointer',
              fontSize: '1.15rem',
              padding: '0.2rem 0.4rem',
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Error / Alert Banner */}
      {error && (
        <div
          id="driver-error-message"
          role="alert"
          style={{
            padding: '0.85rem 1.25rem',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 'var(--radius-md)',
            color: '#b91c1c',
            fontWeight: '600',
            fontSize: '0.9rem',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span>⚠️</span>
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss error notice"
            style={{
              background: 'none',
              border: 'none',
              color: 'inherit',
              cursor: 'pointer',
              fontSize: '1.15rem',
              padding: '0.2rem 0.4rem',
            }}
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}

export default DriverHeader;

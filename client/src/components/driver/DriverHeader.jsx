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
    <div style={{ marginBottom: '2rem' }}>
      {/* Header Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1.25rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem' }}>
            <span
              style={{
                background: 'rgba(0, 201, 167, 0.15)',
                color: 'var(--color-brand-secondary)',
                border: '1px solid rgba(0, 201, 167, 0.3)',
                padding: '0.2rem 0.65rem',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.75rem',
                fontWeight: '700',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}
            >
              Partner Console
            </span>
            <span style={{ color: 'var(--color-text-faint)' }}>•</span>
            <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
              Deterministic Rule Engine v4.0
            </span>
          </div>

          <h1
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(1.6rem, 3.5vw, 2rem)',
              fontWeight: '800',
              letterSpacing: '-0.02em',
              margin: 0,
            }}
          >
            Driver Dashboard
          </h1>

          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.92rem', marginTop: '0.25rem' }}>
            Welcome back, <strong style={{ color: 'var(--color-text-primary)' }}>{user?.name || 'Driver Partner'}</strong>
          </p>
        </div>

        {/* Global Online / Offline Toggle Card */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '1.25rem',
            background: isOnline ? 'rgba(0, 201, 167, 0.08)' : 'rgba(255, 170, 0, 0.08)',
            border: `1px solid ${isOnline ? 'rgba(0, 201, 167, 0.28)' : 'rgba(255, 170, 0, 0.28)'}`,
            padding: '0.65rem 1.15rem',
            borderRadius: 'var(--radius-lg)',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.25)',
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
                color: isOnline ? '#00c9a7' : '#ffaa00',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: '0.4rem',
              }}
            >
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: isOnline ? '#00c9a7' : '#ffaa00',
                  boxShadow: isOnline ? '0 0 10px #00c9a7' : '0 0 10px #ffaa00',
                  display: 'inline-block',
                }}
              />
              <span>{isOnline ? 'Online & Available' : 'Offline / Unavailable'}</span>
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
              {isOnline ? 'Receiving eligible matching offers' : 'Ride matching requests paused'}
            </div>
          </div>

          <button
            id="driver-availability-toggle"
            type="button"
            onClick={onToggleAvailability}
            style={{
              minHeight: '44px',
              minWidth: '120px',
              padding: '0.7rem 1.35rem',
              borderRadius: 'var(--radius-md)',
              fontWeight: '800',
              fontSize: '0.92rem',
              cursor: 'pointer',
              border: 'none',
              background: isOnline
                ? 'linear-gradient(135deg, #ff5050, #d93838)'
                : 'linear-gradient(135deg, #00c9a7, #00a887)',
              color: '#fff',
              boxShadow: isOnline
                ? '0 4px 14px rgba(255, 80, 80, 0.35)'
                : '0 4px 14px rgba(0, 201, 167, 0.35)',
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
            background: 'rgba(0, 201, 167, 0.12)',
            border: '1px solid rgba(0, 201, 167, 0.35)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--color-brand-secondary)',
            fontSize: '0.9rem',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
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
              fontSize: '1.2rem',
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
            background: 'rgba(255, 80, 80, 0.12)',
            border: '1px solid rgba(255, 80, 80, 0.35)',
            borderRadius: 'var(--radius-md)',
            color: '#ff8080',
            fontSize: '0.9rem',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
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
              fontSize: '1.2rem',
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

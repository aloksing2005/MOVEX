/**
 * MOVEX — Intelligent Ride Recovery Options Component (Phase 5 / Phase 8.4)
 *
 * Renders data-driven alternative mobility recommendations when matching fails
 * or eligible drivers are temporarily unavailable.
 *
 * Strict Rules:
 *  - Displays only alternatives returned by the authoritative backend.
 *  - Transparent and honest:
 *     - DIFFERENT_VEHICLE: Allows passenger to switch category and re-request.
 *     - RETRY_LATER / RETRY_NOW: Triggers controlled recovery API.
 *     - SCHEDULED_RIDE / SHARED_RIDE: Clearly marked as recommendation / future feature.
 *  - Uses Phase 8.1 design system tokens for seamless visual consistency.
 */

const TYPE_ICONS = {
  DIFFERENT_VEHICLE: '🔄',
  RETRY_LATER: '⏱️',
  SCHEDULED_RIDE: '📅',
  SHARED_RIDE: '👥',
};

export default function RecoveryOptions({
  alternatives = [],
  recoveryState,
  matchingAttempts = 0,
  recoveryAttempts = 0,
  onRetry,
  onSwitchCategory,
  isRetrying = false,
}) {
  if (!alternatives || alternatives.length === 0) {
    return null;
  }

  return (
    <div
      id="recovery-options-panel"
      style={{
        marginTop: '1.25rem',
        padding: '1.25rem',
        backgroundColor: 'var(--color-warning-bg)',
        border: '1.5px solid #fde68a',
        borderRadius: 'var(--radius-lg)',
      }}
    >
      {/* Recovery Banner Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
          marginBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <span style={{ fontSize: '1.5rem' }}>🛡️</span>
          <div>
            <h3
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '1.05rem',
                fontWeight: '800',
                color: 'var(--color-warning)',
                margin: 0,
              }}
            >
              MOVEX Intelligent Ride Recovery
            </h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', margin: '0.15rem 0 0 0' }}>
              {recoveryState === 'RETRYING'
                ? `Evaluating alternative options (Attempt ${matchingAttempts}/3 • Recovery ${recoveryAttempts}/3)`
                : 'Alternative mobility pathways based on verified fleet availability'}
            </p>
          </div>
        </div>

        <span
          style={{
            padding: '0.2rem 0.65rem',
            borderRadius: '999px',
            fontSize: '0.72rem',
            fontWeight: '700',
            letterSpacing: '0.04em',
            backgroundColor: '#ffffff',
            color: 'var(--color-warning)',
            border: '1px solid #fde68a',
          }}
        >
          {recoveryState || 'RECOVERY ACTIVE'}
        </span>
      </div>

      <p style={{ fontSize: '0.85rem', color: 'var(--color-text-primary)', marginBottom: '1rem', lineHeight: '1.45' }}>
        Your first mobility option was unavailable or rejected. Rather than failing your journey, MOVEX evaluated live network state and recommends the following alternatives:
      </p>

      {/* Alternative Cards Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
          gap: '0.85rem',
        }}
      >
        {alternatives.map((alt, idx) => {
          const icon = TYPE_ICONS[alt.type] || '💡';

          return (
            <div
              key={idx}
              id={`recovery-option-${alt.type.toLowerCase()}-${idx}`}
              style={{
                padding: '1.15rem',
                backgroundColor: '#ffffff',
                border: '1.5px solid var(--color-brand-border)',
                borderRadius: 'var(--radius-md)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontSize: '1.25rem' }}>{icon}</span>
                    <strong style={{ fontSize: '0.95rem', color: 'var(--color-text-primary)' }}>
                      {alt.title}
                    </strong>
                  </div>

                  {!alt.actionable && (
                    <span
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: '700',
                        textTransform: 'uppercase',
                        padding: '0.15rem 0.45rem',
                        borderRadius: 'var(--radius-sm)',
                        backgroundColor: 'var(--color-bg-subtle)',
                        color: 'var(--color-text-muted)',
                        border: '1px solid var(--color-brand-border)',
                      }}
                    >
                      Recommendation
                    </span>
                  )}
                </div>

                <p style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginBottom: '1rem', lineHeight: '1.4' }}>
                  {alt.reason}
                </p>
              </div>

              {/* Action Buttons */}
              <div>
                {alt.type === 'DIFFERENT_VEHICLE' && alt.category && (
                  <button
                    id={`btn-switch-${alt.category.toLowerCase()}`}
                    type="button"
                    onClick={() => onSwitchCategory && onSwitchCategory(alt.category)}
                    className="btn-primary"
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      padding: '0.5rem 0.8rem',
                      fontSize: '0.875rem',
                      fontWeight: '700',
                      justifyContent: 'center',
                    }}
                  >
                    Switch to {alt.category}
                  </button>
                )}

                {alt.type === 'RETRY_LATER' && (
                  <button
                    id="btn-retry-recovery"
                    type="button"
                    disabled={isRetrying}
                    onClick={() => onRetry && onRetry()}
                    className="btn-primary"
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      padding: '0.5rem 0.8rem',
                      fontSize: '0.875rem',
                      fontWeight: '700',
                      justifyContent: 'center',
                      backgroundColor: 'var(--color-brand-primary)',
                      borderColor: 'var(--color-brand-primary)',
                    }}
                  >
                    {isRetrying ? 'Evaluating Drivers…' : 'Retry Matching Now'}
                  </button>
                )}

                {(alt.type === 'SCHEDULED_RIDE' || alt.type === 'SHARED_RIDE') && (
                  <div
                    style={{
                      fontSize: '0.78rem',
                      color: 'var(--color-text-muted)',
                      fontStyle: 'italic',
                      textAlign: 'center',
                      padding: '0.5rem 0.35rem',
                    }}
                  >
                    Suggested future service option
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * MOVEX — ApiStatusBadge Component (Phase 8.1)
 *
 * Displays the backend API connection status with high-contrast accessibility
 * and touch-target compliant retry actions.
 */

import { useApiHealth } from '../hooks/useApiHealth.js';

function ApiStatusBadge() {
  const { status, data, error, refetch } = useApiHealth();

  const labels = {
    loading: 'Connecting to API…',
    success: 'API Connected',
    error: 'API Unreachable',
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div className={`status-badge ${status}`}>
        <span className="dot-pulse" />
        <span>{labels[status] || 'Unknown'}</span>
      </div>

      {status === 'success' && data && (
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>
          {data.message} · {data.environment} · {data.timestamp?.split('T')[0]}
        </p>
      )}

      {status === 'error' && (
        <div className="flex flex-col items-center gap-1">
          <p style={{ color: 'var(--color-danger)', fontSize: '0.75rem', fontWeight: '500' }}>
            {error}
          </p>
          <button
            id="api-retry-btn"
            onClick={refetch}
            style={{
              fontSize: '0.75rem',
              color: 'var(--color-brand-primary)',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              textDecoration: 'underline',
              padding: '0.5rem',
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            Retry Connection
          </button>
        </div>
      )}
    </div>
  );
}

export default ApiStatusBadge;

/**
 * MOVEX — DriverStatsBar (Phase 8.5)
 *
 * Performance and vehicle registry metric cards for drivers:
 * - Registered vehicle details (number and category class)
 * - Driver customer rating and completed trip count
 * - Atomic acceptance rate and cancellation rate
 * - Responsive mobile-first grid layout
 */

const CATEGORY_ICONS = {
  BIKE: '🏍️',
  SCOOTY: '🛵',
  AUTO: '🛺',
  E_RICKSHAW: '🛺',
  CAB: '🚗',
  CAR: '🚗',
  RENTAL: '🔑',
  OUTSTATION: '🛣️',
  PARCEL: '📦',
  MINI_TRUCK: '🚐',
  TRUCK: '🚚',
  PACKERS_MOVERS: '📦',
  AMBULANCE: '🚑',
  TOUR_PACKAGE: '🗺️',
};

function DriverStatsBar({ profile }) {
  const categoryIcon = CATEGORY_ICONS[profile?.vehicleCategory] || '🚗';

  const acceptancePct = ((profile?.acceptanceRate ?? 1.0) * 100).toFixed(0);
  const cancellationPct = ((profile?.cancellationRate ?? 0.0) * 100).toFixed(0);
  const isHighCancellation = (profile?.cancellationRate ?? 0) > 0.1;

  return (
    <div
      id="driver-stats-grid"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
        gap: '1rem',
        marginBottom: '1.75rem',
      }}
    >
      {/* Registered Vehicle Card */}
      <div
        className="glass-card card-interactive"
        style={{ padding: '1.25rem', borderTop: '4px solid #0d9488' }}
      >
        <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Registered Vehicle
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.55rem' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              backgroundColor: '#f0fdfa',
              border: '1px solid #ccfbf1',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.45rem',
              flexShrink: 0,
            }}
          >
            {categoryIcon}
          </div>
          <div>
            <div id="driver-vehicle-number" style={{ fontWeight: '800', fontSize: '1.08rem', letterSpacing: '0.03em', color: 'var(--color-text-primary)' }}>
              {profile?.vehicleNumber || 'MP-09-XX-0000'}
            </div>
            <div id="driver-vehicle-category" style={{ fontSize: '0.75rem', color: '#0f766e', fontWeight: '700', marginTop: '0.1rem' }}>
              {profile?.vehicleCategory || 'CAB'} Class
            </div>
          </div>
        </div>
      </div>

      {/* Driver Rating Card */}
      <div
        className="glass-card card-interactive"
        style={{ padding: '1.25rem', borderTop: '4px solid #d97706' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Driver Rating
          </span>
          <span style={{ fontSize: '0.75rem', padding: '0.15rem 0.5rem', borderRadius: '999px', backgroundColor: '#fffbeb', color: '#b45309', fontWeight: '700', border: '1px solid #fde68a' }}>
            Top Tier
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem', marginTop: '0.5rem' }}>
          <span style={{ fontSize: '1.65rem', fontWeight: '800', color: '#b45309' }}>
            ⭐ {profile?.rating?.toFixed(1) || '5.0'}
          </span>
          <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', fontWeight: '600' }}>/ 5.0</span>
        </div>
        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
          Based on {profile?.totalTrips || 0} completed trips
        </div>
      </div>

      {/* Acceptance Rate Card */}
      <div
        className="glass-card card-interactive"
        style={{ padding: '1.25rem', borderTop: '4px solid #059669' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Acceptance Rate
          </span>
          <span style={{ fontSize: '0.75rem', padding: '0.15rem 0.5rem', borderRadius: '999px', backgroundColor: '#ecfdf5', color: '#047857', fontWeight: '700', border: '1px solid #a7f3d0' }}>
            Healthy
          </span>
        </div>
        <div style={{ fontSize: '1.65rem', fontWeight: '800', color: '#047857', marginTop: '0.5rem' }}>
          {acceptancePct}%
        </div>
        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
          Reliability index factor: 15%
        </div>
      </div>

      {/* Cancellation Rate Card */}
      <div
        className="glass-card card-interactive"
        style={{ padding: '1.25rem', borderTop: `4px solid ${isHighCancellation ? '#dc2626' : '#059669'}` }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Cancellation Rate
          </span>
          <span
            style={{
              fontSize: '0.75rem',
              padding: '0.15rem 0.5rem',
              borderRadius: '999px',
              backgroundColor: isHighCancellation ? '#fef2f2' : '#ecfdf5',
              color: isHighCancellation ? '#b91c1c' : '#047857',
              fontWeight: '700',
              border: `1px solid ${isHighCancellation ? '#fecaca' : '#a7f3d0'}`,
            }}
          >
            {isHighCancellation ? 'Watch' : 'On Target'}
          </span>
        </div>
        <div
          style={{
            fontSize: '1.65rem',
            fontWeight: '800',
            color: isHighCancellation ? '#dc2626' : '#059669',
            marginTop: '0.5rem',
          }}
        >
          {cancellationPct}%
        </div>
        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
          Platform target &lt; 5%
        </div>
      </div>
    </div>
  );
}

export default DriverStatsBar;

/**
 * MOVEX — DriverStatsBar (Phase 8.5)
 *
 * Performance and vehicle registry metric cards for drivers:
 * - Registered vehicle details (number and category class)
 * - Driver customer rating and completed trip count
 * - Atomic acceptance rate and cancellation rate
 * - Responsive mobile-first grid layout
 */

function DriverStatsBar({ profile }) {
  const categoryIcon =
    profile?.vehicleCategory === 'BIKE'
      ? '🛵'
      : profile?.vehicleCategory === 'AUTO'
      ? '🛺'
      : '🚗';

  const acceptancePct = ((profile?.acceptanceRate ?? 1.0) * 100).toFixed(0);
  const cancellationPct = ((profile?.cancellationRate ?? 0.0) * 100).toFixed(0);
  const isHighCancellation = (profile?.cancellationRate ?? 0) > 0.1;

  return (
    <div
      id="driver-stats-grid"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '1rem',
        marginBottom: '2rem',
      }}
    >
      {/* Registered Vehicle Card */}
      <div className="glass-card" style={{ padding: '1.25rem' }}>
        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Registered Vehicle
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginTop: '0.4rem' }}>
          <span style={{ fontSize: '1.6rem' }}>{categoryIcon}</span>
          <div>
            <div id="driver-vehicle-number" style={{ fontWeight: '800', fontSize: '1.1rem', letterSpacing: '0.04em' }}>
              {profile?.vehicleNumber || 'MP-09-XX-0000'}
            </div>
            <div id="driver-vehicle-category" style={{ fontSize: '0.75rem', color: 'var(--color-brand-primary)', fontWeight: '700' }}>
              {profile?.vehicleCategory || 'CAB'} Class
            </div>
          </div>
        </div>
      </div>

      {/* Driver Rating Card */}
      <div className="glass-card" style={{ padding: '1.25rem' }}>
        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Driver Rating
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem', marginTop: '0.4rem' }}>
          <span style={{ fontSize: '1.6rem', fontWeight: '800', color: '#ffb703' }}>
            ⭐ {profile?.rating?.toFixed(1) || '5.0'}
          </span>
          <span style={{ fontSize: '0.8rem', color: 'var(--color-text-faint)' }}>/ 5.0</span>
        </div>
        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
          Based on {profile?.totalTrips || 0} completed trips
        </div>
      </div>

      {/* Acceptance Rate Card */}
      <div className="glass-card" style={{ padding: '1.25rem' }}>
        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Acceptance Rate
        </div>
        <div style={{ fontSize: '1.6rem', fontWeight: '800', color: '#00c9a7', marginTop: '0.4rem' }}>
          {acceptancePct}%
        </div>
        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
          Reliability index factor: 15%
        </div>
      </div>

      {/* Cancellation Rate Card */}
      <div className="glass-card" style={{ padding: '1.25rem' }}>
        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Cancellation Rate
        </div>
        <div
          style={{
            fontSize: '1.6rem',
            fontWeight: '800',
            color: isHighCancellation ? '#ff5050' : '#4ade80',
            marginTop: '0.4rem',
          }}
        >
          {cancellationPct}%
        </div>
        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
          Platform target &lt; 5%
        </div>
      </div>
    </div>
  );
}

export default DriverStatsBar;

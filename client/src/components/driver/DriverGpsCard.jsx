/**
 * MOVEX — DriverGpsCard (Phase 8.5)
 *
 * Real-Device Geolocation & Presence Management:
 * - High-accuracy hardware GPS monitoring via navigator.geolocation.watchPosition
 * - Real-time accuracy (±m), last fix timestamp, and detailed diagnostic states
 * - Heartbeat presence indicator with automatic 45s stale exclusion warning
 * - Clearly segregated, collapsible Developer & QA GPS Simulation panel
 * - Eliminates ref-in-render lint warnings by consuming isWatchingGps state
 */

import { useState, useEffect } from 'react';

const INDORE_PRESETS = [
  { name: 'Indore Railway Station', lat: 22.7196, lon: 75.8648 },
  { name: 'Rajwada Palace', lat: 22.7186, lon: 75.8577 },
  { name: 'Vijay Nagar Square', lat: 22.7533, lon: 75.8937 },
  { name: 'Bhanwarkuan Square', lat: 22.6926, lon: 75.8676 },
  { name: 'Palasia Square', lat: 22.7244, lon: 75.8839 },
  { name: 'Chappan Dukan', lat: 22.7240, lon: 75.8770 },
];

const isDev = Boolean(
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV) ||
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_ENABLE_DEV_TOOLS === 'true')
);

function DriverGpsCard({
  profile,
  gpsStatus,
  gpsAccuracy,
  lastGpsFixTime,
  gpsErrorMsg,
  isWatchingGps,
  onStartGps,
  onStopGps,
  presenceState,
  socketConnected,
  lastHeartbeatTime,
  customLat,
  customLon,
  onChangeLat,
  onChangeLon,
  onUpdateLocation,
  updatingLocation,
  onApplyPresetLocation,
}) {
  const [showDevPanel, setShowDevPanel] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);

  // Determine location freshness (>45s = stale)
  const isLocationStale =
    Boolean(lastGpsFixTime && currentTime - new Date(lastGpsFixTime).getTime() > 45000);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Real-Device Geolocation Card */}
      <div className="glass-card" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.1rem', fontWeight: '700', margin: 0 }}>
            🛰️ Real-Device GPS
          </h2>
          <span
            id="driver-gps-status-badge"
            style={{
              fontSize: '0.72rem',
              fontWeight: '700',
              padding: '0.2rem 0.6rem',
              borderRadius: 'var(--radius-full)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              background:
                gpsStatus === 'ACTIVE'
                  ? 'rgba(0, 201, 167, 0.15)'
                  : gpsStatus === 'ACQUIRING' || gpsStatus === 'TIMEOUT'
                  ? 'rgba(255, 170, 0, 0.15)'
                  : gpsStatus === 'DENIED' || gpsStatus === 'UNSUPPORTED'
                  ? 'rgba(255, 80, 80, 0.15)'
                  : 'rgba(255, 255, 255, 0.08)',
              color:
                gpsStatus === 'ACTIVE'
                  ? '#00c9a7'
                  : gpsStatus === 'ACQUIRING' || gpsStatus === 'TIMEOUT'
                  ? '#ffaa00'
                  : gpsStatus === 'DENIED' || gpsStatus === 'UNSUPPORTED'
                  ? '#ff5050'
                  : 'var(--color-text-muted)',
              border: `1px solid ${
                gpsStatus === 'ACTIVE'
                  ? 'rgba(0, 201, 167, 0.35)'
                  : gpsStatus === 'ACQUIRING' || gpsStatus === 'TIMEOUT'
                  ? 'rgba(255, 170, 0, 0.35)'
                  : gpsStatus === 'DENIED' || gpsStatus === 'UNSUPPORTED'
                  ? 'rgba(255, 80, 80, 0.35)'
                  : 'rgba(255, 255, 255, 0.15)'
              }`,
            }}
          >
            {gpsStatus === 'ACTIVE'
              ? `🟢 Active (±${gpsAccuracy ? Math.round(gpsAccuracy) : '—'}m)`
              : gpsStatus === 'ACQUIRING'
              ? '🟡 Acquiring Fix…'
              : gpsStatus === 'DENIED'
              ? '🔴 Permission Denied'
              : gpsStatus === 'INSECURE_CONTEXT'
              ? '🟠 HTTPS Required'
              : gpsStatus === 'UNAVAILABLE'
              ? '🟠 Position Unavailable'
              : gpsStatus === 'TIMEOUT'
              ? '🟡 GPS Timeout'
              : gpsStatus === 'UNSUPPORTED'
              ? '🔴 Unsupported'
              : '⚪ Standby (Offline)'}
          </span>
        </div>

        <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginBottom: '0.9rem' }}>
          Hardware coordinates streamed via <code>navigator.geolocation.watchPosition</code> for accurate passenger distance calculation.
        </p>

        {/* GPS Error Alert */}
        {gpsErrorMsg && (
          <div
            id="driver-gps-error-alert"
            role="alert"
            style={{
              padding: '0.75rem 0.9rem',
              background: 'rgba(255, 80, 80, 0.12)',
              border: '1px solid rgba(255, 80, 80, 0.35)',
              borderRadius: 'var(--radius-sm)',
              color: '#ff8080',
              fontSize: '0.82rem',
              lineHeight: 1.4,
              marginBottom: '0.9rem',
            }}
          >
            ⚠️ {gpsErrorMsg}
          </div>
        )}

        {/* Stale Coordinates Warning */}
        {isLocationStale && gpsStatus === 'ACTIVE' && (
          <div
            role="status"
            style={{
              padding: '0.65rem 0.85rem',
              background: 'rgba(255, 170, 0, 0.12)',
              border: '1px solid rgba(255, 170, 0, 0.35)',
              borderRadius: 'var(--radius-sm)',
              color: '#ffaa00',
              fontSize: '0.8rem',
              marginBottom: '0.9rem',
            }}
          >
            ⏱️ Location update is over 45s old. Please ensure device has clear view of sky.
          </div>
        )}

        {/* Current Coordinates Box */}
        <div
          id="driver-current-coordinates"
          style={{
            padding: '0.85rem 1rem',
            background: 'rgba(255, 255, 255, 0.03)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-brand-border)',
            marginBottom: '1rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Current Coordinates
            </span>
            {gpsAccuracy != null && (
              <span id="driver-gps-accuracy" style={{ fontSize: '0.72rem', color: '#00c9a7', fontWeight: '600' }}>
                Accuracy: ±{Math.round(gpsAccuracy)}m
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.95rem', fontWeight: '700', color: 'var(--color-text-primary)', marginTop: '0.25rem' }}>
            {profile?.currentLocation?.latitude != null
              ? `Lat: ${profile.currentLocation.latitude.toFixed(4)}, Lon: ${profile.currentLocation.longitude.toFixed(4)}`
              : 'Coordinates not set (Unavailable for matching)'}
          </div>
          {lastGpsFixTime && (
            <div style={{ fontSize: '0.7rem', color: 'var(--color-text-faint)', marginTop: '0.25rem' }}>
              Last hardware GPS fix: {new Date(lastGpsFixTime).toLocaleTimeString()}
            </div>
          )}
        </div>

        {/* Start / Stop Device GPS Button */}
        <button
          id="driver-gps-toggle-btn"
          type="button"
          onClick={isWatchingGps ? onStopGps : onStartGps}
          className="btn-ghost"
          style={{
            width: '100%',
            justifyContent: 'center',
            padding: '0.7rem',
            minHeight: '44px',
            fontSize: '0.88rem',
            fontWeight: '700',
            borderColor: isWatchingGps ? '#ff5050' : 'var(--color-brand-secondary)',
            color: isWatchingGps ? '#ff8080' : 'var(--color-brand-secondary)',
            transition: 'all 0.2s ease',
          }}
        >
          {isWatchingGps ? '⏹ Stop Device GPS' : '▶ Start Device GPS'}
        </button>

        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-faint)', marginTop: '0.5rem', textAlign: 'center' }}>
          Requires explicit driver authorization. Geolocation requires HTTPS or localhost.
        </div>
      </div>

      {/* Driver Presence & Heartbeat Status Card */}
      <div className="glass-card" style={{ padding: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ fontSize: '0.86rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <span>💓 Presence & Health</span>
          </div>
          <span
            id="driver-presence-status-badge"
            style={{
              fontSize: '0.72rem',
              fontWeight: '700',
              padding: '0.15rem 0.55rem',
              borderRadius: 'var(--radius-full)',
              background:
                presenceState === 'ONLINE'
                  ? 'rgba(0, 201, 167, 0.15)'
                  : presenceState === 'RECONNECTING'
                  ? 'rgba(255, 170, 0, 0.15)'
                  : presenceState === 'STALE'
                  ? 'rgba(255, 80, 80, 0.15)'
                  : 'rgba(255, 255, 255, 0.08)',
              color:
                presenceState === 'ONLINE'
                  ? '#00c9a7'
                  : presenceState === 'RECONNECTING'
                  ? '#ffaa00'
                  : presenceState === 'STALE'
                  ? '#ff5050'
                  : 'var(--color-text-muted)',
            }}
          >
            {presenceState === 'ONLINE'
              ? '🟢 Online & Fresh'
              : presenceState === 'RECONNECTING'
              ? '🟡 Reconnecting'
              : presenceState === 'STALE'
              ? '🔴 Stale Presence'
              : '⚪ Standby (Offline)'}
          </span>
        </div>

        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', lineHeight: '1.45' }}>
          <div>
            <strong>Socket stream:</strong> {socketConnected ? 'Connected (driver room)' : 'Disconnected (REST fallback active)'}
          </div>
          <div>
            <strong>Last server ping:</strong> {lastHeartbeatTime ? new Date(lastHeartbeatTime).toLocaleTimeString() : 'Awaiting ping'}
          </div>
          <div>
            <strong>Stale exclusion:</strong> Inactive drivers excluded automatically after 45s.
          </div>
        </div>
      </div>

      {/* Developer / Testing GPS Simulation Panel (Separated & Collapsible) — Gated strictly to Dev / QA builds */}
      {isDev && (
        <div
          className="glass-card"
          style={{
            padding: '1.25rem',
            border: '1px dashed rgba(108, 99, 255, 0.35)',
            background: 'rgba(108, 99, 255, 0.03)',
          }}
        >
        <button
          type="button"
          onClick={() => setShowDevPanel((prev) => !prev)}
          style={{
            width: '100%',
            background: 'none',
            border: 'none',
            padding: 0,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <div>
            <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--color-brand-primary)' }}>
              🛠️ Dev GPS Simulation (QA)
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
              Testing tools for local evaluation without physical driving
            </div>
          </div>
          <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', paddingLeft: '0.5rem' }}>
            {showDevPanel ? '▲ Hide' : '▼ Expand'}
          </span>
        </button>

        {showDevPanel && (
          <div style={{ marginTop: '1rem', borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '0.9rem' }}>
            {/* Quick Landmark Presets */}
            <div style={{ marginBottom: '1rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: '600', color: 'var(--color-text-muted)', marginBottom: '0.4rem' }}>
                Preset Hotspots:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {INDORE_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onApplyPresetLocation(p)}
                    style={{
                      background: 'rgba(108, 99, 255, 0.08)',
                      border: '1px solid rgba(108, 99, 255, 0.25)',
                      borderRadius: 'var(--radius-sm)',
                      padding: '0.35rem 0.6rem',
                      fontSize: '0.74rem',
                      color: 'var(--color-text-primary)',
                      cursor: 'pointer',
                      minHeight: '36px',
                    }}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Coordinates Form */}
            <form onSubmit={onUpdateLocation}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.75rem' }}>
                <div>
                  <label htmlFor="driver-lat-input" style={{ display: 'block', fontSize: '0.72rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem' }}>
                    Latitude
                  </label>
                  <input
                    id="driver-lat-input"
                    type="text"
                    value={customLat}
                    onChange={(e) => onChangeLat(e.target.value)}
                    placeholder="22.7196"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.65rem',
                      background: 'rgba(255, 255, 255, 0.04)',
                      border: '1px solid var(--color-brand-border)',
                      borderRadius: 'var(--radius-sm)',
                      color: 'var(--color-text-primary)',
                      fontSize: '0.84rem',
                      outline: 'none',
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="driver-lon-input" style={{ display: 'block', fontSize: '0.72rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem' }}>
                    Longitude
                  </label>
                  <input
                    id="driver-lon-input"
                    type="text"
                    value={customLon}
                    onChange={(e) => onChangeLon(e.target.value)}
                    placeholder="75.8577"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.65rem',
                      background: 'rgba(255, 255, 255, 0.04)',
                      border: '1px solid var(--color-brand-border)',
                      borderRadius: 'var(--radius-sm)',
                      color: 'var(--color-text-primary)',
                      fontSize: '0.84rem',
                      outline: 'none',
                    }}
                  />
                </div>
              </div>
              <button
                id="update-location-btn"
                type="submit"
                disabled={updatingLocation}
                className="btn-ghost"
                style={{ width: '100%', justifyContent: 'center', padding: '0.55rem', fontSize: '0.82rem', minHeight: '40px' }}
              >
                {updatingLocation ? 'Saving Coordinates…' : 'Save Simulated Coordinates'}
              </button>
            </form>
          </div>
        )}
      </div>
      )}
    </div>
  );
}

export default DriverGpsCard;

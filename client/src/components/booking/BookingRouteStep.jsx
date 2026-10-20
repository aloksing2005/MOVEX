/**
 * MOVEX — BookingRouteStep (Phase 8.3)
 * Step 1 of the progressive passenger booking experience:
 * - Pickup and Destination address entry with clear buttons
 * - Geolocation button for current GPS coordinates
 * - Swap button (⇅)
 * - Bangalore landmark presets for one-tap entry
 * - Service area mode selector (City, Small Town, Rural Area) with guidance text
 * - Optional local landmarks and instructions collapsible drawer
 * - Accessible validation feedback
 */

import { useState } from 'react';
import BookingMapView from './BookingMapView.jsx';

const QUICK_LOCATIONS = [
  { name: 'Indiranagar Metro Station', lat: 12.9784, lon: 77.6408 },
  { name: 'Koramangala 5th Block', lat: 12.9352, lon: 77.6245 },
  { name: 'MG Road Trinity Circle', lat: 12.9733, lon: 77.6205 },
  { name: 'Whitefield ITPL Main Gate', lat: 12.9855, lon: 77.7288 },
  { name: 'Electronic City Phase 1', lat: 12.8452, lon: 77.6602 },
  { name: 'Kempegowda Majestic Terminal', lat: 12.9778, lon: 77.5724 },
];

const SERVICE_MODES = [
  {
    id: 'CITY',
    name: 'City',
    tag: 'Urban',
    icon: '🏙️',
    description: 'For city-area rides.',
    guidance: 'Urban Service Area: Street addresses, metro stations, tech parks, and commercial hubs.',
  },
  {
    id: 'SMALL_TOWN',
    name: 'Small Town',
    tag: 'Towns',
    icon: '🏘️',
    description: 'For rides within small towns and nearby areas.',
    guidance: 'Small Town Service Area: Taluk centers, local markets, bus depots, and connecting roads.',
  },
  {
    id: 'RURAL',
    name: 'Rural Area',
    tag: 'Villages',
    icon: '🌾',
    description: 'For rural-area pickup and destination requests.',
    guidance: 'Rural Mobility Area: Village clusters, gram panchayat bhavans, local schools, and landmark-based routes.',
  },
];

function BookingRouteStep({
  pickupAddress,
  setPickupAddress,
  pickupCoords,
  setPickupCoords,
  destAddress,
  setDestAddress,
  destCoords,
  setDestCoords,
  pickupLandmark,
  setPickupLandmark,
  destLandmark,
  setDestLandmark,
  pickupInstructions,
  setPickupInstructions,
  serviceMode,
  setServiceMode,
  onNext,
  estimates = null,
  estimating = false,
  routeGeometry = null,
}) {
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoMessage, setGeoMessage] = useState({ text: '', type: '' });
  const [showOptionalLandmarks, setShowOptionalLandmarks] = useState(
    Boolean(pickupLandmark || destLandmark || pickupInstructions)
  );
  const [stepError, setStepError] = useState('');
  const [mapSelectionMode, setMapSelectionMode] = useState('VIEW_ONLY'); // 'VIEW_ONLY' | 'SELECT_PICKUP' | 'SELECT_DEST'
  const [pinNotice, setPinNotice] = useState(null);

  // ── Map Click-to-Pin Handler (Phase 9.4) ────────────────────────
  function handleMapSelectCoords(coords, mode) {
    if (mode === 'SELECT_PICKUP') {
      setPickupCoords(coords);
      setPickupAddress(`Pinned Pickup (${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)})`);
      setPinNotice({
        type: 'pickup',
        text: `Pickup coordinates pinned at [${coords.lat}, ${coords.lon}]. Address field updated — please refine street name/building if needed.`,
      });
      setStepError('');
    } else if (mode === 'SELECT_DEST') {
      setDestCoords(coords);
      setDestAddress(`Pinned Destination (${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)})`);
      setPinNotice({
        type: 'dest',
        text: `Destination coordinates pinned at [${coords.lat}, ${coords.lon}]. Address field updated — please refine street name/building if needed.`,
      });
      setStepError('');
    }
  }

  // ── Browser Geolocation ─────────────────────────────────────────
  function handleUseCurrentLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoMessage({
        text: 'Browser geolocation is not supported on this device.',
        type: 'error',
      });
      return;
    }

    setGeoLoading(true);
    setGeoMessage({ text: 'Locating current position…', type: 'info' });
    setStepError('');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setPickupCoords({ lat: latitude, lon: longitude });
        setPickupAddress(`Current Location (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`);
        setGeoLoading(false);
        setGeoMessage({ text: 'Pickup set to your current GPS position.', type: 'success' });
      },
      (error) => {
        setGeoLoading(false);
        let msg = 'Could not access location.';
        if (error.code === error.PERMISSION_DENIED) {
          msg = 'Location permission was denied. Please type your pickup location.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          msg = 'Location information is unavailable.';
        } else if (error.code === error.TIMEOUT) {
          msg = 'Location request timed out. Please try again.';
        }
        setGeoMessage({ text: msg, type: 'error' });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  // ── Swap pickup and destination ─────────────────────────────────
  function handleSwap() {
    const tempAddr = pickupAddress;
    const tempCoords = pickupCoords;
    const tempLandmark = pickupLandmark;

    setPickupAddress(destAddress);
    setPickupCoords(destCoords);
    setPickupLandmark(destLandmark);

    setDestAddress(tempAddr);
    setDestCoords(tempCoords);
    setDestLandmark(tempLandmark);
    setStepError('');
  }

  // ── Preset Selection ────────────────────────────────────────────
  function handleSelectPreset(type, loc) {
    if (type === 'pickup') {
      setPickupAddress(loc.name);
      setPickupCoords({ lat: loc.lat, lon: loc.lon });
    } else {
      setDestAddress(loc.name);
      setDestCoords({ lat: loc.lat, lon: loc.lon });
    }
    setStepError('');
  }

  // ── Proceed to Step 2 ───────────────────────────────────────────
  function handleContinue(e) {
    e.preventDefault();
    if (!pickupAddress.trim()) {
      setStepError('Please enter a pickup location (at least 3 characters).');
      return;
    }
    if (pickupAddress.trim().length < 3 || pickupAddress.trim().length > 200) {
      setStepError('Pickup address must be between 3 and 200 characters.');
      return;
    }
    if (!destAddress.trim()) {
      setStepError('Please enter a destination (at least 3 characters).');
      return;
    }
    if (destAddress.trim().length < 3 || destAddress.trim().length > 200) {
      setStepError('Destination address must be between 3 and 200 characters.');
      return;
    }

    setStepError('');
    onNext();
  }

  return (
    <div className="card-surface" style={{ padding: 'clamp(1.5rem, 4vw, 2.25rem)' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <h2
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: '1.35rem',
            fontWeight: '700',
            color: 'var(--color-text-primary)',
            marginBottom: '0.25rem',
          }}
        >
          Step 1: Set Your Route
        </h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
          Specify your pickup point, destination, and service area classification.
        </p>
      </div>

      {stepError && (
        <div
          role="alert"
          style={{
            padding: '0.75rem 1rem',
            backgroundColor: 'var(--color-danger-bg)',
            color: 'var(--color-danger)',
            border: '1px solid #fecaca',
            borderRadius: 'var(--radius-md)',
            fontSize: '0.85rem',
            fontWeight: '500',
            marginBottom: '1.25rem',
          }}
        >
          ⚠️ {stepError}
        </div>
      )}

      <form onSubmit={handleContinue}>
        {/* Visual Route Container */}
        <div style={{ position: 'relative', marginBottom: '1.5rem' }}>
          {/* Connecting Line */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '1.25rem',
              top: '1.6rem',
              bottom: '1.6rem',
              width: '2px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              pointerEvents: 'none',
              zIndex: 2,
            }}
          >
            <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: 'var(--color-success)', flexShrink: 0 }} />
            <div style={{ width: '2px', flexGrow: 1, backgroundColor: 'var(--color-brand-border-strong)', margin: '4px 0' }} />
            <div style={{ width: '10px', height: '10px', borderRadius: '2px', backgroundColor: 'var(--color-brand-dark)', flexShrink: 0 }} />
          </div>

          {/* Pickup Input */}
          <div style={{ marginBottom: '0.5rem', position: 'relative' }}>
            <label
              htmlFor="pickup-input"
              style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--color-text-secondary)',
                marginBottom: '0.25rem',
              }}
            >
              Pickup Point
            </label>
            <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
              <input
                id="pickup-input"
                type="text"
                value={pickupAddress}
                onChange={(e) => {
                  setPickupAddress(e.target.value);
                  setPickupCoords(null);
                  setStepError('');
                }}
                placeholder={
                  serviceMode === 'RURAL'
                    ? 'e.g. Ramgarh Village or Primary Health Center'
                    : serviceMode === 'SMALL_TOWN'
                    ? 'e.g. Town Main Market, Old Bus Stand, or Court Road'
                    : 'e.g. Indiranagar Metro Station'
                }
                style={{
                  width: '100%',
                  minHeight: '48px',
                  padding: '0.75rem 5.5rem 0.75rem 2.5rem',
                  fontSize: '0.9375rem',
                  borderRadius: 'var(--radius-lg)',
                  border: '1px solid var(--color-brand-border-strong)',
                  backgroundColor: '#ffffff',
                }}
                required
              />
              <div style={{ position: 'absolute', right: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                {pickupAddress && (
                  <button
                    type="button"
                    aria-label="Clear pickup location"
                    onClick={() => {
                      setPickupAddress('');
                      setPickupCoords(null);
                    }}
                    style={{
                      width: '28px',
                      height: '28px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: '50%',
                      border: 'none',
                      backgroundColor: 'var(--color-bg-subtle)',
                      color: 'var(--color-text-muted)',
                      cursor: 'pointer',
                      fontSize: '0.75rem',
                    }}
                  >
                    ✕
                  </button>
                )}
                <button
                  type="button"
                  id="btn-use-current-location"
                  aria-label="Use current GPS location"
                  title="Use my current location"
                  onClick={handleUseCurrentLocation}
                  disabled={geoLoading}
                  style={{
                    minHeight: '36px',
                    padding: '0.35rem 0.65rem',
                    fontSize: '0.75rem',
                    fontWeight: '600',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border)',
                    backgroundColor: geoLoading ? 'var(--color-bg-subtle)' : '#eff6ff',
                    color: 'var(--color-brand-primary)',
                    cursor: geoLoading ? 'wait' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                >
                  <span>📍</span>
                  <span>{geoLoading ? 'GPS…' : 'GPS'}</span>
                </button>
              </div>
            </div>

            {/* Pickup Presets */}
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.4rem', paddingLeft: '2.5rem' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--color-text-faint)', alignSelf: 'center' }}>Presets:</span>
              {QUICK_LOCATIONS.slice(0, 3).map((loc) => (
                <button
                  key={loc.name}
                  type="button"
                  onClick={() => handleSelectPreset('pickup', loc)}
                  style={{
                    padding: '0.2rem 0.55rem',
                    fontSize: '0.72rem',
                    borderRadius: 'var(--radius-full)',
                    border: '1px solid var(--color-brand-border)',
                    backgroundColor: 'var(--color-bg-subtle)',
                    color: 'var(--color-text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  {loc.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          {/* Swap Control */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingRight: '0.75rem', margin: '-0.25rem 0' }}>
            <button
              type="button"
              id="btn-swap-locations"
              aria-label="Swap pickup and destination"
              title="Swap pickup and destination"
              onClick={handleSwap}
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                border: '1px solid var(--color-brand-border-strong)',
                backgroundColor: '#ffffff',
                color: 'var(--color-text-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                boxShadow: 'var(--shadow-sm)',
                zIndex: 3,
              }}
            >
              ⇅
            </button>
          </div>

          {/* Destination Input */}
          <div>
            <label
              htmlFor="dest-input"
              style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--color-text-secondary)',
                marginBottom: '0.25rem',
              }}
            >
              Destination
            </label>
            <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
              <input
                id="dest-input"
                type="text"
                value={destAddress}
                onChange={(e) => {
                  setDestAddress(e.target.value);
                  setDestCoords(null);
                  setStepError('');
                }}
                placeholder={
                  serviceMode === 'RURAL'
                    ? 'e.g. District Hospital or Highway Toll Junction'
                    : serviceMode === 'SMALL_TOWN'
                    ? 'e.g. Railway Colony or Tehsil Office'
                    : 'e.g. Whitefield ITPL Gate'
                }
                style={{
                  width: '100%',
                  minHeight: '48px',
                  padding: '0.75rem 2.5rem 0.75rem 2.5rem',
                  fontSize: '0.9375rem',
                  borderRadius: 'var(--radius-lg)',
                  border: '1px solid var(--color-brand-border-strong)',
                  backgroundColor: '#ffffff',
                }}
                required
              />
              {destAddress && (
                <button
                  type="button"
                  aria-label="Clear destination"
                  onClick={() => {
                    setDestAddress('');
                    setDestCoords(null);
                  }}
                  style={{
                    position: 'absolute',
                    right: '0.75rem',
                    width: '28px',
                    height: '28px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '50%',
                    border: 'none',
                    backgroundColor: 'var(--color-bg-subtle)',
                    color: 'var(--color-text-muted)',
                    cursor: 'pointer',
                    fontSize: '0.75rem',
                  }}
                >
                  ✕
                </button>
              )}
            </div>

            {/* Destination Presets */}
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.4rem', paddingLeft: '2.5rem' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--color-text-faint)', alignSelf: 'center' }}>Presets:</span>
              {QUICK_LOCATIONS.slice(3, 6).map((loc) => (
                <button
                  key={loc.name}
                  type="button"
                  onClick={() => handleSelectPreset('dest', loc)}
                  style={{
                    padding: '0.2rem 0.55rem',
                    fontSize: '0.72rem',
                    borderRadius: 'var(--radius-full)',
                    border: '1px solid var(--color-brand-border)',
                    backgroundColor: 'var(--color-bg-subtle)',
                    color: 'var(--color-text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  {loc.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Geolocation Message */}
        {geoMessage.text && (
          <div
            role="status"
            style={{
              padding: '0.5rem 0.75rem',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.8rem',
              marginBottom: '1rem',
              backgroundColor: geoMessage.type === 'error' ? 'var(--color-danger-bg)' : geoMessage.type === 'success' ? 'var(--color-success-bg)' : '#eff6ff',
              color: geoMessage.type === 'error' ? 'var(--color-danger)' : geoMessage.type === 'success' ? 'var(--color-success)' : 'var(--color-brand-primary)',
              border: `1px solid ${geoMessage.type === 'error' ? '#fecaca' : geoMessage.type === 'success' ? '#a7f3d0' : '#bfdbfe'}`,
            }}
          >
            {geoMessage.text}
          </div>
        )}

        {/* Interactive Route Preview & Click-to-Pin Map (Phase 9.4) */}
        <div style={{ marginBottom: '1.5rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
              marginBottom: '0.5rem',
            }}
          >
            <div>
              <span
                style={{
                  fontSize: '0.8rem',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  color: 'var(--color-text-secondary)',
                }}
              >
                Interactive Route Map
              </span>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.1rem' }}>
                {mapSelectionMode === 'VIEW_ONLY'
                  ? 'Map navigation only. Clicks will not move pins.'
                  : mapSelectionMode === 'SELECT_PICKUP'
                  ? 'Click map to place Green Pickup Pin (P).'
                  : 'Click map to place Red Destination Pin (D).'}
              </div>
            </div>

            {/* Selection Mode Controls */}
            <div
              role="group"
              aria-label="Map pin selection mode"
              style={{
                display: 'inline-flex',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-bg-subtle)',
                padding: '2px',
                border: '1px solid var(--color-brand-border)',
                gap: '2px',
              }}
            >
              <button
                type="button"
                id="map-mode-view-only"
                aria-pressed={mapSelectionMode === 'VIEW_ONLY'}
                onClick={() => setMapSelectionMode('VIEW_ONLY')}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.72rem',
                  fontWeight: mapSelectionMode === 'VIEW_ONLY' ? '700' : '500',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  backgroundColor: mapSelectionMode === 'VIEW_ONLY' ? '#ffffff' : 'transparent',
                  color: mapSelectionMode === 'VIEW_ONLY' ? 'var(--color-text-primary)' : 'var(--color-text-muted)',
                  boxShadow: mapSelectionMode === 'VIEW_ONLY' ? 'var(--shadow-sm)' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                <span>👁️</span>
                <span>View Only</span>
              </button>

              <button
                type="button"
                id="map-mode-select-pickup"
                aria-pressed={mapSelectionMode === 'SELECT_PICKUP'}
                onClick={() => setMapSelectionMode('SELECT_PICKUP')}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.72rem',
                  fontWeight: mapSelectionMode === 'SELECT_PICKUP' ? '700' : '500',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  backgroundColor: mapSelectionMode === 'SELECT_PICKUP' ? '#ecfdf5' : 'transparent',
                  color: mapSelectionMode === 'SELECT_PICKUP' ? '#059669' : 'var(--color-text-muted)',
                  boxShadow: mapSelectionMode === 'SELECT_PICKUP' ? 'var(--shadow-sm)' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                <span>🟢</span>
                <span>Select Pickup</span>
              </button>

              <button
                type="button"
                id="map-mode-select-dest"
                aria-pressed={mapSelectionMode === 'SELECT_DEST'}
                onClick={() => setMapSelectionMode('SELECT_DEST')}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.72rem',
                  fontWeight: mapSelectionMode === 'SELECT_DEST' ? '700' : '500',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  backgroundColor: mapSelectionMode === 'SELECT_DEST' ? '#fef2f2' : 'transparent',
                  color: mapSelectionMode === 'SELECT_DEST' ? '#dc2626' : 'var(--color-text-muted)',
                  boxShadow: mapSelectionMode === 'SELECT_DEST' ? 'var(--shadow-sm)' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                <span>🔴</span>
                <span>Select Destination</span>
              </button>
            </div>
          </div>

          {/* Pin Notice / Address Confirmation Banner */}
          {pinNotice && (
            <div
              role="status"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '0.45rem 0.75rem',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.78rem',
                marginBottom: '0.65rem',
                backgroundColor: pinNotice.type === 'pickup' ? '#ecfdf5' : '#fef2f2',
                color: pinNotice.type === 'pickup' ? '#065f46' : '#991b1b',
                border: `1px solid ${pinNotice.type === 'pickup' ? '#a7f3d0' : '#fecaca'}`,
              }}
            >
              <span>📍 {pinNotice.text}</span>
              <button
                type="button"
                onClick={() => setPinNotice(null)}
                aria-label="Dismiss notice"
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.75rem',
                  color: 'inherit',
                  fontWeight: '700',
                  marginLeft: '0.5rem',
                }}
              >
                ✕
              </button>
            </div>
          )}

          <BookingMapView
            pickupCoords={pickupCoords}
            destCoords={destCoords}
            routeGeometry={routeGeometry || estimates?.geometry || null}
            estimates={estimates}
            isRouteStale={Boolean(
              estimating ||
              mapSelectionMode !== 'VIEW_ONLY' ||
              (estimates?.pickup?.address && pickupAddress.trim() !== estimates.pickup.address.trim()) ||
              (estimates?.destination?.address && destAddress.trim() !== estimates.destination.address.trim())
            )}
            selectionMode={mapSelectionMode}
            onSelectCoords={handleMapSelectCoords}
            height="280px"
          />
        </div>

        {/* Service Mode Selector */}
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--color-text-secondary)' }}>
              Service Area Classification
            </span>
            <span style={{ fontSize: '0.72rem', color: 'var(--color-brand-primary)', fontWeight: '600' }}>
              Inclusive Mobility Mode
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.65rem' }}>
            {SERVICE_MODES.map((sm) => {
              const isSelected = serviceMode === sm.id;
              return (
                <button
                  key={sm.id}
                  type="button"
                  id={`service-mode-${sm.id.toLowerCase().replace('_', '-')}`}
                  onClick={() => setServiceMode(sm.id)}
                  style={{
                    padding: '0.85rem 0.65rem',
                    backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                    border: isSelected ? '2px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                    borderRadius: 'var(--radius-md)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    color: 'var(--color-text-primary)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.25rem',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '1.25rem' }}>{sm.icon}</span>
                    <span
                      style={{
                        fontSize: '0.65rem',
                        fontWeight: '700',
                        textTransform: 'uppercase',
                        padding: '0.1rem 0.35rem',
                        borderRadius: 'var(--radius-sm)',
                        backgroundColor: isSelected ? '#dbeafe' : 'var(--color-bg-subtle)',
                        color: isSelected ? 'var(--color-brand-primary)' : 'var(--color-text-faint)',
                      }}
                    >
                      {sm.tag}
                    </span>
                  </div>
                  <div style={{ fontWeight: '700', fontSize: '0.88rem', marginTop: '0.15rem' }}>
                    {sm.name}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', lineHeight: '1.3' }}>
                    {sm.description}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Context-sensitive Guidance Box */}
          <div
            id="service-mode-guidance-box"
            style={{
              marginTop: '0.75rem',
              padding: '0.65rem 0.85rem',
              borderRadius: 'var(--radius-md)',
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              fontSize: '0.8rem',
              color: 'var(--color-brand-primary)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span>ℹ️</span>
            <span>{SERVICE_MODES.find((sm) => sm.id === serviceMode)?.guidance}</span>
          </div>
        </div>

        {/* Optional Local Landmark References (Expandable) */}
        <div
          id="local-reference-section"
          style={{
            marginBottom: '1.75rem',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-brand-border)',
            overflow: 'hidden',
          }}
        >
          <button
            type="button"
            onClick={() => setShowOptionalLandmarks(!showOptionalLandmarks)}
            style={{
              width: '100%',
              padding: '0.75rem 1rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              backgroundColor: 'var(--color-bg-subtle)',
              border: 'none',
              cursor: 'pointer',
              textAlign: 'left',
              fontWeight: '600',
              fontSize: '0.85rem',
              color: 'var(--color-text-primary)',
            }}
          >
            <span>🏛️ Local Landmarks & Instructions (Optional)</span>
            <span>{showOptionalLandmarks ? '▲ Hide' : '▼ Add Landmarks'}</span>
          </button>

          {showOptionalLandmarks && (
            <div style={{ padding: '1rem', backgroundColor: '#ffffff' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <div>
                  <label htmlFor="pickup-landmark-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                    Pickup Landmark
                  </label>
                  <input
                    id="pickup-landmark-input"
                    type="text"
                    value={pickupLandmark}
                    maxLength={150}
                    onChange={(e) => setPickupLandmark(e.target.value)}
                    placeholder="e.g. Near Metro Gate 2 / Gram Panchayat Bhavan"
                    style={{
                      width: '100%',
                      padding: '0.55rem 0.75rem',
                      fontSize: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border-strong)',
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="dest-landmark-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                    Destination Landmark
                  </label>
                  <input
                    id="dest-landmark-input"
                    type="text"
                    value={destLandmark}
                    maxLength={150}
                    onChange={(e) => setDestLandmark(e.target.value)}
                    placeholder="e.g. Near Main Hospital / Toll Booth"
                    style={{
                      width: '100%',
                      padding: '0.55rem 0.75rem',
                      fontSize: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border-strong)',
                    }}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="pickup-instructions-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  Pickup Guidance / Driver Instructions
                </label>
                <input
                  id="pickup-instructions-input"
                  type="text"
                  value={pickupInstructions}
                  maxLength={250}
                  onChange={(e) => setPickupInstructions(e.target.value)}
                  placeholder="e.g. Wait near building gate, call on reaching"
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border-strong)',
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Action Button */}
        <button
          type="submit"
          id="btn-next-to-vehicles"
          className="btn-primary"
          style={{ width: '100%', minHeight: '48px', fontSize: '1rem', fontWeight: '700' }}
        >
          <span>Next: Choose Vehicle & View Fares</span>
          <span>→</span>
        </button>
      </form>
    </div>
  );
}

export default BookingRouteStep;

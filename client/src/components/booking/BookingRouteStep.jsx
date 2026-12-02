/**
 * MOVEX — BookingRouteStep (Phase 8.3)
 * Step 1 of the progressive passenger booking experience:
 * - Pickup and Destination address entry with clear buttons
 * - Geolocation button for current GPS coordinates
 * - Swap button (⇅)
 * - Indore landmark presets for one-tap entry
 * - Service area mode selector (City, Small Town, Rural Area) with guidance text
 * - Optional local landmarks and instructions collapsible drawer
 * - Accessible validation feedback
 */

import { useState } from 'react';
import BookingMapView from './BookingMapView.jsx';

const QUICK_LOCATIONS = [
  { name: 'Indore Railway Station', lat: 22.7196, lon: 75.8648 },
  { name: 'Rajwada Palace, Indore', lat: 22.7186, lon: 75.8577 },
  { name: 'Vijay Nagar Square, Indore', lat: 22.7533, lon: 75.8937 },
  { name: 'Bhanwarkuan Square, Indore', lat: 22.6926, lon: 75.8676 },
  { name: 'Palasia Square, Indore', lat: 22.7244, lon: 75.8839 },
  { name: 'Chappan Dukan, Indore', lat: 22.7240, lon: 75.8770 },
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
  serviceType = 'RIDE',
  setServiceType,
  category = 'AUTO',
  setCategory,
  passengerCount = 1,
  setPassengerCount,
  carpoolingDetails = null,
  setCarpoolingDetails,
  intercityDetails = null,
  setIntercityDetails,
  parcelDetails,
  setParcelDetails,
  shiftingDetails,
  setShiftingDetails,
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

    if (serviceType === 'PARCEL') {
      if (!parcelDetails?.sender?.name?.trim()) {
        setStepError('Please enter sender contact name.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(String(parcelDetails?.sender?.phone || '').trim())) {
        setStepError('Sender mobile number must be a valid 10-digit Indian number.');
        return;
      }
      if (!parcelDetails?.receiver?.name?.trim()) {
        setStepError('Please enter receiver contact name.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(String(parcelDetails?.receiver?.phone || '').trim())) {
        setStepError('Receiver mobile number must be a valid 10-digit Indian number.');
        return;
      }
    }

    if (serviceType === 'ROOM_SHIFTING') {
      if (!shiftingDetails?.pickupContact?.name?.trim()) {
        setStepError('Please enter pickup contact person name.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(String(shiftingDetails?.pickupContact?.phone || '').trim())) {
        setStepError('Pickup contact mobile number must be a valid 10-digit Indian number.');
        return;
      }
      if (!shiftingDetails?.deliveryContact?.name?.trim()) {
        setStepError('Please enter delivery contact person name.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(String(shiftingDetails?.deliveryContact?.phone || '').trim())) {
        setStepError('Delivery contact mobile number must be a valid 10-digit Indian number.');
        return;
      }
    }

    if (category === 'CARPOOL') {
      if (!carpoolingDetails?.commuterCorridor?.trim()) {
        setStepError('Please enter your daily commuter corridor or route.');
        return;
      }
    }

    if (category === 'INTERCITY_CAB' || category === 'INTERCITY_LOGISTICS') {
      if (!intercityDetails?.originCity?.trim()) {
        setStepError('Please enter origin city for intercity travel.');
        return;
      }
      if (!intercityDetails?.destCity?.trim()) {
        setStepError('Please enter destination city for intercity travel.');
        return;
      }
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

      {/* ── Service Type Selector ── */}
      <div style={{ marginBottom: '1.5rem' }}>
        <label
          style={{
            display: 'block',
            fontSize: '0.8rem',
            fontWeight: '700',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            color: 'var(--color-text-secondary)',
            marginBottom: '0.5rem',
          }}
        >
          Select Service Type
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
          {[
            { id: 'RIDE', name: 'Passenger Mobility', icon: '🚗', desc: 'Cab, Auto, Bike, Scooter, E-Rickshaw, Intercity & Carpool (7 Services)' },
            { id: 'PARCEL', name: 'Hyperlocal Parcel', icon: '📦', desc: 'Bike, Scooter & E-Cart doorstep courier (3 Services)' },
            { id: 'ROOM_SHIFTING', name: 'Freight & Logistics', icon: '🚚', desc: 'Mini Truck, Pickup Truck, Goods Truck & Intercity (4 Services)' },
          ].map((s) => {
            const isSelected = serviceType === s.id;
            return (
              <button
                key={s.id}
                type="button"
                id={`service-type-tab-${s.id.toLowerCase()}`}
                onClick={() => setServiceType && setServiceType(s.id)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  border: isSelected ? '2px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                  backgroundColor: isSelected ? 'var(--color-brand-primary-light)' : '#ffffff',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.15s ease',
                  boxShadow: isSelected ? 'var(--shadow-sm)' : 'none',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                  <span style={{ fontSize: '1.25rem' }}>{s.icon}</span>
                  <span style={{ fontWeight: '700', fontSize: '0.9rem', color: isSelected ? 'var(--color-brand-primary)' : 'var(--color-text-primary)' }}>
                    {s.name}
                  </span>
                </div>
                <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>
                  {s.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Passenger Mobility Sub-Service Selectors */}
      {serviceType === 'RIDE' && (
        <div style={{ marginBottom: '1.5rem', padding: '0.85rem 1rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--color-bg-subtle)', border: '1px solid var(--color-brand-border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>
              Passenger Service Classification
            </span>
            <span style={{ fontSize: '0.72rem', color: 'var(--color-brand-primary)', fontWeight: '600' }}>
              7 Available Mobility Models
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <button
              type="button"
              id="sub-service-city-rides"
              onClick={() => setCategory && (category === 'CARPOOL' || category === 'INTERCITY_CAB' ? setCategory('AUTO') : null)}
              style={{
                padding: '0.35rem 0.75rem',
                fontSize: '0.8rem',
                borderRadius: 'var(--radius-full)',
                border: category !== 'CARPOOL' && category !== 'INTERCITY_CAB' ? '1.5px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                backgroundColor: category !== 'CARPOOL' && category !== 'INTERCITY_CAB' ? 'var(--color-brand-primary-light)' : '#ffffff',
                color: category !== 'CARPOOL' && category !== 'INTERCITY_CAB' ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
                fontWeight: category !== 'CARPOOL' && category !== 'INTERCITY_CAB' ? '700' : '500',
                cursor: 'pointer',
              }}
            >
              🚗 City Rides (Cab, Auto, Bike, Scooter, E-Rickshaw)
            </button>

            <button
              type="button"
              id="sub-service-intercity-cab"
              onClick={() => setCategory && setCategory('INTERCITY_CAB')}
              style={{
                padding: '0.35rem 0.75rem',
                fontSize: '0.8rem',
                borderRadius: 'var(--radius-full)',
                border: category === 'INTERCITY_CAB' ? '1.5px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                backgroundColor: category === 'INTERCITY_CAB' ? 'var(--color-brand-primary-light)' : '#ffffff',
                color: category === 'INTERCITY_CAB' ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
                fontWeight: category === 'INTERCITY_CAB' ? '700' : '500',
                cursor: 'pointer',
              }}
            >
              🛣️ Intercity Cab (Regional Outstation)
            </button>

            <button
              type="button"
              id="sub-service-carpool"
              onClick={() => setCategory && setCategory('CARPOOL')}
              style={{
                padding: '0.35rem 0.75rem',
                fontSize: '0.8rem',
                borderRadius: 'var(--radius-full)',
                border: category === 'CARPOOL' ? '1.5px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                backgroundColor: category === 'CARPOOL' ? 'var(--color-brand-primary-light)' : '#ffffff',
                color: category === 'CARPOOL' ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
                fontWeight: category === 'CARPOOL' ? '700' : '500',
                cursor: 'pointer',
              }}
            >
              🤝 Carpooling (Commuter Cost-Sharing)
            </button>
          </div>

          {/* Passenger count selector for standard rides */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.5rem' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>Passenger Count:</span>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              {[1, 2, 3, 4].map((count) => (
                <button
                  key={count}
                  type="button"
                  id={`passenger-count-${count}`}
                  onClick={() => setPassengerCount && setPassengerCount(count)}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    border: passengerCount === count ? '1.5px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                    backgroundColor: passengerCount === count ? 'var(--color-brand-primary)' : '#ffffff',
                    color: passengerCount === count ? '#ffffff' : 'var(--color-text-primary)',
                    fontWeight: '700',
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  {count}
                </button>
              ))}
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
              ({passengerCount === 1 ? 'Solo Traveler' : `${passengerCount} Travelers`})
            </span>
          </div>
        </div>
      )}

      {/* Carpooling Service Specific Section */}
      {serviceType === 'RIDE' && category === 'CARPOOL' && carpoolingDetails && (
        <div
          id="carpooling-booking-details-card"
          style={{
            padding: '1.25rem',
            backgroundColor: '#f0fdf4',
            border: '1.5px solid #bbf7d0',
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <span style={{ fontSize: '1.35rem' }}>🤝</span>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: '700', color: '#166534', margin: 0 }}>
                Carpooling Route & Commuter Cost-Sharing
              </h3>
              <p style={{ fontSize: '0.75rem', color: '#15803d', margin: '0.15rem 0 0 0' }}>
                Shared daily commuter trips along common corridors in Indore and surrounding industrial belts.
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem', marginBottom: '0.85rem' }}>
            <div>
              <label htmlFor="carpool-corridor-input" style={{ display: 'block', fontSize: '0.75rem', color: '#166534', fontWeight: '700', marginBottom: '0.25rem' }}>
                Daily Commuter Corridor / Route *
              </label>
              <input
                id="carpool-corridor-input"
                type="text"
                value={carpoolingDetails.commuterCorridor || ''}
                onChange={(e) =>
                  setCarpoolingDetails &&
                  setCarpoolingDetails((prev) => ({ ...prev, commuterCorridor: e.target.value }))
                }
                placeholder="e.g. Vijay Nagar to Pithampur Sector 1 / Super Corridor"
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #86efac',
                  backgroundColor: '#ffffff',
                }}
              />
            </div>

            <div>
              <label htmlFor="carpool-seats-select" style={{ display: 'block', fontSize: '0.75rem', color: '#166534', fontWeight: '700', marginBottom: '0.25rem' }}>
                Seats Requested (1–3) *
              </label>
              <select
                id="carpool-seats-select"
                value={carpoolingDetails.seatsRequested || 1}
                onChange={(e) =>
                  setCarpoolingDetails &&
                  setCarpoolingDetails((prev) => ({
                    ...prev,
                    seatsRequested: parseInt(e.target.value, 10) || 1,
                  }))
                }
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #86efac',
                  backgroundColor: '#ffffff',
                }}
              >
                <option value={1}>1 Seat (Single Commuter)</option>
                <option value={2}>2 Seats (Two Colleagues / Co-travelers)</option>
                <option value={3}>3 Seats (Maximum commuter group)</option>
              </select>
            </div>
          </div>

          <div
            style={{
              padding: '0.65rem 0.85rem',
              borderRadius: 'var(--radius-md)',
              backgroundColor: '#dcfce7',
              border: '1px solid #86efac',
              fontSize: '0.76rem',
              color: '#166534',
              lineHeight: 1.5,
            }}
          >
            ⚖️ <strong>Statutory Compliance Disclosure:</strong> Under the Motor Vehicle Aggregator Guidelines 2020, carpooling on MOVEX is strictly limited to non-commercial commuter cost-sharing (fuel and direct expenses capped at max ₹5/km per seat). Commercial hiring or profit generation is prohibited.
          </div>
        </div>
      )}

      {/* Intercity Cab / Intercity Logistics Specific Section */}
      {(category === 'INTERCITY_CAB' || category === 'INTERCITY_LOGISTICS') && intercityDetails && (
        <div
          id="intercity-booking-details-card"
          style={{
            padding: '1.25rem',
            backgroundColor: '#eff6ff',
            border: '1.5px solid #bfdbfe',
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <span style={{ fontSize: '1.35rem' }}>🛣️</span>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: '700', color: '#1e40af', margin: 0 }}>
                Intercity Travel & Highway Route Planning
              </h3>
              <p style={{ fontSize: '0.75rem', color: '#1d4ed8', margin: '0.15rem 0 0 0' }}>
                Connecting Indore with regional urban centers across Madhya Pradesh.
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem', marginBottom: '0.85rem' }}>
            <div>
              <label htmlFor="intercity-origin-city" style={{ display: 'block', fontSize: '0.75rem', color: '#1e40af', fontWeight: '700', marginBottom: '0.25rem' }}>
                Origin City *
              </label>
              <input
                id="intercity-origin-city"
                type="text"
                value={intercityDetails.originCity || 'Indore'}
                onChange={(e) =>
                  setIntercityDetails &&
                  setIntercityDetails((prev) => ({ ...prev, originCity: e.target.value }))
                }
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #93c5fd',
                  backgroundColor: '#ffffff',
                }}
              />
            </div>

            <div>
              <label htmlFor="intercity-dest-city" style={{ display: 'block', fontSize: '0.75rem', color: '#1e40af', fontWeight: '700', marginBottom: '0.25rem' }}>
                Destination City *
              </label>
              <select
                id="intercity-dest-city"
                value={intercityDetails.destCity || 'Bhopal'}
                onChange={(e) =>
                  setIntercityDetails &&
                  setIntercityDetails((prev) => ({ ...prev, destCity: e.target.value }))
                }
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #93c5fd',
                  backgroundColor: '#ffffff',
                }}
              >
                <option value="Bhopal">Bhopal (Approx. 195 km)</option>
                <option value="Ujjain">Ujjain (Approx. 55 km)</option>
                <option value="Dewas">Dewas (Approx. 35 km)</option>
                <option value="Omkareshwar">Omkareshwar (Approx. 80 km)</option>
                <option value="Jabalpur">Jabalpur (Approx. 505 km)</option>
                <option value="Gwalior">Gwalior (Approx. 510 km)</option>
                <option value="OTHER">Other MP Town / Highway Junction</option>
              </select>
            </div>

            <div>
              <label htmlFor="intercity-trip-type" style={{ display: 'block', fontSize: '0.75rem', color: '#1e40af', fontWeight: '700', marginBottom: '0.25rem' }}>
                Trip Type
              </label>
              <select
                id="intercity-trip-type"
                value={intercityDetails.tripType || 'ONE_WAY'}
                onChange={(e) =>
                  setIntercityDetails &&
                  setIntercityDetails((prev) => ({ ...prev, tripType: e.target.value }))
                }
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #93c5fd',
                  backgroundColor: '#ffffff',
                }}
              >
                <option value="ONE_WAY">One-Way Journey</option>
                <option value="ROUND_TRIP">Round-Trip (Same/Next Day Return)</option>
              </select>
            </div>
          </div>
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
                    : 'e.g. Indore Railway Station or Rajwada'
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
                    : 'e.g. Vijay Nagar Square or Palasia'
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

        {/* ── Parcel Delivery Form Section ── */}
        {serviceType === 'PARCEL' && parcelDetails && (
          <div
            id="parcel-booking-details-card"
            style={{
              padding: '1.25rem',
              backgroundColor: 'var(--color-bg-subtle)',
              border: '1.5px solid var(--color-brand-border)',
              borderRadius: 'var(--radius-lg)',
              marginBottom: '1.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              <span style={{ fontSize: '1.35rem' }}>📦</span>
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: '700', color: 'var(--color-text-primary)', margin: 0 }}>
                  Parcel Contact & Package Details
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', margin: '0.15rem 0 0 0' }}>
                  Sender and receiver phone numbers will be shared exclusively with your assigned delivery driver.
                </p>
              </div>
            </div>

            {/* Contacts Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
              {/* Sender Block */}
              <div style={{ padding: '0.85rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-brand-primary)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                  📤 Sender (Pickup Contact)
                </div>
                <div style={{ marginBottom: '0.65rem' }}>
                  <label htmlFor="parcel-sender-name" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem' }}>
                    Sender Name *
                  </label>
                  <input
                    id="parcel-sender-name"
                    type="text"
                    required
                    value={parcelDetails.sender?.name || ''}
                    onChange={(e) =>
                      setParcelDetails((prev) => ({
                        ...prev,
                        sender: { ...prev.sender, name: e.target.value },
                      }))
                    }
                    placeholder="Full Name"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      fontSize: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border-strong)',
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="parcel-sender-phone" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem' }}>
                    Sender Mobile (10-digit) *
                  </label>
                  <input
                    id="parcel-sender-phone"
                    type="tel"
                    required
                    maxLength={10}
                    value={parcelDetails.sender?.phone || ''}
                    onChange={(e) =>
                      setParcelDetails((prev) => ({
                        ...prev,
                        sender: { ...prev.sender, phone: e.target.value.replace(/\D/g, '') },
                      }))
                    }
                    placeholder="e.g. 9876543210"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      fontSize: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border-strong)',
                    }}
                  />
                </div>
              </div>

              {/* Receiver Block */}
              <div style={{ padding: '0.85rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-brand-secondary)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                  📥 Receiver (Drop Contact)
                </div>
                <div style={{ marginBottom: '0.65rem' }}>
                  <label htmlFor="parcel-receiver-name" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem' }}>
                    Receiver Name *
                  </label>
                  <input
                    id="parcel-receiver-name"
                    type="text"
                    required
                    value={parcelDetails.receiver?.name || ''}
                    onChange={(e) =>
                      setParcelDetails((prev) => ({
                        ...prev,
                        receiver: { ...prev.receiver, name: e.target.value },
                      }))
                    }
                    placeholder="Full Name"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      fontSize: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border-strong)',
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="parcel-receiver-phone" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem' }}>
                    Receiver Mobile (10-digit) *
                  </label>
                  <input
                    id="parcel-receiver-phone"
                    type="tel"
                    required
                    maxLength={10}
                    value={parcelDetails.receiver?.phone || ''}
                    onChange={(e) =>
                      setParcelDetails((prev) => ({
                        ...prev,
                        receiver: { ...prev.receiver, phone: e.target.value.replace(/\D/g, '') },
                      }))
                    }
                    placeholder="e.g. 9123456789"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      fontSize: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border-strong)',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Package Specifications Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem', marginBottom: '1rem' }}>
              <div>
                <label htmlFor="parcel-category-select" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  Parcel Category
                </label>
                <select
                  id="parcel-category-select"
                  value={parcelDetails.parcelCategory || 'OTHER'}
                  onChange={(e) =>
                    setParcelDetails((prev) => ({ ...prev, parcelCategory: e.target.value }))
                  }
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border-strong)',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <option value="DOCUMENTS">📄 Documents & Papers</option>
                  <option value="ELECTRONICS">💻 Electronics & Gadgets</option>
                  <option value="FOOD_GROCERY">🍱 Food & Grocery</option>
                  <option value="CLOTHING">👕 Clothing & Apparel</option>
                  <option value="FRAGILE">⚠️ Fragile Item</option>
                  <option value="OTHER">📦 General Parcel / Other</option>
                </select>
              </div>

              <div>
                <label htmlFor="parcel-weight-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  Weight (approx. kg)
                </label>
                <input
                  id="parcel-weight-input"
                  type="number"
                  min="0.1"
                  max="500"
                  step="0.1"
                  value={parcelDetails.weightKg || ''}
                  onChange={(e) =>
                    setParcelDetails((prev) => ({ ...prev, weightKg: parseFloat(e.target.value) || 1 }))
                  }
                  placeholder="e.g. 2.5"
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
                <label htmlFor="parcel-dimensions-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  Dimensions (L × W × H)
                </label>
                <input
                  id="parcel-dimensions-input"
                  type="text"
                  maxLength={100}
                  value={parcelDetails.dimensions || ''}
                  onChange={(e) =>
                    setParcelDetails((prev) => ({ ...prev, dimensions: e.target.value }))
                  }
                  placeholder="e.g. 30x20x15 cm"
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

            {/* Fragile & Dual-PIN Protections */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
              <input
                id="parcel-fragile-checkbox"
                type="checkbox"
                checked={Boolean(parcelDetails.isFragile || parcelDetails.parcelCategory === 'FRAGILE')}
                onChange={(e) =>
                  setParcelDetails((prev) => ({ ...prev, isFragile: e.target.checked }))
                }
              />
              <label htmlFor="parcel-fragile-checkbox" style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
                ⚠️ Fragile Item — Requires delicate upright handling
              </label>
            </div>

            <div
              style={{
                padding: '0.65rem 0.85rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                fontSize: '0.76rem',
                color: '#1e40af',
                marginBottom: '1rem',
                lineHeight: 1.5,
              }}
            >
              🔒 <strong>Dual-PIN Delivery Chain of Custody:</strong> For tamper-proof parcel security, a 4-digit pickup PIN is verified with the sender upon handover, and a 4-digit drop OTP is confirmed with the recipient prior to package release.
            </div>

            <div>
              <label htmlFor="parcel-instructions-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                Delivery Instructions (Optional)
              </label>
              <input
                id="parcel-instructions-input"
                type="text"
                maxLength={500}
                value={parcelDetails.deliveryInstructions || ''}
                onChange={(e) =>
                  setParcelDetails((prev) => ({ ...prev, deliveryInstructions: e.target.value }))
                }
                placeholder="e.g. Leave with security desk, call receiver on arrival, fragile package"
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

        {/* ── Room Shifting Form Section ── */}
        {serviceType === 'ROOM_SHIFTING' && shiftingDetails && (
          <div
            id="room-shifting-details-card"
            style={{
              padding: '1.25rem',
              backgroundColor: 'var(--color-bg-subtle)',
              border: '1.5px solid var(--color-brand-border)',
              borderRadius: 'var(--radius-lg)',
              marginBottom: '1.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              <span style={{ fontSize: '1.35rem' }}>🚚</span>
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: '700', color: 'var(--color-text-primary)', margin: 0 }}>
                  Room Shifting Logistics & Floor Details
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', margin: '0.15rem 0 0 0' }}>
                  Dedicated MOVEX Mini Truck service for safe household relocation and freight transport.
                </p>
              </div>
            </div>

            {/* Shifting Configuration Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
              <div>
                <label htmlFor="shifting-type-select" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  House / Shifting Size *
                </label>
                <select
                  id="shifting-type-select"
                  value={shiftingDetails.shiftingType || '1_BHK'}
                  onChange={(e) =>
                    setShiftingDetails((prev) => ({ ...prev, shiftingType: e.target.value }))
                  }
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border-strong)',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <option value="1_RK">1 RK (Single Room)</option>
                  <option value="1_BHK">1 BHK Apartment</option>
                  <option value="2_BHK">2 BHK Apartment</option>
                  <option value="3_BHK">3 BHK / Independent House</option>
                  <option value="COMMERCIAL_CARGO">Commercial Wholesale Cargo</option>
                  <option value="HEAVY_FREIGHT">Industrial Machinery & Freight</option>
                  <option value="FEW_ITEMS">Few Large Household Items</option>
                </select>
              </div>

              {/* Labor Helpers Selector */}
              <div>
                <label htmlFor="shifting-helpers-select" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  Labor Helpers Needed
                </label>
                <select
                  id="shifting-helpers-select"
                  value={shiftingDetails.laborHelpersCount || 0}
                  onChange={(e) =>
                    setShiftingDetails((prev) => ({ ...prev, laborHelpersCount: parseInt(e.target.value, 10) || 0 }))
                  }
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border-strong)',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <option value={0}>0 Helpers (Driver Only, Self-Loading)</option>
                  <option value={1}>1 Helper (Loading Assistance)</option>
                  <option value={2}>2 Helpers (Recommended for 1/2 BHK)</option>
                  <option value={4}>4 Helpers (Full Shifting Crew)</option>
                </select>
              </div>

              {/* E-Way Bill Number Input */}
              <div>
                <label htmlFor="shifting-eway-bill" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  E-Way Bill Number (Consignments &gt; ₹50,000)
                </label>
                <input
                  id="shifting-eway-bill"
                  type="text"
                  maxLength={16}
                  value={shiftingDetails.ewayBillNumber || ''}
                  onChange={(e) =>
                    setShiftingDetails((prev) => ({ ...prev, ewayBillNumber: e.target.value }))
                  }
                  placeholder="e.g. 121000123456"
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border-strong)',
                    backgroundColor: '#ffffff',
                  }}
                />
              </div>

              {/* Floor and Lift at Pickup */}
              <div style={{ padding: '0.75rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--color-brand-primary)', marginBottom: '0.4rem' }}>
                  Pickup Floor & Lift
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{ flex: 1 }}>
                    <label htmlFor="pickup-floor-input" style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', display: 'block' }}>Floor</label>
                    <input
                      id="pickup-floor-input"
                      type="number"
                      min="0"
                      max="50"
                      value={shiftingDetails.pickupFloor ?? 0}
                      onChange={(e) =>
                        setShiftingDetails((prev) => ({ ...prev, pickupFloor: parseInt(e.target.value, 10) || 0 }))
                      }
                      style={{ width: '100%', padding: '0.35rem 0.5rem', fontSize: '0.82rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-brand-border-strong)' }}
                    />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', cursor: 'pointer', marginTop: '1rem' }}>
                    <input
                      id="pickup-has-lift-checkbox"
                      type="checkbox"
                      checked={Boolean(shiftingDetails.pickupHasLift)}
                      onChange={(e) =>
                        setShiftingDetails((prev) => ({ ...prev, pickupHasLift: e.target.checked }))
                      }
                    />
                    <span>Lift Available</span>
                  </label>
                </div>
              </div>

              {/* Floor and Lift at Delivery */}
              <div style={{ padding: '0.75rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--color-brand-secondary)', marginBottom: '0.4rem' }}>
                  Delivery Floor & Lift
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{ flex: 1 }}>
                    <label htmlFor="delivery-floor-input" style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', display: 'block' }}>Floor</label>
                    <input
                      id="delivery-floor-input"
                      type="number"
                      min="0"
                      max="50"
                      value={shiftingDetails.deliveryFloor ?? 0}
                      onChange={(e) =>
                        setShiftingDetails((prev) => ({ ...prev, deliveryFloor: parseInt(e.target.value, 10) || 0 }))
                      }
                      style={{ width: '100%', padding: '0.35rem 0.5rem', fontSize: '0.82rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-brand-border-strong)' }}
                    />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', cursor: 'pointer', marginTop: '1rem' }}>
                    <input
                      id="delivery-has-lift-checkbox"
                      type="checkbox"
                      checked={Boolean(shiftingDetails.deliveryHasLift)}
                      onChange={(e) =>
                        setShiftingDetails((prev) => ({ ...prev, deliveryHasLift: e.target.checked }))
                      }
                    />
                    <span>Lift Available</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Contacts Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
              <div style={{ padding: '0.85rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-brand-primary)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                  Pickup Person Contact *
                </div>
                <div style={{ marginBottom: '0.5rem' }}>
                  <input
                    id="shifting-pickup-contact-name"
                    type="text"
                    required
                    value={shiftingDetails.pickupContact?.name || ''}
                    onChange={(e) =>
                      setShiftingDetails((prev) => ({
                        ...prev,
                        pickupContact: { ...prev.pickupContact, name: e.target.value },
                      }))
                    }
                    placeholder="Contact Name"
                    style={{ width: '100%', padding: '0.45rem 0.65rem', fontSize: '0.85rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-brand-border-strong)' }}
                  />
                </div>
                <div>
                  <input
                    id="shifting-pickup-contact-phone"
                    type="tel"
                    required
                    maxLength={10}
                    value={shiftingDetails.pickupContact?.phone || ''}
                    onChange={(e) =>
                      setShiftingDetails((prev) => ({
                        ...prev,
                        pickupContact: { ...prev.pickupContact, phone: e.target.value.replace(/\D/g, '') },
                      }))
                    }
                    placeholder="10-digit Mobile Number"
                    style={{ width: '100%', padding: '0.45rem 0.65rem', fontSize: '0.85rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-brand-border-strong)' }}
                  />
                </div>
              </div>

              <div style={{ padding: '0.85rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-brand-secondary)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                  Delivery Person Contact *
                </div>
                <div style={{ marginBottom: '0.5rem' }}>
                  <input
                    id="shifting-delivery-contact-name"
                    type="text"
                    required
                    value={shiftingDetails.deliveryContact?.name || ''}
                    onChange={(e) =>
                      setShiftingDetails((prev) => ({
                        ...prev,
                        deliveryContact: { ...prev.deliveryContact, name: e.target.value },
                      }))
                    }
                    placeholder="Contact Name"
                    style={{ width: '100%', padding: '0.45rem 0.65rem', fontSize: '0.85rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-brand-border-strong)' }}
                  />
                </div>
                <div>
                  <input
                    id="shifting-delivery-contact-phone"
                    type="tel"
                    required
                    maxLength={10}
                    value={shiftingDetails.deliveryContact?.phone || ''}
                    onChange={(e) =>
                      setShiftingDetails((prev) => ({
                        ...prev,
                        deliveryContact: { ...prev.deliveryContact, phone: e.target.value.replace(/\D/g, '') },
                      }))
                    }
                    placeholder="10-digit Mobile Number"
                    style={{ width: '100%', padding: '0.45rem 0.65rem', fontSize: '0.85rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-brand-border-strong)' }}
                  />
                </div>
              </div>
            </div>

            {/* Items Checklist Tags */}
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-text-secondary)', marginBottom: '0.4rem' }}>
                Major Furniture & Household Items (Select all that apply)
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {[
                  'Double Bed & Mattress',
                  'Single Bed',
                  'Wardrobe / Almirah',
                  'Sofa Set (3+1+1)',
                  'Dining Table & Chairs',
                  'Refrigerator',
                  'Washing Machine',
                  'Television & TV Unit',
                  'Study Table & Chair',
                  'Kitchen Boxes / Utensils',
                  'Clothing & Luggage Cartons',
                ].map((item) => {
                  const isChecked = shiftingDetails.itemsChecklist?.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        setShiftingDetails((prev) => {
                          const list = prev.itemsChecklist || [];
                          const updated = isChecked
                            ? list.filter((i) => i !== item)
                            : [...list, item];
                          return { ...prev, itemsChecklist: updated };
                        });
                      }}
                      style={{
                        padding: '0.35rem 0.65rem',
                        fontSize: '0.75rem',
                        borderRadius: 'var(--radius-full)',
                        border: isChecked ? '1.5px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                        backgroundColor: isChecked ? 'var(--color-brand-primary-light)' : '#ffffff',
                        color: isChecked ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
                        fontWeight: isChecked ? '700' : '500',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {isChecked ? '✓ ' : '+ '}
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Special Instructions */}
            <div>
              <label htmlFor="shifting-instructions-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                Special Handling Instructions / Notes
              </label>
              <input
                id="shifting-instructions-input"
                type="text"
                maxLength={500}
                value={shiftingDetails.customerInstructions || ''}
                onChange={(e) =>
                  setShiftingDetails((prev) => ({ ...prev, customerInstructions: e.target.value }))
                }
                placeholder="e.g. Fragile glass dining table, extra care for refrigerator, narrow staircase at pickup"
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

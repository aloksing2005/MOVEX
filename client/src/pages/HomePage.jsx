/**
 * MOVEX — Passenger Home & Landing Page (Phase 8.2)
 *
 * Consumer-grade mobility landing experience inspired by Uber & Rapido:
 * - Prominent "Where to?" route planning card with instant booking entry
 * - Color-coded origin (pickup) and destination inputs with swap button
 * - Browser Geolocation with explicit consent, error states, and landmark detection
 * - Popular landmark quick-chips for one-tap destination selection
 * - Leave Now (Immediate) vs Schedule for Later (Scheduled) ride timing
 * - Service Mode selector (City, Small Town, Rural Area)
 * - Vehicle category quick selector (Bike, Auto, Cab) with capacity & base rates
 * - Seamless state forwarding to BookRidePage (and login redirect if unauthenticated)
 * - Role-aware banner for passengers and driver partners
 * - Genuine mobility options & rural connectivity showcase (with driver availability disclaimer)
 * - Subordinate developer API status section
 */

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import ApiStatusBadge from '../components/ApiStatusBadge.jsx';

// Quick landmark presets with realistic coordinates (Bangalore prototype hub)
const QUICK_LOCATIONS = [
  { name: 'Indiranagar Metro', fullAddress: 'Indiranagar Metro Station, 100ft Road', lat: 12.9784, lon: 77.6408 },
  { name: 'Koramangala 5th Block', fullAddress: 'Koramangala 5th Block, 80ft Road', lat: 12.9352, lon: 77.6245 },
  { name: 'MG Road', fullAddress: 'MG Road Trinity Circle, Ashok Nagar', lat: 12.9733, lon: 77.6205 },
  { name: 'ITPL Whitefield', fullAddress: 'Whitefield ITPL Main Gate, EPIP Zone', lat: 12.9855, lon: 77.7288 },
  { name: 'Electronic City', fullAddress: 'Electronic City Phase 1, Hosur Road', lat: 12.8452, lon: 77.6602 },
  { name: 'Majestic Terminal', fullAddress: 'Kempegowda Majestic Terminal, Subhash Nagar', lat: 12.9778, lon: 77.5724 },
];

const VEHICLES = [
  {
    id: 'BIKE',
    name: 'Bike',
    icon: '🛵',
    capacity: '1 Seat',
    tagline: 'Fastest commute',
    base: '₹25 base + ₹12/km',
  },
  {
    id: 'AUTO',
    name: 'Auto',
    icon: '🛺',
    capacity: '3 Seats',
    tagline: 'Reliable everyday',
    base: '₹40 base + ₹18/km',
  },
  {
    id: 'CAB',
    name: 'Car',
    icon: '🚗',
    capacity: '4 Seats',
    tagline: 'Spacious AC ride',
    base: '₹75 base + ₹25/km',
  },
  {
    id: 'E_RICKSHAW',
    name: 'E-Rickshaw',
    icon: '🛺⚡',
    capacity: '4 Seats',
    tagline: 'Budget & eco-friendly',
    base: '₹15 base + ₹5/km',
  },
  {
    id: 'MINI_TRUCK',
    name: 'Mini Truck',
    icon: '🚚',
    capacity: 'Shifting & Cargo',
    tagline: 'Room shifting & parcel',
    base: '₹450 base + ₹35/km',
  },
];

const SERVICE_MODES = [
  {
    id: 'CITY',
    name: 'City',
    icon: '🏙️',
    label: 'Urban',
    guidance: 'Street addresses, metro stations, tech parks, and commercial centers.',
  },
  {
    id: 'SMALL_TOWN',
    name: 'Small Town',
    icon: '🏘️',
    label: 'Towns',
    guidance: 'Taluk centers, local markets, bus depots, and connecting roads.',
  },
  {
    id: 'RURAL',
    name: 'Rural Area',
    icon: '🌾',
    label: 'Villages',
    guidance: 'Village clusters, gram panchayat bhavans, and landmark-based routes.',
  },
];

function HomePage() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  // Route inputs
  const [pickupAddress, setPickupAddress] = useState('');
  const [pickupCoords, setPickupCoords] = useState(null);
  const [destAddress, setDestAddress] = useState('');
  const [destCoords, setDestCoords] = useState(null);

  // Options
  const [category, setCategory] = useState('AUTO');
  const [serviceMode, setServiceMode] = useState('CITY');
  const [bookingType, setBookingType] = useState('IMMEDIATE');

  // Scheduling
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledTime, setScheduledTime] = useState('');

  // UI state
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoMessage, setGeoMessage] = useState({ text: '', type: '' });
  const [validationError, setValidationError] = useState('');

  // ── Browser Geolocation with explicit user trigger ────────────
  function handleUseCurrentLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoMessage({
        text: 'Browser geolocation is not supported on this device.',
        type: 'error',
      });
      return;
    }

    setGeoLoading(true);
    setGeoMessage({ text: 'Locating your current position…', type: 'info' });
    setValidationError('');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setPickupCoords({ lat: latitude, lon: longitude });
        setPickupAddress(`Current Location (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`);
        setGeoLoading(false);
        setGeoMessage({ text: 'Pickup set to your current GPS location.', type: 'success' });
      },
      (error) => {
        setGeoLoading(false);
        let msg = 'Could not access location.';
        if (error.code === error.PERMISSION_DENIED) {
          msg = 'Location permission was denied. Please type your pickup location.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          msg = 'Location information is unavailable. Please type your location.';
        } else if (error.code === error.TIMEOUT) {
          msg = 'Location request timed out. Please try again or type your location.';
        }
        setGeoMessage({ text: msg, type: 'error' });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  // ── Swap pickup and destination ──────────────────────────────
  function handleSwapLocations() {
    setPickupAddress(destAddress);
    setDestAddress(pickupAddress);
    const tempCoords = pickupCoords;
    setPickupCoords(destCoords);
    setDestCoords(tempCoords);
    setValidationError('');
  }

  // ── Select a quick landmark preset ───────────────────────────
  function handleSelectPreset(loc) {
    if (!pickupAddress.trim()) {
      setPickupAddress(loc.fullAddress);
      setPickupCoords({ lat: loc.lat, lon: loc.lon });
    } else {
      setDestAddress(loc.fullAddress);
      setDestCoords({ lat: loc.lat, lon: loc.lon });
    }
    setValidationError('');
  }

  // ── Scheduling quick helper buttons ──────────────────────────
  function handleSchedulePreset(type) {
    const now = new Date();
    if (type === 'PLUS_1') {
      now.setHours(now.getHours() + 1);
    } else if (type === 'PLUS_2') {
      now.setHours(now.getHours() + 2);
    } else if (type === 'TOMORROW_9AM') {
      now.setDate(now.getDate() + 1);
      now.setHours(9, 0, 0, 0);
    } else if (type === 'TOMORROW_5PM') {
      now.setDate(now.getDate() + 1);
      now.setHours(17, 0, 0, 0);
    }

    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');

    setScheduledDate(`${y}-${m}-${d}`);
    setScheduledTime(`${hh}:${mm}`);
    setValidationError('');
  }

  // ── Form submission / Transition to booking flow ─────────────
  function handleSubmitRoute(e) {
    e.preventDefault();

    if (!pickupAddress.trim() || !destAddress.trim()) {
      setValidationError('Please enter both pickup and destination locations to view rides.');
      return;
    }

    if (bookingType === 'SCHEDULED' && (!scheduledDate || !scheduledTime)) {
      setValidationError('Please select both a date and time for your scheduled ride.');
      return;
    }

    setValidationError('');

    const bookingState = {
      pickupAddress: pickupAddress.trim(),
      pickupCoords,
      destAddress: destAddress.trim(),
      destCoords,
      category,
      serviceMode,
      bookingType,
      scheduledDate,
      scheduledTime,
    };

    navigate('/book-ride', { state: bookingState });
  }

  return (
    <div id="home-page" style={{ paddingBottom: '4rem' }}>
      {/* ── User Context Bar (Role-Aware) ────────────────────── */}
      <section
        style={{
          backgroundColor: '#ffffff',
          borderBottom: '1px solid var(--color-brand-border)',
          padding: '0.75rem 1.5rem',
        }}
      >
        <div
          style={{
            maxWidth: '1200px',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          {isAuthenticated ? (
            user?.role === 'driver' ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', width: '100%', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '1.1rem' }}>🚗</span>
                  <span style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--color-text-primary)' }}>
                    Driver Partner Active: <span style={{ color: 'var(--color-brand-primary)' }}>{user.name}</span>
                  </span>
                  <span className="status-badge success" style={{ minHeight: '24px', padding: '0.2rem 0.5rem', fontSize: '0.7rem' }}>
                    Partner
                  </span>
                </div>
                <Link to="/driver/dashboard" className="btn-primary" style={{ minHeight: '36px', padding: '0.4rem 1rem', fontSize: '0.85rem' }}>
                  Open Driver Console →
                </Link>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', width: '100%', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '1.1rem' }}>👋</span>
                  <span style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--color-text-primary)' }}>
                    Welcome back, <span style={{ color: 'var(--color-brand-primary)' }}>{user.name}</span>
                  </span>
                  <span className="status-badge loading" style={{ minHeight: '24px', padding: '0.2rem 0.5rem', fontSize: '0.7rem' }}>
                    Passenger
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <Link to="/my-rides" className="btn-ghost" style={{ minHeight: '36px', padding: '0.4rem 0.9rem', fontSize: '0.85rem' }}>
                    My Rides
                  </Link>
                  <Link to="/book-ride" className="btn-primary" style={{ minHeight: '36px', padding: '0.4rem 1rem', fontSize: '0.85rem' }}>
                    Book a Ride
                  </Link>
                </div>
              </div>
            )
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', width: '100%', justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
                <span style={{ color: 'var(--color-success)', fontWeight: '700' }}>✓</span>
                <span>Deterministic Matching</span>
                <span style={{ color: 'var(--color-brand-border-strong)' }}>•</span>
                <span style={{ color: 'var(--color-success)', fontWeight: '700' }}>✓</span>
                <span>Verified Fleets</span>
                <span style={{ color: 'var(--color-brand-border-strong)' }}>•</span>
                <span style={{ color: 'var(--color-success)', fontWeight: '700' }}>✓</span>
                <span>Regulated Rates</span>
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                <span>Already registered? </span>
                <Link to="/login" style={{ color: 'var(--color-brand-primary)', fontWeight: '600', textDecoration: 'none' }}>
                  Sign in
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── Main Hero & Interactive Route Planner ─────────────── */}
      <section
        style={{
          maxWidth: '1200px',
          margin: '0 auto',
          padding: '2.5rem 1.5rem 3rem',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 460px), 1fr))',
            gap: '2.5rem',
            alignItems: 'start',
          }}
        >
          {/* ── Left Column: Interactive "Where to?" Booking Card ── */}
          <div
            className="card-surface"
            style={{
              padding: 'clamp(1.5rem, 4vw, 2.25rem)',
              borderRadius: 'var(--radius-xl)',
            }}
          >
            <div style={{ marginBottom: '1.25rem' }}>
              <h1
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: 'clamp(1.6rem, 3.5vw, 2.1rem)',
                  fontWeight: '800',
                  color: 'var(--color-text-primary)',
                  letterSpacing: '-0.02em',
                  marginBottom: '0.35rem',
                }}
              >
                Where to?
              </h1>
              <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
                Enter your journey route to compare vehicle fares and request instantly.
              </p>
            </div>

            {/* Timing Toggle (Leave Now vs Schedule for Later) */}
            <div
              role="tablist"
              aria-label="Ride Timing Options"
              style={{
                display: 'flex',
                backgroundColor: 'var(--color-bg-subtle)',
                padding: '0.25rem',
                borderRadius: 'var(--radius-lg)',
                marginBottom: '1.5rem',
                border: '1px solid var(--color-brand-border)',
              }}
            >
              <button
                type="button"
                role="tab"
                id="timing-tab-immediate"
                aria-selected={bookingType === 'IMMEDIATE'}
                aria-controls="timing-panel-immediate"
                onClick={() => {
                  setBookingType('IMMEDIATE');
                  setValidationError('');
                }}
                style={{
                  flex: 1,
                  minHeight: '40px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                  fontSize: '0.875rem',
                  fontWeight: '600',
                  borderRadius: 'var(--radius-md)',
                  border: 'none',
                  backgroundColor: bookingType === 'IMMEDIATE' ? '#ffffff' : 'transparent',
                  color: bookingType === 'IMMEDIATE' ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
                  boxShadow: bookingType === 'IMMEDIATE' ? 'var(--shadow-sm)' : 'none',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <span>⚡</span> Leave Now
              </button>
              <button
                type="button"
                role="tab"
                id="timing-tab-scheduled"
                aria-selected={bookingType === 'SCHEDULED'}
                aria-controls="timing-panel-scheduled"
                onClick={() => {
                  setBookingType('SCHEDULED');
                  if (!scheduledDate) handleSchedulePreset('PLUS_1');
                }}
                style={{
                  flex: 1,
                  minHeight: '40px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                  fontSize: '0.875rem',
                  fontWeight: '600',
                  borderRadius: 'var(--radius-md)',
                  border: 'none',
                  backgroundColor: bookingType === 'SCHEDULED' ? '#ffffff' : 'transparent',
                  color: bookingType === 'SCHEDULED' ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
                  boxShadow: bookingType === 'SCHEDULED' ? 'var(--shadow-sm)' : 'none',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <span>📅</span> Schedule for Later
              </button>
            </div>

            {/* Scheduled Ride Inputs (Conditional) */}
            {bookingType === 'SCHEDULED' && (
              <div
                id="timing-panel-scheduled"
                role="tabpanel"
                aria-labelledby="timing-tab-scheduled"
                style={{
                  padding: '1rem',
                  backgroundColor: '#eff6ff',
                  borderRadius: 'var(--radius-lg)',
                  border: '1px solid #bfdbfe',
                  marginBottom: '1.5rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                  <span style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--color-brand-primary)' }}>
                    Schedule Pickup Window
                  </span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                    Subject to driver confirmation
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
                  <div>
                    <label htmlFor="home-schedule-date" style={{ display: 'block', fontSize: '0.75rem', fontWeight: '600', color: 'var(--color-text-secondary)', marginBottom: '0.25rem' }}>
                      Date
                    </label>
                    <input
                      id="home-schedule-date"
                      type="date"
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.5rem 0.75rem',
                        fontSize: '0.875rem',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--color-brand-border-strong)',
                        backgroundColor: '#ffffff',
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="home-schedule-time" style={{ display: 'block', fontSize: '0.75rem', fontWeight: '600', color: 'var(--color-text-secondary)', marginBottom: '0.25rem' }}>
                      Time
                    </label>
                    <input
                      id="home-schedule-time"
                      type="time"
                      value={scheduledTime}
                      onChange={(e) => setScheduledTime(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.5rem 0.75rem',
                        fontSize: '0.875rem',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--color-brand-border-strong)',
                        backgroundColor: '#ffffff',
                      }}
                    />
                  </div>
                </div>
                {/* Quick schedule preset buttons */}
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => handleSchedulePreset('PLUS_1')}
                    style={{
                      padding: '0.3rem 0.6rem',
                      fontSize: '0.75rem',
                      borderRadius: 'var(--radius-full)',
                      border: '1px solid #bfdbfe',
                      backgroundColor: '#ffffff',
                      color: 'var(--color-brand-primary)',
                      cursor: 'pointer',
                      fontWeight: '600',
                    }}
                  >
                    +1 Hour
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSchedulePreset('PLUS_2')}
                    style={{
                      padding: '0.3rem 0.6rem',
                      fontSize: '0.75rem',
                      borderRadius: 'var(--radius-full)',
                      border: '1px solid #bfdbfe',
                      backgroundColor: '#ffffff',
                      color: 'var(--color-brand-primary)',
                      cursor: 'pointer',
                      fontWeight: '600',
                    }}
                  >
                    +2 Hours
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSchedulePreset('TOMORROW_9AM')}
                    style={{
                      padding: '0.3rem 0.6rem',
                      fontSize: '0.75rem',
                      borderRadius: 'var(--radius-full)',
                      border: '1px solid #bfdbfe',
                      backgroundColor: '#ffffff',
                      color: 'var(--color-brand-primary)',
                      cursor: 'pointer',
                      fontWeight: '600',
                    }}
                  >
                    Tomorrow 9 AM
                  </button>
                </div>
              </div>
            )}

            {/* Route Inputs Form */}
            <form onSubmit={handleSubmitRoute}>
              {/* Visual Route Group with Connecting Line */}
              <div style={{ position: 'relative', marginBottom: '1.25rem' }}>
                {/* Visual Connector Dot-Line-Dot */}
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: '1.25rem',
                    top: '1.5rem',
                    bottom: '1.5rem',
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

                {/* Pickup Field */}
                <div style={{ marginBottom: '0.5rem', position: 'relative' }}>
                  <label htmlFor="home-pickup-input" style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.25rem' }}>
                    Pickup Location
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
                    <input
                      id="home-pickup-input"
                      type="text"
                      value={pickupAddress}
                      onChange={(e) => {
                        setPickupAddress(e.target.value);
                        setPickupCoords(null);
                        setValidationError('');
                      }}
                      placeholder="Enter pickup point or landmark"
                      style={{
                        width: '100%',
                        minHeight: '48px',
                        padding: '0.75rem 5.5rem 0.75rem 2.5rem',
                        fontSize: '0.9375rem',
                        borderRadius: 'var(--radius-lg)',
                        border: '1px solid var(--color-brand-border-strong)',
                        backgroundColor: '#ffffff',
                      }}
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
                </div>

                {/* Swap Control */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', paddingRight: '0.75rem', margin: '-0.25rem 0' }}>
                  <button
                    type="button"
                    id="btn-swap-locations"
                    aria-label="Swap pickup and destination"
                    title="Swap pickup and destination"
                    onClick={handleSwapLocations}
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

                {/* Destination Field */}
                <div>
                  <label htmlFor="home-dest-input" style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.25rem' }}>
                    Destination
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
                    <input
                      id="home-dest-input"
                      type="text"
                      value={destAddress}
                      onChange={(e) => {
                        setDestAddress(e.target.value);
                        setDestCoords(null);
                        setValidationError('');
                      }}
                      placeholder="Where are you going?"
                      style={{
                        width: '100%',
                        minHeight: '48px',
                        padding: '0.75rem 2.5rem 0.75rem 2.5rem',
                        fontSize: '0.9375rem',
                        borderRadius: 'var(--radius-lg)',
                        border: '1px solid var(--color-brand-border-strong)',
                        backgroundColor: '#ffffff',
                      }}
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
                </div>
              </div>

              {/* Geolocation feedback message */}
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

              {/* Quick Landmark Chips */}
              <div style={{ marginBottom: '1.25rem' }}>
                <span style={{ display: 'block', fontSize: '0.75rem', fontWeight: '600', color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                  Popular Destinations (One-Tap Route):
                </span>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {QUICK_LOCATIONS.map((loc) => (
                    <button
                      key={loc.name}
                      type="button"
                      onClick={() => handleSelectPreset(loc)}
                      style={{
                        padding: '0.35rem 0.65rem',
                        fontSize: '0.78rem',
                        borderRadius: 'var(--radius-full)',
                        border: '1px solid var(--color-brand-border)',
                        backgroundColor: 'var(--color-bg-subtle)',
                        color: 'var(--color-text-secondary)',
                        cursor: 'pointer',
                        fontWeight: '500',
                        transition: 'all 0.15s ease',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = 'var(--color-brand-primary)';
                        e.currentTarget.style.color = 'var(--color-brand-primary)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = 'var(--color-brand-border)';
                        e.currentTarget.style.color = 'var(--color-text-secondary)';
                      }}
                    >
                      📍 {loc.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Service Mode Selector */}
              <div style={{ marginBottom: '1.25rem' }}>
                <span style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.4rem' }}>
                  Service Area Mode
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
                  {SERVICE_MODES.map((mode) => {
                    const isSelected = serviceMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setServiceMode(mode.id)}
                        style={{
                          padding: '0.6rem 0.5rem',
                          borderRadius: 'var(--radius-lg)',
                          border: isSelected ? '2px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                          backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '0.2rem',
                          textAlign: 'center',
                        }}
                      >
                        <span style={{ fontSize: '1.2rem' }}>{mode.icon}</span>
                        <span style={{ fontSize: '0.8rem', fontWeight: '700', color: isSelected ? 'var(--color-brand-primary)' : 'var(--color-text-primary)' }}>
                          {mode.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.4rem', fontStyle: 'italic' }}>
                  {SERVICE_MODES.find((m) => m.id === serviceMode)?.guidance}
                </p>
              </div>

              {/* Vehicle Category Quick Selection */}
              <div style={{ marginBottom: '1.5rem' }}>
                <span style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.4rem' }}>
                  Choose Vehicle Type
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
                  {VEHICLES.map((v) => {
                    const isSelected = category === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setCategory(v.id)}
                        style={{
                          padding: '0.75rem 0.5rem',
                          borderRadius: 'var(--radius-lg)',
                          border: isSelected ? '2px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                          backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '0.25rem',
                          textAlign: 'center',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <span style={{ fontSize: '1.5rem', lineHeight: 1 }}>{v.icon}</span>
                        <span style={{ fontSize: '0.875rem', fontWeight: '700', color: isSelected ? 'var(--color-brand-primary)' : 'var(--color-text-primary)' }}>
                          {v.name}
                        </span>
                        <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                          {v.capacity}
                        </span>
                        <span style={{ fontSize: '0.68rem', fontWeight: '600', color: isSelected ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)' }}>
                          {v.base.split('+')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Inline Validation Alert */}
              {validationError && (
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
                    marginBottom: '1rem',
                  }}
                >
                  ⚠️ {validationError}
                </div>
              )}

              {/* Primary Action Button */}
              <button
                type="submit"
                id="btn-home-find-rides"
                className="btn-primary"
                style={{
                  width: '100%',
                  minHeight: '48px',
                  fontSize: '1rem',
                  fontWeight: '700',
                }}
              >
                <span>{bookingType === 'SCHEDULED' ? 'Schedule Journey' : 'Find a Ride'}</span>
                <span>→</span>
              </button>
            </form>
          </div>

          {/* ── Right Column: Brand Value Proposition & Trust Anchors ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            <div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.35rem 0.85rem',
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  color: 'var(--color-brand-primary)',
                  fontSize: '0.78rem',
                  fontWeight: '700',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  marginBottom: '1rem',
                }}
              >
                <span>🚀</span>
                <span>Smart Integrated Mobility</span>
              </div>
              <h2
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: 'clamp(2rem, 4vw, 2.75rem)',
                  fontWeight: '800',
                  color: 'var(--color-text-primary)',
                  lineHeight: '1.15',
                  letterSpacing: '-0.03em',
                  marginBottom: '1rem',
                }}
              >
                Don't Wait for a Ride.{' '}
                <span className="text-gradient">Count on One.</span>
              </h2>
              <p
                style={{
                  fontSize: '1.05rem',
                  color: 'var(--color-text-secondary)',
                  lineHeight: '1.7',
                  maxWidth: '520px',
                }}
              >
                MOVEX delivers high-reliability mobility across metropolitan hubs, taluk centers, and rural clusters.
                Experience transparent base fares, atomic driver matching, and seamless journey progression.
              </p>
            </div>

            {/* Core Trust Pillars */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                className="card-surface"
                style={{
                  padding: '1.25rem',
                  display: 'flex',
                  gap: '1rem',
                  alignItems: 'flex-start',
                }}
              >
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: '#eff6ff',
                    color: 'var(--color-brand-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.25rem',
                    flexShrink: 0,
                  }}
                  aria-hidden="true"
                >
                  ⚡
                </div>
                <div>
                  <h3 style={{ fontSize: '1rem', fontWeight: '700', marginBottom: '0.25rem', color: 'var(--color-text-primary)' }}>
                    Deterministic Driver Matching
                  </h3>
                  <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: '1.5' }}>
                    Atomic proximity matching pairs you with available verified drivers, eliminating ghost bookings and unexpected cancellations.
                  </p>
                </div>
              </div>

              <div
                className="card-surface"
                style={{
                  padding: '1.25rem',
                  display: 'flex',
                  gap: '1rem',
                  alignItems: 'flex-start',
                }}
              >
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--color-success-bg)',
                    color: 'var(--color-success)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.25rem',
                    flexShrink: 0,
                  }}
                  aria-hidden="true"
                >
                  ₹
                </div>
                <div>
                  <h3 style={{ fontSize: '1rem', fontWeight: '700', marginBottom: '0.25rem', color: 'var(--color-text-primary)' }}>
                    Transparent Distance Fares
                  </h3>
                  <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: '1.5' }}>
                    Fixed base rates and predictable per-kilometer tariffs. Zero arbitrary price surging during peak commuting hours.
                  </p>
                </div>
              </div>

              <div
                className="card-surface"
                style={{
                  padding: '1.25rem',
                  display: 'flex',
                  gap: '1rem',
                  alignItems: 'flex-start',
                }}
              >
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: '#fffbeb',
                    color: 'var(--color-warning)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.25rem',
                    flexShrink: 0,
                  }}
                  aria-hidden="true"
                >
                  🌾
                </div>
                <div>
                  <h3 style={{ fontSize: '1rem', fontWeight: '700', marginBottom: '0.25rem', color: 'var(--color-text-primary)' }}>
                    Rural & Landmark Connectivity
                  </h3>
                  <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: '1.5' }}>
                    Landmark-based routes connect village clusters, local schools, and panchayat offices without requiring precise house numbers.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Mobility Options Showcase (Actual Supported Fleets) ── */}
      <section
        id="mobility-options"
        style={{
          backgroundColor: '#ffffff',
          borderTop: '1px solid var(--color-brand-border)',
          borderBottom: '1px solid var(--color-brand-border)',
          padding: '4rem 1.5rem',
        }}
      >
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(1.75rem, 3.5vw, 2.25rem)',
                fontWeight: '700',
                letterSpacing: '-0.02em',
                marginBottom: '0.5rem',
              }}
            >
              Supported Mobility Fleets
            </h2>
            <p style={{ color: 'var(--color-text-muted)', maxWidth: '540px', margin: '0 auto' }}>
              Choose the right vehicle for your schedule, budget, and passenger requirements.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: '1.5rem',
            }}
          >
            {VEHICLES.map((v) => (
              <div
                key={v.id}
                className="card-surface"
                style={{
                  padding: '2rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  position: 'relative',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '2.5rem', lineHeight: 1 }} aria-hidden="true">
                    {v.icon}
                  </span>
                  <span
                    style={{
                      padding: '0.25rem 0.65rem',
                      borderRadius: 'var(--radius-full)',
                      backgroundColor: 'var(--color-bg-subtle)',
                      color: 'var(--color-text-secondary)',
                      fontSize: '0.75rem',
                      fontWeight: '600',
                    }}
                  >
                    {v.capacity}
                  </span>
                </div>
                <div>
                  <h3 style={{ fontSize: '1.25rem', fontWeight: '700', marginBottom: '0.25rem' }}>
                    MOVEX {v.name}
                  </h3>
                  <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: '1.5' }}>
                    {v.tagline}
                  </p>
                </div>
                <div
                  style={{
                    paddingTop: '0.75rem',
                    borderTop: '1px solid var(--color-brand-border)',
                    marginTop: 'auto',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--color-brand-primary)' }}>
                    {v.base}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCategory(v.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    style={{
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: 'var(--color-brand-primary)',
                      fontSize: '0.85rem',
                      fontWeight: '600',
                      cursor: 'pointer',
                    }}
                  >
                    Select ↑
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Rural & Inclusive Mobility Section ────────────────── */}
      <section
        id="rural-connectivity"
        style={{
          maxWidth: '1200px',
          margin: '4rem auto',
          padding: '0 1.5rem',
        }}
      >
        <div
          className="card-surface"
          style={{
            padding: 'clamp(2rem, 5vw, 3.5rem)',
            borderRadius: 'var(--radius-2xl)',
            border: '1px solid var(--color-brand-border)',
            background: 'linear-gradient(135deg, #ffffff 0%, #f0fdf4 100%)',
          }}
        >
          <div style={{ maxWidth: '780px' }}>
            <span
              style={{
                display: 'inline-block',
                padding: '0.3rem 0.75rem',
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'var(--color-success-bg)',
                color: 'var(--color-success)',
                fontSize: '0.78rem',
                fontWeight: '700',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                marginBottom: '1rem',
              }}
            >
              Inclusive Transit Mission
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(1.75rem, 3.5vw, 2.5rem)',
                fontWeight: '800',
                color: 'var(--color-text-primary)',
                letterSpacing: '-0.02em',
                marginBottom: '1rem',
              }}
            >
              Extending Safe Mobility Beyond Metropolitan Borders
            </h2>
            <p
              style={{
                fontSize: '1rem',
                color: 'var(--color-text-secondary)',
                lineHeight: '1.7',
                marginBottom: '1.5rem',
              }}
            >
              In small towns and rural areas, traditional GPS street addresses often fail. MOVEX's landmark-based
              dispatch engine allows passengers to request pickup at known community landmarks — such as gram panchayat
              offices, post offices, and village bus stops — bridging the connectivity divide.
            </p>

            <div
              style={{
                padding: '1rem 1.25rem',
                backgroundColor: 'rgba(255, 255, 255, 0.85)',
                border: '1px solid var(--color-brand-border)',
                borderRadius: 'var(--radius-lg)',
                marginBottom: '1.75rem',
              }}
            >
              <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: '1.6' }}>
                <strong style={{ color: 'var(--color-text-primary)' }}>Important Fleet Notice:</strong> Rural and small-town ride fulfillment is subject to local driver partner availability in your region. MOVEX does not promise or guarantee immediate driver availability in areas with limited vehicle presence.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
              <Link to="/book-ride" className="btn-primary">
                Book a Journey Now
              </Link>
              <Link to="/register" className="btn-ghost">
                Join as a Passenger
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ── Subordinate Developer & System Status Section ──────── */}
      <section
        id="system-status"
        style={{
          maxWidth: '1200px',
          margin: '0 auto',
          padding: '1rem 1.5rem 0',
        }}
      >
        <div
          style={{
            padding: '1rem 1.5rem',
            backgroundColor: '#ffffff',
            border: '1px solid var(--color-brand-border)',
            borderRadius: 'var(--radius-lg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <span style={{ fontSize: '0.72rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--color-text-faint)' }}>
              Core Infrastructure Status
            </span>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
              Real-time API gateway health and socket coordinator presence
            </p>
          </div>
          <ApiStatusBadge />
        </div>
      </section>
    </div>
  );
}

export default HomePage;

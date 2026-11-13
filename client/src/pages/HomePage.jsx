/**
 * MOVEX — Premium Mobility Homepage (Corrected for Demo-Safety & Scope)
 *
 * Scope & Safety Baseline:
 * - Initial market: Indore, Madhya Pradesh
 * - Stage 1 services: Cab and Auto only
 * - Bike, E-Rickshaw and Mini Truck marked clearly as "Coming Soon" (Future Roadmap)
 * - DEC-001 Option A: Pure trade-credit accounting ledger; no prepaid deposits
 * - Controlled demonstration mode strictly enforced (`config.demoMode = true`)
 * - All fares described as simulated/demo estimates
 * - Zero claims of guaranteed availability, commercial insurance, or live payment processing
 * - Driver registration clearly marked as restricted test/demo preview
 * - Verified contact details: Alok Singh (aloksingh10082005@gmail.com) • Indore, MP
 */

import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import ApiStatusBadge from '../components/ApiStatusBadge.jsx';

// Quick landmark presets (Indore Stage 1 hub)
const QUICK_LOCATIONS = [
  { name: 'Indore Railway Station', fullAddress: 'Indore Junction Railway Station, Chhoti Gwaltoli, Indore, MP', lat: 22.7196, lon: 75.8648 },
  { name: 'Rajwada Palace', fullAddress: 'Rajwada, MG Road, Indore, MP', lat: 22.7186, lon: 75.8577 },
  { name: 'Vijay Nagar Square', fullAddress: 'Vijay Nagar Square, AB Road, Indore, MP', lat: 22.7533, lon: 75.8937 },
  { name: 'Bhanwarkuan Square', fullAddress: 'Bhanwarkuan Square, University Road, Indore, MP', lat: 22.6926, lon: 75.8676 },
  { name: 'Palasia Square', fullAddress: 'Old Palasia, Greater Kailash Road, Indore, MP', lat: 22.7244, lon: 75.8839 },
  { name: 'Chappan Dukan', fullAddress: '56 Dukan, New Palasia, Indore, MP', lat: 22.7240, lon: 75.8770 },
];

// Stage 1 Active Demonstration Fleet
const STAGE_1_VEHICLES = [
  {
    id: 'AUTO',
    name: 'Auto Rickshaw',
    icon: '🛺',
    capacity: '3 Seats',
    tagline: 'Reliable everyday commute',
    base: '₹40 base (first 2 km) + ₹18/km',
    badge: 'Stage 1 Active',
    isStage1: true,
    desc: 'The classic Indian auto-rickshaw commute. Active Stage 1 demonstration service for Indore.',
  },
  {
    id: 'CAB',
    name: 'Car / Cab',
    icon: '🚗',
    capacity: '4 Seats',
    tagline: 'Comfort AC ride',
    base: '₹75 base (first 2.5 km) + ₹25/km',
    badge: 'Stage 1 Active',
    isStage1: true,
    desc: 'Air-conditioned sedans and hatchbacks for daily city transit. Active Stage 1 demonstration service.',
  },
];

// Future Expansion / Roadmap (Not Approved for Stage 1 Operations)
const FUTURE_VEHICLES = [
  {
    id: 'BIKE',
    name: 'Bike Taxi',
    icon: '🛵',
    capacity: '1 Seat',
    tagline: 'Future solo commute',
    base: '₹25 base (first 1.5 km) + ₹12/km (Indicative)',
    badge: 'Coming Soon',
    isStage1: false,
    desc: 'Planned solo transit for congested corridors. Subject to separate regulatory review; not active in Stage 1.',
  },
  {
    id: 'E_RICKSHAW',
    name: 'E-Rickshaw',
    icon: '🛺⚡',
    capacity: '4 Seats',
    tagline: 'Future eco transit',
    base: '₹15 base (first 1.5 km) + ₹5/km (Indicative)',
    badge: 'Coming Soon',
    isStage1: false,
    desc: 'Battery-powered zero-emission mobility for last-mile routes. Future expansion tier; not active in Stage 1.',
  },
  {
    id: 'MINI_TRUCK',
    name: 'Mini Truck',
    icon: '🚚',
    capacity: 'Cargo & Relocation',
    tagline: 'Future logistics',
    base: '₹450 base (first 5 km) + ₹35/km (Indicative)',
    badge: 'Coming Soon',
    isStage1: false,
    desc: 'Intra-city parcel carriage and room-shifting logistics. Long-term roadmap service; not active in Stage 1.',
  },
];

const ALL_VEHICLES = [...STAGE_1_VEHICLES, ...FUTURE_VEHICLES];

const SERVICE_MODES = [
  {
    id: 'CITY',
    name: 'City',
    icon: '🏙️',
    label: 'Urban Hub',
    guidance: 'Street addresses, railway stations, commercial areas, and landmarks in Indore.',
  },
  {
    id: 'SMALL_TOWN',
    name: 'Small Town',
    icon: '🏘️',
    label: 'Towns',
    guidance: 'Tehsil centers, local markets, bus depots, and connecting roads.',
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

  // Options (Default to Stage 1 AUTO)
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
  const [scopeNotice, setScopeNotice] = useState('');

  // Handle URL hash navigation on mount or hash change
  useEffect(() => {
    if (window.location.hash) {
      const id = window.location.hash.replace('#', '');
      const el = document.getElementById(id);
      if (el) {
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth' }), 100);
      }
    }
  }, []);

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
      (pos) => {
        const lat = parseFloat(pos.coords.latitude.toFixed(6));
        const lon = parseFloat(pos.coords.longitude.toFixed(6));
        setPickupCoords({ lat, lon });

        // Reverse lookup or clear fallback label
        let detected = `GPS Location (${lat}, ${lon})`;
        const nearest = QUICK_LOCATIONS.find((loc) => {
          const d = Math.hypot(loc.lat - lat, loc.lon - lon);
          return d < 0.015;
        });
        if (nearest) {
          detected = `Near ${nearest.name} (${lat}, ${lon})`;
        }

        setPickupAddress(detected);
        setGeoLoading(false);
        setGeoMessage({ text: 'Pickup point set to your current GPS coordinates.', type: 'success' });
      },
      (err) => {
        setGeoLoading(false);
        let msg = 'Could not retrieve your location. Please enter your pickup address manually.';
        if (err.code === 1) msg = 'Location permission was denied. Please enter pickup manually.';
        else if (err.code === 2) msg = 'Position unavailable. Please type your pickup location.';
        else if (err.code === 3) msg = 'Location request timed out. Please enter pickup manually.';
        setGeoMessage({ text: msg, type: 'error' });
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  }

  // ── Swap Origin and Destination ─────────────────────────────────
  function handleSwapLocations() {
    const tempAddress = pickupAddress;
    const tempCoords = pickupCoords;
    setPickupAddress(destAddress);
    setPickupCoords(destCoords);
    setDestAddress(tempAddress);
    setDestCoords(tempCoords);
  }

  // ── Quick Landmark Preset Handler ──────────────────────────────
  function handleSelectPreset(preset) {
    if (!pickupAddress) {
      setPickupAddress(preset.fullAddress);
      setPickupCoords({ lat: preset.lat, lon: preset.lon });
    } else {
      setDestAddress(preset.fullAddress);
      setDestCoords({ lat: preset.lat, lon: preset.lon });
    }
    setValidationError('');
  }

  // ── Handle Vehicle Category Selection ──────────────────────────
  function handleSelectVehicle(vehId) {
    const veh = ALL_VEHICLES.find((v) => v.id === vehId);
    if (veh && !veh.isStage1) {
      setScopeNotice(
        `${veh.name} is a future roadmap service and is not active for Stage 1 operations. Defaulted to Stage 1 ${category === 'CAB' ? 'Cab' : 'Auto'}.`
      );
      return;
    }
    setCategory(vehId);
    setScopeNotice('');
  }

  // ── Continue to Booking (Demo Forwarding) ───────────────────────
  function handleSubmitRide(e) {
    e.preventDefault();
    setValidationError('');

    if (!pickupAddress.trim()) {
      setValidationError('Please specify your pickup location.');
      return;
    }
    if (!destAddress.trim()) {
      setValidationError('Please specify your destination.');
      return;
    }
    if (pickupAddress.trim().toLowerCase() === destAddress.trim().toLowerCase()) {
      setValidationError('Pickup and destination points cannot be identical.');
      return;
    }

    if (bookingType === 'SCHEDULED') {
      if (!scheduledDate || !scheduledTime) {
        setValidationError('Please select both a date and time for your scheduled ride.');
        return;
      }
      const schedDt = new Date(`${scheduledDate}T${scheduledTime}`);
      if (isNaN(schedDt.getTime()) || schedDt <= new Date()) {
        setValidationError('Scheduled pickup time must be in the future.');
        return;
      }
    }

    const bookingState = {
      pickup: {
        address: pickupAddress.trim(),
        ...(pickupCoords ? { coordinates: [pickupCoords.lon, pickupCoords.lat] } : {}),
      },
      destination: {
        address: destAddress.trim(),
        ...(destCoords ? { coordinates: [destCoords.lon, destCoords.lat] } : {}),
      },
      vehicleCategory: category,
      serviceMode,
      bookingType,
      ...(bookingType === 'SCHEDULED' && scheduledDate && scheduledTime
        ? { scheduledPickupTime: new Date(`${scheduledDate}T${scheduledTime}`).toISOString() }
        : {}),
    };

    if (!isAuthenticated) {
      navigate('/login', {
        state: {
          returnTo: '/book-ride',
          bookingState,
          message: 'Please sign in to inspect the prototype ride booking interface.',
        },
      });
      return;
    }

    navigate('/book-ride', { state: bookingState });
  }

  const selectedVehicleObj = STAGE_1_VEHICLES.find((v) => v.id === category) || STAGE_1_VEHICLES[0];

  return (
    <div style={{ width: '100%', overflowX: 'clip' }}>
      {/* ── 1. HERO SECTION (Deep Navy & Vibrant Lime/Teal Accent) ── */}
      <section
        id="hero"
        className="hero-dark-surface"
        style={{
          padding: 'clamp(3rem, 7vw, 5.5rem) 1.5rem clamp(3.5rem, 8vw, 6rem)',
        }}
      >
        <div
          style={{
            maxWidth: '1200px',
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 'clamp(2.5rem, 5vw, 4rem)',
            alignItems: 'center',
          }}
        >
          {/* Hero Left Column: Brand Statement & Demo Disclosures */}
          <div style={{ maxWidth: '580px' }}>
            {/* Environment Badge */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.35rem 0.85rem',
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'rgba(16, 185, 129, 0.15)',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  color: '#34d399',
                  fontSize: '0.8rem',
                  fontWeight: '700',
                  letterSpacing: '0.04em',
                }}
              >
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#34d399', boxShadow: '0 0 10px #34d399' }} />
                Stage 1 Market: Indore, MP (Cab & Auto Only)
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '0.35rem 0.75rem',
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'rgba(245, 158, 11, 0.15)',
                  border: '1px solid rgba(245, 158, 11, 0.3)',
                  color: '#fbbf24',
                  fontSize: '0.78rem',
                  fontWeight: '700',
                  letterSpacing: '0.03em',
                }}
              >
                Controlled Demo Mode
              </span>
            </div>

            {/* Powerful Headline */}
            <h1
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(2.5rem, 5.5vw, 3.85rem)',
                fontWeight: '900',
                lineHeight: '1.12',
                letterSpacing: '-0.03em',
                color: '#ffffff',
                marginBottom: '1.25rem',
              }}
            >
              Move Smarter.<br />
              <span className="text-gradient-lime">Move with MOVEX.</span>
            </h1>

            {/* Supporting Copy */}
            <p
              style={{
                fontSize: 'clamp(1rem, 2vw, 1.15rem)',
                color: '#cbd5e1',
                lineHeight: '1.7',
                marginBottom: '1.75rem',
              }}
            >
              A smart mobility platform prototype designed for everyday Indian urban commutes.
              Demonstrating transparent simulated fare calculations, automated dispatch routing, and landmark-based navigation for Indore, Madhya Pradesh.
            </p>

            {/* Controlled Demo Notice Box */}
            <div
              style={{
                padding: '0.85rem 1.15rem',
                backgroundColor: 'rgba(15, 23, 42, 0.75)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                borderRadius: 'var(--radius-md)',
                marginBottom: '2rem',
                fontSize: '0.825rem',
                color: '#fef3c7',
                lineHeight: '1.55',
              }}
            >
              <strong style={{ color: '#fbbf24' }}>Demonstration Notice:</strong> MOVEX is currently in controlled demonstration mode (<code style={{ color: '#34d399' }}>DEMO_MODE=true</code>). Public passenger booking and commercial operations are disabled. Fares shown are simulated estimates.
            </div>

            {/* CTAs */}
            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '2.5rem' }}>
              <a
                href="#booking-planner"
                className="btn-accent-lime"
                style={{ padding: '0.85rem 2rem', fontSize: '1rem' }}
              >
                Simulate Ride Route →
              </a>
              <a
                href="#services"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  minHeight: '44px',
                  padding: '0.85rem 1.5rem',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  color: '#ffffff',
                  border: '1px solid rgba(255, 255, 255, 0.18)',
                  textDecoration: 'none',
                  fontSize: '0.95rem',
                  fontWeight: '600',
                  transition: 'background-color 0.15s ease',
                }}
              >
                View Stage 1 Services ↓
              </a>
            </div>

            {/* Value Highlights Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '1rem',
                paddingTop: '1.75rem',
                borderTop: '1px solid rgba(255, 255, 255, 0.12)',
              }}
            >
              <div>
                <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#34d399', fontFamily: 'var(--font-heading)' }}>
                  Stage 1 Scope
                </div>
                <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                  Cab & Auto Only
                </div>
              </div>
              <div>
                <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#34d399', fontFamily: 'var(--font-heading)' }}>
                  Simulated Rates
                </div>
                <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                  Transparent Demo Estimates
                </div>
              </div>
              <div>
                <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#34d399', fontFamily: 'var(--font-heading)' }}>
                  Indore Hub
                </div>
                <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                  Initial Urban Market
                </div>
              </div>
            </div>
          </div>

          {/* Hero Right Column: Interactive Quick Ride Planner Card */}
          <div id="booking-planner">
            <div
              className="card-navy-glass"
              style={{
                padding: 'clamp(1.5rem, 3.5vw, 2.25rem)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
                <div>
                  <h3
                    style={{
                      fontFamily: 'var(--font-heading)',
                      fontSize: '1.3rem',
                      fontWeight: '800',
                      color: '#ffffff',
                    }}
                  >
                    Quick Ride Planner
                  </h3>
                  <p style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                    Calculate simulated route distance and demo fare estimates
                  </p>
                </div>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: '700',
                    color: '#fbbf24',
                    backgroundColor: 'rgba(245, 158, 11, 0.15)',
                    padding: '0.25rem 0.65rem',
                    borderRadius: 'var(--radius-full)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                  }}
                >
                  Demo Planner
                </span>
              </div>

              {/* User Greeting (if signed in) */}
              {isAuthenticated && user && (
                <div
                  style={{
                    padding: '0.5rem 0.85rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'rgba(16, 185, 129, 0.15)',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    fontSize: '0.825rem',
                    color: '#34d399',
                    marginBottom: '1rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                  }}
                >
                  <span>👋</span>
                  <span>
                    Signed in: <strong>{user.name}</strong> ({user.role === 'driver' ? 'Driver Partner' : 'Passenger'})
                  </span>
                </div>
              )}

              {/* Service Mode Selector */}
              <div style={{ marginBottom: '1.15rem' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase', color: '#94a3b8', letterSpacing: '0.04em', display: 'block', marginBottom: '0.4rem' }}>
                  Operating Territory
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
                  {SERVICE_MODES.map((sm) => {
                    const active = serviceMode === sm.id;
                    return (
                      <button
                        key={sm.id}
                        type="button"
                        onClick={() => setServiceMode(sm.id)}
                        style={{
                          padding: '0.45rem 0.5rem',
                          borderRadius: 'var(--radius-md)',
                          border: active ? '1.5px solid #10b981' : '1px solid rgba(255, 255, 255, 0.12)',
                          backgroundColor: active ? 'rgba(16, 185, 129, 0.18)' : 'rgba(255, 255, 255, 0.04)',
                          color: active ? '#ffffff' : '#94a3b8',
                          fontSize: '0.8rem',
                          fontWeight: active ? '700' : '500',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '0.15rem',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <span style={{ fontSize: '1rem' }}>{sm.icon}</span>
                        <span>{sm.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Ride Timing Toggle (Immediate vs Scheduled) */}
              <div style={{ marginBottom: '1rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={() => setBookingType('IMMEDIATE')}
                    style={{
                      padding: '0.45rem 0.5rem',
                      borderRadius: 'var(--radius-md)',
                      border: bookingType === 'IMMEDIATE' ? '1.5px solid #10b981' : '1px solid rgba(255, 255, 255, 0.12)',
                      backgroundColor: bookingType === 'IMMEDIATE' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255, 255, 255, 0.04)',
                      color: bookingType === 'IMMEDIATE' ? '#ffffff' : '#94a3b8',
                      fontSize: '0.8rem',
                      fontWeight: bookingType === 'IMMEDIATE' ? '700' : '500',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    ⚡ Leave Now (Demo)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookingType('SCHEDULED')}
                    style={{
                      padding: '0.45rem 0.5rem',
                      borderRadius: 'var(--radius-md)',
                      border: bookingType === 'SCHEDULED' ? '1.5px solid #10b981' : '1px solid rgba(255, 255, 255, 0.12)',
                      backgroundColor: bookingType === 'SCHEDULED' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255, 255, 255, 0.04)',
                      color: bookingType === 'SCHEDULED' ? '#ffffff' : '#94a3b8',
                      fontSize: '0.8rem',
                      fontWeight: bookingType === 'SCHEDULED' ? '700' : '500',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    📅 Schedule Later (Demo)
                  </button>
                </div>

                {bookingType === 'SCHEDULED' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginTop: '0.5rem' }}>
                    <input
                      type="date"
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      aria-label="Scheduled Pickup Date"
                      style={{
                        width: '100%',
                        padding: '0.5rem 0.75rem',
                        borderRadius: 'var(--radius-md)',
                        backgroundColor: 'rgba(7, 13, 30, 0.75)',
                        border: '1px solid rgba(255, 255, 255, 0.18)',
                        color: '#ffffff',
                        fontSize: '0.8rem',
                        outline: 'none',
                      }}
                    />
                    <input
                      type="time"
                      value={scheduledTime}
                      onChange={(e) => setScheduledTime(e.target.value)}
                      aria-label="Scheduled Pickup Time"
                      style={{
                        width: '100%',
                        padding: '0.5rem 0.75rem',
                        borderRadius: 'var(--radius-md)',
                        backgroundColor: 'rgba(7, 13, 30, 0.75)',
                        border: '1px solid rgba(255, 255, 255, 0.18)',
                        color: '#ffffff',
                        fontSize: '0.8rem',
                        outline: 'none',
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Origin & Destination Inputs */}
              <form onSubmit={handleSubmitRide} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {/* Pickup Input */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                    <label htmlFor="pickup-input" style={{ fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase', color: '#94a3b8', letterSpacing: '0.04em' }}>
                      📍 Pickup Point (Indore)
                    </label>
                    <button
                      type="button"
                      onClick={handleUseCurrentLocation}
                      disabled={geoLoading}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#34d399',
                        fontSize: '0.75rem',
                        fontWeight: '700',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        padding: '0.15rem 0.35rem',
                      }}
                    >
                      {geoLoading ? 'Locating…' : '🎯 Current GPS'}
                    </button>
                  </div>
                  <input
                    id="pickup-input"
                    name="pickupAddress"
                    type="text"
                    value={pickupAddress}
                    onChange={(e) => {
                      setPickupAddress(e.target.value);
                      setPickupCoords(null);
                      setValidationError('');
                    }}
                    placeholder="Enter pickup landmark or address in Indore…"
                    aria-label="Pickup Point in Indore"
                    autoComplete="off"
                    style={{
                      width: '100%',
                      padding: '0.75rem 1rem',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: 'rgba(7, 13, 30, 0.75)',
                      border: '1px solid rgba(255, 255, 255, 0.18)',
                      color: '#ffffff',
                      fontSize: '0.9rem',
                      outline: 'none',
                    }}
                  />
                </div>

                {/* Swap Row Button */}
                <div style={{ display: 'flex', justifyContent: 'center', margin: '-0.35rem 0' }}>
                  <button
                    type="button"
                    onClick={handleSwapLocations}
                    title="Swap pickup and destination"
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      backgroundColor: 'rgba(19, 29, 59, 0.9)',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                      color: '#34d399',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      fontSize: '0.85rem',
                      transition: 'transform 0.15s ease',
                    }}
                  >
                    ⇅
                  </button>
                </div>

                {/* Destination Input */}
                <div>
                  <label htmlFor="dest-input" style={{ fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase', color: '#94a3b8', letterSpacing: '0.04em', display: 'block', marginBottom: '0.35rem' }}>
                    🏁 Destination (Indore)
                  </label>
                  <input
                    id="dest-input"
                    name="destAddress"
                    type="text"
                    value={destAddress}
                    onChange={(e) => {
                      setDestAddress(e.target.value);
                      setDestCoords(null);
                      setValidationError('');
                    }}
                    placeholder="Where to in Indore?"
                    aria-label="Destination Point in Indore"
                    autoComplete="off"
                    style={{
                      width: '100%',
                      padding: '0.75rem 1rem',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: 'rgba(7, 13, 30, 0.75)',
                      border: '1px solid rgba(255, 255, 255, 0.18)',
                      color: '#ffffff',
                      fontSize: '0.9rem',
                      outline: 'none',
                    }}
                  />
                </div>

                {/* Quick Landmark Chips */}
                <div>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'block', marginBottom: '0.35rem' }}>
                    Popular Indore Landmarks:
                  </span>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {QUICK_LOCATIONS.slice(0, 4).map((loc) => (
                      <button
                        key={loc.name}
                        type="button"
                        onClick={() => handleSelectPreset(loc)}
                        style={{
                          padding: '0.2rem 0.55rem',
                          borderRadius: 'var(--radius-full)',
                          backgroundColor: 'rgba(255, 255, 255, 0.08)',
                          border: '1px solid rgba(255, 255, 255, 0.12)',
                          color: '#cbd5e1',
                          fontSize: '0.72rem',
                          cursor: 'pointer',
                        }}
                      >
                        {loc.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Vehicle Category Selector: Stage 1 Auto and Cab Active, Others Flagged */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase', color: '#94a3b8', letterSpacing: '0.04em' }}>
                      Stage 1 Vehicles
                    </span>
                    <span style={{ fontSize: '0.7rem', color: '#34d399', fontWeight: '600' }}>
                      Cab & Auto Active Only
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '0.35rem' }}>
                    {ALL_VEHICLES.map((v) => {
                      const selected = category === v.id;
                      const isComingSoon = !v.isStage1;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => handleSelectVehicle(v.id)}
                          style={{
                            padding: '0.5rem 0.25rem',
                            borderRadius: 'var(--radius-md)',
                            border: selected
                              ? '1.5px solid #34d399'
                              : isComingSoon
                              ? '1px dashed rgba(255, 255, 255, 0.15)'
                              : '1px solid rgba(255, 255, 255, 0.1)',
                            backgroundColor: selected
                              ? 'rgba(16, 185, 129, 0.22)'
                              : isComingSoon
                              ? 'rgba(255, 255, 255, 0.02)'
                              : 'rgba(255, 255, 255, 0.04)',
                            color: selected ? '#ffffff' : isComingSoon ? '#64748b' : '#94a3b8',
                            fontSize: '0.72rem',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '0.15rem',
                            opacity: isComingSoon ? 0.65 : 1,
                          }}
                        >
                          <span style={{ fontSize: '1.25rem' }}>{v.icon}</span>
                          <span style={{ fontWeight: selected ? '700' : '500' }}>{v.name.split(' ')[0]}</span>
                          {isComingSoon && (
                            <span style={{ fontSize: '0.55rem', color: '#f59e0b', textTransform: 'uppercase', fontWeight: '700' }}>
                              Soon
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {/* Selected Rate Preview */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.4rem', fontSize: '0.75rem', color: '#94a3b8' }}>
                    <span>Simulated Rate: <strong style={{ color: '#34d399' }}>{selectedVehicleObj.base}</strong></span>
                    <span>Cap: {selectedVehicleObj.capacity}</span>
                  </div>
                </div>

                {/* Scope Notice message */}
                {scopeNotice && (
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: '#fbbf24',
                      padding: '0.35rem 0.5rem',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'rgba(245, 158, 11, 0.15)',
                      border: '1px solid rgba(245, 158, 11, 0.25)',
                    }}
                  >
                    ℹ️ {scopeNotice}
                  </div>
                )}

                {/* Geolocation feedback message */}
                {geoMessage.text && (
                  <div
                    style={{
                      fontSize: '0.78rem',
                      color: geoMessage.type === 'error' ? '#f87171' : '#34d399',
                      padding: '0.35rem 0.5rem',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: geoMessage.type === 'error' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                    }}
                  >
                    {geoMessage.text}
                  </div>
                )}

                {/* Validation error */}
                {validationError && (
                  <div
                    style={{
                      fontSize: '0.8rem',
                      color: '#f87171',
                      padding: '0.45rem 0.65rem',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'rgba(239, 68, 68, 0.2)',
                      fontWeight: '600',
                    }}
                  >
                    ⚠️ {validationError}
                  </div>
                )}

                {/* Submit Action */}
                <button
                  type="submit"
                  className="btn-accent-lime"
                  style={{ width: '100%', marginTop: '0.5rem' }}
                >
                  Forward Route to Demo Booking →
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* ── 2. SERVICES SECTION (#services) ─────────────────────── */}
      <section
        id="services"
        style={{
          padding: 'clamp(4rem, 8vw, 6rem) 1.5rem',
          backgroundColor: '#ffffff',
          borderBottom: '1px solid var(--color-brand-border)',
        }}
      >
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <div style={{ textAlign: 'center', maxWidth: '720px', margin: '0 auto 3rem' }}>
            <span className="pill-badge-teal" style={{ marginBottom: '0.75rem' }}>
              STAGE 1 ACTIVE SCOPE
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(2rem, 4vw, 2.75rem)',
                fontWeight: '900',
                color: 'var(--color-brand-dark)',
                letterSpacing: '-0.02em',
                marginBottom: '1rem',
              }}
            >
              Stage 1 Mobility Services (Indore, MP)
            </h2>
            <p style={{ fontSize: '1.05rem', color: 'var(--color-text-secondary)', lineHeight: '1.7' }}>
              Cab and Auto aggregation are the only active Stage 1 demonstration services.
              All displayed pricing represents simulated demonstration estimates.
            </p>
          </div>

          {/* Stage 1 Active Services Grid (Cab & Auto Only) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '2rem',
              marginBottom: '3.5rem',
            }}
          >
            {STAGE_1_VEHICLES.map((v) => (
              <div
                key={v.id}
                className="card-interactive"
                style={{
                  padding: '2.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  borderTop: '4px solid #0d9488',
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                    <span style={{ fontSize: '3rem' }}>{v.icon}</span>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: '700',
                        textTransform: 'uppercase',
                        padding: '0.25rem 0.75rem',
                        borderRadius: 'var(--radius-full)',
                        backgroundColor: '#f0fdf4',
                        color: '#059669',
                        border: '1px solid #bbf7d0',
                      }}
                    >
                      {v.badge}
                    </span>
                  </div>
                  <h3
                    style={{
                      fontFamily: 'var(--font-heading)',
                      fontSize: '1.4rem',
                      fontWeight: '800',
                      color: 'var(--color-brand-dark)',
                      marginBottom: '0.35rem',
                    }}
                  >
                    MOVEX {v.name}
                  </h3>
                  <div style={{ fontSize: '0.9rem', fontWeight: '700', color: 'var(--color-brand-primary)', marginBottom: '0.75rem' }}>
                    {v.capacity} • {v.tagline}
                  </div>
                  <p style={{ fontSize: '0.95rem', color: 'var(--color-text-secondary)', lineHeight: '1.65', marginBottom: '1.5rem' }}>
                    {v.desc}
                  </p>
                </div>

                <div>
                  <div
                    style={{
                      padding: '0.85rem 1rem',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: 'var(--color-bg-subtle)',
                      border: '1px solid var(--color-brand-border)',
                      marginBottom: '1.25rem',
                      fontSize: '0.85rem',
                      color: 'var(--color-brand-dark)',
                    }}
                  >
                    <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', display: 'block', fontWeight: '700' }}>
                      Demonstration Rate Formula
                    </span>
                    <strong>{v.base}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCategory(v.id);
                      const el = document.getElementById('booking-planner');
                      if (el) el.scrollIntoView({ behavior: 'smooth' });
                    }}
                    style={{
                      width: '100%',
                      padding: '0.75rem 1rem',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: category === v.id ? 'var(--color-brand-primary)' : '#ffffff',
                      color: category === v.id ? '#ffffff' : 'var(--color-brand-primary)',
                      border: '1.5px solid var(--color-brand-primary)',
                      fontSize: '0.9rem',
                      fontWeight: '700',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {category === v.id ? '✓ Selected for Demo' : `Select ${v.name} & Plan Route →`}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Future Expansion Subsection (Bike, E-Rickshaw, Mini Truck) */}
          <div
            style={{
              padding: '2rem',
              backgroundColor: 'var(--color-bg-subtle)',
              border: '1px solid var(--color-brand-border)',
              borderRadius: 'var(--radius-xl)',
            }}
          >
            <div style={{ marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#b45309', backgroundColor: '#fef3c7', padding: '0.15rem 0.5rem', borderRadius: '4px' }}>
                  Future Roadmap
                </span>
                <h4 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', fontWeight: '800', color: 'var(--color-brand-dark)' }}>
                  Planned Vehicle Categories (Coming Soon)
                </h4>
              </div>
              <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)', lineHeight: '1.6' }}>
                The following categories are part of the long-term project architecture and are not approved for active Stage 1 operations. They will undergo separate regulatory assessment prior to any commercial rollout.
              </p>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '1.25rem',
              }}
            >
              {FUTURE_VEHICLES.map((fv) => (
                <div
                  key={fv.id}
                  style={{
                    padding: '1.25rem',
                    backgroundColor: '#ffffff',
                    border: '1px dashed var(--color-brand-border-strong)',
                    borderRadius: 'var(--radius-lg)',
                    opacity: 0.85,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <span style={{ fontSize: '1.75rem' }}>{fv.icon}</span>
                    <span style={{ fontSize: '0.68rem', fontWeight: '700', textTransform: 'uppercase', color: '#b45309', backgroundColor: '#fef3c7', padding: '0.15rem 0.45rem', borderRadius: '4px' }}>
                      Coming Soon
                    </span>
                  </div>
                  <strong style={{ fontSize: '0.95rem', color: 'var(--color-brand-dark)', display: 'block', marginBottom: '0.25rem' }}>
                    {fv.name}
                  </strong>
                  <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', lineHeight: '1.5', marginBottom: '0.5rem' }}>
                    {fv.desc}
                  </p>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-text-faint)' }}>
                    {fv.base}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── 3. HOW MOVEX WORKS SECTION (#how-it-works) ─────────── */}
      <section
        id="how-it-works"
        style={{
          padding: 'clamp(4rem, 8vw, 6rem) 1.5rem',
          backgroundColor: 'var(--color-bg-canvas)',
          borderBottom: '1px solid var(--color-brand-border)',
        }}
      >
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <div style={{ textAlign: 'center', maxWidth: '700px', margin: '0 auto 3.5rem' }}>
            <span className="pill-badge-teal" style={{ marginBottom: '0.75rem' }}>
              PROTOTYPE WORKFLOW
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(2rem, 4vw, 2.75rem)',
                fontWeight: '900',
                color: 'var(--color-brand-dark)',
                letterSpacing: '-0.02em',
                marginBottom: '1rem',
              }}
            >
              How MOVEX Operates in Demonstration
            </h2>
            <p style={{ fontSize: '1.05rem', color: 'var(--color-text-secondary)', lineHeight: '1.7' }}>
              A 4-step prototype workflow illustrating passenger journey management from input to destination.
            </p>
          </div>

          {/* 4 Steps Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
              gap: '2rem',
              position: 'relative',
            }}
          >
            {[
              {
                step: '01',
                title: 'Choose Stage 1 Ride',
                desc: 'Enter pickup and destination points in Indore. Select between active Stage 1 Auto Rickshaw or AC Cab.',
                icon: '🗺️',
              },
              {
                step: '02',
                title: 'Review Simulated Fare',
                desc: 'Inspect deterministic upfront fare estimates calculated from road coordinate geometry. No hidden commercial markups.',
                icon: '🧾',
              },
              {
                step: '03',
                title: 'Simulated Dispatch Matching',
                desc: 'Demonstration coordinator matches request with test driver accounts and displays simulated GPS telemetry.',
                icon: '🛰️',
              },
              {
                step: '04',
                title: 'Complete Demo Journey',
                desc: 'Follow the test journey lifecycle. Settle via simulated cash demonstration (no real payment gateway is processed).',
                icon: '🏁',
              },
            ].map((st) => (
              <div
                key={st.step}
                className="card-surface"
                style={{
                  padding: '2rem 1.75rem',
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: '1rem',
                    right: '1.25rem',
                    fontSize: '2.5rem',
                    fontWeight: '900',
                    fontFamily: 'var(--font-heading)',
                    color: 'rgba(13, 148, 136, 0.12)',
                    lineHeight: 1,
                  }}
                >
                  {st.step}
                </div>
                <div style={{ fontSize: '2.25rem', marginBottom: '1.25rem' }}>{st.icon}</div>
                <h3
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: '1.25rem',
                    fontWeight: '800',
                    color: 'var(--color-brand-dark)',
                    marginBottom: '0.65rem',
                  }}
                >
                  {st.title}
                </h3>
                <p style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', lineHeight: '1.65' }}>
                  {st.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 4. WHY MOVEX SECTION (#why-movex) ───────────────────── */}
      <section
        id="why-movex"
        style={{
          padding: 'clamp(4rem, 8vw, 6rem) 1.5rem',
          backgroundColor: '#ffffff',
          borderBottom: '1px solid var(--color-brand-border)',
        }}
      >
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <div style={{ textAlign: 'center', maxWidth: '720px', margin: '0 auto 3.5rem' }}>
            <span className="pill-badge-teal" style={{ marginBottom: '0.75rem' }}>
              PLATFORM DESIGN GOALS
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(2rem, 4vw, 2.75rem)',
                fontWeight: '900',
                color: 'var(--color-brand-dark)',
                letterSpacing: '-0.02em',
                marginBottom: '1rem',
              }}
            >
              Why MOVEX Architecture Was Built
            </h2>
            <p style={{ fontSize: '1.05rem', color: 'var(--color-text-secondary)', lineHeight: '1.7' }}>
              Demonstrating transparent, dependable engineering for Indian urban transit challenges.
            </p>
          </div>

          {/* 4 Feature Pillars Grid (Evidence-Based Only) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '2rem',
            }}
          >
            {[
              {
                title: 'Simple Booking Interface',
                desc: 'One-click landmark lookup, browser GPS assistance, and instant destination presets eliminate complex steps and confusing UI clutter.',
                icon: '⚡',
              },
              {
                title: 'Transparent Fare Estimation',
                desc: 'Deterministic rate formulas derived directly from road coordinate geometry. Fares are calculated transparently before ride request.',
                icon: '📊',
              },
              {
                title: 'Reliable State Coordination',
                desc: 'Socket.IO state synchronization and automatic recovery matching ensure ride state consistency across network interruptions in testing.',
                icon: '🛡️',
              },
              {
                title: 'User-Friendly Platform',
                desc: 'Lightweight web application built to render swiftly across mobile smartphones and desktop browsers with clean WCAG AA contrast.',
                icon: '📱',
              },
            ].map((f) => (
              <div
                key={f.title}
                className="card-interactive"
                style={{
                  padding: '2rem 1.75rem',
                }}
              >
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '12px',
                    backgroundColor: 'rgba(13, 148, 136, 0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.5rem',
                    marginBottom: '1.25rem',
                  }}
                >
                  {f.icon}
                </div>
                <h3
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: '1.2rem',
                    fontWeight: '800',
                    color: 'var(--color-brand-dark)',
                    marginBottom: '0.65rem',
                  }}
                >
                  {f.title}
                </h3>
                <p style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', lineHeight: '1.65' }}>
                  {f.desc}
                </p>
              </div>
            ))}
          </div>

          {/* Disclaimer on certifications & insurance */}
          <div
            style={{
              marginTop: '3rem',
              padding: '1.25rem 1.5rem',
              backgroundColor: 'var(--color-bg-subtle)',
              border: '1px solid var(--color-brand-border)',
              borderRadius: 'var(--radius-lg)',
              fontSize: '0.85rem',
              color: 'var(--color-text-muted)',
              lineHeight: '1.6',
            }}
          >
            <strong style={{ color: 'var(--color-brand-dark)' }}>Platform Scope Note:</strong> MOVEX does not claim third-party safety certifications, commercial passenger insurance policies, or guaranteed driver availability. This project is in development as an academic and technology evaluation prototype.
          </div>
        </div>
      </section>

      {/* ── 5. DRIVER PARTNER SECTION (#driver-partner) ─────────── */}
      <section
        id="driver-partner"
        style={{
          padding: 'clamp(4rem, 8vw, 6rem) 1.5rem',
          backgroundColor: '#070d1e',
          color: '#ffffff',
          position: 'relative',
        }}
      >
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '3rem',
              alignItems: 'center',
            }}
          >
            {/* Left Column: Driver Partner Opportunity & Restrictions */}
            <div>
              <span
                style={{
                  display: 'inline-block',
                  padding: '0.3rem 0.85rem',
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'rgba(16, 185, 129, 0.15)',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  color: '#34d399',
                  fontSize: '0.8rem',
                  fontWeight: '700',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  marginBottom: '1rem',
                }}
              >
                Driver Partner Prototype Model
              </span>
              <h2
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: 'clamp(2.25rem, 4.5vw, 3.25rem)',
                  fontWeight: '900',
                  letterSpacing: '-0.02em',
                  lineHeight: '1.15',
                  marginBottom: '1.25rem',
                }}
              >
                Drive with MOVEX.<br />
                <span className="text-gradient-lime">A Fairer Platform Model.</span>
              </h2>
              <p
                style={{
                  fontSize: '1.05rem',
                  color: '#cbd5e1',
                  lineHeight: '1.7',
                  marginBottom: '1.75rem',
                }}
              >
                Exploring a transparent mobility platform model for commercial Cab and Auto operators in Indore.
                Evaluates a pure trade-credit accounting ledger (DEC-001 Option A) with zero prepaid wallet lock-ins.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '2rem' }}>
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                  <span style={{ color: '#34d399', fontSize: '1.25rem', lineHeight: 1 }}>✓</span>
                  <div>
                    <strong style={{ color: '#ffffff' }}>Pure Trade-Credit Ledger:</strong> Contractual fee accounting without mandatory prepaid deposit recharge or proprietary wallet lock-in.
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                  <span style={{ color: '#34d399', fontSize: '1.25rem', lineHeight: 1 }}>✓</span>
                  <div>
                    <strong style={{ color: '#ffffff' }}>Dedicated Driver Console:</strong> Interactive dashboard with simulated ride dispatch notifications and trip telemetry.
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                  <span style={{ color: '#34d399', fontSize: '1.25rem', lineHeight: 1 }}>✓</span>
                  <div>
                    <strong style={{ color: '#ffffff' }}>Controlled Demonstration Stage:</strong> Designed for development evaluation; no earnings guarantees or unverified commercial claims.
                  </div>
                </div>
              </div>

              {/* Onboarding restriction notice */}
              <div
                style={{
                  padding: '1rem',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.3)',
                  marginBottom: '2rem',
                  fontSize: '0.825rem',
                  color: '#fef3c7',
                  lineHeight: '1.6',
                }}
              >
                <strong style={{ color: '#fbbf24' }}>Onboarding Status:</strong> Unrestricted public driver registration is not open. Driver onboarding is currently restricted to verified demonstration accounts and internal testing. No commercial earnings guarantees are made.
              </div>

              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                <Link
                  to="/login"
                  className="btn-accent-lime"
                  style={{ padding: '0.85rem 2rem', fontSize: '1rem' }}
                >
                  Explore Driver Console →
                </Link>
                <Link
                  to="/register"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '44px',
                    padding: '0.85rem 1.75rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    color: '#ffffff',
                    border: '1px solid rgba(255, 255, 255, 0.18)',
                    textDecoration: 'none',
                    fontSize: '0.95rem',
                    fontWeight: '600',
                  }}
                >
                  View Registration Preview
                </Link>
              </div>
            </div>

            {/* Right Column: Driver Console Feature Card */}
            <div>
              <div
                style={{
                  backgroundColor: '#131d3b',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: 'var(--radius-2xl)',
                  padding: '2.5rem',
                  boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: '700', textTransform: 'uppercase', color: '#94a3b8' }}>
                    Driver Console Prototype
                  </span>
                  <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#10b981', boxShadow: '0 0 8px #10b981' }} />
                </div>
                <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>🛺 🚗</div>
                <h4 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.35rem', fontWeight: '800', color: '#ffffff', marginBottom: '0.75rem' }}>
                  Simulated Ride Offer Management
                </h4>
                <p style={{ color: '#94a3b8', fontSize: '0.9rem', lineHeight: '1.65', marginBottom: '1.5rem' }}>
                  When passengers submit test ride requests in Indore, driver test accounts can inspect simulated pickup distances, calculated fares, and customer instructions.
                </p>
                <div
                  style={{
                    padding: '0.85rem 1rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'rgba(7, 13, 30, 0.6)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    fontSize: '0.8rem',
                    color: '#cbd5e1',
                  }}
                >
                  <strong style={{ color: '#f59e0b' }}>Safety Boundary:</strong> All ride dispatches operate in demonstration mode. Commercial carriage and live passenger transfers remain strictly unauthorized.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 6. ABOUT / INCLUSIVE TRANSIT MISSION (#about) ──────── */}
      <section
        id="about"
        style={{
          padding: 'clamp(4rem, 8vw, 6rem) 1.5rem',
          backgroundColor: '#ffffff',
          borderBottom: '1px solid var(--color-brand-border)',
        }}
      >
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <div
            className="card-surface"
            style={{
              padding: 'clamp(2rem, 5vw, 3.5rem)',
              borderRadius: 'var(--radius-2xl)',
              background: 'linear-gradient(135deg, #ffffff 0%, #f0fdf4 100%)',
              border: '1px solid var(--color-brand-border)',
            }}
          >
            <div style={{ maxWidth: '800px' }}>
              <span className="pill-badge-teal" style={{ marginBottom: '1rem' }}>
                INCLUSIVE TRANSIT RESEARCH
              </span>
              <h2
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: 'clamp(1.85rem, 3.8vw, 2.75rem)',
                  fontWeight: '900',
                  color: 'var(--color-brand-dark)',
                  letterSpacing: '-0.02em',
                  marginBottom: '1rem',
                }}
              >
                Landmark-Based Mobility Beyond Urban Centers
              </h2>
              <p
                style={{
                  fontSize: '1.05rem',
                  color: 'var(--color-text-secondary)',
                  lineHeight: '1.75',
                  marginBottom: '1.5rem',
                }}
              >
                In small towns, peri-urban corridors, and rural districts, traditional street-number navigation tools often fail.
                MOVEX evaluates landmark-aware dispatch routing to empower passengers to request rides from known community points — such as gram panchayats, post offices, and bus terminals.
              </p>

              <div
                style={{
                  padding: '1rem 1.25rem',
                  backgroundColor: 'rgba(255, 255, 255, 0.9)',
                  border: '1px solid var(--color-brand-border)',
                  borderRadius: 'var(--radius-lg)',
                  marginBottom: '2rem',
                }}
              >
                <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)', lineHeight: '1.6' }}>
                  <strong style={{ color: 'var(--color-brand-dark)' }}>Important Service Disclaimer:</strong> Rural and small-town ride fulfillment is subject to local driver partner availability. MOVEX does not guarantee driver availability in areas with limited vehicle presence.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                <a href="#booking-planner" className="btn-accent-lime">
                  Inspect Booking Planner
                </a>
                <Link to="/register" className="btn-ghost">
                  Join Prototype Evaluation
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 7. TECHNICAL INFRASTRUCTURE TRANSPARENCY (#system-status) ── */}
      <section
        id="system-status"
        style={{
          maxWidth: '1200px',
          margin: '0 auto',
          padding: '1.5rem 1.5rem 3rem',
        }}
      >
        <div
          style={{
            padding: '1.25rem 1.75rem',
            backgroundColor: '#ffffff',
            border: '1px solid var(--color-brand-border)',
            borderRadius: 'var(--radius-xl)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div>
            <span style={{ fontSize: '0.72rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--color-brand-primary)' }}>
              Core Infrastructure Gateway Status
            </span>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
              Live staging API gateway connectivity, database connection, and real-time socket presence
            </p>
          </div>
          <ApiStatusBadge />
        </div>
      </section>
    </div>
  );
}

export default HomePage;

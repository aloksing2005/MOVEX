/**
 * MOVEX — TripReviewStep (Phase 8.3)
 * Step 3 of the progressive passenger booking experience:
 * - Immediate vs Scheduled booking selection with time presets (+1hr, +2hr, Tomorrow 9AM, Tomorrow 5PM)
 * - Date and time validation (future timestamps only, min date = today)
 * - Comprehensive journey review summary card:
 *   • Route: Pickup, Destination, Landmarks, Pickup Instructions
 *   • Vehicle: Name, icon, capacity, base rate
 *   • Service Area Mode: City / Small Town / Rural with area badge
 *   • Ride Timing: Immediate dispatch or Scheduled departure
 *   • Estimated Fare & Duration transparency
 * - Strict duplicate-submission prevention with disabled states and loading feedback
 * - Clear submit action and submission error feedback
 */

import { useState } from 'react';

function getTodayDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function TripReviewStep({
  serviceType = 'RIDE',
  passengerCount = 1,
  carpoolingDetails = null,
  intercityDetails = null,
  parcelDetails = null,
  shiftingDetails = null,
  pickupAddress,
  pickupLandmark,
  pickupInstructions,
  destAddress,
  destLandmark,
  category,
  serviceMode,
  bookingType,
  setBookingType,
  scheduledDate,
  setScheduledDate,
  scheduledTime,
  setScheduledTime,
  scheduleError,
  setScheduleError,
  estimates,
  submitting,
  submitError,
  onSubmitRide,
  onBack,
}) {
  const [minDate] = useState(getTodayDateString);

  const selectedVehicle = estimates?.estimates?.[category] || estimates?.selected;
  const VEHICLE_CONFIGS = {
    CAB: { name: 'MOVEX Car / Cab', icon: '🚗', capacity: 'Up to 4 Passengers', sector: 'Passenger Mobility' },
    BIKE: { name: 'MOVEX Bike Taxi', icon: '🏍️', capacity: '1 Passenger', sector: 'Passenger Mobility' },
    SCOOTER: { name: 'MOVEX Scooter Taxi', icon: '🛵', capacity: '1 Passenger', sector: 'Passenger Mobility' },
    AUTO: { name: 'MOVEX Auto', icon: '🛺', capacity: 'Up to 3 Passengers', sector: 'Passenger Mobility' },
    E_RICKSHAW: { name: 'MOVEX E-Rickshaw', icon: '⚡🛺', capacity: 'Up to 4 Passengers', sector: 'Passenger Mobility' },
    INTERCITY_CAB: { name: 'MOVEX Intercity Cab', icon: '🛣️', capacity: 'Up to 4 Passengers', sector: 'Passenger Mobility' },
    CARPOOL: { name: 'MOVEX Carpooling', icon: '🤝', capacity: '1–3 Seats', sector: 'Passenger Mobility' },
    PARCEL_BIKE: { name: 'MOVEX Bike Parcel', icon: '📦', capacity: 'Up to 5 kg', sector: 'Hyperlocal Parcel' },
    PARCEL_SCOOTER: { name: 'MOVEX Scooter Parcel', icon: '🛍️', capacity: 'Up to 10 kg', sector: 'Hyperlocal Parcel' },
    PARCEL_E_CART: { name: 'MOVEX E-Cart Goods', icon: '🔋🛒', capacity: 'Up to 250 kg', sector: 'Hyperlocal Goods' },
    MINI_TRUCK: { name: 'MOVEX Mini Truck', icon: '🚐', capacity: 'Up to 750 kg', sector: 'Freight & Shifting' },
    PICKUP_TRUCK: { name: 'MOVEX Pickup Truck', icon: '🛻', capacity: 'Up to 1,500 kg', sector: 'Freight Logistics' },
    GOODS_TRUCK: { name: 'MOVEX Goods Truck', icon: '🚚', capacity: 'Up to 9,000 kg', sector: 'Commercial Freight' },
    INTERCITY_LOGISTICS: { name: 'MOVEX Intercity Logistics', icon: '🚛', capacity: 'Up to 16,000 kg', sector: 'Long-Haul Freight' },
  };

  const vehicleCfg = VEHICLE_CONFIGS[category] || {
    name: `MOVEX ${category}`,
    icon: '🚗',
    capacity: 'Standard Transit',
    sector: 'Multi-Modal Mobility',
  };
  const vehicleName = vehicleCfg.name;
  const vehicleIcon = vehicleCfg.icon;
  const vehicleCapacity = vehicleCfg.capacity;

  const isTruckOverLimit =
    serviceType === 'PARCEL' &&
    category === 'MINI_TRUCK' &&
    estimates?.estimatedDistance > 50;

  function handleQuickSchedule(hoursAhead, customTime = null) {
    const d = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    setScheduledDate(`${yyyy}-${mm}-${dd}`);
    if (customTime) {
      setScheduledTime(customTime);
    } else {
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      setScheduledTime(`${hh}:${min}`);
    }
    setScheduleError('');
  }

  function handleTomorrowSchedule(timeStr) {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    setScheduledDate(`${yyyy}-${mm}-${dd}`);
    setScheduledTime(timeStr);
    setScheduleError('');
  }

  return (
    <div className="card-surface" style={{ padding: 'clamp(1.5rem, 4vw, 2.25rem)' }}>
      {/* Header */}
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
          Step 3: Review & Schedule Trip
        </h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
          Confirm your journey details and choose immediate pickup or schedule for later.
        </p>
      </div>

      {/* Controlled Demo Notice Banner */}
      <div
        id="demo-mode-notice-banner"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.65rem',
          padding: '0.85rem 1.15rem',
          backgroundColor: '#eff6ff',
          border: '1.5px solid #bfdbfe',
          borderRadius: 'var(--radius-md)',
          marginBottom: '1.5rem',
          fontSize: '0.84rem',
          color: '#1e40af',
          lineHeight: 1.5,
        }}
      >
        <span style={{ fontSize: '1.3rem' }}>ℹ️</span>
        <div>
          <strong>Controlled Simulation Mode (`DEMO_MODE=true`):</strong> Live commercial booking, live driver dispatch, and payment processing are disabled across all 14 services. This request is processed in an isolated demonstration sandbox to evaluate full end-to-end trip software workflows.
        </div>
      </div>

      {submitError && (
        <div
          role="alert"
          style={{
            padding: '0.85rem 1rem',
            backgroundColor: 'var(--color-danger-bg)',
            color: 'var(--color-danger)',
            border: '1px solid #fecaca',
            borderRadius: 'var(--radius-md)',
            fontSize: '0.875rem',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.5rem',
          }}
        >
          <span style={{ fontSize: '1.1rem' }}>⚠️</span>
          <div>
            <strong>Booking failed:</strong> {submitError}
            <div style={{ marginTop: '0.25rem', fontSize: '0.78rem' }}>
              Please review the error details and try submitting again.
            </div>
          </div>
        </div>
      )}

      {/* ── Section 1: Timing Selector ── */}
      <div style={{ marginBottom: '1.75rem' }}>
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
          When Do You Need The Ride?
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '1rem' }}>
          <button
            id="booking-type-immediate"
            type="button"
            onClick={() => {
              setBookingType('IMMEDIATE');
              setScheduleError('');
            }}
            style={{
              padding: '0.9rem 1rem',
              borderRadius: 'var(--radius-lg)',
              backgroundColor: bookingType === 'IMMEDIATE' ? 'var(--color-brand-primary-light)' : '#ffffff',
              border: `2px solid ${bookingType === 'IMMEDIATE' ? 'var(--color-brand-primary)' : 'var(--color-brand-border)'}`,
              color: 'var(--color-text-primary)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              transition: 'all 0.15s ease',
              textAlign: 'left',
              minHeight: '48px',
            }}
          >
            <span style={{ fontSize: '1.5rem' }}>⚡</span>
            <div>
              <div style={{ fontWeight: '800', fontSize: '0.95rem' }}>Immediate Ride</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Match with nearby drivers now</div>
            </div>
          </button>

          <button
            id="booking-type-scheduled"
            type="button"
            onClick={() => {
              setBookingType('SCHEDULED');
              if (!scheduledDate) {
                handleQuickSchedule(2);
              }
            }}
            style={{
              padding: '0.9rem 1rem',
              borderRadius: 'var(--radius-lg)',
              backgroundColor: bookingType === 'SCHEDULED' ? 'var(--color-brand-primary-light)' : '#ffffff',
              border: `2px solid ${bookingType === 'SCHEDULED' ? 'var(--color-brand-primary)' : 'var(--color-brand-border)'}`,
              color: 'var(--color-text-primary)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              transition: 'all 0.15s ease',
              textAlign: 'left',
              minHeight: '48px',
            }}
          >
            <span style={{ fontSize: '1.5rem' }}>📅</span>
            <div>
              <div style={{ fontWeight: '800', fontSize: '0.95rem' }}>Schedule Later</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Book in advance for future travel</div>
            </div>
          </button>
        </div>

        {/* Scheduled Date/Time Input Panel */}
        {bookingType === 'SCHEDULED' && (
          <div
            id="scheduled-ride-input-panel"
            style={{
              padding: '1.25rem',
              borderRadius: 'var(--radius-lg)',
              backgroundColor: 'var(--color-bg-subtle)',
              border: '1.5px solid var(--color-brand-border-strong)',
              marginBottom: '1rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <div style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--color-text-primary)' }}>
                Set Scheduled Departure Date & Time
              </div>
              <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Local Time</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginBottom: '0.85rem' }}>
              <div>
                <label
                  htmlFor="scheduled-date-input"
                  style={{ display: 'block', fontSize: '0.75rem', fontWeight: '600', color: 'var(--color-text-muted)', marginBottom: '0.35rem' }}
                >
                  Date
                </label>
                <input
                  id="scheduled-date-input"
                  type="date"
                  value={scheduledDate}
                  min={minDate}
                  onChange={(e) => {
                    setScheduledDate(e.target.value);
                    setScheduleError('');
                  }}
                  style={{
                    width: '100%',
                    padding: '0.75rem 0.85rem',
                    border: '1px solid var(--color-brand-border-strong)',
                    borderRadius: 'var(--radius-md)',
                    fontSize: '0.9rem',
                    color: 'var(--color-text-primary)',
                    backgroundColor: '#ffffff',
                    minHeight: '44px',
                    boxSizing: 'border-box',
                  }}
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="scheduled-time-input"
                  style={{ display: 'block', fontSize: '0.75rem', fontWeight: '600', color: 'var(--color-text-muted)', marginBottom: '0.35rem' }}
                >
                  Time
                </label>
                <input
                  id="scheduled-time-input"
                  type="time"
                  value={scheduledTime}
                  onChange={(e) => {
                    setScheduledTime(e.target.value);
                    setScheduleError('');
                  }}
                  style={{
                    width: '100%',
                    padding: '0.75rem 0.85rem',
                    border: '1px solid var(--color-brand-border-strong)',
                    borderRadius: 'var(--radius-md)',
                    fontSize: '0.9rem',
                    color: 'var(--color-text-primary)',
                    backgroundColor: '#ffffff',
                    minHeight: '44px',
                    boxSizing: 'border-box',
                  }}
                  required
                />
              </div>
            </div>

            {/* Quick Presets */}
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.4rem', fontWeight: '600' }}>
                Quick Presets:
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  id="preset-time-1hr"
                  onClick={() => handleQuickSchedule(1)}
                  className="btn-secondary"
                  style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem', minHeight: '34px' }}
                >
                  +1 Hour
                </button>
                <button
                  type="button"
                  id="preset-time-2hr"
                  onClick={() => handleQuickSchedule(2)}
                  className="btn-secondary"
                  style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem', minHeight: '34px' }}
                >
                  +2 Hours
                </button>
                <button
                  type="button"
                  id="preset-time-tmrw-9am"
                  onClick={() => handleTomorrowSchedule('09:00')}
                  className="btn-secondary"
                  style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem', minHeight: '34px' }}
                >
                  Tomorrow 9:00 AM
                </button>
                <button
                  type="button"
                  id="preset-time-tmrw-5pm"
                  onClick={() => handleTomorrowSchedule('17:00')}
                  className="btn-secondary"
                  style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem', minHeight: '34px' }}
                >
                  Tomorrow 5:00 PM
                </button>
              </div>
            </div>

            {scheduleError && (
              <div id="schedule-error-msg" style={{ fontSize: '0.8rem', color: 'var(--color-danger)', marginTop: '0.65rem', fontWeight: '600' }}>
                ⚠️ {scheduleError}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Section 2: Comprehensive Trip Review Card ── */}
      <div
        id="comprehensive-trip-summary-card"
        style={{
          border: '1.5px solid var(--color-brand-border)',
          borderRadius: 'var(--radius-lg)',
          backgroundColor: '#ffffff',
          overflow: 'hidden',
          marginBottom: '1.75rem',
        }}
      >
        <div
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: 'var(--color-bg-subtle)',
            borderBottom: '1px solid var(--color-brand-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-text-primary)' }}>
            Trip Summary & Fare Estimate
          </div>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: '700',
              padding: '0.2rem 0.6rem',
              borderRadius: '999px',
              backgroundColor: 'var(--color-brand-primary-light)',
              color: 'var(--color-brand-primary)',
            }}
          >
            {serviceMode === 'RURAL' ? '🌾 Rural' : serviceMode === 'SMALL_TOWN' ? '🏘️ Small Town' : '🏙️ City'}
          </span>
        </div>

        <div style={{ padding: '1.25rem' }}>
          {/* Route Section */}
          <div style={{ marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '0.85rem' }}>
              <div style={{ fontSize: '1.2rem', marginTop: '0.1rem' }}>🟢</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
                  Pickup Location
                </div>
                <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-text-primary)', marginTop: '0.15rem' }}>
                  {pickupAddress}
                </div>
                {pickupLandmark && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: '0.2rem' }}>
                    🏛️ Landmark: {pickupLandmark}
                  </div>
                )}
                {pickupInstructions && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: '0.2rem', fontStyle: 'italic' }}>
                    📝 Note: "{pickupInstructions}"
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <div style={{ fontSize: '1.2rem', marginTop: '0.1rem' }}>🏁</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
                  Destination
                </div>
                <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-text-primary)', marginTop: '0.15rem' }}>
                  {destAddress}
                </div>
                {destLandmark && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: '0.2rem' }}>
                    🏛️ Landmark: {destLandmark}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Vehicle and Timing Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '1rem',
              padding: '1rem',
              backgroundColor: 'var(--color-bg-subtle)',
              borderRadius: 'var(--radius-md)',
              marginBottom: '1.25rem',
              fontSize: '0.85rem',
            }}
          >
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                Vehicle Option
              </div>
              <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-text-primary)', marginTop: '0.2rem' }}>
                {vehicleIcon} {vehicleName}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                {vehicleCapacity}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                Departure Timing
              </div>
              <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-text-primary)', marginTop: '0.2rem' }}>
                {bookingType === 'SCHEDULED' ? '📅 Scheduled Trip' : '⚡ Immediate Dispatch'}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                {bookingType === 'SCHEDULED' && scheduledDate && scheduledTime
                  ? `${scheduledDate} at ${scheduledTime}`
                  : 'Driver matching upon submission'}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                Est. Road Distance &amp; Time
              </div>
              <div id="trip-review-distance" style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-text-primary)', marginTop: '0.2rem' }}>
                {estimates?.routeUnavailable || estimates?.estimatedDistance == null
                  ? 'Route distance unavailable'
                  : `${estimates.estimatedDistance} km (estimated)`}
              </div>
              <div id="trip-review-duration" style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                {estimates?.routeUnavailable
                  ? 'Travel time unavailable'
                  : `~${estimates?.estimatedDuration ?? selectedVehicle?.estimatedDuration ?? '—'} mins travel time`}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--color-text-faint)', marginTop: '0.15rem' }}>
                Confirmed travelled distance is finalized upon trip completion
              </div>
            </div>
          </div>

          {/* Fare Summary Line */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              paddingTop: '0.75rem',
              borderTop: '1px solid var(--color-brand-border)',
            }}
          >
            <div>
              <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-text-primary)' }}>
                Estimated Fare
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                Zero surge fees • Verified tariff calculation
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: '1.85rem',
                  fontWeight: '800',
                  color: 'var(--color-brand-primary)',
                }}
              >
                ₹{selectedVehicle?.estimatedFare}
              </span>
            </div>
          </div>
        </div>

        {/* Parcel Review Details Block */}
        {serviceType === 'PARCEL' && parcelDetails && (
          <div
            style={{
              padding: '1rem 1.25rem',
              backgroundColor: '#f8fafc',
              borderTop: '1px solid var(--color-brand-border)',
              fontSize: '0.82rem',
            }}
          >
            <div style={{ fontWeight: '700', color: 'var(--color-text-primary)', marginBottom: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span>📦</span>
              <span>Parcel Manifest & Authorized Contacts</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', marginBottom: '0.65rem' }}>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Sender: </span>
                <strong style={{ color: 'var(--color-text-primary)' }}>{parcelDetails.sender?.name}</strong> ({parcelDetails.sender?.phone})
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Receiver: </span>
                <strong style={{ color: 'var(--color-text-primary)' }}>{parcelDetails.receiver?.name}</strong> ({parcelDetails.receiver?.phone})
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.5rem', color: 'var(--color-text-secondary)', marginBottom: '0.5rem' }}>
              <div>Category: <strong>{parcelDetails.parcelCategory}</strong></div>
              <div>Weight: <strong>{parcelDetails.weightKg} kg</strong></div>
              <div>Dimensions: <strong>{parcelDetails.dimensions || 'Standard'}</strong></div>
            </div>
            {parcelDetails.deliveryInstructions && (
              <div style={{ color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                Instructions: "{parcelDetails.deliveryInstructions}"
              </div>
            )}
            <div style={{ marginTop: '0.5rem', fontSize: '0.74rem', color: 'var(--color-brand-primary)' }}>
              🔒 Privacy Protected: Contact mobile numbers are disclosed exclusively to your assigned delivery partner.
            </div>
            <div style={{ marginTop: '0.4rem', fontSize: '0.74rem', color: '#166534' }}>
              ✓ Dual-PIN Protection Active: 4-digit pickup PIN and 4-digit delivery OTP enforced.
            </div>
          </div>
        )}

        {/* Passenger Rides Review Details Block */}
        {serviceType === 'RIDE' && category !== 'CARPOOL' && category !== 'INTERCITY_CAB' && (
          <div
            style={{
              padding: '0.75rem 1.25rem',
              backgroundColor: '#f8fafc',
              borderTop: '1px solid var(--color-brand-border)',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span>👥</span>
            <span>
              Passenger Count: <strong>{passengerCount} Traveler{passengerCount > 1 ? 's' : ''}</strong> ({vehicleCapacity})
            </span>
          </div>
        )}

        {/* Carpooling Review Details Block */}
        {category === 'CARPOOL' && carpoolingDetails && (
          <div
            style={{
              padding: '1rem 1.25rem',
              backgroundColor: '#f0fdf4',
              borderTop: '1px solid #bbf7d0',
              fontSize: '0.82rem',
            }}
          >
            <div style={{ fontWeight: '700', color: '#166534', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span>🤝</span>
              <span>Carpooling Commuter Schedule & Cost-Sharing</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.65rem', marginBottom: '0.5rem' }}>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Corridor: </span>
                <strong style={{ color: '#166534' }}>{carpoolingDetails.commuterCorridor}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Seats Requested: </span>
                <strong>{carpoolingDetails.seatsRequested} Seat(s)</strong>
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Cost Cap: </span>
                <strong style={{ color: '#15803d' }}>Max ₹5/km/seat</strong>
              </div>
            </div>
            <div style={{ fontSize: '0.74rem', color: '#15803d' }}>
              ✓ Non-commercial commuter cost-sharing declared under Motor Vehicle Aggregator Guidelines 2020.
            </div>
          </div>
        )}

        {/* Intercity Highway Travel Review Block */}
        {(category === 'INTERCITY_CAB' || category === 'INTERCITY_LOGISTICS') && intercityDetails && (
          <div
            style={{
              padding: '1rem 1.25rem',
              backgroundColor: '#eff6ff',
              borderTop: '1px solid #bfdbfe',
              fontSize: '0.82rem',
            }}
          >
            <div style={{ fontWeight: '700', color: '#1e40af', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span>🛣️</span>
              <span>Intercity Highway Transit Details</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.65rem', marginBottom: '0.4rem' }}>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Origin: </span>
                <strong style={{ color: '#1e40af' }}>{intercityDetails.originCity || 'Indore'}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Destination: </span>
                <strong style={{ color: '#1e40af' }}>{intercityDetails.destCity || 'Bhopal'}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Trip Type: </span>
                <strong>{intercityDetails.tripType === 'ROUND_TRIP' ? 'Round-Trip' : 'One-Way'}</strong>
              </div>
            </div>
            <div style={{ fontSize: '0.74rem', color: '#1d4ed8' }}>
              ✓ Includes standard regional highway transit simulation with estimated toll checkpoints.
            </div>
          </div>
        )}

        {/* Room Shifting & Freight Review Details Block */}
        {serviceType === 'ROOM_SHIFTING' && shiftingDetails && (
          <div
            style={{
              padding: '1rem 1.25rem',
              backgroundColor: '#f8fafc',
              borderTop: '1px solid var(--color-brand-border)',
              fontSize: '0.82rem',
            }}
          >
            <div style={{ fontWeight: '700', color: 'var(--color-text-primary)', marginBottom: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span>🚚</span>
              <span>Freight & Shifting Scope</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', marginBottom: '0.65rem' }}>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Cargo Scope: </span>
                <strong style={{ color: 'var(--color-text-primary)' }}>{shiftingDetails.shiftingType} ({vehicleName})</strong>
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Pickup: </span>
                <strong>Floor {shiftingDetails.pickupFloor}</strong> ({shiftingDetails.pickupHasLift ? 'Lift available' : 'No lift'})
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Delivery: </span>
                <strong>Floor {shiftingDetails.deliveryFloor}</strong> ({shiftingDetails.deliveryHasLift ? 'Lift available' : 'No lift'})
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Labor Crew: </span>
                <strong>{shiftingDetails.laborHelpersCount || 0} Helper(s)</strong>
              </div>
              {shiftingDetails.ewayBillNumber && (
                <div>
                  <span style={{ color: 'var(--color-text-muted)' }}>E-Way Bill: </span>
                  <strong>{shiftingDetails.ewayBillNumber}</strong>
                </div>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', marginBottom: '0.65rem' }}>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Pickup Contact: </span>
                <strong>{shiftingDetails.pickupContact?.name}</strong> ({shiftingDetails.pickupContact?.phone})
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Delivery Contact: </span>
                <strong>{shiftingDetails.deliveryContact?.name}</strong> ({shiftingDetails.deliveryContact?.phone})
              </div>
            </div>
            {shiftingDetails.itemsChecklist?.length > 0 && (
              <div style={{ marginBottom: '0.4rem' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>Items: </span>
                <span style={{ color: 'var(--color-text-secondary)' }}>{shiftingDetails.itemsChecklist.join(', ')}</span>
              </div>
            )}
            {shiftingDetails.customerInstructions && (
              <div style={{ color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                Instructions: "{shiftingDetails.customerInstructions}"
              </div>
            )}
          </div>
        )}
      </div>

      {/* Truck 50 km Over-Limit Error Alert */}
      {isTruckOverLimit && (
        <div
          role="alert"
          style={{
            padding: '0.85rem 1.15rem',
            backgroundColor: '#fee2e2',
            color: '#b91c1c',
            border: '1.5px solid #fca5a5',
            borderRadius: 'var(--radius-md)',
            fontSize: '0.875rem',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <span style={{ fontSize: '1.5rem' }}>⚠️</span>
          <div>
            <strong>Truck Parcel Delivery Limit Exceeded:</strong>
            <div>
              Route distance is {estimates?.estimatedDistance} km, but Truck parcel bookings are strictly restricted to 50 km maximum.
              Please go back and select Bike or Electric Rickshaw to proceed.
            </div>
          </div>
        </div>
      )}

      {/* Safety and Cancellation Notice */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.65rem',
          padding: '0.75rem 1rem',
          backgroundColor: 'var(--color-success-bg)',
          border: '1px solid #bbf7d0',
          borderRadius: 'var(--radius-md)',
          marginBottom: '1.75rem',
          fontSize: '0.8rem',
          color: 'var(--color-success)',
        }}
      >
        <span style={{ fontSize: '1.1rem' }}>✓</span>
        <div>
          <strong>Cancellation Policy:</strong> You may cancel without penalty while your ride is in REQUESTED or MATCHING status before driver arrival.
        </div>
      </div>

      {/* Submission Error & Timeout Safeguard Banner */}
      {submitError && (
        <div
          id="trip-submit-error"
          role="alert"
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: 'rgba(239, 68, 68, 0.08)',
            border: '1.5px solid var(--color-danger)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--color-danger)',
            fontSize: '0.875rem',
            lineHeight: 1.5,
            marginBottom: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: '700' }}>
            <span>⚠️</span>
            <span>Booking Request Notice</span>
          </div>
          <div>{submitError}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
            To prevent duplicate ride reservations, please avoid double-clicking or immediately resubmitting if a timeout was indicated.
          </div>
        </div>
      )}

      {/* Navigation & Submit Action */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
          flexWrap: 'wrap',
        }}
      >
        <button
          type="button"
          onClick={onBack}
          disabled={submitting}
          className="btn-secondary"
          style={{
            minHeight: '48px',
            padding: '0.75rem 1.25rem',
            fontSize: '0.9rem',
          }}
        >
          ← Change Vehicle
        </button>

        <button
          type="button"
          id="submit-ride-btn"
          onClick={onSubmitRide}
          disabled={submitting || isTruckOverLimit}
          className="btn-primary"
          style={{
            minHeight: '48px',
            padding: '0.85rem 2rem',
            fontSize: '1rem',
            fontWeight: '700',
            opacity: submitting || isTruckOverLimit ? 0.65 : 1,
            cursor: submitting || isTruckOverLimit ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          {submitting ? (
            <>
              <span className="spinner-sm" aria-hidden="true" />
              <span>Processing Simulation…</span>
            </>
          ) : isTruckOverLimit ? (
            'Distance Exceeds 50 km Limit'
          ) : bookingType === 'SCHEDULED' ? (
            `Confirm Scheduled ${vehicleName} in Simulation Mode →`
          ) : (
            `Confirm ${vehicleName} in Controlled Simulation Mode →`
          )}
        </button>
      </div>
    </div>
  );
}

export default TripReviewStep;

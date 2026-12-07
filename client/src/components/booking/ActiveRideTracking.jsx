/**
 * MOVEX — ActiveRideTracking (Phase 8.4)
 * High-Trust, Mobile-First Passenger Active Ride Console:
 * - Clear Authoritative Ride Status: REQUESTED, MATCHING, ACCEPTED, ARRIVING, IN_PROGRESS, COMPLETED, CANCELLED
 * - Scheduled Departure Status: Verified dispatch window disclosure and manual match trigger
 * - Driver & Vehicle Console: Displays driver and vehicle details only when confirmed by the authorized API
 * - Unassigned State: Explains active dispatch matching without exposing unconfirmed data
 * - Live Driver Telemetry: Real-time textual tracking, monotonic coordinates, and explicit stale location alerts (>45s)
 * - Network & Sync Health: Socket.IO connection status badge with explicit REST fallback indicator
 * - Accessible In-App Cancellation: Replaces window.confirm/alert with CancellationModal, submission lock, and inline feedback
 * - Data-Driven Recovery: Seamless integration with RecoveryOptions without fabricated availability
 */

import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import RecoveryOptions from '../RecoveryOptions.jsx';
import CancellationModal from './CancellationModal.jsx';
import BookingMapView from './BookingMapView.jsx';
import { formatDriverMapTooltip } from '../../utils/rideTelemetry.js';

// Straight-line Haversine distance calculator for approximate telemetry proximity
function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return parseFloat((R * c).toFixed(2));
}

function ActiveRideTracking({
  activeRide,
  socketConnected,
  socketExhausted = false,
  onRetrySocket,
  driverLocation,
  recoveryData,
  isRetrying,
  recoveryError,
  cancelling,
  cancelMessage,
  cancelError,
  onCancelRide,
  onAdvanceSimulatedStatus,
  onTriggerRecovery,
  onSwitchCategory,
  onBookAnother,
  onInitiateScheduledMatching,
  scheduleMatchLoading = false,
  scheduleMatchError = '',
}) {
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);

  if (!activeRide) return null;

  const isCancelled = activeRide.status === 'CANCELLED';
  const isCompleted = activeRide.status === 'COMPLETED';
  const isAssigned =
    activeRide.isSimulatedDemo && activeRide.status !== 'REQUESTED' && activeRide.status !== 'CANCELLED'
      ? true
      : ['ACCEPTED', 'ARRIVING', 'IN_PROGRESS', 'COMPLETED'].includes(activeRide.status);
  const canCancel = activeRide.isSimulatedDemo
    ? !['COMPLETED', 'CANCELLED'].includes(activeRide.status)
    : ['REQUESTED', 'MATCHING', 'SCHEDULED'].includes(activeRide.status);

  // Check telemetry freshness (flag as stale if older than 45 seconds or if real-time connection severed)
  const isTelemetryStale =
    !socketConnected ||
    Boolean(
      driverLocation?.updatedAt &&
        currentTime - new Date(driverLocation.updatedAt).getTime() > 45000
    );

  // Proximity distances
  const distanceToPickup =
    driverLocation?.latitude != null
      ? calculateDistanceKm(
          driverLocation.latitude,
          driverLocation.longitude,
          activeRide.pickup?.latitude,
          activeRide.pickup?.longitude
        )
      : null;

  const distanceToDest =
    driverLocation?.latitude != null
      ? calculateDistanceKm(
          driverLocation.latitude,
          driverLocation.longitude,
          activeRide.destination?.latitude,
          activeRide.destination?.longitude
        )
      : null;

  async function handleConfirmCancel(reason) {
    if (onCancelRide) {
      await onCancelRide(reason);
      setShowCancelModal(false);
    }
  }

  return (
    <div
      id="active-ride-card"
      className="card-surface"
      style={{
        padding: 'clamp(1.25rem, 3.5vw, 2.25rem)',
        border: isCancelled
          ? '1.5px solid var(--color-danger)'
          : isCompleted
          ? '1.5px solid var(--color-success)'
          : isAssigned
          ? '1.5px solid var(--color-brand-primary)'
          : '1.5px solid var(--color-brand-border-strong)',
        boxShadow: 'var(--shadow-md)',
        marginBottom: '2rem',
      }}
    >
      {/* Controlled Demonstration Sandbox Notice & Interactive Stepper */}
      {activeRide.isSimulatedDemo && (
        <div
          id="controlled-simulation-banner"
          style={{
            padding: '1.15rem 1.25rem',
            backgroundColor: '#eff6ff',
            border: '2px solid #3b82f6',
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.4rem' }}>🎮</span>
              <div>
                <div style={{ fontWeight: '800', color: '#1e40af', fontSize: '0.95rem' }}>
                  Controlled Demonstration Simulator (`DEMO_MODE=true`)
                </div>
                <div style={{ fontSize: '0.76rem', color: '#2563eb' }}>
                  Simulated Journey Workflow for {activeRide.vehicleCategory || activeRide.serviceType} — Commercial dispatch &amp; payments disabled
                </div>
              </div>
            </div>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: '800',
                padding: '0.2rem 0.65rem',
                borderRadius: '999px',
                backgroundColor: '#dbeafe',
                color: '#1d4ed8',
                border: '1px solid #bfdbfe',
                textTransform: 'uppercase',
              }}
            >
              Interactive Simulation
            </span>
          </div>

          {/* Interactive Simulation Progression Controls */}
          {!['COMPLETED', 'CANCELLED'].includes(activeRide.status) && onAdvanceSimulatedStatus && (
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: '700', color: '#1e40af', textTransform: 'uppercase', marginBottom: '0.45rem' }}>
                Simulate Driver &amp; Journey Lifecycle:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {activeRide.status === 'REQUESTED' && (
                  <button
                    type="button"
                    id="btn-sim-assign-driver"
                    onClick={() => onAdvanceSimulatedStatus('ACCEPTED')}
                    style={{
                      padding: '0.45rem 0.85rem',
                      fontSize: '0.82rem',
                      fontWeight: '700',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid #3b82f6',
                      backgroundColor: '#ffffff',
                      color: '#1d4ed8',
                      cursor: 'pointer',
                    }}
                  >
                    1. 🚗 Simulate Partner Match &amp; Acceptance →
                  </button>
                )}

                {activeRide.status === 'ACCEPTED' && (
                  <button
                    type="button"
                    id="btn-sim-driver-arriving"
                    onClick={() => onAdvanceSimulatedStatus('ARRIVING')}
                    style={{
                      padding: '0.45rem 0.85rem',
                      fontSize: '0.82rem',
                      fontWeight: '700',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid #d97706',
                      backgroundColor: '#fffbeb',
                      color: '#b45309',
                      cursor: 'pointer',
                    }}
                  >
                    2. 📍 Simulate Driver Arriving At Pickup →
                  </button>
                )}

                {activeRide.status === 'ARRIVING' && (
                  <button
                    type="button"
                    id="btn-sim-start-trip"
                    onClick={() => onAdvanceSimulatedStatus('IN_PROGRESS')}
                    style={{
                      padding: '0.45rem 0.85rem',
                      fontSize: '0.82rem',
                      fontWeight: '700',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid #059669',
                      backgroundColor: '#ecfdf5',
                      color: '#047857',
                      cursor: 'pointer',
                    }}
                  >
                    3. 🚀 Simulate Start Journey (OTP Confirmed) →
                  </button>
                )}

                {activeRide.status === 'IN_PROGRESS' && (
                  <button
                    type="button"
                    id="btn-sim-complete-trip"
                    onClick={() => onAdvanceSimulatedStatus('COMPLETED')}
                    style={{
                      padding: '0.45rem 0.85rem',
                      fontSize: '0.82rem',
                      fontWeight: '700',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid #16a34a',
                      backgroundColor: '#dcfce7',
                      color: '#15803d',
                      cursor: 'pointer',
                    }}
                  >
                    4. 🏁 Simulate Trip Completion &amp; Bill Generation →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
      {/* Real-time Connection Exhaustion Alert */}
      {socketExhausted && (
        <div
          id="socket-reconnect-exhausted-banner"
          role="alert"
          style={{
            padding: '0.85rem 1.15rem',
            backgroundColor: 'rgba(239, 68, 68, 0.08)',
            border: '1.5px solid var(--color-danger)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--color-danger)',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginBottom: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span>⚠️</span>
            <span>
              Real-time connection was lost after repeated attempts. Live tracking updates are paused; background REST recovery remains active.
            </span>
          </div>
          {onRetrySocket && (
            <button
              id="retry-socket-connection-btn"
              type="button"
              onClick={onRetrySocket}
              className="btn-secondary"
              style={{
                fontSize: '0.8rem',
                padding: '0.35rem 0.75rem',
                minHeight: '36px',
                borderColor: 'var(--color-danger)',
                color: 'var(--color-danger)',
                fontWeight: '700',
              }}
            >
              🔄 Reconnect Real-Time
            </button>
          )}
        </div>
      )}

      {/* ── Top Header: Status, Ref ID, Fare ── */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
          paddingBottom: '1.25rem',
          borderBottom: '1px solid var(--color-brand-border)',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.25rem 0.75rem',
                borderRadius: '999px',
                fontSize: '0.75rem',
                fontWeight: '800',
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                backgroundColor: isCancelled
                  ? 'var(--color-danger-bg)'
                  : isCompleted
                  ? 'var(--color-success-bg)'
                  : activeRide.status === 'ARRIVING' || activeRide.status === 'IN_PROGRESS'
                  ? 'var(--color-warning-bg)'
                  : 'var(--color-brand-primary-light)',
                color: isCancelled
                  ? 'var(--color-danger)'
                  : isCompleted
                  ? 'var(--color-success)'
                  : activeRide.status === 'ARRIVING' || activeRide.status === 'IN_PROGRESS'
                  ? 'var(--color-warning)'
                  : 'var(--color-brand-primary)',
                border: `1px solid ${
                  isCancelled
                    ? '#fecaca'
                    : isCompleted
                    ? '#bbf7d0'
                    : activeRide.status === 'ARRIVING' || activeRide.status === 'IN_PROGRESS'
                    ? '#fde68a'
                    : 'var(--color-brand-primary)'
                }`,
              }}
            >
              <span>{isCancelled ? '✕' : isCompleted ? '✓' : '●'}</span>
              <span>STATUS: {activeRide.status}</span>
            </span>

            {/* Connection Health Indicator */}
            <div
              id="socket-connection-badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.72rem',
                padding: '0.25rem 0.65rem',
                borderRadius: '999px',
                backgroundColor: socketConnected ? 'var(--color-success-bg)' : 'var(--color-bg-subtle)',
                border: `1px solid ${socketConnected ? '#bbf7d0' : 'var(--color-brand-border)'}`,
                color: socketConnected ? 'var(--color-success)' : 'var(--color-text-muted)',
                fontWeight: '700',
              }}
              title={
                socketConnected
                  ? 'Connected via Socket.IO for real-time status and telemetry'
                  : 'Operating via REST polling fallback'
              }
            >
              <span style={{ fontSize: '0.65rem' }}>{socketConnected ? '🟢' : '⚡'}</span>
              <span>{socketConnected ? 'Socket.IO Real-Time' : 'REST Fallback Sync'}</span>
            </div>
          </div>

          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(1.25rem, 3.5vw, 1.6rem)',
              fontWeight: '800',
              color: 'var(--color-text-primary)',
              margin: '0 0 0.25rem 0',
            }}
          >
            Ride #{String(activeRide.id).slice(-6).toUpperCase()}
          </h2>

          <p style={{ fontSize: '0.825rem', color: 'var(--color-text-muted)', margin: 0 }}>
            Booked on {new Date(activeRide.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </p>
        </div>

        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
            {isCompleted ? 'Trip Fare (Estimate)' : 'Estimated Fare'}
          </div>
          <div
            style={{
              fontSize: 'clamp(1.75rem, 4vw, 2.25rem)',
              fontWeight: '800',
              color: 'var(--color-brand-primary)',
              fontFamily: 'var(--font-heading)',
              lineHeight: 1.15,
            }}
          >
            ₹{isCompleted ? (activeRide.actualFare || activeRide.estimatedFare) : activeRide.estimatedFare}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', fontWeight: '500' }}>
            {activeRide.estimatedDistance} km • ~{activeRide.estimatedDuration} mins (Est.)
          </div>
        </div>
      </div>

      {/* ── Lifecycle Stepper ── */}
      <div
        id="ride-lifecycle-stepper"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: '0.5rem',
          padding: '0.85rem 1rem',
          backgroundColor: '#ffffff',
          borderRadius: 'var(--radius-lg)',
          border: '1.5px solid var(--color-brand-border)',
          marginBottom: '1.5rem',
          fontSize: '0.75rem',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {[
          { key: 'REQUESTED', label: '1. Requested' },
          { key: 'MATCHING', label: '2. Matching' },
          { key: 'ACCEPTED', label: '3. Accepted' },
          { key: 'ARRIVING', label: '4. Arriving' },
          { key: 'IN_PROGRESS', label: '5. In Progress' },
          { key: 'COMPLETED', label: '6. Completed' },
        ].map((step) => {
          const order = ['REQUESTED', 'MATCHING', 'ACCEPTED', 'ARRIVING', 'IN_PROGRESS', 'COMPLETED'];
          const currentIndex = order.indexOf(activeRide.status);
          const stepIndex = order.indexOf(step.key);
          const isCurrent = step.key === activeRide.status;
          const isPassed = !isCancelled && stepIndex < currentIndex;

          return (
            <div
              key={step.key}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontWeight: isCurrent ? '800' : isPassed ? '700' : '500',
                color: isCancelled
                  ? 'var(--color-text-muted)'
                  : isCurrent
                  ? 'var(--color-brand-primary)'
                  : isPassed
                  ? 'var(--color-success)'
                  : 'var(--color-text-muted)',
                whiteSpace: 'nowrap',
              }}
            >
              <span>{isPassed ? '✓' : isCurrent ? '●' : '○'}</span>
              <span>{step.label}</span>
            </div>
          );
        })}
      </div>

      {/* ── Interactive Live Ride Tracking Map ── */}
      <div
        id="active-ride-map-card"
        style={{
          marginBottom: '1.5rem',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
          border: '1.5px solid var(--color-brand-border)',
          boxShadow: 'var(--shadow-sm)',
          backgroundColor: '#ffffff',
        }}
      >
        {/* Live Map Header Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.65rem 1rem',
            backgroundColor: 'var(--color-bg-subtle)',
            borderBottom: '1px solid var(--color-brand-border)',
            fontSize: '0.78rem',
            fontWeight: '700',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span>🗺️ Live Ride Route</span>
            {isAssigned && driverLocation?.latitude == null && (
              <span
                id="awaiting-driver-gps-badge"
                style={{
                  padding: '0.15rem 0.55rem',
                  backgroundColor: 'var(--color-warning-bg)',
                  color: 'var(--color-warning)',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid #fde68a',
                  fontSize: '0.72rem',
                  fontWeight: '700',
                }}
              >
                ⏳ Awaiting driver GPS
              </span>
            )}
            {isAssigned && driverLocation?.latitude != null && isTelemetryStale && (
              <span
                id="map-stale-telemetry-badge"
                style={{
                  padding: '0.15rem 0.55rem',
                  backgroundColor: 'var(--color-warning-bg)',
                  color: 'var(--color-warning)',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid #fde68a',
                  fontSize: '0.72rem',
                  fontWeight: '700',
                }}
              >
                ⚠️ Stale GPS (&gt;45s)
              </span>
            )}
          </div>
          <div
            style={{
              fontSize: '0.7rem',
              color: 'var(--color-text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
          >
            <span style={{ color: '#d97706', fontWeight: '800' }}>[DEMO / SIMULATED LOCATION]</span>
            <span>• OpenStreetMap</span>
          </div>
        </div>

        <BookingMapView
          pickupCoords={
            activeRide.pickup?.latitude != null && activeRide.pickup?.longitude != null
              ? { lat: activeRide.pickup.latitude, lon: activeRide.pickup.longitude }
              : null
          }
          destCoords={
            activeRide.destination?.latitude != null && activeRide.destination?.longitude != null
              ? { lat: activeRide.destination.latitude, lon: activeRide.destination.longitude }
              : null
          }
          driverCoords={driverLocation}
          isDriverStale={isTelemetryStale}
          rideStatus={activeRide.status}
          driverTooltipHtml={formatDriverMapTooltip({
            driver: activeRide.matchedDriver,
            assignedVehicle: activeRide.assignedVehicle,
            driverLocation,
            isStale: isTelemetryStale,
            isDemoMode: true,
          })}
          height="responsive"
          isDemoMode={true}
        />
      </div>

      {/* ── Lifecycle Banners ── */}

      {/* 1. SCHEDULED BANNER */}
      {activeRide.status === 'SCHEDULED' && (
        <div
          id="scheduled-status-banner"
          style={{
            padding: '1.25rem',
            backgroundColor: 'var(--color-brand-primary-light)',
            border: '1.5px solid var(--color-brand-primary)',
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '1rem',
          }}
        >
          <div style={{ fontSize: '2rem' }}>📅</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: '800', fontSize: '1.05rem', color: 'var(--color-brand-primary)', marginBottom: '0.35rem' }}>
              Scheduled Reservation Confirmed
            </div>
            <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', margin: '0 0 0.65rem 0', lineHeight: '1.4' }}>
              Pickup is scheduled for <strong>{new Date(activeRide.scheduledPickupTime).toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'short' })}</strong>.
            </p>
            <div
              style={{
                fontSize: '0.8rem',
                color: 'var(--color-warning)',
                backgroundColor: 'var(--color-warning-bg)',
                padding: '0.65rem 0.85rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid #fde68a',
                lineHeight: '1.4',
              }}
            >
              ℹ️ <strong>Dispatch Notice:</strong> Platform matching initiates ~15 minutes before departure. You may also start searching for an available driver now.
            </div>

            {scheduleMatchError && (
              <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: 'var(--color-danger)', fontWeight: '600' }}>
                ⚠️ {scheduleMatchError}
              </div>
            )}

            <div style={{ marginTop: '0.85rem' }}>
              <button
                id="btn-match-scheduled-now"
                type="button"
                onClick={onInitiateScheduledMatching}
                disabled={scheduleMatchLoading}
                className="btn-primary"
                style={{
                  fontSize: '0.85rem',
                  padding: '0.5rem 1rem',
                  minHeight: '40px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                {scheduleMatchLoading ? 'Searching Drivers…' : '⚡ Find Driver Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. REQUESTED BANNER */}
      {activeRide.status === 'REQUESTED' && (
        <div
          style={{
            padding: '1.25rem',
            backgroundColor: 'var(--color-bg-subtle)',
            border: '1.5px solid var(--color-brand-border-strong)',
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div style={{ fontSize: '1.75rem' }}>⏳</div>
          <div>
            <div style={{ fontWeight: '800', fontSize: '1rem', color: 'var(--color-text-primary)' }}>
              Ride Request Logged — Queued for Dispatch
            </div>
            <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
              Preparing dispatch algorithm to evaluate nearby verified fleet drivers.
            </div>
          </div>
        </div>
      )}

      {/* 3. MATCHING & RECOVERY BANNER */}
      {activeRide.status === 'MATCHING' && (
        <div style={{ marginBottom: '1.5rem' }}>
          <div
            id="matching-status-banner"
            style={{
              padding: '1.25rem',
              backgroundColor: recoveryData?.recoveryState === 'RETRYING' ? 'var(--color-warning-bg)' : 'var(--color-brand-primary-light)',
              border: `1.5px solid ${recoveryData?.recoveryState === 'RETRYING' ? '#fde68a' : 'var(--color-brand-primary)'}`,
              borderRadius: 'var(--radius-lg)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '1rem',
            }}
          >
            <div style={{ fontSize: '2rem' }}>
              {recoveryData?.recoveryState === 'RETRYING' ? '🛡️' : '📡'}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.35rem' }}>
                <div
                  style={{
                    fontWeight: '800',
                    fontSize: '1.05rem',
                    color: recoveryData?.recoveryState === 'RETRYING' ? 'var(--color-warning)' : 'var(--color-brand-primary)',
                  }}
                >
                  {recoveryData?.recoveryState === 'RETRYING'
                    ? 'Your first option was unavailable. MOVEX is looking for another option.'
                    : recoveryData?.recoveryState === 'ALTERNATIVES_OFFERED'
                    ? 'No nearby drivers are currently available for this category.'
                    : recoveryData?.recoveryState === 'EXHAUSTED'
                    ? 'Maximum matching attempts reached.'
                    : `Finding an available ${activeRide.vehicleCategory} driver…`}
                </div>

                {/* Attempt Counters */}
                <div style={{ display: 'flex', gap: '0.4rem', fontSize: '0.75rem' }}>
                  <span
                    style={{
                      padding: '0.2rem 0.6rem',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: '#ffffff',
                      color: 'var(--color-text-secondary)',
                      border: '1px solid var(--color-brand-border)',
                      fontWeight: '700',
                    }}
                  >
                    Matching Attempt: {recoveryData?.matchingAttempts || activeRide.matchingAttempts || 1}/3
                  </span>
                  {(recoveryData?.recoveryAttempts > 0 || activeRide.recoveryAttempts > 0) && (
                    <span
                      style={{
                        padding: '0.2rem 0.6rem',
                        borderRadius: 'var(--radius-sm)',
                        backgroundColor: 'var(--color-warning-bg)',
                        color: 'var(--color-warning)',
                        border: '1px solid #fde68a',
                        fontWeight: '800',
                      }}
                    >
                      Recovery: {recoveryData?.recoveryAttempts || activeRide.recoveryAttempts}/3
                    </span>
                  )}
                </div>
              </div>

              <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', margin: '0 0 0.5rem 0', lineHeight: '1.4' }}>
                {recoveryData?.recoveryState === 'RETRYING'
                  ? 'Re-evaluating eligible fleet candidates with boosted reliability weighting (35% reliability, 40% proximity, 25% rating).'
                  : recoveryData?.decision?.reason ||
                    'Evaluating available drivers using deterministic rule scoring (60% proximity, 25% rating, 15% reliability).'}
              </p>

              {/* Manual Re-evaluate Button */}
              {(!recoveryData?.availableAlternatives || recoveryData?.availableAlternatives.length === 0) && (
                <div style={{ marginTop: '0.85rem', display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    id="btn-passenger-recover"
                    type="button"
                    onClick={onTriggerRecovery}
                    disabled={isRetrying}
                    className="btn-secondary"
                    style={{
                      padding: '0.45rem 1rem',
                      fontSize: '0.85rem',
                      minHeight: '38px',
                    }}
                  >
                    {isRetrying ? 'Evaluating Candidates…' : '🔄 Re-evaluate Drivers'}
                  </button>
                  <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                    Trigger deterministic matching pass
                  </span>
                </div>
              )}

              {recoveryError && (
                <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: 'var(--color-danger)', fontWeight: '600' }}>
                  ⚠️ {recoveryError}
                </div>
              )}
            </div>
          </div>

          {/* Alternatives Component */}
          {recoveryData?.availableAlternatives && recoveryData.availableAlternatives.length > 0 && (
            <div style={{ marginTop: '1rem' }}>
              <RecoveryOptions
                alternatives={recoveryData.availableAlternatives}
                recoveryState={recoveryData.recoveryState}
                matchingAttempts={recoveryData.matchingAttempts}
                recoveryAttempts={recoveryData.recoveryAttempts}
                onRetry={onTriggerRecovery}
                onSwitchCategory={onSwitchCategory}
                isRetrying={isRetrying}
              />
            </div>
          )}
        </div>
      )}

      {/* 4. ACTIVE TRIP PROGRESS CONSOLE (ACCEPTED, ARRIVING, IN_PROGRESS, COMPLETED) */}
      {isAssigned && (
        <div
          id="active-ride-realtime-card"
          style={{
            padding: '1.5rem',
            backgroundColor:
              isCompleted
                ? 'var(--color-success-bg)'
                : activeRide.status === 'IN_PROGRESS'
                ? 'var(--color-brand-primary-light)'
                : activeRide.status === 'ARRIVING'
                ? 'var(--color-warning-bg)'
                : 'var(--color-bg-subtle)',
            border: `1.5px solid ${
              isCompleted
                ? '#bbf7d0'
                : activeRide.status === 'IN_PROGRESS'
                ? 'var(--color-brand-primary)'
                : activeRide.status === 'ARRIVING'
                ? '#fde68a'
                : 'var(--color-brand-border-strong)'
            }`,
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.5rem',
          }}
        >
          {/* Header Status Bar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <span style={{ fontSize: '2rem' }}>
              {isCompleted
                ? '🏁'
                : activeRide.status === 'IN_PROGRESS'
                ? '🚗'
                : activeRide.status === 'ARRIVING'
                ? '🚖'
                : '🟢'}
            </span>
            <div>
              <div
                id="realtime-status-heading"
                style={{
                  fontWeight: '800',
                  fontSize: '1.2rem',
                  color:
                    isCompleted
                      ? 'var(--color-success)'
                      : activeRide.status === 'IN_PROGRESS'
                      ? 'var(--color-brand-primary)'
                      : activeRide.status === 'ARRIVING'
                      ? 'var(--color-warning)'
                      : 'var(--color-text-primary)',
                }}
              >
                {activeRide.status === 'ACCEPTED' && 'Driver Confirmed & Assigned'}
                {activeRide.status === 'ARRIVING' && 'Driver Is On The Way'}
                {activeRide.status === 'IN_PROGRESS' && 'Trip In Progress'}
                {isCompleted && 'Journey Completed Successfully'}
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginTop: '0.15rem' }}>
                {activeRide.status === 'ACCEPTED' && 'Your driver is preparing to head towards your pickup location.'}
                {activeRide.status === 'ARRIVING' && 'Driver is en route to your designated pickup point.'}
                {activeRide.status === 'IN_PROGRESS' && 'Travelling towards your destination. Have a safe journey!'}
                {isCompleted && `Journey completed. Estimated fare: ₹${activeRide.actualFare || activeRide.estimatedFare} (Demo trip — no payment processed)`}
              </div>
            </div>
          </div>

          {/* Assigned Driver & Vehicle Details */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '1rem',
              padding: '1.25rem',
              backgroundColor: '#ffffff',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-brand-border)',
              marginBottom: '1.25rem',
            }}
          >
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                Driver Partner
              </div>
              <div style={{ fontWeight: '800', fontSize: '1.05rem', color: 'var(--color-text-primary)', marginTop: '0.2rem' }}>
                👨‍✈️ {activeRide.assignedDriver?.name || activeRide.driver?.name || 'MOVEX Fleet Partner'}
              </div>
              {(activeRide.assignedDriver?.phone || activeRide.driver?.phone) && (
                <a
                  href={`tel:${activeRide.assignedDriver?.phone || activeRide.driver?.phone}`}
                  style={{
                    fontSize: '0.85rem',
                    color: 'var(--color-brand-primary)',
                    fontWeight: '700',
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    marginTop: '0.2rem',
                  }}
                >
                  📞 {activeRide.assignedDriver?.phone || activeRide.driver?.phone}
                </a>
              )}
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                Assigned Vehicle
              </div>
              <div style={{ fontWeight: '800', fontSize: '1.05rem', color: 'var(--color-brand-dark)', marginTop: '0.2rem' }}>
                {activeRide.assignedDriver?.vehicleNumber || activeRide.driver?.vehicleNumber || activeRide.assignedVehicle || 'Assigned Fleet Vehicle'}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                Class: <strong>{activeRide.vehicleCategory}</strong>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                Partner Rating
              </div>
              <div style={{ fontWeight: '800', fontSize: '1.05rem', color: 'var(--color-warning)', marginTop: '0.2rem' }}>
                ⭐ {Number(activeRide.assignedDriver?.rating || activeRide.driver?.rating || 5).toFixed(1)} / 5.0
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--color-success)', fontWeight: '700' }}>
                ✓ Verified MOVEX Driver
              </div>
            </div>
          </div>

          {/* Parcel Delivery Details & Authorized Contacts */}
          {activeRide.serviceType === 'PARCEL' && activeRide.parcelDetails && (
            <div
              id="passenger-parcel-contacts-card"
              style={{
                padding: '1.15rem',
                backgroundColor: '#ffffff',
                borderRadius: 'var(--radius-md)',
                border: '1.5px solid var(--color-brand-border)',
                marginBottom: '1.25rem',
                fontSize: '0.85rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                <span style={{ fontSize: '1.25rem' }}>📦</span>
                <strong style={{ color: 'var(--color-text-primary)', fontSize: '0.95rem' }}>
                  Parcel Manifest & Contacts
                </strong>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <div style={{ padding: '0.65rem', backgroundColor: 'var(--color-bg-subtle)', borderRadius: 'var(--radius-sm)' }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                    Sender
                  </div>
                  <div style={{ fontWeight: '700', color: 'var(--color-text-primary)', marginTop: '0.15rem' }}>
                    {activeRide.parcelDetails.sender?.name}
                  </div>
                  {activeRide.parcelDetails.sender?.phone && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--color-brand-primary)' }}>
                      📞 {activeRide.parcelDetails.sender.phone}
                    </div>
                  )}
                </div>

                <div style={{ padding: '0.65rem', backgroundColor: 'var(--color-bg-subtle)', borderRadius: 'var(--radius-sm)' }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                    Receiver
                  </div>
                  <div style={{ fontWeight: '700', color: 'var(--color-text-primary)', marginTop: '0.15rem' }}>
                    {activeRide.parcelDetails.receiver?.name}
                  </div>
                  {activeRide.parcelDetails.receiver?.phone && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--color-brand-secondary)' }}>
                      📞 {activeRide.parcelDetails.receiver.phone}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                <span>Category: <strong>{activeRide.parcelDetails.parcelCategory}</strong></span>
                <span>Weight: <strong>{activeRide.parcelDetails.weightKg ? `${activeRide.parcelDetails.weightKg} kg` : 'Standard'}</strong></span>
                <span>Dimensions: <strong>{activeRide.parcelDetails.dimensions || activeRide.parcelDetails.packageSize}</strong></span>
              </div>
              {activeRide.parcelDetails.deliveryInstructions && (
                <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', fontStyle: 'italic', marginTop: '0.35rem' }}>
                  Instructions: "{activeRide.parcelDetails.deliveryInstructions}"
                </div>
              )}
            </div>
          )}

          {/* Room Shifting Logistics & Access Details */}
          {activeRide.serviceType === 'ROOM_SHIFTING' && activeRide.shiftingDetails && (
            <div
              id="passenger-shifting-contacts-card"
              style={{
                padding: '1.15rem',
                backgroundColor: '#ffffff',
                borderRadius: 'var(--radius-md)',
                border: '1.5px solid var(--color-brand-border)',
                marginBottom: '1.25rem',
                fontSize: '0.85rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                <span style={{ fontSize: '1.25rem' }}>🚚</span>
                <strong style={{ color: 'var(--color-text-primary)', fontSize: '0.95rem' }}>
                  Room Shifting Details ({activeRide.shiftingDetails.shiftingType})
                </strong>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <div style={{ padding: '0.65rem', backgroundColor: 'var(--color-bg-subtle)', borderRadius: 'var(--radius-sm)' }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                    Pickup Access
                  </div>
                  <div style={{ fontWeight: '700', marginTop: '0.15rem' }}>
                    Floor {activeRide.shiftingDetails.pickupFloor} ({activeRide.shiftingDetails.pickupHasLift ? '🛗 Lift Available' : '⚠️ No Lift'})
                  </div>
                  {activeRide.shiftingDetails.pickupContact?.name && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '0.2rem' }}>
                      Contact: {activeRide.shiftingDetails.pickupContact.name} ({activeRide.shiftingDetails.pickupContact.phone})
                    </div>
                  )}
                </div>

                <div style={{ padding: '0.65rem', backgroundColor: 'var(--color-bg-subtle)', borderRadius: 'var(--radius-sm)' }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                    Drop Access
                  </div>
                  <div style={{ fontWeight: '700', marginTop: '0.15rem' }}>
                    Floor {activeRide.shiftingDetails.deliveryFloor} ({activeRide.shiftingDetails.deliveryHasLift ? '🛗 Lift Available' : '⚠️ No Lift'})
                  </div>
                  {activeRide.shiftingDetails.deliveryContact?.name && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '0.2rem' }}>
                      Contact: {activeRide.shiftingDetails.deliveryContact.name} ({activeRide.shiftingDetails.deliveryContact.phone})
                    </div>
                  )}
                </div>
              </div>

              {activeRide.shiftingDetails.itemsChecklist?.length > 0 && (
                <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginBottom: '0.35rem' }}>
                  <strong>Inventory:</strong> {activeRide.shiftingDetails.itemsChecklist.join(', ')}
                </div>
              )}
              {activeRide.shiftingDetails.customerInstructions && (
                <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                  Instructions: "{activeRide.shiftingDetails.customerInstructions}"
                </div>
              )}
            </div>
          )}

          {/* Carpooling Commuter & Cost-Sharing Details */}
          {activeRide.carpoolingDetails && (
            <div
              id="passenger-carpooling-details-card"
              style={{
                padding: '1.15rem',
                backgroundColor: '#f0fdf4',
                borderRadius: 'var(--radius-md)',
                border: '1.5px solid #bbf7d0',
                marginBottom: '1.25rem',
                fontSize: '0.85rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                <span style={{ fontSize: '1.25rem' }}>🤝</span>
                <strong style={{ color: '#166534', fontSize: '0.95rem' }}>
                  Carpooling Corridor &amp; Seat Details
                </strong>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', marginBottom: '0.5rem' }}>
                <div style={{ padding: '0.65rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-sm)', border: '1px solid #dcfce7' }}>
                  <div style={{ fontSize: '0.72rem', color: '#15803d', textTransform: 'uppercase', fontWeight: '700' }}>
                    Commuter Corridor
                  </div>
                  <div style={{ fontWeight: '700', color: '#166534', marginTop: '0.15rem' }}>
                    {activeRide.carpoolingDetails.commuterCorridor}
                  </div>
                </div>

                <div style={{ padding: '0.65rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-sm)', border: '1px solid #dcfce7' }}>
                  <div style={{ fontSize: '0.72rem', color: '#15803d', textTransform: 'uppercase', fontWeight: '700' }}>
                    Reserved Seats &amp; Rate Cap
                  </div>
                  <div style={{ fontWeight: '700', color: '#166534', marginTop: '0.15rem' }}>
                    {activeRide.carpoolingDetails.seatsRequested} Seat(s) • Max ₹5/km/seat
                  </div>
                </div>
              </div>

              <div style={{ fontSize: '0.76rem', color: '#15803d' }}>
                ⚖️ <strong>Regulatory Notice:</strong> Non-commercial carpooling under Aggregator Guidelines 2020.
              </div>
            </div>
          )}

          {/* Intercity Highway Route Details */}
          {activeRide.intercityDetails && (
            <div
              id="passenger-intercity-details-card"
              style={{
                padding: '1.15rem',
                backgroundColor: '#eff6ff',
                borderRadius: 'var(--radius-md)',
                border: '1.5px solid #bfdbfe',
                marginBottom: '1.25rem',
                fontSize: '0.85rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                <span style={{ fontSize: '1.25rem' }}>🛣️</span>
                <strong style={{ color: '#1e40af', fontSize: '0.95rem' }}>
                  Intercity Highway Corridor
                </strong>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                <div style={{ padding: '0.65rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-sm)', border: '1px solid #dbeafe' }}>
                  <div style={{ fontSize: '0.72rem', color: '#1d4ed8', textTransform: 'uppercase', fontWeight: '700' }}>
                    Highway Route
                  </div>
                  <div style={{ fontWeight: '700', color: '#1e40af', marginTop: '0.15rem' }}>
                    {activeRide.intercityDetails.originCity || 'Indore'} ➔ {activeRide.intercityDetails.destCity || 'Bhopal'} ({activeRide.intercityDetails.tripType === 'ROUND_TRIP' ? 'Round-Trip' : 'One-Way'})
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Live Telemetry Proximity Console (Textual Tracking Panel) */}
          <div
            id="passenger-live-telemetry"
            style={{
              padding: '1.15rem',
              backgroundColor: '#ffffff',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-brand-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: '800', textTransform: 'uppercase', color: 'var(--color-brand-primary)', letterSpacing: '0.04em' }}>
                📡 Driver Location {isTelemetryStale || !socketConnected || socketExhausted ? '(Signal Stale / Reconnecting)' : '& Live Telemetry'}
              </div>

              {driverLocation?.latitude != null ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {socketExhausted ? (
                    <span
                      id="socket-exhausted-badge"
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: '800',
                        backgroundColor: 'var(--color-danger-bg)',
                        color: 'var(--color-danger)',
                        border: '1px solid #fecaca',
                        borderRadius: 'var(--radius-sm)',
                        padding: '0.15rem 0.5rem',
                      }}
                    >
                      ⚠️ Connection Exhausted
                    </span>
                  ) : !socketConnected ? (
                    <span
                      id="socket-reconnecting-badge"
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: '800',
                        backgroundColor: 'var(--color-warning-bg)',
                        color: 'var(--color-warning)',
                        border: '1px solid #fde68a',
                        borderRadius: 'var(--radius-sm)',
                        padding: '0.15rem 0.5rem',
                      }}
                    >
                      🟡 Reconnecting Stream…
                    </span>
                  ) : isTelemetryStale ? (
                    <span
                      id="stale-telemetry-badge"
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: '800',
                        backgroundColor: 'var(--color-warning-bg)',
                        color: 'var(--color-warning)',
                        border: '1px solid #fde68a',
                        borderRadius: 'var(--radius-sm)',
                        padding: '0.15rem 0.5rem',
                      }}
                    >
                      ⚠️ Telemetry Stale (&gt;45s ago)
                    </span>
                  ) : (
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: '700',
                        backgroundColor: 'var(--color-success-bg)',
                        color: 'var(--color-success)',
                        border: '1px solid #bbf7d0',
                        borderRadius: 'var(--radius-sm)',
                        padding: '0.15rem 0.5rem',
                      }}
                    >
                      🟢 Signal Active
                    </span>
                  )}
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                    Last Signal: {driverLocation.updatedAt ? new Date(driverLocation.updatedAt).toLocaleTimeString() : 'Awaiting fix'}
                  </div>
                </div>
              ) : (
                <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                  Awaiting initial GPS packet from driver…
                </span>
              )}
            </div>

            {driverLocation?.latitude != null ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-primary)' }}>
                    Coordinates:{' '}
                    <strong>
                      Lat {driverLocation.latitude.toFixed(4)}, Lon {driverLocation.longitude.toFixed(4)}
                    </strong>
                  </div>

                  {(activeRide.status === 'ACCEPTED' || activeRide.status === 'ARRIVING') && (
                    <div style={{ fontSize: '0.9rem', color: 'var(--color-brand-primary)', fontWeight: '800' }}>
                      Distance to Pickup:{' '}
                      {distanceToPickup != null ? `~${distanceToPickup} km` : 'Proximity calculating…'}{' '}
                      <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: '500' }}>
                        (Approximate)
                      </span>
                    </div>
                  )}

                  {activeRide.status === 'IN_PROGRESS' && (
                    <div style={{ fontSize: '0.9rem', color: 'var(--color-brand-primary)', fontWeight: '800' }}>
                      Remaining to Destination:{' '}
                      {distanceToDest != null ? `~${distanceToDest} km` : 'Proximity calculating…'}{' '}
                      <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: '500' }}>
                        (Approximate)
                      </span>
                    </div>
                  )}
                </div>

                {isTelemetryStale && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--color-warning)', marginTop: '0.4rem', lineHeight: '1.4' }}>
                    ℹ️ The driver device has not reported a location packet recently. Displaying last known coordinates until connection refreshes.
                  </div>
                )}

                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
                  * Straight-line distance. Road network paths, traffic conditions, and street geography may vary.
                </div>
              </div>
            ) : (
              <div style={{ fontSize: '0.825rem', color: 'var(--color-text-secondary)', fontStyle: 'italic', padding: '0.5rem 0' }}>
                Driver partner has accepted your ride and is starting their vehicle navigation system. Telemetry stream will activate shortly.
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. CANCELLED STATE NOTICE */}
      {isCancelled && (
        <div
          role="alert"
          style={{
            padding: '1.15rem 1.25rem',
            backgroundColor: 'var(--color-danger-bg)',
            border: '1.5px solid #fecaca',
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.5rem',
            color: 'var(--color-danger)',
          }}
        >
          <div style={{ fontWeight: '800', fontSize: '1rem', marginBottom: '0.25rem' }}>
            ⚠️ This Ride Request Has Been Cancelled
          </div>
          <div style={{ fontSize: '0.85rem' }}>
            Cancellation recorded at {activeRide.cancelledAt ? new Date(activeRide.cancelledAt).toLocaleTimeString() : 'recently'}.
          </div>
          {activeRide.cancellationReason && (
            <div style={{ marginTop: '0.35rem', fontSize: '0.825rem', fontWeight: '600' }}>
              Reason: {activeRide.cancellationReason}
            </div>
          )}
          {activeRide.cancelledBy && (
            <div style={{ fontSize: '0.78rem', marginTop: '0.2rem', color: 'var(--color-text-secondary)' }}>
              Cancelled by: {activeRide.cancelledBy}
            </div>
          )}
        </div>
      )}

      {/* Action / Cancellation Feedback Messages */}
      {cancelMessage && (
        <div
          role="status"
          style={{
            padding: '0.85rem 1rem',
            backgroundColor: 'var(--color-success-bg)',
            border: '1px solid #bbf7d0',
            color: 'var(--color-success)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.25rem',
            fontSize: '0.875rem',
            fontWeight: '700',
          }}
        >
          ✓ {cancelMessage}
        </div>
      )}

      {/* ── Route Details Card ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ padding: '1rem', backgroundColor: 'var(--color-bg-subtle)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700', marginBottom: '0.25rem' }}>
            📍 Pickup Location
          </div>
          <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-text-primary)' }}>
            {activeRide.pickup?.address}
          </div>
          {activeRide.pickup?.landmark && (
            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: '0.25rem' }}>
              🏛️ Landmark: {activeRide.pickup.landmark}
            </div>
          )}
          {activeRide.pickup?.instructions && (
            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: '0.2rem', fontStyle: 'italic' }}>
              📝 Note: {activeRide.pickup.instructions}
            </div>
          )}
        </div>

        <div style={{ padding: '1rem', backgroundColor: 'var(--color-bg-subtle)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700', marginBottom: '0.25rem' }}>
            🏁 Destination
          </div>
          <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-text-primary)' }}>
            {activeRide.destination?.address}
          </div>
          {activeRide.destination?.landmark && (
            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: '0.25rem' }}>
              🏛️ Landmark: {activeRide.destination.landmark}
            </div>
          )}
        </div>
      </div>

      {/* ── Metadata Bar ── */}
      <div
        style={{
          display: 'flex',
          gap: '0.75rem',
          alignItems: 'center',
          marginBottom: '1.75rem',
          fontSize: '0.85rem',
          color: 'var(--color-text-secondary)',
          flexWrap: 'wrap',
          padding: '0.65rem 0.85rem',
          backgroundColor: '#ffffff',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--color-brand-border)',
        }}
      >
        <span>Vehicle: <strong>{activeRide.vehicleCategory}</strong></span>
        <span>•</span>
        <span>
          Mode:{' '}
          <strong
            id="active-ride-service-mode"
            style={{
              color:
                activeRide.serviceMode === 'RURAL'
                  ? 'var(--color-warning)'
                  : activeRide.serviceMode === 'SMALL_TOWN'
                  ? 'var(--color-brand-primary)'
                  : 'var(--color-text-primary)',
            }}
          >
            {activeRide.serviceMode === 'RURAL'
              ? '🌾 Rural Area'
              : activeRide.serviceMode === 'SMALL_TOWN'
              ? '🏘️ Small Town'
              : '🏙️ City Area'}
          </strong>
        </span>
        <span>•</span>
        <span>
          Type:{' '}
          <strong
            id="active-ride-booking-type"
            style={{ color: activeRide.bookingType === 'SCHEDULED' ? 'var(--color-brand-primary)' : 'var(--color-text-primary)' }}
          >
            {activeRide.bookingType === 'SCHEDULED' ? '📅 Scheduled' : '⚡ Immediate'}
          </strong>
        </span>
        {activeRide.scheduledPickupTime && (
          <>
            <span>•</span>
            <span>
              Pickup: <strong>{new Date(activeRide.scheduledPickupTime).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</strong>
            </span>
          </>
        )}
        <span>•</span>
        <span>Ref ID: <code style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>{activeRide.id}</code></span>
      </div>

      {/* ── Action Buttons ── */}
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        {canCancel && (
          <button
            id="cancel-active-ride-btn"
            type="button"
            onClick={() => setShowCancelModal(true)}
            disabled={cancelling}
            className="btn-secondary"
            style={{
              borderColor: 'var(--color-danger)',
              color: 'var(--color-danger)',
              minHeight: '44px',
              padding: '0.75rem 1.25rem',
              fontWeight: '700',
            }}
          >
            {cancelling ? 'Cancelling…' : 'Cancel Ride Request'}
          </button>
        )}

        <button
          type="button"
          onClick={onBookAnother}
          className="btn-primary"
          style={{
            minHeight: '44px',
            padding: '0.75rem 1.5rem',
            fontSize: '0.95rem',
            fontWeight: '700',
          }}
        >
          {activeRide.isSimulatedDemo ? 'Plan Another Simulated Service Journey' : 'Book Another Ride'}
        </button>

        <Link
          to="/my-rides"
          className="btn-secondary"
          style={{
            minHeight: '44px',
            padding: '0.75rem 1.25rem',
            fontSize: '0.9rem',
            display: 'inline-flex',
            alignItems: 'center',
          }}
        >
          View My Rides History →
        </Link>
      </div>

      {/* ── Accessible In-App Cancellation Confirmation Modal ── */}
      <CancellationModal
        isOpen={showCancelModal}
        onClose={() => setShowCancelModal(false)}
        onConfirmCancel={handleConfirmCancel}
        cancelling={cancelling}
        cancelError={cancelError}
        rideRefId={activeRide.id}
      />
    </div>
  );
}

export default ActiveRideTracking;

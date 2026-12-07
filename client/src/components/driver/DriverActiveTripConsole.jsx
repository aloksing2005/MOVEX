/**
 * MOVEX — DriverActiveTripConsole (Phase 8.5)
 *
 * Dominant operational console for active journey execution:
 * - Elevated priority layout when a trip is active
 * - Authoritative lifecycle state machine (ACCEPTED -> ARRIVING -> IN_PROGRESS -> COMPLETED)
 * - Large, thumb-friendly primary progression action button (>= 48px height)
 * - Accessible in-app emergency cancellation flow
 * - Route waypoints, transparent fare, and scheduled pickup rules
 * - Real-time telemetry broadcasting and deterministic QA waypoint stepping
 */

import { useState } from 'react';

const isDev = Boolean(
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV) ||
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_ENABLE_DEV_TOOLS === 'true')
);

function DriverActiveTripConsole({
  activeTrip,
  socketConnected,
  advancingStatus,
  actionInProgress,
  lastStreamedTime,
  customLat,
  customLon,
  onAdvanceStatus,
  onOpenCancelModal,
  onDismissCompletedTrip,
  onStreamCurrentLocation,
  onSimulateStep,
}) {
  const [showDevControls, setShowDevControls] = useState(false);

  if (!activeTrip) return null;

  const isCompleted = activeTrip.status === 'COMPLETED';
  const isCancellable = ['ACCEPTED', 'ARRIVING'].includes(activeTrip.status);

  return (
    <div
      id="driver-active-trip-card"
      className="glass-card"
      style={{
        padding: '1.65rem',
        border: '1.5px solid #5eead4',
        borderTop: '4px solid #0d9488',
        background: '#ffffff',
        borderRadius: 'var(--radius-lg)',
        boxShadow: '0 12px 30px -8px rgba(13, 148, 136, 0.18)',
        marginBottom: '1.75rem',
      }}
    >
      {/* Header with Status Badge and Live Indicator */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          marginBottom: '1.25rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <span
            id="driver-trip-status-badge"
            style={{
              background:
                activeTrip.status === 'COMPLETED'
                  ? '#059669'
                  : activeTrip.status === 'IN_PROGRESS'
                  ? '#0d9488'
                  : activeTrip.status === 'ARRIVING'
                  ? '#d97706'
                  : '#4338ca',
              color: '#ffffff',
              fontWeight: '800',
              fontSize: '0.78rem',
              padding: '0.32rem 0.9rem',
              borderRadius: 'var(--radius-full)',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            {activeTrip.status === 'COMPLETED'
              ? '✓ COMPLETED'
              : activeTrip.status === 'IN_PROGRESS'
              ? '⚡ IN PROGRESS'
              : activeTrip.status === 'ARRIVING'
              ? '🚗 ARRIVING'
              : '✓ ACCEPTED'}
          </span>

          <span
            id="driver-socket-indicator"
            style={{
              fontSize: '0.75rem',
              fontWeight: '700',
              padding: '0.25rem 0.65rem',
              borderRadius: 'var(--radius-full)',
              background: socketConnected ? '#ecfdf5' : '#fffbeb',
              color: socketConnected ? '#047857' : '#b45309',
              border: `1px solid ${socketConnected ? '#a7f3d0' : '#fde68a'}`,
            }}
          >
            {socketConnected ? '● Live Telemetry Synced' : '○ REST Polling Fallback'}
          </span>
        </div>

        <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
          Ride ID: <strong style={{ color: 'var(--color-text-primary)' }}>#{String(activeTrip.id || '').slice(-8).toUpperCase()}</strong>
        </span>
      </div>

      {/* Lifecycle Progress Stepper */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '0.5rem',
          marginBottom: '1.35rem',
          padding: '0.9rem 1rem',
          background: '#f8fafc',
          borderRadius: 'var(--radius-md)',
          border: '1px solid #e2e8f0',
        }}
      >
        {[
          { key: 'ACCEPTED', label: '1. Accepted' },
          { key: 'ARRIVING', label: '2. Arriving' },
          { key: 'IN_PROGRESS', label: '3. In Progress' },
          { key: 'COMPLETED', label: '4. Completed' },
        ].map((step, idx) => {
          const order = ['ACCEPTED', 'ARRIVING', 'IN_PROGRESS', 'COMPLETED'];
          const currentIndex = order.indexOf(activeTrip.status);
          const stepIndex = idx;
          const isPast = stepIndex < currentIndex;
          const isCurrent = stepIndex === currentIndex;

          return (
            <div key={step.key} style={{ textAlign: 'center' }}>
              <div
                style={{
                  height: '5px',
                  borderRadius: '999px',
                  background: isCurrent
                    ? '#0d9488'
                    : isPast
                    ? '#5eead4'
                    : '#e2e8f0',
                  marginBottom: '0.45rem',
                }}
              />
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: isCurrent ? '800' : isPast ? '600' : '500',
                  color: isCurrent
                    ? '#0f766e'
                    : isPast
                    ? 'var(--color-text-primary)'
                    : 'var(--color-text-muted)',
                }}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Routing Details Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
          gap: '1.25rem',
          marginBottom: '1.15rem',
          padding: '1rem 1.25rem',
          background: '#f8fafc',
          borderRadius: 'var(--radius-md)',
          border: '1px solid #e2e8f0',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.74rem', color: '#047857', textTransform: 'uppercase', fontWeight: '700' }}>
            <span>📍 Pickup Point</span>
          </div>
          <div style={{ fontWeight: '700', fontSize: '0.96rem', marginTop: '0.3rem', color: 'var(--color-text-primary)' }}>
            {activeTrip.pickup?.address}
          </div>
          {activeTrip.pickup?.coordinates && (
            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
              Coordinates: [{activeTrip.pickup.coordinates[1].toFixed(4)}, {activeTrip.pickup.coordinates[0].toFixed(4)}]
            </div>
          )}
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.74rem', color: '#1d4ed8', textTransform: 'uppercase', fontWeight: '700' }}>
            <span>🏁 Destination</span>
          </div>
          <div style={{ fontWeight: '700', fontSize: '0.96rem', marginTop: '0.3rem', color: 'var(--color-text-primary)' }}>
            {activeTrip.destination?.address}
          </div>
          {activeTrip.destination?.coordinates && (
            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
              Coordinates: [{activeTrip.destination.coordinates[1].toFixed(4)}, {activeTrip.destination.coordinates[0].toFixed(4)}]
            </div>
          )}
        </div>
      </div>

      {/* Trip Fare & Vehicle Row */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '0.9rem 1.25rem',
          background: '#f0fdfa',
          border: '1px solid #ccfbf1',
          borderRadius: 'var(--radius-md)',
          marginBottom: '1.35rem',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div>
          <div style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Assigned Vehicle</div>
          <div style={{ fontWeight: '700', color: '#0f766e', fontSize: '0.94rem', marginTop: '0.15rem' }}>
            {activeTrip.vehicleCategory} Class — {activeTrip.assignedVehicle || 'Assigned'}
          </div>
        </div>

        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Estimated Fare</div>
          <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#0f766e', fontFamily: 'var(--font-heading)' }}>
            ₹{activeTrip.estimatedFare}
          </div>
        </div>
      </div>

      {/* Scheduled Pickup Banner */}
      {activeTrip.bookingType === 'SCHEDULED' && activeTrip.scheduledPickupTime && (
        <div
          id="driver-scheduled-trip-banner"
          style={{
            padding: '0.9rem 1.15rem',
            borderRadius: 'var(--radius-sm)',
            background: '#f5f3ff',
            border: '1px solid #ddd6fe',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            fontSize: '0.85rem',
            color: '#5b21b6',
          }}
        >
          <span style={{ fontSize: '1.35rem' }}>📅</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: '700' }}>
              Scheduled Ride Reservation
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: '0.15rem' }}>
              Pickup planned for: <strong>{new Date(activeTrip.scheduledPickupTime).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</strong>
            </div>
            <div
              id="driver-scheduled-timing-notice"
              style={{
                marginTop: '0.35rem',
                fontSize: '0.75rem',
                color: '#6d28d9',
              }}
            >
              ⏱ Progression Rule: Transition to Arriving / In-Progress is permitted within 30 minutes of scheduled pickup time.
            </div>
          </div>
        </div>
      )}

      {/* Authorized Parcel Delivery Contacts & Manifest Card */}
      {activeTrip.serviceType === 'PARCEL' && activeTrip.parcelDetails && (
        <div
          id="driver-parcel-contacts-card"
          style={{
            padding: '1.25rem',
            background: '#fffbeb',
            border: '1.5px solid #fde68a',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.35rem' }}>📦</span>
              <strong style={{ fontSize: '1rem', color: '#92400e' }}>Authorized Parcel Manifest & Contacts</strong>
            </div>
            <span style={{ fontSize: '0.72rem', background: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0', padding: '0.2rem 0.55rem', borderRadius: 'var(--radius-full)', fontWeight: '700' }}>
              ✓ Direct Dial Authorized
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '1rem', marginBottom: '1rem' }}>
            {/* Sender Contact */}
            <div style={{ padding: '0.9rem', background: '#ffffff', borderRadius: 'var(--radius-sm)', border: '1px solid #fde68a' }}>
              <div style={{ fontSize: '0.72rem', color: '#0f766e', textTransform: 'uppercase', fontWeight: '800', marginBottom: '0.35rem' }}>
                📤 Sender (Pickup Contact)
              </div>
              <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-text-primary)' }}>
                {activeTrip.parcelDetails.sender?.name}
              </div>
              {activeTrip.parcelDetails.sender?.phone ? (
                <div style={{ marginTop: '0.45rem' }}>
                  <a
                    href={`tel:${activeTrip.parcelDetails.sender.phone}`}
                    id="driver-call-sender-btn"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.4rem 0.75rem',
                      background: '#ecfdf5',
                      border: '1px solid #a7f3d0',
                      color: '#047857',
                      borderRadius: 'var(--radius-sm)',
                      fontWeight: '700',
                      fontSize: '0.85rem',
                      textDecoration: 'none',
                    }}
                  >
                    📞 Call {activeTrip.parcelDetails.sender.phone}
                  </a>
                </div>
              ) : (
                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
                  Contact phone not available
                </div>
              )}
            </div>

            {/* Receiver Contact */}
            <div style={{ padding: '0.9rem', background: '#ffffff', borderRadius: 'var(--radius-sm)', border: '1px solid #fde68a' }}>
              <div style={{ fontSize: '0.72rem', color: '#b45309', textTransform: 'uppercase', fontWeight: '800', marginBottom: '0.35rem' }}>
                📥 Receiver (Delivery Contact)
              </div>
              <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-text-primary)' }}>
                {activeTrip.parcelDetails.receiver?.name}
              </div>
              {activeTrip.parcelDetails.receiver?.phone ? (
                <div style={{ marginTop: '0.45rem' }}>
                  <a
                    href={`tel:${activeTrip.parcelDetails.receiver.phone}`}
                    id="driver-call-receiver-btn"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.4rem 0.75rem',
                      background: '#fffbeb',
                      border: '1px solid #fde68a',
                      color: '#b45309',
                      borderRadius: 'var(--radius-sm)',
                      fontWeight: '700',
                      fontSize: '0.85rem',
                      textDecoration: 'none',
                    }}
                  >
                    📞 Call {activeTrip.parcelDetails.receiver.phone}
                  </a>
                </div>
              ) : (
                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
                  Contact phone not available
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', fontSize: '0.8rem', color: 'var(--color-text-secondary)', paddingBottom: '0.5rem' }}>
            <span>Category: <strong>{activeTrip.parcelDetails.parcelCategory}</strong></span>
            <span>Weight: <strong>{activeTrip.parcelDetails.weightKg ? `${activeTrip.parcelDetails.weightKg} kg` : 'Standard'}</strong></span>
            <span>Dimensions: <strong>{activeTrip.parcelDetails.dimensions || activeTrip.parcelDetails.packageSize}</strong></span>
          </div>
          {activeTrip.parcelDetails.deliveryInstructions && (
            <div style={{ fontSize: '0.8rem', color: '#92400e', fontStyle: 'italic', marginTop: '0.35rem', fontWeight: '600' }}>
              Instructions: "{activeTrip.parcelDetails.deliveryInstructions}"
            </div>
          )}
        </div>
      )}

      {/* Authorized Room Shifting Logistics & Contacts Card */}
      {activeTrip.serviceType === 'ROOM_SHIFTING' && activeTrip.shiftingDetails && (
        <div
          id="driver-shifting-contacts-card"
          style={{
            padding: '1.25rem',
            background: '#eff6ff',
            border: '1.5px solid #bfdbfe',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.35rem' }}>🚚</span>
              <strong style={{ fontSize: '1rem', color: '#1d4ed8' }}>Room Shifting Logistics & Access</strong>
            </div>
            <span style={{ fontSize: '0.72rem', background: '#ffffff', border: '1px solid #bfdbfe', color: '#1d4ed8', padding: '0.2rem 0.55rem', borderRadius: 'var(--radius-full)', fontWeight: '700' }}>
              {activeTrip.shiftingDetails.shiftingType}
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
            <div style={{ padding: '0.9rem', background: '#ffffff', borderRadius: 'var(--radius-sm)', border: '1px solid #dbeafe' }}>
              <div style={{ fontSize: '0.72rem', color: '#1d4ed8', textTransform: 'uppercase', fontWeight: '800' }}>
                Pickup: Floor {activeTrip.shiftingDetails.pickupFloor}
              </div>
              <div style={{ fontSize: '0.8rem', fontWeight: '600', color: activeTrip.shiftingDetails.pickupHasLift ? '#047857' : '#b45309', marginTop: '0.15rem' }}>
                {activeTrip.shiftingDetails.pickupHasLift ? '🛗 Elevator Available' : '⚠️ No Elevator (Stairs)'}
              </div>
              {activeTrip.shiftingDetails.pickupContact?.name && (
                <div style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>
                  <div style={{ fontWeight: '600' }}>{activeTrip.shiftingDetails.pickupContact.name}</div>
                  {activeTrip.shiftingDetails.pickupContact.phone && (
                    <a href={`tel:${activeTrip.shiftingDetails.pickupContact.phone}`} style={{ color: '#0f766e', fontWeight: '700', textDecoration: 'none' }}>
                      📞 {activeTrip.shiftingDetails.pickupContact.phone}
                    </a>
                  )}
                </div>
              )}
            </div>

            <div style={{ padding: '0.9rem', background: '#ffffff', borderRadius: 'var(--radius-sm)', border: '1px solid #dbeafe' }}>
              <div style={{ fontSize: '0.72rem', color: '#b45309', textTransform: 'uppercase', fontWeight: '800' }}>
                Drop: Floor {activeTrip.shiftingDetails.deliveryFloor}
              </div>
              <div style={{ fontSize: '0.8rem', fontWeight: '600', color: activeTrip.shiftingDetails.deliveryHasLift ? '#047857' : '#b45309', marginTop: '0.15rem' }}>
                {activeTrip.shiftingDetails.deliveryHasLift ? '🛗 Elevator Available' : '⚠️ No Elevator (Stairs)'}
              </div>
              {activeTrip.shiftingDetails.deliveryContact?.name && (
                <div style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>
                  <div style={{ fontWeight: '600' }}>{activeTrip.shiftingDetails.deliveryContact.name}</div>
                  {activeTrip.shiftingDetails.deliveryContact.phone && (
                    <a href={`tel:${activeTrip.shiftingDetails.deliveryContact.phone}`} style={{ color: '#b45309', fontWeight: '700', textDecoration: 'none' }}>
                      📞 {activeTrip.shiftingDetails.deliveryContact.phone}
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          {activeTrip.shiftingDetails.itemsChecklist?.length > 0 && (
            <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginBottom: '0.4rem' }}>
              <strong>Items:</strong> {activeTrip.shiftingDetails.itemsChecklist.join(', ')}
            </div>
          )}
          {activeTrip.shiftingDetails.customerInstructions && (
            <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
              Notes: "{activeTrip.shiftingDetails.customerInstructions}"
            </div>
          )}
        </div>
      )}

      {/* Primary Trip Progression Controls */}
      <div style={{ marginBottom: '1.5rem' }}>
        <div style={{ fontSize: '0.76rem', fontWeight: '800', color: 'var(--color-text-muted)', marginBottom: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          Trip Progression Action:
        </div>

        {activeTrip.status === 'ACCEPTED' && (
          <button
            id="btn-status-arriving"
            type="button"
            disabled={advancingStatus}
            onClick={() => onAdvanceStatus('ARRIVING')}
            className="btn-primary"
            style={{
              width: '100%',
              justifyContent: 'center',
              padding: '0.95rem',
              minHeight: '48px',
              fontSize: '1rem',
              fontWeight: '800',
              background: 'linear-gradient(135deg, #f59e0b, #d97706)',
              boxShadow: '0 4px 16px rgba(245, 158, 11, 0.3)',
            }}
          >
            {advancingStatus ? 'Updating Status…' : '🚗 Mark Arriving (Heading to Pickup Point)'}
          </button>
        )}

        {activeTrip.status === 'ARRIVING' && (
          <button
            id="btn-status-in-progress"
            type="button"
            disabled={advancingStatus}
            onClick={() => onAdvanceStatus('IN_PROGRESS')}
            className="btn-primary"
            style={{
              width: '100%',
              justifyContent: 'center',
              padding: '0.95rem',
              minHeight: '48px',
              fontSize: '1rem',
              fontWeight: '800',
              background: 'linear-gradient(135deg, #00c9a7, #00a887)',
              boxShadow: '0 4px 16px rgba(0, 201, 167, 0.3)',
            }}
          >
            {advancingStatus ? 'Updating Status…' : '⚡ Start Journey (Passenger Picked Up)'}
          </button>
        )}

        {activeTrip.status === 'IN_PROGRESS' && (
          <button
            id="btn-status-completed"
            type="button"
            disabled={advancingStatus}
            onClick={() => onAdvanceStatus('COMPLETED')}
            className="btn-primary"
            style={{
              width: '100%',
              justifyContent: 'center',
              padding: '0.95rem',
              minHeight: '48px',
              fontSize: '1rem',
              fontWeight: '800',
              background: 'linear-gradient(135deg, #22c55e, #16a34a)',
              boxShadow: '0 4px 16px rgba(34, 197, 94, 0.3)',
            }}
          >
            {advancingStatus ? 'Finalizing Journey…' : '🏁 Complete Journey (Reached Destination)'}
          </button>
        )}

        {/* Emergency Cancellation Trigger */}
        {isCancellable && (
          <div style={{ marginTop: '0.85rem' }}>
            <button
              id="btn-driver-cancel-trip"
              type="button"
              disabled={actionInProgress === activeTrip.id}
              onClick={onOpenCancelModal}
              style={{
                width: '100%',
                padding: '0.65rem',
                minHeight: '44px',
                fontSize: '0.85rem',
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 'var(--radius-sm)',
                color: '#b91c1c',
                cursor: 'pointer',
                fontWeight: '700',
                transition: 'all 0.2s ease',
              }}
            >
              {actionInProgress === activeTrip.id
                ? 'Cancelling Trip…'
                : '⚠️ Cancel Trip (Emergency / Vehicle Breakdown)'}
            </button>
          </div>
        )}

        {/* Completed Trip Celebration Card */}
        {isCompleted && (
          <div
            style={{
              padding: '1.5rem',
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              borderRadius: 'var(--radius-md)',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '1.75rem', marginBottom: '0.4rem' }}>🎉</div>
            <div style={{ fontWeight: '800', color: '#047857', fontSize: '1.1rem', marginBottom: '0.25rem' }}>
              Journey Successfully Completed!
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: '1.25rem' }}>
              Demo trip completed. Estimated tariff: ₹{activeTrip.estimatedFare} (No payment processed).
            </p>
            <button
              id="btn-dismiss-completed"
              type="button"
              onClick={onDismissCompletedTrip}
              className="btn-primary"
              style={{ padding: '0.75rem 2rem', fontSize: '0.9rem', minHeight: '44px' }}
            >
              Dismiss & Return to Standby
            </button>
          </div>
        )}
      </div>

      {/* Telemetry Broadcasting & Waypoint Simulation */}
      {!isCompleted && (
        <div
          style={{
            padding: '1.25rem',
            background: '#f5f3ff',
            border: '1px solid #ddd6fe',
            borderRadius: 'var(--radius-md)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.75rem',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <span style={{ fontSize: '0.85rem', fontWeight: '700', color: '#6d28d9' }}>
              📡 Telemetry Stream to Passenger
            </span>
            {lastStreamedTime && (
              <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                Last streamed: {new Date(lastStreamedTime).toLocaleTimeString()}
              </span>
            )}
          </div>

          {/* Telemetry Broadcasting & Simulation Controls — Gated strictly to Dev / QA builds */}
          {isDev ? (
            <>
              {/* Broadcast Current Location Button */}
              <button
                id="btn-stream-live-location"
                type="button"
                onClick={onStreamCurrentLocation}
                className="btn-ghost"
                style={{
                  width: '100%',
                  justifyContent: 'center',
                  padding: '0.65rem',
                  minHeight: '44px',
                  fontSize: '0.85rem',
                  fontWeight: '600',
                  marginBottom: '0.75rem',
                  backgroundColor: '#ffffff',
                  borderColor: '#c4b5fd',
                  color: '#5b21b6',
                }}
              >
                Broadcast Coordinates [{Number(customLat || 0).toFixed(4)}, {Number(customLon || 0).toFixed(4)}]
              </button>

              {/* Collapsible Simulation Stepper */}
              <button
                type="button"
                onClick={() => setShowDevControls((prev) => !prev)}
                style={{
                  width: '100%',
                  background: 'none',
                  border: 'none',
                  padding: '0.35rem 0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  color: '#6d28d9',
                  fontWeight: '600',
                  fontSize: '0.78rem',
                }}
              >
                <span>🛠️ Waypoint Stepping (Dev / QA)</span>
                <span>{showDevControls ? '▲ Hide' : '▼ Expand'}</span>
              </button>

              {showDevControls && (
                <div
                  style={{
                    marginTop: '0.75rem',
                    padding: '0.9rem',
                    background: '#ffffff',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px dashed #c4b5fd',
                  }}
                >
                  <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.65rem' }}>
                    Simulate vehicle movement by stepping current coordinates 25% closer to waypoints:
                  </p>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <button
                      id="btn-simulate-to-pickup"
                      type="button"
                      onClick={() => onSimulateStep(activeTrip.pickup, 'Pickup')}
                      className="btn-ghost"
                      style={{
                        padding: '0.55rem',
                        minHeight: '40px',
                        fontSize: '0.78rem',
                        fontWeight: '700',
                        justifyContent: 'center',
                        borderColor: '#fde68a',
                        backgroundColor: '#fffbeb',
                        color: '#b45309',
                      }}
                    >
                      Step 25% → Pickup
                    </button>

                    <button
                      id="btn-simulate-to-destination"
                      type="button"
                      onClick={() => onSimulateStep(activeTrip.destination, 'Destination')}
                      className="btn-ghost"
                      style={{
                        padding: '0.55rem',
                        minHeight: '40px',
                        fontSize: '0.78rem',
                        fontWeight: '700',
                        justifyContent: 'center',
                        borderColor: '#a7f3d0',
                        backgroundColor: '#ecfdf5',
                        color: '#047857',
                      }}
                    >
                      Step 25% → Destination
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div
              style={{
                fontSize: '0.78rem',
                color: 'var(--color-text-secondary)',
                lineHeight: 1.4,
                padding: '0.25rem 0',
              }}
            >
              Hardware GPS telemetry is automatically streamed to the passenger during active travel.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default DriverActiveTripConsole;

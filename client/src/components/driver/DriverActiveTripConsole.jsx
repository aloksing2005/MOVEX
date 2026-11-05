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
        padding: '1.75rem',
        border: '1.5px solid rgba(0, 201, 167, 0.45)',
        background: 'rgba(0, 201, 167, 0.04)',
        borderRadius: 'var(--radius-lg)',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.36), 0 0 20px rgba(0, 201, 167, 0.08)',
        marginBottom: '2rem',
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
                  ? '#22c55e'
                  : activeTrip.status === 'IN_PROGRESS'
                  ? '#00c9a7'
                  : activeTrip.status === 'ARRIVING'
                  ? '#f59e0b'
                  : '#6366f1',
              color: '#0f0f1a',
              fontWeight: '800',
              fontSize: '0.78rem',
              padding: '0.3rem 0.85rem',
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
              padding: '0.25rem 0.65rem',
              borderRadius: 'var(--radius-sm)',
              background: socketConnected ? 'rgba(34, 197, 94, 0.15)' : 'rgba(245, 158, 11, 0.15)',
              color: socketConnected ? '#4ade80' : '#fbbf24',
              border: `1px solid ${socketConnected ? 'rgba(34, 197, 94, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`,
            }}
          >
            {socketConnected ? '● Live Telemetry Synced' : '○ REST Polling Fallback'}
          </span>
        </div>

        <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
          Ride ID: <strong>#{String(activeTrip.id || '').slice(-8).toUpperCase()}</strong>
        </span>
      </div>

      {/* Lifecycle Progress Stepper */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '0.5rem',
          marginBottom: '1.5rem',
          padding: '0.85rem 1rem',
          background: 'rgba(255, 255, 255, 0.02)',
          borderRadius: 'var(--radius-md)',
          border: '1px solid rgba(255, 255, 255, 0.06)',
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
                  height: '4px',
                  borderRadius: '2px',
                  background: isCurrent
                    ? 'var(--color-brand-secondary)'
                    : isPast
                    ? 'rgba(0, 201, 167, 0.6)'
                    : 'rgba(255, 255, 255, 0.1)',
                  marginBottom: '0.45rem',
                }}
              />
              <span
                style={{
                  fontSize: '0.74rem',
                  fontWeight: isCurrent ? '800' : '500',
                  color: isCurrent
                    ? 'var(--color-brand-secondary)'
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
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '1.25rem',
          marginBottom: '1.25rem',
          padding: '1rem 1.25rem',
          background: 'rgba(255, 255, 255, 0.02)',
          borderRadius: 'var(--radius-md)',
          border: '1px solid rgba(255, 255, 255, 0.06)',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.74rem', color: '#4ade80', textTransform: 'uppercase', fontWeight: '700' }}>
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.74rem', color: 'var(--color-brand-primary)', textTransform: 'uppercase', fontWeight: '700' }}>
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
          padding: '0.85rem 1.25rem',
          background: 'rgba(255, 255, 255, 0.02)',
          borderRadius: 'var(--radius-md)',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Assigned Vehicle</div>
          <div style={{ fontWeight: '700', color: 'var(--color-brand-primary)', fontSize: '0.92rem', marginTop: '0.15rem' }}>
            {activeTrip.vehicleCategory} Class — {activeTrip.assignedVehicle || 'Assigned'}
          </div>
        </div>

        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Estimated Fare</div>
          <div style={{ fontSize: '1.45rem', fontWeight: '800', color: 'var(--color-brand-secondary)', fontFamily: 'var(--font-heading)' }}>
            ₹{activeTrip.estimatedFare}
          </div>
        </div>
      </div>

      {/* Scheduled Pickup Banner */}
      {activeTrip.bookingType === 'SCHEDULED' && activeTrip.scheduledPickupTime && (
        <div
          id="driver-scheduled-trip-banner"
          style={{
            padding: '0.85rem 1.15rem',
            borderRadius: 'var(--radius-sm)',
            background: 'rgba(108, 99, 255, 0.12)',
            border: '1px solid rgba(108, 99, 255, 0.3)',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            fontSize: '0.85rem',
            color: '#a29bfe',
          }}
        >
          <span style={{ fontSize: '1.35rem' }}>📅</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: '700' }}>
              Scheduled Ride Reservation
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
              Pickup planned for: <strong>{new Date(activeTrip.scheduledPickupTime).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</strong>
            </div>
            <div
              id="driver-scheduled-timing-notice"
              style={{
                marginTop: '0.35rem',
                fontSize: '0.75rem',
                color: 'var(--color-text-faint)',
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
            background: 'rgba(234, 179, 8, 0.08)',
            border: '1.5px solid rgba(234, 179, 8, 0.35)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.35rem' }}>📦</span>
              <strong style={{ fontSize: '1rem', color: '#facc15' }}>Authorized Parcel Manifest & Contacts</strong>
            </div>
            <span style={{ fontSize: '0.72rem', background: 'rgba(34, 197, 94, 0.2)', color: '#4ade80', padding: '0.2rem 0.5rem', borderRadius: 'var(--radius-sm)', fontWeight: '700' }}>
              ✓ Direct Dial Authorized
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
            {/* Sender Contact */}
            <div style={{ padding: '0.85rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-brand-primary)', textTransform: 'uppercase', fontWeight: '800', marginBottom: '0.35rem' }}>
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
                      background: 'rgba(0, 201, 167, 0.2)',
                      color: '#00c9a7',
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
            <div style={{ padding: '0.85rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
              <div style={{ fontSize: '0.72rem', color: '#f59e0b', textTransform: 'uppercase', fontWeight: '800', marginBottom: '0.35rem' }}>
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
                      background: 'rgba(245, 158, 11, 0.2)',
                      color: '#fbbf24',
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
            <div style={{ fontSize: '0.8rem', color: '#fde68a', fontStyle: 'italic', marginTop: '0.35rem' }}>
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
            background: 'rgba(59, 130, 246, 0.08)',
            border: '1.5px solid rgba(59, 130, 246, 0.35)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.35rem' }}>🚚</span>
              <strong style={{ fontSize: '1rem', color: '#60a5fa' }}>Room Shifting Logistics & Access</strong>
            </div>
            <span style={{ fontSize: '0.72rem', background: 'rgba(59, 130, 246, 0.2)', color: '#93c5fd', padding: '0.2rem 0.5rem', borderRadius: 'var(--radius-sm)', fontWeight: '700' }}>
              {activeTrip.shiftingDetails.shiftingType}
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
            <div style={{ padding: '0.85rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: 'var(--radius-sm)' }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-brand-primary)', textTransform: 'uppercase', fontWeight: '800' }}>
                Pickup: Floor {activeTrip.shiftingDetails.pickupFloor}
              </div>
              <div style={{ fontSize: '0.8rem', color: activeTrip.shiftingDetails.pickupHasLift ? '#4ade80' : '#fbbf24', marginTop: '0.15rem' }}>
                {activeTrip.shiftingDetails.pickupHasLift ? '🛗 Elevator Available' : '⚠️ No Elevator (Stairs)'}
              </div>
              {activeTrip.shiftingDetails.pickupContact?.name && (
                <div style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>
                  <div>{activeTrip.shiftingDetails.pickupContact.name}</div>
                  {activeTrip.shiftingDetails.pickupContact.phone && (
                    <a href={`tel:${activeTrip.shiftingDetails.pickupContact.phone}`} style={{ color: '#00c9a7', fontWeight: '700', textDecoration: 'none' }}>
                      📞 {activeTrip.shiftingDetails.pickupContact.phone}
                    </a>
                  )}
                </div>
              )}
            </div>

            <div style={{ padding: '0.85rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: 'var(--radius-sm)' }}>
              <div style={{ fontSize: '0.72rem', color: '#f59e0b', textTransform: 'uppercase', fontWeight: '800' }}>
                Drop: Floor {activeTrip.shiftingDetails.deliveryFloor}
              </div>
              <div style={{ fontSize: '0.8rem', color: activeTrip.shiftingDetails.deliveryHasLift ? '#4ade80' : '#fbbf24', marginTop: '0.15rem' }}>
                {activeTrip.shiftingDetails.deliveryHasLift ? '🛗 Elevator Available' : '⚠️ No Elevator (Stairs)'}
              </div>
              {activeTrip.shiftingDetails.deliveryContact?.name && (
                <div style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>
                  <div>{activeTrip.shiftingDetails.deliveryContact.name}</div>
                  {activeTrip.shiftingDetails.deliveryContact.phone && (
                    <a href={`tel:${activeTrip.shiftingDetails.deliveryContact.phone}`} style={{ color: '#fbbf24', fontWeight: '700', textDecoration: 'none' }}>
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
                fontSize: '0.84rem',
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: 'var(--radius-sm)',
                color: '#f87171',
                cursor: 'pointer',
                fontWeight: '600',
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
              background: 'rgba(34, 197, 94, 0.1)',
              border: '1px solid rgba(34, 197, 94, 0.3)',
              borderRadius: 'var(--radius-md)',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '1.75rem', marginBottom: '0.4rem' }}>🎉</div>
            <div style={{ fontWeight: '800', color: '#4ade80', fontSize: '1.1rem', marginBottom: '0.25rem' }}>
              Journey Successfully Completed!
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginBottom: '1.25rem' }}>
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
            background: 'rgba(108, 99, 255, 0.05)',
            border: '1px solid rgba(108, 99, 255, 0.25)',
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
            <span style={{ fontSize: '0.84rem', fontWeight: '700', color: 'var(--color-brand-primary)' }}>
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
                  marginBottom: '0.75rem',
                  borderColor: 'rgba(108, 99, 255, 0.4)',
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
                  color: 'var(--color-text-muted)',
                  fontSize: '0.75rem',
                }}
              >
                <span>🛠️ Waypoint Stepping (Dev / QA)</span>
                <span>{showDevControls ? '▲ Hide' : '▼ Expand'}</span>
              </button>

              {showDevControls && (
                <div
                  style={{
                    marginTop: '0.75rem',
                    padding: '0.85rem',
                    background: 'rgba(0, 0, 0, 0.25)',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px dashed rgba(255, 255, 255, 0.15)',
                  }}
                >
                  <p style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', marginBottom: '0.65rem' }}>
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
                        justifyContent: 'center',
                        borderColor: 'rgba(245, 158, 11, 0.35)',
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
                        justifyContent: 'center',
                        borderColor: 'rgba(0, 201, 167, 0.35)',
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
                color: 'var(--color-text-muted)',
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

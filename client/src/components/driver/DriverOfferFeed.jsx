/**
 * MOVEX — DriverOfferFeed (Phase 8.5)
 *
 * Real-time matching offer stream with thumb-friendly accept/reject interactions:
 * - High-contrast ride cards with clear pickup/destination distinction
 * - Guaranteed fare, distance, duration, and matching score display
 * - Scheduled ride reservation indicator
 * - Touch-friendly Reject and Accept buttons (>= 44px height)
 * - Submission guard preventing concurrent double-accept actions
 * - Preserves dispatch mode indicator and feed refresh controls
 */

function DriverOfferFeed({
  profile,
  availableRides,
  fetchingRides,
  socketConnected,
  actionInProgress,
  onRefreshFeed,
  onToggleAvailability,
  onAcceptRide,
  onRejectRide,
}) {
  const isOnline = Boolean(profile?.isAvailable);

  return (
    <div className="glass-card" style={{ padding: '1.65rem', borderTop: '4px solid #0d9488' }}>
      {/* Feed Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1.25rem',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.2rem', fontWeight: '700', margin: 0, color: 'var(--color-text-primary)' }}>
              Live Matching Feed
            </h2>
            <span
              id="driver-feed-dispatch-mode"
              style={{
                fontSize: '0.72rem',
                fontWeight: '700',
                padding: '0.2rem 0.6rem',
                borderRadius: 'var(--radius-full)',
                background: socketConnected ? '#ecfdf5' : '#fffbeb',
                color: socketConnected ? '#047857' : '#b45309',
                border: `1px solid ${socketConnected ? '#a7f3d0' : '#fde68a'}`,
              }}
            >
              {socketConnected ? '● Real-Time Dispatch' : '○ REST Polling Fallback'}
            </span>
          </div>
          <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
            Requests in <strong style={{ color: '#0f766e' }}>MATCHING</strong> status
            {' '}filtered by {profile?.vehicleCategory || 'registered'} class
          </p>
        </div>

        <button
          id="refresh-matching-rides-btn"
          type="button"
          onClick={onRefreshFeed}
          disabled={fetchingRides || !isOnline}
          className="btn-ghost"
          style={{ padding: '0.5rem 0.95rem', fontSize: '0.82rem', minHeight: '40px' }}
        >
          {fetchingRides ? 'Refreshing…' : '🔄 Refresh Feed'}
        </button>
      </div>

      {/* Offline Notice */}
      {!isOnline ? (
        <div
          id="driver-offline-notice"
          style={{
            textAlign: 'center',
            padding: '3rem 1.5rem',
            color: 'var(--color-text-muted)',
            background: '#f8fafc',
            border: '1px dashed #cbd5e1',
            borderRadius: 'var(--radius-md)',
          }}
        >
          <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>🟡</div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: '700', color: 'var(--color-text-primary)', marginBottom: '0.4rem' }}>
            You are currently OFFLINE
          </h3>
          <p style={{ fontSize: '0.88rem', maxWidth: '380px', margin: '0 auto 1.25rem auto', lineHeight: 1.45 }}>
            Toggle your status to Online to start receiving eligible matching passenger ride offers.
          </p>
          <button
            type="button"
            onClick={onToggleAvailability}
            className="btn-primary"
            style={{ padding: '0.75rem 1.75rem', minHeight: '44px', fontWeight: '700' }}
          >
            Go Online Now
          </button>
        </div>
      ) : availableRides.length === 0 ? (
        /* Empty Feed State */
        <div
          id="driver-empty-feed"
          style={{
            textAlign: 'center',
            padding: '3.25rem 1.5rem',
            color: 'var(--color-text-muted)',
            background: '#f8fafc',
            border: '1px dashed #cbd5e1',
            borderRadius: 'var(--radius-md)',
          }}
        >
          <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>📡</div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: '700', color: 'var(--color-text-primary)', marginBottom: '0.4rem' }}>
            No Matching Requests Available Right Now
          </h3>
          <p style={{ fontSize: '0.88rem', maxWidth: '420px', margin: '0 auto', lineHeight: 1.45 }}>
            The deterministic engine searches for passenger requests within 15 km of your location. New incoming offers appear automatically.
          </p>
        </div>
      ) : (
        /* List of Matching Requests */
        <div id="matching-rides-list" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          {availableRides.map((ride) => {
            const rideId = ride.id || ride.rideId;
            const isPending = actionInProgress === rideId;

            return (
              <div
                key={rideId}
                className="matching-ride-item card-interactive"
                style={{
                  padding: '1.35rem',
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderLeft: '4px solid #0d9488',
                  borderRadius: 'var(--radius-md)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                {/* Offer Header: Badges & Fare */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    marginBottom: '1rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {ride.serviceType === 'PARCEL' && (
                      <span
                        style={{
                          background: '#fffbeb',
                          color: '#b45309',
                          padding: '0.25rem 0.6rem',
                          borderRadius: 'var(--radius-full)',
                          fontWeight: '700',
                          fontSize: '0.75rem',
                          border: '1px solid #fde68a',
                        }}
                      >
                        📦 Parcel Delivery
                      </span>
                    )}

                    {ride.serviceType === 'ROOM_SHIFTING' && (
                      <span
                        style={{
                          background: '#eff6ff',
                          color: '#1d4ed8',
                          padding: '0.25rem 0.6rem',
                          borderRadius: 'var(--radius-full)',
                          fontWeight: '700',
                          fontSize: '0.75rem',
                          border: '1px solid #bfdbfe',
                        }}
                      >
                        🚚 Room Shifting
                      </span>
                    )}

                    <span
                      style={{
                        background: '#eef2ff',
                        color: '#4338ca',
                        padding: '0.25rem 0.6rem',
                        borderRadius: 'var(--radius-full)',
                        fontWeight: '700',
                        fontSize: '0.75rem',
                        border: '1px solid #c7d2fe',
                      }}
                    >
                      {ride.vehicleCategory}
                    </span>

                    <span
                      style={{
                        background: '#ecfdf5',
                        color: '#047857',
                        padding: '0.25rem 0.6rem',
                        borderRadius: 'var(--radius-full)',
                        fontWeight: '700',
                        fontSize: '0.75rem',
                        border: '1px solid #a7f3d0',
                      }}
                    >
                      Score: {ride.matchingScore?.toFixed(1) || 'N/A'} pts
                    </span>

                    {ride.distanceToPickupKm !== null && ride.distanceToPickupKm !== undefined && (
                      <span style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', fontWeight: '600' }}>
                        • {Number(ride.distanceToPickupKm).toFixed(1)} km to pickup
                      </span>
                    )}

                    {ride.bookingType === 'SCHEDULED' && (
                      <span
                        style={{
                          background: '#f5f3ff',
                          color: '#6d28d9',
                          padding: '0.25rem 0.6rem',
                          borderRadius: 'var(--radius-full)',
                          fontWeight: '700',
                          fontSize: '0.74rem',
                          border: '1px solid #ddd6fe',
                        }}
                      >
                        📅 Scheduled
                      </span>
                    )}
                  </div>

                  <div style={{ fontSize: '1.45rem', fontWeight: '800', color: '#0f766e', fontFamily: 'var(--font-heading)' }}>
                    ₹{ride.estimatedFare}
                  </div>
                </div>

                {/* Routing Details */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '0.85rem',
                    marginBottom: '1rem',
                    padding: '0.9rem 1rem',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.72rem', color: '#047857', fontWeight: '700', textTransform: 'uppercase' }}>
                      📍 Pickup
                    </div>
                    <div style={{ fontSize: '0.9rem', fontWeight: '600', marginTop: '0.2rem', color: 'var(--color-text-primary)' }}>
                      {ride.pickup?.address}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '0.72rem', color: '#1d4ed8', fontWeight: '700', textTransform: 'uppercase' }}>
                      🏁 Destination
                    </div>
                    <div style={{ fontSize: '0.9rem', fontWeight: '600', marginTop: '0.2rem', color: 'var(--color-text-primary)' }}>
                      {ride.destination?.address}
                    </div>
                  </div>
                </div>

                {/* Parcel Manifest Preview */}
                {ride.serviceType === 'PARCEL' && ride.parcelDetails && (
                  <div
                    style={{
                      padding: '0.75rem 0.9rem',
                      background: '#fffbeb',
                      border: '1px solid #fde68a',
                      borderRadius: 'var(--radius-sm)',
                      marginBottom: '1rem',
                      fontSize: '0.8rem',
                      color: 'var(--color-text-primary)',
                    }}
                  >
                    <div style={{ fontWeight: '700', color: '#b45309', marginBottom: '0.25rem' }}>
                      📦 Parcel: {ride.parcelDetails.parcelCategory} • {ride.parcelDetails.weightKg ? `${ride.parcelDetails.weightKg} kg` : 'Standard'} • {ride.parcelDetails.dimensions || ride.parcelDetails.packageSize}
                    </div>
                    {ride.parcelDetails.deliveryInstructions && (
                      <div style={{ fontSize: '0.76rem', color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
                        "{ride.parcelDetails.deliveryInstructions}"
                      </div>
                    )}
                    <div style={{ fontSize: '0.72rem', color: '#92400e', marginTop: '0.25rem', fontWeight: '600' }}>
                      🔒 Sender and receiver contact numbers become available immediately upon acceptance.
                    </div>
                  </div>
                )}

                {/* Room Shifting Preview */}
                {ride.serviceType === 'ROOM_SHIFTING' && ride.shiftingDetails && (
                  <div
                    style={{
                      padding: '0.75rem 0.9rem',
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      borderRadius: 'var(--radius-sm)',
                      marginBottom: '1rem',
                      fontSize: '0.8rem',
                      color: 'var(--color-text-primary)',
                    }}
                  >
                    <div style={{ fontWeight: '700', color: '#1d4ed8', marginBottom: '0.25rem' }}>
                      🚚 Room Shifting: {ride.shiftingDetails.shiftingType}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--color-text-secondary)' }}>
                      Pickup: Floor {ride.shiftingDetails.pickupFloor} ({ride.shiftingDetails.pickupHasLift ? 'Lift' : 'No lift'}) • Drop: Floor {ride.shiftingDetails.deliveryFloor} ({ride.shiftingDetails.deliveryHasLift ? 'Lift' : 'No lift'})
                    </div>
                    {ride.shiftingDetails.itemsChecklist?.length > 0 && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                        Items: {ride.shiftingDetails.itemsChecklist.slice(0, 5).join(', ')}{ride.shiftingDetails.itemsChecklist.length > 5 ? '…' : ''}
                      </div>
                    )}
                  </div>
                )}

                {/* Trip Metrics */}
                <div
                  style={{
                    display: 'flex',
                    gap: '1rem',
                    fontSize: '0.78rem',
                    color: 'var(--color-text-muted)',
                    paddingBottom: '0.85rem',
                    borderBottom: '1px solid #e2e8f0',
                    marginBottom: '1rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <span>Trip: ~{ride.estimatedDistance} km</span>
                  <span>•</span>
                  <span>Duration: ~{ride.estimatedDuration} mins</span>
                  <span>•</span>
                  <span>Requested: {new Date(ride.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>

                {/* Accept / Reject Action Buttons */}
                <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    id={`reject-ride-${rideId}`}
                    disabled={isPending}
                    onClick={() => onRejectRide(rideId)}
                    className="btn-ghost"
                    style={{
                      backgroundColor: '#fef2f2',
                      borderColor: '#fecaca',
                      color: '#b91c1c',
                      padding: '0.55rem 1.25rem',
                      fontSize: '0.88rem',
                      minHeight: '44px',
                      fontWeight: '700',
                    }}
                  >
                    {isPending ? 'Processing…' : 'Reject'}
                  </button>

                  <button
                    type="button"
                    id={`accept-ride-${rideId}`}
                    disabled={isPending}
                    onClick={() => onAcceptRide(rideId)}
                    className="btn-primary"
                    style={{
                      padding: '0.55rem 1.6rem',
                      fontSize: '0.88rem',
                      minHeight: '44px',
                      fontWeight: '800',
                      background: 'linear-gradient(135deg, #10b981, #0d9488)',
                      boxShadow: '0 6px 16px rgba(13, 148, 136, 0.25)',
                    }}
                  >
                    {isPending ? 'Accepting…' : 'Accept Ride'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default DriverOfferFeed;

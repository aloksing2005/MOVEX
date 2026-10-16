/**
 * MOVEX — VehicleSelectorStep (Phase 8.3)
 * Step 2 of the progressive passenger booking experience:
 * - Display vehicle categories supported by the backend: BIKE, AUTO, CAB
 * - Display live deterministic fare estimates and duration from apiClient.rides.estimate
 * - Clearly distinguish estimates from final charges
 * - Distance calculation transparency (Coordinate geometry vs Prototype benchmark)
 * - Transparent tariff breakdown (Base fare, distance charge, minimum threshold)
 * - Handles loading, API failure, and unavailable states gracefully
 * - Accessible selection with clear active states and comfortable touch targets
 */

const VEHICLES = [
  {
    id: 'BIKE',
    name: 'MOVEX Bike',
    icon: '🛵',
    capacity: '1 Seat',
    description: 'Fastest commute through traffic, ideal for solo riders',
    baseRate: '₹25 base + ₹9/km',
  },
  {
    id: 'AUTO',
    name: 'MOVEX Auto',
    icon: '🛺',
    capacity: '3 Seats',
    description: 'Economical, reliable doorstep transit for everyday travel',
    baseRate: '₹40 base + ₹13/km',
  },
  {
    id: 'CAB',
    name: 'MOVEX Cab',
    icon: '🚗',
    capacity: '4 Seats',
    description: 'Comfortable air-conditioned ride for small groups or luggage',
    baseRate: '₹75 base + ₹19/km',
  },
];

function VehicleSelectorStep({
  category,
  setCategory,
  estimates,
  estimating,
  estimateError,
  pickupAddress,
  destAddress,
  serviceMode,
  onBack,
  onNext,
}) {
  const selectedVehicle = VEHICLES.find((v) => v.id === category) || VEHICLES[1];
  const selectedEstimate = estimates?.selected || estimates?.estimates?.[category];

  return (
    <div className="card-surface" style={{ padding: 'clamp(1.5rem, 4vw, 2.25rem)' }}>
      {/* Step Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.25rem' }}>
          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1.35rem',
              fontWeight: '700',
              color: 'var(--color-text-primary)',
            }}
          >
            Step 2: Choose Your Ride
          </h2>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: '700',
              padding: '0.2rem 0.65rem',
              borderRadius: '999px',
              backgroundColor: 'var(--color-brand-primary-light)',
              color: 'var(--color-brand-primary)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            {serviceMode === 'RURAL' ? '🌾 Rural Area' : serviceMode === 'SMALL_TOWN' ? '🏘️ Small Town' : '🏙️ City Area'}
          </span>
        </div>
        <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
          Select a verified vehicle category. Transparent pricing with zero hidden surcharges.
        </p>
      </div>

      {/* Mini Route Recap Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          padding: '0.75rem 1rem',
          backgroundColor: 'var(--color-bg-subtle)',
          border: '1px solid var(--color-brand-border)',
          borderRadius: 'var(--radius-md)',
          marginBottom: '1.5rem',
          fontSize: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, overflow: 'hidden' }}>
          <span style={{ color: 'var(--color-success)', fontWeight: '700' }}>●</span>
          <span
            style={{
              fontWeight: '600',
              color: 'var(--color-text-primary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
            title={pickupAddress}
          >
            {pickupAddress}
          </span>
          <span style={{ color: 'var(--color-text-faint)' }}>→</span>
          <span style={{ color: 'var(--color-brand-dark)', fontWeight: '700' }}>■</span>
          <span
            style={{
              fontWeight: '600',
              color: 'var(--color-text-primary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
            title={destAddress}
          >
            {destAddress}
          </span>
        </div>
        <button
          type="button"
          onClick={onBack}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--color-brand-primary)',
            fontSize: '0.8rem',
            fontWeight: '600',
            cursor: 'pointer',
            padding: '0.25rem 0.5rem',
            whiteSpace: 'nowrap',
            textDecoration: 'underline',
          }}
        >
          Change
        </button>
      </div>

      {/* Error / Loading notices */}
      {estimateError && (
        <div
          role="alert"
          style={{
            padding: '0.85rem 1rem',
            backgroundColor: 'var(--color-danger-bg)',
            color: 'var(--color-danger)',
            border: '1px solid #fecaca',
            borderRadius: 'var(--radius-md)',
            fontSize: '0.85rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.5rem',
          }}
        >
          <span style={{ fontSize: '1.1rem' }}>⚠️</span>
          <div>
            <strong>Unable to calculate fare estimate:</strong> {estimateError}
            <div style={{ marginTop: '0.35rem', fontSize: '0.78rem' }}>
              Please check your route locations or retry.
            </div>
          </div>
        </div>
      )}

      {estimating && !estimates && (
        <div
          style={{
            padding: '2rem 1rem',
            textAlign: 'center',
            backgroundColor: 'var(--color-bg-subtle)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-brand-border)',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ fontSize: '1.75rem', marginBottom: '0.5rem' }}>⏳</div>
          <div style={{ fontWeight: '600', color: 'var(--color-text-primary)', fontSize: '0.95rem' }}>
            Calculating Deterministic Fare Estimates…
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
            Evaluating distance and standard tariff tables for your route.
          </div>
        </div>
      )}

      {/* Vehicle Category Cards Grid */}
      <div
        role="radiogroup"
        aria-label="Vehicle Category Options"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '1rem',
          marginBottom: '1.75rem',
        }}
      >
        {VEHICLES.map((v) => {
          const isSelected = category === v.id;
          const catEstimate = estimates?.estimates?.[v.id];

          return (
            <div
              key={v.id}
              role="radio"
              aria-checked={isSelected}
              tabIndex={0}
              id={`vehicle-card-${v.id.toLowerCase()}`}
              onClick={() => setCategory(v.id)}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  setCategory(v.id);
                }
              }}
              style={{
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: '1.25rem',
                borderRadius: 'var(--radius-lg)',
                backgroundColor: isSelected ? 'var(--color-brand-primary-light)' : '#ffffff',
                border: isSelected
                  ? '2px solid var(--color-brand-primary)'
                  : '1.5px solid var(--color-brand-border)',
                boxShadow: isSelected ? 'var(--shadow-md)' : 'none',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                outline: 'none',
              }}
            >
              {/* Card Header: Icon + Info */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div
                      style={{
                        width: '44px',
                        height: '44px',
                        borderRadius: 'var(--radius-md)',
                        backgroundColor: isSelected ? '#ffffff' : 'var(--color-bg-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '1.5rem',
                        border: '1px solid var(--color-brand-border)',
                      }}
                    >
                      {v.icon}
                    </div>
                    <div>
                      <div style={{ fontWeight: '800', fontSize: '1.05rem', color: 'var(--color-text-primary)' }}>
                        {v.name}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', fontWeight: '600' }}>
                        👤 {v.capacity}
                      </div>
                    </div>
                  </div>

                  {/* Radio tick indicator */}
                  <div
                    style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      border: isSelected
                        ? '6px solid var(--color-brand-primary)'
                        : '2px solid var(--color-brand-border-strong)',
                      backgroundColor: '#ffffff',
                      flexShrink: 0,
                    }}
                  />
                </div>

                <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', lineHeight: '1.4', margin: '0 0 0.75rem 0' }}>
                  {v.description}
                </p>

                <div
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--color-text-faint)',
                    padding: '0.25rem 0.5rem',
                    backgroundColor: isSelected ? 'rgba(255,255,255,0.7)' : 'var(--color-bg-subtle)',
                    borderRadius: 'var(--radius-sm)',
                    display: 'inline-block',
                    marginBottom: '1rem',
                  }}
                >
                  Standard Rate: {v.baseRate}
                </div>
              </div>

              {/* Card Footer: Fare & Duration */}
              <div
                style={{
                  paddingTop: '0.75rem',
                  borderTop: `1px solid ${isSelected ? 'rgba(0, 102, 204, 0.2)' : 'var(--color-brand-border)'}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Est. Duration
                  </div>
                  <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--color-text-primary)' }}>
                    {catEstimate ? `~${catEstimate.estimatedDuration} mins` : '—'}
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Est. Fare
                  </div>
                  <div
                    style={{
                      fontSize: '1.4rem',
                      fontWeight: '800',
                      color: isSelected ? 'var(--color-brand-primary)' : 'var(--color-brand-dark)',
                      fontFamily: 'var(--font-heading)',
                    }}
                  >
                    {catEstimate ? `₹${catEstimate.estimatedFare}` : '…'}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Vehicle Breakdown & Transparency Section */}
      {selectedEstimate && (
        <div
          id="fare-breakdown-details"
          style={{
            padding: '1.25rem',
            borderRadius: 'var(--radius-lg)',
            backgroundColor: 'var(--color-bg-subtle)',
            border: '1px solid var(--color-brand-border)',
            marginBottom: '1.75rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3 style={{ fontSize: '0.95rem', fontWeight: '700', color: 'var(--color-text-primary)', margin: 0 }}>
              {selectedVehicle.name} Fare Breakdown
            </h3>
            <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              Total Est. Distance: <strong>{estimates?.estimatedDistance} km</strong>
            </span>
          </div>

          {/* Distance Calculation Transparency Banner */}
          <div
            id="fare-distance-transparency-banner"
            style={{
              padding: '0.65rem 0.85rem',
              borderRadius: 'var(--radius-md)',
              backgroundColor: estimates?.isPrototypeDistance
                ? 'var(--color-warning-bg)'
                : 'var(--color-success-bg)',
              border: `1px solid ${estimates?.isPrototypeDistance ? '#fde68a' : '#bbf7d0'}`,
              fontSize: '0.8rem',
              color: estimates?.isPrototypeDistance ? 'var(--color-warning)' : 'var(--color-success)',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.5rem',
              lineHeight: '1.4',
            }}
          >
            <span style={{ fontSize: '1rem' }}>{estimates?.isPrototypeDistance ? '⚠️' : '✓'}</span>
            <div>
              {estimates?.isPrototypeDistance ? (
                <>
                  <strong>Approximate Prototype Estimate:</strong> Coordinates were not provided for this route.
                  The distance is evaluated against the MOVEX prototype benchmark (~{estimates?.estimatedDistance} km)
                  rather than verified street-level road geometry.
                </>
              ) : (
                <>
                  <strong>Coordinate-Based Calculation:</strong> Route distance ({estimates?.estimatedDistance} km)
                  was derived from verified GPS coordinates and road network factors.
                </>
              )}
            </div>
          </div>

          {/* Detailed Math Table */}
          {selectedEstimate.breakdown && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '0.75rem',
                fontSize: '0.825rem',
                paddingTop: '0.5rem',
                borderTop: '1px solid var(--color-brand-border)',
              }}
            >
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Base Fare (incl. {selectedEstimate.breakdown.baseDistanceKm} km):</span>
                <div style={{ fontWeight: '700', color: 'var(--color-text-primary)', marginTop: '0.15rem' }}>
                  ₹{selectedEstimate.breakdown.baseFare}
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Distance Charge:</span>
                <div style={{ fontWeight: '700', color: 'var(--color-text-primary)', marginTop: '0.15rem' }}>
                  ₹{selectedEstimate.breakdown.distanceCharge}
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Minimum Fare Floor:</span>
                <div style={{ fontWeight: '700', color: 'var(--color-text-primary)', marginTop: '0.15rem' }}>
                  ₹{selectedEstimate.breakdown.minimumFare}
                </div>
              </div>
            </div>
          )}

          <p style={{ fontSize: '0.75rem', color: 'var(--color-text-faint)', margin: '0.75rem 0 0 0', lineHeight: '1.4' }}>
            ℹ️ {estimates?.note || 'Estimates are indicative and based on standard distance-rate tariffs. Tolls, parking, and route deviations are not included.'}
          </p>
        </div>
      )}

      {/* Disclaimers & Fair Pricing Notice */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.65rem',
          padding: '0.75rem 1rem',
          backgroundColor: '#ffffff',
          border: '1px solid var(--color-brand-border)',
          borderRadius: 'var(--radius-md)',
          marginBottom: '1.75rem',
          fontSize: '0.78rem',
          color: 'var(--color-text-muted)',
        }}
      >
        <span style={{ fontSize: '1.1rem' }}>🛡️</span>
        <div>
          <strong>Transparent Pricing:</strong> MOVEX does not apply dynamic surge multipliers.
          The estimated fare shown is calculated directly via standard published tariffs.
        </div>
      </div>

      {/* Step Navigation Buttons */}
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
          className="btn-secondary"
          style={{
            minHeight: '44px',
            padding: '0.75rem 1.25rem',
            fontSize: '0.9rem',
          }}
        >
          ← Back to Route
        </button>

        <button
          type="button"
          id="btn-proceed-to-review"
          onClick={onNext}
          disabled={estimating || !selectedEstimate}
          className="btn-primary"
          style={{
            minHeight: '44px',
            padding: '0.75rem 1.75rem',
            fontSize: '0.95rem',
            fontWeight: '700',
            opacity: estimating || !selectedEstimate ? 0.6 : 1,
            cursor: estimating || !selectedEstimate ? 'not-allowed' : 'pointer',
          }}
        >
          Proceed to Trip Review →
        </button>
      </div>
    </div>
  );
}

export default VehicleSelectorStep;

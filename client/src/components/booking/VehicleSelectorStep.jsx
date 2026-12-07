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
  // ── Passenger Mobility (1–7) ─────────────────────────────────────────────
  {
    id: 'AUTO',
    serviceId: 'AUTO_RICKSHAW',
    name: 'MOVEX Auto',
    icon: '🛺',
    capacity: '3 Seats',
    description: 'Economical, reliable doorstep transit for everyday travel',
    baseRate: '₹40 base + ₹18/km',
    eligibleServices: ['RIDE', 'PASSENGER'],
    sector: 'PASSENGER_MOBILITY',
    isStage1: true,
  },
  {
    id: 'CAB',
    serviceId: 'CAR_CAB',
    name: 'MOVEX Car / Cab',
    icon: '🚗',
    capacity: '4 Seats',
    description: 'Comfortable air-conditioned ride for city and family travel',
    baseRate: '₹75 base + ₹25/km',
    eligibleServices: ['RIDE', 'PASSENGER'],
    sector: 'PASSENGER_MOBILITY',
    isStage1: true,
  },
  {
    id: 'BIKE',
    serviceId: 'BIKE_TAXI',
    name: 'MOVEX Bike Taxi',
    icon: '🏍️',
    capacity: '1 Seat',
    description: 'Fastest commute through city congestion, ideal for solo riders',
    baseRate: '₹25 base + ₹12/km',
    eligibleServices: ['RIDE', 'PASSENGER', 'PARCEL'],
    sector: 'PASSENGER_MOBILITY',
    isStage1: false,
    badge: 'Controlled Demo',
  },
  {
    id: 'SCOOTER',
    serviceId: 'SCOOTER_TAXI',
    name: 'MOVEX Scooter Taxi',
    icon: '🛵',
    capacity: '1 Seat',
    description: 'Accessible step-through scooter for comfortable short city trips',
    baseRate: '₹22 base + ₹11/km',
    eligibleServices: ['RIDE', 'PASSENGER'],
    sector: 'PASSENGER_MOBILITY',
    isStage1: false,
    badge: 'Controlled Demo',
  },
  {
    id: 'E_RICKSHAW',
    serviceId: 'E_RICKSHAW',
    name: 'MOVEX E-Rickshaw',
    icon: '⚡🛺',
    capacity: '4 Seats',
    description: 'Eco-friendly, zero-emission neighbourhood feeder transit',
    baseRate: '₹15 base + ₹5/km',
    eligibleServices: ['RIDE', 'PASSENGER', 'PARCEL'],
    sector: 'PASSENGER_MOBILITY',
    isStage1: false,
    badge: 'Controlled Demo',
  },
  {
    id: 'INTERCITY_CAB',
    serviceId: 'INTERCITY_CAB',
    name: 'MOVEX Intercity Cab',
    icon: '🛣️',
    capacity: '4 Seats',
    description: 'Scheduled highway car travel between regional cities and towns',
    baseRate: '₹1,500 base (60 km) + ₹16/km',
    eligibleServices: ['RIDE', 'PASSENGER', 'INTERCITY'],
    sector: 'PASSENGER_MOBILITY',
    isStage1: false,
    badge: 'Controlled Demo',
  },
  {
    id: 'CARPOOL',
    serviceId: 'CARPOOLING',
    name: 'MOVEX Carpooling',
    icon: '🤝',
    capacity: '1–3 Seats',
    description: 'Shared commuter seat-pooling along daily office & campus routes',
    baseRate: 'Cost-sharing (max ₹5/km/seat)',
    eligibleServices: ['RIDE', 'PASSENGER', 'CARPOOLING'],
    sector: 'PASSENGER_MOBILITY',
    isStage1: false,
    badge: 'Controlled Demo',
  },

  // ── Hyperlocal Parcel & Goods (8–10) ────────────────────────────────────
  {
    id: 'PARCEL_BIKE',
    serviceId: 'BIKE_PARCEL',
    name: 'MOVEX Bike Parcel',
    icon: '📦',
    capacity: 'Up to 5 kg',
    description: 'Fast point-to-point intra-city delivery for documents and small packages',
    baseRate: '₹40 base + ₹14/km',
    eligibleServices: ['PARCEL'],
    sector: 'PARCEL_LOCAL_GOODS',
    isStage1: false,
    badge: 'Controlled Demo',
  },
  {
    id: 'PARCEL_SCOOTER',
    serviceId: 'SCOOTER_PARCEL',
    name: 'MOVEX Scooter Parcel',
    icon: '🛍️',
    capacity: 'Up to 10 kg',
    description: 'Flat-floorboard delivery for retail boxes, bakery orders & fragile care',
    baseRate: '₹45 base + ₹13/km',
    eligibleServices: ['PARCEL'],
    sector: 'PARCEL_LOCAL_GOODS',
    isStage1: false,
    badge: 'Controlled Demo',
  },
  {
    id: 'PARCEL_E_CART',
    serviceId: 'E_RICKSHAW_GOODS',
    name: 'MOVEX E-Cart Goods',
    icon: '🔋🛒',
    capacity: 'Up to 250 kg',
    description: 'Electric 3-wheeler cargo cart for local markets and shop restocking',
    baseRate: '₹120 base + ₹18/km',
    eligibleServices: ['PARCEL', 'ROOM_SHIFTING', 'FREIGHT'],
    sector: 'PARCEL_LOCAL_GOODS',
    isStage1: false,
    badge: 'Controlled Demo',
  },

  // ── Commercial & Freight Logistics (11–14) ──────────────────────────────
  {
    id: 'MINI_TRUCK',
    serviceId: 'MINI_TRUCK',
    name: 'MOVEX Mini Truck',
    icon: '🚐',
    capacity: 'Up to 750 kg',
    description: 'Compact commercial mini-truck for 1 RK/1 BHK room shifting & cargo',
    baseRate: '₹450 base + ₹35/km',
    eligibleServices: ['ROOM_SHIFTING', 'FREIGHT', 'PARCEL'],
    sector: 'COMMERCIAL_FREIGHT',
    isStage1: false,
    badge: 'Controlled Demo',
  },
  {
    id: 'PICKUP_TRUCK',
    serviceId: 'PICKUP_TRUCK',
    name: 'MOVEX Pickup Truck',
    icon: '🛻',
    capacity: 'Up to 1,500 kg',
    description: 'Medium commercial pickup for wholesale supplies and hardware',
    baseRate: '₹750 base + ₹45/km',
    eligibleServices: ['ROOM_SHIFTING', 'FREIGHT'],
    sector: 'COMMERCIAL_FREIGHT',
    isStage1: false,
    badge: 'Controlled Demo',
  },
  {
    id: 'GOODS_TRUCK',
    serviceId: 'GOODS_TRUCK',
    name: 'MOVEX Goods Truck',
    icon: '🚚',
    capacity: 'Up to 9,000 kg',
    description: 'Full-truckload commercial freight for warehouse & factory distribution',
    baseRate: '₹2,200 base (15 km) + ₹65/km',
    eligibleServices: ['ROOM_SHIFTING', 'FREIGHT'],
    sector: 'COMMERCIAL_FREIGHT',
    isStage1: false,
    badge: 'Controlled Demo',
  },
  {
    id: 'INTERCITY_LOGISTICS',
    serviceId: 'INTERCITY_LOGISTICS',
    name: 'MOVEX Intercity Logistics',
    icon: '🚛',
    capacity: 'Up to 16,000 kg',
    description: 'Long-haul multi-axle highway freight transport across national corridors',
    baseRate: '₹6,500 base (100 km) + ₹50/km',
    eligibleServices: ['ROOM_SHIFTING', 'FREIGHT', 'INTERCITY'],
    sector: 'COMMERCIAL_FREIGHT',
    isStage1: false,
    badge: 'Controlled Demo',
  },
];

function VehicleSelectorStep({
  category,
  setCategory,
  serviceType = 'RIDE',
  estimates,
  estimating,
  estimateError,
  pickupAddress,
  destAddress,
  serviceMode,
  onBack,
  onNext,
}) {
  const availableVehicles = VEHICLES.filter(
    (v) =>
      v.eligibleServices.includes(serviceType) ||
      (serviceType === 'FREIGHT' && v.sector === 'COMMERCIAL_FREIGHT') ||
      (serviceType === 'PARCEL' && v.sector === 'PARCEL_LOCAL_GOODS') ||
      (serviceType === 'RIDE' && v.sector === 'PASSENGER_MOBILITY')
  );
  const selectedVehicle =
    availableVehicles.find((v) => v.id === category || v.serviceId === category) ||
    availableVehicles[0] ||
    VEHICLES[0];
  const isRouteUnavailable = Boolean(estimates?.routeUnavailable || estimateError);
  const selectedEstimate = isRouteUnavailable
    ? null
    : estimates?.estimates?.[category] ||
      estimates?.estimates?.[selectedVehicle.id] ||
      estimates?.selected ||
      null;
  const displayDurationMinutes =
    estimates?.estimatedDuration ?? selectedEstimate?.estimatedDuration ?? null;
  const isSelectedTruckOverLimit =
    serviceType === 'PARCEL' &&
    category === 'MINI_TRUCK' &&
    estimates?.estimatedDistance > 50;
  const isSelectedComingSoon = false; // Enabled for complete 14-service controlled simulation QA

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

      {/* Error / Route Unavailable / Loading notices */}
      {(estimateError || estimates?.routeUnavailable) && (
        <div
          id="vehicle-route-unavailable-banner"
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
            <strong>Route distance unavailable:</strong>{' '}
            {estimateError || estimates?.note || 'Unable to compute a road-network route between pickup and destination.'}
            <div style={{ marginTop: '0.35rem', fontSize: '0.78rem' }}>
              Return to Step 1 to select valid pickup and destination locations on the road network.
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

      {/* Coming Soon Notice when non-Stage 1 category is selected */}
      {isSelectedComingSoon && (
        <div
          role="alert"
          id="vehicle-coming-soon-banner"
          style={{
            padding: '0.85rem 1rem',
            backgroundColor: '#eff6ff',
            color: '#1e40af',
            border: '1.5px solid #bfdbfe',
            borderRadius: 'var(--radius-md)',
            fontSize: '0.85rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
          }}
        >
          <span style={{ fontSize: '1.25rem' }}>ℹ️</span>
          <div>
            <strong>Stage 1 Demonstration Scope (Indore, MP):</strong> {selectedVehicle.name} is marked as <em>Coming Soon</em> on the platform roadmap. Please select <strong>MOVEX Auto</strong> or <strong>MOVEX Car (Cab)</strong> to proceed with the demonstration.
          </div>
        </div>
      )}

      {/* Vehicle Category Cards Grid */}
      <div
        role="radiogroup"
        aria-label="Vehicle Category Options"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
          gap: '1rem',
          marginBottom: '1.75rem',
        }}
      >
        {availableVehicles.map((v) => {
          const isSelected = category === v.id;
          const catEstimate = estimates?.estimates?.[v.id];
          const isTruckOverLimit =
            serviceType === 'PARCEL' &&
            v.id === 'MINI_TRUCK' &&
            estimates?.estimatedDistance > 50;

          return (
            <div
              key={v.id}
              role="radio"
              aria-checked={isSelected}
              tabIndex={isTruckOverLimit ? -1 : 0}
              id={`vehicle-card-${v.id.toLowerCase()}`}
              onClick={() => {
                if (!isTruckOverLimit) setCategory(v.id);
              }}
              onKeyDown={(e) => {
                if ((e.key === ' ' || e.key === 'Enter') && !isTruckOverLimit) {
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
                backgroundColor: isTruckOverLimit
                  ? '#fef2f2'
                  : isSelected
                  ? 'var(--color-brand-primary-light)'
                  : '#ffffff',
                border: isTruckOverLimit
                  ? '1.5px solid #fca5a5'
                  : isSelected
                  ? '2px solid var(--color-brand-primary)'
                  : '1.5px solid var(--color-brand-border)',
                boxShadow: isSelected && !isTruckOverLimit ? 'var(--shadow-md)' : 'none',
                cursor: isTruckOverLimit ? 'not-allowed' : 'pointer',
                opacity: isTruckOverLimit ? 0.7 : 1,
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
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: '800', fontSize: '1.05rem', color: 'var(--color-text-primary)' }}>
                          {v.name}
                        </span>
                        {v.badge && (
                          <span
                            style={{
                              fontSize: '0.65rem',
                              fontWeight: '700',
                              padding: '0.12rem 0.45rem',
                              borderRadius: '999px',
                              backgroundColor: '#f1f5f9',
                              color: '#475569',
                              border: '1px solid #cbd5e1',
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em',
                            }}
                          >
                            {v.badge}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', fontWeight: '600', marginTop: '0.15rem' }}>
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
                    marginBottom: '0.5rem',
                  }}
                >
                  Standard Rate: {v.baseRate}
                </div>

                {isTruckOverLimit && (
                  <div
                    style={{
                      fontSize: '0.74rem',
                      fontWeight: '700',
                      color: '#b91c1c',
                      padding: '0.4rem 0.6rem',
                      backgroundColor: '#fee2e2',
                      border: '1px solid #fca5a5',
                      borderRadius: 'var(--radius-sm)',
                      marginBottom: '0.75rem',
                      lineHeight: '1.35',
                    }}
                  >
                    ⚠️ Route exceeds 50 km limit ({estimates?.estimatedDistance} km). Truck parcel delivery is restricted to max 50 km.
                  </div>
                )}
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
                    {catEstimate ? `₹${catEstimate.estimatedFare ?? catEstimate.fare ?? catEstimate.totalFare}` : '…'}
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
              Est. Road Distance:{' '}
              <strong>
                {estimates?.estimatedDistance != null
                  ? `${estimates.estimatedDistance} km`
                  : 'Route distance unavailable'}
              </strong>
              {displayDurationMinutes != null && (
                <>
                  {' '}• Est. Travel Time: <strong>~{displayDurationMinutes} mins</strong>
                </>
              )}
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
              {estimates?.distanceType === 'ROAD_ROUTING' ? (
                <>
                  <strong>Estimated Road Distance ({estimates?.routingProvider || 'OSRM'}):</strong>{' '}
                  {estimates?.estimatedDistance} km calculated along actual driving roads
                  {estimates?.routeSummary ? ` (${estimates.routeSummary})` : ''}. Confirmed travelled
                  distance is recorded upon trip completion.
                </>
              ) : estimates?.isPrototypeDistance ? (
                <>
                  <strong>Approximate Prototype Estimate:</strong> Coordinates were not provided for this route.
                  The distance is evaluated against the MOVEX prototype benchmark (~{estimates?.estimatedDistance} km)
                  rather than verified street-level road geometry.
                </>
              ) : (
                <>
                  <strong>Estimated Coordinate Calculation:</strong> Route distance ({estimates?.estimatedDistance} km)
                  was derived from coordinates. Confirmed travelled distance is recorded upon trip completion.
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

      {/* Truck 50 km Limit Warning Alert */}
      {isSelectedTruckOverLimit && (
        <div
          role="alert"
          style={{
            padding: '0.85rem 1rem',
            backgroundColor: '#fee2e2',
            color: '#b91c1c',
            border: '1.5px solid #fca5a5',
            borderRadius: 'var(--radius-md)',
            fontSize: '0.875rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
          }}
        >
          <span style={{ fontSize: '1.25rem' }}>⚠️</span>
          <div>
            <strong>Truck parcel delivery exceeds 50 km limit:</strong> The calculated route distance is {estimates?.estimatedDistance} km, but Truck parcel bookings are strictly restricted to 50 km maximum. Please select a Bike or Electric Rickshaw, or shorten the route.
          </div>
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
          disabled={estimating || !selectedEstimate || isSelectedTruckOverLimit}
          className="btn-primary"
          style={{
            minHeight: '44px',
            padding: '0.75rem 1.75rem',
            fontSize: '0.95rem',
            fontWeight: '700',
            opacity:
              estimating || !selectedEstimate || isSelectedTruckOverLimit
                ? 0.6
                : 1,
            cursor:
              estimating || !selectedEstimate || isSelectedTruckOverLimit
                ? 'not-allowed'
                : 'pointer',
          }}
        >
          Proceed to Trip Review →
        </button>
      </div>
    </div>
  );
}

export default VehicleSelectorStep;

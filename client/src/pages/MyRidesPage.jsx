/**
 * MOVEX — Passenger Ride History & Trip Recovery Page (Phase 8.6)
 *
 * Displays authoritative ride records for the authenticated passenger:
 * - High-level practical filters (All, Active, Scheduled, Completed, Cancelled)
 * - Real-time Socket.IO status updates for active rides
 * - Live journey tracking & driver details for in-progress rides
 * - Safe trip recovery options for matching states
 * - In-app cancellation modal with feedback reason selection
 * - "Book Again" safe rebooking action for completed & cancelled trips
 * - Accessible, responsive layout (320px to desktop) with >= 44px touch targets
 */

import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient } from '../services/apiClient.js';
import { useAuth } from '../hooks/useAuth.js';
import { useActiveRide } from '../hooks/useActiveRide.js';
import RecoveryOptions from '../components/RecoveryOptions.jsx';
import CancellationModal from '../components/booking/CancellationModal.jsx';
import { joinRideRoom, onRideStatus } from '../services/socketClient.js';

const FILTER_TABS = [
  { id: 'ALL', label: 'All Rides' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'SCHEDULED', label: 'Scheduled' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'CANCELLED', label: 'Cancelled' },
];

const ACTIVE_STATUSES = ['REQUESTED', 'MATCHING', 'ACCEPTED', 'ARRIVING', 'IN_PROGRESS'];

const CATEGORY_ICONS = {
  BIKE: '🛵',
  AUTO: '🛺',
  CAB: '🚗',
  E_RICKSHAW: '🛺⚡',
  MINI_TRUCK: '🚚',
};

function MyRidesPage() {
  const { user } = useAuth();
  const { activeRide, clearActiveRide } = useActiveRide();
  const navigate = useNavigate();

  const [nowTime] = useState(() => Date.now());
  const [allRides, setAllRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [cancellingId, setCancellingId] = useState(null);

  // In-App Cancellation & Notice banner state
  const [cancelModalRide, setCancelModalRide] = useState(null);
  const [cancelModalError, setCancelModalError] = useState('');
  const [actionNotice, setActionNotice] = useState(null);

  // Recovery panel state
  const [expandedRecoveryId, setExpandedRecoveryId] = useState(null);
  const [recoveryMap, setRecoveryMap] = useState({});
  const [retryingId, setRetryingId] = useState(null);

  const fetchRides = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.rides.getAll();
      setAllRides(res.data?.rides || []);
    } catch (err) {
      setError(err.message || 'Failed to fetch your ride requests. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isCancelled = false;
    const loadRides = async () => {
      try {
        const res = await apiClient.rides.getAll();
        if (!isCancelled) {
          setAllRides(res.data?.rides || []);
        }
      } catch (err) {
        if (!isCancelled) {
          setError(err.message || 'Failed to fetch your ride requests. Please try again.');
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    };
    loadRides();

    return () => {
      isCancelled = true;
    };
  }, []);

  // Real-time status update subscription for active rides
  useEffect(() => {
    const activeRides = allRides.filter((r) => ACTIVE_STATUSES.includes(r.status));
    if (activeRides.length === 0) return;

    activeRides.forEach((r) => {
      joinRideRoom(r.id);
    });

    const unsubscribe = onRideStatus((data) => {
      if (!data?.rideId) return;
      setAllRides((prev) =>
        prev.map((r) => (r.id === data.rideId ? { ...r, ...data } : r)),
      );
    });

    return () => {
      unsubscribe();
    };
  }, [allRides]);

  // Filtered rides and count computations
  const counts = useMemo(() => {
    const res = { ALL: allRides.length, ACTIVE: 0, SCHEDULED: 0, COMPLETED: 0, CANCELLED: 0 };
    for (const r of allRides) {
      if (ACTIVE_STATUSES.includes(r.status)) res.ACTIVE += 1;
      if (r.status === 'SCHEDULED') res.SCHEDULED += 1;
      if (r.status === 'COMPLETED') res.COMPLETED += 1;
      if (r.status === 'CANCELLED') res.CANCELLED += 1;
    }
    return res;
  }, [allRides]);

  const displayedRides = useMemo(() => {
    switch (activeFilter) {
      case 'ACTIVE':
        return allRides.filter((r) => ACTIVE_STATUSES.includes(r.status));
      case 'SCHEDULED':
        return allRides.filter((r) => r.status === 'SCHEDULED');
      case 'COMPLETED':
        return allRides.filter((r) => r.status === 'COMPLETED');
      case 'CANCELLED':
        return allRides.filter((r) => r.status === 'CANCELLED');
      case 'ALL':
      default:
        return allRides;
    }
  }, [allRides, activeFilter]);

  async function toggleRecovery(rideId) {
    if (expandedRecoveryId === rideId) {
      setExpandedRecoveryId(null);
      return;
    }
    setExpandedRecoveryId(rideId);
    if (!recoveryMap[rideId]) {
      try {
        const res = await apiClient.rides.getRecovery(rideId);
        setRecoveryMap((prev) => ({ ...prev, [rideId]: res.data }));
      } catch (err) {
        console.warn('Could not fetch recovery state:', err.message);
      }
    }
  }

  async function handleRetryInHistory(rideId) {
    setRetryingId(rideId);
    setActionNotice(null);
    try {
      const res = await apiClient.rides.triggerRecovery(rideId);
      if (res.data) {
        setRecoveryMap((prev) => ({ ...prev, [rideId]: res.data }));
      }
      setActionNotice({
        type: 'success',
        message: 'Recovery matching initiated successfully. Exploring additional driver partners.',
      });
      await fetchRides();
    } catch (err) {
      setActionNotice({
        type: 'error',
        message: err.message || 'Failed to trigger recovery matching.',
      });
    } finally {
      setRetryingId(null);
    }
  }

  async function handleConfirmCancel(reason) {
    if (!cancelModalRide) return;

    setCancellingId(cancelModalRide.id);
    setCancelModalError('');
    try {
      await apiClient.rides.cancel(cancelModalRide.id, reason || 'Cancelled from My Rides history');
      if (activeRide && String(activeRide.id) === String(cancelModalRide.id)) {
        clearActiveRide();
      }
      setActionNotice({
        type: 'success',
        message: `Ride request #${String(cancelModalRide.id).slice(-6).toUpperCase()} cancelled successfully.`,
      });
      setCancelModalRide(null);
      await fetchRides();
    } catch (err) {
      setCancelModalError(err.message || 'Could not cancel ride request.');
    } finally {
      setCancellingId(null);
    }
  }

  function handleBookAgain(ride) {
    navigate('/book-ride', {
      state: {
        pickupAddress: ride.pickup?.address || '',
        pickupCoords: ride.pickup?.coordinates || null,
        pickupLandmark: ride.pickup?.landmark || '',
        pickupInstructions: ride.pickup?.instructions || '',
        destAddress: ride.destination?.address || '',
        destCoords: ride.destination?.coordinates || null,
        destLandmark: ride.destination?.landmark || '',
        category: ride.vehicleCategory || 'AUTO',
        serviceMode: ride.serviceMode || ride.serviceAreaType || 'CITY',
      },
    });
  }

  return (
    <div
      id="my-rides-page"
      style={{
        minHeight: 'calc(100vh - 128px)',
        maxWidth: '1000px',
        margin: '0 auto',
        padding: '3rem 1.25rem 5rem',
      }}
    >
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '2rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '0.8rem',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: 'var(--color-brand-primary)',
              }}
            >
              Passenger Journey History
            </span>
            <span style={{ color: 'var(--color-text-faint)' }}>•</span>
            <span style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', fontWeight: '500' }}>
              {user?.name}
            </span>
          </div>
          <h1
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(1.75rem, 4vw, 2.35rem)',
              fontWeight: '800',
              letterSpacing: '-0.02em',
            }}
          >
            My <span className="text-gradient">Rides</span>
          </h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.95rem' }}>
            Inspect active trip telemetry, past journeys, transparent trip records, and booking recovery.
          </p>
        </div>

        <Link
          to="/book-ride"
          id="history-book-new-ride-btn"
          className="btn-primary"
          style={{
            padding: '0.65rem 1.35rem',
            fontSize: '0.9rem',
            minHeight: '44px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}
        >
          <span>+</span> Book New Ride
        </Link>
      </div>

      {/* Action Notice / Feedback Banner */}
      {actionNotice && (
        <div
          role={actionNotice.type === 'error' ? 'alert' : 'status'}
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: 'var(--radius-sm)',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            backgroundColor: actionNotice.type === 'error' ? '#fef2f2' : '#ecfdf5',
            border: `1px solid ${actionNotice.type === 'error' ? '#fecaca' : '#a7f3d0'}`,
            color: actionNotice.type === 'error' ? '#dc2626' : '#059669',
            fontSize: '0.9rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span>{actionNotice.type === 'error' ? '⚠️' : '✓'}</span>
            <span>{actionNotice.message}</span>
          </div>
          <button
            onClick={() => setActionNotice(null)}
            aria-label="Dismiss notice"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'inherit',
              cursor: 'pointer',
              fontSize: '1.1rem',
              lineHeight: 1,
              padding: '0.2rem 0.4rem',
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* Practical Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter rides by status"
        style={{
          display: 'flex',
          gap: '0.5rem',
          flexWrap: 'wrap',
          marginBottom: '2rem',
          borderBottom: '1px solid var(--color-brand-border)',
          paddingBottom: '0.75rem',
        }}
      >
        {FILTER_TABS.map((tab) => {
          const isActive = activeFilter === tab.id;
          const count = counts[tab.id] || 0;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              id={`filter-${tab.id.toLowerCase()}`}
              onClick={() => setActiveFilter(tab.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                minHeight: '44px',
                padding: '0.45rem 1rem',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.88rem',
                fontWeight: isActive ? '700' : '500',
                cursor: 'pointer',
                backgroundColor: isActive ? '#eff6ff' : 'transparent',
                color: isActive ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
                border: `1px solid ${isActive ? 'var(--color-brand-primary)' : 'transparent'}`,
                transition: 'all 0.15s ease',
              }}
            >
              <span>{tab.label}</span>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: '700',
                  padding: '0.1rem 0.45rem',
                  borderRadius: '999px',
                  backgroundColor: isActive ? 'var(--color-brand-primary)' : '#f1f5f9',
                  color: isActive ? '#ffffff' : 'var(--color-text-muted)',
                }}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Content States */}
      {loading ? (
        <div
          style={{
            textAlign: 'center',
            padding: '4rem 1rem',
            backgroundColor: '#ffffff',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--color-brand-border)',
          }}
        >
          <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>⏳</div>
          <p style={{ fontWeight: '600', color: 'var(--color-text-primary)' }}>Loading your ride history…</p>
          <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
            Fetching authenticated journey records
          </p>
        </div>
      ) : error ? (
        <div
          className="glass-card"
          style={{
            padding: '2.5rem 1.5rem',
            textAlign: 'center',
            backgroundColor: '#ffffff',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid #fecaca',
          }}
        >
          <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>⚠️</div>
          <h2 style={{ fontSize: '1.15rem', fontWeight: '700', color: '#dc2626', marginBottom: '0.5rem' }}>
            Unable to load ride history
          </h2>
          <p style={{ maxWidth: '440px', margin: '0 auto 1.25rem', fontSize: '0.9rem', color: 'var(--color-text-secondary)' }}>
            {error}
          </p>
          <button
            id="retry-fetch-rides-btn"
            onClick={fetchRides}
            className="btn-primary"
            style={{ minHeight: '44px', padding: '0.5rem 1.35rem' }}
          >
            Try Again
          </button>
        </div>
      ) : displayedRides.length === 0 ? (
        <div
          className="glass-card"
          style={{
            padding: '4rem 1.5rem',
            textAlign: 'center',
            backgroundColor: '#ffffff',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--color-brand-border)',
          }}
        >
          <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🚗</div>
          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1.25rem',
              fontWeight: '700',
              color: 'var(--color-text-primary)',
              marginBottom: '0.5rem',
            }}
          >
            {activeFilter === 'ALL'
              ? 'No ride requests found'
              : `No ${activeFilter.toLowerCase()} rides`}
          </h2>
          <p style={{ maxWidth: '420px', margin: '0 auto 1.5rem', fontSize: '0.9rem', color: 'var(--color-text-muted)' }}>
            {activeFilter === 'ALL'
              ? 'You haven’t requested any rides yet. Book your first ride with transparent, deterministic fares.'
              : `You do not have any rides matching the '${activeFilter}' filter right now.`}
          </p>
          <Link
            to="/book-ride"
            className="btn-primary"
            style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center' }}
          >
            Book a Ride Now
          </Link>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          {displayedRides.map((ride) => {
            const isCancellable = ['REQUESTED', 'MATCHING', 'SCHEDULED'].includes(ride.status);
            const isCancelled = ride.status === 'CANCELLED';
            const isCompleted = ride.status === 'COMPLETED';
            const isActiveProgress = ['ACCEPTED', 'ARRIVING', 'IN_PROGRESS'].includes(ride.status);
            const icon = CATEGORY_ICONS[ride.vehicleCategory] || '🚗';

            const statusStyle = getStatusBadgeStyle(ride.status);

            return (
              <article
                key={ride.id}
                id={`ride-card-${ride.id}`}
                aria-label={`Ride ${String(ride.id).slice(-6).toUpperCase()} ${ride.status}`}
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: 'var(--radius-lg)',
                  padding: '1.5rem',
                  border: isCancelled ? '1px solid #fecaca' : '1px solid var(--color-brand-border)',
                  boxShadow: 'var(--shadow-sm)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                {/* Card Top Bar: Status, Mode, Date, ID, Fare */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {/* Status Badge */}
                    <span
                      id={`ride-status-${ride.id}`}
                      style={{
                        padding: '0.25rem 0.75rem',
                        borderRadius: '999px',
                        fontSize: '0.78rem',
                        fontWeight: '700',
                        letterSpacing: '0.04em',
                        backgroundColor: statusStyle.bg,
                        color: statusStyle.color,
                        border: `1px solid ${statusStyle.border}`,
                      }}
                    >
                      {ride.status}
                    </span>

                    {/* Service Area Mode */}
                    <span
                      style={{
                        padding: '0.2rem 0.55rem',
                        borderRadius: '4px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        backgroundColor:
                          ride.serviceMode === 'RURAL'
                            ? '#fffbeb'
                            : ride.serviceMode === 'SMALL_TOWN'
                            ? '#ecfdf5'
                            : '#eff6ff',
                        color:
                          ride.serviceMode === 'RURAL'
                            ? '#d97706'
                            : ride.serviceMode === 'SMALL_TOWN'
                            ? '#059669'
                            : 'var(--color-brand-primary)',
                        border: `1px solid ${
                          ride.serviceMode === 'RURAL'
                            ? '#fde68a'
                            : ride.serviceMode === 'SMALL_TOWN'
                            ? '#a7f3d0'
                            : '#bfdbfe'
                        }`,
                      }}
                    >
                      {ride.serviceMode === 'RURAL'
                        ? '🌾 Rural'
                        : ride.serviceMode === 'SMALL_TOWN'
                        ? '🏘️ Small Town'
                        : '🏙️ City'}
                    </span>

                    {/* Booking Type */}
                    <span
                      id={`booking-type-badge-${ride.id}`}
                      style={{
                        padding: '0.2rem 0.55rem',
                        borderRadius: '4px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        backgroundColor: ride.bookingType === 'SCHEDULED' ? '#f5f3ff' : '#f8fafc',
                        color: ride.bookingType === 'SCHEDULED' ? '#7c3aed' : 'var(--color-text-muted)',
                        border: `1px solid ${ride.bookingType === 'SCHEDULED' ? '#ddd6fe' : '#e2e8f0'}`,
                      }}
                    >
                      {ride.bookingType === 'SCHEDULED' ? '📅 Scheduled' : '⚡ Immediate'}
                    </span>

                    {/* Service Type Badge */}
                    {ride.serviceType === 'PARCEL' && (
                      <span
                        style={{
                          padding: '0.2rem 0.55rem',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: '700',
                          backgroundColor: '#fef9c3',
                          color: '#a16207',
                          border: '1px solid #fde047',
                        }}
                      >
                        📦 Parcel
                      </span>
                    )}
                    {ride.serviceType === 'ROOM_SHIFTING' && (
                      <span
                        style={{
                          padding: '0.2rem 0.55rem',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: '700',
                          backgroundColor: '#dbeafe',
                          color: '#1d4ed8',
                          border: '1px solid #93c5fd',
                        }}
                      >
                        🚚 Room Shifting
                      </span>
                    )}

                    {/* Date / Time */}
                    <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
                      {new Date(ride.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>

                    {/* Short ID */}
                    <span style={{ fontSize: '0.75rem', color: 'var(--color-text-faint)', fontWeight: '600' }}>
                      #{String(ride.id).slice(-6).toUpperCase()}
                    </span>

                    {/* Matching Attempts counter */}
                    {ride.status === 'MATCHING' && (
                      <span
                        style={{
                          fontSize: '0.72rem',
                          padding: '0.15rem 0.5rem',
                          borderRadius: '4px',
                          backgroundColor: '#fffbeb',
                          color: '#d97706',
                          border: '1px solid #fde68a',
                          fontWeight: '600',
                        }}
                      >
                        Attempt {ride.matchingAttempts || 1}/3
                        {ride.recoveryAttempts > 0 ? ` • Recovery ${ride.recoveryAttempts}/3` : ''}
                      </span>
                    )}
                  </div>

                  {/* Fare Display */}
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                      Estimated Fare
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.35rem', justifyContent: 'flex-end' }}>
                      <span
                        style={{
                          fontSize: '1.35rem',
                          fontWeight: '800',
                          color: '#059669',
                          fontFamily: 'var(--font-heading)',
                        }}
                      >
                        ₹{ride.actualFare !== undefined && ride.actualFare !== null ? ride.actualFare : ride.estimatedFare}
                      </span>
                      {ride.actualFare !== undefined && ride.actualFare !== null && ride.actualFare !== ride.estimatedFare && (
                        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-faint)', textDecoration: 'line-through' }}>
                          ₹{ride.estimatedFare}
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                      ({ride.estimatedDistance} km • ~{ride.estimatedDuration} min)
                    </span>
                  </div>
                </div>

                {/* Route Information */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
                    gap: '0.85rem',
                    padding: '0.85rem 0',
                    borderTop: '1px solid var(--color-brand-border)',
                    borderBottom: '1px solid var(--color-brand-border)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700', letterSpacing: '0.04em' }}>
                      📍 Pickup Location
                    </div>
                    <div style={{ fontSize: '0.92rem', fontWeight: '600', color: 'var(--color-text-primary)', marginTop: '0.15rem' }}>
                      {ride.pickup?.address || '—'}
                    </div>
                    {ride.pickup?.landmark && (
                      <div style={{ fontSize: '0.78rem', color: '#059669', marginTop: '0.2rem' }}>
                        🏛️ Landmark: {ride.pickup.landmark}
                      </div>
                    )}
                    {ride.pickup?.instructions && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.15rem', fontStyle: 'italic' }}>
                        ℹ️ Note: {ride.pickup.instructions}
                      </div>
                    )}
                  </div>

                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700', letterSpacing: '0.04em' }}>
                      🏁 Destination
                    </div>
                    <div style={{ fontSize: '0.92rem', fontWeight: '600', color: 'var(--color-text-primary)', marginTop: '0.15rem' }}>
                      {ride.destination?.address || '—'}
                    </div>
                    {ride.destination?.landmark && (
                      <div style={{ fontSize: '0.78rem', color: '#059669', marginTop: '0.2rem' }}>
                        🏛️ Landmark: {ride.destination.landmark}
                      </div>
                    )}
                  </div>
                </div>

                {/* Parcel Manifest Details */}
                {ride.serviceType === 'PARCEL' && ride.parcelDetails && (
                  <div
                    style={{
                      padding: '0.65rem 0.85rem',
                      backgroundColor: '#fefce8',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid #fef08a',
                      fontSize: '0.8rem',
                      color: 'var(--color-text-primary)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                      alignItems: 'center',
                    }}
                  >
                    <span><strong>Sender:</strong> {ride.parcelDetails.sender?.name}</span>
                    <span>•</span>
                    <span><strong>Receiver:</strong> {ride.parcelDetails.receiver?.name}</span>
                    <span>•</span>
                    <span>Category: <strong>{ride.parcelDetails.parcelCategory}</strong></span>
                    {ride.parcelDetails.weightKg && (
                      <>
                        <span>•</span>
                        <span>Weight: <strong>{ride.parcelDetails.weightKg} kg</strong></span>
                      </>
                    )}
                  </div>
                )}

                {/* Room Shifting Details */}
                {ride.serviceType === 'ROOM_SHIFTING' && ride.shiftingDetails && (
                  <div
                    style={{
                      padding: '0.65rem 0.85rem',
                      backgroundColor: '#eff6ff',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid #bfdbfe',
                      fontSize: '0.8rem',
                      color: 'var(--color-text-primary)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                      alignItems: 'center',
                    }}
                  >
                    <span><strong>House:</strong> {ride.shiftingDetails.shiftingType}</span>
                    <span>•</span>
                    <span>Pickup: <strong>Fl. {ride.shiftingDetails.pickupFloor}</strong> ({ride.shiftingDetails.pickupHasLift ? 'Lift' : 'Stairs'})</span>
                    <span>•</span>
                    <span>Drop: <strong>Fl. {ride.shiftingDetails.deliveryFloor}</strong> ({ride.shiftingDetails.deliveryHasLift ? 'Lift' : 'Stairs'})</span>
                  </div>
                )}

                {/* Scheduled Status & Overdue Warning */}
                {ride.status === 'SCHEDULED' && (
                  <div>
                    {ride.isOverdue || (ride.scheduledPickupTime && new Date(ride.scheduledPickupTime).getTime() <= nowTime) ? (
                      <div
                        id={`overdue-warning-${ride.id}`}
                        style={{
                          padding: '0.75rem 1rem',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: '#fef2f2',
                          border: '1px solid #fecaca',
                          color: '#dc2626',
                          fontSize: '0.85rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.6rem',
                        }}
                      >
                        <span>⚠️</span>
                        <span>
                          <strong>Scheduled pickup time has arrived:</strong> Matching is searching for available driver partners. If your schedule changes, you may cancel without penalty.
                        </span>
                      </div>
                    ) : (
                      <div
                        id={`upcoming-dispatch-notice-${ride.id}`}
                        style={{
                          padding: '0.65rem 0.95rem',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: '#f5f3ff',
                          border: '1px solid #ddd6fe',
                          color: '#7c3aed',
                          fontSize: '0.82rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                        }}
                      >
                        <span>⏱️</span>
                        <span>
                          <strong>Scheduled for {new Date(ride.scheduledPickupTime).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}:</strong> Automated driver dispatch begins ~15 minutes before departure.
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Assigned Driver Card for Active Journeys */}
                {isActiveProgress && (
                  <div
                    style={{
                      padding: '0.85rem 1rem',
                      backgroundColor: '#f8fafc',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <span style={{ fontSize: '1.5rem' }}>👨‍✈️</span>
                      <div>
                        <div style={{ fontWeight: '700', fontSize: '0.92rem', color: 'var(--color-text-primary)' }}>
                          {ride.assignedDriver?.name || 'Assigned Driver Partner'}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                          Vehicle: <strong style={{ color: 'var(--color-text-primary)' }}>{ride.assignedDriver?.vehicleNumber || ride.assignedVehicle || 'Assigned'}</strong> ({ride.vehicleCategory}) • ⭐ {ride.assignedDriver?.rating ? Number(ride.assignedDriver.rating).toFixed(1) : '5.0'}
                        </div>
                      </div>
                    </div>

                    {ride.assignedDriver?.phone && (
                      <a
                        href={`tel:${ride.assignedDriver.phone}`}
                        style={{
                          textDecoration: 'none',
                          fontSize: '0.85rem',
                          color: 'var(--color-brand-primary)',
                          fontWeight: '600',
                          padding: '0.35rem 0.75rem',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: '#eff6ff',
                          border: '1px solid #bfdbfe',
                          minHeight: '36px',
                          display: 'inline-flex',
                          alignItems: 'center',
                        }}
                      >
                        📞 Call Driver ({ride.assignedDriver.phone})
                      </a>
                    )}
                  </div>
                )}

                {/* Bottom Bar: Category, Status note, and Action Buttons */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    paddingTop: '0.25rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: 'var(--color-text-secondary)', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: '600' }}>{icon} {ride.vehicleCategory}</span>

                    {ride.status === 'REQUESTED' && (
                      <>
                        <span>•</span>
                        <span style={{ color: 'var(--color-brand-primary)', fontStyle: 'italic' }}>
                          Finding your best mobility option…
                        </span>
                      </>
                    )}

                    {ride.status === 'MATCHING' && (
                      <>
                        <span>•</span>
                        <span style={{ color: '#0ea5e9', fontStyle: 'italic' }}>
                          Dispatching real-time offers to nearby drivers…
                        </span>
                      </>
                    )}

                    {ride.status === 'ARRIVING' && (
                      <>
                        <span>•</span>
                        <span style={{ color: '#d97706', fontWeight: '600' }}>
                          Driver is en route to your pickup point
                        </span>
                      </>
                    )}

                    {ride.status === 'IN_PROGRESS' && (
                      <>
                        <span>•</span>
                        <span style={{ color: '#059669', fontWeight: '600' }}>
                          Trip in progress towards destination
                        </span>
                      </>
                    )}

                    {isCompleted && (
                      <>
                        <span>•</span>
                        <span style={{ color: '#059669' }}>
                          Completed {ride.completedAt ? `at ${new Date(ride.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                        </span>
                      </>
                    )}

                    {isCancelled && ride.cancellationReason && (
                      <>
                        <span>•</span>
                        <span style={{ color: '#dc2626', fontSize: '0.8rem' }}>
                          Reason: {ride.cancellationReason}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Actions Group */}
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    {/* Recovery Options Button for Matching state */}
                    {ride.status === 'MATCHING' && (
                      <button
                        id={`recovery-btn-${ride.id}`}
                        onClick={() => toggleRecovery(ride.id)}
                        className="btn-ghost"
                        style={{
                          minHeight: '44px',
                          padding: '0.4rem 0.95rem',
                          fontSize: '0.85rem',
                          borderColor: '#fde68a',
                          color: '#d97706',
                          backgroundColor: '#fffbeb',
                          fontWeight: '600',
                        }}
                      >
                        {expandedRecoveryId === ride.id ? 'Hide Options' : '🛡️ Recovery Options'}
                      </button>
                    )}

                    {/* Active Ride Tracking Quick Link */}
                    {isActiveProgress && (
                      <Link
                        to="/book-ride"
                        id={`track-ride-btn-${ride.id}`}
                        className="btn-primary"
                        style={{
                          minHeight: '44px',
                          padding: '0.4rem 1rem',
                          fontSize: '0.85rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                        }}
                      >
                        <span>📡</span> Active Tracking
                      </Link>
                    )}

                    {/* Rebook / Book Again for Completed or Cancelled trips */}
                    {(isCompleted || isCancelled) && (
                      <button
                        id={`book-again-btn-${ride.id}`}
                        onClick={() => handleBookAgain(ride)}
                        className="btn-ghost"
                        style={{
                          minHeight: '44px',
                          padding: '0.4rem 1rem',
                          fontSize: '0.85rem',
                          borderColor: 'var(--color-brand-primary)',
                          color: 'var(--color-brand-primary)',
                          fontWeight: '600',
                        }}
                      >
                        🔄 Book Again
                      </button>
                    )}

                    {/* Cancel Button */}
                    {isCancellable && (
                      <button
                        id={`cancel-btn-${ride.id}`}
                        onClick={() => {
                          setCancelModalRide(ride);
                          setCancelModalError('');
                        }}
                        disabled={cancellingId === ride.id}
                        className="btn-ghost"
                        style={{
                          minHeight: '44px',
                          padding: '0.4rem 0.95rem',
                          fontSize: '0.85rem',
                          borderColor: '#fecaca',
                          color: '#dc2626',
                          fontWeight: '600',
                        }}
                      >
                        {cancellingId === ride.id ? 'Cancelling…' : 'Cancel Ride'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded Recovery Details */}
                {expandedRecoveryId === ride.id && recoveryMap[ride.id] && (
                  <div style={{ marginTop: '0.5rem' }}>
                    <RecoveryOptions
                      alternatives={recoveryMap[ride.id].availableAlternatives}
                      recoveryState={recoveryMap[ride.id].recoveryState}
                      matchingAttempts={recoveryMap[ride.id].matchingAttempts}
                      recoveryAttempts={recoveryMap[ride.id].recoveryAttempts}
                      onRetry={() => handleRetryInHistory(ride.id)}
                      isRetrying={retryingId === ride.id}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* In-App Cancellation Modal */}
      <CancellationModal
        isOpen={Boolean(cancelModalRide)}
        onClose={() => {
          setCancelModalRide(null);
          setCancelModalError('');
        }}
        onConfirmCancel={handleConfirmCancel}
        onConfirm={handleConfirmCancel}
        cancelling={cancellingId === cancelModalRide?.id}
        rideRefId={cancelModalRide?.id}
        rideId={cancelModalRide?.id}
        cancelError={cancelModalError}
        apiError={cancelModalError}
      />
    </div>
  );
}

function getStatusBadgeStyle(status) {
  switch (status) {
    case 'REQUESTED':
      return {
        bg: '#eff6ff',
        color: 'var(--color-brand-primary)',
        border: '#bfdbfe',
      };
    case 'SCHEDULED':
      return {
        bg: '#f5f3ff',
        color: '#7c3aed',
        border: '#ddd6fe',
      };
    case 'MATCHING':
      return {
        bg: '#f0f9ff',
        color: '#0284c7',
        border: '#bae6fd',
      };
    case 'ACCEPTED':
      return {
        bg: '#ecfdf5',
        color: '#059669',
        border: '#a7f3d0',
      };
    case 'ARRIVING':
      return {
        bg: '#fffbeb',
        color: '#d97706',
        border: '#fde68a',
      };
    case 'IN_PROGRESS':
      return {
        bg: '#ecfdf5',
        color: '#059669',
        border: '#6ee7b7',
      };
    case 'COMPLETED':
      return {
        bg: '#eff6ff',
        color: 'var(--color-brand-primary)',
        border: '#bfdbfe',
      };
    case 'CANCELLED':
      return {
        bg: '#fef2f2',
        color: '#dc2626',
        border: '#fecaca',
      };
    default:
      return {
        bg: '#f1f5f9',
        color: 'var(--color-text-secondary)',
        border: 'var(--color-brand-border)',
      };
  }
}

export default MyRidesPage;

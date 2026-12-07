
/**
 * MOVEX — Passenger Account & Profile Console (Phase 8.6)
 *
 * Protected page — accessible only to authenticated users.
 * Displays authoritative user profile fields from GET /api/auth/me:
 * - Full Name, Registered Email, Mobile Number, Account Role, Member Since
 * - Safe account security & session status (no JWT or secrets leaked)
 * - Quick mobility hub (Book Ride, Ride History with live active counts)
 * - Role-aware driver link when applicable
 * - Safe in-app logout with confirmation and real-time socket teardown
 */

import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { usePublicConfig } from '../context/PublicConfigContext.jsx';
import { apiClient } from '../services/apiClient.js';

const CUSTOMER_TABS = [
  { id: 'home', label: '🏠 Home' },
  { id: 'services', label: '🧭 Services (14)' },
  { id: 'bookings', label: '📋 My Bookings' },
  { id: 'profile', label: '👤 Profile & Support' },
];

const ROLE_CONFIG = {
  passenger: {
    label: 'Passenger',
    color: '#0f766e',
    bg: '#f0fdfa',
    border: '#99f6e4',
    icon: '🧑',
  },
  driver: {
    label: 'Driver Partner',
    color: '#047857',
    bg: '#ecfdf5',
    border: '#a7f3d0',
    icon: '🚗',
  },
  admin: {
    label: 'Platform Admin',
    color: '#6d28d9',
    bg: '#f5f3ff',
    border: '#ddd6fe',
    icon: '⚙️',
  },
};

const QUICK_INDORE_ROUTES = [
  {
    id: 'route-railway-vijay',
    title: 'Railway Station → Vijay Nagar',
    tag: 'Popular Business Corridor',
    pickupAddress: 'Indore Railway Station, Indore',
    pickupCoords: { lat: 22.7196, lon: 75.8648 },
    destAddress: 'Vijay Nagar Square, Indore',
    destCoords: { lat: 22.7533, lon: 75.8937 },
    vehicleCategory: 'AUTO',
    estDistance: '~6.0 km',
  },
  {
    id: 'route-rajwada-bhanwarkuan',
    title: 'Rajwada Palace → Bhanwarkuan',
    tag: 'Heritage & Student Hub',
    pickupAddress: 'Rajwada Palace, Indore',
    pickupCoords: { lat: 22.7186, lon: 75.8577 },
    destAddress: 'Bhanwarkuan Square, Indore',
    destCoords: { lat: 22.6926, lon: 75.8676 },
    vehicleCategory: 'AUTO',
    estDistance: '~3.8 km',
  },
  {
    id: 'route-palasia-ti',
    title: 'Palasia Square → Treasure Island',
    tag: 'Central Shopping & Dining',
    pickupAddress: 'Palasia Square, Indore',
    pickupCoords: { lat: 22.7244, lon: 75.8839 },
    destAddress: 'Treasure Island Mall, MG Road, Indore',
    destCoords: { lat: 22.7218, lon: 75.8789 },
    vehicleCategory: 'CAB',
    estDistance: '~1.4 km',
  },
  {
    id: 'route-vijay-airport',
    title: 'Vijay Nagar → Indore Airport',
    tag: 'Airport Express Route',
    pickupAddress: 'Vijay Nagar Square, Indore',
    pickupCoords: { lat: 22.7533, lon: 75.8937 },
    destAddress: 'Devi Ahilya Bai Holkar Airport, Indore',
    destCoords: { lat: 22.7218, lon: 75.8011 },
    vehicleCategory: 'CAB',
    estDistance: '~12.5 km',
  },
];

const QUICK_MODE_PILLS = [
  { label: 'Auto Rickshaw', icon: '🛺', to: '/book-ride?service=AUTO_RICKSHAW', note: '₹40 base' },
  { label: 'City Cab', icon: '🚕', to: '/book-ride?service=CAR_CAB', note: '₹75 base' },
  { label: 'Bike Parcel', icon: '📦', to: '/book-ride?service=BIKE_PARCEL', note: 'Doorstep' },
  { label: 'Mini Truck', icon: '🚚', to: '/book-ride?service=MINI_TRUCK', note: 'Shifting' },
  { label: 'All 14 Services', icon: '🧭', to: '/services', note: 'Explore' },
];

const RIDE_STATUS_STYLE = {
  REQUESTED: { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  MATCHING: { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' },
  ACCEPTED: { bg: '#eef2ff', color: '#4338ca', border: '#c7d2fe' },
  ARRIVING: { bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  IN_PROGRESS: { bg: '#f0fdfa', color: '#0f766e', border: '#99f6e4' },
  COMPLETED: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  CANCELLED: { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
};

function DashboardPage() {
  const { user, logout, updateProfile } = useAuth();
  const { demoMode, commercial } = usePublicConfig();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab = CUSTOMER_TABS.some((t) => t.id === rawTab) ? rawTab : 'home';

  function selectCustomerTab(tabId) {
    setSearchParams({ tab: tabId }, { replace: true });
  }

  const [refreshing, setRefreshing] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState(null);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

  // Customer booking & cancellation states
  const [bookingFilter, setBookingFilter] = useState('ALL');
  const [cancellingRideId, setCancellingRideId] = useState(null);

  // All 14 MOVEX Services catalog
  const [servicesList, setServicesList] = useState([]);
  const [loadingServices, setLoadingServices] = useState(false);

  // Profile Settings draft (falls back to current user without setState-in-effect)
  const [profileDraft, setProfileDraft] = useState({ name: null, phone: null });
  const [savingProfile, setSavingProfile] = useState(false);

  const profileForm = {
    name: profileDraft.name ?? user?.name ?? '',
    phone: profileDraft.phone ?? user?.phone ?? '',
  };

  // Real mobility stats + recent journeys
  const [rideStats, setRideStats] = useState({
    activeCount: 0,
    completedCount: 0,
    totalCount: 0,
    activeRide: null,
    recentRides: [],
    allRides: [],
    loading: true,
  });

  const role = ROLE_CONFIG[user?.role] || ROLE_CONFIG.passenger;

  const refreshRideStats = useCallback(async () => {
    try {
      const res = await apiClient.rides.getAll();
      const rides = res.data?.rides || [];
      const active = rides.filter((r) =>
        ['REQUESTED', 'SCHEDULED', 'MATCHING', 'ACCEPTED', 'ARRIVING', 'IN_PROGRESS'].includes(r.status),
      );
      const completed = rides.filter((r) => r.status === 'COMPLETED');
      setRideStats({
        activeCount: active.length,
        completedCount: completed.length,
        totalCount: rides.length,
        activeRide: active[0] || null,
        recentRides: rides.slice(0, 3),
        allRides: rides,
        loading: false,
      });
    } catch {
      setRideStats((prev) => ({ ...prev, loading: false }));
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    apiClient.rides
      .getAll()
      .then((res) => {
        if (!isMounted) return;
        const rides = res.data?.rides || [];
        const active = rides.filter((r) =>
          ['REQUESTED', 'SCHEDULED', 'MATCHING', 'ACCEPTED', 'ARRIVING', 'IN_PROGRESS'].includes(r.status),
        );
        const completed = rides.filter((r) => r.status === 'COMPLETED');
        setRideStats({
          activeCount: active.length,
          completedCount: completed.length,
          totalCount: rides.length,
          activeRide: active[0] || null,
          recentRides: rides.slice(0, 3),
          allRides: rides,
          loading: false,
        });
      })
      .catch(() => {
        if (isMounted) {
          setRideStats((prev) => ({ ...prev, loading: false }));
        }
      });
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    async function loadCatalog() {
      setLoadingServices(true);
      try {
        const res = await apiClient.services.list();
        const groups = res?.data?.categories || [];
        const flat = groups.flatMap((g) => g.services || []);
        const rawList = flat.length > 0 ? flat : (res?.data?.services || []);
        if (isMounted) {
          setServicesList(rawList);
        }
      } catch {
        if (isMounted) setServicesList([]);
      } finally {
        if (isMounted) setLoadingServices(false);
      }
    }
    loadCatalog();
    return () => {
      isMounted = false;
    };
  }, []);

  async function handleCancelSimulatedBooking(rideId) {
    if (!rideId || cancellingRideId) return;
    setCancellingRideId(rideId);
    setRefreshNotice(null);
    try {
      await apiClient.rides.cancel(rideId, 'Cancelled by customer from Customer Dashboard');
      setRefreshNotice({
        type: 'success',
        message: 'Simulated booking cancelled cleanly.',
      });
      await refreshRideStats();
    } catch (err) {
      setRefreshNotice({
        type: 'error',
        message: err.message || 'Unable to cancel this booking.',
      });
    } finally {
      setCancellingRideId(null);
    }
  }

  async function handleSaveCustomerProfile(e) {
    e.preventDefault();
    setSavingProfile(true);
    setRefreshNotice(null);
    try {
      await updateProfile({
        name: profileForm.name.trim(),
        phone: profileForm.phone.trim(),
      });
      setRefreshNotice({
        type: 'success',
        message: 'Customer profile updated successfully.',
      });
    } catch (err) {
      setRefreshNotice({
        type: 'error',
        message: err.message || 'Could not update profile settings.',
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleRefreshProfile() {
    setRefreshing(true);
    setRefreshNotice(null);
    try {
      await apiClient.auth.getMe();
      setRefreshNotice({
        type: 'success',
        message: 'Account profile details refreshed successfully.',
      });
    } catch (err) {
      setRefreshNotice({
        type: 'error',
        message: err.message || 'Unable to refresh profile at this time.',
      });
    } finally {
      setRefreshing(false);
    }
  }

  function handleLogoutConfirm() {
    logout();
    navigate('/login', { replace: true });
  }

  const initials = (user?.name || 'M')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      id="dashboard-page"
      style={{
        minHeight: 'calc(100vh - 128px)',
        maxWidth: '1080px',
        margin: '0 auto',
        padding: '2rem 1.25rem 4.5rem',
      }}
    >
      {/* Hero Banner */}
      <div
        className="hero-dark-surface"
        style={{
          borderRadius: 'var(--radius-xl)',
          padding: '2rem clamp(1.25rem, 3vw, 2.25rem)',
          marginBottom: '1.75rem',
          color: '#ffffff',
          boxShadow: '0 20px 40px -15px rgba(15, 23, 42, 0.28)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '1.5rem',
            marginBottom: '1.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.15rem', flexWrap: 'wrap' }}>
            <div
              aria-hidden="true"
              style={{
                width: '60px',
                height: '60px',
                borderRadius: '18px',
                background: 'linear-gradient(135deg, #0d9488 0%, #10b981 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'var(--font-heading)',
                fontWeight: '800',
                fontSize: '1.35rem',
                color: '#ffffff',
                boxShadow: '0 8px 20px rgba(13, 148, 136, 0.35)',
                border: '2px solid rgba(255, 255, 255, 0.2)',
                flexShrink: 0,
              }}
            >
              {initials}
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.45rem', flexWrap: 'wrap' }}>
                <span className="pill-badge-teal">Account Console</span>
                <span
                  id="account-status-badge"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.2rem 0.65rem',
                    borderRadius: '999px',
                    fontSize: '0.75rem',
                    fontWeight: '700',
                    backgroundColor: 'rgba(16, 185, 129, 0.16)',
                    color: '#6ee7b7',
                    border: '1px solid rgba(16, 185, 129, 0.32)',
                  }}
                >
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#34d399' }} />
                  Active & Verified
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    padding: '0.2rem 0.65rem',
                    borderRadius: '999px',
                    fontSize: '0.75rem',
                    fontWeight: '700',
                    backgroundColor: 'rgba(255, 255, 255, 0.1)',
                    color: '#e2e8f0',
                    border: '1px solid rgba(255, 255, 255, 0.18)',
                  }}
                >
                  {role.icon} {role.label}
                </span>
              </div>

              <h1
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: 'clamp(1.65rem, 3.6vw, 2.25rem)',
                  fontWeight: '800',
                  letterSpacing: '-0.025em',
                  color: '#ffffff',
                  marginBottom: '0.35rem',
                  lineHeight: 1.15,
                }}
              >
                Welcome, <span style={{ color: '#5eead4' }}>{user?.name}</span>!
              </h1>

              <p style={{ color: '#94a3b8', fontSize: '0.92rem', maxWidth: '580px', lineHeight: 1.5 }}>
                Manage your verified MOVEX identity, track active trips, and launch ride simulations from one unified console.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Link
              to="/book-ride"
              className="btn-accent-lime"
              style={{
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.7rem 1.25rem',
                borderRadius: 'var(--radius-md)',
                fontWeight: '700',
                fontSize: '0.9rem',
                minHeight: '44px',
              }}
            >
              🚕 Book a Ride / Delivery →
            </Link>
            <button
              type="button"
              onClick={() => selectCustomerTab('bookings')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.7rem 1.1rem',
                borderRadius: 'var(--radius-md)',
                fontWeight: '700',
                fontSize: '0.88rem',
                backgroundColor: 'rgba(255, 255, 255, 0.1)',
                color: '#ffffff',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                minHeight: '44px',
                cursor: 'pointer',
              }}
            >
              📋 My Bookings ({rideStats.totalCount})
            </button>
          </div>
        </div>

        {/* Hero KPI Strip */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.85rem',
          }}
        >
          <div className="card-navy-glass" style={{ padding: '0.95rem 1.15rem', borderRadius: 'var(--radius-md)' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.3rem' }}>
              Active Trips
            </div>
            <div style={{ fontFamily: 'var(--font-heading)', fontSize: '1.5rem', fontWeight: '800', color: '#5eead4' }}>
              {rideStats.loading ? '…' : rideStats.activeCount}
            </div>
          </div>

          <div className="card-navy-glass" style={{ padding: '0.95rem 1.15rem', borderRadius: 'var(--radius-md)' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.3rem' }}>
              Completed Trips
            </div>
            <div style={{ fontFamily: 'var(--font-heading)', fontSize: '1.5rem', fontWeight: '800', color: '#6ee7b7' }}>
              {rideStats.loading ? '…' : rideStats.completedCount}
            </div>
          </div>

          <div className="card-navy-glass" style={{ padding: '0.95rem 1.15rem', borderRadius: 'var(--radius-md)' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.3rem' }}>
              Total Journeys
            </div>
            <div style={{ fontFamily: 'var(--font-heading)', fontSize: '1.5rem', fontWeight: '800', color: '#ffffff' }}>
              {rideStats.loading ? '…' : rideStats.totalCount}
            </div>
          </div>

          <div className="card-navy-glass" style={{ padding: '0.95rem 1.15rem', borderRadius: 'var(--radius-md)' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.3rem' }}>
              Account Standing
            </div>
            <div style={{ fontFamily: 'var(--font-heading)', fontSize: '1.05rem', fontWeight: '700', color: '#6ee7b7', display: 'flex', alignItems: 'center', gap: '0.4rem', paddingTop: '0.2rem' }}>
              <span>●</span> Verified Good Standing
            </div>
          </div>
        </div>
      </div>

      {/* Live Active Trip Spotlight */}
      {rideStats.activeRide && (
        <section
          id="dashboard-active-trip-spotlight"
          aria-label="Active Ride Spotlight"
          style={{
            marginBottom: '1.75rem',
            padding: '1.35rem 1.5rem',
            backgroundColor: '#f0fdfa',
            border: '1.5px solid #5eead4',
            borderLeft: '5px solid #0d9488',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow-sm)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.45rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: '800',
                  padding: '0.2rem 0.65rem',
                  borderRadius: '999px',
                  backgroundColor: '#0d9488',
                  color: '#ffffff',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Live • {rideStats.activeRide.status}
              </span>
              <span style={{ fontSize: '0.8rem', fontWeight: '700', color: '#0f766e' }}>
                {rideStats.activeRide.vehicleCategory || 'CAB'} • ₹{rideStats.activeRide.estimatedFare ?? '—'} (Est.)
              </span>
            </div>
            <div style={{ fontSize: '0.95rem', fontWeight: '700', color: 'var(--color-text-primary)' }}>
              📍 {rideStats.activeRide.pickup?.address || 'Pickup'} → 🏁 {rideStats.activeRide.destination?.address || 'Destination'}
            </div>
          </div>
          <Link
            to="/my-rides"
            className="btn-primary"
            style={{
              textDecoration: 'none',
              padding: '0.65rem 1.2rem',
              fontSize: '0.88rem',
              fontWeight: '700',
              minHeight: '42px',
            }}
          >
            Track Live Status →
          </Link>
        </section>
      )}

      {/* Customer Dashboard Sub-Navigation Tabs */}
      <nav
        aria-label="Customer Dashboard Sections"
        style={{
          display: 'flex',
          gap: '0.45rem',
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 'var(--radius-lg)',
          padding: '0.45rem',
          marginBottom: '1.5rem',
          overflowX: 'auto',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        {CUSTOMER_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`customer-tab-${tab.id}`}
              type="button"
              onClick={() => selectCustomerTab(tab.id)}
              style={{
                padding: '0.62rem 1.05rem',
                borderRadius: 'var(--radius-md)',
                border: 'none',
                background: isActive ? '#0f172a' : 'transparent',
                color: isActive ? '#ffffff' : '#475569',
                fontWeight: '700',
                fontSize: '0.86rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Notice Banner */}
      {refreshNotice && (
        <div
          role={refreshNotice.type === 'error' ? 'alert' : 'status'}
          style={{
            padding: '0.85rem 1.25rem',
            borderRadius: 'var(--radius-sm)',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            backgroundColor: refreshNotice.type === 'error' ? '#fef2f2' : '#ecfdf5',
            border: `1px solid ${refreshNotice.type === 'error' ? '#fecaca' : '#a7f3d0'}`,
            color: refreshNotice.type === 'error' ? '#dc2626' : '#059669',
            fontSize: '0.9rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span>{refreshNotice.type === 'error' ? '⚠️' : '✓'}</span>
            <span>{refreshNotice.message}</span>
          </div>
          <button
            onClick={() => setRefreshNotice(null)}
            aria-label="Dismiss message"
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

      {activeTab === 'home' && (
        <>
          {/* Mobility Hub Cards */}
          <section aria-labelledby="mobility-hub-heading" style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2
            id="mobility-hub-heading"
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '0.88rem',
              fontWeight: '700',
              color: 'var(--color-text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            Mobility Services & Shortcuts
          </h2>
          <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
            Quick access to booking, trip records & catalogue
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
            gap: '1rem',
          }}
        >
          {/* Book Ride Card */}
          <Link
            to="/book-ride"
            id="dashboard-book-ride-card"
            className="card-interactive"
            style={{
              textDecoration: 'none',
              padding: '1.4rem',
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderTop: '4px solid #0d9488',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-sm)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: '#f0fdfa',
                  border: '1px solid #ccfbf1',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.45rem',
                  marginBottom: '0.95rem',
                }}
              >
                🚕
              </div>
              <div
                style={{
                  fontWeight: '700',
                  fontSize: '1.05rem',
                  color: 'var(--color-text-primary)',
                  marginBottom: '0.35rem',
                  fontFamily: 'var(--font-heading)',
                }}
              >
                Book a Ride
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: '1.55' }}>
                Instant fare estimates and route simulation across MOVEX urban & logistics categories.
              </div>
            </div>
            <div
              style={{
                marginTop: '1.25rem',
                fontSize: '0.88rem',
                fontWeight: '700',
                color: '#0f766e',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              Start Booking →
            </div>
          </Link>

          {/* Ride History Card */}
          <Link
            to="/my-rides"
            id="dashboard-my-rides-card"
            className="card-interactive"
            style={{
              textDecoration: 'none',
              padding: '1.4rem',
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderTop: '4px solid #2563eb',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-sm)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: '#eff6ff',
                  border: '1px solid #dbeafe',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.45rem',
                  marginBottom: '0.95rem',
                }}
              >
                📋
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '0.35rem',
                }}
              >
                <span
                  style={{
                    fontWeight: '700',
                    fontSize: '1.05rem',
                    color: 'var(--color-text-primary)',
                    fontFamily: 'var(--font-heading)',
                  }}
                >
                  Ride History
                </span>
                {!rideStats.loading && rideStats.activeCount > 0 && (
                  <span
                    id="dashboard-active-rides-pill"
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: '700',
                      padding: '0.18rem 0.55rem',
                      borderRadius: '999px',
                      backgroundColor: '#eff6ff',
                      color: '#1d4ed8',
                      border: '1px solid #bfdbfe',
                    }}
                  >
                    {rideStats.activeCount} Active
                  </span>
                )}
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: '1.55' }}>
                Track live active requests, inspect completed trip records, or rebook favorite routes.
              </div>
            </div>
            <div
              style={{
                marginTop: '1.25rem',
                fontSize: '0.88rem',
                fontWeight: '700',
                color: '#1d4ed8',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              View Rides ({rideStats.loading ? '…' : rideStats.totalCount}) →
            </div>
          </Link>

          {/* 14-Service Catalogue Card */}
          <Link
            to="/services"
            id="dashboard-services-catalogue-card"
            className="card-interactive"
            style={{
              textDecoration: 'none',
              padding: '1.4rem',
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderTop: '4px solid #7c3aed',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-sm)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: '#f5f3ff',
                  border: '1px solid #ede9fe',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.45rem',
                  marginBottom: '0.95rem',
                }}
              >
                🧭
              </div>
              <div
                style={{
                  fontWeight: '700',
                  fontSize: '1.05rem',
                  color: 'var(--color-text-primary)',
                  marginBottom: '0.35rem',
                  fontFamily: 'var(--font-heading)',
                }}
              >
                14-Service Matrix
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: '1.55' }}>
                Browse all urban commute, rental, parcel, ambulance, and heavy logistics verticals.
              </div>
            </div>
            <div
              style={{
                marginTop: '1.25rem',
                fontSize: '0.88rem',
                fontWeight: '700',
                color: '#6d28d9',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              Explore Services →
            </div>
          </Link>
        </div>
      </section>

      {/* Quick Mode Selector & Popular Indore Routes */}
      <section aria-labelledby="quick-commute-heading" style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.9rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2
            id="quick-commute-heading"
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '0.88rem',
              fontWeight: '700',
              color: 'var(--color-text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            Quick Commute &amp; Popular Indore Routes
          </h2>
          <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
            Click any route to jump directly to simulated fare estimation
          </span>
        </div>

        {/* Vehicle Mode Quick Pills */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.6rem',
            marginBottom: '1rem',
          }}
        >
          {QUICK_MODE_PILLS.map((mode) => (
            <Link
              key={mode.label}
              to={mode.to}
              className="card-interactive"
              style={{
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.55rem 0.95rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '999px',
                fontSize: '0.84rem',
                fontWeight: '700',
                color: 'var(--color-text-primary)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <span>{mode.icon}</span>
              <span>{mode.label}</span>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: '700',
                  padding: '0.12rem 0.45rem',
                  borderRadius: '999px',
                  backgroundColor: '#f0fdfa',
                  color: '#0f766e',
                }}
              >
                {mode.note}
              </span>
            </Link>
          ))}
        </div>

        {/* One-Click Indore Routes Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))',
            gap: '0.9rem',
          }}
        >
          {QUICK_INDORE_ROUTES.map((route) => (
            <button
              key={route.id}
              type="button"
              onClick={() =>
                navigate('/book-ride', {
                  state: {
                    pickupAddress: route.pickupAddress,
                    pickupCoords: route.pickupCoords,
                    destAddress: route.destAddress,
                    destCoords: route.destCoords,
                    vehicleCategory: route.vehicleCategory,
                  },
                })
              }
              className="card-interactive"
              style={{
                textAlign: 'left',
                padding: '1.05rem 1.15rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderLeft: '4px solid #0d9488',
                borderRadius: 'var(--radius-md)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.55rem',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                  <span style={{ fontSize: '0.7rem', fontWeight: '700', color: '#0f766e', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    {route.tag}
                  </span>
                  <span style={{ fontSize: '0.72rem', fontWeight: '700', color: '#475569', backgroundColor: '#f1f5f9', padding: '0.12rem 0.45rem', borderRadius: '999px' }}>
                    {route.estDistance}
                  </span>
                </div>
                <div style={{ fontWeight: '700', fontSize: '0.94rem', color: 'var(--color-text-primary)', fontFamily: 'var(--font-heading)' }}>
                  {route.title}
                </div>
              </div>
              <div style={{ fontSize: '0.8rem', fontWeight: '700', color: '#0d9488', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span>{route.vehicleCategory === 'AUTO' ? '🛺 Auto Estimate' : '🚗 Cab Estimate'}</span>
                <span>Simulate →</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Journeys Timeline */}
      <section aria-labelledby="recent-journeys-heading" style={{ marginBottom: '2rem' }}>
        <div
          className="glass-card"
          style={{
            padding: '1.5rem 1.65rem',
            borderRadius: 'var(--radius-lg)',
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderTop: '4px solid #2563eb',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
            <div>
              <h2
                id="recent-journeys-heading"
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: '1.12rem',
                  fontWeight: '700',
                  color: 'var(--color-text-primary)',
                }}
              >
                Recent Journeys
              </h2>
              <p style={{ fontSize: '0.83rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                Your latest ride simulations and trip statuses in Indore.
              </p>
            </div>
            <Link
              to="/my-rides"
              className="btn-ghost"
              style={{ fontSize: '0.83rem', padding: '0.45rem 0.9rem', minHeight: '38px' }}
            >
              View All ({rideStats.loading ? '…' : rideStats.totalCount}) →
            </Link>
          </div>

          {rideStats.loading ? (
            <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '0.88rem' }}>
              Loading your trip records…
            </div>
          ) : rideStats.recentRides.length === 0 ? (
            <div
              style={{
                padding: '1.75rem 1.25rem',
                backgroundColor: '#f8fafc',
                border: '1px dashed #cbd5e1',
                borderRadius: 'var(--radius-md)',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '1.85rem', marginBottom: '0.45rem' }}>🗺️</div>
              <div style={{ fontWeight: '700', fontSize: '0.96rem', color: 'var(--color-text-primary)', marginBottom: '0.25rem' }}>
                No journeys recorded yet
              </div>
              <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
                Try any quick Indore route above or open the interactive route planner to test fare calculations.
              </p>
              <Link
                to="/book-ride"
                className="btn-primary"
                style={{ textDecoration: 'none', padding: '0.55rem 1.2rem', fontSize: '0.86rem' }}
              >
                Plan Your First Route →
              </Link>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {rideStats.recentRides.map((ride) => {
                const st = RIDE_STATUS_STYLE[ride.status] || RIDE_STATUS_STYLE.REQUESTED;
                return (
                  <div
                    key={ride.id || ride._id}
                    style={{
                      padding: '0.95rem 1.1rem',
                      backgroundColor: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: 'var(--radius-md)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                    }}
                  >
                    <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: '800',
                            padding: '0.15rem 0.55rem',
                            borderRadius: '999px',
                            backgroundColor: st.bg,
                            color: st.color,
                            border: `1px solid ${st.border}`,
                          }}
                        >
                          {ride.status}
                        </span>
                        <span style={{ fontSize: '0.76rem', fontWeight: '700', color: 'var(--color-text-secondary)' }}>
                          {ride.vehicleCategory || 'AUTO'}
                        </span>
                        {ride.createdAt && (
                          <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>
                            • {new Date(ride.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.88rem', fontWeight: '600', color: 'var(--color-text-primary)' }}>
                        {ride.pickup?.address || 'Indore Pickup'} → {ride.destination?.address || 'Indore Drop'}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                      <span style={{ fontWeight: '800', fontSize: '1rem', color: '#0f766e', fontFamily: 'var(--font-heading)' }}>
                        ₹{ride.estimatedFare ?? '—'}
                      </span>
                      <Link
                        to="/my-rides"
                        style={{ fontSize: '0.8rem', fontWeight: '700', color: '#1d4ed8', textDecoration: 'none' }}
                      >
                        Details →
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
        </>
      )}

      {/* ── CUSTOMER TAB: Browse All 14 MOVEX Services ── */}
      {activeTab === 'services' && (
        <section id="customer-services-section" aria-label="All 14 MOVEX Services" style={{ marginBottom: '2rem' }}>
          <div
            className="glass-card"
            style={{
              padding: '1.65rem',
              backgroundColor: '#ffffff',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid #e2e8f0',
              borderTop: '4px solid #0d9488',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.85rem', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.2rem', fontWeight: '800', margin: 0 }}>
                  All 14 MOVEX Mobility & Delivery Services
                </h2>
                <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                  Select any service below to calculate road-distance fare estimates and run a controlled booking simulation.
                </p>
              </div>
              <Link to="/book-ride" className="btn-primary" style={{ textDecoration: 'none', padding: '0.6rem 1.1rem', fontSize: '0.86rem', fontWeight: '700' }}>
                🗺️ Open Route Planner →
              </Link>
            </div>

            {loadingServices ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                Loading 14-service catalog…
              </div>
            ) : servicesList.length === 0 ? (
              <div style={{ padding: '1.5rem', backgroundColor: '#f8fafc', borderRadius: 'var(--radius-md)', border: '1px dashed #cbd5e1', textAlign: 'center' }}>
                <p style={{ color: 'var(--color-text-secondary)', marginBottom: '0.75rem' }}>
                  Browse our complete 14-service fleet catalog directly on the booking or catalog screen.
                </p>
                <Link to="/services" className="btn-secondary" style={{ textDecoration: 'none' }}>
                  Explore Full Service Directory →
                </Link>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))', gap: '1rem' }}>
                {servicesList.map((srv) => (
                  <div
                    key={srv.id || srv.slug}
                    className="card-interactive"
                    style={{
                      padding: '1.1rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid #e2e8f0',
                      backgroundColor: '#f8fafc',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
                        <span style={{ fontSize: '1.4rem' }}>{srv.icon || '🚕'}</span>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: '800',
                            padding: '0.18rem 0.55rem',
                            borderRadius: '999px',
                            backgroundColor: '#fffbeb',
                            color: '#b45309',
                            border: '1px solid #fde68a',
                          }}
                        >
                          {srv.availabilityLabel || 'Demo Simulation'}
                        </span>
                      </div>
                      <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', fontWeight: '700', margin: '0 0 0.3rem 0', color: 'var(--color-text-primary)' }}>
                        {srv.displayName || srv.name}
                      </h3>
                      <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', lineHeight: 1.5, margin: 0 }}>
                        {srv.shortDescription || 'Indore & regional controlled mobility simulation service.'}
                      </p>
                    </div>
                    <Link
                      to={`/book-ride?service=${encodeURIComponent(srv.id || '')}`}
                      className="btn-secondary"
                      style={{ textDecoration: 'none', textAlign: 'center', justifyContent: 'center', fontSize: '0.82rem', fontWeight: '700', padding: '0.5rem 0.75rem' }}
                    >
                      Estimate & Simulate →
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── CUSTOMER TAB: My Bookings & Cancellation ── */}
      {activeTab === 'bookings' && (
        <section id="customer-bookings-section" aria-label="My Simulated Bookings" style={{ marginBottom: '2rem' }}>
          <div
            className="glass-card"
            style={{
              padding: '1.65rem',
              backgroundColor: '#ffffff',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid #e2e8f0',
              borderTop: '4px solid #2563eb',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.85rem', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.2rem', fontWeight: '800', margin: 0 }}>
                  My Simulated Bookings
                </h2>
                <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                  Current and past ride or delivery simulations, road-distance fare estimates, and inline cancellation.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                {['ALL', 'ACTIVE', 'COMPLETED', 'CANCELLED'].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setBookingFilter(f)}
                    style={{
                      padding: '0.4rem 0.75rem',
                      borderRadius: '999px',
                      fontSize: '0.78rem',
                      fontWeight: '700',
                      cursor: 'pointer',
                      border: bookingFilter === f ? '1px solid #1d4ed8' : '1px solid #cbd5e1',
                      background: bookingFilter === f ? '#eff6ff' : '#ffffff',
                      color: bookingFilter === f ? '#1d4ed8' : '#475569',
                    }}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {rideStats.loading ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                Loading your simulated bookings…
              </div>
            ) : (() => {
              const filteredBookings = (rideStats.allRides || []).filter((r) => {
                if (bookingFilter === 'ALL') return true;
                if (bookingFilter === 'ACTIVE') {
                  return ['REQUESTED', 'SCHEDULED', 'MATCHING', 'ACCEPTED', 'ARRIVING', 'IN_PROGRESS'].includes(r.status);
                }
                return r.status === bookingFilter;
              });

              if (filteredBookings.length === 0) {
                return (
                  <div style={{ padding: '2rem', backgroundColor: '#f8fafc', borderRadius: 'var(--radius-md)', border: '1px dashed #cbd5e1', textAlign: 'center' }}>
                    <p style={{ color: 'var(--color-text-secondary)', marginBottom: '0.85rem', fontSize: '0.92rem' }}>
                      No bookings match the "{bookingFilter}" filter yet.
                    </p>
                    <Link to="/book-ride" className="btn-primary" style={{ textDecoration: 'none' }}>
                      🚕 Plan a New Simulated Booking →
                    </Link>
                  </div>
                );
              }

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  {filteredBookings.map((ride) => {
                    const rideId = ride.id || ride._id;
                    const st = RIDE_STATUS_STYLE[ride.status] || RIDE_STATUS_STYLE.REQUESTED;
                    const canCancel = ['REQUESTED', 'SCHEDULED', 'MATCHING', 'ACCEPTED'].includes(ride.status);

                    return (
                      <div
                        key={rideId}
                        style={{
                          padding: '1rem 1.15rem',
                          backgroundColor: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: 'var(--radius-md)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '0.85rem',
                        }}
                      >
                        <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
                            <span
                              style={{
                                fontSize: '0.72rem',
                                fontWeight: '800',
                                padding: '0.15rem 0.55rem',
                                borderRadius: '999px',
                                backgroundColor: st.bg,
                                color: st.color,
                                border: `1px solid ${st.border}`,
                              }}
                            >
                              {ride.status}
                            </span>
                            <span style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-text-primary)' }}>
                              {ride.serviceId || ride.vehicleCategory || 'CAB'}
                            </span>
                            {ride.distanceKm != null && (
                              <span style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                                • {Number(ride.distanceKm).toFixed(1)} km road route
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.9rem', fontWeight: '700', color: 'var(--color-text-primary)' }}>
                            📍 {ride.pickup?.address || 'Pickup'} → 🏁 {ride.destination?.address || 'Destination'}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                            {ride.createdAt ? `Booked on ${new Date(ride.createdAt).toLocaleString('en-IN')}` : 'Simulated trip'}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: '1.05rem', fontWeight: '800', color: '#0f766e', fontFamily: 'var(--font-heading)' }}>
                              ₹{ride.estimatedFare ?? '—'}
                            </div>
                            <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>Est. Simulation</div>
                          </div>

                          <Link
                            to="/my-rides"
                            className="btn-ghost"
                            style={{ fontSize: '0.8rem', padding: '0.45rem 0.75rem', textDecoration: 'none' }}
                          >
                            Journey Details
                          </Link>

                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => handleCancelSimulatedBooking(rideId)}
                              disabled={cancellingRideId === rideId}
                              style={{
                                padding: '0.45rem 0.8rem',
                                borderRadius: 'var(--radius-md)',
                                border: '1px solid #fecaca',
                                backgroundColor: '#fef2f2',
                                color: '#b91c1c',
                                fontWeight: '700',
                                fontSize: '0.8rem',
                                cursor: 'pointer',
                              }}
                            >
                              {cancellingRideId === rideId ? 'Cancelling…' : 'Cancel Booking'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </section>
      )}

      {/* Profile, Support & Security 2-Column Layout */}
      {activeTab === 'profile' && (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
          gap: '1.25rem',
          marginBottom: '2rem',
          alignItems: 'start',
        }}
      >
        {/* Profile Details Card */}
        <section aria-labelledby="profile-details-heading">
          <div
            className="glass-card"
            style={{
              padding: '1.65rem',
              borderRadius: 'var(--radius-lg)',
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
                marginBottom: '1.35rem',
                paddingBottom: '1rem',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <div>
                <h2
                  id="profile-details-heading"
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: '1.15rem',
                    fontWeight: '700',
                    color: 'var(--color-text-primary)',
                  }}
                >
                  Profile & Identity
                </h2>
                <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                  Authoritative account details verified by MOVEX authentication services.
                </p>
              </div>

              <button
                id="refresh-profile-btn"
                onClick={handleRefreshProfile}
                disabled={refreshing}
                className="btn-ghost"
                style={{
                  fontSize: '0.84rem',
                  padding: '0.45rem 0.95rem',
                  minHeight: '40px',
                }}
              >
                {refreshing ? 'Refreshing…' : '🔄 Refresh Details'}
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
                gap: '0.85rem',
              }}
            >
              <ProfileRow
                label="Full Name"
                value={user?.name || '—'}
                badge={
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: '700',
                      padding: '0.15rem 0.5rem',
                      borderRadius: '999px',
                      backgroundColor: '#eff6ff',
                      color: '#1d4ed8',
                    }}
                  >
                    Verified
                  </span>
                }
              />

              <ProfileRow
                label="Email Address"
                value={user?.email || '—'}
                badge={
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: '700',
                      padding: '0.15rem 0.5rem',
                      borderRadius: '999px',
                      backgroundColor: '#ecfdf5',
                      color: '#047857',
                    }}
                  >
                    Primary
                  </span>
                }
              />

              <ProfileRow
                label="Mobile Number"
                value={user?.phone || '—'}
                badge={
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: '700',
                      padding: '0.15rem 0.5rem',
                      borderRadius: '999px',
                      backgroundColor: '#f1f5f9',
                      color: '#334155',
                    }}
                  >
                    SMS Enabled
                  </span>
                }
              />

              <ProfileRow
                label="Platform Role"
                value={
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.2rem 0.65rem',
                      backgroundColor: role.bg,
                      border: `1px solid ${role.border}`,
                      borderRadius: '999px',
                      color: role.color,
                      fontSize: '0.82rem',
                      fontWeight: '700',
                    }}
                  >
                    {role.icon} {role.label}
                  </span>
                }
              />

              <ProfileRow
                label="Member Since"
                value={
                  user?.createdAt
                    ? new Date(user.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })
                    : '—'
                }
              />

              <ProfileRow
                label="Account State"
                value={
                  <span style={{ color: '#047857', fontWeight: '700', fontSize: '0.9rem' }}>
                    ● Active in good standing
                  </span>
                }
              />
            </div>

            {/* Edit Customer Profile Settings Form */}
            <form
              id="customer-profile-edit-form"
              onSubmit={handleSaveCustomerProfile}
              style={{
                marginTop: '1.35rem',
                paddingTop: '1.15rem',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.8rem',
              }}
            >
              <div style={{ fontSize: '0.9rem', fontWeight: '700', color: 'var(--color-text-primary)' }}>
                Update Profile Settings
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                <div>
                  <label htmlFor="customer-profile-name" style={{ display: 'block', fontSize: '0.78rem', fontWeight: '600', color: 'var(--color-text-secondary)', marginBottom: '0.3rem' }}>
                    Full Name
                  </label>
                  <input
                    id="customer-profile-name"
                    type="text"
                    value={profileForm.name}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, name: e.target.value }))}
                    required
                    minLength={2}
                    style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                  />
                </div>
                <div>
                  <label htmlFor="customer-profile-phone" style={{ display: 'block', fontSize: '0.78rem', fontWeight: '600', color: 'var(--color-text-secondary)', marginBottom: '0.3rem' }}>
                    10-Digit Mobile Number
                  </label>
                  <input
                    id="customer-profile-phone"
                    type="tel"
                    value={profileForm.phone}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="98XXXXXXXX"
                    style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                  />
                </div>
              </div>
              <div>
                <button
                  id="customer-profile-save-btn"
                  type="submit"
                  disabled={savingProfile}
                  className="btn-primary"
                  style={{ fontSize: '0.84rem', padding: '0.55rem 1.05rem', fontWeight: '700' }}
                >
                  {savingProfile ? 'Saving Changes…' : 'Save Profile Changes'}
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* Account Security & Safe Session Notice */}
        <section aria-labelledby="security-heading" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div
            style={{
              padding: '1.65rem',
              backgroundColor: '#ffffff',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid #e2e8f0',
              borderTop: '4px solid #0f172a',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.75rem' }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  backgroundColor: '#f1f5f9',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.15rem',
                }}
              >
                🔒
              </div>
              <h2
                id="security-heading"
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: '1.05rem',
                  fontWeight: '700',
                  color: 'var(--color-text-primary)',
                }}
              >
                Security & Privacy Protection
              </h2>
            </div>
            <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)', lineHeight: '1.65', marginBottom: '1rem' }}>
              Your account is authenticated via cryptographically signed JWT bearer tokens with standard bcrypt password hashing. Sensitive credentials, security secrets, and password hashes are never exposed in responses or stored in client-accessible DOM attributes.
            </p>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <span style={{ fontSize: '0.75rem', fontWeight: '600', padding: '0.25rem 0.65rem', borderRadius: '999px', backgroundColor: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' }}>
                ✓ JWT Session Verified
              </span>
              <span style={{ fontSize: '0.75rem', fontWeight: '600', padding: '0.25rem 0.65rem', borderRadius: '999px', backgroundColor: '#f0fdfa', color: '#0f766e', border: '1px solid #99f6e4' }}>
                ✓ Demo Guardrails Active
              </span>
            </div>
          </div>

          <div
            style={{
              padding: '1.35rem 1.65rem',
              backgroundColor: '#f8fafc',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.85rem',
            }}
          >
            <Link
              to="/"
              className="btn-ghost"
              style={{ minHeight: '42px', display: 'inline-flex', alignItems: 'center' }}
            >
              ← Return to Home
            </Link>

            <button
              id="dashboard-logout-btn"
              onClick={() => setConfirmLogoutOpen(true)}
              className="btn-ghost"
              style={{
                minHeight: '42px',
                borderColor: '#fecaca',
                backgroundColor: '#fef2f2',
                color: '#dc2626',
                fontWeight: '700',
              }}
            >
              Sign Out of MOVEX
            </button>
          </div>

          {/* Customer Help & Support Box */}
          <div
            id="customer-help-support-card"
            style={{
              padding: '1.35rem 1.65rem',
              backgroundColor: '#ffffff',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid #e2e8f0',
              borderLeft: '4px solid #0d9488',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', fontWeight: '700', margin: '0 0 0.45rem 0', color: 'var(--color-text-primary)' }}>
              🆘 Help & Support (Indore Demo Desk)
            </h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', lineHeight: 1.55, margin: '0 0 0.75rem 0' }}>
              Need help with route calculation, booking cancellations, or fare estimates in Indore & Pithampur? Contact MOVEX Customer Support at <strong>support@movex.demo</strong> or check <Link to="/services" style={{ color: '#0f766e', fontWeight: '700' }}>Service Guidelines</Link>.
            </p>
            <div style={{ fontSize: '0.78rem', color: '#475569', backgroundColor: '#f8fafc', padding: '0.55rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid #e2e8f0' }}>
              Active safeguards: <strong>{demoMode ? 'DEMO_MODE=true' : 'DEMO_MODE=false'}</strong> • Commercial Dispatch: <strong>{commercial?.dispatchAuthorized ? 'Authorized' : 'Locked Pending License'}</strong> • Road distances via OSRM
            </div>
          </div>
        </section>
      </div>
      )}

      {/* Accessible In-App Logout Confirmation Modal */}
      {confirmLogoutOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-dialog-title"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 'var(--radius-lg)',
              maxWidth: '440px',
              width: '100%',
              padding: '1.75rem',
              boxShadow: 'var(--shadow-lg)',
              border: '1px solid var(--color-brand-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.75rem' }}>
              <span style={{ fontSize: '1.5rem' }}>🚪</span>
              <h3
                id="logout-dialog-title"
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: '1.15rem',
                  fontWeight: '700',
                  color: 'var(--color-text-primary)',
                }}
              >
                Confirm Sign Out
              </h3>
            </div>

            <p style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', lineHeight: '1.5', marginBottom: '1.5rem' }}>
              Are you sure you want to sign out? Your authenticated session will be closed and real-time socket connections will be safely disconnected.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                id="cancel-logout-btn"
                onClick={() => setConfirmLogoutOpen(false)}
                className="btn-ghost"
                style={{ minHeight: '44px', padding: '0.5rem 1.25rem' }}
              >
                Stay Signed In
              </button>
              <button
                id="confirm-logout-btn"
                onClick={handleLogoutConfirm}
                className="btn-primary"
                style={{
                  minHeight: '44px',
                  padding: '0.5rem 1.25rem',
                  backgroundColor: '#dc2626',
                  borderColor: '#dc2626',
                }}
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProfileRow({ label, value, badge }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.4rem',
        padding: '0.9rem 1rem',
        backgroundColor: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: '12px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <span
          style={{
            fontSize: '0.74rem',
            fontWeight: '700',
            color: 'var(--color-text-muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
          }}
        >
          {label}
        </span>
        {badge}
      </div>
      <div style={{ color: 'var(--color-text-primary)', fontSize: '0.95rem', fontWeight: '600', wordBreak: 'break-word' }}>
        {value}
      </div>
    </div>
  );
}

export default DashboardPage;

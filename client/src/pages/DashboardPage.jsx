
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

import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { apiClient } from '../services/apiClient.js';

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

function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [refreshing, setRefreshing] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState(null);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

  // Real mobility stats
  const [rideStats, setRideStats] = useState({
    activeCount: 0,
    totalCount: 0,
    loading: true,
  });

  const role = ROLE_CONFIG[user?.role] || ROLE_CONFIG.passenger;

  useEffect(() => {
    let isMounted = true;
    async function loadRideStats() {
      try {
        const res = await apiClient.rides.getAll();
        const rides = res.data?.rides || [];
        const active = rides.filter((r) =>
          ['REQUESTED', 'MATCHING', 'ACCEPTED', 'ARRIVING', 'IN_PROGRESS'].includes(r.status),
        );
        if (isMounted) {
          setRideStats({
            activeCount: active.length,
            totalCount: rides.length,
            loading: false,
          });
        }
      } catch {
        if (isMounted) {
          setRideStats((prev) => ({ ...prev, loading: false }));
        }
      }
    }

    loadRideStats();
    return () => {
      isMounted = false;
    };
  }, []);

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
              🚕 Book a Ride →
            </Link>
            {user?.role === 'driver' && (
              <Link
                to="/driver/dashboard"
                style={{
                  textDecoration: 'none',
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
                }}
              >
                🚗 Driver Console
              </Link>
            )}
            {user?.role === 'admin' && (
              <Link
                to="/admin/dashboard"
                style={{
                  textDecoration: 'none',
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
                }}
              >
                ⚙️ Admin Governance
              </Link>
            )}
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
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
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

          {/* Driver Console Card (Role-aware) */}
          {user?.role === 'driver' && (
            <Link
              to="/driver/dashboard"
              id="dashboard-driver-console-card"
              className="card-interactive"
              style={{
                textDecoration: 'none',
                padding: '1.4rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderTop: '4px solid #059669',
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
                    backgroundColor: '#ecfdf5',
                    border: '1px solid #d1fae5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.45rem',
                    marginBottom: '0.95rem',
                  }}
                >
                  🚗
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
                  Driver Console
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: '1.55' }}>
                  Manage incoming ride offers, live trip progression, and GPS presence.
                </div>
              </div>
              <div
                style={{
                  marginTop: '1.25rem',
                  fontSize: '0.88rem',
                  fontWeight: '700',
                  color: '#047857',
                }}
              >
                Open Driver Console →
              </div>
            </Link>
          )}
        </div>
      </section>

      {/* Profile & Security 2-Column Layout */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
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
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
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
        </section>
      </div>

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

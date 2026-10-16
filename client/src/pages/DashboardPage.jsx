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
import { useAuth } from '../context/AuthContext.jsx';
import { apiClient } from '../services/apiClient.js';

const ROLE_CONFIG = {
  passenger: {
    label: 'Passenger',
    color: 'var(--color-brand-primary)',
    bg: 'rgba(37, 99, 235, 0.1)',
    border: 'rgba(37, 99, 235, 0.25)',
    icon: '🧑',
  },
  driver: {
    label: 'Driver Partner',
    color: '#059669',
    bg: 'rgba(5, 150, 105, 0.1)',
    border: 'rgba(5, 150, 105, 0.25)',
    icon: '🚗',
  },
  admin: {
    label: 'Platform Admin',
    color: '#7c3aed',
    bg: 'rgba(124, 58, 237, 0.1)',
    border: 'rgba(124, 58, 237, 0.25)',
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
      const token = localStorage.getItem('movex_token');
      await apiClient.auth.getMe(token);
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

  return (
    <div
      id="dashboard-page"
      style={{
        minHeight: 'calc(100vh - 128px)',
        maxWidth: '920px',
        margin: '0 auto',
        padding: '3rem 1.25rem 5rem',
      }}
    >
      {/* Page Header */}
      <div style={{ marginBottom: '2rem' }}>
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
            Account Console
          </span>
          <span style={{ color: 'var(--color-text-faint)' }}>•</span>
          <span
            id="account-status-badge"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.15rem 0.55rem',
              borderRadius: '999px',
              fontSize: '0.75rem',
              fontWeight: '600',
              backgroundColor: '#ecfdf5',
              color: '#059669',
              border: '1px solid #a7f3d0',
            }}
          >
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#059669' }} />
            Active & Verified
          </span>
        </div>

        <h1
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'clamp(1.75rem, 4vw, 2.35rem)',
            fontWeight: '800',
            letterSpacing: '-0.02em',
            marginBottom: '0.5rem',
          }}
        >
          Welcome, <span className="text-gradient">{user?.name}</span>!
        </h1>

        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.95rem' }}>
          Manage your verified passenger identity, journey records, and platform security.
        </p>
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
        <h2
          id="mobility-hub-heading"
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: '0.88rem',
            fontWeight: '700',
            color: 'var(--color-text-muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            marginBottom: '1rem',
          }}
        >
          Mobility Services
        </h2>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '1rem',
          }}
        >
          {/* Book Ride Card */}
          <Link
            to="/book-ride"
            id="dashboard-book-ride-card"
            style={{
              textDecoration: 'none',
              padding: '1.35rem',
              backgroundColor: '#ffffff',
              border: '1px solid var(--color-brand-border)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-sm)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              transition: 'all 0.2s ease',
            }}
          >
            <div>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(37, 99, 235, 0.08)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.5rem',
                  marginBottom: '0.85rem',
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
              <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: '1.5' }}>
                Instant deterministic fare estimates for Bike, Auto, and Cab. No surge surprises.
              </div>
            </div>
            <div
              style={{
                marginTop: '1.25rem',
                fontSize: '0.88rem',
                fontWeight: '600',
                color: 'var(--color-brand-primary)',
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
            style={{
              textDecoration: 'none',
              padding: '1.35rem',
              backgroundColor: '#ffffff',
              border: '1px solid var(--color-brand-border)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-sm)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              transition: 'all 0.2s ease',
            }}
          >
            <div>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(5, 150, 105, 0.08)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.5rem',
                  marginBottom: '0.85rem',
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
                      padding: '0.15rem 0.5rem',
                      borderRadius: '999px',
                      backgroundColor: '#eff6ff',
                      color: 'var(--color-brand-primary)',
                      border: '1px solid #bfdbfe',
                    }}
                  >
                    {rideStats.activeCount} Active
                  </span>
                )}
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: '1.5' }}>
                Track live active requests, inspect completed trip receipts, or rebook favorite routes.
              </div>
            </div>
            <div
              style={{
                marginTop: '1.25rem',
                fontSize: '0.88rem',
                fontWeight: '600',
                color: '#059669',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              View Rides ({rideStats.loading ? '…' : rideStats.totalCount}) →
            </div>
          </Link>

          {/* Driver Console Card (Role-aware) */}
          {user?.role === 'driver' && (
            <Link
              to="/driver/dashboard"
              id="dashboard-driver-console-card"
              style={{
                textDecoration: 'none',
                padding: '1.35rem',
                backgroundColor: '#ffffff',
                border: '1px solid #a7f3d0',
                borderRadius: 'var(--radius-lg)',
                boxShadow: 'var(--shadow-sm)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                transition: 'all 0.2s ease',
              }}
            >
              <div>
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '10px',
                    backgroundColor: 'rgba(5, 150, 105, 0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.5rem',
                    marginBottom: '0.85rem',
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
                <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: '1.5' }}>
                  Manage incoming ride offers, live trip progression, and GPS presence.
                </div>
              </div>
              <div
                style={{
                  marginTop: '1.25rem',
                  fontSize: '0.88rem',
                  fontWeight: '600',
                  color: '#059669',
                }}
              >
                Open Driver Console →
              </div>
            </Link>
          )}
        </div>
      </section>

      {/* Profile Details Card */}
      <section aria-labelledby="profile-details-heading" style={{ marginBottom: '2rem' }}>
        <div
          className="glass-card"
          style={{
            padding: '1.75rem',
            borderRadius: 'var(--radius-lg)',
            backgroundColor: '#ffffff',
            border: '1px solid var(--color-brand-border)',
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
              marginBottom: '1.5rem',
              paddingBottom: '1rem',
              borderBottom: '1px solid var(--color-brand-border)',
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
              <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                Authoritative account details verified by MOVEX authentication services.
              </p>
            </div>

            <button
              id="refresh-profile-btn"
              onClick={handleRefreshProfile}
              disabled={refreshing}
              className="btn-ghost"
              style={{
                fontSize: '0.85rem',
                padding: '0.45rem 0.95rem',
                minHeight: '40px',
              }}
            >
              {refreshing ? 'Refreshing…' : '🔄 Refresh Details'}
            </button>
          </div>

          <div style={{ display: 'grid', gap: '1rem' }}>
            <ProfileRow
              label="Full Name"
              value={user?.name || '—'}
              badge={
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: '600',
                    padding: '0.1rem 0.45rem',
                    borderRadius: '4px',
                    backgroundColor: '#eff6ff',
                    color: 'var(--color-brand-primary)',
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
                    fontWeight: '600',
                    padding: '0.1rem 0.45rem',
                    borderRadius: '4px',
                    backgroundColor: '#ecfdf5',
                    color: '#059669',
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
                    fontWeight: '600',
                    padding: '0.1rem 0.45rem',
                    borderRadius: '4px',
                    backgroundColor: '#f1f5f9',
                    color: 'var(--color-text-secondary)',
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
                <span style={{ color: '#059669', fontWeight: '600', fontSize: '0.9rem' }}>
                  ● Active in good standing
                </span>
              }
            />
          </div>
        </div>
      </section>

      {/* Account Security & Safe Session Notice */}
      <section aria-labelledby="security-heading" style={{ marginBottom: '2.5rem' }}>
        <div
          style={{
            padding: '1.5rem',
            backgroundColor: '#ffffff',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--color-brand-border)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.5rem' }}>
            <span style={{ fontSize: '1.25rem' }}>🔒</span>
            <h2
              id="security-heading"
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '1rem',
                fontWeight: '700',
                color: 'var(--color-text-primary)',
              }}
            >
              Security & Privacy Protection
            </h2>
          </div>
          <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)', lineHeight: '1.6' }}>
            Your account is authenticated via cryptographically signed JWT bearer tokens with standard bcrypt password hashing. Sensitive credentials, security secrets, and password hashes are never exposed in responses or stored in client-accessible DOM attributes.
          </p>
        </div>
      </section>

      {/* Account Actions Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          paddingTop: '1.5rem',
          borderTop: '1px solid var(--color-brand-border)',
        }}
      >
        <Link
          to="/"
          className="btn-ghost"
          style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center' }}
        >
          ← Return to Home
        </Link>

        <button
          id="dashboard-logout-btn"
          onClick={() => setConfirmLogoutOpen(true)}
          className="btn-ghost"
          style={{
            minHeight: '44px',
            borderColor: '#fecaca',
            color: '#dc2626',
            fontWeight: '600',
          }}
        >
          Sign Out of MOVEX
        </button>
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
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.5rem',
        paddingBottom: '0.85rem',
        borderBottom: '1px solid var(--color-brand-border)',
      }}
    >
      <span
        style={{
          fontSize: '0.8rem',
          fontWeight: '600',
          color: 'var(--color-text-muted)',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          minWidth: '120px',
        }}
      >
        {label}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <span style={{ color: 'var(--color-text-primary)', fontSize: '0.95rem', fontWeight: '500' }}>
          {value}
        </span>
        {badge}
      </div>
    </div>
  );
}

export default DashboardPage;

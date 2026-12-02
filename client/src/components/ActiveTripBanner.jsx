/**
 * MOVEX — ActiveTripBanner Component
 *
 * Global, persistent floating active trip banner for authenticated passengers:
 * - Appears on all pages when a ride is in progress (REQUESTED, MATCHING, ACCEPTED, ARRIVING, IN_PROGRESS).
 * - Suppressed on /book-ride and /rides/book (where the full tracking console is already visible).
 * - Excluded for drivers, administrators, and unauthenticated visitors.
 * - Displays high-level status, vehicle category, and assigned driver name when available.
 * - SECURITY INVARIANT: NEVER displays 4-digit ride OTP, phone numbers, or full exact addresses.
 * - Handles terminal transitions (COMPLETED, CANCELLED) with a brief 5-second notification.
 * - Fully accessible (role="region", aria-live="polite", >= 44px touch target) and mobile-responsive.
 */

import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { useActiveRide } from '../hooks/useActiveRide.js';

const STATUS_CONFIG = Object.freeze({
  REQUESTED: {
    label: 'Request Placed',
    subtext: 'Finding nearby drivers…',
    icon: '⏳',
    color: '#3b82f6',
    pulse: true,
  },
  MATCHING: {
    label: 'Matching Driver',
    subtext: 'Connecting to nearest partner…',
    icon: '🔍',
    color: '#f59e0b',
    pulse: true,
  },
  ACCEPTED: {
    label: 'Driver Confirmed',
    subtext: 'Driver is on the way',
    icon: '✅',
    color: '#10b981',
    pulse: false,
  },
  ARRIVING: {
    label: 'Driver Arriving',
    subtext: 'Approaching your pickup point',
    icon: '🛺',
    color: '#10b981',
    pulse: true,
  },
  IN_PROGRESS: {
    label: 'Trip in Progress',
    subtext: 'Heading to destination',
    icon: '📍',
    color: '#6366f1',
    pulse: false,
  },
  COMPLETED: {
    label: 'Trip Completed',
    subtext: 'Thank you for riding with MOVEX',
    icon: '🎉',
    color: '#10b981',
    pulse: false,
  },
  CANCELLED: {
    label: 'Ride Cancelled',
    subtext: 'Booking was cancelled',
    icon: '❌',
    color: '#ef4444',
    pulse: false,
  },
});

const CATEGORY_NAMES = Object.freeze({
  AUTO: 'Auto',
  CAB: 'Car',
  BIKE: 'Bike',
  E_RICKSHAW: 'E-Rickshaw',
  MINI_TRUCK: 'Mini Truck',
});

export default function ActiveTripBanner() {
  const { user, isAuthenticated } = useAuth();
  const { activeRide, terminalNotification, clearActiveRide } = useActiveRide();
  const location = useLocation();
  const navigate = useNavigate();

  // 1. Role safeguard: Only show for authenticated passengers
  if (!isAuthenticated || user?.role !== 'passenger') {
    return null;
  }

  // 2. Route safeguard: Suppress on booking console where full active tracking card is displayed
  const currentPath = location.pathname.toLowerCase().replace(/\/+$/, '');
  if (currentPath === '/book-ride' || currentPath === '/rides/book') {
    return null;
  }

  // 3. Status check: Determine if an active ride or terminal notification exists
  const currentStatus = terminalNotification?.status || activeRide?.status;
  if (!currentStatus) {
    return null;
  }

  const config = STATUS_CONFIG[currentStatus] || {
    label: currentStatus,
    subtext: 'Tap to view details',
    icon: '🚗',
    color: '#3b82f6',
    pulse: false,
  };

  const isTerminal = currentStatus === 'COMPLETED' || currentStatus === 'CANCELLED';
  const categoryName = CATEGORY_NAMES[activeRide?.vehicleCategory] || activeRide?.vehicleCategory || 'Ride';
  const driverName = activeRide?.assignedDriver?.name;

  function handleBannerClick() {
    navigate('/book-ride');
  }

  function handleDismiss(e) {
    e.stopPropagation();
    clearActiveRide();
  }

  return (
    <aside
      id="active-trip-banner"
      role="region"
      aria-label="Active trip status banner"
      aria-live="polite"
      onClick={handleBannerClick}
      style={{
        position: 'fixed',
        bottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))',
        left: '1rem',
        right: '1rem',
        maxWidth: '520px',
        margin: '0 auto',
        zIndex: 90,
        backgroundColor: '#0f172a',
        color: '#ffffff',
        borderRadius: '16px',
        padding: '0.875rem 1.15rem',
        boxShadow: '0 12px 30px -4px rgba(0, 0, 0, 0.35), 0 4px 12px -2px rgba(0, 0, 0, 0.2)',
        border: `1.5px solid ${config.color}55`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.85rem',
        cursor: 'pointer',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
        minHeight: '56px',
      }}
    >
      {/* Left: Icon & High-level Status */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
        <div
          style={{
            width: '40px',
            height: '40px',
            borderRadius: '12px',
            backgroundColor: `${config.color}22`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.25rem',
            flexShrink: 0,
            border: `1px solid ${config.color}44`,
          }}
          aria-hidden="true"
        >
          {config.icon}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '0.9rem',
                fontWeight: '700',
                letterSpacing: '-0.01em',
                color: '#ffffff',
                lineHeight: 1.25,
              }}
            >
              {config.label}
            </span>

            {!isTerminal && (
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: '600',
                  padding: '0.15rem 0.5rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(255, 255, 255, 0.12)',
                  color: '#e2e8f0',
                  lineHeight: 1,
                }}
              >
                MOVEX {categoryName}
              </span>
            )}
          </div>

          <span
            style={{
              fontSize: '0.78rem',
              color: '#94a3b8',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              marginTop: '0.2rem',
            }}
          >
            {driverName ? `Driver: ${driverName} • Tap to track` : config.subtext}
          </span>
        </div>
      </div>

      {/* Right: Action or Dismiss */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
        {isTerminal ? (
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss trip notification"
            style={{
              background: 'none',
              border: 'none',
              color: '#94a3b8',
              fontSize: '1.1rem',
              padding: '0.4rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: '44px',
              minHeight: '44px',
            }}
          >
            ✕
          </button>
        ) : (
          <span
            style={{
              fontSize: '0.78rem',
              fontWeight: '600',
              padding: '0.4rem 0.75rem',
              borderRadius: '10px',
              backgroundColor: 'rgba(255, 255, 255, 0.1)',
              color: '#f8fafc',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              minHeight: '36px',
            }}
            aria-hidden="true"
          >
            View →
          </span>
        )}
      </div>
    </aside>
  );
}

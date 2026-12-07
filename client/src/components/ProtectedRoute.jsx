/**
 * MOVEX — ProtectedRoute Component
 *
 * Wraps routes that require authentication.
 * Redirects unauthenticated users to /login.
 * Shows nothing while the initial session is loading (avoids flash of redirect).
 *
 * Usage in App.jsx:
 *   <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
 */

import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { isAuthorizedAdminEmail } from '../utils/adminAuth.js';

function ProtectedRoute({ children, requiredRole = null }) {
  const { user, isAuthenticated, loading } = useAuth();
  const location = useLocation();

  // While checking the stored session, render nothing to avoid a flicker
  if (loading) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 'calc(100vh - 128px)',
          color: 'var(--color-text-muted)',
          fontFamily: 'var(--font-body)',
          fontSize: '0.9rem',
        }}
      >
        Verifying session…
      </div>
    );
  }

  if (!isAuthenticated) {
    // Preserve the intended destination so we can redirect back after login
    const adminNotice =
      requiredRole === 'admin'
        ? 'Admin Dashboard access is restricted. Sign in with the authorized admin credentials.'
        : undefined;
    const loginPath = requiredRole === 'admin' ? '/admin/login' : '/login';
    return <Navigate to={loginPath} state={{ from: location, notice: adminNotice }} replace />;
  }

  // Enforce strict Super Admin identity + role check (HTTP 403 UI equivalent for non-admin sessions)
  if (requiredRole === 'admin' && (user?.role !== 'admin' || !isAuthorizedAdminEmail(user?.email))) {
    const safeHome = user?.role === 'driver' ? '/driver/dashboard' : '/customer/dashboard';
    return (
      <div
        id="admin-access-forbidden"
        role="alert"
        style={{
          maxWidth: '520px',
          margin: '4rem auto',
          padding: '2rem',
          textAlign: 'center',
          backgroundColor: '#ffffff',
          border: '1px solid #fecaca',
          borderTop: '4px solid #dc2626',
          borderRadius: 'var(--radius-lg)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>🔒</div>
        <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.35rem', fontWeight: '800', color: '#991b1b', marginBottom: '0.5rem' }}>
          403 Forbidden — Restricted Super Admin Area
        </h1>
        <p style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', marginBottom: '1.25rem', lineHeight: 1.6 }}>
          Admin Dashboard access is restricted strictly to the sole authorized MOVEX Super Administrator account verified on the backend.
        </p>
        <Navigate to={safeHome} replace />
      </div>
    );
  }

  // If a specific role is required and user does not match
  if (requiredRole && user?.role !== requiredRole) {
    const fallback =
      user?.role === 'admin' && isAuthorizedAdminEmail(user?.email)
        ? '/admin/dashboard'
        : user?.role === 'driver'
        ? '/driver/dashboard'
        : '/customer/dashboard';
    return <Navigate to={fallback} replace />;
  }

  return children;
}

export default ProtectedRoute;

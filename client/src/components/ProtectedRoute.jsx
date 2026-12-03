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
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Enforce strict admin identity check in addition to role check
  if (requiredRole === 'admin' && (user?.role !== 'admin' || !isAuthorizedAdminEmail(user?.email))) {
    const fallback = user?.role === 'driver' ? '/driver/dashboard' : '/rides/book';
    return <Navigate to={fallback} replace />;
  }

  // If a specific role is required and user does not match
  if (requiredRole && user?.role !== requiredRole) {
    const fallback =
      user?.role === 'admin' && isAuthorizedAdminEmail(user?.email)
        ? '/admin/dashboard'
        : user?.role === 'driver'
        ? '/driver/dashboard'
        : '/rides/book';
    return <Navigate to={fallback} replace />;
  }

  return children;
}

export default ProtectedRoute;

/**
 * MOVEX — Dedicated Super Admin Login Portal (`/admin/login`)
 *
 * Security controls:
 *  - Isolated from passenger and driver public registration/reset flows
 *  - Verifies credentials strictly on the backend via POST /api/auth/admin/login
 *  - Never embeds hardcoded admin passwords or digests
 *  - Maintains session solely via backend HttpOnly cookie
 */

import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { isAuthorizedAdminEmail, normalizeAdminLoginEmail } from '../utils/adminAuth.js';

function AdminLoginPage() {
  const { adminLogin, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated && user?.role === 'admin' && isAuthorizedAdminEmail(user?.email)) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  const notice = location.state?.notice;

  async function handleSubmit(e) {
    e.preventDefault();
    const normalizedEmail = normalizeAdminLoginEmail(email);

    if (!normalizedEmail || !password) {
      setApiError('Authorized administrator email and password are required.');
      return;
    }

    setSubmitting(true);
    setApiError('');

    try {
      await adminLogin(normalizedEmail, password);
      const fromPath = location.state?.from?.pathname;
      const dest =
        fromPath && fromPath.startsWith('/admin') && fromPath !== '/admin/login'
          ? fromPath
          : '/admin/dashboard';
      navigate(dest, { replace: true });
    } catch (err) {
      setApiError(err?.message || 'Super Admin authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      id="admin-login-page"
      style={{
        minHeight: 'calc(100vh - 128px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1rem',
        background: 'linear-gradient(150deg, #070d1e 0%, #0b132b 55%, #131d3b 100%)',
      }}
    >
      <div
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: '430px',
          padding: 'clamp(1.5rem, 4vw, 2.25rem)',
          backgroundColor: '#ffffff',
          borderRadius: 'var(--radius-xl)',
          borderTop: '4px solid #0f172a',
          boxShadow: '0 24px 48px -12px rgba(0, 0, 0, 0.45)',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <span
            id="admin-login-security-badge"
            style={{
              display: 'inline-block',
              padding: '0.22rem 0.7rem',
              borderRadius: '999px',
              backgroundColor: '#f5f3ff',
              border: '1px solid #ddd6fe',
              color: '#6d28d9',
              fontSize: '0.72rem',
              fontWeight: '800',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              marginBottom: '0.65rem',
            }}
          >
            Restricted Governance Control Plane
          </span>
          <h1
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1.55rem',
              fontWeight: '800',
              color: 'var(--color-text-primary)',
              margin: '0 0 0.35rem 0',
            }}
          >
            MOVEX Super Admin Sign In
          </h1>
          <p style={{ fontSize: '0.86rem', color: 'var(--color-text-muted)', margin: 0 }}>
            Server-verified authentication using HttpOnly session protection. Public registration is disabled.
          </p>
        </div>

        {notice && !apiError && (
          <div
            role="status"
            style={{
              padding: '0.75rem 0.95rem',
              background: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: 'var(--radius-md)',
              color: '#92400e',
              fontSize: '0.82rem',
              fontWeight: '600',
              marginBottom: '1.1rem',
            }}
          >
            {notice}
          </div>
        )}

        {apiError && (
          <div
            id="admin-login-error"
            role="alert"
            style={{
              padding: '0.75rem 0.95rem',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 'var(--radius-md)',
              color: '#b91c1c',
              fontSize: '0.84rem',
              fontWeight: '600',
              marginBottom: '1.1rem',
            }}
          >
            {apiError}
          </div>
        )}

        <form id="admin-login-form" onSubmit={handleSubmit} noValidate>
          <div style={{ marginBottom: '1rem' }}>
            <label
              htmlFor="admin-login-email"
              style={{
                display: 'block',
                fontSize: '0.84rem',
                fontWeight: '700',
                color: 'var(--color-text-secondary)',
                marginBottom: '0.35rem',
              }}
            >
              Authorized Admin Email
            </label>
            <input
              id="admin-login-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setApiError('');
              }}
              autoComplete="email"
              placeholder="admin@domain.com"
              disabled={submitting}
              required
              style={{
                width: '100%',
                padding: '0.7rem 0.9rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                fontSize: '0.92rem',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div style={{ marginBottom: '1.35rem' }}>
            <label
              htmlFor="admin-login-password"
              style={{
                display: 'block',
                fontSize: '0.84rem',
                fontWeight: '700',
                color: 'var(--color-text-secondary)',
                marginBottom: '0.35rem',
              }}
            >
              Admin Password
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="admin-login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setApiError('');
                }}
                autoComplete="current-password"
                placeholder="••••••••"
                disabled={submitting}
                required
                style={{
                  width: '100%',
                  padding: '0.7rem 4rem 0.7rem 0.9rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  fontSize: '0.92rem',
                  boxSizing: 'border-box',
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                style={{
                  position: 'absolute',
                  right: '0.65rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: '#64748b',
                  fontSize: '0.76rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                }}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <button
            id="admin-login-submit-btn"
            type="submit"
            disabled={submitting}
            className="btn-primary"
            style={{
              width: '100%',
              justifyContent: 'center',
              background: '#0f172a',
              borderColor: '#0f172a',
              opacity: submitting ? 0.65 : 1,
            }}
          >
            {submitting ? 'Verifying Credentials…' : 'Sign In to Admin Control Plane'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '1.25rem', fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
          Passenger or Driver Partner?{' '}
          <Link to="/login" style={{ color: 'var(--color-brand-primary)', fontWeight: '700', textDecoration: 'none' }}>
            Standard Portal Sign In →
          </Link>
        </div>
      </div>
    </div>
  );
}

export default AdminLoginPage;

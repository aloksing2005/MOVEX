/**
 * MOVEX — Login Page
 *
 * Allows existing users to sign in with email + password.
 * On success, AuthContext updates state and the router redirects to dashboard.
 */

import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { normalizeAdminLoginEmail } from '../utils/adminAuth.js';

function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const from = location.state?.from?.pathname || location.state?.returnTo || '/dashboard';
  const notice = location.state?.notice;

  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    // Clear field-level error on change
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
    setApiError('');
  }

  function validate() {
    const newErrors = {};
    const normalizedEmail = normalizeAdminLoginEmail(form.email);
    if (!normalizedEmail) newErrors.email = 'Email is required.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))
      newErrors.email = 'Please enter a valid email address.';
    if (!form.password) newErrors.password = 'Password is required.';
    return newErrors;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const validation = validate();
    if (Object.keys(validation).length) {
      setErrors(validation);
      return;
    }

    setSubmitting(true);
    setApiError('');

    try {
      const normalizedEmail = normalizeAdminLoginEmail(form.email);
      const loggedUser = await login(normalizedEmail, form.password);
      if (loggedUser?.role === 'admin') {
        navigate('/admin/dashboard', { replace: true });
      } else if (loggedUser?.role === 'driver') {
        navigate('/driver/dashboard', { replace: true });
      } else {
        const fromLoc = location.state?.from;
        const returnTo = location.state?.returnTo;
        const bookingState = location.state?.bookingState;

        if (fromLoc && typeof fromLoc === 'object' && fromLoc.pathname) {
          const dest = fromLoc.pathname === '/dashboard' || fromLoc.pathname === '/login' ? '/book-ride' : fromLoc.pathname;
          navigate(dest, { replace: true, state: fromLoc.state || (bookingState ? bookingState : undefined) });
        } else if (returnTo) {
          const dest = returnTo === '/dashboard' || returnTo === '/login' ? '/book-ride' : returnTo;
          navigate(dest, { replace: true, state: bookingState || undefined });
        } else {
          const dest = from === '/dashboard' || from === '/login' ? '/book-ride' : from;
          navigate(dest, { replace: true, state: bookingState || undefined });
        }
      }
    } catch (err) {
      setApiError(err.message || 'Login failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      id="login-page"
      style={{
        minHeight: 'calc(100vh - 64px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '3rem 1.5rem',
      }}
    >
      {/* Background orb */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: '20%',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '500px',
          height: '500px',
          borderRadius: '50%',
          background: 'radial-gradient(ellipse, rgba(108, 99, 255, 0.1) 0%, transparent 70%)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      <div
        className="glass-card"
        style={{ width: '100%', maxWidth: '440px', padding: '2.5rem', position: 'relative', zIndex: 1 }}
      >
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <Link to="/" style={{ textDecoration: 'none' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                marginBottom: '1.25rem',
              }}
            >
              <span
                style={{
                  width: '36px', height: '36px', borderRadius: '8px',
                  background: 'linear-gradient(135deg, var(--color-brand-primary), var(--color-brand-secondary))',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '1.1rem', fontWeight: '900', color: '#fff',
                  fontFamily: 'var(--font-heading)',
                }}
              >M</span>
              <span style={{ fontFamily: 'var(--font-heading)', fontWeight: '700', fontSize: '1.3rem' }}>
                MOVEX
              </span>
            </div>
          </Link>
          <h1
            style={{
              fontFamily: 'var(--font-heading)', fontWeight: '700',
              fontSize: '1.6rem', letterSpacing: '-0.02em', marginBottom: '0.4rem',
            }}
          >
            Welcome back
          </h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
            Sign in to your MOVEX account
          </p>
        </div>

        {/* API Error */}
        {apiError && (
          <div
            id="login-api-error"
            role="alert"
            style={{
              padding: '0.8rem 1rem',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 'var(--radius-md)',
              color: '#b91c1c',
              fontWeight: '600',
              fontSize: '0.875rem',
              marginBottom: '1.25rem',
              lineHeight: 1.5,
            }}
          >
            <div>{apiError}</div>
            {/driver|onboarding|statutory|approval/i.test(apiError) && (
              <div style={{ marginTop: '0.5rem' }}>
                <Link
                  to="/driver/register"
                  style={{ color: '#38bdf8', textDecoration: 'underline', fontSize: '0.8125rem', fontWeight: 600 }}
                >
                  View Driver Partner Registration &amp; Status Portal →
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Simulation Redirection Notice */}
        {notice && !apiError && (
          <div
            id="login-simulation-notice"
            style={{
              padding: '0.75rem 1rem',
              background: 'rgba(13, 148, 136, 0.12)',
              border: '1px solid rgba(13, 148, 136, 0.35)',
              borderRadius: 'var(--radius-md)',
              color: '#2dd4bf',
              fontSize: '0.85rem',
              marginBottom: '1.25rem',
              lineHeight: 1.4,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span>💡</span>
            <span>{notice}</span>
          </div>
        )}

        {/* Form */}
        <form id="login-form" onSubmit={handleSubmit} noValidate>
          {/* Email */}
          <div style={{ marginBottom: '1.25rem' }}>
            <label
              htmlFor="login-email"
              style={{
                display: 'block', fontSize: '0.85rem', fontWeight: '600',
                color: 'var(--color-text-muted)', marginBottom: '0.4rem',
              }}
            >
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              name="email"
              value={form.email}
              onChange={handleChange}
              autoComplete="email"
              placeholder="you@example.com"
              disabled={submitting}
              style={inputStyle(!!errors.email)}
            />
            {errors.email && <p style={errorTextStyle}>{errors.email}</p>}
          </div>

          {/* Password */}
          <div style={{ marginBottom: '1.75rem' }}>
            <label
              htmlFor="login-password"
              style={{
                display: 'block', fontSize: '0.85rem', fontWeight: '600',
                color: 'var(--color-text-muted)', marginBottom: '0.4rem',
              }}
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              name="password"
              value={form.password}
              onChange={handleChange}
              autoComplete="current-password"
              placeholder="••••••••"
              disabled={submitting}
              style={inputStyle(!!errors.password)}
            />
            {errors.password && <p style={errorTextStyle}>{errors.password}</p>}
          </div>

          {/* Submit */}
          <button
            id="login-submit-btn"
            type="submit"
            disabled={submitting}
            className="btn-primary"
            style={{ width: '100%', justifyContent: 'center', opacity: submitting ? 0.65 : 1 }}
          >
            {submitting ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        {/* Footer link */}
        <p style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
          Don&apos;t have an account?{' '}
          <Link
            to="/register"
            style={{ color: 'var(--color-brand-primary)', textDecoration: 'none', fontWeight: '600' }}
          >
            Create one
          </Link>
        </p>
      </div>
    </div>
  );
}

// ── Shared style helpers ───────────────────────────────────────
function inputStyle(hasError) {
  return {
    width: '100%',
    padding: '0.75rem 1rem',
    background: '#f8fafc',
    border: `1px solid ${hasError ? '#ef4444' : '#cbd5e1'}`,
    borderRadius: 'var(--radius-md)',
    color: 'var(--color-text-primary)',
    fontSize: '0.95rem',
    fontFamily: 'var(--font-body)',
    outline: 'none',
    transition: 'border-color 0.2s',
    boxSizing: 'border-box',
  };
}

const errorTextStyle = {
  marginTop: '0.3rem',
  fontSize: '0.78rem',
  fontWeight: '600',
  color: '#b91c1c',
};

export default LoginPage;

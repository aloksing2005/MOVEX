/**
 * MOVEX — Login Page
 *
 * Allows existing users to sign in with email + password.
 * On success, AuthContext updates state and the router redirects to dashboard.
 */

import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { apiClient, ApiError } from '../services/apiClient.js';
import { isAuthorizedAdminEmail, normalizeAdminLoginEmail } from '../utils/adminAuth.js';

function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const isDriverPortal = new URLSearchParams(location.search).get('role') === 'driver';
  const from = location.state?.from?.pathname || location.state?.returnTo || '/customer/dashboard';
  const notice = location.state?.notice;

  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [apiErrorCode, setApiErrorCode] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Forgot Password flow state ('login' | 'forgot')
  const [viewMode, setViewMode] = useState('login');
  const [forgotStep, setForgotStep] = useState('request'); // 'request' | 'verify'
  const [forgotForm, setForgotForm] = useState({
    email: '',
    resetCode: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [forgotErrors, setForgotErrors] = useState({});
  const [forgotNotice, setForgotNotice] = useState('');
  const [localDemoReset, setLocalDemoReset] = useState(null);

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    // Clear field-level error on change
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
    setApiError('');
    setApiErrorCode('');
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
    setApiErrorCode('');
    setSuccessMessage('');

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
          const isAuthOrRoot = fromLoc.pathname === '/dashboard' || fromLoc.pathname === '/login';
          const isForbiddenOtherRole = fromLoc.pathname.startsWith('/admin') || fromLoc.pathname.startsWith('/driver');
          const dest = isAuthOrRoot || isForbiddenOtherRole ? '/customer/dashboard' : fromLoc.pathname;
          navigate(dest, { replace: true, state: fromLoc.state || (bookingState ? bookingState : undefined) });
        } else if (returnTo) {
          const isAuthOrRoot = returnTo === '/dashboard' || returnTo === '/login';
          const isForbiddenOtherRole = returnTo.startsWith('/admin') || returnTo.startsWith('/driver');
          const dest = isAuthOrRoot || isForbiddenOtherRole ? '/customer/dashboard' : returnTo;
          navigate(dest, { replace: true, state: bookingState || undefined });
        } else {
          const isAuthOrRoot = from === '/dashboard' || from === '/login';
          const isForbiddenOtherRole = from.startsWith('/admin') || from.startsWith('/driver');
          const dest = isAuthOrRoot || isForbiddenOtherRole ? '/customer/dashboard' : from;
          navigate(dest, { replace: true, state: bookingState || undefined });
        }
      }
    } catch (err) {
      setApiError(err.message || 'Login failed. Please try again.');
      setApiErrorCode(err?.code || '');
    } finally {
      setSubmitting(false);
    }
  }

  function openForgotPassword() {
    setApiError('');
    setSuccessMessage('');
    setForgotErrors({});
    setForgotNotice('');
    setLocalDemoReset(null);
    setForgotStep('request');
    setForgotForm({
      email: form.email || '',
      resetCode: '',
      newPassword: '',
      confirmPassword: '',
    });
    setViewMode('forgot');
  }

  function handleForgotChange(e) {
    const { name, value } = e.target;
    setForgotForm((prev) => ({ ...prev, [name]: value }));
    if (forgotErrors[name]) {
      setForgotErrors((prev) => ({ ...prev, [name]: '' }));
    }
    setApiError('');
    setApiErrorCode('');
  }

  async function handleRequestReset(e) {
    e.preventDefault();
    const normalizedEmail = normalizeAdminLoginEmail(forgotForm.email);
    const nextErrors = {};
    if (!normalizedEmail) {
      nextErrors.email = 'Please enter your registered email address.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (Object.keys(nextErrors).length) {
      setForgotErrors(nextErrors);
      return;
    }

    if (isAuthorizedAdminEmail(normalizedEmail)) {
      setApiError(
        'Administrator password reset is disabled from the browser for security. Please use your authorized admin password or platform infrastructure CLI.',
      );
      return;
    }

    setSubmitting(true);
    setApiError('');
    setForgotNotice('');

    try {
      const res = await apiClient.auth.forgotPassword({ email: normalizedEmail });
      if (res && res.success) {
        setLocalDemoReset(null);
        setForgotForm((prev) => ({ ...prev, email: normalizedEmail }));
        setForgotNotice(
          res.data?.demoResetCode
            ? `${res.message} [Dev OTP: ${res.data.demoResetCode}]`
            : res.message || 'If an account matches this email, a 6-digit password reset code has been generated.',
        );
        setForgotStep('verify');
        return;
      }
      throw new Error('Static demo fallback');
    } catch (err) {
      if (err instanceof ApiError && [400, 401, 403, 429].includes(err.status)) {
        setApiError(err.message || 'Unable to process password reset request.');
      } else {
        // Offline / static Vercel SPA demo flow (no email server deployed)
        const demoCode = String(Math.floor(100000 + Math.random() * 900000));
        setLocalDemoReset({
          email: normalizedEmail,
          code: demoCode,
          expiresAt: Date.now() + 15 * 60 * 1000,
        });
        setForgotForm((prev) => ({ ...prev, email: normalizedEmail }));
        setForgotNotice(
          `Demo Mode (No live email server): Enter simulated 6-digit verification code ${demoCode} below to test password reset.`,
        );
        setForgotStep('verify');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmReset(e) {
    e.preventDefault();
    const nextErrors = {};
    if (!forgotForm.resetCode.trim()) nextErrors.resetCode = 'Reset code is required.';
    if (!forgotForm.newPassword || forgotForm.newPassword.length < 8) {
      nextErrors.newPassword = 'New password must be at least 8 characters.';
    } else if (!/[a-zA-Z]/.test(forgotForm.newPassword) || !/\d/.test(forgotForm.newPassword)) {
      nextErrors.newPassword = 'Password must contain at least one letter and one number.';
    }
    if (forgotForm.newPassword !== forgotForm.confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }
    if (Object.keys(nextErrors).length) {
      setForgotErrors(nextErrors);
      return;
    }

    const normalizedEmail = normalizeAdminLoginEmail(forgotForm.email);
    if (isAuthorizedAdminEmail(normalizedEmail)) {
      setApiError('Administrator password reset is disabled from the browser for security.');
      return;
    }

    setSubmitting(true);
    setApiError('');

    try {
      if (localDemoReset) {
        if (
          localDemoReset.email !== normalizedEmail ||
          localDemoReset.code !== forgotForm.resetCode.trim() ||
          Date.now() > localDemoReset.expiresAt
        ) {
          setApiError('Invalid or expired verification code. Please check the code or request a new one.');
          return;
        }
        setLocalDemoReset(null);
        setForm({ email: normalizedEmail, password: '' });
        setViewMode('login');
        setSuccessMessage('Demo password reset flow verified. You can now sign in.');
        return;
      }

      const res = await apiClient.auth.resetPassword({
        email: normalizedEmail,
        resetCode: forgotForm.resetCode.trim(),
        newPassword: forgotForm.newPassword,
        confirmPassword: forgotForm.confirmPassword,
      });

      setForm({ email: normalizedEmail, password: '' });
      setViewMode('login');
      setSuccessMessage(res.message || 'Password updated successfully. Please sign in with your new password.');
    } catch (err) {
      setApiError(err.message || 'Unable to reset password. Please verify your reset code.');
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
        padding: 'clamp(1.75rem, 5vw, 3rem) clamp(0.75rem, 3vw, 1.5rem)',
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
        style={{ width: '100%', maxWidth: '440px', padding: 'clamp(1.35rem, 4.5vw, 2.5rem)', position: 'relative', zIndex: 1 }}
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
          {isDriverPortal && viewMode === 'login' && (
            <div
              id="login-driver-portal-badge"
              style={{
                display: 'inline-block',
                marginBottom: '0.6rem',
                padding: '0.25rem 0.75rem',
                borderRadius: '999px',
                backgroundColor: '#f0fdfa',
                border: '1px solid #99f6e4',
                color: '#0f766e',
                fontSize: '0.74rem',
                fontWeight: '800',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Driver Partner Portal
            </div>
          )}
          <h1
            style={{
              fontFamily: 'var(--font-heading)', fontWeight: '700',
              fontSize: '1.6rem', letterSpacing: '-0.02em', marginBottom: '0.4rem',
            }}
          >
            {viewMode === 'forgot'
              ? 'Reset your password'
              : isDriverPortal
              ? 'Driver Partner Sign In'
              : 'Welcome back'}
          </h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
            {viewMode === 'forgot'
              ? forgotStep === 'request'
                ? 'Enter your registered email to receive a password reset code'
                : 'Enter the 6-digit verification code and choose a new password'
              : isDriverPortal
              ? 'Sign in with your approved MOVEX Driver Partner account'
              : 'Sign in to your MOVEX account'}
          </p>
        </div>

        {/* Password Reset Success Banner */}
        {successMessage && viewMode === 'login' && (
          <div
            id="login-reset-success-banner"
            role="status"
            style={{
              padding: '0.8rem 1rem',
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              borderRadius: 'var(--radius-md)',
              color: '#047857',
              fontWeight: '600',
              fontSize: '0.875rem',
              marginBottom: '1.25rem',
              lineHeight: 1.45,
            }}
          >
            ✓ {successMessage}
          </div>
        )}

        {/* API Error */}
        {apiError && (
          <div
            id="login-api-error"
            role="alert"
            style={{
              padding: '0.85rem 1rem',
              background: apiErrorCode === 'ERR_DRIVER_PENDING' || apiErrorCode === 'ERR_DRIVER_UNDER_REVIEW' ? '#fffbeb' : '#fef2f2',
              border: apiErrorCode === 'ERR_DRIVER_PENDING' || apiErrorCode === 'ERR_DRIVER_UNDER_REVIEW' ? '1px solid #fde68a' : '1px solid #fecaca',
              borderRadius: 'var(--radius-md)',
              color: apiErrorCode === 'ERR_DRIVER_PENDING' || apiErrorCode === 'ERR_DRIVER_UNDER_REVIEW' ? '#92400e' : '#b91c1c',
              fontWeight: '600',
              fontSize: '0.875rem',
              marginBottom: '1.25rem',
              lineHeight: 1.5,
            }}
          >
            {(apiErrorCode.startsWith('ERR_DRIVER_') || /driver|onboarding|statutory|approval/i.test(apiError)) && (
              <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.25rem' }}>
                {apiErrorCode === 'ERR_DRIVER_PENDING' || apiErrorCode === 'ERR_DRIVER_UNDER_REVIEW'
                  ? '⏳ Application Pending Administrative Review'
                  : apiErrorCode === 'ERR_DRIVER_REJECTED'
                    ? '❌ Driver Application Rejected'
                    : apiErrorCode === 'ERR_DRIVER_SUSPENDED'
                      ? '⛔ Driver Account Suspended'
                      : apiErrorCode === 'ERR_DRIVER_NOT_REGISTERED'
                        ? '📋 Driver Registration Required'
                        : '🛡️ Driver Verification Status'}
              </div>
            )}
            <div>{apiError}</div>
            {(apiErrorCode.startsWith('ERR_DRIVER_') || /driver|onboarding|statutory|approval/i.test(apiError)) && (
              <div style={{ marginTop: '0.55rem' }}>
                <Link
                  to="/driver/register"
                  style={{ color: '#0284c7', textDecoration: 'underline', fontSize: '0.8125rem', fontWeight: 700 }}
                >
                  {apiErrorCode === 'ERR_DRIVER_REJECTED'
                    ? 'Review Rejection Reason & Resubmit Application →'
                    : apiErrorCode === 'ERR_DRIVER_NOT_REGISTERED'
                      ? 'Complete Driver Partner Registration →'
                      : 'Check Driver Application & Approval Status →'}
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

        {viewMode === 'login' ? (
          /* Login Form */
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
                type="text"
                inputMode="email"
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                <label
                  htmlFor="login-password"
                  style={{
                    fontSize: '0.85rem', fontWeight: '600',
                    color: 'var(--color-text-muted)',
                  }}
                >
                  Password
                </label>
                <button
                  id="login-forgot-password-btn"
                  type="button"
                  onClick={openForgotPassword}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    fontSize: '0.82rem',
                    fontWeight: '600',
                    color: '#0d9488',
                    cursor: 'pointer',
                  }}
                >
                  Forgot password?
                </button>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={form.password}
                  onChange={handleChange}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  disabled={submitting}
                  style={{ ...inputStyle(!!errors.password), paddingRight: '4.25rem' }}
                />
                <button
                  id="login-toggle-password-btn"
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{
                    position: 'absolute',
                    right: '0.75rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                    padding: '0.2rem 0.35rem',
                  }}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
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
        ) : forgotStep === 'request' ? (
          /* Forgot Password Step 1: Request Code */
          <form id="forgot-password-request-form" onSubmit={handleRequestReset} noValidate>
            <div style={{ marginBottom: '1.5rem' }}>
              <label
                htmlFor="forgot-email"
                style={{
                  display: 'block', fontSize: '0.85rem', fontWeight: '600',
                  color: 'var(--color-text-muted)', marginBottom: '0.4rem',
                }}
              >
                Registered email address
              </label>
              <input
                id="forgot-email"
                type="email"
                name="email"
                value={forgotForm.email}
                onChange={handleForgotChange}
                autoComplete="email"
                placeholder="you@example.com"
                disabled={submitting}
                style={inputStyle(!!forgotErrors.email)}
              />
              {forgotErrors.email && <p style={errorTextStyle}>{forgotErrors.email}</p>}
            </div>

            <button
              id="forgot-submit-btn"
              type="submit"
              disabled={submitting}
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', opacity: submitting ? 0.65 : 1, marginBottom: '0.85rem' }}
            >
              {submitting ? 'Sending code…' : 'Send Reset Code'}
            </button>

            <button
              id="back-to-login-btn"
              type="button"
              onClick={() => {
                setApiError('');
                setViewMode('login');
              }}
              className="btn-ghost"
              style={{ width: '100%', justifyContent: 'center' }}
            >
              ← Back to Sign In
            </button>
          </form>
        ) : (
          /* Forgot Password Step 2: Verify Code & Set Password */
          <form id="forgot-password-reset-form" onSubmit={handleConfirmReset} noValidate>
            {forgotNotice && (
              <div
                id="forgot-code-notice"
                role="status"
                style={{
                  padding: '0.8rem 1rem',
                  background: '#f0fdfa',
                  border: '1px solid #99f6e4',
                  borderRadius: 'var(--radius-md)',
                  color: '#0f766e',
                  fontSize: '0.84rem',
                  fontWeight: '600',
                  marginBottom: '1.2rem',
                  lineHeight: 1.45,
                }}
              >
                {forgotNotice}
              </div>
            )}

            <div style={{ marginBottom: '1.1rem' }}>
              <label
                htmlFor="reset-code-input"
                style={{
                  display: 'block', fontSize: '0.85rem', fontWeight: '600',
                  color: 'var(--color-text-muted)', marginBottom: '0.4rem',
                }}
              >
                6-Digit Reset Code
              </label>
              <input
                id="reset-code-input"
                type="text"
                name="resetCode"
                value={forgotForm.resetCode}
                onChange={handleForgotChange}
                placeholder="Enter 6-digit code"
                disabled={submitting}
                style={inputStyle(!!forgotErrors.resetCode)}
              />
              {forgotErrors.resetCode && <p style={errorTextStyle}>{forgotErrors.resetCode}</p>}
            </div>

            <div style={{ marginBottom: '1.1rem' }}>
              <label
                htmlFor="reset-new-password"
                style={{
                  display: 'block', fontSize: '0.85rem', fontWeight: '600',
                  color: 'var(--color-text-muted)', marginBottom: '0.4rem',
                }}
              >
                New Password
              </label>
              <input
                id="reset-new-password"
                type="password"
                name="newPassword"
                value={forgotForm.newPassword}
                onChange={handleForgotChange}
                autoComplete="new-password"
                placeholder="Min 8 chars, letter + number"
                disabled={submitting}
                style={inputStyle(!!forgotErrors.newPassword)}
              />
              {forgotErrors.newPassword && <p style={errorTextStyle}>{forgotErrors.newPassword}</p>}
            </div>

            <div style={{ marginBottom: '1.5rem' }}>
              <label
                htmlFor="reset-confirm-password"
                style={{
                  display: 'block', fontSize: '0.85rem', fontWeight: '600',
                  color: 'var(--color-text-muted)', marginBottom: '0.4rem',
                }}
              >
                Confirm New Password
              </label>
              <input
                id="reset-confirm-password"
                type="password"
                name="confirmPassword"
                value={forgotForm.confirmPassword}
                onChange={handleForgotChange}
                autoComplete="new-password"
                placeholder="Re-enter new password"
                disabled={submitting}
                style={inputStyle(!!forgotErrors.confirmPassword)}
              />
              {forgotErrors.confirmPassword && <p style={errorTextStyle}>{forgotErrors.confirmPassword}</p>}
            </div>

            <button
              id="reset-password-submit-btn"
              type="submit"
              disabled={submitting}
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', opacity: submitting ? 0.65 : 1, marginBottom: '0.85rem' }}
            >
              {submitting ? 'Updating Password…' : 'Update Password'}
            </button>

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  setApiError('');
                  setForgotStep('request');
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#0d9488',
                  fontSize: '0.82rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                  padding: '0.25rem 0',
                }}
              >
                ← Change email / Resend
              </button>
              <button
                id="back-to-login-btn"
                type="button"
                onClick={() => {
                  setApiError('');
                  setViewMode('login');
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#64748b',
                  fontSize: '0.82rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                  padding: '0.25rem 0',
                }}
              >
                Back to Sign In
              </button>
            </div>
          </form>
        )}

        {/* Footer link */}
        {isDriverPortal ? (
          <div style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
            New driver partner?{' '}
            <Link
              to="/driver/register"
              id="login-driver-register-link"
              style={{ color: '#0284c7', textDecoration: 'none', fontWeight: '700' }}
            >
              Become a Driver / Register →
            </Link>
          </div>
        ) : (
          <p style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
            Don&apos;t have an account?{' '}
            <Link
              to="/register"
              style={{ color: 'var(--color-brand-primary)', textDecoration: 'none', fontWeight: '600' }}
            >
              Create one
            </Link>
          </p>
        )}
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

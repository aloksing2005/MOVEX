/**
 * MOVEX — Register Page
 *
 * Creates a new passenger account.
 * On success, AuthContext updates state and redirects to dashboard.
 */

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';

function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
    setApiError('');
  }

  function validate() {
    const e = {};
    if (!form.name.trim()) e.name = 'Name is required.';
    else if (form.name.trim().length < 2) e.name = 'Name must be at least 2 characters.';

    if (!form.email.trim()) e.email = 'Email is required.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
      e.email = 'Please enter a valid email address.';

    if (!form.phone.trim()) e.phone = 'Phone number is required.';
    else if (!/^[6-9]\d{9}$/.test(form.phone))
      e.phone = 'Enter a valid 10-digit Indian mobile number.';

    if (!form.password) e.password = 'Password is required.';
    else if (form.password.length < 8) e.password = 'Password must be at least 8 characters.';
    else if (!/[a-zA-Z]/.test(form.password) || !/\d/.test(form.password))
      e.password = 'Password must contain at least one letter and one number.';

    if (!form.confirmPassword) e.confirmPassword = 'Please confirm your password.';
    else if (form.password !== form.confirmPassword)
      e.confirmPassword = 'Passwords do not match.';

    return e;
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
      await register({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
        confirmPassword: form.confirmPassword,
      });
      navigate('/customer/dashboard', { replace: true });
    } catch (err) {
      setApiError(err.message || 'Registration failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      id="register-page"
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
          top: '10%',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '500px',
          height: '500px',
          borderRadius: '50%',
          background: 'radial-gradient(ellipse, rgba(0, 212, 170, 0.07) 0%, transparent 70%)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      <div
        className="glass-card"
        style={{ width: '100%', maxWidth: '480px', padding: 'clamp(1.35rem, 4.5vw, 2.5rem)', position: 'relative', zIndex: 1 }}
      >
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <Link to="/" style={{ textDecoration: 'none' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem' }}>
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
            Create your account
          </h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
            Join MOVEX as a passenger
          </p>
        </div>

        {/* API Error */}
        {apiError && (
          <div
            id="register-api-error"
            role="alert"
            style={{
              padding: '0.8rem 1rem',
              background: 'rgba(255, 80, 80, 0.1)',
              border: '1px solid rgba(255, 80, 80, 0.3)',
              borderRadius: 'var(--radius-md)',
              color: '#ff8080',
              fontSize: '0.875rem',
              marginBottom: '1.25rem',
            }}
          >
            {apiError}
          </div>
        )}

        {/* Form */}
        <form id="register-form" onSubmit={handleSubmit} noValidate>
          {/* Name */}
          <Field
            id="register-name" label="Full name" type="text" name="name"
            value={form.name} onChange={handleChange} disabled={submitting}
            placeholder="John Doe" error={errors.name} autoComplete="name"
          />

          {/* Email */}
          <Field
            id="register-email" label="Email address" type="email" name="email"
            value={form.email} onChange={handleChange} disabled={submitting}
            placeholder="you@example.com" error={errors.email} autoComplete="email"
          />

          {/* Phone */}
          <Field
            id="register-phone" label="Mobile number (India)" type="tel" name="phone"
            value={form.phone} onChange={handleChange} disabled={submitting}
            placeholder="9999999999" error={errors.phone} autoComplete="tel"
          />

          {/* Password */}
          <Field
            id="register-password" label="Password" type="password" name="password"
            value={form.password} onChange={handleChange} disabled={submitting}
            placeholder="Min 8 chars, include a number" error={errors.password}
            autoComplete="new-password"
          />

          {/* Confirm Password */}
          <div style={{ marginBottom: '1.75rem' }}>
            <label
              htmlFor="register-confirm-password"
              style={{
                display: 'block', fontSize: '0.85rem', fontWeight: '600',
                color: 'var(--color-text-muted)', marginBottom: '0.4rem',
              }}
            >
              Confirm password
            </label>
            <input
              id="register-confirm-password"
              type="password"
              name="confirmPassword"
              value={form.confirmPassword}
              onChange={handleChange}
              autoComplete="new-password"
              placeholder="••••••••"
              disabled={submitting}
              style={inputStyle(!!errors.confirmPassword)}
            />
            {errors.confirmPassword && <p style={errorTextStyle}>{errors.confirmPassword}</p>}
          </div>

          {/* Submit */}
          <button
            id="register-submit-btn"
            type="submit"
            disabled={submitting}
            className="btn-primary"
            style={{ width: '100%', justifyContent: 'center', opacity: submitting ? 0.65 : 1 }}
          >
            {submitting ? 'Creating account…' : 'Create Account'}
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: 'var(--color-brand-primary)', textDecoration: 'none', fontWeight: '600' }}>
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

// ── Reusable field component ───────────────────────────────────
function Field({ id, label, type, name, value, onChange, disabled, placeholder, error, autoComplete }) {
  return (
    <div style={{ marginBottom: '1.1rem' }}>
      <label
        htmlFor={id}
        style={{
          display: 'block', fontSize: '0.85rem', fontWeight: '600',
          color: 'var(--color-text-muted)', marginBottom: '0.4rem',
        }}
      >
        {label}
      </label>
      <input
        id={id} type={type} name={name} value={value}
        onChange={onChange} disabled={disabled} placeholder={placeholder}
        autoComplete={autoComplete}
        style={inputStyle(!!error)}
      />
      {error && <p style={errorTextStyle}>{error}</p>}
    </div>
  );
}

function inputStyle(hasError) {
  return {
    width: '100%',
    padding: '0.75rem 1rem',
    background: 'rgba(255, 255, 255, 0.05)',
    border: `1px solid ${hasError ? 'rgba(255, 80, 80, 0.5)' : 'var(--color-brand-border)'}`,
    borderRadius: 'var(--radius-md)',
    color: 'var(--color-text-primary)',
    fontSize: '0.95rem',
    fontFamily: 'var(--font-body)',
    outline: 'none',
    transition: 'border-color 0.2s',
    boxSizing: 'border-box',
  };
}

const errorTextStyle = { marginTop: '0.3rem', fontSize: '0.78rem', color: '#ff8080' };

export default RegisterPage;

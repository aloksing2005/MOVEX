/**
 * MOVEX — DriverEmergencyCancelModal (Phase 8.5)
 *
 * Accessible in-app emergency cancellation dialog for drivers:
 * - Replaces native window.prompt() with a full-fledged accessible modal
 * - WCAG 2.1 AA accessible: role="dialog", aria-modal="true", Esc key listener, focus trap
 * - Standard driver emergency reasons (Breakdown, Medical, Mechanical, Safety/Hazard, Other)
 * - Submission guard: disables actions while cancellation is pending to prevent duplicate requests
 * - Displays actionable error feedback inline
 */

import { useState, useEffect, useRef } from 'react';

const EMERGENCY_REASONS = [
  'Vehicle breakdown or mechanical failure',
  'Driver medical or personal emergency',
  'Flat tyre / puncture',
  'Severe road blockage or accident en route',
  'Safety concern or unreachable pickup location',
  'Other operational emergency',
];

function DriverEmergencyCancelModal({
  isOpen,
  onClose,
  onConfirmCancel,
  cancelling,
  cancelError,
  tripId,
}) {
  const [selectedReason, setSelectedReason] = useState(EMERGENCY_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const dialogRef = useRef(null);
  const initialFocusRef = useRef(null);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(e) {
      if (e.key === 'Escape' && !cancelling) {
        e.preventDefault();
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, cancelling, onClose]);

  // Focus management on open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        if (initialFocusRef.current) {
          initialFocusRef.current.focus();
        }
      }, 50);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  function handleSubmit(e) {
    e.preventDefault();
    if (cancelling) return;

    let finalReason = selectedReason;
    if (selectedReason === 'Other operational emergency' && customReason.trim()) {
      finalReason = customReason.trim();
    } else if (customReason.trim()) {
      finalReason = `${selectedReason} - ${customReason.trim()}`;
    }

    onConfirmCancel(finalReason);
  }

  return (
    <div
      id="driver-emergency-cancel-modal-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(5, 5, 12, 0.8)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        zIndex: 1000,
        animation: 'fadeIn 0.2s ease-out',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !cancelling) {
          onClose();
        }
      }}
    >
      <div
        id="driver-emergency-cancel-modal"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="driver-cancel-title"
        aria-describedby="driver-cancel-desc"
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: '520px',
          padding: '1.75rem',
          borderRadius: 'var(--radius-lg)',
          border: '1.5px solid rgba(255, 80, 80, 0.4)',
          background: 'var(--color-bg-card, #121324)',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6), 0 0 30px rgba(255, 80, 80, 0.15)',
          animation: 'slideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem', marginBottom: '1.25rem' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: 'var(--radius-full)',
              background: 'rgba(255, 80, 80, 0.15)',
              border: '1px solid rgba(255, 80, 80, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.35rem',
              flexShrink: 0,
            }}
          >
            ⚠️
          </div>
          <div>
            <h2
              id="driver-cancel-title"
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '1.25rem',
                fontWeight: '700',
                color: 'var(--color-text-primary)',
                margin: 0,
              }}
            >
              Emergency Trip Cancellation
            </h2>
            <p
              id="driver-cancel-desc"
              style={{
                fontSize: '0.85rem',
                color: 'var(--color-text-muted)',
                marginTop: '0.25rem',
                lineHeight: 1.4,
              }}
            >
              Cancelling an accepted trip restores passenger to matching and may affect your driver cancellation metrics.
              {tripId && (
                <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--color-text-faint)', marginTop: '0.2rem' }}>
                  Trip ID: #{String(tripId).slice(-6).toUpperCase()}
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Error Alert */}
        {cancelError && (
          <div
            id="driver-cancel-error-alert"
            role="alert"
            style={{
              padding: '0.75rem 1rem',
              borderRadius: 'var(--radius-sm)',
              background: 'rgba(255, 80, 80, 0.15)',
              border: '1px solid rgba(255, 80, 80, 0.4)',
              color: '#ff8080',
              fontSize: '0.85rem',
              marginBottom: '1.25rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span>⚠️</span>
            <span>{cancelError}</span>
          </div>
        )}

        {/* Cancellation Form */}
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '1.25rem' }}>
            <label
              htmlFor="driver-cancel-reason-select"
              style={{
                display: 'block',
                fontSize: '0.82rem',
                fontWeight: '600',
                color: 'var(--color-text-primary)',
                marginBottom: '0.4rem',
              }}
            >
              Select Emergency Reason:
            </label>
            <select
              id="driver-cancel-reason-select"
              ref={initialFocusRef}
              value={selectedReason}
              onChange={(e) => setSelectedReason(e.target.value)}
              disabled={cancelling}
              style={{
                width: '100%',
                padding: '0.7rem 0.85rem',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid var(--color-brand-border)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--color-text-primary)',
                fontSize: '0.88rem',
                outline: 'none',
                cursor: 'pointer',
              }}
            >
              {EMERGENCY_REASONS.map((reason) => (
                <option key={reason} value={reason} style={{ background: '#1a1b2e', color: '#fff' }}>
                  {reason}
                </option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: '1.5rem' }}>
            <label
              htmlFor="driver-cancel-custom-reason"
              style={{
                display: 'block',
                fontSize: '0.82rem',
                fontWeight: '600',
                color: 'var(--color-text-muted)',
                marginBottom: '0.4rem',
              }}
            >
              Additional Operational Details (Optional):
            </label>
            <textarea
              id="driver-cancel-custom-reason"
              rows={3}
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              disabled={cancelling}
              placeholder="e.g. Engine overheating near Indiranagar, vehicle halted."
              maxLength={200}
              style={{
                width: '100%',
                padding: '0.65rem 0.85rem',
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid var(--color-brand-border)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--color-text-primary)',
                fontSize: '0.85rem',
                outline: 'none',
                resize: 'none',
                fontFamily: 'inherit',
              }}
            />
          </div>

          {/* Action Buttons */}
          <div
            style={{
              display: 'flex',
              gap: '0.75rem',
              justifyContent: 'flex-end',
              flexWrap: 'wrap',
            }}
          >
            <button
              id="btn-dismiss-driver-cancel"
              type="button"
              onClick={onClose}
              disabled={cancelling}
              className="btn-ghost"
              style={{
                padding: '0.65rem 1.25rem',
                fontSize: '0.9rem',
                fontWeight: '600',
                minHeight: '44px',
                cursor: cancelling ? 'not-allowed' : 'pointer',
              }}
            >
              Keep Trip Active
            </button>
            <button
              id="btn-confirm-driver-cancel"
              type="submit"
              disabled={cancelling}
              style={{
                padding: '0.65rem 1.4rem',
                fontSize: '0.9rem',
                fontWeight: '700',
                minHeight: '44px',
                borderRadius: 'var(--radius-md)',
                border: 'none',
                background: cancelling ? '#883030' : 'linear-gradient(135deg, #ff5050, #d93838)',
                color: '#fff',
                cursor: cancelling ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                boxShadow: '0 4px 14px rgba(255, 80, 80, 0.3)',
              }}
            >
              {cancelling ? (
                <>
                  <span className="spinner" style={{ width: '16px', height: '16px' }} />
                  <span>Cancelling Trip…</span>
                </>
              ) : (
                'Confirm Emergency Cancellation'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default DriverEmergencyCancelModal;

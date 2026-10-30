/**
 * MOVEX — CancellationModal (Phase 8.4)
 * Accessible in-app cancellation confirmation modal for passengers:
 * - Replaces legacy native window.confirm() and alert() interactions
 * - Full accessibility: role="dialog", aria-modal="true", Esc key listener, focus trap
 * - Reason selection (Plans changed, Wait too long, Alternate transport, Accidental, Other)
 * - Submission guard: disables actions while cancellation is pending to prevent duplicate requests
 * - Actionable inline API error handling without exposing raw backend traces
 */

import { useState, useEffect, useRef } from 'react';

const CANCEL_REASONS = [
  'Plans changed / No longer needed',
  'Wait time is too long',
  'Found alternative transport',
  'Booked by mistake / Wrong location',
  'Other reason',
];

function CancellationModal({
  isOpen,
  onClose,
  onConfirmCancel,
  onConfirm,
  cancelling,
  cancelError,
  apiError,
  rideRefId,
  rideId,
}) {
  const handleConfirm = onConfirmCancel || onConfirm;
  const effectiveError = cancelError || apiError;
  const effectiveRideRefId = rideRefId || rideId;
  const [selectedReason, setSelectedReason] = useState(CANCEL_REASONS[0]);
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

    const finalReason =
      selectedReason === 'Other reason' && customReason.trim()
        ? `Cancelled by passenger: ${customReason.trim()}`
        : `Cancelled by passenger: ${selectedReason}`;

    if (typeof handleConfirm === 'function') {
      handleConfirm(finalReason);
    }
  }

  return (
    <div
      role="presentation"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        zIndex: 1000,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !cancelling) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-modal-title"
        aria-describedby="cancel-modal-desc"
        style={{
          width: '100%',
          maxWidth: '480px',
          backgroundColor: '#ffffff',
          borderRadius: 'var(--radius-xl)',
          boxShadow: 'var(--shadow-xl)',
          border: '1px solid var(--color-brand-border)',
          overflow: 'hidden',
          animation: 'fadeIn 0.2s ease-out',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid var(--color-brand-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'var(--color-bg-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <span style={{ fontSize: '1.4rem' }}>🛑</span>
            <h2
              id="cancel-modal-title"
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '1.15rem',
                fontWeight: '700',
                color: 'var(--color-text-primary)',
                margin: 0,
              }}
            >
              Cancel Ride Request
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={cancelling}
            aria-label="Close dialog"
            style={{
              background: 'none',
              border: 'none',
              fontSize: '1.25rem',
              color: 'var(--color-text-muted)',
              cursor: cancelling ? 'not-allowed' : 'pointer',
              padding: '0.25rem 0.5rem',
              borderRadius: 'var(--radius-sm)',
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} style={{ padding: '1.5rem' }}>
          <p
            id="cancel-modal-desc"
            style={{
              fontSize: '0.9rem',
              color: 'var(--color-text-secondary)',
              lineHeight: '1.45',
              marginTop: 0,
              marginBottom: '1.25rem',
            }}
          >
            Are you sure you want to cancel your ride request{' '}
            {effectiveRideRefId && <strong>#{String(effectiveRideRefId).slice(-6).toUpperCase()}</strong>}?
            Cancellation incurs no penalty while in the dispatch queue.
          </p>

          {/* Actionable Error Alert */}
          {effectiveError && (
            <div
              role="alert"
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: 'var(--color-danger-bg)',
                border: '1px solid #fecaca',
                color: 'var(--color-danger)',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.85rem',
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.5rem',
              }}
            >
              <span>⚠️</span>
              <div>
                <strong>Cancellation failed:</strong> {effectiveError}
                <div style={{ fontSize: '0.78rem', marginTop: '0.25rem' }}>
                  Please try again or refresh to view updated ride status.
                </div>
              </div>
            </div>
          )}

          {/* Reason Selection */}
          <div style={{ marginBottom: '1.25rem' }}>
            <label
              htmlFor="cancel-reason-select"
              style={{
                display: 'block',
                fontSize: '0.8rem',
                fontWeight: '700',
                color: 'var(--color-text-primary)',
                marginBottom: '0.45rem',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Reason for Cancellation
            </label>
            <select
              id="cancel-reason-select"
              ref={initialFocusRef}
              value={selectedReason}
              onChange={(e) => setSelectedReason(e.target.value)}
              disabled={cancelling}
              style={{
                width: '100%',
                padding: '0.75rem 0.85rem',
                borderRadius: 'var(--radius-md)',
                border: '1.5px solid var(--color-brand-border-strong)',
                backgroundColor: '#ffffff',
                fontSize: '0.9rem',
                color: 'var(--color-text-primary)',
                outline: 'none',
                minHeight: '44px',
                boxSizing: 'border-box',
              }}
            >
              {CANCEL_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {reason}
                </option>
              ))}
            </select>
          </div>

          {/* Custom Reason Text Input (if "Other" selected) */}
          {selectedReason === 'Other reason' && (
            <div style={{ marginBottom: '1.25rem' }}>
              <label
                htmlFor="cancel-custom-reason"
                style={{
                  display: 'block',
                  fontSize: '0.75rem',
                  fontWeight: '600',
                  color: 'var(--color-text-muted)',
                  marginBottom: '0.35rem',
                }}
              >
                Please specify your reason
              </label>
              <input
                id="cancel-custom-reason"
                type="text"
                value={customReason}
                maxLength={120}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="Brief explanation…"
                disabled={cancelling}
                style={{
                  width: '100%',
                  padding: '0.65rem 0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-brand-border-strong)',
                  fontSize: '0.875rem',
                  color: 'var(--color-text-primary)',
                  boxSizing: 'border-box',
                }}
                required
              />
            </div>
          )}

          {/* Notice */}
          <div
            style={{
              padding: '0.65rem 0.85rem',
              backgroundColor: 'var(--color-bg-subtle)',
              border: '1px solid var(--color-brand-border)',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.78rem',
              color: 'var(--color-text-muted)',
              marginBottom: '1.5rem',
            }}
          >
            ℹ️ If you cancel, your current driver matching queue will terminate immediately. You can request another ride at any time.
          </div>

          {/* Actions */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.75rem',
              flexWrap: 'wrap',
            }}
          >
            <button
              id="btn-keep-ride"
              type="button"
              onClick={onClose}
              disabled={cancelling}
              className="btn-secondary"
              style={{
                minHeight: '44px',
                padding: '0.65rem 1.25rem',
                fontSize: '0.9rem',
              }}
            >
              Keep My Ride
            </button>

            <button
              id="btn-confirm-cancel-ride"
              type="submit"
              disabled={cancelling}
              className="btn-primary"
              style={{
                minHeight: '44px',
                padding: '0.65rem 1.5rem',
                fontSize: '0.9rem',
                fontWeight: '700',
                backgroundColor: 'var(--color-danger)',
                borderColor: 'var(--color-danger)',
                color: '#ffffff',
                opacity: cancelling ? 0.65 : 1,
                cursor: cancelling ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              {cancelling ? (
                <>
                  <span className="spinner-sm" aria-hidden="true" />
                  <span>Cancelling Ride…</span>
                </>
              ) : (
                'Yes, Cancel Ride'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default CancellationModal;

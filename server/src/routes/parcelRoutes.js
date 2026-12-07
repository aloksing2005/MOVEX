/**
 * MOVEX — Parcel Routes
 *
 * Mounted at /api/parcels in routes/index.js.
 */

import { Router } from 'express';
import {
  estimateParcelRate,
  createParcel,
  getParcel,
  cancelParcel,
  acceptParcel,
  updateParcelStatusHandler,
  verifyPickupPin,
  verifyDeliveryPin,
  reportDeliveryFailure,
  completeReturn,
} from '../controllers/parcelController.js';
import { protect, requireRole } from '../middleware/authMiddleware.js';
import { fareEstimateRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

// ── Public Rate Estimation ─────────────────────────────────────
router.post('/estimate', fareEstimateRateLimiter, estimateParcelRate);

// ── Protected Sender Endpoints ─────────────────────────────────
router.post('/', protect, requireRole('passenger'), createParcel);
router.get('/:id', protect, getParcel);
router.patch('/:id/cancel', protect, requireRole('passenger'), cancelParcel);

// ── Protected Driver Endpoints ─────────────────────────────────
router.post('/:id/accept', protect, requireRole('driver'), acceptParcel);
router.post('/:id/status', protect, requireRole('driver'), updateParcelStatusHandler);
router.post('/:id/verify-pickup', protect, requireRole('driver'), verifyPickupPin);
router.post('/:id/verify-delivery', protect, requireRole('driver'), verifyDeliveryPin);
router.post('/:id/fail', protect, requireRole('driver'), reportDeliveryFailure);
router.post('/:id/complete-return', protect, requireRole('driver'), completeReturn);

export default router;


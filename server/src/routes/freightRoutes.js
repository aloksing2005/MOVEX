/**
 * MOVEX — Freight Routes
 *
 * Mounted at /api/freight in routes/index.js.
 */

import { Router } from 'express';
import {
  estimateFreightRate,
  createFreight,
  getFreight,
  cancelFreight,
  acceptFreight,
  updateFreightStatusHandler,
  verifyPickupPin,
  verifyDeliveryPin,
  reportDeliveryFailure,
  completeReturn,
  createDispute,
} from '../controllers/freightController.js';
import { protect, requireRole } from '../middleware/authMiddleware.js';
import { fareEstimateRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

// ── Public Rate Estimation ─────────────────────────────────────
router.post('/estimate', fareEstimateRateLimiter, estimateFreightRate);

// ── Protected Consignor Endpoints ──────────────────────────────
router.post('/', protect, requireRole('passenger'), createFreight);
router.get('/:id', protect, getFreight);
router.patch('/:id/cancel', protect, requireRole('passenger'), cancelFreight);
router.post('/:id/dispute', protect, requireRole('passenger'), createDispute);

// ── Protected Driver Endpoints ─────────────────────────────────
router.post('/:id/accept', protect, requireRole('driver'), acceptFreight);
router.post('/:id/status', protect, requireRole('driver'), updateFreightStatusHandler);
router.post('/:id/verify-pickup', protect, requireRole('driver'), verifyPickupPin);
router.post('/:id/verify-delivery', protect, requireRole('driver'), verifyDeliveryPin);
router.post('/:id/fail', protect, requireRole('driver'), reportDeliveryFailure);
router.post('/:id/complete-return', protect, requireRole('driver'), completeReturn);

export default router;


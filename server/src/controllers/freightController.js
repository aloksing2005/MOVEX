/**
 * MOVEX — Freight Controller
 *
 * Handles HTTP endpoints for Freight, Heavy Logistics, and Industrial Cargo Transport.
 * Delegates business logic to freightService.
 */

import {
  createFreightBooking,
  getFreightBookingById,
  acceptFreightBooking,
  updateFreightStatus,
  cancelFreightBooking,
  calculateFreightTariff,
  validateFreightConstraints,
  normalizeFreightServiceId,
  reportFreightDispute,
} from '../services/freightService.js';
import { AppError } from '../utils/AppError.js';
import { config } from '../config/env.js';
import { assertServiceBookingAllowed } from '../config/serviceAvailability.js';

/**
 * POST /api/freight/estimate
 * Public — generates itemized tariff quote for freight transport.
 */
export async function estimateFreightRate(req, res, next) {
  try {
    const { serviceId, distanceKm, cargoDetails, laborAndAccessibility, checkpoints, eWayBill } = req.body;

    const normServiceId = normalizeFreightServiceId(serviceId);
    if (!normServiceId) {
      throw new AppError('Valid freight service identifier is required.', 400);
    }

    const routeDistanceKm = Math.max(1.0, Number(distanceKm || 10.0));

    // Validate freight constraints for the service
    if (cargoDetails) {
      validateFreightConstraints(
        normServiceId,
        cargoDetails,
        laborAndAccessibility || {},
        routeDistanceKm,
        { eWayBill },
      );
    }

    const tariff = calculateFreightTariff(
      normServiceId,
      routeDistanceKm,
      cargoDetails || {},
      laborAndAccessibility || {},
      { checkpoints },
    );

    res.status(200).json({
      success: true,
      message: 'Freight transport rate calculated successfully',
      data: {
        serviceId: normServiceId,
        estimatedDistanceKm: routeDistanceKm,
        pricing: tariff,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/freight
 * Protected — creates a new commercial freight booking order for the authenticated user.
 */
export async function createFreight(req, res, next) {
  try {
    const headers = req.headers || {};
    const query = req.query || {};
    const body = req.body || {};

    // Security perimeter: block untrusted test injection or commercial override via body, query, or headers
    const hasForbiddenField =
      body.isTestBooking !== undefined ||
      body.isTestRide !== undefined ||
      body.targetDriver !== undefined ||
      body.isCommercial !== undefined ||
      query.isTestBooking !== undefined ||
      query.isTestRide !== undefined ||
      query['is-test-ride'] !== undefined ||
      query['x-test-ride'] !== undefined ||
      query.targetDriver !== undefined ||
      query.isCommercial !== undefined ||
      headers['x-test-ride'] !== undefined ||
      headers['is-test-ride'] !== undefined ||
      headers['x-target-driver'] !== undefined;

    if (hasForbiddenField) {
      throw new AppError(
        'Setting test dispatch isolation fields directly is not permitted.',
        403,
        'ERR_FORBIDDEN_PARAMETER',
      );
    }

    // Demo mode gate: block public freight bookings in demonstration mode
    if (config.demoMode) {
      throw new AppError(
        'Public commercial freight booking is disabled in demonstration mode. Live cargo dispatches are not accepted at this time.',
        403,
        'ERR_DEMO_MODE_PUBLIC_FREIGHT_DISABLED',
      );
    }

    // Controlled Service Availability Gate: Block disabled/Coming Soon freight services independent of UI labels
    assertServiceBookingAllowed({
      serviceId: req.body?.serviceId,
      vehicleCategory: req.body?.vehicleCategory,
      channel: 'POST /api/freight',
    });

    const booking = await createFreightBooking(req.user.id, req.body);

    res.status(201).json({
      success: true,
      message: 'Freight booking order created successfully',
      data: { booking },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/freight/:id
 * Protected — retrieves freight booking details.
 */
export async function getFreight(req, res, next) {
  try {
    const { id } = req.params;
    const booking = await getFreightBookingById(id, req.user.id, req.user.role);

    res.status(200).json({
      success: true,
      data: { booking },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/freight/:id/cancel
 * Protected — cancels a freight booking before cargo loading.
 */
export async function cancelFreight(req, res, next) {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const booking = await cancelFreightBooking(id, req.user.id, reason, { by: req.user.role });

    res.status(200).json({
      success: true,
      message: 'Freight booking cancelled successfully.',
      data: { booking },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/freight/:id/accept
 * Protected (Driver) — accepts an available freight booking.
 */
export async function acceptFreight(req, res, next) {
  try {
    const { id } = req.params;
    const booking = await acceptFreightBooking(id, req.user.id);

    res.status(200).json({
      success: true,
      message: 'Freight booking accepted successfully.',
      data: { booking },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/freight/:id/status
 * Protected (Driver) — updates status across the dedicated freight lifecycle.
 */
export async function updateFreightStatusHandler(req, res, next) {
  try {
    const { id } = req.params;
    const { status, ...payload } = req.body || {};
    if (!status) {
      throw new AppError('Target freight status is required.', 400);
    }

    const booking = await updateFreightStatus(id, req.user.id, status, payload);

    res.status(200).json({
      success: true,
      message: `Freight status updated to ${status}.`,
      data: { booking },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/freight/:id/verify-pickup
 * Protected (Driver) — verifies consignor pickup PIN and confirms custody handover.
 */
export async function verifyPickupPin(req, res, next) {
  try {
    const { id } = req.params;
    const { pickupPin, weighbridgeSlip } = req.body || {};
    const booking = await updateFreightStatus(id, req.user.id, 'PICKED_UP', { pickupPin, weighbridgeSlip });

    res.status(200).json({
      success: true,
      message: 'Pickup PIN verified successfully. Cargo is now in custody.',
      data: { booking },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/freight/:id/verify-delivery
 * Protected (Driver) — verifies consignee delivery PIN and uploads photo POD.
 */
export async function verifyDeliveryPin(req, res, next) {
  try {
    const { id } = req.params;
    const booking = await updateFreightStatus(id, req.user.id, 'DELIVERED', req.body);

    res.status(200).json({
      success: true,
      message: 'Delivery PIN and proof-of-delivery verified successfully.',
      data: { booking },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/freight/:id/fail
 * Protected (Driver) — reports delivery failure with a documented reason.
 */
export async function reportDeliveryFailure(req, res, next) {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const booking = await updateFreightStatus(id, req.user.id, 'DELIVERY_FAILED', { reason });

    res.status(200).json({
      success: true,
      message: 'Delivery failure recorded. Return workflow may be initiated.',
      data: { booking },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/freight/:id/complete-return
 * Protected (Driver) — completes return-to-origin with consignor confirmation PIN.
 */
export async function completeReturn(req, res, next) {
  try {
    const { id } = req.params;
    const { senderPin } = req.body || {};
    const booking = await updateFreightStatus(id, req.user.id, 'RETURNED', { senderPin });

    res.status(200).json({
      success: true,
      message: 'Cargo returned to consignor successfully.',
      data: { booking },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/freight/:id/dispute
 * Protected — records a shortage, damage, or detention dispute.
 */
export async function createDispute(req, res, next) {
  try {
    const { id } = req.params;
    const booking = await reportFreightDispute(id, req.user.id, req.user.role, req.body);

    res.status(200).json({
      success: true,
      message: 'Freight dispute recorded successfully.',
      data: { booking },
    });
  } catch (error) {
    next(error);
  }
}


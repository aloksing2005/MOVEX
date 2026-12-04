/**
 * MOVEX — Parcel Controller
 *
 * Handles HTTP endpoints for Hyperlocal Parcel Delivery and Micro-Logistics.
 * Delegates business logic to parcelService.
 */

import {
  createParcelOrder,
  getParcelOrderById,
  acceptParcelDelivery,
  updateParcelStatus,
  cancelParcelDelivery,
  calculateParcelTariff,
  validateParcelConstraints,
  normalizeParcelServiceId,
} from '../services/parcelService.js';
import { getFareEstimates } from '../services/fareService.js';
import { AppError } from '../utils/AppError.js';
import { config } from '../config/env.js';
import { assertServiceBookingAllowed } from '../config/serviceAvailability.js';

/**
 * POST /api/parcels/estimate
 * Public — generates itemized tariff breakdown for parcel delivery.
 */
export async function estimateParcelRate(req, res, next) {
  try {
    const { serviceId, pickup, delivery, distanceKm, packageDetails } = req.body;

    const normServiceId = normalizeParcelServiceId(serviceId);
    if (!normServiceId) {
      throw new AppError('Valid parcel service identifier is required.', 400);
    }

    const vehicleCategory =
      normServiceId === 'parcel_bike'
        ? 'BIKE'
        : normServiceId === 'parcel_scooter'
          ? 'SCOOTER'
          : 'E_RICKSHAW';

    const estimates = await getFareEstimates({
      pickup,
      destination: delivery,
      distanceKm,
      vehicleCategory,
      serviceType: 'PARCEL',
      routingOptions:
        config.routingServiceUrl && distanceKm === undefined
          ? { strictRoadRouting: true, timeoutMs: 6000 }
          : undefined,
    });

    if (estimates.routeUnavailable || estimates.estimatedDistance == null) {
      throw new AppError(
        'Route distance unavailable for the specified pickup and delivery locations.',
        422,
        'ERR_ROUTE_UNAVAILABLE',
      );
    }

    const routeDistanceKm = estimates.estimatedDistance;

    // Validate package constraints for the service
    if (packageDetails) {
      validateParcelConstraints(normServiceId, packageDetails, routeDistanceKm);
    }

    const tariff = calculateParcelTariff(normServiceId, routeDistanceKm, packageDetails || {});

    res.status(200).json({
      success: true,
      message: 'Parcel delivery rate calculated successfully',
      data: {
        serviceId: normServiceId,
        vehicleCategory,
        estimatedDistanceKm: routeDistanceKm,
        pricing: tariff,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/parcels
 * Protected — creates a new parcel delivery order for the authenticated user.
 */
export async function createParcel(req, res, next) {
  try {
    const headers = req.headers || {};
    const query = req.query || {};
    const body = req.body || {};

    // Security perimeter: block untrusted test injection or commercial override via body, query, or headers
    const hasForbiddenField =
      body.isTestDelivery !== undefined ||
      body.isTestRide !== undefined ||
      body.targetDriver !== undefined ||
      body.isCommercial !== undefined ||
      query.isTestDelivery !== undefined ||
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

    // Demo mode gate: block public parcel booking in demonstration mode
    if (config.demoMode) {
      throw new AppError(
        'Public parcel delivery booking is disabled in demonstration mode. Live delivery orders are not accepted at this time.',
        403,
        'ERR_DEMO_MODE_PUBLIC_PARCELS_DISABLED',
      );
    }

    // Controlled Service Availability Gate: Block disabled/Coming Soon parcel services independent of UI labels
    assertServiceBookingAllowed({
      serviceId: req.body?.serviceId,
      vehicleCategory: req.body?.vehicleCategory,
      channel: 'POST /api/parcels',
    });

    const delivery = await createParcelOrder(req.user.id, req.body);

    res.status(201).json({
      success: true,
      message: 'Parcel delivery order created successfully',
      data: { delivery },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/parcels/:id
 * Protected — retrieves parcel order details.
 */
export async function getParcel(req, res, next) {
  try {
    const { id } = req.params;
    const delivery = await getParcelOrderById(id, req.user.id, req.user.role);

    res.status(200).json({
      success: true,
      data: { delivery },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/parcels/:id/cancel
 * Protected — cancels a parcel delivery order before pickup.
 */
export async function cancelParcel(req, res, next) {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const delivery = await cancelParcelDelivery(id, req.user.id, reason, { by: req.user.role });

    res.status(200).json({
      success: true,
      message: 'Parcel delivery order cancelled successfully.',
      data: { delivery },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/parcels/:id/accept
 * Protected (Driver) — accepts a matching parcel delivery.
 */
export async function acceptParcel(req, res, next) {
  try {
    const { id } = req.params;
    const delivery = await acceptParcelDelivery(id, req.user.id);

    res.status(200).json({
      success: true,
      message: 'Parcel delivery accepted successfully.',
      data: { delivery },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/parcels/:id/status
 * Protected (Driver) — transitions delivery status through the lifecycle.
 */
export async function updateParcelStatusHandler(req, res, next) {
  try {
    const { id } = req.params;
    const { status, ...payload } = req.body || {};
    if (!status) {
      throw new AppError('Target delivery status is required.', 400);
    }

    const delivery = await updateParcelStatus(id, req.user.id, status, payload);

    res.status(200).json({
      success: true,
      message: `Delivery status updated to ${status}.`,
      data: { delivery },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/parcels/:id/verify-pickup
 * Protected (Driver) — verifies sender pickup confirmation PIN.
 */
export async function verifyPickupPin(req, res, next) {
  try {
    const { id } = req.params;
    const { pickupPin } = req.body || {};
    const delivery = await updateParcelStatus(id, req.user.id, 'PICKED_UP', { pickupPin });

    res.status(200).json({
      success: true,
      message: 'Pickup PIN verified successfully. Package is now picked up.',
      data: { delivery },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/parcels/:id/verify-delivery
 * Protected (Driver) — verifies recipient delivery PIN and uploads POD.
 */
export async function verifyDeliveryPin(req, res, next) {
  try {
    const { id } = req.params;
    const delivery = await updateParcelStatus(id, req.user.id, 'DELIVERED', req.body);

    res.status(200).json({
      success: true,
      message: 'Delivery PIN and proof-of-delivery verified successfully.',
      data: { delivery },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/parcels/:id/fail
 * Protected (Driver) — reports delivery failure with a documented reason.
 */
export async function reportDeliveryFailure(req, res, next) {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const delivery = await updateParcelStatus(id, req.user.id, 'DELIVERY_FAILED', { reason });

    res.status(200).json({
      success: true,
      message: 'Delivery failure recorded. Return workflow may be initiated.',
      data: { delivery },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/parcels/:id/complete-return
 * Protected (Driver) — completes return-to-sender with sender PIN verification.
 */
export async function completeReturn(req, res, next) {
  try {
    const { id } = req.params;
    const { senderPin } = req.body || {};
    const delivery = await updateParcelStatus(id, req.user.id, 'RETURNED', { senderPin });

    res.status(200).json({
      success: true,
      message: 'Package returned to sender successfully.',
      data: { delivery },
    });
  } catch (error) {
    next(error);
  }
}


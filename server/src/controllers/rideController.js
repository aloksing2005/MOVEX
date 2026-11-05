/**
 * MOVEX — Ride Controller
 *
 * Handles HTTP requests for fare estimation and ride request operations.
 * Delegates all logic to fareService and rideService.
 */

import { getFareEstimates } from '../services/fareService.js';
import {
  createRideRequest,
  getPassengerRides,
  getRideById,
  cancelRideRequest,
  transitionRideToMatching,
} from '../services/rideService.js';
import { AppError } from '../utils/AppError.js';
import { config } from '../config/env.js';

/**
 * Validates and resolves top-level vs nested location references,
 * preventing silent overrides or conflicts.
 */
function resolveLocationReferences({
  pickup,
  destination,
  pickupLandmark,
  pickupInstructions,
  destLandmark,
}) {
  const resolvedPickup = typeof pickup === 'object' && pickup !== null ? { ...pickup } : pickup;
  if (resolvedPickup && typeof resolvedPickup === 'object' && !Array.isArray(resolvedPickup)) {
    if (pickupLandmark !== undefined && pickupLandmark !== null) {
      if (typeof pickupLandmark !== 'string') {
        throw new AppError('pickupLandmark must be a text string.', 400);
      }
      if (resolvedPickup.landmark !== undefined && resolvedPickup.landmark !== null) {
        if (typeof resolvedPickup.landmark !== 'string') {
          throw new AppError('pickup.landmark must be a text string.', 400);
        }
        if (pickupLandmark.trim() !== resolvedPickup.landmark.trim()) {
          throw new AppError(
            `Conflicting pickup landmark references: 'pickupLandmark' does not match 'pickup.landmark'.`,
            400,
          );
        }
      } else {
        resolvedPickup.landmark = pickupLandmark;
      }
    }

    if (pickupInstructions !== undefined && pickupInstructions !== null) {
      if (typeof pickupInstructions !== 'string') {
        throw new AppError('pickupInstructions must be a text string.', 400);
      }
      if (resolvedPickup.instructions !== undefined && resolvedPickup.instructions !== null) {
        if (typeof resolvedPickup.instructions !== 'string') {
          throw new AppError('pickup.instructions must be a text string.', 400);
        }
        if (pickupInstructions.trim() !== resolvedPickup.instructions.trim()) {
          throw new AppError(
            `Conflicting pickup instructions: 'pickupInstructions' does not match 'pickup.instructions'.`,
            400,
          );
        }
      } else {
        resolvedPickup.instructions = pickupInstructions;
      }
    }
  }

  const resolvedDestination =
    typeof destination === 'object' && destination !== null ? { ...destination } : destination;
  if (
    resolvedDestination &&
    typeof resolvedDestination === 'object' &&
    !Array.isArray(resolvedDestination)
  ) {
    if (destLandmark !== undefined && destLandmark !== null) {
      if (typeof destLandmark !== 'string') {
        throw new AppError('destLandmark must be a text string.', 400);
      }
      if (resolvedDestination.landmark !== undefined && resolvedDestination.landmark !== null) {
        if (typeof resolvedDestination.landmark !== 'string') {
          throw new AppError('destination.landmark must be a text string.', 400);
        }
        if (destLandmark.trim() !== resolvedDestination.landmark.trim()) {
          throw new AppError(
            `Conflicting destination landmark references: 'destLandmark' does not match 'destination.landmark'.`,
            400,
          );
        }
      } else {
        resolvedDestination.landmark = destLandmark;
      }
    }
  }

  return { resolvedPickup, resolvedDestination };
}

/**
 * POST /api/rides/estimate
 * Public — generates deterministic fare and duration estimates across vehicle categories.
 *
 * @type {import('express').RequestHandler}
 */
export async function estimateRide(req, res, next) {
  try {
    const {
      pickup,
      destination,
      distanceKm,
      vehicleCategory,
      serviceType,
      serviceMode,
      serviceAreaType,
      bookingType,
      scheduledPickupTime,
      pickupLandmark,
      pickupInstructions,
      destLandmark,
    } = req.body;

    const { resolvedPickup, resolvedDestination } = resolveLocationReferences({
      pickup,
      destination,
      pickupLandmark,
      pickupInstructions,
      destLandmark,
    });

    const estimates = await getFareEstimates({
      pickup: resolvedPickup,
      destination: resolvedDestination,
      distanceKm,
      vehicleCategory,
      serviceType,
      serviceMode,
      serviceAreaType,
      bookingType,
      scheduledPickupTime,
    });

    res.status(200).json({
      success: true,
      message: 'Fare estimate calculated',
      data: estimates,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/rides
 * Protected — creates a new ride request for the authenticated passenger.
 *
 * @type {import('express').RequestHandler}
 */
export async function createRide(req, res, next) {
  try {
    // Phase 8.41 Security Boundary: Untrusted passenger requests cannot set test dispatch fields
    if (req.body?.isTestRide !== undefined || req.body?.targetDriver !== undefined) {
      throw new AppError('Setting test dispatch isolation fields directly is not permitted.', 403);
    }

    // Phase 8.57 Demo Gate: Block public ride booking in demo mode
    if (config.demoMode) {
      throw new AppError(
        'Public ride booking is disabled in demonstration mode. Live ride requests are not accepted at this time.',
        403,
        'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED'
      );
    }

    const {
      pickup,
      destination,
      vehicleCategory,
      serviceType,
      shiftingDetails,
      parcelDetails,
      distanceKm,
      serviceMode,
      serviceAreaType,
      bookingType,
      scheduledPickupTime,
      pickupLandmark,
      pickupInstructions,
      destLandmark,
    } = req.body;

    const { resolvedPickup, resolvedDestination } = resolveLocationReferences({
      pickup,
      destination,
      pickupLandmark,
      pickupInstructions,
      destLandmark,
    });

    const ride = await createRideRequest({
      passengerId: req.user.id,
      pickup: resolvedPickup,
      destination: resolvedDestination,
      vehicleCategory,
      serviceType,
      shiftingDetails,
      parcelDetails,
      distanceKm,
      serviceMode,
      serviceAreaType,
      bookingType,
      scheduledPickupTime,
    });

    res.status(201).json({
      success: true,
      message: 'Ride request created successfully',
      data: { ride },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/rides
 * Protected — lists all ride requests for the authenticated passenger.
 *
 * @type {import('express').RequestHandler}
 */
export async function getMyRides(req, res, next) {
  try {
    const { status, serviceType } = req.query;

    const rides = await getPassengerRides(req.user.id, { status, serviceType });

    res.status(200).json({
      success: true,
      count: rides.length,
      data: { rides },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/rides/:id
 * Protected — retrieves a specific ride request by ID for the authenticated passenger.
 *
 * @type {import('express').RequestHandler}
 */
export async function getRide(req, res, next) {
  try {
    const ride = await getRideById(req.params.id, req.user.id, req.user.role);

    res.status(200).json({
      success: true,
      data: { ride },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/rides/:id/match
 * PATCH /api/rides/:id/matching
 * Protected — transitions a ride from REQUESTED to MATCHING.
 *
 * @type {import('express').RequestHandler}
 */
export async function startMatching(req, res, next) {
  try {
    const ride = await transitionRideToMatching(req.params.id, req.user.id);

    res.status(200).json({
      success: true,
      message: 'Ride request entered matching state',
      data: { ride },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/rides/:id/cancel
 * Protected — cancels a ride request if currently in REQUESTED or MATCHING status.
 *
 * @type {import('express').RequestHandler}
 */
export async function cancelRide(req, res, next) {
  try {
    const { reason } = req.body;

    const ride = await cancelRideRequest(req.params.id, req.user.id, reason);

    res.status(200).json({
      success: true,
      message: 'Ride request cancelled successfully',
      data: { ride },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/rides/:id/recovery
 * Protected — retrieves the current recovery state and data-driven alternatives.
 *
 * @type {import('express').RequestHandler}
 */
export async function getRecovery(req, res, next) {
  try {
    const { evaluateRecovery } = await import('../services/recoveryService.js');
    const evaluation = await evaluateRecovery(req.params.id, req.user.id);

    res.status(200).json({
      success: true,
      data: evaluation,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/rides/:id/recover
 * Protected — triggers an intelligent recovery attempt for a MATCHING ride.
 *
 * @type {import('express').RequestHandler}
 */
export async function triggerRecovery(req, res, next) {
  try {
    const { attemptRecovery } = await import('../services/recoveryService.js');
    const result = await attemptRecovery(req.params.id, req.user.id);

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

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
  recoverRideOtp,
  reserveCarpoolSeat,
  cancelCarpoolReservation,
} from '../services/rideService.js';
import { getServiceDefinition } from '../config/serviceCatalog.js';
import {
  assertServiceBookingAllowed,
  getServiceAvailability,
  resolveCanonicalServiceId,
} from '../config/serviceAvailability.js';
import {
  calculateServiceFare,
  getServicePortfolioOverview,
} from '../services/serviceCatalogService.js';
import { AppError } from '../utils/AppError.js';
import { config } from '../config/env.js';
import { validateRideRegulatoryGates } from '../services/regulatorySafetyService.js';
import {
  searchIndianLocations,
  geocodeBestMatch,
  reverseGeocodeCoordinate,
  findNearbyLocations,
} from '../services/geocodingService.js';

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
 * GET /api/rides/geocode?q=...&limit=5
 * Public — Indian address, locality, landmark, and PIN code search powered by Nominatim.
 *
 * @type {import('express').RequestHandler}
 */
export async function geocodeLocations(req, res, next) {
  try {
    const query = String(req.query?.q || '').trim();
    const limit = Number(req.query?.limit) || 5;
    const nearLat = req.query?.nearLat !== undefined ? Number(req.query.nearLat) : undefined;
    const nearLon = req.query?.nearLon !== undefined ? Number(req.query.nearLon) : undefined;

    const result = await searchIndianLocations(query, {
      limit,
      ...(Number.isFinite(nearLat) && Number.isFinite(nearLon) ? { nearLat, nearLon } : {}),
    });
    res.status(200).json({
      success: result.success,
      reason: result.reason,
      provider: result.provider,
      data: {
        results: result.results,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/rides/nearby?lat=...&lon=...&limit=6
 * Public — returns real nearby OpenStreetMap Nominatim places/landmarks around coordinates.
 *
 * @type {import('express').RequestHandler}
 */
export async function getNearbyLocations(req, res, next) {
  try {
    const { lat, lon, limit } = req.query || {};
    const result = await findNearbyLocations(lat, lon, { limit: Number(limit) || 6 });
    res.status(200).json({
      success: result.success,
      reason: result.reason,
      provider: result.provider,
      data: {
        results: result.results,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/rides/reverse-geocode?lat=...&lon=...
 * Public — resolves pinned map coordinates to a human-readable Indian street/locality address.
 *
 * @type {import('express').RequestHandler}
 */
export async function reverseGeocodeLocation(req, res, next) {
  try {
    const { lat, lon } = req.query || {};
    const result = await reverseGeocodeCoordinate(lat, lon);
    res.status(200).json({
      success: result.success,
      reason: result.reason,
      provider: result.provider,
      data: {
        location: result.location,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/rides/estimate
 * Public — generates deterministic fare and duration estimates across vehicle categories.
 *
 * @type {import('express').RequestHandler}
 */
export async function estimateRide(req, res, next) {
  try {
    const headers = req.headers || {};
    const query = req.query || {};
    const body = req.body || {};

    // Perimeter Security: Block client-supplied test isolation fields or commercial flags
    if (
      body.isTestRide !== undefined ||
      body.isCommercial !== undefined ||
      query.isTestRide !== undefined ||
      query['is-test-ride'] !== undefined ||
      query['x-test-ride'] !== undefined ||
      query.isCommercial !== undefined ||
      headers['x-test-ride'] !== undefined ||
      headers['is-test-ride'] !== undefined
    ) {
      throw new AppError(
        'Setting test dispatch isolation fields or commercial override flags directly is not permitted.',
        403,
        'ERR_FORBIDDEN_PARAMETER',
      );
    }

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
      serviceId,
      weightKg,
      seatsRequested,
      helpersCount,
      floorsWithoutLift,
      isOneWay,
      isNightTime,
      fragile,
      routeIndex,
    } = req.body;

    const { resolvedPickup, resolvedDestination } = resolveLocationReferences({
      pickup,
      destination,
      pickupLandmark,
      pickupInstructions,
      destLandmark,
    });

    // Resolve missing coordinates via configured Indian geocoding provider (if enabled)
    let geocodingStatus = null;
    if (distanceKm === undefined && config.geocodingServiceUrl) {
      const hasPickupLatLon =
        typeof resolvedPickup?.latitude === 'number' &&
        typeof resolvedPickup?.longitude === 'number';
      if (!hasPickupLatLon && resolvedPickup?.address) {
        const pGeo = await geocodeBestMatch(resolvedPickup.address);
        if (pGeo.success && pGeo.match) {
          resolvedPickup.latitude = pGeo.match.lat;
          resolvedPickup.longitude = pGeo.match.lon;
        } else {
          geocodingStatus = pGeo.reason || 'PICKUP_ADDRESS_UNRESOLVED';
        }
      }

      const hasDestLatLon =
        typeof resolvedDestination?.latitude === 'number' &&
        typeof resolvedDestination?.longitude === 'number';
      if (!geocodingStatus && !hasDestLatLon && resolvedDestination?.address) {
        const dGeo = await geocodeBestMatch(resolvedDestination.address);
        if (dGeo.success && dGeo.match) {
          resolvedDestination.latitude = dGeo.match.lat;
          resolvedDestination.longitude = dGeo.match.lon;
        } else {
          geocodingStatus = dGeo.reason || 'DEST_ADDRESS_UNRESOLVED';
        }
      }
    }

    const isLiveRoadRouting = Boolean(config.routingServiceUrl) && distanceKm === undefined;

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
      routingOptions: isLiveRoadRouting
        ? {
            strictRoadRouting: true,
            routeIndex: routeIndex !== undefined ? Number(routeIndex) : 0,
            timeoutMs: 6000,
          }
        : undefined,
    });

    if (geocodingStatus && estimates.routeUnavailable) {
      estimates.routeStatus = geocodingStatus;
      estimates.geocodingError = true;
      estimates.note =
        'Route distance unavailable: unable to locate a verified Indian address for pickup or destination.';
    }

    if (serviceId && !estimates.routeUnavailable && estimates.estimatedDistance != null) {
      const specializedFare = calculateServiceFare(serviceId, {
        distanceKm: estimates.estimatedDistance,
        durationMinutes: estimates.estimatedDuration,
        weightKg,
        seatsRequested,
        helpersCount,
        floorsWithoutLift,
        isOneWay: isOneWay !== undefined ? Boolean(isOneWay) : true,
        isNightTime: isNightTime !== undefined ? Boolean(isNightTime) : false,
        fragile: Boolean(fragile),
      });
      estimates.serviceCatalogEstimate = specializedFare;
    }

    res.status(200).json({
      success: true,
      message: estimates.routeUnavailable
        ? 'Route distance unavailable'
        : 'Fare estimate calculated',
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
    const headers = req.headers || {};
    const query = req.query || {};
    const body = req.body || {};

    // Phase 8.41 & Security Milestone: Untrusted client requests cannot set test dispatch fields or commercial override flags
    const hasForbiddenField =
      body.isTestRide !== undefined ||
      body.targetDriver !== undefined ||
      body.isCommercial !== undefined ||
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

    // Phase 8.57 Demo Gate: Block public ride booking in demo mode
    if (config.demoMode) {
      throw new AppError(
        'Public ride booking is disabled in demonstration mode. Live ride requests are not accepted at this time.',
        403,
        'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED'
      );
    }

    // Controlled Service Availability Gate: Block disabled/Coming Soon services independent of UI labels
    assertServiceBookingAllowed({
      serviceId: req.body?.serviceId,
      vehicleCategory: req.body?.vehicleCategory,
      channel: 'POST /api/rides',
    });

    // Regulatory Safety Gate: Block commercial public booking if service is not commercially active
    validateRideRegulatoryGates({
      serviceId: req.body?.serviceId,
      vehicleCategory: req.body?.vehicleCategory,
      pickup: req.body?.pickup,
      destination: req.body?.destination,
      isTestRide: false,
      isCommercial: true,
      requestedFareMode: req.body?.preferences?.fareMode,
      actor: req.user?.email || req.user?.id || 'PASSENGER',
    });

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
      preferences,
      serviceId,
      eRickshawDetails,
      intercityDetails,
      carpoolDetails,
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
      preferences,
      serviceId,
      eRickshawDetails,
      intercityDetails,
      carpoolDetails,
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

/**
 * GET /api/rides/services
 * Public — returns the full 14-service mobility and logistics portfolio.
 *
 * @type {import('express').RequestHandler}
 */
export function getServiceCatalogList(req, res, next) {
  try {
    const portfolio = getServicePortfolioOverview();
    res.status(200).json({
      success: true,
      message: 'Service catalog retrieved successfully',
      count: portfolio.length,
      data: portfolio,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/rides/services/:serviceId
 * Public — returns comprehensive operational and tariff specifications for a specific service.
 *
 * @type {import('express').RequestHandler}
 */
export function getServiceCatalogDetail(req, res, next) {
  try {
    const { serviceId } = req.params;
    const canonicalId = resolveCanonicalServiceId(serviceId) || serviceId;
    const service = getServiceDefinition(canonicalId);
    if (!service) {
      throw new AppError(`Unknown service identifier '${serviceId}'.`, 404, 'ERR_SERVICE_NOT_FOUND');
    }
    const availability = getServiceAvailability(canonicalId);
    res.status(200).json({
      success: true,
      message: 'Service details retrieved successfully',
      data: {
        ...service,
        slug: availability?.slug || null,
        category: availability?.category || null,
        rolloutPhase: availability?.rolloutPhase || null,
        availabilityLabel: availability?.availabilityLabel || null,
        bookingEnabled: Boolean(availability?.bookingEnabled),
        dispatchEnabled: Boolean(availability?.dispatchEnabled),
        paymentEnabled: Boolean(availability?.paymentEnabled),
        restrictedSyntheticDemoEnabled: Boolean(availability?.restrictedSyntheticDemoEnabled),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/rides/:id/recover-otp
 * Protected — recovers and refreshes ride OTP, clearing temporary lockouts.
 *
 * @type {import('express').RequestHandler}
 */
export async function recoverOtp(req, res, next) {
  try {
    const { id } = req.params;
    const ride = await recoverRideOtp(id, req.user.id);
    res.status(200).json({
      success: true,
      message: 'Ride OTP refreshed successfully and temporary lockout cleared.',
      data: { ride },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/rides/:id/carpool/reserve
 * Protected — reserves seats in an active carpool ride.
 *
 * @type {import('express').RequestHandler}
 */
export async function reserveCarpool(req, res, next) {
  try {
    if (config.demoMode) {
      throw new AppError(
        'Public carpooling reservation is disabled in demonstration mode.',
        403,
        'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED',
      );
    }

    assertServiceBookingAllowed({
      serviceId: 'CARPOOLING',
      channel: 'POST /api/rides/:id/carpool/reserve',
    });

    const { id } = req.params;
    const { seats } = req.body || {};
    const ride = await reserveCarpoolSeat(id, req.user.id, { seats });
    res.status(200).json({
      success: true,
      message: 'Carpool seat reserved successfully.',
      data: { ride },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/rides/:id/carpool/cancel
 * Protected — cancels a passenger's seat reservation in a carpool ride.
 *
 * @type {import('express').RequestHandler}
 */
export async function cancelCarpool(req, res, next) {
  try {
    const { id } = req.params;
    const ride = await cancelCarpoolReservation(id, req.user.id);
    res.status(200).json({
      success: true,
      message: 'Carpool reservation cancelled successfully and seats released.',
      data: { ride },
    });
  } catch (error) {
    next(error);
  }
}


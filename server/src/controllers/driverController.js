/**
 * MOVEX — Driver Controller
 *
 * Handles HTTP requests for driver operations:
 *  - Profile retrieval
 *  - Availability toggling (online/offline)
 *  - Coordinate / location updates
 *  - Feed of eligible MATCHING rides
 *  - Ride acceptance & rejection
 *
 * All operations derive driver identity strictly from req.user.id (JWT),
 * preventing impersonation or cross-driver modifications.
 */

import mongoose from 'mongoose';
import DriverProfile from '../models/DriverProfile.js';
import User from '../models/User.js';
import { getAvailableRidesForDriver } from '../services/matchingService.js';
import {
  acceptRideRequest,
  rejectRideRequest,
  transitionRideStatus,
  updateDriverLiveLocation,
  driverCancelRideRequest,
} from '../services/rideService.js';
import RideRequest from '../models/RideRequest.js';
import { AppError } from '../utils/AppError.js';

/**
 * GET /api/driver/profile
 * Retrieves the authenticated driver's operational profile and any active trip.
 *
 * @type {import('express').RequestHandler}
 */
export async function getProfile(req, res, next) {
  try {
    const profile = await DriverProfile.findOne({ user: req.user.id });
    if (!profile) {
      throw new AppError('Driver profile not found.', 404);
    }

    const user = await User.findById(req.user.id);
    const activeRide = await RideRequest.findOne({
      matchedDriver: req.user.id,
      status: { $in: ['ACCEPTED', 'ARRIVING', 'IN_PROGRESS'] },
    }).populate('matchedDriver', 'name phone email role');

    res.status(200).json({
      success: true,
      data: {
        profile: profile.toSafeObject(),
        user: user ? user.toSafeObject() : null,
        activeRide: activeRide ? activeRide.toSafeObject({ user: req.user }) : null,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/driver/availability
 * Toggles driver status between available (online) and unavailable (offline).
 *
 * @type {import('express').RequestHandler}
 */
export async function updateAvailability(req, res, next) {
  try {
    const targetAvailability =
      req.body.isAvailable !== undefined
        ? req.body.isAvailable
        : req.body.available;

    if (typeof targetAvailability !== 'boolean') {
      throw new AppError(
        "Invalid availability value. 'isAvailable' or 'available' boolean is required.",
        400,
      );
    }

    const profile = await DriverProfile.findOne({ user: req.user.id });
    if (!profile) {
      throw new AppError('Driver profile not found.', 404);
    }

    profile.isAvailable = targetAvailability;
    if (targetAvailability) {
      profile.lastSeenAt = new Date();
    } else {
      profile.lastSeenAt = null;
    }
    await profile.save();

    res.status(200).json({
      success: true,
      message: `Status updated to ${profile.isAvailable ? 'available' : 'unavailable'}`,
      data: {
        profile: profile.toSafeObject(),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/driver/location
 * Updates driver's current coordinates.
 *
 * @type {import('express').RequestHandler}
 */
export async function updateLocation(req, res, next) {
  try {
    const { latitude, longitude, accuracy, rideId, clientTimestamp } = req.body;

    if (latitude === undefined || longitude === undefined) {
      throw new AppError('Both latitude and longitude are required.', 400);
    }

    const lat = Number(latitude);
    const lon = Number(longitude);

    if (isNaN(lat) || lat < -90 || lat > 90) {
      throw new AppError('Latitude must be a valid number between -90 and 90.', 400);
    }

    if (isNaN(lon) || lon < -180 || lon > 180) {
      throw new AppError('Longitude must be a valid number between -180 and 180.', 400);
    }

    // Accuracy validation (Phase 7F.14)
    let parsedAccuracy = null;
    if (accuracy !== undefined && accuracy !== null) {
      const acc = Number(accuracy);
      if (isNaN(acc) || acc < 0 || typeof accuracy === 'boolean') {
        throw new AppError('Accuracy must be a non-negative number.', 400);
      }
      parsedAccuracy = acc;
    }

    const result = await updateDriverLiveLocation(req.user.id, {
      rideId,
      latitude: lat,
      longitude: lon,
      accuracy: parsedAccuracy,
      clientTimestamp,
    });

    res.status(200).json({
      success: true,
      message: 'Driver location updated successfully',
      data: {
        profile: result.profile,
        ride: result.ride,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/driver/heartbeat
 * Authoritative driver presence heartbeat (REST fallback).
 *
 * @type {import('express').RequestHandler}
 */
export async function heartbeat(req, res, next) {
  try {
    const profile = await DriverProfile.findOne({ user: req.user.id });
    if (!profile) {
      throw new AppError('Driver profile not found.', 404);
    }

    const now = new Date();
    profile.lastSeenAt = now;
    await profile.save();

    res.status(200).json({
      success: true,
      message: 'Driver presence heartbeat recorded',
      data: {
        lastSeenAt: now,
        isAvailable: profile.isAvailable,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/driver/rides/available
 * Retrieves all MATCHING ride requests eligible for the authenticated driver.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAvailableRides(req, res, next) {
  try {
    const profile = await DriverProfile.findOne({ user: req.user.id });
    if (profile && profile.isAvailable) {
      profile.lastSeenAt = new Date();
      await profile.save();
    }

    const rides = await getAvailableRidesForDriver(req.user.id);

    res.status(200).json({
      success: true,
      count: rides.length,
      data: {
        rides,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/driver/rides/:id/accept
 * Accepts an eligible MATCHING ride request atomically.
 *
 * @type {import('express').RequestHandler}
 */
export async function acceptRide(req, res, next) {
  try {
    const ride = await acceptRideRequest(req.params.id, req.user.id);

    res.status(200).json({
      success: true,
      message: 'Ride request accepted successfully',
      data: {
        ride,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/driver/rides/:id/reject
 * Rejects an eligible ride request, recording the rejection.
 *
 * @type {import('express').RequestHandler}
 */
export async function rejectRide(req, res, next) {
  try {
    const result = await rejectRideRequest(req.params.id, req.user.id);

    res.status(200).json({
      success: true,
      message: 'Ride request rejected',
      data: result,
      recoveryDecision: result?.recoveryDecision,
      recoveryState: result?.recoveryState,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/driver/rides/:id/status
 * Updates the lifecycle progress of an assigned ride request.
 * Allowed: ACCEPTED -> ARRIVING -> IN_PROGRESS -> COMPLETED
 *
 * @type {import('express').RequestHandler}
 */
export async function updateRideStatus(req, res, next) {
  try {
    const { status } = req.body;
    if (!status) {
      throw new AppError("Status field is required (e.g. 'ARRIVING', 'IN_PROGRESS', 'COMPLETED').", 400);
    }

    const updatedRide = await transitionRideStatus(req.params.id, req.user.id, status);

    res.status(200).json({
      success: true,
      message: `Ride status updated to ${updatedRide.status}`,
      data: {
        ride: updatedRide,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/driver/rides/:id/cancel
 * Cancels an assigned ride request (allowed in ACCEPTED or ARRIVING status prior to IN_PROGRESS).
 * Restores driver availability to true and broadcasts cancellation event.
 *
 * @type {import('express').RequestHandler}
 */
export async function cancelAssignedRide(req, res, next) {
  try {
    const { reason } = req.body;
    if (!reason || typeof reason !== 'string' || !reason.trim()) {
      throw new AppError('Cancellation reason is required.', 400);
    }

    const cancelledRide = await driverCancelRideRequest(req.params.id, req.user.id, reason.trim());

    res.status(200).json({
      success: true,
      message: 'Trip cancelled by driver.',
      data: {
        ride: cancelledRide,
      },
    });
  } catch (error) {
    next(error);
  }
}



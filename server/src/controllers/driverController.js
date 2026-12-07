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
import DriverOnboarding from '../models/DriverOnboarding.js';
import { evaluateDriverEligibility } from '../services/driverEligibilityService.js';
import {
  getAllServiceRegistryDefinitions,
  verifyDocumentSecurityGate,
} from '../config/driverDocumentRegistry.js';
import {
  createOrGetDraftApplication,
  uploadDocument,
  submitApplication,
  resubmitApplication,
  downloadDocument,
  createDriverPrivacyRequest,
  getDriverPrivacyRequests,
} from '../services/driverOnboardingService.js';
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

    if (targetAvailability === true) {
      const eligibility = await evaluateDriverEligibility(req.user.id, {
        requestedCategory: profile.vehicleCategory,
      });

      if (!eligibility.eligible) {
        const statusCode =
          eligibility.code === 'ERR_DRIVER_NOT_VERIFIED' ||
          eligibility.code === 'ERR_ONBOARDING_NOT_APPROVED' ||
          eligibility.code === 'ERR_INVALID_ROLE'
            ? 403
            : 400;
        throw new AppError(eligibility.reason, statusCode, eligibility.code);
      }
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
    const { status, otp, actualDistanceKm, actualDurationMinutes, actualFare } = req.body;
    if (!status) {
      throw new AppError("Status field is required (e.g. 'ARRIVING', 'IN_PROGRESS', 'COMPLETED').", 400);
    }

    const updatedRide = await transitionRideStatus(req.params.id, req.user.id, status, {
      otp,
      actualDistanceKm,
      actualDurationMinutes,
      actualFare,
    });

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

/**
 * GET /api/driver/onboarding
 * Retrieves the current driver's onboarding applications.
 *
 * @type {import('express').RequestHandler}
 */
export async function getOnboardingStatus(req, res, next) {
  try {
    const { serviceCategory } = req.query;
    const query = { driverId: req.user.id };
    if (serviceCategory) {
      query.serviceCategory = serviceCategory;
    }

    const applications = await DriverOnboarding.find(query).sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      data: {
        applications: applications.map((app) => app.toSafeObject({ role: 'driver' })),
        latest: applications.length > 0 ? applications[0].toSafeObject({ role: 'driver' }) : null,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/driver/onboarding/draft
 * Initializes or updates a draft onboarding application.
 *
 * @type {import('express').RequestHandler}
 */
export async function createDraftOnboarding(req, res, next) {
  try {
    const application = await createOrGetDraftApplication(req.user.id, req.body);

    res.status(201).json({
      success: true,
      message: 'Draft onboarding application initialized successfully',
      data: application,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/driver/onboarding/documents
 * Uploads document metadata for verification.
 *
 * @type {import('express').RequestHandler}
 */
export async function uploadOnboardingDocument(req, res, next) {
  try {
    const application = await uploadDocument(req.user.id, req.body);

    res.status(200).json({
      success: true,
      message: 'Document metadata uploaded for review successfully',
      data: application,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/driver/onboarding/submit
 * Submits draft onboarding application for administrative review.
 *
 * @type {import('express').RequestHandler}
 */
export async function submitOnboarding(req, res, next) {
  try {
    const application = await submitApplication(req.user.id, req.body);

    res.status(200).json({
      success: true,
      message: 'Onboarding application submitted for administrative review',
      data: application,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/driver/onboarding/resubmit
 * Resubmits a previously rejected onboarding application.
 *
 * @type {import('express').RequestHandler}
 */
export async function resubmitOnboarding(req, res, next) {
  try {
    const application = await resubmitApplication(req.user.id, req.body);

    res.status(200).json({
      success: true,
      message: 'Onboarding application resubmitted for administrative review',
      data: application,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/driver/eligibility
 * Evaluates current driver online simulation matching eligibility.
 *
 * @type {import('express').RequestHandler}
 */
export async function getEligibilityStatus(req, res, next) {
  try {
    const { requestedServiceKey, requestedCategory } = req.query;
    const result = await evaluateDriverEligibility(req.user.id, {
      requestedServiceKey,
      requestedCategory,
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/driver/onboarding/documents/:documentKey/download
 * Downloads a driver's own onboarding document from the secure vault.
 *
 * @type {import('express').RequestHandler}
 */
export async function downloadOnboardingDocument(req, res, next) {
  try {
    const { documentKey } = req.params;
    const { applicationId } = req.query;

    let targetAppId = applicationId;
    if (!targetAppId) {
      const app = await DriverOnboarding.findOne({ driverId: req.user.id }).sort({ createdAt: -1 });
      if (!app) {
        throw new AppError('No onboarding application found for driver.', 404);
      }
      targetAppId = app._id.toString();
    }

    const docResult = await downloadDocument(req.user, {
      applicationId: targetAppId,
      documentKey,
    });

    res.setHeader('Content-Type', docResult.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${docResult.filename}"`);
    res.setHeader('X-Document-Checksum', docResult.fileChecksum);
    res.setHeader('X-Document-Version', String(docResult.version));
    res.status(200).send(docResult.buffer);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/driver/privacy/request
 * Creates a driver privacy request (access, correction, deletion, grievance).
 *
 * @type {import('express').RequestHandler}
 */
export async function createPrivacyRequest(req, res, next) {
  try {
    const request = await createDriverPrivacyRequest(req.user.id, req.body);
    res.status(201).json({
      success: true,
      message: 'Privacy request recorded successfully.',
      data: request,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/driver/privacy/requests
 * Lists privacy requests for the authenticated driver.
 *
 * @type {import('express').RequestHandler}
 */
export async function getPrivacyRequests(req, res, next) {
  try {
    const requests = await getDriverPrivacyRequests(req.user.id);
    res.status(200).json({
      success: true,
      data: requests,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/driver/onboarding/all-services
 * Returns all 14 service registries with document requirements and statutory standards.
 *
 * @type {import('express').RequestHandler}
 */
export async function getAllServicesRegistry(_req, res, next) {
  try {
    const services = getAllServiceRegistryDefinitions();
    res.status(200).json({
      success: true,
      message: 'Driver services registry retrieved successfully',
      data: { services },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/driver/onboarding/security-gate
 * Returns document security perimeter verification status.
 *
 * @type {import('express').RequestHandler}
 */
export async function getDriverSecurityGate(_req, res, next) {
  try {
    const data = verifyDocumentSecurityGate();
    res.status(200).json({
      success: true,
      message: 'Document security perimeter status retrieved',
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/driver/jobs
 * Returns simulated active & completed jobs plus DEMO ONLY earnings summary for the authenticated driver.
 * Never exposes real payouts or enables commercial dispatch.
 *
 * @type {import('express').RequestHandler}
 */
export async function getDriverJobs(req, res, next) {
  try {
    let activeJobs = [];
    let completedJobs = [];
    let cancelledJobs = [];

    if (mongoose.connection.readyState === 1) {
      const rides = await RideRequest.find({ matchedDriver: req.user.id })
        .sort({ updatedAt: -1, createdAt: -1 })
        .limit(40)
        .select(
          'serviceId serviceType vehicleCategory pickup destination estimatedFare actualFare distanceKm estimatedDurationMinutes status createdAt completedAt cancelledAt cancellationReason',
        )
        .lean();

      for (const ride of rides) {
        const job = {
          id: String(ride._id),
          serviceId: ride.serviceId || ride.vehicleCategory || 'CAB',
          vehicleCategory: ride.vehicleCategory || 'CAB',
          pickupAddress: ride.pickup?.address || 'Indore Pickup',
          destinationAddress: ride.destination?.address || 'Indore Destination',
          distanceKm: ride.distanceKm ?? null,
          estimatedDurationMinutes: ride.estimatedDurationMinutes ?? null,
          fareInr: ride.actualFare ?? ride.estimatedFare ?? 0,
          status: ride.status,
          createdAt: ride.createdAt,
          completedAt: ride.completedAt || null,
          isDemoOnly: true,
        };

        if (['ACCEPTED', 'ARRIVING', 'IN_PROGRESS'].includes(ride.status)) {
          activeJobs.push(job);
        } else if (ride.status === 'COMPLETED') {
          completedJobs.push(job);
        } else if (ride.status === 'CANCELLED') {
          cancelledJobs.push(job);
        }
      }
    }

    const completedEarningsInr = completedJobs.reduce(
      (sum, j) => sum + (Number(j.fareInr) || 0),
      0,
    );

    res.status(200).json({
      success: true,
      message: 'Driver simulation jobs retrieved successfully',
      data: {
        activeJobs,
        completedJobs,
        cancelledJobs,
        earnings: {
          isDemoOnly: true,
          payoutsEnabled: false,
          commercialDispatchEnabled: false,
          currency: 'INR',
          badge: 'DEMO ONLY',
          notice: 'DEMO ONLY — Simulated trip estimates only. Real payouts and settlements are disabled.',
          completedTripsCount: completedJobs.length,
          activeTripsCount: activeJobs.length,
          totalSimulatedEarningsInr: Math.round(completedEarningsInr),
        },
      },
    });
  } catch (error) {
    next(error);
  }
}




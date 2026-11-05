/**
 * MOVEX — Intelligent Ride Recovery & Alternative Mobility Service
 *
 * Phase 5 Deterministic Rule-Based Recovery Engine
 *
 * Features:
 *  - Evaluates matching failure after driver rejection or candidate exhaustion
 *  - Re-evaluates remaining eligible drivers using reliability-biased recovery weights
 *  - Enforces recovery limits (MAX_RECOVERY_ATTEMPTS, MAX_MATCHING_ATTEMPTS)
 *  - Generates transparent, data-driven alternative mobility recommendations:
 *      * DIFFERENT_VEHICLE: based on actual available drivers in other categories
 *      * RETRY_LATER: recommendations for short-delay retries
 *      * SCHEDULED_RIDE: advance reservation recommendation
 *      * SHARED_RIDE: corridor pooling recommendation
 *  - Audit logging via ride.matchingHistory
 *
 * NOTE: Strictly deterministic. No AI/ML, stochastic simulation, or black-box predictions.
 */

import mongoose from 'mongoose';
import RideRequest, { RIDE_STATUS } from '../models/RideRequest.js';
import DriverProfile from '../models/DriverProfile.js';
import { rankDriversForRide, hasValidCoordinates } from './matchingService.js';
import { calculateHaversineDistance } from './fareService.js';
import { VEHICLE_CATEGORY_LIST, FARE_CONFIG, SERVICE_TYPES } from '../config/fareConstants.js';
import {
  RECOVERY_LIMITS,
  RECOVERY_WEIGHTS,
  ALTERNATIVE_TYPES,
  RECOVERY_ACTIONS,
  RECOVERY_STATES,
} from '../config/recoveryConstants.js';
import { AppError } from '../utils/AppError.js';

/**
 * Counts available, active drivers in a specific vehicle category near a pickup point.
 *
 * @param {string} category - BIKE, AUTO, or CAB
 * @param {object} pickupLocation - Location object with optional lat/lon
 * @returns {Promise<number>} Count of available drivers
 */
export async function countAvailableDriversForCategory(category, pickupLocation) {
  const query = {
    vehicleCategory: category,
    isAvailable: true,
    'currentLocation.latitude': { $ne: null },
    'currentLocation.longitude': { $ne: null },
  };

  const profiles = await DriverProfile.find(query).populate({
    path: 'user',
    select: 'isActive role',
  });

  const pickupHasCoords = hasValidCoordinates(pickupLocation);
  let availableCount = 0;

  for (const profile of profiles) {
    if (!profile.user || !profile.user.isActive || profile.user.role !== 'driver') {
      continue;
    }

    if (!hasValidCoordinates(profile.currentLocation)) {
      continue;
    }

    if (pickupHasCoords) {
      const distanceKm = calculateHaversineDistance(
        pickupLocation.latitude,
        pickupLocation.longitude,
        profile.currentLocation.latitude,
        profile.currentLocation.longitude,
      );

      if (distanceKm > RECOVERY_LIMITS.MAX_SERVICE_RADIUS_KM) {
        continue;
      }
    }

    availableCount += 1;
  }

  return availableCount;
}

/**
 * Generates data-driven alternative mobility options for a ride request.
 *
 * @param {object} ride
 * @returns {Promise<Array<object>>} Generated alternatives with explanations
 */
export async function generateAlternativeOptions(ride) {
  const alternatives = [];
  const serviceType = ride.serviceType || SERVICE_TYPES.RIDE;

  // 1. DIFFERENT_VEHICLE: Check if other categories have active drivers nearby
  const otherCategories = VEHICLE_CATEGORY_LIST.filter((c) => {
    if (c === ride.vehicleCategory) return false;
    const catCfg = FARE_CONFIG[c];
    return catCfg?.eligibleServices ? catCfg.eligibleServices.includes(serviceType) : true;
  });

  for (const cat of otherCategories) {
    const driverCount = await countAvailableDriversForCategory(cat, ride.pickup);
    if (driverCount > 0) {
      alternatives.push({
        type: ALTERNATIVE_TYPES.DIFFERENT_VEHICLE,
        category: cat,
        title: `Try ${cat} (${driverCount} available)`,
        reason: `${driverCount} ${cat} driver(s) are currently active and available within 15 km of your pickup.`,
        availableDriversCount: driverCount,
        actionable: true,
        actionType: 'SWITCH_CATEGORY',
      });
    }
  }

  // 2. RETRY_LATER: Recommend short-interval retry
  alternatives.push({
    type: ALTERNATIVE_TYPES.RETRY_LATER,
    title: 'Retry in a Few Minutes',
    reason:
      'Drivers frequently complete ongoing trips and return to available status. Retrying shortly often secures a ride.',
    actionable: true,
    actionType: 'RETRY_NOW',
  });

  // 3. SCHEDULED_RIDE: Recommendation for advance booking
  alternatives.push({
    type: ALTERNATIVE_TYPES.SCHEDULED_RIDE,
    title: 'Schedule for Later',
    reason:
      'Advance journey scheduling allows fleets to pre-allocate drivers along your planned route.',
    actionable: false,
    actionType: 'SCHEDULE_INFO',
  });

  return alternatives;
}

/**
 * Evaluates the current recovery state of a ride request.
 *
 * @param {string|object} rideOrId
 * @param {string} [passengerId] - Optional passenger ID for ownership verification
 * @returns {Promise<object>} Structured recovery evaluation
 */
export async function evaluateRecovery(rideOrId, passengerId = null) {
  let ride = rideOrId;
  if (typeof ride === 'string' || ride instanceof mongoose.Types.ObjectId) {
    if (!mongoose.Types.ObjectId.isValid(ride)) {
      throw new AppError('Invalid ride request ID.', 400);
    }
    ride = await RideRequest.findById(ride);
  }

  if (!ride) {
    throw new AppError('Ride request not found.', 404);
  }

  // IDOR / Ownership validation if passengerId is provided
  if (passengerId && ride.passenger.toString() !== passengerId.toString()) {
    throw new AppError('You do not have permission to view recovery state for this ride.', 403);
  }

  if (
    ride.status === RIDE_STATUS.ACCEPTED ||
    ride.status === RIDE_STATUS.ARRIVING ||
    ride.status === RIDE_STATUS.IN_PROGRESS ||
    ride.status === RIDE_STATUS.COMPLETED
  ) {
    return {
      rideId: ride._id,
      status: ride.status,
      recoveryState: ride.status,
      matchingAttempts: ride.matchingAttempts || 0,
      recoveryAttempts: ride.recoveryAttempts || 0,
      maxAttemptsReached: false,
      message: `Ride is currently in ${ride.status} state.`,
      availableAlternatives: [],
      decision: {
        action: ride.status === RIDE_STATUS.COMPLETED ? 'COMPLETED' : 'ASSIGNED',
        reason: ride.status === RIDE_STATUS.COMPLETED ? 'Ride has been completed.' : 'Driver is actively assigned.',
      },
    };
  }

  if (ride.status === RIDE_STATUS.CANCELLED) {
    return {
      rideId: ride._id,
      status: ride.status,
      recoveryState: RECOVERY_STATES.EXHAUSTED,
      matchingAttempts: ride.matchingAttempts || 0,
      recoveryAttempts: ride.recoveryAttempts || 0,
      maxAttemptsReached: false,
      message: 'Ride request has been cancelled.',
      availableAlternatives: [],
      decision: {
        action: RECOVERY_ACTIONS.EXHAUSTED,
        reason: 'Ride cancelled by passenger.',
      },
    };
  }

  const matchingAttempts = ride.matchingAttempts || 0;
  const recoveryAttempts = ride.recoveryAttempts || 0;
  const maxAttemptsReached =
    recoveryAttempts >= RECOVERY_LIMITS.MAX_RECOVERY_ATTEMPTS ||
    matchingAttempts >= RECOVERY_LIMITS.MAX_MATCHING_ATTEMPTS;

  // If max recovery attempts reached: stop repeated attempts and provide alternatives
  if (maxAttemptsReached) {
    const alternatives = await generateAlternativeOptions(ride);
    return {
      rideId: ride._id,
      status: ride.status,
      recoveryState: RECOVERY_STATES.EXHAUSTED,
      matchingAttempts,
      recoveryAttempts,
      maxAttemptsReached: true,
      rejectedDriversCount: ride.rejectedDrivers?.length || 0,
      candidateCount: 0,
      decision: {
        action: RECOVERY_ACTIONS.EXHAUSTED,
        reason: `Maximum matching/recovery limit (${RECOVERY_LIMITS.MAX_RECOVERY_ATTEMPTS}) reached. No driver accepted your request.`,
        alternatives,
      },
      availableAlternatives: alternatives,
    };
  }

  // Rank remaining candidate drivers using reliability-biased recovery weights
  const candidates = await rankDriversForRide(ride, {
    weights: RECOVERY_WEIGHTS.RECOVERY,
  });

  if (candidates.length > 0) {
    // Candidates are available for matching/rematch
    const isRetrying = recoveryAttempts > 0 || (ride.rejectedDrivers && ride.rejectedDrivers.length > 0);
    const recoveryState = isRetrying ? RECOVERY_STATES.RETRYING : RECOVERY_STATES.SEARCHING;

    return {
      rideId: ride._id,
      status: ride.status,
      recoveryState,
      matchingAttempts,
      recoveryAttempts,
      maxAttemptsReached: false,
      rejectedDriversCount: ride.rejectedDrivers?.length || 0,
      candidateCount: candidates.length,
      decision: {
        action: RECOVERY_ACTIONS.RETRY_MATCHING,
        reason: `Found ${candidates.length} candidate driver(s) after excluding previous rejections. Prioritizing driver reliability.`,
        candidates,
        recoveryAttempt: recoveryAttempts,
      },
      availableAlternatives: [],
    };
  }

  // No candidates remaining in requested category: generate data-driven alternatives
  const alternatives = await generateAlternativeOptions(ride);

  return {
    rideId: ride._id,
    status: ride.status,
    recoveryState: RECOVERY_STATES.ALTERNATIVES_OFFERED,
    matchingAttempts,
    recoveryAttempts,
    maxAttemptsReached: false,
    rejectedDriversCount: ride.rejectedDrivers?.length || 0,
    candidateCount: 0,
    decision: {
      action: RECOVERY_ACTIONS.ALTERNATIVE_OPTIONS,
      reason: `All nearby ${ride.vehicleCategory} drivers are currently unavailable or have rejected the request.`,
      alternatives,
    },
    availableAlternatives: alternatives,
  };
}

/**
 * Triggers a passenger-initiated recovery attempt on a MATCHING ride.
 *
 * Rules:
 *  - Authenticated passenger only (verified via passengerId)
 *  - Ride must be in MATCHING status
 *  - Enforces MAX_RECOVERY_ATTEMPTS limit
 *  - Increments recoveryAttempts and matchingAttempts
 *  - Logs action in matchingHistory
 *
 * @param {string} rideId
 * @param {string} passengerId
 * @returns {Promise<object>} Updated recovery decision and alternatives
 */
export async function attemptRecovery(rideId, passengerId) {
  if (!mongoose.Types.ObjectId.isValid(rideId)) {
    throw new AppError('Invalid ride request ID.', 400);
  }

  const ride = await RideRequest.findById(rideId);
  if (!ride) {
    throw new AppError('Ride request not found.', 404);
  }

  // IDOR / Access control
  if (ride.passenger.toString() !== passengerId.toString()) {
    throw new AppError('You do not have permission to trigger recovery for this ride.', 403);
  }

  // State machine checks
  if (ride.status === RIDE_STATUS.ACCEPTED) {
    throw new AppError('Cannot recover an already accepted ride request.', 400);
  }

  if (ride.status === RIDE_STATUS.CANCELLED) {
    throw new AppError('Cannot recover a cancelled ride request.', 400);
  }

  if (ride.status !== RIDE_STATUS.MATCHING) {
    throw new AppError(
      `Cannot trigger recovery for a ride in ${ride.status} status. Ride must be in MATCHING status.`,
      400,
    );
  }

  // Limit check
  if ((ride.recoveryAttempts || 0) >= RECOVERY_LIMITS.MAX_RECOVERY_ATTEMPTS) {
    throw new AppError(
      `Maximum recovery limit of ${RECOVERY_LIMITS.MAX_RECOVERY_ATTEMPTS} attempts reached for this ride.`,
      400,
    );
  }

  // Increment counters
  ride.recoveryAttempts = (ride.recoveryAttempts || 0) + 1;
  ride.matchingAttempts = (ride.matchingAttempts || 0) + 1;

  // Append to audit history
  if (!Array.isArray(ride.matchingHistory)) {
    ride.matchingHistory = [];
  }
  ride.matchingHistory.push({
    action: 'RECOVERY_ATTEMPTED',
    timestamp: new Date(),
    details: `Passenger triggered recovery attempt #${ride.recoveryAttempts}`,
  });

  await ride.save();

  // Evaluate fresh recovery outcome
  const evaluation = await evaluateRecovery(ride, passengerId);

  // Phase 7F.13: Dispatch real-time offers to remaining candidate drivers if matching is retried
  if (evaluation?.decision?.action === RECOVERY_ACTIONS.RETRY_MATCHING) {
    try {
      const { dispatchOffersForRide } = await import('./matchingService.js');
      await dispatchOffersForRide(ride);
    } catch (offerErr) {
      console.warn('Real-time offer redispatch warning in recoveryService:', offerErr.message);
    }
  }

  return {
    success: true,
    message: `Recovery attempt #${ride.recoveryAttempts} executed successfully.`,
    data: evaluation,
  };
}

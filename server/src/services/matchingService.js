/**
 * MOVEX — Driver Matching Engine Service
 *
 * Phase 4 Deterministic Rule-Based Driver Matching
 *
 * Implements transparent, explainable ranking for ride requests and drivers.
 * Matching Workflow:
 *   1. Filter available drivers by vehicleCategory, active status, valid coordinates, and rejection list.
 *   2. Compute Haversine distance from driver coordinates to ride pickup.
 *   3. Discard drivers beyond MAX_MATCHING_RADIUS_KM.
 *   4. Calculate composite score:
 *      Score = (W_prox * ProximityScore) + (W_rating * RatingScore) + (W_rel * ReliabilityScore)
 *   5. Rank candidates in descending order with deterministic tie-breaking.
 *
 * NOTE: Strictly deterministic. No AI/ML, stochastic selection, or random assignment.
 */

import mongoose from 'mongoose';
import DriverProfile from '../models/DriverProfile.js';
import RideRequest, { RIDE_STATUS } from '../models/RideRequest.js';
import { calculateHaversineDistance } from './fareService.js';
import { MATCHING_WEIGHTS, MATCHING_LIMITS } from '../config/matchingConstants.js';
import { AppError } from '../utils/AppError.js';
import { config } from '../config/env.js';
import { isDriverFresh, getPresenceReconciliationState } from './driverPresenceService.js';
import { isServiceDispatchAuthorized, normalizeServiceKey } from './regulatorySafetyService.js';
import { recordAuditLog } from './auditService.js';

/**
 * Checks whether a location object has valid GPS coordinates.
 *
 * @param {object} loc
 * @returns {boolean}
 */
export function hasValidCoordinates(loc) {
  return (
    loc &&
    typeof loc.latitude === 'number' &&
    typeof loc.longitude === 'number' &&
    !isNaN(loc.latitude) &&
    !isNaN(loc.longitude) &&
    loc.latitude >= -90 &&
    loc.latitude <= 90 &&
    loc.longitude >= -180 &&
    loc.longitude <= 180
  );
}

/**
 * Calculates deterministic matching score for a driver given a ride pickup.
 *
 * @param {object} driverProfile
 * @param {object} pickupLocation
 * @param {object} [weights=MATCHING_WEIGHTS]
 * @returns {{
 *   score: number,
 *   distanceKm: number | null,
 *   breakdown: { proximityScore: number, ratingScore: number, reliabilityScore: number }
 * }}
 */
export function calculateDriverScore(
  driverProfile,
  pickupLocation,
  weights = MATCHING_WEIGHTS,
) {
  let distanceKm = null;
  let proximityScore = MATCHING_LIMITS.DEFAULT_SCORE_WHEN_NO_COORDINATES;

  const driverHasCoords = hasValidCoordinates(driverProfile.currentLocation);
  const pickupHasCoords = hasValidCoordinates(pickupLocation);

  if (driverHasCoords && pickupHasCoords) {
    distanceKm = calculateHaversineDistance(
      pickupLocation.latitude,
      pickupLocation.longitude,
      driverProfile.currentLocation.latitude,
      driverProfile.currentLocation.longitude,
    );

    // Inverse linear scale: 0 km -> 100 pts, MAX_RADIUS km -> 0 pts
    const normalizedDistance = Math.min(distanceKm, MATCHING_LIMITS.MAX_MATCHING_RADIUS_KM);
    proximityScore = Math.max(
      0,
      100 * (1 - normalizedDistance / MATCHING_LIMITS.MAX_MATCHING_RADIUS_KM),
    );
  }

  // Rating score (0 to 100)
  const driverRating = typeof driverProfile.rating === 'number' ? driverProfile.rating : 5.0;
  const ratingScore = Math.min(100, Math.max(0, (driverRating / 5.0) * 100));

  // Reliability score (0 to 100): acceptanceRate * (1 - cancellationRate)
  const acceptanceRate =
    typeof driverProfile.acceptanceRate === 'number' ? driverProfile.acceptanceRate : 1.0;
  const cancellationRate =
    typeof driverProfile.cancellationRate === 'number' ? driverProfile.cancellationRate : 0.0;
  const reliabilityScore = Math.min(
    100,
    Math.max(0, acceptanceRate * (1 - cancellationRate) * 100),
  );

  const activeWeights = weights || MATCHING_WEIGHTS;

  // Composite weighted score
  const totalScore =
    activeWeights.PROXIMITY * proximityScore +
    activeWeights.RATING * ratingScore +
    activeWeights.RELIABILITY * reliabilityScore;

  return {
    score: Math.round(totalScore * 100) / 100,
    distanceKm,
    breakdown: {
      proximityScore: Math.round(proximityScore * 100) / 100,
      ratingScore: Math.round(ratingScore * 100) / 100,
      reliabilityScore: Math.round(reliabilityScore * 100) / 100,
    },
  };
}

/**
 * Finds and ranks all eligible candidate drivers for a given ride request.
 *
 * @param {object|string} rideOrId
 * @param {object} [options={}]
 * @param {object} [options.weights]
 * @returns {Promise<Array<object>>} Ranked list of candidate drivers
 */
export async function rankDriversForRide(rideOrId, options = {}) {
  let ride = rideOrId;
  if (typeof ride === 'string' || ride instanceof mongoose.Types.ObjectId) {
    ride = await RideRequest.findById(ride);
  }

  if (!ride) {
    throw new AppError('Ride request not found for matching.', 404);
  }

  const activeWeights = options.weights || MATCHING_WEIGHTS;

  // Extract rejected driver IDs to exclude them from consideration
  const rejectedDriverIds = Array.isArray(ride.rejectedDrivers)
    ? ride.rejectedDrivers.map((r) => r.driver.toString())
    : [];

  // If startup presence reconciliation has not completed, fail safe (no candidates)
  const { reconciled } = getPresenceReconciliationState();
  if (!reconciled) {
    return [];
  }

  const now = Date.now();
  const staleTimeoutMs = config.presence?.staleTimeoutMs || 45000;
  const staleThreshold = new Date(now - staleTimeoutMs);

  // Query eligible drivers from DB (must be available, have fresh presence, and valid coordinates)
  const query = {
    vehicleCategory: ride.vehicleCategory,
    isAvailable: true,
    lastSeenAt: { $gte: staleThreshold },
    'currentLocation.latitude': { $ne: null },
    'currentLocation.longitude': { $ne: null },
  };

  // Enforce parcel delivery preference
  if (ride.serviceType === 'PARCEL') {
    query.canDeliverParcels = { $ne: false };
  }

  // Phase 8.41 Boundary 1: Candidate discovery isolation for test rides
  if (ride.isTestRide) {
    if (!ride.targetDriver) {
      // Fail closed: test ride without designated target driver matches 0 candidates
      return [];
    }
    query.user = new mongoose.Types.ObjectId(ride.targetDriver);
  } else {
    // Commercial Dispatch Regulatory Safety Gate:
    // Commercial Cab & Auto rides cannot discover or match drivers while dispatch is not authorized
    if (ride.isCommercial || options.isCommercial) {
      const normKey = normalizeServiceKey(ride.serviceId || ride.vehicleCategory);
      if (normKey && !isServiceDispatchAuthorized(normKey)) {
        recordAuditLog({
          action: 'MATCHING_BLOCKED_REGULATORY_GATE',
          actor: 'SYSTEM',
          details: `Driver matching for service '${normKey}' blocked by regulatory safety gate. Commercial dispatch unapproved.`,
          category: 'REGULATORY_SAFETY_GATE',
        });
        return [];
      }
    }

    if (rejectedDriverIds.length > 0) {
      query.user = { $nin: rejectedDriverIds.map((id) => new mongoose.Types.ObjectId(id)) };
    }
  }

  const candidateProfiles = await DriverProfile.find(query).populate({
    path: 'user',
    select: 'name email phone role isActive',
  });

  const rankedCandidates = [];
  const pickupHasCoords = hasValidCoordinates(ride.pickup);

  for (const profile of candidateProfiles) {
    // Exclude deactivated users or invalid roles
    if (!profile.user || !profile.user.isActive || profile.user.role !== 'driver') {
      continue;
    }

    // Phase 8.41 Boundary 1 defense-in-depth: strictly enforce target driver on test rides
    if (ride.isTestRide && (!ride.targetDriver || profile.user._id.toString() !== ride.targetDriver.toString())) {
      continue;
    }

    // Exclude if driver presence is stale or missing (Phase 7F.14)
    if (!isDriverFresh(profile, { staleTimeoutMs })) {
      continue;
    }

    // Exclude unverified or suspended drivers, and drivers with expired documents
    if (profile.verificationStatus && profile.verificationStatus !== 'APPROVED') {
      continue;
    }
    if (typeof profile.hasValidDocuments === 'function' && !profile.hasValidDocuments(now)) {
      continue;
    }

    // Exclude if driver has invalid coordinates
    if (!hasValidCoordinates(profile.currentLocation)) {
      continue;
    }

    // Two-wheeler safety gate: Exclude drivers without verified dual helmets (driver + pillion)
    if (
      (profile.vehicleCategory === 'BIKE' || profile.vehicleCategory === 'SCOOTER') &&
      profile.twoHelmetsVerified === false
    ) {
      continue;
    }

    // E-Rickshaw battery gate: Exclude drivers with battery < 20%
    if (
      (profile.vehicleCategory === 'E_RICKSHAW' || ride.vehicleCategory === 'E_RICKSHAW') &&
      profile.batteryPercentage !== null &&
      profile.batteryPercentage !== undefined &&
      profile.batteryPercentage < 20
    ) {
      continue;
    }

    // Intercity Cab permit gate: Exclude drivers without verified AITP or intercity eligibility
    const isIntercityMatch =
      ride.serviceId === 'passenger_intercity_cab' ||
      ride.serviceMode === 'INTERCITY';
    if (isIntercityMatch && !profile.aitpPermitVerified && !profile.intercityEligible) {
      continue;
    }

    // Carpool host declaration gate: Exclude drivers without verified carpool host status & signed declaration
    const isCarpoolMatch =
      ride.serviceId === 'passenger_carpooling' ||
      ride.serviceMode === 'CARPOOL';
    if (isCarpoolMatch && (!profile.isCarpoolHost || !profile.nonCommercialDeclarationSigned)) {
      continue;
    }

    const { score, distanceKm, breakdown } = calculateDriverScore(
      profile,
      ride.pickup,
      activeWeights,
    );

    // If pickup has coordinates, enforce max radius cut-off
    if (pickupHasCoords && distanceKm !== null && distanceKm > MATCHING_LIMITS.MAX_MATCHING_RADIUS_KM) {
      continue;
    }

    const isPreferredGenderMatch =
      Boolean(ride.preferences?.womenDriverPreference) && profile.driverGender === 'FEMALE';

    rankedCandidates.push({
      driverId: profile.user._id,
      driverName: profile.user.name,
      driverPhone: profile.user.phone,
      vehicleCategory: profile.vehicleCategory,
      vehicleNumber: profile.vehicleNumber,
      driverGender: profile.driverGender || 'MALE',
      twoHelmetsVerified: Boolean(profile.twoHelmetsVerified !== false),
      firstAidKitVerified: Boolean(profile.firstAidKitVerified !== false),
      twoWheelerType: profile.twoWheelerType || null,
      batteryPercentage: profile.batteryPercentage ?? null,
      aitpPermitVerified: Boolean(profile.aitpPermitVerified),
      intercityEligible: Boolean(profile.intercityEligible),
      isCarpoolHost: Boolean(profile.isCarpoolHost),
      nonCommercialDeclarationSigned: Boolean(profile.nonCommercialDeclarationSigned),
      isPreferredGenderMatch,
      rating: profile.rating,
      totalTrips: profile.totalTrips,
      acceptanceRate: profile.acceptanceRate,
      cancellationRate: profile.cancellationRate,
      currentLocation: profile.currentLocation,
      distanceKm,
      matchingScore: score,
      scoreBreakdown: breakdown,
    });
  }

  // Deterministic sorting:
  // 0. Preferred gender match (if womenDriverPreference enabled, female drivers prioritized)
  // 1. matchingScore (descending)
  // 2. distanceKm (ascending)
  // 3. rating (descending)
  // 4. driverId string (deterministic tie-break)
  rankedCandidates.sort((a, b) => {
    if (ride.preferences?.womenDriverPreference) {
      const aPref = a.isPreferredGenderMatch ? 1 : 0;
      const bPref = b.isPreferredGenderMatch ? 1 : 0;
      if (bPref !== aPref) {
        return bPref - aPref;
      }
    }
    if (b.matchingScore !== a.matchingScore) {
      return b.matchingScore - a.matchingScore;
    }
    if (a.distanceKm !== null && b.distanceKm !== null && a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    if (b.rating !== a.rating) {
      return b.rating - a.rating;
    }
    return a.driverId.toString().localeCompare(b.driverId.toString());
  });

  return rankedCandidates;
}

/**
 * Retrieves all MATCHING rides that are currently eligible for the authenticated driver.
 *
 * @param {string} driverUserId
 * @returns {Promise<Array<object>>} Available rides sorted by suitability
 */
export async function getAvailableRidesForDriver(driverUserId) {
  if (!mongoose.Types.ObjectId.isValid(driverUserId)) {
    throw new AppError('Invalid driver user ID.', 400);
  }

  const profile = await DriverProfile.findOne({ user: driverUserId });
  if (!profile) {
    throw new AppError('Driver profile not found. Please complete profile setup.', 404);
  }

  // If driver is offline, return empty list
  if (!profile.isAvailable) {
    return [];
  }

  // If startup presence reconciliation has not completed, fail safe
  const { reconciled } = getPresenceReconciliationState();
  if (!reconciled) {
    return [];
  }

  // If driver presence is stale or missing, return empty list (Phase 7F.14)
  if (!isDriverFresh(profile)) {
    return [];
  }

  // If driver verification is not approved or documents are expired, cannot receive rides
  if (profile.verificationStatus && profile.verificationStatus !== 'APPROVED') {
    return [];
  }
  if (typeof profile.hasValidDocuments === 'function' && !profile.hasValidDocuments()) {
    return [];
  }

  // If driver has no valid location, cannot receive matching rides
  if (!hasValidCoordinates(profile.currentLocation)) {
    return [];
  }

  // Query all MATCHING rides for this vehicle category where this driver hasn't rejected
  const eligibleRidesQuery = {
    status: RIDE_STATUS.MATCHING,
    vehicleCategory: profile.vehicleCategory,
    matchedDriver: null,
    'rejectedDrivers.driver': { $ne: new mongoose.Types.ObjectId(driverUserId) },
    // Phase 8.41 Boundary 3: Polling feed isolation. Never expose test rides unless targeted to this driver
    $or: [
      { isTestRide: { $ne: true } },
      { isTestRide: true, targetDriver: new mongoose.Types.ObjectId(driverUserId) },
    ],
  };

  // Exclude parcel requests if driver cannot deliver parcels
  if (profile.canDeliverParcels === false) {
    eligibleRidesQuery.serviceType = { $ne: 'PARCEL' };
  }

  const eligibleRides = await RideRequest.find(eligibleRidesQuery)
    .sort({ createdAt: -1 })
    .lean();

  const results = [];

  for (const ride of eligibleRides) {
    // Phase 8.41 Boundary 3 defense-in-depth:
    if (ride.isTestRide && String(ride.targetDriver) !== String(driverUserId)) {
      continue;
    }

    const pickupHasCoords = hasValidCoordinates(ride.pickup);
    const { score, distanceKm, breakdown } = calculateDriverScore(profile, ride.pickup);

    // If pickup has coordinates, verify within service radius
    if (pickupHasCoords && distanceKm !== null && distanceKm > MATCHING_LIMITS.MAX_MATCHING_RADIUS_KM) {
      continue;
    }

    const rideItem = {
      id: ride._id,
      serviceType: ride.serviceType || 'RIDE',
      pickup: {
        address: ride.pickup?.address || 'Pickup location',
        landmark: ride.pickup?.landmark || '',
      },
      destination: {
        address: ride.destination?.address || 'Destination',
        landmark: ride.destination?.landmark || '',
      },
      vehicleCategory: ride.vehicleCategory,
      serviceMode: ride.serviceMode || 'CITY',
      serviceAreaType: ride.serviceAreaType || 'CITY',
      bookingType: ride.bookingType || 'IMMEDIATE',
      scheduledPickupTime: ride.scheduledPickupTime || null,
      estimatedDistance: ride.estimatedDistance,
      estimatedDuration: ride.estimatedDuration,
      estimatedFare: ride.estimatedFare,
      status: ride.status,
      createdAt: ride.createdAt,
      distanceToPickupKm: distanceKm,
      matchingScore: score,
      scoreBreakdown: breakdown,
      preferences: ride.preferences || { womenDriverPreference: false },
    };

    if (ride.serviceType === 'PARCEL' && ride.parcelDetails) {
      rideItem.parcelDetails = {
        parcelCategory: ride.parcelDetails.parcelCategory,
        weightKg: ride.parcelDetails.weightKg,
        packageSize: ride.parcelDetails.packageSize,
        dimensions: ride.parcelDetails.dimensions || '',
        deliveryInstructions: ride.parcelDetails.deliveryInstructions,
      };
    }

    if (ride.serviceType === 'ROOM_SHIFTING' && ride.shiftingDetails) {
      rideItem.shiftingDetails = {
        shiftingType: ride.shiftingDetails.shiftingType,
        itemsChecklist: ride.shiftingDetails.itemsChecklist,
        pickupFloor: ride.shiftingDetails.pickupFloor,
        pickupHasLift: ride.shiftingDetails.pickupHasLift,
        deliveryFloor: ride.shiftingDetails.deliveryFloor,
        deliveryHasLift: ride.shiftingDetails.deliveryHasLift,
        customerInstructions: ride.shiftingDetails.customerInstructions,
      };
    }

    results.push(rideItem);
  }

  // Sort available rides for this driver by matchingScore descending (nearest/best first)
  results.sort((a, b) => {
    if (b.matchingScore !== a.matchingScore) {
      return b.matchingScore - a.matchingScore;
    }
    if (a.distanceToPickupKm !== null && b.distanceToPickupKm !== null) {
      return a.distanceToPickupKm - b.distanceToPickupKm;
    }
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  return results;
}

/**
 * Dispatches real-time ride offers to all eligible candidate drivers for a ride in MATCHING state.
 *
 * Rules:
 *  - Verifies ride is in MATCHING status and unassigned
 *  - Discovers candidate drivers via rankDriversForRide (respecting availability, vehicleCategory, location, and rejections)
 *  - Strips customer phone, customer full name, and raw coordinate details for privacy
 *  - Emits targeted driver:offer event to each candidate's private room (driver:<userId>)
 *
 * @param {string|object} rideOrId
 * @returns {Promise<{ success: boolean, candidateCount: number, rideId?: string, reason?: string }>}
 */
export async function dispatchOffersForRide(rideOrId) {
  let ride = rideOrId;
  if (typeof ride === 'string' || ride instanceof mongoose.Types.ObjectId) {
    ride = await RideRequest.findById(ride);
  }

  if (!ride) {
    return { success: false, candidateCount: 0, reason: 'RIDE_NOT_FOUND' };
  }

  if (ride.status !== RIDE_STATUS.MATCHING || ride.matchedDriver) {
    return { success: false, candidateCount: 0, reason: 'RIDE_NOT_MATCHING' };
  }

  // If startup presence reconciliation has not completed, fail safe
  const { reconciled } = getPresenceReconciliationState();
  if (!reconciled) {
    return { success: false, candidateCount: 0, reason: 'PRESENCE_NOT_RECONCILED' };
  }

  // Commercial Dispatch Regulatory Safety Gate:
  // Non-test rides (commercial bookings) for Cab & Auto must have verified dispatch authorization
  const normKey = normalizeServiceKey(ride.serviceId || ride.vehicleCategory);
  if (normKey && !ride.isTestRide) {
    if (!isServiceDispatchAuthorized(normKey)) {
      recordAuditLog({
        action: 'DISPATCH_BLOCKED_REGULATORY_GATE',
        actor: 'SYSTEM',
        details: `Commercial driver dispatch for service '${normKey}' blocked by regulatory safety gate. Commercial activation unapproved.`,
        category: 'REGULATORY_SAFETY_GATE',
      });
      return {
        success: false,
        candidateCount: 0,
        reason: 'COMMERCIAL_DISPATCH_DISABLED_REGULATORY_GATE',
        rideId: ride._id ? ride._id.toString() : undefined,
      };
    }
  }

  const candidates = await rankDriversForRide(ride);
  if (!candidates || candidates.length === 0) {
    return { success: true, candidateCount: 0, rideId: ride._id.toString() };
  }

  // Phase 8.41 Boundary 2: Socket offer emission isolation for test rides
  if (ride.isTestRide && !ride.targetDriver) {
    return { success: false, candidateCount: 0, reason: 'MISSING_TEST_TARGET_DRIVER' };
  }

  const { emitDriverOffer } = await import('../socket/index.js');

  for (const candidate of candidates) {
    // Phase 8.41 Boundary 2 defense-in-depth:
    if (ride.isTestRide && candidate.driverId.toString() !== ride.targetDriver.toString()) {
      continue;
    }
    const offerPayload = {
      id: ride._id.toString(),
      rideId: ride._id.toString(),
      serviceType: ride.serviceType || 'RIDE',
      pickup: {
        address: ride.pickup?.address || 'Pickup location',
        landmark: ride.pickup?.landmark || '',
      },
      destination: {
        address: ride.destination?.address || 'Destination',
        landmark: ride.destination?.landmark || '',
      },
      vehicleCategory: ride.vehicleCategory,
      serviceMode: ride.serviceMode || 'CITY',
      serviceAreaType: ride.serviceAreaType || 'CITY',
      bookingType: ride.bookingType || 'IMMEDIATE',
      scheduledPickupTime: ride.scheduledPickupTime || null,
      estimatedDistance: ride.estimatedDistance,
      estimatedDuration: ride.estimatedDuration,
      estimatedFare: ride.estimatedFare,
      status: ride.status,
      distanceToPickupKm: candidate.distanceKm,
      matchingScore: candidate.matchingScore,
      scoreBreakdown: candidate.scoreBreakdown,
      createdAt: ride.createdAt,
      expiresAt: new Date(Date.now() + 60000),
    };

    if (ride.serviceType === 'PARCEL' && ride.parcelDetails) {
      offerPayload.parcelDetails = {
        parcelCategory: ride.parcelDetails.parcelCategory,
        weightKg: ride.parcelDetails.weightKg,
        packageSize: ride.parcelDetails.packageSize,
        deliveryInstructions: ride.parcelDetails.deliveryInstructions,
      };
    }

    if (ride.serviceType === 'ROOM_SHIFTING' && ride.shiftingDetails) {
      offerPayload.shiftingDetails = {
        shiftingType: ride.shiftingDetails.shiftingType,
        itemsChecklist: ride.shiftingDetails.itemsChecklist,
        pickupFloor: ride.shiftingDetails.pickupFloor,
        pickupHasLift: ride.shiftingDetails.pickupHasLift,
        deliveryFloor: ride.shiftingDetails.deliveryFloor,
        deliveryHasLift: ride.shiftingDetails.deliveryHasLift,
        customerInstructions: ride.shiftingDetails.customerInstructions,
      };
    }

    emitDriverOffer(candidate.driverId.toString(), offerPayload);
  }

  return {
    success: true,
    candidateCount: candidates.length,
    rideId: ride._id.toString(),
  };
}


/**
 * MOVEX — Ride Request Service
 *
 * Encapsulates the ride-request lifecycle logic:
 * creation, retrieval, scoping by authenticated passenger, cancellation rules,
 * transition to MATCHING, and atomic acceptance/rejection by drivers.
 */

import mongoose from 'mongoose';
import RideRequest, {
  RIDE_STATUS,
  SERVICE_MODE,
  SERVICE_MODE_LIST,
  BOOKING_TYPE,
  BOOKING_TYPE_LIST,
} from '../models/RideRequest.js';
import User from '../models/User.js';
import DriverProfile from '../models/DriverProfile.js';
import {
  VEHICLE_CATEGORIES,
  VEHICLE_CATEGORY_LIST,
  SERVICE_TYPES,
  SERVICE_TYPE_LIST,
  FARE_CONFIG,
  PARCEL_LIMITS,
  PARCEL_CATEGORIES,
  PACKAGE_SIZES,
  SHIFTING_TYPES,
  normalizeVehicleCategory,
} from '../config/fareConstants.js';
import { VALID_FORWARD_STATUS_TRANSITIONS } from '../config/socketConstants.js';
import { AppError } from '../utils/AppError.js';
import { getFareEstimates } from './fareService.js';

const INDIAN_PHONE_REGEX = /^[6-9]\d{9}$/;

/**
 * Creates a new ride request for an authenticated passenger.
 * Status starts strictly as REQUESTED.
 *
 * @param {object} params
 * @param {string} params.passengerId
 * @param {object} params.pickup
 * @param {object} params.destination
 * @param {string} params.vehicleCategory
 * @param {number} [params.distanceKm]
 * @param {string} [params.serviceMode='CITY']
 * @returns {Promise<object>} Created ride request safe object
 */
export async function createRideRequest({
  passengerId,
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
  isTestRide = false,
  targetDriver = null,
}) {
  if (!passengerId) {
    throw new AppError('Authentication required to create a ride request.', 401);
  }

  // Validate passenger exists and is active
  const passenger = await User.findById(passengerId);
  if (!passenger || !passenger.isActive) {
    throw new AppError('Passenger account not found or deactivated.', 404);
  }

  // Validate service type (RIDE, ROOM_SHIFTING, PARCEL)
  let normalizedServiceType = SERVICE_TYPES.RIDE;
  if (serviceType !== undefined && serviceType !== null) {
    const stUpper = String(serviceType).trim().toUpperCase();
    if (!SERVICE_TYPE_LIST.includes(stUpper)) {
      throw new AppError(
        `Invalid service type '${serviceType}'. Allowed types: ${SERVICE_TYPE_LIST.join(', ')}`,
        400,
      );
    }
    normalizedServiceType = stUpper;
  }

  // Validate vehicle category
  if (!vehicleCategory) {
    throw new AppError(
      `Vehicle category is required (${VEHICLE_CATEGORY_LIST.join(', ')}).`,
      400,
    );
  }

  const category = normalizeVehicleCategory(vehicleCategory);
  if (!category || !VEHICLE_CATEGORY_LIST.includes(category)) {
    throw new AppError(
      `Invalid vehicle category '${vehicleCategory}'. Allowed categories: ${VEHICLE_CATEGORY_LIST.join(', ')}`,
      400,
    );
  }

  // Check vehicle category eligibility for requested service type
  const catFareConfig = FARE_CONFIG[category];
  if (catFareConfig?.eligibleServices && !catFareConfig.eligibleServices.includes(normalizedServiceType)) {
    const allowed = Object.keys(FARE_CONFIG).filter(
      (c) => FARE_CONFIG[c]?.eligibleServices?.includes(normalizedServiceType),
    );
    throw new AppError(
      `Vehicle category '${category}' is not eligible for service '${normalizedServiceType}'. Eligible categories: ${allowed.join(', ')}`,
      400,
    );
  }

  // Validate Room Shifting details if serviceType is ROOM_SHIFTING
  let validatedShiftingDetails = null;
  if (normalizedServiceType === SERVICE_TYPES.ROOM_SHIFTING) {
    if (category !== VEHICLE_CATEGORIES.MINI_TRUCK) {
      throw new AppError(
        `Room shifting requests must be booked with ${VEHICLE_CATEGORIES.MINI_TRUCK}.`,
        400,
      );
    }
    const pickupContact = shiftingDetails?.pickupContact || {};
    const deliveryContact = shiftingDetails?.deliveryContact || {};
    if (!pickupContact.name || typeof pickupContact.name !== 'string' || !pickupContact.name.trim()) {
      throw new AppError('Pickup contact person name is required for room shifting.', 400);
    }
    if (!pickupContact.phone || !INDIAN_PHONE_REGEX.test(String(pickupContact.phone).trim())) {
      throw new AppError('Valid 10-digit Indian mobile number required for pickup contact.', 400);
    }
    if (!deliveryContact.name || typeof deliveryContact.name !== 'string' || !deliveryContact.name.trim()) {
      throw new AppError('Delivery contact person name is required for room shifting.', 400);
    }
    if (!deliveryContact.phone || !INDIAN_PHONE_REGEX.test(String(deliveryContact.phone).trim())) {
      throw new AppError('Valid 10-digit Indian mobile number required for delivery contact.', 400);
    }

    validatedShiftingDetails = {
      shiftingType: shiftingDetails.shiftingType || SHIFTING_TYPES.ONE_BHK,
      itemsChecklist: Array.isArray(shiftingDetails.itemsChecklist) ? shiftingDetails.itemsChecklist : [],
      pickupFloor: Number(shiftingDetails.pickupFloor) || 0,
      pickupHasLift: Boolean(shiftingDetails.pickupHasLift),
      deliveryFloor: Number(shiftingDetails.deliveryFloor) || 0,
      deliveryHasLift: Boolean(shiftingDetails.deliveryHasLift),
      pickupContact: {
        name: pickupContact.name.trim(),
        phone: String(pickupContact.phone).trim(),
      },
      deliveryContact: {
        name: deliveryContact.name.trim(),
        phone: String(deliveryContact.phone).trim(),
      },
      customerInstructions: shiftingDetails.customerInstructions
        ? String(shiftingDetails.customerInstructions).trim()
        : '',
    };
  }

  // Validate Parcel details if serviceType is PARCEL
  let validatedParcelDetails = null;
  if (normalizedServiceType === SERVICE_TYPES.PARCEL) {
    const sender = parcelDetails?.sender || {};
    const receiver = parcelDetails?.receiver || {};
    if (!sender.name || typeof sender.name !== 'string' || !sender.name.trim()) {
      throw new AppError('Sender name is required for parcel delivery.', 400);
    }
    if (!sender.phone || !INDIAN_PHONE_REGEX.test(String(sender.phone).trim())) {
      throw new AppError('Valid 10-digit Indian mobile number required for sender.', 400);
    }
    if (!receiver.name || typeof receiver.name !== 'string' || !receiver.name.trim()) {
      throw new AppError('Receiver name is required for parcel delivery.', 400);
    }
    if (!receiver.phone || !INDIAN_PHONE_REGEX.test(String(receiver.phone).trim())) {
      throw new AppError('Valid 10-digit Indian mobile number required for receiver.', 400);
    }

    validatedParcelDetails = {
      sender: {
        name: sender.name.trim(),
        phone: String(sender.phone).trim(),
      },
      receiver: {
        name: receiver.name.trim(),
        phone: String(receiver.phone).trim(),
      },
      parcelCategory: parcelDetails.parcelCategory || PARCEL_CATEGORIES.OTHER,
      weightKg: parcelDetails.weightKg ? Number(parcelDetails.weightKg) : null,
      packageSize: parcelDetails.packageSize || PACKAGE_SIZES.SMALL,
      dimensions: parcelDetails.dimensions
        ? String(parcelDetails.dimensions).trim()
        : '',
      deliveryInstructions: parcelDetails.deliveryInstructions
        ? String(parcelDetails.deliveryInstructions).trim()
        : '',
    };
  }

  // Check for conflicting service area classifications
  if (
    serviceAreaType !== undefined &&
    serviceAreaType !== null &&
    serviceMode !== undefined &&
    serviceMode !== null
  ) {
    const satNorm = String(serviceAreaType).trim().toUpperCase();
    const smNorm = String(serviceMode).trim().toUpperCase();
    if (satNorm !== smNorm) {
      throw new AppError(
        `Conflicting service area classifications: 'serviceAreaType' ('${serviceAreaType}') does not match 'serviceMode' ('${serviceMode}').`,
        400,
      );
    }
  }

  // Validate service area classification (defaults to CITY for backward compatibility)
  const rawMode = serviceAreaType !== undefined ? serviceAreaType : serviceMode;
  const mode = rawMode ? String(rawMode).trim().toUpperCase() : SERVICE_MODE.CITY;
  if (!SERVICE_MODE_LIST.includes(mode)) {
    const fieldName = serviceAreaType !== undefined ? 'service area type' : 'service mode';
    throw new AppError(
      `Invalid ${fieldName} '${rawMode}'. Allowed modes: ${SERVICE_MODE_LIST.join(', ')}`,
      400,
    );
  }

  // Calculate fare and validate pickup / destination (including location references)
  const estimates = await getFareEstimates({
    pickup,
    destination,
    distanceKm,
    vehicleCategory: category,
    serviceType: normalizedServiceType,
    serviceAreaType: mode,
    serviceMode: mode,
  });

  // Enforce truck parcel maximum route distance limit (50 km)
  if (
    normalizedServiceType === SERVICE_TYPES.PARCEL &&
    category === VEHICLE_CATEGORIES.MINI_TRUCK &&
    estimates.estimatedDistance > PARCEL_LIMITS.TRUCK_MAX_DISTANCE_KM
  ) {
    throw new AppError(
      `Truck parcel delivery is limited to a maximum route distance of ${PARCEL_LIMITS.TRUCK_MAX_DISTANCE_KM} km. Calculated route distance is ${estimates.estimatedDistance} km.`,
      400,
    );
  }

  const selectedCategory = estimates.selected;

  // Validate booking type (defaults to IMMEDIATE)
  let normalizedBookingType = BOOKING_TYPE.IMMEDIATE;
  if (bookingType !== undefined && bookingType !== null) {
    const btNorm = String(bookingType).trim().toUpperCase();
    if (!BOOKING_TYPE_LIST.includes(btNorm)) {
      throw new AppError(
        `Invalid booking type '${bookingType}'. Allowed types: ${BOOKING_TYPE_LIST.join(', ')}`,
        400,
      );
    }
    normalizedBookingType = btNorm;
  }

  // Validate scheduled pickup time
  let normalizedScheduledTime = null;
  if (normalizedBookingType === BOOKING_TYPE.SCHEDULED) {
    if (!scheduledPickupTime) {
      throw new AppError('Scheduled pickup time is required for scheduled rides.', 400);
    }
    const parsedDate = new Date(scheduledPickupTime);
    if (isNaN(parsedDate.getTime())) {
      throw new AppError('Invalid scheduled pickup time format. Please provide a valid date/time.', 400);
    }
    if (parsedDate.getTime() <= Date.now()) {
      throw new AppError('Scheduled pickup time must be in the future.', 400);
    }
    normalizedScheduledTime = parsedDate;
  }

  const initialStatus =
    normalizedBookingType === BOOKING_TYPE.SCHEDULED
      ? RIDE_STATUS.SCHEDULED
      : RIDE_STATUS.REQUESTED;

  // Phase 8.41 Boundary: Validate test ride isolation constraints
  let validatedTargetDriver = null;
  if (isTestRide) {
    if (!targetDriver || !mongoose.Types.ObjectId.isValid(targetDriver)) {
      throw new AppError('Valid target driver ID is required for test-mode rides.', 400);
    }
    const targetUser = await User.findById(targetDriver);
    if (!targetUser || !targetUser.isActive || targetUser.role !== 'driver') {
      throw new AppError('Target driver not found, inactive, or not a driver.', 400);
    }
    const targetProfile = await DriverProfile.findOne({ user: targetDriver });
    if (!targetProfile) {
      throw new AppError('Target driver profile not found.', 400);
    }
    if (targetProfile.vehicleCategory !== category) {
      throw new AppError(
        `Target driver vehicle category (${targetProfile.vehicleCategory}) does not match requested ride vehicle category (${category}).`,
        400,
      );
    }
    validatedTargetDriver = targetUser._id;
  }

  // Persist the ride request
  const ride = await RideRequest.create({
    passenger: passengerId,
    serviceType: normalizedServiceType,
    pickup: estimates.pickup,
    destination: estimates.destination,
    vehicleCategory: category,
    serviceMode: mode,
    serviceAreaType: mode,
    bookingType: normalizedBookingType,
    scheduledPickupTime: normalizedScheduledTime,
    estimatedDistance: selectedCategory.estimatedDistance,
    isPrototypeDistance: estimates.isPrototypeDistance,
    estimatedDuration: selectedCategory.estimatedDuration,
    estimatedFare: selectedCategory.estimatedFare,
    status: initialStatus,
    isTestRide: Boolean(isTestRide),
    targetDriver: validatedTargetDriver,
    shiftingDetails: validatedShiftingDetails,
    parcelDetails: validatedParcelDetails,
  });

  return ride.toSafeObject({ user: passenger });
}

/**
 * Creates an explicitly isolated test ride targeted to a specific driver.
 * Strictly intended for automated tests and controlled staging verification.
 *
 * @param {object} params
 * @returns {Promise<object>} Created ride request safe object
 */
export async function createTestRideRequest({
  passengerId,
  pickup,
  destination,
  vehicleCategory,
  distanceKm,
  targetDriverId,
  serviceMode,
  serviceAreaType,
  bookingType,
  scheduledPickupTime,
}) {
  if (!targetDriverId) {
    throw new AppError('Target driver ID is required to create a targeted test ride.', 400);
  }
  return createRideRequest({
    passengerId,
    pickup,
    destination,
    vehicleCategory,
    distanceKm,
    serviceMode,
    serviceAreaType,
    bookingType,
    scheduledPickupTime,
    isTestRide: true,
    targetDriver: targetDriverId,
  });
}

/**
 * Transitions a ride request from REQUESTED to MATCHING.
 *
 * @param {string} rideId
 * @param {string} [passengerId]
 * @returns {Promise<object>}
 */
export async function transitionRideToMatching(rideId, passengerId) {
  if (!mongoose.Types.ObjectId.isValid(rideId)) {
    throw new AppError('Invalid ride request ID.', 400);
  }

  const ride = await RideRequest.findById(rideId);
  if (!ride) {
    throw new AppError('Ride request not found.', 404);
  }

  if (passengerId && ride.passenger.toString() !== passengerId.toString()) {
    throw new AppError('You do not have permission to modify this ride request.', 403);
  }

  if (
    ride.status !== RIDE_STATUS.REQUESTED &&
    ride.status !== RIDE_STATUS.MATCHING &&
    ride.status !== RIDE_STATUS.SCHEDULED
  ) {
    throw new AppError(`Cannot enter matching from status ${ride.status}.`, 400);
  }

  ride.status = RIDE_STATUS.MATCHING;
  ride.matchingAttempts = (ride.matchingAttempts || 0) + 1;
  await ride.save();

  try {
    const { emitRideStatus } = await import('../socket/index.js');
    emitRideStatus(ride._id.toString(), {
      rideId: ride._id.toString(),
      status: RIDE_STATUS.MATCHING,
      bookingType: ride.bookingType,
      scheduledPickupTime: ride.scheduledPickupTime,
      updatedAt: ride.updatedAt,
    });
  } catch {
    // Non-fatal
  }

  // Phase 7F.13: Dispatch real-time offers to eligible drivers
  try {
    const { dispatchOffersForRide } = await import('./matchingService.js');
    await dispatchOffersForRide(ride);
  } catch (offerErr) {
    console.warn('Real-time offer dispatch warning:', offerErr.message);
  }

  return ride.toSafeObject({ user: { _id: passengerId, role: 'passenger' } });
}

/**
 * Retrieves all ride requests belonging to the authenticated passenger.
 *
 * @param {string} passengerId
 * @param {object} [filter]
 * @returns {Promise<Array<object>>}
 */
export async function getPassengerRides(passengerId, filter = {}) {
  if (!passengerId) {
    throw new AppError('Authentication required to view ride requests.', 401);
  }

  const query = { passenger: passengerId };
  if (filter.status && filter.status !== 'ALL') {
    query.status = filter.status.toUpperCase();
  }
  if (filter.serviceType && filter.serviceType !== 'ALL') {
    query.serviceType = filter.serviceType.toUpperCase();
  }

  const rides = await RideRequest.find(query)
    .populate('matchedDriver', 'name phone email role')
    .sort({ createdAt: -1 });

  const safeRides = [];
  for (const r of rides) {
    const safeObj = r.toSafeObject({ user: { _id: passengerId, role: 'passenger' } });
    if (r.status === RIDE_STATUS.ACCEPTED && r.matchedDriver) {
      const driverId = r.matchedDriver._id || r.matchedDriver;
      const profile = await DriverProfile.findOne({ user: driverId });
      safeObj.assignedDriver = {
        id: driverId,
        name: r.matchedDriver.name || 'MOVEX Partner',
        phone: r.matchedDriver.phone || '',
        rating: profile?.rating || 5.0,
        vehicleCategory: r.vehicleCategory,
        vehicleNumber: r.assignedVehicle || profile?.vehicleNumber,
      };
    }
    safeRides.push(safeObj);
  }

  return safeRides;
}

/**
 * Retrieves a single ride request by ID, verifying access permissions.
 * Passengers can only view their own rides.
 * Matched or eligible drivers can view the ride details.
 *
 * @param {string} rideId
 * @param {string} requesterId
 * @param {string} [requesterRole='passenger']
 * @returns {Promise<object>}
 */
export async function getRideById(rideId, requesterId, requesterRole = 'passenger') {
  if (!mongoose.Types.ObjectId.isValid(rideId)) {
    throw new AppError('Invalid ride request ID.', 400);
  }

  const ride = await RideRequest.findById(rideId).populate(
    'matchedDriver',
    'name phone email role',
  );
  if (!ride) {
    throw new AppError('Ride request not found.', 404);
  }

  // Access control
  const isPassengerOwner = ride.passenger.toString() === requesterId.toString();
  const isMatchedDriver =
    ride.matchedDriver &&
    (ride.matchedDriver._id || ride.matchedDriver).toString() === requesterId.toString();
  const isEligibleMatchingDriver =
    requesterRole === 'driver' &&
    ride.status === RIDE_STATUS.MATCHING &&
    !ride.rejectedDrivers?.some((r) => r.driver.toString() === requesterId.toString());

  if (!isPassengerOwner && !isMatchedDriver && !isEligibleMatchingDriver) {
    throw new AppError('You do not have permission to view this ride request.', 403);
  }

  const safeObj = ride.toSafeObject({ user: { _id: requesterId, role: requesterRole } });

  // If ride is ACCEPTED and matchedDriver exists, enrich with driver profile details
  if (ride.status === RIDE_STATUS.ACCEPTED && ride.matchedDriver) {
    const driverId = ride.matchedDriver._id || ride.matchedDriver;
    const profile = await DriverProfile.findOne({ user: driverId });
    safeObj.assignedDriver = {
      id: driverId,
      name: ride.matchedDriver.name || 'MOVEX Partner',
      phone: ride.matchedDriver.phone || '',
      rating: profile?.rating || 5.0,
      vehicleCategory: ride.vehicleCategory,
      vehicleNumber: ride.assignedVehicle || profile?.vehicleNumber,
    };
  }

  return safeObj;
}

/**
 * Cancels a ride request if allowed by lifecycle rules.
 * Allowed transitions:
 *   REQUESTED -> CANCELLED
 *   MATCHING  -> CANCELLED
 *
 * Disallowed transitions:
 *   IN_PROGRESS -> Error
 *   COMPLETED   -> Error
 *   CANCELLED   -> Error (already cancelled)
 *
 * @param {string} rideId
 * @param {string} userId
 * @param {string} [reason]
 * @param {object} [options={}]
 * @param {'passenger'|'driver'} [options.by]
 * @returns {Promise<object>}
 */
export async function cancelRideRequest(rideId, userId, reason, options = {}) {
  if (!mongoose.Types.ObjectId.isValid(rideId)) {
    throw new AppError('Invalid ride request ID.', 400);
  }

  const ride = await RideRequest.findById(rideId);
  if (!ride) {
    throw new AppError('Ride request not found.', 404);
  }

  const isPassenger = ride.passenger && ride.passenger.toString() === userId.toString();
  const isDriver = ride.matchedDriver && ride.matchedDriver.toString() === userId.toString();
  const callerRole = options.by || (isPassenger ? 'passenger' : (isDriver ? 'driver' : null));

  // Access control: caller must be owning passenger or assigned driver
  if (!isPassenger && !isDriver) {
    throw new AppError('You do not have permission to cancel this ride request.', 403);
  }

  // Double-cancel check
  if (ride.status === RIDE_STATUS.CANCELLED) {
    throw new AppError('This ride request is already cancelled.', 400);
  }

  // Active in-progress or completed cannot be cancelled
  if (ride.status === RIDE_STATUS.IN_PROGRESS || ride.status === RIDE_STATUS.COMPLETED) {
    throw new AppError(
      `Rides that are ${ride.status.toLowerCase().replace('_', ' ')} cannot be cancelled.`,
      400,
    );
  }

  // Passenger cancellation rules: allowed in REQUESTED, MATCHING, SCHEDULED
  if (callerRole === 'passenger') {
    if (!isPassenger) {
      throw new AppError('You do not have permission to cancel this ride request.', 403);
    }
    if (!ride.canBeCancelled()) {
      throw new AppError(
        `Ride cannot be cancelled at this stage (current status: ${ride.status}).`,
        400,
      );
    }
  }

  // Driver cancellation rules: allowed for assigned driver in ACCEPTED or ARRIVING
  if (callerRole === 'driver') {
    if (!isDriver) {
      throw new AppError('Only the assigned driver has permission to cancel this trip.', 403);
    }
    if (![RIDE_STATUS.ACCEPTED, RIDE_STATUS.ARRIVING].includes(ride.status)) {
      throw new AppError(
        `Driver cannot cancel a ride that is in ${ride.status} status.`,
        400,
      );
    }
  }

  const cleanReason = reason && typeof reason === 'string' ? reason.trim().slice(0, 250) : null;
  const now = new Date();
  const effectiveRole = callerRole === 'driver' ? 'driver' : 'passenger';

  const statusFilter = effectiveRole === 'passenger'
    ? [RIDE_STATUS.REQUESTED, RIDE_STATUS.MATCHING, RIDE_STATUS.SCHEDULED]
    : [RIDE_STATUS.ACCEPTED, RIDE_STATUS.ARRIVING];

  // Concurrency-safe atomic transition
  const updatedRide = await RideRequest.findOneAndUpdate(
    {
      _id: rideId,
      status: { $in: statusFilter },
    },
    {
      $set: {
        status: RIDE_STATUS.CANCELLED,
        cancelledAt: now,
        cancellationReason: cleanReason,
        cancelledBy: effectiveRole,
      },
      $push: {
        matchingHistory: {
          driver: ride.matchedDriver || null,
          action: effectiveRole === 'passenger' ? 'CANCELLED_BY_PASSENGER' : 'CANCELLED_BY_DRIVER',
          timestamp: now,
          details: cleanReason || `Cancelled by ${effectiveRole}`,
        },
      },
    },
    { returnDocument: 'after' },
  );

  if (!updatedRide) {
    const current = await RideRequest.findById(rideId);
    if (current && current.status === RIDE_STATUS.CANCELLED) {
      throw new AppError('This ride request is already cancelled.', 400);
    }
    throw new AppError(
      `Ride cannot be cancelled at this stage (current status: ${current ? current.status : 'unknown'}).`,
      400,
    );
  }

  // Restore driver availability if driver was assigned
  if (updatedRide.matchedDriver) {
    try {
      await DriverProfile.findOneAndUpdate(
        { user: updatedRide.matchedDriver },
        { isAvailable: true },
      );
    } catch (driverErr) {
      console.warn('Could not restore driver availability on ride cancellation:', driverErr.message);
    }
  }

  // Broadcast canonical real-time status event
  try {
    const { emitRideStatus } = await import('../socket/index.js');
    emitRideStatus(updatedRide._id.toString(), {
      rideId: updatedRide._id.toString(),
      status: RIDE_STATUS.CANCELLED,
      cancelledBy: effectiveRole,
      cancellationReason: cleanReason,
      cancelledAt: now,
      updatedAt: updatedRide.updatedAt,
    });
  } catch (socketErr) {
    console.warn('Socket emit error on ride cancellation:', socketErr.message);
  }

  // Phase 7F.13: Revoke any outstanding offers across drivers
  try {
    const { emitDriverOfferRevoked } = await import('../socket/index.js');
    emitDriverOfferRevoked(null, {
      rideId: updatedRide._id.toString(),
      reason: 'RIDE_CANCELLED',
      cancelledBy: effectiveRole,
    });
  } catch (revokeErr) {
    console.warn('Socket revoke emit error on ride cancellation:', revokeErr.message);
  }

  return updatedRide.toSafeObject({ user: { _id: userId, role: effectiveRole } });
}

/**
 * Driver-specific cancellation of an assigned ride.
 *
 * @param {string} rideId
 * @param {string} driverUserId
 * @param {string} reason
 * @returns {Promise<object>}
 */
export async function driverCancelRideRequest(rideId, driverUserId, reason) {
  return cancelRideRequest(rideId, driverUserId, reason, { by: 'driver' });
}

/**
 * Accepts a MATCHING ride request on behalf of an authenticated driver.
 *
 * Rules:
 *  - Driver must be authenticated with role 'driver'
 *  - Driver profile must exist, have isAvailable: true, and valid location
 *  - Ride must exist and be in MATCHING status
 *  - Ride vehicleCategory must match driver's vehicleCategory
 *  - Driver must not be in ride.rejectedDrivers
 *  - Ride must not be already accepted by another driver
 *
 * Atomically updates:
 *  - Ride status: MATCHING -> ACCEPTED
 *  - Ride matchedDriver: driverUserId
 *  - Ride assignedVehicle: profile.vehicleNumber
 *  - Driver isAvailable: false
 *
 * @param {string} rideId
 * @param {string} driverUserId
 * @returns {Promise<object>}
 */
export async function acceptRideRequest(rideId, driverUserId) {
  if (!mongoose.Types.ObjectId.isValid(rideId)) {
    throw new AppError('Invalid ride request ID.', 400);
  }
  if (!mongoose.Types.ObjectId.isValid(driverUserId)) {
    throw new AppError('Invalid driver ID.', 400);
  }

  // 1. Verify driver account
  const driverUser = await User.findById(driverUserId);
  if (!driverUser || !driverUser.isActive || driverUser.role !== 'driver') {
    throw new AppError('Only active drivers may accept ride requests.', 403);
  }

  // 2. Verify driver profile
  const profile = await DriverProfile.findOne({ user: driverUserId });
  if (!profile) {
    throw new AppError('Driver profile not found.', 404);
  }
  if (!profile.isAvailable) {
    throw new AppError('You must be online and available to accept ride requests.', 400);
  }

  // 3. Verify ride exists first for informative validation errors
  const existingRide = await RideRequest.findById(rideId);
  if (!existingRide) {
    throw new AppError('Ride request not found.', 404);
  }

  // Return HTTP 409 Conflict consistently if ride is already accepted or assigned
  if (
    existingRide.status === RIDE_STATUS.ACCEPTED ||
    existingRide.matchedDriver ||
    [RIDE_STATUS.ARRIVING, RIDE_STATUS.IN_PROGRESS, RIDE_STATUS.COMPLETED].includes(existingRide.status)
  ) {
    throw new AppError(
      'This ride request has already been accepted by another driver or is no longer available.',
      409,
    );
  }

  if (existingRide.status !== RIDE_STATUS.MATCHING) {
    throw new AppError(
      `Ride request cannot be accepted. Current status is ${existingRide.status}.`,
      400,
    );
  }

  if (existingRide.vehicleCategory !== profile.vehicleCategory) {
    throw new AppError(
      `Vehicle category mismatch. Ride requires ${existingRide.vehicleCategory}, but your vehicle is ${profile.vehicleCategory}.`,
      400,
    );
  }

  if (
    existingRide.serviceType === SERVICE_TYPES.ROOM_SHIFTING &&
    profile.vehicleCategory !== VEHICLE_CATEGORIES.MINI_TRUCK
  ) {
    throw new AppError(
      `Room shifting requests can only be accepted by ${VEHICLE_CATEGORIES.MINI_TRUCK} drivers.`,
      400,
    );
  }

  if (
    existingRide.serviceType === SERVICE_TYPES.PARCEL &&
    profile.canDeliverParcels === false
  ) {
    throw new AppError(
      'Your driver profile is not currently configured for parcel deliveries.',
      400,
    );
  }

  const isRejectedByThisDriver = existingRide.rejectedDrivers?.some(
    (r) => r.driver.toString() === driverUserId.toString(),
  );
  if (isRejectedByThisDriver) {
    throw new AppError('You previously rejected this ride request and cannot accept it.', 400);
  }

  // Phase 8.41 Boundary 4: Target driver enforcement on test rides
  if (existingRide.isTestRide) {
    if (!existingRide.targetDriver) {
      throw new AppError('Malformed test ride request: missing target driver.', 400);
    }
    if (existingRide.targetDriver.toString() !== driverUserId.toString()) {
      throw new AppError('This ride request is restricted to an explicitly designated test driver.', 403);
    }
  }

  // 4. Atomic conditional update to prevent double-assignment race conditions
  const updateFilter = {
    _id: rideId,
    status: RIDE_STATUS.MATCHING,
    matchedDriver: null,
    vehicleCategory: profile.vehicleCategory,
    'rejectedDrivers.driver': { $ne: new mongoose.Types.ObjectId(driverUserId) },
  };

  // Phase 8.41 Boundary 4: Atomic concurrency lock ensuring target driver match
  if (existingRide.isTestRide) {
    updateFilter.isTestRide = true;
    updateFilter.targetDriver = new mongoose.Types.ObjectId(driverUserId);
  }

  const updatedRide = await RideRequest.findOneAndUpdate(
    updateFilter,
    {
      $set: {
        status: RIDE_STATUS.ACCEPTED,
        matchedDriver: driverUserId,
        assignedVehicle: profile.vehicleNumber,
      },
    },
    { returnDocument: 'after' },
  ).populate('matchedDriver', 'name phone email role');

  if (!updatedRide) {
    throw new AppError(
      'This ride request has already been accepted by another driver or is no longer available.',
      409,
    );
  }

  // 5. Update driver availability to false upon ride assignment
  profile.isAvailable = false;
  await profile.save();

  const safeObj = updatedRide.toSafeObject({ user: driverUser });
  safeObj.assignedDriver = {
    id: driverUser._id,
    name: driverUser.name,
    phone: driverUser.phone,
    rating: profile.rating,
    vehicleCategory: profile.vehicleCategory,
    vehicleNumber: profile.vehicleNumber,
  };

  // Broadcast real-time status update to ride room
  try {
    const { emitRideStatus } = await import('../socket/index.js');
    emitRideStatus(updatedRide._id.toString(), {
      rideId: updatedRide._id,
      status: RIDE_STATUS.ACCEPTED,
      driver: safeObj.assignedDriver,
      updatedAt: updatedRide.updatedAt,
    });
  } catch (socketErr) {
    console.warn('Socket emit error on ride accept:', socketErr.message);
  }

  // Phase 7F.13: Revoke active offers for all other candidate drivers
  try {
    const { emitDriverOfferRevoked } = await import('../socket/index.js');
    emitDriverOfferRevoked(null, {
      rideId: updatedRide._id.toString(),
      reason: 'ACCEPTED_BY_ANOTHER_DRIVER',
      acceptedBy: driverUserId.toString(),
    });
  } catch (revokeErr) {
    console.warn('Socket revoke emit error on ride accept:', revokeErr.message);
  }

  return safeObj;
}


/**
 * Rejects an eligible MATCHING ride request on behalf of an authenticated driver.
 *
 * Rules:
 *  - Driver must be authenticated with role 'driver'
 *  - Ride must exist and be in MATCHING status
 *  - Driver added to rejectedDrivers array idempotently
 *  - Ride status remains MATCHING
 *
 * @param {string} rideId
 * @param {string} driverUserId
 * @returns {Promise<object>}
 */
export async function rejectRideRequest(rideId, driverUserId) {
  if (!mongoose.Types.ObjectId.isValid(rideId)) {
    throw new AppError('Invalid ride request ID.', 400);
  }
  if (!mongoose.Types.ObjectId.isValid(driverUserId)) {
    throw new AppError('Invalid driver ID.', 400);
  }

  // Verify driver account
  const driverUser = await User.findById(driverUserId);
  if (!driverUser || !driverUser.isActive || driverUser.role !== 'driver') {
    throw new AppError('Only active drivers may reject ride requests.', 403);
  }

  const ride = await RideRequest.findById(rideId);
  if (!ride) {
    throw new AppError('Ride request not found.', 404);
  }

  if (ride.status !== RIDE_STATUS.MATCHING) {
    throw new AppError(`Cannot reject a ride that is in ${ride.status} status.`, 400);
  }

  // Record rejection idempotently
  const alreadyRejected = ride.rejectedDrivers?.some(
    (r) => r.driver.toString() === driverUserId.toString(),
  );

  if (!alreadyRejected) {
    ride.rejectedDrivers.push({
      driver: driverUserId,
      rejectedAt: new Date(),
    });
  }

  // Increment matching attempts tracking
  ride.matchingAttempts = (ride.matchingAttempts || 0) + 1;

  if (!Array.isArray(ride.matchingHistory)) {
    ride.matchingHistory = [];
  }
  ride.matchingHistory.push({
    driver: driverUserId,
    action: 'REJECTED',
    timestamp: new Date(),
    details: 'Driver rejected ride offer',
  });

  await ride.save();

  // Evaluate recovery state after rejection
  const { evaluateRecovery } = await import('./recoveryService.js');
  const recoveryEvaluation = await evaluateRecovery(ride);

  // Broadcast real-time status update with recovery state to ride room
  try {
    const { emitRideStatus } = await import('../socket/index.js');
    emitRideStatus(ride._id.toString(), {
      rideId: ride._id.toString(),
      status: ride.status,
      matchingAttempts: ride.matchingAttempts,
      recoveryDecision: recoveryEvaluation?.decision || null,
      recoveryState: recoveryEvaluation?.recoveryState || null,
      recoveryAlternatives: recoveryEvaluation?.alternatives || [],
      updatedAt: ride.updatedAt,
    });
  } catch (socketErr) {
    console.warn('Socket emit error on driver rejection:', socketErr.message);
  }

  // Phase 7F.13: Revoke offer specifically for the rejecting driver
  try {
    const { emitDriverOfferRevoked } = await import('../socket/index.js');
    emitDriverOfferRevoked(driverUserId.toString(), {
      rideId: ride._id.toString(),
      reason: 'REJECTED_BY_DRIVER',
    });
  } catch (revokeErr) {
    console.warn('Socket revoke emit error on driver rejection:', revokeErr.message);
  }

  // If recovery decided to retry matching, dispatch offers to remaining eligible candidates
  if (recoveryEvaluation?.decision?.action === 'RETRY_MATCHING') {
    try {
      const { dispatchOffersForRide } = await import('./matchingService.js');
      await dispatchOffersForRide(ride);
    } catch (offerErr) {
      console.warn('Real-time offer redispatch warning:', offerErr.message);
    }
  }

  return {
    success: true,
    message: 'Ride request rejected.',
    rideId: ride._id,
    status: ride.status,
    matchingAttempts: ride.matchingAttempts,
    recoveryDecision: recoveryEvaluation?.decision,
    recoveryState: recoveryEvaluation?.recoveryState,
  };
}

/**
 * Transitions the status of an assigned ride forward in its lifecycle.
 *
 * Allowed transitions:
 *   ACCEPTED    -> ARRIVING
 *   ARRIVING    -> IN_PROGRESS
 *   IN_PROGRESS -> COMPLETED
 *
 * Disallowed:
 *   Any backwards or skip transitions (400)
 *   Non-assigned driver attempts (403)
 *   Cancelled rides (400)
 *   Already completed rides (400)
 *
 * @param {string} rideId
 * @param {string} driverUserId
 * @param {string} newStatus
 * @returns {Promise<object>} Updated ride request safe object
 */
export async function transitionRideStatus(rideId, driverUserId, newStatus) {
  if (!mongoose.Types.ObjectId.isValid(rideId)) {
    throw new AppError('Invalid ride request ID.', 400);
  }
  if (!mongoose.Types.ObjectId.isValid(driverUserId)) {
    throw new AppError('Invalid driver ID.', 400);
  }

  const ride = await RideRequest.findById(rideId).populate('matchedDriver', 'name phone email role');
  if (!ride) {
    throw new AppError('Ride request not found.', 404);
  }

  // 1. Terminal state checks
  if (ride.status === RIDE_STATUS.CANCELLED) {
    throw new AppError('Cannot update status of a cancelled ride request.', 400);
  }
  if (ride.status === RIDE_STATUS.COMPLETED) {
    throw new AppError('Cannot update status of an already completed ride request.', 400);
  }

  // 2. Verify driver assignment
  const matchedDriverId = ride.matchedDriver?._id || ride.matchedDriver;
  if (!matchedDriverId || matchedDriverId.toString() !== driverUserId.toString()) {
    throw new AppError('You are not authorized to update status for this ride.', 403);
  }

  // 3. Forward progression rules
  const allowedNextStatuses = VALID_FORWARD_STATUS_TRANSITIONS[ride.status] || [];
  if (!allowedNextStatuses.includes(newStatus)) {
    throw new AppError(
      `Invalid ride status transition from ${ride.status} to ${newStatus}. Allowed next status: ${allowedNextStatuses.join(', ') || 'none'}.`,
      400,
    );
  }

  // Prevent premature trip start for scheduled rides before the pickup window
  if (ride.bookingType === BOOKING_TYPE.SCHEDULED) {
    if (!ride.scheduledPickupTime || isNaN(new Date(ride.scheduledPickupTime).getTime())) {
      throw new AppError(
        'Cannot advance scheduled ride: scheduled pickup time is missing or invalid.',
        400,
      );
    }
    const scheduledTime = new Date(ride.scheduledPickupTime).getTime();
    const MAX_EARLY_DISPATCH_WINDOW_MS = 30 * 60 * 1000;
    if (Date.now() < scheduledTime - MAX_EARLY_DISPATCH_WINDOW_MS) {
      const formattedTime = new Date(ride.scheduledPickupTime).toISOString();
      throw new AppError(
        `Cannot start or arrive for a scheduled trip prematurely. Scheduled pickup is at ${formattedTime}.`,
        400,
      );
    }
  }

  // 4. Update timestamps based on target status
  const now = new Date();
  if (newStatus === RIDE_STATUS.ARRIVING) {
    ride.driverArrivedAt = now;
  } else if (newStatus === RIDE_STATUS.IN_PROGRESS) {
    ride.tripStartedAt = now;
  } else if (newStatus === RIDE_STATUS.COMPLETED) {
    ride.completedAt = now;

    // Increment driver's completed trips in DriverProfile
    await DriverProfile.findOneAndUpdate(
      { user: driverUserId },
      { $inc: { totalTrips: 1 } },
    );
  }

  // 5. Append to matchingHistory
  if (!Array.isArray(ride.matchingHistory)) {
    ride.matchingHistory = [];
  }
  ride.matchingHistory.push({
    driver: driverUserId,
    action: newStatus,
    timestamp: now,
    details: `Driver advanced ride status to ${newStatus}`,
  });

  ride.status = newStatus;
  await ride.save();

  // 6. Broadcast real-time status to ride room
  try {
    const { emitRideStatus } = await import('../socket/index.js');
    emitRideStatus(ride._id.toString(), {
      rideId: ride._id.toString(),
      status: ride.status,
      updatedAt: ride.updatedAt,
      driverArrivedAt: ride.driverArrivedAt,
      tripStartedAt: ride.tripStartedAt,
      completedAt: ride.completedAt,
    });
  } catch (socketErr) {
    console.warn('Socket emit error on status transition:', socketErr.message);
  }

  return ride.toSafeObject({ user: { _id: driverUserId, role: 'driver' } });
}

/**
 * Updates driver live coordinates, persists them to DriverProfile & RideRequest,
 * and broadcasts to the designated ride room via Socket.IO.
 *
 * @param {string} driverUserId
 * @param {{ rideId?: string, latitude: number, longitude: number }} data
 * @returns {Promise<object>}
 */
export async function updateDriverLiveLocation(driverUserId, { rideId, latitude, longitude, accuracy, clientTimestamp }) {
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

  const profile = await DriverProfile.findOne({ user: driverUserId });
  if (!profile) {
    throw new AppError('Driver profile not found.', 404);
  }

  const now = new Date();
  const nowMs = now.getTime();

  let packetTime = nowMs;
  if (clientTimestamp) {
    const parsedClient = typeof clientTimestamp === 'number' ? clientTimestamp : new Date(clientTimestamp).getTime();
    if (!isNaN(parsedClient)) {
      // Reject packets claiming to be unreasonably far in future (>15s future clock skew)
      if (parsedClient > nowMs + 15000) {
        packetTime = nowMs;
      } else {
        packetTime = parsedClient;
      }
    }
  }

  // Monotonic ordering check: prevent older/stale coordinate packets from overwriting newer location
  if (profile.currentLocation && profile.currentLocation.updatedAt) {
    const existingTime = new Date(profile.currentLocation.updatedAt).getTime();
    if (packetTime < existingTime) {
      // Out-of-order coordinate packet: do not overwrite newer accepted location
      return {
        latitude: profile.currentLocation.latitude,
        longitude: profile.currentLocation.longitude,
        accuracy: profile.currentLocation.accuracy,
        updatedAt: profile.currentLocation.updatedAt,
        staleDropped: true,
        profile: profile.toSafeObject(),
        ride: null,
      };
    }
  }

  const effectiveTime = new Date(packetTime);
  profile.currentLocation = {
    latitude: lat,
    longitude: lon,
    accuracy: parsedAccuracy !== null ? parsedAccuracy : profile.currentLocation?.accuracy || null,
    updatedAt: effectiveTime,
  };
  profile.lastSeenAt = now;
  await profile.save();

  let rideObj = null;
  if (rideId && mongoose.Types.ObjectId.isValid(rideId)) {
    const ride = await RideRequest.findById(rideId);
    if (ride && ride.matchedDriver && ride.matchedDriver.toString() === driverUserId.toString()) {
      const existingRideTime = ride.lastDriverLocation?.updatedAt
        ? new Date(ride.lastDriverLocation.updatedAt).getTime()
        : 0;

      if (packetTime >= existingRideTime) {
        ride.lastDriverLocation = {
          latitude: lat,
          longitude: lon,
          accuracy: parsedAccuracy !== null ? parsedAccuracy : ride.lastDriverLocation?.accuracy || null,
          updatedAt: effectiveTime,
        };
        await ride.save();
        rideObj = ride;

        // Broadcast location to the authorized ride room
        try {
          const { emitDriverLocation } = await import('../socket/index.js');
          emitDriverLocation(rideId.toString(), {
            rideId,
            latitude: lat,
            longitude: lon,
            accuracy: parsedAccuracy,
            updatedAt: effectiveTime,
          });
        } catch (socketErr) {
          console.warn('Socket emit error on driver location:', socketErr.message);
        }
      } else {
        rideObj = ride;
      }
    }
  }

  return {
    latitude: lat,
    longitude: lon,
    accuracy: profile.currentLocation.accuracy,
    updatedAt: now,
    profile: profile.toSafeObject(),
    ride: rideObj ? rideObj.toSafeObject() : null,
  };
}


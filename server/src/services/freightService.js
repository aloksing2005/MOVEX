/**
 * MOVEX — Freight & Heavy Logistics Service
 *
 * Implements end-to-end business logic for Wave 4 Freight & Logistics services:
 *   1. Mini Truck (logistics_mini_truck) — 750 kg LCV (Tata Ace / Jeeto)
 *   2. Pickup Truck (logistics_pickup_truck) — 1.5-Tonne MCV (Bolero Maxi Truck)
 *   3. Goods Truck (logistics_goods_truck) — 3.5T to 9.0T M&HCV Full Truckload (FTL)
 *   4. Intercity Logistics (logistics_intercity) — 16T–32T Multi-Axle Corridor Freight
 *
 * Dedicated 19-state Lifecycle:
 *   DRAFT -> QUOTED -> CONFIRMED -> SEARCHING -> ASSIGNED -> VEHICLE_ARRIVING ->
 *   LOADING -> PICKED_UP -> IN_TRANSIT -> CHECKPOINT_REACHED -> ARRIVING_AT_DESTINATION ->
 *   UNLOADING -> DELIVERED
 *
 * Alternatives:
 *   CANCELLED, DELIVERY_FAILED, DISPUTED, RETURN_INITIATED, RETURN_IN_TRANSIT, RETURNED
 */

import mongoose from 'mongoose';
import FreightBooking, {
  FREIGHT_STATUS,
  FREIGHT_SERVICE_IDS,
  FREIGHT_SERVICE_ID_LIST,
  PROHIBITED_FREIGHT_ITEMS,
} from '../models/FreightBooking.js';
import User from '../models/User.js';
import DriverProfile from '../models/DriverProfile.js';
import { calculateServiceFare } from './serviceCatalogService.js';
import { calculateDriverScore, hasValidCoordinates } from './matchingService.js';
import { MATCHING_WEIGHTS, MATCHING_LIMITS } from '../config/matchingConstants.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditLog } from './auditService.js';

const PIN_LOCKOUT_MS = 5 * 60 * 1000; // 5-minute lockout on 3 failed attempts
const ALLOWED_PHOTO_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Normalizes input serviceId to standard internal enum.
 */
export function normalizeFreightServiceId(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase().replace(/[-\s]+/g, '_');
  if (upper === 'LOGISTICS_MINI_TRUCK' || upper === 'MINI_TRUCK') return FREIGHT_SERVICE_IDS.MINI_TRUCK;
  if (upper === 'LOGISTICS_PICKUP_TRUCK' || upper === 'PICKUP_TRUCK' || upper === 'PICKUP') {
    return FREIGHT_SERVICE_IDS.PICKUP_TRUCK;
  }
  if (upper === 'LOGISTICS_GOODS_TRUCK' || upper === 'GOODS_TRUCK' || upper === 'HEAVY_TRUCK') {
    return FREIGHT_SERVICE_IDS.GOODS_TRUCK;
  }
  if (upper === 'LOGISTICS_INTERCITY' || upper === 'INTERCITY_LOGISTICS' || upper === 'INTERCITY_FREIGHT') {
    return FREIGHT_SERVICE_IDS.INTERCITY_LOGISTICS;
  }
  return raw;
}

/**
 * Validates cargo weight, volume, prohibited goods, and statutory compliance (E-Way Bill, Weighbridge).
 */
export function validateFreightConstraints(serviceId, cargoDetails = {}, labor = {}, distanceKm = 0, options = {}) {
  if (!cargoDetails || typeof cargoDetails !== 'object') {
    throw new AppError('Cargo details are required for freight booking.', 400);
  }

  // 1. Prohibited goods disclaimer check
  if (cargoDetails.prohibitedGoodsDeclared !== true) {
    throw new AppError(
      'You must confirm that the freight consignment contains no hazardous, prohibited, or contraband goods.',
      400,
      'ERR_PROHIBITED_GOODS_DISCLAIMER_REQUIRED',
    );
  }

  // 2. Contraband keyword scanning
  const descUpper = String(cargoDetails.description || '').toUpperCase();
  for (const item of PROHIBITED_FREIGHT_ITEMS) {
    if (descUpper.includes(item)) {
      throw new AppError(
        `Freight booking cannot be accepted. Detected prohibited goods classification: ${item}.`,
        400,
        'ERR_PROHIBITED_FREIGHT_ITEMS',
      );
    }
  }

  const weight = Number(cargoDetails.weightKg);
  if (isNaN(weight) || weight <= 0) {
    throw new AppError('Valid cargo weight in kilograms is required.', 400);
  }

  // 3. Mandatory inventory manifest checklist
  if (!Array.isArray(cargoDetails.inventoryChecklist) || cargoDetails.inventoryChecklist.length === 0) {
    throw new AppError(
      'A detailed cargo inventory manifest checklist is mandatory for freight transportation.',
      400,
      'ERR_FREIGHT_INVENTORY_REQUIRED',
    );
  }

  // 4. Weight payload limits per service class
  switch (serviceId) {
    case FREIGHT_SERVICE_IDS.MINI_TRUCK: {
      if (weight > 750.0) {
        throw new AppError(
          `Mini Truck payload exceeds the maximum capacity of 750.0 kg (declared: ${weight} kg).`,
          400,
          'ERR_FREIGHT_PAYLOAD_EXCEEDED',
        );
      }
      break;
    }

    case FREIGHT_SERVICE_IDS.PICKUP_TRUCK: {
      if (weight > 1500.0) {
        throw new AppError(
          `Pickup Truck payload exceeds the 1.5-Tonne class capacity limit of 1500.0 kg (declared: ${weight} kg).`,
          400,
          'ERR_FREIGHT_PAYLOAD_EXCEEDED',
        );
      }
      break;
    }

    case FREIGHT_SERVICE_IDS.GOODS_TRUCK: {
      if (weight > 9000.0) {
        throw new AppError(
          `Goods Truck payload exceeds the maximum multi-axle freight limit of 9000.0 kg (declared: ${weight} kg).`,
          400,
          'ERR_FREIGHT_PAYLOAD_EXCEEDED',
        );
      }
      break;
    }

    case FREIGHT_SERVICE_IDS.INTERCITY_LOGISTICS: {
      if (weight > 16000.0) {
        throw new AppError(
          `Intercity Logistics payload exceeds the maximum heavy multi-axle carrier capacity of 16000.0 kg (declared: ${weight} kg).`,
          400,
          'ERR_FREIGHT_PAYLOAD_EXCEEDED',
        );
      }
      if (distanceKm < 50.0) {
        throw new AppError(
          `Intercity Logistics is restricted to regional highway corridors of at least 50.0 km (calculated: ${distanceKm} km).`,
          400,
          'ERR_INTERCITY_FREIGHT_MIN_DISTANCE',
        );
      }
      break;
    }

    default:
      throw new AppError(`Unsupported freight service identifier '${serviceId}'.`, 400);
  }

  // 5. Statutory E-Way Bill Requirement for cargo value > ₹50,000
  const declaredValue = Number(cargoDetails.declaredValueInr || 0);
  if (declaredValue > 50000) {
    const ewb = options.eWayBill || {};
    if (!ewb.eWayBillNumber || String(ewb.eWayBillNumber).trim().length < 12) {
      throw new AppError(
        'Statutory GST E-Way Bill (12-digit number) is mandatory for commercial consignments exceeding ₹50,000 in declared value.',
        400,
        'ERR_EWAY_BILL_MANDATORY_ABOVE_50K',
      );
    }
  }
}

/**
 * Calculates itemized tariff for a freight booking request.
 */
export function calculateFreightTariff(serviceId, distanceKm, cargoDetails = {}, labor = {}, options = {}) {
  const normServiceId = normalizeFreightServiceId(serviceId);
  const catalogKey =
    normServiceId === FREIGHT_SERVICE_IDS.MINI_TRUCK
      ? 'MINI_TRUCK'
      : normServiceId === FREIGHT_SERVICE_IDS.PICKUP_TRUCK
        ? 'PICKUP_TRUCK'
        : normServiceId === FREIGHT_SERVICE_IDS.GOODS_TRUCK
          ? 'GOODS_TRUCK'
          : 'INTERCITY_LOGISTICS';

  const helpersCount = Math.max(0, Number(labor.helpersCount || 0));
  const floorsWithoutLift = Math.max(0, Number(labor.floorsWithoutLift || 0));

  const catalogEstimate = calculateServiceFare(catalogKey, {
    distanceKm,
    helpersCount,
    floorsWithoutLift,
    weightKg: cargoDetails.weightKg,
  });

  const baseFare = catalogEstimate.baseFare;
  const distanceFare = catalogEstimate.distanceCharge;
  const helperLaborFee = catalogEstimate.extraCharges?.helperLaborFee || 0;
  const floorCarryingFee = catalogEstimate.extraCharges?.floorCarryingFee || 0;

  // Toll estimation for intercity highway corridors
  let tollEstimate = 0;
  if (normServiceId === FREIGHT_SERVICE_IDS.INTERCITY_LOGISTICS) {
    tollEstimate = Math.round(distanceKm * 2.5); // Approx ₹2.50/km commercial toll pass-through
  }

  // Multi-stop checkpoint surcharges (₹200 per intermediate stop)
  const checkpointCount = Array.isArray(options.checkpoints) ? options.checkpoints.length : 0;
  const checkpointFee = checkpointCount * 200;

  const subtotal = Math.round(baseFare + distanceFare + helperLaborFee + floorCarryingFee + tollEstimate + checkpointFee);

  // Provisional GST (5% GTA forward charge / RCM model or 18% courier)
  const gstRate = 0.05;
  const gstAmount = Math.round(subtotal * gstRate * 100) / 100;
  const totalCustomerPayable = Math.round(subtotal + gstAmount);

  return {
    baseFare,
    distanceKm,
    distanceFare,
    helperLaborFee,
    floorCarryingFee,
    tollEstimate,
    checkpointFee,
    detentionFee: 0,
    returnFee: 0,
    subtotal,
    gst: {
      rate: gstRate,
      ratePercentage: `${gstRate * 100}%`,
      amount: gstAmount,
      sac: 'SAC 9965 / SAC 9967',
      model: 'Provisional GTA Transport Accounting (CA confirmation required)',
    },
    platformFee: 0,
    platformFeeModel: 'DEC-001 (0% Aggregator Commission)',
    totalCustomerPayable,
    driverEarnings: totalCustomerPayable,
    currency: 'INR',
  };
}

/**
 * Creates and registers a new freight booking.
 */
export async function createFreightBooking(consignorId, data = {}) {
  if (!mongoose.Types.ObjectId.isValid(consignorId)) {
    throw new AppError('Invalid consignor user ID.', 400);
  }

  const consignorUser = await User.findById(consignorId);
  if (!consignorUser || !consignorUser.isActive) {
    throw new AppError('Authenticated consignor user not found or inactive.', 401);
  }

  const serviceId = normalizeFreightServiceId(data.serviceId);
  if (!FREIGHT_SERVICE_ID_LIST.includes(serviceId)) {
    throw new AppError(
      `Invalid freight service identifier '${data.serviceId}'. Allowed: ${FREIGHT_SERVICE_ID_LIST.join(', ')}`,
      400,
    );
  }

  const vehicleCategory =
    serviceId === FREIGHT_SERVICE_IDS.MINI_TRUCK
      ? 'MINI_TRUCK'
      : serviceId === FREIGHT_SERVICE_IDS.PICKUP_TRUCK
        ? 'PICKUP_TRUCK'
        : 'GOODS_TRUCK';

  const distanceKm = Math.max(1.0, Number(data.distanceKm || 10.0));

  // Validate constraints
  validateFreightConstraints(
    serviceId,
    data.cargoDetails,
    data.laborAndAccessibility,
    distanceKm,
    { eWayBill: data.eWayBill },
  );

  // Calculate tariff
  const pricing = calculateFreightTariff(
    serviceId,
    distanceKm,
    data.cargoDetails,
    data.laborAndAccessibility,
    { checkpoints: data.checkpoints },
  );

  // Generate unique LR Number (Lorry Receipt / Bilty)
  const lrNumber = `LR-IND-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`;

  // Generate secure 4-digit pickup and delivery PINs
  const pickupPin = String(Math.floor(1000 + Math.random() * 9000));
  const deliveryPin = String(Math.floor(1000 + Math.random() * 9000));

  const bookingDoc = await FreightBooking.create({
    consignor: consignorId,
    serviceId,
    vehicleCategory,
    status: FREIGHT_STATUS.CONFIRMED,
    pickup: {
      address: data.pickup.address.trim(),
      city: data.pickup.city || 'Indore',
      state: data.pickup.state || 'Madhya Pradesh',
      pincode: data.pickup.pincode || null,
      landmark: data.pickup.landmark || null,
      latitude: data.pickup.latitude ?? null,
      longitude: data.pickup.longitude ?? null,
      contactName: data.pickup.contactName || consignorUser.name,
      contactPhone: String(data.pickup.contactPhone || consignorUser.phone).trim(),
    },
    delivery: {
      address: data.delivery.address.trim(),
      city: data.delivery.city || 'Indore',
      state: data.delivery.state || 'Madhya Pradesh',
      pincode: data.delivery.pincode || null,
      landmark: data.delivery.landmark || null,
      latitude: data.delivery.latitude ?? null,
      longitude: data.delivery.longitude ?? null,
      contactName: data.delivery.contactName || 'Consignee Recipient',
      contactPhone: String(data.delivery.contactPhone).trim(),
    },
    checkpoints: Array.isArray(data.checkpoints) ? data.checkpoints : [],
    scheduledPickupTime: data.scheduledPickupTime || null,
    cargoDetails: {
      category: data.cargoDetails.category || 'COMMERCIAL_MERCHANDISE',
      description: data.cargoDetails.description.trim(),
      weightKg: Number(data.cargoDetails.weightKg),
      volumeCft: Number(data.cargoDetails.volumeCft || 0),
      dimensions: data.cargoDetails.dimensions || { lengthFt: 0, widthFt: 0, heightFt: 0 },
      packagingType: data.cargoDetails.packagingType || 'BOXES',
      declaredValueInr: Number(data.cargoDetails.declaredValueInr || 0),
      isFragile: Boolean(data.cargoDetails.isFragile),
      inventoryChecklist: data.cargoDetails.inventoryChecklist || [],
      prohibitedGoodsDeclared: true,
    },
    vehicleRequirements: {
      bodyType: data.vehicleRequirements?.bodyType || 'TARPAULIN_COVERED',
      tonnageClass: data.vehicleRequirements?.tonnageClass || (serviceId === FREIGHT_SERVICE_IDS.MINI_TRUCK ? '750KG' : '1.5T'),
      axleConfiguration: data.vehicleRequirements?.axleConfiguration || 'SINGLE_AXLE',
    },
    laborAndAccessibility: {
      helpersCount: Number(data.laborAndAccessibility?.helpersCount || 0),
      floorsWithoutLift: Number(data.laborAndAccessibility?.floorsWithoutLift || 0),
      loadingDockAvailable: Boolean(data.laborAndAccessibility?.loadingDockAvailable),
      freeLoadingMinutes: Number(data.laborAndAccessibility?.freeLoadingMinutes || 30),
    },
    consignmentNote: {
      lrNumber,
      issuedAt: new Date(),
      consignorGstin: data.consignmentNote?.consignorGstin || null,
      consigneeGstin: data.consignmentNote?.consigneeGstin || null,
      freightTerms: data.consignmentNote?.freightTerms || 'PAID',
      liabilityDeclaration: 'Carriage by Road Act 2007 Common Carrier Rules Apply',
    },
    eWayBill: {
      required: Number(data.cargoDetails.declaredValueInr || 0) > 50000,
      eWayBillNumber: data.eWayBill?.eWayBillNumber || null,
      generatedDate: data.eWayBill?.generatedDate || null,
      validUntil: data.eWayBill?.validUntil || null,
      verified: Boolean(data.eWayBill?.eWayBillNumber),
    },
    weighbridgeSlip: {
      required: Boolean(data.weighbridgeSlip?.required || serviceId === FREIGHT_SERVICE_IDS.GOODS_TRUCK),
      slipNumber: data.weighbridgeSlip?.slipNumber || null,
      weighbridgeName: data.weighbridgeSlip?.weighbridgeName || null,
      grossWeightKg: data.weighbridgeSlip?.grossWeightKg || null,
      tareWeightKg: data.weighbridgeSlip?.tareWeightKg || null,
      netWeightKg: data.weighbridgeSlip?.netWeightKg || null,
      weighedAt: data.weighbridgeSlip?.weighedAt || null,
      slipPhotoUrl: data.weighbridgeSlip?.slipPhotoUrl || null,
    },
    pins: {
      pickupPin,
      deliveryPin,
      pickupPinAttempts: 0,
      deliveryPinAttempts: 0,
      pinLockedUntil: null,
    },
    pricing,
    isTestBooking: Boolean(data.isTestBooking),
    targetDriver: data.targetDriver || null,
  });

  try {
    await recordAuditLog({
      action: 'FREIGHT_BOOKING_CREATED',
      actor: consignorId,
      actorRole: 'consignor',
      target: bookingDoc._id.toString(),
      targetType: 'FreightBooking',
      details: {
        serviceId,
        lrNumber,
        weightKg: data.cargoDetails?.weightKg,
        totalCustomerPayable: pricing.totalCustomerPayable,
      },
    });
  } catch (auditErr) {
    console.warn('Freight audit logging warning:', auditErr.message);
  }

  return bookingDoc.toSafeObject({ user: consignorUser, role: 'consignor' });
}

/**
 * Retrieves freight booking details with role-based masking.
 */
export async function getFreightBookingById(bookingId, requesterId, requesterRole = 'consignor') {
  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    throw new AppError('Invalid freight booking ID.', 400);
  }

  const booking = await FreightBooking.findById(bookingId).populate('matchedDriver', 'name phone email role');
  if (!booking) {
    throw new AppError('Freight booking order not found.', 404);
  }

  const isConsignorOwner = String(booking.consignor) === String(requesterId);
  const isMatchedDriver =
    booking.matchedDriver &&
    String(booking.matchedDriver._id || booking.matchedDriver) === String(requesterId);
  const isAdmin = requesterRole === 'admin';

  if (!isConsignorOwner && !isMatchedDriver && !isAdmin) {
    throw new AppError('You do not have permission to access this freight booking.', 403);
  }

  return booking.toSafeObject({ user: { _id: requesterId, role: requesterRole } });
}

/**
 * Ranks candidate freight drivers based on verified payload capacity, permits, and proximity.
 */
export async function rankDriversForFreight(bookingOrId, options = {}) {
  let booking = bookingOrId;
  if (typeof booking === 'string' || booking instanceof mongoose.Types.ObjectId) {
    booking = await FreightBooking.findById(booking);
  }

  if (!booking) {
    throw new AppError('Freight booking not found for dispatch matching.', 404);
  }

  const activeWeights = options.weights || MATCHING_WEIGHTS;
  const rejectedDriverIds = Array.isArray(booking.rejectedDrivers)
    ? booking.rejectedDrivers.map((r) => r.driver.toString())
    : [];

  const now = Date.now();
  const query = {
    isAvailable: true,
    'currentLocation.latitude': { $ne: null },
    'currentLocation.longitude': { $ne: null },
  };

  if (rejectedDriverIds.length > 0) {
    query.user = { $nin: rejectedDriverIds.map((id) => new mongoose.Types.ObjectId(id)) };
  }

  const candidateProfiles = await DriverProfile.find(query).populate({
    path: 'user',
    select: 'name email phone role isActive',
  });

  const ranked = [];
  const pickupHasCoords = hasValidCoordinates(booking.pickup);
  const cargoWeight = Number(booking.cargoDetails?.weightKg || 0);

  for (const profile of candidateProfiles) {
    if (!profile.user || !profile.user.isActive || profile.user.role !== 'driver') {
      continue;
    }

    if (profile.verificationStatus && profile.verificationStatus !== 'APPROVED') {
      continue;
    }

    if (typeof profile.hasValidDocuments === 'function' && !profile.hasValidDocuments(now)) {
      continue;
    }

    // Vehicle Category & Payload Capacity Gate:
    // Prevent assignments where declared cargo exceeds verified vehicle capacity
    if (profile.verifiedPayloadCapacityKg !== null && profile.verifiedPayloadCapacityKg < cargoWeight) {
      continue; // Exclude drivers whose vehicle cannot carry this load
    }

    // Intercity highway corridor requirements
    if (booking.serviceId === FREIGHT_SERVICE_IDS.INTERCITY_LOGISTICS) {
      if (!profile.nationalPermitVerified) {
        continue; // Exclude drivers without National Permit for intercity freight
      }
      if (!profile.vltdGpsVerified) {
        continue; // Exclude vehicles without AIS-140 VLTD GPS device
      }
    }

    const { score, distanceKm, breakdown } = calculateDriverScore(
      profile,
      booking.pickup,
      activeWeights,
    );

    if (pickupHasCoords && distanceKm !== null && distanceKm > MATCHING_LIMITS.MAX_MATCHING_RADIUS_KM * 2) {
      continue;
    }

    ranked.push({
      driverId: profile.user._id,
      driverName: profile.user.name,
      driverPhone: profile.user.phone,
      vehicleCategory: profile.vehicleCategory,
      vehicleNumber: profile.vehicleNumber,
      verifiedPayloadCapacityKg: profile.verifiedPayloadCapacityKg,
      nationalPermitVerified: profile.nationalPermitVerified,
      rating: profile.rating,
      totalTrips: profile.totalTrips,
      distanceKm,
      matchingScore: score,
      scoreBreakdown: breakdown,
    });
  }

  ranked.sort((a, b) => {
    if (b.matchingScore !== a.matchingScore) return b.matchingScore - a.matchingScore;
    if (a.distanceKm !== null && b.distanceKm !== null && a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    return String(a.driverId).localeCompare(String(b.driverId));
  });

  return ranked;
}

/**
 * Accepts a freight delivery booking on behalf of an authenticated driver.
 */
export async function acceptFreightBooking(bookingId, driverUserId) {
  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    throw new AppError('Invalid freight booking ID.', 400);
  }
  if (!mongoose.Types.ObjectId.isValid(driverUserId)) {
    throw new AppError('Invalid driver user ID.', 400);
  }

  const driverUser = await User.findById(driverUserId);
  if (!driverUser || !driverUser.isActive || driverUser.role !== 'driver') {
    throw new AppError('Only active drivers may accept freight bookings.', 403);
  }

  const profile = await DriverProfile.findOne({ user: driverUserId });
  if (!profile || !profile.isAvailable) {
    throw new AppError('Driver is not available to accept freight bookings.', 400);
  }

  const existing = await FreightBooking.findById(bookingId);
  if (!existing) {
    throw new AppError('Freight booking not found.', 404);
  }

  const cargoWeight = Number(existing.cargoDetails?.weightKg || 0);
  if (profile.verifiedPayloadCapacityKg !== null && profile.verifiedPayloadCapacityKg < cargoWeight) {
    throw new AppError(
      `Your verified vehicle capacity (${profile.verifiedPayloadCapacityKg} kg) is insufficient for this cargo (${cargoWeight} kg).`,
      400,
      'ERR_INSUFFICIENT_VEHICLE_CAPACITY',
    );
  }

  if (existing.serviceId === FREIGHT_SERVICE_IDS.INTERCITY_LOGISTICS) {
    if (!profile.nationalPermitVerified) {
      throw new AppError('National Permit (NP) is required to accept intercity corridor freight.', 403, 'ERR_NATIONAL_PERMIT_REQUIRED');
    }
  }

  // Atomic state transition to ASSIGNED
  const updated = await FreightBooking.findOneAndUpdate(
    {
      _id: bookingId,
      status: { $in: [FREIGHT_STATUS.DRAFT, FREIGHT_STATUS.QUOTED, FREIGHT_STATUS.CONFIRMED, FREIGHT_STATUS.SEARCHING] },
      matchedDriver: null,
    },
    {
      $set: {
        status: FREIGHT_STATUS.ASSIGNED,
        matchedDriver: driverUserId,
        assignedVehicle: profile.vehicleNumber,
      },
      $push: {
        matchingHistory: {
          action: 'ASSIGNED_TO_DRIVER',
          driver: driverUserId,
          timestamp: new Date(),
          details: `Accepted by ${driverUser.name}`,
        },
      },
    },
    { returnDocument: 'after' },
  );

  if (!updated) {
    throw new AppError('This freight booking is no longer available.', 409, 'ERR_FREIGHT_ALREADY_ASSIGNED');
  }

  profile.isAvailable = false;
  await profile.save();

  return updated.toSafeObject({ user: driverUser, role: 'driver' });
}

/**
 * Validates PIN verification with brute-force lockout defense.
 */
function verifyPinWithLockout(pinsObj, pinType, submittedPin) {
  const attemptsKey = `${pinType}PinAttempts`;
  const actualPin = pinsObj[`${pinType}Pin`];

  if (pinsObj.pinLockedUntil && new Date(pinsObj.pinLockedUntil).getTime() > Date.now()) {
    const remainingSec = Math.ceil((new Date(pinsObj.pinLockedUntil).getTime() - Date.now()) / 1000);
    throw new AppError(
      `PIN verification is temporarily locked due to multiple incorrect attempts. Try again in ${remainingSec} seconds.`,
      429,
      'ERR_PIN_TEMPORARY_LOCKOUT',
    );
  }

  if (String(submittedPin).trim() !== String(actualPin).trim()) {
    pinsObj[attemptsKey] = (pinsObj[attemptsKey] || 0) + 1;
    if (pinsObj[attemptsKey] >= 3) {
      pinsObj.pinLockedUntil = new Date(Date.now() + PIN_LOCKOUT_MS);
      throw new AppError(
        'Incorrect PIN entered 3 times. Verification locked for 5 minutes.',
        429,
        'ERR_PIN_TEMPORARY_LOCKOUT',
      );
    }
    throw new AppError(
      `Incorrect ${pinType} verification PIN. Attempt ${pinsObj[attemptsKey]} of 3.`,
      400,
      pinType === 'pickup' ? 'ERR_INVALID_PICKUP_PIN' : 'ERR_INVALID_DELIVERY_PIN',
    );
  }

  pinsObj[attemptsKey] = 0;
  pinsObj.pinLockedUntil = null;
  return true;
}

/**
 * Updates freight booking status across the dedicated 19-state lifecycle.
 */
export async function updateFreightStatus(bookingId, driverUserId, newStatus, payload = {}) {
  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    throw new AppError('Invalid freight booking ID.', 400);
  }

  const booking = await FreightBooking.findById(bookingId);
  if (!booking) {
    throw new AppError('Freight booking not found.', 404);
  }

  if (!booking.matchedDriver || String(booking.matchedDriver) !== String(driverUserId)) {
    throw new AppError('You are not the assigned driver for this freight booking.', 403);
  }

  const currentStatus = booking.status;

  switch (newStatus) {
    case FREIGHT_STATUS.VEHICLE_ARRIVING: {
      if (currentStatus !== FREIGHT_STATUS.ASSIGNED) {
        throw new AppError(`Cannot transition to VEHICLE_ARRIVING from ${currentStatus}.`, 400);
      }
      booking.status = FREIGHT_STATUS.VEHICLE_ARRIVING;
      break;
    }

    case FREIGHT_STATUS.LOADING: {
      if (currentStatus !== FREIGHT_STATUS.VEHICLE_ARRIVING && currentStatus !== FREIGHT_STATUS.ASSIGNED) {
        throw new AppError(`Cannot transition to LOADING from ${currentStatus}.`, 400);
      }
      // Photo of loading is recorded
      if (payload.photoOfLoading) {
        booking.proofs.photoOfLoading = String(payload.photoOfLoading).trim();
      }
      booking.status = FREIGHT_STATUS.LOADING;
      break;
    }

    case FREIGHT_STATUS.PICKED_UP: {
      if (currentStatus !== FREIGHT_STATUS.LOADING && currentStatus !== FREIGHT_STATUS.VEHICLE_ARRIVING) {
        throw new AppError(`Cannot transition to PICKED_UP from ${currentStatus}.`, 400);
      }
      if (!payload.pickupPin) {
        throw new AppError('Consignor pickup confirmation PIN is required for custody handover.', 400, 'ERR_PICKUP_PIN_REQUIRED');
      }

      verifyPinWithLockout(booking.pins, 'pickup', payload.pickupPin);

      // Attach weighbridge slip if supplied
      if (payload.weighbridgeSlip) {
        booking.weighbridgeSlip = {
          ...booking.weighbridgeSlip,
          ...payload.weighbridgeSlip,
          weighedAt: new Date(),
        };
      }

      booking.status = FREIGHT_STATUS.PICKED_UP;
      break;
    }

    case FREIGHT_STATUS.IN_TRANSIT: {
      if (currentStatus !== FREIGHT_STATUS.PICKED_UP && currentStatus !== FREIGHT_STATUS.CHECKPOINT_REACHED) {
        throw new AppError(`Cannot transition to IN_TRANSIT from ${currentStatus}.`, 400);
      }
      booking.status = FREIGHT_STATUS.IN_TRANSIT;
      break;
    }

    case FREIGHT_STATUS.CHECKPOINT_REACHED: {
      if (currentStatus !== FREIGHT_STATUS.IN_TRANSIT) {
        throw new AppError(`Cannot mark checkpoint from status ${currentStatus}.`, 400);
      }
      const seq = Number(payload.sequence || 1);
      const cp = booking.checkpoints.find((c) => c.sequence === seq);
      if (cp) {
        cp.status = 'REACHED';
        cp.reachedAt = new Date();
        cp.notes = payload.notes || 'Checkpoint reached on schedule';
      }
      booking.status = FREIGHT_STATUS.CHECKPOINT_REACHED;
      break;
    }

    case FREIGHT_STATUS.ARRIVING_AT_DESTINATION: {
      if (currentStatus !== FREIGHT_STATUS.IN_TRANSIT && currentStatus !== FREIGHT_STATUS.CHECKPOINT_REACHED) {
        throw new AppError(`Cannot transition to ARRIVING_AT_DESTINATION from ${currentStatus}.`, 400);
      }
      booking.status = FREIGHT_STATUS.ARRIVING_AT_DESTINATION;
      break;
    }

    case FREIGHT_STATUS.UNLOADING: {
      if (currentStatus !== FREIGHT_STATUS.ARRIVING_AT_DESTINATION && currentStatus !== FREIGHT_STATUS.IN_TRANSIT) {
        throw new AppError(`Cannot transition to UNLOADING from ${currentStatus}.`, 400);
      }
      booking.status = FREIGHT_STATUS.UNLOADING;
      break;
    }

    case FREIGHT_STATUS.DELIVERED: {
      if (currentStatus !== FREIGHT_STATUS.UNLOADING && currentStatus !== FREIGHT_STATUS.ARRIVING_AT_DESTINATION) {
        throw new AppError(`Cannot transition to DELIVERED from ${currentStatus}.`, 400);
      }

      if (!payload.deliveryPin) {
        throw new AppError('Consignee delivery PIN is required to complete delivery handover.', 400, 'ERR_DELIVERY_PIN_REQUIRED');
      }
      verifyPinWithLockout(booking.pins, 'delivery', payload.deliveryPin);

      // Validate photo Proof of Delivery (POD)
      if (!payload.photoOfDelivery || typeof payload.photoOfDelivery !== 'string') {
        throw new AppError('Photo proof of delivery (POD) is mandatory.', 400, 'ERR_POD_PHOTO_REQUIRED');
      }

      const mime = payload.photoMimeType || 'image/jpeg';
      if (!ALLOWED_PHOTO_MIMES.includes(mime)) {
        throw new AppError(`Invalid POD photo format. Allowed types: ${ALLOWED_PHOTO_MIMES.join(', ')}`, 400, 'ERR_INVALID_POD_MIME');
      }

      const bytes = Number(payload.photoFileSize || 1024);
      if (bytes > MAX_PHOTO_BYTES) {
        throw new AppError('POD photo exceeds the 5 MB maximum file size limit.', 400, 'ERR_POD_FILE_SIZE_EXCEEDED');
      }

      booking.proofs.photoOfDelivery = payload.photoOfDelivery.trim();
      booking.proofs.photoMimeType = mime;
      booking.proofs.photoFileSize = bytes;
      booking.proofs.consigneeSignature = payload.consigneeSignature || null;
      booking.proofs.deliveredTo = payload.deliveredTo || booking.delivery.contactName;
      booking.proofs.verifiedAt = new Date();
      booking.proofs.deliveryNotes = payload.deliveryNotes ? String(payload.deliveryNotes).trim() : null;

      booking.status = FREIGHT_STATUS.DELIVERED;

      // Restore driver availability
      await DriverProfile.findOneAndUpdate({ user: driverUserId }, { isAvailable: true });
      break;
    }

    case FREIGHT_STATUS.DELIVERY_FAILED: {
      if (![FREIGHT_STATUS.ARRIVING_AT_DESTINATION, FREIGHT_STATUS.UNLOADING, FREIGHT_STATUS.IN_TRANSIT].includes(currentStatus)) {
        throw new AppError(`Cannot report delivery failure from status ${currentStatus}.`, 400);
      }
      if (!payload.reason || typeof payload.reason !== 'string' || payload.reason.trim().length < 5) {
        throw new AppError('Detailed failure reason (at least 5 characters) is required.', 400, 'ERR_FAILURE_REASON_REQUIRED');
      }

      booking.status = FREIGHT_STATUS.DELIVERY_FAILED;
      booking.failureDetails = {
        reason: payload.reason.trim(),
        failedAt: new Date(),
        attemptCount: (booking.failureDetails?.attemptCount || 0) + 1,
        returnAddress: booking.pickup.address,
      };
      break;
    }

    case FREIGHT_STATUS.RETURN_INITIATED: {
      if (currentStatus !== FREIGHT_STATUS.DELIVERY_FAILED) {
        throw new AppError(`Cannot initiate return from status ${currentStatus}.`, 400);
      }
      booking.status = FREIGHT_STATUS.RETURN_INITIATED;
      booking.pricing.returnFee = Math.round(booking.pricing.baseFare * 0.8);
      break;
    }

    case FREIGHT_STATUS.RETURN_IN_TRANSIT: {
      if (currentStatus !== FREIGHT_STATUS.RETURN_INITIATED) {
        throw new AppError(`Cannot transition to RETURN_IN_TRANSIT from ${currentStatus}.`, 400);
      }
      booking.status = FREIGHT_STATUS.RETURN_IN_TRANSIT;
      break;
    }

    case FREIGHT_STATUS.RETURNED: {
      if (currentStatus !== FREIGHT_STATUS.RETURN_IN_TRANSIT && currentStatus !== FREIGHT_STATUS.RETURN_INITIATED) {
        throw new AppError(`Cannot transition to RETURNED from ${currentStatus}.`, 400);
      }
      if (!payload.senderPin) {
        throw new AppError('Consignor confirmation PIN is required to complete cargo return.', 400, 'ERR_SENDER_PIN_REQUIRED');
      }
      verifyPinWithLockout(booking.pins, 'pickup', payload.senderPin);

      booking.status = FREIGHT_STATUS.RETURNED;
      await DriverProfile.findOneAndUpdate({ user: driverUserId }, { isAvailable: true });
      break;
    }

    default:
      throw new AppError(`Unsupported freight status transition to '${newStatus}'.`, 400);
  }

  booking.matchingHistory.push({
    action: `STATUS_CHANGE_${newStatus}`,
    driver: driverUserId,
    timestamp: new Date(),
    details: payload.notes || `Transitioned to ${newStatus}`,
  });

  await booking.save();

  return booking.toSafeObject({ user: { _id: driverUserId, role: 'driver' } });
}

/**
 * Cancels a freight booking before cargo physical loading.
 */
export async function cancelFreightBooking(bookingId, userId, reason, options = {}) {
  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    throw new AppError('Invalid freight booking ID.', 400);
  }

  const booking = await FreightBooking.findById(bookingId);
  if (!booking) {
    throw new AppError('Freight booking not found.', 404);
  }

  const callerRole = options.by || 'consignor';
  const isConsignor = String(booking.consignor) === String(userId);
  const isMatchedDriver = booking.matchedDriver && String(booking.matchedDriver) === String(userId);

  if (callerRole === 'consignor' && !isConsignor) {
    throw new AppError('You do not have permission to cancel this freight booking.', 403);
  }
  if (callerRole === 'driver' && !isMatchedDriver) {
    throw new AppError('You are not the assigned driver for this freight booking.', 403);
  }

  if (!booking.canBeCancelled()) {
    throw new AppError(
      `Cannot cancel freight booking in status '${booking.status}'. Cargo has already been loaded and picked up.`,
      400,
      'ERR_CANNOT_CANCEL_AFTER_PICKUP',
    );
  }

  const now = new Date();
  const cleanReason = reason && typeof reason === 'string' ? reason.trim().slice(0, 250) : 'Cancelled by user';

  booking.status = FREIGHT_STATUS.CANCELLED;
  booking.cancellation = {
    cancelledBy: callerRole.toUpperCase(),
    cancelledAt: now,
    reason: cleanReason,
  };

  booking.matchingHistory.push({
    action: `CANCELLED_BY_${callerRole.toUpperCase()}`,
    driver: booking.matchedDriver || null,
    timestamp: now,
    details: cleanReason,
  });

  await booking.save();

  // Restore driver availability if driver was assigned
  if (booking.matchedDriver) {
    await DriverProfile.findOneAndUpdate({ user: booking.matchedDriver }, { isAvailable: true });
  }

  return booking.toSafeObject({ user: { _id: userId, role: callerRole } });
}

/**
 * Records a formal freight dispute (shortage, damage, detention).
 */
export async function reportFreightDispute(bookingId, userId, userRole, disputeData = {}) {
  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    throw new AppError('Invalid freight booking ID.', 400);
  }

  const booking = await FreightBooking.findById(bookingId);
  if (!booking) {
    throw new AppError('Freight booking not found.', 404);
  }

  if (!disputeData.description || typeof disputeData.description !== 'string' || disputeData.description.trim().length < 5) {
    throw new AppError('Dispute description (minimum 5 characters) is required.', 400, 'ERR_DISPUTE_DESCRIPTION_REQUIRED');
  }

  booking.status = FREIGHT_STATUS.DISPUTED;
  booking.disputeDetails = {
    raisedBy: userRole.toUpperCase(),
    raisedAt: new Date(),
    disputeCategory: disputeData.disputeCategory || 'DAMAGE',
    claimAmount: Number(disputeData.claimAmount || 0),
    description: disputeData.description.trim(),
    status: 'OPEN',
  };

  booking.matchingHistory.push({
    action: 'DISPUTE_RAISED',
    driver: booking.matchedDriver || null,
    timestamp: new Date(),
    details: `Dispute raised by ${userRole}: ${disputeData.description.slice(0, 100)}`,
  });

  await booking.save();

  return booking.toSafeObject({ user: { _id: userId, role: userRole } });
}

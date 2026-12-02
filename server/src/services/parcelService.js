/**
 * MOVEX — Hyperlocal Parcel Delivery & Logistics Service
 *
 * Implements end-to-end business logic for Wave 3 Logistics services:
 *   1. Bike Parcel (parcel_bike)
 *   2. Scooter Parcel (parcel_scooter)
 *   3. E-Cart Local Goods (parcel_e_cart_goods)
 *
 * Dedicated Lifecycle State Machine:
 *   CREATED -> QUOTED -> CONFIRMED -> SEARCHING -> ASSIGNED ->
 *   ARRIVING_FOR_PICKUP -> PICKED_UP -> IN_TRANSIT -> ARRIVING_AT_DESTINATION -> DELIVERED
 *
 * Alternatives:
 *   CANCELLED, DELIVERY_FAILED, RETURN_INITIATED, RETURN_IN_TRANSIT, RETURNED
 */

import mongoose from 'mongoose';
import ParcelDelivery, {
  DELIVERY_STATUS,
  PARCEL_SERVICE_IDS,
  PARCEL_SERVICE_ID_LIST,
  PROHIBITED_ITEMS,
} from '../models/ParcelDelivery.js';
import User from '../models/User.js';
import DriverProfile from '../models/DriverProfile.js';
import { getFareEstimates } from './fareService.js';
import { calculateServiceFare } from './serviceCatalogService.js';
import { calculateDriverScore, hasValidCoordinates } from './matchingService.js';
import { MATCHING_WEIGHTS, MATCHING_LIMITS } from '../config/matchingConstants.js';
import { AppError } from '../utils/AppError.js';
import { config } from '../config/env.js';
import { recordAuditLog } from './auditService.js';

const PIN_LOCKOUT_MS = 5 * 60 * 1000; // 5-minute lockout on 3 failed attempts
const ALLOWED_PHOTO_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Validates package specifications, weight, dimensions, and prohibited items.
 */
export function validateParcelConstraints(serviceId, packageDetails, distanceKm = 0) {
  if (!packageDetails || typeof packageDetails !== 'object') {
    throw new AppError('Package details are required for parcel booking.', 400);
  }

  // 1. Prohibited items disclaimer acceptance
  if (packageDetails.prohibitedItemsConfirmed !== true) {
    throw new AppError(
      'You must confirm that the package contains no hazardous or prohibited items.',
      400,
      'ERR_PROHIBITED_ITEMS_DISCLAIMER_REQUIRED',
    );
  }

  // 2. Prohibited item keyword scanning in description
  const descUpper = String(packageDetails.description || '').toUpperCase();
  for (const item of PROHIBITED_ITEMS) {
    if (descUpper.includes(item)) {
      throw new AppError(
        `Package cannot be accepted. Detected prohibited item classification: ${item}.`,
        400,
        'ERR_PROHIBITED_PARCEL_ITEMS',
      );
    }
  }

  const weight = Number(packageDetails.weightKg);
  if (isNaN(weight) || weight <= 0) {
    throw new AppError('Valid package weight in kilograms is required.', 400);
  }

  const dims = packageDetails.dimensions || {};
  const length = Number(dims.lengthCm || 20);
  const width = Number(dims.widthCm || 15);
  const height = Number(dims.heightCm || 10);

  // 3. Service-specific capacity & dimension limits
  switch (serviceId) {
    case PARCEL_SERVICE_IDS.BIKE_PARCEL: {
      if (weight > 5.0) {
        throw new AppError(
          `Bike parcel payload exceeds the maximum weight limit of 5.0 kg (specified: ${weight} kg).`,
          400,
          'ERR_PARCEL_WEIGHT_LIMIT_EXCEEDED',
        );
      }
      if (length > 40 || width > 30 || height > 20) {
        throw new AppError(
          `Bike parcel dimensions exceed the maximum courier carrier limit (40 x 30 x 20 cm).`,
          400,
          'ERR_PARCEL_DIMENSIONS_EXCEEDED',
        );
      }
      break;
    }

    case PARCEL_SERVICE_IDS.SCOOTER_PARCEL: {
      if (weight > 10.0) {
        throw new AppError(
          `Scooter parcel payload exceeds the maximum weight limit of 10.0 kg (specified: ${weight} kg).`,
          400,
          'ERR_PARCEL_WEIGHT_LIMIT_EXCEEDED',
        );
      }
      if (length > 50 || width > 40 || height > 30) {
        throw new AppError(
          `Scooter parcel dimensions exceed the flat-floorboard limit (50 x 40 x 30 cm).`,
          400,
          'ERR_PARCEL_DIMENSIONS_EXCEEDED',
        );
      }
      break;
    }

    case PARCEL_SERVICE_IDS.E_CART_GOODS: {
      if (weight > 250.0) {
        throw new AppError(
          `E-Cart goods payload exceeds the maximum commercial load limit of 250.0 kg (specified: ${weight} kg).`,
          400,
          'ERR_PARCEL_WEIGHT_LIMIT_EXCEEDED',
        );
      }
      if (distanceKm > 10.0) {
        throw new AppError(
          `E-Cart local goods delivery is restricted to municipal commercial zones up to 10.0 km (calculated: ${distanceKm} km).`,
          400,
          'ERR_ECART_ZONE_LIMIT_EXCEEDED',
        );
      }
      if (!Array.isArray(packageDetails.itemsInventoryList) || packageDetails.itemsInventoryList.length === 0) {
        throw new AppError(
          'Goods inventory manifest checklist is required for E-Cart commercial freight.',
          400,
          'ERR_ECART_INVENTORY_REQUIRED',
        );
      }
      break;
    }

    default:
      throw new AppError(`Unsupported parcel service identifier '${serviceId}'.`, 400);
  }
}

/**
 * Normalizes input serviceId to standard internal enum.
 */
export function normalizeParcelServiceId(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase().replace(/[-\s]+/g, '_');
  if (upper === 'PARCEL_BIKE' || upper === 'BIKE_PARCEL') return PARCEL_SERVICE_IDS.BIKE_PARCEL;
  if (upper === 'PARCEL_SCOOTER' || upper === 'SCOOTER_PARCEL') return PARCEL_SERVICE_IDS.SCOOTER_PARCEL;
  if (upper === 'PARCEL_E_CART_GOODS' || upper === 'E_RICKSHAW_GOODS' || upper === 'E_CART_GOODS') {
    return PARCEL_SERVICE_IDS.E_CART_GOODS;
  }
  return raw;
}

/**
 * Calculates itemized tariff for a parcel delivery request.
 */
export function calculateParcelTariff(serviceId, distanceKm, packageDetails = {}) {
  const normServiceId = normalizeParcelServiceId(serviceId);
  const catalogServiceKey =
    normServiceId === PARCEL_SERVICE_IDS.BIKE_PARCEL
      ? 'BIKE_PARCEL'
      : normServiceId === PARCEL_SERVICE_IDS.SCOOTER_PARCEL
        ? 'SCOOTER_PARCEL'
        : 'E_RICKSHAW_GOODS';

  const catalogEstimate = calculateServiceFare(catalogServiceKey, {
    distanceKm,
    weightKg: packageDetails.weightKg,
    fragile: Boolean(packageDetails.isFragile),
    helpersCount: packageDetails.helperCount || (packageDetails.requiresHelper ? 1 : 0),
  });

  const baseFare = catalogEstimate.baseFare;
  const distanceFare = catalogEstimate.distanceCharge;
  const weightSurcharge = catalogEstimate.extraCharges?.weightSurcharge || 0;
  const fragileFee = catalogEstimate.extraCharges?.fragileHandlingFee || 0;
  const helperLaborFee = catalogEstimate.extraCharges?.helperLaborFee || 0;
  const subtotal = catalogEstimate.netFare;
  const gstAmount = catalogEstimate.gst?.amount || Math.round(subtotal * 0.18 * 100) / 100;
  const totalCustomerPayable = Math.round(subtotal + gstAmount);

  return {
    baseFare,
    distanceKm,
    distanceFare,
    weightSurcharge,
    fragileFee,
    helperLaborFee,
    returnFee: 0,
    subtotal,
    gst: {
      rate: 0.18,
      ratePercentage: '18%',
      amount: gstAmount,
      sac: 'SAC 9968',
      model: 'Provisional Logistics SAC 9968 Accounting',
    },
    platformFee: 0,
    platformFeeModel: 'DEC-001 (0% Aggregator Commission)',
    totalCustomerPayable,
    driverEarnings: totalCustomerPayable,
    currency: 'INR',
  };
}

/**
 * Creates and registers a new parcel delivery order.
 */
export async function createParcelOrder(senderId, data = {}) {
  if (!mongoose.Types.ObjectId.isValid(senderId)) {
    throw new AppError('Invalid sender user ID.', 400);
  }

  const senderUser = await User.findById(senderId);
  if (!senderUser || !senderUser.isActive) {
    throw new AppError('Authenticated sender user not found or inactive.', 401);
  }

  const serviceId = normalizeParcelServiceId(data.serviceId);
  if (!PARCEL_SERVICE_ID_LIST.includes(serviceId)) {
    throw new AppError(
      `Invalid parcel service identifier '${data.serviceId}'. Allowed: ${PARCEL_SERVICE_ID_LIST.join(', ')}`,
      400,
    );
  }

  const vehicleCategory =
    serviceId === PARCEL_SERVICE_IDS.BIKE_PARCEL
      ? 'BIKE'
      : serviceId === PARCEL_SERVICE_IDS.SCOOTER_PARCEL
        ? 'SCOOTER'
        : 'E_RICKSHAW';

  // Distance estimation via fareService
  const estimates = await getFareEstimates({
    pickup: data.pickup,
    destination: data.delivery,
    distanceKm: data.distanceKm,
    vehicleCategory,
    serviceType: 'PARCEL',
  });

  const distanceKm = estimates.estimatedDistance;

  // Validate parcel constraints
  validateParcelConstraints(serviceId, data.packageDetails, distanceKm);

  // Calculate tariff
  const pricing = calculateParcelTariff(serviceId, distanceKm, data.packageDetails);

  // Generate secure 4-digit pickup and delivery PINs
  const pickupPin = String(Math.floor(1000 + Math.random() * 9000));
  const deliveryPin = String(Math.floor(1000 + Math.random() * 9000));

  const deliveryDoc = await ParcelDelivery.create({
    sender: senderId,
    serviceId,
    vehicleCategory,
    status: DELIVERY_STATUS.CONFIRMED,
    pickup: {
      address: data.pickup.address.trim(),
      landmark: data.pickup.landmark || null,
      locality: data.pickup.locality || null,
      instructions: data.pickup.instructions || null,
      latitude: data.pickup.latitude ?? null,
      longitude: data.pickup.longitude ?? null,
      contactName: data.pickup.contactName || senderUser.name,
      contactPhone: String(data.pickup.contactPhone || senderUser.phone).trim(),
    },
    delivery: {
      address: data.delivery.address.trim(),
      landmark: data.delivery.landmark || null,
      locality: data.delivery.locality || null,
      instructions: data.delivery.instructions || null,
      latitude: data.delivery.latitude ?? null,
      longitude: data.delivery.longitude ?? null,
      contactName: data.delivery.recipientName || data.delivery.contactName,
      contactPhone: String(data.delivery.recipientPhone || data.delivery.contactPhone).trim(),
    },
    deliveryTimePreference: data.deliveryTimePreference || 'IMMEDIATE',
    scheduledDeliveryTime: data.scheduledDeliveryTime || null,
    packageDetails: {
      description: data.packageDetails.description.trim(),
      category: data.packageDetails.category || 'OTHER',
      weightKg: Number(data.packageDetails.weightKg),
      dimensions: {
        lengthCm: Number(data.packageDetails.dimensions?.lengthCm || 20),
        widthCm: Number(data.packageDetails.dimensions?.widthCm || 15),
        heightCm: Number(data.packageDetails.dimensions?.heightCm || 10),
      },
      isFragile: Boolean(data.packageDetails.isFragile),
      handlingInstructions: data.packageDetails.handlingInstructions || null,
      prohibitedItemsConfirmed: true,
      itemsInventoryList: Array.isArray(data.packageDetails.itemsInventoryList)
        ? data.packageDetails.itemsInventoryList
        : [],
      requiresHelper: Boolean(data.packageDetails.requiresHelper),
      helperCount: Number(data.packageDetails.helperCount || 0),
      municipalZone: data.packageDetails.municipalZone || null,
    },
    pins: {
      pickupPin,
      deliveryPin,
      pickupPinAttempts: 0,
      deliveryPinAttempts: 0,
      pinLockedUntil: null,
    },
    pricing,
    isTestDelivery: Boolean(data.isTestDelivery),
    targetDriver: data.targetDriver || null,
  });

  // Tamper-evident audit logging
  try {
    await recordAuditLog({
      action: 'PARCEL_ORDER_CREATED',
      actor: senderId,
      actorRole: 'sender',
      target: deliveryDoc._id.toString(),
      targetType: 'ParcelDelivery',
      details: {
        serviceId,
        vehicleCategory,
        distanceKm,
        totalCustomerPayable: pricing.totalCustomerPayable,
      },
    });
  } catch (auditErr) {
    console.warn('Parcel audit logging warning:', auditErr.message);
  }

  return deliveryDoc.toSafeObject({ user: senderUser, role: 'sender' });
}

/**
 * Retrieves a parcel delivery by ID with role-based masking.
 */
export async function getParcelOrderById(orderId, requesterId, requesterRole = 'sender') {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    throw new AppError('Invalid parcel order ID.', 400);
  }

  const delivery = await ParcelDelivery.findById(orderId).populate('matchedDriver', 'name phone email role');
  if (!delivery) {
    throw new AppError('Parcel delivery order not found.', 404);
  }

  const isSenderOwner = String(delivery.sender) === String(requesterId);
  const isMatchedDriver =
    delivery.matchedDriver &&
    String(delivery.matchedDriver._id || delivery.matchedDriver) === String(requesterId);
  const isAdmin = requesterRole === 'admin';

  if (!isSenderOwner && !isMatchedDriver && !isAdmin) {
    throw new AppError('You do not have permission to access this parcel order.', 403);
  }

  return delivery.toSafeObject({ user: { _id: requesterId, role: requesterRole } });
}

/**
 * Ranks candidate delivery partners for a parcel order.
 */
export async function rankDriversForParcel(parcelOrId, options = {}) {
  let parcel = parcelOrId;
  if (typeof parcel === 'string' || parcel instanceof mongoose.Types.ObjectId) {
    parcel = await ParcelDelivery.findById(parcel);
  }

  if (!parcel) {
    throw new AppError('Parcel order not found for dispatch matching.', 404);
  }

  const activeWeights = options.weights || MATCHING_WEIGHTS;
  const rejectedDriverIds = Array.isArray(parcel.rejectedDrivers)
    ? parcel.rejectedDrivers.map((r) => r.driver.toString())
    : [];

  const now = Date.now();
  const query = {
    vehicleCategory: parcel.vehicleCategory,
    canDeliverParcels: { $ne: false },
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
  const pickupHasCoords = hasValidCoordinates(parcel.pickup);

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

    // Vehicle specific suitability checks
    if (parcel.serviceId === PARCEL_SERVICE_IDS.SCOOTER_PARCEL && parcel.packageDetails.isFragile) {
      if (profile.flatFloorboardVerified === false) {
        continue; // Exclude scooters without verified flat floorboard for fragile parcels
      }
    }

    if (parcel.serviceId === PARCEL_SERVICE_IDS.E_CART_GOODS) {
      if (profile.batteryPercentage !== null && profile.batteryPercentage < 20) {
        continue; // Exclude E-Carts with battery < 20%
      }
    }

    const { score, distanceKm, breakdown } = calculateDriverScore(
      profile,
      parcel.pickup,
      activeWeights,
    );

    if (pickupHasCoords && distanceKm !== null && distanceKm > MATCHING_LIMITS.MAX_MATCHING_RADIUS_KM) {
      continue;
    }

    ranked.push({
      driverId: profile.user._id,
      driverName: profile.user.name,
      driverPhone: profile.user.phone,
      vehicleCategory: profile.vehicleCategory,
      vehicleNumber: profile.vehicleNumber,
      canDeliverParcels: profile.canDeliverParcels,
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
 * Accepts a parcel delivery on behalf of an authenticated driver.
 */
export async function acceptParcelDelivery(deliveryId, driverUserId) {
  if (!mongoose.Types.ObjectId.isValid(deliveryId)) {
    throw new AppError('Invalid delivery order ID.', 400);
  }
  if (!mongoose.Types.ObjectId.isValid(driverUserId)) {
    throw new AppError('Invalid driver user ID.', 400);
  }

  const driverUser = await User.findById(driverUserId);
  if (!driverUser || !driverUser.isActive || driverUser.role !== 'driver') {
    throw new AppError('Only active drivers may accept parcel deliveries.', 403);
  }

  const profile = await DriverProfile.findOne({ user: driverUserId });
  if (!profile || !profile.isAvailable) {
    throw new AppError('Driver is not available to accept deliveries.', 400);
  }

  if (profile.canDeliverParcels === false) {
    throw new AppError('Driver profile is not configured for parcel deliveries.', 403, 'ERR_DRIVER_NOT_ELIGIBLE_FOR_PARCEL');
  }

  const existing = await ParcelDelivery.findById(deliveryId);
  if (!existing) {
    throw new AppError('Parcel delivery order not found.', 404);
  }

  if (existing.vehicleCategory !== profile.vehicleCategory) {
    throw new AppError(
      `Vehicle category mismatch. Order requires ${existing.vehicleCategory}, but your vehicle is ${profile.vehicleCategory}.`,
      400,
    );
  }

  if (existing.serviceId === PARCEL_SERVICE_IDS.E_CART_GOODS) {
    if (profile.batteryPercentage !== null && profile.batteryPercentage < 20) {
      throw new AppError('E-Cart battery is below 20%. Please recharge before accepting orders.', 400, 'ERR_BATTERY_LOW');
    }
  }

  // Atomic state transition to ASSIGNED
  const updated = await ParcelDelivery.findOneAndUpdate(
    {
      _id: deliveryId,
      status: { $in: [DELIVERY_STATUS.CREATED, DELIVERY_STATUS.QUOTED, DELIVERY_STATUS.CONFIRMED, DELIVERY_STATUS.SEARCHING] },
      matchedDriver: null,
    },
    {
      $set: {
        status: DELIVERY_STATUS.ASSIGNED,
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
    throw new AppError('This delivery order is no longer available.', 409, 'ERR_PARCEL_ALREADY_ASSIGNED');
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
 * Updates delivery status through the delivery lifecycle.
 */
export async function updateParcelStatus(orderId, driverUserId, newStatus, payload = {}) {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    throw new AppError('Invalid delivery order ID.', 400);
  }

  const delivery = await ParcelDelivery.findById(orderId);
  if (!delivery) {
    throw new AppError('Parcel delivery order not found.', 404);
  }

  if (!delivery.matchedDriver || String(delivery.matchedDriver) !== String(driverUserId)) {
    throw new AppError('You are not the assigned delivery partner for this order.', 403);
  }

  const currentStatus = delivery.status;

  switch (newStatus) {
    case DELIVERY_STATUS.ARRIVING_FOR_PICKUP: {
      if (currentStatus !== DELIVERY_STATUS.ASSIGNED) {
        throw new AppError(`Cannot transition to ARRIVING_FOR_PICKUP from ${currentStatus}.`, 400);
      }
      delivery.status = DELIVERY_STATUS.ARRIVING_FOR_PICKUP;
      break;
    }

    case DELIVERY_STATUS.PICKED_UP: {
      if (currentStatus !== DELIVERY_STATUS.ARRIVING_FOR_PICKUP && currentStatus !== DELIVERY_STATUS.ASSIGNED) {
        throw new AppError(`Cannot transition to PICKED_UP from ${currentStatus}.`, 400);
      }
      if (!payload.pickupPin) {
        throw new AppError('Sender pickup confirmation PIN is required to complete handover.', 400, 'ERR_PICKUP_PIN_REQUIRED');
      }

      verifyPinWithLockout(delivery.pins, 'pickup', payload.pickupPin);
      delivery.status = DELIVERY_STATUS.PICKED_UP;
      break;
    }

    case DELIVERY_STATUS.IN_TRANSIT: {
      if (currentStatus !== DELIVERY_STATUS.PICKED_UP) {
        throw new AppError(`Cannot transition to IN_TRANSIT from ${currentStatus}.`, 400);
      }
      delivery.status = DELIVERY_STATUS.IN_TRANSIT;
      break;
    }

    case DELIVERY_STATUS.ARRIVING_AT_DESTINATION: {
      if (currentStatus !== DELIVERY_STATUS.IN_TRANSIT && currentStatus !== DELIVERY_STATUS.PICKED_UP) {
        throw new AppError(`Cannot transition to ARRIVING_AT_DESTINATION from ${currentStatus}.`, 400);
      }
      delivery.status = DELIVERY_STATUS.ARRIVING_AT_DESTINATION;
      break;
    }

    case DELIVERY_STATUS.DELIVERED: {
      if (currentStatus !== DELIVERY_STATUS.ARRIVING_AT_DESTINATION && currentStatus !== DELIVERY_STATUS.IN_TRANSIT) {
        throw new AppError(`Cannot transition to DELIVERED from ${currentStatus}.`, 400);
      }

      if (!payload.deliveryPin) {
        throw new AppError('Recipient delivery PIN is required to complete delivery.', 400, 'ERR_DELIVERY_PIN_REQUIRED');
      }
      verifyPinWithLockout(delivery.pins, 'delivery', payload.deliveryPin);

      // Validate Proof of Delivery (Photo POD)
      if (!payload.photoUrl || typeof payload.photoUrl !== 'string') {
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

      delivery.proofOfDelivery = {
        photoUrl: payload.photoUrl.trim(),
        photoMimeType: mime,
        photoFileSize: bytes,
        recipientSignature: payload.recipientSignature || null,
        deliveredTo: payload.deliveredTo || delivery.delivery.contactName,
        verifiedAt: new Date(),
        deliveryNotes: payload.deliveryNotes ? String(payload.deliveryNotes).trim() : null,
      };

      delivery.status = DELIVERY_STATUS.DELIVERED;

      // Restore driver availability
      await DriverProfile.findOneAndUpdate({ user: driverUserId }, { isAvailable: true });
      break;
    }

    case DELIVERY_STATUS.DELIVERY_FAILED: {
      if (![DELIVERY_STATUS.ARRIVING_AT_DESTINATION, DELIVERY_STATUS.IN_TRANSIT].includes(currentStatus)) {
        throw new AppError(`Cannot report delivery failure from status ${currentStatus}.`, 400);
      }
      if (!payload.reason || typeof payload.reason !== 'string' || payload.reason.trim().length < 5) {
        throw new AppError('Detailed failure reason (at least 5 characters) is required.', 400, 'ERR_FAILURE_REASON_REQUIRED');
      }

      delivery.status = DELIVERY_STATUS.DELIVERY_FAILED;
      delivery.failureDetails = {
        reason: payload.reason.trim(),
        failedAt: new Date(),
        attemptCount: (delivery.failureDetails?.attemptCount || 0) + 1,
        returnAddress: delivery.pickup.address,
      };
      break;
    }

    case DELIVERY_STATUS.RETURN_INITIATED: {
      if (currentStatus !== DELIVERY_STATUS.DELIVERY_FAILED) {
        throw new AppError(`Cannot initiate return from status ${currentStatus}.`, 400);
      }
      delivery.status = DELIVERY_STATUS.RETURN_INITIATED;
      delivery.pricing.returnFee = Math.round(delivery.pricing.baseFare * 0.8);
      break;
    }

    case DELIVERY_STATUS.RETURN_IN_TRANSIT: {
      if (currentStatus !== DELIVERY_STATUS.RETURN_INITIATED) {
        throw new AppError(`Cannot transition to RETURN_IN_TRANSIT from ${currentStatus}.`, 400);
      }
      delivery.status = DELIVERY_STATUS.RETURN_IN_TRANSIT;
      break;
    }

    case DELIVERY_STATUS.RETURNED: {
      if (currentStatus !== DELIVERY_STATUS.RETURN_IN_TRANSIT && currentStatus !== DELIVERY_STATUS.RETURN_INITIATED) {
        throw new AppError(`Cannot transition to RETURNED from ${currentStatus}.`, 400);
      }
      if (!payload.senderPin) {
        throw new AppError('Sender confirmation PIN is required to complete package return.', 400, 'ERR_SENDER_PIN_REQUIRED');
      }
      verifyPinWithLockout(delivery.pins, 'pickup', payload.senderPin);

      delivery.status = DELIVERY_STATUS.RETURNED;
      await DriverProfile.findOneAndUpdate({ user: driverUserId }, { isAvailable: true });
      break;
    }

    default:
      throw new AppError(`Unsupported delivery status transition to '${newStatus}'.`, 400);
  }

  delivery.matchingHistory.push({
    action: `STATUS_CHANGE_${newStatus}`,
    driver: driverUserId,
    timestamp: new Date(),
    details: payload.notes || `Transitioned to ${newStatus}`,
  });

  await delivery.save();

  return delivery.toSafeObject({ user: { _id: driverUserId, role: 'driver' } });
}

/**
 * Cancels a parcel delivery order before pickup.
 */
export async function cancelParcelDelivery(orderId, userId, reason, options = {}) {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    throw new AppError('Invalid parcel order ID.', 400);
  }

  const delivery = await ParcelDelivery.findById(orderId);
  if (!delivery) {
    throw new AppError('Parcel delivery order not found.', 404);
  }

  const callerRole = options.by || 'sender';
  const isSender = String(delivery.sender) === String(userId);
  const isMatchedDriver = delivery.matchedDriver && String(delivery.matchedDriver) === String(userId);

  if (callerRole === 'sender' && !isSender) {
    throw new AppError('You do not have permission to cancel this parcel delivery.', 403);
  }
  if (callerRole === 'driver' && !isMatchedDriver) {
    throw new AppError('You are not the assigned driver for this delivery.', 403);
  }

  if (!delivery.canBeCancelled()) {
    throw new AppError(
      `Cannot cancel delivery in status '${delivery.status}'. Package has already been picked up.`,
      400,
      'ERR_CANNOT_CANCEL_AFTER_PICKUP',
    );
  }

  const now = new Date();
  const cleanReason = reason && typeof reason === 'string' ? reason.trim().slice(0, 250) : 'Cancelled by user';

  delivery.status = DELIVERY_STATUS.CANCELLED;
  delivery.cancellation = {
    cancelledBy: callerRole.toUpperCase(),
    cancelledAt: now,
    reason: cleanReason,
  };

  delivery.matchingHistory.push({
    action: `CANCELLED_BY_${callerRole.toUpperCase()}`,
    driver: delivery.matchedDriver || null,
    timestamp: now,
    details: cleanReason,
  });

  await delivery.save();

  // Restore driver availability if driver was assigned
  if (delivery.matchedDriver) {
    await DriverProfile.findOneAndUpdate({ user: delivery.matchedDriver }, { isAvailable: true });
  }

  return delivery.toSafeObject({ user: { _id: userId, role: callerRole } });
}


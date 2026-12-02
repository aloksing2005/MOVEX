/**
 * MOVEX — ParcelDelivery Model
 *
 * Dedicated Mongoose model for the Hyperlocal Parcel Delivery and Micro-Logistics sector.
 * Supports:
 *   1. Bike Parcel (parcel_bike) — Express solo courier up to 5 kg
 *   2. Scooter Parcel (parcel_scooter) — Flat floorboard parcel & delicate food up to 10 kg
 *   3. E-Cart Local Goods (parcel_e_cart_goods) — Commercial wholesale freight up to 250 kg
 *
 * Distinct lifecycle state machine:
 *   CREATED -> QUOTED -> CONFIRMED -> SEARCHING -> ASSIGNED -> ARRIVING_FOR_PICKUP ->
 *   PICKED_UP -> IN_TRANSIT -> ARRIVING_AT_DESTINATION -> DELIVERED
 *
 * Terminal / alternative states:
 *   CANCELLED, DELIVERY_FAILED, RETURN_INITIATED, RETURN_IN_TRANSIT, RETURNED
 */

import mongoose from 'mongoose';

export const DELIVERY_STATUS = Object.freeze({
  CREATED: 'CREATED',
  QUOTED: 'QUOTED',
  CONFIRMED: 'CONFIRMED',
  SEARCHING: 'SEARCHING',
  ASSIGNED: 'ASSIGNED',
  ARRIVING_FOR_PICKUP: 'ARRIVING_FOR_PICKUP',
  PICKED_UP: 'PICKED_UP',
  IN_TRANSIT: 'IN_TRANSIT',
  ARRIVING_AT_DESTINATION: 'ARRIVING_AT_DESTINATION',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
  DELIVERY_FAILED: 'DELIVERY_FAILED',
  RETURN_INITIATED: 'RETURN_INITIATED',
  RETURN_IN_TRANSIT: 'RETURN_IN_TRANSIT',
  RETURNED: 'RETURNED',
});

export const DELIVERY_STATUS_LIST = Object.values(DELIVERY_STATUS);

export const PARCEL_SERVICE_IDS = Object.freeze({
  BIKE_PARCEL: 'parcel_bike',
  SCOOTER_PARCEL: 'parcel_scooter',
  E_CART_GOODS: 'parcel_e_cart_goods',
});

export const PARCEL_SERVICE_ID_LIST = Object.values(PARCEL_SERVICE_IDS);

export const PARCEL_PACKAGE_CATEGORIES = Object.freeze({
  DOCUMENTS: 'DOCUMENTS',
  ELECTRONICS: 'ELECTRONICS',
  FOOD_GROCERY: 'FOOD_GROCERY',
  CLOTHING: 'CLOTHING',
  MEDICINE: 'MEDICINE',
  BAKERY_CAKES: 'BAKERY_CAKES',
  WHOLESALE_GOODS: 'WHOLESALE_GOODS',
  COMMERCIAL_MERCHANDISE: 'COMMERCIAL_MERCHANDISE',
  OTHER: 'OTHER',
});

export const PARCEL_PACKAGE_CATEGORY_LIST = Object.values(PARCEL_PACKAGE_CATEGORIES);

export const PROHIBITED_ITEMS = Object.freeze([
  'WEAPONS',
  'FIREARMS',
  'EXPLOSIVES',
  'FIREWORKS',
  'FLAMMABLE_LIQUIDS',
  'HAZARDOUS_CHEMICALS',
  'ILLICIT_DRUGS',
  'NARCOTICS',
  'CURRENCY_CASH',
  'LIVE_ANIMALS',
  'STOLEN_PROPERTY',
]);

const locationSchema = new mongoose.Schema(
  {
    address: {
      type: String,
      required: [true, 'Address is required'],
      trim: true,
      minlength: [3, 'Address must be at least 3 characters'],
      maxlength: [200, 'Address must not exceed 200 characters'],
    },
    landmark: {
      type: String,
      trim: true,
      maxlength: [150, 'Landmark must not exceed 150 characters'],
      default: null,
    },
    locality: {
      type: String,
      trim: true,
      maxlength: [100, 'Locality must not exceed 100 characters'],
      default: null,
    },
    instructions: {
      type: String,
      trim: true,
      maxlength: [250, 'Instructions must not exceed 250 characters'],
      default: null,
    },
    latitude: {
      type: Number,
      min: [-90, 'Latitude must be between -90 and 90'],
      max: [90, 'Latitude must be between -90 and 90'],
      default: null,
    },
    longitude: {
      type: Number,
      min: [-180, 'Longitude must be between -180 and 180'],
      max: [180, 'Longitude must be between -180 and 180'],
      default: null,
    },
    contactName: {
      type: String,
      required: [true, 'Contact person name is required'],
      trim: true,
    },
    contactPhone: {
      type: String,
      required: [true, 'Contact phone number is required'],
      trim: true,
    },
  },
  { _id: false },
);

const parcelDeliverySchema = new mongoose.Schema(
  {
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Sender user reference is required'],
      index: true,
    },

    serviceId: {
      type: String,
      required: [true, 'Service identifier is required'],
      enum: {
        values: PARCEL_SERVICE_ID_LIST,
        message: 'Invalid parcel service identifier',
      },
      index: true,
    },

    vehicleCategory: {
      type: String,
      required: [true, 'Vehicle category is required'],
      enum: ['BIKE', 'SCOOTER', 'E_RICKSHAW'],
      index: true,
    },

    status: {
      type: String,
      enum: {
        values: DELIVERY_STATUS_LIST,
        message: 'Invalid delivery status',
      },
      default: DELIVERY_STATUS.CREATED,
      index: true,
    },

    pickup: {
      type: locationSchema,
      required: [true, 'Pickup location details are required'],
    },

    delivery: {
      type: locationSchema,
      required: [true, 'Delivery destination details are required'],
    },

    deliveryTimePreference: {
      type: String,
      enum: ['IMMEDIATE', 'SCHEDULED', 'SLOT_MORNING', 'SLOT_AFTERNOON', 'SLOT_EVENING'],
      default: 'IMMEDIATE',
    },

    scheduledDeliveryTime: {
      type: Date,
      default: null,
    },

    packageDetails: {
      description: {
        type: String,
        required: [true, 'Package description is required'],
        trim: true,
        maxlength: [300, 'Description cannot exceed 300 characters'],
      },
      category: {
        type: String,
        enum: PARCEL_PACKAGE_CATEGORY_LIST,
        default: PARCEL_PACKAGE_CATEGORIES.OTHER,
      },
      weightKg: {
        type: Number,
        required: [true, 'Package weight in kg is required'],
        min: [0.05, 'Package weight must be at least 0.05 kg'],
      },
      dimensions: {
        lengthCm: { type: Number, min: 1, default: 20 },
        widthCm: { type: Number, min: 1, default: 15 },
        heightCm: { type: Number, min: 1, default: 10 },
      },
      isFragile: {
        type: Boolean,
        default: false,
      },
      handlingInstructions: {
        type: String,
        trim: true,
        maxlength: [250, 'Handling instructions cannot exceed 250 characters'],
        default: null,
      },
      prohibitedItemsConfirmed: {
        type: Boolean,
        required: [true, 'Prohibited items disclaimer confirmation is required'],
        default: false,
      },
      itemsInventoryList: {
        type: [String],
        default: [],
      },
      requiresHelper: {
        type: Boolean,
        default: false,
      },
      helperCount: {
        type: Number,
        default: 0,
        min: 0,
        max: 2,
      },
      municipalZone: {
        type: String,
        default: null,
      },
    },

    pins: {
      pickupPin: {
        type: String,
        required: true,
      },
      deliveryPin: {
        type: String,
        required: true,
      },
      pickupPinAttempts: {
        type: Number,
        default: 0,
      },
      deliveryPinAttempts: {
        type: Number,
        default: 0,
      },
      pinLockedUntil: {
        type: Date,
        default: null,
      },
    },

    proofOfDelivery: {
      photoUrl: { type: String, default: null },
      photoMimeType: { type: String, default: null },
      photoFileSize: { type: Number, default: null },
      recipientSignature: { type: String, default: null },
      deliveredTo: { type: String, default: null },
      verifiedAt: { type: Date, default: null },
      deliveryNotes: { type: String, default: null },
    },

    pricing: {
      baseFare: { type: Number, required: true },
      distanceKm: { type: Number, required: true },
      distanceFare: { type: Number, required: true },
      weightSurcharge: { type: Number, default: 0 },
      fragileFee: { type: Number, default: 0 },
      helperLaborFee: { type: Number, default: 0 },
      returnFee: { type: Number, default: 0 },
      subtotal: { type: Number, required: true },
      gst: {
        rate: { type: Number, default: 0.18 },
        ratePercentage: { type: String, default: '18%' },
        amount: { type: Number, required: true },
        sac: { type: String, default: 'SAC 9968' },
        model: { type: String, default: 'Provisional SAC 9968 Accounting' },
      },
      platformFee: { type: Number, default: 0 },
      platformFeeModel: { type: String, default: 'DEC-001 (0% Aggregator Commission)' },
      totalCustomerPayable: { type: Number, required: true },
      driverEarnings: { type: Number, required: true },
      currency: { type: String, default: 'INR' },
    },

    matchedDriver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },

    assignedVehicle: {
      type: String,
      default: null,
    },

    rejectedDrivers: [
      {
        driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        timestamp: { type: Date, default: Date.now },
        reason: { type: String, default: null },
      },
    ],

    matchingHistory: [
      {
        action: { type: String, required: true },
        driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        timestamp: { type: Date, default: Date.now },
        details: { type: String, default: null },
      },
    ],

    failureDetails: {
      reason: { type: String, default: null },
      failedAt: { type: Date, default: null },
      attemptCount: { type: Number, default: 0 },
      returnAddress: { type: String, default: null },
    },

    cancellation: {
      cancelledBy: { type: String, enum: ['SENDER', 'DRIVER', 'ADMIN', null], default: null },
      cancelledAt: { type: Date, default: null },
      reason: { type: String, default: null },
    },

    isTestDelivery: {
      type: Boolean,
      default: false,
    },

    targetDriver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

/**
 * Checks whether the delivery can be cancelled by the sender.
 * Permitted only before package handover (PICKED_UP).
 */
parcelDeliverySchema.methods.canBeCancelled = function () {
  return [
    DELIVERY_STATUS.CREATED,
    DELIVERY_STATUS.QUOTED,
    DELIVERY_STATUS.CONFIRMED,
    DELIVERY_STATUS.SEARCHING,
    DELIVERY_STATUS.ASSIGNED,
    DELIVERY_STATUS.ARRIVING_FOR_PICKUP,
  ].includes(this.status);
};

/**
 * Checks whether the delivery can be cancelled by the driver.
 */
parcelDeliverySchema.methods.canBeCancelledByDriver = function () {
  return [
    DELIVERY_STATUS.ASSIGNED,
    DELIVERY_STATUS.ARRIVING_FOR_PICKUP,
  ].includes(this.status);
};

/**
 * Masks an Indian mobile phone number for privacy protection (e.g., "98260XXXXX").
 */
function maskPhoneNumber(phone) {
  if (!phone || typeof phone !== 'string') return '';
  const clean = phone.trim();
  if (clean.length < 5) return 'XXXXX';
  return clean.slice(0, 5) + 'X'.repeat(Math.max(0, clean.length - 5));
}

/**
 * Serializes the delivery into a secure object with role-based access control.
 * Rules:
 *  - Delivery drivers NEVER see the recipient's delivery PIN before handover.
 *  - Delivery drivers see masked recipient phone number until destination arrival.
 *  - Senders see both pickupPin and deliveryPin so they can track handover.
 */
parcelDeliverySchema.methods.toSafeObject = function (context = {}) {
  const user = context.user;
  const isSender = user && this.sender && String(user._id || user.id) === String(this.sender);
  const isMatchedDriver =
    user && this.matchedDriver && String(user._id || user.id) === String(this.matchedDriver._id || this.matchedDriver);
  const isAdmin = user && (user.role === 'admin' || context.role === 'admin');

  const obj = {
    id: this._id.toString(),
    serviceId: this.serviceId,
    vehicleCategory: this.vehicleCategory,
    status: this.status,
    deliveryTimePreference: this.deliveryTimePreference,
    scheduledDeliveryTime: this.scheduledDeliveryTime,
    pickup: {
      address: this.pickup.address,
      landmark: this.pickup.landmark,
      locality: this.pickup.locality,
      instructions: this.pickup.instructions,
      latitude: this.pickup.latitude,
      longitude: this.pickup.longitude,
      contactName: this.pickup.contactName,
      contactPhone: isMatchedDriver ? maskPhoneNumber(this.pickup.contactPhone) : this.pickup.contactPhone,
    },
    delivery: {
      address: this.delivery.address,
      landmark: this.delivery.landmark,
      locality: this.delivery.locality,
      instructions: this.delivery.instructions,
      latitude: this.delivery.latitude,
      longitude: this.delivery.longitude,
      recipientName: this.delivery.recipientName,
      recipientPhone: isMatchedDriver ? maskPhoneNumber(this.delivery.contactPhone) : this.delivery.contactPhone,
    },
    packageDetails: {
      description: this.packageDetails.description,
      category: this.packageDetails.category,
      weightKg: this.packageDetails.weightKg,
      dimensions: this.packageDetails.dimensions,
      isFragile: this.packageDetails.isFragile,
      handlingInstructions: this.packageDetails.handlingInstructions,
      itemsInventoryList: this.packageDetails.itemsInventoryList || [],
      requiresHelper: Boolean(this.packageDetails.requiresHelper),
      helperCount: this.packageDetails.helperCount || 0,
      municipalZone: this.packageDetails.municipalZone || null,
    },
    pricing: this.pricing,
    matchedDriver: this.matchedDriver ? this.matchedDriver._id || this.matchedDriver : null,
    assignedVehicle: this.assignedVehicle,
    cancellation: this.cancellation,
    failureDetails: this.failureDetails,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };

  // Proof of delivery disclosure (available once delivered)
  if (this.status === DELIVERY_STATUS.DELIVERED && this.proofOfDelivery) {
    obj.proofOfDelivery = {
      photoUrl: this.proofOfDelivery.photoUrl,
      photoMimeType: this.proofOfDelivery.photoMimeType,
      deliveredTo: this.proofOfDelivery.deliveredTo,
      verifiedAt: this.proofOfDelivery.verifiedAt,
      deliveryNotes: this.proofOfDelivery.deliveryNotes,
    };
  }

  // Security PIN exposure:
  // Senders & Admins see both PINs.
  // Drivers NEVER see delivery PIN.
  if (isSender || isAdmin) {
    obj.pins = {
      pickupPin: this.pins.pickupPin,
      deliveryPin: this.pins.deliveryPin,
    };
  } else if (isMatchedDriver) {
    obj.pins = {
      pickupPinMasked: '****',
      deliveryPinMasked: '****',
    };
  }

  return obj;
};

const ParcelDelivery = mongoose.model('ParcelDelivery', parcelDeliverySchema);

export default ParcelDelivery;


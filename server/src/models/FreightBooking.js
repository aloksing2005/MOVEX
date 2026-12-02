/**
 * MOVEX — FreightBooking Model
 *
 * Dedicated Mongoose model for Freight, Heavy Logistics & Commercial Cargo Transport.
 * Supports:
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

export const FREIGHT_STATUS = Object.freeze({
  DRAFT: 'DRAFT',
  QUOTED: 'QUOTED',
  CONFIRMED: 'CONFIRMED',
  SEARCHING: 'SEARCHING',
  ASSIGNED: 'ASSIGNED',
  VEHICLE_ARRIVING: 'VEHICLE_ARRIVING',
  LOADING: 'LOADING',
  PICKED_UP: 'PICKED_UP',
  IN_TRANSIT: 'IN_TRANSIT',
  CHECKPOINT_REACHED: 'CHECKPOINT_REACHED',
  ARRIVING_AT_DESTINATION: 'ARRIVING_AT_DESTINATION',
  UNLOADING: 'UNLOADING',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
  DELIVERY_FAILED: 'DELIVERY_FAILED',
  DISPUTED: 'DISPUTED',
  RETURN_INITIATED: 'RETURN_INITIATED',
  RETURN_IN_TRANSIT: 'RETURN_IN_TRANSIT',
  RETURNED: 'RETURNED',
});

export const FREIGHT_STATUS_LIST = Object.values(FREIGHT_STATUS);

export const FREIGHT_SERVICE_IDS = Object.freeze({
  MINI_TRUCK: 'logistics_mini_truck',
  PICKUP_TRUCK: 'logistics_pickup_truck',
  GOODS_TRUCK: 'logistics_goods_truck',
  INTERCITY_LOGISTICS: 'logistics_intercity',
});

export const FREIGHT_SERVICE_ID_LIST = Object.values(FREIGHT_SERVICE_IDS);

export const CARGO_CATEGORIES = Object.freeze({
  HOUSEHOLD_FURNITURE: 'HOUSEHOLD_FURNITURE',
  COMMERCIAL_MERCHANDISE: 'COMMERCIAL_MERCHANDISE',
  AGRICULTURAL_PRODUCE: 'AGRICULTURAL_PRODUCE',
  CONSTRUCTION_MATERIALS: 'CONSTRUCTION_MATERIALS',
  INDUSTRIAL_MACHINERY: 'INDUSTRIAL_MACHINERY',
  TEXTILES_GARMENTS: 'TEXTILES_GARMENTS',
  ELECTRICAL_ELECTRONICS: 'ELECTRICAL_ELECTRONICS',
  CHEMICALS_NON_HAZARDOUS: 'CHEMICALS_NON_HAZARDOUS',
  AUTOMOTIVE_PARTS: 'AUTOMOTIVE_PARTS',
  OTHER_GENERAL_CARGO: 'OTHER_GENERAL_CARGO',
});

export const CARGO_CATEGORY_LIST = Object.values(CARGO_CATEGORIES);

export const PROHIBITED_FREIGHT_ITEMS = Object.freeze([
  'FIREARMS',
  'WEAPONS',
  'EXPLOSIVES',
  'FIREWORKS',
  'HAZARDOUS_RADIOACTIVE',
  'NARCOTICS',
  'ILLICIT_DRUGS',
  'CURRENCY_CASH_CONTRABAND',
  'LIVE_ANIMALS_UNPERMITTED',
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
    city: {
      type: String,
      trim: true,
      default: 'Indore',
    },
    state: {
      type: String,
      trim: true,
      default: 'Madhya Pradesh',
    },
    pincode: {
      type: String,
      trim: true,
      default: null,
    },
    landmark: {
      type: String,
      trim: true,
      maxlength: [150, 'Landmark must not exceed 150 characters'],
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

const checkpointSchema = new mongoose.Schema(
  {
    sequence: {
      type: Number,
      required: true,
    },
    stopName: {
      type: String,
      required: true,
      trim: true,
    },
    address: {
      type: String,
      required: true,
      trim: true,
    },
    city: {
      type: String,
      required: true,
      trim: true,
    },
    state: {
      type: String,
      trim: true,
      default: 'Madhya Pradesh',
    },
    status: {
      type: String,
      enum: ['PENDING', 'REACHED', 'COMPLETED'],
      default: 'PENDING',
    },
    reachedAt: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: null,
    },
  },
  { _id: false },
);

const freightBookingSchema = new mongoose.Schema(
  {
    consignor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Consignor user reference is required'],
      index: true,
    },

    serviceId: {
      type: String,
      required: [true, 'Service identifier is required'],
      enum: {
        values: FREIGHT_SERVICE_ID_LIST,
        message: 'Invalid freight service identifier',
      },
      index: true,
    },

    vehicleCategory: {
      type: String,
      required: [true, 'Vehicle category is required'],
      enum: ['MINI_TRUCK', 'PICKUP_TRUCK', 'GOODS_TRUCK'],
      index: true,
    },

    status: {
      type: String,
      enum: {
        values: FREIGHT_STATUS_LIST,
        message: 'Invalid freight status',
      },
      default: FREIGHT_STATUS.CONFIRMED,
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

    checkpoints: {
      type: [checkpointSchema],
      default: [],
    },

    scheduledPickupTime: {
      type: Date,
      default: null,
    },

    cargoDetails: {
      category: {
        type: String,
        enum: CARGO_CATEGORY_LIST,
        default: CARGO_CATEGORIES.COMMERCIAL_MERCHANDISE,
      },
      description: {
        type: String,
        required: [true, 'Cargo description is required'],
        trim: true,
        maxlength: [500, 'Description cannot exceed 500 characters'],
      },
      weightKg: {
        type: Number,
        required: [true, 'Cargo payload weight in kg is required'],
        min: [1, 'Cargo weight must be at least 1 kg'],
      },
      volumeCft: {
        type: Number,
        default: 0,
      },
      dimensions: {
        lengthFt: { type: Number, default: 0 },
        widthFt: { type: Number, default: 0 },
        heightFt: { type: Number, default: 0 },
      },
      packagingType: {
        type: String,
        enum: ['BOXES', 'PALLETS', 'SACKS', 'CRATES', 'LOOSE_BULK', 'CONTAINER', 'OTHER'],
        default: 'BOXES',
      },
      declaredValueInr: {
        type: Number,
        default: 0,
        min: 0,
      },
      isFragile: {
        type: Boolean,
        default: false,
      },
      inventoryChecklist: {
        type: [String],
        default: [],
      },
      prohibitedGoodsDeclared: {
        type: Boolean,
        required: [true, 'Prohibited goods disclaimer confirmation is required'],
        default: false,
      },
    },

    vehicleRequirements: {
      bodyType: {
        type: String,
        enum: ['OPEN_BED', 'COVERED_CONTAINER', 'TARPAULIN_COVERED'],
        default: 'TARPAULIN_COVERED',
      },
      tonnageClass: {
        type: String,
        default: '750KG',
      },
      axleConfiguration: {
        type: String,
        enum: ['SINGLE_AXLE', 'MULTI_AXLE', 'TANDEM_AXLE'],
        default: 'SINGLE_AXLE',
      },
    },

    laborAndAccessibility: {
      helpersCount: {
        type: Number,
        default: 0,
        min: 0,
        max: 4,
      },
      floorsWithoutLift: {
        type: Number,
        default: 0,
        min: 0,
        max: 10,
      },
      loadingDockAvailable: {
        type: Boolean,
        default: false,
      },
      freeLoadingMinutes: {
        type: Number,
        default: 30,
      },
    },

    consignmentNote: {
      lrNumber: { type: String, default: null, index: true },
      issuedAt: { type: Date, default: null },
      consignorGstin: { type: String, trim: true, default: null },
      consigneeGstin: { type: String, trim: true, default: null },
      freightTerms: { type: String, enum: ['PAID', 'TO_PAY', 'TO_BE_BILLED'], default: 'PAID' },
      liabilityDeclaration: { type: String, default: 'Carriage by Road Act 2007 Common Carrier Rules Apply' },
    },

    eWayBill: {
      required: { type: Boolean, default: false },
      eWayBillNumber: { type: String, trim: true, default: null },
      generatedDate: { type: Date, default: null },
      validUntil: { type: Date, default: null },
      verified: { type: Boolean, default: false },
    },

    weighbridgeSlip: {
      required: { type: Boolean, default: false },
      slipNumber: { type: String, trim: true, default: null },
      weighbridgeName: { type: String, trim: true, default: null },
      grossWeightKg: { type: Number, default: null },
      tareWeightKg: { type: Number, default: null },
      netWeightKg: { type: Number, default: null },
      weighedAt: { type: Date, default: null },
      slipPhotoUrl: { type: String, default: null },
    },

    pins: {
      pickupPin: { type: String, required: true },
      deliveryPin: { type: String, required: true },
      pickupPinAttempts: { type: Number, default: 0 },
      deliveryPinAttempts: { type: Number, default: 0 },
      pinLockedUntil: { type: Date, default: null },
    },

    proofs: {
      photoOfLoading: { type: String, default: null },
      photoOfDelivery: { type: String, default: null },
      photoMimeType: { type: String, default: null },
      photoFileSize: { type: Number, default: null },
      consigneeSignature: { type: String, default: null },
      deliveredTo: { type: String, default: null },
      verifiedAt: { type: Date, default: null },
      deliveryNotes: { type: String, default: null },
    },

    pricing: {
      baseFare: { type: Number, required: true },
      distanceKm: { type: Number, required: true },
      distanceFare: { type: Number, required: true },
      helperLaborFee: { type: Number, default: 0 },
      floorCarryingFee: { type: Number, default: 0 },
      tollEstimate: { type: Number, default: 0 },
      detentionFee: { type: Number, default: 0 },
      returnFee: { type: Number, default: 0 },
      subtotal: { type: Number, required: true },
      gst: {
        rate: { type: Number, default: 0.05 },
        ratePercentage: { type: String, default: '5%' },
        amount: { type: Number, required: true },
        sac: { type: String, default: 'SAC 9965 / SAC 9967' },
        model: { type: String, default: 'Provisional GTA / Logistics Accounting' },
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

    disputeDetails: {
      raisedBy: { type: String, enum: ['CONSIGNOR', 'CONSIGNEE', 'DRIVER', null], default: null },
      raisedAt: { type: Date, default: null },
      disputeCategory: { type: String, enum: ['DAMAGE', 'SHORTAGE', 'DELAY', 'DETENTION_FEE', 'OTHER', null], default: null },
      claimAmount: { type: Number, default: 0 },
      description: { type: String, default: null },
      status: { type: String, enum: ['OPEN', 'UNDER_INVESTIGATION', 'RESOLVED', null], default: null },
    },

    cancellation: {
      cancelledBy: { type: String, enum: ['CONSIGNOR', 'DRIVER', 'ADMIN', null], default: null },
      cancelledAt: { type: Date, default: null },
      reason: { type: String, default: null },
    },

    isTestBooking: {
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
 * Checks whether the booking can be cancelled by the consignor.
 * Permitted only before package physical loading & handover (PICKED_UP).
 */
freightBookingSchema.methods.canBeCancelled = function () {
  return [
    FREIGHT_STATUS.DRAFT,
    FREIGHT_STATUS.QUOTED,
    FREIGHT_STATUS.CONFIRMED,
    FREIGHT_STATUS.SEARCHING,
    FREIGHT_STATUS.ASSIGNED,
    FREIGHT_STATUS.VEHICLE_ARRIVING,
    FREIGHT_STATUS.LOADING,
  ].includes(this.status);
};

/**
 * Checks whether the booking can be cancelled by the driver.
 */
freightBookingSchema.methods.canBeCancelledByDriver = function () {
  return [
    FREIGHT_STATUS.ASSIGNED,
    FREIGHT_STATUS.VEHICLE_ARRIVING,
    FREIGHT_STATUS.LOADING,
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
 * Serializes the freight booking into a secure object with role-based access control.
 */
freightBookingSchema.methods.toSafeObject = function (context = {}) {
  const user = context.user;
  const isConsignor = user && this.consignor && String(user._id || user.id) === String(this.consignor);
  const isMatchedDriver =
    user && this.matchedDriver && String(user._id || user.id) === String(this.matchedDriver._id || this.matchedDriver);
  const isAdmin = user && (user.role === 'admin' || context.role === 'admin');

  const obj = {
    id: this._id.toString(),
    serviceId: this.serviceId,
    vehicleCategory: this.vehicleCategory,
    status: this.status,
    scheduledPickupTime: this.scheduledPickupTime,
    pickup: {
      address: this.pickup.address,
      city: this.pickup.city,
      state: this.pickup.state,
      pincode: this.pickup.pincode,
      landmark: this.pickup.landmark,
      latitude: this.pickup.latitude,
      longitude: this.pickup.longitude,
      contactName: this.pickup.contactName,
      contactPhone: isMatchedDriver ? maskPhoneNumber(this.pickup.contactPhone) : this.pickup.contactPhone,
    },
    delivery: {
      address: this.delivery.address,
      city: this.delivery.city,
      state: this.delivery.state,
      pincode: this.delivery.pincode,
      landmark: this.delivery.landmark,
      latitude: this.delivery.latitude,
      longitude: this.delivery.longitude,
      contactName: this.delivery.contactName,
      contactPhone: isMatchedDriver ? maskPhoneNumber(this.delivery.contactPhone) : this.delivery.contactPhone,
    },
    checkpoints: this.checkpoints || [],
    cargoDetails: {
      category: this.cargoDetails.category,
      description: this.cargoDetails.description,
      weightKg: this.cargoDetails.weightKg,
      volumeCft: this.cargoDetails.volumeCft,
      dimensions: this.cargoDetails.dimensions,
      packagingType: this.cargoDetails.packagingType,
      declaredValueInr: this.cargoDetails.declaredValueInr,
      isFragile: this.cargoDetails.isFragile,
      inventoryChecklist: this.cargoDetails.inventoryChecklist || [],
    },
    vehicleRequirements: this.vehicleRequirements,
    laborAndAccessibility: this.laborAndAccessibility,
    consignmentNote: this.consignmentNote,
    eWayBill: this.eWayBill,
    weighbridgeSlip: this.weighbridgeSlip,
    pricing: this.pricing,
    matchedDriver: this.matchedDriver ? this.matchedDriver._id || this.matchedDriver : null,
    assignedVehicle: this.assignedVehicle,
    cancellation: this.cancellation,
    failureDetails: this.failureDetails,
    disputeDetails: this.disputeDetails,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };

  // Proofs disclosure
  if (this.proofs) {
    obj.proofs = {
      photoOfLoading: this.proofs.photoOfLoading,
      photoOfDelivery: this.status === FREIGHT_STATUS.DELIVERED ? this.proofs.photoOfDelivery : null,
      deliveredTo: this.proofs.deliveredTo,
      verifiedAt: this.proofs.verifiedAt,
      deliveryNotes: this.proofs.deliveryNotes,
    };
  }

  // Security PIN exposure:
  // Consignors & Admins see both PINs.
  // Drivers NEVER see delivery PIN before delivery.
  if (isConsignor || isAdmin) {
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

const FreightBooking = mongoose.model('FreightBooking', freightBookingSchema);

export default FreightBooking;


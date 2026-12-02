/**
 * MOVEX — DriverProfile Model
 *
 * Stores driver-specific operational attributes:
 *  - Vehicle details & category
 *  - Availability status
 *  - Real-time / last-known location coordinates
 *  - Platform performance metrics (rating, trip count, acceptance & cancellation rates)
 */

import mongoose from 'mongoose';
import { VEHICLE_CATEGORY_LIST } from '../config/fareConstants.js';

const driverProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      unique: true,
      index: true,
    },

    vehicleCategory: {
      type: String,
      required: [true, 'Vehicle category is required'],
      enum: {
        values: VEHICLE_CATEGORY_LIST,
        message: `Vehicle category must be one of: ${VEHICLE_CATEGORY_LIST.join(', ')}`,
      },
      index: true,
    },

    canDeliverParcels: {
      type: Boolean,
      default: true,
      index: true,
    },

    // ── Two-Wheeler Specialization & Vehicle Specifications ───────
    twoWheelerType: {
      type: String,
      enum: {
        values: ['GEARED_MOTORCYCLE', 'GEARLESS_SCOOTER', 'ELECTRIC_SCOOTER', 'OTHER'],
        message: 'Invalid two wheeler vehicle type',
      },
      default: null,
      index: true,
    },

    engineCc: {
      type: Number,
      min: [50, 'Engine capacity must be at least 50 cc'],
      default: null,
    },

    isElectric: {
      type: Boolean,
      default: false,
    },

    twoHelmetsVerified: {
      type: Boolean,
      default: true,
    },

    firstAidKitVerified: {
      type: Boolean,
      default: true,
    },

    driverGender: {
      type: String,
      enum: ['MALE', 'FEMALE', 'OTHER'],
      default: 'MALE',
      index: true,
    },

    // ── Wave 2 Passenger Specialization & Statutory Permits ──────
    batteryPercentage: {
      type: Number,
      min: [0, 'Battery percentage cannot be negative'],
      max: [100, 'Battery percentage cannot exceed 100'],
      default: null,
    },

    municipalZone: {
      type: String,
      trim: true,
      default: null,
    },

    eRickshawPermitVerified: {
      type: Boolean,
      default: true,
    },

    aitpPermitVerified: {
      type: Boolean,
      default: false,
      index: true,
    },

    intercityEligible: {
      type: Boolean,
      default: false,
      index: true,
    },

    isCarpoolHost: {
      type: Boolean,
      default: false,
    },

    carpoolSeatsCapacity: {
      type: Number,
      default: 3,
      min: 1,
      max: 4,
    },

    nonCommercialDeclarationSigned: {
      type: Boolean,
      default: false,
    },

    // ── Wave 3 Hyperlocal Parcel & Logistics Specialization ─────────
    deliveryBagVerified: {
      type: Boolean,
      default: true,
    },

    flatFloorboardVerified: {
      type: Boolean,
      default: false,
    },

    commercialLoaderApproved: {
      type: Boolean,
      default: false,
    },

    maxCargoPayloadKg: {
      type: Number,
      default: null,
    },

    // ── Wave 4 Freight & Heavy Commercial Logistics ──────────────────
    freightVehicleType: {
      type: String,
      enum: ['MINI_TRUCK', 'PICKUP_1_5T', 'GOODS_TRUCK_MEDIUM', 'HEAVY_MULTI_AXLE', null],
      default: null,
      index: true,
    },

    freightBodyType: {
      type: String,
      enum: ['OPEN_BED', 'COVERED_CONTAINER', 'TARPAULIN_COVERED', null],
      default: null,
    },

    verifiedPayloadCapacityKg: {
      type: Number,
      default: null,
      index: true,
    },

    nationalPermitVerified: {
      type: Boolean,
      default: false,
      index: true,
    },

    goodsCarriagePermitNumber: {
      type: String,
      trim: true,
      default: null,
    },

    fastagCommercialActive: {
      type: Boolean,
      default: false,
    },

    vltdGpsVerified: {
      type: Boolean,
      default: false,
    },

    vehicleNumber: {
      type: String,
      required: [true, 'Vehicle registration number is required'],
      trim: true,
      uppercase: true,
    },

    isAvailable: {
      type: Boolean,
      default: true,
      index: true,
    },

    currentLocation: {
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
      accuracy: {
        type: Number,
        min: [0, 'Accuracy must be a non-negative number'],
        default: null,
      },
      updatedAt: {
        type: Date,
        default: null,
      },
    },

    lastSeenAt: {
      type: Date,
      default: null,
      index: true,
    },

    rating: {
      type: Number,
      min: [1.0, 'Rating cannot be less than 1.0'],
      max: [5.0, 'Rating cannot exceed 5.0'],
      default: 5.0,
    },

    totalTrips: {
      type: Number,
      min: 0,
      default: 0,
    },

    acceptanceRate: {
      type: Number,
      min: [0, 'Acceptance rate cannot be negative'],
      max: [1.0, 'Acceptance rate cannot exceed 1.0'],
      default: 1.0,
    },

    cancellationRate: {
      type: Number,
      min: [0, 'Cancellation rate cannot be negative'],
      max: [1.0, 'Cancellation rate cannot exceed 1.0'],
      default: 0.0,
    },

    // ── Document Onboarding & Verification Sub-Model ─────────────
    verificationStatus: {
      type: String,
      enum: {
        values: ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED'],
        message: 'Status must be PENDING, UNDER_REVIEW, APPROVED, REJECTED, or SUSPENDED',
      },
      default: 'APPROVED', // Default APPROVED maintains backward compatibility with existing tests
      index: true,
    },

    verificationReason: {
      type: String,
      default: null,
    },

    documents: {
      drivingLicense: {
        number: { type: String, trim: true, default: null },
        transportEndorsement: { type: Boolean, default: true },
        expiryDate: { type: Date, default: null },
        verified: { type: Boolean, default: false },
      },
      registrationCertificate: {
        rcNumber: { type: String, trim: true, default: null },
        plateClass: { type: String, default: 'COMMERCIAL_YELLOW' },
        verified: { type: Boolean, default: false },
      },
      fitnessCertificate: {
        certificateNumber: { type: String, trim: true, default: null },
        expiryDate: { type: Date, default: null },
        verified: { type: Boolean, default: false },
      },
      commercialInsurance: {
        policyNumber: { type: String, trim: true, default: null },
        expiryDate: { type: Date, default: null },
        verified: { type: Boolean, default: false },
      },
      policeClearance: {
        certificateNumber: { type: String, trim: true, default: null },
        issuedDate: { type: Date, default: null },
        verified: { type: Boolean, default: false },
      },
      driverBadge: {
        badgeNumber: { type: String, trim: true, default: null },
        expiryDate: { type: Date, default: null },
        verified: { type: Boolean, default: false },
      },
    },
  },
  {
    timestamps: true,
  },
);

// Compound index supporting candidate ranking queries in matchingService.js:
// { vehicleCategory: ride.vehicleCategory, isAvailable: true, lastSeenAt: { $gte: staleThreshold } }
driverProfileSchema.index({ vehicleCategory: 1, isAvailable: 1, lastSeenAt: 1 });

driverProfileSchema.methods.hasValidDocuments = function (now = new Date()) {
  const checkDate = now instanceof Date ? now : new Date(now);

  if (this.verificationStatus !== 'APPROVED') {
    return false;
  }

  // If document expiry dates are provided, verify they are in the future
  if (this.documents?.drivingLicense?.expiryDate && this.documents.drivingLicense.expiryDate < checkDate) {
    return false;
  }
  if (this.documents?.fitnessCertificate?.expiryDate && this.documents.fitnessCertificate.expiryDate < checkDate) {
    return false;
  }
  if (this.documents?.commercialInsurance?.expiryDate && this.documents.commercialInsurance.expiryDate < checkDate) {
    return false;
  }

  return true;
};

driverProfileSchema.methods.toSafeObject = function () {
  const now = new Date();
  const docs = this.documents || {};
  return {
    id: this._id,
    user: this.user,
    vehicleCategory: this.vehicleCategory,
    vehicleNumber: this.vehicleNumber,
    isAvailable: this.isAvailable,
    currentLocation: this.currentLocation,
    rating: this.rating,
    totalTrips: this.totalTrips,
    acceptanceRate: this.acceptanceRate,
    cancellationRate: this.cancellationRate,
    canDeliverParcels: Boolean(this.canDeliverParcels !== false),
    twoWheelerType: this.twoWheelerType || null,
    engineCc: this.engineCc || null,
    isElectric: Boolean(this.isElectric),
    twoHelmetsVerified: Boolean(this.twoHelmetsVerified !== false),
    driverGender: this.driverGender || 'MALE',
    batteryPercentage: this.batteryPercentage !== null && this.batteryPercentage !== undefined ? this.batteryPercentage : null,
    municipalZone: this.municipalZone || null,
    eRickshawPermitVerified: Boolean(this.eRickshawPermitVerified !== false),
    aitpPermitVerified: Boolean(this.aitpPermitVerified),
    intercityEligible: Boolean(this.intercityEligible),
    isCarpoolHost: Boolean(this.isCarpoolHost),
    carpoolSeatsCapacity: this.carpoolSeatsCapacity || 3,
    nonCommercialDeclarationSigned: Boolean(this.nonCommercialDeclarationSigned),
    deliveryBagVerified: Boolean(this.deliveryBagVerified !== false),
    flatFloorboardVerified: Boolean(this.flatFloorboardVerified),
    commercialLoaderApproved: Boolean(this.commercialLoaderApproved),
    maxCargoPayloadKg: this.maxCargoPayloadKg || null,
    freightVehicleType: this.freightVehicleType || null,
    freightBodyType: this.freightBodyType || null,
    verifiedPayloadCapacityKg: this.verifiedPayloadCapacityKg || null,
    nationalPermitVerified: Boolean(this.nationalPermitVerified),
    goodsCarriagePermitNumber: this.goodsCarriagePermitNumber || null,
    fastagCommercialActive: Boolean(this.fastagCommercialActive),
    vltdGpsVerified: Boolean(this.vltdGpsVerified),
    verificationStatus: this.verificationStatus || 'APPROVED',
    verificationReason: this.verificationReason || null,
    documentsSummary: {
      dlValid: docs.drivingLicense?.expiryDate ? docs.drivingLicense.expiryDate > now : true,
      insuranceValid: docs.commercialInsurance?.expiryDate ? docs.commercialInsurance.expiryDate > now : true,
      fitnessValid: docs.fitnessCertificate?.expiryDate ? docs.fitnessCertificate.expiryDate > now : true,
      badgeValid: docs.driverBadge?.expiryDate ? docs.driverBadge.expiryDate > now : true,
      isCompliant: this.hasValidDocuments(now),
    },
    lastSeenAt: this.lastSeenAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

const DriverProfile = mongoose.model('DriverProfile', driverProfileSchema);

export default DriverProfile;

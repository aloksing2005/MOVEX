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
  },
  {
    timestamps: true,
  },
);

// Compound index supporting candidate ranking queries in matchingService.js:
// { vehicleCategory: ride.vehicleCategory, isAvailable: true, lastSeenAt: { $gte: staleThreshold } }
driverProfileSchema.index({ vehicleCategory: 1, isAvailable: 1, lastSeenAt: 1 });

driverProfileSchema.methods.toSafeObject = function () {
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
    lastSeenAt: this.lastSeenAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

const DriverProfile = mongoose.model('DriverProfile', driverProfileSchema);

export default DriverProfile;

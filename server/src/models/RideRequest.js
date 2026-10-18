/**
 * MOVEX — RideRequest Model
 *
 * Represents a passenger's request for a ride throughout its lifecycle.
 *
 * Status Lifecycle:
 *   REQUESTED -> MATCHING -> ACCEPTED -> ARRIVING -> IN_PROGRESS -> COMPLETED
 *   \____________/
 *         \---> CANCELLED (only permitted prior to IN_PROGRESS)
 *
 * Design decisions:
 *  - passenger references authenticated User
 *  - pickup and destination are structured objects with address and optional lat/lng
 *  - vehicleCategory is validated against ['BIKE', 'AUTO', 'CAB']
 *  - Extensible schema contains placeholders for matching engine and telemetry in future phases
 */

import mongoose from 'mongoose';
import { VEHICLE_CATEGORY_LIST } from '../config/fareConstants.js';

export const BOOKING_TYPE = Object.freeze({
  IMMEDIATE: 'IMMEDIATE',
  SCHEDULED: 'SCHEDULED',
});

export const BOOKING_TYPE_LIST = Object.values(BOOKING_TYPE);

export const RIDE_STATUS = Object.freeze({
  REQUESTED: 'REQUESTED',
  SCHEDULED: 'SCHEDULED',
  MATCHING: 'MATCHING',
  ACCEPTED: 'ACCEPTED',
  ARRIVING: 'ARRIVING',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
});

export const RIDE_STATUS_LIST = Object.values(RIDE_STATUS);

export const SERVICE_MODE = Object.freeze({
  CITY: 'CITY',
  SMALL_TOWN: 'SMALL_TOWN',
  RURAL: 'RURAL',
});

export const SERVICE_MODE_LIST = Object.values(SERVICE_MODE);

export const SERVICE_AREA_TYPE = SERVICE_MODE;
export const SERVICE_AREA_TYPE_LIST = SERVICE_MODE_LIST;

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
      maxlength: [150, 'Landmark reference must not exceed 150 characters'],
      default: null,
    },
    locality: {
      type: String,
      trim: true,
      maxlength: [100, 'Locality or village name must not exceed 100 characters'],
      default: null,
    },
    instructions: {
      type: String,
      trim: true,
      maxlength: [250, 'Location instructions must not exceed 250 characters'],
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
  },
  { _id: false },
);

const rideRequestSchema = new mongoose.Schema(
  {
    passenger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Passenger is required'],
      index: true,
    },

    pickup: {
      type: locationSchema,
      required: [true, 'Pickup location is required'],
    },

    destination: {
      type: locationSchema,
      required: [true, 'Destination location is required'],
    },

    vehicleCategory: {
      type: String,
      required: [true, 'Vehicle category is required'],
      enum: {
        values: VEHICLE_CATEGORY_LIST,
        message: 'Vehicle category must be BIKE, AUTO, or CAB',
      },
      index: true,
    },

    serviceMode: {
      type: String,
      enum: {
        values: SERVICE_MODE_LIST,
        message: 'Service mode must be CITY, SMALL_TOWN, or RURAL',
      },
      default: SERVICE_MODE.CITY,
      index: true,
    },

    serviceAreaType: {
      type: String,
      enum: {
        values: SERVICE_MODE_LIST,
        message: 'Service area type must be CITY, SMALL_TOWN, or RURAL',
      },
      default: SERVICE_MODE.CITY,
      index: true,
    },

    isPrototypeDistance: {
      type: Boolean,
      default: false,
    },

    bookingType: {
      type: String,
      enum: {
        values: BOOKING_TYPE_LIST,
        message: 'Booking type must be IMMEDIATE or SCHEDULED',
      },
      default: BOOKING_TYPE.IMMEDIATE,
      index: true,
    },

    scheduledPickupTime: {
      type: Date,
      default: null,
      index: true,
    },

    autoDispatchedAt: {
      type: Date,
      default: null,
      index: true,
    },

    estimatedDistance: {
      type: Number,
      required: [true, 'Estimated distance is required'],
      min: [0.1, 'Estimated distance must be at least 0.1 km'],
    },

    estimatedDuration: {
      type: Number,
      required: [true, 'Estimated duration is required'],
      min: [1, 'Estimated duration must be at least 1 minute'],
    },

    estimatedFare: {
      type: Number,
      required: [true, 'Estimated fare is required'],
      min: [0, 'Estimated fare cannot be negative'],
    },

    status: {
      type: String,
      enum: {
        values: RIDE_STATUS_LIST,
        message: 'Invalid ride status',
      },
      default: RIDE_STATUS.REQUESTED,
      index: true,
    },

    cancelledAt: {
      type: Date,
      default: null,
    },

    cancellationReason: {
      type: String,
      trim: true,
      maxlength: [250, 'Cancellation reason must not exceed 250 characters'],
      default: null,
    },

    cancelledBy: {
      type: String,
      enum: ['passenger', 'driver', 'system'],
      default: null,
    },

    // ── Phase 8.41 Targeted test dispatch isolation fields ──────────────
    isTestRide: {
      type: Boolean,
      default: false,
      index: true,
    },

    targetDriver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },

    // ── Future matching engine & telematics compatibility fields ─────────
    matchedDriver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    assignedVehicle: {
      type: String,
      default: null,
    },

    rejectedDrivers: [
      {
        driver: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          required: true,
        },
        rejectedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],

    actualFare: {
      type: Number,
      default: null,
    },

    actualDistance: {
      type: Number,
      default: null,
    },

    actualDuration: {
      type: Number,
      default: null,
    },

    // ── Phase 6 Real-time tracking & lifecycle timestamps ────────────────
    driverArrivedAt: {
      type: Date,
      default: null,
    },

    tripStartedAt: {
      type: Date,
      default: null,
    },

    completedAt: {
      type: Date,
      default: null,
    },

    lastDriverLocation: {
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
      updatedAt: {
        type: Date,
        default: null,
      },
    },

    matchingAttempts: {
      type: Number,
      default: 0,
    },

    recoveryAttempts: {
      type: Number,
      default: 0,
    },

    // ── Phase 7B.3 Hardened Matching Operation & Lease Tracking ─────────
    matchingOperation: {
      state: {
        type: String,
        enum: ['IDLE', 'DISPATCHING', 'MATCHING_IN_PROGRESS', 'COMPLETED', 'FAILED'],
        default: 'IDLE',
      },
      operationId: {
        type: String,
        default: null,
      },
      leaseExpiresAt: {
        type: Date,
        default: null,
      },
      candidateCount: {
        type: Number,
        default: 0,
      },
      lastError: {
        type: String,
        default: null,
      },
      completedAt: {
        type: Date,
        default: null,
      },
      recoveryCount: {
        type: Number,
        default: 0,
      },
    },

    matchingHistory: [
      {
        driver: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          default: null,
        },
        action: {
          type: String,
          enum: [
            'OFFERED',
            'REJECTED',
            'EXPIRED',
            'ACCEPTED',
            'RECOVERY_ATTEMPTED',
            'INITIAL_MATCHING',
            'LEASE_RECOVERED',
            'MATCHING_RETRY',
            'ARRIVING',
            'IN_PROGRESS',
            'COMPLETED',
          ],
          required: true,
        },
        timestamp: {
          type: Date,
          default: Date.now,
        },
        details: {
          type: String,
          trim: true,
          default: '',
        },
      },
    ],
  },
  {
    timestamps: true,
  },
);

// Compound index for querying a passenger's rides ordered by creation time
rideRequestSchema.index({ passenger: 1, createdAt: -1 });
// Index for finding matching rides by category and status
rideRequestSchema.index({ status: 1, vehicleCategory: 1 });
// Compound index for driver operational profile active-trip lookups and lifecycle queries
rideRequestSchema.index({ matchedDriver: 1, status: 1 });
// Compound index for scheduled dispatch window queries
rideRequestSchema.index({ status: 1, bookingType: 1, scheduledPickupTime: 1 });

// Ensure serviceMode and serviceAreaType stay synchronized and do not conflict
rideRequestSchema.pre('validate', function () {
  if (this.serviceAreaType && this.serviceMode) {
    if (this.serviceAreaType !== this.serviceMode) {
      throw new Error(
        `Conflicting service area classifications: serviceAreaType '${this.serviceAreaType}' does not match serviceMode '${this.serviceMode}'.`,
      );
    }
  } else if (this.serviceAreaType && !this.serviceMode) {
    this.serviceMode = this.serviceAreaType;
  } else if (this.serviceMode && !this.serviceAreaType) {
    this.serviceAreaType = this.serviceMode;
  } else if (!this.serviceAreaType && !this.serviceMode) {
    this.serviceAreaType = SERVICE_MODE.CITY;
    this.serviceMode = SERVICE_MODE.CITY;
  }

  // Validate booking type and scheduled pickup time
  if (this.bookingType === BOOKING_TYPE.SCHEDULED) {
    if (!this.scheduledPickupTime || isNaN(new Date(this.scheduledPickupTime).getTime())) {
      throw new Error('Scheduled pickup time is required for scheduled rides.');
    }
  } else {
    this.bookingType = BOOKING_TYPE.IMMEDIATE;
    this.scheduledPickupTime = null;
  }
});

// Method to determine if this ride is currently cancellable by the passenger
rideRequestSchema.methods.canBeCancelled = function () {
  return [RIDE_STATUS.REQUESTED, RIDE_STATUS.MATCHING, RIDE_STATUS.SCHEDULED].includes(this.status);
};

// Method to determine if this ride is currently cancellable by the assigned driver
rideRequestSchema.methods.canBeCancelledByDriver = function () {
  return [RIDE_STATUS.ACCEPTED, RIDE_STATUS.ARRIVING].includes(this.status);
};

// Safe JSON serialization
rideRequestSchema.methods.toSafeObject = function () {
  const mode = this.serviceAreaType || this.serviceMode || SERVICE_MODE.CITY;
  const obj = {
    id: this._id,
    passenger: this.passenger,
    pickup: this.pickup,
    destination: this.destination,
    vehicleCategory: this.vehicleCategory,
    serviceMode: mode,
    serviceAreaType: mode,
    bookingType: this.bookingType || BOOKING_TYPE.IMMEDIATE,
    scheduledPickupTime: this.scheduledPickupTime || null,
    autoDispatchedAt: this.autoDispatchedAt || null,
    estimatedDistance: this.estimatedDistance,
    isPrototypeDistance: Boolean(this.isPrototypeDistance),
    estimatedDuration: this.estimatedDuration,
    estimatedFare: this.estimatedFare,
    status: this.status,
    matchedDriver: this.matchedDriver,
    assignedVehicle: this.assignedVehicle,
    matchingAttempts: this.matchingAttempts || 0,
    recoveryAttempts: this.recoveryAttempts || 0,
    rejectedDriversCount: this.rejectedDrivers ? this.rejectedDrivers.length : 0,
    cancelledAt: this.cancelledAt,
    cancellationReason: this.cancellationReason,
    cancelledBy: this.cancelledBy || null,
    driverArrivedAt: this.driverArrivedAt,
    tripStartedAt: this.tripStartedAt,
    completedAt: this.completedAt,
    lastDriverLocation: this.lastDriverLocation,
    isTestRide: Boolean(this.isTestRide),
    targetDriver: this.targetDriver || null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };

  // Safe matching operation metadata for status tracking
  if (this.matchingOperation) {
    obj.matchingOperation = {
      state: this.matchingOperation.state || 'IDLE',
      candidateCount: typeof this.matchingOperation.candidateCount === 'number' ? this.matchingOperation.candidateCount : 0,
      completedAt: this.matchingOperation.completedAt || null,
      recoveryCount: typeof this.matchingOperation.recoveryCount === 'number' ? this.matchingOperation.recoveryCount : 0,
    };
  }

  // Compute dispatchState and overdue status for scheduled rides
  let dispatchState = 'IMMEDIATE';
  let isOverdue = false;
  if (this.bookingType === BOOKING_TYPE.SCHEDULED) {
    if (this.status === RIDE_STATUS.SCHEDULED) {
      const now = Date.now();
      const schedTime = this.scheduledPickupTime ? new Date(this.scheduledPickupTime).getTime() : 0;
      if (schedTime && now >= schedTime) {
        dispatchState = 'OVERDUE_PENDING';
        isOverdue = true;
      } else if (schedTime && now >= schedTime - 15 * 60 * 1000) {
        dispatchState = 'DISPATCH_DUE';
      } else {
        dispatchState = 'UPCOMING';
      }
    } else {
      dispatchState = this.status;
    }
  }
  obj.dispatchState = dispatchState;
  obj.isOverdue = isOverdue;

  // If matchedDriver is populated with a User document, include safe driver details
  if (this.matchedDriver && typeof this.matchedDriver === 'object' && this.matchedDriver.name) {
    obj.driverDetails = {
      id: this.matchedDriver._id || this.matchedDriver.id,
      name: this.matchedDriver.name,
      phone: this.matchedDriver.phone,
    };
  }

  return obj;
};

const RideRequest = mongoose.model('RideRequest', rideRequestSchema);

export default RideRequest;

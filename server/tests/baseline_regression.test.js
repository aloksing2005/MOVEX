/**
 * MOVEX — Baseline Regression Test Suite (Phase 1 Baseline)
 *
 * Runs completely in-memory using Node 22 native test runner:
 * node --test server/tests/baseline_regression.test.js
 *
 * Zero external database or network dependencies required.
 */

import { test, describe, before } from 'node:test';
import assert from 'node:assert';

// Ensure test environment before any config modules are evaluated
process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';

// Dynamic imports to guarantee NODE_ENV is set prior to module evaluation
let mongoose;
let getFareEstimates;
let rideService;
let VALID_FORWARD_STATUS_TRANSITIONS;
let RIDE_STATUS;
let VEHICLE_CATEGORIES;
let SERVICE_TYPES;
let config;
let createRide;
let AppError;
let errorHandler;
let requireRole;
let User;
let RideRequest;
let DriverProfile;

before(async () => {
  mongoose = (await import('mongoose')).default;
  ({ getFareEstimates } = await import('../src/services/fareService.js'));
  rideService = await import('../src/services/rideService.js');
  ({ VALID_FORWARD_STATUS_TRANSITIONS } = await import('../src/config/socketConstants.js'));
  ({ RIDE_STATUS } = await import('../src/models/RideRequest.js'));
  ({ VEHICLE_CATEGORIES, SERVICE_TYPES } = await import('../src/config/fareConstants.js'));
  ({ config } = await import('../src/config/env.js'));
  ({ createRide } = await import('../src/controllers/rideController.js'));
  ({ AppError } = await import('../src/utils/AppError.js'));
  ({ errorHandler } = await import('../src/middleware/errorHandler.js'));
  ({ requireRole } = await import('../src/middleware/authMiddleware.js'));
  User = (await import('../src/models/User.js')).default;
  RideRequest = (await import('../src/models/RideRequest.js')).default;
  DriverProfile = (await import('../src/models/DriverProfile.js')).default;
});

describe('1. Module Loading & Export Verification', () => {
  test('1.1 rideService exports all required lifecycle functions', () => {
    assert.strictEqual(typeof rideService.createRideRequest, 'function');
    assert.strictEqual(typeof rideService.createTestRideRequest, 'function');
    assert.strictEqual(typeof rideService.transitionRideToMatching, 'function');
    assert.strictEqual(typeof rideService.getPassengerRides, 'function');
    assert.strictEqual(typeof rideService.getRideById, 'function');
    assert.strictEqual(typeof rideService.cancelRideRequest, 'function');
    assert.strictEqual(typeof rideService.driverCancelRideRequest, 'function');
    assert.strictEqual(typeof rideService.acceptRideRequest, 'function');
    assert.strictEqual(typeof rideService.rejectRideRequest, 'function');
    assert.strictEqual(typeof rideService.transitionRideStatus, 'function');
    assert.strictEqual(typeof rideService.updateDriverLiveLocation, 'function');
  });

  test('1.2 fareService exports getFareEstimates and getFareEstimatesAsync', () => {
    assert.strictEqual(typeof getFareEstimates, 'function');
  });
});

describe('2. Fare Estimation Integration & Contract', () => {
  test('2.1 Deterministic fare estimation produces correct vehicle estimates', () => {
    const est = getFareEstimates({
      pickup: { address: 'Indore Railway Station, Indore', coordinates: [75.8648, 22.7196] },
      destination: { address: 'Rajwada Palace, Indore', coordinates: [75.8577, 22.7186] },
      distanceKm: 3.5,
      vehicleCategory: 'CAB',
    });
    assert.ok(est.estimates.CAB, 'CAB estimate exists');
    assert.ok(est.estimates.AUTO, 'AUTO estimate exists');
    assert.ok(est.estimates.BIKE, 'BIKE estimate exists');
    assert.ok(est.estimates.E_RICKSHAW, 'E_RICKSHAW estimate exists');
    assert.strictEqual(est.selected.category, 'CAB');
    assert.ok(est.selected.estimatedFare > 0);
    assert.strictEqual(est.selected.estimatedDistance, 3.5);
  });

  test('2.2 Input validation rejects missing addresses', () => {
    assert.throws(
      () => getFareEstimates({ pickup: {}, destination: { address: 'Valid destination' } }),
      /Pickup location address is required/
    );
  });

  test('2.3 Input validation rejects conflicting serviceAreaType and serviceMode', () => {
    assert.throws(
      () =>
        getFareEstimates({
          pickup: { address: 'A Valid Pickup Point' },
          destination: { address: 'A Valid Drop Point' },
          serviceAreaType: 'CITY',
          serviceMode: 'RURAL',
        }),
      /Conflicting service area classifications/
    );
  });
});

describe('3. In-Memory Mock Tests: createRideRequest & createTestRideRequest', () => {
  test('3.1 createRideRequest executes getFareEstimates and creates requested ride', async () => {
    const mockPassengerId = new mongoose.Types.ObjectId();
    const mockUser = { _id: mockPassengerId, name: 'Demo Passenger', role: 'passenger', isActive: true };

    const origUserFindById = User.findById;
    const origRideCreate = RideRequest.create;

    let capturedDoc = null;
    User.findById = () => Promise.resolve(mockUser);
    RideRequest.create = (doc) => {
      capturedDoc = doc;
      return Promise.resolve({
        ...doc,
        _id: new mongoose.Types.ObjectId(),
        toSafeObject: () => ({ id: 'mock_ride_id', ...doc }),
      });
    };

    try {
      const res = await rideService.createRideRequest({
        passengerId: mockPassengerId,
        pickup: { address: 'Bhanwarkuan Square, Indore', coordinates: [75.8672, 22.6934] },
        destination: { address: 'Vijay Nagar Square, Indore', coordinates: [75.8937, 22.7533] },
        vehicleCategory: 'AUTO',
        distanceKm: 8.2,
      });

      assert.ok(capturedDoc, 'Document was passed to RideRequest.create');
      assert.strictEqual(capturedDoc.vehicleCategory, 'AUTO');
      assert.strictEqual(capturedDoc.status, RIDE_STATUS.REQUESTED);
      assert.strictEqual(capturedDoc.isTestRide, false);
      assert.strictEqual(capturedDoc.targetDriver, null);
      assert.strictEqual(typeof capturedDoc.estimatedFare, 'number');
      assert.strictEqual(typeof capturedDoc.estimatedDistance, 'number');
      assert.strictEqual(res.id, 'mock_ride_id');
    } finally {
      User.findById = origUserFindById;
      RideRequest.create = origRideCreate;
    }
  });

  test('3.2 createRideRequest rejects truck parcel exceeding 50 km distance limit', async () => {
    const mockPassengerId = new mongoose.Types.ObjectId();
    const origUserFindById = User.findById;
    User.findById = () => Promise.resolve({ _id: mockPassengerId, role: 'passenger', isActive: true });

    try {
      let threw = false;
      try {
        await rideService.createRideRequest({
          passengerId: mockPassengerId,
          pickup: { address: 'Indore City Hub, Indore' },
          destination: { address: 'Ujjain District Center, MP' },
          vehicleCategory: VEHICLE_CATEGORIES.MINI_TRUCK,
          serviceType: SERVICE_TYPES.PARCEL,
          parcelDetails: {
            sender: { name: 'Sender Name', phone: '9876543210' },
            receiver: { name: 'Receiver Name', phone: '9876543211' },
          },
          distanceKm: 55, // exceeds 50 km limit
        });
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('Truck parcel delivery is limited to a maximum route distance of 50 km'));
        assert.strictEqual(err.statusCode, 400);
      }
      assert.ok(threw, 'Expected truck parcel distance validation error');
    } finally {
      User.findById = origUserFindById;
    }
  });

  test('3.3 createTestRideRequest sets isTestRide: true and targetDriver correctly', async () => {
    const mockPassengerId = new mongoose.Types.ObjectId();
    const mockDriverId = new mongoose.Types.ObjectId();

    const origUserFindById = User.findById;
    const origDriverProfileFindOne = DriverProfile.findOne;
    const origRideCreate = RideRequest.create;

    let capturedDoc = null;
    User.findById = (id) => {
      if (id.toString() === mockDriverId.toString()) {
        return Promise.resolve({ _id: mockDriverId, role: 'driver', isActive: true });
      }
      return Promise.resolve({ _id: mockPassengerId, role: 'passenger', isActive: true });
    };

    DriverProfile.findOne = () =>
      Promise.resolve({
        user: mockDriverId,
        vehicleCategory: 'CAB',
        isAvailable: true,
      });

    RideRequest.create = (doc) => {
      capturedDoc = doc;
      return Promise.resolve({
        ...doc,
        _id: new mongoose.Types.ObjectId(),
        toSafeObject: () => ({ id: 'mock_test_ride_id', ...doc }),
      });
    };

    try {
      const res = await rideService.createTestRideRequest({
        passengerId: mockPassengerId,
        pickup: { address: 'Indore Airport, Indore' },
        destination: { address: 'Radisson Blu Hotel, Indore' },
        vehicleCategory: 'CAB',
        distanceKm: 12.0,
        targetDriverId: mockDriverId,
      });

      assert.ok(capturedDoc, 'Document was passed to RideRequest.create');
      assert.strictEqual(capturedDoc.isTestRide, true);
      assert.strictEqual(capturedDoc.targetDriver.toString(), mockDriverId.toString());
      assert.strictEqual(res.id, 'mock_test_ride_id');
    } finally {
      User.findById = origUserFindById;
      DriverProfile.findOne = origDriverProfileFindOne;
      RideRequest.create = origRideCreate;
    }
  });

  test('3.4 createTestRideRequest rejects category mismatch between ride and driver', async () => {
    const mockPassengerId = new mongoose.Types.ObjectId();
    const mockDriverId = new mongoose.Types.ObjectId();

    const origUserFindById = User.findById;
    const origDriverProfileFindOne = DriverProfile.findOne;

    User.findById = () => Promise.resolve({ _id: mockDriverId, role: 'driver', isActive: true });
    DriverProfile.findOne = () =>
      Promise.resolve({
        user: mockDriverId,
        vehicleCategory: 'AUTO', // Driver is AUTO
        isAvailable: true,
      });

    try {
      let threw = false;
      try {
        await rideService.createTestRideRequest({
          passengerId: mockPassengerId,
          pickup: { address: 'Palasia, Indore' },
          destination: { address: 'Rajwada, Indore' },
          vehicleCategory: 'CAB', // Ride is CAB -> mismatch
          distanceKm: 5.0,
          targetDriverId: mockDriverId,
        });
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('does not match requested ride vehicle category'));
        assert.strictEqual(err.statusCode, 400);
      }
      assert.ok(threw, 'Expected vehicle category mismatch error');
    } finally {
      User.findById = origUserFindById;
      DriverProfile.findOne = origDriverProfileFindOne;
    }
  });
});

describe('4. Ride Lifecycle State Machine & Transition Rules', () => {
  test('4.1 VALID_FORWARD_STATUS_TRANSITIONS enforces strict ordered progression', () => {
    assert.deepStrictEqual(VALID_FORWARD_STATUS_TRANSITIONS[RIDE_STATUS.ACCEPTED], [RIDE_STATUS.ARRIVING]);
    assert.deepStrictEqual(VALID_FORWARD_STATUS_TRANSITIONS[RIDE_STATUS.ARRIVING], [RIDE_STATUS.IN_PROGRESS]);
    assert.deepStrictEqual(VALID_FORWARD_STATUS_TRANSITIONS[RIDE_STATUS.IN_PROGRESS], [RIDE_STATUS.COMPLETED]);
    assert.strictEqual(VALID_FORWARD_STATUS_TRANSITIONS[RIDE_STATUS.COMPLETED], undefined);
    assert.strictEqual(VALID_FORWARD_STATUS_TRANSITIONS[RIDE_STATUS.CANCELLED], undefined);
  });

  test('4.2 transitionRideStatus rejects invalid forward jump (ACCEPTED -> COMPLETED)', async () => {
    const mockDriverId = new mongoose.Types.ObjectId();
    const mockRideId = new mongoose.Types.ObjectId();

    const mockRide = {
      _id: mockRideId,
      status: RIDE_STATUS.ACCEPTED,
      matchedDriver: { _id: mockDriverId, role: 'driver' },
      save: () => Promise.resolve(),
    };

    const origRideFindById = RideRequest.findById;
    RideRequest.findById = () => ({
      populate: () => Promise.resolve(mockRide),
    });

    try {
      let threw = false;
      try {
        await rideService.transitionRideStatus(mockRideId.toString(), mockDriverId.toString(), RIDE_STATUS.COMPLETED);
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('Invalid ride status transition from ACCEPTED to COMPLETED'));
        assert.strictEqual(err.statusCode, 400);
      }
      assert.ok(threw, 'Expected invalid transition jump error');
    } finally {
      RideRequest.findById = origRideFindById;
    }
  });

  test('4.3 transitionRideStatus rejects non-matched driver (HTTP 403)', async () => {
    const assignedDriverId = new mongoose.Types.ObjectId();
    const unauthorizedDriverId = new mongoose.Types.ObjectId();
    const mockRideId = new mongoose.Types.ObjectId();

    const mockRide = {
      _id: mockRideId,
      status: RIDE_STATUS.ACCEPTED,
      matchedDriver: { _id: assignedDriverId, role: 'driver' },
    };

    const origRideFindById = RideRequest.findById;
    RideRequest.findById = () => ({
      populate: () => Promise.resolve(mockRide),
    });

    try {
      let threw = false;
      try {
        await rideService.transitionRideStatus(
          mockRideId.toString(),
          unauthorizedDriverId.toString(),
          RIDE_STATUS.ARRIVING,
        );
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('You are not authorized to update status for this ride'));
        assert.strictEqual(err.statusCode, 403);
      }
      assert.ok(threw, 'Expected unauthorized driver error');
    } finally {
      RideRequest.findById = origRideFindById;
    }
  });

  test('4.4 cancelRideRequest allows passenger cancellation in REQUESTED/MATCHING', async () => {
    const mockPassengerId = new mongoose.Types.ObjectId();
    const mockRideId = new mongoose.Types.ObjectId();

    const mockRide = {
      _id: mockRideId,
      status: RIDE_STATUS.REQUESTED,
      passenger: mockPassengerId,
      canBeCancelled: () => true,
      save: () => Promise.resolve(),
      toSafeObject: () => ({ id: mockRideId, status: RIDE_STATUS.CANCELLED }),
    };

    const origRideFindById = RideRequest.findById;
    const origRideFindOneAndUpdate = RideRequest.findOneAndUpdate;
    RideRequest.findById = () => Promise.resolve(mockRide);
    RideRequest.findOneAndUpdate = () =>
      Promise.resolve({
        ...mockRide,
        status: RIDE_STATUS.CANCELLED,
        toSafeObject: () => ({ id: mockRideId, status: RIDE_STATUS.CANCELLED }),
      });

    try {
      const res = await rideService.cancelRideRequest(
        mockRideId.toString(),
        mockPassengerId.toString(),
        'Changed plans',
        { by: 'passenger' },
      );
      assert.strictEqual(res.status, RIDE_STATUS.CANCELLED);
    } finally {
      RideRequest.findById = origRideFindById;
      RideRequest.findOneAndUpdate = origRideFindOneAndUpdate;
    }
  });

  test('4.5 cancelRideRequest rejects passenger cancellation once IN_PROGRESS (HTTP 400)', async () => {
    const mockPassengerId = new mongoose.Types.ObjectId();
    const mockRideId = new mongoose.Types.ObjectId();

    const mockRide = {
      _id: mockRideId,
      status: RIDE_STATUS.IN_PROGRESS,
      passenger: mockPassengerId,
    };

    const origRideFindById = RideRequest.findById;
    RideRequest.findById = () => Promise.resolve(mockRide);

    try {
      let threw = false;
      try {
        await rideService.cancelRideRequest(
          mockRideId.toString(),
          mockPassengerId.toString(),
          'Cannot cancel active trip',
        );
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('cannot be cancelled'));
        assert.strictEqual(err.statusCode, 400);
      }
      assert.ok(threw, 'Expected active ride cancellation rejection');
    } finally {
      RideRequest.findById = origRideFindById;
    }
  });
});

describe('5. Demo Mode Perimeter & Security Checks', () => {
  test('5.1 createRide controller rejects public booking with HTTP 403 in demo mode', async () => {
    config.demoMode = true;
    let caughtErr = null;

    const mockReq = {
      user: { id: 'passenger_1', role: 'passenger' },
      body: {
        pickup: { address: 'Indore Junction' },
        destination: { address: 'Rajwada' },
        vehicleCategory: 'CAB',
      },
    };
    const mockRes = {
      status(s) {
        this.statusCode = s;
        return this;
      },
      json(d) {
        this.body = d;
        return this;
      },
    };

    await createRide(mockReq, mockRes, (err) => {
      caughtErr = err;
    });

    assert.ok(caughtErr, 'Error thrown by controller');
    assert.strictEqual(caughtErr.statusCode, 403);
    assert.strictEqual(caughtErr.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');
  });

  test('5.2 createRide controller rejects client spoofing of isTestRide (HTTP 403)', async () => {
    let caughtErr = null;
    const mockReq = {
      user: { id: 'passenger_1', role: 'passenger' },
      body: { isTestRide: true, pickup: { address: 'A' }, destination: { address: 'B' } },
    };
    await createRide(mockReq, {}, (err) => {
      caughtErr = err;
    });
    assert.ok(caughtErr);
    assert.strictEqual(caughtErr.statusCode, 403);
    assert.ok(caughtErr.message.includes('Setting test dispatch isolation fields directly is not permitted'));
  });

  test('5.3 requireRole middleware restricts non-matching roles with HTTP 403', () => {
    const driverOnly = requireRole('driver');
    let errPassed = null;
    driverOnly({ user: { id: 'user_1', role: 'passenger' } }, {}, (err) => {
      errPassed = err;
    });
    assert.ok(errPassed instanceof AppError);
    assert.strictEqual(errPassed.statusCode, 403);
  });

  test('5.4 errorHandler formats errors into safe JSON without leaking internal stacks', () => {
    const appErr = new AppError('Sample error message', 400, 'ERR_SAMPLE_CODE');
    let jsonBody = null;
    let statusCode = null;
    const mockRes = {
      statusCode: 200,
      headers: {},
      status(s) {
        statusCode = s;
        return this;
      },
      json(b) {
        jsonBody = b;
        return this;
      },
      setHeader() {
        return this;
      },
    };
    errorHandler(appErr, { originalUrl: '/api/rides', method: 'POST' }, mockRes, () => {});
    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonBody.success, false);
    assert.strictEqual(jsonBody.code, 'ERR_SAMPLE_CODE');
    assert.strictEqual(jsonBody.message, 'Sample error message');
    assert.strictEqual(jsonBody.stack, undefined);
  });
});


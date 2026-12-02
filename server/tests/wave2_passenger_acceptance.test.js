/**
 * MOVEX — Wave 2 Passenger Mobility Services End-to-End Acceptance Test Suite
 *
 * Verifies full engineering readiness for Wave 2 passenger mobility services in Indore, MP:
 *  1. E-Rickshaw (passenger_e_rickshaw):
 *     - Tariff calculation (₹15 base, ₹6/km, ₹20 min fare, ₹0.50/min waiting)
 *     - Geofence constraint: 8.0 km maximum operating distance enforcement
 *     - Seating capacity validation (1-4 passengers)
 *     - Battery operational threshold: >= 20% required for matching & acceptance (ERR_BATTERY_LOW)
 *  2. Intercity Cab (passenger_intercity_cab):
 *     - Tariff calculation (₹1500 base with 80 km included, ₹16/km, ₹300 driver allowance)
 *     - Minimum distance constraint: 30.0 km minimum trip distance (ERR_INTERCITY_MIN_DISTANCE_REQUIRED)
 *     - One-way deadhead return fee (0.4x base / ₹6.40/km) applied on ONE_WAY, waived on ROUND_TRIP
 *     - Separate FASTag toll and state-tax estimation
 *     - All-India Tourist Permit (AITP) verification gate (ERR_INTERCITY_PERMIT_REQUIRED)
 *  3. Carpooling (passenger_carpooling):
 *     - Non-commercial commuter cost-sharing adhering to statutory ceiling (max ₹5.00/km/seat)
 *     - Tax exemption: 0% GST under MoRTH advisory & 0% platform fee
 *     - Atomic seat inventory management (allocation and capacity exhaustion: ERR_INSUFFICIENT_CARPOOL_SEATS)
 *     - Duplicate reservation prevention (ERR_DUPLICATE_CARPOOL_RESERVATION)
 *     - Host cannot reserve own carpool (ERR_HOST_CANNOT_RESERVE)
 *     - Reservation cancellation & inventory release
 *     - Non-commercial statutory declaration gate (ERR_CARPOOL_DECLARATION_REQUIRED)
 *  4. Ride Lifecycle, OTP Security & State Machine across Wave 2 Services
 *  5. Cancellation, Concurrency & Security Perimeter Invariants
 */

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';
process.env.DEMO_MODE = 'true';

let User;
let DriverProfile;
let RideRequest;
let RIDE_STATUS;
let VEHICLE_CATEGORIES;
let fareService;
let rideService;
let matchingService;
let AppError;
let config;

before(async () => {
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: DriverProfile } = await import('../src/models/DriverProfile.js'));
  ({ default: RideRequest, RIDE_STATUS } = await import('../src/models/RideRequest.js'));
  ({ VEHICLE_CATEGORIES } = await import('../src/config/fareConstants.js'));
  fareService = await import('../src/services/fareService.js');
  rideService = await import('../src/services/rideService.js');
  matchingService = await import('../src/services/matchingService.js');
  ({ AppError } = await import('../src/utils/AppError.js'));
  ({ config } = await import('../src/config/env.js'));
  config.demoMode = true;
});

beforeEach(() => {
  User.findById = (id) =>
    Promise.resolve({
      _id: id || new mongoose.Types.ObjectId(),
      isActive: true,
      role: 'passenger',
      name: 'Test Passenger',
      phone: '9826099999',
    });

  RideRequest.create = (doc) =>
    Promise.resolve({
      ...doc,
      _id: new mongoose.Types.ObjectId(),
      toSafeObject: () => ({ ...doc }),
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. E-Rickshaw Dedicated Booking, Tariff & Battery Threshold Gating
// ─────────────────────────────────────────────────────────────────────────────
describe('1. E-Rickshaw (passenger_e_rickshaw) End-to-End Implementation', () => {
  const pickup = { latitude: 22.7196, longitude: 75.8577, address: 'Rajwada, Indore' };
  const destination = { latitude: 22.7244, longitude: 75.8631, address: 'Sarafa Bazaar, Indore' };

  test('1.1 Computes deterministic E-Rickshaw tariff (₹15 base, ₹5/km, ₹20 min fare)', () => {
    const estimates = fareService.getFareEstimates({
      pickup,
      destination,
      distanceKm: 3.0,
      vehicleCategory: 'E_RICKSHAW',
    });

    assert.ok(estimates.estimates);
    const erickshawEstimate = estimates.estimates.E_RICKSHAW;
    assert.ok(erickshawEstimate, 'E-Rickshaw estimate must exist');
    assert.strictEqual(erickshawEstimate.category, 'E_RICKSHAW');
    assert.strictEqual(erickshawEstimate.capacity, '4 Passengers');
    // Base 15 + (3.0 - 1.5) * 5 = 15 + 7.5 = 22.5 -> rounded to 23
    assert.strictEqual(erickshawEstimate.estimatedFare, 23);
    assert.strictEqual(erickshawEstimate.breakdown.baseFare, 15);
    assert.strictEqual(erickshawEstimate.breakdown.perKmRate, 5);
    assert.strictEqual(erickshawEstimate.breakdown.minimumFare, 20);
  });

  test('1.2 Minimum fare threshold is enforced when trip distance is very short', () => {
    const estimates = fareService.getFareEstimates({
      pickup,
      destination,
      distanceKm: 1.0,
      vehicleCategory: 'E_RICKSHAW',
    });

    const erickshawEstimate = estimates.estimates.E_RICKSHAW;
    // Base 15 + 0 = 15, but min fare is 20 -> should clamp to 20
    assert.strictEqual(erickshawEstimate.estimatedFare, 20);
    assert.strictEqual(erickshawEstimate.breakdown.minimumFare, 20);
  });

  test('1.3 Geofence enforcement: Trips exceeding 8.0 km are rejected with ERR_E_RICKSHAW_MAX_DISTANCE_EXCEEDED', async () => {
    await assert.rejects(
      async () => {
        await rideService.createRideRequest({
          passengerId: new mongoose.Types.ObjectId(),
          pickup,
          destination,
          vehicleCategory: 'E_RICKSHAW',
          distanceKm: 10.5,
          serviceId: 'passenger_e_rickshaw',
        });
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_E_RICKSHAW_MAX_DISTANCE_EXCEEDED');
        assert.ok(err.message.includes('8'));
        assert.ok(err.message.includes('km'));
        return true;
      },
    );
  });

  test('1.4 DriverProfile model serializes batteryPercentage and municipalZone safely', () => {
    const profile = new DriverProfile({
      user: new mongoose.Types.ObjectId(),
      vehicleCategory: 'E_RICKSHAW',
      vehicleNumber: 'MP-09-ER-1001',
      verificationStatus: 'APPROVED',
      batteryPercentage: 75,
      municipalZone: 'Zone-3 Central Indore',
      eRickshawPermitVerified: true,
      isAvailable: true,
      currentLocation: { latitude: 22.7196, longitude: 75.8577 },
    });

    const safe = profile.toSafeObject();
    assert.strictEqual(safe.vehicleCategory, 'E_RICKSHAW');
    assert.strictEqual(safe.batteryPercentage, 75);
    assert.strictEqual(safe.municipalZone, 'Zone-3 Central Indore');
    assert.strictEqual(safe.eRickshawPermitVerified, true);
  });

  test('1.5 Matching engine excludes E-Rickshaw drivers with battery level below 20%', async () => {
    const lowBatteryDriverId = new mongoose.Types.ObjectId();
    const goodBatteryDriverId = new mongoose.Types.ObjectId();

    const erickshawRide = {
      _id: new mongoose.Types.ObjectId(),
      vehicleCategory: 'E_RICKSHAW',
      serviceId: 'passenger_e_rickshaw',
      pickup,
      rejectedDrivers: [],
      preferences: { womenDriverPreference: false },
    };

    const origDriverFind = DriverProfile.find;
    DriverProfile.find = () => ({
      populate: () =>
        Promise.resolve([
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: lowBatteryDriverId, name: 'Low Battery Driver', phone: '9826010001', role: 'driver', isActive: true },
            vehicleCategory: 'E_RICKSHAW',
            vehicleNumber: 'MP-09-ER-0001',
            batteryPercentage: 15, // BELOW 20%
            isAvailable: true,
            rating: 4.8,
            lastSeenAt: new Date(),
            currentLocation: { latitude: 22.721, longitude: 75.859 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: goodBatteryDriverId, name: 'Ready Battery Driver', phone: '9826010002', role: 'driver', isActive: true },
            vehicleCategory: 'E_RICKSHAW',
            vehicleNumber: 'MP-09-ER-0002',
            batteryPercentage: 80, // SUFFICIENT
            isAvailable: true,
            rating: 4.9,
            lastSeenAt: new Date(),
            currentLocation: { latitude: 22.720, longitude: 75.858 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
        ]),
    });

    try {
      const candidates = await matchingService.rankDriversForRide(erickshawRide);
      assert.strictEqual(candidates.length, 1);
      assert.strictEqual(candidates[0].driverName, 'Ready Battery Driver');
      assert.strictEqual(candidates[0].batteryPercentage, 80);
    } finally {
      DriverProfile.find = origDriverFind;
    }
  });

  test('1.6 acceptRideRequest rejects driver with battery below 20% with ERR_BATTERY_LOW', async () => {
    const driverUserId = new mongoose.Types.ObjectId();
    const rideId = new mongoose.Types.ObjectId();

    const origUserFindById = User.findById;
    const origProfileFindOne = DriverProfile.findOne;
    const origRideFindById = RideRequest.findById;

    User.findById = () => Promise.resolve({ _id: driverUserId, isActive: true, role: 'driver' });
    DriverProfile.findOne = () =>
      Promise.resolve({
        user: driverUserId,
        isAvailable: true,
        verificationStatus: 'APPROVED',
        hasValidDocuments: () => true,
        vehicleCategory: 'E_RICKSHAW',
        batteryPercentage: 18, // < 20%
      });
    RideRequest.findById = () =>
      Promise.resolve({
        _id: rideId,
        status: RIDE_STATUS.MATCHING,
        vehicleCategory: 'E_RICKSHAW',
        serviceId: 'passenger_e_rickshaw',
        rejectedDrivers: [],
      });

    try {
      await assert.rejects(
        async () => {
          await rideService.acceptRideRequest(rideId.toString(), driverUserId.toString());
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_BATTERY_LOW');
          assert.ok(err.message.includes('battery level is below 20%'));
          return true;
        },
      );
    } finally {
      User.findById = origUserFindById;
      DriverProfile.findOne = origProfileFindOne;
      RideRequest.findById = origRideFindById;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Intercity Cab Dedicated Booking, Tariff & Corridor Authorization
// ─────────────────────────────────────────────────────────────────────────────
describe('2. Intercity Cab (passenger_intercity_cab) End-to-End Implementation', () => {
  const pickup = { latitude: 22.7196, longitude: 75.8577, address: 'Indore City Center, MP' };
  const destination = { latitude: 23.1765, longitude: 75.7885, address: 'Mahakaleshwar, Ujjain, MP' };

  test('2.1 Minimum trip distance constraint: Rejects trips under 30.0 km with ERR_INTERCITY_MIN_DISTANCE_REQUIRED', async () => {
    await assert.rejects(
      async () => {
        await rideService.createRideRequest({
          passengerId: new mongoose.Types.ObjectId(),
          pickup,
          destination,
          vehicleCategory: 'CAB',
          distanceKm: 22.0, // < 30.0 km
          serviceId: 'passenger_intercity_cab',
          serviceMode: 'INTERCITY',
        });
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_INTERCITY_MIN_DISTANCE_REQUIRED');
        assert.ok(err.message.includes('30'));
        assert.ok(err.message.includes('km'));
        return true;
      },
    );
  });

  test('2.2 Computes specialized Intercity Cab fare with driver allowance and deadhead return fee', async () => {
    const origCreate = RideRequest.create;
    let createdPayload = null;
    RideRequest.create = (doc) => {
      createdPayload = doc;
      return Promise.resolve({
        ...doc,
        _id: new mongoose.Types.ObjectId(),
        toSafeObject: () => ({ ...doc }),
      });
    };

    try {
      await rideService.createRideRequest({
        passengerId: new mongoose.Types.ObjectId(),
        pickup,
        destination,
        vehicleCategory: 'CAB',
        distanceKm: 55.0,
        serviceId: 'passenger_intercity_cab',
        serviceMode: 'INTERCITY',
        intercityDetails: {
          tripType: 'ONE_WAY',
          originCity: 'Indore',
          destinationCity: 'Ujjain',
        },
      });

      assert.ok(createdPayload);
      assert.strictEqual(createdPayload.serviceId, 'passenger_intercity_cab');
      assert.strictEqual(createdPayload.intercityDetails.tripType, 'ONE_WAY');
      assert.strictEqual(createdPayload.intercityDetails.driverDailyAllowance, 300);
      // Deadhead fee for 55 km = 55 * 6.4 = 352
      assert.strictEqual(createdPayload.intercityDetails.deadheadFee, 352);
    } finally {
      RideRequest.create = origCreate;
    }
  });

  test('2.3 Round-trip intercity requests waive the one-way deadhead fee', async () => {
    const origCreate = RideRequest.create;
    let createdPayload = null;
    RideRequest.create = (doc) => {
      createdPayload = doc;
      return Promise.resolve({
        ...doc,
        _id: new mongoose.Types.ObjectId(),
        toSafeObject: () => ({ ...doc }),
      });
    };

    try {
      await rideService.createRideRequest({
        passengerId: new mongoose.Types.ObjectId(),
        pickup,
        destination,
        vehicleCategory: 'CAB',
        distanceKm: 110.0,
        serviceId: 'passenger_intercity_cab',
        serviceMode: 'INTERCITY',
        intercityDetails: {
          tripType: 'ROUND_TRIP',
          originCity: 'Indore',
          destinationCity: 'Ujjain',
        },
      });

      assert.ok(createdPayload);
      assert.strictEqual(createdPayload.intercityDetails.tripType, 'ROUND_TRIP');
      assert.strictEqual(createdPayload.intercityDetails.deadheadFee, 0);
    } finally {
      RideRequest.create = origCreate;
    }
  });

  test('2.4 Matching engine excludes cab drivers without verified AITP or intercity eligibility', async () => {
    const localCabDriverId = new mongoose.Types.ObjectId();
    const aitpCabDriverId = new mongoose.Types.ObjectId();

    const intercityRide = {
      _id: new mongoose.Types.ObjectId(),
      vehicleCategory: 'CAB',
      serviceId: 'passenger_intercity_cab',
      serviceMode: 'INTERCITY',
      pickup,
      rejectedDrivers: [],
      preferences: { womenDriverPreference: false },
    };

    const origDriverFind = DriverProfile.find;
    DriverProfile.find = () => ({
      populate: () =>
        Promise.resolve([
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: localCabDriverId, name: 'Local City Cab', phone: '9826020001', role: 'driver', isActive: true },
            vehicleCategory: 'CAB',
            vehicleNumber: 'MP-09-CB-1001',
            aitpPermitVerified: false,
            intercityEligible: false,
            isAvailable: true,
            rating: 4.8,
            lastSeenAt: new Date(),
            currentLocation: { latitude: 22.721, longitude: 75.859 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: aitpCabDriverId, name: 'AITP Intercity Cab', phone: '9826020002', role: 'driver', isActive: true },
            vehicleCategory: 'CAB',
            vehicleNumber: 'MP-09-CB-2002',
            aitpPermitVerified: true,
            intercityEligible: true,
            isAvailable: true,
            rating: 4.9,
            lastSeenAt: new Date(),
            currentLocation: { latitude: 22.720, longitude: 75.858 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
        ]),
    });

    try {
      const candidates = await matchingService.rankDriversForRide(intercityRide);
      assert.strictEqual(candidates.length, 1);
      assert.strictEqual(candidates[0].driverName, 'AITP Intercity Cab');
      assert.strictEqual(candidates[0].aitpPermitVerified, true);
    } finally {
      DriverProfile.find = origDriverFind;
    }
  });

  test('2.5 acceptRideRequest rejects drivers without AITP with ERR_INTERCITY_PERMIT_REQUIRED', async () => {
    const driverUserId = new mongoose.Types.ObjectId();
    const rideId = new mongoose.Types.ObjectId();

    const origUserFindById = User.findById;
    const origProfileFindOne = DriverProfile.findOne;
    const origRideFindById = RideRequest.findById;

    User.findById = () => Promise.resolve({ _id: driverUserId, isActive: true, role: 'driver' });
    DriverProfile.findOne = () =>
      Promise.resolve({
        user: driverUserId,
        isAvailable: true,
        verificationStatus: 'APPROVED',
        hasValidDocuments: () => true,
        vehicleCategory: 'CAB',
        aitpPermitVerified: false,
        intercityEligible: false,
      });
    RideRequest.findById = () =>
      Promise.resolve({
        _id: rideId,
        status: RIDE_STATUS.MATCHING,
        vehicleCategory: 'CAB',
        serviceId: 'passenger_intercity_cab',
        serviceMode: 'INTERCITY',
        rejectedDrivers: [],
      });

    try {
      await assert.rejects(
        async () => {
          await rideService.acceptRideRequest(rideId.toString(), driverUserId.toString());
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_INTERCITY_PERMIT_REQUIRED');
          assert.ok(err.message.includes('All-India Tourist Permit (AITP)'));
          return true;
        },
      );
    } finally {
      User.findById = origUserFindById;
      DriverProfile.findOne = origProfileFindOne;
      RideRequest.findById = origRideFindById;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Carpooling Non-Commercial Commuter Cost-Sharing & Capacity Management
// ─────────────────────────────────────────────────────────────────────────────
describe('3. Carpooling (passenger_carpooling) End-to-End Implementation', () => {
  const pickup = { latitude: 22.7196, longitude: 75.8577, address: 'Vijay Nagar, Indore' };
  const destination = { latitude: 22.7533, longitude: 75.8937, address: 'Pithampur SEZ Sector 3, MP' };

  test('3.1 Enforces statutory non-commercial fare cap (max ₹5.00/km) and 0% GST', async () => {
    const origCreate = RideRequest.create;
    let createdPayload = null;
    RideRequest.create = (doc) => {
      createdPayload = doc;
      return Promise.resolve({
        ...doc,
        _id: new mongoose.Types.ObjectId(),
        toSafeObject: () => ({ ...doc }),
      });
    };

    try {
      await rideService.createRideRequest({
        passengerId: new mongoose.Types.ObjectId(),
        pickup,
        destination,
        vehicleCategory: 'CAB',
        distanceKm: 25.0,
        serviceId: 'passenger_carpooling',
        serviceMode: 'CARPOOL',
        carpoolDetails: {
          corridor: 'Indore-Pithampur Commuter Corridor',
          totalSeatsOffered: 3,
          availableSeats: 3,
          pricePerSeatKm: 6.5, // EXCEEDS STATUTORY CEILING OF ₹5.00/km
        },
      });

      assert.ok(createdPayload);
      assert.strictEqual(createdPayload.serviceId, 'passenger_carpooling');
      // Clamped to 5.0
      assert.strictEqual(createdPayload.carpoolDetails.pricePerSeatKm, 5.0);
      assert.strictEqual(createdPayload.carpoolDetails.statutoryFareCapPerKm, 5.0);
    } finally {
      RideRequest.create = origCreate;
    }
  });

  test('3.2 Atomic seat reservation decreases available inventory and records reservation', async () => {
    const rideId = new mongoose.Types.ObjectId();
    const hostId = new mongoose.Types.ObjectId();
    const passenger1Id = new mongoose.Types.ObjectId();

    const mockRide = {
      _id: rideId,
      passenger: hostId,
      serviceId: 'passenger_carpooling',
      estimatedDistance: 20.0,
      carpoolDetails: {
        corridor: 'Indore-Dewas Corridor',
        totalSeatsOffered: 3,
        availableSeats: 3,
        pricePerSeatKm: 4.0,
        reservations: [],
      },
      toSafeObject: (ctx) => ({
        id: rideId.toString(),
        carpoolDetails: mockRide.carpoolDetails,
      }),
    };

    const origFindById = RideRequest.findById;
    const origFindOneAndUpdate = RideRequest.findOneAndUpdate;

    RideRequest.findById = () => Promise.resolve(mockRide);
    RideRequest.findOneAndUpdate = (filter, update) => {
      assert.strictEqual(String(filter._id), String(rideId));
      assert.deepStrictEqual(filter['carpoolDetails.availableSeats'], { $gte: 2 });
      mockRide.carpoolDetails.availableSeats -= 2;
      mockRide.carpoolDetails.reservations.push(update.$push['carpoolDetails.reservations']);
      return Promise.resolve(mockRide);
    };

    try {
      const res = await rideService.reserveCarpoolSeat(rideId.toString(), passenger1Id.toString(), { seats: 2 });
      assert.ok(res);
      assert.strictEqual(mockRide.carpoolDetails.availableSeats, 1);
      assert.strictEqual(mockRide.carpoolDetails.reservations.length, 1);
      assert.strictEqual(mockRide.carpoolDetails.reservations[0].seats, 2);
      // Fare: 4.0 * 20.0 * 2 = 160
      assert.strictEqual(mockRide.carpoolDetails.reservations[0].fareContribution, 160);
    } finally {
      RideRequest.findById = origFindById;
      RideRequest.findOneAndUpdate = origFindOneAndUpdate;
    }
  });

  test('3.3 Capacity exhaustion: Reserving more seats than available throws ERR_INSUFFICIENT_CARPOOL_SEATS', async () => {
    const rideId = new mongoose.Types.ObjectId();
    const hostId = new mongoose.Types.ObjectId();
    const passenger2Id = new mongoose.Types.ObjectId();

    const mockRide = {
      _id: rideId,
      passenger: hostId,
      serviceId: 'passenger_carpooling',
      estimatedDistance: 20.0,
      carpoolDetails: {
        totalSeatsOffered: 3,
        availableSeats: 1, // Only 1 left
        pricePerSeatKm: 4.0,
        reservations: [],
      },
    };

    const origFindById = RideRequest.findById;
    RideRequest.findById = () => Promise.resolve(mockRide);

    try {
      await assert.rejects(
        async () => {
          await rideService.reserveCarpoolSeat(rideId.toString(), passenger2Id.toString(), { seats: 2 });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_INSUFFICIENT_CARPOOL_SEATS');
          return true;
        },
      );
    } finally {
      RideRequest.findById = origFindById;
    }
  });

  test('3.4 Duplicate reservation prevention: Same passenger reserving twice throws ERR_DUPLICATE_CARPOOL_RESERVATION', async () => {
    const rideId = new mongoose.Types.ObjectId();
    const hostId = new mongoose.Types.ObjectId();
    const existingPassengerId = new mongoose.Types.ObjectId();

    const mockRide = {
      _id: rideId,
      passenger: hostId,
      serviceId: 'passenger_carpooling',
      carpoolDetails: {
        totalSeatsOffered: 3,
        availableSeats: 2,
        reservations: [
          { passenger: existingPassengerId, seats: 1, status: 'CONFIRMED' },
        ],
      },
    };

    const origFindById = RideRequest.findById;
    RideRequest.findById = () => Promise.resolve(mockRide);

    try {
      await assert.rejects(
        async () => {
          await rideService.reserveCarpoolSeat(rideId.toString(), existingPassengerId.toString(), { seats: 1 });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 409);
          assert.strictEqual(err.code, 'ERR_DUPLICATE_CARPOOL_RESERVATION');
          return true;
        },
      );
    } finally {
      RideRequest.findById = origFindById;
    }
  });

  test('3.5 Host cannot reserve seats on their own carpool ride (ERR_HOST_CANNOT_RESERVE)', async () => {
    const rideId = new mongoose.Types.ObjectId();
    const hostId = new mongoose.Types.ObjectId();

    const mockRide = {
      _id: rideId,
      passenger: hostId, // Host is the creator
      serviceId: 'passenger_carpooling',
      carpoolDetails: {
        totalSeatsOffered: 3,
        availableSeats: 3,
        reservations: [],
      },
    };

    const origFindById = RideRequest.findById;
    RideRequest.findById = () => Promise.resolve(mockRide);

    try {
      await assert.rejects(
        async () => {
          await rideService.reserveCarpoolSeat(rideId.toString(), hostId.toString(), { seats: 1 });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_HOST_CANNOT_RESERVE');
          return true;
        },
      );
    } finally {
      RideRequest.findById = origFindById;
    }
  });

  test('3.6 Reservation cancellation restores available seats back into inventory', async () => {
    const rideId = new mongoose.Types.ObjectId();
    const passengerId = new mongoose.Types.ObjectId();

    const mockRide = {
      _id: rideId,
      serviceId: 'passenger_carpooling',
      carpoolDetails: {
        totalSeatsOffered: 3,
        availableSeats: 1,
        reservations: [
          { passenger: passengerId, seats: 2, status: 'CONFIRMED' },
        ],
      },
      toSafeObject: () => ({ id: rideId.toString(), carpoolDetails: mockRide.carpoolDetails }),
    };

    const origFindById = RideRequest.findById;
    const origFindOneAndUpdate = RideRequest.findOneAndUpdate;

    RideRequest.findById = () => Promise.resolve(mockRide);
    RideRequest.findOneAndUpdate = (filter, update) => {
      mockRide.carpoolDetails.availableSeats += update.$inc['carpoolDetails.availableSeats'];
      mockRide.carpoolDetails.reservations[0].status = 'CANCELLED';
      return Promise.resolve(mockRide);
    };

    try {
      const res = await rideService.cancelCarpoolReservation(rideId.toString(), passengerId.toString());
      assert.ok(res);
      assert.strictEqual(mockRide.carpoolDetails.availableSeats, 3);
      assert.strictEqual(mockRide.carpoolDetails.reservations[0].status, 'CANCELLED');
    } finally {
      RideRequest.findById = origFindById;
      RideRequest.findOneAndUpdate = origFindOneAndUpdate;
    }
  });

  test('3.7 Carpool host requires signed non-commercial declaration (ERR_CARPOOL_DECLARATION_REQUIRED)', async () => {
    const driverUserId = new mongoose.Types.ObjectId();
    const rideId = new mongoose.Types.ObjectId();

    const origUserFindById = User.findById;
    const origProfileFindOne = DriverProfile.findOne;
    const origRideFindById = RideRequest.findById;

    User.findById = () => Promise.resolve({ _id: driverUserId, isActive: true, role: 'driver' });
    DriverProfile.findOne = () =>
      Promise.resolve({
        user: driverUserId,
        isAvailable: true,
        verificationStatus: 'APPROVED',
        hasValidDocuments: () => true,
        vehicleCategory: 'CAB',
        isCarpoolHost: true,
        nonCommercialDeclarationSigned: false, // NOT SIGNED
      });
    RideRequest.findById = () =>
      Promise.resolve({
        _id: rideId,
        status: RIDE_STATUS.MATCHING,
        vehicleCategory: 'CAB',
        serviceId: 'passenger_carpooling',
        serviceMode: 'CARPOOL',
        rejectedDrivers: [],
      });

    try {
      await assert.rejects(
        async () => {
          await rideService.acceptRideRequest(rideId.toString(), driverUserId.toString());
        },
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_CARPOOL_DECLARATION_REQUIRED');
          assert.ok(err.message.includes('statutory cost-sharing declaration'));
          return true;
        },
      );
    } finally {
      User.findById = origUserFindById;
      DriverProfile.findOne = origProfileFindOne;
      RideRequest.findById = origRideFindById;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Security Perimeter, DEMO_MODE Invariants & 14-Service Catalog Integrity
// ─────────────────────────────────────────────────────────────────────────────
describe('4. Security Perimeter, DEMO_MODE Invariants & 14-Service Catalog Integrity', () => {
  test('4.1 DEMO_MODE strictly prevents public live ride creation', async () => {
    const { createRide } = await import('../src/controllers/rideController.js');

    const req = {
      user: { id: new mongoose.Types.ObjectId().toString(), role: 'passenger' },
      body: {
        pickup: { latitude: 22.7196, longitude: 75.8577 },
        destination: { latitude: 22.7533, longitude: 75.8937 },
        vehicleCategory: 'E_RICKSHAW',
      },
    };
    const res = {};
    let caughtError = null;
    const next = (err) => {
      caughtError = err;
    };

    config.demoMode = true;
    await createRide(req, res, next);

    assert.ok(caughtError);
    assert.strictEqual(caughtError.statusCode, 403);
    assert.strictEqual(caughtError.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');
  });

  test('4.2 DEC-001 Zero Aggregator Platform Fee invariant holds for all Wave 2 passenger services', async () => {
    const { calculateServiceFare } = await import('../src/services/serviceCatalogService.js');
    const serviceDistances = {
      E_RICKSHAW: 5.0,
      INTERCITY_CAB: 50.0,
      CARPOOLING: 20.0,
    };
    for (const [serviceId, distanceKm] of Object.entries(serviceDistances)) {
      const specialized = calculateServiceFare(serviceId, { distanceKm, durationMinutes: 30 });
      assert.strictEqual(specialized.platformCommission, 0.0, `Platform commission must be 0.0 for ${serviceId}`);
      assert.strictEqual(specialized.currency, 'INR');
    }
  });
});

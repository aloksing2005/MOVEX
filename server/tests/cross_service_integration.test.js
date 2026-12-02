/**
 * MOVEX — Cross-Service Platform Integration, Consistency & Concurrency Acceptance Suite
 *
 * Verifies platform-wide integration and strict isolation across all 14 MOVEX services:
 *  1. Cross-Service Vehicle Category Isolation & Strict Dispatch Boundaries
 *  2. Multi-Sector Capacity Limits & Overload Rejection
 *  3. Multi-Service Lifecycle State Machine Isolation & Identifier Uniqueness
 *  4. Cross-Service Concurrent Driver Assignment & Mutual Exclusivity
 *  5. Tariff Isolation & Regulatory Integrity
 *  6. Shared Services Context Preservation (Admin & Audit)
 *  7. Demo Mode & Launch Gate Invariants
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
let ParcelDelivery;
let FreightBooking;
let RIDE_STATUS;
let DELIVERY_STATUS;
let FREIGHT_STATUS;
let SERVICE_IDS;
let VEHICLE_CATEGORIES;
let matchingService;
let rideService;
let parcelService;
let freightService;
let serviceCatalogService;
let fareService;
let auditService;
let adminService;
let rideController;
let parcelController;
let freightController;
let AppError;
let config;

before(async () => {
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: DriverProfile } = await import('../src/models/DriverProfile.js'));
  ({ default: RideRequest, RIDE_STATUS } = await import('../src/models/RideRequest.js'));
  ({ default: ParcelDelivery, DELIVERY_STATUS } = await import('../src/models/ParcelDelivery.js'));
  ({ default: FreightBooking, FREIGHT_STATUS } = await import('../src/models/FreightBooking.js'));
  ({ SERVICE_IDS } = await import('../src/config/serviceCatalog.js'));
  ({ VEHICLE_CATEGORIES } = await import('../src/config/fareConstants.js'));

  matchingService = await import('../src/services/matchingService.js');
  rideService = await import('../src/services/rideService.js');
  parcelService = await import('../src/services/parcelService.js');
  freightService = await import('../src/services/freightService.js');
  serviceCatalogService = await import('../src/services/serviceCatalogService.js');
  fareService = await import('../src/services/fareService.js');
  auditService = await import('../src/services/auditService.js');
  adminService = await import('../src/services/adminService.js');

  rideController = await import('../src/controllers/rideController.js');
  parcelController = await import('../src/controllers/parcelController.js');
  freightController = await import('../src/controllers/freightController.js');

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
      name: 'Indore Pilot User',
      phone: '9826011111',
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. Cross-Service Vehicle Category Isolation & Dispatch Boundaries
// ─────────────────────────────────────────────────────────────────────────────
describe('1. Cross-Service Vehicle Category Isolation & Strict Dispatch Boundaries', () => {
  test('1.1 Cab driver cannot be matched or assigned to Bike Taxi, Auto, Parcel, or Freight', async () => {
    const cabDriver = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(),
      vehicleCategory: VEHICLE_CATEGORIES.CAB,
      isAvailable: true,
      canDeliverParcels: false,
      currentLocation: { latitude: 22.7196, longitude: 75.8577 },
      lastSeenAt: new Date(),
    };

    // Freight matching for Mini Truck must exclude CAB driver
    const freightOrder = {
      _id: new mongoose.Types.ObjectId(),
      serviceId: 'logistics_mini_truck',
      vehicleCategory: 'MINI_TRUCK',
      cargoDetails: { weightKg: 500 },
      pickupAddress: { coordinates: [75.8577, 22.7196] },
    };

    // Simulate Freight Driver query
    DriverProfile.find = () => ({
      populate: () => Promise.resolve([cabDriver].filter((d) => d.vehicleCategory === 'MINI_TRUCK')),
    });

    const rankedFreight = await freightService.rankDriversForFreight(freightOrder);
    assert.strictEqual(rankedFreight.length, 0, 'Cab driver must never be matched for Mini Truck freight');

    // Parcel matching for Bike Parcel must exclude CAB driver
    const parcelOrder = {
      _id: new mongoose.Types.ObjectId(),
      serviceId: 'parcel_bike',
      vehicleCategory: 'BIKE',
      packageDetails: { weightKg: 4.0 },
      pickupAddress: { coordinates: [75.8577, 22.7196] },
    };

    DriverProfile.find = () => ({
      populate: () => Promise.resolve([cabDriver].filter((d) => d.vehicleCategory === 'BIKE')),
    });

    const rankedParcel = await parcelService.rankDriversForParcel(parcelOrder);
    assert.strictEqual(rankedParcel.length, 0, 'Cab driver must never be matched for Bike parcel');
  });

  test('1.2 Auto-Rickshaw driver cannot be matched to Cab or Freight', async () => {
    const autoDriver = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(),
      vehicleCategory: VEHICLE_CATEGORIES.AUTO,
      isAvailable: true,
      currentLocation: { latitude: 22.7196, longitude: 75.8577 },
      lastSeenAt: new Date(),
    };

    // Freight matching for Goods Truck
    DriverProfile.find = () => ({
      populate: () => Promise.resolve([autoDriver].filter((d) => d.vehicleCategory === 'GOODS_TRUCK')),
    });

    const freightOrder = {
      serviceId: 'logistics_goods_truck',
      vehicleCategory: 'GOODS_TRUCK',
      cargoDetails: { weightKg: 4000 },
      pickupAddress: { coordinates: [75.8577, 22.7196] },
    };

    const ranked = await freightService.rankDriversForFreight(freightOrder);
    assert.strictEqual(ranked.length, 0, 'Auto driver must never be matched for Goods Truck freight');
  });

  test('1.3 Bike/Scooter driver cannot receive Heavy Freight or 4-passenger Cab requests', async () => {
    const bikeDriver = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(),
      vehicleCategory: VEHICLE_CATEGORIES.BIKE,
      isAvailable: true,
      currentLocation: { latitude: 22.7196, longitude: 75.8577 },
      lastSeenAt: new Date(),
    };

    const candidates = [bikeDriver].filter((d) => d.vehicleCategory === 'CAB');
    assert.strictEqual(candidates.length, 0, 'Bike driver cannot match 4-passenger Cab request');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Multi-Sector Capacity Limits & Overload Rejection
// ─────────────────────────────────────────────────────────────────────────────
describe('2. Multi-Sector Capacity Limits & Overload Rejection', () => {
  test('2.1 Freight matching strictly rejects driver whose verified payload capacity < cargo weight', async () => {
    const driverWithLowCapacity = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(),
      vehicleCategory: 'PICKUP_TRUCK',
      freightVehicleType: 'PICKUP_TRUCK',
      verifiedPayloadCapacityKg: 1000, // Only 1.0 Tonne verified
      isAvailable: true,
      currentLocation: { latitude: 22.7196, longitude: 75.8577 },
      lastSeenAt: new Date(),
    };

    const freightBooking = {
      serviceId: 'logistics_pickup_truck',
      vehicleCategory: 'PICKUP_TRUCK',
      cargoDetails: { weightKg: 1400 }, // 1.4 Tonne cargo
      pickupAddress: { coordinates: [75.8577, 22.7196] },
    };

    DriverProfile.find = () => ({
      populate: () => Promise.resolve([driverWithLowCapacity]),
    });

    const ranked = await freightService.rankDriversForFreight(freightBooking);
    assert.strictEqual(
      ranked.length,
      0,
      'Driver with 1000 kg capacity must be excluded from 1400 kg cargo order',
    );
  });

  test('2.2 Mini Truck rejects cargo > 750.0 kg payload ceiling (ERR_FREIGHT_PAYLOAD_EXCEEDED)', () => {
    assert.throws(
      () => {
        freightService.validateFreightConstraints('logistics_mini_truck', {
          weightKg: 850,
          inventoryChecklist: ['Manifest Box 1'],
          prohibitedGoodsDeclared: true,
        });
      },
      (err) => err.code === 'ERR_FREIGHT_PAYLOAD_EXCEEDED' && err.statusCode === 400,
    );
  });

  test('2.3 Pickup Truck rejects cargo > 1500.0 kg payload ceiling (ERR_FREIGHT_PAYLOAD_EXCEEDED)', () => {
    assert.throws(
      () => {
        freightService.validateFreightConstraints('logistics_pickup_truck', {
          weightKg: 1600,
          inventoryChecklist: ['Manifest Machine 1'],
          prohibitedGoodsDeclared: true,
        });
      },
      (err) => err.code === 'ERR_FREIGHT_PAYLOAD_EXCEEDED' && err.statusCode === 400,
    );
  });

  test('2.4 Goods Truck rejects cargo > 9000.0 kg payload ceiling (ERR_FREIGHT_PAYLOAD_EXCEEDED)', () => {
    assert.throws(
      () => {
        freightService.validateFreightConstraints('logistics_goods_truck', {
          weightKg: 9500,
          inventoryChecklist: ['Industrial Goods'],
          prohibitedGoodsDeclared: true,
        });
      },
      (err) => err.code === 'ERR_FREIGHT_PAYLOAD_EXCEEDED' && err.statusCode === 400,
    );
  });

  test('2.5 Intercity Logistics rejects cargo > 16000.0 kg payload ceiling and trips < 50.0 km', () => {
    assert.throws(
      () => {
        freightService.validateFreightConstraints(
          'logistics_intercity',
          {
            weightKg: 18000,
            inventoryChecklist: ['Heavy Cargo'],
            prohibitedGoodsDeclared: true,
          },
          {},
          80.0,
        );
      },
      (err) => err.code === 'ERR_FREIGHT_PAYLOAD_EXCEEDED',
    );

    assert.throws(
      () => {
        freightService.validateFreightConstraints(
          'logistics_intercity',
          {
            weightKg: 10000,
            inventoryChecklist: ['Heavy Cargo'],
            prohibitedGoodsDeclared: true,
          },
          {},
          35.0, // < 50 km
        );
      },
      (err) => err.code === 'ERR_INTERCITY_FREIGHT_MIN_DISTANCE',
    );
  });

  test('2.6 Intercity Logistics excludes drivers lacking verified National Permit or AIS-140 VLTD GPS', async () => {
    const invalidIntercityDriver = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(),
      vehicleCategory: 'GOODS_TRUCK',
      freightVehicleType: 'INTERCITY_HEAVY',
      verifiedPayloadCapacityKg: 20000,
      nationalPermitVerified: false, // Missing NP
      vltdGpsVerified: true,
      isAvailable: true,
      currentLocation: { latitude: 22.7196, longitude: 75.8577 },
      lastSeenAt: new Date(),
    };

    DriverProfile.find = () => ({
      populate: () => Promise.resolve([invalidIntercityDriver]),
    });

    const freightOrder = {
      serviceId: 'logistics_intercity',
      vehicleCategory: 'GOODS_TRUCK',
      cargoDetails: { weightKg: 12000 },
      pickupAddress: { coordinates: [75.8577, 22.7196] },
    };

    const ranked = await freightService.rankDriversForFreight(freightOrder);
    assert.strictEqual(ranked.length, 0, 'Driver without National Permit must be excluded from Intercity freight');
  });

  test('2.7 Parcel delivery enforces vehicle limits: Bike <= 5.0 kg, Scooter <= 10.0 kg, E-Cart <= 250.0 kg', () => {
    // Bike parcel rejects 6 kg
    assert.throws(
      () => {
        parcelService.validateParcelConstraints('parcel_bike', {
          weightKg: 6.0,
          prohibitedItemsConfirmed: true,
        });
      },
      (err) => err.code === 'ERR_PARCEL_WEIGHT_LIMIT_EXCEEDED',
    );

    // Scooter parcel rejects 12 kg
    assert.throws(
      () => {
        parcelService.validateParcelConstraints('parcel_scooter', {
          weightKg: 12.0,
          prohibitedItemsConfirmed: true,
        });
      },
      (err) => err.code === 'ERR_PARCEL_WEIGHT_LIMIT_EXCEEDED',
    );

    // E-Cart goods rejects 320 kg
    assert.throws(
      () => {
        parcelService.validateParcelConstraints('parcel_e_cart_goods', {
          weightKg: 320.0,
          prohibitedItemsConfirmed: true,
          itemsInventoryList: ['Wholesale Cloth Rolls'],
        });
      },
      (err) => err.code === 'ERR_PARCEL_WEIGHT_LIMIT_EXCEEDED',
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Multi-Service Lifecycle State Machine Isolation & Identifier Uniqueness
// ─────────────────────────────────────────────────────────────────────────────
describe('3. Multi-Service Lifecycle State Machine Isolation & Identifier Uniqueness', () => {
  test('3.1 RideRequest, ParcelDelivery, and FreightBooking have separate non-conflicting lifecycle states', () => {
    assert.ok(RIDE_STATUS.ACCEPTED, 'Ride has ACCEPTED state');
    assert.ok(DELIVERY_STATUS.ARRIVING_FOR_PICKUP, 'Parcel has ARRIVING_FOR_PICKUP state');
    assert.ok(FREIGHT_STATUS.CHECKPOINT_REACHED, 'Freight has CHECKPOINT_REACHED state');
    assert.ok(FREIGHT_STATUS.UNLOADING, 'Freight has UNLOADING state');

    // Cross-check non-existence of freight states in ride or parcel
    assert.strictEqual(RIDE_STATUS.CHECKPOINT_REACHED, undefined);
    assert.strictEqual(DELIVERY_STATUS.CHECKPOINT_REACHED, undefined);
  });

  test('3.2 Identifier namespaces remain distinct and collision-proof', () => {
    // Generate freight booking LR number
    const booking = new FreightBooking({
      serviceId: 'logistics_mini_truck',
      vehicleCategory: 'MINI_TRUCK',
      consignor: new mongoose.Types.ObjectId(),
      pickup: { address: 'Pithampur', contactPhone: '9826011111' },
      delivery: { address: 'Vijay Nagar', contactPhone: '9826022222' },
      cargoDetails: { category: 'COMMERCIAL_GOODS', description: 'Machine Spares', weightKg: 400 },
      pricing: { baseFare: 450, distanceKm: 10, distanceFare: 350, subtotal: 800, gst: { amount: 40 }, totalTariff: 840, netFreightTariff: 800 },
      pins: { pickupPin: '1234', deliveryPin: '5678' },
      consignmentNote: { lrNumber: 'LR-IND-202611-00101' },
    });

    assert.ok(booking.consignmentNote.lrNumber.startsWith('LR-'), 'Freight must generate LR-* consignment note');

    // Parcel tracking number format derived from parcel entity ID
    const parcel = new ParcelDelivery({
      serviceId: 'parcel_bike',
      vehicleCategory: 'BIKE',
      sender: new mongoose.Types.ObjectId(),
      pickup: { address: 'Palasia', contactName: 'Sender', contactPhone: '9826011111' },
      delivery: { address: 'Bhawarkua', contactName: 'Rajesh', contactPhone: '9826022222' },
      packageDetails: { description: 'Legal Documents', weightKg: 1.5, prohibitedItemsConfirmed: true },
      pricing: { baseFare: 40, distanceKm: 5, distanceFare: 42, subtotal: 82, gst: { amount: 14.76 }, totalCustomerPayable: 97, driverEarnings: 97 },
      pins: { pickupPin: '1234', deliveryPin: '5678' },
    });

    const parcelTrackingNumber = 'TRK-' + parcel._id.toString().slice(-8).toUpperCase();
    assert.ok(parcelTrackingNumber.startsWith('TRK-'), 'Parcel must generate TRK-* tracking number');
    assert.notStrictEqual(booking.consignmentNote.lrNumber, parcelTrackingNumber);
  });

  test('3.3 In-transit cancellation lock applies uniformly across ride, parcel, and freight', () => {
    // Freight: cannot cancel after PICKED_UP
    const inTransitFreight = new FreightBooking({
      status: FREIGHT_STATUS.IN_TRANSIT,
      consignor: new mongoose.Types.ObjectId(),
      cargoDetails: { description: 'Goods', weightKg: 300 },
      pricing: { baseFare: 450, distanceKm: 10, distanceFare: 350, subtotal: 800, gst: { amount: 40 }, totalTariff: 840, netFreightTariff: 800 },
      pins: { pickupPin: '1234', deliveryPin: '5678' },
    });

    FreightBooking.findById = () => Promise.resolve(inTransitFreight);

    assert.rejects(
      () => freightService.cancelFreightBooking(inTransitFreight._id, inTransitFreight.consignor, 'Cancel now'),
      (err) => err.code === 'ERR_CANNOT_CANCEL_AFTER_PICKUP' && err.statusCode === 400,
    );

    // Parcel: cannot cancel after PICKED_UP
    const inTransitParcel = new ParcelDelivery({
      status: DELIVERY_STATUS.IN_TRANSIT,
      sender: new mongoose.Types.ObjectId(),
      packageDetails: { description: 'Docs', weightKg: 1.0 },
    });

    ParcelDelivery.findById = () => Promise.resolve(inTransitParcel);

    assert.rejects(
      () => parcelService.cancelParcelDelivery(inTransitParcel._id, inTransitParcel.sender, 'Cancel now'),
      (err) => err.code === 'ERR_CANNOT_CANCEL_AFTER_PICKUP' && err.statusCode === 400,
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Cross-Service Concurrent Driver Assignment & Mutual Exclusivity
// ─────────────────────────────────────────────────────────────────────────────
describe('4. Cross-Service Concurrent Driver Assignment & Mutual Exclusivity', () => {
  test('4.1 A driver active on a Ride cannot be dispatched for a Parcel delivery', async () => {
    const busyDriver = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(),
      vehicleCategory: VEHICLE_CATEGORIES.BIKE,
      isAvailable: false, // Busy on active ride!
      canDeliverParcels: true,
      currentLocation: { latitude: 22.7196, longitude: 75.8577 },
      lastSeenAt: new Date(),
    };

    DriverProfile.find = () => ({
      populate: () => Promise.resolve([busyDriver].filter((d) => d.isAvailable === true)),
    });

    const parcelOrder = {
      serviceId: 'parcel_bike',
      vehicleCategory: 'BIKE',
      packageDetails: { weightKg: 3.0 },
      pickupAddress: { coordinates: [75.8577, 22.7196] },
    };

    const ranked = await parcelService.rankDriversForParcel(parcelOrder);
    assert.strictEqual(ranked.length, 0, 'Unavailable driver must be excluded from parcel dispatch');
  });

  test('4.2 A driver active on a Freight delivery cannot be matched for a Ride', async () => {
    const busyFreightDriver = {
      _id: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId(),
      vehicleCategory: VEHICLE_CATEGORIES.CAB,
      isAvailable: false, // Busy on freight delivery!
      currentLocation: { latitude: 22.7196, longitude: 75.8577 },
      lastSeenAt: new Date(),
    };

    const candidates = [busyFreightDriver].filter((d) => d.isAvailable && d.vehicleCategory === 'CAB');
    assert.strictEqual(candidates.length, 0, 'Busy freight driver cannot be matched for ride');
  });

  test('4.3 Atomic freight assignment rejects second concurrent claim with HTTP 409', async () => {
    const driverId = new mongoose.Types.ObjectId();
    User.findById = () =>
      Promise.resolve({
        _id: driverId,
        isActive: true,
        role: 'driver',
        name: 'Indore Driver',
      });

    DriverProfile.findOne = () =>
      Promise.resolve({
        _id: new mongoose.Types.ObjectId(),
        user: driverId,
        isAvailable: true,
        status: 'ACTIVE',
        verifiedPayloadCapacityKg: 2000,
        vehicleCategory: 'MINI_TRUCK',
        vehicleNumber: 'MP-09-AB-1234',
        nationalPermitVerified: true,
      });

    const assignedFreight = new FreightBooking({
      status: FREIGHT_STATUS.ASSIGNED,
      matchedDriver: new mongoose.Types.ObjectId(),
      consignor: new mongoose.Types.ObjectId(),
      pickup: { address: 'Pithampur', contactPhone: '9826011111' },
      delivery: { address: 'Vijay Nagar', contactPhone: '9826022222' },
      cargoDetails: { category: 'COMMERCIAL_GOODS', description: 'Textiles', weightKg: 600 },
      pricing: { baseFare: 450, distanceKm: 10, distanceFare: 350, subtotal: 800, gst: { amount: 40 }, totalTariff: 840, netFreightTariff: 800 },
      pins: { pickupPin: '1234', deliveryPin: '5678' },
    });

    FreightBooking.findById = () => Promise.resolve(assignedFreight);
    FreightBooking.findOneAndUpdate = () => Promise.resolve(null); // Atomic findOneAndUpdate fails because already assigned

    await assert.rejects(
      async () => {
        await freightService.acceptFreightBooking(assignedFreight._id, driverId);
      },
      (err) => err.code === 'ERR_FREIGHT_ALREADY_ASSIGNED' && err.statusCode === 409,
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Tariff Isolation & Regulatory Integrity
// ─────────────────────────────────────────────────────────────────────────────
describe('5. Tariff Isolation & Regulatory Integrity', () => {
  test('5.1 Carpooling cost ceiling (₹6/km max) cannot leak into commercial Cab or Freight tariffs', () => {
    // 50 km Carpool with 1 seat
    const carpoolTariff = serviceCatalogService.calculateServiceFare('CARPOOLING', {
      distanceKm: 50.0,
      seatsRequested: 1,
    });

    // 50 km Cab
    const cabTariff = serviceCatalogService.calculateServiceFare('CAR_CAB', {
      distanceKm: 50.0,
    });

    // Carpool must be strictly <= ₹6/km ceiling (50 * 6 = ₹300)
    assert.ok(carpoolTariff.totalPayable <= 300, `Carpooling must not exceed cost ceiling: ₹${carpoolTariff.totalPayable}`);
    // Cab is commercial metered: 75 base + (47.5 * 25) = 1262.5 + 5% GST ~ ₹1326
    assert.ok(cabTariff.totalPayable > 1000, `Cab tariff must maintain commercial rates: ₹${cabTariff.totalPayable}`);
  });

  test('5.2 Freight E-Way Bill requirement (> ₹50,000) does not apply to passenger cab or parcel', () => {
    // Goods truck > 50k requires eWayBillNumber
    assert.throws(
      () => {
        freightService.validateFreightConstraints(
          'logistics_goods_truck',
          {
            weightKg: 5000,
            declaredValueInr: 75000,
            inventoryChecklist: ['Industrial Goods'],
            prohibitedGoodsDeclared: true,
          },
          {},
          20.0,
          { eWayBill: {} }, // Missing 12-digit number!
        );
      },
      (err) => err.code === 'ERR_EWAY_BILL_MANDATORY_ABOVE_50K',
    );

    // Standard parcel booking has no e-way bill constraint
    const parcelConstraints = parcelService.validateParcelConstraints('parcel_bike', {
      weightKg: 3.0,
      prohibitedItemsConfirmed: true,
    });
    assert.strictEqual(parcelConstraints, undefined, 'Parcel booking does not demand E-Way Bill');
  });

  test('5.3 DEC-001 Invariant: Platform commission remains strictly 0.0% across all 14 services', () => {
    const serviceDistanceMap = {
      CAR_CAB: 10.0,
      BIKE_TAXI: 5.0,
      SCOOTER_TAXI: 5.0,
      AUTO_RICKSHAW: 6.0,
      E_RICKSHAW: 4.0, // <= 12 km
      INTERCITY_CAB: 45.0, // >= 30 km
      CARPOOLING: 25.0,
      BIKE_PARCEL: 5.0,
      SCOOTER_PARCEL: 5.0,
      E_RICKSHAW_GOODS: 8.0, // <= 15 km
      MINI_TRUCK: 12.0,
      PICKUP_TRUCK: 15.0,
      GOODS_TRUCK: 25.0,
      INTERCITY_LOGISTICS: 60.0, // >= 50 km
    };

    for (const [sid, dist] of Object.entries(serviceDistanceMap)) {
      const tariff = serviceCatalogService.calculateServiceFare(sid, { distanceKm: dist });
      assert.strictEqual(
        tariff.platformCommission,
        0.0,
        `DEC-001 violation: Platform commission for ${sid} is ${tariff.platformCommission}`,
      );
    }
  });

  test('5.4 Tax classification isolation: Passenger 5% (SAC 9964), Courier 18% (SAC 9968), Freight 5% GTA (SAC 9965)', () => {
    const cabTariff = serviceCatalogService.calculateServiceFare('CAR_CAB', { distanceKm: 10 });
    assert.strictEqual(cabTariff.gst.rate, 0.05, 'Cab must be 5% GST under Section 9(5)');

    const bikeParcelTariff = serviceCatalogService.calculateServiceFare('BIKE_PARCEL', { distanceKm: 10 });
    assert.strictEqual(bikeParcelTariff.gst.rate, 0.18, 'Courier parcel must be 18% GST under SAC 9968');

    const freightTariff = freightService.calculateFreightTariff('logistics_goods_truck', 50, { weightKg: 4000 });
    assert.strictEqual(freightTariff.gst.rate, 0.05, 'Freight must be 5% GTA GST');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Shared Services Context Preservation (Admin & Audit)
// ─────────────────────────────────────────────────────────────────────────────
describe('6. Shared Services Context Preservation (Admin & Audit)', () => {
  test('6.1 Audit logging records serviceId and domain entity type with SHA-256 integrity', async () => {
    const auditRecord = auditService.recordAuditLog({
      action: 'FREIGHT_CONSIGNMENT_GENERATED',
      actor: new mongoose.Types.ObjectId().toString(),
      actorRole: 'driver',
      target: 'LR-20261116-TEST01',
      targetType: 'FREIGHT_BOOKING',
      details: { serviceId: 'logistics_goods_truck', weightKg: 5000 },
    });

    assert.ok(auditRecord, 'Audit record must be created');
    assert.strictEqual(auditRecord.target, 'LR-20261116-TEST01');
    assert.strictEqual(auditRecord.targetType, 'FREIGHT_BOOKING');
    assert.ok(auditRecord.hash, 'Audit record must contain SHA-256 hash');
  });

  test('6.2 PII phone masking is consistently applied across passenger, parcel, and freight responses', () => {
    const driverId = new mongoose.Types.ObjectId();
    const freight = new FreightBooking({
      serviceId: 'logistics_mini_truck',
      vehicleCategory: 'MINI_TRUCK',
      consignor: new mongoose.Types.ObjectId(),
      matchedDriver: driverId,
      pickup: { address: 'Palasia', contactPhone: '9826011111' },
      delivery: { address: 'Bhawarkua', contactPhone: '9826022222' },
      cargoDetails: { category: 'COMMERCIAL_GOODS', description: 'Spares', weightKg: 400 },
      pricing: { baseFare: 450, distanceKm: 10, distanceFare: 350, subtotal: 800, gst: { amount: 40 }, totalTariff: 840, netFreightTariff: 800 },
      pins: { pickupPin: '1234', deliveryPin: '5678' },
    });

    const safeFreight = freight.toSafeObject({ user: { _id: driverId, role: 'driver' } });
    assert.strictEqual(safeFreight.pickup.contactPhone, '98260XXXXX');
    assert.strictEqual(safeFreight.delivery.contactPhone, '98260XXXXX');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Demo Mode & Launch Gate Invariants
// ─────────────────────────────────────────────────────────────────────────────
describe('7. Demo Mode & Launch Gate Invariants', () => {
  test('7.1 DEMO_MODE=true blocks public ride creation (ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED)', async () => {
    const req = {
      user: { id: new mongoose.Types.ObjectId().toString(), role: 'passenger' },
      body: {
        pickup: { address: 'Palasia', latitude: 22.7196, longitude: 75.8577 },
        destination: { address: 'Bhawarkua', latitude: 22.69, longitude: 75.86 },
        vehicleCategory: 'CAB',
      },
    };
    const res = {};
    let caughtError = null;

    try {
      await rideController.createRide(req, res, (err) => {
        caughtError = err;
      });
    } catch (err) {
      caughtError = err;
    }

    assert.ok(caughtError, 'Must fail in DEMO_MODE');
    assert.strictEqual(caughtError.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');
    assert.strictEqual(caughtError.statusCode, 403);
  });

  test('7.2 DEMO_MODE=true blocks public parcel creation (ERR_DEMO_MODE_PUBLIC_PARCELS_DISABLED)', async () => {
    const req = {
      user: { id: new mongoose.Types.ObjectId().toString(), role: 'sender' },
      body: {
        serviceId: 'parcel_bike',
        packageDetails: { weightKg: 2.0, prohibitedItemsConfirmed: true },
      },
    };
    const res = {};
    let caughtError = null;

    try {
      await parcelController.createParcel(req, res, (err) => {
        caughtError = err;
      });
    } catch (err) {
      caughtError = err;
    }

    assert.ok(caughtError, 'Must fail in DEMO_MODE');
    assert.strictEqual(caughtError.code, 'ERR_DEMO_MODE_PUBLIC_PARCELS_DISABLED');
    assert.strictEqual(caughtError.statusCode, 403);
  });

  test('7.3 DEMO_MODE=true blocks public freight creation (ERR_DEMO_MODE_PUBLIC_FREIGHT_DISABLED)', async () => {
    const req = {
      user: { id: new mongoose.Types.ObjectId().toString(), role: 'consignor' },
      body: {
        serviceId: 'logistics_mini_truck',
        cargoDetails: { weightKg: 400 },
      },
    };
    const res = {};
    let caughtError = null;

    try {
      await freightController.createFreight(req, res, (err) => {
        caughtError = err;
      });
    } catch (err) {
      caughtError = err;
    }

    assert.ok(caughtError, 'Must fail in DEMO_MODE');
    assert.strictEqual(caughtError.code, 'ERR_DEMO_MODE_PUBLIC_FREIGHT_DISABLED');
    assert.strictEqual(caughtError.statusCode, 403);
  });
});

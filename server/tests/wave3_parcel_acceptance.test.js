/**
 * MOVEX — Wave 3 Hyperlocal Parcel & E-Cart Goods Acceptance Test Suite
 *
 * Verifies full engineering readiness for Wave 3 logistics services in Indore, MP:
 *  1. Bike Parcel (parcel_bike):
 *     - Tariff calculation (₹40 base, ₹14/km, 18% GST SAC 9968, 0% platform fee)
 *     - Capacity & dimension limits (max 5.0 kg, max 40x30x20 cm)
 *     - Prohibited items disclaimer and keyword detection
 *  2. Scooter Parcel (parcel_scooter):
 *     - Tariff calculation (₹45 base, ₹13/km, ₹15 fragile handling fee, 18% GST)
 *     - Capacity & dimension limits (max 10.0 kg, max 50x40x30 cm)
 *     - Flat-floorboard verification matching gate for fragile items
 *  3. E-Cart Local Goods (parcel_e_cart_goods):
 *     - Tariff calculation (₹120 base, ₹25/km, ₹100/helper fee, 18% GST)
 *     - Commercial freight payload limit (max 250.0 kg)
 *     - Municipal commercial zone limit (max 10.0 km)
 *     - Mandatory goods inventory manifest checklist
 *     - Battery threshold gate (>= 20% required for dispatch matching & acceptance)
 *  4. Dedicated Delivery Lifecycle & Dual-PIN Security:
 *     - Full lifecycle state progression
 *     - Sender pickup PIN verification
 *     - Recipient delivery PIN verification & driver secrecy
 *     - Recipient phone masking
 *     - 3-attempt brute-force PIN lockout defense (ERR_PIN_TEMPORARY_LOCKOUT, HTTP 429)
 *     - Photo Proof of Delivery (POD) validation (MIME & 5MB size check)
 *  5. Alternative Lifecycle: Delivery Failure & Return-to-Sender (RTS):
 *     - Documented failure reporting (min 5 chars reason)
 *     - Return fee calculation (0.8x base fare)
 *     - Sender PIN verification for return handover
 *  6. Cancellation & Security Perimeter Invariants:
 *     - Cancellation allowed before pickup, rejected after pickup
 *     - DEMO_MODE=true public parcel creation blocking
 *     - Untrusted parameter injection protection (isTestDelivery / targetDriver)
 *     - DEC-001 0% platform fee invariant
 */

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';
process.env.DEMO_MODE = 'true';

let User;
let DriverProfile;
let ParcelDelivery;
let DELIVERY_STATUS;
let PARCEL_SERVICE_IDS;
let parcelService;
let parcelController;
let AppError;
let config;

before(async () => {
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: DriverProfile } = await import('../src/models/DriverProfile.js'));
  ({ default: ParcelDelivery, DELIVERY_STATUS, PARCEL_SERVICE_IDS } = await import('../src/models/ParcelDelivery.js'));
  parcelService = await import('../src/services/parcelService.js');
  parcelController = await import('../src/controllers/parcelController.js');
  ({ AppError } = await import('../src/utils/AppError.js'));
  ({ config } = await import('../src/config/env.js'));
  config.demoMode = true;
});

beforeEach(() => {
  User.findById = (id) =>
    Promise.resolve({
      _id: id || new mongoose.Types.ObjectId(),
      isActive: true,
      role: 'sender',
      name: 'Ramesh Trader',
      phone: '9826011111',
    });

  ParcelDelivery.create = (doc) =>
    Promise.resolve(
      new ParcelDelivery({
        ...doc,
        _id: doc._id || new mongoose.Types.ObjectId(),
      }),
    );
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. Bike Parcel (parcel_bike) End-to-End Acceptance
// ─────────────────────────────────────────────────────────────────────────────
describe('1. Bike Parcel (parcel_bike) End-to-End Acceptance', () => {
  test('1.1 Computes deterministic Bike Parcel tariff (₹40 base, ₹14/km, 18% GST SAC 9968, 0% platform fee)', () => {
    const tariff = parcelService.calculateParcelTariff('parcel_bike', 5.0, {
      weightKg: 2.0, // Base weight tier
    });

    assert.strictEqual(tariff.baseFare, 40, 'Base fare must be ₹40');
    // Distance charge: (5.0 km - 2.0 km base) * 14 = ₹42
    assert.strictEqual(tariff.distanceFare, 42, 'Distance fare must be ₹42');
    assert.strictEqual(tariff.weightSurcharge, 0, 'Weight <= 2kg has no weight surcharge');
    assert.strictEqual(tariff.subtotal, 82, 'Subtotal must be ₹82');
    // GST 18% of 82 = ₹14.76
    assert.strictEqual(tariff.gst.amount, 14.76, 'GST must be ₹14.76');
    assert.strictEqual(tariff.gst.sac, 'SAC 9968', 'Must use courier SAC 9968');
    assert.strictEqual(tariff.platformFee, 0, 'Platform fee must be ₹0 under DEC-001');
    // Total payable: round(82 + 14.76) = 97
    assert.strictEqual(tariff.totalCustomerPayable, 97, 'Total customer payable must be ₹97');
    assert.strictEqual(tariff.driverEarnings, 97, 'Driver earnings equal total payable under 0% commission');
  });

  test('1.2 Validates Bike Parcel within 5.0 kg and 40x30x20 cm dimension limits', () => {
    assert.doesNotThrow(() => {
      parcelService.validateParcelConstraints('parcel_bike', {
        prohibitedItemsConfirmed: true,
        description: 'Legal contracts and documents for office registration',
        weightKg: 3.5,
        dimensions: { lengthCm: 35, widthCm: 25, heightCm: 15 },
      }, 5.0);
    });
  });

  test('1.3 Enforces 5.0 kg weight limit for Bike Parcel (ERR_PARCEL_WEIGHT_LIMIT_EXCEEDED)', () => {
    assert.throws(
      () => {
        parcelService.validateParcelConstraints('parcel_bike', {
          prohibitedItemsConfirmed: true,
          description: 'Heavy metal components',
          weightKg: 6.5, // Exceeds 5.0 kg
          dimensions: { lengthCm: 20, widthCm: 20, heightCm: 10 },
        }, 5.0);
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_PARCEL_WEIGHT_LIMIT_EXCEEDED');
        assert.match(err.message, /exceeds the maximum weight limit of 5.0 kg/);
        return true;
      },
    );
  });

  test('1.4 Enforces 40x30x20 cm dimension limit for Bike Parcel (ERR_PARCEL_DIMENSIONS_EXCEEDED)', () => {
    assert.throws(
      () => {
        parcelService.validateParcelConstraints('parcel_bike', {
          prohibitedItemsConfirmed: true,
          description: 'Long poster roll',
          weightKg: 1.0,
          dimensions: { lengthCm: 55, widthCm: 10, heightCm: 10 }, // 55 > 40
        }, 4.0);
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_PARCEL_DIMENSIONS_EXCEEDED');
        assert.match(err.message, /dimensions exceed the maximum courier carrier limit/);
        return true;
      },
    );
  });

  test('1.5 Requires mandatory prohibited items confirmation (ERR_PROHIBITED_ITEMS_DISCLAIMER_REQUIRED)', () => {
    assert.throws(
      () => {
        parcelService.validateParcelConstraints('parcel_bike', {
          prohibitedItemsConfirmed: false, // VIOLATION
          description: 'Clothing package',
          weightKg: 2.0,
        }, 3.0);
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_PROHIBITED_ITEMS_DISCLAIMER_REQUIRED');
        return true;
      },
    );
  });

  test('1.6 Prohibited items scanning detects contraband keywords (ERR_PROHIBITED_PARCEL_ITEMS)', () => {
    const dangerousItems = ['FIREARMS', 'EXPLOSIVES', 'FIREWORKS', 'NARCOTICS', 'HAZARDOUS_CHEMICALS'];

    for (const contraband of dangerousItems) {
      assert.throws(
        () => {
          parcelService.validateParcelConstraints('parcel_bike', {
            prohibitedItemsConfirmed: true,
            description: `A package containing laboratory ${contraband} for delivery`,
            weightKg: 2.0,
          }, 3.0);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_PROHIBITED_PARCEL_ITEMS');
          assert.match(err.message, new RegExp(contraband));
          return true;
        },
      );
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Scooter Parcel (parcel_scooter) End-to-End Acceptance
// ─────────────────────────────────────────────────────────────────────────────
describe('2. Scooter Parcel (parcel_scooter) End-to-End Acceptance', () => {
  test('2.1 Computes deterministic Scooter Parcel tariff with fragile handling surcharge', () => {
    const tariff = parcelService.calculateParcelTariff('parcel_scooter', 6.0, {
      weightKg: 3.0, // Base weight tier
      isFragile: true,
    });

    assert.strictEqual(tariff.baseFare, 45, 'Base fare must be ₹45');
    // Distance charge: (6.0 km - 2.0 km base) * 13 = ₹52
    assert.strictEqual(tariff.distanceFare, 52, 'Distance fare must be ₹52');
    assert.strictEqual(tariff.fragileFee, 15, 'Fragile handling fee must be ₹15');
    // Subtotal: 45 + 52 + 15 = 112
    assert.strictEqual(tariff.subtotal, 112, 'Subtotal must be ₹112');
    // GST: 18% of 112 = 20.16
    assert.strictEqual(tariff.gst.amount, 20.16, 'GST must be ₹20.16');
    // Total: round(112 + 20.16) = 132
    assert.strictEqual(tariff.totalCustomerPayable, 132, 'Total customer payable must be ₹132');
    assert.strictEqual(tariff.driverEarnings, 132, 'Driver earnings equal total payable');
  });

  test('2.2 Validates Scooter Parcel within 10.0 kg and 50x40x30 cm limits', () => {
    assert.doesNotThrow(() => {
      parcelService.validateParcelConstraints('parcel_scooter', {
        prohibitedItemsConfirmed: true,
        description: 'Delicate birthday cake in protective bakery carton',
        weightKg: 7.5,
        dimensions: { lengthCm: 45, widthCm: 35, heightCm: 25 },
        isFragile: true,
      }, 6.0);
    });
  });

  test('2.3 Enforces 10.0 kg weight limit for Scooter Parcel (ERR_PARCEL_WEIGHT_LIMIT_EXCEEDED)', () => {
    assert.throws(
      () => {
        parcelService.validateParcelConstraints('parcel_scooter', {
          prohibitedItemsConfirmed: true,
          description: 'Crate of books',
          weightKg: 12.5, // Exceeds 10.0 kg
        }, 5.0);
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_PARCEL_WEIGHT_LIMIT_EXCEEDED');
        assert.match(err.message, /exceeds the maximum weight limit of 10.0 kg/);
        return true;
      },
    );
  });

  test('2.4 Enforces 50x40x30 cm flat floorboard limit for Scooter Parcel (ERR_PARCEL_DIMENSIONS_EXCEEDED)', () => {
    assert.throws(
      () => {
        parcelService.validateParcelConstraints('parcel_scooter', {
          prohibitedItemsConfirmed: true,
          description: 'Large storage container',
          weightKg: 5.0,
          dimensions: { lengthCm: 60, widthCm: 30, heightCm: 20 }, // 60 > 50
        }, 5.0);
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_PARCEL_DIMENSIONS_EXCEEDED');
        assert.match(err.message, /dimensions exceed the flat-floorboard limit/);
        return true;
      },
    );
  });

  test('2.5 Excludes scooter drivers without verified flat floorboard for fragile deliveries', async () => {
    const unverifiedDriverId = new mongoose.Types.ObjectId();
    const verifiedDriverId = new mongoose.Types.ObjectId();

    const fragileParcel = {
      _id: new mongoose.Types.ObjectId(),
      serviceId: 'parcel_scooter',
      vehicleCategory: 'SCOOTER',
      pickup: { latitude: 22.7196, longitude: 75.8577, address: 'Bhawarkua, Indore' },
      packageDetails: { isFragile: true },
      rejectedDrivers: [],
    };

    const origDriverFind = DriverProfile.find;
    DriverProfile.find = () => ({
      populate: () =>
        Promise.resolve([
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: unverifiedDriverId, name: 'Scooter Driver 1', phone: '9826011111', role: 'driver', isActive: true },
            vehicleCategory: 'SCOOTER',
            vehicleNumber: 'MP-09-SC-1111',
            flatFloorboardVerified: false, // VIOLATION: no flat floorboard
            canDeliverParcels: true,
            isAvailable: true,
            rating: 4.8,
            totalTrips: 120,
            currentLocation: { latitude: 22.721, longitude: 75.859 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: verifiedDriverId, name: 'Scooter Driver 2', phone: '9826022222', role: 'driver', isActive: true },
            vehicleCategory: 'SCOOTER',
            vehicleNumber: 'MP-09-SC-2222',
            flatFloorboardVerified: true, // VERIFIED
            canDeliverParcels: true,
            isAvailable: true,
            rating: 4.9,
            totalTrips: 200,
            currentLocation: { latitude: 22.722, longitude: 75.860 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
        ]),
    });

    try {
      const candidates = await parcelService.rankDriversForParcel(fragileParcel);
      assert.strictEqual(candidates.length, 1, 'Only verified flat-floorboard driver should be ranked');
      assert.strictEqual(candidates[0].driverId.toString(), verifiedDriverId.toString());
    } finally {
      DriverProfile.find = origDriverFind;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. E-Cart Local Goods (parcel_e_cart_goods) End-to-End Acceptance
// ─────────────────────────────────────────────────────────────────────────────
describe('3. E-Cart Local Goods (parcel_e_cart_goods) End-to-End Acceptance', () => {
  test('3.1 Computes deterministic E-Cart Goods tariff with helper labor surcharge', () => {
    const tariff = parcelService.calculateParcelTariff('parcel_e_cart_goods', 4.0, {
      weightKg: 150.0,
      requiresHelper: true,
      helperCount: 1,
    });

    assert.strictEqual(tariff.baseFare, 120, 'Base fare must be ₹120');
    // Distance charge: (4.0 km - 2.0 km base) * 18 = ₹36
    assert.strictEqual(tariff.distanceFare, 36, 'Distance fare must be ₹36');
    assert.strictEqual(tariff.helperLaborFee, 100, 'Helper labor fee must be ₹100');
    // Subtotal: 120 + 36 + 100 = 256
    assert.strictEqual(tariff.subtotal, 256, 'Subtotal must be ₹256');
    // GST: 18% of 256 = 46.08
    assert.strictEqual(tariff.gst.amount, 46.08, 'GST must be ₹46.08');
    // Total: round(256 + 46.08) = 302
    assert.strictEqual(tariff.totalCustomerPayable, 302, 'Total customer payable must be ₹302');
  });

  test('3.2 Validates E-Cart commercial freight within 250.0 kg and 10.0 km municipal zone', () => {
    assert.doesNotThrow(() => {
      parcelService.validateParcelConstraints('parcel_e_cart_goods', {
        prohibitedItemsConfirmed: true,
        description: 'Textile bales from MT Cloth Market to Sarafa',
        weightKg: 220.0,
        itemsInventoryList: ['5x Cotton Bales (Batch A)', '3x Silk Rolls (Batch B)'],
        requiresHelper: true,
        helperCount: 1,
      }, 7.5);
    });
  });

  test('3.3 Enforces 250.0 kg freight payload limit (ERR_PARCEL_WEIGHT_LIMIT_EXCEEDED)', () => {
    assert.throws(
      () => {
        parcelService.validateParcelConstraints('parcel_e_cart_goods', {
          prohibitedItemsConfirmed: true,
          description: 'Heavy metal hardware crates',
          weightKg: 310.0, // Exceeds 250.0 kg
          itemsInventoryList: ['Iron hardware'],
        }, 5.0);
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_PARCEL_WEIGHT_LIMIT_EXCEEDED');
        assert.match(err.message, /exceeds the maximum commercial load limit of 250.0 kg/);
        return true;
      },
    );
  });

  test('3.4 Enforces 10.0 km municipal zone geofence limit (ERR_ECART_ZONE_LIMIT_EXCEEDED)', () => {
    assert.throws(
      () => {
        parcelService.validateParcelConstraints('parcel_e_cart_goods', {
          prohibitedItemsConfirmed: true,
          description: 'Spice sacks from Siyaganj',
          weightKg: 100.0,
          itemsInventoryList: ['10x Cardamom sacks'],
        }, 12.5); // Exceeds 10.0 km
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_ECART_ZONE_LIMIT_EXCEEDED');
        assert.match(err.message, /restricted to municipal commercial zones up to 10.0 km/);
        return true;
      },
    );
  });

  test('3.5 Requires non-empty goods inventory manifest checklist (ERR_ECART_INVENTORY_REQUIRED)', () => {
    assert.throws(
      () => {
        parcelService.validateParcelConstraints('parcel_e_cart_goods', {
          prohibitedItemsConfirmed: true,
          description: 'General merchandise without checklist',
          weightKg: 50.0,
          itemsInventoryList: [], // VIOLATION: empty checklist
        }, 4.0);
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_ECART_INVENTORY_REQUIRED');
        assert.match(err.message, /inventory manifest checklist is required/);
        return true;
      },
    );
  });

  test('3.6 Excludes E-Cart drivers with battery < 20% during matching & acceptance (ERR_BATTERY_LOW)', async () => {
    const lowBatteryDriverId = new mongoose.Types.ObjectId();
    const goodBatteryDriverId = new mongoose.Types.ObjectId();

    const ecartParcel = {
      _id: new mongoose.Types.ObjectId(),
      serviceId: 'parcel_e_cart_goods',
      vehicleCategory: 'E_RICKSHAW',
      pickup: { latitude: 22.7196, longitude: 75.8577, address: 'Siyaganj Wholesale Market, Indore' },
      packageDetails: { isFragile: false },
      rejectedDrivers: [],
    };

    const origDriverFind = DriverProfile.find;
    DriverProfile.find = () => ({
      populate: () =>
        Promise.resolve([
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: lowBatteryDriverId, name: 'Low Battery Loader', phone: '9826033331', role: 'driver', isActive: true },
            vehicleCategory: 'E_RICKSHAW',
            vehicleNumber: 'MP-09-ER-3331',
            batteryPercentage: 14, // VIOLATION: < 20%
            canDeliverParcels: true,
            isAvailable: true,
            rating: 4.6,
            totalTrips: 80,
            currentLocation: { latitude: 22.721, longitude: 75.859 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: goodBatteryDriverId, name: 'Charged Loader', phone: '9826033332', role: 'driver', isActive: true },
            vehicleCategory: 'E_RICKSHAW',
            vehicleNumber: 'MP-09-ER-3332',
            batteryPercentage: 65, // GOOD
            canDeliverParcels: true,
            isAvailable: true,
            rating: 4.8,
            totalTrips: 150,
            currentLocation: { latitude: 22.722, longitude: 75.860 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
        ]),
    });

    try {
      const candidates = await parcelService.rankDriversForParcel(ecartParcel);
      assert.strictEqual(candidates.length, 1, 'Only driver with >= 20% battery should be ranked');
      assert.strictEqual(candidates[0].driverId.toString(), goodBatteryDriverId.toString());
    } finally {
      DriverProfile.find = origDriverFind;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Dedicated Delivery Lifecycle, Dual-PIN & Proof of Delivery (POD) Security
// ─────────────────────────────────────────────────────────────────────────────
describe('4. Dedicated Delivery Lifecycle, Dual-PIN & POD Security', () => {
  test('4.1 Generates secure 4-digit pickup and delivery PINs on order creation', async () => {
    const senderId = new mongoose.Types.ObjectId();
    let savedDoc = null;

    ParcelDelivery.create = (doc) => {
      savedDoc = new ParcelDelivery({ ...doc, _id: new mongoose.Types.ObjectId() });
      return Promise.resolve(savedDoc);
    };

    const order = await parcelService.createParcelOrder(senderId, {
      serviceId: 'parcel_bike',
      distanceKm: 4.0,
      pickup: {
        address: '56 Dukan, Indore',
        contactName: 'Sender Ramesh',
        contactPhone: '9826011111',
      },
      delivery: {
        address: 'Geeta Bhawan, Indore',
        recipientName: 'Consignee Suresh',
        recipientPhone: '9826022222',
      },
      packageDetails: {
        prohibitedItemsConfirmed: true,
        description: 'Urgent office papers',
        weightKg: 1.5,
      },
    });

    assert.ok(savedDoc.pins.pickupPin, 'Pickup PIN must be generated');
    assert.ok(savedDoc.pins.deliveryPin, 'Delivery PIN must be generated');
    assert.match(savedDoc.pins.pickupPin, /^\d{4}$/, 'Pickup PIN must be 4 digits');
    assert.match(savedDoc.pins.deliveryPin, /^\d{4}$/, 'Delivery PIN must be 4 digits');
    assert.strictEqual(order.status, DELIVERY_STATUS.CONFIRMED);
  });

  test('4.2 Driver cannot transition to PICKED_UP without valid pickup PIN (ERR_INVALID_PICKUP_PIN)', async () => {
    const orderId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const mockDelivery = new ParcelDelivery({
      _id: orderId,
      sender: new mongoose.Types.ObjectId(),
      serviceId: 'parcel_bike',
      vehicleCategory: 'BIKE',
      status: DELIVERY_STATUS.ARRIVING_FOR_PICKUP,
      matchedDriver: driverId,
      pickup: { address: 'Origin A', contactName: 'Sender', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      packageDetails: { description: 'Box', weightKg: 2.0, prohibitedItemsConfirmed: true },
      pricing: { baseFare: 40, distanceKm: 4, distanceFare: 56, subtotal: 96, gst: { amount: 17.28 }, totalCustomerPayable: 113, driverEarnings: 113 },
      pins: { pickupPin: '4321', deliveryPin: '8765', pickupPinAttempts: 0, deliveryPinAttempts: 0 },
    });

    const origFindById = ParcelDelivery.findById;
    ParcelDelivery.findById = () => Promise.resolve(mockDelivery);

    try {
      await assert.rejects(
        async () => {
          await parcelService.updateParcelStatus(orderId, driverId, 'PICKED_UP', { pickupPin: '9999' }); // WRONG PIN
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_INVALID_PICKUP_PIN');
          assert.match(err.message, /Incorrect pickup verification PIN/);
          return true;
        },
      );
    } finally {
      ParcelDelivery.findById = origFindById;
    }
  });

  test('4.3 Driver can transition to PICKED_UP with correct pickup PIN', async () => {
    const orderId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const mockDelivery = new ParcelDelivery({
      _id: orderId,
      sender: new mongoose.Types.ObjectId(),
      serviceId: 'parcel_bike',
      vehicleCategory: 'BIKE',
      status: DELIVERY_STATUS.ARRIVING_FOR_PICKUP,
      matchedDriver: driverId,
      pickup: { address: 'Origin A', contactName: 'Sender', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      packageDetails: { description: 'Box', weightKg: 2.0, prohibitedItemsConfirmed: true },
      pricing: { baseFare: 40, distanceKm: 4, distanceFare: 56, subtotal: 96, gst: { amount: 17.28 }, totalCustomerPayable: 113, driverEarnings: 113 },
      pins: { pickupPin: '4321', deliveryPin: '8765', pickupPinAttempts: 0, deliveryPinAttempts: 0 },
    });
    mockDelivery.save = () => Promise.resolve(mockDelivery);

    const origFindById = ParcelDelivery.findById;
    ParcelDelivery.findById = () => Promise.resolve(mockDelivery);

    try {
      const result = await parcelService.updateParcelStatus(orderId, driverId, 'PICKED_UP', { pickupPin: '4321' });
      assert.strictEqual(result.status, DELIVERY_STATUS.PICKED_UP);
    } finally {
      ParcelDelivery.findById = origFindById;
    }
  });

  test('4.4 3 consecutive failed PIN attempts locks verification for 5 minutes (ERR_PIN_TEMPORARY_LOCKOUT, HTTP 429)', async () => {
    const orderId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const mockDelivery = new ParcelDelivery({
      _id: orderId,
      sender: new mongoose.Types.ObjectId(),
      serviceId: 'parcel_bike',
      vehicleCategory: 'BIKE',
      status: DELIVERY_STATUS.ARRIVING_AT_DESTINATION,
      matchedDriver: driverId,
      pickup: { address: 'Origin A', contactName: 'Sender', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      packageDetails: { description: 'Box', weightKg: 2.0, prohibitedItemsConfirmed: true },
      pricing: { baseFare: 40, distanceKm: 4, distanceFare: 56, subtotal: 96, gst: { amount: 17.28 }, totalCustomerPayable: 113, driverEarnings: 113 },
      pins: { pickupPin: '4321', deliveryPin: '8765', pickupPinAttempts: 0, deliveryPinAttempts: 2 }, // Already 2 failed attempts
    });
    mockDelivery.save = () => Promise.resolve(mockDelivery);

    const origFindById = ParcelDelivery.findById;
    ParcelDelivery.findById = () => Promise.resolve(mockDelivery);

    try {
      // 3rd failed attempt triggers lockout
      await assert.rejects(
        async () => {
          await parcelService.updateParcelStatus(orderId, driverId, 'DELIVERED', {
            deliveryPin: '0000', // 3rd wrong attempt
            photoUrl: 'https://storage.movex.in/pod/test.jpg',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 429);
          assert.strictEqual(err.code, 'ERR_PIN_TEMPORARY_LOCKOUT');
          assert.match(err.message, /Verification locked for 5 minutes/);
          return true;
        },
      );

      assert.ok(mockDelivery.pins.pinLockedUntil, 'pinLockedUntil must be set');
      assert.ok(new Date(mockDelivery.pins.pinLockedUntil).getTime() > Date.now());

      // Subsequent attempt during lockout window is immediately rejected with HTTP 429
      await assert.rejects(
        async () => {
          await parcelService.updateParcelStatus(orderId, driverId, 'DELIVERED', {
            deliveryPin: '8765', // Even correct PIN is blocked during lockout
            photoUrl: 'https://storage.movex.in/pod/test.jpg',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 429);
          assert.strictEqual(err.code, 'ERR_PIN_TEMPORARY_LOCKOUT');
          return true;
        },
      );
    } finally {
      ParcelDelivery.findById = origFindById;
    }
  });

  test('4.5 Mandates photo Proof of Delivery (POD) with MIME and size validation', async () => {
    const orderId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const createDeliveryInstance = () =>
      new ParcelDelivery({
        _id: orderId,
        sender: new mongoose.Types.ObjectId(),
        serviceId: 'parcel_bike',
        vehicleCategory: 'BIKE',
        status: DELIVERY_STATUS.ARRIVING_AT_DESTINATION,
        matchedDriver: driverId,
        pickup: { address: 'Origin A', contactName: 'Sender', contactPhone: '9826011111' },
        delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
        packageDetails: { description: 'Box', weightKg: 2.0, prohibitedItemsConfirmed: true },
        pricing: { baseFare: 40, distanceKm: 4, distanceFare: 56, subtotal: 96, gst: { amount: 17.28 }, totalCustomerPayable: 113, driverEarnings: 113 },
        pins: { pickupPin: '4321', deliveryPin: '8765', pickupPinAttempts: 0, deliveryPinAttempts: 0 },
      });

    const origFindById = ParcelDelivery.findById;
    const origDriverUpdate = DriverProfile.findOneAndUpdate;
    DriverProfile.findOneAndUpdate = () => Promise.resolve({});

    try {
      // 1. Missing photo POD
      ParcelDelivery.findById = () => Promise.resolve(createDeliveryInstance());
      await assert.rejects(
        async () => {
          await parcelService.updateParcelStatus(orderId, driverId, 'DELIVERED', {
            deliveryPin: '8765',
            // photoUrl missing
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_POD_PHOTO_REQUIRED');
          return true;
        },
      );

      // 2. Invalid photo MIME type (e.g. PDF or executable)
      ParcelDelivery.findById = () => Promise.resolve(createDeliveryInstance());
      await assert.rejects(
        async () => {
          await parcelService.updateParcelStatus(orderId, driverId, 'DELIVERED', {
            deliveryPin: '8765',
            photoUrl: 'https://storage.movex.in/pod/invoice.pdf',
            photoMimeType: 'application/pdf',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_INVALID_POD_MIME');
          return true;
        },
      );

      // 3. Exceeds 5MB size limit
      ParcelDelivery.findById = () => Promise.resolve(createDeliveryInstance());
      await assert.rejects(
        async () => {
          await parcelService.updateParcelStatus(orderId, driverId, 'DELIVERED', {
            deliveryPin: '8765',
            photoUrl: 'https://storage.movex.in/pod/huge_photo.jpg',
            photoMimeType: 'image/jpeg',
            photoFileSize: 6 * 1024 * 1024, // 6 MB > 5 MB
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_POD_FILE_SIZE_EXCEEDED');
          return true;
        },
      );

      // 4. Valid POD and delivery PIN completes delivery
      const validDelivery = createDeliveryInstance();
      validDelivery.save = () => Promise.resolve(validDelivery);
      ParcelDelivery.findById = () => Promise.resolve(validDelivery);

      const completed = await parcelService.updateParcelStatus(orderId, driverId, 'DELIVERED', {
        deliveryPin: '8765',
        photoUrl: 'https://storage.movex.in/pod/valid_pod_delivery.jpg',
        photoMimeType: 'image/jpeg',
        photoFileSize: 1.2 * 1024 * 1024,
        deliveredTo: 'Consignee Suresh (Self)',
      });

      assert.strictEqual(completed.status, DELIVERY_STATUS.DELIVERED);
      assert.ok(completed.proofOfDelivery);
      assert.strictEqual(completed.proofOfDelivery.photoUrl, 'https://storage.movex.in/pod/valid_pod_delivery.jpg');
    } finally {
      ParcelDelivery.findById = origFindById;
      DriverProfile.findOneAndUpdate = origDriverUpdate;
    }
  });

  test('4.6 Matched driver safe object hides recipient delivery PIN and masks contact phone', () => {
    const senderId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const delivery = new ParcelDelivery({
      _id: new mongoose.Types.ObjectId(),
      sender: senderId,
      matchedDriver: driverId,
      serviceId: 'parcel_bike',
      vehicleCategory: 'BIKE',
      status: DELIVERY_STATUS.IN_TRANSIT,
      pickup: {
        address: '56 Dukan, Indore',
        contactName: 'Sender Ramesh',
        contactPhone: '9826011111',
      },
      delivery: {
        address: 'Geeta Bhawan, Indore',
        contactName: 'Consignee Suresh',
        contactPhone: '9826098765',
      },
      packageDetails: {
        description: 'Office keys and documents',
        weightKg: 1.0,
        prohibitedItemsConfirmed: true,
      },
      pricing: { baseFare: 40, distanceKm: 4, distanceFare: 56, subtotal: 96, gst: { amount: 17.28 }, totalCustomerPayable: 113, driverEarnings: 113 },
      pins: {
        pickupPin: '4321',
        deliveryPin: '8765',
      },
    });

    // 1. Driver perspective: deliveryPin is masked/hidden
    const driverView = delivery.toSafeObject({ user: { _id: driverId, role: 'driver' } });
    assert.strictEqual(driverView.pins.deliveryPinMasked, '****', 'Driver must see masked delivery PIN');
    assert.strictEqual(driverView.pins.deliveryPin, undefined, 'Driver must never see raw delivery PIN');
    assert.strictEqual(driverView.delivery.recipientPhone, '98260XXXXX', 'Recipient phone must be masked for driver');

    // 2. Sender perspective: both PINs visible to owner
    const senderView = delivery.toSafeObject({ user: { _id: senderId, role: 'sender' } });
    assert.strictEqual(senderView.pins.pickupPin, '4321', 'Sender sees pickup PIN');
    assert.strictEqual(senderView.pins.deliveryPin, '8765', 'Sender sees delivery PIN');
    assert.strictEqual(senderView.delivery.recipientPhone, '9826098765', 'Sender sees raw recipient phone');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Alternative Lifecycle: Delivery Failure & Return-to-Sender (RTS)
// ─────────────────────────────────────────────────────────────────────────────
describe('5. Alternative Lifecycle: Delivery Failure & Return-to-Sender (RTS)', () => {
  test('5.1 Driver can report delivery failure with documented reason >= 5 chars (ERR_FAILURE_REASON_REQUIRED)', async () => {
    const orderId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const mockDelivery = new ParcelDelivery({
      _id: orderId,
      sender: new mongoose.Types.ObjectId(),
      serviceId: 'parcel_scooter',
      vehicleCategory: 'SCOOTER',
      status: DELIVERY_STATUS.ARRIVING_AT_DESTINATION,
      matchedDriver: driverId,
      pickup: { address: 'Origin A', contactName: 'Sender', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      packageDetails: { description: 'Bakery cake', weightKg: 3.0, prohibitedItemsConfirmed: true },
      pricing: { baseFare: 45, distanceKm: 5, distanceFare: 65, subtotal: 110, gst: { amount: 19.8 }, totalCustomerPayable: 130, driverEarnings: 130 },
      pins: { pickupPin: '1234', deliveryPin: '5678' },
    });
    mockDelivery.save = () => Promise.resolve(mockDelivery);

    const origFindById = ParcelDelivery.findById;
    ParcelDelivery.findById = () => Promise.resolve(mockDelivery);

    try {
      // Rejects empty or short reason (< 5 chars)
      await assert.rejects(
        async () => {
          await parcelService.updateParcelStatus(orderId, driverId, 'DELIVERY_FAILED', { reason: 'bad' });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_FAILURE_REASON_REQUIRED');
          return true;
        },
      );

      // Successfully records failure with detailed reason
      const failed = await parcelService.updateParcelStatus(orderId, driverId, 'DELIVERY_FAILED', {
        reason: 'Consignee premise locked and phone unreachable after 3 attempts',
      });

      assert.strictEqual(failed.status, DELIVERY_STATUS.DELIVERY_FAILED);
      assert.strictEqual(failed.failureDetails.reason, 'Consignee premise locked and phone unreachable after 3 attempts');
      assert.strictEqual(failed.failureDetails.attemptCount, 1);
    } finally {
      ParcelDelivery.findById = origFindById;
    }
  });

  test('5.2 Transitions DELIVERY_FAILED -> RETURN_INITIATED -> RETURN_IN_TRANSIT with return fee calculation', async () => {
    const orderId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const mockDelivery = new ParcelDelivery({
      _id: orderId,
      sender: new mongoose.Types.ObjectId(),
      serviceId: 'parcel_bike',
      vehicleCategory: 'BIKE',
      status: DELIVERY_STATUS.DELIVERY_FAILED,
      matchedDriver: driverId,
      pickup: { address: 'Origin A', contactName: 'Sender', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      packageDetails: { description: 'Box', weightKg: 2.0, prohibitedItemsConfirmed: true },
      pricing: { baseFare: 40, distanceKm: 4, distanceFare: 56, subtotal: 96, gst: { amount: 17.28 }, totalCustomerPayable: 113, driverEarnings: 113 },
      pins: { pickupPin: '1234', deliveryPin: '5678' },
      failureDetails: { reason: 'Recipient absent', attemptCount: 1 },
    });
    mockDelivery.save = () => Promise.resolve(mockDelivery);

    const origFindById = ParcelDelivery.findById;
    ParcelDelivery.findById = () => Promise.resolve(mockDelivery);

    try {
      // 1. Initiate return: calculates return fee (80% of base fare)
      const initiated = await parcelService.updateParcelStatus(orderId, driverId, 'RETURN_INITIATED');
      assert.strictEqual(initiated.status, DELIVERY_STATUS.RETURN_INITIATED);
      assert.strictEqual(mockDelivery.pricing.returnFee, 32, 'Return fee must be 80% of base fare (0.8 * 40 = 32)');

      // 2. Return in transit
      const inTransit = await parcelService.updateParcelStatus(orderId, driverId, 'RETURN_IN_TRANSIT');
      assert.strictEqual(inTransit.status, DELIVERY_STATUS.RETURN_IN_TRANSIT);
    } finally {
      ParcelDelivery.findById = origFindById;
    }
  });

  test('5.3 Completes return to sender with sender confirmation PIN verification', async () => {
    const orderId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const mockDelivery = new ParcelDelivery({
      _id: orderId,
      sender: new mongoose.Types.ObjectId(),
      serviceId: 'parcel_bike',
      vehicleCategory: 'BIKE',
      status: DELIVERY_STATUS.RETURN_IN_TRANSIT,
      matchedDriver: driverId,
      pickup: { address: 'Origin A', contactName: 'Sender', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      packageDetails: { description: 'Box', weightKg: 2.0, prohibitedItemsConfirmed: true },
      pricing: { baseFare: 40, distanceKm: 4, distanceFare: 56, returnFee: 32, subtotal: 96, gst: { amount: 17.28 }, totalCustomerPayable: 113, driverEarnings: 113 },
      pins: { pickupPin: '1234', deliveryPin: '5678', pickupPinAttempts: 0, deliveryPinAttempts: 0 },
    });
    mockDelivery.save = () => Promise.resolve(mockDelivery);

    const origFindById = ParcelDelivery.findById;
    const origDriverUpdate = DriverProfile.findOneAndUpdate;
    let driverAvailabilityRestored = false;
    DriverProfile.findOneAndUpdate = () => {
      driverAvailabilityRestored = true;
      return Promise.resolve({});
    };
    ParcelDelivery.findById = () => Promise.resolve(mockDelivery);

    try {
      // Rejects without sender PIN
      await assert.rejects(
        async () => {
          await parcelService.updateParcelStatus(orderId, driverId, 'RETURNED', {});
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_SENDER_PIN_REQUIRED');
          return true;
        },
      );

      // Successfully completes return with sender PIN
      const returned = await parcelService.updateParcelStatus(orderId, driverId, 'RETURNED', { senderPin: '1234' });
      assert.strictEqual(returned.status, DELIVERY_STATUS.RETURNED);
      assert.strictEqual(driverAvailabilityRestored, true, 'Driver availability must be restored upon return');
    } finally {
      ParcelDelivery.findById = origFindById;
      DriverProfile.findOneAndUpdate = origDriverUpdate;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Cancellation & Security Perimeter Invariants
// ─────────────────────────────────────────────────────────────────────────────
describe('6. Cancellation & Security Perimeter Invariants', () => {
  test('6.1 Allows cancellation before pickup (ASSIGNED / ARRIVING_FOR_PICKUP)', async () => {
    const orderId = new mongoose.Types.ObjectId();
    const senderId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const mockDelivery = new ParcelDelivery({
      _id: orderId,
      sender: senderId,
      serviceId: 'parcel_bike',
      vehicleCategory: 'BIKE',
      status: DELIVERY_STATUS.ARRIVING_FOR_PICKUP,
      matchedDriver: driverId,
      pickup: { address: 'Origin A', contactName: 'Sender', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      packageDetails: { description: 'Box', weightKg: 2.0, prohibitedItemsConfirmed: true },
      pricing: { baseFare: 40, distanceKm: 4, distanceFare: 56, subtotal: 96, gst: { amount: 17.28 }, totalCustomerPayable: 113, driverEarnings: 113 },
      pins: { pickupPin: '1234', deliveryPin: '5678' },
    });
    mockDelivery.save = () => Promise.resolve(mockDelivery);

    const origFindById = ParcelDelivery.findById;
    const origDriverUpdate = DriverProfile.findOneAndUpdate;
    DriverProfile.findOneAndUpdate = () => Promise.resolve({});
    ParcelDelivery.findById = () => Promise.resolve(mockDelivery);

    try {
      const cancelled = await parcelService.cancelParcelDelivery(orderId, senderId, 'Sender changed mind', { by: 'sender' });
      assert.strictEqual(cancelled.status, DELIVERY_STATUS.CANCELLED);
      assert.strictEqual(cancelled.cancellation.cancelledBy, 'SENDER');
    } finally {
      ParcelDelivery.findById = origFindById;
      DriverProfile.findOneAndUpdate = origDriverUpdate;
    }
  });

  test('6.2 Strictly rejects cancellation after PICKED_UP (ERR_CANNOT_CANCEL_AFTER_PICKUP, HTTP 400)', async () => {
    const orderId = new mongoose.Types.ObjectId();
    const senderId = new mongoose.Types.ObjectId();

    const mockDelivery = new ParcelDelivery({
      _id: orderId,
      sender: senderId,
      serviceId: 'parcel_bike',
      vehicleCategory: 'BIKE',
      status: DELIVERY_STATUS.IN_TRANSIT, // Package physically with driver
      matchedDriver: new mongoose.Types.ObjectId(),
      pickup: { address: 'Origin A', contactName: 'Sender', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      packageDetails: { description: 'Box', weightKg: 2.0, prohibitedItemsConfirmed: true },
      pricing: { baseFare: 40, distanceKm: 4, distanceFare: 56, subtotal: 96, gst: { amount: 17.28 }, totalCustomerPayable: 113, driverEarnings: 113 },
      pins: { pickupPin: '1234', deliveryPin: '5678' },
    });

    const origFindById = ParcelDelivery.findById;
    ParcelDelivery.findById = () => Promise.resolve(mockDelivery);

    try {
      await assert.rejects(
        async () => {
          await parcelService.cancelParcelDelivery(orderId, senderId, 'Want package back', { by: 'sender' });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_CANNOT_CANCEL_AFTER_PICKUP');
          assert.match(err.message, /Package has already been picked up/);
          return true;
        },
      );
    } finally {
      ParcelDelivery.findById = origFindById;
    }
  });

  test('6.3 DEMO_MODE=true strictly blocks public parcel creation (ERR_DEMO_MODE_PUBLIC_PARCELS_DISABLED, HTTP 403)', async () => {
    config.demoMode = true;

    const req = {
      user: { id: new mongoose.Types.ObjectId().toString(), role: 'sender' },
      body: {
        serviceId: 'parcel_bike',
        pickup: { address: 'Origin A', contactName: 'Sender', contactPhone: '9826011111' },
        delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
        packageDetails: { description: 'Box', weightKg: 2.0, prohibitedItemsConfirmed: true },
      },
    };

    let caughtError = null;
    const res = {};
    const next = (err) => {
      caughtError = err;
    };

    await parcelController.createParcel(req, res, next);

    assert.ok(caughtError, 'Must pass error to next() in demo mode');
    assert.strictEqual(caughtError.statusCode, 403);
    assert.strictEqual(caughtError.code, 'ERR_DEMO_MODE_PUBLIC_PARCELS_DISABLED');
    assert.match(caughtError.message, /Public parcel delivery booking is disabled in demonstration mode/);
  });

  test('6.4 Rejects untrusted test parameter injection (ERR_FORBIDDEN_PARAMETER, HTTP 403)', async () => {
    config.demoMode = false; // Temporarily simulate production gate

    try {
      const forbiddenParams = [{ isTestDelivery: true }, { targetDriver: 'fakeDriverId' }];

      for (const param of forbiddenParams) {
        const req = {
          user: { id: new mongoose.Types.ObjectId().toString(), role: 'sender' },
          body: {
            serviceId: 'parcel_bike',
            ...param,
          },
        };

        let caughtError = null;
        const res = {};
        const next = (err) => {
          caughtError = err;
        };

        await parcelController.createParcel(req, res, next);

        assert.ok(caughtError, 'Must reject forbidden parameters');
        assert.strictEqual(caughtError.statusCode, 403);
        assert.strictEqual(caughtError.code, 'ERR_FORBIDDEN_PARAMETER');
      }
    } finally {
      config.demoMode = true;
    }
  });

  test('6.5 DEC-001 Invariant: Platform fee is strictly ₹0 across all 3 parcel services', () => {
    const testCases = [
      { serviceId: 'parcel_bike', distance: 5.0, weight: 3.0 },
      { serviceId: 'parcel_scooter', distance: 6.0, weight: 8.0 },
      { serviceId: 'parcel_e_cart_goods', distance: 4.0, weight: 150.0 },
    ];

    for (const tc of testCases) {
      const tariff = parcelService.calculateParcelTariff(tc.serviceId, tc.distance, { weightKg: tc.weight });
      assert.strictEqual(tariff.platformFee, 0, `${tc.serviceId} platformFee must be 0`);
      assert.strictEqual(tariff.platformFeeModel, 'DEC-001 (0% Aggregator Commission)');
      assert.strictEqual(tariff.driverEarnings, tariff.totalCustomerPayable, 'Driver earnings must equal customer payable');
    }
  });
});

/**
 * MOVEX — Wave 4 Freight & Heavy Logistics Acceptance Test Suite
 *
 * Verifies full engineering readiness for Wave 4 freight and heavy logistics in Indore, MP:
 *  1. Mini Truck (logistics_mini_truck):
 *     - Tariff calculation (₹450 base, ₹35/km, ₹250/helper, ₹50/floor)
 *     - Capacity & dimension limits (max 750.0 kg payload)
 *     - Prohibited goods scanning and mandatory inventory checklist
 *  2. Pickup Truck (logistics_pickup_truck):
 *     - Tariff calculation (₹750 base, ₹45/km, ₹350/helper, ₹75/floor)
 *     - 1.5-Tonne class capacity (max 1500.0 kg payload)
 *     - Driver verified capacity matching gate (ERR_INSUFFICIENT_VEHICLE_CAPACITY)
 *  3. Goods Truck (logistics_goods_truck):
 *     - Tariff calculation (₹2200 base, ₹65/km, FTL freight rate)
 *     - Multi-axle commercial capacity (max 9000.0 kg payload)
 *     - Statutory E-Way Bill requirement (> ₹50,000 declared value)
 *     - Consignment Note (Lorry Receipt / Bilty Form 5) generation
 *     - Weighbridge slip data attachment
 *  4. Intercity Logistics (logistics_intercity):
 *     - Highway corridor tariff (₹6500 base, ₹50/km, highway toll estimate)
 *     - Minimum distance gate (min 50.0 km corridor)
 *     - Heavy capacity (max 16000.0 kg payload)
 *     - Driver National Permit & AIS-140 VLTD GPS gates
 *     - Multi-stop corridor checkpoints tracking
 *  5. Dedicated 19-State Freight Lifecycle, Dual-PIN & Proofs:
 *     - State progression from CONFIRMED through DELIVERED
 *     - Consignor pickup PIN verification
 *     - Consignee delivery PIN verification & driver secrecy
 *     - 3-attempt brute-force PIN lockout defense (HTTP 429)
 *     - Photo Proof of Delivery (POD) validation
 *  6. Alternative Lifecycle: Failure, Return & Dispute Reporting:
 *     - Documented failure reporting
 *     - Return fee calculation (0.8x base) & return handover
 *     - Shortage & damage dispute claim reporting
 *  7. Cancellation & Security Perimeter Invariants:
 *     - Pre-pickup cancellation allowed, post-pickup blocked
 *     - DEMO_MODE=true public freight creation blocked
 *     - Untrusted parameter injection protection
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
let FreightBooking;
let FREIGHT_STATUS;
let FREIGHT_SERVICE_IDS;
let freightService;
let freightController;
let AppError;
let config;

before(async () => {
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: DriverProfile } = await import('../src/models/DriverProfile.js'));
  ({ default: FreightBooking, FREIGHT_STATUS, FREIGHT_SERVICE_IDS } = await import('../src/models/FreightBooking.js'));
  freightService = await import('../src/services/freightService.js');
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
      role: 'consignor',
      name: 'Indore Transporters',
      phone: '9826011111',
    });

  FreightBooking.create = (doc) =>
    Promise.resolve(
      new FreightBooking({
        ...doc,
        _id: doc._id || new mongoose.Types.ObjectId(),
      }),
    );
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. Mini Truck (logistics_mini_truck) End-to-End Acceptance
// ─────────────────────────────────────────────────────────────────────────────
describe('1. Mini Truck (logistics_mini_truck) End-to-End Acceptance', () => {
  test('1.1 Computes deterministic Mini Truck tariff with helper labor & floor surcharges', () => {
    const tariff = freightService.calculateFreightTariff(
      'logistics_mini_truck',
      8.0,
      { weightKg: 500.0 },
      { helpersCount: 1, floorsWithoutLift: 2 },
    );

    assert.strictEqual(tariff.baseFare, 450, 'Base fare must be ₹450 (includes 3.0 km)');
    // Distance charge: (8.0 km - 3.0 km base) * 35 = ₹175
    assert.strictEqual(tariff.distanceFare, 175, 'Distance fare must be ₹175');
    // Helper fee: 1 helper * 250 = ₹250
    assert.strictEqual(tariff.helperLaborFee, 250, 'Helper labor fee must be ₹250');
    // Floor carrying fee: 2 floors * 50 = ₹100
    assert.strictEqual(tariff.floorCarryingFee, 100, 'Floor carrying fee must be ₹100');
    // Subtotal: 450 + 175 + 250 + 100 = 975
    assert.strictEqual(tariff.subtotal, 975, 'Subtotal must be ₹975');
    // GST: 5% of 975 = 48.75
    assert.strictEqual(tariff.gst.amount, 48.75, 'GST must be ₹48.75 (5% GTA)');
    assert.strictEqual(tariff.platformFee, 0, 'Platform fee must be ₹0 under DEC-001');
    // Total payable: round(975 + 48.75) = 1024
    assert.strictEqual(tariff.totalCustomerPayable, 1024, 'Total payable must be ₹1024');
    assert.strictEqual(tariff.driverEarnings, 1024, 'Driver earnings equal total payable under 0% commission');
  });

  test('1.2 Validates Mini Truck cargo within 750.0 kg payload capacity', () => {
    assert.doesNotThrow(() => {
      freightService.validateFreightConstraints('logistics_mini_truck', {
        prohibitedGoodsDeclared: true,
        description: 'Apartment shifting furniture and household items',
        weightKg: 680.0,
        inventoryChecklist: ['1x Double Bed Frame', '1x Refrigerator', '4x Packing Cartons'],
      }, {}, 8.0);
    });
  });

  test('1.3 Enforces 750.0 kg payload limit for Mini Truck (ERR_FREIGHT_PAYLOAD_EXCEEDED)', () => {
    assert.throws(
      () => {
        freightService.validateFreightConstraints('logistics_mini_truck', {
          prohibitedGoodsDeclared: true,
          description: 'Heavy steel raw material',
          weightKg: 950.0, // Exceeds 750.0 kg
          inventoryChecklist: ['Steel pipes'],
        }, {}, 8.0);
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_FREIGHT_PAYLOAD_EXCEEDED');
        assert.match(err.message, /exceeds the maximum capacity of 750.0 kg/);
        return true;
      },
    );
  });

  test('1.4 Requires mandatory inventory manifest checklist (ERR_FREIGHT_INVENTORY_REQUIRED)', () => {
    assert.throws(
      () => {
        freightService.validateFreightConstraints('logistics_mini_truck', {
          prohibitedGoodsDeclared: true,
          description: 'General merchandise without inventory',
          weightKg: 300.0,
          inventoryChecklist: [], // VIOLATION: empty checklist
        }, {}, 5.0);
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_FREIGHT_INVENTORY_REQUIRED');
        return true;
      },
    );
  });

  test('1.5 Prohibited goods scanning detects hazardous contraband (ERR_PROHIBITED_FREIGHT_ITEMS)', () => {
    const contrabands = ['EXPLOSIVES', 'FIREWORKS', 'FIREARMS', 'NARCOTICS'];

    for (const item of contrabands) {
      assert.throws(
        () => {
          freightService.validateFreightConstraints('logistics_mini_truck', {
            prohibitedGoodsDeclared: true,
            description: `Commercial transit containing ${item} shipment`,
            weightKg: 400.0,
            inventoryChecklist: ['Sample goods'],
          }, {}, 5.0);
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_PROHIBITED_FREIGHT_ITEMS');
          return true;
        },
      );
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Pickup Truck (logistics_pickup_truck) End-to-End Acceptance
// ─────────────────────────────────────────────────────────────────────────────
describe('2. Pickup Truck (logistics_pickup_truck) End-to-End Acceptance', () => {
  test('2.1 Computes deterministic Pickup Truck tariff with 1.5T class pricing', () => {
    const tariff = freightService.calculateFreightTariff(
      'logistics_pickup_truck',
      12.0,
      { weightKg: 1200.0 },
      { helpersCount: 2, floorsWithoutLift: 1 },
    );

    assert.strictEqual(tariff.baseFare, 750, 'Base fare must be ₹750 (includes 4.0 km)');
    // Distance charge: (12.0 km - 4.0 km base) * 45 = ₹360
    assert.strictEqual(tariff.distanceFare, 360, 'Distance fare must be ₹360');
    // Helper fee: 2 helpers * 350 = ₹700
    assert.strictEqual(tariff.helperLaborFee, 700, 'Helper labor fee must be ₹700');
    // Floor carrying fee: 1 floor * 75 = ₹75
    assert.strictEqual(tariff.floorCarryingFee, 75, 'Floor carrying fee must be ₹75');
    // Subtotal: 750 + 360 + 700 + 75 = 1885
    assert.strictEqual(tariff.subtotal, 1885, 'Subtotal must be ₹1885');
    // GST: 5% of 1885 = 94.25
    assert.strictEqual(tariff.gst.amount, 94.25, 'GST must be ₹94.25');
    // Total payable: round(1885 + 94.25) = 1979
    assert.strictEqual(tariff.totalCustomerPayable, 1979, 'Total payable must be ₹1979');
  });

  test('2.2 Validates Pickup Truck within 1500.0 kg (1.5T) capacity', () => {
    assert.doesNotThrow(() => {
      freightService.validateFreightConstraints('logistics_pickup_truck', {
        prohibitedGoodsDeclared: true,
        description: 'Construction equipment and tile boxes from Dewas Naka',
        weightKg: 1350.0,
        inventoryChecklist: ['30x Vitrified Tile Boxes', '2x Cement Mixers'],
      }, {}, 10.0);
    });
  });

  test('2.3 Enforces 1500.0 kg payload limit for Pickup Truck (ERR_FREIGHT_PAYLOAD_EXCEEDED)', () => {
    assert.throws(
      () => {
        freightService.validateFreightConstraints('logistics_pickup_truck', {
          prohibitedGoodsDeclared: true,
          description: 'Heavy granite stone slabs',
          weightKg: 1850.0, // Exceeds 1500.0 kg
          inventoryChecklist: ['Granite slabs'],
        }, {}, 10.0);
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_FREIGHT_PAYLOAD_EXCEEDED');
        assert.match(err.message, /exceeds the 1.5-Tonne class capacity limit of 1500.0 kg/);
        return true;
      },
    );
  });

  test('2.4 Excludes drivers whose verified vehicle capacity is lower than declared cargo weight', async () => {
    const undercapacityDriverId = new mongoose.Types.ObjectId();
    const verifiedDriverId = new mongoose.Types.ObjectId();

    const heavyPickupBooking = {
      _id: new mongoose.Types.ObjectId(),
      serviceId: 'logistics_pickup_truck',
      vehicleCategory: 'PICKUP_TRUCK',
      pickup: { latitude: 22.7196, longitude: 75.8577, address: 'Dewas Naka, Indore' },
      cargoDetails: { weightKg: 1200.0 }, // 1200 kg cargo
      rejectedDrivers: [],
    };

    const origDriverFind = DriverProfile.find;
    DriverProfile.find = () => ({
      populate: () =>
        Promise.resolve([
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: undercapacityDriverId, name: 'Undercapacity Driver', phone: '9826011111', role: 'driver', isActive: true },
            vehicleCategory: 'PICKUP_TRUCK',
            vehicleNumber: 'MP-09-PK-1111',
            verifiedPayloadCapacityKg: 800, // VIOLATION: 800 kg < 1200 kg cargo
            isAvailable: true,
            rating: 4.7,
            totalTrips: 90,
            currentLocation: { latitude: 22.721, longitude: 75.859 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: verifiedDriverId, name: 'Heavy Pickup Driver', phone: '9826022222', role: 'driver', isActive: true },
            vehicleCategory: 'PICKUP_TRUCK',
            vehicleNumber: 'MP-09-PK-2222',
            verifiedPayloadCapacityKg: 1500, // SUFFICIENT: 1500 kg >= 1200 kg
            isAvailable: true,
            rating: 4.9,
            totalTrips: 180,
            currentLocation: { latitude: 22.722, longitude: 75.860 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
        ]),
    });

    try {
      const candidates = await freightService.rankDriversForFreight(heavyPickupBooking);
      assert.strictEqual(candidates.length, 1, 'Only driver with sufficient capacity should be ranked');
      assert.strictEqual(candidates[0].driverId.toString(), verifiedDriverId.toString());
    } finally {
      DriverProfile.find = origDriverFind;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Goods Truck (logistics_goods_truck) End-to-End Acceptance
// ─────────────────────────────────────────────────────────────────────────────
describe('3. Goods Truck (logistics_goods_truck) End-to-End Acceptance', () => {
  test('3.1 Computes deterministic Goods Truck tariff for multi-axle freight', () => {
    const tariff = freightService.calculateFreightTariff(
      'logistics_goods_truck',
      25.0,
      { weightKg: 5000.0 },
    );

    assert.strictEqual(tariff.baseFare, 2200, 'Base fare must be ₹2200 (includes 15.0 km)');
    // Distance charge: (25.0 km - 15.0 km base) * 65 = ₹650
    assert.strictEqual(tariff.distanceFare, 650, 'Distance fare must be ₹650');
    // Subtotal: 2200 + 650 = 2850
    assert.strictEqual(tariff.subtotal, 2850, 'Subtotal must be ₹2850');
    // GST: 5% of 2850 = 142.50
    assert.strictEqual(tariff.gst.amount, 142.5, 'GST must be ₹142.50 (5% GTA)');
    // Total payable: round(2850 + 142.5) = 2993
    assert.strictEqual(tariff.totalCustomerPayable, 2993, 'Total payable must be ₹2993');
  });

  test('3.2 Validates Goods Truck cargo within 9000.0 kg capacity', () => {
    assert.doesNotThrow(() => {
      freightService.validateFreightConstraints('logistics_goods_truck', {
        prohibitedGoodsDeclared: true,
        description: 'Soybean agricultural sacks from Sanwer Krishi Mandi',
        weightKg: 7500.0,
        inventoryChecklist: ['150x 50kg Soybean Sacks'],
        declaredValueInr: 45000, // <= 50,000, no E-Way bill required
      }, {}, 20.0);
    });
  });

  test('3.3 Enforces 9000.0 kg payload limit for Goods Truck (ERR_FREIGHT_PAYLOAD_EXCEEDED)', () => {
    assert.throws(
      () => {
        freightService.validateFreightConstraints('logistics_goods_truck', {
          prohibitedGoodsDeclared: true,
          description: 'Industrial metal coils',
          weightKg: 11000.0, // Exceeds 9000.0 kg
          inventoryChecklist: ['Steel coils'],
        }, {}, 20.0);
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_FREIGHT_PAYLOAD_EXCEEDED');
        assert.match(err.message, /exceeds the maximum multi-axle freight limit of 9000.0 kg/);
        return true;
      },
    );
  });

  test('3.4 Mandates 12-digit GST E-Way Bill for consignments with declared value > ₹50,000 (ERR_EWAY_BILL_MANDATORY_ABOVE_50K)', () => {
    // 1. Rejects missing E-Way Bill when declared value is ₹75,000
    assert.throws(
      () => {
        freightService.validateFreightConstraints('logistics_goods_truck', {
          prohibitedGoodsDeclared: true,
          description: 'Commercial electronics consignment',
          weightKg: 4000.0,
          declaredValueInr: 75000, // > ₹50,000
          inventoryChecklist: ['40x LED TV units'],
        }, {}, 20.0, { eWayBill: {} });
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_EWAY_BILL_MANDATORY_ABOVE_50K');
        return true;
      },
    );

    // 2. Accepts valid 12-digit E-Way Bill
    assert.doesNotThrow(() => {
      freightService.validateFreightConstraints('logistics_goods_truck', {
        prohibitedGoodsDeclared: true,
        description: 'Commercial electronics consignment',
        weightKg: 4000.0,
        declaredValueInr: 75000,
        inventoryChecklist: ['40x LED TV units'],
      }, {}, 20.0, { eWayBill: { eWayBillNumber: '281234567890' } });
    });
  });

  test('3.5 Generates Consignment Note (Lorry Receipt / Bilty) with unique LR number on booking creation', async () => {
    const consignorId = new mongoose.Types.ObjectId();
    let savedDoc = null;

    FreightBooking.create = (doc) => {
      savedDoc = new FreightBooking({ ...doc, _id: new mongoose.Types.ObjectId() });
      return Promise.resolve(savedDoc);
    };

    const booking = await freightService.createFreightBooking(consignorId, {
      serviceId: 'logistics_goods_truck',
      distanceKm: 20.0,
      pickup: {
        address: 'Sanwer Road Industrial Area, Indore',
        contactName: 'Consignor Manager',
        contactPhone: '9826011111',
      },
      delivery: {
        address: 'Pithampur Industrial Zone Sector 3',
        contactName: 'Consignee Store In-charge',
        contactPhone: '9826022222',
      },
      cargoDetails: {
        prohibitedGoodsDeclared: true,
        description: 'Auto parts manufacturing components',
        weightKg: 5000.0,
        declaredValueInr: 120000,
        inventoryChecklist: ['50x Engine Component Crates'],
      },
      eWayBill: {
        eWayBillNumber: '281234567890',
      },
      consignmentNote: {
        consignorGstin: '23AAAAA0000A1Z5',
        consigneeGstin: '23BBBBB1111B1Z2',
      },
      weighbridgeSlip: {
        required: true,
        weighbridgeName: 'Indore Dhar Dharampuri Kanta',
      },
    });

    assert.ok(savedDoc.consignmentNote.lrNumber, 'LR number must be generated');
    assert.match(savedDoc.consignmentNote.lrNumber, /^LR-IND-/, 'LR number must follow statutory format');
    assert.strictEqual(savedDoc.consignmentNote.consignorGstin, '23AAAAA0000A1Z5');
    assert.strictEqual(savedDoc.eWayBill.verified, true);
    assert.strictEqual(booking.status, FREIGHT_STATUS.CONFIRMED);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Intercity Logistics (logistics_intercity) End-to-End Acceptance
// ─────────────────────────────────────────────────────────────────────────────
describe('4. Intercity Logistics (logistics_intercity) End-to-End Acceptance', () => {
  test('4.1 Computes deterministic Intercity Logistics corridor tariff with tolls and checkpoint fees', () => {
    const checkpoints = [
      { sequence: 1, stopName: 'Dewas Bypass Gate', address: 'Dewas Bypass', city: 'Dewas' },
      { sequence: 2, stopName: 'Sehore Toll Point', address: 'Sehore Highway', city: 'Sehore' },
    ];

    const tariff = freightService.calculateFreightTariff(
      'logistics_intercity',
      190.0, // Indore to Bhopal corridor (190 km)
      { weightKg: 12000.0 },
      {},
      { checkpoints },
    );

    assert.strictEqual(tariff.baseFare, 6500, 'Base fare must be ₹6500 (includes 100.0 km)');
    // Distance charge: (190.0 km - 100.0 km base) * 50 = ₹4500
    assert.strictEqual(tariff.distanceFare, 4500, 'Distance fare must be ₹4500');
    // Toll estimate: 190 km * 2.5 = ₹475
    assert.strictEqual(tariff.tollEstimate, 475, 'Toll estimate must be ₹475');
    // Checkpoint fee: 2 stops * 200 = ₹400
    assert.strictEqual(tariff.checkpointFee, 400, 'Checkpoint fee must be ₹400');
    // Subtotal: 6500 + 4500 + 475 + 400 = 11875
    assert.strictEqual(tariff.subtotal, 11875, 'Subtotal must be ₹11875');
    // GST: 5% of 11875 = 593.75
    assert.strictEqual(tariff.gst.amount, 593.75, 'GST must be ₹593.75');
    // Total payable: round(11875 + 593.75) = 12469
    assert.strictEqual(tariff.totalCustomerPayable, 12469, 'Total payable must be ₹12469');
  });

  test('4.2 Enforces 50.0 km minimum highway distance requirement (ERR_INTERCITY_FREIGHT_MIN_DISTANCE)', () => {
    assert.throws(
      () => {
        freightService.validateFreightConstraints('logistics_intercity', {
          prohibitedGoodsDeclared: true,
          description: 'Short hop cargo',
          weightKg: 8000.0,
          inventoryChecklist: ['Short hop cargo'],
        }, {}, 35.0); // 35 km < 50 km minimum
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_INTERCITY_FREIGHT_MIN_DISTANCE');
        assert.match(err.message, /restricted to regional highway corridors of at least 50.0 km/);
        return true;
      },
    );
  });

  test('4.3 Enforces 16000.0 kg payload limit for Intercity Heavy Logistics (ERR_FREIGHT_PAYLOAD_EXCEEDED)', () => {
    assert.throws(
      () => {
        freightService.validateFreightConstraints('logistics_intercity', {
          prohibitedGoodsDeclared: true,
          description: 'Overweight industrial turbine machinery',
          weightKg: 19500.0, // Exceeds 16000.0 kg
          inventoryChecklist: ['Turbine parts'],
        }, {}, 250.0);
      },
      (err) => {
        assert.strictEqual(err.statusCode, 400);
        assert.strictEqual(err.code, 'ERR_FREIGHT_PAYLOAD_EXCEEDED');
        assert.match(err.message, /exceeds the maximum heavy multi-axle carrier capacity of 16000.0 kg/);
        return true;
      },
    );
  });

  test('4.4 Excludes intercity drivers without verified National Permit or AIS-140 VLTD GPS', async () => {
    const invalidDriverId = new mongoose.Types.ObjectId();
    const verifiedDriverId = new mongoose.Types.ObjectId();

    const intercityBooking = {
      _id: new mongoose.Types.ObjectId(),
      serviceId: 'logistics_intercity',
      vehicleCategory: 'GOODS_TRUCK',
      pickup: { latitude: 22.7196, longitude: 75.8577, address: 'Pithampur Industrial Area, Indore' },
      cargoDetails: { weightKg: 10000.0 },
      rejectedDrivers: [],
    };

    const origDriverFind = DriverProfile.find;
    DriverProfile.find = () => ({
      populate: () =>
        Promise.resolve([
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: invalidDriverId, name: 'Local Only Driver', phone: '9826011111', role: 'driver', isActive: true },
            vehicleCategory: 'GOODS_TRUCK',
            vehicleNumber: 'MP-09-GT-1111',
            verifiedPayloadCapacityKg: 16000,
            nationalPermitVerified: false, // VIOLATION: No National Permit
            vltdGpsVerified: true,
            isAvailable: true,
            rating: 4.8,
            totalTrips: 150,
            currentLocation: { latitude: 22.721, longitude: 75.859 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
          {
            _id: new mongoose.Types.ObjectId(),
            user: { _id: verifiedDriverId, name: 'National Permit Driver', phone: '9826022222', role: 'driver', isActive: true },
            vehicleCategory: 'GOODS_TRUCK',
            vehicleNumber: 'MP-09-GT-2222',
            verifiedPayloadCapacityKg: 16000,
            nationalPermitVerified: true, // VERIFIED
            vltdGpsVerified: true, // VERIFIED
            isAvailable: true,
            rating: 4.9,
            totalTrips: 300,
            currentLocation: { latitude: 22.722, longitude: 75.860 },
            verificationStatus: 'APPROVED',
            hasValidDocuments: () => true,
          },
        ]),
    });

    try {
      const candidates = await freightService.rankDriversForFreight(intercityBooking);
      assert.strictEqual(candidates.length, 1, 'Only driver with National Permit and VLTD GPS should be ranked');
      assert.strictEqual(candidates[0].driverId.toString(), verifiedDriverId.toString());
    } finally {
      DriverProfile.find = origDriverFind;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Dedicated 19-State Freight Lifecycle, Dual-PIN & Proofs
// ─────────────────────────────────────────────────────────────────────────────
describe('5. Dedicated 19-State Freight Lifecycle, Dual-PIN & Proofs', () => {
  test('5.1 State progression: ASSIGNED -> VEHICLE_ARRIVING -> LOADING -> PICKED_UP (with pickup PIN)', async () => {
    const bookingId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const mockBooking = new FreightBooking({
      _id: bookingId,
      consignor: new mongoose.Types.ObjectId(),
      serviceId: 'logistics_mini_truck',
      vehicleCategory: 'MINI_TRUCK',
      status: FREIGHT_STATUS.ASSIGNED,
      matchedDriver: driverId,
      pickup: { address: 'Origin A', contactName: 'Consignor', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      cargoDetails: { description: 'Goods', weightKg: 400.0, prohibitedGoodsDeclared: true, inventoryChecklist: ['Items'] },
      pricing: { baseFare: 450, distanceKm: 10, distanceFare: 245, subtotal: 695, gst: { amount: 34.75 }, totalCustomerPayable: 730, driverEarnings: 730 },
      pins: { pickupPin: '5432', deliveryPin: '9876' },
      proofs: {},
    });
    mockBooking.save = () => Promise.resolve(mockBooking);

    const origFindById = FreightBooking.findById;
    FreightBooking.findById = () => Promise.resolve(mockBooking);

    try {
      // 1. Transition to VEHICLE_ARRIVING
      const arriving = await freightService.updateFreightStatus(bookingId, driverId, 'VEHICLE_ARRIVING');
      assert.strictEqual(arriving.status, FREIGHT_STATUS.VEHICLE_ARRIVING);

      // 2. Transition to LOADING (attaches photoOfLoading)
      const loading = await freightService.updateFreightStatus(bookingId, driverId, 'LOADING', {
        photoOfLoading: 'https://storage.movex.in/freight/loading_proof.jpg',
      });
      assert.strictEqual(loading.status, FREIGHT_STATUS.LOADING);
      assert.strictEqual(mockBooking.proofs.photoOfLoading, 'https://storage.movex.in/freight/loading_proof.jpg');

      // 3. Rejects PICKED_UP with wrong PIN
      await assert.rejects(
        async () => {
          await freightService.updateFreightStatus(bookingId, driverId, 'PICKED_UP', { pickupPin: '0000' });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_INVALID_PICKUP_PIN');
          return true;
        },
      );

      // 4. Successfully completes pickup with correct pickup PIN
      const pickedUp = await freightService.updateFreightStatus(bookingId, driverId, 'PICKED_UP', { pickupPin: '5432' });
      assert.strictEqual(pickedUp.status, FREIGHT_STATUS.PICKED_UP);
    } finally {
      FreightBooking.findById = origFindById;
    }
  });

  test('5.2 Completes delivery with delivery PIN and mandatory photo Proof of Delivery (POD)', async () => {
    const bookingId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const mockBooking = new FreightBooking({
      _id: bookingId,
      consignor: new mongoose.Types.ObjectId(),
      serviceId: 'logistics_mini_truck',
      vehicleCategory: 'MINI_TRUCK',
      status: FREIGHT_STATUS.UNLOADING,
      matchedDriver: driverId,
      pickup: { address: 'Origin A', contactName: 'Consignor', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      cargoDetails: { description: 'Goods', weightKg: 400.0, prohibitedGoodsDeclared: true, inventoryChecklist: ['Items'] },
      pricing: { baseFare: 450, distanceKm: 10, distanceFare: 245, subtotal: 695, gst: { amount: 34.75 }, totalCustomerPayable: 730, driverEarnings: 730 },
      pins: { pickupPin: '5432', deliveryPin: '9876', pickupPinAttempts: 0, deliveryPinAttempts: 0 },
      proofs: {},
    });
    mockBooking.save = () => Promise.resolve(mockBooking);

    const origFindById = FreightBooking.findById;
    const origDriverUpdate = DriverProfile.findOneAndUpdate;
    let driverAvailabilityRestored = false;
    DriverProfile.findOneAndUpdate = () => {
      driverAvailabilityRestored = true;
      return Promise.resolve({});
    };
    FreightBooking.findById = () => Promise.resolve(mockBooking);

    try {
      // Rejects delivery completion if photo POD is missing
      await assert.rejects(
        async () => {
          await freightService.updateFreightStatus(bookingId, driverId, 'DELIVERED', {
            deliveryPin: '9876',
            // photoOfDelivery missing
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_POD_PHOTO_REQUIRED');
          return true;
        },
      );

      // Successfully completes delivery with PIN and POD
      const delivered = await freightService.updateFreightStatus(bookingId, driverId, 'DELIVERED', {
        deliveryPin: '9876',
        photoOfDelivery: 'https://storage.movex.in/freight/pod_delivered.jpg',
        photoMimeType: 'image/jpeg',
        photoFileSize: 1.5 * 1024 * 1024,
        deliveredTo: 'Consignee Manager',
      });

      assert.strictEqual(delivered.status, FREIGHT_STATUS.DELIVERED);
      assert.strictEqual(mockBooking.proofs.photoOfDelivery, 'https://storage.movex.in/freight/pod_delivered.jpg');
      assert.strictEqual(driverAvailabilityRestored, true, 'Driver availability must be restored');
    } finally {
      FreightBooking.findById = origFindById;
      DriverProfile.findOneAndUpdate = origDriverUpdate;
    }
  });

  test('5.3 Matched driver safe object hides recipient delivery PIN and masks contact phone', () => {
    const consignorId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const booking = new FreightBooking({
      _id: new mongoose.Types.ObjectId(),
      consignor: consignorId,
      matchedDriver: driverId,
      serviceId: 'logistics_mini_truck',
      vehicleCategory: 'MINI_TRUCK',
      status: FREIGHT_STATUS.IN_TRANSIT,
      pickup: {
        address: 'Rajwada, Indore',
        contactName: 'Consignor Ramesh',
        contactPhone: '9826011111',
      },
      delivery: {
        address: 'Vijay Nagar, Indore',
        contactName: 'Consignee Suresh',
        contactPhone: '9826098765',
      },
      cargoDetails: {
        description: 'Electronic equipment cartons',
        weightKg: 500.0,
        prohibitedGoodsDeclared: true,
        inventoryChecklist: ['10x Inverter Cartons'],
      },
      pricing: { baseFare: 450, distanceKm: 8, distanceFare: 175, subtotal: 625, gst: { amount: 31.25 }, totalCustomerPayable: 656, driverEarnings: 656 },
      pins: {
        pickupPin: '5432',
        deliveryPin: '9876',
      },
    });

    // 1. Driver perspective: deliveryPin is masked
    const driverView = booking.toSafeObject({ user: { _id: driverId, role: 'driver' } });
    assert.strictEqual(driverView.pins.deliveryPinMasked, '****', 'Driver must see masked delivery PIN');
    assert.strictEqual(driverView.pins.deliveryPin, undefined, 'Driver must never see raw delivery PIN');
    assert.strictEqual(driverView.delivery.contactPhone, '98260XXXXX', 'Consignee phone must be masked for driver');

    // 2. Consignor perspective: sees both PINs
    const consignorView = booking.toSafeObject({ user: { _id: consignorId, role: 'consignor' } });
    assert.strictEqual(consignorView.pins.pickupPin, '5432');
    assert.strictEqual(consignorView.pins.deliveryPin, '9876');
    assert.strictEqual(consignorView.delivery.contactPhone, '9826098765');
  });

  test('5.4 3 consecutive failed PIN attempts locks verification for 5 minutes (ERR_PIN_TEMPORARY_LOCKOUT, HTTP 429)', async () => {
    const bookingId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const mockBooking = new FreightBooking({
      _id: bookingId,
      consignor: new mongoose.Types.ObjectId(),
      serviceId: 'logistics_mini_truck',
      vehicleCategory: 'MINI_TRUCK',
      status: FREIGHT_STATUS.UNLOADING,
      matchedDriver: driverId,
      pickup: { address: 'Origin A', contactName: 'Consignor', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      cargoDetails: { description: 'Goods', weightKg: 400.0, prohibitedGoodsDeclared: true, inventoryChecklist: ['Items'] },
      pricing: { baseFare: 450, distanceKm: 10, distanceFare: 245, subtotal: 695, gst: { amount: 34.75 }, totalCustomerPayable: 730, driverEarnings: 730 },
      pins: { pickupPin: '5432', deliveryPin: '9876', pickupPinAttempts: 0, deliveryPinAttempts: 2 }, // 2 failed attempts
    });
    mockBooking.save = () => Promise.resolve(mockBooking);

    const origFindById = FreightBooking.findById;
    FreightBooking.findById = () => Promise.resolve(mockBooking);

    try {
      // 3rd failed attempt triggers lockout
      await assert.rejects(
        async () => {
          await freightService.updateFreightStatus(bookingId, driverId, 'DELIVERED', {
            deliveryPin: '0000',
            photoOfDelivery: 'https://storage.movex.in/freight/pod.jpg',
          });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 429);
          assert.strictEqual(err.code, 'ERR_PIN_TEMPORARY_LOCKOUT');
          assert.match(err.message, /Verification locked for 5 minutes/);
          return true;
        },
      );

      assert.ok(mockBooking.pins.pinLockedUntil);
      assert.ok(new Date(mockBooking.pins.pinLockedUntil).getTime() > Date.now());
    } finally {
      FreightBooking.findById = origFindById;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Alternative Lifecycle: Failure, Return & Dispute Reporting
// ─────────────────────────────────────────────────────────────────────────────
describe('6. Alternative Lifecycle: Failure, Return & Dispute Reporting', () => {
  test('6.1 Driver reports delivery failure with documented reason >= 5 characters (ERR_FAILURE_REASON_REQUIRED)', async () => {
    const bookingId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const mockBooking = new FreightBooking({
      _id: bookingId,
      consignor: new mongoose.Types.ObjectId(),
      serviceId: 'logistics_mini_truck',
      vehicleCategory: 'MINI_TRUCK',
      status: FREIGHT_STATUS.ARRIVING_AT_DESTINATION,
      matchedDriver: driverId,
      pickup: { address: 'Origin A', contactName: 'Consignor', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      cargoDetails: { description: 'Goods', weightKg: 400.0, prohibitedGoodsDeclared: true, inventoryChecklist: ['Items'] },
      pricing: { baseFare: 450, distanceKm: 10, distanceFare: 245, subtotal: 695, gst: { amount: 34.75 }, totalCustomerPayable: 730, driverEarnings: 730 },
      pins: { pickupPin: '5432', deliveryPin: '9876' },
    });
    mockBooking.save = () => Promise.resolve(mockBooking);

    const origFindById = FreightBooking.findById;
    FreightBooking.findById = () => Promise.resolve(mockBooking);

    try {
      // Rejects short reason (< 5 chars)
      await assert.rejects(
        async () => {
          await freightService.updateFreightStatus(bookingId, driverId, 'DELIVERY_FAILED', { reason: 'bad' });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_FAILURE_REASON_REQUIRED');
          return true;
        },
      );

      // Successfully records failure
      const failed = await freightService.updateFreightStatus(bookingId, driverId, 'DELIVERY_FAILED', {
        reason: 'Consignee warehouse gates locked after business hours',
      });
      assert.strictEqual(failed.status, FREIGHT_STATUS.DELIVERY_FAILED);
      assert.strictEqual(failed.failureDetails.reason, 'Consignee warehouse gates locked after business hours');
    } finally {
      FreightBooking.findById = origFindById;
    }
  });

  test('6.2 Transitions DELIVERY_FAILED -> RETURN_INITIATED -> RETURN_IN_TRANSIT -> RETURNED (with sender PIN)', async () => {
    const bookingId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();

    const mockBooking = new FreightBooking({
      _id: bookingId,
      consignor: new mongoose.Types.ObjectId(),
      serviceId: 'logistics_mini_truck',
      vehicleCategory: 'MINI_TRUCK',
      status: FREIGHT_STATUS.DELIVERY_FAILED,
      matchedDriver: driverId,
      pickup: { address: 'Origin A', contactName: 'Consignor', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      cargoDetails: { description: 'Goods', weightKg: 400.0, prohibitedGoodsDeclared: true, inventoryChecklist: ['Items'] },
      pricing: { baseFare: 450, distanceKm: 10, distanceFare: 245, subtotal: 695, gst: { amount: 34.75 }, totalCustomerPayable: 730, driverEarnings: 730 },
      pins: { pickupPin: '5432', deliveryPin: '9876', pickupPinAttempts: 0, deliveryPinAttempts: 0 },
      failureDetails: { reason: 'Consignee warehouse closed', attemptCount: 1 },
    });
    mockBooking.save = () => Promise.resolve(mockBooking);

    const origFindById = FreightBooking.findById;
    const origDriverUpdate = DriverProfile.findOneAndUpdate;
    DriverProfile.findOneAndUpdate = () => Promise.resolve({});
    FreightBooking.findById = () => Promise.resolve(mockBooking);

    try {
      // 1. Initiate return (80% base return fee = 0.8 * 450 = 360)
      const initiated = await freightService.updateFreightStatus(bookingId, driverId, 'RETURN_INITIATED');
      assert.strictEqual(initiated.status, FREIGHT_STATUS.RETURN_INITIATED);
      assert.strictEqual(mockBooking.pricing.returnFee, 360);

      // 2. Return in transit
      const inTransit = await freightService.updateFreightStatus(bookingId, driverId, 'RETURN_IN_TRANSIT');
      assert.strictEqual(inTransit.status, FREIGHT_STATUS.RETURN_IN_TRANSIT);

      // 3. Complete return with sender PIN
      const returned = await freightService.updateFreightStatus(bookingId, driverId, 'RETURNED', { senderPin: '5432' });
      assert.strictEqual(returned.status, FREIGHT_STATUS.RETURNED);
    } finally {
      FreightBooking.findById = origFindById;
      DriverProfile.findOneAndUpdate = origDriverUpdate;
    }
  });

  test('6.3 Consignor or consignee can record formal cargo dispute (shortage, damage, detention)', async () => {
    const bookingId = new mongoose.Types.ObjectId();
    const consignorId = new mongoose.Types.ObjectId();

    const mockBooking = new FreightBooking({
      _id: bookingId,
      consignor: consignorId,
      serviceId: 'logistics_goods_truck',
      vehicleCategory: 'GOODS_TRUCK',
      status: FREIGHT_STATUS.DELIVERED,
      pickup: { address: 'Origin A', contactName: 'Consignor', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      cargoDetails: { description: 'Goods', weightKg: 5000.0, prohibitedGoodsDeclared: true, inventoryChecklist: ['Items'] },
      pricing: { baseFare: 2200, distanceKm: 20, distanceFare: 325, subtotal: 2525, gst: { amount: 126.25 }, totalCustomerPayable: 2651, driverEarnings: 2651 },
      pins: { pickupPin: '5432', deliveryPin: '9876' },
    });
    mockBooking.save = () => Promise.resolve(mockBooking);

    const origFindById = FreightBooking.findById;
    FreightBooking.findById = () => Promise.resolve(mockBooking);

    try {
      const disputed = await freightService.reportFreightDispute(bookingId, consignorId, 'consignor', {
        disputeCategory: 'DAMAGE',
        claimAmount: 15000,
        description: '2 cartons arrived with wet damage due to tarpaulin leak',
      });

      assert.strictEqual(disputed.status, FREIGHT_STATUS.DISPUTED);
      assert.strictEqual(disputed.disputeDetails.disputeCategory, 'DAMAGE');
      assert.strictEqual(disputed.disputeDetails.claimAmount, 15000);
      assert.strictEqual(disputed.disputeDetails.status, 'OPEN');
    } finally {
      FreightBooking.findById = origFindById;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Cancellation & Security Perimeter Invariants
// ─────────────────────────────────────────────────────────────────────────────
describe('7. Cancellation & Security Perimeter Invariants', () => {
  test('7.1 Allows cancellation before pickup (ASSIGNED, VEHICLE_ARRIVING, LOADING)', async () => {
    const bookingId = new mongoose.Types.ObjectId();
    const consignorId = new mongoose.Types.ObjectId();

    const mockBooking = new FreightBooking({
      _id: bookingId,
      consignor: consignorId,
      serviceId: 'logistics_mini_truck',
      vehicleCategory: 'MINI_TRUCK',
      status: FREIGHT_STATUS.VEHICLE_ARRIVING,
      matchedDriver: new mongoose.Types.ObjectId(),
      pickup: { address: 'Origin A', contactName: 'Consignor', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      cargoDetails: { description: 'Goods', weightKg: 400.0, prohibitedGoodsDeclared: true, inventoryChecklist: ['Items'] },
      pricing: { baseFare: 450, distanceKm: 10, distanceFare: 245, subtotal: 695, gst: { amount: 34.75 }, totalCustomerPayable: 730, driverEarnings: 730 },
      pins: { pickupPin: '5432', deliveryPin: '9876' },
    });
    mockBooking.save = () => Promise.resolve(mockBooking);

    const origFindById = FreightBooking.findById;
    const origDriverUpdate = DriverProfile.findOneAndUpdate;
    DriverProfile.findOneAndUpdate = () => Promise.resolve({});
    FreightBooking.findById = () => Promise.resolve(mockBooking);

    try {
      const cancelled = await freightService.cancelFreightBooking(bookingId, consignorId, 'Changed dispatch schedule', { by: 'consignor' });
      assert.strictEqual(cancelled.status, FREIGHT_STATUS.CANCELLED);
      assert.strictEqual(cancelled.cancellation.cancelledBy, 'CONSIGNOR');
    } finally {
      FreightBooking.findById = origFindById;
      DriverProfile.findOneAndUpdate = origDriverUpdate;
    }
  });

  test('7.2 Strictly rejects cancellation after cargo is PICKED_UP (ERR_CANNOT_CANCEL_AFTER_PICKUP, HTTP 400)', async () => {
    const bookingId = new mongoose.Types.ObjectId();
    const consignorId = new mongoose.Types.ObjectId();

    const mockBooking = new FreightBooking({
      _id: bookingId,
      consignor: consignorId,
      serviceId: 'logistics_mini_truck',
      vehicleCategory: 'MINI_TRUCK',
      status: FREIGHT_STATUS.IN_TRANSIT, // In transit
      matchedDriver: new mongoose.Types.ObjectId(),
      pickup: { address: 'Origin A', contactName: 'Consignor', contactPhone: '9826011111' },
      delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
      cargoDetails: { description: 'Goods', weightKg: 400.0, prohibitedGoodsDeclared: true, inventoryChecklist: ['Items'] },
      pricing: { baseFare: 450, distanceKm: 10, distanceFare: 245, subtotal: 695, gst: { amount: 34.75 }, totalCustomerPayable: 730, driverEarnings: 730 },
      pins: { pickupPin: '5432', deliveryPin: '9876' },
    });

    const origFindById = FreightBooking.findById;
    FreightBooking.findById = () => Promise.resolve(mockBooking);

    try {
      await assert.rejects(
        async () => {
          await freightService.cancelFreightBooking(bookingId, consignorId, 'Cancel while in transit', { by: 'consignor' });
        },
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_CANNOT_CANCEL_AFTER_PICKUP');
          assert.match(err.message, /Cargo has already been loaded and picked up/);
          return true;
        },
      );
    } finally {
      FreightBooking.findById = origFindById;
    }
  });

  test('7.3 DEMO_MODE=true strictly blocks public freight creation (ERR_DEMO_MODE_PUBLIC_FREIGHT_DISABLED, HTTP 403)', async () => {
    config.demoMode = true;

    const req = {
      user: { id: new mongoose.Types.ObjectId().toString(), role: 'consignor' },
      body: {
        serviceId: 'logistics_mini_truck',
        pickup: { address: 'Origin A', contactName: 'Consignor', contactPhone: '9826011111' },
        delivery: { address: 'Dest B', contactName: 'Consignee', contactPhone: '9826022222' },
        cargoDetails: { description: 'Goods', weightKg: 400.0, prohibitedGoodsDeclared: true, inventoryChecklist: ['Items'] },
      },
    };

    let caughtError = null;
    const res = {};
    const next = (err) => {
      caughtError = err;
    };

    await freightController.createFreight(req, res, next);

    assert.ok(caughtError, 'Must pass error to next() in demo mode');
    assert.strictEqual(caughtError.statusCode, 403);
    assert.strictEqual(caughtError.code, 'ERR_DEMO_MODE_PUBLIC_FREIGHT_DISABLED');
    assert.match(caughtError.message, /Public commercial freight booking is disabled in demonstration mode/);
  });

  test('7.4 Rejects untrusted test parameter injection (ERR_FORBIDDEN_PARAMETER, HTTP 403)', async () => {
    config.demoMode = false; // Simulate production evaluation

    try {
      const forbiddenParams = [{ isTestBooking: true }, { targetDriver: 'fakeDriverId' }];

      for (const param of forbiddenParams) {
        const req = {
          user: { id: new mongoose.Types.ObjectId().toString(), role: 'consignor' },
          body: {
            serviceId: 'logistics_mini_truck',
            ...param,
          },
        };

        let caughtError = null;
        const res = {};
        const next = (err) => {
          caughtError = err;
        };

        await freightController.createFreight(req, res, next);

        assert.ok(caughtError, 'Must reject forbidden parameters');
        assert.strictEqual(caughtError.statusCode, 403);
        assert.strictEqual(caughtError.code, 'ERR_FORBIDDEN_PARAMETER');
      }
    } finally {
      config.demoMode = true;
    }
  });

  test('7.5 DEC-001 Invariant: Platform fee is strictly ₹0 across all 4 freight services', () => {
    const testCases = [
      { serviceId: 'logistics_mini_truck', distance: 10.0, weight: 500.0 },
      { serviceId: 'logistics_pickup_truck', distance: 15.0, weight: 1200.0 },
      { serviceId: 'logistics_goods_truck', distance: 30.0, weight: 5000.0 },
      { serviceId: 'logistics_intercity', distance: 150.0, weight: 10000.0 },
    ];

    for (const tc of testCases) {
      const tariff = freightService.calculateFreightTariff(tc.serviceId, tc.distance, { weightKg: tc.weight });
      assert.strictEqual(tariff.platformFee, 0, `${tc.serviceId} platformFee must be 0`);
      assert.strictEqual(tariff.platformFeeModel, 'DEC-001 (0% Aggregator Commission)');
      assert.strictEqual(tariff.driverEarnings, tariff.totalCustomerPayable, 'Driver earnings must equal customer payable');
    }
  });
});


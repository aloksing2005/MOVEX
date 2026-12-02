/**
 * MOVEX — Multi-Service Catalog & Specialized Tariff Engine Tests
 *
 * Automated unit and integration tests verifying all 14 services in the
 * MOVEX Indian mobility, passenger transport, parcel delivery, and logistics catalog.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  SERVICE_IDS,
  SERVICE_ID_LIST,
  SERVICE_SECTORS,
  SERVICE_CATALOG,
  getServiceDefinition,
  getServicesBySector,
  READINESS_STATUS,
} from '../src/config/serviceCatalog.js';

import {
  validateServiceBookingConstraints,
  calculateServiceFare,
  getServicePortfolioOverview,
} from '../src/services/serviceCatalogService.js';

import {
  getServiceCatalogList,
  getServiceCatalogDetail,
  estimateRide,
} from '../src/controllers/rideController.js';

describe('MOVEX Multi-Service Catalog & Real-World Operations (14 Services)', () => {
  test('1. Catalog Completeness: All 14 services are registered and configured', () => {
    assert.strictEqual(SERVICE_ID_LIST.length, 14, 'Exactly 14 services must be defined in the catalog');

    const expectedServices = [
      // Passenger Mobility (1 to 7)
      'CAR_CAB',
      'BIKE_TAXI',
      'SCOOTER_TAXI',
      'AUTO_RICKSHAW',
      'E_RICKSHAW',
      'INTERCITY_CAB',
      'CARPOOLING',
      // Parcel & Logistics (8 to 14)
      'BIKE_PARCEL',
      'SCOOTER_PARCEL',
      'E_RICKSHAW_GOODS',
      'MINI_TRUCK',
      'PICKUP_TRUCK',
      'GOODS_TRUCK',
      'INTERCITY_LOGISTICS',
    ];

    for (const serviceId of expectedServices) {
      assert.ok(SERVICE_CATALOG[serviceId], `Service ${serviceId} must be present in catalog`);
      const def = getServiceDefinition(serviceId);
      assert.strictEqual(def.id, serviceId);
      assert.ok(def.name, `${serviceId} must have a name`);
      assert.ok(def.sector, `${serviceId} must belong to a sector`);
      assert.ok(def.capacity, `${serviceId} must declare capacity`);
      assert.ok(def.vehicleRequirements, `${serviceId} must declare vehicle requirements`);
      assert.ok(def.pricingModel, `${serviceId} must declare pricing model`);
      assert.ok(def.dispatch, `${serviceId} must declare dispatch model`);
      assert.ok(def.cancellation, `${serviceId} must declare cancellation rules`);
      assert.ok(def.safety, `${serviceId} must declare safety controls`);
      assert.ok(Array.isArray(def.regulatoryDependencies), `${serviceId} must declare regulatory dependencies`);
      assert.ok(def.regulatoryDependencies.length > 0, `${serviceId} must have at least 1 regulatory dependency`);
      assert.strictEqual(def.readinessStatus, READINESS_STATUS.PARTIALLY_IMPLEMENTED);
    }
  });

  test('2. Sector Partitioning: Exactly 7 passenger and 7 parcel/logistics services', () => {
    const passengerServices = getServicesBySector(SERVICE_SECTORS.PASSENGER_MOBILITY);
    const logisticsServices = getServicesBySector(SERVICE_SECTORS.PARCEL_LOGISTICS);

    assert.strictEqual(passengerServices.length, 7, 'Must have 7 passenger mobility services');
    assert.strictEqual(logisticsServices.length, 7, 'Must have 7 parcel/logistics services');
  });

  test('3. Passenger Mobility: Car / Cab fare with night surcharge and Section 9(5) CGST', () => {
    // 10 km trip during daytime
    const dayFare = calculateServiceFare(SERVICE_IDS.CAR_CAB, {
      distanceKm: 10,
      durationMinutes: 25,
      isNightTime: false,
    });

    // Base: 75 (for 2.5km) + (7.5km * 25 = 187.5) + (25min * 1.5 = 37.5) = 300 net
    assert.strictEqual(dayFare.baseFare, 75);
    assert.strictEqual(dayFare.distanceCharge, 187.5);
    assert.strictEqual(dayFare.timeCharge, 37.5);
    assert.strictEqual(dayFare.netFare, 300);
    assert.strictEqual(dayFare.gst.rate, 0.05); // 5% CGST/SGST under Sec 9(5)
    assert.strictEqual(dayFare.gst.amount, 15);
    assert.strictEqual(dayFare.totalPayable, 315);
    assert.strictEqual(dayFare.platformCommission, 0.0); // DEC-001 0% commission

    // 10 km trip at night (25% surcharge)
    const nightFare = calculateServiceFare(SERVICE_IDS.CAR_CAB, {
      distanceKm: 10,
      durationMinutes: 25,
      isNightTime: true,
    });
    assert.ok(nightFare.extraCharges.nightSurcharge > 0);
    assert.ok(nightFare.totalPayable > dayFare.totalPayable);
  });

  test('4. Passenger Mobility: Bike Taxi & Scooter Taxi solo commuting rates', () => {
    const bikeFare = calculateServiceFare(SERVICE_IDS.BIKE_TAXI, {
      distanceKm: 5,
      durationMinutes: 12,
    });
    // Base: 25 (1.5km) + 3.5 * 12 = 42 + 12 * 0.75 = 9 => 76 net
    assert.strictEqual(bikeFare.serviceId, SERVICE_IDS.BIKE_TAXI);
    assert.strictEqual(bikeFare.netFare, 76);
    assert.strictEqual(bikeFare.gst.rate, 0.05);

    const scooterFare = calculateServiceFare(SERVICE_IDS.SCOOTER_TAXI, {
      distanceKm: 5,
      durationMinutes: 12,
    });
    // Base: 22 (1.5km) + 3.5 * 11 = 38.5 + 12 * 0.7 = 8.4 => 68.9 => 69 net
    assert.strictEqual(scooterFare.serviceId, SERVICE_IDS.SCOOTER_TAXI);
    assert.strictEqual(scooterFare.netFare, 69);
  });

  test('5. Passenger Mobility: Auto-Rickshaw tariff compliance and minimum fare', () => {
    // Very short trip (0.8 km) triggers minimum fare of ₹50
    const shortAuto = calculateServiceFare(SERVICE_IDS.AUTO_RICKSHAW, {
      distanceKm: 0.8,
      durationMinutes: 4,
    });
    assert.strictEqual(shortAuto.netFare, 50, 'Minimum auto fare must be enforced');
    assert.strictEqual(shortAuto.minimumFareEnforced, true);
  });

  test('6. Passenger Mobility: E-Rickshaw short-hop feeder & distance constraint', () => {
    const validERickshaw = calculateServiceFare(SERVICE_IDS.E_RICKSHAW, {
      distanceKm: 3.5,
      durationMinutes: 12,
    });
    assert.ok(validERickshaw.netFare > 0);

    // Trip exceeding 12 km must throw AppError
    assert.throws(
      () => {
        calculateServiceFare(SERVICE_IDS.E_RICKSHAW, { distanceKm: 15 });
      },
      (err) => err.statusCode === 400 && err.message.includes('12 km'),
    );
  });

  test('7. Passenger Mobility: Intercity Cab deadhead fee and minimum distance', () => {
    // Trip under 30 km must be rejected
    assert.throws(
      () => {
        calculateServiceFare(SERVICE_IDS.INTERCITY_CAB, { distanceKm: 20 });
      },
      (err) => err.statusCode === 400 && err.message.includes('30 km'),
    );

    // 100 km one-way intercity trip (e.g. Indore to Ujjain round-trip or Indore to Bhopal)
    const intercity = calculateServiceFare(SERVICE_IDS.INTERCITY_CAB, {
      distanceKm: 100,
      isOneWay: true,
    });
    assert.strictEqual(intercity.extraCharges.driverDailyAllowance, 300);
    assert.strictEqual(intercity.extraCharges.deadheadCharge, 1200); // 100km * 12
    assert.ok(intercity.totalPayable > 3000);
  });

  test('8. Passenger Mobility: Carpooling strict statutory cost-sharing ceiling', () => {
    // 50 km carpooling trip for 2 seats
    const poolFare = calculateServiceFare(SERVICE_IDS.CARPOOLING, {
      distanceKm: 50,
      seatsRequested: 2,
    });

    // MoRTH cap: ₹6.0/km per seat * 50km * 2 seats = ₹600 max
    assert.ok(poolFare.totalPayable <= 600, 'Carpooling must not exceed statutory cost-recovery ceiling');
    assert.strictEqual(poolFare.gst.rate, 0.0, 'Carpooling is exempt from commercial GST');
    assert.strictEqual(poolFare.extraCharges.seatsBooked, 2);

    // Rejecting booking with > 3 seats
    assert.throws(
      () => {
        calculateServiceFare(SERVICE_IDS.CARPOOLING, { distanceKm: 50, seatsRequested: 4 });
      },
      (err) => err.statusCode === 400 && err.message.includes('1 and 3 seats'),
    );
  });

  test('9. Parcel & Logistics: Bike Parcel weight tiering and 18% GST (SAC 9968)', () => {
    // 5 kg parcel (2 kg base + 3 kg extra at ₹5/kg) over 8 km
    const parcelFare = calculateServiceFare(SERVICE_IDS.BIKE_PARCEL, {
      distanceKm: 8,
      weightKg: 5.0,
    });
    // Base: 40 (2km) + 6km * 14 = 84 + 3kg * 5 = 15 => 139 net
    assert.strictEqual(parcelFare.extraCharges.weightSurcharge, 15);
    assert.strictEqual(parcelFare.netFare, 139);
    assert.strictEqual(parcelFare.gst.rate, 0.18, 'Courier services carry 18% GST');
    assert.strictEqual(parcelFare.gst.amount, 25.02);
    assert.strictEqual(parcelFare.totalPayable, 164);

    // Rejecting overweight parcel (> 5 kg)
    assert.throws(
      () => {
        calculateServiceFare(SERVICE_IDS.BIKE_PARCEL, { distanceKm: 5, weightKg: 10 });
      },
      (err) => err.statusCode === 400 && err.message.includes('exceeds maximum permitted capacity'),
    );
  });

  test('10. Parcel & Logistics: Scooter Parcel fragile handling fee', () => {
    const fragileParcel = calculateServiceFare(SERVICE_IDS.SCOOTER_PARCEL, {
      distanceKm: 6,
      weightKg: 2.0,
      fragile: true,
    });
    assert.strictEqual(fragileParcel.extraCharges.fragileHandlingFee, 15);
    assert.strictEqual(fragileParcel.gst.rate, 0.18);
  });

  test('11. Parcel & Logistics: E-Rickshaw Local Goods commercial zone distance constraint', () => {
    const goodsECart = calculateServiceFare(SERVICE_IDS.E_RICKSHAW_GOODS, {
      distanceKm: 8,
      weightKg: 200,
    });
    assert.ok(goodsECart.netFare >= 150);

    // Exceeding local 15 km limit
    assert.throws(
      () => {
        calculateServiceFare(SERVICE_IDS.E_RICKSHAW_GOODS, { distanceKm: 20 });
      },
      (err) => err.statusCode === 400 && err.message.includes('15 km'),
    );
  });

  test('12. Logistics: Mini Truck (Tata Ace) with loading helpers and floor carrying fees', () => {
    // 15 km trip with 2 helpers and 2nd floor delivery without lift
    const miniTruckFare = calculateServiceFare(SERVICE_IDS.MINI_TRUCK, {
      distanceKm: 15,
      helpersCount: 2,
      floorsWithoutLift: 2,
    });

    // Base: 450 (3km) + 12km * 35 = 420 => 870 freight
    // Helpers: 2 * 250 = 500
    // Floor surcharge: 2 * 50 = 100
    // Net: 1470
    assert.strictEqual(miniTruckFare.extraCharges.helperLaborFee, 500);
    assert.strictEqual(miniTruckFare.extraCharges.floorCarryingFee, 100);
    assert.strictEqual(miniTruckFare.netFare, 1470);
    assert.strictEqual(miniTruckFare.gst.rate, 0.05, '5% Goods Transport Agency GST');
  });

  test('13. Logistics: Pickup Truck (Bolero 1.5T) heavier payload calculation', () => {
    const pickupFare = calculateServiceFare(SERVICE_IDS.PICKUP_TRUCK, {
      distanceKm: 20,
      helpersCount: 1,
      floorsWithoutLift: 1,
    });
    assert.strictEqual(pickupFare.extraCharges.helperLaborFee, 350);
    assert.strictEqual(pickupFare.extraCharges.floorCarryingFee, 75);
    assert.ok(pickupFare.netFare > 1800);
  });

  test('14. Logistics: Heavy Goods Truck & Intercity Logistics FTL freight validation', () => {
    // Heavy truck (e.g. 50 km industrial freight to Pithampur)
    const heavyTruck = calculateServiceFare(SERVICE_IDS.GOODS_TRUCK, {
      distanceKm: 50,
    });
    assert.strictEqual(heavyTruck.extraCharges.eWayBillMandatory, true);
    assert.strictEqual(heavyTruck.gst.rate, 0.05);

    // Intercity logistics under 50 km rejected
    assert.throws(
      () => {
        calculateServiceFare(SERVICE_IDS.INTERCITY_LOGISTICS, { distanceKm: 30 });
      },
      (err) => err.statusCode === 400 && err.message.includes('50 km'),
    );

    // 250 km highway corridor freight
    const intercityLogistics = calculateServiceFare(SERVICE_IDS.INTERCITY_LOGISTICS, {
      distanceKm: 250,
    });
    assert.ok(intercityLogistics.netFare >= 14000);
    assert.strictEqual(intercityLogistics.gst.rate, 0.05);
  });

  test('15. Service Portfolio Overview returns complete status for all 14 services', () => {
    const overview = getServicePortfolioOverview();
    assert.strictEqual(overview.length, 14);

    for (const item of overview) {
      assert.ok(item.id);
      assert.ok(item.name);
      assert.ok(item.sector);
      assert.ok(item.vehicleCategory);
      assert.strictEqual(item.readinessStatus, READINESS_STATUS.PARTIALLY_IMPLEMENTED);
      assert.ok(item.baseFare > 0);
      assert.ok(item.perKmRate > 0);
      assert.ok(item.dispatchModel);
      assert.ok(item.regulatoryDependenciesCount > 0);
    }
  });

  test('16. Error Handling: Rejects invalid or missing service IDs', () => {
    assert.throws(
      () => {
        calculateServiceFare('INVALID_SERVICE_NAME', { distanceKm: 10 });
      },
      (err) => err.statusCode === 400 && err.message.includes('Unknown service'),
    );
  });

  test('17. Controller Integration: getServiceCatalogList returns all 14 services via HTTP 200', async () => {
    const mockRes = {
      statusCode: null,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };

    await getServiceCatalogList({}, mockRes, (err) => {
      if (err) throw err;
    });

    assert.strictEqual(mockRes.statusCode, 200);
    assert.strictEqual(mockRes.body.success, true);
    assert.strictEqual(mockRes.body.count, 14);
    assert.strictEqual(mockRes.body.data.length, 14);
    assert.strictEqual(mockRes.body.data[0].readinessStatus, 'PARTIALLY IMPLEMENTED');
  });

  test('18. Controller Integration: getServiceCatalogDetail returns specific service & handles 404', async () => {
    const mockResValid = {
      statusCode: null,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };

    await getServiceCatalogDetail({ params: { serviceId: 'CAR_CAB' } }, mockResValid, (err) => {
      if (err) throw err;
    });

    assert.strictEqual(mockResValid.statusCode, 200);
    assert.strictEqual(mockResValid.body.success, true);
    assert.strictEqual(mockResValid.body.data.id, 'CAR_CAB');
    assert.strictEqual(mockResValid.body.data.vehicleCategory, 'CAB');

    // 404 for unknown service
    let errorCaught = null;
    await getServiceCatalogDetail({ params: { serviceId: 'NON_EXISTENT_XYZ' } }, {}, (err) => {
      errorCaught = err;
    });

    assert.ok(errorCaught);
    assert.strictEqual(errorCaught.statusCode, 404);
    assert.strictEqual(errorCaught.code, 'ERR_SERVICE_NOT_FOUND');
  });

  test('19. Controller Integration: estimateRide with serviceId computes specialized tariff', async () => {
    const mockReq = {
      body: {
        pickup: { address: 'Rajwada, Indore', latitude: 22.7196, longitude: 75.8577 },
        destination: { address: 'Palasia, Indore', latitude: 22.7244, longitude: 75.8839 },
        serviceId: 'BIKE_PARCEL',
        weightKg: 4.5,
      },
    };

    const mockRes = {
      statusCode: null,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };

    await estimateRide(mockReq, mockRes, (err) => {
      if (err) throw err;
    });

    assert.strictEqual(mockRes.statusCode, 200);
    assert.strictEqual(mockRes.body.success, true);
    assert.ok(mockRes.body.data.estimates);
    assert.ok(mockRes.body.data.serviceCatalogEstimate, 'Must include serviceCatalogEstimate');
    assert.strictEqual(mockRes.body.data.serviceCatalogEstimate.serviceId, 'BIKE_PARCEL');
    assert.strictEqual(mockRes.body.data.serviceCatalogEstimate.gst.rate, 0.18);
    assert.ok(mockRes.body.data.serviceCatalogEstimate.extraCharges.weightSurcharge > 0);
  });
});


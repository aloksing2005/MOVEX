/**
 * MOVEX — Unified 14-Service Visibility & Controlled Availability Test Suite
 *
 * Verifies:
 *  1. All 14 canonical MOVEX services are visible across 3 categories with zero duplicates.
 *  2. Exact availability labels (AVAILABLE IN RESTRICTED DEMO for Phase A Cab/Auto;
 *     COMING SOON for Phases B–E; zero LIVE or BOOK NOW claims).
 *  3. All 14 services have bookingEnabled=false, dispatchEnabled=false, paymentEnabled=false.
 *  4. Single-service lookup works by canonical ID, snake_case slug, and legacy aliases,
 *     and rejects unknown IDs with HTTP 404.
 *  5. Backend direct-API booking routes fail closed (HTTP 403) both under DEMO_MODE=true
 *     AND independently via assertServiceBookingAllowed when DEMO_MODE is simulated false.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { config } from '../src/config/env.js';
import { SERVICE_IDS } from '../src/config/serviceCatalog.js';
import {
  AVAILABILITY_LABELS,
  ORDERED_SERVICE_IDS,
  resolveCanonicalServiceId,
  getUnifiedServiceCatalog,
  getUnifiedServiceDetail,
  assertServiceBookingAllowed,
} from '../src/config/serviceAvailability.js';
import serviceRouter from '../src/routes/serviceRoutes.js';
import { createRide, reserveCarpool } from '../src/controllers/rideController.js';
import { createParcel } from '../src/controllers/parcelController.js';
import { createFreight } from '../src/controllers/freightController.js';

let initialDemoMode;
before(() => {
  initialDemoMode = config.demoMode;
  config.demoMode = true;
});

after(() => {
  config.demoMode = initialDemoMode;
});

function createMockRes() {
  return {
    statusCode: null,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.payload = data;
      return this;
    },
  };
}

function invokeRouterHandler(router, routePath, req) {
  const layer = router.stack.find((l) => l.route && l.route.path === routePath);
  assert.ok(layer, `Route '${routePath}' must be registered on serviceRouter`);
  const handler = layer.route.stack[0].handle;
  const res = createMockRes();
  let capturedError = null;
  handler(req, res, (err) => {
    capturedError = err;
  });
  return { res, error: capturedError };
}

async function invokeController(controllerFn, req) {
  const res = createMockRes();
  let capturedError = null;
  await controllerFn(req, res, (err) => {
    capturedError = err;
  });
  return { res, error: capturedError };
}

describe('MOVEX Unified 14-Service Visibility & Controlled Availability', () => {
  it('enforces DEMO_MODE=true governance invariant', () => {
    assert.equal(config.demoMode, true, 'config.demoMode must remain true');
  });

  it('exposes all 14 unique canonical services grouped into 3 exact categories', () => {
    const catalog = getUnifiedServiceCatalog();

    assert.equal(catalog.count, 14);
    assert.equal(catalog.services.length, 14);
    assert.equal(ORDERED_SERVICE_IDS.length, 14);
    assert.equal(catalog.demoMode, true);
    assert.equal(catalog.commercialLaunchAuthorized, false);

    // Zero duplicate canonical IDs or slugs
    const uniqueIds = new Set(catalog.services.map((s) => s.id));
    const uniqueSlugs = new Set(catalog.services.map((s) => s.slug));
    assert.equal(uniqueIds.size, 14, 'All 14 canonical service IDs must be unique');
    assert.equal(uniqueSlugs.size, 14, 'All 14 service slugs must be unique');

    // Exact 3 categories: 7 Passenger, 3 Parcel & Local Goods, 4 Commercial & Freight Logistics
    assert.equal(catalog.categories.length, 3);
    const passengerCat = catalog.categories.find((c) => c.id === 'PASSENGER_MOBILITY');
    const parcelCat = catalog.categories.find((c) => c.id === 'PARCEL_LOCAL_GOODS');
    const freightCat = catalog.categories.find((c) => c.id === 'COMMERCIAL_FREIGHT');

    assert.ok(passengerCat);
    assert.ok(parcelCat);
    assert.ok(freightCat);
    assert.equal(passengerCat.count, 7);
    assert.equal(parcelCat.count, 3);
    assert.equal(freightCat.count, 4);

    // Verify every required slug is present
    const expectedSlugs = [
      'passenger_cab',
      'bike_taxi',
      'scooter_taxi',
      'passenger_auto',
      'e_rickshaw',
      'intercity_cab',
      'carpooling',
      'bike_parcel',
      'scooter_parcel',
      'e_cart_goods',
      'mini_truck',
      'pickup_truck',
      'goods_truck',
      'intercity_logistics',
    ];
    for (const slug of expectedSlugs) {
      assert.ok(uniqueSlugs.has(slug), `Missing required service slug: ${slug}`);
    }
  });

  it('applies exact allowed availability labels and keeps all 14 booking/dispatch/payment flags false', () => {
    const catalog = getUnifiedServiceCatalog();
    const allowedLabels = new Set(Object.values(AVAILABILITY_LABELS));

    for (const service of catalog.services) {
      assert.equal(service.visibleInCatalog, true);
      assert.equal(service.bookingEnabled, false, `${service.id} must have bookingEnabled=false`);
      assert.equal(service.dispatchEnabled, false, `${service.id} must have dispatchEnabled=false`);
      assert.equal(service.paymentEnabled, false, `${service.id} must have paymentEnabled=false`);
      assert.ok(
        allowedLabels.has(service.availabilityLabel),
        `${service.id} has disallowed label '${service.availabilityLabel}'`,
      );
      assert.ok(
        !/\b(LIVE|BOOK NOW)\b/i.test(service.availabilityLabel),
        `${service.id} must never display LIVE or BOOK NOW`,
      );

      if (service.id === SERVICE_IDS.CAR_CAB || service.id === SERVICE_IDS.AUTO_RICKSHAW) {
        assert.equal(service.rolloutPhase, 'A');
        assert.equal(service.availabilityLabel, AVAILABILITY_LABELS.RESTRICTED_DEMO);
        assert.equal(service.restrictedSyntheticDemoEnabled, true);
      } else {
        assert.notEqual(service.rolloutPhase, 'A');
        assert.equal(service.availabilityLabel, AVAILABILITY_LABELS.COMING_SOON);
        assert.equal(service.restrictedSyntheticDemoEnabled, false);
      }
    }
  });

  it('resolves canonical IDs, snake_case slugs, and legacy aliases cleanly without duplicates', () => {
    assert.equal(resolveCanonicalServiceId('passenger_cab'), SERVICE_IDS.CAR_CAB);
    assert.equal(resolveCanonicalServiceId('CAR_CAB'), SERVICE_IDS.CAR_CAB);
    assert.equal(resolveCanonicalServiceId('passenger_auto'), SERVICE_IDS.AUTO_RICKSHAW);
    assert.equal(resolveCanonicalServiceId('bike_taxi'), SERVICE_IDS.BIKE_TAXI);
    assert.equal(resolveCanonicalServiceId('scooter_taxi'), SERVICE_IDS.SCOOTER_TAXI);
    assert.equal(resolveCanonicalServiceId('e_cart_goods'), SERVICE_IDS.E_RICKSHAW_GOODS);
    assert.equal(resolveCanonicalServiceId('parcel_bike'), SERVICE_IDS.BIKE_PARCEL);
    assert.equal(resolveCanonicalServiceId('parcel_scooter'), SERVICE_IDS.SCOOTER_PARCEL);
    assert.equal(resolveCanonicalServiceId('parcel_e_cart_goods'), SERVICE_IDS.E_RICKSHAW_GOODS);
    assert.equal(resolveCanonicalServiceId('logistics_mini_truck'), SERVICE_IDS.MINI_TRUCK);
    assert.equal(resolveCanonicalServiceId('logistics_pickup_truck'), SERVICE_IDS.PICKUP_TRUCK);
    assert.equal(resolveCanonicalServiceId('logistics_goods_truck'), SERVICE_IDS.GOODS_TRUCK);
    assert.equal(resolveCanonicalServiceId('logistics_intercity'), SERVICE_IDS.INTERCITY_LOGISTICS);
    assert.equal(resolveCanonicalServiceId('intercity_logistics'), SERVICE_IDS.INTERCITY_LOGISTICS);
    assert.equal(resolveCanonicalServiceId('non_existent_service'), null);

    const detail = getUnifiedServiceDetail('e_cart_goods');
    assert.ok(detail);
    assert.equal(detail.id, SERVICE_IDS.E_RICKSHAW_GOODS);
    assert.equal(detail.slug, 'e_cart_goods');
    assert.equal(detail.availabilityLabel, AVAILABILITY_LABELS.COMING_SOON);
    assert.equal(detail.bookingEnabled, false);

    assert.equal(getUnifiedServiceDetail('unknown_slug'), null);
  });

  it('serves GET /api/services and GET /api/services/:serviceId cleanly with 404 on unknown IDs', () => {
    const listResult = invokeRouterHandler(serviceRouter, '/', { params: {} });
    assert.equal(listResult.error, null);
    assert.equal(listResult.res.statusCode, 200);
    assert.equal(listResult.res.payload.success, true);
    assert.equal(listResult.res.payload.count, 14);
    assert.equal(listResult.res.payload.demoMode, true);
    assert.equal(listResult.res.payload.commercialLaunchAuthorized, false);

    const detailResult = invokeRouterHandler(serviceRouter, '/:serviceId', {
      params: { serviceId: 'passenger_cab' },
    });
    assert.equal(detailResult.error, null);
    assert.equal(detailResult.res.statusCode, 200);
    assert.equal(detailResult.res.payload.data.id, SERVICE_IDS.CAR_CAB);
    assert.equal(
      detailResult.res.payload.data.availabilityLabel,
      AVAILABILITY_LABELS.RESTRICTED_DEMO,
    );

    const missingResult = invokeRouterHandler(serviceRouter, '/:serviceId', {
      params: { serviceId: 'teleportation_pod' },
    });
    assert.ok(missingResult.error);
    assert.equal(missingResult.error.statusCode, 404);
    assert.equal(missingResult.error.code, 'ERR_SERVICE_NOT_FOUND');
  });

  it('blocks direct API booking attempts under DEMO_MODE=true across rides, carpool, parcels, and freight', async () => {
    const rideAttempt = await invokeController(createRide, {
      headers: {},
      query: {},
      body: { serviceId: 'bike_taxi', vehicleCategory: 'BIKE' },
      user: { id: 'demo-user-1' },
    });
    assert.ok(rideAttempt.error);
    assert.equal(rideAttempt.error.statusCode, 403);
    assert.equal(rideAttempt.error.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');

    const carpoolAttempt = await invokeController(reserveCarpool, {
      params: { id: 'ride-123' },
      body: { seats: 1 },
      user: { id: 'demo-user-1' },
    });
    assert.ok(carpoolAttempt.error);
    assert.equal(carpoolAttempt.error.statusCode, 403);
    assert.equal(carpoolAttempt.error.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');

    const parcelAttempt = await invokeController(createParcel, {
      headers: {},
      query: {},
      body: { serviceId: 'parcel_bike' },
      user: { id: 'demo-user-1' },
    });
    assert.ok(parcelAttempt.error);
    assert.equal(parcelAttempt.error.statusCode, 403);
    assert.equal(parcelAttempt.error.code, 'ERR_DEMO_MODE_PUBLIC_PARCELS_DISABLED');

    const freightAttempt = await invokeController(createFreight, {
      headers: {},
      query: {},
      body: { serviceId: 'logistics_mini_truck' },
      user: { id: 'demo-user-1' },
    });
    assert.ok(freightAttempt.error);
    assert.equal(freightAttempt.error.statusCode, 403);
    assert.equal(freightAttempt.error.code, 'ERR_DEMO_MODE_PUBLIC_FREIGHT_DISABLED');
  });

  it('fails closed via assertServiceBookingAllowed on direct API bypasses even if demoMode were false', async () => {
    const originalDemoMode = config.demoMode;
    try {
      config.demoMode = false;

      // Test all 7 passenger services through POST /api/rides controller
      const passengerIds = [
        'passenger_cab',
        'bike_taxi',
        'scooter_taxi',
        'passenger_auto',
        'e_rickshaw',
        'intercity_cab',
        'carpooling',
      ];
      for (const serviceId of passengerIds) {
        const result = await invokeController(createRide, {
          headers: {},
          query: {},
          body: { serviceId },
          user: { id: 'bypass-test-user' },
        });
        assert.ok(result.error, `createRide must block disabled service '${serviceId}'`);
        assert.equal(result.error.statusCode, 403);
        assert.equal(result.error.code, 'ERR_SERVICE_BOOKING_DISABLED');
      }

      // Test carpool seat reservation endpoint
      const carpoolRes = await invokeController(reserveCarpool, {
        params: { id: 'ride-123' },
        body: { seats: 1 },
        user: { id: 'bypass-test-user' },
      });
      assert.ok(carpoolRes.error);
      assert.equal(carpoolRes.error.statusCode, 403);
      assert.equal(carpoolRes.error.code, 'ERR_SERVICE_BOOKING_DISABLED');

      // Test all 3 parcel services through POST /api/parcels controller
      for (const serviceId of ['parcel_bike', 'parcel_scooter', 'parcel_e_cart_goods']) {
        const result = await invokeController(createParcel, {
          headers: {},
          query: {},
          body: { serviceId },
          user: { id: 'bypass-test-user' },
        });
        assert.ok(result.error, `createParcel must block disabled service '${serviceId}'`);
        assert.equal(result.error.statusCode, 403);
        assert.equal(result.error.code, 'ERR_SERVICE_BOOKING_DISABLED');
      }

      // Test all 4 freight services through POST /api/freight controller
      for (const serviceId of [
        'logistics_mini_truck',
        'logistics_pickup_truck',
        'logistics_goods_truck',
        'logistics_intercity',
      ]) {
        const result = await invokeController(createFreight, {
          headers: {},
          query: {},
          body: { serviceId },
          user: { id: 'bypass-test-user' },
        });
        assert.ok(result.error, `createFreight must block disabled service '${serviceId}'`);
        assert.equal(result.error.statusCode, 403);
        assert.equal(result.error.code, 'ERR_SERVICE_BOOKING_DISABLED');
      }

      // Unknown service identifier must also fail closed (never fail open)
      assert.throws(
        () => assertServiceBookingAllowed({ serviceId: 'unknown_service_xyz', channel: 'TEST' }),
        (err) => err.statusCode === 400 && err.code === 'ERR_UNKNOWN_SERVICE',
      );
    } finally {
      config.demoMode = originalDemoMode;
    }
  });
});

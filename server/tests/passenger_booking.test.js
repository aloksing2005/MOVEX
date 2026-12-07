/**
 * MOVEX — Passenger Experience, Booking Flow & Fare Transparency Test Suite (Phase 3)
 *
 * Runs completely in-memory using Node 22 native test runner:
 * node --test server/tests/passenger_booking.test.js
 *
 * Verifies:
 *  - Stage 1 Indore tariff calculation (Cab ₹75 base + ₹25/km; Auto ₹40 base + ₹18/km)
 *  - Minimum fare threshold enforcement (Cab ₹90, Auto ₹50)
 *  - Distance validation: zero, negative, invalid, and boundary limits
 *  - Location address validation (min 3 chars, max 200 chars, landmark lengths)
 *  - Road geometry fallback behavior (Haversine * 1.3 detour factor)
 *  - Controlled demo gate: public booking blocked with ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED (HTTP 403)
 */

import { test, describe, before } from 'node:test';
import assert from 'node:assert';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';

let calculateFareForCategory;
let getFareEstimates;
let resolveDistance;
let normalizeVehicleCategory;
let FARE_CONFIG;
let VEHICLE_CATEGORIES;
let RIDE_LIMITS;
let AppError;
let config;
let createRide;

before(async () => {
  ({
    calculateFareForCategory,
    getFareEstimates,
    resolveDistance,
  } = await import('../src/services/fareService.js'));
  ({
    normalizeVehicleCategory,
    FARE_CONFIG,
    VEHICLE_CATEGORIES,
    RIDE_LIMITS,
  } = await import('../src/config/fareConstants.js'));
  ({ AppError } = await import('../src/utils/AppError.js'));
  ({ config } = await import('../src/config/env.js'));
  ({ createRide } = await import('../src/controllers/rideController.js'));
});

describe('1. Stage 1 Indore Municipal Tariff Calculations (Cab & Auto)', () => {
  test('1.1 Auto tariff: ₹40 base (first 2 km) + ₹18/km, minimum fare ₹50', () => {
    // Distance <= base distance (2 km): base is ₹40, but minimum is ₹50
    const est1km = calculateFareForCategory(VEHICLE_CATEGORIES.AUTO, 1.0);
    assert.strictEqual(est1km.estimatedFare, 50, '1 km should apply minimum fare of ₹50');
    assert.strictEqual(est1km.breakdown.minimumFare, 50);

    const est2km = calculateFareForCategory(VEHICLE_CATEGORIES.AUTO, 2.0);
    assert.strictEqual(est2km.estimatedFare, 50, '2 km should apply minimum fare of ₹50');

    // Distance = 5 km: base ₹40 (2 km) + 3 km * ₹18 = 40 + 54 = ₹94
    const est5km = calculateFareForCategory(VEHICLE_CATEGORIES.AUTO, 5.0);
    assert.strictEqual(est5km.estimatedFare, 94);
    assert.strictEqual(est5km.breakdown.distanceCharge, 54);

    // Distance = 10 km: base ₹40 (2 km) + 8 km * ₹18 = 40 + 144 = ₹184
    const est10km = calculateFareForCategory(VEHICLE_CATEGORIES.AUTO, 10.0);
    assert.strictEqual(est10km.estimatedFare, 184);
    assert.strictEqual(est10km.breakdown.distanceCharge, 144);
  });

  test('1.2 Cab tariff: ₹75 base (first 2.5 km) + ₹25/km, minimum fare ₹90', () => {
    // Distance <= base distance (2.5 km): base is ₹75, but minimum is ₹90
    const est1km = calculateFareForCategory(VEHICLE_CATEGORIES.CAB, 1.5);
    assert.strictEqual(est1km.estimatedFare, 90, '1.5 km should apply minimum fare of ₹90');
    assert.strictEqual(est1km.breakdown.minimumFare, 90);

    const est2_5km = calculateFareForCategory(VEHICLE_CATEGORIES.CAB, 2.5);
    assert.strictEqual(est2_5km.estimatedFare, 90, '2.5 km should apply minimum fare of ₹90');

    // Distance = 5.0 km: base ₹75 (2.5 km) + 2.5 km * ₹25 = 75 + 62.5 = 137.5 -> rounded to ₹138
    const est5km = calculateFareForCategory(VEHICLE_CATEGORIES.CAB, 5.0);
    assert.strictEqual(est5km.estimatedFare, 138);
    assert.strictEqual(est5km.breakdown.distanceCharge, 62.5);

    // Distance = 10.0 km: base ₹75 (2.5 km) + 7.5 km * ₹25 = 75 + 187.5 = 262.5 -> rounded to ₹263
    const est10km = calculateFareForCategory(VEHICLE_CATEGORIES.CAB, 10.0);
    assert.strictEqual(est10km.estimatedFare, 263);
    assert.strictEqual(est10km.breakdown.distanceCharge, 187.5);
  });

  test('1.3 Zero surge pricing: rates are pure deterministic functions of distance', () => {
    // Calling calculateFareForCategory multiple times with identical distance yields identical fare
    for (let i = 0; i < 5; i++) {
      const cab = calculateFareForCategory(VEHICLE_CATEGORIES.CAB, 7.8);
      const auto = calculateFareForCategory(VEHICLE_CATEGORIES.AUTO, 7.8);
      assert.strictEqual(cab.estimatedFare, 208); // 75 + (5.3 * 25) = 75 + 132.5 = 207.5 -> 208
      assert.strictEqual(auto.estimatedFare, 144); // 40 + (5.8 * 18) = 40 + 104.4 = 144.4 -> 144
    }
  });

  test('1.4 Travel duration calculation adheres to average municipal speeds', () => {
    // Cab average speed: 32 km/h. At 16 km: (16 / 32) * 60 = 30 minutes
    const cab = calculateFareForCategory(VEHICLE_CATEGORIES.CAB, 16.0);
    assert.strictEqual(cab.estimatedDuration, 30);

    // Auto average speed: 24 km/h. At 12 km: (12 / 24) * 60 = 30 minutes
    const auto = calculateFareForCategory(VEHICLE_CATEGORIES.AUTO, 12.0);
    assert.strictEqual(auto.estimatedDuration, 30);

    // Minimum duration floor is 5 minutes for very short trips
    const shortTrip = calculateFareForCategory(VEHICLE_CATEGORIES.CAB, 0.5);
    assert.strictEqual(shortTrip.estimatedDuration, 5);
  });
});

describe('2. Distance & Location Input Validation', () => {
  test('2.1 Rejects missing or non-string addresses with HTTP 400', () => {
    assert.throws(
      () => getFareEstimates({ pickup: {}, destination: { address: 'Valid Destination' } }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes('address is required')
    );

    assert.throws(
      () => getFareEstimates({ pickup: { address: 'Valid Pickup' }, destination: {} }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes('address is required')
    );
  });

  test('2.2 Enforces 3 to 200 character address bounds', () => {
    // Too short (< 3 chars)
    assert.throws(
      () => getFareEstimates({ pickup: { address: 'AB' }, destination: { address: 'Valid Destination' } }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes('between 3 and 200')
    );

    // Too long (> 200 chars)
    const longAddress = 'A'.repeat(201);
    assert.throws(
      () => getFareEstimates({ pickup: { address: longAddress }, destination: { address: 'Valid Destination' } }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes('between 3 and 200')
    );
  });

  test('2.3 Rejects negative, zero, or out-of-range manual distance', () => {
    const pickup = { address: 'Indore Railway Station' };
    const destination = { address: 'Rajwada Palace' };

    // Negative distance
    assert.throws(
      () => resolveDistance(pickup, destination, -5),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes(`between ${RIDE_LIMITS.MIN_DISTANCE_KM} km and ${RIDE_LIMITS.MAX_DISTANCE_KM} km`)
    );

    // Zero distance
    assert.throws(
      () => resolveDistance(pickup, destination, 0),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes(`between ${RIDE_LIMITS.MIN_DISTANCE_KM} km and ${RIDE_LIMITS.MAX_DISTANCE_KM} km`)
    );

    // Exceeds max distance
    assert.throws(
      () => resolveDistance(pickup, destination, 151),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes(`between ${RIDE_LIMITS.MIN_DISTANCE_KM} km and ${RIDE_LIMITS.MAX_DISTANCE_KM} km`)
    );

    // Non-numeric
    assert.throws(
      () => resolveDistance(pickup, destination, 'invalid_km'),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes(`between ${RIDE_LIMITS.MIN_DISTANCE_KM} km and ${RIDE_LIMITS.MAX_DISTANCE_KM} km`)
    );
  });

  test('2.4 Normalizes vehicle categories and handles aliases', () => {
    assert.strictEqual(normalizeVehicleCategory('car'), VEHICLE_CATEGORIES.CAB);
    assert.strictEqual(normalizeVehicleCategory('CAR'), VEHICLE_CATEGORIES.CAB);
    assert.strictEqual(normalizeVehicleCategory('cab'), VEHICLE_CATEGORIES.CAB);
    assert.strictEqual(normalizeVehicleCategory('auto'), VEHICLE_CATEGORIES.AUTO);
    assert.strictEqual(normalizeVehicleCategory('truck'), VEHICLE_CATEGORIES.MINI_TRUCK);
    assert.strictEqual(normalizeVehicleCategory('electric_rickshaw'), VEHICLE_CATEGORIES.E_RICKSHAW);

    // Invalid category throws 400
    assert.throws(
      () => calculateFareForCategory('HELICOPTER', 10),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes('Invalid vehicle category')
    );
  });
});

describe('3. Map & Road Geometry Fallback Architecture', () => {
  test('3.1 Fallback to prototype distance when coordinates are absent', () => {
    const res = resolveDistance(
      { address: 'Indore Station' },
      { address: 'Palasia' }
    );

    assert.strictEqual(res.source, 'PROTOTYPE_FALLBACK');
    assert.strictEqual(res.fallback, true);
    assert.strictEqual(res.distanceKm, RIDE_LIMITS.DEFAULT_PROTOTYPE_DISTANCE_KM);
    assert.strictEqual(res.geometry, null);
  });

  test('3.2 Fallback to Haversine * 1.3 road detour factor when coordinates present but OSRM unconfigured', () => {
    // Indore Station (22.7196, 75.8648) to Rajwada Palace (22.7186, 75.8577)
    // Straight line distance ~0.74 km * 1.3 detour factor ~ 1.0 km
    const res = resolveDistance(
      { address: 'Indore Station', latitude: 22.7196, longitude: 75.8648 },
      { address: 'Rajwada Palace', latitude: 22.7186, longitude: 75.8577 },
      undefined,
      { useRouting: false }
    );

    assert.strictEqual(res.source, 'HAVERSINE_DETOUR');
    assert.strictEqual(res.fallback, true);
    assert.ok(res.distanceKm >= 0.8 && res.distanceKm <= 1.5, `Distance was ${res.distanceKm} km`);
  });
});

describe('4. Controlled Demo Mode Booking Restriction Gate', () => {
  test('4.1 Public booking attempts are blocked with ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED (HTTP 403)', async () => {
    config.demoMode = true;

    const mockReq = {
      user: { id: 'passenger_101', role: 'passenger' },
      body: {
        pickup: { address: 'Vijay Nagar, Indore' },
        destination: { address: 'Palasia, Indore' },
        vehicleCategory: 'AUTO',
        serviceType: 'RIDE',
      },
    };

    let caughtErr = null;
    await createRide(mockReq, {}, (err) => {
      caughtErr = err;
    });

    assert.ok(caughtErr instanceof AppError);
    assert.strictEqual(caughtErr.statusCode, 403);
    assert.strictEqual(caughtErr.code, 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED');
    assert.ok(caughtErr.message.includes('Public ride booking is disabled in demonstration mode'));
  });

  test('4.2 Client cannot bypass demo gate by tampering with isTestRide or targetDriver fields', async () => {
    const mockReq = {
      user: { id: 'passenger_102', role: 'passenger' },
      body: {
        pickup: { address: 'Vijay Nagar, Indore' },
        destination: { address: 'Palasia, Indore' },
        vehicleCategory: 'CAB',
        isTestRide: true,
        targetDriver: 'some_driver_id',
      },
    };

    let caughtErr = null;
    await createRide(mockReq, {}, (err) => {
      caughtErr = err;
    });

    assert.ok(caughtErr instanceof AppError);
    assert.strictEqual(caughtErr.statusCode, 403);
    assert.ok(caughtErr.message.includes('Setting test dispatch isolation fields directly is not permitted'));
  });
});

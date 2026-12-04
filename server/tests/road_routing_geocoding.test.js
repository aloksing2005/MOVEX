/**
 * MOVEX — Accurate Road Distance, OSRM Alternative Routes & Indian Geocoding Test Suite
 *
 * Runs cleanly offline with mocked fetch injection inside `node --test`:
 * node --test server/tests/road_routing_geocoding.test.js
 */

import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';

let calculateRoadRoute;
let getFareEstimates;
let calculateFareForCategory;
let searchIndianLocations;
let geocodeBestMatch;
let reverseGeocodeCoordinate;
let findNearbyLocations;
let isValidAddressQuery;
let clearGeocodingCache;
let config;
let locationSearchUtils;

before(async () => {
  ({ config } = await import('../src/config/env.js'));
  ({ calculateRoadRoute } = await import('../src/services/routingService.js'));
  ({ getFareEstimates, calculateFareForCategory } = await import('../src/services/fareService.js'));
  ({
    searchIndianLocations,
    geocodeBestMatch,
    reverseGeocodeCoordinate,
    findNearbyLocations,
    isValidAddressQuery,
    clearGeocodingCache,
  } = await import('../src/services/geocodingService.js'));
  locationSearchUtils = await import('../../client/src/utils/locationSearch.js');
});

function createOsrmMockResponse(routes) {
  return async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      code: 'Ok',
      routes,
    }),
  });
}

describe('1. OSRM Road Routing: Indore, Pithampur, Nearby & Intercity', () => {
  test('1.1 Indore to Pithampur resolves actual road distance (29.9 km) and duration (30 mins)', async () => {
    const mockFetch = createOsrmMockResponse([
      {
        distance: 29912.4,
        duration: 1810.0,
        legs: [{ summary: 'AB Road / NH52' }],
        geometry: {
          type: 'LineString',
          coordinates: [
            [75.8577, 22.7196],
            [75.7802, 22.6601],
            [75.6790, 22.6106],
          ],
        },
      },
    ]);

    const est = await getFareEstimates({
      pickup: { address: 'Indore City', latitude: 22.7196, longitude: 75.8577 },
      destination: { address: 'Pithampur Industrial Area', latitude: 22.6106, longitude: 75.6790 },
      vehicleCategory: 'CAB',
      routingOptions: {
        baseUrl: 'https://router.project-osrm.org',
        fetchFn: mockFetch,
        strictRoadRouting: true,
      },
    });

    assert.equal(est.routeUnavailable, false);
    assert.equal(est.distanceType, 'ROAD_ROUTING');
    assert.equal(est.estimatedDistance, 29.9);
    assert.equal(est.estimatedDuration, 30);
    assert.equal(est.geometry.length, 3);
    assert.deepEqual(est.geometry[0], [22.7196, 75.8577]);

    // Fare calculation uses exact road distance (29.9 km) consistently
    const expectedCab = calculateFareForCategory('CAB', 29.9);
    assert.equal(est.selected.estimatedFare, expectedCab.estimatedFare);
    assert.equal(est.estimates.CAB.estimatedDistance, 29.9);
  });

  test('1.2 Vijay Nagar to Rajwada (Indore) resolves intra-city OSRM road route (6.2 km)', async () => {
    const mockFetch = createOsrmMockResponse([
      {
        distance: 6210.0,
        duration: 485.0,
        legs: [{ summary: 'AB Road, MG Road' }],
        geometry: {
          type: 'LineString',
          coordinates: [
            [75.8937, 22.7533],
            [75.8750, 22.7310],
            [75.8577, 22.7186],
          ],
        },
      },
    ]);

    const est = await getFareEstimates({
      pickup: { address: 'Vijay Nagar Square, Indore', latitude: 22.7533, longitude: 75.8937 },
      destination: { address: 'Rajwada Palace, Indore', latitude: 22.7186, longitude: 75.8577 },
      vehicleCategory: 'AUTO',
      routingOptions: {
        baseUrl: 'https://router.project-osrm.org',
        fetchFn: mockFetch,
        strictRoadRouting: true,
      },
    });

    assert.equal(est.estimatedDistance, 6.2);
    assert.equal(est.estimatedDuration, 8);
    assert.equal(est.selected.estimatedFare, calculateFareForCategory('AUTO', 6.2).estimatedFare);
  });

  test('1.3 Nearby Indore locations (Rajwada -> Indore Railway Station, 0.9 km)', async () => {
    const res = await calculateRoadRoute(
      { lat: 22.7186, lon: 75.8577 },
      { lat: 22.7196, lon: 75.8648 },
      {
        baseUrl: 'https://router.project-osrm.org',
        fetchFn: createOsrmMockResponse([
          {
            distance: 910,
            duration: 68,
            geometry: {
              type: 'LineString',
              coordinates: [
                [75.8577, 22.7186],
                [75.8648, 22.7196],
              ],
            },
          },
        ]),
      },
    );

    assert.equal(res.success, true);
    assert.equal(res.distanceKm, 0.9);
    assert.equal(res.durationMinutes, 1);
  });

  test('1.4 Long-distance intercity route (Indore -> Bhopal) supports > 150 km and alternative routes', async () => {
    const mockFetch = createOsrmMockResponse([
      {
        distance: 188520,
        duration: 12540,
        legs: [{ summary: 'NH86 / Dewas-Bhopal' }],
        geometry: {
          type: 'LineString',
          coordinates: [
            [75.8577, 22.7196],
            [76.6413, 23.0225],
            [77.4126, 23.2599],
          ],
        },
      },
      {
        distance: 254800,
        duration: 12180,
        legs: [{ summary: 'NE / Expressway Alternative' }],
        geometry: {
          type: 'LineString',
          coordinates: [
            [75.8577, 22.7196],
            [76.7200, 22.8500],
            [77.4126, 23.2599],
          ],
        },
      },
    ]);

    const estPrimary = await getFareEstimates({
      pickup: { address: 'Indore, MP', latitude: 22.7196, longitude: 75.8577 },
      destination: { address: 'Bhopal, MP', latitude: 23.2599, longitude: 77.4126 },
      vehicleCategory: 'CAB',
      serviceType: 'RIDE',
      serviceMode: 'INTERCITY',
      routingOptions: {
        baseUrl: 'https://router.project-osrm.org',
        fetchFn: mockFetch,
        strictRoadRouting: true,
        routeIndex: 0,
      },
    });

    assert.equal(estPrimary.estimatedDistance, 188.5);
    assert.equal(estPrimary.estimatedDuration, 209);
    assert.equal(estPrimary.alternativeRoutes.length, 2);
    assert.equal(estPrimary.selectedRouteIndex, 0);

    const estAlt = await getFareEstimates({
      pickup: { address: 'Indore, MP', latitude: 22.7196, longitude: 75.8577 },
      destination: { address: 'Bhopal, MP', latitude: 23.2599, longitude: 77.4126 },
      vehicleCategory: 'CAB',
      serviceType: 'RIDE',
      serviceMode: 'INTERCITY',
      routingOptions: {
        baseUrl: 'https://router.project-osrm.org',
        fetchFn: mockFetch,
        strictRoadRouting: true,
        routeIndex: 1,
      },
    });

    assert.equal(estAlt.estimatedDistance, 254.8);
    assert.equal(estAlt.estimatedDuration, 203);
    assert.equal(estAlt.selectedRouteIndex, 1);
  });
});

describe('2. Edge Cases: Same Location, Routing API Failure & Strict No-Fabrication Policy', () => {
  test('2.1 Same pickup and destination rejects route with SAME_ORIGIN_DESTINATION', async () => {
    const est = await getFareEstimates({
      pickup: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8577 },
      destination: { address: 'Rajwada, Indore', latitude: 22.7186, longitude: 75.8577 },
      vehicleCategory: 'AUTO',
      routingOptions: {
        baseUrl: 'https://router.project-osrm.org',
        strictRoadRouting: true,
      },
    });

    assert.equal(est.routeUnavailable, true);
    assert.equal(est.isSameLocation, true);
    assert.equal(est.routeStatus, 'SAME_ORIGIN_DESTINATION');
    assert.equal(est.estimatedDistance, 0);
    assert.deepEqual(est.estimates, {});
    assert.equal(est.selected, null);
  });

  test('2.2 Strict road routing never substitutes Haversine when OSRM fails or returns NoRoute', async () => {
    const failingFetch = async () => ({
      ok: false,
      status: 503,
      json: async () => ({ code: 'Error' }),
    });

    const estHttpFail = await getFareEstimates({
      pickup: { address: 'Indore', latitude: 22.7196, longitude: 75.8577 },
      destination: { address: 'Pithampur', latitude: 22.6106, longitude: 75.6790 },
      vehicleCategory: 'CAB',
      routingOptions: {
        baseUrl: 'https://router.project-osrm.org',
        fetchFn: failingFetch,
        strictRoadRouting: true,
      },
    });

    assert.equal(estHttpFail.routeUnavailable, true);
    assert.equal(estHttpFail.estimatedDistance, null);
    assert.equal(estHttpFail.estimatedDuration, null);
    assert.equal(estHttpFail.distanceLabel, 'Route distance unavailable');
    assert.deepEqual(estHttpFail.estimates, {});
    assert.equal(estHttpFail.selected, null);

    const networkErrorEst = await getFareEstimates({
      pickup: { address: 'Indore', latitude: 22.7196, longitude: 75.8577 },
      destination: { address: 'Pithampur', latitude: 22.6106, longitude: 75.6790 },
      routingOptions: {
        baseUrl: 'https://router.project-osrm.org',
        fetchFn: async () => {
          throw new Error('ECONNREFUSED');
        },
        strictRoadRouting: true,
      },
    });

    assert.equal(networkErrorEst.routeUnavailable, true);
    assert.equal(networkErrorEst.routeStatus, 'NETWORK_ERROR');
    assert.equal(networkErrorEst.estimatedDistance, null);
  });
});

describe('3. Indian Geocoding & Invalid/Incomplete Address Validation', () => {
  test('3.1 Rejects invalid, incomplete, non-Indian PIN, and noise queries locally', () => {
    assert.equal(isValidAddressQuery('').valid, false);
    assert.equal(isValidAddressQuery('ab').valid, false);
    assert.equal(isValidAddressQuery('???').valid, false);
    assert.equal(isValidAddressQuery('123').valid, false);
    assert.equal(isValidAddressQuery('012345').valid, false);
    assert.equal(isValidAddressQuery('aaaaaa').valid, false);

    assert.equal(isValidAddressQuery('452010').valid, true);
    assert.equal(isValidAddressQuery('Pithampur').valid, true);
    assert.equal(isValidAddressQuery('Vijay Nagar, Indore').valid, true);
  });

  test('3.2 Forward geocoding resolves Indore/Pithampur matches and rejects out-of-bounds noise', async () => {
    clearGeocodingCache();
    const mockNominatimFetch = async (url) => {
      assert.ok(url.includes('countrycodes=in'), 'Enforces India country bias');
      return {
        ok: true,
        status: 200,
        json: async () => [
          {
            lat: '22.6105576',
            lon: '75.6790283',
            display_name: 'Pithampur, Pithampur Tahsil, Dhar, Madhya Pradesh, 454775, India',
            name: 'Pithampur',
            type: 'town',
            place_rank: 16,
            importance: 0.45,
            address: {
              town: 'Pithampur',
              state_district: 'Dhar',
              state: 'Madhya Pradesh',
              postcode: '454775',
            },
          },
          {
            // Should be filtered out because coordinates fall outside India
            lat: '51.5074',
            lon: '-0.1278',
            display_name: 'Outside India',
            name: 'London',
            address: {},
          },
        ],
      };
    };

    const match = await geocodeBestMatch('Pithampur', {
      baseUrl: 'https://nominatim.openstreetmap.org',
      fetchFn: mockNominatimFetch,
    });

    assert.equal(match.success, true);
    assert.equal(match.match.lat, 22.610558);
    assert.equal(match.match.lon, 75.679028);
    assert.equal(match.match.postcode, '454775');

    const emptySearch = await searchIndianLocations('NonexistentPlaceXYZ', {
      baseUrl: 'https://nominatim.openstreetmap.org',
      fetchFn: async () => ({ ok: true, status: 200, json: async () => [] }),
    });
    assert.equal(emptySearch.success, false);
    assert.equal(emptySearch.reason, 'ADDRESS_NOT_FOUND');
  });

  test('3.3 Reverse geocoding returns clean street/locality label for pinned/dragged coordinates', async () => {
    clearGeocodingCache();
    const origUrl = config.geocodingServiceUrl;
    config.geocodingServiceUrl = 'https://nominatim.openstreetmap.org';

    try {
      const rev = await reverseGeocodeCoordinate(22.7186, 75.8577, {
        baseUrl: 'https://nominatim.openstreetmap.org',
        fetchFn: async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            display_name: 'Rajwada Square, Indore City, Indore, Madhya Pradesh, 452001, India',
            name: 'Rajwada Square',
            address: {
              road: 'MG Road',
              suburb: 'Rajwada',
              city: 'Indore',
              postcode: '452001',
            },
          }),
        }),
      });

      assert.equal(rev.success, true);
      assert.ok(rev.location.label.includes('Rajwada'));
      assert.ok(rev.location.secondaryAddress.includes('452001'));
    } finally {
      config.geocodingServiceUrl = origUrl;
    }
  });

  test('3.4 Proximity bias centers viewbox around nearLat/nearLon and computes distanceKm', async () => {
    clearGeocodingCache();
    let capturedUrl = '';
    const res = await searchIndianLocations('Vijay Nagar', {
      nearLat: 22.7473,
      nearLon: 75.8794,
      baseUrl: 'https://nominatim.openstreetmap.org',
      fetchFn: async (url) => {
        capturedUrl = url;
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              lat: '28.7041',
              lon: '77.1025',
              display_name: 'Vijay Nagar, North Delhi, Delhi, 110009, India',
              name: 'Vijay Nagar',
              type: 'suburb',
              importance: 0.6,
              address: { suburb: 'Vijay Nagar', city: 'Delhi', state: 'Delhi' },
            },
            {
              lat: '22.7509',
              lon: '75.8959',
              display_name: 'Vijay Nagar Square, Indore, Madhya Pradesh, 452010, India',
              name: 'Vijay Nagar Square',
              type: 'secondary',
              importance: 0.3,
              address: { road: 'AB Road', suburb: 'Vijay Nagar', city: 'Indore', state: 'Madhya Pradesh' },
            },
          ],
        };
      },
    });

    assert.equal(res.success, true);
    assert.ok(capturedUrl.includes('viewbox=75.6994'));
    assert.ok(res.results[0].label.includes('Vijay Nagar Square'));
    assert.equal(typeof res.results[0].distanceKm, 'number');
    assert.ok(res.results[0].distanceKm < 5);
  });

  test('3.5 Nearby location lookup returns deduplicated nearby landmarks and rejects invalid coords', async () => {
    clearGeocodingCache();
    const badRes = await findNearbyLocations('bad', 75.87, {
      baseUrl: 'https://nominatim.openstreetmap.org',
    });
    assert.equal(badRes.success, false);
    assert.equal(badRes.reason, 'INVALID_COORDINATES');

    const nearbyRes = await findNearbyLocations(22.7473, 75.8794, {
      baseUrl: 'https://nominatim.openstreetmap.org',
      fetchFn: async (url) => {
        if (url.includes('/reverse?')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              display_name: 'Malwa Mill Square, Indore City, Indore, Madhya Pradesh, 452001, India',
              name: 'Malwa Mill Square',
              address: { square: 'Malwa Mill Square', city: 'Indore', state: 'Madhya Pradesh', postcode: '452001' },
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              lat: '22.7509',
              lon: '75.8959',
              display_name: 'Vijay Nagar Square, Indore, Madhya Pradesh, 452010, India',
              name: 'Vijay Nagar Square',
              address: { city: 'Indore', state: 'Madhya Pradesh' },
            },
            {
              lat: '22.7473',
              lon: '75.8794',
              display_name: 'Malwa Mill Square, Indore, Madhya Pradesh, India',
              name: 'Malwa Mill Square',
              address: { city: 'Indore', state: 'Madhya Pradesh' },
            },
          ],
        };
      },
    });

    assert.equal(nearbyRes.success, true);
    assert.equal(nearbyRes.results.length, 2);
    assert.equal(nearbyRes.results[0].distanceKm, 0);
  });
});

describe('4. Uber-Style Location Search Helpers & Readable GPS Fallback Contract', () => {
  test('4.1 Validates suggestion coordinates, token highlighting, and distance formatting', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');

    assert.equal(locationSearchUtils.hasValidCoordinates({ lat: 22.75, lon: 75.89 }), true);
    assert.equal(locationSearchUtils.hasValidCoordinates({ lat: 'bad', lon: 75.89 }), false);
    assert.equal(locationSearchUtils.hasValidCoordinates(null), false);

    assert.equal(locationSearchUtils.formatProximityDistance(0), 'Selected point');
    assert.equal(locationSearchUtils.formatProximityDistance(0.45), '450 m away');
    assert.equal(locationSearchUtils.formatProximityDistance(2.34), '2.3 km away');

    const segments = locationSearchUtils.splitHighlightSegments(
      'Vijay Nagar Square, Indore',
      'vijay nagar',
    );
    assert.equal(segments.some((s) => s.match && s.text.toLowerCase() === 'vijay'), true);
    assert.equal(segments.some((s) => s.match && s.text.toLowerCase() === 'nagar'), true);

    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const routeStepSource = fs.readFileSync(
      path.resolve(__dirname, '../../client/src/components/booking/BookingRouteStep.jsx'),
      'utf8',
    );
    assert.equal(routeStepSource.includes('Current Location (${latitude'), false);
    assert.equal(routeStepSource.includes('GPS_FALLBACK_LABEL'), true);
    assert.equal(routeStepSource.includes('Adjust on map'), true);
    assert.equal(routeStepSource.includes('Choose nearby location'), true);
    assert.equal(routeStepSource.includes('Service Area Classification'), false);
    assert.equal(routeStepSource.includes('Inclusive Mobility Mode'), false);
    assert.equal(routeStepSource.includes('service-mode-guidance-box'), false);
    assert.equal(routeStepSource.includes('SERVICE_MODES'), false);
  });
});

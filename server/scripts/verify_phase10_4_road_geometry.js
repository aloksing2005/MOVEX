/**
 * MOVEX Phase 10.4 — Leaflet Road Polyline Rendering Verification Suite
 *
 * Validates:
 * 1. Road geometry coordinate validation ([latitude, longitude] order, bounds [-90, 90] & [-180, 180])
 * 2. Invalid, non-numeric, finite, and boundary coordinate handling
 * 3. Degenerate (< 2 points) and corrupt point filtering
 * 4. Geometry extraction across nesting levels (direct, estimates.geometry, estimates.data.geometry)
 * 5. Stale geometry detection (selection modes, in-flight estimates, address/coord divergence)
 * 6. Non-reversal of coordinate order (Leaflet [lat, lon] preserved)
 */

import assert from 'node:assert';
import {
  validateRoadGeometry,
  extractGeometry,
  isGeometryStale,
} from '../../client/src/utils/geometryValidation.js';

let passed = 0;
let failed = 0;

function test(description, fn) {
  try {
    fn();
    console.log(`  ✅ [PASS] ${description}`);
    passed++;
  } catch (err) {
    console.error(`  ❌ [FAIL] ${description}`);
    console.error(`     Error: ${err.message}`);
    failed++;
  }
}

console.log('================================================================');
console.log('MOVEX Phase 10.4 — Leaflet Road Polyline & Geometry Suite');
console.log('================================================================\n');

// ── Section 1: Valid Road Geometry Parsing & Bounds Validation ──────
console.log('── Section 1: Valid Road Geometry Parsing & Bounds Validation ──');

test('Valid 2-point array returns array of coordinate tuples', () => {
  const input = [
    [12.9784, 77.6408],
    [12.9352, 77.6245],
  ];
  const result = validateRoadGeometry(input);
  assert(Array.isArray(result));
  assert.strictEqual(result.length, 2);
  assert.strictEqual(result[0][0], 12.9784);
  assert.strictEqual(result[0][1], 77.6408);
  assert.strictEqual(result[1][0], 12.9352);
  assert.strictEqual(result[1][1], 77.6245);
});

test('Valid multi-point road polyline preserves all valid points', () => {
  const input = [
    [12.9784, 77.6408],
    [12.975, 77.635],
    [12.96, 77.63],
    [12.945, 77.625],
    [12.9352, 77.6245],
  ];
  const result = validateRoadGeometry(input);
  assert(Array.isArray(result));
  assert.strictEqual(result.length, 5);
  assert.deepStrictEqual(result, input);
});

test('Accepts boundary coordinates: exact -90 and +90 latitude', () => {
  const input = [
    [-90, 0],
    [90, 0],
  ];
  const result = validateRoadGeometry(input);
  assert(result !== null);
  assert.strictEqual(result.length, 2);
});

test('Accepts boundary coordinates: exact -180 and +180 longitude', () => {
  const input = [
    [0, -180],
    [0, 180],
  ];
  const result = validateRoadGeometry(input);
  assert(result !== null);
  assert.strictEqual(result.length, 2);
});

test('Accepts negative coordinates within valid range', () => {
  const input = [
    [-33.8688, 151.2093], // Sydney
    [-37.8136, 144.9631], // Melbourne
  ];
  const result = validateRoadGeometry(input);
  assert(result !== null);
  assert.strictEqual(result.length, 2);
});

// ── Section 2: Invalid Coordinates & Non-Numeric Handling ───────────
console.log('\n── Section 2: Invalid Coordinates & Malformed Inputs ──');

test('null returns null', () => {
  assert.strictEqual(validateRoadGeometry(null), null);
});

test('undefined returns null', () => {
  assert.strictEqual(validateRoadGeometry(undefined), null);
});

test('number returns null', () => {
  assert.strictEqual(validateRoadGeometry(123), null);
});

test('string returns null', () => {
  assert.strictEqual(validateRoadGeometry('[[12.97, 77.59], [12.98, 77.60]]'), null);
});

test('object returns null', () => {
  assert.strictEqual(validateRoadGeometry({ lat: 12.97, lon: 77.59 }), null);
});

test('empty array returns null', () => {
  assert.strictEqual(validateRoadGeometry([]), null);
});

test('single point array returns null (< 2 points)', () => {
  assert.strictEqual(validateRoadGeometry([[12.9784, 77.6408]]), null);
});

test('Latitude > 90 rejected', () => {
  const input = [
    [90.001, 77.6408],
    [12.9352, 77.6245],
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

test('Latitude < -90 rejected', () => {
  const input = [
    [-90.001, 77.6408],
    [12.9352, 77.6245],
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

test('Longitude > 180 rejected', () => {
  const input = [
    [12.9784, 180.001],
    [12.9352, 77.6245],
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

test('Longitude < -180 rejected', () => {
  const input = [
    [12.9784, -180.001],
    [12.9352, 77.6245],
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

test('NaN coordinates rejected', () => {
  const input = [
    [NaN, 77.6408],
    [12.9352, 77.6245],
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

test('Infinity coordinates rejected', () => {
  const input = [
    [Infinity, 77.6408],
    [12.9352, 77.6245],
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

test('-Infinity coordinates rejected', () => {
  const input = [
    [12.9784, -Infinity],
    [12.9352, 77.6245],
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

test('String numbers within array rejected (strict number validation)', () => {
  const input = [
    ['12.9784', 77.6408],
    [12.9352, 77.6245],
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

test('Array of coordinate objects rejected (requires array pairs)', () => {
  const input = [
    { lat: 12.9784, lon: 77.6408 },
    { lat: 12.9352, lon: 77.6245 },
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

// ── Section 3: Fail-Closed Malformed Point Rejection ────────────────
console.log('\n── Section 3: Fail-Closed Malformed Point Rejection ──');

test('Fail-closed: null/corrupt point causes entire road geometry to be rejected to prevent false shortcuts', () => {
  const input = [
    [12.9784, 77.6408],
    null,
    [12.95, 77.63],
    [12.9352, 77.6245],
  ];
  const result = validateRoadGeometry(input);
  // Fail-closed: Must NOT draw straight shortcut across missing point
  assert.strictEqual(result, null);
});

test('Fail-closed: string element in multi-point array causes entire geometry to be rejected', () => {
  const input = [
    [12.9784, 77.6408],
    'invalid_point',
    [12.9352, 77.6245],
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

test('Fail-closed: out-of-bounds point in multi-point route causes entire geometry to be rejected', () => {
  const input = [
    [12.9784, 77.6408],
    [12.95, 77.63],
    [95, 77.62], // out-of-bounds latitude
    [12.9352, 77.6245],
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

test('Fail-closed: point with length < 2 causes entire geometry to be rejected', () => {
  const input = [
    [12.9784, 77.6408],
    [12.95], // missing longitude
    [12.9352, 77.6245],
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

test('Fail-closed: NaN coordinate in multi-point route causes entire geometry to be rejected', () => {
  const input = [
    [12.9784, 77.6408],
    [12.95, NaN],
    [12.9352, 77.6245],
  ];
  assert.strictEqual(validateRoadGeometry(input), null);
});

// ── Section 4: Geometry Extraction Across Nesting Levels ────────────
console.log('\n── Section 4: Geometry Extraction Across Nesting Levels ──');

test('extractGeometry retrieves direct geometry array', () => {
  const geom = [
    [12.97, 77.59],
    [12.98, 77.6],
  ];
  assert.strictEqual(extractGeometry(geom, null), geom);
});

test('extractGeometry retrieves geometry from estimates.geometry', () => {
  const geom = [
    [12.97, 77.59],
    [12.98, 77.6],
  ];
  const estimates = {
    estimatedDistance: 5.2,
    geometry: geom,
  };
  assert.strictEqual(extractGeometry(null, estimates), geom);
});

test('extractGeometry retrieves geometry from estimates.data.geometry', () => {
  const geom = [
    [12.97, 77.59],
    [12.98, 77.6],
  ];
  const estimates = {
    data: {
      geometry: geom,
    },
  };
  assert.strictEqual(extractGeometry(null, estimates), geom);
});

test('extractGeometry returns null when geometry is absent', () => {
  assert.strictEqual(extractGeometry(null, { estimatedDistance: 6.5 }), null);
  assert.strictEqual(extractGeometry(null, null), null);
});

// ── Section 5: Staleness Detection ──────────────────────────────────
console.log('\n── Section 5: Staleness Detection ──');

test('isGeometryStale is true when selectionMode is SELECT_PICKUP', () => {
  assert.strictEqual(
    isGeometryStale({
      selectionMode: 'SELECT_PICKUP',
      estimates: { pickup: { latitude: 12.97, longitude: 77.59 } },
    }),
    true
  );
});

test('isGeometryStale is true when selectionMode is SELECT_DEST', () => {
  assert.strictEqual(
    isGeometryStale({
      selectionMode: 'SELECT_DEST',
      estimates: { destination: { latitude: 12.93, longitude: 77.62 } },
    }),
    true
  );
});

test('isGeometryStale is true when isRouteStale prop is explicitly set', () => {
  assert.strictEqual(isGeometryStale({ isRouteStale: true }), true);
});

test('isGeometryStale is true when estimating is in-flight', () => {
  assert.strictEqual(isGeometryStale({ estimating: true }), true);
});

test('isGeometryStale is true when pickup coordinates diverge from estimate', () => {
  const estimates = {
    pickup: { latitude: 12.9784, longitude: 77.6408, address: 'Indiranagar' },
    destination: { latitude: 12.9352, longitude: 77.6245, address: 'Koramangala' },
  };
  // User pinned a new pickup coordinate
  const stale = isGeometryStale({
    estimates,
    pickupCoords: { lat: 12.98, lon: 77.65 },
    destCoords: { lat: 12.9352, lon: 77.6245 },
    selectionMode: 'VIEW_ONLY',
  });
  assert.strictEqual(stale, true);
});

test('isGeometryStale is true when destination coordinates diverge from estimate', () => {
  const estimates = {
    pickup: { latitude: 12.9784, longitude: 77.6408, address: 'Indiranagar' },
    destination: { latitude: 12.9352, longitude: 77.6245, address: 'Koramangala' },
  };
  // User pinned a new destination coordinate
  const stale = isGeometryStale({
    estimates,
    pickupCoords: { lat: 12.9784, lon: 77.6408 },
    destCoords: { lat: 12.95, lon: 77.6 },
    selectionMode: 'VIEW_ONLY',
  });
  assert.strictEqual(stale, true);
});

test('isGeometryStale is true when address text diverges from estimate', () => {
  const estimates = {
    pickup: { latitude: 12.9784, longitude: 77.6408, address: 'Indiranagar' },
    destination: { latitude: 12.9352, longitude: 77.6245, address: 'Koramangala' },
  };
  const stale = isGeometryStale({
    estimates,
    pickupAddress: 'MG Road Trinity',
    destAddress: 'Koramangala',
    selectionMode: 'VIEW_ONLY',
  });
  assert.strictEqual(stale, true);
});

test('isGeometryStale is false when coordinates, addresses match and mode is VIEW_ONLY', () => {
  const estimates = {
    pickup: { latitude: 12.9784, longitude: 77.6408, address: 'Indiranagar' },
    destination: { latitude: 12.9352, longitude: 77.6245, address: 'Koramangala' },
  };
  const fresh = isGeometryStale({
    estimates,
    pickupAddress: 'Indiranagar',
    destAddress: 'Koramangala',
    pickupCoords: { lat: 12.9784, lon: 77.6408 },
    destCoords: { lat: 12.9352, lon: 77.6245 },
    selectionMode: 'VIEW_ONLY',
  });
  assert.strictEqual(fresh, false);
});

// ── Section 6: Coordinate Order Preservation ────────────────────────
console.log('\n── Section 6: Coordinate Order Preservation ──');

test('Validates that output format is [latitude, longitude] in order', () => {
  // Bangalore is ~12.97 N, 77.59 E.
  // Leaflet expects [lat, lon] = [12.97, 77.59]
  const input = [
    [12.9784, 77.6408],
    [12.9352, 77.6245],
  ];
  const validated = validateRoadGeometry(input);
  assert.strictEqual(validated[0][0], 12.9784); // latitude first
  assert.strictEqual(validated[0][1], 77.6408); // longitude second
  assert(validated[0][0] < 90 && validated[0][0] > -90);
  assert(validated[0][1] < 180 && validated[0][1] > -180);
});

console.log('\n================================================================');
console.log(`SUMMARY: ${passed}/${passed + failed} tests passed (${failed} failed)`);
console.log('================================================================');

if (failed > 0) {
  process.exit(1);
}

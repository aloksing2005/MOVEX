/**
 * MOVEX Phase 10.2A — Hardened Routing Service Unit Test Suite
 *
 * Validates:
 *  1. Coordinate Validation & Extraction (valid, boundary, out-of-bounds, NaN, canonical vs client shapes).
 *  2. URL Validation & Protocol Hardening (http/https only, ftp/file rejection, malformed URLs, no fetch).
 *  3. Valid OSRM Route Conversion (distance meters -> km, duration seconds -> min, geometry inversion).
 *  4. Distance Bounds & Sub-Minimum Clamping (distance: 0, distance: 120m, negative metrics rejection).
 *  5. Geometry Edge Cases & Filtering (missing geometry, corrupt elements, < 2 points threshold).
 *  6. Empty Route Handling (code != 'Ok', empty routes array).
 *  7. Malformed Response Handling (non-numeric metrics, invalid JSON).
 *  8. HTTP Error Handling (404, 500, 503).
 *  9. Timeout & Network Failure Handling (AbortError, fetch rejection, 2500ms cap).
 * 10. Fallback Mathematical Parity with Established Haversine Detour Calculation.
 *
 * SAFETY GUARANTEE:
 *  - 100% offline. Uses mocked fetch functions. Zero network calls, zero database connections.
 */

process.env.NODE_ENV = process.env.NODE_ENV || 'test';

const {
  calculateRoadRoute,
  calculateFallbackRoute,
  isValidCoordinate,
  extractCoordinates,
  validateRoutingBaseUrl,
  DEFAULT_ROUTING_TIMEOUT_MS,
  MAX_ROUTING_TIMEOUT_MS,
} = await import('../src/services/routingService.js');
const {
  calculateHaversineDistance,
  resolveDistance,
  resolveRouteDistance,
  getFareEstimates,
  getFareEstimatesAsync,
  calculateFareForCategory,
} = await import('../src/services/fareService.js');
const { RIDE_LIMITS, FARE_CONFIG, VEHICLE_CATEGORY_LIST } = await import('../src/config/fareConstants.js');
const { config } = await import('../src/config/env.js');
const { estimateRide } = await import('../src/controllers/rideController.js');

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;
const failures = [];

function assert(condition, testName, details = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [PASS] ${testName}${details ? ` -> ${details}` : ''}`);
  } else {
    failedTests++;
    console.error(`  ❌ [FAIL] ${testName}${details ? ` -> ${details}` : ''}`);
    failures.push(`${testName}: ${details}`);
  }
}

async function runTests() {
  console.log('================================================================');
  console.log('MOVEX Phase 10.2A — Hardened Routing Service Test Suite');
  console.log('================================================================\n');

  // Sample valid coordinates (Indiranagar to Koramangala, Bengaluru)
  const pickup = { latitude: 12.9784, longitude: 77.6408 };
  const destination = { latitude: 12.9352, longitude: 77.6245 };

  // ── Section 1: Coordinate Validation & Extraction ─────────────────
  console.log('── Section 1: Coordinate Validation & Extraction ──');
  assert(isValidCoordinate(12.9716, 77.5946) === true, 'Valid coordinates return true');
  assert(isValidCoordinate(90, 180) === true, 'Boundary coordinates (90, 180) return true');
  assert(isValidCoordinate(-90, -180) === true, 'Boundary coordinates (-90, -180) return true');
  assert(isValidCoordinate(90.1, 77.0) === false, 'Latitude > 90 rejected');
  assert(isValidCoordinate(-90.1, 77.0) === false, 'Latitude < -90 rejected');
  assert(isValidCoordinate(12.0, 180.1) === false, 'Longitude > 180 rejected');
  assert(isValidCoordinate(12.0, -180.1) === false, 'Longitude < -180 rejected');
  assert(isValidCoordinate(NaN, 77.0) === false, 'NaN latitude rejected');
  assert(isValidCoordinate(12.0, NaN) === false, 'NaN longitude rejected');
  assert(isValidCoordinate('12.0', 77.0) === false, 'String latitude rejected by validator');
  assert(isValidCoordinate(null, null) === false, 'Null coordinates rejected');

  // Extraction tests
  const canonicalExtracted = extractCoordinates({ latitude: 12.9784, longitude: 77.6408 });
  assert(canonicalExtracted?.lat === 12.9784 && canonicalExtracted?.lon === 77.6408, 'extractCoordinates handles canonical latitude/longitude');

  const clientExtracted = extractCoordinates({ lat: 12.9784, lon: 77.6408 });
  assert(clientExtracted?.lat === 12.9784 && clientExtracted?.lon === 77.6408, 'extractCoordinates handles client lat/lon');

  const lngExtracted = extractCoordinates({ lat: 12.9784, lng: 77.6408 });
  assert(lngExtracted?.lat === 12.9784 && lngExtracted?.lon === 77.6408, 'extractCoordinates handles client lat/lng');

  assert(extractCoordinates({ latitude: true, longitude: 77.0 }) === null, 'Boolean latitude rejected');
  assert(extractCoordinates(null) === null, 'Null location object rejected');
  assert(extractCoordinates('12,77') === null, 'String location rejected');

  const invalidCoordRes = await calculateRoadRoute(
    { latitude: 999, longitude: 77 },
    destination,
    { baseUrl: 'http://localhost:5001' }
  );
  assert(invalidCoordRes.success === false, 'Invalid pickup coordinates returns success=false');
  assert(invalidCoordRes.reason === 'INVALID_COORDINATES', 'Reason is INVALID_COORDINATES');
  assert(invalidCoordRes.fallback === true, 'Invalid coordinates returns fallback=true');
  assert(invalidCoordRes.distanceKm === RIDE_LIMITS.DEFAULT_PROTOTYPE_DISTANCE_KM, 'Invalid coords fallback to prototype distance');

  // ── Section 2: URL Validation & Protocol Hardening ────────────────
  console.log('\n── Section 2: URL Validation & Protocol Hardening ──');
  const emptyUrlCheck = validateRoutingBaseUrl('');
  assert(emptyUrlCheck.valid === false && emptyUrlCheck.reason === 'ROUTING_NOT_CONFIGURED', 'Empty URL returns ROUTING_NOT_CONFIGURED');

  const unsetUrlCheck = validateRoutingBaseUrl(undefined);
  assert(unsetUrlCheck.valid === false && unsetUrlCheck.reason === 'ROUTING_NOT_CONFIGURED', 'Undefined URL returns ROUTING_NOT_CONFIGURED');

  const httpUrlCheck = validateRoutingBaseUrl('http://localhost:5001');
  assert(httpUrlCheck.valid === true && httpUrlCheck.url === 'http://localhost:5001', 'Valid http: URL accepted');

  const httpsUrlCheck = validateRoutingBaseUrl('https://osrm.example.com/v1');
  assert(httpsUrlCheck.valid === true && httpsUrlCheck.url === 'https://osrm.example.com/v1', 'Valid https: URL accepted');

  const trailingSlashCheck = validateRoutingBaseUrl('http://localhost:5001///');
  assert(trailingSlashCheck.valid === true && trailingSlashCheck.url === 'http://localhost:5001', 'Trailing slashes stripped');

  const ftpUrlCheck = validateRoutingBaseUrl('ftp://localhost:5001');
  assert(ftpUrlCheck.valid === false && ftpUrlCheck.reason === 'UNSUPPORTED_PROTOCOL', 'ftp: protocol rejected');

  const fileUrlCheck = validateRoutingBaseUrl('file:///etc/hosts');
  assert(fileUrlCheck.valid === false && fileUrlCheck.reason === 'UNSUPPORTED_PROTOCOL', 'file: protocol rejected');

  const malformedUrlCheck = validateRoutingBaseUrl('not-a-valid-url');
  assert(malformedUrlCheck.valid === false && malformedUrlCheck.reason === 'MALFORMED_URL', 'Malformed URL rejected');

  // Assert fetch is NEVER called when protocol is unsupported or malformed
  let fetchWasCalled = false;
  const guardFetch = async () => {
    fetchWasCalled = true;
    return { ok: true, json: async () => ({}) };
  };

  const ftpCallRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'ftp://localhost:5001',
    fetchFn: guardFetch,
  });
  assert(fetchWasCalled === false, 'fetch is NOT called when baseUrl has unsupported ftp: protocol');
  assert(ftpCallRes.success === false, 'ftp: call returns success=false');
  assert(ftpCallRes.reason === 'UNSUPPORTED_PROTOCOL', 'Reason is UNSUPPORTED_PROTOCOL');
  assert(ftpCallRes.fallback === true, 'ftp: triggers fallback');

  const malformedCallRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'invalid_url_without_protocol',
    fetchFn: guardFetch,
  });
  assert(fetchWasCalled === false, 'fetch is NOT called when baseUrl is malformed');
  assert(malformedCallRes.reason === 'MALFORMED_URL', 'Reason is MALFORMED_URL');

  // ── Section 3: Valid OSRM Route Conversion ────────────────────────
  console.log('\n── Section 3: Valid OSRM Route Conversion ──');
  let capturedUrl = '';
  const mockFetchSuccess = async (url) => {
    capturedUrl = url;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        code: 'Ok',
        routes: [
          {
            distance: 14250.6, // meters
            duration: 1845.2,  // seconds
            geometry: {
              type: 'LineString',
              coordinates: [
                [77.6408, 12.9784],
                [77.6321, 12.9550],
                [77.6245, 12.9352],
              ],
            },
          },
        ],
        waypoints: [],
      }),
    };
  };

  const validRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001/',
    fetchFn: mockFetchSuccess,
  });

  assert(validRes.success === true, 'Valid OSRM response returns success=true');
  assert(validRes.fallback === false, 'Valid OSRM response returns fallback=false');
  assert(validRes.source === 'OSRM', 'Source is OSRM');
  assert(validRes.distanceKm === 14.3, `Distance correctly converted to 14.3 km (got ${validRes.distanceKm})`);
  assert(validRes.durationMinutes === 31, `Duration correctly converted to 31 minutes (got ${validRes.durationMinutes})`);
  assert(Array.isArray(validRes.geometry), 'Geometry is an array');
  assert(validRes.geometry.length === 3, 'Geometry contains 3 coordinate points');
  assert(
    validRes.geometry[0][0] === 12.9784 && validRes.geometry[0][1] === 77.6408,
    'Geometry correctly inverted from GeoJSON [lon, lat] to Leaflet [lat, lon]'
  );
  assert(
    capturedUrl.includes('/route/v1/driving/77.6408,12.9784;77.6245,12.9352'),
    'OSRM query URL correctly places lon before lat'
  );
  assert(capturedUrl.includes('overview=full&geometries=geojson'), 'OSRM query requests full GeoJSON geometry');
  assert(!capturedUrl.includes('//route/v1'), 'Trailing slash in baseUrl normalized without double slash');

  // ── Section 4: Distance Bounds & Sub-Minimum Clamping ─────────────
  console.log('\n── Section 4: Distance Bounds & Sub-Minimum Clamping ──');
  const mockFetchZeroDistance = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      code: 'Ok',
      routes: [{ distance: 0, duration: 10 }],
    }),
  });

  const zeroDistRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchZeroDistance,
  });
  assert(zeroDistRes.success === true, 'distance: 0 still succeeds as road route');
  assert(
    zeroDistRes.distanceKm === RIDE_LIMITS.MIN_DISTANCE_KM,
    `Zero distance clamped to MIN_DISTANCE_KM (${RIDE_LIMITS.MIN_DISTANCE_KM} km)`
  );
  assert(zeroDistRes.durationMinutes === 1, 'Duration min bound is 1 minute');

  const mockFetchSubMinDistance = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      code: 'Ok',
      routes: [{ distance: 120, duration: 15 }], // 120 meters = 0.12 km
    }),
  });

  const subMinDistRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchSubMinDistance,
  });
  assert(
    subMinDistRes.distanceKm === RIDE_LIMITS.MIN_DISTANCE_KM,
    `Sub-minimum distance (120m) clamped to MIN_DISTANCE_KM (${RIDE_LIMITS.MIN_DISTANCE_KM} km)`
  );

  const mockFetchNegativeDistance = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      code: 'Ok',
      routes: [{ distance: -500, duration: 60 }],
    }),
  });

  const negDistRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchNegativeDistance,
  });
  assert(negDistRes.success === false, 'Negative distance rejected');
  assert(negDistRes.reason === 'MALFORMED_ROUTE_METRICS', 'Reason is MALFORMED_ROUTE_METRICS');
  assert(negDistRes.fallback === true, 'Negative distance triggers fallback');

  // ── Section 5: Geometry Edge Cases & Filtering ───────────────────
  console.log('\n── Section 5: Geometry Edge Cases & Filtering ──');
  // Case A: Missing geometry entirely in a valid route
  const mockFetchMissingGeometry = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      code: 'Ok',
      routes: [{ distance: 8500, duration: 720 }], // no geometry property
    }),
  });

  const missingGeomRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchMissingGeometry,
  });
  assert(missingGeomRes.success === true, 'Valid route with missing geometry still succeeds');
  assert(missingGeomRes.distanceKm === 8.5, 'Distance is correctly converted without geometry');
  assert(missingGeomRes.durationMinutes === 12, 'Duration is correctly converted without geometry');
  assert(missingGeomRes.geometry === null, 'Missing geometry property explicitly results in geometry: null');

  // Case B: Geometry with corrupt points mixed with valid points
  const mockFetchCorruptGeometry = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      code: 'Ok',
      routes: [
        {
          distance: 5000,
          duration: 600,
          geometry: {
            type: 'LineString',
            coordinates: [
              [77.6408, 12.9784],        // valid 1
              ['invalid', null],         // corrupt
              [77.6321],                 // corrupt (< 2 elements)
              [999.0, 12.9],             // corrupt (lon out of bounds)
              [77.6245, 12.9352],        // valid 2
            ],
          },
        },
      ],
    }),
  });

  const corruptGeomRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchCorruptGeometry,
  });
  assert(corruptGeomRes.success === true, 'Corrupt geometry points do not crash the route calculation');
  assert(Array.isArray(corruptGeomRes.geometry), 'Corrupt points filtered out, remaining array preserved');
  assert(corruptGeomRes.geometry.length === 2, `Expected 2 valid points after filtering, got ${corruptGeomRes.geometry.length}`);
  assert(
    corruptGeomRes.geometry[0][0] === 12.9784 && corruptGeomRes.geometry[1][0] === 12.9352,
    'Remaining points correctly inverted to [lat, lon]'
  );

  // Case C: Geometry with fewer than 2 valid points after filtering
  const mockFetchOnePointGeometry = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      code: 'Ok',
      routes: [
        {
          distance: 5000,
          duration: 600,
          geometry: {
            type: 'LineString',
            coordinates: [
              [77.6408, 12.9784],        // only 1 valid point
              ['invalid', null],
            ],
          },
        },
      ],
    }),
  });

  const onePointRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchOnePointGeometry,
  });
  assert(onePointRes.success === true, 'Route with < 2 valid geometry points still succeeds for tariff');
  assert(
    onePointRes.geometry === null,
    'Geometry with < 2 valid points is rejected as a degenerate line and set to null'
  );

  // ── Section 6: Empty Route Result ─────────────────────────────────
  console.log('\n── Section 6: Empty Route Result ──');
  const mockFetchNoRoute = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      code: 'NoRoute',
      routes: [],
    }),
  });

  const noRouteRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchNoRoute,
  });
  assert(noRouteRes.success === false, 'NoRoute returns success=false');
  assert(noRouteRes.reason === 'OSRM_NoRoute', 'Reason identifies OSRM_NoRoute');
  assert(noRouteRes.fallback === true, 'NoRoute triggers fallback=true');
  assert(noRouteRes.source === 'HAVERSINE_DETOUR', 'Fallback source is HAVERSINE_DETOUR');

  // ── Section 7: Invalid & Malformed Response Data ───────────────────
  console.log('\n── Section 7: Invalid & Malformed Response Data ──');
  const mockFetchMalformedMetrics = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      code: 'Ok',
      routes: [{ distance: 'invalid_distance', duration: null }],
    }),
  });

  const malformedRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchMalformedMetrics,
  });
  assert(malformedRes.success === false, 'Malformed metrics returns success=false');
  assert(malformedRes.reason === 'MALFORMED_ROUTE_METRICS', 'Reason identifies MALFORMED_ROUTE_METRICS');
  assert(malformedRes.fallback === true, 'Malformed metrics triggers fallback');

  const mockFetchInvalidJson = async () => ({
    ok: true,
    status: 200,
    json: async () => {
      throw new Error('Unexpected token in JSON');
    },
  });

  const invalidJsonRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchInvalidJson,
  });
  assert(invalidJsonRes.success === false, 'Invalid JSON returns success=false');
  assert(invalidJsonRes.reason === 'INVALID_JSON', 'Reason identifies INVALID_JSON');
  assert(invalidJsonRes.fallback === true, 'Invalid JSON triggers fallback');

  // ── Section 8: HTTP Error Handling ────────────────────────────────
  console.log('\n── Section 8: HTTP Error Handling ──');
  const mockFetchHttp500 = async () => ({
    ok: false,
    status: 500,
  });

  const http500Res = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchHttp500,
  });
  assert(http500Res.success === false, 'HTTP 500 returns success=false');
  assert(http500Res.reason === 'HTTP_ERROR', 'Reason is HTTP_ERROR');
  assert(http500Res.statusCode === 500, 'Status code 500 preserved');
  assert(http500Res.fallback === true, 'HTTP 500 triggers fallback');

  const mockFetchHttp404 = async () => ({
    ok: false,
    status: 404,
  });

  const http404Res = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchHttp404,
  });
  assert(http404Res.statusCode === 404, 'Status code 404 preserved');
  assert(http404Res.fallback === true, 'HTTP 404 triggers fallback');

  // ── Section 9: Timeout & Network Failure Handling ─────────────────
  console.log('\n── Section 9: Timeout & Network Failure Handling ──');
  const mockFetchTimeout = async () => {
    const err = new Error('The operation was aborted');
    err.name = 'AbortError';
    throw err;
  };

  const timeoutRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchTimeout,
  });
  assert(timeoutRes.success === false, 'AbortError returns success=false');
  assert(timeoutRes.reason === 'TIMEOUT', 'Reason identifies TIMEOUT');
  assert(timeoutRes.fallback === true, 'Timeout triggers fallback');

  const mockFetchNetworkError = async () => {
    throw new Error('fetch failed (ECONNREFUSED)');
  };

  const networkErrRes = await calculateRoadRoute(pickup, destination, {
    baseUrl: 'http://localhost:5001',
    fetchFn: mockFetchNetworkError,
  });
  assert(networkErrRes.success === false, 'Network failure returns success=false');
  assert(networkErrRes.reason === 'NETWORK_ERROR', 'Reason identifies NETWORK_ERROR');
  assert(networkErrRes.fallback === true, 'Network error triggers fallback');

  assert(DEFAULT_ROUTING_TIMEOUT_MS === 2500, 'Default timeout is 2500ms');
  assert(MAX_ROUTING_TIMEOUT_MS === 2500, 'Max timeout cap is 2500ms');

  // ── Section 10: Fallback Mathematical Parity ──────────────────────
  console.log('\n── Section 10: Fallback Mathematical Parity ──');
  const directHaversine = calculateHaversineDistance(
    pickup.latitude,
    pickup.longitude,
    destination.latitude,
    destination.longitude
  );
  const fallbackObj = calculateFallbackRoute(pickup, destination);
  assert(
    fallbackObj.distanceKm === directHaversine,
    `Fallback distance (${fallbackObj.distanceKm} km) matches fareService Haversine detour exactly (${directHaversine} km)`
  );
  assert(fallbackObj.source === 'HAVERSINE_DETOUR', 'Fallback source is HAVERSINE_DETOUR');
  assert(fallbackObj.isPrototypeDistance === false, 'Valid coords fallback is not prototype distance');

  const missingCoordsFallback = calculateFallbackRoute(null, null);
  assert(
    missingCoordsFallback.distanceKm === RIDE_LIMITS.DEFAULT_PROTOTYPE_DISTANCE_KM,
    'Missing coords fallback to DEFAULT_PROTOTYPE_DISTANCE_KM'
  );
  assert(
    missingCoordsFallback.isPrototypeDistance === true,
    'Missing coords fallback isPrototypeDistance is true'
  );
  // ── Section 11: Fare Service Opt-in Routing Integration ───────────
  console.log('\n── Section 11: Fare Service Opt-in Routing Integration ──');

  // 11.1 Routing unconfigured / disabled: returns exact Haversine detour
  const origRoutingUrl = config.routingServiceUrl;
  config.routingServiceUrl = '';

  const unconfiguredDist = resolveDistance(pickup, destination);
  assert(
    unconfiguredDist.distanceKm === directHaversine,
    `Unconfigured routing resolves to exact Haversine detour (${unconfiguredDist.distanceKm} km)`
  );
  assert(unconfiguredDist.source === 'HAVERSINE_DETOUR', 'Source is HAVERSINE_DETOUR');
  assert(unconfiguredDist.isPrototypeDistance === false, 'isPrototypeDistance is false for valid coords');
  assert(unconfiguredDist.distanceType === 'COORDINATE_GEOMETRY', 'distanceType is COORDINATE_GEOMETRY');

  // 11.2 Routing unconfigured with missing coords: returns prototype distance
  const unconfiguredProto = resolveDistance({}, {});
  assert(
    unconfiguredProto.distanceKm === RIDE_LIMITS.DEFAULT_PROTOTYPE_DISTANCE_KM,
    'Unconfigured routing with missing coords resolves to DEFAULT_PROTOTYPE_DISTANCE_KM'
  );
  assert(unconfiguredProto.isPrototypeDistance === true, 'isPrototypeDistance is true for missing coords');
  assert(unconfiguredProto.distanceType === 'PROTOTYPE_FALLBACK', 'distanceType is PROTOTYPE_FALLBACK');

  // 11.3 Routing unconfigured with manual distance: returns manual distance
  const manualDist = resolveDistance(pickup, destination, 12.5);
  assert(manualDist.distanceKm === 12.5, 'Manual distance 12.5 km resolved directly');
  assert(manualDist.source === 'MANUAL', 'Source is MANUAL');

  // 11.4 Full fare estimate unconfigured: returns synchronous estimate with COORDINATE_GEOMETRY
  const syncEstimate = getFareEstimates({
    pickup: { address: 'Indiranagar, Bangalore', latitude: pickup.latitude, longitude: pickup.longitude },
    destination: { address: 'Koramangala, Bangalore', latitude: destination.latitude, longitude: destination.longitude },
  });
  assert(typeof syncEstimate === 'object' && syncEstimate !== null, 'getFareEstimates returns object');
  assert(syncEstimate.estimatedDistance === directHaversine, `estimatedDistance matches Haversine (${syncEstimate.estimatedDistance} km)`);
  assert(syncEstimate.distanceType === 'COORDINATE_GEOMETRY', 'distanceType is COORDINATE_GEOMETRY');
  assert(syncEstimate.isPrototypeDistance === false, 'isPrototypeDistance is false');
  assert(Boolean(syncEstimate.estimates?.BIKE && syncEstimate.estimates?.AUTO && syncEstimate.estimates?.CAB), 'Estimates populated for all categories');

  // 11.5 Routing enabled with valid route: selects road distance and sets ROAD_ROUTING
  const mockFetchRoadSuccess = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      code: 'Ok',
      routes: [
        {
          distance: 14250.6, // 14.3 km
          duration: 1845.2,  // 31 min
          geometry: {
            type: 'LineString',
            coordinates: [
              [77.6408, 12.9784],
              [77.6321, 12.9550],
              [77.6245, 12.9352],
            ],
          },
        },
      ],
    }),
  });

  const routedEstimate = await getFareEstimates({
    pickup: { address: 'Indiranagar, Bangalore', latitude: pickup.latitude, longitude: pickup.longitude },
    destination: { address: 'Koramangala, Bangalore', latitude: destination.latitude, longitude: destination.longitude },
    routingOptions: {
      baseUrl: 'http://localhost:5001',
      fetchFn: mockFetchRoadSuccess,
    },
  });
  assert(routedEstimate.estimatedDistance === 14.3, `Road distance 14.3 km selected (got ${routedEstimate.estimatedDistance})`);
  assert(routedEstimate.distanceType === 'ROAD_ROUTING', 'distanceType is ROAD_ROUTING');
  assert(routedEstimate.isPrototypeDistance === false, 'isPrototypeDistance is false for road route');
  assert(Array.isArray(routedEstimate.geometry) && routedEstimate.geometry.length === 3, 'Geometry populated on estimate result');
  assert(routedEstimate.note.includes('road network routing'), 'Note reflects road network routing');

  // 11.6 Routing enabled with valid route but missing geometry: succeeds with geometry: null
  const mockFetchNoGeom = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      code: 'Ok',
      routes: [{ distance: 8500, duration: 720 }],
    }),
  });

  const noGeomEstimate = await getFareEstimates({
    pickup: { address: 'Indiranagar, Bangalore', latitude: pickup.latitude, longitude: pickup.longitude },
    destination: { address: 'Koramangala, Bangalore', latitude: destination.latitude, longitude: destination.longitude },
    routingOptions: {
      baseUrl: 'http://localhost:5001',
      fetchFn: mockFetchNoGeom,
    },
  });
  assert(noGeomEstimate.estimatedDistance === 8.5, 'Distance correctly resolved without geometry (8.5 km)');
  assert(noGeomEstimate.distanceType === 'ROAD_ROUTING', 'distanceType is ROAD_ROUTING without geometry');
  assert(noGeomEstimate.geometry === undefined || noGeomEstimate.geometry === null, 'Geometry is null/undefined when OSRM omitted geometry');

  // ── Section 12: Routing Failover & Fallback Safety in Fare Estimation ─
  console.log('\n── Section 12: Routing Failover & Fallback Safety in Fare Estimation ──');

  // 12.1 Timeout failover
  const mockFetchAbort = async () => {
    const err = new Error('The operation was aborted');
    err.name = 'AbortError';
    throw err;
  };
  const timeoutEstimate = await getFareEstimates({
    pickup: { address: 'Indiranagar, Bangalore', latitude: pickup.latitude, longitude: pickup.longitude },
    destination: { address: 'Koramangala, Bangalore', latitude: destination.latitude, longitude: destination.longitude },
    routingOptions: { baseUrl: 'http://localhost:5001', fetchFn: mockFetchAbort },
  });
  assert(timeoutEstimate.estimatedDistance === directHaversine, `Timeout safely fell back to Haversine (${timeoutEstimate.estimatedDistance} km)`);
  assert(timeoutEstimate.distanceType === 'COORDINATE_GEOMETRY', 'distanceType fell back to COORDINATE_GEOMETRY on timeout');

  // 12.2 Network error failover
  const mockFetchNetErr = async () => { throw new Error('ECONNREFUSED'); };
  const netErrEstimate = await getFareEstimates({
    pickup: { address: 'Indiranagar, Bangalore', latitude: pickup.latitude, longitude: pickup.longitude },
    destination: { address: 'Koramangala, Bangalore', latitude: destination.latitude, longitude: destination.longitude },
    routingOptions: { baseUrl: 'http://localhost:5001', fetchFn: mockFetchNetErr },
  });
  assert(netErrEstimate.estimatedDistance === directHaversine, 'Network failure safely fell back to Haversine');
  assert(netErrEstimate.distanceType === 'COORDINATE_GEOMETRY', 'Network error fell back to COORDINATE_GEOMETRY');

  // 12.3 HTTP 500 error failover
  const mockFetch500 = async () => ({ ok: false, status: 500 });
  const http500Estimate = await getFareEstimates({
    pickup: { address: 'Indiranagar, Bangalore', latitude: pickup.latitude, longitude: pickup.longitude },
    destination: { address: 'Koramangala, Bangalore', latitude: destination.latitude, longitude: destination.longitude },
    routingOptions: { baseUrl: 'http://localhost:5001', fetchFn: mockFetch500 },
  });
  assert(http500Estimate.estimatedDistance === directHaversine, 'HTTP 500 safely fell back to Haversine');

  // 12.4 Malformed metrics failover
  const mockFetchMalformed = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ code: 'Ok', routes: [{ distance: 'invalid', duration: null }] }),
  });
  const malformedEstimate = await getFareEstimates({
    pickup: { address: 'Indiranagar, Bangalore', latitude: pickup.latitude, longitude: pickup.longitude },
    destination: { address: 'Koramangala, Bangalore', latitude: destination.latitude, longitude: destination.longitude },
    routingOptions: { baseUrl: 'http://localhost:5001', fetchFn: mockFetchMalformed },
  });
  assert(malformedEstimate.estimatedDistance === directHaversine, 'Malformed metrics safely fell back to Haversine');

  // 12.5 Unusable route (NoRoute) failover
  const mockFetchNoRouteFare = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ code: 'NoRoute', routes: [] }),
  });
  const noRouteEstimate = await getFareEstimates({
    pickup: { address: 'Indiranagar, Bangalore', latitude: pickup.latitude, longitude: pickup.longitude },
    destination: { address: 'Koramangala, Bangalore', latitude: destination.latitude, longitude: destination.longitude },
    routingOptions: { baseUrl: 'http://localhost:5001', fetchFn: mockFetchNoRouteFare },
  });
  assert(noRouteEstimate.estimatedDistance === directHaversine, 'NoRoute safely fell back to Haversine');

  // 12.6 Unsupported protocol (ftp:) failover without calling fetch
  let fetchWasCalledInFare = false;
  const guardFetchFare = async () => {
    fetchWasCalledInFare = true;
    return { ok: true, json: async () => ({}) };
  };
  const ftpFareEstimate = await getFareEstimates({
    pickup: { address: 'Indiranagar, Bangalore', latitude: pickup.latitude, longitude: pickup.longitude },
    destination: { address: 'Koramangala, Bangalore', latitude: destination.latitude, longitude: destination.longitude },
    routingOptions: { baseUrl: 'ftp://localhost:5001', fetchFn: guardFetchFare },
  });
  assert(fetchWasCalledInFare === false, 'fetch is NOT called for ftp: baseUrl in fareService');
  assert(ftpFareEstimate.estimatedDistance === directHaversine, 'ftp: baseUrl safely fell back to Haversine');

  // ── Section 13: Coordinate Validation & Error Contract ────────────
  console.log('\n── Section 13: Coordinate Validation & Error Contract ──');

  // 13.1 Invalid pickup latitude throws AppError 400
  let errLat = null;
  try {
    getFareEstimates({
      pickup: { address: 'Test', latitude: 999, longitude: 77 },
      destination: { address: 'Test 2', latitude: 12, longitude: 77 },
    });
  } catch (e) { errLat = e; }
  assert(errLat !== null && errLat.statusCode === 400, 'Invalid pickup latitude throws HTTP 400 AppError');
  assert(errLat?.message?.includes('Pickup latitude must be a number between -90 and 90'), 'Error message identifies invalid latitude');

  // 13.2 Invalid pickup longitude throws AppError 400
  let errLon = null;
  try {
    getFareEstimates({
      pickup: { address: 'Test', latitude: 12, longitude: 999 },
      destination: { address: 'Test 2', latitude: 12, longitude: 77 },
    });
  } catch (e) { errLon = e; }
  assert(errLon !== null && errLon.statusCode === 400, 'Invalid pickup longitude throws HTTP 400 AppError');

  // 13.3 Boolean coordinate throws AppError 400
  let errBool = null;
  try {
    getFareEstimates({
      pickup: { address: 'Test', latitude: true, longitude: 77 },
      destination: { address: 'Test 2', latitude: 12, longitude: 77 },
    });
  } catch (e) { errBool = e; }
  assert(errBool !== null && errBool.statusCode === 400, 'Boolean latitude throws HTTP 400 AppError');

  // 13.4 Missing address throws AppError 400
  let errAddr = null;
  try {
    getFareEstimates({
      pickup: { address: '', latitude: 12, longitude: 77 },
      destination: { address: 'Test 2', latitude: 12, longitude: 77 },
    });
  } catch (e) { errAddr = e; }
  assert(errAddr !== null && errAddr.statusCode === 400, 'Empty pickup address throws HTTP 400 AppError');

  // 13.5 Invalid vehicle category throws AppError 400
  let errCat = null;
  try {
    getFareEstimates({
      pickup: { address: 'Indiranagar, Bangalore', latitude: 12, longitude: 77 },
      destination: { address: 'Koramangala, Bangalore', latitude: 12.1, longitude: 77.1 },
      vehicleCategory: 'SUBMARINE',
    });
  } catch (e) { errCat = e; }
  assert(errCat !== null && errCat.statusCode === 400, 'Invalid vehicle category throws HTTP 400 AppError');

  // ── Section 14: Published Fare Formula & Tariff Invariance ────────
  console.log('\n── Section 14: Published Fare Formula & Tariff Invariance ──');
  // BIKE: base=25 (up to 1.5km), perKm=9, min=30
  // For 10 km: 25 + (8.5 * 9) = 101.5 -> 102
  const bikeFare = calculateFareForCategory('BIKE', 10);
  assert(bikeFare.estimatedFare === 102, `BIKE fare for 10 km is 102 (got ${bikeFare.estimatedFare})`);
  assert(bikeFare.breakdown.baseFare === 25, 'BIKE baseFare is 25');
  assert(bikeFare.breakdown.perKmRate === 9, 'BIKE perKmRate is 9');
  assert(bikeFare.breakdown.minimumFare === 30, 'BIKE minimumFare is 30');

  // AUTO: base=40 (up to 2.0km), perKm=13, min=50
  // For 10 km: 40 + (8.0 * 13) = 144
  const autoFare = calculateFareForCategory('AUTO', 10);
  assert(autoFare.estimatedFare === 144, `AUTO fare for 10 km is 144 (got ${autoFare.estimatedFare})`);
  assert(autoFare.breakdown.baseFare === 40, 'AUTO baseFare is 40');
  assert(autoFare.breakdown.perKmRate === 13, 'AUTO perKmRate is 13');
  assert(autoFare.breakdown.minimumFare === 50, 'AUTO minimumFare is 50');

  // CAB: base=75 (up to 2.5km), perKm=19, min=90
  // For 10 km: 75 + (7.5 * 19) = 217.5 -> 218
  const cabFare = calculateFareForCategory('CAB', 10);
  assert(cabFare.estimatedFare === 218, `CAB fare for 10 km is 218 (got ${cabFare.estimatedFare})`);
  assert(cabFare.breakdown.baseFare === 75, 'CAB baseFare is 75');
  assert(cabFare.breakdown.perKmRate === 19, 'CAB perKmRate is 19');
  assert(cabFare.breakdown.minimumFare === 90, 'CAB minimumFare is 90');

  // Sub-base distance trips: verify minimumFare applied
  const shortBike = calculateFareForCategory('BIKE', 1.0);
  assert(shortBike.estimatedFare === 30, `Short trip BIKE fare applies minimumFare 30 (got ${shortBike.estimatedFare})`);
  const shortAuto = calculateFareForCategory('AUTO', 1.5);
  assert(shortAuto.estimatedFare === 50, `Short trip AUTO fare applies minimumFare 50 (got ${shortAuto.estimatedFare})`);
  const shortCab = calculateFareForCategory('CAB', 1.5);
  assert(shortCab.estimatedFare === 90, `Short trip CAB fare applies minimumFare 90 (got ${shortCab.estimatedFare})`);

  // ── Section 15: Estimate API Response Shape Compatibility ─────────
  console.log('\n── Section 15: Estimate API Response Shape Compatibility ──');
  const shapeCheck = syncEstimate;
  assert(shapeCheck.pickup && shapeCheck.pickup.address === 'Indiranagar, Bangalore', 'Response has pickup object');
  assert(shapeCheck.destination && shapeCheck.destination.address === 'Koramangala, Bangalore', 'Response has destination object');
  assert(shapeCheck.serviceAreaType === 'CITY', 'serviceAreaType is present');
  assert(shapeCheck.serviceMode === 'CITY', 'serviceMode is present');
  assert(shapeCheck.bookingType === 'IMMEDIATE', 'bookingType is present');
  assert(shapeCheck.scheduledPickupTime === null, 'scheduledPickupTime is present');
  assert(typeof shapeCheck.estimatedDistance === 'number', 'estimatedDistance is number');
  assert(typeof shapeCheck.isPrototypeDistance === 'boolean', 'isPrototypeDistance is boolean');
  assert(typeof shapeCheck.distanceType === 'string', 'distanceType is string');
  assert(typeof shapeCheck.note === 'string', 'note is string');
  assert(shapeCheck.estimates.CAB.breakdown.baseFare !== undefined, 'Breakdown has baseFare');
  assert(shapeCheck.estimates.CAB.breakdown.distanceCharge !== undefined, 'Breakdown has distanceCharge');

  // Verify NO sensitive URLs or error stacks leak into the response
  const serialized = JSON.stringify(shapeCheck);
  assert(!serialized.includes('http://'), 'No routing URLs in unconfigured response');
  assert(!serialized.includes('stack'), 'No error stacks in response');

  const serializedRouted = JSON.stringify(routedEstimate);
  assert(!serializedRouted.includes('http://localhost:5001'), 'No internal base URLs leaked in routed response');
  assert(!serializedRouted.includes('secret'), 'No secrets in routed response');

  // ── Section 16: Controller and Router Integration Safety ──────────
  console.log('\n── Section 16: Controller and Router Integration Safety ──');
  // Test estimateRide controller with mock req/res
  let controllerStatus = null;
  let controllerData = null;
  const mockReq = {
    body: {
      pickup: { address: 'Indiranagar, Bangalore', latitude: pickup.latitude, longitude: pickup.longitude },
      destination: { address: 'Koramangala, Bangalore', latitude: destination.latitude, longitude: destination.longitude },
      vehicleCategory: 'CAB',
    },
  };
  const mockRes = {
    status(s) { controllerStatus = s; return this; },
    json(d) { controllerData = d; return this; },
  };
  await estimateRide(mockReq, mockRes, (err) => { if (err) throw err; });
  assert(controllerStatus === 200, 'estimateRide controller returns HTTP 200');
  assert(controllerData.success === true, 'estimateRide response has success: true');
  assert(controllerData.data.selected.category === 'CAB', 'estimateRide response has selected CAB estimate');
  assert(typeof controllerData.data.estimatedDistance === 'number', 'estimateRide response has numeric estimatedDistance');

  // Restore original routing URL config
  config.routingServiceUrl = origRoutingUrl;

  // ── Summary ───────────────────────────────────────────────────────
  console.log('\n================================================================');
  console.log(`SUMMARY: ${passedTests}/${totalTests} tests passed (${failedTests} failed)`);
  console.log('================================================================');

  if (failedTests > 0) {
    console.error('\nFailures:\n' + failures.map((f) => ` - ${f}`).join('\n'));
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Unhandled test suite error:', err);
  process.exit(1);
});

/**
 * MOVEX — Phase 7A.1 Verification & Stabilization Script
 * Rural & Small-Town Booking Foundation
 *
 * Verifies all Phase 7A and Phase 7A.1 requirements across 25 meaningful assertions:
 *   1. GET /api/health succeeds
 *   2. Booking remains protected by authentication (HTTP 401 without JWT)
 *   3. Missing serviceAreaType/serviceMode defaults to CITY
 *   4. Explicit CITY booking persists correctly
 *   5. Explicit SMALL_TOWN booking persists correctly
 *   6. Explicit RURAL booking persists correctly
 *   7. Invalid service-area type is rejected (HTTP 400)
 *   8. Conflicting serviceAreaType and serviceMode in booking returns HTTP 400
 *   9. Conflicting serviceAreaType and serviceMode in fare estimate returns HTTP 400
 *  10. Fare estimate without coordinates returns prototype fallback transparency flags & note
 *  11. Fare estimate with coordinates returns coordinate-based distance flags & note
 *  12. Local pickup references (landmark, instructions) are persisted
 *  13. Local destination references (landmark, locality) are persisted
 *  14. Oversized landmark reference (> 150 chars) is rejected (HTTP 400)
 *  15. Oversized locality reference (> 100 chars) is rejected (HTTP 400)
 *  16. Oversized location instructions (> 250 chars) is rejected (HTTP 400)
 *  17. Conflicting top-level vs nested landmark reference is rejected (HTTP 400)
 *  18. Malformed location input (boolean coordinate / invalid type) is rejected (HTTP 400)
 *  19. Out-of-range coordinates (latitude > 90) are rejected (HTTP 400)
 *  20. Fare estimation is deterministic across repeated calls and preserves references
 *  21. Passenger ride ownership remains strictly enforced (HTTP 403/404)
 *  22. Driver matching operates honestly without fabricating fake drivers
 *  23. Existing recovery alternatives and trigger functional
 *  24. Terminal ride state protection (cancel succeeds, re-cancel rejected with HTTP 400)
 *  25. Direct MongoDB persistence check: serviceAreaType, serviceMode, isPrototypeDistance, references, and no fabricated coordinates
 */

import http from 'http';
import mongoose from 'mongoose';
import RideRequest, {
  SERVICE_MODE,
  SERVICE_MODE_LIST,
  SERVICE_AREA_TYPE,
} from '../src/models/RideRequest.js';
import User from '../src/models/User.js';

const BASE_URL = 'http://localhost:5000';
const MONGO_URI = 'mongodb://localhost:27017/movex';

const results = [];

function record(testNum, title, passed, details = '') {
  results.push({ testNum, title, passed, details });
  const status = passed ? '✅ PASS' : '❌ FAIL';
  console.log(
    `[Test ${String(testNum).padStart(2, ' ')}] ${status}: ${title}${details ? ` -> ${details}` : ''}`,
  );
}

async function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const req = http.request(
      url,
      {
        method: options.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        });
      },
    );

    req.on('error', reject);
    if (options.body) {
      req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
    }
    req.end();
  });
}

async function run() {
  console.log('====================================================');
  console.log(' MOVEX — PHASE 7A.1 VALIDATION & STABILIZATION      ');
  console.log(' Rural & Small-Town Booking Foundation               ');
  console.log('====================================================\n');

  await mongoose.connect(MONGO_URI);

  // 1. Health Check
  const healthRes = await request('/api/health');
  record(
    1,
    'GET /api/health succeeds',
    healthRes.status === 200 && healthRes.body?.success === true,
    `Status ${healthRes.status}`,
  );

  // 2. Authentication Requirement
  const unauthBooking = await request('/api/rides', {
    method: 'POST',
    body: {
      pickup: { address: 'Indiranagar' },
      destination: { address: 'Whitefield' },
      vehicleCategory: 'AUTO',
    },
  });
  record(
    2,
    'Booking remains protected by authentication (HTTP 401 without JWT)',
    unauthBooking.status === 401,
    `Status ${unauthBooking.status}`,
  );

  // Setup test passengers
  const pass1Email = `phase7a1_pass1_${Date.now()}@movex.test`;
  const pass2Email = `phase7a1_pass2_${Date.now()}@movex.test`;
  const password = 'Password@123';

  // Register Passenger 1
  const reg1 = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Sunita Sharma',
      email: pass1Email,
      phone: '9876543210',
      password,
    },
  });
  const token1 = reg1.body?.data?.token;
  const user1Id = reg1.body?.data?.user?.id;

  // Register Passenger 2
  const reg2 = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Vikram Singh',
      email: pass2Email,
      phone: '9876543211',
      password,
    },
  });
  const token2 = reg2.body?.data?.token;

  if (!token1 || !token2) {
    console.error('Failed to authenticate test passengers.');
    process.exit(1);
  }

  // 3. Existing city booking without new field defaults to CITY
  const legacyBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Indiranagar Metro Station', latitude: 12.9784, longitude: 77.6408 },
      destination: { address: 'MG Road Trinity Circle', latitude: 12.9733, longitude: 77.6205 },
      vehicleCategory: 'AUTO',
    },
  });
  const legacyRide = legacyBooking.body?.data?.ride;
  record(
    3,
    'Existing booking without service field defaults to CITY',
    legacyBooking.status === 201 &&
      legacyRide?.serviceMode === 'CITY' &&
      legacyRide?.serviceAreaType === 'CITY',
    `serviceAreaType=${legacyRide?.serviceAreaType}, serviceMode=${legacyRide?.serviceMode}`,
  );

  // 4. Explicit CITY booking persists correctly
  const cityBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Indiranagar 100ft Road', latitude: 12.9784, longitude: 77.6408 },
      destination: { address: 'Whitefield ITPL Gate', latitude: 12.9855, longitude: 77.7288 },
      vehicleCategory: 'CAB',
      serviceAreaType: 'CITY',
    },
  });
  const cityRide = cityBooking.body?.data?.ride;
  record(
    4,
    'Explicit CITY booking persists correctly',
    cityBooking.status === 201 &&
      cityRide?.serviceAreaType === 'CITY' &&
      cityRide?.serviceMode === 'CITY',
    `serviceAreaType=${cityRide?.serviceAreaType}`,
  );

  // 5. Explicit SMALL_TOWN booking persists correctly
  const townBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Ramanagara Bus Stand', latitude: 12.7215, longitude: 77.2811 },
      destination: { address: 'Channapatna Toy Market', latitude: 12.6518, longitude: 77.2089 },
      vehicleCategory: 'AUTO',
      serviceAreaType: 'SMALL_TOWN',
    },
  });
  const townRide = townBooking.body?.data?.ride;
  record(
    5,
    'Explicit SMALL_TOWN booking persists correctly',
    townBooking.status === 201 &&
      townRide?.serviceAreaType === 'SMALL_TOWN' &&
      townRide?.serviceMode === 'SMALL_TOWN',
    `serviceAreaType=${townRide?.serviceAreaType}`,
  );

  // 6. Explicit RURAL booking persists correctly
  const ruralBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Ramgarh Village Panchayat Bhavan' },
      destination: { address: 'Tehsil Government Hospital' },
      vehicleCategory: 'AUTO',
      serviceAreaType: 'RURAL',
    },
  });
  const ruralRide = ruralBooking.body?.data?.ride;
  record(
    6,
    'Explicit RURAL booking persists correctly',
    ruralBooking.status === 201 &&
      ruralRide?.serviceAreaType === 'RURAL' &&
      ruralRide?.serviceMode === 'RURAL',
    `serviceAreaType=${ruralRide?.serviceAreaType}`,
  );

  // 7. Invalid service-area type is rejected (HTTP 400)
  const invalidModeBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Village Square' },
      destination: { address: 'Main Town' },
      vehicleCategory: 'AUTO',
      serviceAreaType: 'METROPOLIS',
    },
  });
  record(
    7,
    'Invalid service-area type is rejected (HTTP 400)',
    invalidModeBooking.status === 400 && invalidModeBooking.body?.success === false,
    `Status ${invalidModeBooking.status}, msg=${invalidModeBooking.body?.message}`,
  );

  // 8. Conflicting serviceAreaType and serviceMode in booking returns HTTP 400
  const conflictingModeBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Village Center' },
      destination: { address: 'City Junction' },
      vehicleCategory: 'AUTO',
      serviceAreaType: 'CITY',
      serviceMode: 'RURAL',
    },
  });
  record(
    8,
    'Conflicting serviceAreaType and serviceMode in booking is rejected (HTTP 400)',
    conflictingModeBooking.status === 400 && conflictingModeBooking.body?.success === false,
    `Status ${conflictingModeBooking.status}, msg=${conflictingModeBooking.body?.message}`,
  );

  // 9. Conflicting serviceAreaType and serviceMode in fare estimate returns HTTP 400
  const conflictingModeEst = await request('/api/rides/estimate', {
    method: 'POST',
    body: {
      pickup: { address: 'Village Center' },
      destination: { address: 'Town Station' },
      vehicleCategory: 'AUTO',
      serviceAreaType: 'SMALL_TOWN',
      serviceMode: 'CITY',
    },
  });
  record(
    9,
    'Conflicting serviceAreaType and serviceMode in fare estimate is rejected (HTTP 400)',
    conflictingModeEst.status === 400 && conflictingModeEst.body?.success === false,
    `Status ${conflictingModeEst.status}, msg=${conflictingModeEst.body?.message}`,
  );

  // 10. Fare estimate without coordinates returns prototype fallback transparency flags & note
  const noCoordEst = await request('/api/rides/estimate', {
    method: 'POST',
    body: {
      pickup: { address: 'Rampur Village Center' },
      destination: { address: 'Taluka Primary Health Center' },
      vehicleCategory: 'AUTO',
      serviceAreaType: 'RURAL',
    },
  });
  const noCoordData = noCoordEst.body?.data;
  record(
    10,
    'Fare estimate without coordinates flags prototype fallback transparency',
    noCoordEst.status === 200 &&
      noCoordData?.isPrototypeDistance === true &&
      noCoordData?.distanceType === 'PROTOTYPE_FALLBACK' &&
      typeof noCoordData?.note === 'string' &&
      noCoordData?.note.includes('prototype benchmark'),
    `isPrototypeDistance=${noCoordData?.isPrototypeDistance}, distanceType=${noCoordData?.distanceType}`,
  );

  // 11. Fare estimate with coordinates returns coordinate-based distance flags & note
  const coordEst = await request('/api/rides/estimate', {
    method: 'POST',
    body: {
      pickup: { address: 'Indiranagar Metro Station', latitude: 12.9784, longitude: 77.6408 },
      destination: { address: 'Whitefield ITPL Gate', latitude: 12.9855, longitude: 77.7288 },
      vehicleCategory: 'CAB',
      serviceAreaType: 'CITY',
    },
  });
  const coordData = coordEst.body?.data;
  record(
    11,
    'Fare estimate with coordinates returns coordinate-based distance flags',
    coordEst.status === 200 &&
      coordData?.isPrototypeDistance === false &&
      coordData?.distanceType === 'COORDINATE_GEOMETRY' &&
      typeof coordData?.note === 'string' &&
      coordData?.note.includes('coordinate geometry'),
    `isPrototypeDistance=${coordData?.isPrototypeDistance}, distanceType=${coordData?.distanceType}`,
  );

  // 12. Local pickup references (landmark, instructions) are persisted
  const pickupRefBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: {
        address: 'Bhimpur Village Chowk',
        landmark: 'Near Ancient Banyan Tree & Shiv Mandir',
        instructions: 'Call passenger on arrival at village entrance',
      },
      destination: { address: 'District Collector Office' },
      vehicleCategory: 'CAB',
      serviceAreaType: 'RURAL',
    },
  });
  const pickupRefRide = pickupRefBooking.body?.data?.ride;
  record(
    12,
    'Local pickup references (landmark & instructions) are persisted',
    pickupRefBooking.status === 201 &&
      pickupRefRide?.pickup?.landmark === 'Near Ancient Banyan Tree & Shiv Mandir' &&
      pickupRefRide?.pickup?.instructions === 'Call passenger on arrival at village entrance',
    `landmark="${pickupRefRide?.pickup?.landmark}", instructions="${pickupRefRide?.pickup?.instructions}"`,
  );

  // 13. Local destination references (landmark, locality) are persisted
  const destRefBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Bhimpur Village School' },
      destination: {
        address: 'Sonipat Tehsil Bus Depot',
        landmark: 'Platform 3 Local Rural Bus Bay',
        locality: 'Tehsil Commercial Area',
      },
      vehicleCategory: 'BIKE',
      serviceAreaType: 'SMALL_TOWN',
    },
  });
  const destRefRide = destRefBooking.body?.data?.ride;
  record(
    13,
    'Local destination references (landmark & locality) are persisted',
    destRefBooking.status === 201 &&
      destRefRide?.destination?.landmark === 'Platform 3 Local Rural Bus Bay' &&
      destRefRide?.destination?.locality === 'Tehsil Commercial Area',
    `landmark="${destRefRide?.destination?.landmark}", locality="${destRefRide?.destination?.locality}"`,
  );

  // 14. Oversized landmark reference (> 150 chars) is rejected
  const oversizedLandmarkBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: {
        address: 'Village Center',
        landmark: 'L'.repeat(151),
      },
      destination: { address: 'Town Station' },
      vehicleCategory: 'AUTO',
    },
  });
  record(
    14,
    'Oversized landmark reference (> 150 chars) is rejected (HTTP 400)',
    oversizedLandmarkBooking.status === 400 && oversizedLandmarkBooking.body?.success === false,
    `Status ${oversizedLandmarkBooking.status}, msg=${oversizedLandmarkBooking.body?.message}`,
  );

  // 15. Oversized locality reference (> 100 chars) is rejected
  const oversizedLocalityBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Village Center' },
      destination: {
        address: 'Town Station',
        locality: 'L'.repeat(101),
      },
      vehicleCategory: 'AUTO',
    },
  });
  record(
    15,
    'Oversized locality reference (> 100 chars) is rejected (HTTP 400)',
    oversizedLocalityBooking.status === 400 && oversizedLocalityBooking.body?.success === false,
    `Status ${oversizedLocalityBooking.status}, msg=${oversizedLocalityBooking.body?.message}`,
  );

  // 16. Oversized instructions (> 250 chars) is rejected
  const oversizedInstBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: {
        address: 'Village Center',
        instructions: 'I'.repeat(251),
      },
      destination: { address: 'Town Station' },
      vehicleCategory: 'AUTO',
    },
  });
  record(
    16,
    'Oversized location instructions (> 250 chars) is rejected (HTTP 400)',
    oversizedInstBooking.status === 400 && oversizedInstBooking.body?.success === false,
    `Status ${oversizedInstBooking.status}, msg=${oversizedInstBooking.body?.message}`,
  );

  // 17. Conflicting top-level vs nested landmark reference is rejected
  const conflictingLandmarkBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: {
        address: 'Village Center',
        landmark: 'Old Banyan Tree',
      },
      pickupLandmark: 'Different Gate Landmark',
      destination: { address: 'Town Station' },
      vehicleCategory: 'AUTO',
    },
  });
  record(
    17,
    'Conflicting top-level vs nested landmark is rejected (HTTP 400)',
    conflictingLandmarkBooking.status === 400 && conflictingLandmarkBooking.body?.success === false,
    `Status ${conflictingLandmarkBooking.status}, msg=${conflictingLandmarkBooking.body?.message}`,
  );

  // 18. Malformed location input (boolean coordinate) is rejected
  const booleanCoordBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: {
        address: 'Village Center',
        latitude: true,
        longitude: 77.5,
      },
      destination: { address: 'Town Station' },
      vehicleCategory: 'AUTO',
    },
  });
  record(
    18,
    'Malformed location coordinate (boolean latitude) is rejected (HTTP 400)',
    booleanCoordBooking.status === 400 && booleanCoordBooking.body?.success === false,
    `Status ${booleanCoordBooking.status}, msg=${booleanCoordBooking.body?.message}`,
  );

  // 19. Existing coordinate validation still works (Latitude > 90 rejected)
  const invalidCoordBooking = await request('/api/rides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: {
      pickup: { address: 'Test Pickup', latitude: 120, longitude: 77 },
      destination: { address: 'Test Destination' },
      vehicleCategory: 'AUTO',
    },
  });
  record(
    19,
    'Existing coordinate validation still works (Latitude > 90 rejected)',
    invalidCoordBooking.status === 400 && invalidCoordBooking.body?.success === false,
    `Status ${invalidCoordBooking.status}, msg=${invalidCoordBooking.body?.message}`,
  );

  // 20. Fare estimation remains deterministic and echoes serviceAreaType
  const estPayload = {
    pickup: {
      address: 'Indiranagar Metro Station',
      landmark: 'Gate 2 Entrance',
      latitude: 12.9784,
      longitude: 77.6408,
    },
    destination: {
      address: 'Whitefield ITPL Gate',
      landmark: 'Main Security Booth',
      latitude: 12.9855,
      longitude: 77.7288,
    },
    vehicleCategory: 'AUTO',
    serviceAreaType: 'RURAL',
  };
  const est1 = await request('/api/rides/estimate', { method: 'POST', body: estPayload });
  const est2 = await request('/api/rides/estimate', { method: 'POST', body: estPayload });

  const fareDeterministic =
    est1.status === 200 &&
    est2.status === 200 &&
    est1.body?.data?.selected?.estimatedFare === est2.body?.data?.selected?.estimatedFare &&
    est1.body?.data?.estimatedDistance === est2.body?.data?.estimatedDistance &&
    est1.body?.data?.serviceAreaType === 'RURAL' &&
    est1.body?.data?.pickup?.landmark === 'Gate 2 Entrance';

  record(
    20,
    'Fare estimation is deterministic and preserves serviceAreaType & landmarks',
    fareDeterministic,
    `Fare1=${est1.body?.data?.selected?.estimatedFare}, Fare2=${est2.body?.data?.selected?.estimatedFare}, Area=${est1.body?.data?.serviceAreaType}`,
  );

  // 21. Passenger ride ownership remains enforced
  const foreignAccess = await request(`/api/rides/${ruralRide.id}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token2}` },
  });
  const foreignCancel = await request(`/api/rides/${ruralRide.id}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token2}` },
    body: { cancellationReason: 'Unauthorized cancel attempt' },
  });
  record(
    21,
    'Passenger ride ownership remains strictly enforced',
    (foreignAccess.status === 403 || foreignAccess.status === 404) &&
      (foreignCancel.status === 403 || foreignCancel.status === 404),
    `Access=${foreignAccess.status}, Cancel=${foreignCancel.status}`,
  );

  // 22. Driver matching does not fabricate available drivers
  const matchRes = await request(`/api/rides/${ruralRide.id}/match`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
  });
  const matchedRide = matchRes.body?.data?.ride;
  record(
    22,
    'Driver matching operates honestly and does not fabricate fake drivers',
    matchRes.status === 200 &&
      matchedRide?.status === 'MATCHING' &&
      matchedRide?.matchedDriver === null,
    `Status=${matchedRide?.status}, matchedDriver=${matchedRide?.matchedDriver}`,
  );

  // 23. Existing recovery behavior remains functional
  const recRes = await request(`/api/rides/${ruralRide.id}/recovery`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token1}` },
  });
  const triggerRecRes = await request(`/api/rides/${ruralRide.id}/recover`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
  });
  record(
    23,
    'Existing recovery behavior remains fully operational',
    recRes.status === 200 &&
      Array.isArray(recRes.body?.data?.availableAlternatives) &&
      triggerRecRes.status === 200,
    `Recovery alternatives=${recRes.body?.data?.availableAlternatives?.length}`,
  );

  // 24. Existing ride lifecycle protections remain functional (Cancellation & Terminal State)
  const cancelRes = await request(`/api/rides/${ruralRide.id}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token1}` },
    body: { cancellationReason: 'Changed plans for rural trip' },
  });
  const doubleCancelRes = await request(`/api/rides/${ruralRide.id}/cancel`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token1}` },
    body: { cancellationReason: 'Already cancelled attempt' },
  });
  record(
    24,
    'Ride lifecycle cancellation & terminal protection preserved',
    cancelRes.status === 200 &&
      cancelRes.body?.data?.ride?.status === 'CANCELLED' &&
      doubleCancelRes.status === 400,
    `CancelStatus=${cancelRes.status}, DoubleCancel=${doubleCancelRes.status}`,
  );

  // 25. Direct MongoDB persistence check
  const dbDoc = await RideRequest.findById(pickupRefRide.id).lean();
  const dbPersistedCorrectly =
    dbDoc &&
    dbDoc.serviceAreaType === 'RURAL' &&
    dbDoc.serviceMode === 'RURAL' &&
    dbDoc.pickup?.landmark === 'Near Ancient Banyan Tree & Shiv Mandir' &&
    dbDoc.pickup?.instructions === 'Call passenger on arrival at village entrance' &&
    (dbDoc.pickup?.latitude === null || dbDoc.pickup?.latitude === undefined) &&
    dbDoc.isPrototypeDistance === true;

  record(
    25,
    'Direct DB check: serviceAreaType, isPrototypeDistance: true, landmarks preserved without GPS fabrication',
    Boolean(dbPersistedCorrectly),
    `DB serviceAreaType=${dbDoc?.serviceAreaType}, isPrototypeDistance=${dbDoc?.isPrototypeDistance}, coords=(${dbDoc?.pickup?.latitude}, ${dbDoc?.pickup?.longitude})`,
  );

  // Print Summary
  console.log('\n====================================================');
  console.log(' MOVEX PHASE 7A.1 VERIFICATION SUMMARY              ');
  console.log('====================================================');
  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.filter((r) => !r.passed).length;
  console.log(`Total Tests:  ${results.length}`);
  console.log(`Passed:       ${passedCount}`);
  console.log(`Failed:       ${failedCount}`);
  console.log(`Success Rate: ${((passedCount / results.length) * 100).toFixed(1)}%`);
  console.log('====================================================\n');

  await mongoose.disconnect();

  if (failedCount > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Phase 7A.1 Verification encountered unhandled error:', err);
  process.exit(1);
});

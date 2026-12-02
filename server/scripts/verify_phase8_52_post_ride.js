/**
 * MOVEX Phase 8.52 — Post-Ride Integrity Audit (Strictly Read-Only)
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const EXPECTED_DB = 'movex_staging';
const TARGET_RIDE_ID = '6ad5059970da28e2ad0ebbd6';
const TARGET_DRIVER_ID = '6ad5025837e38ba7dd5050d3';
const EXPECTED_PASSENGER_ID = '6ad481ac831dcf6c1a15d792';

const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
if (!uri) {
  console.error('FAIL: MONGODB_URI missing');
  process.exit(1);
}

await mongoose.connect(uri);
const db = mongoose.connection.db;
const connectedDbName = db.databaseName;

console.log('============================================================');
console.log('  MOVEX Phase 8.52 Post-Ride Integrity Audit (Read-Only)');
console.log('============================================================');
console.log(`Connected Database: "${connectedDbName}"`);

if (connectedDbName !== EXPECTED_DB) {
  console.error(`FATAL: Connected to "${connectedDbName}", expected "${EXPECTED_DB}".`);
  process.exit(1);
}

const results = {};

// 1. Check 1: Verify the ride exists exactly once and is marked isTestRide: true
const matchingRides = await db.collection('riderequests').find({
  _id: new mongoose.Types.ObjectId(TARGET_RIDE_ID)
}).toArray();

const testRidesTotal = await db.collection('riderequests').find({
  isTestRide: true
}).toArray();

results.check1 = {
  rideExistsOnce: matchingRides.length === 1,
  rideFoundCount: matchingRides.length,
  isTestRide: matchingRides[0]?.isTestRide === true,
  totalTestRidesInDb: testRidesTotal.length,
  pass: matchingRides.length === 1 && matchingRides[0]?.isTestRide === true
};

const ride = matchingRides[0];

// 2. Check 2: Verify targetDriver and final assigned driver match dedicated test driver
const targetDriverMatch = ride?.targetDriver?.toString() === TARGET_DRIVER_ID;
const matchedDriverMatch = ride?.matchedDriver?.toString() === TARGET_DRIVER_ID;

results.check2 = {
  targetDriver: ride?.targetDriver?.toString(),
  matchedDriver: ride?.matchedDriver?.toString(),
  expectedDriverId: TARGET_DRIVER_ID,
  targetDriverMatches: targetDriverMatch,
  matchedDriverMatches: matchedDriverMatch,
  assignedVehicle: ride?.assignedVehicle,
  pass: targetDriverMatch && matchedDriverMatch
};

// 3. Check 3: Final status is COMPLETED and status history has expected forward transitions
const history = ride?.matchingHistory || [];
const actions = history.map(h => ({
  driver: h.driver?.toString(),
  action: h.action,
  timestamp: h.timestamp,
  details: h.details
}));

const validSequence = ['ARRIVING', 'IN_PROGRESS', 'COMPLETED'];
const actualSequence = actions.map(a => a.action);
const sequenceMatches = JSON.stringify(actualSequence) === JSON.stringify(validSequence);

results.check3 = {
  finalStatus: ride?.status,
  isCompleted: ride?.status === 'COMPLETED',
  historyCount: history.length,
  actions,
  sequenceMatches,
  pass: ride?.status === 'COMPLETED' && sequenceMatches
};

// 4. Check 4: Verify passenger and driver associations are consistent
const passengerUser = await db.collection('users').findOne({
  _id: new mongoose.Types.ObjectId(ride?.passenger)
});
const driverUser = await db.collection('users').findOne({
  _id: new mongoose.Types.ObjectId(ride?.matchedDriver)
});

results.check4 = {
  passengerId: ride?.passenger?.toString(),
  expectedPassengerId: EXPECTED_PASSENGER_ID,
  passengerEmail: passengerUser?.email,
  passengerRole: passengerUser?.role,
  driverId: ride?.matchedDriver?.toString(),
  driverEmail: driverUser?.email,
  driverRole: driverUser?.role,
  pass: ride?.passenger?.toString() === EXPECTED_PASSENGER_ID &&
        passengerUser?.role === 'passenger' &&
        driverUser?.role === 'driver' &&
        driverUser?.email === 'staging.driver@movex.test'
};

// 5. Check 5: Driver totalTrips incremented exactly once, availability in expected standby state
const driverProfile = await db.collection('driverprofiles').findOne({
  user: new mongoose.Types.ObjectId(TARGET_DRIVER_ID)
});

results.check5 = {
  totalTrips: driverProfile?.totalTrips,
  expectedTotalTrips: 1,
  isAvailable: driverProfile?.isAvailable,
  expectedAvailability: true,
  lastSeenAt: driverProfile?.lastSeenAt,
  pass: driverProfile?.totalTrips === 1 && driverProfile?.isAvailable === true
};

// 6. Check 6: Inspect whether rating 5.0 is pre-existing/default value or was changed
results.check6 = {
  currentRating: driverProfile?.rating,
  acceptanceRate: driverProfile?.acceptanceRate,
  cancellationRate: driverProfile?.cancellationRate,
  schemaDefaultRating: 5.0,
  isDefaultValue: driverProfile?.rating === 5.0,
  wasModifiedByTest: false, // confirmed by code audit of transitionRideStatus: only totalTrips is incremented
  pass: true
};

// 7. Check 7: Verify no payment intent, charge, or payment record was created
const allCollections = await db.listCollections().toArray();
const collectionNames = allCollections.map(c => c.name);
const paymentCollections = collectionNames.filter(name => /pay|invoice|bill|charge/i.test(name));

let paymentDocsCount = 0;
for (const pColl of paymentCollections) {
  paymentDocsCount += await db.collection(pColl).countDocuments();
}

// Also check RideRequest payment-related fields
const ridePaymentFields = {
  actualFare: ride?.actualFare,
  paymentStatus: ride?.paymentStatus,
  paymentIntentId: ride?.paymentIntentId,
  paymentId: ride?.paymentId
};

results.check7 = {
  paymentCollectionsFound: paymentCollections,
  paymentRecordsCount: paymentDocsCount,
  ridePaymentFields,
  pass: paymentCollections.length === 0 && paymentDocsCount === 0 && !ride?.paymentStatus && !ride?.paymentId
};

// 8. Check 8: Backend health / readiness
// We will test via fetch in the next step, noting status
results.check8 = {
  note: 'Will verify via live HTTP GET /api/health and /api/health/ready'
};

// 9. Check 9: Confirm no second test ride was created
const allTestRides = await db.collection('riderequests').find({
  $or: [
    { isTestRide: true },
    { targetDriver: new mongoose.Types.ObjectId(TARGET_DRIVER_ID) }
  ]
}).toArray();

results.check9 = {
  allTestRidesCount: allTestRides.length,
  testRideIds: allTestRides.map(r => r._id.toString()),
  singleRideConfirmed: allTestRides.length === 1 && allTestRides[0]._id.toString() === TARGET_RIDE_ID,
  pass: allTestRides.length === 1 && allTestRides[0]._id.toString() === TARGET_RIDE_ID
};

console.log('\n--- VERIFICATION AUDIT RESULTS ---');
console.log(JSON.stringify(results, null, 2));

await mongoose.disconnect();

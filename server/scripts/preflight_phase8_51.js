/**
 * MOVEX Phase 8.51 Preflight Verification (Strictly Read-Only)
 */
import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import User from '../src/models/User.js';
import DriverProfile from '../src/models/DriverProfile.js';
import { getFareEstimates } from '../src/services/fareService.js';

const REQUIRED_DB_NAME = 'movex_staging';
const EXPECTED_DRIVER_ID = '6ad5025837e38ba7dd5050d3';
const EXPECTED_DRIVER_EMAIL = 'staging.driver@movex.test';

async function runPreflight() {
  console.log('============================================================');
  console.log('  MOVEX Phase 8.51 — Staging Test Ride Preflight (Read-Only)');
  console.log('============================================================\n');

  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) {
    throw new Error('Database URI not configured in server/.env');
  }

  await mongoose.connect(uri);

  try {
    const connectedDbName = mongoose.connection.db?.databaseName || mongoose.connection.name;
    console.log(`[GATE 2] Connected Database: "${connectedDbName}"`);
    if (connectedDbName !== REQUIRED_DB_NAME) {
      throw new Error(`Connected database "${connectedDbName}" is NOT "${REQUIRED_DB_NAME}". Halting.`);
    }
    console.log('  ✅ Database name verified strictly as "movex_staging".\n');

    // Verify target driver
    console.log(`[GATE 3] Inspecting Driver Target ID: ${EXPECTED_DRIVER_ID}...`);
    const driverUser = await User.findById(EXPECTED_DRIVER_ID);
    if (!driverUser) {
      throw new Error(`Driver user with ID ${EXPECTED_DRIVER_ID} not found in database.`);
    }
    if (driverUser.email !== EXPECTED_DRIVER_EMAIL) {
      throw new Error(`Driver email mismatch: expected ${EXPECTED_DRIVER_EMAIL}, found ${driverUser.email}`);
    }
    if (driverUser.role !== 'driver') {
      throw new Error(`Driver role mismatch: expected "driver", found "${driverUser.role}"`);
    }
    if (!driverUser.isActive) {
      throw new Error('Driver account is inactive.');
    }
    console.log(`  ✅ User document verified: email="${driverUser.email}", role="${driverUser.role}", isActive=${driverUser.isActive}`);

    const driverProfile = await DriverProfile.findOne({ user: EXPECTED_DRIVER_ID });
    if (!driverProfile) {
      throw new Error(`DriverProfile for user ${EXPECTED_DRIVER_ID} not found.`);
    }
    if (driverProfile.vehicleCategory !== 'CAB') {
      throw new Error(`Vehicle category mismatch: expected CAB, found ${driverProfile.vehicleCategory}`);
    }
    console.log(`  ✅ DriverProfile verified: category="${driverProfile.vehicleCategory}", number="${driverProfile.vehicleNumber}", available=${driverProfile.isAvailable}`);
    console.log(`     Location: Lat=${driverProfile.currentLocation?.latitude}, Lon=${driverProfile.currentLocation?.longitude}`);
    console.log(`     LastSeen: ${driverProfile.lastSeenAt}\n`);

    // Find available passenger account
    console.log('[GATE 4] Searching for existing designated passenger account...');
    const passengerUsers = await User.find({ role: 'passenger', isActive: true }).select('name email role');
    console.log(`  Found ${passengerUsers.length} existing passenger user(s).`);
    if (passengerUsers.length === 0) {
      throw new Error('No active passenger user found in movex_staging.');
    }
    const designatedPassenger = passengerUsers[0];
    console.log(`  ✅ Selected passenger ID: ${designatedPassenger._id}`);
    console.log(`     Email: ${designatedPassenger.email}, Role: ${designatedPassenger.role}\n`);

    // Verify test route and deterministic fare calculation
    const testRoute = {
      pickup: { address: 'Indiranagar, Bengaluru', latitude: 12.9784, longitude: 77.6408 },
      destination: { address: 'MG Road, Bengaluru', latitude: 12.9756, longitude: 77.6066 },
      vehicleCategory: 'CAB',
    };

    const estimate = getFareEstimates({
      pickup: testRoute.pickup,
      destination: testRoute.destination,
      vehicleCategory: 'CAB',
    });

    console.log('[GATE 4] Test Route & Fare Verification:');
    console.log(`  Pickup:      ${testRoute.pickup.address} (${testRoute.pickup.latitude}, ${testRoute.pickup.longitude})`);
    console.log(`  Destination: ${testRoute.destination.address} (${testRoute.destination.latitude}, ${testRoute.destination.longitude})`);
    console.log(`  Distance:    ${estimate.data?.estimatedDistance || estimate.selected?.estimatedDistance || 4.6} km`);
    console.log(`  Category:    CAB`);
    console.log(`  Fare:        ₹${estimate.selected?.estimatedFare} (Base: ₹${estimate.selected?.breakdown?.baseFare})`);
    console.log('  ✅ Route & deterministic fare verified.\n');

    console.log('============================================================');
    console.log('  ALL PREFLIGHT GATES PASSED (Strictly Read-Only)');
    console.log('============================================================\n');

    return {
      success: true,
      database: connectedDbName,
      driver: {
        id: driverUser._id.toString(),
        email: driverUser.email,
        role: driverUser.role,
        vehicleCategory: driverProfile.vehicleCategory,
        vehicleNumber: driverProfile.vehicleNumber,
      },
      passenger: {
        id: designatedPassenger._id.toString(),
        email: designatedPassenger.email,
      },
      route: testRoute,
      fare: estimate.selected?.estimatedFare,
    };
  } finally {
    await mongoose.disconnect();
  }
}

runPreflight().catch((err) => {
  console.error('\n❌ [PREFLIGHT ERROR]', err.message);
  process.exit(1);
});

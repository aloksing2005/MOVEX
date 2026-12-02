/**
 * MOVEX Phase 8.51 — Single Authorized Staging Test Ride Creator
 *
 * PURPOSE:
 *  Executes the server-side creation of exactly ONE isolated test ride
 *  targeted strictly to staging.driver@movex.test in movex_staging.
 *
 * DEFENSE-IN-DEPTH GUARDS:
 *  1. Refuses execution if NODE_ENV === 'production'.
 *  2. Refuses execution if connected database name is not 'movex_staging'.
 *  3. Verifies target driver user ID is exactly '6ad5025837e38ba7dd5050d3'.
 *  4. Idempotency gate: Fails closed if any active test ride already exists.
 *  5. Uses createTestRideRequest directly; zero client HTTP bypass.
 */

import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import User from '../src/models/User.js';
import DriverProfile from '../src/models/DriverProfile.js';
import RideRequest, { RIDE_STATUS } from '../src/models/RideRequest.js';
import { createTestRideRequest, transitionRideToMatching } from '../src/services/rideService.js';
import {
  assertStagingEnvironment,
  assertStagingDatabase,
} from './onboard_staging_driver.js';

const REQUIRED_DB_NAME = 'movex_staging';
const TARGET_DRIVER_ID = '6ad5025837e38ba7dd5050d3';
const PASSENGER_ID = '6ad481ac831dcf6c1a15d792';

async function executeSingleTestRideCreation() {
  console.log('============================================================');
  console.log('  MOVEX Phase 8.51 — Single Isolated Test Ride Creator');
  console.log('============================================================\n');

  // Guard 1: Environment check
  assertStagingEnvironment(process.env.NODE_ENV);

  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) {
    throw new Error('Database URI is not configured.');
  }

  await mongoose.connect(uri);

  try {
    // Guard 2: Database name check
    const connectedDbName = mongoose.connection.db?.databaseName || mongoose.connection.name;
    assertStagingDatabase(connectedDbName);
    console.log(`[GATE PASS] Database verified strictly as: "${connectedDbName}"`);

    // Guard 3: Verify target driver identity & category
    const targetUser = await User.findById(TARGET_DRIVER_ID);
    if (!targetUser || targetUser.role !== 'driver' || !targetUser.isActive) {
      throw new Error('Target driver not found, inactive, or not a driver.');
    }
    const targetProfile = await DriverProfile.findOne({ user: TARGET_DRIVER_ID });
    if (!targetProfile || targetProfile.vehicleCategory !== 'CAB') {
      throw new Error('Target driver profile missing or vehicle category is not CAB.');
    }
    console.log(`[GATE PASS] Target driver confirmed: ${targetUser.email} (CAB)`);

    // Guard 4: Idempotency check — ensure no existing ride in REQUESTED or MATCHING
    const existingActiveRide = await RideRequest.findOne({
      isTestRide: true,
      targetDriver: TARGET_DRIVER_ID,
      status: { $in: [RIDE_STATUS.REQUESTED, RIDE_STATUS.MATCHING, RIDE_STATUS.ACCEPTED, RIDE_STATUS.ARRIVING, RIDE_STATUS.IN_PROGRESS] },
    });
    if (existingActiveRide) {
      throw new Error(
        `Active test ride already exists in status "${existingActiveRide.status}" (ID: ${existingActiveRide._id}). Halting to prevent duplicate creations.`,
      );
    }
    console.log('[GATE PASS] Idempotency confirmed: No active test ride in progress.');

    // Execute Creation: exactly ONE isolated test ride
    console.log('\n[CREATION] Invoking createTestRideRequest()...');
    const createdRide = await createTestRideRequest({
      passengerId: PASSENGER_ID,
      pickup: {
        address: 'Indiranagar, Bengaluru',
        latitude: 12.9784,
        longitude: 77.6408,
      },
      destination: {
        address: 'MG Road, Bengaluru',
        latitude: 12.9756,
        longitude: 77.6066,
      },
      vehicleCategory: 'CAB',
      distanceKm: 4.6,
      targetDriverId: TARGET_DRIVER_ID,
      serviceMode: 'CITY',
      serviceAreaType: 'CITY',
      bookingType: 'IMMEDIATE',
    });

    console.log(`✅ Ride created in REQUESTED status: ID=${createdRide.id}`);
    console.log(`   isTestRide:   ${createdRide.isTestRide}`);
    console.log(`   targetDriver: ${createdRide.targetDriver}`);
    console.log(`   category:     ${createdRide.vehicleCategory}`);
    console.log(`   fare:         ₹${createdRide.estimatedFare}`);

    // Transition to MATCHING to trigger targeted dispatch and polling visibility
    console.log('\n[MATCHING] Transitioning ride to MATCHING status...');
    const matchingRide = await transitionRideToMatching(createdRide.id, PASSENGER_ID);

    console.log(`✅ Ride transitioned to MATCHING: ID=${matchingRide.id}`);
    console.log(`   Status:       ${matchingRide.status}`);
    console.log(`   TargetDriver: ${matchingRide.targetDriver}`);
    console.log('============================================================\n');

    return {
      success: true,
      rideId: matchingRide.id.toString(),
      status: matchingRide.status,
      isTestRide: matchingRide.isTestRide,
      targetDriver: matchingRide.targetDriver.toString(),
      estimatedFare: matchingRide.estimatedFare,
      estimatedDistance: matchingRide.estimatedDistance,
    };
  } finally {
    await mongoose.disconnect();
  }
}

executeSingleTestRideCreation().catch((err) => {
  console.error('\n❌ [TEST RIDE ERROR]', err.message);
  process.exit(1);
});

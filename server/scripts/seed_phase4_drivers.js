/**
 * MOVEX — Development Seed Script for Phase 4 Test Drivers
 *
 * PURPOSE:
 *  Seeds deterministic, controlled development/testing driver accounts and their
 *  corresponding DriverProfile documents in MongoDB.
 *
 * IMPORTANT:
 *  - These accounts are strictly for local development and automated testing.
 *  - Public driver registration is NOT permitted on the platform.
 *  - This script is IDEMPOTENT: running it repeatedly updates existing records
 *    without creating duplicates.
 *
 * TEST DRIVERS CREATED:
 *  1. driver.bike@movex.test        — BIKE (Available, Indiranagar, Rating 4.9)
 *  2. driver.auto@movex.test        — AUTO (Available, MG Road, Rating 4.8)
 *  3. driver.cab.near@movex.test    — CAB  (Available, Domlur/Indiranagar, Rating 4.9)
 *  4. driver.cab.far@movex.test     — CAB  (Available, Whitefield, Rating 4.7)
 *  5. driver.cab.busy@movex.test    — CAB  (Unavailable / Offline, Rating 4.6)
 *  6. driver.nolocation@movex.test  — CAB  (Available, Missing GPS coordinates)
 * CREDENTIALS NOTE:
 *  - Seeded accounts utilize a static deterministic password strictly reserved
 *    for local development and automated test suites.
 *  - NEVER execute this script or use these credentials in staging or production.
 */

import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../src/models/User.js';
import DriverProfile from '../src/models/DriverProfile.js';
import { config } from '../src/config/env.js';

// DEVELOPMENT/TESTING ONLY:
// Static deterministic password strictly reserved for local automated test suites.
// Production driver accounts cannot be seeded and must be managed via official onboarding.
const TEST_PASSWORD_PLAIN = 'DriverPass123';

/**
 * Hard guard preventing execution in production.
 * Throws an Error with code 'ERR_PRODUCTION_SEED_BLOCKED' if NODE_ENV is production.
 *
 * @throws {Error} If current environment is production.
 */
export function assertNotProduction() {
  const env = (process.env.NODE_ENV || config?.nodeEnv || '').trim().toLowerCase();
  if (env === 'production') {
    const errorMsg =
      '[SECURITY GUARD] FATAL: seed_phase4_drivers.js cannot be executed in a production environment (NODE_ENV=production). ' +
      'Seeding development driver accounts with static test credentials into production is strictly forbidden.';
    console.error(`\n❌ ${errorMsg}\n`);
    const err = new Error(errorMsg);
    err.code = 'ERR_PRODUCTION_SEED_BLOCKED';
    throw err;
  }
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  (process.argv[1].endsWith('seed_phase4_drivers.js') ||
    process.argv[1].replace(/\\/g, '/').endsWith('seed_phase4_drivers.js') ||
    import.meta.url === `file:///${(process.argv[1] || '').replace(/\\/g, '/')}`);

// Immediate execution guard for direct CLI invocation
if (isDirectRun) {
  try {
    assertNotProduction();
  } catch {
    process.exit(1);
  }
}

export const SEEDED_DRIVERS_DATA = [
  {
    user: {
      name: 'Ramesh Bike Pilot',
      email: 'driver.bike@movex.test',
      phone: '9876500001',
      role: 'driver',
      isActive: true,
    },
    profile: {
      vehicleCategory: 'BIKE',
      vehicleNumber: 'KA01BK1001',
      isAvailable: true,
      currentLocation: {
        latitude: 12.9784,
        longitude: 77.6408, // Indiranagar
      },
      rating: 4.9,
      totalTrips: 120,
      acceptanceRate: 0.98,
      cancellationRate: 0.02,
    },
  },
  {
    user: {
      name: 'Suresh Auto Captain',
      email: 'driver.auto@movex.test',
      phone: '9876500002',
      role: 'driver',
      isActive: true,
    },
    profile: {
      vehicleCategory: 'AUTO',
      vehicleNumber: 'KA01AU2002',
      isAvailable: true,
      currentLocation: {
        latitude: 12.9733,
        longitude: 77.6205, // MG Road
      },
      rating: 4.8,
      totalTrips: 210,
      acceptanceRate: 0.95,
      cancellationRate: 0.04,
    },
  },
  {
    user: {
      name: 'Anand Cab Near',
      email: 'driver.cab.near@movex.test',
      phone: '9876500003',
      role: 'driver',
      isActive: true,
    },
    profile: {
      vehicleCategory: 'CAB',
      vehicleNumber: 'KA01CB3003',
      isAvailable: true,
      currentLocation: {
        latitude: 12.9750,
        longitude: 77.6350, // Indiranagar / Domlur (Close to MG Road)
      },
      rating: 4.9,
      totalTrips: 340,
      acceptanceRate: 0.96,
      cancellationRate: 0.01,
    },
  },
  {
    user: {
      name: 'Vikram Cab Far',
      email: 'driver.cab.far@movex.test',
      phone: '9876500004',
      role: 'driver',
      isActive: true,
    },
    profile: {
      vehicleCategory: 'CAB',
      vehicleNumber: 'KA01CB4004',
      isAvailable: true,
      currentLocation: {
        latitude: 12.9698,
        longitude: 77.7499, // Whitefield (~12 km away)
      },
      rating: 4.7,
      totalTrips: 150,
      acceptanceRate: 0.90,
      cancellationRate: 0.05,
    },
  },
  {
    user: {
      name: 'Rajesh Cab Busy',
      email: 'driver.cab.busy@movex.test',
      phone: '9876500005',
      role: 'driver',
      isActive: true,
    },
    profile: {
      vehicleCategory: 'CAB',
      vehicleNumber: 'KA01CB5005',
      isAvailable: false, // OFFLINE
      currentLocation: {
        latitude: 12.976,
        longitude: 77.63,
      },
      rating: 4.6,
      totalTrips: 80,
      acceptanceRate: 0.85,
      cancellationRate: 0.08,
    },
  },
  {
    user: {
      name: 'Sunil Cab NoLocation',
      email: 'driver.nolocation@movex.test',
      phone: '9876500006',
      role: 'driver',
      isActive: true,
    },
    profile: {
      vehicleCategory: 'CAB',
      vehicleNumber: 'KA01CB6006',
      isAvailable: true,
      currentLocation: {
        latitude: null, // NO COORDINATES
        longitude: null,
      },
      rating: 4.5,
      totalTrips: 45,
      acceptanceRate: 0.80,
      cancellationRate: 0.10,
    },
  },
];

export async function seedDrivers() {
  // Hard environment guard before attempting any database connection or write
  assertNotProduction();

  if (isDirectRun || mongoose.connection.readyState === 0) {
    await mongoose.connect(config.mongoUri || 'mongodb://localhost:27017/movex');
  }

  console.log('────────────────────────────────────────────────────────────');
  console.log('  MOVEX — Seeding Deterministic Phase 4 Test Drivers');
  console.log('────────────────────────────────────────────────────────────');

  const seeded = [];

  for (const item of SEEDED_DRIVERS_DATA) {
    let user = await User.findOne({ email: item.user.email }).select('+password');

    if (!user) {
      // Create new user (pre-save hook hashes password)
      user = await User.create({
        ...item.user,
        password: TEST_PASSWORD_PLAIN,
      });
      console.log(`  [+] Created User: ${item.user.name} (${item.user.email})`);
    } else {
      // Update existing user attributes
      user.name = item.user.name;
      user.phone = item.user.phone;
      user.role = 'driver';
      user.isActive = true;
      user.password = TEST_PASSWORD_PLAIN; // Trigger pre-save hashing
      await user.save();
      console.log(`  [~] Updated User: ${item.user.name} (${item.user.email})`);
    }

    // Upsert corresponding DriverProfile
    const profile = await DriverProfile.findOneAndUpdate(
      { user: user._id },
      {
        user: user._id,
        vehicleCategory: item.profile.vehicleCategory,
        vehicleNumber: item.profile.vehicleNumber,
        isAvailable: item.profile.isAvailable,
        currentLocation: {
          ...item.profile.currentLocation,
          accuracy: item.profile.currentLocation?.latitude != null ? 10 : null,
          updatedAt: item.profile.currentLocation?.latitude != null ? new Date() : null,
        },
        rating: item.profile.rating,
        totalTrips: item.profile.totalTrips,
        acceptanceRate: item.profile.acceptanceRate,
        cancellationRate: item.profile.cancellationRate,
        lastSeenAt: item.profile.isAvailable ? new Date() : null,
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );

    seeded.push({ user: user.toSafeObject(), profile: profile.toSafeObject() });
  }

  console.log(`\n  Successfully seeded/verified ${seeded.length} test drivers.`);
  console.log('  Credentials: Seeded with deterministic development-only test credentials.');
  console.log('────────────────────────────────────────────────────────────\n');

  if (isDirectRun) {
    await mongoose.disconnect();
  }

  return seeded;
}

// Auto-run when executed directly via Node CLI
if (isDirectRun) {
  seedDrivers().catch((err) => {
    console.error('Seed script error:', err.message);
    process.exit(1);
  });
}

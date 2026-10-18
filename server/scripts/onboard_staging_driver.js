/**
 * MOVEX — Staging Driver Onboarding & Safe Re-Key CLI
 *
 * Phase 8.41 Secure Staging Driver Provisioning & Credential Recovery
 *
 * PURPOSE:
 *  Provides a secure, out-of-band administrative script to onboard or re-key
 *  the dedicated staging driver account (staging.driver@movex.test) without
 *  manual, error-prone BSON password-hash editing in MongoDB Atlas.
 *
 * DEFENSE-IN-DEPTH SAFEGUARDS:
 *  1. Environment Guard: Refuses execution when NODE_ENV === 'production'.
 *  2. Database Guard: Inspects the connected MongoDB database name and strictly
 *     requires it to be exactly 'movex_staging'.
 *  3. Email Guard: Strictly restricted to 'staging.driver@movex.test'.
 *  4. Secure Input: Reads password with masking (no echo, no logging).
 *  5. Hashing Safety: Uses Mongoose User document pre-save hook for bcrypt (12 rounds).
 *     Avoids double-hashing.
 *  6. Idempotence & Referential Integrity: Never deletes accounts or history.
 *     Re-keys existing users cleanly while preserving ObjectId and linkages.
 *  7. Fail-Closed: Rejects ambiguous duplicate documents, mismatched profiles,
 *     or unexpected vehicle number collisions.
 *  8. Explicit Confirmation: Requires confirmation before applying mutations.
 *  9. Connection Hygiene: Closes mongoose connection on success and failure.
 */

import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import User from '../src/models/User.js';
import DriverProfile from '../src/models/DriverProfile.js';
import { config } from '../src/config/env.js';
import { VEHICLE_CATEGORIES } from '../src/config/fareConstants.js';

export const TARGET_STAGING_EMAIL = 'staging.driver@movex.test';
export const REQUIRED_DB_NAME = 'movex_staging';

/**
 * Asserts that the runtime environment is not production.
 *
 * @param {string} [env]
 * @throws {Error} With code ERR_PRODUCTION_ONBOARDING_BLOCKED if production.
 */
export function assertStagingEnvironment(env = process.env.NODE_ENV) {
  const normalized = (env || '').trim().toLowerCase();
  if (normalized === 'production') {
    const errorMsg =
      '[SECURITY GUARD] FATAL: onboard_staging_driver.js cannot be executed in production (NODE_ENV=production). ' +
      'Staging driver onboarding and test credential manipulation are strictly forbidden in production.';
    const err = new Error(errorMsg);
    err.code = 'ERR_PRODUCTION_ONBOARDING_BLOCKED';
    throw err;
  }
}

/**
 * Asserts that the connected database name is exactly 'movex_staging'.
 *
 * @param {string} dbName
 * @throws {Error} With code ERR_WRONG_DATABASE_BLOCKED if not movex_staging.
 */
export function assertStagingDatabase(dbName) {
  if (!dbName || typeof dbName !== 'string' || dbName.trim() !== REQUIRED_DB_NAME) {
    const errorMsg =
      `[DATABASE GUARD] FATAL: Connected database name "${dbName}" is not "${REQUIRED_DB_NAME}". ` +
      'This script will only ever execute against the staging database.';
    const err = new Error(errorMsg);
    err.code = 'ERR_WRONG_DATABASE_BLOCKED';
    throw err;
  }
}

/**
 * Asserts that the requested account email is exactly the permitted staging test driver.
 *
 * @param {string} email
 * @throws {Error} With code ERR_DISALLOWED_EMAIL_BLOCKED if email does not match.
 */
export function assertAllowedEmail(email) {
  const normalized = (email || '').trim().toLowerCase();
  if (normalized !== TARGET_STAGING_EMAIL) {
    const errorMsg =
      `[ACCOUNT GUARD] FATAL: Email "${email}" is not allowed. ` +
      `This script is strictly restricted to onboarding "${TARGET_STAGING_EMAIL}".`;
    const err = new Error(errorMsg);
    err.code = 'ERR_DISALLOWED_EMAIL_BLOCKED';
    throw err;
  }
}

/**
 * Validates password complexity against the MOVEX authentication contract.
 *
 * @param {string} password
 * @throws {Error} If password fails length or character criteria.
 */
export function validatePasswordStrength(password) {
  if (!password || typeof password !== 'string') {
    throw new Error('Password is required and must be a string.');
  }
  if (password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    throw new Error('Password must contain at least one letter and one number.');
  }
}

/**
 * Reads masked input from stdin without echoing the characters to the console.
 * Falls back cleanly for non-interactive pipelines (e.g., CI/test streams).
 *
 * @param {string} promptText
 * @returns {Promise<string>}
 */
export function readHiddenInput(promptText = 'Password: ') {
  return new Promise((resolve, reject) => {
    process.stdout.write(promptText);
    const stdin = process.stdin;

    if (!stdin.isTTY) {
      // Non-interactive fallback (e.g. piped input or test runners)
      let input = '';
      const onData = (chunk) => {
        input += chunk;
      };
      const onEnd = () => {
        stdin.removeListener('data', onData);
        stdin.removeListener('end', onEnd);
        resolve(input.replace(/[\r\n]+$/, ''));
      };
      stdin.on('data', onData);
      stdin.on('end', onEnd);
      stdin.on('error', reject);
      return;
    }

    let password = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    function onData(ch) {
      const char = ch.toString();
      if (char === '\n' || char === '\r' || char === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(password);
      } else if (char === '\u0003') {
        // Handle Ctrl+C gracefully
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n[ABORTED BY USER]\n');
        process.exit(130);
      } else if (char === '\u0008' || char === '\x7f') {
        // Backspace handling
        if (password.length > 0) {
          password = password.slice(0, -1);
          process.stdout.write('\b \b');
        }
      } else {
        password += char;
        process.stdout.write('*');
      }
    }

    stdin.on('data', onData);
  });
}

/**
 * Reads standard text line input for confirmation prompts.
 *
 * @param {string} promptText
 * @returns {Promise<string>}
 */
export function readPrompt(promptText) {
  return new Promise((resolve) => {
    process.stdout.write(promptText);
    const stdin = process.stdin;

    if (stdin.isTTY) {
      stdin.setRawMode(false);
      stdin.resume();
    }

    stdin.once('data', (data) => {
      resolve(data.toString().trim());
    });
  });
}

/**
 * Core onboarding and re-key routine.
 *
 * @param {object} params
 * @param {string} [params.password] - Plain-text password (if provided non-interactively)
 * @param {string} [params.email='staging.driver@movex.test']
 * @param {string} [params.name='Staging Cab Driver']
 * @param {string} [params.phone='9876543211']
 * @param {string} [params.vehicleCategory='CAB']
 * @param {string} [params.vehicleNumber='KA-01-MOVEX-99']
 * @param {boolean} [params.confirmAction=true]
 * @param {boolean} [params.interactive=false]
 * @param {boolean} [params.skipDbConnect=false] - Used in tests with mock or pre-established connections
 * @returns {Promise<object>} Sanitized execution summary
 */
export async function onboardStagingDriver({
  password,
  email = TARGET_STAGING_EMAIL,
  name = 'Staging Cab Driver',
  phone = '9876543211',
  vehicleCategory = 'CAB',
  vehicleNumber = 'KA-01-MOVEX-99',
  confirmAction = true,
  interactive = false,
  skipDbConnect = false,
} = {}) {
  // 1. Guard environment
  assertStagingEnvironment(process.env.NODE_ENV);

  // 2. Guard email identity
  assertAllowedEmail(email);

  // 3. Obtain and validate password
  let plainPassword = password;
  if (!plainPassword && interactive) {
    plainPassword = await readHiddenInput(`Enter new password for ${email}: `);
  }

  validatePasswordStrength(plainPassword);

  let didConnect = false;

  try {
    // 4. Connect to database and verify exact database name
    if (!skipDbConnect && mongoose.connection.readyState === 0) {
      const uri = config.mongoUri || process.env.MONGO_URI;
      if (!uri) {
        throw new Error('Database URI is not configured.');
      }
      await mongoose.connect(uri);
      didConnect = true;
    }

    const connectedDbName =
      mongoose.connection.db?.databaseName || mongoose.connection.name;
    assertStagingDatabase(connectedDbName);

    // 5. Query existing user record
    const existingUsers = await User.find({
      email: email.toLowerCase().trim(),
    }).select('+password');

    if (existingUsers.length > 1) {
      const err = new Error(
        `[SECURITY ERROR] Multiple user documents found with email "${email}". Manual inspection required.`,
      );
      err.code = 'ERR_AMBIGUOUS_RECORDS';
      throw err;
    }

    const existingUser = existingUsers[0] || null;

    // 6. Inspect existing DriverProfile linkage
    let existingProfile = null;
    if (existingUser) {
      const profiles = await DriverProfile.find({ user: existingUser._id });
      if (profiles.length > 1) {
        const err = new Error(
          `[SECURITY ERROR] Multiple DriverProfile documents found for user ID "${existingUser._id}". Manual inspection required.`,
        );
        err.code = 'ERR_AMBIGUOUS_PROFILES';
        throw err;
      }
      existingProfile = profiles[0] || null;
    }

    // Verify vehicle number collision with any other user
    const conflictingProfile = await DriverProfile.findOne({
      vehicleNumber: vehicleNumber.toUpperCase().trim(),
      ...(existingUser ? { user: { $ne: existingUser._id } } : {}),
    });

    if (conflictingProfile) {
      const err = new Error(
        `[SECURITY ERROR] Vehicle number "${vehicleNumber}" is already registered to another user (${conflictingProfile.user}).`,
      );
      err.code = 'ERR_VEHICLE_NUMBER_CONFLICT';
      throw err;
    }

    // 7. Request operator confirmation if interactive
    if (interactive && confirmAction) {
      const actionType = existingUser ? 'RE-KEY PASSWORD & VERIFY PROFILE' : 'CREATE NEW DRIVER ACCOUNT';
      const promptText =
        `\n[CONFIRMATION REQUIRED]\n` +
        `Action: ${actionType}\n` +
        `Target Account: ${email}\n` +
        `Role: driver\n` +
        `Vehicle: ${vehicleCategory} (${vehicleNumber})\n` +
        `Target Database: ${connectedDbName}\n\n` +
        `Type "yes" to proceed: `;

      const answer = await readPrompt(promptText);
      if (answer.toLowerCase() !== 'yes') {
        throw new Error('Operation aborted by operator.');
      }
    }

    let finalUser = null;
    let finalProfile = null;
    let operation = '';

    if (existingUser) {
      // Re-key existing user safely
      // Assigning plain password triggers Mongoose pre('save') bcrypt hashing (12 rounds)
      existingUser.name = name.trim();
      existingUser.phone = phone.trim();
      existingUser.role = 'driver';
      existingUser.isActive = true;
      existingUser.password = plainPassword;
      await existingUser.save();
      finalUser = existingUser;

      // Upsert/repair linked DriverProfile
      if (existingProfile) {
        existingProfile.vehicleCategory = vehicleCategory.toUpperCase();
        existingProfile.vehicleNumber = vehicleNumber.toUpperCase().trim();
        existingProfile.isAvailable = true;
        existingProfile.currentLocation = {
          latitude: 12.9784,
          longitude: 77.6408, // Bangalore Indiranagar
          accuracy: 10,
          updatedAt: new Date(),
        };
        existingProfile.lastSeenAt = new Date();
        await existingProfile.save();
        finalProfile = existingProfile;
      } else {
        finalProfile = await DriverProfile.create({
          user: existingUser._id,
          vehicleCategory: vehicleCategory.toUpperCase(),
          vehicleNumber: vehicleNumber.toUpperCase().trim(),
          isAvailable: true,
          currentLocation: {
            latitude: 12.9784,
            longitude: 77.6408,
            accuracy: 10,
            updatedAt: new Date(),
          },
          lastSeenAt: new Date(),
        });
      }

      operation = 'REKEYED_EXISTING_DRIVER';
    } else {
      // Create new driver account cleanly
      // Pre-save hook hashes password automatically
      finalUser = await User.create({
        name: name.trim(),
        email: email.toLowerCase().trim(),
        phone: phone.trim(),
        password: plainPassword,
        role: 'driver',
        isActive: true,
      });

      finalProfile = await DriverProfile.create({
        user: finalUser._id,
        vehicleCategory: vehicleCategory.toUpperCase(),
        vehicleNumber: vehicleNumber.toUpperCase().trim(),
        isAvailable: true,
        currentLocation: {
          latitude: 12.9784,
          longitude: 77.6408,
          accuracy: 10,
          updatedAt: new Date(),
        },
        lastSeenAt: new Date(),
      });

      operation = 'CREATED_NEW_DRIVER';
    }

    return {
      success: true,
      operation,
      user: {
        id: finalUser._id.toString(),
        email: finalUser.email,
        name: finalUser.name,
        phone: finalUser.phone,
        role: finalUser.role,
        isActive: finalUser.isActive,
      },
      driverProfile: {
        id: finalProfile._id.toString(),
        vehicleCategory: finalProfile.vehicleCategory,
        vehicleNumber: finalProfile.vehicleNumber,
        isAvailable: finalProfile.isAvailable,
      },
      database: connectedDbName,
    };
  } finally {
    if (didConnect && mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

/**
 * CLI Entry Point
 */
async function runCli() {
  console.log('============================================================');
  console.log('  MOVEX — Staging Driver Onboarding & Safe Re-Key CLI');
  console.log('============================================================');

  // Hard environment check prior to any interactive prompts
  assertStagingEnvironment(process.env.NODE_ENV);

  const result = await onboardStagingDriver({
    interactive: true,
    confirmAction: true,
  });

  console.log('\n✅ Staging Driver Account Successfully Provisioned:');
  console.log(`   Operation:        ${result.operation}`);
  console.log(`   User ID:          ${result.user.id}`);
  console.log(`   Email:            ${result.user.email}`);
  console.log(`   Role:             ${result.user.role}`);
  console.log(`   Vehicle Category: ${result.driverProfile.vehicleCategory}`);
  console.log(`   Vehicle Number:   ${result.driverProfile.vehicleNumber}`);
  console.log(`   Target Database:  ${result.database}`);
  console.log('============================================================\n');
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  (process.argv[1].endsWith('onboard_staging_driver.js') ||
    process.argv[1].replace(/\\/g, '/').endsWith('onboard_staging_driver.js'));

if (isDirectRun) {
  runCli().catch((err) => {
    console.error(`\n❌ [ONBOARDING ERROR] ${err.message}\n`);
    process.exit(1);
  });
}

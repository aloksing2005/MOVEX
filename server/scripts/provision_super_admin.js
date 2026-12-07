/**
 * MOVEX — Out-of-Band Super Admin Provisioning Script
 *
 * Safely provisions or updates the sole authorized Super Admin account
 * (`aloksingh10082005@gmail.com`) from server-side environment secrets:
 *  - ADMIN_EMAIL (must match `aloksingh10082005@gmail.com`)
 *  - ADMIN_PASSWORD_HASH (must be a valid bcrypt hash generated from owner-supplied rotated password)
 *
 * Security rules:
 *  - NEVER accepts or hardcodes plaintext default passwords in source files.
 *  - NEVER overwrites unrelated passenger or driver accounts.
 *  - Blocks provisioning if unauthorized admin accounts exist without cleanup.
 */

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import {
  parseAdminEmailConfig,
  parseAdminPasswordHash,
} from '../src/config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function provisionSuperAdmin() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGODB_URI is required to provision Super Admin.');
  }

  const authorizedEmail = parseAdminEmailConfig(process.env.ADMIN_EMAIL);
  const passwordHash = parseAdminPasswordHash(process.env.ADMIN_PASSWORD_HASH);

  if (!passwordHash) {
    throw new Error(
      'ADMIN_PASSWORD_HASH env secret is missing. Supply a bcrypt hash generated from the owner-rotated password before running provisioning.',
    );
  }

  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });

  try {
    // Check for any rogue/unauthorized admin users without touching passenger/driver accounts
    const rogueAdmins = await User.find({
      role: 'admin',
      email: { $ne: authorizedEmail },
    })
      .select('email role')
      .lean();

    if (rogueAdmins.length > 0) {
      throw new Error(
        `Provisioning halted: ${rogueAdmins.length} unauthorized admin account(s) exist in database. Audit and revoke unauthorized admin roles first.`,
      );
    }

    const existing = await User.findOne({ email: authorizedEmail });

    if (existing) {
      await User.updateOne(
        { _id: existing._id },
        {
          $set: {
            role: 'admin',
            isActive: true,
            password: passwordHash,
          },
        },
      );
      console.log(`Super Admin account verified and rotated securely: ${authorizedEmail}`);
    } else {
      // Insert pre-hashed secret directly via collection/model without double-hashing
      await User.collection.insertOne({
        name: 'Alok Singh (Super Admin)',
        email: authorizedEmail,
        phone: '9000000000',
        password: passwordHash,
        role: 'admin',
        isActive: true,
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      console.log(`Super Admin account provisioned securely: ${authorizedEmail}`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

provisionSuperAdmin().catch((err) => {
  console.error('Super Admin provisioning blocked:', err.message);
  process.exit(1);
});

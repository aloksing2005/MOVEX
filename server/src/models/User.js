/**
 * MOVEX — User Model
 *
 * Represents all platform users (passengers, drivers, admins).
 *
 * Design decisions:
 *  - Single User collection with a `role` discriminator pattern.
 *    Role-specific data (driverProfile, passengerProfile) will be added
 *    in separate Mongoose sub-documents or linked schemas in later phases,
 *    keeping this model clean.
 *  - Passwords are NEVER stored in plain text.
 *    bcryptjs hashes passwords in a pre-save hook.
 *  - The `password` field is excluded from query results by default
 *    via `select: false`. Callers must explicitly opt-in with .select('+password').
 *  - Email is normalised to lowercase before saving.
 *  - Public registration can only set role to 'passenger'.
 *    Admin creation is handled separately (seed scripts / admin panel).
 */

import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 12;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [80, 'Name must be at most 80 characters'],
    },

    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        'Please provide a valid email address',
      ],
    },

    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      match: [
        /^[6-9]\d{9}$/,
        'Please provide a valid 10-digit Indian mobile number',
      ],
    },

    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters'],
      select: false, // Never returned in queries unless explicitly requested
    },

    role: {
      type: String,
      enum: {
        values: ['passenger', 'driver', 'admin'],
        message: 'Role must be passenger, driver, or admin',
      },
      default: 'passenger',
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    passwordResetTokenHash: {
      type: String,
      select: false,
      default: null,
    },

    passwordResetExpiresAt: {
      type: Date,
      select: false,
      default: null,
    },

    // ── Placeholders for future phase expansions ──────────────
    // In Phase 4 (Driver), a driverProfile sub-document will be added.
    // In Phase 3 (Passenger), a passengerProfile sub-document will be added.
    // Keeping them separate avoids polluting this base schema.
  },
  {
    timestamps: true, // Adds createdAt and updatedAt automatically
  },
);

// ── Indexes ───────────────────────────────────────────────────
// email unique index is created by `unique: true` above.
// Adding a phone index for future lookups.
userSchema.index({ phone: 1 });

// ── Pre-save Hook: Enforce single Super Admin & hash password ─
userSchema.pre('save', async function () {
  if (
    this.role === 'admin' &&
    String(this.email || '').toLowerCase().trim() !== 'aloksingh10082005@gmail.com'
  ) {
    throw new Error('Only the authorized Super Admin email may hold the admin role.');
  }

  // Only hash if the password field was actually modified (or is new)
  if (!this.isModified('password')) return;
  // Mongoose 7+ async middleware: throw errors, do not call next()
  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
});

// ── Instance Method: Compare a candidate password with the hash ─
/**
 * @param {string} candidatePassword - Plain-text password from login request
 * @returns {Promise<boolean>}
 */
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

// ── Instance Method: Return a safe public representation ──────
/**
 * Returns user fields that are safe to send in API responses.
 * Excludes password, __v, and other internal fields.
 */
userSchema.methods.toSafeObject = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    phone: this.phone,
    role: this.role,
    isActive: this.isActive,
    createdAt: this.createdAt,
  };
};

const User = mongoose.model('User', userSchema);

export default User;

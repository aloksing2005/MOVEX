/**
 * MOVEX — Auth Service
 *
 * Business logic for authentication.
 * Controllers call these functions; this layer handles DB interactions and JWT.
 *
 * Security rules enforced here:
 *  - Public registration cannot set role to 'admin' or 'driver' directly.
 *    Default role is 'passenger'. Drivers go through a separate onboarding flow (Phase 4).
 *  - Invalid credentials return a generic message — never reveal which field is wrong.
 *  - JWT payload contains only id and role (never sensitive personal data).
 *  - Passwords are never returned or logged.
 */

import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { config } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * Generates a signed JWT for a user.
 * Payload: { id, role }
 *
 * @param {object} user - Mongoose User document
 * @returns {string} Signed JWT
 */
function signToken(user) {
  return jwt.sign(
    { id: user._id, role: user.role },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn },
  );
}

/**
 * Validates registration input fields.
 * Throws AppError if validation fails.
 *
 * @param {{ name, email, phone, password, confirmPassword }} fields
 */
function validateRegistrationInput({ name, email, phone, password, confirmPassword }) {
  if (!name || !email || !phone || !password) {
    throw new AppError('Name, email, phone, and password are required.', 400);
  }

  if (typeof name !== 'string' || name.trim().length < 2) {
    throw new AppError('Name must be at least 2 characters.', 400);
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    throw new AppError('Please provide a valid email address.', 400);
  }

  const phoneRegex = /^[6-9]\d{9}$/;
  if (!phoneRegex.test(phone)) {
    throw new AppError(
      'Please provide a valid 10-digit Indian mobile number (starting with 6-9).',
      400,
    );
  }

  if (password.length < 8) {
    throw new AppError('Password must be at least 8 characters.', 400);
  }

  // Enforce at least one letter and one digit for basic strength
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    throw new AppError('Password must contain at least one letter and one number.', 400);
  }

  if (confirmPassword !== undefined && password !== confirmPassword) {
    throw new AppError('Passwords do not match.', 400);
  }
}

/**
 * Registers a new user.
 * Role is always forced to 'passenger' for public registrations.
 *
 * @param {{ name, email, phone, password, confirmPassword }} body
 * @returns {{ user: object, token: string }}
 */
export async function registerUser({ name, email, phone, password, confirmPassword }) {
  validateRegistrationInput({ name, email, phone, password, confirmPassword });

  // Check for duplicate email (case-insensitive — model lowercases automatically)
  const existing = await User.findOne({ email: email.toLowerCase().trim() });
  if (existing) {
    throw new AppError('An account with this email address already exists.', 409);
  }

  // Force role to 'passenger' — admin accounts cannot be created via public API
  const user = await User.create({
    name: name.trim(),
    email: email.toLowerCase().trim(),
    phone: phone.trim(),
    password, // The pre-save hook hashes this
    role: 'passenger',
  });

  const token = signToken(user);

  return { user: user.toSafeObject(), token };
}

/**
 * Authenticates an existing user.
 *
 * @param {{ email, password }} credentials
 * @returns {{ user: object, token: string }}
 */
export async function loginUser({ email, password }) {
  if (!email || !password) {
    throw new AppError('Email and password are required.', 400);
  }

  // Explicitly select the password field (excluded by default)
  const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');

  // Use a generic error message — do not reveal whether email or password is wrong
  const authError = new AppError('Invalid email or password.', 401);

  if (!user) throw authError;

  const isMatch = await user.comparePassword(password);
  if (!isMatch) throw authError;

  if (!user.isActive) {
    throw new AppError('Your account has been deactivated. Please contact support.', 403);
  }

  const token = signToken(user);

  return { user: user.toSafeObject(), token };
}

/**
 * Retrieves the authenticated user's safe profile.
 *
 * @param {string} userId - From the verified JWT payload
 * @returns {object} Safe user object
 */
export async function getAuthenticatedUser(userId) {
  const user = await User.findById(userId);
  if (!user || !user.isActive) {
    throw new AppError('User not found or deactivated.', 404);
  }
  return user.toSafeObject();
}

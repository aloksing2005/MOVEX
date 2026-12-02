/**
 * MOVEX — Authentication Rate Limiting Middleware
 *
 * Protects public authentication endpoints from:
 *  - Credential-stuffing & brute-force dictionary attacks (POST /api/auth/login)
 *  - Automated mass-account creation & registration abuse (POST /api/auth/register)
 *
 * Emits standard draft-7 RateLimit headers on all responses:
 *  - RateLimit-Limit
 *  - RateLimit-Remaining
 *  - RateLimit-Reset
 *  - RateLimit-Policy
 *
 * On limit exhaustion:
 *  - Returns HTTP 429 Too Many Requests
 *  - Returns consistent MOVEX JSON error payload { success: false, message: ... }
 *
 * Architecture & Deployment Notes:
 *  - Uses express-rate-limit in-memory memory store per Node.js process.
 *  - In-memory counters are local to each process and reset on process restarts.
 *  - Multi-instance clusters on Render or containers require a shared store (e.g. Redis)
 *    to enforce cluster-wide limits across replicas.
 */

import { rateLimit } from 'express-rate-limit';
import { config } from '../config/env.js';

/**
 * Custom 429 response formatter to maintain standard MOVEX API contract.
 *
 * @param {string} customMessage
 * @returns {import('express-rate-limit').RateLimitHandler}
 */
function createRateLimitHandler(customMessage) {
  return (req, res, _next, options) => {
    res.status(options.statusCode).json({
      success: false,
      message: customMessage || options.message,
    });
  };
}

/**
 * Rate limiter for POST /api/auth/login
 * Default: 15 requests per 15-minute window in production (100 in dev/test).
 */
export const loginRateLimiter = rateLimit({
  windowMs: config.rateLimit.loginWindowMs,
  limit: config.rateLimit.loginMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many login attempts from this IP address. Please try again after 15 minutes.',
  handler: createRateLimitHandler(
    'Too many login attempts from this IP address. Please try again after 15 minutes.',
  ),
});

/**
 * Rate limiter for POST /api/auth/register
 * Default: 10 accounts per 1-hour window in production (100 in dev/test).
 */
export const registerRateLimiter = rateLimit({
  windowMs: config.rateLimit.registerWindowMs,
  limit: config.rateLimit.registerMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many accounts created from this IP address. Please try again after 1 hour.',
  handler: createRateLimitHandler(
    'Too many accounts created from this IP address. Please try again after 1 hour.',
  ),
});

/**
 * Rate limiter for POST /api/rides
 * Phase 7F.5 (Fix 2): Abuse protection for authenticated ride creation requests.
 * Default: 15 ride creations per 10-minute window in production (100 in dev/test).
 *
 * Placed after `protect` middleware so unauthenticated requests fail with 401
 * without consuming quota or polluting memory stores.
 */
export const rideCreationRateLimiter = rateLimit({
  windowMs: config.rateLimit.rideCreationWindowMs,
  limit: config.rateLimit.rideCreationMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many ride requests created from this IP address. Please try again after 10 minutes.',
  handler: createRateLimitHandler(
    'Too many ride requests created from this IP address. Please try again after 10 minutes.',
  ),
});

/**
 * Rate limiter for PATCH /api/driver/location
 * Phase 7F.5 (Fix 2): Abuse protection for driver live GPS coordinate updates.
 * Default: 60 location updates per 1-minute window in production (120 in dev/test).
 *
 * Aligned with the Socket.IO 1,000ms minimum interval throttle (LOCATION_UPDATE_MIN_INTERVAL_MS).
 * Permits legitimate active-trip tracking at 1 update/second sustained without interruption,
 * while preventing database write saturation from rapid flooding.
 */
export const driverLocationRateLimiter = rateLimit({
  windowMs: config.rateLimit.driverLocationWindowMs,
  limit: config.rateLimit.driverLocationMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many location updates from this IP address. Please try again after 1 minute.',
  handler: createRateLimitHandler(
    'Too many location updates from this IP address. Please try again after 1 minute.',
  ),
});

/**
 * Rate limiter for POST /api/rides/estimate
 * Protects public fare calculation engine from automated scraping and DoS.
 * Default: 30 requests per 1-minute window in production (120 in dev/test).
 */
export const fareEstimateRateLimiter = rateLimit({
  windowMs: config.rateLimit.fareEstimateWindowMs,
  limit: config.rateLimit.fareEstimateMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many fare estimate requests from this IP address. Please try again after 1 minute.',
  handler: createRateLimitHandler(
    'Too many fare estimate requests from this IP address. Please try again after 1 minute.',
  ),
});

/**
 * Rate limiter for /api/admin/* control plane endpoints
 * Protects administrative APIs against brute-force or high-frequency polling.
 * Default: 60 requests per 15-minute window in production (200 in dev/test).
 */
export const adminRateLimiter = rateLimit({
  windowMs: config.rateLimit.adminWindowMs,
  limit: config.rateLimit.adminMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many admin requests from this IP address. Please try again after 15 minutes.',
  handler: createRateLimitHandler(
    'Too many admin requests from this IP address. Please try again after 15 minutes.',
  ),
});


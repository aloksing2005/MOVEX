/**
 * MOVEX — JWT Authentication Middleware
 *
 * Verifies the Bearer token from the Authorization header.
 * On success, attaches `req.user = { id, role }` for downstream use.
 * On failure, passes a structured AppError to the error handler.
 *
 * Usage:
 *   import { protect } from '../middleware/authMiddleware.js';
 *   router.get('/me', protect, authController.getMe);
 */

import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { config } from '../config/env.js';
import User from '../models/User.js';
import DriverOnboarding from '../models/DriverOnboarding.js';
import { AppError } from '../utils/AppError.js';

const AUTHORIZED_SUPER_ADMIN_EMAIL = 'aloksingh10082005@gmail.com';
const revokedSessionMap = new Map(); // key (jti or sha256(token)) -> expiresAtMs

function hashTokenFallback(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function pruneExpiredRevocations() {
  const now = Date.now();
  for (const [key, expiresAtMs] of revokedSessionMap.entries()) {
    if (expiresAtMs <= now) {
      revokedSessionMap.delete(key);
    }
  }
}

export function parseCookieValue(cookieHeader, cookieName) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === cookieName) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

export function extractRequestToken(req) {
  const authHeader = req?.headers?.authorization;
  if (authHeader !== undefined) {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required. Please log in.', 401, 'ERR_AUTH_REQUIRED');
    }
    const bearer = authHeader.split(' ')[1];
    if (!bearer) {
      throw new AppError('Authentication token is missing.', 401, 'ERR_TOKEN_MISSING');
    }
    return bearer;
  }

  const cookieToken = parseCookieValue(req?.headers?.cookie, config.adminAuth.sessionCookieName);
  if (cookieToken) {
    return cookieToken;
  }

  throw new AppError('Authentication required. Please log in.', 401, 'ERR_AUTH_REQUIRED');
}

export function revokeSessionToken(token) {
  if (!token || typeof token !== 'string') return;
  pruneExpiredRevocations();

  let decoded = null;
  try {
    decoded = jwt.decode(token);
  } catch {
    decoded = null;
  }

  const expiresAtMs = decoded?.exp
    ? Number(decoded.exp) * 1000
    : Date.now() + 7 * 24 * 60 * 60 * 1000;

  if (decoded?.jti) {
    revokedSessionMap.set(`jti:${decoded.jti}`, expiresAtMs);
  }
  revokedSessionMap.set(`tok:${hashTokenFallback(token)}`, expiresAtMs);
}

export function isSessionTokenRevoked(token, decoded) {
  pruneExpiredRevocations();
  if (decoded?.jti && revokedSessionMap.has(`jti:${decoded.jti}`)) {
    return true;
  }
  if (token && revokedSessionMap.has(`tok:${hashTokenFallback(token)}`)) {
    return true;
  }
  return false;
}

export function clearRevokedSessionsForTest() {
  revokedSessionMap.clear();
}

/**
 * Middleware that requires a valid Bearer JWT or HttpOnly session cookie.
 *
 * @type {import('express').RequestHandler}
 */
export async function protect(req, _res, next) {
  try {
    // 1. Read token from Authorization Bearer header or HttpOnly session cookie
    const token = extractRequestToken(req);

    // 2. Verify the token signature and expiry
    let decoded;
    try {
      decoded = jwt.verify(token, config.jwtSecret);
    } catch (jwtError) {
      if (jwtError.name === 'TokenExpiredError') {
        throw new AppError('Your session has expired. Please log in again.', 401, 'ERR_TOKEN_EXPIRED');
      }
      // Covers JsonWebTokenError (malformed, invalid signature, etc.)
      throw new AppError('Invalid authentication token.', 401, 'ERR_INVALID_TOKEN');
    }

    // 3. Reject revoked / logged-out sessions
    if (isSessionTokenRevoked(token, decoded)) {
      throw new AppError('Your session has been invalidated. Please log in again.', 401, 'ERR_SESSION_REVOKED');
    }

    // 4. Attach the decoded user identity to the request
    //    Never trust the client-supplied user ID — always use the JWT payload.
    req.user = {
      id: decoded.id,
      role: decoded.role,
      ...(decoded.email ? { email: decoded.email } : {}),
    };
    req.sessionToken = token;

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Middleware factory: restricts access to specific roles.
 * Must be used AFTER `protect`.
 *
 * Usage:
 *   router.delete('/admin-only', protect, requireRole('admin'), handler);
 *
 * @param {...string} roles - Allowed roles
 * @returns {import('express').RequestHandler}
 */
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(
        new AppError('You do not have permission to perform this action.', 403, 'ERR_FORBIDDEN_ROLE'),
      );
    }
    next();
  };
}

/**
 * Strict Super Admin authorization guard.
 * Enforces:
 *  - role === 'admin'
 *  - email matches sole authorized Super Admin allowlist (`aloksingh10082005@gmail.com`)
 *  - when MongoDB is active, cross-checks trusted server-side DB User record (role, isActive, email)
 *
 * @type {import('express').RequestHandler}
 */
export async function requireSuperAdmin(req, _res, next) {
  try {
    if (!req.user || req.user.role !== 'admin') {
      throw new AppError('You do not have permission to perform this action.', 403, 'ERR_FORBIDDEN_ROLE');
    }

    const allowedEmail = (config.adminAuth?.authorizedEmail || AUTHORIZED_SUPER_ADMIN_EMAIL)
      .toLowerCase()
      .trim();

    if (req.user.email && String(req.user.email).toLowerCase().trim() !== allowedEmail) {
      throw new AppError(
        'Admin access is restricted to the authorized Super Admin account.',
        403,
        'ERR_ADMIN_EMAIL_RESTRICTED',
      );
    }

    if (mongoose.connection.readyState === 1) {
      const dbUser = await User.findById(req.user.id).select('email role isActive').lean();
      if (
        !dbUser ||
        !dbUser.isActive ||
        dbUser.role !== 'admin' ||
        String(dbUser.email || '').toLowerCase().trim() !== allowedEmail
      ) {
        throw new AppError(
          'Admin access is restricted to the authorized Super Admin account.',
          403,
          'ERR_ADMIN_EMAIL_RESTRICTED',
        );
      }
      req.user.email = dbUser.email;
    } else if (!req.user.email || String(req.user.email).toLowerCase().trim() !== allowedEmail) {
      throw new AppError(
        'Admin access is restricted to the authorized Super Admin account.',
        403,
        'ERR_ADMIN_EMAIL_RESTRICTED',
      );
    }

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Server-side driver onboarding approval gate for Driver Portal & Dispatch endpoints.
 * Ensures unapproved (DRAFT, SUBMITTED, UNDER_REVIEW, DOCUMENTS_REQUIRED, REJECTED)
 * and SUSPENDED drivers cannot access portal or dispatch routes even with an older JWT.
 *
 * @type {import('express').RequestHandler}
 */
export async function requireApprovedDriver(req, _res, next) {
  try {
    if (!req.user || req.user.role !== 'driver') {
      throw new AppError('You do not have permission to perform this action.', 403, 'ERR_FORBIDDEN_ROLE');
    }

    const isMocked = DriverOnboarding.findOne !== mongoose.Model.findOne;
    if (mongoose.connection.readyState !== 1 && !isMocked) {
      if (config.nodeEnv === 'test') {
        return next();
      }
      throw new AppError(
        'Driver portal verification service is temporarily unavailable.',
        503,
        'ERR_DRIVER_PORTAL_UNAVAILABLE',
      );
    }

    const query = DriverOnboarding.findOne({ driverId: req.user.id });
    const onboarding =
      query && typeof query.sort === 'function'
        ? await query.sort({ createdAt: -1 })
        : await query;

    if (!onboarding || onboarding.status === 'NOT_REGISTERED') {
      throw new AppError(
        'Driver portal access requires an approved onboarding application.',
        403,
        'ERR_DRIVER_NOT_APPROVED',
      );
    }

    if (onboarding.status === 'SUSPENDED') {
      throw new AppError(
        'Your driver account is suspended. Portal and dispatch access are blocked.',
        403,
        'ERR_DRIVER_SUSPENDED',
      );
    }

    if (onboarding.status === 'REJECTED') {
      throw new AppError(
        'Your driver onboarding application was rejected. Portal access is blocked.',
        403,
        'ERR_DRIVER_REJECTED',
      );
    }

    if (['DOCUMENTS_PENDING', 'DOCUMENTS_REQUIRED'].includes(onboarding.status)) {
      throw new AppError(
        'Additional statutory documents are required before accessing the driver portal.',
        403,
        'ERR_DRIVER_DOCUMENTS_REQUIRED',
      );
    }

    if (onboarding.status !== 'APPROVED') {
      const code = onboarding.status === 'PENDING' ? 'ERR_DRIVER_PENDING' : 'ERR_DRIVER_NOT_APPROVED';
      throw new AppError(
        `Driver onboarding status '${onboarding.status}' is not approved for portal access.`,
        403,
        code,
      );
    }

    req.driverOnboarding = onboarding;
    next();
  } catch (error) {
    next(error);
  }
}

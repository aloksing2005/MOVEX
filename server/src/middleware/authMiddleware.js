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

import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * Middleware that requires a valid Bearer JWT in the Authorization header.
 *
 * @type {import('express').RequestHandler}
 */
export async function protect(req, _res, next) {
  try {
    // 1. Read the Authorization header
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required. Please log in.', 401, 'ERR_AUTH_REQUIRED');
    }

    // 2. Extract the token
    const token = authHeader.split(' ')[1];

    if (!token) {
      throw new AppError('Authentication token is missing.', 401, 'ERR_TOKEN_MISSING');
    }

    // 3. Verify the token signature and expiry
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

    // 4. Attach the decoded user identity to the request
    //    Never trust the client-supplied user ID — always use the JWT payload.
    req.user = {
      id: decoded.id,
      role: decoded.role,
    };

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

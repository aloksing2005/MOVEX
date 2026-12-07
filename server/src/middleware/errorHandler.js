/**
 * MOVEX — Global Error Handler Middleware
 *
 * Catches errors passed via next(err) and returns a structured JSON response.
 * Handles:
 *  - AppError (operational/expected errors from our code)
 *  - Mongoose ValidationError (schema validation failures)
 *  - Mongoose CastError (invalid ObjectId etc.)
 *  - Mongoose duplicate key error (code 11000)
 *  - JWT errors (handled in authMiddleware, but caught here as fallback)
 *  - Generic unhandled errors (500)
 *
 * Must be registered AFTER all routes.
 */

import { config } from '../config/env.js';

/**
 * @param {Error} err
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} _next
 */
export function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Internal Server Error';

  // ── Mongoose: Schema validation errors ───────────────────────
  if (err.name === 'ValidationError') {
    statusCode = 400;
    // Collect all field-level messages into one readable string
    const messages = Object.values(err.errors).map((e) => e.message);
    message = messages.join('. ');
  }

  // ── Mongoose: Invalid ObjectId (CastError) ───────────────────
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid value for field: ${err.path}`;
  }

  // ── Mongoose: Duplicate key (unique constraint) ───────────────
  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    message = `An account with this ${field} already exists.`;
  }

  // ── Body-parser: Malformed JSON syntax error ─────────────────
  if (err instanceof SyntaxError && (err.status === 400 || statusCode === 400) && 'body' in err) {
    statusCode = 400;
    message = 'Invalid JSON payload format.';
    err.code = 'ERR_MALFORMED_JSON';
  }

  // ── Body-parser: Payload too large (entity.too.large) ────────
  if (err.type === 'entity.too.large' || statusCode === 413) {
    statusCode = 413;
    message = 'Request payload exceeds the maximum permitted size limit (100kb).';
    err.code = 'ERR_PAYLOAD_TOO_LARGE';
  }

  // Avoid leaking stack traces in production
  const payload = {
    success: false,
    message,
    ...(err.code && typeof err.code === 'string' && { code: err.code, error: err.code }),
    ...(err.field && typeof err.field === 'string' && { field: err.field }),
    ...(config.nodeEnv === 'development' && { stack: err.stack }),
  };

  res.status(statusCode).json(payload);
}

/**
 * MOVEX — AppError
 *
 * A custom Error class that carries an HTTP status code.
 * Using this lets the global errorHandler distinguish between
 * operational errors (expected, safe to expose) and programming errors.
 *
 * Usage:
 *   throw new AppError('User not found', 404);
 *   throw new AppError('Invalid credentials', 401);
 */

export class AppError extends Error {
  /**
   * @param {string} message  - Human-readable error message
   * @param {number} statusCode - HTTP status code (e.g. 400, 401, 404)
   * @param {string} [code] - Optional application error code (e.g. 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED')
   */
  constructor(message, statusCode, code = null, field = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.field = field;
    this.isOperational = true; // Marks this as a known/expected error
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * MOVEX — 404 Not Found Handler
 *
 * Catches any request that doesn't match a registered route.
 * Must be registered AFTER all routes, BEFORE the error handler.
 */

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
export function notFound(req, res, next) {
  const err = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  err.statusCode = 404;
  next(err);
}

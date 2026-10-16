/**
 * MOVEX — HTTP Security Headers Middleware (Helmet)
 *
 * Phase 7F.6 (Fix 3): Pre-launch defense-in-depth security headers.
 *
 * Applies baseline HTTP security headers to protect the MOVEX API:
 *  - X-Content-Type-Options: nosniff (prevents MIME-type sniffing)
 *  - X-Frame-Options: DENY (clickjacking / UI redressing defense)
 *  - Referrer-Policy: strict-origin-when-cross-origin (privacy & referrer control)
 *  - Cross-Origin-Resource-Policy: cross-origin (permits Vercel SPA cross-origin fetch)
 *  - X-Permitted-Cross-Domain-Policies: none (restricts Flash/PDF cross-domain policies)
 *  - X-DNS-Prefetch-Control: off (disables browser DNS prefetching)
 *  - X-Download-Options: noopen (prevents IE automatic download execution)
 *  - X-XSS-Protection: 0 (disables legacy, vulnerable browser XSS audits)
 *  - Strict-Transport-Security: max-age=15552000 (enforced ONLY in production over HTTPS)
 *  - Content-Security-Policy: disabled for pure JSON API backend
 *
 * Architecture & Design Rationale:
 *  1. Pure JSON API: CSP is disabled because the API serves JSON payloads, not HTML.
 *     The React SPA frontend is hosted separately on Vercel, which manages its own
 *     HTML document security headers.
 *  2. Cross-Origin Architecture: CORP is set to 'cross-origin' so the Vercel-hosted
 *     frontend can consume backend resources without CORP blocking.
 *  3. Local Development Safety: HSTS is strictly disabled in development and test
 *     environments so browsers do not force HTTPS on http://localhost:5000.
 */

import helmet from 'helmet';
import { config } from '../config/env.js';

/**
 * Creates a configured Helmet middleware instance.
 *
 * @param {object} [options]
 * @param {boolean} [options.isProduction] Override environment check for testing
 * @returns {import('express').RequestHandler}
 */
export function createSecurityHeadersMiddleware(options = {}) {
  const isProduction =
    options.isProduction !== undefined
      ? Boolean(options.isProduction)
      : config.nodeEnv === 'production';

  return helmet({
    // Disable CSP on the JSON API backend. The React SPA is hosted separately on Vercel,
    // which manages its own HTML document security headers.
    contentSecurityPolicy: false,

    // Permit cross-origin resource consumption by the frontend (Vercel SPA).
    // Defaults to 'same-origin', which would block cross-origin clients.
    crossOriginResourcePolicy: { policy: 'cross-origin' },

    // Disable Cross-Origin Embedder Policy so external resources are not restricted
    crossOriginEmbedderPolicy: false,

    // Prevent any iframe framing of API endpoints (clickjacking defense)
    frameguard: { action: 'deny' },

    // Referrer policy: Standard strict origin when cross-origin
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },

    // HSTS (HTTP Strict Transport Security):
    // Enabled strictly in production over HTTPS.
    // In dev/test, disabled so local HTTP on localhost:5000 is never forced to HTTPS.
    strictTransportSecurity: isProduction
      ? {
          maxAge: 15552000, // 180 days in seconds
          includeSubDomains: true,
          preload: false,
        }
      : false,
  });
}

export const securityHeadersMiddleware = createSecurityHeadersMiddleware();

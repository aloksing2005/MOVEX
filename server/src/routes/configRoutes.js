/**
 * MOVEX — Public Runtime Configuration Routes
 *
 * Exposes strictly non-secret runtime feature flags and environment descriptors
 * to the frontend so UI banners, driver workflow copy, and service gates stay
 * strictly synchronized with backend environment variables without hardcoding.
 *
 * Security:
 *  - Never exposes JWT_SECRET, MONGODB_URI, ADMIN_PASSWORD_HASH, API keys, or PII.
 *  - Uses getPublicRuntimeConfig() which builds an explicit allowlisted object.
 */

import { Router } from 'express';
import { getPublicRuntimeConfig } from '../config/env.js';

const router = Router();

router.get('/public', (_req, res) => {
  const publicConfig = getPublicRuntimeConfig();
  res.status(200).json({
    success: true,
    data: publicConfig,
  });
});

export default router;

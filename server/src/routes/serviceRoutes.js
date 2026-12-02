/**
 * MOVEX — Public Unified 14-Service Catalogue Routes
 *
 * Mounted at /api/services in routes/index.js.
 *
 * Read-only, non-transactional endpoints:
 *   GET /api/services             — Full 14-service catalog grouped by category with controlled availability
 *   GET /api/services/:serviceId  — Detailed non-transactional overview for a single service (by ID or slug)
 */

import { Router } from 'express';
import {
  getUnifiedServiceCatalog,
  getUnifiedServiceDetail,
} from '../config/serviceAvailability.js';
import { AppError } from '../utils/AppError.js';

const router = Router();

router.get('/', (req, res, next) => {
  try {
    const catalog = getUnifiedServiceCatalog();
    res.status(200).json({
      success: true,
      message: 'MOVEX unified 14-service catalogue retrieved successfully',
      count: catalog.count,
      demoMode: catalog.demoMode,
      commercialLaunchAuthorized: catalog.commercialLaunchAuthorized,
      data: catalog,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:serviceId', (req, res, next) => {
  try {
    const { serviceId } = req.params;
    const detail = getUnifiedServiceDetail(serviceId);
    if (!detail) {
      throw new AppError(
        `Unknown service identifier '${serviceId}'.`,
        404,
        'ERR_SERVICE_NOT_FOUND',
      );
    }
    res.status(200).json({
      success: true,
      message: 'Service details retrieved successfully',
      data: detail,
    });
  } catch (error) {
    next(error);
  }
});

export default router;

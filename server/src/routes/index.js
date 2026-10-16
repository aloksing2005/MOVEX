/**
 * MOVEX — Central API Route Registry
 *
 * All route modules are imported and mounted here.
 * This keeps server.js clean and makes route management scalable.
 */

import { Router } from 'express';
import healthRouter from './healthRoutes.js';
import authRouter from './authRoutes.js';
import rideRouter from './rideRoutes.js';
import driverRouter from './driverRoutes.js';

const apiRouter = Router();

// ── Registered Routes ─────────────────────────────────────────
apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/rides', rideRouter);
apiRouter.use('/driver', driverRouter);

// ── Future Routes (uncomment as each module is built) ─────────
// apiRouter.use('/users',     usersRouter);
// apiRouter.use('/drivers',   driversRouter);
// apiRouter.use('/rentals',   rentalsRouter);
// apiRouter.use('/logistics', logisticsRouter);
// apiRouter.use('/admin',     adminRouter);
// apiRouter.use('/analytics', analyticsRouter);

export default apiRouter;

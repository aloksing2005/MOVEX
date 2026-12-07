/**
 * MOVEX — Central API Route Registry
 *
 * All route modules are imported and mounted here.
 * This keeps server.js clean and makes route management scalable.
 */

import { Router } from 'express';
import healthRouter from './healthRoutes.js';
import configRouter from './configRoutes.js';
import authRouter from './authRoutes.js';
import rideRouter from './rideRoutes.js';
import driverRouter from './driverRoutes.js';
import adminRouter from './adminRoutes.js';
import parcelRouter from './parcelRoutes.js';
import freightRouter from './freightRoutes.js';
import serviceRouter from './serviceRoutes.js';

const apiRouter = Router();

// ── Registered Routes ─────────────────────────────────────────
apiRouter.use('/health', healthRouter);
apiRouter.use('/config', configRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/services', serviceRouter);
apiRouter.use('/rides', rideRouter);
apiRouter.use('/driver', driverRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/parcels', parcelRouter);
apiRouter.use('/logistics', parcelRouter);
apiRouter.use('/freight', freightRouter);
apiRouter.use('/cargo', freightRouter);

// ── Future Routes (uncomment as each module is built) ─────────
// apiRouter.use('/users',     usersRouter);
// apiRouter.use('/drivers',   driversRouter);
// apiRouter.use('/rentals',   rentalsRouter);
// apiRouter.use('/logistics', logisticsRouter);
// apiRouter.use('/admin',     adminRouter);
// apiRouter.use('/analytics', analyticsRouter);

export default apiRouter;

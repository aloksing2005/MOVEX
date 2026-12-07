/**
 * MOVEX — Express Application Entry Point
 *
 * Bootstraps the HTTP server with:
 *  - MongoDB connection (via Mongoose)
 *  - CORS for local Vite dev client
 *  - JSON body parsing
 *  - HTTP request logging (morgan)
 *  - Central API routes (mounted at /api)
 *  - 404 handler for unknown routes
 *  - Global error handler
 */

import http from 'http';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import { config, validateStartupConfig } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import apiRouter from './routes/index.js';
import { securityHeadersMiddleware } from './middleware/securityHeadersMiddleware.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { initSocketServer, closeSocketServer } from './socket/index.js';
import {
  startScheduledDispatchWorker,
  stopScheduledDispatchWorker,
  waitForActiveCycle,
} from './services/scheduledDispatchService.js';
import {
  startPresenceWorker,
  stopPresenceWorker,
  reconcileStartupDriverPresence,
  setPresenceReconciliationForTest,
} from './services/driverPresenceService.js';
import { registerShuttingDownGetter } from './controllers/healthController.js';

const app = express();
const httpServer = http.createServer(app);

// ── Reverse Proxy Trust ───────────────────────────────────────
if (config.trustProxy !== false) {
  app.set('trust proxy', config.trustProxy);
}

// ── Security Headers (Helmet) ─────────────────────────────────
app.use(securityHeadersMiddleware);

// ── Graceful Shutdown State & Connection Tracking ─────────────
let isShuttingDown = false;
let shutdownPromise = null;
const openSockets = new Set();

httpServer.on('connection', (socket) => {
  openSockets.add(socket);
  socket.once('close', () => {
    openSockets.delete(socket);
  });
});

// Fast-reject new requests with HTTP 503 once shutdown begins
app.use((req, res, next) => {
  if (isShuttingDown) {
    res.set('Connection', 'close');
    return res.status(503).json({
      success: false,
      message: 'Server is shutting down. Please retry your request shortly.',
    });
  }

  // Ensure sockets for requests completing during shutdown do not linger as keep-alive
  res.on('finish', () => {
    if (isShuttingDown && req.socket) {
      try {
        req.socket.end();
      } catch {}
    }
  });

  next();
});

// ── Core Middleware ───────────────────────────────────────────
app.use(cors({
  origin: config.corsOrigins,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
}));

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// ── HTTP Request Logging ──────────────────────────────────────
if (config.nodeEnv !== 'test') {
  app.use(morgan(config.nodeEnv === 'development' ? 'dev' : 'combined'));
}

// ── API Routes ────────────────────────────────────────────────
app.use('/api', apiRouter);

// ── 404 & Error Handlers (must be last) ──────────────────────
app.use(notFound);
app.use(errorHandler);

/**
 * Initiates an orderly, bounded graceful shutdown of the MOVEX server.
 *
 * Sequence:
 *  1. Idempotency check: Ignore duplicate signals while shutdown is in progress.
 *  2. Arm deadline timer (default 10s, configurable via SHUTDOWN_TIMEOUT_MS).
 *  3. Set isShuttingDown = true; halt scheduled dispatch worker polling and loops.
 *  4. Await active dispatch cycle up to bounded grace period (leases handle recovery).
 *  5. Close Socket.IO server (disconnects clients, stops engine.io).
 *  6. Close HTTP server listener and close idle keep-alive connections.
 *  7. Force-close any lingering active connections if deadline approaches.
 *  8. Close MongoDB connection via disconnectDB().
 *  9. Clear deadline timer and exit with code 0 (if options.exitProcess !== false).
 *
 * @param {string} [signal='SIGTERM']
 * @param {object} [options={}]
 * @param {number} [options.timeoutMs]
 * @param {boolean} [options.exitProcess=true]
 * @returns {Promise<{ success: boolean, signal: string, durationMs: number }>}
 */
export async function gracefulShutdown(signal = 'SIGTERM', options = {}) {
  if (shutdownPromise) {
    console.log(`[Shutdown] ${signal} received, but shutdown is already in progress. Ignoring duplicate signal.`);
    return shutdownPromise;
  }

  isShuttingDown = true;
  const startTime = Date.now();
  const timeoutMs = options.timeoutMs || config.shutdownTimeoutMs || 10000;
  const shouldExit = options.exitProcess !== undefined ? options.exitProcess : true;

  console.log(`\n[Shutdown] ${signal} received. Starting graceful shutdown (deadline: ${timeoutMs}ms)...`);

  shutdownPromise = (async () => {
    let forceTimer = null;

    // Safety timeout: forcefully abort if graceful cleanup hangs
    const timeoutPromise = new Promise((_, reject) => {
      forceTimer = setTimeout(() => {
        console.error(`[Shutdown] Force termination: Graceful shutdown timed out after ${timeoutMs}ms.`);
        reject(new Error(`Shutdown timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      if (typeof forceTimer.unref === 'function') forceTimer.unref();
    });

    const cleanupPromise = (async () => {
      // 1. Stop background workers and prevent new dispatch operations
      try {
        console.log('[Shutdown] Stopping scheduled dispatch worker and driver presence worker...');
        stopScheduledDispatchWorker({ shuttingDown: true });
        stopPresenceWorker();
        const cycleClean = await waitForActiveCycle(Math.min(3000, timeoutMs / 2));
        if (!cycleClean) {
          console.warn('[Shutdown] In-flight dispatch cycle did not finish before grace period; relying on MongoDB lease expiry recovery.');
        } else {
          console.log('[Shutdown] Scheduled dispatch worker and presence worker stopped cleanly.');
        }
      } catch (err) {
        console.error('[Shutdown] Error stopping background workers:', err.message);
      }

      // 2. Close Socket.IO server (disconnect connected sockets cleanly)
      try {
        console.log('[Shutdown] Closing Socket.IO server...');
        closeSocketServer();
        console.log('[Shutdown] Socket.IO server closed.');
      } catch (err) {
        console.error('[Shutdown] Error closing Socket.IO:', err.message);
      }

      // 3. Stop accepting new HTTP connections
      await new Promise((resolve) => {
        console.log('[Shutdown] Closing HTTP server listener...');
        httpServer.close((err) => {
          if (err && err.code !== 'ERR_SERVER_NOT_RUNNING') {
            console.error('[Shutdown] HTTP server close error:', err.message);
          } else {
            console.log('[Shutdown] HTTP listener closed; no longer accepting new connections.');
          }
          resolve();
        });

        // Close idle keep-alive connections immediately
        if (typeof httpServer.closeIdleConnections === 'function') {
          httpServer.closeIdleConnections();
        }
      });

      // 4. Force-close any remaining active sockets if grace period exceeded
      if (openSockets.size > 0) {
        console.log(`[Shutdown] Closing ${openSockets.size} lingering socket connection(s)...`);
        for (const socket of openSockets) {
          try {
            socket.destroy();
          } catch {}
        }
        openSockets.clear();
      }

      // 5. Close MongoDB connection cleanly
      try {
        console.log('[Shutdown] Closing MongoDB connection...');
        await disconnectDB();
      } catch (err) {
        console.error('[Shutdown] Error closing MongoDB connection:', err.message);
      }
    })();

    try {
      await Promise.race([cleanupPromise, timeoutPromise]);
    } catch (err) {
      console.error('[Shutdown] Cleanup encountered error or timed out:', err.message);
      for (const socket of openSockets) {
        try { socket.destroy(); } catch {}
      }
      openSockets.clear();
      try { await disconnectDB(true); } catch {}
    } finally {
      if (forceTimer) clearTimeout(forceTimer);
    }

    const durationMs = Date.now() - startTime;
    console.log(`[Shutdown] Graceful shutdown finished in ${durationMs}ms.\n`);

    if (shouldExit) {
      process.exit(0);
    }

    return { success: true, signal, durationMs };
  })();

  return shutdownPromise;
}

// ── Process Lifecycle Signal Handlers ─────────────────────────
if (config.nodeEnv !== 'test') {
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

// ── Register Shutdown Getter for Health Controller ───────────
export function getIsShuttingDown() {
  return isShuttingDown;
}
registerShuttingDownGetter(getIsShuttingDown);

// ── Database Connection + Socket.IO + Server Start ────────────
async function startServer() {
  if (config.nodeEnv !== 'test') {
    validateStartupConfig(process.env);
  }
  await connectDB();

  // Phase 7F.16: Reconcile driver presence state after boot/crash recovery before accepting traffic
  setPresenceReconciliationForTest(false, null);
  await reconcileStartupDriverPresence();

  // Initialize Socket.IO server on top of HTTP server
  initSocketServer(httpServer);

  // Start Scheduled Dispatch Worker
  if (process.env.DISABLE_SCHEDULED_WORKER !== 'true') {
    startScheduledDispatchWorker();
  }

  // Start Driver Presence Worker (Phase 7F.14)
  startPresenceWorker();

  httpServer.listen(config.port, '0.0.0.0', () => {
    console.log(`\n🚀 MOVEX API & Socket.IO server running`);
    console.log(`   Environment : ${config.nodeEnv}`);
    console.log(`   Port        : ${config.port}`);
    console.log(`   Health      : http://localhost:${config.port}/api/health\n`);
  });
}

startServer();

export { app, httpServer };

export default app;

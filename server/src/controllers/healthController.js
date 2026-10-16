/**
 * MOVEX — Health Controller
 *
 * Handles health, liveness, and database readiness endpoints:
 *  - GET /api/health       : Backward-compatible database-aware health status (200 OK / 503 Service Unavailable)
 *  - GET /api/health/live  : Liveness probe verifying process responsiveness (200 OK)
 *  - GET /api/health/ready : Readiness probe verifying database connectivity & presence reconciliation (200 OK / 503)
 *
 * Security & Reliability Guarantees:
 *  - Evaluates actual mongoose.connection.readyState in real-time
 *  - Distinguishes connected (1) from disconnected (0), connecting (2), and disconnecting (3)
 *  - Never exposes database credentials, URIs, or internal stack traces
 *  - Fast in-memory check without triggering expensive database round-trips or locks
 */

import mongoose from 'mongoose';
import { config } from '../config/env.js';
import { getPresenceReconciliationState } from '../services/driverPresenceService.js';

const DB_READY_STATE_NAMES = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
});

let isShuttingDownGetter = null;

/**
 * Registers an external getter for server shutdown state.
 *
 * @param {function(): boolean} fn
 */
export function registerShuttingDownGetter(fn) {
  isShuttingDownGetter = fn;
}

/**
 * Checks whether the server is currently shutting down.
 *
 * @returns {boolean}
 */
function isServerShuttingDown() {
  if (typeof isShuttingDownGetter === 'function') {
    try {
      return Boolean(isShuttingDownGetter());
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * GET /api/health
 * Backward-compatible endpoint providing database-aware health metrics.
 * Returns HTTP 200 when database is connected and server is ready.
 * Returns HTTP 503 when database is disconnected or server is shutting down.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export function getHealth(req, res) {
  const readyState = mongoose.connection.readyState;
  const dbStatus = DB_READY_STATE_NAMES[readyState] || 'unknown';
  const isDbConnected = readyState === 1;
  const isShuttingDown = isServerShuttingDown();
  const { reconciled: isPresenceReconciled } = getPresenceReconciliationState();

  const isHealthy = isDbConnected && !isShuttingDown && isPresenceReconciled;

  const payload = {
    success: isHealthy,
    message: isShuttingDown
      ? 'MOVEX API server is shutting down'
      : isHealthy
        ? 'MOVEX API is running'
        : `MOVEX API service unavailable: database ${dbStatus}`,
    environment: config.nodeEnv,
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    database: {
      status: dbStatus,
      readyState,
    },
    services: {
      database: isDbConnected ? 'UP' : 'DOWN',
      presence: isPresenceReconciled ? 'READY' : 'NOT_READY',
    },
  };

  const statusCode = isHealthy ? 200 : 503;
  res.status(statusCode).json(payload);
}

/**
 * GET /api/health/live
 * Kubernetes / Container Liveness probe.
 * Always returns HTTP 200 as long as the Node.js event loop is responding.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export function getLiveness(req, res) {
  res.status(200).json({
    status: 'UP',
    process: 'alive',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}

/**
 * GET /api/health/ready
 * Container / Cloud Orchestrator Readiness probe.
 * Returns HTTP 200 only when the instance can safely serve database-dependent traffic.
 * Returns HTTP 503 if MongoDB is disconnected or presence reconciliation is incomplete.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
export function getReadiness(req, res) {
  const readyState = mongoose.connection.readyState;
  const dbStatus = DB_READY_STATE_NAMES[readyState] || 'unknown';
  const isDbConnected = readyState === 1;
  const isShuttingDown = isServerShuttingDown();
  const { reconciled: isPresenceReconciled } = getPresenceReconciliationState();

  const isReady = isDbConnected && !isShuttingDown && isPresenceReconciled;

  const payload = {
    status: isReady ? 'READY' : 'NOT_READY',
    database: {
      status: dbStatus,
      readyState,
    },
    presenceReconciled: isPresenceReconciled,
    shuttingDown: isShuttingDown,
    timestamp: new Date().toISOString(),
  };

  const statusCode = isReady ? 200 : 503;
  res.status(statusCode).json(payload);
}


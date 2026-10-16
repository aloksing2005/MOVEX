/**
 * MOVEX — MongoDB Connection Module
 *
 * Establishes and manages the Mongoose connection to MongoDB.
 * Call connectDB() once during server startup.
 *
 * Design decisions:
 *  - Connection logic is isolated from server.js
 *  - Connection string is never logged
 *  - Errors are handled clearly without exposing credentials
 *  - Mongoose connection events are logged at the right verbosity
 */

import mongoose from 'mongoose';
import { config } from './env.js';

/**
 * Connects to MongoDB.
 * Exits the process on failure so the server doesn't run without a DB.
 */
export async function connectDB() {
  try {
    const conn = await mongoose.connect(config.mongoUri, {
      // No deprecated options needed — Mongoose 7+ has good defaults
    });

    console.log(`✅ MongoDB connected: ${conn.connection.host}`);
  } catch (error) {
    // Log the error type/message but never the URI (which contains credentials)
    console.error(`❌ MongoDB connection failed: ${error.message}`);
    process.exit(1);
  }
}

// ── Connection event listeners ────────────────────────────────

mongoose.connection.on('disconnected', () => {
  console.warn('⚠️  MongoDB disconnected.');
});

mongoose.connection.on('reconnected', () => {
  console.log('🔄 MongoDB reconnected.');
});

/**
 * Closes the active MongoDB connection cleanly.
 * Coordinated centrally by server.js during graceful shutdown.
 *
 * @param {boolean} [force=false]
 * @returns {Promise<void>}
 */
export async function disconnectDB(force = false) {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close(force);
    console.log('MongoDB connection closed cleanly.');
  }
}


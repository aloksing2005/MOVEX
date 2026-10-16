/**
 * MOVEX Phase 7F.8 — Production Driver Seed Script Guard Verification Suite
 *
 * Validates:
 *  1. Direct CLI Subprocess Execution under NODE_ENV=production:
 *     - Immediately terminates with non-zero exit code (code 1)
 *     - Emits explicit [SECURITY GUARD] error message
 *     - Terminates before attempting any MongoDB connection
 *  2. Case-Insensitive & Whitespace Robustness:
 *     - NODE_ENV='PRODUCTION' is blocked
 *     - NODE_ENV='  production  ' is blocked
 *  3. Inability to Bypass:
 *     - Passing --force or --allow-production under NODE_ENV=production remains blocked
 *  4. In-Process assertNotProduction() Unit Logic:
 *     - Throws ERR_PRODUCTION_SEED_BLOCKED when production
 *     - Passes cleanly for development, test, empty, or undefined NODE_ENV
 *  5. Programmatic seedDrivers() Invocation under Production:
 *     - Rejects with ERR_PRODUCTION_SEED_BLOCKED before database connection/write
 *  6. Development/Test Seeding Integrity & Credential Hygiene:
 *     - Development seeding works as expected
 *     - Plaintext passwords are NEVER printed in console output
 */

import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { assertNotProduction, seedDrivers } from './seed_phase4_drivers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SEED_SCRIPT_PATH = path.resolve(__dirname, 'seed_phase4_drivers.js');

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, message, details = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [PASS] ${message}${details ? ` -> ${details}` : ''}`);
  } else {
    failedTests++;
    console.error(`  ❌ [FAIL] ${message}${details ? ` -> ${details}` : ''}`);
  }
}

/**
 * Runs the seed script in an isolated child process with custom environment and arguments.
 */
function runSeedScript(envOverrides = {}, args = []) {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(process.execPath, [SEED_SCRIPT_PATH, ...args], {
      env: {
        ...process.env,
        ...envOverrides,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });

    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });

    child.on('close', (code) => {
      resolve({
        code,
        stdout,
        stderr,
        combined: stdout + stderr,
        durationMs: Date.now() - start,
      });
    });
  });
}

async function runSuite() {
  console.log('================================================================');
  console.log('MOVEX Phase 7F.8 — Production Driver Seed Guard Verification');
  console.log('================================================================\n');

  // ── [1] Direct CLI Subprocess Execution under NODE_ENV=production ──
  console.log('[1] Testing Direct CLI Subprocess Execution in Production...');

  const prodRun = await runSeedScript({ NODE_ENV: 'production' });

  assert(
    prodRun.code === 1,
    'Subprocess with NODE_ENV=production exits with non-zero exit code 1',
    `Exit code: ${prodRun.code}`,
  );
  assert(
    prodRun.combined.includes('[SECURITY GUARD]'),
    'Subprocess output contains [SECURITY GUARD] banner',
  );
  assert(
    prodRun.combined.includes('cannot be executed in a production environment'),
    'Subprocess output clearly explains production seeding prohibition',
  );
  assert(
    !prodRun.combined.includes('Seeding Deterministic Phase 4 Test Drivers'),
    'Subprocess did NOT begin seeding workflow',
  );
  assert(
    !prodRun.combined.includes('MongoDB connected'),
    'Subprocess did NOT establish any database connection',
  );
  assert(
    prodRun.durationMs < 2500,
    'Subprocess terminated rapidly prior to any database network I/O',
    `Duration: ${prodRun.durationMs}ms`,
  );

  // ── [2] Case-Insensitive & Whitespace Robustness ───────────────────
  console.log('\n[2] Testing Case-Insensitive & Whitespace Robustness...');

  const upperRun = await runSeedScript({ NODE_ENV: 'PRODUCTION' });
  assert(
    upperRun.code === 1 && upperRun.combined.includes('[SECURITY GUARD]'),
    'NODE_ENV="PRODUCTION" (uppercase) is safely blocked with exit code 1',
  );

  const mixedRun = await runSeedScript({ NODE_ENV: '  Production  ' });
  assert(
    mixedRun.code === 1 && mixedRun.combined.includes('[SECURITY GUARD]'),
    'NODE_ENV="  Production  " (mixed-case with surrounding whitespace) is safely blocked',
  );

  // ── [3] No Bypass Flags Permitted ────────────────────────────────
  console.log('\n[3] Testing Bypass Resistance (No Flags Permitted)...');

  const forceRun = await runSeedScript({ NODE_ENV: 'production' }, ['--force']);
  assert(
    forceRun.code === 1 && forceRun.combined.includes('[SECURITY GUARD]'),
    'Passing --force flag under NODE_ENV=production does NOT bypass guard',
  );

  const allowRun = await runSeedScript({ NODE_ENV: 'production' }, ['--allow-production']);
  assert(
    allowRun.code === 1 && allowRun.combined.includes('[SECURITY GUARD]'),
    'Passing --allow-production flag under NODE_ENV=production does NOT bypass guard',
  );

  // ── [4] In-Process assertNotProduction() Unit Tests ───────────────
  console.log('\n[4] Testing In-Process assertNotProduction() Logic...');

  const originalEnv = process.env.NODE_ENV;

  try {
    // 4A. Production should throw
    process.env.NODE_ENV = 'production';
    let threwProd = false;
    let thrownError = null;
    try {
      assertNotProduction();
    } catch (err) {
      threwProd = true;
      thrownError = err;
    }
    assert(
      threwProd === true && thrownError?.code === 'ERR_PRODUCTION_SEED_BLOCKED',
      'assertNotProduction() throws ERR_PRODUCTION_SEED_BLOCKED in production',
      `Error code: ${thrownError?.code}`,
    );

    // 4B. Development should pass
    process.env.NODE_ENV = 'development';
    let threwDev = false;
    try {
      assertNotProduction();
    } catch {
      threwDev = true;
    }
    assert(
      threwDev === false,
      'assertNotProduction() allows execution in development mode',
    );

    // 4C. Test should pass
    process.env.NODE_ENV = 'test';
    let threwTest = false;
    try {
      assertNotProduction();
    } catch {
      threwTest = true;
    }
    assert(
      threwTest === false,
      'assertNotProduction() allows execution in test mode',
    );

    // 4D. Empty string should pass (defaults to non-production)
    process.env.NODE_ENV = '';
    let threwEmpty = false;
    try {
      assertNotProduction();
    } catch {
      threwEmpty = true;
    }
    assert(
      threwEmpty === false,
      'assertNotProduction() allows execution when NODE_ENV is empty',
    );

    // 4E. Undefined should pass
    delete process.env.NODE_ENV;
    let threwUndefined = false;
    try {
      assertNotProduction();
    } catch {
      threwUndefined = true;
    }
    assert(
      threwUndefined === false,
      'assertNotProduction() allows execution when NODE_ENV is undefined',
    );
  } finally {
    process.env.NODE_ENV = originalEnv;
  }

  // ── [5] Programmatic seedDrivers() Invocation under Production ────
  console.log('\n[5] Testing Programmatic seedDrivers() Guard...');

  process.env.NODE_ENV = 'production';
  let progThrew = false;
  let progErr = null;
  try {
    await seedDrivers();
  } catch (err) {
    progThrew = true;
    progErr = err;
  } finally {
    process.env.NODE_ENV = originalEnv;
  }

  assert(
    progThrew === true && progErr?.code === 'ERR_PRODUCTION_SEED_BLOCKED',
    'Calling seedDrivers() programmatically in production rejects before DB connection',
    `Code: ${progErr?.code}`,
  );

  // ── [6] Development Seeding Integrity & Credential Hygiene ────────
  console.log('\n[6] Testing Development Seeding Integrity & Credential Hygiene...');

  const devRun = await runSeedScript({ NODE_ENV: 'development' });
  assert(
    devRun.code === 0,
    'Subprocess with NODE_ENV=development executes cleanly with exit code 0',
  );
  assert(
    devRun.combined.includes('Successfully seeded/verified 6 test drivers'),
    'Subprocess successfully seeds 6 test drivers in development',
  );
  assert(
    !devRun.combined.includes('DriverPass123'),
    'Subprocess console output strictly OMITS plaintext passwords (credential hygiene)',
  );
  assert(
    devRun.combined.includes('Credentials: Seeded with deterministic development-only test credentials'),
    'Subprocess output clearly marks seeded credentials as development-only',
  );

  console.log('\n================================================================');
  console.log(`Phase 7F.8 Test Summary: ${passedTests}/${totalTests} Passed (${failedTests} Failed)`);
  console.log('================================================================');

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }

  if (failedTests > 0) {
    process.exit(1);
  }
  process.exit(0);
}

runSuite().catch((err) => {
  console.error('Unhandled error in test runner:', err);
  process.exit(1);
});

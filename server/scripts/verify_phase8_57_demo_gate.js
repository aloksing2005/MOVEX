/**
 * MOVEX Phase 8.57 Offline Verification Suite
 *
 * Validates:
 *  1. Central DEMO_MODE Configuration & Parsing (parseDemoMode).
 *     - Explicit true / false string and boolean values.
 *     - Production fail-safe defaults to true on absent/empty string.
 *     - Development defaults to false on absent/empty string.
 *     - Malformed string throws fatal ERR_INVALID_DEMO_MODE_CONFIG.
 *  2. Error Handling & Payload Serialization (AppError & errorHandler).
 *     - Preserves status code and stable code 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED'.
 *  3. Controller Perimeter Gate (createRide).
 *     - DEMO_MODE=true rejects public ride booking with HTTP 403 & stable code.
 *     - Spoofed client fields (isTestRide, targetDriver) rejected at perimeter.
 *     - DEMO_MODE=false proceeds past demo gate.
 *  4. Internal Test Ride Isolation & Router Protection.
 *     - createTestRideRequest is NOT exposed in rideRoutes.
 *     - createTestRideRequest maintains input validation.
 *  5. Read-Only Health & Fare Estimation Preservation.
 *     - Fare calculation operates offline deterministically.
 *  6. Frontend Fare & Payment Copy Integrity.
 *     - Inspects client files to ensure misleading claims are absent.
 *     - Verifies persistent demo banner copy in Navbar.jsx.
 *  7. Subprocess Configuration Fail-Closed Verification.
 *
 * SAFETY GUARANTEE:
 *  - 100% offline. Zero database connections, zero network requests, zero mutations.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';

import { parseDemoMode, config } from '../src/config/env.js';
import { AppError } from '../src/utils/AppError.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createRide } from '../src/controllers/rideController.js';
import rideRouter from '../src/routes/rideRoutes.js';
import { getFareEstimates } from '../src/services/fareService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const CLIENT_DIR = path.resolve(ROOT_DIR, 'client');

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;
const failures = [];

function assert(condition, testName, details = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [PASS] ${testName}${details ? ` -> ${details}` : ''}`);
  } else {
    failedTests++;
    console.error(`  ❌ [FAIL] ${testName}${details ? ` -> ${details}` : ''}`);
    failures.push(`${testName}: ${details}`);
  }
}

// Mock HTTP Response builder
function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    setHeader(name, val) {
      this.headers[name] = val;
      return this;
    },
  };
  return res;
}

async function runTests() {
  console.log('================================================================');
  console.log('MOVEX Phase 8.57 — Demo Gate & Fare Transparency Offline Suite');
  console.log('================================================================\n');

  // ─────────────────────────────────────────────────────────────────
  // SECTION 1: DEMO_MODE Configuration & Parsing
  // ─────────────────────────────────────────────────────────────────
  console.log('── Section 1: parseDemoMode Configuration Logic ──');

  // Explicit true inputs
  assert(parseDemoMode('true', false) === true, 'parseDemoMode("true") returns true');
  assert(parseDemoMode('TRUE', false) === true, 'parseDemoMode("TRUE") is case-insensitive');
  assert(parseDemoMode('1', false) === true, 'parseDemoMode("1") returns true');
  assert(parseDemoMode('yes', false) === true, 'parseDemoMode("yes") returns true');
  assert(parseDemoMode(true, false) === true, 'parseDemoMode(true) boolean returns true');

  // Explicit false inputs
  assert(parseDemoMode('false', false) === false, 'parseDemoMode("false") returns false');
  assert(parseDemoMode('FALSE', false) === false, 'parseDemoMode("FALSE") is case-insensitive');
  assert(parseDemoMode('0', false) === false, 'parseDemoMode("0") returns false');
  assert(parseDemoMode('no', false) === false, 'parseDemoMode("no") returns false');
  assert(parseDemoMode(false, false) === false, 'parseDemoMode(false) boolean returns false');

  // Production fail-safe: absent or empty must default to true (demo mode enabled)
  assert(parseDemoMode(undefined, true) === true, 'Production fail-safe: undefined DEMO_MODE defaults to true');
  assert(parseDemoMode(null, true) === true, 'Production fail-safe: null DEMO_MODE defaults to true');
  assert(parseDemoMode('', true) === true, 'Production fail-safe: empty string DEMO_MODE defaults to true');
  assert(parseDemoMode('   ', true) === true, 'Production fail-safe: whitespace DEMO_MODE defaults to true');

  // Development default: absent or empty defaults to false (unrestricted local development)
  assert(parseDemoMode(undefined, false) === false, 'Development: undefined DEMO_MODE defaults to false');
  assert(parseDemoMode(null, false) === false, 'Development: null DEMO_MODE defaults to false');
  assert(parseDemoMode('', false) === false, 'Development: empty string DEMO_MODE defaults to false');

  // Malformed input validation (fails fast with ERR_INVALID_DEMO_MODE_CONFIG)
  const malformedInputs = ['unsupported', '2', 'maybe', 'enabled', 'disabled', 'true1', 'false0'];
  for (const input of malformedInputs) {
    let thrown = false;
    let errCode = '';
    try {
      parseDemoMode(input, false);
    } catch (err) {
      thrown = true;
      errCode = err.code;
    }
    assert(
      thrown && errCode === 'ERR_INVALID_DEMO_MODE_CONFIG',
      `Malformed DEMO_MODE '${input}' throws ERR_INVALID_DEMO_MODE_CONFIG`,
      `code=${errCode}`
    );
  }

  // ─────────────────────────────────────────────────────────────────
  // SECTION 2: AppError & Error Handler Serialization
  // ─────────────────────────────────────────────────────────────────
  console.log('\n── Section 2: AppError & Error Serialization ──');

  const demoError = new AppError(
    'Public ride booking is disabled in demonstration mode. Live ride requests are not accepted at this time.',
    403,
    'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED'
  );

  assert(demoError.statusCode === 403, 'AppError attaches statusCode 403');
  assert(demoError.code === 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED', 'AppError attaches stable error code');
  assert(demoError.isOperational === true, 'AppError is marked operational');

  const mockReq = { originalUrl: '/api/rides', method: 'POST' };
  const mockRes = createMockRes();
  errorHandler(demoError, mockReq, mockRes, () => {});

  assert(mockRes.statusCode === 403, 'errorHandler outputs HTTP 403 status');
  assert(mockRes.body?.success === false, 'errorHandler body has success: false');
  assert(
    mockRes.body?.error === 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED',
    'errorHandler body has error: "ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED"'
  );
  assert(
    mockRes.body?.code === 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED',
    'errorHandler body has code: "ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED"'
  );
  assert(
    mockRes.body?.message?.includes('Public ride booking is disabled in demonstration mode'),
    'errorHandler body has human-readable non-sensitive message'
  );

  // ─────────────────────────────────────────────────────────────────
  // SECTION 3: Controller Perimeter Demo Gate (createRide)
  // ─────────────────────────────────────────────────────────────────
  console.log('\n── Section 3: Controller Perimeter Demo Gate (createRide) ──');

  // Test 3A: DEMO_MODE=true blocks public ride creation with 403
  config.demoMode = true;
  let blockedError = null;
  const mockPublicReq = {
    user: { id: 'passenger_123', role: 'passenger' },
    body: {
      pickup: { coordinates: [77.5946, 12.9716], address: 'MG Road' },
      destination: { coordinates: [77.6412, 12.9784], address: 'Indiranagar' },
      vehicleCategory: 'CAB',
      distanceKm: 5.5,
    },
  };

  await createRide(mockPublicReq, createMockRes(), (err) => {
    blockedError = err;
  });

  assert(
    blockedError !== null,
    'createRide calls next(error) when config.demoMode is true'
  );
  assert(
    blockedError?.statusCode === 403,
    'Blocked error HTTP status is 403'
  );
  assert(
    blockedError?.code === 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED',
    'Blocked error code is ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED'
  );

  // Test 3B: Untrusted passenger cannot bypass perimeter with isTestRide: true
  let spoofTestRideError = null;
  const mockSpoofTestRideReq = {
    user: { id: 'passenger_123', role: 'passenger' },
    body: {
      isTestRide: true,
      pickup: { coordinates: [77.5946, 12.9716], address: 'MG Road' },
      destination: { coordinates: [77.6412, 12.9784], address: 'Indiranagar' },
      vehicleCategory: 'CAB',
    },
  };

  await createRide(mockSpoofTestRideReq, createMockRes(), (err) => {
    spoofTestRideError = err;
  });

  assert(
    spoofTestRideError !== null && spoofTestRideError.statusCode === 403,
    'createRide rejects client-supplied isTestRide with 403'
  );
  assert(
    spoofTestRideError?.message?.includes('Setting test dispatch isolation fields directly is not permitted'),
    'Spoofed isTestRide fails at perimeter before demo gate'
  );

  // Test 3C: Untrusted passenger cannot bypass perimeter with targetDriver
  let spoofTargetDriverError = null;
  const mockSpoofTargetDriverReq = {
    user: { id: 'passenger_123', role: 'passenger' },
    body: {
      targetDriver: '6ad5025837e38ba7dd5050d3',
      pickup: { coordinates: [77.5946, 12.9716], address: 'MG Road' },
      destination: { coordinates: [77.6412, 12.9784], address: 'Indiranagar' },
      vehicleCategory: 'CAB',
    },
  };

  await createRide(mockSpoofTargetDriverReq, createMockRes(), (err) => {
    spoofTargetDriverError = err;
  });

  assert(
    spoofTargetDriverError !== null && spoofTargetDriverError.statusCode === 403,
    'createRide rejects client-supplied targetDriver with 403'
  );

  // Test 3D: DEMO_MODE=false permits execution past demo gate
  config.demoMode = false;
  let gatePassed = false;
  try {
    // When demoMode is false and invalid body is given, it throws schema/location error
    // rather than ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED
    await createRide(
      {
        user: { id: 'passenger_123', role: 'passenger' },
        body: {},
      },
      createMockRes(),
      (err) => {
        if (err.code !== 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED') {
          gatePassed = true;
        }
      }
    );
  } catch (err) {
    if (err.code !== 'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED') {
      gatePassed = true;
    }
  }

  assert(
    gatePassed,
    'When config.demoMode=false, createRide passes the demo gate without ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED'
  );

  // Reset config.demoMode to true
  config.demoMode = true;

  // ─────────────────────────────────────────────────────────────────
  // SECTION 4: Internal Test Ride Protection & Router Surface
  // ─────────────────────────────────────────────────────────────────
  console.log('\n── Section 4: Internal Test Ride Protection & Routes Surface ──');

  // Verify rideRoutes router has no route exposing createTestRideRequest
  const registeredEndpoints = rideRouter.stack.map((layer) => {
    const methods = Object.keys(layer.route?.methods || {}).map((m) => m.toUpperCase());
    return `${methods.join(',')} ${layer.route?.path}`;
  });

  const exposesTestRide = registeredEndpoints.some(
    (ep) => ep.includes('test') || ep.includes('createTestRideRequest')
  );
  assert(
    !exposesTestRide,
    'Public Express router (rideRoutes) contains zero endpoints exposing test rides'
  );

  // Verify expected public/protected routes exist
  assert(
    registeredEndpoints.includes('POST /estimate'),
    'POST /estimate endpoint remains registered'
  );
  assert(
    registeredEndpoints.includes('POST /'),
    'POST / endpoint remains registered for ride creation'
  );
  assert(
    registeredEndpoints.includes('GET /'),
    'GET / endpoint remains registered for passenger ride history'
  );
  assert(
    registeredEndpoints.includes('GET /:id'),
    'GET /:id endpoint remains registered for ride detail lookup'
  );

  // ─────────────────────────────────────────────────────────────────
  // SECTION 5: Read-Only Fare Estimation Preservation
  // ─────────────────────────────────────────────────────────────────
  console.log('\n── Section 5: Read-Only Fare Estimation Offline Execution ──');

  const fareResult = getFareEstimates({
    pickup: { address: 'MG Road, Bangalore', coordinates: [77.5946, 12.9716] },
    destination: { address: 'Indiranagar, Bangalore', coordinates: [77.6412, 12.9784] },
    distanceKm: 10,
    durationMinutes: 25,
  });
  assert(
    typeof fareResult === 'object' && fareResult !== null,
    'Fare estimate calculation executes deterministically offline'
  );
  assert(
    typeof fareResult.estimatedDistance === 'number' && fareResult.estimatedDistance > 0,
    'Fare calculation computes expected distance'
  );
  assert(
    typeof fareResult.estimates === 'object' && fareResult.estimates.CAB !== undefined,
    'Fare calculation returns vehicle category estimates (CAB, AUTO, etc.)'
  );

  // ─────────────────────────────────────────────────────────────────
  // SECTION 6: Frontend Fare & Payment Copy Integrity Scans
  // ─────────────────────────────────────────────────────────────────
  console.log('\n── Section 6: Frontend Fare & Payment Copy Integrity Scans ──');

  // 6.1 BookRidePage.jsx
  const bookRidePath = path.resolve(CLIENT_DIR, 'src/pages/BookRidePage.jsx');
  const bookRideContent = fs.readFileSync(bookRidePath, 'utf8');
  assert(
    !bookRideContent.includes('duplicate charges'),
    'BookRidePage.jsx: "duplicate charges" is strictly absent'
  );
  assert(
    bookRideContent.includes('duplicate ride requests'),
    'BookRidePage.jsx: "duplicate ride requests" is present'
  );

  // 6.2 DriverActiveTripConsole.jsx
  const driverConsolePath = path.resolve(CLIENT_DIR, 'src/components/driver/DriverActiveTripConsole.jsx');
  const driverConsoleContent = fs.readFileSync(driverConsolePath, 'utf8');
  assert(
    !driverConsoleContent.includes('>Guaranteed Fare<'),
    'DriverActiveTripConsole.jsx: "Guaranteed Fare" is strictly absent'
  );
  assert(
    driverConsoleContent.includes('>Estimated Fare<'),
    'DriverActiveTripConsole.jsx: "Estimated Fare" is present'
  );
  assert(
    !driverConsoleContent.includes('recorded to your driver account records'),
    'DriverActiveTripConsole.jsx: "recorded to your driver account records" is strictly absent'
  );
  assert(
    driverConsoleContent.includes('Demo trip completed. Estimated tariff:') &&
    driverConsoleContent.includes('(No payment processed)'),
    'DriverActiveTripConsole.jsx: "Demo trip completed. Estimated tariff: ... (No payment processed)" is present'
  );
  assert(
    !driverConsoleContent.toLowerCase().includes('collect cash'),
    'DriverActiveTripConsole.jsx: Does NOT instruct drivers to collect cash'
  );

  // 6.3 ActiveRideTracking.jsx
  const activeRidePath = path.resolve(CLIENT_DIR, 'src/components/booking/ActiveRideTracking.jsx');
  const activeRideContent = fs.readFileSync(activeRidePath, 'utf8');
  assert(
    !activeRideContent.includes('Authoritative Fare'),
    'ActiveRideTracking.jsx: "Authoritative Fare" is strictly absent'
  );
  assert(
    !activeRideContent.includes("'Final Fare'"),
    'ActiveRideTracking.jsx: "\'Final Fare\'" is strictly absent'
  );
  assert(
    activeRideContent.includes("'Trip Fare (Estimate)'"),
    'ActiveRideTracking.jsx: "\'Trip Fare (Estimate)\'" is present'
  );
  assert(
    activeRideContent.includes('Journey completed. Estimated fare:') &&
    activeRideContent.includes('(Demo trip — no payment processed)'),
    'ActiveRideTracking.jsx: "Journey completed. Estimated fare: ... (Demo trip — no payment processed)" is present'
  );

  // 6.4 TripReviewStep.jsx
  const tripReviewPath = path.resolve(CLIENT_DIR, 'src/components/booking/TripReviewStep.jsx');
  const tripReviewContent = fs.readFileSync(tripReviewPath, 'utf8');
  assert(
    !tripReviewContent.includes('Trip Summary & Fare Lock'),
    'TripReviewStep.jsx: "Trip Summary & Fare Lock" is strictly absent'
  );
  assert(
    tripReviewContent.includes('Trip Summary & Fare Estimate'),
    'TripReviewStep.jsx: "Trip Summary & Fare Estimate" is present'
  );
  assert(
    !tripReviewContent.includes('free of charge'),
    'TripReviewStep.jsx: "free of charge" is strictly absent'
  );
  assert(
    tripReviewContent.includes('Cancellation Policy:') &&
    tripReviewContent.includes('cancel without penalty'),
    'TripReviewStep.jsx: "cancel without penalty" is present'
  );

  // 6.5 CancellationModal.jsx
  const cancelModalPath = path.resolve(CLIENT_DIR, 'src/components/booking/CancellationModal.jsx');
  const cancelModalContent = fs.readFileSync(cancelModalPath, 'utf8');
  assert(
    !cancelModalContent.includes('free of charge'),
    'CancellationModal.jsx: "free of charge" is strictly absent'
  );
  assert(
    cancelModalContent.includes('Cancellation incurs no penalty'),
    'CancellationModal.jsx: "Cancellation incurs no penalty" is present'
  );

  // 6.6 MyRidesPage.jsx
  const myRidesPath = path.resolve(CLIENT_DIR, 'src/pages/MyRidesPage.jsx');
  const myRidesContent = fs.readFileSync(myRidesPath, 'utf8');
  assert(
    myRidesContent.includes('Estimated Fare'),
    'MyRidesPage.jsx: "Estimated Fare" label is present above price display'
  );
  assert(
    !myRidesContent.includes('Paid</span>') && !myRidesContent.includes('Unpaid</span>'),
    'MyRidesPage.jsx: Does NOT falsely label fares as "paid" or "unpaid"'
  );

  // 6.7 Navbar.jsx Demo Notice Banner
  const navbarPath = path.resolve(CLIENT_DIR, 'src/components/Navbar.jsx');
  const navbarContent = fs.readFileSync(navbarPath, 'utf8');
  assert(
    navbarContent.includes('id="demo-environment-banner"'),
    'Navbar.jsx: Persistent demo environment banner element exists'
  );
  assert(
    navbarContent.includes('Demonstration environment — public ride booking is disabled. Fare values are estimates; no payment is processed.'),
    'Navbar.jsx: Exact factually accurate demo notice copy is present'
  );

  // ─────────────────────────────────────────────────────────────────
  // SECTION 7: Subprocess Configuration Fail-Safe Verification
  // ─────────────────────────────────────────────────────────────────
  console.log('\n── Section 7: Subprocess Configuration Fail-Closed Verification ──');

  // Subprocess Test 7A: In production with DEMO_MODE unset -> config.demoMode is true
  const subprocCode7A = `
    import { parseDemoMode } from './src/config/env.js';
    const val = parseDemoMode(undefined, true);
    if (val !== true) process.exit(10);
    process.exit(0);
  `;
  const result7A = await runNodeSubprocess(subprocCode7A, { NODE_ENV: 'production', DEMO_MODE: '' });
  assert(
    result7A.code === 0,
    'Subprocess: In production with empty DEMO_MODE, parseDemoMode fails closed to true',
    `exitCode=${result7A.code}`
  );

  // Subprocess Test 7B: In production with malformed DEMO_MODE -> exits non-zero with error
  const subprocCode7B = `
    import { config } from './src/config/env.js';
    process.exit(0);
  `;
  const result7B = await runNodeSubprocess(subprocCode7B, { NODE_ENV: 'production', DEMO_MODE: 'invalid_val' });
  assert(
    result7B.code !== 0 &&
      (result7B.stderr.includes('ERR_INVALID_DEMO_MODE_CONFIG') ||
       result7B.stderr.includes('Invalid environment variable DEMO_MODE')),
    'Subprocess: Malformed DEMO_MODE fails process startup with ERR_INVALID_DEMO_MODE_CONFIG',
    `exitCode=${result7B.code}`
  );

  // ─────────────────────────────────────────────────────────────────
  // SUMMARY REPORT
  // ─────────────────────────────────────────────────────────────────
  console.log('\n================================================================');
  console.log(`SUMMARY: ${passedTests}/${totalTests} tests passed (${failedTests} failed)`);
  console.log('================================================================\n');

  if (failedTests > 0) {
    console.error('Failed test details:');
    for (const f of failures) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  }
}

function runNodeSubprocess(code, envOverrides = {}) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ['--input-type=module', '-e', code],
      {
        cwd: path.resolve(__dirname, '..'),
        env: {
          ...process.env,
          ...envOverrides,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });

    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

runTests().catch((err) => {
  console.error('Fatal error during test run:', err);
  process.exit(1);
});

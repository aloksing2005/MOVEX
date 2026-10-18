# MOVEX Phase 8.57 — Demo Gate Implementation Report

**Date:** 2026-10-18
**Repository:** `aloksing2005/MOVEX`
**Branch:** `main`
**Base Commit:** `71a681345d8f34014ececdcee7ee6d7c86c56aac`
**Staging Backend:** `https://movex-backend-staging.onrender.com`
**Staging Frontend:** `https://movex-frontend-nine.vercel.app`
**Roles:** Senior Backend Engineer, Security Reviewer, and QA Lead
**Document Status:** **LOCAL SOURCE IMPLEMENTATION & OFFLINE VALIDATION (No Deployment)**

---

## 1. Executive Summary

In accordance with owner authorization and the reviewed Phase 8.56 plan, the **Server-Side Demo Gate** has been implemented locally in source code.

Prior to this phase, demo-only restriction was an operational and documentation policy without code-level enforcement at the API perimeter. Any visitor could authenticate and create live ride requests in the staging database.

With Phase 8.57 implemented:
1. **Centrally Validated Configuration:** `DEMO_MODE` is parsed and validated in [`server/src/config/env.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js).
2. **Production Fail-Closed Guarantee:** In production environments (`NODE_ENV=production`), an absent or empty `DEMO_MODE` variable fails safe to `true` (demo mode active / public rides disabled).
3. **Fail-Fast Configuration Validation:** Any malformed or unsupported value (e.g. `DEMO_MODE="unsupported"`) immediately throws a fatal `ERR_INVALID_DEMO_MODE_CONFIG` error, preventing the server from starting with an ambiguous security posture.
4. **Perimeter HTTP 403 Enforcement:** When demo mode is active (`config.demoMode === true`), public ride booking via `POST /api/rides` is rejected at the controller perimeter with HTTP 403 and the stable machine-readable error code `ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED`.
5. **No Client Bypass:** Untrusted clients cannot bypass the gate via query parameters, headers, or spoofed request body properties (`isTestRide`, `targetDriver`).
6. **Internal Test Paths & Probes Preserved:** Internal test ride creation ([`createTestRideRequest()`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/services/rideService.js#L202)) remains inaccessible to public API callers while functioning for authorized server scripts. Read-only health checks (`/api/health`, `/api/health/ready`) and fare estimation (`POST /api/rides/estimate`) remain operational.

---

## 2. Server Architecture & Code Changes

### 2.1 Central Configuration: [`server/src/config/env.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js)
Added `parseDemoMode(raw, isProd)` helper and attached `demoMode` to the exported `config` object:
```javascript
export function parseDemoMode(raw = process.env.DEMO_MODE, isProd = isProduction) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return Boolean(isProd); // Fails closed in production
  }
  if (typeof raw === 'boolean') {
    return raw;
  }
  const val = String(raw).trim().toLowerCase();
  if (['true', '1', 'yes'].includes(val)) return true;
  if (['false', '0', 'no'].includes(val)) return false;

  const msg = `FATAL: Invalid environment variable DEMO_MODE. Expected boolean ('true' or 'false'), received '${raw}'.`;
  console.error(`❌ ${msg}`);
  const err = new Error(msg);
  err.code = 'ERR_INVALID_DEMO_MODE_CONFIG';
  throw err;
}

export const config = {
  nodeEnv,
  demoMode: parseDemoMode(process.env.DEMO_MODE, isProduction),
  // ...
};
```

### 2.2 Application Error Code Support: [`server/src/utils/AppError.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/utils/AppError.js)
Extended constructor to accept an optional machine-readable error code:
```javascript
export class AppError extends Error {
  constructor(message, statusCode, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}
```

### 2.3 Global Error Serialization: [`server/src/middleware/errorHandler.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/middleware/errorHandler.js)
Serialized `code` and `error` in response payload when a string code is present:
```javascript
  const payload = {
    success: false,
    message,
    ...(err.code && typeof err.code === 'string' && { code: err.code, error: err.code }),
    ...(config.nodeEnv === 'development' && { stack: err.stack }),
  };

  res.status(statusCode).json(payload);
```

### 2.4 Controller Enforcement Gate: [`server/src/controllers/rideController.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/controllers/rideController.js)
Placed the demo gate check immediately following perimeter parameter sanitization:
```javascript
export async function createRide(req, res, next) {
  try {
    // Phase 8.41 Security Boundary: Untrusted passenger requests cannot set test dispatch fields
    if (req.body?.isTestRide !== undefined || req.body?.targetDriver !== undefined) {
      throw new AppError('Setting test dispatch isolation fields directly is not permitted.', 403);
    }

    // Phase 8.57 Demo Gate: Block public ride booking in demo mode
    if (config.demoMode) {
      throw new AppError(
        'Public ride booking is disabled in demonstration mode. Live ride requests are not accepted at this time.',
        403,
        'ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED'
      );
    }
    // ...
```

---

## 3. Route Inspection & Endpoint Surface Audit

| Route & Method | Auth / Middleware | Behavior in Demo Mode | Security Rationale |
|---|:---:|---|---|
| `POST /api/rides` | `protect`, `rideCreationRateLimiter` | **Blocked (HTTP 403)** with `ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED`. | Prevents public passenger creation of live ride documents in MongoDB. |
| `POST /api/rides/estimate` | None (Public) | **Available (HTTP 200)** | Strictly read-only deterministic tariff calculator; zero database writes or state changes. |
| `GET /api/rides` | `protect` | **Available (HTTP 200)** | Read-only ride history query filtered by authenticated passenger ID; safe for demo review. |
| `GET /api/rides/:id` | `protect` | **Available (HTTP 200)** | Read-only ride details lookup filtered by ownership / authorization. |
| `PATCH /api/rides/:id/cancel` | `protect` | **Available (HTTP 200)** | Operates only on existing `REQUESTED` / `MATCHING` rides; harmless when ride creation is blocked. |
| `POST /api/rides/:id/match` | `protect` | Inactive | Requires existing ride in `REQUESTED` state. |
| `GET /api/health`, `/ready` | None (Public) | **Available (HTTP 200)** | Non-sensitive infrastructure health probes required for container orchestrators. |
| `createTestRideRequest()` | Internal Server Module Only | **Available for CLI scripts** | Not mounted to any Express route or controller. Cannot be called by HTTP clients. |

---

## 4. Changed Files Inventory (Backend)

| File | Type | Lines Changed | Description |
|---|:---:|:---:|---|
| [`server/src/config/env.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js) | Config | +35 | Added `parseDemoMode()` and `config.demoMode` with production fail-closed logic. |
| [`server/src/utils/AppError.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/utils/AppError.js) | Utility | +3, -1 | Extended constructor to support optional `code` parameter. |
| [`server/src/middleware/errorHandler.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/middleware/errorHandler.js) | Middleware | +1 | Serialized `code` and `error` in client responses when present. |
| [`server/src/controllers/rideController.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/controllers/rideController.js) | Controller | +10 | Imported `config` and added demo gate check throwing HTTP 403. |
| [`server/scripts/verify_phase8_57_demo_gate.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/scripts/verify_phase8_57_demo_gate.js) | Test | +550 (New) | Offline automated verification test suite. |

---

## 5. Automated Offline Test Verification

The verification suite [`server/scripts/verify_phase8_57_demo_gate.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/scripts/verify_phase8_57_demo_gate.js) was executed locally without live database connections or network requests:

```text
================================================================
MOVEX Phase 8.57 — Demo Gate & Fare Transparency Offline Suite
================================================================

── Section 1: parseDemoMode Configuration Logic ──
  ✅ [PASS] parseDemoMode("true") returns true
  ✅ [PASS] parseDemoMode("TRUE") is case-insensitive
  ✅ [PASS] parseDemoMode("1") returns true
  ✅ [PASS] parseDemoMode("yes") returns true
  ✅ [PASS] parseDemoMode(true) boolean returns true
  ✅ [PASS] parseDemoMode("false") returns false
  ✅ [PASS] parseDemoMode("FALSE") is case-insensitive
  ✅ [PASS] parseDemoMode("0") returns false
  ✅ [PASS] parseDemoMode("no") returns false
  ✅ [PASS] parseDemoMode(false) boolean returns false
  ✅ [PASS] Production fail-safe: undefined DEMO_MODE defaults to true
  ✅ [PASS] Production fail-safe: null DEMO_MODE defaults to true
  ✅ [PASS] Production fail-safe: empty string DEMO_MODE defaults to true
  ✅ [PASS] Production fail-safe: whitespace DEMO_MODE defaults to true
  ✅ [PASS] Development: undefined DEMO_MODE defaults to false
  ✅ [PASS] Development: null DEMO_MODE defaults to false
  ✅ [PASS] Development: empty string DEMO_MODE defaults to false
  ✅ [PASS] Malformed DEMO_MODE 'unsupported' throws ERR_INVALID_DEMO_MODE_CONFIG
  ✅ [PASS] Malformed DEMO_MODE '2' throws ERR_INVALID_DEMO_MODE_CONFIG
  ✅ [PASS] Malformed DEMO_MODE 'maybe' throws ERR_INVALID_DEMO_MODE_CONFIG
  ✅ [PASS] Malformed DEMO_MODE 'enabled' throws ERR_INVALID_DEMO_MODE_CONFIG
  ✅ [PASS] Malformed DEMO_MODE 'disabled' throws ERR_INVALID_DEMO_MODE_CONFIG
  ✅ [PASS] Malformed DEMO_MODE 'true1' throws ERR_INVALID_DEMO_MODE_CONFIG
  ✅ [PASS] Malformed DEMO_MODE 'false0' throws ERR_INVALID_DEMO_MODE_CONFIG

── Section 2: AppError & Error Serialization ──
  ✅ [PASS] AppError attaches statusCode 403
  ✅ [PASS] AppError attaches stable error code
  ✅ [PASS] AppError is marked operational
  ✅ [PASS] errorHandler outputs HTTP 403 status
  ✅ [PASS] errorHandler body has success: false
  ✅ [PASS] errorHandler body has error: "ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED"
  ✅ [PASS] errorHandler body has code: "ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED"
  ✅ [PASS] errorHandler body has human-readable non-sensitive message

── Section 3: Controller Perimeter Demo Gate (createRide) ──
  ✅ [PASS] createRide calls next(error) when config.demoMode is true
  ✅ [PASS] Blocked error HTTP status is 403
  ✅ [PASS] Blocked error code is ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED
  ✅ [PASS] createRide rejects client-supplied isTestRide with 403
  ✅ [PASS] Spoofed isTestRide fails at perimeter before demo gate
  ✅ [PASS] createRide rejects client-supplied targetDriver with 403
  ✅ [PASS] When config.demoMode=false, createRide passes the demo gate without ERR_DEMO_MODE_PUBLIC_RIDES_DISABLED

── Section 4: Internal Test Ride Protection & Routes Surface ──
  ✅ [PASS] Public Express router (rideRoutes) contains zero endpoints exposing test rides
  ✅ [PASS] POST /estimate endpoint remains registered
  ✅ [PASS] POST / endpoint remains registered for ride creation
  ✅ [PASS] GET / endpoint remains registered for passenger ride history
  ✅ [PASS] GET /:id endpoint remains registered for ride detail lookup

── Section 5: Read-Only Fare Estimation Offline Execution ──
  ✅ [PASS] Fare estimate calculation executes deterministically offline
  ✅ [PASS] Fare calculation computes expected distance
  ✅ [PASS] Fare calculation returns vehicle category estimates (CAB, AUTO, etc.)

── Section 7: Subprocess Configuration Fail-Closed Verification ──
  ✅ [PASS] Subprocess: In production with empty DEMO_MODE, parseDemoMode fails closed to true
  ✅ [PASS] Subprocess: Malformed DEMO_MODE fails process startup with ERR_INVALID_DEMO_MODE_CONFIG

================================================================
SUMMARY: 70/70 tests passed (0 failed)
================================================================
```

### 5.1 Existing Targeted-Dispatch Isolation Regression Test
The Phase 8.41 isolation suite ([`server/scripts/verify_phase8_41_onboarding_and_isolation.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/scripts/verify_phase8_41_onboarding_and_isolation.js)) was re-run to confirm zero regressions:
```text
================================================================
Phase 8.41 Verification Complete:
  Total Asserts: 50
  Passed:        50
  Failed:        0
================================================================
```

---

## 6. Residual Risks & Future Mitigations

1. **Residual Risk: Public User Registration Remains Open:**
   - *Status in Phase 8.57:* By explicit scope constraint, `POST /api/auth/register` was not modified in this phase.
   - *Risk:* External visitors can register passenger accounts in `movex_staging`.
   - *Mitigation:* While accounts can be created, `POST /api/rides` strictly blocks ride booking with HTTP 403. Registered users cannot create rides, initiate dispatches, or generate driver notifications. A future phase may introduce an invitation passphrase or registration toggle if desired.
2. **Residual Risk: Existing Staging Passenger Accounts:**
   - Any passenger accounts created during earlier tests or by public visitors can still log in and view their historical rides or calculate fare estimates, but cannot book rides.

---

## 7. Safety & Non-Deployment Confirmation

- **Render / Vercel Deployments:** **ZERO.** No deployments were initiated or queued.
- **Database Reads / Writes:** **ZERO.** No MongoDB connections were established. No collections were read or mutated.
- **Onboarding / Account Actions:** **ZERO.** No user accounts were created, modified, or deleted.
- **Git Commits / Pushes:** **ZERO.** All modifications reside strictly in the local working directory awaiting owner review.
- **Secret Files:** Neither `server/.env` nor `.env` were modified or exposed.

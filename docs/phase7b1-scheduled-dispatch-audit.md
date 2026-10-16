# MOVEX — Phase 7B.1 Scheduled Dispatch Audit Report
**A Smart Integrated Mobility and Logistics Platform**  
**Milestone:** Scheduled Dispatch Validation & Audit (Phase 7B.1)  
**Date:** 12 October 2026  
**Status:** ✅ AUDITED & VALIDATED — 100% REGRESSION PASS (232 / 232 Tests Across 9 Suites)

---

## 1. Executive Summary

Phase 7B.1 is an audit and stabilization task for the Scheduled Rural & Small-Town Rides foundation established in Phase 7B. The objective was to inspect the scheduled booking flow, ride matching, lifecycle state transitions, authorization guards, and early dispatch rules to ensure safety, predictability, and full alignment with MOVEX architecture.

### Key Audit Conclusions:
1. **No Automatic Dispatch Exists**: The MOVEX server does **not** possess an automatic background worker, daemon, cron job, or active timer for dispatching scheduled rides. Scheduled rides transition from `SCHEDULED` to `MATCHING` strictly via explicit, authenticated, and authorized passenger actions (`POST /api/rides/:id/match`).
2. **Restart Durability**: All scheduled rides and timestamps are durably persisted in MongoDB. Server restarts preserve all scheduling metadata without data loss or corruption.
3. **Missed-Dispatch / Past-Time Behavior**: If a scheduled pickup time passes while the ride remains in `SCHEDULED` status, the ride stays in MongoDB indefinitely. The existing architecture does not run a stale-ride expiration daemon.
4. **30-Minute Early Trip Progression Guard Stabilized**: Drivers are strictly blocked from marking scheduled rides as `ARRIVING` or `IN_PROGRESS` if initiated more than 30 minutes before the scheduled pickup time (HTTP 400). A safety fix was applied ensuring that corrupted or missing `scheduledPickupTime` values fail safely instead of bypassing the check. Immediate rides remain completely unaffected.
5. **Lifecycle & Cancellation Enforcement**: Cancellation is permitted from `SCHEDULED` and `MATCHING` statuses, but correctly rejected once a ride reaches `ACCEPTED`, `IN_PROGRESS`, or `COMPLETED`.
6. **100% Verification & Regression Success**: All 30 targeted assertions in `verify_phase7b1.js` passed, all 202 assertions from prior regression suites passed, and the production frontend build compiled cleanly.

---

## 2. Actual Dispatch Mechanism & Triggers

### 2.1 How a SCHEDULED Ride Moves into MATCHING
- **Trigger**: Explicit HTTP request to `POST /api/rides/:id/match` (or `PATCH /api/rides/:id/matching`).
- **Authorization**: Protected by JWT (`protect` middleware). Strictly checked in `rideService.js`:
  ```javascript
  if (passengerId && ride.passenger.toString() !== passengerId.toString()) {
    throw new AppError('You do not have permission to modify this ride request.', 403);
  }
  ```
  - Unauthenticated requests receive **HTTP 401**.
  - Requests from other passengers receive **HTTP 403**.
  - Requests from drivers receive **HTTP 403** (drivers cannot dispatch passenger rides).
- **Status Validation**:
  ```javascript
  if (
    ride.status !== RIDE_STATUS.REQUESTED &&
    ride.status !== RIDE_STATUS.MATCHING &&
    ride.status !== RIDE_STATUS.SCHEDULED
  ) {
    throw new AppError(`Cannot enter matching from status ${ride.status}.`, 400);
  }
  ```
  Rides in terminal statuses (`CANCELLED`, `COMPLETED`) are rejected with **HTTP 400**.
- **Action**: Sets `status = 'MATCHING'`, increments `matchingAttempts`, persists to MongoDB, and returns the serialized ride object.

### 2.2 Absence of Automatic Background Dispatch
> [!IMPORTANT]
> **Explicit Architectural Finding**: Automatic dispatch does **NOT** exist in the codebase.
- There are no background schedulers, `setInterval`, `setTimeout` queues, node-cron jobs, Agenda, or BullMQ workers in `server/src`.
- The passenger must either:
  1. Click *"⚡ Find Driver Now"* in `BookRidePage.jsx` (`#scheduled-status-banner`); or
  2. Initiate matching via an authorized API call when ready.
- **Why this adheres to MOVEX design principles**: Autonomous background daemons without distributed locking or persistent queue state introduce race conditions and unverified side-effects on restarts. Documenting this limitation rather than simulating an untested background worker maintains platform integrity.

---

## 3. Server Restart & Missed-Dispatch Behavior

### 3.1 Server Restart Durability
- `RideRequest` records are persisted in the MongoDB `riderequests` collection with explicit `bookingType: 'SCHEDULED'` and `scheduledPickupTime: Date` (UTC).
- If the Node.js server crashes or restarts:
  - All ride requests remain intact with their exact status and UTC timestamps.
  - When the passenger logs in and visits `/my-rides`, `GET /api/rides` retrieves the scheduled rides directly from MongoDB.
  - No state is lost because the system does not rely on volatile in-memory queues.

### 3.2 Missed-Dispatch / Expired Pickup Time Behavior
- **Observed Behavior**: If a scheduled pickup time passes and neither the passenger nor any system action dispatches the ride, the document remains in `status: 'SCHEDULED'` in MongoDB indefinitely.
- **Can it still be dispatched?**: If the passenger calls `/api/rides/:id/match` after the pickup time has passed, the current code allows transition to `MATCHING` because `status === 'SCHEDULED'`.
- **Can drivers advance it?**: Once accepted by an eligible driver, the 30-minute early progression rule (`Date.now() < scheduledTime - 30 mins`) evaluates to `false` (since the time is in the past), permitting immediate trip progression.
- **Architectural Gap**: The system currently lacks an automatic expiration/cancellation policy for past un-dispatched scheduled rides (e.g. marking them `EXPIRED` if not matched within 2 hours after scheduled pickup).

---

## 4. The 30-Minute Early Trip Progression Rule

### 4.1 Specification
To prevent drivers from marking future scheduled rides as `ARRIVING` or `IN_PROGRESS` hours or days in advance:
```
Early Dispatch Allowed Window = 30 minutes before scheduled pickup time
```
If `Date.now() < scheduledPickupTime - 30 minutes`:
- `PATCH /api/driver/rides/:id/status` with `ARRIVING` -> **HTTP 400 (Rejected)**
- `PATCH /api/driver/rides/:id/status` with `IN_PROGRESS` -> **HTTP 400 (Rejected)**

### 4.2 Defect Identified & Minimal Fix Applied
- **Defect**: The original Phase 7B implementation used:
  ```javascript
  if (ride.bookingType === BOOKING_TYPE.SCHEDULED && ride.scheduledPickupTime) { ... }
  ```
  If a scheduled ride document had `scheduledPickupTime = null` or an invalid date string, the guard condition evaluated to `false`, allowing premature status progression to bypass the timing check.
- **Fix Applied** (`server/src/services/rideService.js`):
  ```javascript
  // Prevent premature trip start for scheduled rides before the pickup window
  if (ride.bookingType === BOOKING_TYPE.SCHEDULED) {
    if (!ride.scheduledPickupTime || isNaN(new Date(ride.scheduledPickupTime).getTime())) {
      throw new AppError(
        'Cannot advance scheduled ride: scheduled pickup time is missing or invalid.',
        400,
      );
    }
    const scheduledTime = new Date(ride.scheduledPickupTime).getTime();
    const MAX_EARLY_DISPATCH_WINDOW_MS = 30 * 60 * 1000;
    if (Date.now() < scheduledTime - MAX_EARLY_DISPATCH_WINDOW_MS) {
      const formattedTime = new Date(ride.scheduledPickupTime).toISOString();
      throw new AppError(
        `Cannot start or arrive for a scheduled trip prematurely. Scheduled pickup is at ${formattedTime}.`,
        400,
      );
    }
  }
  ```
- **Validation**:
  - Missing or invalid `scheduledPickupTime` now fails safely with **HTTP 400**.
  - Rides >30 minutes in the future are strictly rejected with **HTTP 400**.
  - Rides within 30 minutes (e.g. +15 minutes) successfully transition to `ARRIVING` -> `IN_PROGRESS` -> `COMPLETED`.
  - Immediate rides (`bookingType === 'IMMEDIATE'`) bypass this check completely and are 100% unaffected.

---

## 5. Lifecycle & Cancellation Policy Matrix

| Starting Status | Action Attempted | Role | Expected Result | Verified Result |
|---|---|---|---|---|
| `SCHEDULED` | `PATCH /api/rides/:id/cancel` | Passenger | **200 OK** -> `CANCELLED` | ✅ PASS |
| `SCHEDULED` | `PATCH /api/rides/:id/cancel` | Foreign Passenger | **403 Forbidden** | ✅ PASS |
| `SCHEDULED` | `PATCH /api/rides/:id/cancel` | Driver | **403 Forbidden** | ✅ PASS |
| `SCHEDULED` | `POST /api/driver/rides/:id/accept` | Driver | **400 Bad Request** | ✅ PASS |
| `SCHEDULED` | `PATCH /api/driver/rides/:id/status` | Driver | **403/400 Blocked** | ✅ PASS |
| `MATCHING` | `PATCH /api/rides/:id/cancel` | Passenger | **200 OK** -> `CANCELLED` | ✅ PASS |
| `MATCHING` | `POST /api/driver/rides/:id/accept` (Wrong vehicle) | Driver | **400 Bad Request** | ✅ PASS |
| `MATCHING` | `POST /api/driver/rides/:id/accept` (Eligible) | Driver | **200 OK** -> `ACCEPTED` | ✅ PASS |
| `ACCEPTED` | `PATCH /api/rides/:id/cancel` | Passenger | **400 Bad Request** | ✅ PASS |
| `ACCEPTED` | `PATCH /status` (`ARRIVING` >30m early) | Driver | **400 Bad Request** | ✅ PASS |
| `ACCEPTED` | `PATCH /status` (`ARRIVING` within 30m) | Driver | **200 OK** -> `ARRIVING` | ✅ PASS |
| `COMPLETED` | `PATCH /api/rides/:id/cancel` | Passenger | **400 Bad Request** | ✅ PASS |
| `COMPLETED` | `POST /api/rides/:id/match` | Passenger | **400 Bad Request** | ✅ PASS |
| `CANCELLED` | `PATCH /api/rides/:id/cancel` (Double cancel) | Passenger | **400 Bad Request** | ✅ PASS |
| `CANCELLED` | `POST /api/driver/rides/:id/accept` | Driver | **400 Bad Request** | ✅ PASS |

---

## 6. Complete Verification & Regression Results

### 6.1 Phase 7B.1 Audit Verification (`verify_phase7b1.js`)
**File:** `server/scripts/verify_phase7b1.js`  
**Assertions:** 30 / 30 PASS (100%)

- Tests 1–9: Health check, scheduled creation, unauthenticated dispatch (401), foreign dispatch (403), driver dispatch (403), authorized dispatch (200), idempotent re-dispatch (200), cancelled dispatch (400), completed dispatch (400).
- Tests 10–18: Driver acceptance (+2h), premature `ARRIVING` blocked (400), premature `IN_PROGRESS` blocked (400), missing pickup time fail-safe (400), invalid date fail-safe (400), window `ARRIVING` allowed (200), window `IN_PROGRESS` allowed (200), `COMPLETED` allowed (200), immediate ride unaffected (200).
- Tests 19–21: Acceptance blocked in `SCHEDULED` status (400), status advancement blocked in `SCHEDULED` status (403), vehicle category mismatch blocked (400).
- Tests 22–28: Cancellation in `SCHEDULED` (200), cancellation in `MATCHING` (200), cancellation rejected in `ACCEPTED` (400), cancellation rejected in `COMPLETED` (400), double-cancel rejected (400), driver cancel rejected (403), acceptance of cancelled ride rejected (400).
- Tests 29–30: Past-time durability in MongoDB (200), live Socket.IO `ride:status` event received on acceptance.

### 6.2 Platform Regression Summary Across All 9 Suites

| Suite Name | Script Command | Total Tests | Passed | Failed | Status |
|---|---|---|---|---|---|
| **Phase 2 (Auth)** | `node scripts/verify_phase2.js` | 20 | 20 | 0 | ✅ PASS |
| **Phase 3 (Booking)** | `node scripts/verify_phase3.js` | 19 | 19 | 0 | ✅ PASS |
| **Phase 4 (Driver Matching)** | `node scripts/verify_phase4.js` | 32 | 32 | 0 | ✅ PASS |
| **Phase 5 (Ride Recovery)** | `node scripts/verify_phase5.js` | 31 | 31 | 0 | ✅ PASS |
| **Phase 6 (Tracking & Sockets)** | `node scripts/verify_phase6.js` | 33 | 33 | 0 | ✅ PASS |
| **Phase 7A Baseline** | `node scripts/verify_rural_foundation.js` | 16 | 16 | 0 | ✅ PASS |
| **Phase 7A.1 Stabilization** | `node scripts/verify_phase7a.js` | 25 | 25 | 0 | ✅ PASS |
| **Phase 7B Scheduled Rides** | `node scripts/verify_phase7b.js` | 26 | 26 | 0 | ✅ PASS |
| **Phase 7B.1 Dispatch Audit** | `node scripts/verify_phase7b1.js` | 30 | 30 | 0 | ✅ PASS |
| **Total Test Count** | **All 9 Verification Suites** | **232** | **232** | **0** | **✅ 100% PASS** |

### 6.3 Production Frontend Build
- **Command:** `npm run build` in `client/`
- **Output:** Built in 375ms, 71 modules transformed, 0 errors.

### 6.4 Browser End-to-End Verification
Automated browser session executed via `browser_subagent`:
- Immediate booking from *Koramangala 4th Block* to *Indiranagar 100ft Road* (Auto, ₹99) transitioned to `MATCHING` status.
- Scheduled booking from *Rural Health Center, Block A* to *Taluk Bus Stand* (Rural mode, Cab, ₹151, `+1 Hour` preset) reviewed and confirmed with `SCHEDULED` confirmation banner.
- Verified `/my-rides` rendering both cards with accurate status badges (`SCHEDULED`, `Rural`, `City`, `Immediate`, `Scheduled`).
- Verified `SCHEDULED` filter tab (`#filter-scheduled`) isolated scheduled bookings.

---

## 7. Remaining Limitations & Recommendations

1. **Stale Ride Auto-Cancellation**: Without an active background worker, rides scheduled in the past that were never dispatched remain in `SCHEDULED` status indefinitely. A future worker or on-query filter (e.g. archiving rides if pickup time > 2 hours in past) is recommended.
2. **Passenger Pre-Pickup Reminders**: In a future phase, passenger push/SMS/socket reminders 15 minutes before the pickup window can prompt passengers to initiate matching.
3. **No Recurring Commutes**: Multi-day recurring scheduling (e.g., daily market shuttles) remains out of scope for Phase 7B/7B.1.

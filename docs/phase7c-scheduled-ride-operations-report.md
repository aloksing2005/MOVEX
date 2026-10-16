# MOVEX — Phase 7C Scheduled Ride Operations & Lifecycle Reliability Report
**A Smart Integrated Mobility and Logistics Platform**  
**Milestone:** Scheduled Ride Operations & Lifecycle Reliability (Phase 7C)  
**Date:** 13 October 2026  
**Status:** ✅ IMPLEMENTED & VERIFIED — 100% PASS (320 / 320 Tests Across 12 Suites)

---

## 1. Executive Summary

Phase 7C delivers the complete, hardened operational lifecycle for scheduled rides on the MOVEX platform while preserving all existing immediate rides, rural/small-town booking mechanics, transparent fare disclosures, deterministic driver matching, automatic 15-minute dispatch, and crash recovery.

Before Phase 7C, scheduled rides could be booked (Phase 7B) and automatically dispatched into matching (Phase 7B.2 / 7B.3). Phase 7C closes the operational loop, taking a scheduled ride from reservation to full completion:
$$\text{SCHEDULED} \longrightarrow \text{MATCHING} \longrightarrow \text{ACCEPTED} \longrightarrow \text{ARRIVING} \longrightarrow \text{IN\_PROGRESS} \longrightarrow \text{COMPLETED}$$

### Key Deliverables & Verified Outcomes:
1. **End-to-End Operational Lifecycle**: Scheduled rides transition cleanly through every required stage from reservation, atomic dispatch, authenticated driver acceptance, timed arrival, journey execution, to final completion.
2. **Atomic Driver Acceptance**: Acceptance is guarded by atomic conditional MongoDB queries (`findOneAndUpdate`). When multiple drivers attempt to accept the same dispatched ride concurrently, exactly one driver succeeds (HTTP 200) and the second driver receives an HTTP 409 Conflict.
3. **Strict Authorization & Category Validation**: Drivers can only accept rides matching their verified vehicle category (`BIKE`, `AUTO`, `CAB`). Cross-category acceptance is rejected (HTTP 400). Unauthenticated requests (HTTP 401) and passenger roles attempting driver actions (HTTP 403) are strictly forbidden.
4. **Driver Rejection & Honest Recovery**: Rejections are recorded idempotently in `rejectedDrivers`, immediately excluding the driver from subsequent candidate pools and feeds. Recovery evaluation executes without fabricating fake drivers.
5. **Early Progression Timing Restriction**: Drivers cannot advance an accepted scheduled ride to `ARRIVING` or `IN_PROGRESS` more than 30 minutes before the scheduled pickup time (HTTP 400). The driver console discloses this timing restriction clearly via `#driver-scheduled-timing-notice`.
6. **Cancellation & Terminal State Immutability**: Passengers cannot cancel rides once `ACCEPTED` or `COMPLETED` (HTTP 400). Drivers cannot accept or advance `CANCELLED` or `COMPLETED` rides. Cancellation races are resolved safely without status corruption.
7. **Overdue Undispatched Rides Handled Safely**: If a scheduled pickup time passes without dispatch or assignment, the ride remains pending with `isOverdue: true` and `dispatchState: 'OVERDUE_PENDING'`, displaying an explicit warning to the passenger and allowing safe cancellation.
8. **REST Reconciliation & Socket Consistency**: The persisted MongoDB database remains the single source of truth. Socket.IO events are emitted only after persistence, and clients reconcile their state via REST on refresh or reconnect.
9. **Full Regression Integrity & Production Build**: All 33 tests in `verify_phase7c.js` passed, all 287 prior assertions across 11 regression suites passed (320 / 320 total assertions, 100% pass), client production build compiled cleanly in 1.28s, and browser UI checks completed without runtime errors.

---

## 2. Operational Lifecycle & State Architecture

### 2.1 State Transition Diagram

```
                 [Passenger Books Scheduled Ride]
                                │
                                ▼
                       ┌─────────────────┐
                       │    SCHEDULED    │◄─── Remains pending until dispatchDueAt
                       └────────┬────────┘     (scheduledPickupTime - 15 minutes)
                                │
               ┌────────────────┴────────────────┐
               │ [Worker Dispatch / Auto-Claim]  │ [Passenger Cancels]
               ▼                                 ▼
      ┌─────────────────┐               ┌─────────────────┐
      │    MATCHING     │               │    CANCELLED    │ (Terminal)
      └────────┬────────┘               └─────────────────┘
               │
    ┌──────────┴──────────────┬──────────────────┐
    │ [Driver Accepts]        │ [All Reject]     │ [Passenger Cancels]
    ▼                         ▼                  ▼
┌───────────────┐     ┌───────────────┐  ┌───────────────┐
│   ACCEPTED    │     │   RECOVERY    │  │   CANCELLED   │ (Terminal)
└───────┬───────┘     │ (Honest Search│  └───────────────┘
        │             │  or Pending)  │
        │ [Arrival within 30m window] └───────────────┘
        ▼
┌───────────────┐
│   ARRIVING    │
└───────┬───────┘
        │ [Passenger Onboard / Start Trip]
        ▼
┌───────────────┐
│  IN_PROGRESS  │
└───────┬───────┘
        │ [Destination Reached]
        ▼
┌───────────────┐
│   COMPLETED   │ (Terminal)
└───────────────┘
```

### 2.2 Status Transition Matrix

| Current Status | Target Status | Permitted Actor | Timing Restriction | API Endpoint | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `SCHEDULED` | `MATCHING` | Scheduler / Passenger | $\le 15$ mins to pickup | Background / `POST /api/rides/:id/match` | HTTP 200 |
| `MATCHING` | `ACCEPTED` | Assigned Driver | In matching window | `POST /api/driver/rides/:id/accept` | HTTP 200 |
| `ACCEPTED` | `ARRIVING` | Matched Driver | $\le 30$ mins to pickup | `PATCH /api/driver/rides/:id/status` | HTTP 200 |
| `ARRIVING` | `IN_PROGRESS` | Matched Driver | Immediate | `PATCH /api/driver/rides/:id/status` | HTTP 200 |
| `IN_PROGRESS` | `COMPLETED` | Matched Driver | Immediate | `PATCH /api/driver/rides/:id/status` | HTTP 200 |
| `SCHEDULED` | `CANCELLED` | Passenger | Any time before acceptance | `PATCH /api/rides/:id/cancel` | HTTP 200 |
| `MATCHING` | `CANCELLED` | Passenger | Before acceptance | `PATCH /api/rides/:id/cancel` | HTTP 200 |
| `ACCEPTED` | `CANCELLED` | Passenger | **Blocked** | `PATCH /api/rides/:id/cancel` | **HTTP 400** |
| `COMPLETED` | *Any* | Driver / Passenger | **Blocked** | Any Endpoint | **HTTP 400** |
| `CANCELLED` | *Any* | Driver / Passenger | **Blocked** | Any Endpoint | **HTTP 400 / 409** |

---

## 3. Concurrency, Atomicity & Driver Assignment

### 3.1 Atomic Acceptance (`acceptRideRequest`)
To prevent two drivers from accepting the same ride simultaneously, acceptance executes an atomic conditional MongoDB update in [`server/src/services/rideService.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/services/rideService.js):

```javascript
const updatedRide = await RideRequest.findOneAndUpdate(
  {
    _id: rideId,
    status: RIDE_STATUS.MATCHING,
    matchedDriver: null,
    vehicleCategory: profile.vehicleCategory,
    'rejectedDrivers.driver': { $ne: new mongoose.Types.ObjectId(driverUserId) },
  },
  {
    $set: {
      status: RIDE_STATUS.ACCEPTED,
      matchedDriver: driverUserId,
      assignedVehicle: profile.vehicleNumber,
    },
  },
  { returnDocument: 'after' }
).populate('matchedDriver', 'name phone email role');

if (!updatedRide) {
  throw new AppError(
    'This ride request has already been accepted by another driver or is no longer available.',
    409
  );
}
```

### 3.2 Race Conditions Handled
1. **Concurrent Acceptance Race**: When Driver A and Driver B submit requests at the exact same millisecond:
   - Driver A's atomic update matches `status: 'MATCHING'` and `matchedDriver: null`. Ride is assigned to Driver A and transitions to `ACCEPTED`. Driver A receives HTTP 200.
   - Driver B's atomic update evaluates conditions where `matchedDriver` is no longer `null`. The query matches 0 documents. Driver B receives HTTP 409 Conflict. Driver B remains online and available for other rides.
2. **Cancellation vs. Acceptance Race**: If a passenger cancels while in `MATCHING`, the document's status becomes `CANCELLED`. A simultaneous driver accept fails the filter condition and receives HTTP 409 / 400. The cancelled state cannot be overwritten.

---

## 4. Scheduled Timing Restrictions (Early Start Guard)

### 4.1 The 30-Minute Early Progression Rule
In [`server/src/services/rideService.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/services/rideService.js), `transitionRideStatus` enforces timing boundaries for scheduled trips:

```javascript
if (ride.bookingType === BOOKING_TYPE.SCHEDULED) {
  if (!ride.scheduledPickupTime || isNaN(new Date(ride.scheduledPickupTime).getTime())) {
    throw new AppError(
      'Cannot advance scheduled ride: scheduled pickup time is missing or invalid.',
      400
    );
  }
  const scheduledTime = new Date(ride.scheduledPickupTime).getTime();
  const MAX_EARLY_DISPATCH_WINDOW_MS = 30 * 60 * 1000;
  if (Date.now() < scheduledTime - MAX_EARLY_DISPATCH_WINDOW_MS) {
    const formattedTime = new Date(ride.scheduledPickupTime).toISOString();
    throw new AppError(
      `Cannot start or arrive for a scheduled trip prematurely. Scheduled pickup is at ${formattedTime}.`,
      400
    );
  }
}
```

### 4.2 Driver Console Disclosure
In [`client/src/pages/DriverDashboardPage.jsx`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/pages/DriverDashboardPage.jsx), the active trip card renders:
- An unambiguous badge: `📅 Scheduled Ride Reservation`
- Formatted pickup time: `Pickup planned for: [Date, Time]`
- Policy notice: `#driver-scheduled-timing-notice`:
  *"⏱ Progression Rule: Transition to Arriving / In-Progress is permitted within 30 minutes of scheduled pickup time."*

---

## 5. Security & Authorization Matrix

| Endpoint | Method | Required Role | Checks Enforced | Error Response |
| :--- | :--- | :--- | :--- | :--- |
| `/api/driver/rides/available` | GET | `driver` | Must be authenticated, online (`isAvailable: true`), with valid GPS. Filters out rejected rides and category mismatches. | 401 Unauth, 403 Forbidden |
| `/api/driver/rides/:id/accept` | POST | `driver` | Driver profile active, vehicle matches, driver not rejected, status is `MATCHING`. Atomic assignment. | 400 Bad Request, 401 Unauth, 403 Forbidden, 409 Conflict |
| `/api/driver/rides/:id/reject` | POST | `driver` | Driver active, status `MATCHING`. Records in `rejectedDrivers`. Excludes driver from future candidate feed. | 400 Bad Request, 403 Forbidden |
| `/api/driver/rides/:id/status` | PATCH | `driver` | Must be assigned driver (`matchedDriver === driver.id`). Forward transitions only. Timing restrictions. | 400 Bad Request, 403 Forbidden |
| `/api/rides/:id/cancel` | PATCH | `passenger` | Must be ride owner (`passenger === user.id`). Allowed only for `REQUESTED`, `MATCHING`, `SCHEDULED`. | 400 Bad Request, 403 Forbidden |

---

## 6. Verification & Regression Results

### 6.1 Phase 7C Verification Suite (`verify_phase7c.js`)

All 33 assertions passed cleanly with real HTTP requests and MongoDB validations:

```
====================================================
 MOVEX — PHASE 7C VERIFICATION SUITE               
 Scheduled Ride Operations & Lifecycle Reliability 
====================================================

[Test  1] ✅ PASS: Scheduled ride remains SCHEDULED until dispatch window
[Test  2] ✅ PASS: Scheduled dispatch transitions ride to MATCHING at due time
[Test  3] ✅ PASS: Eligible driver accepts ride atomically (MATCHING -> ACCEPTED)
[Test  4] ✅ PASS: Driver advances status to ARRIVING within 30-minute window
[Test  5] ✅ PASS: Driver advances status to IN_PROGRESS
[Test  6] ✅ PASS: Driver advances status to COMPLETED and completes lifecycle
[Test  7] ✅ PASS: Concurrent driver acceptance race: exactly one succeeds (200), loser receives 409
[Test  8] ✅ PASS: Winning driver is sole matchedDriver; loser driver availability unaffected
[Test  9] ✅ PASS: Wrong vehicle category driver cannot accept ride (HTTP 400)
[Test 10] ✅ PASS: Unauthenticated request to accept ride returns HTTP 401
[Test 11] ✅ PASS: Passenger user role cannot call driver accept endpoint (HTTP 403)
[Test 12] ✅ PASS: Driver rejection records rejectedDrivers entry and increments matching attempts
[Test 13] ✅ PASS: Rejected driver is excluded from available rides feed and cannot re-accept
[Test 14] ✅ PASS: Driver rejection triggers honest recovery evaluation without fabricated confirmations
[Test 15] ✅ PASS: Premature ARRIVING transition (>30 min before scheduled pickup) blocked (HTTP 400)
[Test 16] ✅ PASS: Premature IN_PROGRESS transition (>30 min before scheduled pickup) blocked (HTTP 400)
[Test 17] ✅ PASS: Progression permitted when within 30 minutes of scheduled pickup time (HTTP 200)
[Test 18] ✅ PASS: Passenger cannot cancel an ACCEPTED scheduled ride (HTTP 400)
[Test 19] ✅ PASS: Passenger cannot cancel a COMPLETED ride (HTTP 400)
[Test 20] ✅ PASS: Driver cannot accept an already CANCELLED ride (HTTP 409/400)
[Test 21] ✅ PASS: Driver cannot advance status of a cancelled or completed ride (HTTP 400)
[Test 22] ✅ PASS: Cancellation race: cancelled ride cannot be overwritten by concurrent acceptance
[Test 23] ✅ PASS: No-driver outcome reported honestly without fabricated confirmations or fake drivers
[Test 24] ✅ PASS: Overdue scheduled ride is flagged isOverdue: true and dispatchState: OVERDUE_PENDING
[Test 25] ✅ PASS: Overdue scheduled ride remains safely cancellable by passenger (HTTP 200)
[Test 26] ✅ PASS: Passenger REST reconciliation matches persisted server truth on refresh/reconnect
[Test 27] ✅ PASS: Driver REST reconciliation matches persisted server truth on refresh/reconnect
[Test 28] ✅ PASS: Socket.IO status event emitted after persistence matches database state
[Test 29] ✅ PASS: Immediate ride booking compatibility preserved (status: REQUESTED)
[Test 30] ✅ PASS: Rural booking preserved with landmark references and transparent fare breakdown
[Test 31] ✅ PASS: 15-minute dispatch rule verified (SCHEDULED_DISPATCH_WINDOW_MS = 15m)
[Test 32] ✅ PASS: Expired lease crash recovery verified (claimExpiredMatchingLease)
[Test 33] ✅ PASS: /api/health passes

====================================================
 PHASE 7C RESULTS: 33/33 PASS (100.0%)
====================================================
```

### 6.2 Full Regression Suite Breakdown

| Suite | Focus Area | Assertions | Status |
| :--- | :--- | :---: | :---: |
| `verify_phase2.js` | Authentication, JWT, Roles & DB Connection | 20 / 20 | ✅ PASS (100%) |
| `verify_phase3.js` | Passenger Ride Booking, Fares & Ownership | 19 / 19 | ✅ PASS (100%) |
| `verify_phase4.js` | Deterministic Driver Matching, Ranking & Feeds | 32 / 32 | ✅ PASS (100%) |
| `verify_phase5.js` | Ride Recovery, Rejection & Alternative Options | 31 / 31 | ✅ PASS (100%) |
| `verify_phase6.js` | Socket.IO Real-Time Tracking & GPS Simulation | 33 / 33 | ✅ PASS (100%) |
| `verify_rural_foundation.js` | Rural & Small-Town Service Modes | 16 / 16 | ✅ PASS (100%) |
| `verify_phase7a.js` | Rural Booking Validation, Landmarks & Disclosures | 25 / 25 | ✅ PASS (100%) |
| `verify_phase7b.js` | Scheduled Rides Backend Foundation | 26 / 26 | ✅ PASS (100%) |
| `verify_phase7b1.js` | Scheduled Dispatch Audit & Early Window Guard | 30 / 30 | ✅ PASS (100%) |
| `verify_phase7b2.js` | Scheduled Dispatch Automation & Worker Recovery | 33 / 33 | ✅ PASS (100%) |
| `verify_phase7b3.js` | Crash Recovery Hardening & Matching Leases | 22 / 22 | ✅ PASS (100%) |
| `verify_phase7c.js` | Scheduled Operations & Lifecycle Reliability | 33 / 33 | ✅ PASS (100%) |
| **TOTAL** | **Entire MOVEX Platform Baseline** | **320 / 320** | **✅ 100.0% PASS** |

### 6.3 Client Production Build
The Vite production bundle was verified:
```
> vite build
✓ 71 modules transformed.
dist/index.html                   1.09 kB │ gzip:   0.57 kB
dist/assets/index-BmHmsOLu.css   10.78 kB │ gzip:   3.16 kB
dist/assets/index-DF-0UtLr.js   432.59 kB │ gzip: 122.39 kB
✓ built in 1.28s
```

### 6.4 Browser Subagent Verification
The browser subagent executed interactive UI tests on `http://localhost:5173`:
- **Home Page**: Loaded navigation header, hero section, module cards, and live API connection badge. 0 console errors.
- **Book Ride Page (`/book-ride`)**: Loaded booking form, immediate vs. scheduled selector, landmark input, and prototype distance disclaimer.
- **My Rides Page (`/my-rides`)**: Loaded ride history, status filter chips, and scheduled/overdue badges.
- Recording saved: `verify_phase7c_ui_1791874803354.webp`.

---

## 7. Remaining Boundaries & Scope Constraints

In accordance with strict major project guidelines:
1. **No Phase 8 Features**: Payment gateways (Razorpay/Stripe), payment processing, and wallet integrations have not been added.
2. **No Parcel or Logistics Delivery**: Logistics shipment workflows remain un-implemented as planned.
3. **Deterministic Fares Preserved**: All fares use platform-configured transparent math; dynamic or opaque surge pricing is not introduced.
4. **No Auto-Assignment / Fake Drivers**: Matching algorithms never fabricate artificial drivers or automatically force assignment without explicit driver acceptance.

---

## 8. Conclusion

Phase 7C is complete, stable, and verified. The operational lifecycle of scheduled rides is robust against concurrency races, timing anomalies, process crashes, and role bypasses.

**Status:** Ready for final review. Antigravity will pause and await instructions.

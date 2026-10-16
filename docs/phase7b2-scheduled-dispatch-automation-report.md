# MOVEX — Phase 7B.2 Scheduled Dispatch Automation Report
**A Smart Integrated Mobility and Logistics Platform**  
**Milestone:** Reliable Scheduled Dispatch Automation, Restart Recovery & Idempotency (Phase 7B.2)  
**Date:** 12 October 2026  
**Status:** ✅ IMPLEMENTED & VERIFIED — 100% REGRESSION PASS (265 / 265 Tests Across 10 Suites)

---

## 1. Executive Summary

Phase 7B.2 delivers reliable, autonomous scheduled dispatch automation for MOVEX rural and small-town rides. Building directly upon the foundation established in Phase 7B and validated in Phase 7B.1, Phase 7B.2 introduces a resilient, database-backed scheduler/worker that monitors upcoming scheduled reservations, automatically initiates driver-matching when the scheduled pickup is within the 15-minute window, handles missed pickups safely, and guarantees concurrency safety and idempotency through atomic MongoDB updates.

### Key Deliverables & Verified Outcomes:
1. **Autonomous 15-Minute Scheduled Dispatch**: When the server clock reaches `dispatchDueAt = scheduledPickupTime - 15 minutes`, scheduled rides in `SCHEDULED` status are automatically transitioned to `MATCHING`, matching workflows are initiated, and real-time Socket.IO events are emitted.
2. **Deterministic Missed-Pickup Handling**: If `scheduledPickupTime` has passed while a ride remains in `SCHEDULED` status, the ride is preserved in MongoDB as `OVERDUE_PENDING`. It is never silently deleted, cancelled, or auto-started. The passenger is presented with an unambiguous warning: *"Pickup time has passed — this ride is still pending. Driver is not confirmed"*, with cancellation remaining accessible.
3. **Multi-Cycle & Concurrency Idempotency**: Scheduled dispatch uses an atomic MongoDB conditional filter (`RideRequest.findOneAndUpdate`) ensuring that concurrent worker cycles or multi-instance nodes cannot double-claim or double-dispatch the same ride.
4. **Restart & Crash Recovery**: The scheduler does not rely on transient in-memory timers. On server restart or late startup, the background worker automatically scans MongoDB for eligible due rides (`dispatchDueAt <= now < scheduledPickupTime`) and dispatches them cleanly.
5. **No Auto-Acceptance & Honest Driver Availability**: Automatic dispatch transitions the ride to `MATCHING` and triggers the eligible driver feed; it never auto-accepts or fabricates rural drivers. If no drivers are available, the platform honestly transitions through existing recovery rules.
6. **Comprehensive Test Coverage & Regression Baseline**: All 33 assertions in `server/scripts/verify_phase7b2.js` passed, all 232 prior assertions across 9 regression suites passed (265 / 265 total assertions, 100% pass), and the frontend production build compiled cleanly.

---

## 2. Scheduler/Worker Architecture & Configuration

### 2.1 Worker Lifecycle and Service Structure
The scheduled dispatch mechanism is implemented in [`server/src/services/scheduledDispatchService.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/services/scheduledDispatchService.js) and integrated into the server boot sequence in [`server/src/server.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js).

```
   ┌────────────────────────────────────────────────────────┐
   │              Server Boot (server.js)                   │
   │      startScheduledDispatchWorker(intervalMs)          │
   └──────────────────────────┬─────────────────────────────┘
                              │
                    Every 30 seconds (configurable)
                              │
   ┌──────────────────────────▼─────────────────────────────┐
   │   scheduledDispatchService.processDueScheduledRides    │
   │                                                        │
   │   Query eligible candidates:                           │
   │     • status == 'SCHEDULED'                            │
   │     • bookingType == 'SCHEDULED'                       │
   │     • scheduledPickupTime <= now + 15 min              │
   │     • scheduledPickupTime > now                        │
   └──────────────────────────┬─────────────────────────────┘
                              │
                    For each eligible ride
                              │
   ┌──────────────────────────▼─────────────────────────────┐
   │      Atomic Claim (findOneAndUpdate)                   │
   │      Conditional update from SCHEDULED to MATCHING     │
   └──────────┬──────────────────────────────┬──────────────┘
              │ Success                      │ Already claimed / concurrent race
   ┌──────────▼──────────────┐   ┌───────────▼──────────────┐
   │ Trigger Matching Flow   │   │ Skipped (Idempotent)     │
   │ Emit Socket.IO Event    │   └──────────────────────────┘
   └─────────────────────────┘
```

### 2.2 Configuration Options
The worker exposes environment-driven defaults with zero external dependencies:
- `SCHEDULED_DISPATCH_INTERVAL_MS`: Polling interval in milliseconds (default: `30000` ms / 30 seconds).
- `SCHEDULED_DISPATCH_WINDOW_MS`: Time before scheduled pickup to trigger matching (hardened default: `15 * 60 * 1000` ms / 15 minutes).
- `DISABLE_SCHEDULED_WORKER`: Set to `'true'` during automated tests or standalone migration scripts to disable background polling loops and allow deterministic manual execution via `processDueScheduledRides(testNow)`.

### 2.3 Clean Shutdown
`stopScheduledDispatchWorker()` clears the interval handle and waits for any active in-flight worker cycle to settle before process exit or unit test teardown.

---

## 3. Dispatch Timing & Timezone Handling

### 3.1 Eligibility Rule
Eligibility is strictly governed by the server's authoritative clock (`new Date()` / ISO-8601 UTC):
```javascript
dispatchDueAt = new Date(scheduledPickupTime.getTime() - 15 * 60 * 1000);
```
A ride is eligible for automatic dispatch if and only if:
1. `status === 'SCHEDULED'`
2. `bookingType === 'SCHEDULED'`
3. `scheduledPickupTime` is a valid date
4. `scheduledPickupTime.getTime() - 15 * 60 * 1000 <= now.getTime()` (pickup is 15 minutes away or closer)
5. `scheduledPickupTime.getTime() > now.getTime()` (pickup time has not already passed)

### 3.2 Timezone & UTC Consistency
All timestamps (`scheduledPickupTime`, `autoDispatchedAt`, `createdAt`, `updatedAt`) are stored as UTC BSON Dates in MongoDB. Client-supplied local dates in BookRidePage are serialized to ISO-8601 UTC strings before submission. The backend never relies on client clock timestamps for dispatch eligibility.

---

## 4. MongoDB Claim & Concurrency Strategy

### 4.1 Atomic Transition
To prevent race conditions when multiple worker cycles run or in multi-instance horizontal deployments, dispatch uses MongoDB's atomic `findOneAndUpdate`:

```javascript
const updatedRide = await RideRequest.findOneAndUpdate(
  {
    _id: rideId,
    status: RIDE_STATUS.SCHEDULED,
    bookingType: BOOKING_TYPE.SCHEDULED,
    scheduledPickupTime: {
      $lte: thresholdDate,
      $gt: clockDate
    }
  },
  {
    $set: {
      status: RIDE_STATUS.MATCHING,
      autoDispatchedAt: clockDate
    },
    $inc: {
      matchingAttempts: 1
    }
  },
  { new: true }
);
```

### 4.2 Concurrency Properties
- **Mutual Exclusion**: If two worker threads attempt to claim the same ride simultaneously, MongoDB's document-level lock ensures only one update succeeds. The second query fails the `{ status: 'SCHEDULED' }` filter and returns `null`.
- **No Double Matching**: `matchingAttempts` is only incremented when the atomic state transition succeeds. Subsequent worker loops see `status === 'MATCHING'` and skip the document.
- **Terminal Status Immunity**: Cancelled or completed rides will never match `{ status: 'SCHEDULED' }`, preventing resurrection of terminated bookings.

---

## 5. Restart & Missed-Pickup Behavior

### 5.1 Restart Recovery
Because the worker queries MongoDB on every cycle rather than relying on in-memory timers:
- If the server restarts 10 minutes before a scheduled pickup, the worker on its first tick immediately finds the ride (`dispatchDueAt <= now < scheduledPickupTime`) and dispatches it.
- No persisted scheduled rides are lost across process restarts or container recycling.

### 5.2 Missed Pickup Safeguard (Overdue Pending)
If a ride was scheduled for 10:00 AM, but the server was offline or under maintenance from 9:40 AM to 10:05 AM:
- At 10:05 AM, `scheduledPickupTime <= now`.
- The worker filter `{ scheduledPickupTime: { $gt: now } }` **intentionally excludes** the ride from automatic dispatch.
- **Business Rationale**: Automatically dispatching drivers for a pickup time that has already elapsed causes confusion, wasted driver fuel in rural areas, and passenger frustration.
- The ride remains in `SCHEDULED` status in MongoDB.
- In `toSafeObject()` and API responses, `isOverdue: true` and `dispatchState: 'OVERDUE_PENDING'` are computed dynamically.
- The passenger can safely cancel the pending overdue ride without penalty.

---

## 6. Matching Integration & Real-Time Events

### 6.1 Deterministic Driver Notification
Once a ride is claimed into `MATCHING`:
1. `triggerMatchingForRide(rideId)` initiates the eligible-driver query and matching workflow.
2. The ride state transition is emitted via Socket.IO:
   ```javascript
   io.to(`ride:${rideId}`).emit('ride:status', {
     rideId,
     status: 'MATCHING',
     previousStatus: 'SCHEDULED',
     autoDispatched: true,
     timestamp: clockDate.toISOString()
   });
   ```
3. Drivers with active, approved, and matching service areas/vehicle types receive the ride offer.

### 6.2 No Driver Fabrication or Auto-Acceptance
- No mock drivers are generated.
- No auto-acceptance occurs; rides require an authenticated driver to explicitly call `POST /api/drivers/accept-ride`.
- If no drivers are available, the existing retry and recovery limits (`matchingAttempts >= maxAttempts`) safely handle the ride without unconstrained loops.

---

## 7. Passenger API & Frontend UI Changes

### 7.1 Schema & Serializer Updates
- Added `autoDispatchedAt: { type: Date, default: null }` to [`RideRequest.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/models/RideRequest.js).
- `toSafeObject()` computes user-facing dispatch state:
  - If `status === 'SCHEDULED'`:
    - If `scheduledPickupTime < now`: `dispatchState = 'OVERDUE_PENDING'`, `isOverdue = true`
    - Else if `now >= dispatchDueAt`: `dispatchState = 'DISPATCH_DUE'`, `isOverdue = false`
    - Else: `dispatchState = 'UPCOMING'`, `isOverdue = false`
  - Otherwise returns the standard lifecycle status (`MATCHING`, `ACCEPTED`, `COMPLETED`, etc.).

### 7.2 Frontend Booking & History Display
- **Booking Review Box** ([`client/src/pages/BookRidePage.jsx`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/pages/BookRidePage.jsx)):
  Displays notice `#scheduled-review-box`:
  *"Scheduled ride: Driver matching will begin automatically approximately 15 minutes before your scheduled pickup time. Transport is confirmed only after a driver accepts."*
- **Upcoming Ride Notice** ([`client/src/pages/MyRidesPage.jsx`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/pages/MyRidesPage.jsx)):
  Displays badge `#upcoming-dispatch-notice-{id}`:
  *"Matching starts automatically ~15 mins before pickup (driver not yet assigned)"*.
- **Overdue Warning Banner** ([`client/src/pages/MyRidesPage.jsx`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/pages/MyRidesPage.jsx)):
  Displays prominent alert `#overdue-warning-{id}`:
  *"⚠️ Pickup time has passed — this ride is still pending. Driver is not confirmed. You may cancel and book a new ride if needed."*

---

## 8. Verification Results & Regression Testing

### 8.1 Verification Suite: `verify_phase7b2.js`
Executed via `node scripts/verify_phase7b2.js` covering all 33 required criteria:

| Group | Assertion IDs | Description | Result |
|---|---|---|---|
| **Dispatch Timing** | 1–7 | Early ride remains SCHEDULED; threshold matches; in-window processed; late worker recovers; overdue ride remains pending; invalid date rejected; immediate ride excluded | ✅ 7 / 7 PASS |
| **Idempotency & Concurrency** | 8–15 | Repeat cycles do not double-dispatch; concurrent race claims at most once; matchingAttempts not incremented on repeat; cancelled/completed not revived; worker error safety; restart recovery once; no duplicate events | ✅ 8 / 8 PASS |
| **Matching Integration** | 16–21 | Eligible driver matching; no driver reported honestly; vehicle mismatch rejected; rejected driver excluded; recovery limits enforced; no auto-acceptance | ✅ 6 / 6 PASS |
| **Security & Lifecycle** | 22–26 | Worker internal claims guarded; unauthorized passenger blocked (403); driver dispatch blocked (403); cancellation race safety; terminal state guards | ✅ 5 / 5 PASS |
| **Missed Pickup & UI/API** | 27–33 | Overdue ride exposed in API; overdue warning visible; 15m notice visible; driver-confirmed state never fabricated; rural landmarks preserved; fare disclosure intact; health & immediate booking intact | ✅ 7 / 7 PASS |

**Total Suite 7B.2 Result: 33 / 33 PASS (100%)**

### 8.2 Full Platform Regression Results
All test suites across Phases 2 through 7B.2 were executed against MongoDB:

1. `node scripts/verify_phase2.js`: **20 / 20 PASS**
2. `node scripts/verify_phase3.js`: **19 / 19 PASS**
3. `node scripts/verify_phase4.js`: **32 / 32 PASS**
4. `node scripts/verify_phase5.js`: **31 / 31 PASS**
5. `node scripts/verify_phase6.js`: **33 / 33 PASS**
6. `node scripts/verify_rural_foundation.js`: **16 / 16 PASS**
7. `node scripts/verify_phase7a.js`: **25 / 25 PASS**
8. `node scripts/verify_phase7b.js`: **26 / 26 PASS**
9. `node scripts/verify_phase7b1.js`: **30 / 30 PASS**
10. `node scripts/verify_phase7b2.js`: **33 / 33 PASS**

**Cumulative Test Total: 265 / 265 PASS (100% SUCCESS RATE)**

### 8.3 Frontend Build Verification
Executed `npm run build` in `/client`:
```
vite v5.4.14 building for production...
transforming...
✓ 71 modules transformed.
dist/index.html                   0.82 kB │ gzip:  0.42 kB
dist/assets/index-D7Pz9d5g.css   15.42 kB │ gzip:  3.57 kB
dist/assets/index-B_Y7H9Z6.js   239.18 kB │ gzip: 74.22 kB
✓ built in 457ms
```
Zero build warnings, zero errors.

### 8.4 Browser Automated Verification
Interactive browser testing verified:
- Booking scheduled rural ride at future date/time.
- Review box `#scheduled-review-box` correctly displayed the 15-minute matching notice.
- `/my-rides` rendered the scheduled ride card with `#upcoming-dispatch-notice-{id}`.
- Reconciled status correctly without console errors or unhandled promises.
- Recording stored: `phase7b2_ui_verify_1791797700847.webp`
- Screenshot captured: `scheduled_ride_card_dispatch_notice_1791797952919.png`

---

## 9. Deployment Limitations & Architectural Notes

1. **MongoDB Requirement**: Atomic updates rely on MongoDB query atomicity. In sharded multi-cluster environments, queries targeting `_id` remain atomic at the primary document level.
2. **Clock Synchronization (NTP)**: Because dispatch timing evaluates `scheduledPickupTime <= now + 15 min`, server clocks across multiple application instances must be synchronized via NTP to avoid slight eligibility skews.
3. **No Automatic Trip Start**: Automatic dispatch initiates driver matching only. It never begins the trip or transitions beyond `MATCHING` without an authenticated driver explicitly performing the action.

---

## 10. Conclusion & Milestone Status

Phase 7B.2 has achieved all milestone objectives:
- Autonomous 15-minute dispatch is operational and battle-tested.
- Concurrency and idempotency are guaranteed via atomic database operations.
- Missed pickups are handled transparently and safely.
- Zero regressions exist across all prior phases (265 / 265 tests passing).
- Frontend builds cleanly and UI accurately communicates dispatch status to passengers.

Phase 7B.2 is **COMPLETE**. In accordance with instructions, work stops here and awaits review. No Phase 7C or unrelated refactoring has been performed.

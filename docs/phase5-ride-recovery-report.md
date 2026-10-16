# MOVEX — Phase 5 Implementation Report
## Intelligent Ride Recovery & Alternative Mobility

**Document Version:** 1.0.0  
**Date:** 7 October 2026  
**Project:** MOVEX — Smart Integrated Mobility & Logistics Platform  
**Phase:** Phase 5 (Intelligent Ride Recovery & Alternative Mobility)  
**Status:** Verified & Complete  

---

## 1. Problem Addressed

Traditional ride-hailing platforms frequently fail passenger journeys at the first friction point: when a driver declines an offer, when no immediate vehicle is detected in the exact selected class, or when proximity matches exhaust. The passenger is typically greeted with a generic failure notification: *"No drivers available"*, forcing them to repeatedly guess or abandon the platform.

MOVEX addresses the fundamental question:
> **"What happens when the first mobility option fails?"**

Phase 5 introduces the core MOVEX reliability and recovery layer. Rather than treating driver rejection or match failure as a terminal state, MOVEX implements a deterministic, explainable ride recovery engine:
1. Catches initial matching failures and driver rejections.
2. Excludes previously rejected drivers.
3. Automatically re-evaluates remaining eligible fleet candidates with boosted driver reliability weights.
4. If suitable drivers in the requested category are unavailable or configured attempt thresholds are met, the platform formulates structured, data-driven alternative mobility options (`DIFFERENT_VEHICLE`, `RETRY_LATER`, `SCHEDULED_RIDE`, `SHARED_RIDE`) so that the journey can still potentially be completed.

---

## 2. Recovery Architecture

The recovery layer operates as a deterministic rules engine situated above the Phase 4 matching core, preserving existing authentication, vehicle profiling, and atomic transaction semantics.

```
Passenger Requests Ride (REQUESTED)
            ↓
Ride Enters Dispatch (MATCHING)
            ↓
Initial Proximity Matching Attempt (Weight: 60% Prox, 25% Rating, 15% Reliability)
            ↓
Driver Rejection / Driver Offline / No Match
            ↓
Driver Recorded in rejectedDrivers & matchingHistory
            ↓
recoveryService.evaluateRecovery(ride)
            ↓
  ┌────────────────────────────────────────────────────────┐
  │ Are Remaining Eligible Drivers Available in Category?  │
  └────────────────────────────────────────────────────────┘
          │                                  │
         YES                                 NO
          │                                  │
Recovery Candidate Re-Ranking      Generate Data-Driven Alternatives
(Reliability-Boosted Weights:      - DIFFERENT_VEHICLE (verified available)
 35% Rel, 40% Prox, 25% Rating)    - RETRY_LATER (short-interval retry)
          │                        - SCHEDULED_RIDE (advance scheduling info)
Action: RETRY_MATCHING             - SHARED_RIDE (transit corridor pooling info)
                                             │
                                   Action: ALTERNATIVE_OPTIONS / EXHAUSTED
```

### Key Modules:
- **`server/src/config/recoveryConstants.js`**: Central configuration of thresholds (`MAX_MATCHING_ATTEMPTS = 3`, `MAX_RECOVERY_ATTEMPTS = 3`, `MAX_SERVICE_RADIUS_KM = 15.0`), recovery scoring weights, actions, and alternative types.
- **`server/src/services/recoveryService.js`**: Recovery decision engine handling fleet queries, candidate re-ranking, and alternative option formulation.
- **`server/src/services/matchingService.js`**: Enhanced multi-factor ranking supporting dynamic weighting configurations.
- **`server/src/services/rideService.js`**: Rejection flow audit logging and automatic transition into recovery evaluation.
- **`client/src/components/RecoveryOptions.jsx`**: Reusable frontend presentation of data-driven alternatives with honest actions.

---

## 3. Recovery Decision Logic

The recovery engine produces a structured, explainable decision object for every evaluation:

### Case 1: Candidates Available
When eligible drivers remain in the requested category within the 15 km bounding radius:
```json
{
  "action": "RETRY_MATCHING",
  "reason": "Found 1 candidate driver(s) after excluding previous rejections. Prioritizing driver reliability.",
  "candidates": [...],
  "recoveryAttempt": 1
}
```

### Case 2: Category Exhausted but Other Categories Available
When the requested category (e.g. CAB) has 0 eligible drivers, but other categories (e.g. AUTO, BIKE) have active, online drivers within 15 km:
```json
{
  "action": "ALTERNATIVE_OPTIONS",
  "reason": "No available CAB drivers found within 15 km. Found alternative vehicle categories nearby.",
  "alternatives": [
    {
      "type": "DIFFERENT_VEHICLE",
      "title": "Switch to AUTO",
      "category": "AUTO",
      "availableCount": 1,
      "reason": "1 active AUTO driver(s) currently online within 15 km.",
      "actionable": true,
      "actionType": "SWITCH_CATEGORY"
    },
    {
      "type": "RETRY_LATER",
      "title": "Retry in a Few Minutes",
      "reason": "Drivers frequently complete ongoing trips and return to available status. Retrying shortly often secures a ride.",
      "actionable": true,
      "actionType": "RETRY_NOW"
    },
    {
      "type": "SCHEDULED_RIDE",
      "title": "Schedule for Later",
      "reason": "Advance journey scheduling allows fleets to pre-allocate drivers along your planned route.",
      "actionable": false,
      "actionType": "SCHEDULE_INFO"
    }
  ]
}
```

### Case 3: Thresholds Reached
When `recoveryAttempts >= 3` or `matchingAttempts >= 3`:
```json
{
  "action": "EXHAUSTED",
  "reason": "Maximum matching/recovery limit (3) reached. No driver accepted your request.",
  "alternatives": [...]
}
```

---

## 4. Matching & Recovery Scoring

Both initial matching and recovery ranking use deterministic mathematical scoring normalized to a 0–100 scale:

$$\text{ProximityScore} = \max\left(0, 100 \times \left(1 - \frac{d}{R_{\max}}\right)\right)$$
$$\text{RatingScore} = \min\left(100, 100 \times \frac{\text{rating}}{5.0}\right)$$
$$\text{ReliabilityScore} = \min\left(100, 100 \times \left(0.5 \times \text{acceptanceRate} + 0.5 \times (1 - \text{cancellationRate})\right)\right)$$

### Dynamic Weight Transitions:
To prevent secondary rejections during recovery, MOVEX increases the weighting of driver reliability while still respecting distance:

| Factor | Initial Matching Weight | Recovery Attempt Weight | Rationale |
|---|---|---|---|
| **Proximity** | 60% (`0.60`) | 40% (`0.40`) | Decreased slightly to permit more reliable drivers slightly further out |
| **Rating** | 25% (`0.25`) | 25% (`0.25`) | Preserves baseline customer satisfaction quality |
| **Reliability** | 15% (`0.15`) | **35% (`0.35`)** | **More than doubled** to prioritize drivers who accept offers and complete trips |

**Mathematical Determinism:**
- Strictly zero pseudo-random numbers (`Math.random()` is prohibited).
- Deterministic tie-breaking on `driverId.toString().localeCompare(...)`.

---

## 5. Attempt Tracking & Audit Trail

The schema and lifecycle track both numeric counters and structured event logs:

### Numeric Counters:
- `matchingAttempts`: Incremented when entering matching, on driver rejection, and on recovery triggers.
- `recoveryAttempts`: Incremented strictly when recovery is executed after an initial failure.

### Audit History Schema (`matchingHistory`):
```javascript
matchingHistory: [
  {
    driver: ObjectId,        // Driver user reference (optional)
    action: String,          // 'OFFERED', 'REJECTED', 'EXPIRED', 'ACCEPTED', 'RECOVERY_ATTEMPT'
    timestamp: Date,         // ISO timestamp of event
    details: String          // Human-readable audit context
  }
]
```

Every driver rejection and passenger recovery trigger appends an immutable entry to `matchingHistory`, enabling full platform auditability.

---

## 6. Alternative Mobility Recommendations

When no eligible driver is available in the selected category or attempt limits are reached, MOVEX generates data-driven recommendations:

1. **`DIFFERENT_VEHICLE`**:
   - Queries real-time fleet availability for other vehicle categories within 15 km of the pickup.
   - If BIKE or AUTO drivers are online and available, MOVEX recommends switching categories with actual driver counts.
   - If no drivers exist in another category, that category is omitted.
2. **`RETRY_LATER`**:
   - Recommends retrying within a short interval as drivers complete ongoing trips and cycle back to available status.
3. **`SCHEDULED_RIDE`**:
   - Recommends advance booking for predictable driver allocation. Clearly labeled as an informational recommendation.
4. **`SHARED_RIDE`**:
   - Recommends corridor pooling when route distances exceed 5 km. Clearly labeled as an informational recommendation.

---

## 7. APIs

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/rides/:id/recovery` | Passenger (Bearer JWT) | Returns current recovery state, attempt counts, candidate status, and available alternatives. Scoped to ride owner (prevents IDOR). |
| `POST` | `/api/rides/:id/recover` | Passenger (Bearer JWT) | Triggers a controlled deterministic recovery attempt. Re-ranks candidates, increments counters, and enforces attempt limits. |
| `POST` | `/api/driver/rides/:id/reject` | Driver (Bearer JWT) | Rejects ride offer, updates `matchingHistory`, increments `matchingAttempts`, and evaluates recovery state. |

---

## 8. Database Changes

### `RideRequest` Model:
- **`matchingAttempts`**: `Number`, default `0`, indexed.
- **`recoveryAttempts`**: `Number`, default `0`, indexed.
- **`matchingHistory`**: Array of subdocuments containing `driver`, `action`, `timestamp`, `details`.
- Enhanced `toSafeObject()` serializer returning `matchingAttempts` and `recoveryAttempts`.

No destructive schema alterations were made; all existing Phase 1–4 fields and indexes remain intact.

---

## 9. Security & Access Control

- **Strict Identity Scoping:** Both `/api/rides/:id/recovery` and `/api/rides/:id/recover` derive passenger identity exclusively from the verified JWT.
- **IDOR Protection:** Passengers attempting to query or recover rides belonging to another user receive `HTTP 403 Forbidden`.
- **Driver Role Isolation:** Passengers cannot access driver profiles or endpoints (`HTTP 403`). Drivers cannot manipulate passenger recovery counters.
- **State Guardrails:** Recovery cannot be triggered for rides in `REQUESTED`, `ACCEPTED`, or `CANCELLED` status (`HTTP 400`).
- **Finite Attempt Bound:** Enforces `MAX_RECOVERY_ATTEMPTS = 3` and `MAX_MATCHING_ATTEMPTS = 3` to prevent unlimited or denial-of-service retry loops.

---

## 10. Passenger UI

### `BookRidePage.jsx`:
- **State Badges:** Displays active status `STATUS: MATCHING`, matching attempt counter (`Matching Attempt: X/3`), and recovery counter (`Recovery: X/3`).
- **Dynamic Messaging:** Explains recovery progress honestly:
  - *"Finding a suitable CAB driver..."*
  - *"Your first option was unavailable. MOVEX is looking for another option."*
  - *"Re-evaluating remaining eligible fleet candidates with boosted reliability weighting (35% reliability, 40% proximity, 25% rating)."*
- **Action Triggers:** Interactive `[🔄 Re-evaluate Drivers]` button calling the recovery API.
- **Embedded Recovery Panel:** Integrates `RecoveryOptions.jsx` when alternatives are generated.

### `MyRidesPage.jsx`:
- **Attempt Pills:** Displays attempt counters directly on ride history cards (`Attempt X/3 • Rec Y/3`).
- **Expandable Recovery Panel:** Adds `[🛡️ Recovery Options]` button to view alternatives and retry matching directly from the journey history.

---

## 11. Driver UI Impact

- **Clean Exclusions:** Drivers who reject a ride have that ride removed from their available feed immediately.
- **Candidate Handover:** Rejected rides remain in `MATCHING` status, allowing subsequent eligible drivers to see and accept the request.
- **Zero Dash Redesign:** Preserves the Phase 4 Driver Console (`/driver/dashboard`) layout, availability toggle, and location simulator.

---

## 12. Backend Automated Test Suite

A dedicated verification test suite was developed: `server/scripts/verify_phase5.js`.

### Test Results: 31/31 PASSED (100%)

| # | Test Case | Result | Verification Detail |
|---|---|---|---|
| 1 | Recovery service loads | ✅ PASS | `recoveryService` functions imported |
| 2 | Recovery constants are valid | ✅ PASS | Limits and weights defined |
| 3 | Passenger can access own recovery state | ✅ PASS | HTTP 200, state=SEARCHING |
| 4 | Passenger cannot access another passenger's recovery | ✅ PASS | HTTP 403: Forbidden (IDOR prevented) |
| 5 | Unauthenticated recovery request rejected | ✅ PASS | HTTP 401: Authentication required |
| 6 | Ride must be MATCHING for recovery | ✅ PASS | HTTP 400: Cannot trigger from REQUESTED |
| 7 | ACCEPTED ride cannot be recovered | ✅ PASS | HTTP 400: Cannot recover accepted ride |
| 8 | CANCELLED ride cannot be recovered | ✅ PASS | HTTP 400: Cannot recover cancelled ride |
| 9 | Recovery increments attempt counter | ✅ PASS | `recoveryAttempts` = 1 |
| 10 | Matching attempts are tracked | ✅ PASS | `matchingAttempts` = 3 |
| 11 | Rejected drivers are excluded | ✅ PASS | Near driver excluded |
| 12 | Second eligible driver can be selected | ✅ PASS | Far driver is candidate |
| 13 | First rejected driver is not selected again | ✅ PASS | Near driver not in candidates |
| 14 | Reliability-aware ranking works | ✅ PASS | Initial: A=88.93, B=90.65 \| Recovery: A=80.83, B=92.86 |
| 15 | Recovery scoring is deterministic | ✅ PASS | Score1: 96.59 === Score2: 96.59 |
| 16 | No random driver selection | ✅ PASS | Mathematical calculation without `Math.random()` |
| 17 | Recovery limit is enforced | ✅ PASS | 4th attempt HTTP 400: Maximum limit reached |
| 18 | No infinite retry loop | ✅ PASS | Stops at `MAX_RECOVERY_ATTEMPTS = 3` |
| 19 | Alternative options generated when appropriate | ✅ PASS | Count: 4 alternatives returned |
| 20 | Alternatives are based on actual available data | ✅ PASS | Alternatives contain actual vehicle counts |
| 21 | Different vehicle recommendation only when valid | ✅ PASS | Recommends available BIKE / AUTO |
| 22 | Retry-later recommendation works when appropriate | ✅ PASS | Contains RETRY_LATER option |
| 23 | Driver rejection can trigger recovery | ✅ PASS | HTTP 200, action=RETRY_MATCHING |
| 24 | Recovery does not overwrite ACCEPTED ride | ✅ PASS | Status remains ACCEPTED, driver preserved |
| 25 | Passenger ownership remains protected | ✅ PASS | HTTP 403: Unauthorized retry blocked |
| 26 | Driver role restrictions remain intact | ✅ PASS | Passenger blocked from driver profile (HTTP 403) |
| 27 | Invalid JWT rejected | ✅ PASS | HTTP 401: Invalid token |
| 28 | Phase 2 regression passes | ✅ PASS | Auth token and profile verified |
| 29 | Phase 3 regression passes | ✅ PASS | Fare estimation verified |
| 30 | Phase 4 regression passes | ✅ PASS | Driver profile and matching verified |
| 31 | `/api/health` passes | ✅ PASS | HTTP 200 OK |

---

## 13. Frontend Verification

Frontend verification was performed live against the running application:
- **Registration & Login:** Successfully registered new passenger `aditi.p5@movex.test`.
- **Ride Booking Flow:** Quick presets for Indiranagar Metro Station and Whitefield ITPL Gate selected.
- **Matching Display:** Verified active ride card displayed `STATUS: MATCHING`, `Matching Attempt: 1/3`, and recovery message.
- **Recovery Trigger:** Clicked `[🔄 Re-evaluate Drivers]`. UI transitioned into recovery mode:
  - Header updated to: *"Your first option was unavailable. MOVEX is looking for another option."*
  - Matching Attempt updated to `2/3`.
  - Recovery attempt badge appeared: `Recovery: 1/3`.
  - Explanation updated to show boosted reliability weighting.
- **My Rides History:** Verified ride card displayed attempt tracking badges and expandable `[🛡️ Recovery Options]` panel.
- **Production Build:** `npm run build` executed with 0 errors (`dist/assets/index-mcACGXKU.js 352.27 kB`).

---

## 14. Full Regression Test Summary

All verification suites across all completed phases were executed in sequence:

| Suite | File | Tests Run | Result |
|---|---|---|---|
| **Phase 2 Auth & DB** | `server/scripts/verify_phase2.js` | 20 / 20 | **100% PASS** |
| **Phase 3 Passenger Lifecycle** | `server/scripts/verify_phase3.js` | 19 / 19 | **100% PASS** |
| **Phase 4 Driver Matching** | `server/scripts/verify_phase4.js` | 32 / 32 | **100% PASS** |
| **Phase 5 Ride Recovery** | `server/scripts/verify_phase5.js` | 31 / 31 | **100% PASS** |
| **Platform Health Check** | `/api/health` | 1 / 1 | **100% PASS** |
| **Client Production Build** | `npm run build` | Bundle | **0 Errors PASS** |
| **TOTAL VERIFIED TESTS** | | **102 / 102** | **100% PASS** |

---

## 15. Limitations

In accordance with project scope constraints:
1. **Rule-Based Engine:** Phase 5 relies strictly on deterministic scoring formulas and database queries. No AI/ML models or external neural networks are used.
2. **Polling-Based Updates:** Polling at 2.5-second intervals is utilized for status synchronization. WebSockets / Socket.IO are reserved for Phase 6.
3. **Simulated Coordinate Geometry:** Distance calculations utilize the Haversine formula with Bangalore road detour curvature factors (1.25 multiplier) rather than live road routing APIs.
4. **Alternative Mobility Scope:** Recommendations for scheduled and shared travel are advisory only and clearly labeled as suggested future services.

---

## 16. Future Extensions

1. **Phase 6 (Real-Time Communication):** Socket.IO rooms for zero-latency recovery notifications and live telemetry.
2. **Phase 7 (Multi-Modal & Logistics):** Seamless fallback from failed passenger rides to parcel courier capacity sharing.
3. **Phase 11 (Machine Learning Service):** Python + FastAPI microservice evaluating historical acceptance patterns to compute proactive ride confidence scores.

---

## 17. Explicit Scope Statements

- **Phase 5 uses deterministic rule-based recovery.**
- **AI/ML is NOT implemented.**
- **Live GPS / WebSockets are NOT implemented.**
- **Shared ride booking is NOT fully implemented (recommendation only).**
- **Scheduled ride booking is NOT fully implemented (recommendation only).**
- **Alternative options are recommendations based on live fleet data.**

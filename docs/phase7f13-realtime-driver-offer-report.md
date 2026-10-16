# MOVEX Phase 7F.13 — Real-Time Driver Offer Dispatch Report

**Phase:** 7F.13  
**Date:** October 14, 2026  
**Status:** Completed & Fully Verified  
**Scope:** Server-authoritative real-time ride offers, Socket.IO driver targeting, atomic concurrency safety, privacy-preserving schemas, and resilient polling fallback.

---

## 1. Executive Summary

Phase 7F.13 introduces reliable, server-authoritative real-time ride offers for eligible online drivers using MOVEX's authenticated Socket.IO architecture. Prior to this phase, drivers depended primarily on periodic REST polling (`GET /api/driver/rides/available`) to discover passenger ride requests in `MATCHING` status. 

With Phase 7F.13:
- When any ride enters `MATCHING` (immediate booking, passenger recovery retry, or scheduled dispatch worker), candidate drivers are deterministically identified, ranked, and targeted via private Socket.IO driver rooms (`driver:<driverUserId>`).
- Strict customer privacy and security controls ensure passenger phone numbers, full names, and exact pickup GPS coordinates are stripped from offers prior to acceptance.
- Concurrency guarantees ensure multiple tabs or racing drivers cannot produce duplicate assignments (atomic conditional `findOneAndUpdate` yielding HTTP 200 to the sole winner and HTTP 409 to losing requests).
- Revocation events (`driver:offer:revoked`) immediately dismiss offers upon ride cancellation, driver rejection, or assignment to another driver.
- Bounded REST polling fallback is retained on the driver dashboard, guaranteeing zero lost offers if WebSockets disconnect or suffer packet loss.

All 10 automated verification criteria pass with a 100% success rate, alongside zero regressions across all core test suites (Phase 7F.12, Phase 7C, Phase 7B.3, and Phase 6). In addition, browser subagent testing validated live UI state in the active driver console.

---

## 2. Dispatch Architecture & Changes

### 2.1 Architecture Overview

```
                      ┌────────────────────────────────────────┐
                      │ Passenger Requests Ride / Match Event  │
                      └──────────────────┬─────────────────────┘
                                         │
                                         ▼
                     ┌───────────────────────────────────────┐
                     │ Server: rankDriversForRide()          │
                     │  - Role = 'driver', isActive = true   │
                     │  - profile.isAvailable = true         │
                     │  - vehicleCategory matches            │
                     │  - valid GPS within 15 km             │
                     │  - not in ride.rejectedDrivers        │
                     └──────────────────┬────────────────────┘
                                        │
                         ┌──────────────┴──────────────┐
                         │                             │
                         ▼                             ▼
             ┌─────────────────────────┐   ┌─────────────────────────┐
             │ Driver Room: driver:D1  │   │ Driver Room: driver:D2  │
             │   Event: driver:offer   │   │   Event: driver:offer   │
             │ (PII & raw GPS stripped)│   │ (PII & raw GPS stripped)│
             └───────────┬─────────────┘   └───────────┬─────────────┘
                         │                             │
                         ▼                             ▼
                 Driver 1 Dashboard            Driver 2 Dashboard
               (Socket + REST Fallback)      (Socket + REST Fallback)
                         │                             │
                         └──────────────┬──────────────┘
                                        │ Race: First Accept
                                        ▼
                     ┌───────────────────────────────────────┐
                     │ Atomic findOneAndUpdate()             │
                     │  status: MATCHING, matchedDriver: null│
                     └──────────────────┬────────────────────┘
                                        │
                         ┌──────────────┴──────────────┐
                         ▼                             ▼
                 Winner: Driver 1              Loser: Driver 2
                   HTTP 200 OK               HTTP 409 Conflict
                isAvailable = false        Offer Revoked Event
```

### 2.2 Codebase Changes

1. **`server/src/config/socketConstants.js`**:
   - Registered canonical event names:
     - `SERVER_DRIVER_OFFER: 'driver:offer'`
     - `SERVER_DRIVER_OFFER_REVOKED: 'driver:offer:revoked'`

2. **`server/src/socket/index.js`**:
   - Exported `emitDriverOffer(driverUserId, payload)` targeting the authenticated driver's private room `driver:<driverUserId>`.
   - Exported `emitDriverOfferRevoked(driverUserId, payload)` targeting an individual driver room or broadcasting revocation to all drivers when a ride is cancelled or claimed.

3. **`server/src/socket/rideSocket.js`**:
   - In `setupRideSocket`: Authenticated driver sockets automatically join `driver:${userId}` on handshake verification (`socket.user.role === 'driver'`). Unauthorized client-side room subscription requests are prohibited.

4. **`server/src/services/matchingService.js`**:
   - Implemented `dispatchOffersForRide(rideOrId)`:
     - Verifies ride is in `MATCHING` status and unassigned.
     - Invokes `rankDriversForRide(ride)` for server-authoritative candidate discovery.
     - Strips passenger phone, full name, and raw coordinate details for privacy.
     - Emits targeted `driver:offer` events to each candidate driver's private room.
   - Sanitized `getAvailableRidesForDriver`: Omitted raw `latitude` and `longitude` from the available rides feed to align REST with real-time privacy guarantees.

5. **`server/src/services/rideService.js`**:
   - In `transitionRideToMatching`: Dispatches real-time offers to eligible drivers via `dispatchOffersForRide(ride)`.
   - In `acceptRideRequest`: Upon successful assignment, emits `emitDriverOfferRevoked(null, { rideId, reason: 'ACCEPTED_BY_ANOTHER_DRIVER' })` to dismiss offers for all other drivers.
   - In `cancelRideRequest`: Emits `emitDriverOfferRevoked(null, { rideId, reason: 'RIDE_CANCELLED' })`.
   - In `rejectRideRequest`: Emits `emitDriverOfferRevoked(driverUserId, { rideId, reason: 'REJECTED_BY_DRIVER' })`, and triggers `dispatchOffersForRide` if recovery decides `RETRY_MATCHING`.

6. **`server/src/services/scheduledDispatchService.js`**:
   - In `executeMatchingWorkflow`: When an auto-dispatched scheduled ride transitions to `MATCHING`, dispatches real-time offers to eligible candidate drivers via `dispatchOffersForRide(finalRide)`.

7. **`server/src/services/recoveryService.js`**:
   - In `attemptRecovery`: When passenger initiates recovery and the engine decides `RETRY_MATCHING`, redispatches offers to remaining eligible candidates via `dispatchOffersForRide(ride)`.

8. **`client/src/services/socketClient.js`**:
   - Added `SERVER_DRIVER_OFFER` and `SERVER_DRIVER_OFFER_REVOKED` constants.
   - Exported `onDriverOffer(callback)` and `onDriverOfferRevoked(callback)` subscription listeners with automatic cleanup functions.

9. **`client/src/pages/DriverDashboardPage.jsx`**:
   - Subscribed to `onDriverOffer` and `onDriverOfferRevoked` when driver is online (`isAvailable === true`).
   - Integrated live feed deduplication (`ride.id || ride.rideId`).
   - Reconnection triggers authoritative `fetchAvailableRides()` reconciliation.
   - Added live dispatch mode indicator badge (`#driver-feed-dispatch-mode`): `● Real-Time Dispatch` vs `○ REST Polling Fallback`.
   - Maintained bounded 4-second REST polling fallback.

---

## 3. Offer Event Schema & Eligibility Rules

### 3.1 Server-Authoritative Eligibility Rules
An online driver receives a real-time offer if and only if all of the following server-authoritative conditions are satisfied:
1. **Authenticated Driver Role**: `user.role === 'driver'` and `user.isActive === true`.
2. **Driver Availability**: `profile.isAvailable === true`.
3. **Valid Telemetry**: Driver has valid GPS coordinates (`latitude`, `longitude`).
4. **Category Match**: `profile.vehicleCategory === ride.vehicleCategory` (`BIKE`, `AUTO`, or `CAB`).
5. **Geographic Proximity**: Driver is within `MAX_MATCHING_RADIUS_KM` (15 km) of pickup.
6. **No Previous Rejection**: Driver ID is not present in `ride.rejectedDrivers`.
7. **Unassigned Ride State**: `ride.status === 'MATCHING'` and `ride.matchedDriver === null`.

### 3.2 Event Names and Payload Contracts

#### Event: `driver:offer`
- **Channel**: `driver:<driverUserId>` (private room joined only by the authenticated driver).
- **Direction**: Server -> Client
- **Payload Schema**:
```json
{
  "id": "6acf1dc52325fa857fed5247",
  "rideId": "6acf1dc52325fa857fed5247",
  "pickup": {
    "address": "Indiranagar Metro, Bangalore",
    "landmark": "Near Exit B"
  },
  "destination": {
    "address": "MG Road, Bangalore",
    "landmark": "Trinity Circle"
  },
  "vehicleCategory": "BIKE",
  "serviceMode": "CITY",
  "serviceAreaType": "CITY",
  "bookingType": "IMMEDIATE",
  "scheduledPickupTime": null,
  "estimatedDistance": 4.8,
  "estimatedDuration": 15,
  "estimatedFare": 37,
  "status": "MATCHING",
  "distanceToPickupKm": 0.0,
  "matchingScore": 98.5,
  "scoreBreakdown": {
    "proximityScore": 100,
    "ratingScore": 98,
    "reliabilityScore": 95
  },
  "createdAt": "2026-10-14T06:14:29.000Z",
  "expiresAt": "2026-10-14T06:15:29.000Z"
}
```

#### Event: `driver:offer:revoked`
- **Channel**: Broadcast (`io.emit`) or Targeted (`driver:<driverUserId>`).
- **Direction**: Server -> Client
- **Payload Schema**:
```json
{
  "rideId": "6acf1dc52325fa857fed5247",
  "reason": "ACCEPTED_BY_ANOTHER_DRIVER",
  "acceptedBy": "6ac4edeb085b126fd246b0f4"
}
```
*Possible `reason` values:* `ACCEPTED_BY_ANOTHER_DRIVER`, `RIDE_CANCELLED`, `REJECTED_BY_DRIVER`.

---

## 4. Expiry, Rejection, and Recovery Behavior

1. **Offer Expiry Guard**:
   - Offers contain a server-specified `expiresAt` timestamp (60 seconds default matching window).
   - The server never trusts client-side timers. All acceptance attempts validate against current database status (`MATCHING`).
2. **Rejection Consistency**:
   - When a driver rejects an offer (`POST /api/driver/rides/:id/reject`), the server idempotently records their ID in `ride.rejectedDrivers`.
   - The server immediately emits `driver:offer:revoked` to that driver's private room.
   - Any subsequent accept request by that driver is rejected with HTTP 400 (`You previously rejected this ride request and cannot accept it`).
   - If recovery decides `RETRY_MATCHING`, remaining eligible candidate drivers are automatically dispatched real-time offers.
3. **Cancellation Invalidation**:
   - When a ride is cancelled by the passenger, the server atomically transitions status to `CANCELLED` and broadcasts `driver:offer:revoked` across all drivers.
   - Stale accept attempts on a cancelled ride return HTTP 400 (`Ride request cannot be accepted. Current status is CANCELLED`).
4. **Crash Recovery & Restart Protection**:
   - `dispatchOffersForRide` explicitly rejects calls on rides that are not in `MATCHING` status or already have `matchedDriver`.
   - Recovered scheduled rides with expired leases or overdue states do not generate stale or duplicate offers.

---

## 5. Acceptance Concurrency Guarantees

MOVEX enforces atomic concurrency guarantees using MongoDB's atomic `findOneAndUpdate` condition:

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
);
```

### Concurrency Race Scenarios:
- **Two Distinct Drivers Racing**: Exactly one driver's atomic update matches the filter and sets `matchedDriver`. The winning driver receives HTTP 200 and has `profile.isAvailable` set to `false`. The losing driver's update matches 0 documents and returns HTTP 409 Conflict (`This ride request has already been accepted by another driver or is no longer available`).
- **Multiple Tabs for Same Driver**: Both tabs receive the `driver:offer` event simultaneously. When Tab 1 accepts, the ride is assigned and the driver's profile is set to `isAvailable = false`. When Tab 2 attempts to accept, it is rejected with HTTP 409 (or HTTP 400 because `isAvailable` is now false). The driver is assigned exactly once.
- **Race Between Acceptance and Cancellation**: If a passenger cancels while a driver accepts, MongoDB atomically serializes the operations. Exactly one operation transitions the state; the second returns an HTTP 400 conflict error.

---

## 6. Client Experience & Polling Fallback

1. **Live Feed Rendering**:
   - New offers received via `driver:offer` are prepended to `availableRides` with deduplication by `id || rideId`.
   - Real-time revocation events (`driver:offer:revoked`) instantly filter out the revoked ride ID without requiring a page reload.
2. **Reconnection Reconciliation**:
   - When the driver's socket connects or reconnects, `fetchAvailableRides()` is automatically invoked to pull all current valid offers from the database.
3. **Bounded REST Fallback**:
   - A periodic REST polling interval (every 4 seconds) remains active on the driver dashboard while online.
   - If WebSocket connection drops or packet transmission fails, the REST polling fallback guarantees the driver discovers eligible requests.
4. **Offline and Error Handling**:
   - The driver console displays a clear status indicator (`#driver-feed-dispatch-mode`):
     - `● Real-Time Dispatch` when Socket.IO is connected.
     - `○ REST Polling Fallback` when Socket.IO is disconnected or reconnecting.
   - Accept and reject actions operate over authenticated HTTP REST endpoints (`/api/driver/rides/:id/accept` and `/reject`), remaining fully operational even if the WebSocket connection is degraded.

---

## 7. Security and Privacy Considerations

1. **Customer PII Protection (Mandatory Rule)**:
   - Neither real-time offer payloads (`driver:offer`) nor the available rides feed (`GET /api/driver/rides/available`) expose customer phone numbers, full names, or exact pickup GPS coordinates.
   - Pickup and destination objects contain only human-readable landmark and address descriptions (`Indiranagar Metro, Bangalore`).
   - Customer phone numbers and live telemetry are disclosed ONLY after the driver successfully accepts the ride, at which point the driver is the authorized `matchedDriver`.
2. **Unauthorized Subscription Prevention**:
   - Drivers join their private room `driver:<userId>` purely on the server during the authenticated Socket.IO handshake (`jwt.verify`).
   - Sockets cannot join arbitrary rooms through client-side messages.
   - Non-driver accounts (e.g. passengers) are never added to driver offer channels.
3. **Rate Limiting & Authentication**:
   - Handshake authentication verifies `User.isActive === true` and role in MongoDB.
   - All REST endpoints (`/accept`, `/reject`, `/rides/available`) require valid JWT bearer tokens and enforce existing role-based authorization and rate limiters.

---

## 8. Test Commands and Verification Results

### 8.1 Verification Suite Commands

All tests were executed against isolated local test resources:

```bash
# 1. Phase 7F.13 Dedicated Verification Suite (Real-Time Driver Offer Dispatch)
node scripts/verify_phase7f13_realtime_driver_offer.js

# 2. Phase 7F.12 Regression Suite (Real-Time Reliability & Lifecycle Hardening)
node scripts/verify_phase7f12_realtime_reliability.js

# 3. Phase 7C Regression Suite (Scheduled Ride Operations & Lifecycle Reliability)
node scripts/verify_phase7c.js

# 4. Phase 7B.3 Regression Suite (Crash Recovery & Retry Hardening)
node scripts/verify_phase7b3.js

# 5. Phase 6 Regression Suite (Real-Time Tracking & Telemetry)
node scripts/verify_phase6.js

# 6. Production Frontend Build Validation
npm run build (in client/)
```

### 8.2 Detailed Results by Test Category

#### Unit & Integration Tests (`verify_phase7f13_realtime_driver_offer.js`)

| Requirement | Test Scenario | Expected Behavior | Actual Result | Status |
|:---:|:---|:---|:---|:---:|
| **1** | Eligible Driver Receives Offer | Targeted `driver:offer` event emitted with valid schema; customer phone & raw GPS stripped | `rideId=6acf1dc52325fa857fed5247, fare=₹37, sensitiveDataStripped=true` | ✅ PASS |
| **2** | Ineligible & Offline Driver Exclusion | AUTO driver (wrong category) and CAB Busy driver (offline) do not receive CAB offer | `unexpectedOfferReceived=false` | ✅ PASS |
| **3** | Unauthenticated & Unauthorized Protection | Invalid JWT handshake rejected; passenger socket cannot receive driver offers | `unauthRejected=true, passengerReceivedOffer=false` | ✅ PASS |
| **4** | Reconnect / REST Reconciliation | Disconnected driver recovers missed valid offers via `/api/driver/rides/available` | `foundRide=true, coordinatesSanitized=true` | ✅ PASS |
| **5** | Offer Revocation on Cancellation | Passenger cancellation emits `driver:offer:revoked`; stale accept returns HTTP 400 | `offerRevoked=true, reason=RIDE_CANCELLED, acceptStatus=400` | ✅ PASS |
| **6** | Duplicate Sockets / Tabs Handling | 2 sockets for same driver receive offer; first accept 200, duplicate accept rejected | `tab1=200, tab2=400, driverAvailable=false` | ✅ PASS |
| **7** | Concurrent Acceptance Concurrency | 2 drivers race to accept same ride; exactly one 200 OK, other 409 Conflict | `driver1Status=200, driver2Status=409, matchedDriver=6ac4edeb085b126fd246b0f4` | ✅ PASS |
| **8** | Rejection & Recovery Consistency | Driver rejects ride; offer revoked locally; re-accept returns 400; driver excluded | `rejStatus=200, offerRevoked=true, reAcceptStatus=400` | ✅ PASS |
| **9** | Restart & Worker Recovery Safety | Terminal/accepted rides never dispatch offers; cancelled accept rejected | `cancelledReason=RIDE_NOT_MATCHING, acceptedReason=RIDE_NOT_MATCHING` | ✅ PASS |
| **10** | Baseline Regression Intact | Platform health 200; invalid login 401; post-acceptance passenger cancel guard 400 | `healthOk=true, authOk=true, cancelGuardOk=true` | ✅ PASS |

**Phase 7F.13 Suite Total: 10/10 Passed (100.0%)**

#### Historical Regression Suites

| Suite | Focus Area | Total Tests | Passed | Failed |
|:---|:---|:---:|:---:|:---:|
| `verify_phase7f12_realtime_reliability.js` | Reconnect recovery, cancellation consistency, monotonic telemetry | 11 | 11 | 0 |
| `verify_phase7c.js` | Scheduled ride lifecycle, 30m window guard, atomic acceptance race | 33 | 33 | 0 |
| `verify_phase7b3.js` | Crash recovery, 15m window, lease acquisition, audit history | 22 | 22 | 0 |
| `verify_phase6.js` | Room authorization, driver telemetry, status transitions | 33 | 33 | 0 |
| **Total Regressions** | **Core MOVEX Lifecycle & Reliability** | **99** | **99** | **0** |

#### Browser Tests (Browser Subagent Verification)
- **Target URL**: `http://localhost:5173/login` -> `http://localhost:5173/driver/dashboard`
- **Driver**: `driver.bike@movex.test` (Ramesh Bike Pilot, KA01BK1001, BIKE Class)
- **Verified Elements**:
  - Registered vehicle badge correctly displays BIKE class.
  - Live Matching Feed container rendered.
  - `#driver-feed-dispatch-mode` element confirmed active with text: `● Real-Time Dispatch`.
  - Refresh feed button active and operational.
- **Recording & Artifact**: `driver_dashboard_1791958776192.png` captured and verified.

---

## 9. Requirement Classification

| Requirement | Description | Status | Evidence |
|:---|:---|:---:|:---|
| **Task 1: Eligible Driver Targeting** | Target candidate drivers using server-authoritative eligibility, category, availability, and radius rules. | **Implemented** | `server/src/services/matchingService.js` (`rankDriversForRide`, `dispatchOffersForRide`). Verified in Test 1 & 2. |
| **Task 2: Real-Time Offer Delivery** | Deliver private offers via Socket.IO without PII; support multi-tab and reconnection recovery. | **Implemented** | `server/src/socket/index.js` (`emitDriverOffer`), `rideSocket.js`. Verified in Test 1, 3, 4, 6. |
| **Task 3: Offer Expiry & Recovery** | Server-controlled lifecycle; stale offers invalidated; recovery continuation without timer leaks. | **Implemented** | `matchingService.js`, `recoveryService.js`, `rideService.js`. Verified in Test 5, 8, 9. |
| **Task 4: Concurrency-Safe Acceptance** | Atomic conditional acceptance; exactly one winner; 409 conflict responses for losers. | **Implemented** | `rideService.js` (`acceptRideRequest`). Verified in Test 6 & 7. |
| **Task 5: Client Experience & Polling Fallback** | Driver dashboard real-time updates with deduplication, reconnect reconciliation, and bounded REST fallback. | **Implemented** | `client/src/pages/DriverDashboardPage.jsx`, `socketClient.js`. Verified in browser subagent and build. |
| **Task 6: Authorization & Abuse Protection** | Private room joining server-enforced; PII stripped; endpoints independently validate tokens. | **Implemented** | `rideSocket.js`, `matchingService.js`. Verified in Test 1 & 3. |
| **Task 7: Automated Tests** | Unit, integration, and browser verification covering all 10 requirements and regressions. | **Implemented** | `verify_phase7f13_realtime_driver_offer.js` (10/10), 99 regression tests passing, browser subagent. |
| **Task 8: Report** | Comprehensive architecture, schema, concurrency, and risk report. | **Implemented** | `docs/phase7f13-realtime-driver-offer-report.md`. |

---

## 10. Known Limitations and Remaining Production Risks

1. **Single-Node Socket.IO State**:
   - The current Socket.IO architecture uses an in-memory adapter suitable for single-instance deployments. If MOVEX scales horizontally across multiple Render/Node server instances in production, a Redis or MongoDB Socket.IO adapter will be required for multi-node room broadcasts. The existing REST polling fallback protects against this risk in the interim.
2. **Coarse Location Simulation in Development**:
   - In development environments without physical GPS hardware, driver coordinates are updated via preset Bangalore landmarks and the waypoint stepper. Real device GPS integration remains for native mobile driver client phases.
3. **Network Partition Latency**:
   - In poor cellular connectivity conditions, if a driver's socket experiences intermittent connection drops, offers are buffered by the bounded 4-second REST fallback. Drivers will still discover matching requests with a maximum 4-second latency.

---

## 11. Conclusion

MOVEX Phase 7F.13 successfully implements reliable, server-authoritative real-time driver offer dispatch. Drivers receive targeted, privacy-preserving ride offers with millisecond dispatch responsiveness, while the existing deterministic matching rules, atomic concurrency guards, and REST polling recovery mechanisms remain fully preserved and verified.

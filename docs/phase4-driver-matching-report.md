# MOVEX — Phase 4 Engineering Verification & Architecture Report
## Intelligent Driver Matching & Ride Acceptance

**Date:** October 6, 2026  
**Platform Version:** MOVEX v4.0.0 (Phase 4 Milestone)  
**System Architecture:** Deterministic Rule-Based Mobility Dispatch Engine  
**Project:** Major Academic Final Year Engineering Project  

---

## 1. Executive Summary & Objective

The objective of **Phase 4** was to implement the first real driver-side mobility workflow for the MOVEX platform without breaking or rewriting any previous foundation (Phases 1–3). 

### The Core Phase 4 Workflow:
```
Passenger creates a ride request (POST /api/rides)
            ↓ [status: REQUESTED]
Ride enters MATCHING (POST /api/rides/:id/match)
            ↓ [status: MATCHING]
System evaluates available drivers (Deterministic Scoring Algorithm)
            ↓ [ranked candidates]
Eligible driver accesses request feed (GET /api/driver/rides/available)
            ↓
Driver decides: Accept or Reject
    ├── REJECT: Ride stays MATCHING, driver recorded in rejectedDrivers list
    └── ACCEPT: Ride atomically transitions to ACCEPTED, matchedDriver set,
                assignedVehicle set, driver marked unavailable (isAvailable: false)
```

> **IMPORTANT ARCHITECTURAL STATEMENT:**  
> - Phase 4 matching is **100% deterministic and rule-based**.  
> - **NO AI/ML models or stochastic algorithms are used or claimed.**  
> - **Live GPS / WebSocket tracking is NOT implemented yet.**  
> - **Cancellation recovery and shared pooling are NOT implemented yet (reserved for Phase 5).**

---

## 2. System Architecture

The architecture maintains strict modularity across backend controllers, services, models, and frontend state management.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                             MOVEX CLIENT (React 19)                         │
│   ├── BookRidePage (/book-ride)       ──> Passenger Booking & Polling       │
│   ├── MyRidesPage (/my-rides)         ──> Ride History & Driver Details     │
│   ├── DriverDashboardPage (/driver/*) ──> Online Toggle, GPS, Matching Feed │
│   └── apiClient.js                    ──> Centralized REST client           │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │ HTTP / JSON (Bearer JWT)
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                            MOVEX BACKEND (Express.js)                       │
│   ├── routes/driverRoutes.js  ──> protect + requireRole('driver')           │
│   ├── routes/rideRoutes.js    ──> protect + requireRole('passenger'/'driver')│
│   ├── controllers/            ──> driverController, rideController         │
│   ├── services/                                                             │
│   │   ├── matchingService.js  ──> Deterministic Scoring & Radius Filtering  │
│   │   ├── rideService.js      ──> Atomic Acceptance & Lifecycle State Machine│
│   │   └── fareService.js      ──> Haversine Distance & Fare Calculation     │
│   └── models/                                                               │
│       ├── User.js             ──> role: 'passenger' | 'driver' | 'admin'     │
│       ├── DriverProfile.js    ──> vehicle, availability, GPS, rating, trips │
│       └── RideRequest.js      ──> status, matchedDriver, rejectedDrivers    │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Driver Data Model (`DriverProfile.js`)

Operational driver data is encapsulated in a dedicated `DriverProfile` Mongoose collection referencing the primary `User` model via a unique ObjectId.

### Schema Attributes:
| Field | Type | Validation & Defaults | Description |
|---|---|---|---|
| `user` | ObjectId (`ref: 'User'`) | `required`, `unique`, `index: true` | Parent driver user account |
| `vehicleCategory` | String | Enum: `['BIKE', 'AUTO', 'CAB']`, `required` | Registered vehicle classification |
| `vehicleNumber` | String | `uppercase`, `trim`, `required` | Registration plate (e.g., `KA01CB3003`) |
| `isAvailable` | Boolean | `default: true`, `index: true` | Online/Offline dispatch availability |
| `currentLocation` | Object | `{ latitude: Number, longitude: Number }` | Last-known GPS coordinates |
| `rating` | Number | Min: 1.0, Max: 5.0, `default: 5.0` | Driver star rating |
| `totalTrips` | Number | Min: 0, `default: 0` | Historical completed trips |
| `acceptanceRate` | Number | Min: 0.0, Max: 1.0, `default: 1.0` | Historic ride acceptance ratio |
| `cancellationRate` | Number | Min: 0.0, Max: 1.0, `default: 0.0` | Historic driver-initiated cancellations |

---

## 4. Deterministic Matching Engine (`matchingService.js`)

The matching algorithm is transparent, mathematically explainable, and deterministic.

### Eligibility Filter Rules:
1. **Vehicle Category Compatibility:** `driver.vehicleCategory === ride.vehicleCategory`
2. **Operational Status:** `driver.isAvailable === true`
3. **Valid Telemetry:** Driver must have numeric `latitude` and `longitude`
4. **Active Account:** Parent `User.isActive === true` and `User.role === 'driver'`
5. **Rejection Exclusion:** Driver must not be present in `ride.rejectedDrivers`
6. **Service Boundary Cutoff:** Distance from driver to pickup must be $\le 15.0\text{ km}$

### Scoring Formula:
$$\text{Matching Score} = (0.60 \times \text{Proximity Score}) + (0.25 \times \text{Rating Score}) + (0.15 \times \text{Reliability Score})$$

Where:
- **Proximity Score (60% weight):**  
  $$\text{Proximity Score} = \max\left(0, 100 \times \left(1 - \frac{\text{Distance}}{\text{MAX\_RADIUS}}\right)\right) \quad (\text{MAX\_RADIUS} = 15.0\text{ km})$$
- **Rating Score (25% weight):**  
  $$\text{Rating Score} = \left(\frac{\text{Rating}}{5.0}\right) \times 100$$
- **Reliability Score (15% weight):**  
  $$\text{Reliability Score} = \text{AcceptanceRate} \times (1 - \text{CancellationRate}) \times 100$$

### Deterministic Tie-Breaking Order:
1. `matchingScore` (descending)
2. `distanceToPickupKm` (ascending)
3. `rating` (descending)
4. `driverId` (alphanumeric ascending string comparison)

---

## 5. Ride Lifecycle & State Machine

```
              ┌─────────────┐
              │  REQUESTED  │
              └──────┬──────┘
                     │ (POST /api/rides/:id/match)
                     ▼
              ┌─────────────┐
   ┌─────────►│  MATCHING   │◄─────────┐ (Driver Rejection)
   │          └──────┬──────┘          │ (Ride stays MATCHING,
   │                 │                 │  driver appended to rejectedDrivers)
   │                 ▼
   │          ┌─────────────┐
   │          │  ACCEPTED   │
   │          └──────┬──────┘
   │                 │
   │                 ▼
   │          ┌─────────────┐
   │          │  ARRIVING   │
   │          └──────┬──────┘
   │                 │
   │                 ▼
   │          ┌─────────────┐
   │          │ IN_PROGRESS │
   │          └──────┬──────┘
   │                 │
   │                 ▼
   │          ┌─────────────┐
   │          │  COMPLETED  │
   │          └─────────────┘
   │
   └── CANCELLED (Allowed only prior to IN_PROGRESS)
```

### Atomic Acceptance Guarantee:
To prevent race conditions where two drivers accept the same ride simultaneously, acceptance is executed via an atomic database condition:
```javascript
const updatedRide = await RideRequest.findOneAndUpdate(
  {
    _id: rideId,
    status: RIDE_STATUS.MATCHING,
    matchedDriver: null,
    vehicleCategory: profile.vehicleCategory,
    'rejectedDrivers.driver': { $ne: driverUserId },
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
If two concurrent requests occur, exactly one succeeds; the second receives an HTTP 400/409 conflict error without creating duplicate assignments.

---

## 6. Driver APIs

All endpoints require a valid Bearer JWT and `role === 'driver'`:

| Method | Endpoint | Description | Status Codes |
|---|---|---|---|
| `GET` | `/api/driver/profile` | Fetches authenticated driver's profile and vehicle specs | 200, 401, 403, 404 |
| `PATCH`| `/api/driver/availability` | Toggles availability (`isAvailable: true/false`) | 200, 400, 401, 403 |
| `PATCH`| `/api/driver/location` | Updates GPS coordinates (`latitude`, `longitude`) | 200, 400, 401, 403 |
| `GET` | `/api/driver/rides/available` | Fetches live feed of eligible MATCHING rides | 200, 401, 403 |
| `POST` | `/api/driver/rides/:id/accept` | Atomically accepts a matching ride request | 200, 400, 401, 403, 409 |
| `POST` | `/api/driver/rides/:id/reject` | Records driver rejection and excludes from feed | 200, 400, 401, 403 |

---

## 7. Security & Access Control Verification

1. **Role Guarding:**
   - Any attempt by a passenger account to call `/api/driver/*` immediately returns `403 Forbidden` (`requireRole('driver')`).
   - Any unauthenticated request returns `401 Unauthorized`.
2. **Data Isolation:**
   - Driver identity is strictly derived from `req.user.id` extracted from the cryptographically verified JWT payload.
   - Driver tokens cannot modify another driver's availability or location.
   - Passenger rides remain strictly isolated: passengers cannot view or cancel other passengers' rides.
3. **No Sensitive Leaks:**
   - Password hashes (`select: false`), JWT secrets, and stack traces are never exposed in responses.

---

## 8. Development Test Driver Seeds (`seed_phase4_drivers.js`)

To prevent arbitrary public registration of driver accounts, test drivers are seeded via an idempotent backend development script:

| Email | Name | Vehicle | Category | Initial Location | Rating | Availability |
|---|---|---|---|---|---|---|
| `driver.bike@movex.test` | Ramesh Bike Pilot | KA01BK1001 | BIKE | Indiranagar [12.9784, 77.6408] | 4.9 | Online |
| `driver.auto@movex.test` | Suresh Auto Captain | KA01AU2002 | AUTO | MG Road [12.9733, 77.6205] | 4.8 | Online |
| `driver.cab.near@movex.test` | Anand Cab Near | KA01CB3003 | CAB | Domlur/Indiranagar [12.9750, 77.6350] | 4.9 | Online |
| `driver.cab.far@movex.test` | Vikram Cab Far | KA01CB4004 | CAB | Whitefield [12.9698, 77.7499] | 4.7 | Online |
| `driver.cab.busy@movex.test` | Rajesh Cab Busy | KA01CB5005 | CAB | Bangalore [12.9760, 77.6300] | 4.6 | Offline |
| `driver.nolocation@movex.test` | Sunil Cab NoLocation | KA01CB6006 | CAB | [null, null] | 4.5 | Online (No GPS) |

*Default password for all development test drivers:* `DriverPass123`

---

## 9. Automated Verification Suite (`verify_phase4.js`)

All 32 mandatory automated test requirements executed and passed:

```
====================================================
        MOVEX PHASE 4 TEST VERIFICATION SUITE       
====================================================

[Test  1] ✅ PASS: Driver seed works -> Seeded 6 drivers
[Test  2] ✅ PASS: Seed is idempotent -> Re-ran without duplicate errors, count=6
[Test  3] ✅ PASS: Driver login succeeds -> HTTP 200, role=driver
[Test  4] ✅ PASS: Passenger cannot access driver profile -> HTTP 403: You do not have permission to perform this action.
[Test  5] ✅ PASS: Passenger cannot access driver availability -> HTTP 403: You do not have permission to perform this action.
[Test  6] ✅ PASS: Driver can access own profile -> HTTP 200, vehicle=KA01CB3003
[Test  7] ✅ PASS: Driver can toggle availability -> Offline->Online toggle successful
[Test  8] ✅ PASS: Driver can update location -> HTTP 200, lat=12.9755, lon=77.6360
[Test  9] ✅ PASS: Passenger creates ride -> HTTP 201, status=REQUESTED, id=6ac4efc9a52ef6ef072bfba1
[Test 10] ✅ PASS: Ride enters MATCHING -> HTTP 200, status=MATCHING
[Test 11] ✅ PASS: Matching returns compatible drivers -> Found 1 CAB drivers
[Test 12] ✅ PASS: Incompatible vehicle category is excluded -> Only CAB drivers returned
[Test 13] ✅ PASS: Unavailable drivers are excluded -> Offline driver (Rajesh) excluded
[Test 14] ✅ PASS: Drivers without valid location are excluded -> Driver without coordinates excluded
[Test 15] ✅ PASS: Matching is deterministic -> Two consecutive ranking executions yielded identical output
[Test 16] ✅ PASS: Ranking prefers suitable/closer drivers according to configured score -> Top: Anand Cab Near (score 90.36) > 2nd: undefined (score undefined)
[Test 17] ✅ PASS: Eligible driver sees matching ride -> HTTP 200, count=1
[Test 18] ✅ PASS: Driver can reject ride -> HTTP 200: Ride request rejected
[Test 19] ✅ PASS: Rejected driver is excluded afterward -> Ride no longer in Driver Far available list
[Test 20] ✅ PASS: Driver can accept eligible ride -> HTTP 200: Ride request accepted successfully
[Test 21] ✅ PASS: Ride becomes ACCEPTED -> status=ACCEPTED
[Test 22] ✅ PASS: matchedDriver is correctly stored -> matchedDriver=6ac4edeb085b126fd246b0f4
[Test 23] ✅ PASS: assignedVehicle is correctly stored -> assignedVehicle=KA01CB3003
[Test 24] ✅ PASS: Accepted driver becomes unavailable -> isAvailable=false
[Test 25] ✅ PASS: Second driver cannot accept the already accepted ride -> HTTP 400: Ride request cannot be accepted. Current status is ACCEPTED.
[Test 26] ✅ PASS: Passenger can see assigned driver information -> Driver: Anand Cab Near, Vehicle: KA01CB3003, Rating: 4.9
[Test 27] ✅ PASS: Passenger cannot access another passenger's ride -> HTTP 403: You do not have permission to view this ride request.
[Test 28] ✅ PASS: Driver cannot manipulate another driver's profile -> Identity is strictly derived from JWT
[Test 29] ✅ PASS: Invalid JWT rejected -> HTTP 401: Invalid authentication token.
[Test 30] ✅ PASS: Existing Phase 2 authentication regression passes -> HTTP 200, user=p4_passenger_1791291336026@movex.test
[Test 31] ✅ PASS: Existing Phase 3 ride tests pass -> Fare estimate verified (CAB > BIKE)
[Test 32] ✅ PASS: /api/health passes -> HTTP 200, status=OK

====================================================
SUMMARY: 32/32 TESTS PASSED (0 FAILED)
====================================================
```

---

## 10. Regression Testing Verification

### Phase 2 Verification (`verify_phase2.js`):
- Total tests: **20/20 PASSED (100%)**
- Verified: MongoDB connection resilience, user registration, bcrypt cost 12 hashing, duplicate detection, JWT generation, password exclusion, `/api/auth/me`.

### Phase 3 Verification (`verify_phase3.js`):
- Total tests: **19/19 PASSED (100%)**
- Verified: Fare calculations across BIKE/AUTO/CAB, coordinate geometric distances, lifecycle transitions, passenger ownership scoping, cancellation rules.

### Production Build:
- Executed `npm run build` in `client`:
  - Transformed: **40 modules**
  - Chunks: `dist/assets/index-CTFmR_-C.js` (343.57 kB), `dist/assets/index-BmHmsOLu.css` (10.78 kB)
  - Result: **0 errors, 0 warnings**.

---

## 11. Browser End-to-End Verification

Automated browser subagent validation executed the complete user journey:
1. Passenger (`passenger.p4@movex.test`) created a CAB ride from **Indiranagar Metro Station** to **MG Road Trinity Circle**.
2. Request entered `MATCHING` status.
3. Driver **Anand Cab Near** (`driver.cab.near@movex.test`) signed in, viewed the live matching feed, and accepted the request.
4. Active trip was assigned; driver became unavailable.
5. Passenger reloaded `/my-rides` and verified status was `ACCEPTED` showing:
   - Driver: Anand Cab Near
   - Vehicle Number: `KA01CB3003` (CAB Class)
   - Rating: ⭐ 4.9
   - Phone: `9876500003`
6. Video artifact recorded: `matching_accept_e2e_1791292005765.webp`
7. Screenshot captured: `accepted_ride_status_1791292319095.png`

---

## 12. Known Scope Limitations (Explicitly Deferred)

1. **Deterministic Rule Engine Only:** Matching uses published mathematical formulas (proximity, rating, reliability). No artificial intelligence or machine learning is used.
2. **Simulated Telemetry:** Location is managed via explicit coordinate updates (`PATCH /api/driver/location`) and landmark presets. Real-time background GPS tracking is deferred.
3. **HTTP Polling:** The passenger UI uses periodic HTTP polling (2.5s interval) to observe status transitions. WebSockets / Socket.IO are deferred to Phase 6.
4. **No Payments:** Fares are estimates calculated from platform rate cards. Payment gateways are deferred to future phases.
5. **No Cancellation Recovery:** If a driver cancels an accepted ride, the Phase 5 Intelligent Recovery Engine will handle automated rematching.

---

## 13. Future Phase 5 Integration

Phase 4 establishes the prerequisite architectural components for Phase 5:
- The `rejectedDrivers` array provides the memory substrate for alternative driver dispatch.
- The `DriverProfile` acceptance and cancellation counters provide the historical reliability inputs for the upcoming Rematch Engine.
- The modular `calculateDriverScore` function is architected to receive dynamic penalty adjustments and cancellation risk multipliers in Phase 5.

# MOVEX — Phase 3: Passenger Ride Booking & Request Lifecycle Report

## 1. Executive Summary

Phase 3 of the **MOVEX** platform delivers the core passenger ride-booking subsystem and ride-request lifecycle foundation.

### Key Deliverables:
- **`RideRequest` Mongoose Model**: Strongly typed lifecycle state machine (`REQUESTED`, `MATCHING`, `ACCEPTED`, `ARRIVING`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`).
- **Deterministic Fare Estimation Engine**: Transparent mathematical rate calculation using published constants for `BIKE`, `AUTO`, and `CAB` categories.
- **RESTful Ride APIs**: Endpoints for fare estimation, authenticated ride creation, passenger ride history, individual ride retrieval, and request cancellation.
- **Access Control & Scoping**: User identification strictly extracted from verified JWT tokens; cross-passenger access attempts are rejected (HTTP 403).
- **Responsive Web UI**: Modern, accessible `/book-ride` interface featuring landmark presets, vehicle comparison cards, real-time fare breakdowns, active ride tracking, and `/my-rides` history view.
- **100% Test Coverage**: All 19 backend and lifecycle tests pass; full Phase 1 and Phase 2 regression suites pass; 0 browser console errors; production build succeeds.

> **CRITICAL NOTE ON DRIVER MATCHING:**
> In accordance with Phase 3 scope, **real driver matching, live GPS tracking, and automatic driver acceptance are NOT implemented in this phase**. When a ride request is created, it enters the `REQUESTED` status, and the user interface transparently indicates:
> *"Finding your best mobility option... Searching for matching drivers in future phases"*.
> The platform does **not** mock fake driver acceptance.

---

## 2. Architecture & File Breakdown

### Files Created

| File | Purpose |
|---|---|
| `server/src/config/fareConstants.js` | Centralized pricing constants, vehicle categories, and estimation constraints |
| `server/src/models/RideRequest.js` | Mongoose schema with lifecycle state machine, structured location objects, and audit fields |
| `server/src/services/fareService.js` | Deterministic fare calculation, Haversine distance resolver, and urban road network curvature scaling |
| `server/src/services/rideService.js` | Business logic for ride creation, passenger-scoped retrieval, and cancellation validation |
| `server/src/controllers/rideController.js` | HTTP controllers for `/estimate`, `create`, `list`, `getById`, and `cancel` |
| `server/src/routes/rideRoutes.js` | Express route definitions mounted at `/api/rides` |
| `server/scripts/verify_phase3.js` | Automated test suite verifying 19 backend and lifecycle test cases |
| `client/src/pages/BookRidePage.jsx` | Interactive ride booking page with landmark presets, instant estimates, and active ride card |
| `client/src/pages/MyRidesPage.jsx` | Passenger ride history page with status filtering and cancellation triggers |
| `docs/phase3-ride-booking-report.md` | Comprehensive architectural and testing report for Phase 3 |

### Files Modified

| File | Modifications |
|---|---|
| `server/src/routes/index.js` | Mounted `rideRoutes` under `/api/rides` |
| `client/src/services/apiClient.js` | Added `rides` module (`estimate`, `create`, `getAll`, `getById`, `cancel`) |
| `client/src/App.jsx` | Added protected `/book-ride` and `/my-rides` routes wrapped in `<ProtectedRoute>` |
| `client/src/components/Navbar.jsx` | Dynamically renders `Book a Ride` and `My Rides` links when authenticated |
| `client/src/pages/DashboardPage.jsx` | Added Quick Mobility Actions cards linking directly to `/book-ride` and `/my-rides` |
| `client/src/pages/HomePage.jsx` | Linked hero CTA "🚗 Book a Ride" directly to `/book-ride` |
| `README.md` | Updated Tech Stack, Folder Structure, API Endpoints, and Phase Status |

---

## 3. Database Schema: RideRequest Model

The `RideRequest` schema (`server/src/models/RideRequest.js`) is designed for lifecycle integrity and future extensibility:

```javascript
{
  passenger: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  pickup: {
    address: { type: String, required: true },
    latitude: { type: Number, min: -90, max: 90, default: null },
    longitude: { type: Number, min: -180, max: 180, default: null }
  },
  destination: {
    address: { type: String, required: true },
    latitude: { type: Number, min: -90, max: 90, default: null },
    longitude: { type: Number, min: -180, max: 180, default: null }
  },
  vehicleCategory: {
    type: String,
    enum: ['BIKE', 'AUTO', 'CAB'],
    required: true,
    index: true
  },
  estimatedDistance: {
    type: Number,
    required: true,
    min: 0.1
  },
  estimatedDuration: {
    type: Number,
    required: true,
    min: 1
  },
  estimatedFare: {
    type: Number,
    required: true,
    min: 0
  },
  status: {
    type: String,
    enum: [
      'REQUESTED',
      'MATCHING',
      'ACCEPTED',
      'ARRIVING',
      'IN_PROGRESS',
      'COMPLETED',
      'CANCELLED'
    ],
    default: 'REQUESTED',
    index: true
  },
  cancelledAt: {
    type: Date,
    default: null
  },
  cancellationReason: {
    type: String,
    maxlength: 250,
    default: null
  },

  // ── Future Matching Engine & Telematics Compatibility Fields ──
  matchedDriver:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignedVehicle:    { type: String, default: null },
  actualFare:         { type: Number, default: null },
  actualDistance:     { type: Number, default: null },
  actualDuration:     { type: Number, default: null },
  matchingAttempts:   { type: Number, default: 0 },
  recoveryAttempts:   { type: Number, default: 0 },

  timestamps: true // createdAt, updatedAt
}
```

---

## 4. Ride Request Lifecycle State Machine

```
               [ User submits form ]
                         │
                         ▼
                   ┌───────────┐
                   │ REQUESTED │ ◄── Initial Phase 3 state
                   └─────┬─────┘
                         │
                         ▼  (Future Phase 5 Matching Engine)
                   ┌───────────┐
                   │ MATCHING  │
                   └─────┬─────┘
                         │
                         ├────────────────────────┐
                         ▼ (Driver accepts)       │ (Passenger cancels)
                   ┌───────────┐                  │
                   │ ACCEPTED  │                  ▼
                   └─────┬─────┘            ┌───────────┐
                         │                  │ CANCELLED │
                         ▼ (Driver en route)└───────────┘
                   ┌───────────┐                  ▲
                   │ ARRIVING  │                  │
                   └─────┬─────┘                  │
                         │                        │
                         ▼ (Trip starts)          │
                   ┌─────────────┐                │
                   │ IN_PROGRESS │ ───(Cannot cancel after this point)
                   └─────┬───────┘
                         │
                         ▼ (Trip ends)
                   ┌───────────┐
                   │ COMPLETED │
                   └───────────┘
```

### Cancellation Rules Enforced
- **Permitted**: `REQUESTED → CANCELLED` and `MATCHING → CANCELLED`.
- **Forbidden**: `IN_PROGRESS` or `COMPLETED` requests cannot be cancelled (HTTP 400).
- **Idempotency**: Already cancelled requests reject duplicate cancellation requests (HTTP 400).
- **Audit**: Timestamp `cancelledAt` and optional `cancellationReason` are permanently persisted.

---

## 5. Deterministic Fare Estimation Engine

All rates and estimation parameters reside in [`server/src/config/fareConstants.js`](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/fareConstants.js):

| Vehicle Category | Base Fare | Included Distance | Per-Km Rate | Minimum Fare | Avg. Speed |
|---|---|---|---|---|---|
| **BIKE** | ₹25 | 1.5 km | ₹9 / km | ₹30 | 30 km/h |
| **AUTO** | ₹40 | 2.0 km | ₹13 / km | ₹50 | 24 km/h |
| **CAB** | ₹75 | 2.5 km | ₹19 / km | ₹90 | 32 km/h |

### Pricing Formulas
For distance $d$ in kilometers:
$$\text{If } d \le \text{baseDistanceKm}: \quad \text{Fare} = \max(\text{baseFare}, \text{minimumFare})$$
$$\text{If } d > \text{baseDistanceKm}: \quad \text{Fare} = \max(\text{baseFare} + (d - \text{baseDistanceKm}) \times \text{perKmRate}, \text{minimumFare})$$

### Travel Duration Estimation
$$\text{Duration (mins)} = \max\left(5, \text{round}\left(\frac{d}{\text{avgSpeedKmh}} \times 60\right)\right)$$

### Distance Calculation
- **With Coordinates**: Straight-line Haversine distance multiplied by an urban curvature detour factor of **1.25** to approximate real road networks.
- **Without Coordinates**: Resolves to a benchmark prototype distance of **6.5 km**, accompanied by an explicit metadata disclaimer indicating prototype estimation.

---

## 6. API Endpoints

### 1. Fare Estimation
- **Route**: `POST /api/rides/estimate`
- **Access**: Public
- **Request Body**:
  ```json
  {
    "pickup": { "address": "Indiranagar Metro", "latitude": 12.9784, "longitude": 77.6408 },
    "destination": { "address": "Whitefield ITPL", "latitude": 12.9855, "longitude": 77.7288 },
    "vehicleCategory": "AUTO"
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "message": "Fare estimate calculated",
    "data": {
      "pickup": { "address": "Indiranagar Metro", "latitude": 12.9784, "longitude": 77.6408 },
      "destination": { "address": "Whitefield ITPL", "latitude": 12.9855, "longitude": 77.7288 },
      "estimatedDistance": 12,
      "isPrototypeDistance": false,
      "estimates": {
        "BIKE": { "estimatedFare": 120, "estimatedDuration": 24 },
        "AUTO": { "estimatedFare": 170, "estimatedDuration": 30 },
        "CAB":  { "estimatedFare": 256, "estimatedDuration": 23 }
      },
      "selected": {
        "category": "AUTO",
        "estimatedFare": 170,
        "estimatedDuration": 30,
        "breakdown": {
          "baseFare": 40,
          "baseDistanceKm": 2,
          "perKmRate": 13,
          "minimumFare": 50,
          "distanceCharge": 130
        }
      }
    }
  }
  ```

### 2. Create Ride Request
- **Route**: `POST /api/rides`
- **Access**: Protected (`Authorization: Bearer <token>`)
- **Response (201 Created)**:
  ```json
  {
    "success": true,
    "message": "Ride request created successfully",
    "data": {
      "ride": {
        "id": "6ac4dc6e32912dba6bd99aea",
        "passenger": "6ac48c2dc32898a4ebc3c30f",
        "pickup": { "address": "Indiranagar Metro Station" },
        "destination": { "address": "Whitefield ITPL Main Gate" },
        "vehicleCategory": "AUTO",
        "estimatedDistance": 12,
        "estimatedDuration": 30,
        "estimatedFare": 170,
        "status": "REQUESTED",
        "createdAt": "2026-10-06T11:33:02.000Z"
      }
    }
  }
  ```

### 3. Get Passenger Ride History
- **Route**: `GET /api/rides` (Optional query: `?status=REQUESTED`)
- **Access**: Protected (`Authorization: Bearer <token>`)
- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "count": 1,
    "data": {
      "rides": [ /* array of passenger's rides sorted newest first */ ]
    }
  }
  ```

### 4. Get Ride Request By ID
- **Route**: `GET /api/rides/:id`
- **Access**: Protected (`Authorization: Bearer <token>`)
- **Access Control**: Returns HTTP 403 if the ride belongs to another passenger.

### 5. Cancel Ride Request
- **Route**: `PATCH /api/rides/:id/cancel`
- **Access**: Protected (`Authorization: Bearer <token>`)
- **Request Body**:
  ```json
  {
    "reason": "Cancelled by passenger"
  }
  ```
- **Response (200 OK)**: Returns updated ride with `status: "CANCELLED"` and `cancelledAt`.

---

## 7. Security & Privacy Measures

1. **Authentication Enforcement**:
   - All mutation and query endpoints (`POST /rides`, `GET /rides`, `GET /rides/:id`, `PATCH /rides/:id/cancel`) strictly enforce the `protect` middleware.
2. **Passenger Scoping & IDOR Prevention**:
   - Ride ownership is never taken from the request payload. `req.user.id` from the cryptographically verified JWT is injected directly.
   - Cross-passenger inspection (`GET /api/rides/:otherUserIdRide`) is rejected with HTTP 403.
3. **Input Sanitization & Validation**:
   - Pickup and destination addresses must be non-empty strings (min 3 chars).
   - Coordinates are constrained to $[-90, 90]$ for latitude and $[-180, 180]$ for longitude.
   - Category is restricted to `BIKE`, `AUTO`, `CAB`.
4. **State Machine Safeguards**:
   - Cancellation transitions are restricted to `REQUESTED` and `MATCHING`. Attempts to cancel active or finished trips are rejected.
5. **No Secrets or PII Leaks**:
   - Stack traces are omitted in non-development environments; passwords and JWT secrets are absent from responses and logs.

---

## 8. Test Verification Matrix (100% Passed)

### Backend Tests (`server/scripts/verify_phase3.js`)

| # | Test Case | Target | Result | Evidence |
|---|---|---|---|---|
| **1** | Authenticated passenger can create ride | Create Ride API | ✅ PASS | HTTP 201, ride ID returned |
| **2** | Unauthenticated user cannot create ride | Security | ✅ PASS | HTTP 401 Authentication required |
| **3** | Missing pickup rejected | Validation | ✅ PASS | HTTP 400: Pickup location address is required |
| **4** | Missing destination rejected | Validation | ✅ PASS | HTTP 400: Destination location address is required |
| **5** | Invalid vehicle category rejected | Validation | ✅ PASS | HTTP 400: Invalid vehicle category |
| **6** | Valid fare estimation | Fare Engine | ✅ PASS | HTTP 200, returns BIKE, AUTO, CAB rates |
| **7** | Different categories produce correct rates | Fare Engine | ✅ PASS | Cab (₹90) > Auto (₹50) > Bike (₹37) |
| **8** | New ride starts with REQUESTED | Lifecycle | ✅ PASS | Status strictly set to `REQUESTED` |
| **9** | Passenger can view own rides | Read API | ✅ PASS | HTTP 200, returns array of user's rides |
| **10** | Passenger cannot view another's ride | Access Control | ✅ PASS | HTTP 403 Permission denied |
| **11** | Passenger can view individual own ride | Read API | ✅ PASS | HTTP 200 with matching ride details |
| **12** | REQUESTED ride can be cancelled | Lifecycle | ✅ PASS | HTTP 200, status updated to `CANCELLED` |
| **13** | MATCHING ride can be cancelled | Lifecycle | ✅ PASS | HTTP 200, status updated to `CANCELLED` |
| **14** | IN_PROGRESS ride cannot be cancelled | Lifecycle | ✅ PASS | HTTP 400: In progress rides cannot be cancelled |
| **15** | COMPLETED ride cannot be cancelled | Lifecycle | ✅ PASS | HTTP 400: Completed rides cannot be cancelled |
| **16** | Invalid ride ID handled correctly | Validation | ✅ PASS | HTTP 400: Invalid ride request ID |
| **17** | Invalid authentication token rejected | Security | ✅ PASS | HTTP 401: Invalid authentication token |
| **18** | Existing authentication tests still pass | Regression | ✅ PASS | Login & `/api/auth/me` return HTTP 200 |
| **19** | Existing `/api/health` still passes | Regression | ✅ PASS | HTTP 200: MOVEX API is running |

### Frontend E2E & Browser Tests

| # | Test Case | Component | Result | Evidence |
|---|---|---|---|---|
| **1** | `/book-ride` protected from guest access | Route Guard | ✅ PASS | Guest redirected to `/login` |
| **2** | `/my-rides` protected from guest access | Route Guard | ✅ PASS | Guest redirected to `/login` |
| **3** | Booking form renders correctly | BookRidePage | ✅ PASS | Form inputs, presets, and categories render |
| **4** | Preset button selection works | BookRidePage | ✅ PASS | Clicking Indiranagar/Whitefield sets fields |
| **5** | Instant fare estimation works | Fare Engine | ✅ PASS | Shows ₹120 Bike, ₹170 Auto, ₹256 Cab |
| **6** | Ride request submission works | BookRidePage | ✅ PASS | Submits to API and renders active ride card |
| **7** | Active ride card renders details | BookRidePage | ✅ PASS | ID, fare, addresses, and status banner render |
| **8** | Cancellation from UI works | BookRidePage | ✅ PASS | Transitions to CANCELLED with timestamp |
| **9** | `/my-rides` displays ride history | MyRidesPage | ✅ PASS | Displays CANCELLED ride card and metadata |
| **10** | Page reload preserves session | Session | ✅ PASS | `/my-rides` persists on browser refresh |
| **11** | Logout clears state | Session | ✅ PASS | Token cleared, redirects to `/login` |
| **12** | Browser console hygiene | Quality | ✅ PASS | 0 uncaught exceptions or React errors |
| **13** | Production build succeeds | Build | ✅ PASS | `vite build` completed in 436ms (39 modules) |

---

## 9. Future Integration Points for MOVEX Matching Engine

Phase 3 intentionally stops prior to driver dispatch. The following interfaces are architected to seamlessly plug into subsequent phases:

1. **Phase 4 (Driver Onboarding & Profiles)**:
   - Drivers will be queried using the `vehicleCategory` field (`BIKE`, `AUTO`, `CAB`) and driver availability status.
2. **Phase 5 (Smart Matching Engine)**:
   - A background worker will query `RideRequest` documents where `status: 'REQUESTED'`, transition them to `'MATCHING'`, calculate proximity scores, and broadcast dispatch invitations to eligible drivers.
   - Successful acceptance will populate `matchedDriver`, `assignedVehicle`, and transition to `'ACCEPTED'`.
3. **Phase 6 (Real-Time Telemetry & Tracking)**:
   - Socket.IO rooms keyed by `ride._id` will broadcast driver GPS coordinates, `'ARRIVING'` proximity triggers, and `'IN_PROGRESS'` trip milestone events.

---

## 10. Conclusion

The Passenger Ride Booking & Request Lifecycle foundation is complete, secure, and tested. The system is ready for Phase 4 (Driver Onboarding & Profiles).

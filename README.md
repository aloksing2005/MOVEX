# MOVEX — Smart Integrated Mobility & Logistics Platform

> **"Don't just find a driver. Find a reliable way to complete the journey."**

MOVEX is a smart, reliable, and inclusive mobility and logistics web platform built as a major academic engineering project. It is designed to address real-world transportation challenges — from urban ride-booking to rural connectivity and last-mile parcel delivery.

---

## 1. Project Vision

MOVEX bridges the gap between passengers, drivers, and logistics providers with a platform built around **reliability, transparency, and inclusivity**.

Core principle:
> _"Don't Wait for a Ride. Count on One."_

The platform is designed to scale from individual ride booking to a full mobility ecosystem — supporting rural and small-town users, drivers, logistics operators, and fleet administrators.

---

## 2. Technology Stack

| Layer | Technology | Status |
|---|---|---|
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, React Router v7 | ✅ Active |
| **Backend** | Node.js v22, Express.js v4 | ✅ Active |
| **Database** | MongoDB (v8+) + Mongoose (v9+) | ✅ Active |
| **Auth** | JWT (jsonwebtoken) + bcryptjs (salt cost 12) | ✅ Active |
| **Ride Lifecycle**| Deterministic Fare Engine + RideRequest state machine | ✅ Active |
| **Driver Engine** | DriverProfile + Deterministic Rule-Based Matching | ✅ Active (Phase 4) |
| **Recovery Engine**| Intelligent Rule-Based Ride Recovery & Alternative Mobility | ✅ Active (Phase 5) |
| **Real-time** | Socket.IO (telemetry & live status rooms) | ✅ Active (Phase 6) |
| **ML Service** | Python + FastAPI | ⏳ Future phase |
| **Maps** | Maps API | ⏳ Future phase |
| **Payments** | Payment Gateway | ⏳ Future phase |

---

## 3. Folder Structure

```
MOVEX/
│
├── client/                          # React + Vite frontend
│   ├── src/
│   │   ├── assets/                  # Static assets
│   │   ├── components/              # Reusable UI components
│   │   │   ├── Navbar.jsx           # Auth-aware navigation bar
│   │   │   ├── Footer.jsx
│   │   │   ├── ProtectedRoute.jsx   # Route guard (redirects unauthenticated to /login)
│   │   │   ├── RecoveryOptions.jsx  # Phase 5 alternative mobility & recovery options
│   │   │   └── ApiStatusBadge.jsx
│   │   ├── context/
│   │   │   └── AuthContext.jsx      # React Context for auth state & persistence
│   │   ├── hooks/                   # Custom React hooks
│   │   │   └── useApiHealth.js
│   │   ├── layouts/                 # Page layout wrappers
│   │   │   └── MainLayout.jsx
│   │   ├── pages/                   # Route-level page components
│   │   │   ├── HomePage.jsx
│   │   │   ├── LoginPage.jsx        # Login form with validation & error handling
│   │   │   ├── RegisterPage.jsx     # Registration form (passengers)
│   │   │   ├── DashboardPage.jsx    # User dashboard (profile & mobility quick actions)
│   │   │   ├── BookRidePage.jsx     # Ride booking form, live fare estimates, recovery card
│   │   │   ├── MyRidesPage.jsx      # Ride request history & recovery action panel
│   │   │   ├── DriverDashboardPage.jsx # Driver portal (online toggle, live feed, accept/reject)
│   │   │   └── NotFoundPage.jsx
│   │   ├── services/                # API client service layer
│   │   │   ├── apiClient.js         # Central HTTP client (auth + rides + driver endpoints)
│   │   │   └── socketClient.js      # Phase 6 singleton Socket.IO client & event subscriber
│   │   ├── utils/                   # Shared utility functions
│   │   ├── App.jsx                  # Root router
│   │   ├── main.jsx                 # React entry point wrapped with AuthProvider
│   │   └── index.css                # Global styles & design tokens
│   ├── index.html
│   ├── vite.config.js               # Dev server with /api proxy to backend
│   └── package.json
│
├── server/                          # Express.js backend
│   ├── scripts/
│   │   ├── seed_phase4_drivers.js   # Deterministic driver fleet seed script
│   │   ├── verify_phase2.js         # Phase 2 test verification suite (20 tests)
│   │   ├── verify_phase3.js         # Phase 3 test verification suite (19 tests)
│   │   ├── verify_phase4.js         # Phase 4 test verification suite (32 tests)
│   │   ├── verify_phase5.js         # Phase 5 test verification suite (31 tests)
│   │   └── verify_phase6.js         # Phase 6 test verification suite (33 tests)
│   ├── src/
│   │   ├── config/
│   │   │   ├── db.js                # MongoDB connection manager (Mongoose)
│   │   │   ├── env.js               # Centralised environment config & validation
│   │   │   ├── fareConstants.js     # Pricing rates, vehicle categories & limits
│   │   │   ├── matchingConstants.js # Initial matching weights & service limits
│   │   │   ├── recoveryConstants.js # Recovery weights, attempt limits & alternative types
│   │   │   └── socketConstants.js   # Phase 6 socket events, throttle rates & transitions
│   │   ├── controllers/
│   │   │   ├── authController.js    # Register, login, getMe HTTP handlers
│   │   │   ├── healthController.js  # Health check handler
│   │   │   ├── rideController.js    # Ride lifecycle, recovery & passenger handlers
│   │   │   └── driverController.js  # Driver profile, location, status transition, feed
│   │   ├── middleware/
│   │   │   ├── authMiddleware.js    # JWT verification & role authorization
│   │   │   ├── errorHandler.js      # Global error handler
│   │   │   └── notFound.js          # 404 handler
│   │   ├── models/
│   │   │   ├── User.js              # Mongoose user schema & password hashing
│   │   │   ├── RideRequest.js       # Ride request schema, timestamps & lastDriverLocation
│   │   │   └── DriverProfile.js     # Driver fleet profile, location, metrics, vehicle
│   │   ├── routes/
│   │   │   ├── index.js             # Central route registry
│   │   │   ├── authRoutes.js        # Auth endpoint router
│   │   │   ├── healthRoutes.js      # Health endpoint router
│   │   │   ├── rideRoutes.js        # Ride endpoint router
│   │   │   └── driverRoutes.js      # Driver endpoint router (status & telemetry)
│   │   ├── services/
│   │   │   ├── authService.js       # Authentication business logic & token signing
│   │   │   ├── fareService.js       # Deterministic fare calculation & distance resolver
│   │   │   ├── matchingService.js   # Deterministic multi-factor driver matching & ranking
│   │   │   ├── recoveryService.js   # Phase 5 intelligent ride recovery & alternative mobility
│   │   │   └── rideService.js       # Ride lifecycle operations, state transition & scoping
│   │   ├── socket/                  # Phase 6 Socket.IO server layer
│   │   │   ├── index.js             # Socket server initialization & JWT handshake auth
│   │   │   └── rideSocket.js        # Private ride rooms, location broadcast & telemetry throttling
│   │   ├── utils/                   # Server utilities & custom errors
│   │   │   └── AppError.js
│   │   └── server.js                # Express app & HTTP/Socket.IO server entry point
│   ├── .env                         # Local env (NOT committed)
│   └── package.json
│
├── docs/                            # Project documentation
│   ├── phase2-auth-report.md        # Phase 2 verification report
│   ├── phase3-ride-booking-report.md# Phase 3 verification report
│   ├── phase4-driver-matching-report.md # Phase 4 verification report
│   ├── phase5-ride-recovery-report.md   # Phase 5 verification report
│   └── phase6-realtime-tracking-report.md # Phase 6 verification report
│
├── README.md
└── package.json                     # Root workspace scripts
```

---

## 6. API Endpoints

### Phase 1–6 Active Endpoints

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns API status and environment info |
| `POST` | `/api/auth/register` | Public | Registers a new passenger account, returns JWT & user profile |
| `POST` | `/api/auth/login` | Public | Authenticates credentials, returns JWT & user profile |
| `GET` | `/api/auth/me` | Protected | Returns authenticated user profile (requires `Bearer <token>`) |
| `POST` | `/api/rides/estimate` | Public | Deterministic fare, distance, and duration estimate for BIKE, AUTO, CAB |
| `POST` | `/api/rides` | Protected | Creates a new ride request (status starts at `REQUESTED`) |
| `GET` | `/api/rides` | Protected | Retrieves authenticated passenger's ride requests history |
| `GET` | `/api/rides/:id` | Protected | Retrieves a single ride request (scoped to passenger or assigned driver) |
| `POST` | `/api/rides/:id/match` | Protected | Transitions ride request from `REQUESTED` to `MATCHING` |
| `PATCH`| `/api/rides/:id/cancel` | Protected | Cancels a ride request (permitted only for `REQUESTED` or `MATCHING`) |
| `GET` | `/api/rides/:id/recovery` | Protected | Retrieves current recovery state, attempt counts & data-driven alternatives |
| `POST` | `/api/rides/:id/recover` | Protected | Triggers a controlled, deterministic recovery rematch attempt |
| `GET` | `/api/driver/profile` | Driver | Retrieves authenticated driver profile, vehicle, metrics & active trip |
| `PATCH`| `/api/driver/availability` | Driver | Toggles driver status: `available: true` (online) or `false` (offline) |
| `PATCH`| `/api/driver/location` | Driver | Updates driver GPS coordinates (`latitude`, `longitude`, optional `rideId`) |
| `GET` | `/api/driver/rides/available` | Driver | Live feed of eligible `MATCHING` rides ranked by suitability |
| `POST` | `/api/driver/rides/:id/accept` | Driver | Atomically accepts an eligible `MATCHING` ride (`MATCHING` -> `ACCEPTED`) |
| `POST` | `/api/driver/rides/:id/reject` | Driver | Rejects a ride request; increments attempts and triggers recovery evaluation |
| `PATCH`| `/api/driver/rides/:id/status` | Driver | Authoritative lifecycle transition (`ACCEPTED` → `ARRIVING` → `IN_PROGRESS` → `COMPLETED`) |

---

## 7. Socket.IO Real-Time Event Contract (Phase 6)

| Event Name | Direction | Payload | Description |
|---|---|---|---|
| `ride:join` | Client → Server | `{ rideId }` | Authenticated client joins private `ride:<rideId>` room (authorized passenger/driver only) |
| `driver:location:update` | Client → Server | `{ rideId, latitude, longitude }` | Assigned driver streams GPS coordinates (validated [-90,90], [-180,180], throttled at 1000ms) |
| `ride:status` | Server → Client | `{ rideId, status, updatedAt, ... }` | Broadcast to `ride:<rideId>` upon authoritative status transition |
| `ride:driver-location` | Server → Client | `{ rideId, latitude, longitude, updatedAt }` | Broadcast to `ride:<rideId>` room upon valid driver telemetry update |
| `ride:error` | Server → Client | `{ code, message }` | Structured error emitted on authorization/validation failure |
| `ride:joined` | Server → Client | `{ rideId, room }` | Confirmation acknowledgment upon joining private ride room |

---

## 8. Current Implementation Status

### ✅ Implemented (Phases 1, 2, 3, 4, 5 & 6 Complete)

- [x] Clean monorepo project structure
- [x] React 19 + Vite 8 + Tailwind CSS v4 frontend with responsive glassmorphism UI
- [x] Express.js backend with MongoDB Mongoose connection and error handling
- [x] Secure JWT authentication with bcryptjs hashing (cost factor 12)
- [x] Deterministic fare calculation and ride request lifecycle state machine
- [x] Driver profiles, live availability toggling, and Bangalore coordinate positioning
- [x] Deterministic multi-factor driver matching engine (proximity, rating, reliability)
- [x] Atomic ride acceptance with double-assignment race prevention
- [x] Intelligent rule-based ride recovery engine (`services/recoveryService.js`)
- [x] Reliability-boosted recovery weighting (35% reliability, 40% proximity, 25% rating)
- [x] Strict recovery and matching attempt limits (MAX 3) preventing infinite loops
- [x] Data-driven alternative mobility options (`DIFFERENT_VEHICLE`, `RETRY_LATER`, `SCHEDULED_RIDE`, `SHARED_RIDE`)
- [x] **Integrated Socket.IO real-time server with Express HTTP server (`server/src/socket/`)**
- [x] **JWT handshake authentication for WebSockets (rejects unauthorized/unauthenticated connections)**
- [x] **Private ride rooms (`ride:<rideId>`) with strict participant authorization (passengers only own ride, drivers only assigned ride)**
- [x] **Driver live GPS telemetry streaming with rate limiting (1000ms throttle) and bounds validation (lat: [-90, 90], lon: [-180, 180])**
- [x] **Authoritative forward lifecycle progression: `ACCEPTED` → `ARRIVING` → `IN_PROGRESS` → `COMPLETED`**
- [x] **Persistent MongoDB source of truth with timestamps (`driverArrivedAt`, `tripStartedAt`, `completedAt`)**
- [x] **Full REST API fallback for location and status changes when WebSockets are unavailable**
- [x] **Passenger real-time experience (`BookRidePage.jsx`, `MyRidesPage.jsx`) with live progress stepper and Haversine distance tracking**
- [x] **Driver Console (`DriverDashboardPage.jsx`) with status advancement actions and clearly labelled "Development GPS Simulation"**
- [x] **Phase 6 Automated Verification Suite: 33/33 tests passed (100%)**
- [x] **Complete Regression Testing across all suites: Phase 2 (20/20), Phase 3 (19/19), Phase 4 (32/32), Phase 5 (31/31), Phase 6 (33/33) — Combined 135/135 PASS**
- [x] **Frontend production build verified (`vite build` passed in 362ms with zero errors)**

### ⏳ Not Yet Implemented (Future Phases)

- [ ] Logistics & last-mile parcel delivery module (Phase 7)
- [ ] Vehicle rental module (Phase 8)
- [ ] SOS & safety emergency features (Phase 9)
- [ ] Admin dashboard & platform analytics (Phase 10)
- [ ] ML service with Python + FastAPI (Phase 11)
- [ ] Payment gateway integration


```bash
# Install frontend dependencies
cd client
npm install

# Install backend dependencies
cd ../server
npm install
```

Or from the root:
```bash
npm run install:all
```

### Run the Backend

```bash
cd server
npm run dev          # Development (with nodemon hot-reload)
# or
npm run start        # Production
```

The API server starts at: `http://localhost:5000`

### Run the Frontend

```bash
cd client
npm run dev
```

The frontend dev server starts at: `http://localhost:5173`

> **Note:** Vite proxies all `/api` requests to `http://localhost:5000` automatically — no CORS issues during development.

---

## 9. Planned Development Roadmap

| Phase | Module | Description |
|---|---|---|
| **Phase 1** | Foundation | ✅ Project structure, landing page, health API |
| **Phase 2** | Auth | ✅ User registration, login, JWT, bcrypt, protected routes |
| **Phase 3** | Passenger | ✅ Ride booking, request lifecycle, status tracking |
| **Phase 4** | Driver | ✅ Driver profiles, deterministic matching, trip acceptance |
| **Phase 5** | Recovery | ✅ Intelligent ride recovery, reliability weighting, alternatives |
| **Phase 6** | Real-Time | ✅ Socket.IO real-time telemetry, private rooms, live lifecycle |
| **Phase 7A**| Rural Mobility | ✅ Rural & Small-Town Booking Foundation, landmarks, serviceAreaType |
| **Phase 7B**| Rural Matching | ⏳ Rural driver workflows, village staging, local dispatch |
| **Phase 8** | Logistics | ⏳ Parcel creation, delivery tracking, courier management |
| **Phase 9** | Rentals | ⏳ Vehicle listing, booking, vehicle + driver rental |
| **Phase 10**| Safety | ⏳ SOS alerts, journey monitoring, emergency contacts |
| **Phase 11** | ML Service | ⏳ Ride Confidence score, predictive matching, demand analytics |
| **Phase 12** | Production | ⏳ Deployment, CI/CD, monitoring, scaling |

---

## 10. Design Philosophy

- **Reliability-first:** Every feature centres around the promise of completing the journey.
- **Modular architecture:** Each module is independent and can be built/deployed incrementally.
- **Rural inclusivity:** Designed to work in low-connectivity environments and serve small towns.
- **Clean code:** No duplicated logic, no hardcoded secrets, no dead code.
- **Future-proof:** Architecture supports seamless addition of ML, real-time, and payment services.

---

> Built as a Final Year Engineering Major Project. Academic use only.

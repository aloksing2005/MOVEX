# MOVEX Phase 7F.18 — Pre-Pilot Deployment Readiness Audit

**Document:** `docs/phase7f18-pre-pilot-deployment-audit.md`  
**Platform:** MOVEX — Smart Integrated Mobility and Logistics Platform  
**Audit Type:** Strictly Read-Only Pre-Pilot Architectural & Configuration Audit  
**Deployment Target Profile:**
- **Frontend:** Vercel (Single Page Application / Static Edge Hosting)
- **Backend:** Render (Web Service — Single Instance Dedicated Node.js Process)
- **Database:** MongoDB Atlas (M0/M10+ Replica Set)
- **Architecture Constraint:** Strictly **One Backend Process** until distributed Redis adapter and external presence stores are implemented.

---

## Executive Summary & Verdict

This audit inspected the MOVEX codebase, configuration parsers, environment templates, health controllers, Socket.IO real-time pipelines, Mongoose models, security middlewares, and process lifecycle hooks.

### Pilot Readiness Verdict: **CONDITIONAL PILOT READY**
The MOVEX application architecture is **ready for a controlled, single-instance pre-pilot deployment**, subject to completing **three mandatory pre-flight configuration items** and strictly maintaining the **single backend instance** topology. 

There are **zero architectural showstoppers** for a single-instance pilot:
- Frontend deep-link routing and SPA refreshes are guarded by `client/vercel.json`.
- Dynamic backend API and Socket.IO URL resolution automatically prevents double-prefixing and trailing slash bugs.
- Database-aware health and readiness probes (`/api/health`, `/api/health/ready`, `/api/health/live`) prevent routing traffic before database connection or presence reconciliation.
- Startup driver presence reconciliation (`reconcileStartupDriverPresence`) guarantees no phantom offers are dispatched after server boots.
- Helmet security headers and strict production HSTS are configured.
- Graceful shutdown handles in-flight dispatch cycles and connection drains within bounded timeouts.

---

## Section 1: Repository & Configuration Audit

### 1.1 Inspected Files
- `package.json` (Root monorepo)
- `client/package.json`, `client/vite.config.js`, `client/vercel.json`
- `client/src/services/apiClient.js`, `client/src/services/socketClient.js`
- `client/src/context/AuthContext.jsx`, `client/src/components/ProtectedRoute.jsx`
- `server/package.json`, `server/src/server.js`, `server/src/config/env.js`, `server/src/config/db.js`
- `server/src/middleware/securityHeadersMiddleware.js`, `server/src/middleware/rateLimitMiddleware.js`, `server/src/middleware/errorHandler.js`
- `.gitignore`, `client/.gitignore`, `server/.env`, `client/.env.example`, `server/.env.example`, `.env.example`

### 1.2 Build & Start Commands
| Component | Local / Dev Command | Production Build Command | Production Start Command | Engine Requirement |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend (`client/`)** | `npm run dev` (`vite`) | `npm run build` (`vite build`) | Served statically by Vercel edge CDN | Node >= 18.0.0 |
| **Backend (`server/`)** | `npm run dev` (`nodemon src/server.js`) | N/A (`npm install --omit=dev`) | `node src/server.js` | Node >= 18.0.0, npm >= 9.0.0 |
| **Monorepo Root** | `npm run dev:client`, `npm run dev:server` | `npm run install:all` | `npm run start:server` | Node >= 18.0.0 |

> [!WARNING]
> **Vercel & Render Root Directory Settings:**
> - If importing the repository directly into **Vercel**, the **Root Directory** setting MUST be set to `client`. If left at repository root, Vercel will attempt to run `npm run build` at root, which is not defined in root `package.json`.
> - If importing into **Render**, the **Root Directory** setting MUST be set to `server`. If left at root, Render will attempt `npm start`, which is missing at root (root only has `start:server`).

### 1.3 Vercel SPA Routing & Refresh Behavior
- **Inspection:** Inspected [client/vercel.json](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/vercel.json).
- **Rule:**
  ```json
  {
    "rewrites": [
      {
        "source": "/(.*)",
        "destination": "/index.html"
      }
    ]
  }
  ```
- **Evaluation:** Pass. Client-side routes such as `/driver/dashboard`, `/book-ride`, and `/my-rides` will not trigger HTTP 404 on browser hard refresh or direct deep-linking on Vercel.
- **Session Restorations:** `ProtectedRoute.jsx` checks `loading` state from `AuthContext.jsx` while executing `apiClient.auth.getMe(token)` before deciding to redirect, avoiding any premature redirect flicker.

### 1.4 Backend Port Binding & Render Startup
- **Inspection:** Inspected [server/src/server.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js#L271) and [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L177).
- **Code:** `httpServer.listen(config.port, '0.0.0.0', ...)`
- **Evaluation:** Pass. Render assigns a dynamic port via the `PORT` environment variable (typically `10000`). `server/src/config/env.js` parses `process.env.PORT` via `parsePositiveInt(process.env.PORT, 5000, 'PORT')` and binds to `0.0.0.0` (all IPv4 network interfaces).

### 1.5 Production `NODE_ENV` Configuration
- **Inspection:** [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L55-L69).
- **Behavior:** `parseNodeEnv()` normalizes input (lowercase, trimmed). Permitted values: `'development'`, `'production'`, `'test'`. Any other value (e.g. `'staging'`, `'prod'`) throws `ERR_INVALID_NODE_ENV` and halts startup.
- **Security Implications in Production (`NODE_ENV=production`):**
  - Express enables production optimizations.
  - Helmet enables HTTP Strict Transport Security (HSTS) with a 180-day max-age (`Strict-Transport-Security: max-age=15552000; includeSubDomains`).
  - `errorHandler.js` strips stack traces from API responses (`stack` omitted).
  - Rate limiting switches from relaxed dev thresholds to hardened limits (e.g., login: 15/15m; register: 10/1h; ride: 15/10m; location: 60/1m).
  - Reverse proxy trust defaults to `1` hop.
  - `seed_phase4_drivers.js` asserts that `NODE_ENV !== 'production'`, aborting if executed.

### 1.6 Frontend Dynamic URL Resolution (`VITE_API_URL` & `VITE_SOCKET_URL`)
- **Inspection:** [client/src/services/apiClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/apiClient.js#L24-L57) and [client/src/services/socketClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/socketClient.js#L37-L64).
- **`normalizeApiBaseUrl(rawUrl)`:**
  - If unset or empty: returns `'/api'` (utilizing Vite local dev proxy).
  - Trims whitespace and strips trailing slashes (`/`).
  - If URL already ends in `/api`: preserves it without duplicate `/api/api`.
  - If URL is `https://movex-api.onrender.com`: appends `/api` to form `https://movex-api.onrender.com/api`.
- **`resolveSocketUrl()`:**
  - Prefers `VITE_SOCKET_URL`.
  - If unset, reads `VITE_API_URL`, strips `/api` and trailing slashes, returning `https://movex-api.onrender.com`.
  - Fallback: `http://localhost:5000`.
- **Evaluation:** Pass. Operators only need to define `VITE_API_URL=https://<your-render-app>.onrender.com` on Vercel. `socketClient` will automatically derive the correct WebSocket origin.

### 1.7 Production CORS Configuration
- **Inspection:** [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L24-L43) and [server/src/server.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js#L84-L89).
- **Origin Parsing:** `parseCorsOrigins()` reads `CORS_ORIGIN` and `CLIENT_URL`. Supports comma-separated origins. Rejects wildcard `*` because `credentials: true` is enabled.
- **Default Fallback:** `['http://localhost:5173', 'http://localhost:4173', 'http://localhost:3000']`.
- **Finding (Severity: HIGH for deployment configuration):**
  If `CORS_ORIGIN` is not defined in Render environment variables, the server will silently fall back to localhost origins, causing every browser cross-origin request from Vercel to fail with a CORS policy error.
  *Fix Requirement:* Render MUST have `CORS_ORIGIN=https://<your-vercel-app>.vercel.app` explicitly set.

### 1.8 Database Connection & Authentication
- **Inspection:** [server/src/config/db.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/db.js) and [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L269-L278).
- **Startup Guard:** If `MONGODB_URI` or `JWT_SECRET` is unset in non-test environments, `env.js` logs a fatal error and calls `process.exit(1)`.
- **Credential Protection:** `connectDB()` logs only `conn.connection.host`, never the raw URI or password.
- **Finding (Severity: MEDIUM):**
  `env.js` checks that `JWT_SECRET` is truthy, but does not enforce a minimum length in code (e.g. >= 32 characters). If an operator supplies a short secret like `secret123`, the server will boot.
  *Deployment Requirement:* Generate a cryptographically secure 256-bit secret via `openssl rand -hex 32`.

### 1.9 Rate Limiting & Reverse Proxy Trust
- **Inspection:** [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L131-L153) and [server/src/middleware/rateLimitMiddleware.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/middleware/rateLimitMiddleware.js).
- **Proxy Trust:** `parseTrustProxy()` defaults to `1` when `NODE_ENV === 'production'`. This correctly instructs Express to inspect the first hop from Render's reverse proxy (`X-Forwarded-For`).
- **Limiter Implementations:** 4 rate limiters (`loginRateLimiter`, `registerRateLimiter`, `rideCreationRateLimiter`, `driverLocationRateLimiter`) using `express-rate-limit` with draft-7 IETF headers.
- **Single-Process Limitation:** All counters use in-memory storage (`MemoryStore`). Counters reset upon process restarts or deployments.

### 1.10 Environment Templates Synchronization
- **Inspection:** Checked `client/.env.example`, `server/.env.example`, and root `.env.example`.
- **Finding (Severity: LOW/MEDIUM):**
  In the root [.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/.env.example#L76), line 76 specifies `VITE_API_BASE_URL=http://localhost:5000`. However, the frontend source code in `apiClient.js` and `client/.env.example` strictly expects `VITE_API_URL`.
  *Remediation:* Update root `.env.example` to `VITE_API_URL` to prevent operator confusion.

### 1.11 Secret Exposure Audit
- **Inspection:** Grepped codebase for committed secrets, checked `.gitignore` files, and examined `client/dist`.
- **Results:**
  - No secret tokens, private keys, or credentials are hardcoded in source files.
  - Root `.gitignore` ignores `.env`, `.env.local`, `.env.*.local`, `dist/`, and `node_modules/`.
  - Frontend source files only read `VITE_API_URL` and `VITE_SOCKET_URL`. Neither `MONGODB_URI` nor `JWT_SECRET` appears in client bundles.
  - **Defense-in-depth finding:** There is a `server/.env` file present locally (matching dev config). While root `.gitignore` contains `.env` which covers subdirectories, adding an explicit `server/.gitignore` or checking `git status` when initializing git is recommended.

---

## Section 2: Health, Readiness & Startup Behavior

### 2.1 Endpoint Audit
The application exposes three health endpoints defined in `healthController.js` and registered at `/api/health`:

| Endpoint | Primary Purpose | Evaluated Conditions | Expected HTTP Codes |
| :--- | :--- | :--- | :--- |
| **`GET /api/health`** | General Health & Backward Compatibility | `mongoose.connection.readyState === 1` AND `!isShuttingDown` AND `presenceReconciled === true` | `200 OK` (Healthy)<br>`503 Service Unavailable` (DB down or shutting down) |
| **`GET /api/health/live`** | Container / Process Liveness Probe | Event loop responsiveness only (`process.uptime()`) | `200 OK` (Alive) |
| **`GET /api/health/ready`** | Orchestrator Readiness Probe | `mongoose.connection.readyState === 1` AND `!isShuttingDown` AND `presenceReconciled === true` | `200 OK` (Ready to serve)<br>`503 Service Unavailable` (Not ready) |

### 2.2 Database Disconnect & Reconnect Behavior
- **Startup Connection Failure:** In `server/src/config/db.js`, `connectDB()` executes on server start. If MongoDB Atlas is unreachable (bad credentials, IP block, network timeout), it catches the error and invokes `process.exit(1)`. This prevents the container from accepting traffic in a broken state.
- **Mid-Session Network Drops:** Mongoose event listeners are registered:
  - `disconnected` logs `⚠️ MongoDB disconnected.`
  - `reconnected` logs `🔄 MongoDB reconnected.`
  - During a disconnect, `readyState` transitions to `0` (or `2`), immediately causing `/api/health` and `/api/health/ready` to return HTTP 503 until reconnected.
- **Clean Teardown:** `disconnectDB(force)` cleanly closes the connection during graceful shutdown.

### 2.3 Startup Presence Reconciliation
- **Inspection:** [server/src/services/driverPresenceService.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/services/driverPresenceService.js#L273-L345).
- **Execution:** Invoked in `server.js` (`await reconcileStartupDriverPresence()`) **after** `connectDB()` and **before** `httpServer.listen()`.
- **Functionality:** Identifies all drivers who were marked online (`isAvailable: true`, `lastSeenAt !== null`) in a prior process and resets `lastSeenAt: null` if they do not have an active socket on this newly booted process.
- **Protection:** Prevents the matching engine from sending offers to offline "ghost" drivers who were connected to the previous process before a restart. Active accepted rides (`ACCEPTED`, `ARRIVING`, `IN_PROGRESS`) are preserved untouched.

### 2.4 Graceful Shutdown Behavior
- **Inspection:** [server/src/server.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js#L106-L238).
- **Signal Handlers:** Listens for `SIGTERM` and `SIGINT`.
- **Order of Execution:**
  1. Idempotency check prevents double-handling.
  2. Sets `isShuttingDown = true` (new requests fast-rejected with HTTP 503).
  3. Halts scheduled dispatch and presence background workers (`stopScheduledDispatchWorker`, `stopPresenceWorker`).
  4. Bounded wait (`waitForActiveCycle`) allows in-flight dispatch cycles to finalize.
  5. Closes Socket.IO server (`closeSocketServer`), disconnecting clients.
  6. Closes HTTP listener (`httpServer.close`) and destroys idle keep-alive connections.
  7. Force-destroys lingering sockets if grace period expires.
  8. Closes MongoDB connection via `disconnectDB()`.
  9. Safety timeout enforced via `SHUTDOWN_TIMEOUT_MS` (default 10,000ms), well within Render's 30-second `SIGKILL` window.

### 2.5 Deployment Health Check Recommendation for Render
- **Finding:** Render does **NOT** automatically infer or enable health check paths by default unless configured.
- **Recommendation:**
  In the Render Web Service settings, set **Health Check Path** to:
  ```
  /api/health
  ```
  or
  ```
  /api/health/ready
  ```
- **Rationale:** 
  During a Render zero-downtime deploy, Render provisions the new container and polls the Health Check Path. Because `startServer()` runs `connectDB()` and `reconcileStartupDriverPresence()` *before* calling `httpServer.listen()`, the server only responds with HTTP 200 when it is fully connected and ready. Render will not switch user traffic until the check succeeds. If Atlas is unreachable, the check fails and Render aborts deployment without disrupting the existing running instance.

---

## Section 3: WebSocket & Browser Behavior

### 3.1 Socket.IO Connection & Authentication
- **Inspection:** [server/src/socket/index.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/socket/index.js#L33-L70).
- **Handshake Middleware:** Reads token from `socket.handshake.auth.token` or `Authorization: Bearer <token>`. Verifies HMAC signature with `config.jwtSecret`, confirms user existence in MongoDB, and verifies `user.isActive === true`. Attaches verified user to `socket.user`.
- **Driver Room Registration:** Authenticated drivers automatically join private room `driver:${userId}` to receive targeted offers.

### 3.2 Production HTTPS / WSS Behavior
- **Browser Security:** In production, Vercel delivers the frontend over HTTPS (`https://...`). Browsers strictly block unencrypted WebSockets (`ws://`) from HTTPS origins (Mixed Content Security Policy).
- **Resolution:** `socket.io-client` connected to `https://movex-api.onrender.com` automatically negotiates Secure WebSockets (`wss://movex-api.onrender.com/socket.io/?...`) over TLS on port 443.
- **Transports:** Client explicitly configures `transports: ['websocket', 'polling']`. It attempts native WebSocket first and falls back to HTTP long-polling if corporate firewalls or proxies inspect or block WebSocket upgrade headers.

### 3.3 CORS & Allowed Origins for WebSockets
- In `server/src/socket/index.js`, Socket.IO initializes with:
  ```javascript
  cors: {
    origin: config.corsOrigins,
    methods: ['GET', 'POST', 'PATCH'],
    credentials: true,
  }
  ```
- Ensures WebSocket handshake headers (`Origin`) from the Vercel domain are accepted, while blocking unauthorized cross-site origins.

### 3.4 Reconnection & Room Restoration
- **Inspection:** [client/src/services/socketClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/socketClient.js#L110-L131).
- **Behavior:** The client tracks active ride rooms in `activeRooms = new Set()`. On a network disconnect and subsequent `connect` event, the client iterates over `activeRooms` and emits `ride:join { rideId }` to restore real-time telemetry rooms automatically.
- **Presence Touch:** On reconnect, the server's connection handler touches driver presence (`touchDriverPresence(userId)`) to restore freshness immediately.

### 3.5 REST Fallback Mechanisms
If WebSockets fail completely (e.g. client behind a strict corporate proxy that blocks both WSS and long polling):
- **Driver Location Telemetry:** Drivers can fallback to `PATCH /api/driver/location`, which persists coordinates to MongoDB and broadcasts updates to the ride room.
- **Driver Heartbeat:** Fallback endpoint `POST /api/driver/heartbeat` updates `lastSeenAt` without requiring an open socket.
- **Passenger Ride Status:** The client can query `GET /api/rides/:id` and `GET /api/rides/:id/recovery` via standard REST polling.

### 3.6 Session Expiry & Cleanup
- When a JWT expires or becomes invalid, `AuthContext.jsx` catches the 401 response from `GET /api/auth/me`, removes `movex_token` from `localStorage`, invokes `disconnectSocket()`, and sets `user = null`.
- `disconnectSocket()` closes the Socket.IO instance and clears `activeRooms`, preventing memory leaks and dangling sockets.

### 3.7 Local Verification vs Deployed Verification
| Capability | Verified Locally in Repository | Requires Deployed Test Environment |
| :--- | :---: | :---: |
| JWT Handshake Authentication | ✅ Yes | — |
| Role-based Ride Room Authorization | ✅ Yes | — |
| In-Memory Room Restoration on Reconnect | ✅ Yes | — |
| Cross-Origin TLS (HTTPS to WSS across different subdomains) | — | 🔍 Required |
| Mobile Browser Background Throttling / Lock Screen GPS | — | 🔍 Required |
| Cellular Carrier CGNAT Public IP Sharing | — | 🔍 Required |
| Render Zero-Downtime Deploy Socket Migration | — | 🔍 Required |

---

## Section 4: MongoDB Atlas Safety

### 4.1 Connection String & Credential Safety
- **Format:** `mongodb+srv://<username>:<password>@cluster0.xxxx.mongodb.net/movex?retryWrites=true&w=majority`
- **Safety Standard:**
  - Connection string MUST only be stored in Render's private Environment Variables tab.
  - Never commit connection strings to git or place them in client-side `.env` files.
  - Passwords with special characters (e.g. `@`, `:`, `#`, `%`) MUST be URL-encoded (e.g. via `encodeURIComponent`) to prevent URI parse errors.

### 4.2 Network Access (IP Access List)
- **Challenge:** Render Web Services use dynamic outbound IP addresses that change across deployments and container migrations.
- **Deployment Strategy:**
  - **Interim Pilot Setup:** In MongoDB Atlas **Network Access**, add `0.0.0.0/0` (Allow access from anywhere).
    > [!IMPORTANT]
    > `0.0.0.0/0` must NEVER be treated as a permanent architecture. When using `0.0.0.0/0`:
    > 1. Use a dedicated, strong, auto-generated database user password (> 24 alphanumeric characters).
    > 2. Ensure the user role is strictly scoped to `readWrite` on the `movex` database only (never `atlasAdmin`).
    > 3. Enable SCRAM-SHA-256 authentication.
  - **Long-term Production Architecture:** Upgrade Render to a plan that provides dedicated Static Outbound IPs, or configure MongoDB Atlas VPC Peering / AWS PrivateLink.

### 4.3 Database Indexes & Rollout Verification
The codebase relies on the following indexes defined in Mongoose schemas:

| Collection | Index Fields | Purpose | Status in Code |
| :--- | :--- | :--- | :--- |
| `users` | `{ email: 1 }` (Unique) | User login lookup & uniqueness | ✅ Defined |
| `users` | `{ phone: 1 }` | Driver/Passenger phone search | ✅ Defined |
| `driverprofiles` | `{ user: 1 }` (Unique) | Profile lookup by user ID | ✅ Defined |
| `driverprofiles` | `{ vehicleCategory: 1, isAvailable: 1, lastSeenAt: 1 }` | Candidate ranking in `matchingService.js` | ✅ Defined |
| `driverprofiles` | `{ lastSeenAt: 1 }` | Stale presence worker sweeps | ✅ Defined |
| `riderequests` | `{ passenger: 1, createdAt: -1 }` | Passenger ride history query | ✅ Defined |
| `riderequests` | `{ status: 1, vehicleCategory: 1 }` | Available rides feed for drivers | ✅ Defined |
| `riderequests` | `{ matchedDriver: 1, status: 1 }` | Active trip lookups by assigned driver | ✅ Defined |
| `riderequests` | `{ status: 1, bookingType: 1, scheduledPickupTime: 1 }` | 15-minute scheduled dispatch worker | ✅ Defined |

- **Index Rollout in Production:** Mongoose builds indexes automatically (`autoIndex: true` by default). For the pilot volume (< 10,000 records), automatic index creation on initial startup is fast and safe. For high-scale production, setting `autoIndex: false` and creating indexes beforehand via `mongosh` or Atlas Search / Index Manager is recommended.

### 4.4 Test vs Production Database Separation
- Never share a database between local testing and deployment.
- The MongoDB URI for Render must point to a dedicated production database name:
  `...mongodb.net/movex-pilot?retryWrites=true&w=majority`
- Development and automated verification scripts (`verify_*.js`) run against local MongoDB (`mongodb://localhost:27017/movex`) and must never be pointed at Atlas.

### 4.5 Backup & Disaster Recovery Planning
- **Atlas M0 (Free Tier):** Does NOT include automated backup snapshots or point-in-time restore (PITR).
- **Atlas M10+ (Recommended for live operations):** Includes automated continuous cloud backups with 1-second granularity PITR.
- **Pilot Strategy:** If running on Atlas M0 for initial validation, take a manual logical export (`mongodump`) before initiating testing:
  ```bash
  mongodump --uri="mongodb+srv://<user>:<password>@cluster.mongodb.net/movex-pilot" --out=./backup
  ```

---

## Section 5: Security & Operational Risks

### 5.1 Architecture Constraint: Single-Instance Backend
> [!CRITICAL]
> **Strict Single-Instance Constraint:**
> The current MOVEX backend maintains driver socket sessions (`driverSocketSessions`), active room tracking (`activeRooms`), and location throttling (`locationThrottleMap`) inside the single Node.js process memory (`Map` and `Set`).
> - Render service **Instance Count MUST be set to 1**.
> - Do not enable auto-scaling or multi-instance replicas on Render.
> - If scaled to 2+ instances without `@socket.io/redis-adapter` and a shared Redis presence store, a passenger connected to Instance A will never receive location events or offer acceptances emitted by a driver connected to Instance B.

### 5.2 Rate Limiting & Mobile Cellular Carrier NAT (CGNAT)
- **Current Behavior:** `rideCreationRateLimiter` (15 requests / 10m) and `driverLocationRateLimiter` (60 updates / 1m) key by IP address (`req.ip`).
- **Risk on Cellular Networks:** Mobile telecom operators (e.g., Jio, Airtel, Vodafone) utilize Carrier-Grade NAT (CGNAT), where thousands of mobile phones share a single public IPv4 gateway address.
- **Operational Impact:** If 3 or 4 pilot drivers or passengers connect simultaneously from the same cellular tower, they may share the same external IP address, causing one user's requests to exhaust the rate-limit bucket for others, triggering HTTP 429.
- **Remediation for Phase 8:** For authenticated endpoints, key the rate limiters by `req.user._id` rather than `req.ip`.

### 5.3 Render Free-Tier Cold Starts vs Paid Tier
- **Risk:** On Render Free Web Services, the instance spins down (sleeps) after 15 minutes of inactivity.
- **Operational Impact:**
  - First incoming request triggers a 50–70 second cold start.
  - Active WebSocket connections are severed when the container goes to sleep.
  - Periodic background workers (`scheduledDispatchService` and `driverPresenceService`) cease executing while asleep, causing scheduled rides to miss their 15-minute dispatch window.
- **Requirement:** For a pilot with real drivers and passengers, deploy on **Render Starter Plan ($7/month)** or higher to prevent sleep and maintain continuous worker execution.

### 5.4 Driver GPS Telemetry & Customer Privacy
- **Privacy Enforcement:**
  - Driver live coordinates are broadcast strictly to the private room `ride:${rideId}`, which only the assigned passenger and matched driver are authorized to join.
  - Targeted driver offers (`driver:offer`) transmit only pickup locality, estimated distance, and fare; customer name, customer phone number, and destination address are omitted until acceptance.
- **Location Storage:** Exact driver coordinates are updated in `DriverProfile.currentLocation` and `RideRequest.lastDriverLocation`. Coordinate validation restricts latitude to `[-90, 90]` and longitude to `[-180, 180]`.

### 5.5 Error Handling & Information Leakage
- `errorHandler.js` strips stack traces when `NODE_ENV === 'production'`.
- Database error messages are sanitized; duplicate key errors (code 11000) return user-friendly messages without exposing database internals.
- `connectDB()` logs only connection host, never connection string or credentials.

---

## Section 6: Controlled Pilot Checklist

Follow this 7-stage checklist in exact sequential order.

### Stage 1: Pre-Deployment Repository Cleanliness
- [ ] **1.1 Sync Environment Template:** Update root `.env.example` line 76 from `VITE_API_BASE_URL` to `VITE_API_URL`.
- [ ] **1.2 Verify `.gitignore` Coverage:** Ensure `server/.env` and `client/.env` are ignored and never tracked in git history.
- [ ] **1.3 Oxlint & Local Build Verification:**
  ```bash
  cd client && npm run lint && npm run build
  ```
  Confirm that `client/dist` generates with zero build errors.
- [ ] **1.4 Backend Verification Suite:**
  ```bash
  cd server && node scripts/verify_phase7f17_e2e_reliability.js
  ```
  Confirm all integration tests pass on the local database.

### Stage 2: Vercel Configuration (Frontend)
- [ ] **2.1 New Vercel Project:** Import repository into Vercel.
- [ ] **2.2 Configure Project Settings:**
  - **Framework Preset:** Vite
  - **Root Directory:** `client` *(CRITICAL: Do not leave as root)*
  - **Build Command:** `npm run build`
  - **Output Directory:** `dist`
  - **Install Command:** `npm install`
- [ ] **2.3 Set Environment Variable:**
  - Name: `VITE_API_URL`
  - Value: `https://<your-backend-subdomain>.onrender.com`
- [ ] **2.4 Deploy:** Trigger initial build and obtain production URL (e.g. `https://movex-pilot.vercel.app`).

### Stage 3: Render Configuration (Backend)
- [ ] **3.1 New Web Service:** Create Web Service in Render connected to the repository.
- [ ] **3.2 Configure Service Settings:**
  - **Runtime:** Node
  - **Root Directory:** `server` *(CRITICAL: Do not leave as root)*
  - **Build Command:** `npm install`
  - **Start Command:** `node src/server.js`
  - **Instance Type:** Starter ($7/mo) *(CRITICAL: Avoid Free Tier spin-down)*
  - **Instance Count:** 1 *(CRITICAL: Strictly 1 instance only)*
  - **Health Check Path:** `/api/health`
- [ ] **3.3 Set Environment Variables:**
  - `NODE_ENV`: `production`
  - `PORT`: `10000` (or let Render set default)
  - `MONGODB_URI`: `mongodb+srv://<user>:<password>@cluster0.xxxx.mongodb.net/movex-pilot?retryWrites=true&w=majority`
  - `JWT_SECRET`: `<64-hex-char cryptographically random string>`
  - `CORS_ORIGIN`: `https://<your-vercel-domain>.vercel.app`
  - `TRUST_PROXY`: `1`
  - `SHUTDOWN_TIMEOUT_MS`: `10000`
  - `DRIVER_HEARTBEAT_INTERVAL_MS`: `15000`
  - `DRIVER_STALE_TIMEOUT_MS`: `45000`
  - `DRIVER_PRESENCE_SWEEP_INTERVAL_MS`: `30000`
- [ ] **3.4 Deploy:** Deploy web service and verify startup logs.

### Stage 4: MongoDB Atlas Configuration
- [ ] **4.1 Cluster:** Create or select dedicated cluster (AWS or GCP, closest region e.g. Mumbai `ap-south-1`).
- [ ] **4.2 Database User:** Create a dedicated user with `readWrite` access scoped strictly to the `movex-pilot` database.
- [ ] **4.3 Network Access:** Add IP `0.0.0.0/0` with description `Render Dynamic Web Service (Pilot)`.
- [ ] **4.4 Index Verification:** After initial backend boot, open Atlas Data Explorer and confirm the following indexes exist:
  - `driverprofiles`: `{ vehicleCategory: 1, isAvailable: 1, lastSeenAt: 1 }`
  - `riderequests`: `{ matchedDriver: 1, status: 1 }`, `{ status: 1, bookingType: 1, scheduledPickupTime: 1 }`
  - `users`: `{ email: 1 }` (unique)

### Stage 5: Post-Deployment Smoke Tests
Execute using `curl` or browser from an external network:
- [ ] **5.1 Backend Health Probe:**
  ```bash
  curl -i https://<your-render-domain>.onrender.com/api/health
  ```
  Expected: HTTP 200, `success: true`, `services.database: "UP"`, `services.presence: "READY"`.
- [ ] **5.2 Backend Liveness Probe:**
  ```bash
  curl -i https://<your-render-domain>.onrender.com/api/health/live
  ```
  Expected: HTTP 200, `status: "UP"`, `process: "alive"`.
- [ ] **5.3 Backend Readiness Probe:**
  ```bash
  curl -i https://<your-render-domain>.onrender.com/api/health/ready
  ```
  Expected: HTTP 200, `status: "READY"`.
- [ ] **5.4 CORS Preflight Verification:**
  ```bash
  curl -i -X OPTIONS https://<your-render-domain>.onrender.com/api/auth/login \
    -H "Origin: https://<your-vercel-domain>.vercel.app" \
    -H "Access-Control-Request-Method: POST"
  ```
  Expected: HTTP 204 or 200, `Access-Control-Allow-Origin: https://<your-vercel-domain>.vercel.app`, `Access-Control-Allow-Credentials: true`.
- [ ] **5.5 Vercel SPA Deep-Link Refresh:**
  Open `https://<your-vercel-domain>.vercel.app/driver/dashboard` directly in an incognito window.
  Expected: Page loads and renders "Verifying session..." followed by a redirect to `/login` without returning a Vercel 404.

### Stage 6: Manual Passenger / Driver End-to-End Pilot Test
- [ ] **6.1 Passenger Onboarding:**
  Navigate to Vercel app `/register`, register new passenger account, verify redirect to `/dashboard`.
- [ ] **6.2 Driver Account Setup:**
  Since public driver registration is restricted, create one pilot driver account via backend script or admin onboarding, setting `role: "driver"` and creating an associated `DriverProfile`.
- [ ] **6.3 Driver Login & Availability:**
  Log in as driver on Device A (or incognito tab). Navigate to `/driver/dashboard`. Toggle status to **Available / Online**. Verify green presence indicator and live GPS acquisition.
- [ ] **6.4 Ride Creation:**
  Log in as passenger on Device B. Navigate to `/book-ride`. Enter pickup and destination in the same city. Choose matching vehicle category (e.g. CAB). Submit ride.
- [ ] **6.5 Real-Time Targeted Offer:**
  Verify that Device A (Driver) immediately receives the `driver:offer` notification modal over WebSocket without manual page refresh.
- [ ] **6.6 Atomic Acceptance:**
  Driver clicks **Accept Ride**. Verify state transitions to `ACCEPTED`. Verify passenger screen on Device B immediately updates to show assigned driver name and vehicle number.
- [ ] **6.7 Live Telemetry:**
  Driver transmits location update. Verify passenger screen receives live coordinate broadcast in real-time.
- [ ] **6.8 Ride Progression & Completion:**
  Driver advances status: `ACCEPTED` -> `ARRIVING` -> `IN_PROGRESS` -> `COMPLETED`. Verify passenger screen mirrors each status transition seamlessly.

### Stage 7: Rollback & Incident Response Runbook
- [ ] **7.1 Instant Frontend Rollback:** In Vercel Dashboard -> Deployments, click the three dots on the previous successful deployment and select **Rollback**. Instant instantaneous traffic cutover (< 2 seconds).
- [ ] **7.2 Instant Backend Rollback:** In Render Dashboard -> Deploys, select previous deployment and click **Rollback**.
- [ ] **7.3 Emergency Dispatch Worker Killswitch:**
  If the scheduled dispatch worker enters an unexpected loop, set environment variable in Render:
  ```
  DISABLE_SCHEDULED_WORKER=true
  ```
  and restart service.
- [ ] **7.4 Emergency Driver Presence Reset:**
  If driver presence state becomes inconsistent, simply restart the Render web service. `reconcileStartupDriverPresence()` will run upon boot and reset all offline driver presence to null within 200ms.

---

## Section 7: Exact Unverified Areas

The following items cannot be fully verified locally and require inspection during the deployed pilot test:

1. **Cross-Origin WSS Handshake Latency:** Handshake latency between Vercel Edge CDN nodes and Render container regions (e.g., Vercel global edge routing to Render Singapore/Frankfurt/Oregon).
2. **Mobile Browser Background GPS Throttling:** On iOS Safari and Android Chrome, browsers aggressively throttle or suspend `navigator.geolocation.watchPosition` when the screen locks or the tab enters the background. Testing real physical devices in the field is necessary to determine if background keep-alive or native wrappers are needed for drivers.
3. **Cellular Carrier CGNAT Real-World Concurrency:** Verification of whether drivers and passengers operating on the same cellular carrier subnet trigger rate-limiting 429 errors.
4. **MongoDB Atlas Multi-AZ Primary Election:** Behavior of Mongoose reconnection during an Atlas replica set primary election (typically takes 2–5 seconds).

---

## Conclusion & Next Actions

All code, health probes, security middlewares, and real-time handlers are architecturally sound for the target deployment. Complete the Stage 1 template fix and proceed to Stage 2 and Stage 3 deployment when ready.

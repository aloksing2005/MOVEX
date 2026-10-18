# MOVEX Phase 8.10 — Staging Deployment Preflight Report (READ-ONLY)

**Status:** Completed (Strictly Read-Only Preflight Audit)  
**Date:** October 18, 2026  
**Auditor:** AI Engineering & Pair Programming Agent  
**Target Infrastructure:**  
- **Frontend:** Vercel (`client/`)  
- **Backend:** Render (`server/`)  
- **Database:** MongoDB Atlas  

---

## 1. Executive Summary & Readiness Status

### Overall Readiness: **CONDITIONALLY READY FOR CONTROLLED STAGING**

The MOVEX codebase is structurally and architecturally prepared for a controlled, single-instance staging deployment. All core platform flows (passenger booking, driver console, live GPS tracking, rate-limiting, and error handling) have passed local verification. However, deployment success depends on adhering to critical hosting constraints that cannot be enforced by application code alone:

1. **Vercel Root Directory:** Must be explicitly set to `client`. Root `package.json` does not contain a top-level build script.
2. **Backend Instance Count:** Must be set to **exactly 1 instance** on Render. Real-time Socket.IO rooms, driver presence tracking, and coordinate throttling reside in Node.js process memory. Multi-instance scaling is blocked until a Redis adapter is introduced.
3. **Atlas Network Strategy:** Render standard web services use dynamic outbound IPs. The network access strategy must be explicitly chosen based on the actual Render plan (Enterprise static egress vs. dynamic egress with hardened least-privilege credentials).
4. **Render Service Plan:** The Render Free tier spins down after 15 minutes of inactivity, causing 50–90 second cold starts and terminating real-time WebSocket sessions. A paid Starter plan ($7/mo) with "Always On" is strongly advised for reliable staging.

### Safety Confirmation:
- **Zero Cloud Changes:** No deployments, cloud provisioning, DNS modifications, Atlas changes, or database alterations were performed during this audit.
- **Zero Secret Exposure:** No secret values, database URIs, or passwords from `.env` files were requested, read, or exposed.

---

## 2. Findings by Component & File Path

### 2.1 Frontend Configuration (Vercel & Vite)

| Configuration Item | File Path | Verified Status & Architectural Behavior |
|---|---|---|
| **Root Directory & Build Script** | `client/package.json`<br>`package.json` (root) | **CRITICAL DASHBOARD REQUIREMENT.** Root `package.json` contains only monorepo scripts (`dev:client`, `dev:server`, `install:all`, `start:server`). It has **no** `build` script. In Vercel Project Settings, the **Root Directory MUST be set to `client`**. When set to `client`, Vercel runs `npm run build` (`vite build`), outputting to `client/dist`. |
| **SPA Route Rewrites** | [client/vercel.json](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/vercel.json) | **VERIFIED.** Contains `{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }`. All client-side React routes (`/login`, `/register`, `/dashboard`, `/book-ride`, `/my-rides`, `/driver/dashboard`) rewrite cleanly to `/index.html`, eliminating HTTP 404s on browser reloads and deep links. |
| **Production API URL Safety** | [client/src/services/apiClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/apiClient.js) | **VERIFIED.** Function `normalizeApiBaseUrl` trims whitespace, strips trailing slashes, appends `/api`, and avoids double `/api/api`. When `import.meta.env.PROD === true`, any configuration pointing to `localhost` or `127.0.0.1` on non-local hosts throws `ERR_INVALID_PROD_API_URL`. Silent localhost fallbacks in production are strictly prevented. |
| **Socket.IO Host Resolution** | [client/src/services/socketClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/socketClient.js) | **VERIFIED.** Prefers `VITE_SOCKET_URL`. If unset, automatically derives the WebSocket host from `VITE_API_URL` by stripping `/api`. In production deployments, rejects localhost (`ERR_INVALID_PROD_SOCKET_URL`) and throws `ERR_MISSING_PROD_SOCKET_CONFIG` if unconfigured. |
| **Client Secret Scanning** | [client/src/services/apiClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/apiClient.js) | **VERIFIED.** At module initialization, scans `import.meta.env` keys. If any variable name contains `SECRET`, `PASSWORD`, `PRIVATE_KEY`, or `MONGODB`, throws `ERR_EXPOSED_SECRET_IN_CLIENT`, halting bundle execution before credentials can leak. |
| **Dev Tool Gating** | [client/src/components/driver/DriverGpsCard.jsx](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/components/driver/DriverGpsCard.jsx)<br>[client/src/components/driver/DriverActiveTripConsole.jsx](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/components/driver/DriverActiveTripConsole.jsx)<br>[client/src/pages/DriverDashboardPage.jsx](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/pages/DriverDashboardPage.jsx) | **VERIFIED.** Gated by `isDev = Boolean(import.meta.env?.DEV || import.meta.env?.VITE_ENABLE_DEV_TOOLS === 'true')`. In production builds, `#dev-gps-simulation-panel`, city presets (MG Road, Indiranagar, Koramangala), and coordinate override steppers are completely omitted from the DOM. |
| **Route Code Splitting** | [client/src/App.jsx](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/App.jsx)<br>[client/src/layouts/MainLayout.jsx](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/layouts/MainLayout.jsx) | **VERIFIED.** All 8 routes are dynamically loaded via `React.lazy()` with `<Suspense>` fallback. Main bundle is 320.86 kB (100.86 kB gzip) with zero oversized chunk warnings. |

### 2.2 Backend Configuration (Render & Express)

| Configuration Item | File Path | Verified Status & Architectural Behavior |
|---|---|---|
| **Host Binding & Port** | [server/src/server.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js) | **VERIFIED.** `httpServer.listen(config.port, '0.0.0.0', ...)` binds to all network interfaces on the dynamically assigned `PORT` provided by Render (`parsePositiveInt(process.env.PORT, 5000, 'PORT')`). |
| **Runtime Environment Validation** | [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js) | **VERIFIED.** Function `parseNodeEnv()` strictly requires `NODE_ENV` to be `'development'`, `'production'`, or `'test'`. Unsupported values trigger fatal startup failure with `ERR_INVALID_NODE_ENV`. |
| **CORS Origins & Wildcard Rejection** | [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js) | **VERIFIED.** Function `parseCorsOrigins()` reads `CORS_ORIGIN` and `CLIENT_URL`. Wildcard `*` is stripped because `credentials: true` is enabled. The exact Vercel frontend URL must be set in `CORS_ORIGIN`. |
| **Reverse Proxy Trust** | [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js) | **VERIFIED.** Function `parseTrustProxy()` defaults to `1` in production, correctly extracting client IPs from Render's reverse proxy for rate limiters. |
| **Secret Validation Fail-Fast** | [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js) | **VERIFIED.** In non-test environments, if `MONGODB_URI` or `JWT_SECRET` is unset or empty, the server logs a fatal error and terminates immediately with `process.exit(1)`. |
| **Database Connection & Error Sanitization** | [server/src/config/db.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/db.js) | **VERIFIED.** `connectDB()` logs only `conn.connection.host` on success. On connection failure, logs `error.message` and exits with `process.exit(1)`, never exposing the raw URI or credentials. |
| **Health & Readiness Endpoints** | [server/src/controllers/healthController.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/controllers/healthController.js)<br>[server/src/routes/healthRoutes.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/routes/healthRoutes.js) | **VERIFIED.**<br>• `GET /api/health`: 200 when DB connected and ready; 503 during failover/shutdown.<br>• `GET /api/health/live`: Fast process liveness probe.<br>• `GET /api/health/ready`: Cloud readiness probe evaluating DB connection and presence reconciliation. |
| **Graceful Shutdown** | [server/src/server.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js) | **VERIFIED.** Handles `SIGTERM`/`SIGINT`. Rejects new requests with HTTP 503, halts background workers, closes Socket.IO and HTTP listeners, drains active requests, and closes MongoDB within a bounded 10s deadline (`SHUTDOWN_TIMEOUT_MS`). |
| **Production Seed Script Guard** | [server/scripts/seed_phase4_drivers.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/scripts/seed_phase4_drivers.js) | **VERIFIED.** Function `assertNotProduction()` aborts with `ERR_PRODUCTION_SEED_BLOCKED` and `process.exit(1)` if `NODE_ENV === 'production'`. Test driver accounts with static passwords cannot be seeded into production. |

### 2.3 Git Ignore & Environment Templates

- **Root `.gitignore`:** Strictly ignores `.env`, `.env.local`, `.env.*.local`, `node_modules/`, `dist/`, `server/logs/`.
- **Client `.gitignore`:** Ignores `.env`, `.env.*` (with exception for `!.env.example`).
- **Git Tracking Verification:** Ran `git ls-files | findstr "\.env"`: confirmed only `.env.example`, `client/.env.example`, and `server/.env.example` are tracked in Git. No real secrets exist in version control.
- **Local `.env` Verification:** `server/.env` was verified via `git check-ignore` to confirm it is completely excluded from Git commits.

---

## 3. MongoDB Atlas Network Strategy Analysis

### 3.1 Known Facts from Source Code & Architecture
1. **Connection String Format:** The application expects a standard SRV URI (`mongodb+srv://...`). The `mongodb+srv://` protocol automatically enforces **TLS 1.2+ encryption in transit**.
2. **Schema-Managed Compound Indexes:** Indexes on `DriverProfile` and `RideRequest` are defined in Mongoose schemas and automatically synchronized on connection.
3. **Connection Failure Behavior:** The server fails fast and exits with `process.exit(1)` if MongoDB cannot be reached at boot.

### 3.2 Information Still Needed to Finalize Network Strategy
Before configuring Atlas Network Access, the operator must confirm:
1. **Render Service Plan Type:**
   - *Free / Individual / Starter ($7/mo):* Uses dynamic outbound IP addresses that change over time.
   - *Enterprise / Dedicated Egress:* Provides dedicated static egress IP addresses.
2. **Atlas Cluster Tier:**
   - *M0 (Free) / M2 / M5 (Shared):* Do not support VPC Peering or AWS PrivateLink.
   - *M10+ (Dedicated):* Supports VPC Peering, PrivateLink, and granular network policies.

### 3.3 Evaluation of Network Access Strategies

```mermaid
graph TD
    subgraph Strategy_A [Strategy A: Dedicated Static Egress]
        R_Ent[Render Enterprise / Static Proxy] -->|Static IP e.g. 198.51.100.12/32| A_Allow[Atlas Restricted Allowlist]
    end
    subgraph Strategy_B [Strategy B: Cloud VPC Peering]
        R_VPC[Render VPC / AWS VPC] -->|PrivateLink / Peering| A_VPC[Atlas Dedicated VPC]
    end
    subgraph Strategy_C [Strategy C: Dynamic Egress + Hardened Controls]
        R_Dyn[Render Standard Dynamic IPs] -->|0.0.0.0/0 + Strong Auth| A_Dyn[Atlas Open Network Access]
    end
```

#### Strategy Comparison:
1. **Strategy A (Dedicated Static IP — Recommended for High-Security Enterprise):**
   - *Requirements:* Render Enterprise plan OR a dedicated forward proxy (e.g. QuotaGuard Static / Fixie Socks).
   - *Atlas Network Setting:* Allowlist only the specific outbound IP(s) (`/32`).
   - *Trade-off:* Incurs extra infrastructure cost ($15–$50+/mo) or requires enterprise tier.
2. **Strategy B (VPC Peering / PrivateLink — Recommended for Dedicated Cloud):**
   - *Requirements:* Render Enterprise + Atlas M10+.
   - *Atlas Network Setting:* Private IP peering. Traffic never crosses public internet.
   - *Trade-off:* Only available on dedicated/enterprise tiers.
3. **Strategy C (Dynamic Egress with Hardened Compensating Controls — Standard Low-Cost Staging):**
   - *When Applicable:* Render Starter ($7/mo) or Free tier where outbound IPs are dynamic.
   - *Atlas Network Setting:* `0.0.0.0/0` (Allow access from anywhere).
   - **Mandatory Compensating Controls (Must Be Followed if Strategy C is Selected):**
     - **Least-Privilege Database User:** Create a dedicated user (e.g. `movex_staging_user`) with **strictly `readWrite` on `movex_staging` only**. NEVER assign `atlasAdmin` or `readWriteAnyDatabase`.
     - **High-Entropy Credentials:** Generate a 32+ character cryptographically random password (`openssl rand -base64 32`).
     - **Mandatory TLS:** Guaranteed by `mongodb+srv://` connection protocol.
     - **SCRAM-SHA-256 Authentication:** Enforced by Atlas.
     - **Audit Alerts:** Enable Atlas real-time alerts for repeated failed authentication attempts.

---

## 4. Single-Instance & Real-Time Constraints

### 4.1 In-Memory State Requiring a Single Instance
The following operational state resides entirely in the Node.js process memory:

1. **Driver Socket Sessions (`driverSocketSessions` in `driverPresenceService.js`):**
   - A `Map<string, Set<string>>` tracking active Socket.IO connection IDs per driver.
2. **Socket.IO Room Subscriptions (`socket.io/lib/adapter.js`):**
   - The default in-memory adapter manages subscriptions to `ride:${rideId}` and `driver:${driverUserId}`.
3. **GPS Coordinate Throttling (`locationThrottleMap` in `rideSocket.js`):**
   - A `Map<string, number>` enforcing the 1000ms minimum interval between driver coordinate packets.
4. **API Rate Limiting (`express-rate-limit` in `rateLimiter.js`):**
   - In-memory memory store tracking request counts per client IP for login, registration, ride creation, and location updates.

### 4.2 Consequences of Multi-Instance Deployment (Without Redis)
If Render is configured with 2 or more replicas:
- **Partitioned Rooms:** A passenger connected to Instance A will not receive location updates or status events emitted by a driver connected to Instance B.
- **Missed Driver Offers:** Targeted ride offers emitted on Instance A will not reach a driver whose socket is connected to Instance B.
- **Inconsistent Presence:** Driver presence sweeps on Instance A will see 0 sockets for drivers connected to Instance B, falsely marking them offline or ineligible.
- **Weakened Rate Limits:** Each instance maintains isolated counters, allowing N-times the intended traffic limit.

**Hard Rule:** **The backend MUST be deployed as a SINGLE instance (1 replica) on Render.**  
*Future Scaling Path:* Introducing `@socket.io/redis-adapter` with a managed Redis instance (e.g., Upstash or Render Redis) in a future phase will allow horizontal multi-replica scaling.

### 4.3 Consequences of Render Free-Tier Sleeping
If deployed on Render's Free tier:
- **50–90s Cold Starts:** Service sleeps after 15 minutes of inactivity. Incoming passenger requests will hang and may trigger the client's 15s timeout (`ApiError: isTimeout=true`).
- **Severed WebSockets:** All real-time connections drop when the instance goes to sleep.
- **Frozen Background Workers:** Driver presence sweeps and scheduled ride dispatch workers are frozen while the instance sleeps. Scheduled rides will miss their dispatch windows.
- **Recommendation:** Real-user testing and live staging require a paid Render Starter plan ($7/mo) with "Always On" enabled.

---

## 5. Staging Smoke-Test Readiness & Test Categorization

### 5.1 Fully Automated Tests (92 / 92 Passing)
The following regression suites were executed locally against the live Express server and MongoDB instance, achieving a **100% pass rate (0 failures, 0 skipped)**:

1. **`verify_phase8_6_history_account.js` (10/10 passed):**
   - Authentication tokens, profile fetching, ride history filtering, pagination, and role-based access.
2. **`verify_phase7f14_gps_presence.js` (14/14 passed):**
   - Location update persistence, coordinate validation, unauthorized blocks, heartbeats, stale exclusion, multi-tab recovery, monotonic coordinate protection, PII masking, worker shutdown.
3. **`verify_phase7f13_realtime_driver_offer.js` (10/10 passed):**
   - Targeted offer dispatch, customer PII masking, category filtering, unauth rejection, offer revocation, multi-tab synchronization, concurrent atomic 409 acceptances, driver rejection exclusions.
4. **`verify_phase7f12_realtime_reliability.js` (11/11 passed):**
   - Passenger/driver room recovery, forbidden joins, post-persistence cancellation events, concurrent cancel/accept safety, telemetry ordering, clean logout.
5. **`verify_phase6.js` (33/33 passed):**
   - Socket lifecycle, room access, coordinate streaming and throttling, full ride state transitions (`ACCEPTED` → `ARRIVING` → `IN_PROGRESS` → `COMPLETED`), REST fallbacks.
6. **`verify_phase7f17_e2e_reliability.js` (14/14 passed):**
   - End-to-end ride journey, concurrent race safety, late acceptance guards, disconnect preservation, REST recovery, MongoDB failover handling, presence reconciliation, compound index verification.

### 5.2 Tests Requiring Hosted Staging Environment (Render + Vercel + Atlas)
These checks cannot be simulated locally and must be verified after initial staging deployment:
- **CORS Negotiation:** Real cross-origin preflight (`OPTIONS`) between Vercel and Render domains.
- **Reverse Proxy Headers:** `X-Forwarded-For` and `X-Forwarded-Proto` header passing under Render's proxy with `TRUST_PROXY=1`.
- **Public Network WebSocket Transport:** Real-time WebSocket connection stability over public internet and cellular proxies with fallback to polling.
- **Public SPA Routing:** Vercel edge delivery of `/index.html` on deep links and browser refreshes.
- **Atlas Remote Latency:** Query and write performance over internet TLS connections.

### 5.3 Tests Requiring a Real Browser
These checks require a desktop or mobile browser:
- **Visual Gating of QA Tools:** Confirming the DOM in production contains no `#dev-gps-simulation-panel` or city preset buttons.
- **Session Restoration:** Verifying seamless page reloads without unauthenticated flash.
- **Stale Telemetry UX:** Verifying the UI badge displays `⚠️ Telemetry Stale` when telemetry pauses >45s.
- **Manual Reconnect Action:** Verifying the user can click "🔄 Reconnect Real-Time" after a simulated network drop.

### 5.4 Tests Requiring Physical Hardware (Explicitly Skipped Locally)
- **Physical Device GPS:** Real hardware satellite fix via `navigator.geolocation.watchPosition`.
- **Cellular Network Handover:** Real device transition from Wi-Fi to 4G/5G mobile data.
- **OS Background Tab Throttling:** Mobile OS behavior when the browser tab is backgrounded or screen locked.

---

## 6. Safe Staging Deployment Checklist (Execution Order)

Follow this strict step-by-step sequence when deployment is authorized:

```mermaid
sequenceDiagram
    participant Op as Operator
    participant Atlas as MongoDB Atlas
    participant Render as Render (Backend)
    participant Vercel as Vercel (Frontend)

    Note over Op,Atlas: Step 1: Database Setup
    Op->>Atlas: Create Cluster & Database (movex_staging)
    Op->>Atlas: Create User (readWrite on movex_staging only)
    Op->>Atlas: Configure Network Access (Strategy A or C)
    Op->>Atlas: Copy SRV Connection String

    Note over Op,Render: Step 2: Backend Provisioning
    Op->>Render: Create Web Service (Root: server)
    Op->>Render: Configure 1 Instance (Single-instance rule)
    Op->>Render: Set Env (NODE_ENV, MONGODB_URI, JWT_SECRET, TRUST_PROXY=1)
    Op->>Render: Deploy Backend & Verify /api/health

    Note over Op,Vercel: Step 3: Frontend Provisioning
    Op->>Vercel: Create Project (Root Directory: client)
    Op->>Vercel: Set Env (VITE_API_URL=Render HTTPS, VITE_SOCKET_URL=Render HTTPS)
    Op->>Vercel: Deploy Frontend & Obtain Live URL

    Note over Op,Render: Step 4: CORS Synchronization
    Op->>Render: Update CORS_ORIGIN to match Vercel URL
    Op->>Render: Redeploy Backend (Zero-Downtime)

    Note over Op,Vercel: Step 5: Post-Deploy Smoke Testing
    Op->>Vercel: Run 10-Step Operational Staging Smoke Tests
```

### Detailed Checklist:

#### Step 1: MongoDB Atlas Preparation
- [ ] Create cluster (M0 sandbox or M10+ staging).
- [ ] Create database user `movex_staging_user` with `readWrite` strictly scoped to `movex_staging`.
- [ ] Apply network access rule (restricted static IP if enterprise proxy, or `0.0.0.0/0` with strong 32+ character password).
- [ ] Securely record SRV connection string without committing to version control.

#### Step 2: Render Backend Deployment
- [ ] Create Web Service connected to Git repository.
- [ ] **Root Directory:** Set to `server`.
- [ ] **Build Command:** `npm install`.
- [ ] **Start Command:** `node src/server.js`.
- [ ] **Instance Count:** Set to **1** (single-instance restriction).
- [ ] **Health Check Path:** Set to `/api/health` or `/api/health/ready`.
- [ ] **Environment Variables:**
  - `NODE_ENV`: `production`
  - `MONGODB_URI`: (Atlas SRV URI)
  - `JWT_SECRET`: (Random 32+ character string)
  - `JWT_EXPIRES_IN`: `7d`
  - `TRUST_PROXY`: `1`
  - `CORS_ORIGIN`: (Leave blank or set to temporary placeholder until Step 3)
- [ ] Deploy and verify: `curl https://<render-slug>.onrender.com/api/health` returns HTTP 200 with `database.status: "connected"`.

#### Step 3: Vercel Frontend Deployment
- [ ] Create Project connected to Git repository.
- [ ] **Root Directory:** Set to `client` (**MANDATORY**).
- [ ] **Framework Preset:** Vite.
- [ ] **Build Command:** `npm run build`.
- [ ] **Output Directory:** `dist`.
- [ ] **Environment Variables:**
  - `VITE_API_URL`: `https://<render-slug>.onrender.com`
  - `VITE_SOCKET_URL`: `https://<render-slug>.onrender.com`
  - `VITE_ENABLE_DEV_TOOLS`: `false`
- [ ] Deploy and obtain live frontend domain (e.g. `https://movex-staging.vercel.app`).

#### Step 4: CORS Alignment on Render
- [ ] Open Render Dashboard.
- [ ] Set `CORS_ORIGIN` to the exact Vercel frontend domain: `https://movex-staging.vercel.app`.
- [ ] Trigger a manual redeploy of the Render backend to activate the new CORS origin.

#### Step 5: Post-Deployment Smoke Verification
- [ ] Verify `https://movex-staging.vercel.app/` loads homepage.
- [ ] Verify SPA routing on reload (`/login`, `/register`, `/book-ride`).
- [ ] Register new passenger account.
- [ ] Log in as driver on `/driver/dashboard`: confirm dev simulation tools are absent.
- [ ] Request a ride as passenger: confirm driver receives offer without customer PII.
- [ ] Driver accepts ride atomically: confirm passenger tracking view updates.
- [ ] Stream driver GPS coordinates: confirm real-time movement and 45s stale-telemetry warning.
- [ ] Complete trip through lifecycle (`ARRIVING` → `IN_PROGRESS` → `COMPLETED`).
- [ ] Verify completed trip in passenger `/my-rides`.
- [ ] Log out: confirm token cleanup and Socket.IO disconnect.

---

## 7. Blockers, Risks & Required Decisions

| Item | Type | Required Decision / Action |
|---|---|---|
| **Vercel Root Directory** | Configuration Blocker | Must be explicitly configured to `client` in Vercel settings; otherwise the build will fail immediately. |
| **Single-Instance Enforcement** | Architectural Blocker | Render instance count must be locked to 1 replica. Multi-instance scaling is blocked until a Redis adapter is introduced. |
| **Atlas Network Access** | Security Risk / Decision | Operator must decide between Strategy A (Static Egress via Enterprise/Proxy) and Strategy C (Dynamic Egress `0.0.0.0/0` with high-entropy credentials and scoped permissions). |
| **Render Plan Selection** | Operational Risk / Decision | Operator must decide whether to use Render Free tier (accepting 50s+ cold starts and sleeping WebSockets) or Render Starter ($7/mo with Always On). |

---

## 8. Explicit Non-Deployment Confirmation & Stop Condition

- **No Deployment Executed:** In accordance with Strict Rule #1, no deployment commands, cloud provisioning, or live network changes were made.
- **No Remote Resources Altered:** No Render, Vercel, or MongoDB Atlas configurations were modified.
- **Preflight Complete:** This read-only audit is concluded. Awaiting explicit operator review and approval before any deployment steps are initiated.

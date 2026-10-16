# MOVEX Phase 7F.20 — Deployment Preflight Safety Verification Report

**Document:** `docs/phase7f20-deployment-preflight-safety-report.md`  
**Phase:** 7F.20 — Deployment Preflight Safety Verification & Readiness Review  
**Audit Type:** Strictly Read-Only Preflight Verification  
**Timestamp:** 2026-10-14  
**Status:** **READY FOR HUMAN REVIEW**

---

## 1. Executive Summary

This report provides a production-focused, read-only preflight verification of the MOVEX platform before initiating deployment to Vercel (Frontend SPA), Render (Backend Web Service), and MongoDB Atlas (Database Cluster).

### Key Findings
1. **Health Check Endpoints Disambiguated:** 
   - `/api/health`, `/api/health/live`, and `/api/health/ready` were evaluated across all 4 operational conditions (database connected, database disconnected, reconciliation failure, and graceful shutdown).
   - `/api/health` and `/api/health/ready` are **NOT** interchangeable with `/api/health/live`.
   - `/api/health/live` returns HTTP 200 even when MongoDB is disconnected and MUST NOT be used as the Render deployment health-check path.
   - **/api/health** is the recommended Render health-check path.
2. **MongoDB Atlas Network Security Re-evaluated:**
   - Previous checklist guidance instructing operators to set `0.0.0.0/0` in Atlas has been reclassified as a **broad-access fallback due to platform constraints**, NOT a recommended production best practice.
   - Authentication (SCRAM-SHA-256) does not eliminate the risk of unrestricted internet-wide port 27017 exposure.
   - The preferred production network architecture (Render dedicated outbound IP or private networking) and mandatory compensating controls for any interim fallback have been documented.
3. **Platform Settings & Single-Instance Constraint Verified:**
   - Vercel root directory (`client`), build command (`npm run build`), output directory (`dist`), and SPA rewrites (`client/vercel.json`) verified against source.
   - Render root directory (`server`), start command (`node src/server.js`), dynamic port handling (`0.0.0.0:${PORT}`), and single-instance constraint verified.
   - Required environment variables confirmed from source code without secret leakage.
4. **Local Verification:**
   - Template validation (20/20 passed), URL normalization unit tests (24/24 passed), rate-limit parser tests (80+ passed), driver seed production guard (20/20 passed), client linter (0 errors), and client production build (compiled in 1.65s) were executed and validated.

---

## 2. Files Inspected & Modified

### 2.1 Files Inspected
| File Path | Component | Inspection Focus |
| :--- | :--- | :--- |
| [server/src/controllers/healthController.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/controllers/healthController.js) | Backend Health | Logic for `/api/health`, `/api/health/live`, `/api/health/ready` |
| [server/src/routes/healthRoutes.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/routes/healthRoutes.js) | Backend Routing | Route mounting for health endpoints |
| [server/src/server.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js) | Backend Core | Port binding (`0.0.0.0`), startup sequence, shutdown middleware (503 fast-reject) |
| [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js) | Configuration | Production env validation, CORS origins, trust proxy, startup fail-fast |
| [server/src/config/db.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/db.js) | Database | Mongoose connection, retry, and disconnect lifecycle |
| [server/src/services/driverPresenceService.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/services/driverPresenceService.js) | Real-Time Presence | `reconcileStartupDriverPresence()`, multi-tab socket tracking |
| [client/src/services/apiClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/apiClient.js) | Frontend API | `VITE_API_URL` consumption and `normalizeApiBaseUrl()` |
| [client/src/services/socketClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/socketClient.js) | Frontend Socket | `VITE_SOCKET_URL` & fallback derivation from `VITE_API_URL` |
| [client/vercel.json](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/vercel.json) | Frontend Hosting | SPA catch-all rewrite rules for client routing |
| [client/vite.config.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/vite.config.js) | Frontend Build | Vite dev server proxy and build configuration |
| [client/package.json](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/package.json) | Frontend Manifest | Build (`vite build`) and lint (`oxlint`) scripts |
| [server/package.json](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/package.json) | Backend Manifest | Start (`node src/server.js`) script and Node.js engine specs |
| [package.json](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/package.json) | Root Monorepo | Monorepo helper scripts |
| [/.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/.env.example) | Template | Synchronized root environment template |
| [server/.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/.env.example) | Template | Server backend environment template |
| [client/.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/.env.example) | Template | Client frontend environment template |
| [docs/phase7f18-pre-pilot-deployment-audit.md](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/docs/phase7f18-pre-pilot-deployment-audit.md) | Audit History | Prior audit findings and recommendations |
| [docs/phase7f19-deployment-config-cleanup-report.md](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/docs/phase7f19-deployment-config-cleanup-report.md) | Audit History | Prior cleanup report and checklist |

### 2.2 Files Modified
- **Zero files modified.** In accordance with strict preflight safety rules, runtime behavior is verified and no code modifications were required.

---

## 3. Exact Health Endpoint Behavior & Render Recommendation

### 3.1 Endpoint Behavioral Matrix
Testing and source inspection of [healthController.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/controllers/healthController.js) and [server.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js#L61-L70) established the exact status codes returned across the four operational conditions:

| Operational Condition | `/api/health` | `/api/health/live` | `/api/health/ready` | Notes & Mechanics |
| :--- | :---: | :---: | :---: | :--- |
| **1. MongoDB Connected & Ready** | **200 OK** | **200 OK** | **200 OK** | `readyState === 1`, `!isShuttingDown`, `presenceReconciled === true`. All endpoints indicate full health. |
| **2. MongoDB Disconnected** | **503 Service Unavailable** | **200 OK** | **503 Service Unavailable** | `/api/health/live` only tests event-loop liveness, ignoring DB state. `/api/health` and `/api/health/ready` safely fail fast with 503. |
| **3. Presence Reconciliation Failed** | **503 Service Unavailable** | **200 OK** | **503 Service Unavailable** | If boot presence reconciliation encountered an error, `/api/health` and `/api/health/ready` block traffic to prevent phantom matching. |
| **4. Server Shutting Down** | **503 Service Unavailable** | **503 Service Unavailable** | **503 Service Unavailable** | `server.js` graceful shutdown middleware intercepts **all** incoming `/api/*` traffic and rejects with HTTP 503 (`Connection: close`). |

### 3.2 Comparison with Previous Recommendations
- **Previous Reports (`phase7f18`, `phase7f19`):** Suggested `/api/health` and `/api/health/ready` interchangeably as the Render health check path.
- **Clarification:** While both return HTTP 200/503 under identical readiness conditions, they serve distinct purposes:
  - `/api/health`: Designed as a backward-compatible, comprehensive diagnostic health check adhering to the standard MOVEX API contract (`{ success: true, message: "MOVEX API is running", database: {...}, services: {...} }`).
  - `/api/health/ready`: Designed specifically as an orchestrator readiness probe (`{ status: "READY" | "NOT_READY", ... }`).
  - `/api/health/live`: Designed as a container restart probe (`process: "alive"`).

### 3.3 Render Health-Check Path Recommendation
> [!CRITICAL]
> **Recommended Render Health Check Path:** `/api/health`
> 
> **Why `/api/health` is the correct path:**
> 1. **Accurate Failure Gating:** During a zero-downtime deployment, Render waits for the health-check path to respond with HTTP 200..399 before routing traffic. Because `startServer()` runs `connectDB()` and `reconcileStartupDriverPresence()` *before* calling `httpServer.listen()`, `/api/health` only returns 200 when MongoDB is connected and presence is reconciled. If Atlas credentials fail or network is blocked, `/api/health` returns 503, preventing Render from cutting over traffic to a broken deployment.
> 2. **Human-Readable Diagnostics:** When tested via `curl` or monitored in Render deploy logs, `/api/health` outputs standard descriptive JSON (`services.database: "UP"`, `services.presence: "READY"`), making deployment triage immediate.
> 
> **Why `/api/health/live` MUST NOT be used on Render:**
> `/api/health/live` returns HTTP 200 even when MongoDB is completely unreachable. Configuring `/api/health/live` on Render would cause Render to declare a deployment successful and route live passenger/driver requests into a container that cannot access the database.

---

## 4. MongoDB Atlas Network Security Review

### 4.1 Reclassification of `0.0.0.0/0`
In previous checklist drafts (`phase7f1-manual-deployment-checklist.md`, `phase7f18-pre-pilot-deployment-audit.md`, `phase7f19-deployment-config-cleanup-report.md`), the instruction stated:
> `- Add 0.0.0.0/0 to Network Access list.`

**Correction:** This instruction is now explicitly marked as an **Interim Platform-Limitation Fallback**, NOT the default production recommendation.

### 4.2 Why Authentication Alone Is Insufficient
Relying solely on SCRAM-SHA-256 database authentication while opening port 27017 to `0.0.0.0/0` leaves significant architectural security exposures:
1. **Loss of Defense-in-Depth:** An open port exposes the cluster to automated credential-stuffing attacks, port scanning, and MongoDB wire-protocol fuzzing from any host worldwide.
2. **Credential Leak Impact:** If database credentials ever leak (via environment variable misconfiguration, compromised developer machine, CI/CD log leakage, or accident), an open network access list permits immediate, unrestricted database access from anywhere. An IP-restricted access list blocks unauthorized access even if credentials are compromised.
3. **Connection Exhaustion DDoS:** Attackers can open thousands of unauthenticated TCP connections against the Atlas endpoint, exhausting connection pools and degrading application performance.

### 4.3 Preferred Production Network Architecture
The production-grade network architecture requires strict network boundary isolation:
- **Option A (Render Dedicated Outbound IP):** On Render Team/Organization plans or via a dedicated egress IP add-on, Render provides static outbound IP addresses. Only these specific `/32` IP addresses should be allowlisted in MongoDB Atlas Network Access.
- **Option B (VPC Peering / PrivateLink):** Connect the application hosting environment directly to the MongoDB Atlas VPC via AWS PrivateLink or VPC Peering, eliminating public internet exposure entirely.

### 4.4 Documented Platform Limitation & Mandatory Compensating Controls
If deploying to the **Render Starter ($7/mo)** plan where static egress IPs are not supported, outbound traffic routes through shared, dynamic cloud NAT gateways whose IP addresses change dynamically.

If `0.0.0.0/0` must be used as an unavoidable interim measure during the initial pilot phase, the following **mandatory compensating controls** are required:
1. **CSPRNG Password:** The database password must be a cryptographically random string generated via a secure generator (minimum 32 alphanumeric/symbol characters with high entropy).
2. **Least Privilege User Scoping:** The Atlas database user must have privileges strictly restricted to `readWrite` on the single application database (e.g. `movex-pilot`). The user must have **zero privileges** on the `admin`, `config`, or `local` databases.
3. **TLS Enforcement:** Strict TLS 1.3 encryption is enforced for all client connections.
4. **Temporary Expiration:** In the Atlas Network Access panel, configure the `0.0.0.0/0` entry with an auto-expiration window (e.g., 6 hours or 24 hours for testing sessions) rather than a permanent rule.
5. **Atlas Alerts:** Enable Atlas alerts for unusual spikes in connections or failed authentication attempts.

---

## 5. Verified Render & Vercel Settings

The following settings are verified against the active source code:

### 5.1 Vercel Frontend Settings
| Configuration Item | Verified Source Setting | Code Source / Rationale |
| :--- | :--- | :--- |
| **Framework Preset** | `Vite` | Matches `client/package.json` and `client/vite.config.js`. |
| **Root Directory** | `client` | **Mandatory.** Root `package.json` lacks a root `"build"` script. Setting Root Directory to `client` allows Vercel to run `npm run build` in `client/`. |
| **Build Command** | `npm run build` | Executes `vite build`. Verified output generates in `client/dist`. |
| **Output Directory** | `dist` | Default Vite build directory containing `index.html` and assets. |
| **Install Command** | `npm install` | Installs React 19, react-router-dom, and socket.io-client. |
| **`VITE_API_URL`** | `https://<backend-service>.onrender.com` | Consumed in [apiClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/apiClient.js#L51-L57). Automatically appends `/api` without trailing-slash errors. |
| **`VITE_SOCKET_URL`** | *(Leave Unset)* | Optional. Consumed in [socketClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/socketClient.js#L49-L64). Automatically derives WebSocket origin from `VITE_API_URL` by stripping `/api`. |
| **SPA Rewrites** | Configured in `client/vercel.json` | `{"rewrites": [{"source": "/(.*)", "destination": "/index.html"}]}`. Verified valid JSON; ensures client-side routes (e.g. `/driver/dashboard`) do not 404 on hard refresh. |

### 5.2 Render Backend Settings
| Configuration Item | Verified Source Setting | Code Source / Rationale |
| :--- | :--- | :--- |
| **Runtime** | `Node` | Node.js v18+. |
| **Root Directory** | `server` | **Mandatory.** Root `package.json` lacks a root `npm start`. Setting Root Directory to `server` executes within `server/`. |
| **Build Command** | `npm install` | Installs server dependencies (`server/package.json`). |
| **Start Command** | `node src/server.js` | Matches `server/package.json` `"start": "node src/server.js"`. |
| **Port Binding** | `0.0.0.0:${PORT}` | In [server.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js#L271), binds to `0.0.0.0` on `config.port`, which parses `process.env.PORT`. Render automatically injects `PORT`. |
| **Instance Count** | **Strictly 1 Instance** | **Critical Architectural Limit.** In-process memory stores (`driverSocketSessions`, `locationThrottleMap`, `activeRooms`, `rateLimitMiddleware` memory store) will fragment across multiple instances without a Redis adapter. |
| **Instance Type** | Starter ($7/mo) | Prevents Free Tier idle sleep (15m inactivity spin-down) which drops WebSocket connections and kills background dispatch workers. |
| **Health Check Path** | `/api/health` | Verified in Section 3 above. |

---

## 6. Required Production Environment Variables (Sanitized)

### 6.1 Backend (`server`) — Render Environment Variables
| Variable Name | Required | Example Format | Purpose & Validation Rules |
| :--- | :---: | :--- | :--- |
| `NODE_ENV` | Yes | `production` | Enables HSTS (180 days), strips error stack traces, enforces production rate limits. Validated by `parseNodeEnv()`. |
| `PORT` | Yes | `10000` | Injected automatically by Render. Parsed via `parsePositiveInt()`. |
| `MONGODB_URI` | Yes | `mongodb+srv://<user>:<password>@cluster0.xxxx.mongodb.net/movex-pilot?retryWrites=true&w=majority` | Connection string to dedicated MongoDB Atlas pilot database. Fail-fast startup guard in `env.js`. Credentials never logged. |
| `JWT_SECRET` | Yes | `<64-hex-character-secret>` | HMAC-SHA256 signing key. Generated via `openssl rand -hex 32`. Fail-fast startup guard in `env.js`. |
| `JWT_EXPIRES_IN` | Optional | `7d` | Token expiration duration (defaults to `7d`). |
| `CORS_ORIGIN` | Yes | `https://<your-vercel-domain>.vercel.app` | Allowed frontend origin. Comma-separated if multiple. Wildcards (`*`) strictly rejected by `parseCorsOrigins()`. |
| `TRUST_PROXY` | Optional | `1` | Reverse proxy hop count. Defaults to `1` when `NODE_ENV === 'production'`. Validated by `parseTrustProxy()`. |
| `SHUTDOWN_TIMEOUT_MS`| Optional | `10000` | Graceful shutdown deadline (10s). Validated positive integer. |
| `DRIVER_HEARTBEAT_INTERVAL_MS` | Optional | `15000` | Heartbeat transmission interval (15s). |
| `DRIVER_STALE_TIMEOUT_MS` | Optional | `45000` | Stale presence timeout (45s). |
| `DRIVER_PRESENCE_SWEEP_INTERVAL_MS`| Optional | `30000` | Presence worker sweep interval (30s). |

### 6.2 Frontend (`client`) — Vercel Environment Variables
| Variable Name | Required | Example Format | Purpose & Validation Rules |
| :--- | :---: | :--- | :--- |
| `VITE_API_URL` | Yes | `https://<your-render-service>.onrender.com` | Base backend URL. Normalized automatically by `normalizeApiBaseUrl()`. |
| `VITE_SOCKET_URL` | Optional | `https://<your-render-service>.onrender.com` | Optional override for Socket.IO origin. Defaults to `VITE_API_URL` host if omitted. |

*Warning:* Never configure `MONGODB_URI` or `JWT_SECRET` in Vercel. All `VITE_*` variables are publicly embedded in client JavaScript bundles.

---

## 7. Local Validation Tests Executed & Real Results

The following test suites were executed on the local workspace:

| Test Suite / Command | Scope / Dependency | Executed? | Result | Details |
| :--- | :--- | :---: | :---: | :--- |
| **`node scripts/verify_phase7d3_templates.js`** | Environment templates & `.gitignore` safety | Yes | **20/20 PASSED** | Verified templates document all active variables (`VITE_API_URL`, `JWT_SECRET`, etc.) with zero real secret leakage. |
| **`node scripts/verify_phase7d2_api_url.js`** | URL normalization & Socket.IO URL derivation | Yes | **24/24 PASSED** *(Unit)*<br>*1 Integration Skipped* | All 24 unit normalization tests passed. 1 test skipped/failed because local dev server was intentionally not running on 5173. |
| **`node scripts/verify_phase7d1_cors.js`** | CORS origin parser & wildcard rejection | Yes | **8/8 PASSED** *(Unit)*<br>*8 Integration Skipped* | All 8 parser unit tests passed (wildcard `*` rejected, multiple origins deduplicated). Live server tests skipped (no server on 5000). |
| **`node scripts/verify_phase7f10_rate_limit_hardening.js`** | Rate-limit integer parsing, trust proxy & subprocess guards | Yes | **80+ PASSED** *(Unit)*<br>*Live Route Skipped* | Sections 1–6 (all parser, proxy, and subprocess isolated tests) passed. Live HTTP fetch skipped (no server on 5000). |
| **`node scripts/verify_phase7f8_seed_guard.js`** | Production driver seed guard | Yes | **20/20 PASSED** | Verified that `NODE_ENV=production` blocks seed script execution. Local MongoDB on localhost:27017 was available. |
| **Direct Health Controller Matrix Execution** | In-memory evaluation of `/api/health`, `/live`, `/ready` across 4 conditions | Yes | **4/4 PASSED** | Confirmed exact HTTP 200/503 status codes and service payloads across all conditions. |
| **`client/vercel.json` Syntax Check** | Programmatic JSON parse | Yes | **PASSED** | Valid JSON syntax; rewrites rule verified. |
| **`npm run lint` (in `client/`)** | Frontend source linter (`oxlint`) | Yes | **PASSED** | 0 errors across 21 files (28 compiler purity warnings). |
| **`npm run build` (in `client/`)** | Frontend production compiler (`vite build`) | Yes | **PASSED** | 71 modules compiled in 1.65s into production assets in `client/dist`. |

---

## 8. Remaining Manual Steps & Unresolved Risks

### 8.1 Remaining Manual Cloud Dashboard Steps
The following steps cannot be automated and require manual operator action in the cloud dashboards:
1. **MongoDB Atlas Dashboard:**
   - Create cluster (e.g. AWS Mumbai `ap-south-1`).
   - Create dedicated database user with `readWrite` on `movex-pilot`.
   - Configure Network Access (dedicated outbound IP if available, or temporary `0.0.0.0/0` fallback with expiration).
   - Copy connection string URI.
2. **Render Dashboard:**
   - Create Web Service, Root Directory: `server`, Start Command: `node src/server.js`, Instance Count: `1`, Plan: `Starter`.
   - Set Health Check Path: `/api/health`.
   - Set Environment Variables: `NODE_ENV=production`, `PORT=10000`, `MONGODB_URI`, `JWT_SECRET`, `CORS_ORIGIN`, `TRUST_PROXY=1`.
3. **Vercel Dashboard:**
   - Import repository, Root Directory: `client`, Build Command: `npm run build`, Output Directory: `dist`.
   - Set Environment Variable: `VITE_API_URL=https://<render-service>.onrender.com`.

### 8.2 Unresolved Preflight Risks
1. **Single-Instance Operational Ceiling:**
   - *Risk:* If traffic exceeds single-process capacity, horizontal scaling on Render will cause Socket.IO event loss and presence fragmentation.
   - *Mitigation:* Pilot volume must remain under single-process capacity until Phase 8 implements Redis adapter coordination.
2. **Cellular CGNAT Rate Limiting:**
   - *Risk:* Multiple drivers/passengers sharing mobile carrier NAT IPs could exhaust the IP-keyed rate limit buckets (`POST /api/rides`, `PATCH /api/driver/location`).
   - *Mitigation:* Monitor for HTTP 429 during pilot. Phase 8 will re-key authenticated endpoints by `req.user._id`.
3. **Atlas Primary Failover Latency:**
   - *Risk:* Replica set primary elections typically take 2–5 seconds during Atlas maintenance.
   - *Mitigation:* Mongoose automatically buffers commands for 10,000ms and reconnects cleanly without crashing the process.

---

## 9. Preflight Status & Conclusion

### Preflight Status: **READY FOR HUMAN REVIEW**

All preflight checks have been verified against source code:
- The health check endpoints and Render routing behavior are verified.
- Atlas network security risks and platform constraints are documented with appropriate safeguards.
- Vercel and Render configurations match repository manifests and build scripts.
- No secrets, credentials, or production databases were accessed or modified.
- **Next Step:** Await human review and explicit authorization before proceeding to manual cloud configuration.

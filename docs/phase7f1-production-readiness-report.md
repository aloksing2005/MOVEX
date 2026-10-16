# MOVEX Phase 7F.1 — Production Deployment Readiness Audit Report (Read-Only)

**Date:** 2026-10-14  
**Project:** MOVEX — Smart Mobility & Logistics Platform  
**Target Environment:**  
- **Frontend:** Vercel (Single-Page Application)  
- **Backend:** Render (Express.js + Socket.IO Web Service)  
- **Database:** MongoDB Atlas (M0/Dedicated Cluster)  
**Status:** Audit Complete — Pre-Deployment Findings & Architecture Assessment  
**Auditor:** Antigravity AI Pair Programmer  

---

## 1. Executive Summary

This read-only audit evaluated the MOVEX codebase for production launch readiness targeting Vercel, Render, and MongoDB Atlas. The audit strictly adhered to safety rules: no code, dependencies, environment files, or database schemas were modified, and no external services were provisioned or altered.

### Key Audit Conclusions
1. **Core Business Logic is Production-Grade:** Concurrency locks (atomic conditional updates), driver acceptance conflict handling (uniform HTTP 409), role-based authorization, JWT signing, password hashing, and lease crash recovery are solidly implemented and verified across 416 regression assertions.
2. **Frontend on Vercel requires SPA Routing Configuration (Confirmed Pre-Flight Item):** Because MOVEX uses client-side routing (`react-router-dom`), deploying to Vercel without a `vercel.json` rewrite will cause hard refreshes on routes such as `/book-ride` or `/driver/dashboard` to return HTTP 404 errors.
3. **Environment Variable Alignment is Critical:** The client strictly requires `VITE_API_URL` (HTTPS) to connect to Render and avoid browser mixed-content blocks or localhost fallbacks. The backend strictly requires `CORS_ORIGIN` matching the Vercel domain to prevent CORS preflight rejections.
4. **Render Free Tier vs. Paid Tier Considerations:** On Render's Free tier, the service sleeps after 15 minutes of inactivity, which drops active Socket.IO connections and halts the background dispatch worker timer. A non-sleeping plan (Render Starter) is required for real-time operations and reliable scheduled dispatch.
5. **MongoDB Atlas Network Access:** Dynamic IP allocation on Render requires MongoDB Atlas Network Access allowlisting (`0.0.0.0/0` secured with a strong password) unless a static outbound IP add-on is used.

---

## 2. Repository Files Inspected

The following source files, templates, and configurations were inspected:
- [client/package.json](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/package.json): Scripts, dependencies, and Vite toolchain.
- [client/vite.config.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/vite.config.js): Dev server proxy, plugins, and build configuration.
- [client/src/services/apiClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/apiClient.js): Base URL normalization (`normalizeApiBaseUrl`) and fetch wrapper.
- [client/src/services/socketClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/socketClient.js): Socket.IO URL resolution (`resolveSocketUrl`) and connection lifecycle.
- [client/src/App.jsx](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/App.jsx): React Router route definitions and protected route wrappers.
- [server/package.json](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/package.json): Server scripts, dependencies, engines, and modules.
- [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js): Environment variables parsing, fail-fast checks, and CORS origin parser.
- [server/src/config/db.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/db.js): Mongoose connection logic and event listeners.
- [server/src/server.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js): HTTP server bootstrap, Socket.IO binding, and worker startup.
- [server/src/socket/index.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/socket/index.js) & [rideSocket.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/socket/rideSocket.js): Handshake JWT auth, room authorization, and telemetry throttles.
- [server/src/services/scheduledDispatchService.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/services/scheduledDispatchService.js): 15m window, atomic claims, and lease crash recovery.
- [server/src/models/User.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/models/User.js), [DriverProfile.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/models/DriverProfile.js), [RideRequest.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/models/RideRequest.js): Schemas, indexes, pre-save hooks, and methods.
- [server/src/controllers/healthController.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/controllers/healthController.js): Health check endpoint response structure.
- [.gitignore](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/.gitignore) & [client/.gitignore](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/.gitignore): Git ignore rules for credentials.
- [.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/.env.example), [server/.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/.env.example), [client/.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/.env.example): Environment variable templates.

---

## 3. Vercel Frontend Readiness Findings

| Dimension | Current Implementation | Production Requirement | Status |
|---|---|---|:---:|
| **Project Root Directory** | Subdirectory `client/` | Set Vercel "Root Directory" to `client` | **CONFIG NEEDED** |
| **Build Command** | `npm run build` (`vite build`) | Vercel runs `npm run build` automatically | **READY** |
| **Output Directory** | `dist` (within `client/`) | Vercel defaults to `dist` for Vite | **READY** |
| **SPA Refresh Routing** | No `vercel.json` file in repo | Must add `client/vercel.json` rewrite | **CONFIRMED BLOCKER** |
| **API Base URL Consumption** | `normalizeApiBaseUrl(import.meta.env.VITE_API_URL)` | Must set `VITE_API_URL=https://<render-domain>` | **CONFIG NEEDED** |
| **Socket URL Resolution** | `resolveSocketUrl()` strips `/api` from `VITE_API_URL` | Set `VITE_SOCKET_URL` or rely on `VITE_API_URL` | **READY** |
| **Mixed Content Protection** | Client makes HTTPS calls when base URL is HTTPS | Render API URL must be HTTPS | **READY** |
| **Localhost Fallbacks** | If unset, defaults to `/api` and `localhost:5000` | Prevent by supplying `VITE_API_URL` in Vercel | **CONFIG NEEDED** |
| **Secret Safety in Client** | No secrets referenced in client bundle | Kept public: only API and Socket URLs | **READY** |

### Detailed Analysis of Vercel Findings
1. **SPA Routing Rewrite (Confirmed Blocker):**
   - The application uses `react-router-dom` with browser history navigation (`/login`, `/register`, `/dashboard`, `/book-ride`, `/my-rides`, `/driver/dashboard`).
   - When deployed as a static bundle on Vercel without rewrite rules, requesting any deep link directly (or pressing F5) causes Vercel to search for a static file matching that path (e.g. `/book-ride/index.html`). Because the file does not exist, Vercel responds with HTTP 404.
   - **Remediation:** Before Vercel deployment, create a `client/vercel.json` specifying:
     ```json
     {
       "rewrites": [
         { "source": "/(.*)", "destination": "/index.html" }
       ]
     }
     ```
2. **Missing `VITE_API_URL` on Vercel:**
   - If `VITE_API_URL` is omitted, `apiClient` defaults to `/api`, which expects a same-origin proxy. Vercel static hosting does not have a proxy configured, so all API calls would fail. Setting `VITE_API_URL=https://<your-render-service>.onrender.com` in Vercel Project Settings is mandatory.

---

## 4. Render Backend Readiness Findings

| Dimension | Current Implementation | Production Requirement | Status |
|---|---|---|:---:|
| **Root Directory** | Subdirectory `server/` | Set Render "Root Directory" to `server` | **CONFIG NEEDED** |
| **Build Command** | `npm install` | Render runs `npm install` | **READY** |
| **Start Command** | `node src/server.js` | Render runs `node src/server.js` | **READY** |
| **Port Binding** | `parseInt(process.env.PORT, 10) \|\| 5000` | Binds to dynamic Render `$PORT` | **READY** |
| **Health Check Path** | `GET /api/health` returns 200 JSON | Set Render Health Check to `/api/health` | **READY** |
| **Startup Fail-Fast** | Exits with `1` if `MONGODB_URI` or `JWT_SECRET` missing | Prevents silent zombie process starts | **READY** |
| **Graceful Shutdown** | Handled in `db.js` for `SIGINT` only; no `SIGTERM` handler | Add `SIGTERM` listeners for container teardowns | **RECOMMENDED HARDENING** |
| **Filesystem Dependency** | Completely stateless; no local disk writes or file uploads | Compatible with ephemeral container disk | **READY** |
| **WebSocket Compatibility** | Socket.IO binds directly to HTTP server instance | Compatible with Render HTTP/WS proxy | **READY** |
| **Service Tier / Worker Lifecycle** | Free tier sleeps after 15m; Starter tier stays alive | Starter ($7/mo) recommended for real-time | **POTENTIAL RISK** |
| **Multi-Instance Worker Scale** | Atomic MongoDB claims prevent double-assignments | Set `DISABLE_SCHEDULED_WORKER=true` on replica web nodes | **READY** |
| **Logging & PII Exposure** | `morgan('combined')` does not log request bodies | Suppresses stack traces in `NODE_ENV=production` | **READY** |

### Detailed Analysis of Render Findings
1. **Render Free Tier Limitations:**
   - On Render Free instances, the service spins down after 15 minutes of inactivity. When asleep:
     - All active Socket.IO WebSocket connections are terminated.
     - The background dispatch worker (`setInterval`) is frozen.
     - If a scheduled pickup window opens while the service is asleep, the ride will not be dispatched until an external request wakes the container. If it wakes up after the scheduled time, the ride is marked `isOverdue: true`.
   - **Recommendation:** Use Render Starter tier ($7/month) for production deployments so the service remains continuously active.
2. **Graceful Shutdown (`SIGTERM`):**
   - Render issues `SIGTERM` when restarting, updating, or scaling containers. `server.js` currently does not intercept `SIGTERM`. Adding `process.on('SIGTERM')` to invoke `stopScheduledDispatchWorker()` and `mongoose.connection.close()` is recommended for smooth zero-downtime redeploys.

---

## 5. MongoDB Atlas Readiness Findings

| Dimension | Current Implementation | Production Requirement | Status |
|---|---|---|:---:|
| **Connection Variable** | `process.env.MONGODB_URI` | Supply standard `mongodb+srv://` connection string | **READY** |
| **Connection Timing** | `await connectDB()` strictly awaited before server listen | Never serves requests before DB is ready | **READY** |
| **Credential Masking** | Connection string is never logged in console or errors | Verified in `db.js:29` | **READY** |
| **IP Access Control** | Depends on Atlas Network Access rules | Allow `0.0.0.0/0` in Atlas (or Render outbound IPs) | **MANUAL CHECK NEEDED** |
| **User Privileges** | Uses single Mongoose user | Atlas user requires `readWrite` on target DB | **MANUAL CHECK NEEDED** |
| **Connection Pooling** | Mongoose default pool size: 100 | Atlas M0 Free (500 connections) is sufficient | **READY** |
| **Indexes & Concurrency** | Email (unique), Phone, VehicleCategory, Passenger/Created | Indexes exist on critical query paths | **READY** |
| **Scheduled Query Index** | Query scans `status`, `bookingType`, `scheduledPickupTime` | Compound index on these 3 fields recommended | **RECOMMENDED HARDENING** |

### Detailed Analysis of MongoDB Atlas Findings
1. **Network Access / IP Allowlisting:**
   - Render allocates dynamic outbound IP addresses across its cloud providers.
   - In the MongoDB Atlas dashboard under **Network Access**, adding `0.0.0.0/0` (Allow Access from Anywhere) is typically required for Render web services unless using Render's dedicated outbound IP add-on. Strong database user credentials and TLS encryption protect the cluster.
2. **Index Optimization for Scheduled Rides:**
   - The scheduled dispatch worker queries `{ status: 'SCHEDULED', bookingType: 'SCHEDULED', scheduledPickupTime: { $lte: threshold, $gt: now } }`.
   - Adding a compound index `{ status: 1, bookingType: 1, scheduledPickupTime: 1 }` will optimize this query in production as ride volumes grow.

---

## 6. Production Security Review

### Findings Classification Matrix

| Finding Description | Impacted File & Lines | Severity Classification |
|---|---|:---:|
| Missing Vercel SPA routing rewrite (`vercel.json`) | `client/vercel.json` (missing) | **Confirmed Blocker** |
| Missing `VITE_API_URL` configuration in Vercel | [apiClient.js:24-57](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/apiClient.js#L24-L57) | **Confirmed Blocker** |
| Production `CORS_ORIGIN` configuration required on Render | [env.js:11-43](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L11-L43) | **Confirmed Blocker** |
| Render Free tier sleep suspending scheduled worker | [scheduledDispatchService.js:485-500](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/services/scheduledDispatchService.js#L485-L500) | **Potential Risk** |
| MongoDB Atlas IP allowlist (`0.0.0.0/0`) manual verification | External Atlas Dashboard | **Potential Risk** |
| Rate limiting missing on auth endpoints (`/login`, `/register`) | [authRoutes.js:20-23](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/routes/authRoutes.js#L20-L23) | **Potential Risk** |
| Test driver seed script could be run accidentally in production | [seed_phase4_drivers.js:1-25](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/scripts/seed_phase4_drivers.js#L1-L25) | **Potential Risk** |
| HTTP Security Headers (`helmet`) not installed | [server.js:26-38](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js#L26-L38) | **Recommended Hardening** |
| Process signal handlers (`SIGTERM`) missing in `server.js` | [server.js:53-72](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js#L53-L72) | **Recommended Hardening** |
| Root `.env.example` lists obsolete `VITE_API_BASE_URL` | [.env.example:28](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/.env.example#L28) | **Recommended Hardening** |
| Compound index on `RideRequest` for dispatch queries | [RideRequest.js:370-375](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/models/RideRequest.js#L370-L375) | **Recommended Hardening** |
| Deep database health check in `/api/health` | [healthController.js:12-20](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/controllers/healthController.js#L12-L20) | **Recommended Hardening** |

---

## 7. Production Environment Configuration Matrix

The following table documents every environment variable supported by the MOVEX source code, categorized by deployment target:

| Variable Name | Required? | Hosting Target | Source Code Consumer | Example Format (Non-Secret) | Purpose & Validation Notes |
|---|:---:|:---:|---|---|---|
| `NODE_ENV` | Optional | Render | `env.js:46` | `production` | Enables production error suppression and logging formats. Defaults to `development`. |
| `PORT` | Optional | Render | `env.js:47`, `server.js:64` | `10000` | Automatically injected by Render. Defaults to `5000` if unset. |
| `MONGODB_URI` | **Required** | Render | `env.js:50`, `db.js:23` | `mongodb+srv://<user>:<password>@cluster0.abcde.mongodb.net/movex?retryWrites=true&w=majority` | MongoDB Atlas connection string. Server halts with fatal error if unset in production. |
| `JWT_SECRET` | **Required** | Render | `env.js:53`, `authMiddleware.js:41` | `<cryptographically-random-64-char-hex-string>` | Signing key for JWTs. Server halts with fatal error if unset in production. Generate via `openssl rand -hex 32`. |
| `JWT_EXPIRES_IN` | Optional | Render | `env.js:54`, `authService.js:31` | `7d` | Token validity lifespan. Defaults to `7d` if unset. |
| `CORS_ORIGIN` | **Required** | Render | `env.js:24-43`, `server.js:31` | `https://movex.vercel.app` | Comma-separated list of allowed frontend origins. Wildcard `*` is strictly rejected. |
| `CLIENT_URL` | Optional | Render | `env.js:25` | `https://movex.vercel.app` | Alternative single-origin CORS variable merged with `CORS_ORIGIN`. |
| `DISABLE_SCHEDULED_WORKER` | Optional | Render | `server.js:60` | `false` | Set to `true` on secondary instances if horizontally scaling web servers. Defaults to `false`. |
| `SCHEDULED_DISPATCH_POLL_INTERVAL_MS` | Optional | Render | `scheduledDispatchService.js:477` | `10000` | Worker poll interval in ms. Defaults to `10000` (10 seconds). |
| `VITE_API_URL` | **Required** | Vercel | `apiClient.js:54`, `socketClient.js:49` | `https://movex-api.onrender.com` | Base backend REST API URL. Normalizes trailing slashes and appends `/api` automatically. |
| `VITE_SOCKET_URL` | Optional | Vercel | `socketClient.js:38` | `https://movex-api.onrender.com` | Explicit WebSocket URL. If unset, automatically derives from `VITE_API_URL` without `/api`. |

> [!CAUTION]
> **Never store secrets in Vercel `VITE_` variables.** Any variable starting with `VITE_` is baked into public client-side JavaScript bundles and viewable in browser DevTools.

---

## 8. Exact Verification Checks Executed & Real Results

The following read-only checks were executed in the local environment during this audit:

| Command Executed | Directory | Exit Code | Assertions / Modules | Passed | Failed | Verified Behavior |
|---|---|:---:|:---:|:---:|:---:|---|
| `npm run lint` | `client/` | 0 | 21 files, 104 rules | 21 files | 0 | Client linter passed cleanly (0 errors, 20 non-blocking stylistic warnings). |
| `npm run build` | `client/` | 0 | 71 modules | 71 modules | 0 | Vite production build compiled cleanly in 445ms. Assets generated in `dist/`. |
| `node scripts/verify_phase7d1_cors.js` | `server/` | 0 | 22 assertions | 22 | 0 | Environment CORS parser and live HTTP/Socket.IO preflight headers verified. |
| `node scripts/verify_phase7d2_api_url.js` | `server/` | 0 | 27 assertions | 27 | 0 | Client API URL normalization and socket fallback resolution verified. |
| `node scripts/verify_phase7d3_templates.js` | `server/` | 0 | 20 assertions | 20 | 0 | Environment template documentation and `.gitignore` safety verified. |
| `node scripts/verify_phase7d4_conflict.js` | `server/` | 0 | 27 assertions | 27 | 0 | Consistent HTTP 409 conflict responses on driver acceptance races verified. |
| Read-only `.env` file scan | Workspace | 0 | 4 files located | Safe | 0 | Verified that `.env` files contain no exposed secrets in Git. |

*Total automated assertions executed during this audit run: **96/96 PASS (100%)**.*

---

## 9. Confirmed Blockers vs. Unverified External Items

### Confirmed Blockers (Code/Config within Workspace)
1. **Missing `client/vercel.json` SPA rewrite:** Deploying without this will break client-side routing on page refresh.
2. **Missing `VITE_API_URL` in Vercel Environment:** Frontend cannot reach Render backend without this variable.
3. **Missing `CORS_ORIGIN` in Render Environment:** Backend will reject Vercel frontend requests without this variable.

### Unverified External Items (Requires External Dashboard Access)
The following items could NOT be verified automatically because external credentials and dashboards were not accessed (per safety rules):
- **MongoDB Atlas Cluster State:** [NOT VERIFIED] — Whether an Atlas cluster is created, active, running M0 or higher, and accessible.
- **MongoDB Atlas Network Access:** [NOT VERIFIED] — Whether IP allowlist (`0.0.0.0/0`) is enabled in the Atlas project.
- **MongoDB Atlas User Credentials:** [NOT VERIFIED] — Whether a database user with `readWrite` role has been provisioned.
- **Render Web Service Provisioning:** [NOT VERIFIED] — Whether a Render web service has been linked to the GitHub repository.
- **Vercel Project Provisioning:** [NOT VERIFIED] — Whether a Vercel project has been connected to the `client` directory.

---

## 10. Prioritized Remediation Plan

Before proceeding to production deployment (in Phase 8 or manual release):

### Priority 1: Mandatory Configuration Fixes (Pre-Deployment)
1. **Add `client/vercel.json`:** Add standard SPA rewrite so Vercel forwards all routes to `/index.html`.
2. **Harmonize Root `.env.example`:** Update line 28 of `.env.example` to reference `VITE_API_URL` instead of `VITE_API_BASE_URL`.
3. **Guard Seed Scripts:** Add an explicit guard in `server/scripts/seed_phase4_drivers.js` that aborts with an error if `NODE_ENV === 'production'`.

### Priority 2: Operational & Production Hardening
4. **Implement Graceful Shutdown:** Add `process.on('SIGTERM')` in `server.js` to invoke `stopScheduledDispatchWorker()` and `mongoose.connection.close()`.
5. **Add HTTP Security Headers:** Install and mount `helmet` in `server.js` for production security headers.
6. **Add Basic Auth Rate Limiting:** Mount `express-rate-limit` on `/api/auth/login` and `/api/auth/register`.
7. **Add Scheduled Dispatch Index:** Create compound index `{ status: 1, bookingType: 1, scheduledPickupTime: 1 }` on `RideRequest`.

---

## 11. Local Demo Readiness vs. Production Launch Readiness

```
┌────────────────────────────────────────────────────────────────────────┐
│ MOVEX STATUS EVALUATION:                                               │
│                                                                        │
│   LOCAL DEMO READINESS      : ✅ 100% READY (Verified in Phase 7E)     │
│   AUTOMATED REGRESSION TEST : ✅ 416/416 PASS Across All 16 Suites     │
│   PRODUCTION LAUNCH READINESS: 🟡 READY PENDING DEPLOYMENT CONFIG       │
│                                (Requires vercel.json + Env Variables)  │
└────────────────────────────────────────────────────────────────────────┘
```

The application is thoroughly verified and stable. Production deployment requires applying the step-by-step configuration outlined in the companion deployment checklist.

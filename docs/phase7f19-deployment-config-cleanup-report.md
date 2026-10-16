# MOVEX Phase 7F.19 — Deployment Configuration Cleanup Report

**Document:** `docs/phase7f19-deployment-config-cleanup-report.md`  
**Phase:** 7F.19 — Deployment Configuration Cleanup & Template Harmonization  
**Type:** Configuration Resolution & Static Deployment Readiness Review  
**Timestamp:** 2026-10-14  

---

## 1. Executive Summary

In Phase 7F.18, a pre-pilot deployment readiness audit identified a discrepancy in the root `.env.example` template:
- The template listed `VITE_API_BASE_URL=http://localhost:5000`.
- The actual frontend source code in [client/src/services/apiClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/apiClient.js) and [client/src/services/socketClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/socketClient.js) strictly consumes `VITE_API_URL`.

In Phase 7F.19, this configuration-template mismatch has been **resolved and harmonized**. A complete static deployment review and test suite execution were conducted across all configuration parsers, environment templates, and client build artifacts.

### Key Outcomes
1. **Root Template Harmonized:** `.env.example` now cleanly documents `VITE_API_URL` and optional `VITE_SOCKET_URL`, matching `client/.env.example` and the active source code.
2. **Zero Runtime Disruptions:** No working runtime variables or client/server codes were modified or renamed.
3. **Template Verification:** `verify_phase7d3_templates.js` passed 20/20 checks with zero failures.
4. **Vercel SPA Rewrite Validated:** `client/vercel.json` verified with zero syntax errors.
5. **Client Production Build Passed:** `npm run build` compiled 71 modules in 1.65s generating a production-optimized bundle (`dist/`) with zero compilation errors.
6. **Client Linter Passed:** `oxlint` executed across 21 files with 0 errors.

---

## 2. Files Inspected & Modified

### 2.1 Files Inspected
| File Path | Description / Inspection Focus | Status |
| :--- | :--- | :---: |
| [/.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/.env.example) | Monorepo root environment configuration template | Modified |
| [client/.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/.env.example) | Client frontend environment template with security warning | Verified (No change needed) |
| [server/.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/.env.example) | Server backend environment template | Verified (No change needed) |
| [client/src/services/apiClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/apiClient.js) | Central API client & base URL normalization | Verified (`VITE_API_URL`) |
| [client/src/services/socketClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/socketClient.js) | Real-time Socket.IO client URL resolution | Verified (`VITE_SOCKET_URL`, `VITE_API_URL`) |
| [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js) | Backend configuration parser & fail-fast validator | Verified |
| [client/vercel.json](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/vercel.json) | Vercel SPA route rewrite rules | Verified (`/(.*) -> /index.html`) |
| [client/vite.config.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/vite.config.js) | Vite dev proxy & build configuration | Verified |
| [client/package.json](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/package.json) | Client build and lint scripts | Verified |
| [server/package.json](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/package.json) | Server start and dependency scripts | Verified |
| [package.json](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/package.json) | Monorepo root scripts | Verified |

### 2.2 Files Modified
- [/.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/.env.example):
  Replaced obsolete `VITE_API_BASE_URL` with `VITE_API_URL` and added documentation for optional `VITE_SOCKET_URL`.

---

## 3. The Mismatch & Resolution

### 3.1 The Mismatch
In root [.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/.env.example#L75-L77):
```properties
# ── Client (Vite reads vars prefixed with VITE_) ─────────────
VITE_API_BASE_URL=http://localhost:5000
```
However, in [client/src/services/apiClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/apiClient.js#L51-L57):
```javascript
const rawApiUrl =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env.VITE_API_URL
    : (typeof process !== 'undefined' && process?.env ? process.env.VITE_API_URL : undefined);

export const BASE_URL = normalizeApiBaseUrl(rawApiUrl);
```
And in [client/src/services/socketClient.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/client/src/services/socketClient.js#L49-L55):
```javascript
  const apiUrl =
    typeof customApiUrl === 'string'
      ? customApiUrl
      : (typeof import.meta !== 'undefined' && import.meta.env
          ? import.meta.env.VITE_API_URL
          : (typeof process !== 'undefined' && process?.env ? process.env.VITE_API_URL : undefined));
```
**Consequence if left unfixed:**  
If an operator deployed the frontend to Vercel and copied environment variables from the root template, setting `VITE_API_BASE_URL=https://movex-api.onrender.com`, Vite and React would never read this variable. The client would fall back to the relative default `/api`, resulting in HTTP 404 errors on every API request.

### 3.2 Resolution Applied
Updated lines 75–81 of root [.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/.env.example):
```properties
# ── Client (Vite reads vars prefixed with VITE_) ─────────────
# Base backend REST API URL consumed by client/src/services/apiClient.js and socketClient.js
# In production on Vercel, set to: https://<your-render-service>.onrender.com
# Leave unset in local development to use Vite's dev proxy (/api -> localhost:5000)
VITE_API_URL=http://localhost:5000
# Optional explicit WebSocket URL (defaults to VITE_API_URL host if unset):
# VITE_SOCKET_URL=http://localhost:5000
```

---

## 4. Environment Variables Confirmed from Source Code

### 4.1 Frontend Environment Variables (`client/src`)
| Variable Name | Required / Optional | Consumed By | Behavior & Validation |
| :--- | :---: | :--- | :--- |
| `VITE_API_URL` | **Required in Prod** / Optional in Dev | `apiClient.js`<br>`socketClient.js` | Base URL of backend REST API. Normalized via `normalizeApiBaseUrl()` (strips trailing slashes, prevents `/api/api`). If unset, defaults to `'/api'` for local Vite dev proxy. |
| `VITE_SOCKET_URL` | Optional | `socketClient.js` | Explicit WebSocket connection URL. If unset, automatically derived by stripping `/api` from `VITE_API_URL`. Defaults to `http://localhost:5000` in dev. |

*Security Confirmation:* Neither `MONGODB_URI`, `JWT_SECRET`, nor private cloud keys are read by or embedded into frontend code.

### 4.2 Backend Environment Variables (`server/src/config/env.js`)
| Variable Name | Required in Prod | Validated By | Production Default | Production Behavior |
| :--- | :---: | :--- | :--- | :--- |
| `NODE_ENV` | Yes | `parseNodeEnv()` | `development` (Must be set to `production`) | Normalizes input. Values other than `development`, `production`, `test` trigger fatal startup error (`ERR_INVALID_NODE_ENV`). |
| `PORT` | Yes (Render injects) | `parsePositiveInt()` | `5000` | Port for Express & Socket.IO. Bound to `0.0.0.0`. |
| `MONGODB_URI` | **Required** | Startup check | None | MongoDB Atlas connection string. Process exits with code 1 if empty. Credentials never logged. |
| `JWT_SECRET` | **Required** | Startup check | None | Secret key for JWT signing. Process exits with code 1 if empty. Recommended: 32+ characters. |
| `JWT_EXPIRES_IN` | Optional | Direct read | `7d` | Token validity duration. |
| `CORS_ORIGIN` | **Required in Prod** | `parseCorsOrigins()` | Localhost array | Comma-separated allowed frontend origins. Wildcard `*` strictly rejected. |
| `CLIENT_URL` | Optional | `parseCorsOrigins()` | None | Alias/fallback for single CORS origin. |
| `TRUST_PROXY` | Optional | `parseTrustProxy()` | `1` | Number of reverse proxy hops to trust (1 on Render). Enables accurate client IP in rate limiting. |
| `DISABLE_SCHEDULED_WORKER` | Optional | Boolean flag | `false` | Emergency killswitch for 15-minute scheduled dispatch worker. |
| `SHUTDOWN_TIMEOUT_MS` | Optional | `parsePositiveInt()` | `10000` (10s) | Graceful shutdown deadline before forced exit. |
| `DRIVER_HEARTBEAT_INTERVAL_MS`| Optional | `parsePositiveInt()` | `15000` (15s) | Client heartbeat transmission cadence. |
| `DRIVER_STALE_TIMEOUT_MS` | Optional | `parsePositiveInt()` | `45000` (45s) | Threshold beyond which an inactive driver is excluded from matching. |
| `DRIVER_PRESENCE_SWEEP_INTERVAL_MS` | Optional | `parsePositiveInt()` | `30000` (30s) | Periodic background sweep interval. |
| `AUTH_RATE_LIMIT_LOGIN_MAX` | Optional | `parsePositiveInt()` | `15` | Max login attempts per 15-minute window in production. |
| `AUTH_RATE_LIMIT_REGISTER_MAX` | Optional | `parsePositiveInt()` | `10` | Max registrations per 1-hour window in production. |
| `RIDE_CREATION_RATE_LIMIT_MAX` | Optional | `parsePositiveInt()` | `15` | Max ride creations per 10-minute window in production. |
| `DRIVER_LOCATION_RATE_LIMIT_MAX` | Optional | `parsePositiveInt()` | `60` | Max driver location updates per 1-minute window in production. |

---

## 5. Deployment Configuration Requirements

### 5.1 Vercel (Frontend SPA)
| Setting | Exact Value / Requirement | Rationale / Source |
| :--- | :--- | :--- |
| **Framework Preset** | `Vite` | Standard Vite React build preset. |
| **Root Directory** | `client` | **CRITICAL:** Root `package.json` does not contain a root build script. Vercel must target the `client` directory. |
| **Build Command** | `npm run build` (`vite build`) | Compiles React SPA to static assets in `client/dist`. |
| **Output Directory** | `dist` | Default output directory of Vite. |
| **Install Command** | `npm install` | Installs frontend dependencies (React 19, Socket.IO client, Tailwind). |
| **Environment Variable** | `VITE_API_URL=https://<your-render-service>.onrender.com` | Targets the deployed Express backend. |
| **Routing / Rewrites** | Defined in `client/vercel.json` | `{"rewrites": [{"source": "/(.*)", "destination": "/index.html"}]}` ensures client-side routes (e.g. `/driver/dashboard`, `/book-ride`) do not 404 on refresh. |

### 5.2 Render (Backend Web Service)
| Setting | Exact Value / Requirement | Rationale / Source |
| :--- | :--- | :--- |
| **Environment / Runtime**| `Node` | Node.js runtime (v18+). |
| **Root Directory** | `server` | **CRITICAL:** Server dependencies and `server.js` reside in `server/`. |
| **Build Command** | `npm install` | Installs backend dependencies. |
| **Start Command** | `node src/server.js` | Matches `server/package.json` `"start": "node src/server.js"`. |
| **Instance Count** | **Strictly 1 Instance** | **CRITICAL:** In-memory presence, rooms, and rate limits do not support multi-instance without a Redis adapter. |
| **Instance Type** | Starter ($7/mo) | Avoid Free Tier sleep/cold-starts which break persistent WebSockets and background dispatch timers. |
| **Health Check Path** | `/api/health` | Verifies MongoDB connectivity and presence reconciliation before traffic cutover. |
| **Environment Variables** | `NODE_ENV=production`<br>`PORT=10000`<br>`MONGODB_URI=<Atlas connection string>`<br>`JWT_SECRET=<32+ char random string>`<br>`CORS_ORIGIN=https://<your-vercel-domain>.vercel.app`<br>`TRUST_PROXY=1` | Required production configuration. |

### 5.3 MongoDB Atlas (Database Cluster)
| Setting | Requirement | Safety Guidelines |
| :--- | :--- | :--- |
| **Connection String** | `mongodb+srv://<user>:<password>@cluster.mongodb.net/movex-pilot?retryWrites=true&w=majority` | Never commit to git; set only in Render environment variables. URL-encode passwords containing special characters. |
| **Database Separation**| Dedicated database name (e.g. `movex-pilot` or `movex-prod`) | Strict separation from local development database (`mongodb://localhost:27017/movex`). |
| **Database User** | Dedicated user with `readWrite` role | Restrict privileges to the application database only. Do not use admin credentials. |
| **Network Access** | `0.0.0.0/0` (Pilot phase) | Render dynamic IPs require global access list. Guard with strong SCRAM-SHA-256 credentials. Transition to Render Static Outbound IP in production. |

---

## 6. Commands Run & Real Test Results

### 6.1 Syntax Validation: `client/vercel.json`
```bash
node -e "const fs = require('fs'); const data = JSON.parse(fs.readFileSync('client/vercel.json', 'utf8')); console.log('vercel.json valid:', data);"
```
**Result:**
```json
vercel.json valid: { rewrites: [ { source: '/(.*)', destination: '/index.html' } ] }
```
Status: **PASSED (Exit Code 0)**

### 6.2 Environment Template Verification: `verify_phase7d3_templates.js`
```bash
cd server && node scripts/verify_phase7d3_templates.js
```
**Result:**
```
====================================================
MOVEX Phase 7D.3 Fix 3 — Environment Template Audit
====================================================

[1] Verifying Template File Existence & Structure...
  ✅ [PASS] server/.env.example exists
  ✅ [PASS] client/.env.example exists
  ✅ [PASS] server/.env.example is populated and descriptive
  ✅ [PASS] client/.env.example is populated and descriptive

[2] Verifying Server Variable Documentation vs Source Code...
  ✅ [PASS] server/.env.example documents 'NODE_ENV'
  ✅ [PASS] server/.env.example documents 'PORT'
  ✅ [PASS] server/.env.example documents 'MONGODB_URI'
  ✅ [PASS] server/.env.example documents 'JWT_SECRET'
  ✅ [PASS] server/.env.example documents 'JWT_EXPIRES_IN'
  ✅ [PASS] server/.env.example documents 'CORS_ORIGIN'
  ✅ [PASS] server/.env.example documents 'CLIENT_URL'
  ✅ [PASS] server/.env.example documents 'DISABLE_SCHEDULED_WORKER'
  ✅ [PASS] server/.env.example documents 'SCHEDULED_DISPATCH_POLL_INTERVAL_MS'

[3] Verifying Client Variable Documentation vs Source Code...
  ✅ [PASS] client/.env.example documents 'VITE_API_URL'
  ✅ [PASS] client/.env.example documents 'VITE_SOCKET_URL'

[4] Performing Secret-Safety Checks...
  ✅ [PASS] No real secrets, passwords, or personal names present in templates
  ✅ [PASS] JWT_SECRET uses an explicit, safe dummy placeholder
  ✅ [PASS] client/.env.example contains explicit warning about client-side exposure

[5] Checking Git Safety (.gitignore Rules)...
  ✅ [PASS] Root .gitignore ignores .env and .env.local
  ✅ [PASS] Client .gitignore ignores .env while preserving .env.example

====================================================
Summary: 20/20 tests passed (0 failed)
====================================================
```
Status: **PASSED (Exit Code 0)**

### 6.3 Client Codebase Linter: `npm run lint`
```bash
cd client && npm run lint
```
**Result:**
```
Finished in 227ms on 21 files with 104 rules using 12 threads.
Found 28 warnings and 0 errors.
```
Status: **PASSED (Exit Code 0)**

### 6.4 Client Production Build: `npm run build`
```bash
cd client && npm run build
```
**Result:**
```
vite v8.3.2 building client environment for production...
transforming...
✓ 71 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   1.09 kB │ gzip:   0.57 kB
dist/assets/index-BmHmsOLu.css   10.78 kB │ gzip:   3.16 kB
dist/assets/index-7A73jLd2.js   445.66 kB │ gzip: 124.42 kB

✓ built in 1.65s
```
Status: **PASSED (Exit Code 0)**

### 6.5 URL Normalization & Socket Resolution: `verify_phase7d2_api_url.js`
```bash
cd server && node scripts/verify_phase7d2_api_url.js
```
**Result:**
- [1] Client API Base URL Normalization (`normalizeApiBaseUrl`): 17/17 tests passed.
- [2] Socket.IO Server URL Resolution (`resolveSocketUrl`): 7/7 tests passed.
Status: **24/24 unit tests PASSED**.

---

## 7. Remaining Items Requiring Manual Cloud Configuration

When the team decides to perform the live deployment, the operator must execute these manual dashboard steps:

1. **MongoDB Atlas Dashboard:**
   - Create cluster & database user (`readWrite` role).
   - Add `0.0.0.0/0` to Network Access list.
   - Copy connection string URI.
2. **Render Dashboard:**
   - Create new Web Service from the repository.
   - Set **Root Directory** to `server`.
   - Set **Build Command** to `npm install`.
   - Set **Start Command** to `node src/server.js`.
   - Set **Instance Count** to `1`.
   - Set **Health Check Path** to `/api/health`.
   - Configure Environment Variables: `NODE_ENV=production`, `PORT=10000`, `MONGODB_URI=<string>`, `JWT_SECRET=<32+ chars>`, `CORS_ORIGIN=https://<your-vercel-domain>.vercel.app`, `TRUST_PROXY=1`.
3. **Vercel Dashboard:**
   - Import project from GitHub.
   - Set **Root Directory** to `client`.
   - Configure Environment Variable: `VITE_API_URL=https://<your-render-domain>.onrender.com`.
   - Deploy.

---

## 8. Conclusion

All configuration templates, source variable references, SPA routing rules, build pipelines, and documentation are now synchronized and clean. The project is ready for manual deployment whenever approved.

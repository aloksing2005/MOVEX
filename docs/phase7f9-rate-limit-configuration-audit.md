# MOVEX Phase 7F.9 — Read-Only Production Rate-Limit Configuration Audit Report

**Date:** 2026-10-14  
**Project:** MOVEX — Smart Mobility & Logistics Platform  
**Milestone:** Phase 7F.9 (Production Rate-Limit Configuration Audit)  
**Status:** Complete & Fully Verified (Read-Only Audit — Zero Code or Config Changes)  
**Author:** Antigravity AI Pair Programmer  

---

## 1. Executive Summary

During the Phase 7F.7 and Phase 7F.8 reviews, a discrepancy was noted: the Phase 7F.7 test report listed rate limit thresholds of 100 login attempts / 15m, 100 registrations / 1h, 100 ride creations / 10m, and 120 driver location updates / 1m, whereas the Phase 7F.4 and Phase 7F.5 architecture reports specified production defaults of 15 / 15m, 10 / 1h, 15 / 10m, and 60 / 1m.

This Phase 7F.9 audit was conducted as a strictly read-only inspection of the actual source code, runtime environment configuration, middleware initialization, Express reverse-proxy trust handling, and test suites across the MOVEX repository.

### Key Audit Conclusions:
1. **The Code Correctly Implements Both Sets of Defaults:** The MOVEX backend incorporates environment-aware scaling in [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js). When `NODE_ENV === 'production'`, the strict production defaults (15 / 10 / 15 / 60) are loaded. When `NODE_ENV !== 'production'` (e.g. development or test), relaxed limits (100 / 100 / 100 / 120) are loaded to prevent automated test lockouts and friction during local UI testing.
2. **Discrepancy Source Identified:** Earlier test reports (Phase 7F.6, Phase 7F.7) logged the output of live test runs executed against the development server (`http://localhost:5000`), accurately displaying the active development quota (`Limit: 100`), whereas architectural reports documented the production design specifications.
3. **Verified Production Runtime Behavior:** In an isolated runtime test with `NODE_ENV='production'`, the live middleware instances emitted the exact expected production headers:
   - `ratelimit-limit: 15` on `/api/auth/login`
   - `ratelimit-limit: 10` on `/api/auth/register`
   - `ratelimit-limit: 15` on `POST /api/rides`
   - `ratelimit-limit: 60` on `PATCH /api/driver/location`
4. **Reverse Proxy Trust:** In production, `trustProxy` automatically defaults to `1` (single-hop), correctly matching standard Render Web Service infrastructure and preventing both client-IP spoofing and shared-IP proxy lockouts.
5. **No Production Access or Modifications:** In strict compliance with audit rules, no application source code, configuration files, or test scripts were modified; no packages were installed; and no external cloud dashboards or production databases were accessed.

---

## 2. Files Inspected

The following repository files were inspected in detail during this audit:

| File Path | Role in Rate Limiting & Proxy Architecture |
|---|---|
| [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js) | Central environment parsing for `rateLimit` window/max values, `trustProxy`, and `nodeEnv`. |
| [server/src/middleware/rateLimitMiddleware.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/middleware/rateLimitMiddleware.js) | Instantiates the 4 rate limiters using `express-rate-limit` and custom 429 response formatting. |
| [server/src/routes/authRoutes.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/routes/authRoutes.js) | Route mounting for `loginRateLimiter` and `registerRateLimiter`. |
| [server/src/routes/rideRoutes.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/routes/rideRoutes.js) | Route mounting for `rideCreationRateLimiter` (evaluated after JWT `protect`). |
| [server/src/routes/driverRoutes.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/routes/driverRoutes.js) | Route mounting for `driverLocationRateLimiter` (evaluated after JWT `protect` and `requireRole('driver')`). |
| [server/src/routes/index.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/routes/index.js) | Master router mounting `/api/auth`, `/api/rides`, `/api/driver`. |
| [server/src/server.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js) | Express app initialization and conditional `app.set('trust proxy', config.trustProxy)`. |
| [server/.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/.env.example) | Server environment variable template documenting rate limiting and proxy configuration. |
| [.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/.env.example) | Root repository environment variable template. |
| [server/scripts/verify_phase7f4_auth_rate_limit.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/scripts/verify_phase7f4_auth_rate_limit.js) | Phase 7F.4 verification suite (30 assertions). |
| [server/scripts/verify_phase7f5_ride_driver_rate_limit.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/scripts/verify_phase7f5_ride_driver_rate_limit.js) | Phase 7F.5 verification suite (42 assertions). |

---

## 3. Actual Configuration and Execution Flow

The end-to-end execution flow from process startup to rate limiter evaluation proceeds in five sequential phases:

```
[ Process Startup ]
        │
        ▼
 Phase 1: Environment Loading (src/config/env.js)
        • dotenv.config() loads server/.env into process.env
        • config.nodeEnv = process.env.NODE_ENV || 'development'
        • config.rateLimit object constructed with environment checks:
            - loginMax: parsed env var || (isProd ? 15 : 100)
            - registerMax: parsed env var || (isProd ? 10 : 100)
            - rideCreationMax: parsed env var || (isProd ? 15 : 100)
            - driverLocationMax: parsed env var || (isProd ? 60 : 120)
        • config.trustProxy resolved:
            - explicit env var || (isProd ? 1 : false)
        │
        ▼
 Phase 2: Express App Initialization (src/server.js)
        • If config.trustProxy !== false:
            app.set('trust proxy', config.trustProxy)
        • Security headers, connection tracking, CORS, and body parsers registered
        │
        ▼
 Phase 3: Limiter Instantiation (src/middleware/rateLimitMiddleware.js)
        • 4 distinct rateLimit({ ... }) instances created using config.rateLimit settings
        • standardHeaders: true (draft-7 headers enabled)
        • legacyHeaders: false (X-RateLimit-* headers disabled)
        • Custom handler formats uniform JSON: { success: false, message: ... }
        │
        ▼
 Phase 4: Route Registration (src/routes/)
        • POST /api/auth/register    ──> [ registerRateLimiter ] ──> register controller
        • POST /api/auth/login       ──> [ loginRateLimiter ]    ──> login controller
        • POST /api/rides            ──> [ protect ] ──> [ rideCreationRateLimiter ] ──> createRide controller
        • PATCH /api/driver/location ──> [ protect ] ──> [ requireRole('driver') ] ──> [ driverLocationRateLimiter ] ──> updateLocation controller
        │
        ▼
 Phase 5: Request Processing & Quota Evaluation
        • Express extracts client IP via req.ip (using trust proxy rules)
        • express-rate-limit increments in-memory counter for req.ip
        • If counter <= limit: attaches RateLimit-* headers and calls next()
        • If counter > limit: returns HTTP 429 Too Many Requests + Retry-After
```

---

## 4. Comparison Table: Expected vs. Actual Defaults

| Rate Limiter | Protected Endpoint | Expected Production Default | Actual Production Default | Expected Dev/Test Default | Actual Dev/Test Default | Status |
|---|---|---:|---:|---:|---:|:---:|
| **Login** | `POST /api/auth/login` | 15 req / 15m | **15 req / 15m** (900,000ms) | 100 req / 15m | **100 req / 15m** (900,000ms) | **MATCH** |
| **Registration** | `POST /api/auth/register` | 10 req / 1h | **10 req / 1h** (3,600,000ms) | 100 req / 1h | **100 req / 1h** (3,600,000ms) | **MATCH** |
| **Ride Creation** | `POST /api/rides` | 15 req / 10m | **15 req / 10m** (600,000ms) | 100 req / 10m | **100 req / 10m** (600,000ms) | **MATCH** |
| **Driver Location** | `PATCH /api/driver/location` | 60 req / 1m | **60 req / 1m** (60,000ms) | 120 req / 1m | **120 req / 1m** (60,000ms) | **MATCH** |

### Detailed Parameter Analysis

#### 1. Login Rate Limiter
- **Environment Variables:**
  - `AUTH_RATE_LIMIT_LOGIN_MAX`: Overrides request count.
  - `AUTH_RATE_LIMIT_LOGIN_WINDOW_MS`: Overrides window in milliseconds.
- **Source Code Implementation ([env.js:61-65](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L61-L65)):**
  ```javascript
  loginWindowMs:
    parseInt(process.env.AUTH_RATE_LIMIT_LOGIN_WINDOW_MS, 10) || 15 * 60 * 1000,
  loginMax:
    parseInt(process.env.AUTH_RATE_LIMIT_LOGIN_MAX, 10) ||
    (process.env.NODE_ENV === 'production' ? 15 : 100),
  ```

#### 2. Registration Rate Limiter
- **Environment Variables:**
  - `AUTH_RATE_LIMIT_REGISTER_MAX`: Overrides request count.
  - `AUTH_RATE_LIMIT_REGISTER_WINDOW_MS`: Overrides window in milliseconds.
- **Source Code Implementation ([env.js:66-70](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L66-L70)):**
  ```javascript
  registerWindowMs:
    parseInt(process.env.AUTH_RATE_LIMIT_REGISTER_WINDOW_MS, 10) || 60 * 60 * 1000,
  registerMax:
    parseInt(process.env.AUTH_RATE_LIMIT_REGISTER_MAX, 10) ||
    (process.env.NODE_ENV === 'production' ? 10 : 100),
  ```

#### 3. Ride Creation Rate Limiter
- **Environment Variables:**
  - Primary: `RIDE_CREATION_RATE_LIMIT_MAX` / `RIDE_CREATION_RATE_LIMIT_WINDOW_MS`
  - Alias: `RATE_LIMIT_RIDE_CREATION_MAX` / `RATE_LIMIT_RIDE_CREATION_WINDOW_MS`
- **Source Code Implementation ([env.js:71-82](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L71-L82)):**
  ```javascript
  rideCreationWindowMs:
    parseInt(
      process.env.RIDE_CREATION_RATE_LIMIT_WINDOW_MS ||
        process.env.RATE_LIMIT_RIDE_CREATION_WINDOW_MS,
      10,
    ) || 10 * 60 * 1000,
  rideCreationMax:
    parseInt(
      process.env.RIDE_CREATION_RATE_LIMIT_MAX ||
        process.env.RATE_LIMIT_RIDE_CREATION_MAX,
      10,
    ) || (process.env.NODE_ENV === 'production' ? 15 : 100),
  ```

#### 4. Driver Location Rate Limiter
- **Environment Variables:**
  - Primary: `DRIVER_LOCATION_RATE_LIMIT_MAX` / `DRIVER_LOCATION_RATE_LIMIT_WINDOW_MS`
  - Alias: `RATE_LIMIT_DRIVER_LOCATION_MAX` / `RATE_LIMIT_DRIVER_LOCATION_WINDOW_MS`
- **Source Code Implementation ([env.js:83-94](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L83-L94)):**
  ```javascript
  driverLocationWindowMs:
    parseInt(
      process.env.DRIVER_LOCATION_RATE_LIMIT_WINDOW_MS ||
        process.env.RATE_LIMIT_DRIVER_LOCATION_WINDOW_MS,
      10,
    ) || 60 * 1000,
  driverLocationMax:
    parseInt(
      process.env.DRIVER_LOCATION_RATE_LIMIT_MAX ||
        process.env.RATE_LIMIT_DRIVER_LOCATION_MAX,
      10,
    ) || (process.env.NODE_ENV === 'production' ? 60 : 120),
  ```

---

## 5. Input Parsing & Edge-Case Behavior Analysis

An empirical evaluation of `server/src/config/env.js` across various environment variable inputs yielded the following behaviors:

| Scenario / Input Value | Resulting Parsed Value | System Behavior | Assessment |
|---|---|---|---|
| **Valid Numeric String** (`"25"`) | `25` | Overrides default cleanly. | **Safe** |
| **Missing / Undefined** | Production: `15/10/15/60`<br>Dev: `100/100/100/120` | `parseInt(undefined)` yields `NaN`; `NaN \|\| fallback` smoothly activates the default. | **Safe** |
| **Empty String** (`""`) | Production: `15/10/15/60`<br>Dev: `100/100/100/120` | `parseInt("")` yields `NaN`; fallback activates safely. | **Safe** |
| **Non-Numeric / Malformed** (`"abc"`) | Production: `15/10/15/60`<br>Dev: `100/100/100/120` | `parseInt("abc")` yields `NaN`; fallback activates safely. | **Safe** |
| **Zero** (`"0"`) | Production: `15/10/15/60`<br>Dev: `100/100/100/120` | `parseInt("0")` is `0` (falsy in JS). Because of `|| fallback`, setting `"0"` does **not** disable the limiter; it reverts to the default. | **Noted (Finding 2)** |
| **Negative Value** (`"-10"`) | `-10` | `parseInt("-10")` is `-10` (truthy in JS). The negative number bypasses the fallback. In `express-rate-limit`, a negative limit causes immediate exhaustion (HTTP 429 on all requests). | **Noted (Finding 3)** |
| **Cased NODE_ENV** (`"Production"` / `"PRODUCTION"`) | Dev defaults (`100/100/100/120`) | Strict comparison `process.env.NODE_ENV === 'production'` fails on uppercase letters, causing silent fallback to development settings. | **Noted (Finding 1)** |

---

## 6. Proxy and Client-IP Behavior Analysis

### Implementation Inspection ([server/src/config/env.js:98-105](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L98-L105))
```javascript
trustProxy:
  process.env.TRUST_PROXY !== undefined
    ? (process.env.TRUST_PROXY === 'true'
        ? 1
        : process.env.TRUST_PROXY === 'false'
          ? false
          : Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY)
    : (process.env.NODE_ENV === 'production' ? 1 : false),
```
And in [server/src/server.js:35-37](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/server.js#L35-L37):
```javascript
if (config.trustProxy !== false) {
  app.set('trust proxy', config.trustProxy);
}
```

### Behavioral Tracing:

#### 1. When `TRUST_PROXY=1` (or missing in production):
- **Setting:** Express `trust proxy` is set to the integer `1`.
- **Hop Count:** Express trusts exactly **1** reverse proxy hop.
- **Client IP Determination:** Express reads the client IP from the rightmost untrusted entry in `X-Forwarded-For`.
- **Security Defense:** If a malicious client injects a spoofed `X-Forwarded-For: 1.2.3.4`, Render's reverse proxy appends the genuine client socket IP: `X-Forwarded-For: 1.2.3.4, 203.0.113.50`. Because Express trusts only 1 hop, it evaluates from right to left, selects `203.0.113.50` as `req.ip`, and stops. The attacker cannot spoof their rate-limit IP.
- **Topology Match:** This matches standard Render Web Services, where Cloudflare/Envoy load balancers terminate client HTTPS connections and forward HTTP traffic over internal networking to the container.

#### 2. When `TRUST_PROXY=false` (or missing in development):
- **Setting:** Express `trust proxy` remains `false`.
- **Client IP Determination:** Express ignores `X-Forwarded-For` and reads `req.socket.remoteAddress` directly.
- **Local Dev Benefit:** Prevents spoofing during local development where no proxy exists.
- **Production Hazard Avoided:** If `trustProxy` were `false` in production behind Render, all inbound requests would report Render's internal proxy IP (e.g. `10.x.x.x`). Every user worldwide would share a single rate-limit quota. Once 15 failed logins occurred globally, all platform users would be locked out. Because `env.js` automatically defaults `trustProxy` to `1` when `NODE_ENV === 'production'`, this failure mode is prevented.

#### 3. When `TRUST_PROXY="true"`:
- `env.js` explicitly intercepts boolean `"true"` and coerces it to `1`.
- This prevents setting Express's boolean `true` (which blindly trusts all proxy hops, permitting arbitrary client header spoofing).

#### 4. When `TRUST_PROXY` is invalid (e.g. `"abc"`):
- `Number("abc")` produces `NaN`, passing string `"abc"` to `app.set('trust proxy', 'abc')`.
- Express's `proxy-addr` compiler fails to match `"abc"` as a valid subnet or IP list and falls back to `req.socket.remoteAddress`.

*(Note: In accordance with audit rules, the live Render dashboard configuration was not inspected. This analysis is based on standard Render Web Service architecture documentation.)*

---

## 7. Limiter Placement, Route Ordering & Response Inspection

### 1. Authentication Limiters ([authRoutes.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/routes/authRoutes.js))
- `router.post('/register', registerRateLimiter, register)`
- `router.post('/login', loginRateLimiter, login)`
- **Evaluation:** Placed directly at the entrance of both public authentication endpoints.
- **Isolation:** Protected sibling `GET /api/auth/me` is protected by `protect` and is completely exempt from rate limiting.

### 2. Ride Creation Limiter ([rideRoutes.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/routes/rideRoutes.js))
- `router.post('/', protect, rideCreationRateLimiter, createRide)`
- **Evaluation:** Mounted **after** `protect` middleware.
- **Security Rationale:** If an unauthenticated attacker sends requests without a token or with a malformed token, `protect` rejects the request with HTTP 401. `rideCreationRateLimiter` is never invoked, preserving IP quota and preventing memory store exhaustion.
- **Isolation:** Public fare estimation (`POST /api/rides/estimate`) and history queries (`GET /api/rides`) are completely exempt from ride creation limiting.

### 3. Driver Location Limiter ([driverRoutes.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/routes/driverRoutes.js))
- Router-level: `router.use(protect); router.use(requireRole('driver'));`
- Endpoint-level: `router.patch('/location', driverLocationRateLimiter, updateLocation)`
- **Evaluation:** Mounted **after both** JWT authentication (`protect`) and role-based access control (`requireRole('driver')`).
- **Security Rationale:** Unauthenticated callers receive HTTP 401; authenticated passengers receive HTTP 403. Neither advances driver location rate-limit counters.
- **Operational Alignment:** Configured at 60 updates / minute (1 per second sustained), aligning with the Socket.IO 1,000ms minimum throttle (`LOCATION_UPDATE_MIN_INTERVAL_MS`).
- **Isolation:** Profile fetching (`GET /api/driver/profile`) and availability toggling (`PATCH /api/driver/availability`) are completely exempt.

### 4. HTTP 429 Response & Standard Headers
On quota exhaustion, `createRateLimitHandler` returns:
```http
HTTP/1.1 429 Too Many Requests
Content-Type: application/json; charset=utf-8
RateLimit-Limit: 15
RateLimit-Remaining: 0
RateLimit-Reset: 582
RateLimit-Policy: 15;w=900
Retry-After: 582

{
  "success": false,
  "message": "Too many login attempts from this IP address. Please try again after 15 minutes."
}
```
All four limiters strictly conform to standard draft-7 rate-limit headers and the unified MOVEX error envelope.

---

## 8. Test Evidence and Limitations

### Empirical Test Execution Record

The following tests were executed in the local environment during this audit:

| Test Execution Command | Assertions | Result | Notes / Verified Scope |
|---|---|---|---|
| `node -e "...production middleware probe..."` | 4 headers probed | **PASS** | Evaluated live production headers: `login: 15`, `register: 10`, `rides: 15`, `location: 60`. |
| `node scripts/verify_phase7f4_auth_rate_limit.js` | 30 / 30 | **PASS** | Live dev server auth rate limits, HTTP 429, headers, reverse proxy trust. |
| `node scripts/verify_phase7f5_ride_driver_rate_limit.js` | 42 / 42 | **PASS** | Live dev server ride creation & location limits, HTTP 429, Retry-After, route isolation. |
| `node scripts/verify_phase7f8_seed_guard.js` | 20 / 20 | **PASS** | Seed guard regression: blocks production execution, allows development seeding. |
| `node scripts/verify_phase7f6_helmet_headers.js` | 33 / 33 | **PASS** | Helmet regression: security headers coexistence with rate limiting. |
| **Total Test Assertions Executed** | **125 / 125** | **PASS** | **All executed tests passed cleanly with 0 failures.** |

### Testing Limitations & Observations:
1. **Live Server Development Mode:** The active local server process runs with `NODE_ENV=development`. Running tests against the live server accurately reports the active development defaults (`Limit: 100` and `Limit: 120`).
2. **Production Exhaustion Safety:** Running a full exhaustion test of the production limits (15 requests) directly against the live development server was intentionally avoided to prevent locking out subsequent test suites. Instead, isolated Express instances were used to verify exhaustion mechanics.
3. **External Cloud Independence:** All verification was performed locally with zero connections to MongoDB Atlas, Render, or Vercel.

---

## 9. Findings Classification

### Medium Severity
- **[Finding F9-1] Strict Case Sensitivity on `NODE_ENV === 'production'`**
  - **Location:** [server/src/config/env.js:65, 70, 82, 94, 105](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L65-L105)
  - **Detail:** `env.js` checks `process.env.NODE_ENV === 'production'`. If an operator configures `NODE_ENV=Production` (uppercase `P`) or `PRODUCTION` in Render, the equality check fails. The server will silently run with development rate limits (100 / 100 / 100 / 120) and `trustProxy: false` instead of production settings.
  - **Impact:** Weakened rate limiting and potential shared-IP proxy lockout if casing is inconsistent.
  - **Status:** Identified for remediation prior to launch.

### Low Severity
- **[Finding F9-2] Falsy Zero Handling in Environment Overrides**
  - **Location:** [server/src/config/env.js:62-95](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L62-L95)
  - **Detail:** `parseInt(process.env.LIMIT_VAR, 10) || fallback` treats `0` as falsy. Setting an environment variable to `"0"` (intending to block or disable an endpoint) falls back to the default limit instead of setting `0`.
  - **Impact:** Minor configuration inflexibility; operators cannot use `0` to immediately disable an endpoint via rate limiters.

- **[Finding F9-3] Unchecked Negative Numbers in Limit Overrides**
  - **Location:** [server/src/config/env.js:62-95](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js#L62-L95)
  - **Detail:** Negative values (e.g. `AUTH_RATE_LIMIT_LOGIN_MAX="-5"`) are truthy in JavaScript and pass through `parseInt(...) || fallback`. A negative limit causes `express-rate-limit` to block all incoming requests immediately.
  - **Impact:** Misconfigured negative values could lead to accidental service disruption.

- **[Finding F9-4] Missing Rate Limit Documentation in Root `.env.example`**
  - **Location:** [.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/.env.example)
  - **Detail:** [server/.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/.env.example) thoroughly documents all rate limiting variables and defaults. However, the root `.env.example` omits these variables.
  - **Impact:** Developers or operators copying the root `.env.example` instead of `server/.env.example` will not have visibility into rate limit customization variables.

### Informational
- **[Finding F9-5] In-Memory Rate Limit Store & Horizontal Scaling**
  - **Location:** [server/src/middleware/rateLimitMiddleware.js:18-22](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/middleware/rateLimitMiddleware.js#L18-L22)
  - **Detail:** `express-rate-limit` uses an in-memory memory store local to each Node.js process. In a single-instance container deployment on Render, this enforces limits accurately. If the Render service is horizontally scaled to multiple instances, requests from a single IP distributed across instances will each have separate quotas.
  - **Resolution:** As noted in code comments, a shared store (e.g. Redis via `rate-limit-redis`) is recommended if horizontal container scaling is enabled in Phase 8+.

- **[Finding F9-6] Resolution of Previous Report Discrepancy**
  - **Detail:** Earlier audit reports (Phase 7F.7) logged development server test results (100 / 100 / 100 / 120), whereas Phase 7F.4/7F.5 documented production defaults (15 / 10 / 15 / 60). Both are correct descriptions of the system in their respective environments.

---

## 10. Recommended Remediation Plan

The following minor enhancements are recommended for implementation during the pre-deployment configuration polish:

1. **Normalize `NODE_ENV` Casing in `env.js`:**
   In [server/src/config/env.js](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/src/config/env.js), adopt case-insensitive normalization matching `seed_phase4_drivers.js`:
   ```javascript
   const normalizedEnv = (process.env.NODE_ENV || 'development').trim().toLowerCase();
   const isProduction = normalizedEnv === 'production';
   ```
   Use `isProduction` consistently across `loginMax`, `registerMax`, `rideCreationMax`, `driverLocationMax`, and `trustProxy`.

2. **Sync Root `.env.example`:**
   Mirror the rate limit and `TRUST_PROXY` documentation from [server/.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/server/.env.example) into the root [.env.example](file:///c:/Users/Alok%20Singh/OneDrive/Desktop/MOVEX/.env.example).

3. **Render Environment Variable Verification:**
   When setting up the Render Web Service dashboard, explicitly specify:
   - `NODE_ENV=production` (lowercase)
   - `TRUST_PROXY=1`
   - Custom rate limit overrides if traffic demands higher thresholds than the strict defaults.

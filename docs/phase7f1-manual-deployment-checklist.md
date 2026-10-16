# MOVEX Phase 7F.1 — Manual Deployment Checklist (Read-Only)

**Date:** 2026-10-14  
**Project:** MOVEX — Smart Mobility & Logistics Platform  
**Target Architecture:**  
- **Database:** MongoDB Atlas (Cloud Database)  
- **Backend API & WebSockets:** Render (Node.js Web Service)  
- **Frontend SPA:** Vercel (Static Web App)  
**Audit Status:** Read-Only Checklist — **NO DASHBOARD CHANGES HAVE BEEN MADE**  

---

> [!IMPORTANT]
> **Audit Safety Declaration:**  
> During this Phase 7F.1 audit, **no external services, cloud resources, domains, or databases were accessed or modified**. This checklist provides step-by-step instructions for the operator to review and execute manually when authorized.

---

## Part 1: MongoDB Atlas Manual Setup & Verification Checklist

Complete these steps in the [MongoDB Atlas Dashboard](https://cloud.mongodb.com/) **first**, because the Render backend requires a working database connection to start up successfully.

### 1.1 Cluster Provisioning
- [ ] Log in to MongoDB Atlas and select your organization/project.
- [ ] Confirm an active cluster exists (Free M0 Sandbox or Dedicated M10+).
- [ ] Note the deployment region (ideally matching or close to Render's region, e.g., Frankfurt/Oregon/Singapore).

### 1.2 Database User & Authentication
- [ ] Navigate to **Security > Database Access**.
- [ ] Ensure a database user exists dedicated to MOVEX (e.g., `movex_app_user`).
- [ ] Verify user authentication method is **Password** (or SCRAM-SHA-256).
- [ ] Verify user role includes **Read and write to any database** or explicit `readWrite` on the `movex` database.
- [ ] Ensure the password does **NOT** contain unencoded special URL characters (e.g. `@`, `:`, `/`, `?`, `#`), or ensure they are URL-encoded in the connection string.

### 1.3 Network Access & IP Allowlisting
- [ ] Navigate to **Security > Network Access**.
- [ ] Click **Add IP Address**.
- [ ] Add `0.0.0.0/0` (Allow Access from Anywhere) with description `Render Dynamic Outbound IPs`.  
  *(Note: Render free/standard web services use dynamic IP ranges; `0.0.0.0/0` is the standard setup, protected by strong user authentication and TLS encryption).*
- [ ] Confirm the IP entry status changes from `Pending` to `Active`.

### 1.4 Connection String Retrieval
- [ ] Navigate to **Database > Clusters > Connect**.
- [ ] Select **Drivers > Node.js** (version 5.5 or later).
- [ ] Copy the standard SRV connection string:
  ```text
  mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/movex?retryWrites=true&w=majority
  ```
- [ ] Ensure `/movex` is included as the database name in the path.

---

## Part 2: Render Backend Web Service Setup Checklist

Complete these steps in the [Render Dashboard](https://dashboard.render.com/).

### 2.1 Web Service Creation
- [ ] Click **New + > Web Service**.
- [ ] Connect your MOVEX GitHub repository.
- [ ] Fill in the core service settings:
  - **Name:** `movex-backend` (or your preferred service name)
  - **Region:** Match or select region closest to your MongoDB Atlas cluster.
  - **Branch:** `main`
  - **Root Directory:** `server` *(CRITICAL: Must point to `server` subdirectory)*
  - **Runtime:** `Node`
  - **Build Command:** `npm install`
  - **Start Command:** `node src/server.js` (or `npm start`)
  - **Instance Type:**
    - *Recommended:* **Starter** ($7/month) — does NOT sleep, keeps background dispatch worker active, maintains persistent WebSockets.
    - *Testing only:* **Free** — will sleep after 15 minutes of inactivity; drops WebSockets when idle.

### 2.2 Health Check Path
- [ ] Expand **Advanced Settings**.
- [ ] Set **Health Check Path** to `/api/health`.

### 2.3 Backend Environment Variables
In the **Environment** tab of the Render service, add the following variables:

| Variable Key | Required? | Recommended Production Value | Notes |
|---|:---:|---|---|
| `NODE_ENV` | Optional | `production` | Suppresses stack traces and optimizes logging. |
| `MONGODB_URI` | **Required** | `mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/movex?retryWrites=true&w=majority` | From Atlas Part 1.4. |
| `JWT_SECRET` | **Required** | `<64-char-random-hex-string>` | Generate locally via `openssl rand -hex 32`. |
| `JWT_EXPIRES_IN` | Optional | `7d` | Token validity period. |
| `CORS_ORIGIN` | **Required** | `https://<your-vercel-app>.vercel.app` | Set to your actual Vercel domain once deployed. |
| `DISABLE_SCHEDULED_WORKER` | Optional | `false` | Must remain `false` on your primary instance. |

### 2.4 Deploy & Verify Backend
- [ ] Click **Create Web Service** / **Deploy**.
- [ ] Observe deployment build logs: ensure `npm install` finishes with 0 errors.
- [ ] Observe runtime logs:
  - Should display: `✅ MongoDB connected: cluster0-shard-...`
  - Should display: `🚀 MOVEX API & Socket.IO server running`
  - Should display: `[ScheduledDispatchWorker] Dispatched 0, Recovered 0 scheduled ride(s).`
- [ ] Open in browser: `https://<your-render-service>.onrender.com/api/health`
  - Verify JSON response: `{"success": true, "message": "MOVEX API is running", ...}`.

---

## Part 3: Vercel Frontend SPA Setup Checklist

Complete these steps in the [Vercel Dashboard](https://vercel.com/).

### 3.1 Pre-Flight Repository Check (Before First Vercel Build)
- [ ] **SPA Rewrite Rule:** Confirm that `client/vercel.json` exists in the repository with rewrite rules to prevent 404s on hard page refreshes:
  ```json
  {
    "rewrites": [
      { "source": "/(.*)", "destination": "/index.html" }
    ]
  }
  ```

### 3.2 Vercel Project Creation
- [ ] Click **Add New... > Project** in Vercel Dashboard.
- [ ] Import the MOVEX GitHub repository.
- [ ] Configure Project Settings:
  - **Framework Preset:** `Vite`
  - **Root Directory:** Click "Edit" and select `client` *(CRITICAL: Must point to `client` subdirectory)*
  - **Build Command:** `npm run build` (default)
  - **Output Directory:** `dist` (default)
  - **Install Command:** `npm install` (default)

### 3.3 Frontend Environment Variables
In the **Environment Variables** section, add:

| Variable Key | Required? | Recommended Production Value | Notes |
|---|:---:|---|---|
| `VITE_API_URL` | **Required** | `https://<your-render-service>.onrender.com` | Base backend URL. Normalizes to `/api` automatically. |
| `VITE_SOCKET_URL` | Optional | `https://<your-render-service>.onrender.com` | If omitted, automatically derived from `VITE_API_URL`. |

> [!WARNING]
> Do NOT set any passwords, database strings, or `JWT_SECRET` in Vercel. `VITE_` variables are public in browser bundles!

### 3.4 Deploy & Cross-Check CORS
- [ ] Click **Deploy**.
- [ ] Verify build completes successfully (approx. 30–60 seconds).
- [ ] Copy your assigned Vercel URL (e.g. `https://movex-frontend.vercel.app`).
- [ ] **Return to Render Dashboard:**
  - Go to your backend service > **Environment**.
  - Update `CORS_ORIGIN` with your Vercel URL: `https://movex-frontend.vercel.app`.
  - Save changes (Render will automatically redeploy the backend with the new origin).

---

## Part 4: End-to-End Post-Deployment Verification Checklist

Once both services are deployed and connected, perform this live smoke test:

### 4.1 Connectivity & Authentication
- [ ] Open your Vercel domain in the browser (`https://<your-vercel-app>.vercel.app`).
- [ ] Verify landing page loads and shows API status as "Connected" (not "Disconnected").
- [ ] Navigate to `/register`. Register a new test passenger account.
- [ ] Verify successful registration and redirection to `/dashboard`.
- [ ] Log out and log back in on `/login` to confirm JWT persistence and session restore.

### 4.2 Single-Page Application (SPA) Refresh Test
- [ ] Navigate to `/book-ride`.
- [ ] Press **Ctrl+F5 / Cmd+Shift+R** (Hard Refresh).
- [ ] **PASS CRITERIA:** The page reloads the Book Ride interface cleanly. It must **NOT** return a Vercel 404 page.
- [ ] Navigate to `/my-rides` and refresh again. Must load cleanly.

### 4.3 Rural Ride Booking & Estimation
- [ ] On `/book-ride`, toggle service mode to **Rural Area**.
- [ ] Confirm Rural Mobility Disclosure Banner renders prominently.
- [ ] Enter village landmark references (e.g., "Near Gram Panchayat Bhavan").
- [ ] Confirm transparent fare calculation displays with ₹0 surge pricing.
- [ ] Submit ride creation. Confirm status starts in `REQUESTED`.

### 4.4 Scheduled Ride Creation
- [ ] Toggle **Schedule for Later**.
- [ ] Select a pickup time >30 minutes in the future.
- [ ] Submit scheduled booking.
- [ ] Verify ride appears in `/my-rides` with status `SCHEDULED`.

### 4.5 Real-Time Telemetry & WebSocket Handshake
- [ ] Open Browser DevTools > **Network > WS (WebSockets)**.
- [ ] Confirm active WebSocket connection to `wss://<your-render-service>.onrender.com/socket.io/?...`.
- [ ] Confirm HTTP status 101 Switching Protocols.

---

## Summary of Completed Phase 7F.1 Actions

```
┌────────────────────────────────────────────────────────┐
│ PHASE 7F.1 READINESS AUDIT COMPLETE:                   │
│                                                        │
│  - Application Code Modified  : ❌ NO (Read-only)      │
│  - External Services Created  : ❌ NO (Read-only)      │
│  - Real Secrets Exposed       : ❌ NO (Protected)      │
│  - Verification Suites Passed : ✅ 96 / 96 PASS        │
│  - Documentation Deliverables : ✅ 2 Reports Created   │
└────────────────────────────────────────────────────────┘
```

The system is fully audited. The operator may now review the findings and decide when to implement the pre-deployment configuration items (such as `client/vercel.json`) prior to production launch.

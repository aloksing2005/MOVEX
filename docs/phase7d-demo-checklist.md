# MOVEX — Demonstration Checklist & Evaluation Walkthrough
**A Smart Integrated Mobility and Logistics Platform**  
**Milestone:** Phase 7D Demo Readiness Guide  
**Audience:** Major Project Evaluators, Examiners & Demonstration Presenters  

---

## 1. Pre-Flight System Requirements

Before beginning the demonstration, ensure the following prerequisites are met on the host machine:

| Component | Minimum Requirement | Verified Working |
| :--- | :--- | :--- |
| **Node.js** | v18.0.0 or higher | v22.22.3 |
| **MongoDB** | MongoDB Community or Atlas (v5.0+) | Localhost:27017 (`mongodb://localhost:27017/movex`) |
| **Web Browser** | Chrome, Edge, or Firefox (Modern Chromium recommended) | Chromium / Chrome |
| **Network** | Localhost ports `5000` (Backend API & Socket.IO) and `5173` (Vite Client) free | Verified |

---

## 2. Fast Setup Commands (Terminal Commands)

### Step 1: Start MongoDB
Ensure MongoDB is running locally:
```bash
# Windows PowerShell / CMD
mongod --dbpath <data_directory>
# OR verify service is running
Get-Service -Name MongoDB
```

### Step 2: Seed Test Drivers
Seed the deterministic test driver fleet into MongoDB:
```bash
cd server
node scripts/seed_phase4_drivers.js
```
*Expected Output:*
```
────────────────────────────────────────────────────────────
  MOVEX — Seeding Deterministic Phase 4 Test Drivers
────────────────────────────────────────────────────────────
  [~] Updated User: Ramesh Bike Pilot (driver.bike@movex.test)
  [~] Updated User: Suresh Auto Captain (driver.auto@movex.test)
  [~] Updated User: Anand Cab Near (driver.cab.near@movex.test)
  [~] Updated User: Vikram Cab Far (driver.cab.far@movex.test)
  [~] Updated User: Rajesh Cab Busy (driver.cab.busy@movex.test)
  [~] Updated User: Sunil Cab NoLocation (driver.nolocation@movex.test)
  Successfully seeded/verified 6 test drivers.
```

### Step 3: Launch Backend Server
In Terminal 1:
```bash
cd server
node src/server.js
```
*Expected Output:*
```
✅ MongoDB connected: localhost
🚀 MOVEX API & Socket.IO server running
   Environment : development
   Port        : 5000
   Health      : http://localhost:5000/api/health
```

### Step 4: Launch Frontend Dev Client
In Terminal 2:
```bash
cd client
npm run dev
```
*Expected Output:*
```
  VITE v8.3.2  ready in 622 ms
  ➜  Local:   http://localhost:5173/
```

---

## 3. Pre-Seeded Demonstration Accounts

All seeded driver accounts use the password: **`DriverPass123`**

| Role | Name | Email | Vehicle Class | Initial Location | Initial Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Driver (Auto)** | Suresh Auto Captain | `driver.auto@movex.test` | **AUTO** (`KA01AU2002`) | MG Road (`12.9756, 77.6066`) | **Online** |
| **Driver (Cab)** | Anand Cab Near | `driver.cab.near@movex.test` | **CAB** (`KA01CB3003`) | Domlur (`12.9610, 77.6387`) | **Online** |
| **Driver (Cab)** | Vikram Cab Far | `driver.cab.far@movex.test` | **CAB** (`KA02CB4004`) | Whitefield (`12.9698, 77.7499`) | **Online** |
| **Driver (Bike)** | Ramesh Bike Pilot | `driver.bike@movex.test` | **BIKE** (`KA01BK1001`) | Indiranagar (`12.9784, 77.6408`) | **Online** |
| **Driver (Offline)** | Rajesh Cab Busy | `driver.cab.busy@movex.test` | **CAB** (`KA03CB5005`) | Koramangala | **Offline** (Demonstrates filtering) |

### Demonstration Passenger:
You can register any passenger instantly at `http://localhost:5173/register` or use:
- **Email:** `demo_pass_audit@movex.test`
- **Password:** `Password@123`

---

## 4. Recommended 5-Act Demonstration Walkthrough

For an impressive project evaluation, run two browser windows side-by-side:
- **Window A (Left):** Passenger (Incognito or standard window at `http://localhost:5173`)
- **Window B (Right):** Driver (`http://localhost:5173/login`)

---

### Act 1: Rural & Small-Town Ride Booking with Landmark Guidance
**Objective:** Showcase MOVEX's unique rural mobility foundation, transparent fare math, and landmark navigation.

1. In **Window A (Passenger)**, navigate to `http://localhost:5173/book-ride`.
2. Select Service Area: **🌾 Rural**.
3. Fill in pickup and destination with authentic local landmarks:
   - **Pickup:** `Nelamangala Toll Gate`
   - **Pickup Landmark:** `Near Old RTO Checkpost & Banyan Tree`
   - **Destination:** `Hesaraghatta Lake Junction`
   - **Destination Landmark:** `Opposite Village Gram Panchayat Office`
   - **Vehicle Category:** `Auto (₹14/km)`
4. Click **Get Instant Fare Estimate**.
5. **Key Highlights to Point Out to Evaluators:**
   - **Transparent Fare Breakdown:** Displays base fare (`₹30`), per-km rate (`₹14`), rural service multiplier (`1.15×`), and prototype distance indicator.
   - **Zero GPS Lock-in:** The system does not crash or fail when high-resolution GPS is absent; landmark descriptions are preserved natively.
6. Click **Confirm & Request Ride**.
7. The ride enters `REQUESTED` status and redirects to `/my-rides`.

---

### Act 2: Deterministic Driver Matching & Live Acceptance
**Objective:** Showcase Phase 4 deterministic matching, category enforcement, and atomic driver assignment.

1. In **Window A (Passenger)** on `/my-rides`, click **Initiate Matching Search** (or matching transitions automatically). The ride status badge changes to **`MATCHING`**.
2. In **Window B (Driver)**, log in as `driver.auto@movex.test` (`DriverPass123`).
3. You are redirected to `/driver/dashboard`.
4. Observe the **Available Ride Requests** stream:
   - Notice that only `AUTO` category rides appear; `CAB` and `BIKE` requests are filtered out automatically.
   - The rural landmark (`Near Old RTO Checkpost & Banyan Tree`) is prominently displayed on the offer card.
5. In **Window B**, click **Accept Ride**.
6. **Key Highlights to Point Out to Evaluators:**
   - **Atomic Assignment:** Status moves instantly to `ACCEPTED`.
   - **Driver Availability Update:** Driver status switches to busy/offline to prevent double-booking.
   - **Real-Time Notification:** In Window A (Passenger), the ride card updates dynamically to show assigned driver details (Suresh Auto Captain, `KA01AU2002`).

---

### Act 3: Real-Time Journey Lifecycle & Timing Progression
**Objective:** Demonstrate Phase 6 real-time Socket.IO synchronization and lifecycle progression.

1. In **Window B (Driver Console)**, review the Active Trip controls.
2. Advance status through the journey stages:
   - Click **🚗 Mark Arriving**: Status becomes `ARRIVING`.
   - In Window A, passenger sees status flip to `ARRIVING` with arrival timestamp.
   - Click **⚡ Start Journey**: Status becomes `IN_PROGRESS`.
   - Click **🏁 Complete Journey**: Status becomes `COMPLETED`.
3. In **Window B**, click **Dismiss Completed Trip** to return to standby mode.
4. In **Window A**, refresh the page to prove that the completed state is durable and loaded from MongoDB.

---

### Act 4: Scheduled Ride Reservations & Early Start Protection
**Objective:** Demonstrate Phase 7B/7C scheduled booking, 15-minute dispatch rule, and 30-minute early arrival guard.

1. In **Window A (Passenger)**, navigate to `http://localhost:5173/book-ride`.
2. Toggle Booking Type to **📅 Scheduled Ride**.
3. Select a pickup time 2 hours in the future.
4. Click **Schedule Ride Reservation**.
5. On `/my-rides`, observe:
   - Badge displays `📅 Scheduled` with upcoming pickup time notice.
6. **Point Out Timing Policy to Evaluators:**
   - The ride will remain `SCHEDULED` until 15 minutes before pickup (`dispatchDueAt`), when the automated background worker will automatically dispatch it.
   - If a driver attempts to start the trip prematurely (>30 minutes before pickup), the server strictly rejects the action with `HTTP 400`, preventing driver early departures.

---

### Act 5: Missed-Pickup Safety & Honest Overdue Notice
**Objective:** Demonstrate that MOVEX never fabricates artificial confirmations or leaves passengers stranded.

1. In **Window A (Passenger)**, review any past scheduled ride whose time has passed.
2. Observe the prominent red banner:
   - `⚠️ Pickup time has passed — this ride is still pending. Driver is not confirmed. You may cancel this request and book a new ride if needed.`
3. Click **Cancel Ride**.
4. The ride transitions cleanly to `CANCELLED` without corrupting historical records or stranding drivers.

---

## 5. Quick Verification Sanity Checks (Terminal)

Before the presentation starts, run this quick check to guarantee all tests pass:
```bash
cd server
node scripts/verify_phase7b3.js
# Output: SUMMARY: 22/22 TESTS PASSED (100.0%)

node scripts/verify_phase7a.js
# Output: SUMMARY: 25/25 TESTS PASSED (100.0%)
```

---

## 6. Summary of Key Platform Claims for Evaluators

1. **No Phantom Drivers:** Unlike prototypes that fake drivers on a canvas, MOVEX uses authenticated, database-backed driver accounts with deterministic proximity scoring.
2. **Rural-Ready:** Full support for landmark navigation and village names when GPS coordinates are unavailable.
3. **Crash Resilient:** Background matching uses database leases (`MATCHING_IN_PROGRESS` with expiry); if a node crashes, orphaned rides are automatically reclaimed and resumed without lost state.
4. **Transparent Math:** Fare calculation is 100% deterministic and disclosed upfront with base fares, per-km rates, and area multipliers.

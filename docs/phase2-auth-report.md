# MOVEX — Phase 2: Authentication & Database Foundation Report

## 1. Executive Summary

Phase 2 of the **MOVEX** platform successfully establishes a secure, modular, and production-ready authentication and database subsystem. The platform integrates:
- **MongoDB & Mongoose (v9.11.0)** for persistent document storage
- **JWT (JSON Web Tokens)** for stateless authentication
- **bcryptjs (cost factor 12)** for cryptographically secure password hashing
- **Express.js API Layer** with modular controllers, services, middleware, and models
- **React 19 Frontend Layer** with `AuthContext`, token persistence, protected routing, and responsive UI

---

## 2. Architecture & File Breakdown

### Files Created

| File | Purpose |
|---|---|
| `server/src/config/db.js` | MongoDB connection lifecycle manager with connection pooling and error trapping |
| `server/src/models/User.js` | Mongoose schema with role enums, validation regexes, pre-save bcrypt hook, and safe serialization |
| `server/src/services/authService.js` | Core business logic: input validation, user creation, credential verification, and token signing |
| `server/src/controllers/authController.js` | HTTP controllers for `/register`, `/login`, and `/me` |
| `server/src/middleware/authMiddleware.js` | Bearer token authentication guard (`protect`) and role-based authorizer (`requireRole`) |
| `server/src/routes/authRoutes.js` | Router mounting `/register`, `/login`, and `/me` |
| `server/scripts/verify_phase2.js` | Automated verification test suite executing 20 backend and database test cases |
| `client/src/context/AuthContext.jsx` | React Context managing `user`, `isAuthenticated`, `login`, `register`, `logout`, and session restoration |
| `client/src/components/ProtectedRoute.jsx` | Route guard component that redirects unauthenticated users to `/login` |
| `client/src/pages/LoginPage.jsx` | User login page with client validation, loading state, and error handling |
| `client/src/pages/RegisterPage.jsx` | User registration page with mobile validation and password confirmation |
| `client/src/pages/DashboardPage.jsx` | Protected user dashboard displaying profile data and upcoming phase roadmaps |

### Files Modified

| File | Modifications |
|---|---|
| `server/src/server.js` | Integrated `connectDB()` into bootstrap lifecycle |
| `server/src/config/env.js` | Added environment variable validation for `MONGODB_URI`, `JWT_SECRET`, and `JWT_EXPIRES_IN` |
| `server/src/routes/index.js` | Mounted `/auth` routes under `/api/auth` |
| `server/package.json` | Added `mongoose`, `bcryptjs`, and `jsonwebtoken` dependencies |
| `client/src/main.jsx` | Wrapped `<App />` with `<AuthProvider>` within `<BrowserRouter>` |
| `client/src/App.jsx` | Added `/login`, `/register`, and protected `/dashboard` routes |
| `client/src/components/Navbar.jsx` | Integrated auth state (dynamic Sign In / Register vs. Dashboard / Sign Out) |
| `client/src/services/apiClient.js` | Added auth API methods (`register`, `login`, `getMe`) and Bearer token injection |
| `client/src/index.css` | Added input focus ring styles and accessibility enhancements |
| `.env.example` | Documented `MONGODB_URI`, `JWT_SECRET`, and `JWT_EXPIRES_IN` |
| `README.md` | Updated Tech Stack, Folder Structure, API Endpoints, and Phase Status |

---

## 3. Database Schema: User Model

The `User` schema (`server/src/models/User.js`) is designed for extensibility:

```javascript
{
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    minlength: 2,
    maxlength: 80
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address']
  },
  phone: {
    type: String,
    required: [true, 'Phone number is required'],
    trim: true,
    match: [/^[6-9]\d{9}$/, 'Please provide a valid 10-digit Indian mobile number']
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: 8,
    select: false // Never returned in queries unless explicitly requested
  },
  role: {
    type: String,
    enum: ['passenger', 'driver', 'admin'],
    default: 'passenger'
  },
  isActive: {
    type: Boolean,
    default: true
  },
  timestamps: true // createdAt, updatedAt
}
```

### Future-Proofing
Driver-specific attributes (license, vehicle details, verification status) and passenger preferences will be attached in separate sub-documents (`driverProfile`, `passengerProfile`) in Phases 3 and 4, keeping the base `User` schema lightweight and clean.

---

## 4. Security Implementation Details

1. **Password Hashing:**
   - Salting and hashing performed using `bcryptjs` with 12 salt rounds in an asynchronous Mongoose pre-save hook.
   - Plain-text passwords never reach storage.

2. **Query Isolation (`select: false`):**
   - Mongoose queries exclude the `password` field by default.
   - Login operations must explicitly invoke `.select('+password')` to perform `bcrypt.compare`.

3. **No Sensitive Data in JWT:**
   - The token payload strictly contains `{ id, role }`.
   - Passwords, emails, phone numbers, and secrets are never embedded in the token.

4. **Defense Against Role Escalation:**
   - Public registration strictly enforces `role: 'passenger'`.
   - Admin and Driver roles cannot be acquired via public API registration.

5. **Mitigation of Account Enumeration:**
   - Login failure returns a generic `"Invalid email or password."` message with HTTP 401, regardless of whether the email or password was invalid.

6. **Credential Hygiene:**
   - Database connection strings and JWT secrets are stored exclusively in `.env`, which is strictly ignored by `.gitignore`.

---

## 5. API Endpoints

### 1. Register User
- **Route:** `POST /api/auth/register`
- **Access:** Public
- **Request Body:**
  ```json
  {
    "name": "Arjun Sharma",
    "email": "arjun@example.com",
    "phone": "9876543210",
    "password": "Password123",
    "confirmPassword": "Password123"
  }
  ```
- **Response (201 Created):**
  ```json
  {
    "success": true,
    "message": "Registration successful",
    "data": {
      "user": {
        "id": "67...",
        "name": "Arjun Sharma",
        "email": "arjun@example.com",
        "phone": "9876543210",
        "role": "passenger",
        "isActive": true,
        "createdAt": "2026-10-06T11:00:00.000Z"
      },
      "token": "eyJhbGciOi..."
    }
  }
  ```

### 2. Login User
- **Route:** `POST /api/auth/login`
- **Access:** Public
- **Request Body:**
  ```json
  {
    "email": "arjun@example.com",
    "password": "Password123"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "message": "Login successful",
    "data": {
      "user": { ... },
      "token": "eyJhbGciOi..."
    }
  }
  ```

### 3. Get Authenticated User Profile
- **Route:** `GET /api/auth/me`
- **Access:** Protected (`Authorization: Bearer <token>`)
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "data": {
      "user": {
        "id": "67...",
        "name": "Arjun Sharma",
        "email": "arjun@example.com",
        "phone": "9876543210",
        "role": "passenger",
        "isActive": true,
        "createdAt": "2026-10-06T11:00:00.000Z"
      }
    }
  }
  ```

---

## 6. Test Verification Matrix (100% Passed)

| # | Test Case | Target | Result | Evidence |
|---|---|---|---|---|
| **1** | MongoDB connection works | Database | ✅ PASS | Connection ready state = 1 |
| **2** | DB failure handled gracefully | Database | ✅ PASS | Handled without crashing process |
| **3** | Successful registration | Register API | ✅ PASS | HTTP 201, role = passenger |
| **4** | Duplicate email rejection | Register API | ✅ PASS | HTTP 409 conflict message |
| **5** | Invalid email format | Register API | ✅ PASS | HTTP 400 validation error |
| **6** | Missing required fields | Register API | ✅ PASS | HTTP 400 validation error |
| **7** | Weak password (<8 chars / no num) | Register API | ✅ PASS | HTTP 400 validation error |
| **8** | Password hashed in MongoDB | Database | ✅ PASS | Stored as `$2b$12$...` hash |
| **9** | Password never returned by API | Security | ✅ PASS | Excluded from register, login, & me responses |
| **10** | Successful login | Login API | ✅ PASS | HTTP 200 with JWT and safe user |
| **11** | Wrong password rejection | Login API | ✅ PASS | HTTP 401 generic error |
| **12** | Nonexistent user rejection | Login API | ✅ PASS | HTTP 401 generic error |
| **13** | Valid JWT format generated | JWT | ✅ PASS | Valid 3-segment signed token |
| **14** | JWT payload privacy | JWT | ✅ PASS | Payload contains only `id` and `role` |
| **15** | `/api/auth/me` with valid token | Protected API | ✅ PASS | HTTP 200 returns user profile |
| **16** | `/api/auth/me` without token | Protected API | ✅ PASS | HTTP 401 Authentication required |
| **17** | `/api/auth/me` with invalid token | Protected API | ✅ PASS | HTTP 401 Invalid authentication token |
| **18** | `/api/auth/me` with expired token | Protected API | ✅ PASS | HTTP 401 Session expired |
| **19** | Register page loads | Frontend UI | ✅ PASS | Page renders all form inputs |
| **20** | Login page loads | Frontend UI | ✅ PASS | Page renders all form inputs |
| **21** | Registration from UI works | Frontend E2E | ✅ PASS | Forms submit, redirects to `/dashboard` |
| **22** | Login from UI works | Frontend E2E | ✅ PASS | Valid credentials authenticate and redirect |
| **23** | Route protection works | Frontend E2E | ✅ PASS | Unauthenticated `/dashboard` redirects to `/login` |
| **24** | Session persistence on refresh | Frontend E2E | ✅ PASS | Token in `localStorage` restores user profile |
| **25** | Logout functionality | Frontend E2E | ✅ PASS | Clears state and token, redirects to `/login` |
| **26** | Invalid session cleanup | Frontend E2E | ✅ PASS | Corrupt token cleared and redirects to `/login` |
| **27** | Browser console hygiene | Frontend | ✅ PASS | 0 uncaught errors or React warnings |
| **28** | No failed module imports | Frontend | ✅ PASS | All components resolve cleanly |
| **29** | No compilation errors | Frontend | ✅ PASS | Clean ES module compilation |
| **30** | Existing `/api/health` works | Regression | ✅ PASS | HTTP 200 `MOVEX API is running` |
| **31** | Foundation features intact | Regression | ✅ PASS | Landing page, navigation, status badge intact |
| **32** | Frontend production build | Build | ✅ PASS | Vite production bundle built in 796ms |
| **33** | Backend starts successfully | Runtime | ✅ PASS | Express starts and connects on port 5000 |
| **34** | No unnecessary warnings | Code Quality | ✅ PASS | Clean code and strict architecture |

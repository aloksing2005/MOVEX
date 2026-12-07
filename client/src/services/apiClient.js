/**
 * MOVEX — Central API Client
 *
 * All HTTP calls to the MOVEX backend go through this module.
 * Never call fetch directly from components or pages.
 *
 * In development, Vite's proxy handles /api requests (see vite.config.js).
 * The Authorization header is injected when a token is provided.
 */

export class ApiError extends Error {
  constructor(
    message,
    {
      status = null,
      code = 'API_ERROR',
      data = null,
      isTimeout = false,
      isNetworkError = false,
      isAborted = false,
    } = {}
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
    this.isTimeout = isTimeout;
    this.isNetworkError = isNetworkError;
    this.isAborted = isAborted;
  }
}

let defaultTimeoutMs = 15000; // 15s bounded default

export function setDefaultTimeout(ms) {
  if (typeof ms === 'number' && ms > 0 && ms <= 120000) {
    defaultTimeoutMs = ms;
  }
}

export function getDefaultTimeout() {
  return defaultTimeoutMs;
}

/**
 * Normalizes the API base URL from environment configuration.
 *
 * Requirements:
 * - If unset, empty, or whitespace, returns '/api' (preserving Vite dev proxy behavior).
 * - Trims whitespace and strips any trailing slashes.
 * - In production, rejects silent fallbacks to localhost.
 * - Protects against sensitive secrets exposed in client bundle.
 * - If the URL already ends with '/api' (case-insensitive), avoids duplicate '/api/api'.
 * - If the URL is just '/' or multiple slashes, returns '/api' (avoiding '//api').
 * - Otherwise, appends '/api' exactly once.
 *
 * @param {string} [rawUrl] - The raw VITE_API_URL value
 * @returns {string} Normalized base URL ending with '/api'
 */
export function normalizeApiBaseUrl(rawUrl) {
  const isProd =
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.PROD) ||
    (typeof process !== 'undefined' && process?.env && process.env.NODE_ENV === 'production');

  // Verify no sensitive keys leaked into client environment
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    for (const key of Object.keys(import.meta.env)) {
      if (/SECRET|PASSWORD|PRIVATE_KEY|MONGODB/i.test(key)) {
        throw new Error(
          `ERR_EXPOSED_SECRET_IN_CLIENT: Sensitive environment variable '${key}' detected in client bundle.`
        );
      }
    }
  }

  if (!rawUrl || typeof rawUrl !== 'string') {
    return '/api';
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return '/api';
  }

  const isBrowserLocalHost =
    typeof window !== 'undefined' &&
    window.location &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  if (isProd && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(trimmed)) {
    if (!isBrowserLocalHost) {
      throw new Error(
        `ERR_INVALID_PROD_API_URL: Production VITE_API_URL cannot point to localhost on non-local deployment: ${trimmed}`
      );
    }
  }

  // Strip all trailing slashes
  const stripped = trimmed.replace(/\/+$/, '');

  // If stripped is empty (e.g. input was "/" or "///"), return '/api'
  if (!stripped) {
    return '/api';
  }

  // If the user already provided a URL ending in /api (e.g. "https://api.movex.com/api" or "/api")
  if (/\/api$/i.test(stripped)) {
    return stripped;
  }

  // Otherwise append /api
  return `${stripped}/api`;
}

// Read raw VITE_API_URL safely across Vite and test environments
const rawApiUrl =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env.VITE_API_URL
    : (typeof process !== 'undefined' && process?.env ? process.env.VITE_API_URL : undefined);

export const BASE_URL = normalizeApiBaseUrl(rawApiUrl);

/**
 * Gets the stored auth token from localStorage.
 * @returns {string|null}
 */
function getToken() {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem('movex_token');
}

/**
 * Low-level fetch wrapper with bounded timeout, signal management, and safe error parsing.
 * Automatically attaches the Bearer token if available (and not overridden).
 *
 * @param {string} path           - API path (e.g. '/health')
 * @param {RequestInit & { timeoutMs?: number }} [options] - Fetch options with optional timeout override
 * @param {string} [token]        - Optional explicit token (for session restore)
 * @returns {Promise<unknown>}
 */
async function request(path, options = {}, token = null) {
  const normalizedPath = path ? (path.startsWith('/') ? path : `/${path}`) : '';
  const url = `${BASE_URL}${normalizedPath}`;

  const authToken = token || getToken();

  const headers = {
    'Content-Type': 'application/json',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...options.headers,
  };

  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? Math.min(options.timeoutMs, 120000)
      : defaultTimeoutMs;

  let controller = null;
  let timeoutId = null;
  let didTimeout = false;
  let signal = options.signal;

  if (typeof AbortController !== 'undefined') {
    controller = new AbortController();

    if (signal) {
      if (signal.aborted) {
        controller.abort(signal.reason);
      } else {
        signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
      }
    }

    timeoutId = setTimeout(() => {
      didTimeout = true;
      controller.abort(new Error('REQUEST_TIMEOUT'));
    }, timeoutMs);

    signal = controller.signal;
  }

  let response;
  try {
    const fetchOptions = { ...options };
    delete fetchOptions.timeoutMs;

    response = await fetch(url, {
      ...fetchOptions,
      headers,
      credentials: 'include',
      signal,
    });
  } catch (err) {
    if (didTimeout) {
      throw new ApiError(
        `Request timed out after ${timeoutMs}ms. Please check your connection and retry.`,
        {
          status: 408,
          code: 'REQUEST_TIMEOUT',
          isTimeout: true,
        }
      );
    }

    if (err.name === 'AbortError' || err.name === 'TimeoutError') {
      if (didTimeout) {
        throw new ApiError(
          `Request timed out after ${timeoutMs}ms. Please check your connection and retry.`,
          {
            status: 408,
            code: 'REQUEST_TIMEOUT',
            isTimeout: true,
          }
        );
      }
      throw new ApiError('Request was cancelled.', {
        code: 'REQUEST_ABORTED',
        isAborted: true,
      });
    }

    throw new ApiError(
      err.message || 'Network connection failed. Please verify your connection.',
      {
        code: 'NETWORK_ERROR',
        isNetworkError: true,
      }
    );
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }

  let data;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    try {
      const text = await response.text();
      data = text ? { message: text } : null;
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message = data?.message || `HTTP error ${response.status}`;
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('movex:session-expired', {
          detail: { code: data?.code || 'ERR_UNAUTHORIZED', message },
        })
      );
    }
    throw new ApiError(message, {
      status: response.status,
      code: data?.code || `HTTP_${response.status}`,
      data,
    });
  }

  return data;
}

// ── Exported API methods ───────────────────────────────────────
export const apiClient = {
  // ── Configuration Introspection & Timeout ────────────────────
  getBaseUrl: () => BASE_URL,
  setTimeoutMs: (ms) => setDefaultTimeout(ms),
  getTimeoutMs: () => getDefaultTimeout(),

  // ── Health ────────────────────────────────────────────────────
  getHealth: () => request('/health'),

  // ── Auth ──────────────────────────────────────────────────────
  auth: {
    /**
     * POST /api/auth/register
     * @param {{ name, email, phone, password, confirmPassword }} body
     */
    register: (body) =>
      request('/auth/register', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * POST /api/auth/login
     * @param {{ email, password }} body
     */
    login: (body) =>
      request('/auth/login', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * POST /api/auth/admin/login
     * @param {{ email, password }} body
     */
    adminLogin: (body) =>
      request('/auth/admin/login', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * POST /api/auth/logout
     */
    logout: () =>
      request('/auth/logout', { method: 'POST' }),

    /**
     * POST /api/auth/forgot-password
     * @param {{ email: string }} body
     */
    forgotPassword: (body) =>
      request('/auth/forgot-password', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * POST /api/auth/reset-password
     * @param {{ email: string, resetCode: string, newPassword: string, confirmPassword?: string }} body
     */
    resetPassword: (body) =>
      request('/auth/reset-password', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * GET /api/auth/me
     * @param {string} [token] - Explicit token (used during session restore)
     */
    getMe: (token) => request('/auth/me', {}, token),

    /**
     * PATCH /api/auth/me
     * @param {{ name?: string, phone?: string }} body
     */
    updateProfile: (body) =>
      request('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),

    requestDriverOtp: (phone) =>
      request('/auth/driver-otp/request', { method: 'POST', body: JSON.stringify({ phone }) }),

    verifyDriverOtp: (phone, otp) =>
      request('/auth/driver-otp/verify', { method: 'POST', body: JSON.stringify({ phone, otp }) }),

    /**
     * POST /api/auth/driver-register
     * Public — registers driver account and initial onboarding application
     * @param {object} body
     */
    driverRegister: (body) =>
      request('/auth/driver-register', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * GET /api/auth/driver-onboarding-status
     * Public — check onboarding status by email, phone, or applicationId
     * @param {{ email?: string, phone?: string, applicationId?: string }} [params]
     */
    getDriverOnboardingStatus: (params = {}) => {
      const q = new URLSearchParams();
      if (params.email) q.set('email', params.email);
      if (params.phone) q.set('phone', params.phone);
      if (params.applicationId) q.set('applicationId', params.applicationId);
      const qs = q.toString() ? `?${q.toString()}` : '';
      return request(`/auth/driver-onboarding-status${qs}`);
    },

    /**
     * GET /api/auth/driver-services
     * Public — returns all 14 service registries with document requirements
     */
    getDriverServices: () => request('/auth/driver-services'),

    /**
     * GET /api/auth/driver-security-gate
     * Public — returns document security perimeter status
     */
    getDriverSecurityGate: () => request('/auth/driver-security-gate'),
  },

  // ── Rides (Phase 3) ──────────────────────────────────────────
  rides: {
    /**
     * GET /api/rides/geocode
     * Supports optional `(query, limit)` OR `(query, { limit, nearLat, nearLon, signal })`.
     * @param {string} query
     * @param {number|{ limit?: number, nearLat?: number, nearLon?: number, signal?: AbortSignal }} [optionsOrLimit=5]
     */
    geocode: (query, optionsOrLimit = 5) => {
      const opts =
        typeof optionsOrLimit === 'number'
          ? { limit: optionsOrLimit }
          : optionsOrLimit || {};
      const limit = opts.limit ?? 5;
      const params = new URLSearchParams({
        q: String(query || ''),
        limit: String(limit),
      });
      if (typeof opts.nearLat === 'number' && Number.isFinite(opts.nearLat)) {
        params.set('nearLat', String(opts.nearLat));
      }
      if (typeof opts.nearLon === 'number' && Number.isFinite(opts.nearLon)) {
        params.set('nearLon', String(opts.nearLon));
      }
      return request(`/rides/geocode?${params.toString()}`, opts.signal ? { signal: opts.signal } : {});
    },

    /**
     * GET /api/rides/reverse-geocode
     * @param {number} lat
     * @param {number} lon
     * @param {{ signal?: AbortSignal }} [options]
     */
    reverseGeocode: (lat, lon, options = {}) =>
      request(
        `/rides/reverse-geocode?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
        options?.signal ? { signal: options.signal } : {},
      ),

    /**
     * GET /api/rides/nearby
     * @param {number} lat
     * @param {number} lon
     * @param {{ limit?: number, signal?: AbortSignal }} [options]
     */
    nearby: (lat, lon, options = {}) => {
      const limit = options?.limit ?? 6;
      return request(
        `/rides/nearby?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&limit=${encodeURIComponent(limit)}`,
        options?.signal ? { signal: options.signal } : {},
      );
    },

    /**
     * POST /api/rides/estimate
     * @param {{ pickup: object, destination: object, distanceKm?: number, vehicleCategory?: string, serviceAreaType?: string, serviceMode?: string, routeIndex?: number }} body
     */
    estimate: (body) =>
      request('/rides/estimate', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * POST /api/rides
     * @param {{ pickup: object, destination: object, vehicleCategory: string, distanceKm?: number, serviceMode?: string, serviceAreaType?: string }} body
     */
    create: (body) =>
      request('/rides', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * GET /api/rides
     * @param {{ status?: string, serviceType?: string }} [params]
     */
    getAll: (params = {}) => {
      const queryParts = [];
      if (params.status) queryParts.push(`status=${encodeURIComponent(params.status)}`);
      if (params.serviceType) queryParts.push(`serviceType=${encodeURIComponent(params.serviceType)}`);
      const query = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
      return request(`/rides${query}`);
    },

    /**
     * GET /api/rides/:id
     * @param {string} id
     */
    getById: (id) => request(`/rides/${id}`),

    /**
     * PATCH /api/rides/:id/cancel
     * @param {string} id
     * @param {string} [reason]
     */
    cancel: (id, reason) =>
      request(`/rides/${id}/cancel`, {
        method: 'PATCH',
        body: JSON.stringify({ reason }),
      }),

    /**
     * POST /api/rides/:id/match
     * Transitions a ride from REQUESTED to MATCHING
     * @param {string} id
     */
    initiateMatching: (id) =>
      request(`/rides/${id}/match`, {
        method: 'POST',
      }),

    /**
     * GET /api/rides/:id/recovery
     * Retrieves recovery state, attempt counts, and alternatives
     * @param {string} id
     */
    getRecovery: (id) => request(`/rides/${id}/recovery`),

    /**
     * POST /api/rides/:id/recover
     * Triggers a deterministic recovery/matching attempt
     * @param {string} id
     */
    triggerRecovery: (id) =>
      request(`/rides/${id}/recover`, {
        method: 'POST',
      }),

    /**
     * POST /api/rides/:id/carpool/reserve
     * @param {string} id
     * @param {{ seats?: number }} body
     */
    reserveCarpool: (id, body) =>
      request(`/rides/${id}/carpool/reserve`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    /**
     * POST /api/rides/:id/carpool/cancel
     * @param {string} id
     */
    cancelCarpool: (id) =>
      request(`/rides/${id}/carpool/cancel`, {
        method: 'POST',
      }),
  },

  // ── Parcels & Logistics (Wave 3) ─────────────────────────────
  parcels: {
    /**
     * POST /api/parcels/estimate
     */
    estimate: (body) =>
      request('/parcels/estimate', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * POST /api/parcels
     */
    create: (body) =>
      request('/parcels', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * GET /api/parcels/:id
     */
    getById: (id) => request(`/parcels/${id}`),

    /**
     * PATCH /api/parcels/:id/cancel
     */
    cancel: (id, reason) =>
      request(`/parcels/${id}/cancel`, {
        method: 'PATCH',
        body: JSON.stringify({ reason }),
      }),

    /**
     * Driver actions
     */
    accept: (id) =>
      request(`/parcels/${id}/accept`, { method: 'POST' }),

    updateStatus: (id, body) =>
      request(`/parcels/${id}/status`, { method: 'POST', body: JSON.stringify(body) }),

    verifyPickup: (id, pickupPin) =>
      request(`/parcels/${id}/verify-pickup`, { method: 'POST', body: JSON.stringify({ pickupPin }) }),

    verifyDelivery: (id, body) =>
      request(`/parcels/${id}/verify-delivery`, { method: 'POST', body: JSON.stringify(body) }),

    reportFailure: (id, reason) =>
      request(`/parcels/${id}/fail`, { method: 'POST', body: JSON.stringify({ reason }) }),

    completeReturn: (id, senderPin) =>
      request(`/parcels/${id}/complete-return`, { method: 'POST', body: JSON.stringify({ senderPin }) }),
  },

  // ── Freight & Heavy Logistics (Wave 4) ───────────────────────
  freight: {
    /**
     * POST /api/freight/estimate
     */
    estimate: (body) =>
      request('/freight/estimate', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * POST /api/freight
     */
    create: (body) =>
      request('/freight', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * GET /api/freight/:id
     */
    getById: (id) => request(`/freight/${id}`),

    /**
     * PATCH /api/freight/:id/cancel
     */
    cancel: (id, reason) =>
      request(`/freight/${id}/cancel`, {
        method: 'PATCH',
        body: JSON.stringify({ reason }),
      }),

    /**
     * POST /api/freight/:id/dispute
     */
    dispute: (id, body) =>
      request(`/freight/${id}/dispute`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    /**
     * Driver actions
     */
    accept: (id) =>
      request(`/freight/${id}/accept`, { method: 'POST' }),

    updateStatus: (id, body) =>
      request(`/freight/${id}/status`, { method: 'POST', body: JSON.stringify(body) }),

    verifyPickup: (id, body) =>
      request(`/freight/${id}/verify-pickup`, { method: 'POST', body: JSON.stringify(body) }),

    verifyDelivery: (id, body) =>
      request(`/freight/${id}/verify-delivery`, { method: 'POST', body: JSON.stringify(body) }),

    reportFailure: (id, reason) =>
      request(`/freight/${id}/fail`, { method: 'POST', body: JSON.stringify({ reason }) }),

    completeReturn: (id, senderPin) =>
      request(`/freight/${id}/complete-return`, { method: 'POST', body: JSON.stringify({ senderPin }) }),
  },


  // ── Driver (Phase 4) ─────────────────────────────────────────
  driver: {
    /**
     * GET /api/driver/profile
     */
    getProfile: () => request('/driver/profile'),

    /**
     * GET /api/driver/jobs
     */
    getJobs: () => request('/driver/jobs'),

    /**
     * PATCH /api/driver/availability
     * @param {boolean} isAvailable
     */
    updateAvailability: (isAvailable) =>
      request('/driver/availability', {
        method: 'PATCH',
        body: JSON.stringify({ isAvailable }),
      }),

    /**
     * PATCH /api/driver/location
     * @param {{ latitude: number, longitude: number, accuracy?: number, rideId?: string, clientTimestamp?: number }} coords
     */
    updateLocation: ({ latitude, longitude, accuracy, rideId, clientTimestamp }) =>
      request('/driver/location', {
        method: 'PATCH',
        body: JSON.stringify({ latitude, longitude, accuracy, rideId, clientTimestamp }),
      }),

    /**
     * POST /api/driver/heartbeat
     * Fallback REST heartbeat for driver presence (Phase 7F.14)
     */
    heartbeat: () =>
      request('/driver/heartbeat', {
        method: 'POST',
      }),

    /**
     * GET /api/driver/rides/available
     */
    getAvailableRides: () => request('/driver/rides/available'),

    /**
     * POST /api/driver/rides/:id/accept
     * @param {string} id
     */
    acceptRide: (id) =>
      request(`/driver/rides/${id}/accept`, {
        method: 'POST',
      }),

    /**
     * POST /api/driver/rides/:id/reject
     * @param {string} id
     */
    rejectRide: (id) =>
      request(`/driver/rides/${id}/reject`, {
        method: 'POST',
      }),

    /**
     * PATCH /api/driver/rides/:id/status
     * Real-time lifecycle transition (Phase 6)
     * @param {string} id
     * @param {string} status - 'ARRIVING' | 'IN_PROGRESS' | 'COMPLETED'
     */
    updateRideStatus: (id, status) =>
      request(`/driver/rides/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),

    /**
     * POST /api/driver/rides/:id/cancel
     * Controlled driver emergency cancellation (Phase 7F.12)
     * @param {string} id
     * @param {string} reason
     */
    cancelRide: (id, reason) =>
      request(`/driver/rides/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),

    /**
     * Driver Onboarding & Document Verification
     */
    getOnboarding: (params = {}) => {
      const q = new URLSearchParams();
      if (params.serviceCategory) q.set('serviceCategory', params.serviceCategory);
      const qs = q.toString() ? `?${q.toString()}` : '';
      return request(`/driver/onboarding${qs}`);
    },

    createDraftOnboarding: (body) =>
      request('/driver/onboarding/draft', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    uploadOnboardingDocument: (body) =>
      request('/driver/onboarding/documents', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    submitOnboarding: (body = {}) =>
      request('/driver/onboarding/submit', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    resubmitOnboarding: (body = {}) =>
      request('/driver/onboarding/resubmit', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    getEligibility: (params = {}) => {
      const q = new URLSearchParams();
      if (params.requestedServiceKey) q.set('requestedServiceKey', params.requestedServiceKey);
      if (params.requestedCategory) q.set('requestedCategory', params.requestedCategory);
      const qs = q.toString() ? `?${q.toString()}` : '';
      return request(`/driver/eligibility${qs}`);
    },

    getAllServicesRegistry: () => request('/driver/onboarding/all-services'),

    getSecurityGate: () => request('/driver/onboarding/security-gate'),
  },

  // ── Admin Control Plane (Phase 5) ───────────────────────────
  admin: {
    /**
     * GET /api/admin/overview
     */
    getOverview: () => request('/admin/overview'),

    /**
     * GET /api/admin/metrics
     */
    getMetrics: () => request('/admin/metrics'),

    /**
     * GET /api/admin/customers
     * @param {{ search?: string, page?: number, limit?: number }} [params]
     */
    getCustomers: (params = {}) => {
      const q = new URLSearchParams();
      if (params.search) q.set('search', params.search);
      if (params.page) q.set('page', String(params.page));
      if (params.limit) q.set('limit', String(params.limit));
      const qs = q.toString() ? `?${q.toString()}` : '';
      return request(`/admin/customers${qs}`);
    },

    /**
     * GET /api/admin/services
     */
    getServices: () => request('/admin/services'),

    /**
     * GET /api/admin/config
     */
    getConfig: () => request('/admin/config'),

    getTariffs: () => request('/admin/tariffs'),

    getParcels: (params = {}) => {
      const q = new URLSearchParams();
      if (params.status) q.set('status', params.status);
      const qs = q.toString() ? `?${q.toString()}` : '';
      return request(`/admin/parcels${qs}`);
    },

    getFreightShifting: () => request('/admin/freight-shifting'),

    getTransactionReports: () => request('/admin/reports/transactions'),

    getCancellationsComplaints: () => request('/admin/cancellations-complaints'),

    resolveComplaint: (id, body) =>
      request(`/admin/complaints/${id}/resolve`, { method: 'POST', body: JSON.stringify(body) }),

    getSupport: () => request('/admin/support'),

    resolveSupportTicket: (id, body) =>
      request(`/admin/support/${id}/resolve`, { method: 'POST', body: JSON.stringify(body) }),

    sendNotification: (body) =>
      request('/admin/notifications/broadcast', { method: 'POST', body: JSON.stringify(body) }),

    /**
     * GET /api/admin/drivers/pending
     * @param {{ status?: string, page?: number, limit?: number }} [params]
     */
    getPendingDrivers: (params = {}) => {
      const q = new URLSearchParams();
      if (params.status) q.set('status', params.status);
      if (params.page) q.set('page', String(params.page));
      if (params.limit) q.set('limit', String(params.limit));
      const qs = q.toString() ? `?${q.toString()}` : '';
      return request(`/admin/drivers/pending${qs}`);
    },

    /**
     * POST /api/admin/drivers/:id/verify
     * @param {string} id
     * @param {{ action: 'APPROVE' | 'REJECT', reason?: string }} payload
     */
    verifyDriver: (id, payload) =>
      request(`/admin/drivers/${id}/verify`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    /**
     * GET /api/admin/rides
     * @param {{ status?: string, page?: number, limit?: number }} [params]
     */
    getRides: (params = {}) => {
      const q = new URLSearchParams();
      if (params.status) q.set('status', params.status);
      if (params.page) q.set('page', String(params.page));
      if (params.limit) q.set('limit', String(params.limit));
      const qs = q.toString() ? `?${q.toString()}` : '';
      return request(`/admin/rides${qs}`);
    },

    /**
     * GET /api/admin/audit-logs
     * @param {{ action?: string, page?: number, limit?: number }} [params]
     */
    getAuditLogs: (params = {}) => {
      const q = new URLSearchParams();
      if (params.action) q.set('action', params.action);
      if (params.page) q.set('page', String(params.page));
      if (params.limit) q.set('limit', String(params.limit));
      const qs = q.toString() ? `?${q.toString()}` : '';
      return request(`/admin/audit-logs${qs}`);
    },

    /**
     * GET /api/admin/regulatory-readiness
     */
    getRegulatoryReadiness: () => request('/admin/regulatory-readiness'),

    /**
     * Cab & Auto Driver Onboarding Verification Console
     */
    getOnboardingApplications: (params = {}) => {
      const q = new URLSearchParams();
      if (params.serviceCategory) q.set('serviceCategory', params.serviceCategory);
      if (params.status) q.set('status', params.status);
      if (params.vehicleNumber) q.set('vehicleNumber', params.vehicleNumber);
      if (params.search) q.set('search', params.search);
      if (params.page) q.set('page', String(params.page));
      if (params.limit) q.set('limit', String(params.limit));
      const qs = q.toString() ? `?${q.toString()}` : '';
      return request(`/admin/onboarding${qs}`);
    },

    getOnboardingApplicationById: (id) => request(`/admin/onboarding/${id}`),

    assignOnboardingReviewer: (id) =>
      request(`/admin/onboarding/${id}/assign`, {
        method: 'POST',
      }),

    reviewOnboardingDocument: (id, body) =>
      request(`/admin/onboarding/${id}/document-review`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    reviewOnboardingApplication: (id, body) =>
      request(`/admin/onboarding/${id}/review`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    getExpiringDocuments: (params = {}) => {
      const q = new URLSearchParams();
      if (params.daysThreshold) q.set('daysThreshold', String(params.daysThreshold));
      if (params.serviceCategory) q.set('serviceCategory', params.serviceCategory);
      const qs = q.toString() ? `?${q.toString()}` : '';
      return request(`/admin/onboarding/expiring-documents${qs}`);
    },

    sweepExpiringDocuments: (body = {}) =>
      request('/admin/onboarding/sweep-expiries', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    reviewOnboardingService: (id, body) =>
      request(`/admin/onboarding/${id}/service-review`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    requestOnboardingDocuments: (id, body) =>
      request(`/admin/onboarding/${id}/request-documents`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    suspendOnboarding: (id, body) =>
      request(`/admin/onboarding/${id}/suspend`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    getSecurityGate: () => request('/admin/onboarding/security-gate'),
  },

  // ── Public Runtime Configuration ─────────────────────────────
  config: {
    getPublic: () => request('/config/public'),
  },

  // ── Unified 14-Service Public Catalogue (Read-Only) ──────────
  services: {
    /**
     * GET /api/services
     * Public — returns all 14 services grouped by category with controlled availability.
     */
    list: () => request('/services'),

    /**
     * GET /api/services/:serviceId
     * Public — returns non-transactional service details by canonical ID or slug.
     * @param {string} serviceId
     */
    getById: (serviceId) => request(`/services/${encodeURIComponent(serviceId)}`),
  },

  // ── Future modules (add per phase) ───────────────────────────
  // rentals:   { list, book }
  // logistics: { createShipment, track }
};

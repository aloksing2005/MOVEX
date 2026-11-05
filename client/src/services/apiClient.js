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
     * GET /api/auth/me
     * @param {string} [token] - Explicit token (used during session restore)
     */
    getMe: (token) => request('/auth/me', {}, token),
  },

  // ── Rides (Phase 3) ──────────────────────────────────────────
  rides: {
    /**
     * POST /api/rides/estimate
     * @param {{ pickup: object, destination: object, distanceKm?: number, vehicleCategory?: string, serviceAreaType?: string, serviceMode?: string }} body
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
  },


  // ── Driver (Phase 4) ─────────────────────────────────────────
  driver: {
    /**
     * GET /api/driver/profile
     */
    getProfile: () => request('/driver/profile'),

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
  },

  // ── Future modules (add per phase) ───────────────────────────
  // rentals:   { list, book }
  // logistics: { createShipment, track }
};

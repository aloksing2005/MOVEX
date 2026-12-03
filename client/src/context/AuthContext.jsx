/**
 * MOVEX — AuthContext
 *
 * Provides application-wide authentication state via React Context.
 *
 * What it manages:
 *  - user         : The authenticated user object (or null)
 *  - isAuthenticated : Boolean derived from user !== null
 *  - loading      : True while checking stored session on page load
 *  - login()      : Calls the API, stores token, updates state
 *  - register()   : Calls the API, stores token, updates state
 *  - logout()     : Clears token and state
 *
 * Token storage:
 *  - localStorage is used for simplicity in this academic project.
 *  - The token is sent in the Authorization header on each API call.
 *
 * Session restoration:
 *  - On mount, if a token exists in localStorage, calls GET /api/auth/me
 *    to verify the token is still valid and restore the user state.
 *  - If the token is expired or invalid, it is cleared automatically.
 */

import { useState, useEffect, useCallback } from 'react';
import { apiClient, ApiError } from '../services/apiClient.js';
import { disconnectSocket } from '../services/socketClient.js';
import { AuthContext } from './authContext.js';
import {
  AUTHORIZED_ADMIN_EMAIL,
  DEMO_ADMIN_EMAIL_KEY,
  DEMO_ADMIN_TOKEN,
  isAuthorizedAdminEmail,
  normalizeAdminLoginEmail,
  verifyAuthorizedAdminCredentials,
} from '../utils/adminAuth.js';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // True during initial session check

  // ── Session restoration on page load ─────────────────────────
  useEffect(() => {
    async function restoreSession() {
      const token = localStorage.getItem('movex_token');
      if (!token) {
        setLoading(false);
        return;
      }

      if (token.startsWith('demo_')) {
        if (token === DEMO_ADMIN_TOKEN && localStorage.getItem(DEMO_ADMIN_EMAIL_KEY) === AUTHORIZED_ADMIN_EMAIL) {
          setUser({
            id: 'usr_demo_admin',
            name: 'Alok Singh (Admin)',
            email: AUTHORIZED_ADMIN_EMAIL,
            role: 'admin',
          });
        } else if (token === 'demo_driver_token') {
          setUser({ id: 'usr_demo_driver', name: 'Simulated Fleet Driver', email: 'driver@movex.demo', role: 'driver' });
        } else if (token === 'demo_passenger_token') {
          setUser({ id: 'usr_demo_passenger', name: 'Aarav Sharma (Demo Customer)', email: 'customer@movex.demo', role: 'passenger' });
        } else {
          // Reject legacy or unrecognized demo tokens (including old open demo_admin_token)
          localStorage.removeItem('movex_token');
          localStorage.removeItem(DEMO_ADMIN_EMAIL_KEY);
          setUser(null);
        }
        setLoading(false);
        return;
      }

      try {
        const data = await apiClient.auth.getMe(token);
        const restoredUser = data?.data?.user;
        if (!restoredUser) {
          throw new Error('Invalid session response.');
        }
        if (restoredUser.role === 'admin' && !isAuthorizedAdminEmail(restoredUser.email)) {
          throw new Error('Admin access restricted.');
        }
        setUser(restoredUser);
      } catch {
        // Token is invalid or expired — clean up
        localStorage.removeItem('movex_token');
        localStorage.removeItem(DEMO_ADMIN_EMAIL_KEY);
        disconnectSocket();
        setUser(null);
      } finally {
        setLoading(false);
      }
    }

    function handleSessionExpired() {
      localStorage.removeItem('movex_token');
      localStorage.removeItem(DEMO_ADMIN_EMAIL_KEY);
      disconnectSocket();
      setUser(null);
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('movex:session-expired', handleSessionExpired);
    }

    restoreSession();

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('movex:session-expired', handleSessionExpired);
      }
    };
  }, []);

  // ── Login ─────────────────────────────────────────────────────
  const login = useCallback(async (email, password) => {
    disconnectSocket();
    const normalizedEmail = normalizeAdminLoginEmail(email);

    try {
      const data = await apiClient.auth.login({ email: normalizedEmail, password });
      const { user: loggedInUser, token } = data.data;

      if (loggedInUser?.role === 'admin' && !isAuthorizedAdminEmail(loggedInUser.email)) {
        localStorage.removeItem('movex_token');
        localStorage.removeItem(DEMO_ADMIN_EMAIL_KEY);
        throw new Error('Admin access is restricted to the authorized administrator account.');
      }

      localStorage.removeItem(DEMO_ADMIN_EMAIL_KEY);
      localStorage.setItem('movex_token', token);
      setUser(loggedInUser);
      return loggedInUser;
    } catch (err) {
      // Never bypass an explicit authentication/authorization rejection from a live backend
      if (err instanceof ApiError && [400, 401, 403].includes(err.status)) {
        throw err;
      }

      // In offline/static-host demo mode (no JSON API backend), strictly gate Admin login
      if (isAuthorizedAdminEmail(normalizedEmail)) {
        if (verifyAuthorizedAdminCredentials(normalizedEmail, password)) {
          const demoAdmin = {
            id: 'usr_demo_admin',
            name: 'Alok Singh (Admin)',
            email: AUTHORIZED_ADMIN_EMAIL,
            role: 'admin',
          };
          localStorage.setItem('movex_token', DEMO_ADMIN_TOKEN);
          localStorage.setItem(DEMO_ADMIN_EMAIL_KEY, AUTHORIZED_ADMIN_EMAIL);
          setUser(demoAdmin);
          return demoAdmin;
        }
        throw new Error('Invalid email or password.');
      }

      // Any other email containing "admin" is explicitly blocked from gaining admin role
      if (normalizedEmail.includes('driver')) {
        localStorage.removeItem(DEMO_ADMIN_EMAIL_KEY);
        const demoDriver = { id: 'usr_demo_driver', name: 'Simulated Fleet Partner', email: normalizedEmail, role: 'driver' };
        localStorage.setItem('movex_token', 'demo_driver_token');
        setUser(demoDriver);
        return demoDriver;
      }

      localStorage.removeItem(DEMO_ADMIN_EMAIL_KEY);
      const demoPassenger = {
        id: 'usr_demo_passenger',
        name: 'Aarav Sharma (Demo Customer)',
        email: normalizedEmail || 'customer@movex.demo',
        role: 'passenger',
      };
      localStorage.setItem('movex_token', 'demo_passenger_token');
      setUser(demoPassenger);
      return demoPassenger;
    }
  }, []);

  // ── Register ──────────────────────────────────────────────────
  const register = useCallback(async (formData) => {
    disconnectSocket();
    const data = await apiClient.auth.register(formData);
    const { user: newUser, token } = data.data;
    localStorage.setItem('movex_token', token);
    setUser(newUser);
    return newUser;
  }, []);

  // ── Logout ────────────────────────────────────────────────────
  const logout = useCallback(() => {
    disconnectSocket();
    localStorage.removeItem('movex_token');
    localStorage.removeItem(DEMO_ADMIN_EMAIL_KEY);
    setUser(null);
  }, []);

  const value = {
    user,
    isAuthenticated: Boolean(user),
    loading,
    login,
    register,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

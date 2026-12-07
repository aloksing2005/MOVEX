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
  isAuthorizedAdminEmail,
  normalizeAdminLoginEmail,
} from '../utils/adminAuth.js';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // True during initial session check

  // ── Session restoration on page load ─────────────────────────
  useEffect(() => {
    async function restoreSession() {
      // Purge any legacy client-side admin demo keys immediately
      localStorage.removeItem('movex_demo_admin_email');
      const token = localStorage.getItem('movex_token');

      if (token && token.startsWith('demo_')) {
        if (token === 'demo_driver_token') {
          setUser({ id: 'usr_demo_driver', name: 'Simulated Fleet Driver', email: 'driver@movex.demo', role: 'driver' });
        } else if (token === 'demo_passenger_token') {
          setUser({ id: 'usr_demo_passenger', name: 'Aarav Sharma (Demo Customer)', email: 'customer@movex.demo', role: 'passenger' });
        } else {
          // Never restore any demo/client-side admin token
          localStorage.removeItem('movex_token');
          setUser(null);
        }
        setLoading(false);
        return;
      }

      try {
        // Sends HttpOnly movex_session cookie (or Bearer token if non-admin session uses one)
        const data = await apiClient.auth.getMe(token || undefined);
        const restoredUser = data?.data?.user;
        if (!restoredUser) {
          throw new Error('Invalid session response.');
        }
        if (restoredUser.role === 'admin' && !isAuthorizedAdminEmail(restoredUser.email)) {
          throw new Error('Admin access restricted.');
        }
        if (restoredUser.role === 'admin') {
          // Admin sessions rely strictly on backend HttpOnly cookies — never localStorage
          localStorage.removeItem('movex_token');
        }
        setUser(restoredUser);
      } catch {
        // Token or cookie is expired, revoked, or absent — clean up
        localStorage.removeItem('movex_token');
        disconnectSocket();
        setUser(null);
      } finally {
        setLoading(false);
      }
    }

    function handleSessionExpired() {
      localStorage.removeItem('movex_token');
      localStorage.removeItem('movex_demo_admin_email');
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
        localStorage.removeItem('movex_demo_admin_email');
        throw new Error('Admin access is restricted to the authorized administrator account.');
      }

      localStorage.removeItem('movex_demo_admin_email');
      if (loggedInUser?.role === 'admin') {
        // Admin sessions rely solely on HttpOnly cookies — never persist admin tokens or secrets in localStorage
        localStorage.removeItem('movex_token');
      } else if (token) {
        localStorage.setItem('movex_token', token);
      }
      setUser(loggedInUser);
      return loggedInUser;
    } catch (err) {
      // Never bypass backend authentication errors or allow offline client-side admin login
      if (
        (err instanceof ApiError && [400, 401, 403, 429, 503].includes(err.status)) ||
        isAuthorizedAdminEmail(normalizedEmail) ||
        normalizedEmail.includes('admin')
      ) {
        if (err instanceof ApiError) {
          throw err;
        }
        throw new Error(
          err?.message || 'Super Admin login requires a verified backend authentication server.',
        );
      }

      // Non-admin offline/static-host demo fallback (customers & drivers only; never admin)
      if (normalizedEmail.includes('driver')) {
        localStorage.removeItem('movex_demo_admin_email');
        const demoDriver = { id: 'usr_demo_driver', name: 'Simulated Fleet Partner', email: normalizedEmail, role: 'driver' };
        localStorage.setItem('movex_token', 'demo_driver_token');
        setUser(demoDriver);
        return demoDriver;
      }

      localStorage.removeItem('movex_demo_admin_email');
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

  // ── Dedicated Super Admin Login ──────────────────────────────
  const adminLogin = useCallback(async (email, password) => {
    disconnectSocket();
    const normalizedEmail = normalizeAdminLoginEmail(email);
    const data = await apiClient.auth.adminLogin({ email: normalizedEmail, password });
    const loggedInUser = data?.data?.user;

    if (!loggedInUser || loggedInUser.role !== 'admin' || !isAuthorizedAdminEmail(loggedInUser.email)) {
      localStorage.removeItem('movex_token');
      localStorage.removeItem('movex_demo_admin_email');
      throw new Error('Admin access is restricted to the authorized Super Admin account.');
    }

    localStorage.removeItem('movex_token');
    localStorage.removeItem('movex_demo_admin_email');
    setUser(loggedInUser);
    return loggedInUser;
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

  // ── Profile Update (name / phone only) ──────────────────────
  const updateProfile = useCallback(async (updates = {}) => {
    const token = localStorage.getItem('movex_token') || '';
    if (token.startsWith('demo_')) {
      let updatedSnapshot = null;
      setUser((prev) => {
        if (!prev) return prev;
        updatedSnapshot = {
          ...prev,
          ...(updates.name !== undefined ? { name: String(updates.name).trim() } : {}),
          ...(updates.phone !== undefined ? { phone: String(updates.phone).trim() } : {}),
        };
        return updatedSnapshot;
      });
      return updatedSnapshot;
    }

    const res = await apiClient.auth.updateProfile(updates);
    const updatedUser = res?.data?.user;
    if (updatedUser) {
      setUser(updatedUser);
    }
    return updatedUser;
  }, []);

  // ── Logout ────────────────────────────────────────────────────
  const logout = useCallback(async () => {
    try {
      await apiClient.auth.logout();
    } catch {
      // Proceed with local session teardown cleanly even if network fails
    } finally {
      disconnectSocket();
      localStorage.removeItem('movex_token');
      localStorage.removeItem('movex_demo_admin_email');
      setUser(null);
    }
  }, []);

  const value = {
    user,
    isAuthenticated: Boolean(user),
    loading,
    login,
    adminLogin,
    register,
    updateProfile,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

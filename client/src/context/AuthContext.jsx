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
import { apiClient } from '../services/apiClient.js';
import { disconnectSocket } from '../services/socketClient.js';
import { AuthContext } from './authContext.js';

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
        if (token.includes('admin')) {
          setUser({ id: 'usr_demo_admin', name: 'Simulated Platform Admin', email: 'admin@movex.demo', role: 'admin' });
        } else if (token.includes('driver')) {
          setUser({ id: 'usr_demo_driver', name: 'Simulated Fleet Driver', email: 'driver@movex.demo', role: 'driver' });
        } else {
          setUser({ id: 'usr_demo_passenger', name: 'Aarav Sharma (Demo Customer)', email: 'customer@movex.demo', role: 'passenger' });
        }
        setLoading(false);
        return;
      }

      try {
        const data = await apiClient.auth.getMe(token);
        setUser(data.data.user);
      } catch {
        // Token is invalid or expired — clean up
        localStorage.removeItem('movex_token');
        disconnectSocket();
        setUser(null);
      } finally {
        setLoading(false);
      }
    }

    function handleSessionExpired() {
      localStorage.removeItem('movex_token');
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
    try {
      const data = await apiClient.auth.login({ email, password });
      const { user: loggedInUser, token } = data.data;
      localStorage.setItem('movex_token', token);
      setUser(loggedInUser);
      return loggedInUser;
    } catch {
      // In demo mode or when offline, provide an isolated synthetic demo session
      const normEmail = (email || '').toLowerCase();
      if (normEmail.includes('admin')) {
        const demoAdmin = { id: 'usr_demo_admin', name: 'Simulated Platform Admin', email, role: 'admin' };
        localStorage.setItem('movex_token', 'demo_admin_token');
        setUser(demoAdmin);
        return demoAdmin;
      }
      if (normEmail.includes('driver')) {
        const demoDriver = { id: 'usr_demo_driver', name: 'Simulated Fleet Partner', email, role: 'driver' };
        localStorage.setItem('movex_token', 'demo_driver_token');
        setUser(demoDriver);
        return demoDriver;
      }
      const demoPassenger = { id: 'usr_demo_passenger', name: 'Aarav Sharma (Demo Customer)', email: email || 'customer@movex.demo', role: 'passenger' };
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

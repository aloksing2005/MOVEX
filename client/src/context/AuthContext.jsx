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

import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiClient } from '../services/apiClient.js';
import { disconnectSocket } from '../services/socketClient.js';

const AuthContext = createContext(null);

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

    restoreSession();
  }, []);

  // ── Login ─────────────────────────────────────────────────────
  const login = useCallback(async (email, password) => {
    disconnectSocket();
    const data = await apiClient.auth.login({ email, password });
    const { user: loggedInUser, token } = data.data;
    localStorage.setItem('movex_token', token);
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

/**
 * Hook to consume the AuthContext.
 * Must be used inside <AuthProvider>.
 */
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}

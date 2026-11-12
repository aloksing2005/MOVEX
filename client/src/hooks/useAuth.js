import { useContext } from 'react';
import { AuthContext } from '../context/authContext.js';

/**
 * Hook to consume the AuthContext.
 * Must be used inside <AuthProvider>.
 *
 * Separated from AuthContext.jsx to preserve Fast Refresh (react/only-export-components).
 */
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}

export default useAuth;

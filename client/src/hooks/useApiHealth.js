/**
 * MOVEX — useApiHealth Hook
 *
 * Fetches the backend health status and manages loading/success/error states.
 * Components consume this hook instead of calling the API directly.
 */

import { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../services/apiClient.js';

/**
 * @typedef {'idle'|'loading'|'success'|'error'} HealthStatus
 *
 * @returns {{
 *   status: HealthStatus,
 *   data: object|null,
 *   error: string|null,
 *   refetch: () => void,
 * }}
 */
export function useApiHealth() {
  const [status, setStatus] = useState('loading');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const fetchHealth = useCallback(async (isCancelled = () => false) => {
    setStatus((prev) => (prev === 'loading' ? prev : 'loading'));
    setError(null);

    try {
      const result = await apiClient.getHealth();
      if (!isCancelled()) {
        setData(result);
        setStatus('success');
      }
    } catch (err) {
      if (!isCancelled()) {
        setError(err.message || 'Could not connect to MOVEX API');
        setStatus('error');
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const execute = async () => {
      try {
        const result = await apiClient.getHealth();
        if (!cancelled) {
          setData(result);
          setStatus('success');
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Could not connect to MOVEX API');
          setStatus('error');
        }
      }
    };
    execute();

    return () => {
      cancelled = true;
    };
  }, []);

  return { status, data, error, refetch: () => fetchHealth() };
}

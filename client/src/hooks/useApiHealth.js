/**
 * MOVEX — useApiHealth Hook
 *
 * Fetches the backend health status and manages loading/success/error states.
 * Components consume this hook instead of calling the API directly.
 */

import { useState, useEffect } from 'react';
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

  async function fetchHealth() {
    setStatus('loading');
    setError(null);

    try {
      const result = await apiClient.getHealth();
      setData(result);
      setStatus('success');
    } catch (err) {
      setError(err.message || 'Could not connect to MOVEX API');
      setStatus('error');
    }
  }

  useEffect(() => {
    fetchHealth();
  }, []);

  return { status, data, error, refetch: fetchHealth };
}

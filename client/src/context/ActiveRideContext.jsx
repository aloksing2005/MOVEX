/**
 * MOVEX — ActiveRideContext
 *
 * Provides application-wide state management for the passenger's active ride.
 *
 * Responsibilities:
 * - Stores the single authoritative active ride across route transitions.
 * - On authenticated passenger session restore, fetches the current active ride from GET /api/rides.
 * - Manages the singleton Socket.IO room subscription (ride:join / ride:leave) and status listeners.
 * - Automatically handles terminal-state transitions (COMPLETED, CANCELLED) with a 5-second notification window.
 * - Reconciles status with the backend on visibilitychange and socket reconnection without duplicate polling.
 * - Ensures drivers and administrators are excluded.
 * - Strictly isolates sensitive data (OTP, phone numbers) from global scope.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../hooks/useAuth.js';
import { apiClient } from '../services/apiClient.js';
import {
  getSocket,
  joinRideRoom,
  leaveRideRoom,
  onRideStatus,
} from '../services/socketClient.js';
import {
  ActiveRideContext,
  ACTIVE_RIDE_STATUSES,
  TERMINAL_RIDE_STATUSES,
} from './activeRideContext.js';

export function ActiveRideProvider({ children }) {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const [activeRide, setActiveRideState] = useState(null);
  const [loading, setLoading] = useState(false);
  const [terminalNotification, setTerminalNotification] = useState(null);

  const activeRideRef = useRef(null);
  const terminalTimeoutRef = useRef(null);

  // Sync ref with state
  const setActiveRide = useCallback((rideOrUpdater) => {
    setActiveRideState((prev) => {
      const nextRide = typeof rideOrUpdater === 'function' ? rideOrUpdater(prev) : rideOrUpdater;
      activeRideRef.current = nextRide;
      return nextRide;
    });
  }, []);

  // Clear active ride helper
  const clearActiveRide = useCallback(() => {
    if (activeRideRef.current?.id) {
      leaveRideRoom(activeRideRef.current.id);
    }
    if (terminalTimeoutRef.current) {
      clearTimeout(terminalTimeoutRef.current);
      terminalTimeoutRef.current = null;
    }
    activeRideRef.current = null;
    setActiveRideState(null);
    setTerminalNotification(null);
  }, []);

  // ── 1. Session Restoration & Auth Lifecycle ───────────────────────
  useEffect(() => {
    if (authLoading) return;

    // Only passengers have active passenger rides
    if (!isAuthenticated || user?.role !== 'passenger') {
      if (activeRideRef.current) {
        clearActiveRide();
      }
      return;
    }

    let isCancelled = false;

    async function restoreActiveRide() {
      setLoading(true);
      try {
        const res = await apiClient.rides.getAll();
        if (isCancelled) return;

        const rides = res.data?.rides || [];
        // Find most recent active ride
        const currentActive = rides.find((r) => ACTIVE_RIDE_STATUSES.includes(r.status));

        if (currentActive) {
          setActiveRide(currentActive);
        } else if (activeRideRef.current) {
          // If no active ride, never restore completed/cancelled as active
          setActiveRide(null);
        }
      } catch (err) {
        if (!isCancelled) {
          console.warn('[ActiveRideContext] Failed to restore active ride:', err.message);
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    restoreActiveRide();

    return () => {
      isCancelled = true;
    };
  }, [authLoading, isAuthenticated, user?.role, clearActiveRide, setActiveRide]);

  // ── 2. Socket Room Management & Status Telemetry ──────────────────
  useEffect(() => {
    const currentId = activeRide?.id;
    if (!currentId || !isAuthenticated || user?.role !== 'passenger') {
      return;
    }

    let isCancelled = false;

    // Join the singleton room for this ride
    joinRideRoom(currentId);

    // Listen to real-time status transitions
    const unsubscribeStatus = onRideStatus((data) => {
      if (isCancelled || !data || String(data.rideId) !== String(currentId)) return;

      const newStatus = data.status;

      if (ACTIVE_RIDE_STATUSES.includes(newStatus)) {
        setActiveRide((prev) => {
          if (!prev || String(prev.id) !== String(currentId)) return prev;
          return {
            ...prev,
            status: newStatus,
            assignedDriver: data.assignedDriver || prev.assignedDriver,
            assignedVehicle: data.assignedVehicle || prev.assignedVehicle,
            driverArrivedAt: data.driverArrivedAt || prev.driverArrivedAt,
            tripStartedAt: data.tripStartedAt || prev.tripStartedAt,
            updatedAt: data.updatedAt || prev.updatedAt,
          };
        });
      } else if (TERMINAL_RIDE_STATUSES.includes(newStatus)) {
        // Show terminal state notification
        setTerminalNotification({
          status: newStatus,
          message:
            newStatus === 'COMPLETED'
              ? 'Trip completed. Thank you for riding with MOVEX.'
              : `Ride cancelled (${data.cancellationReason || 'No reason provided'}).`,
          timestamp: Date.now(),
        });

        // Update activeRide with terminal status for immediate UI feedback
        setActiveRide((prev) => (prev ? { ...prev, status: newStatus } : prev));

        // Auto-dismiss and clear after 5 seconds
        if (terminalTimeoutRef.current) clearTimeout(terminalTimeoutRef.current);
        terminalTimeoutRef.current = setTimeout(() => {
          if (!isCancelled && String(activeRideRef.current?.id) === String(currentId)) {
            clearActiveRide();
          }
        }, 5000);
      }
    });

    return () => {
      isCancelled = true;
      unsubscribeStatus();
      leaveRideRoom(currentId);
    };
  }, [activeRide?.id, isAuthenticated, user?.role, setActiveRide, clearActiveRide]);

  // ── 3. Background-Tab & Socket Reconnection Reconciliation ─────────
  useEffect(() => {
    const currentId = activeRide?.id;
    if (!currentId || !isAuthenticated || user?.role !== 'passenger') {
      return;
    }

    async function reconcileRideState() {
      if (!activeRideRef.current?.id) return;
      try {
        const res = await apiClient.rides.getById(activeRideRef.current.id);
        const latestRide = res.data?.ride;
        if (!latestRide) return;

        if (ACTIVE_RIDE_STATUSES.includes(latestRide.status)) {
          setActiveRide(latestRide);
        } else if (TERMINAL_RIDE_STATUSES.includes(latestRide.status)) {
          setTerminalNotification({
            status: latestRide.status,
            message:
              latestRide.status === 'COMPLETED'
                ? 'Trip completed.'
                : `Ride cancelled (${latestRide.cancellationReason || 'No reason provided'}).`,
            timestamp: Date.now(),
          });
          if (terminalTimeoutRef.current) clearTimeout(terminalTimeoutRef.current);
          terminalTimeoutRef.current = setTimeout(() => {
            clearActiveRide();
          }, 5000);
        }
      } catch (err) {
        console.warn('[ActiveRideContext] Reconcile error:', err.message);
      }
    }

    // Reconcile on tab focus / visibilitychange
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        reconcileRideState();
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Reconcile on Socket reconnect
    const socket = getSocket();
    if (socket) {
      socket.on('connect', reconcileRideState);
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (socket) {
        socket.off('connect', reconcileRideState);
      }
    };
  }, [activeRide?.id, isAuthenticated, user?.role, setActiveRide, clearActiveRide]);

  // ── 4. Manual Refresh ─────────────────────────────────────────────
  const refreshActiveRide = useCallback(async () => {
    if (!activeRideRef.current?.id) return;
    try {
      const res = await apiClient.rides.getById(activeRideRef.current.id);
      const ride = res.data?.ride;
      if (ride && ACTIVE_RIDE_STATUSES.includes(ride.status)) {
        setActiveRide(ride);
      } else {
        clearActiveRide();
      }
    } catch {
      clearActiveRide();
    }
  }, [setActiveRide, clearActiveRide]);

  const value = {
    activeRide,
    activeRideLoading: loading,
    terminalNotification,
    setActiveRide,
    clearActiveRide,
    refreshActiveRide,
  };

  return (
    <ActiveRideContext.Provider value={value}>
      {children}
    </ActiveRideContext.Provider>
  );
}

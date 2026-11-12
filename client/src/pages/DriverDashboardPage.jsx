/**
 * MOVEX — Driver Console & Dashboard (Phase 8.5)
 *
 * Dedicated control center for verified MOVEX Driver Partners:
 * - Operational availability toggle (Online/Available vs Offline/Unavailable)
 * - Real-time GPS coordinate telemetry management (with city presets & hardware geolocation)
 * - Driver profile & platform performance overview (Rating, Trips, Acceptance & Cancellation rates)
 * - Live feed of eligible MATCHING ride requests with thumb-friendly Accept / Reject actions
 * - Active trip execution console prioritizing current journey over background clutter
 * - Accessible in-app emergency cancellation modal (replaces window.prompt)
 * - Full backward compatibility preserving all DOM IDs and backend Socket.IO / REST contracts
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../hooks/useAuth.js';
import { apiClient } from '../services/apiClient.js';
import {
  getSocket,
  joinRideRoom,
  leaveRideRoom,
  onRideStatus,
  onDriverOffer,
  onDriverOfferRevoked,
  emitDriverLocationUpdate,
  emitDriverHeartbeat,
  reconnectSocket,
  onReconnectFailed,
} from '../services/socketClient.js';

import DriverHeader from '../components/driver/DriverHeader.jsx';
import DriverStatsBar from '../components/driver/DriverStatsBar.jsx';
import DriverGpsCard from '../components/driver/DriverGpsCard.jsx';
import DriverActiveTripConsole from '../components/driver/DriverActiveTripConsole.jsx';
import DriverOfferFeed from '../components/driver/DriverOfferFeed.jsx';
import DriverEmergencyCancelModal from '../components/driver/DriverEmergencyCancelModal.jsx';

const isDev = Boolean(
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV) ||
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_ENABLE_DEV_TOOLS === 'true')
);

function DriverDashboardPage() {
  const { user } = useAuth();

  // Driver operational state
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  // Location form state
  const [customLat, setCustomLat] = useState('');
  const [customLon, setCustomLon] = useState('');
  const [updatingLocation, setUpdatingLocation] = useState(false);

  // Available rides state
  const [availableRides, setAvailableRides] = useState([]);
  const [fetchingRides, setFetchingRides] = useState(false);
  const [actionInProgress, setActionInProgress] = useState(null); // rideId currently being accepted/rejected

  // Active accepted trip & Phase 6 Real-Time State
  const [activeTrip, setActiveTrip] = useState(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [socketExhausted, setSocketExhausted] = useState(false);
  const [lastStreamedTime, setLastStreamedTime] = useState(null);
  const [advancingStatus, setAdvancingStatus] = useState(false);

  // Real-Device GPS state (Phase 7F.14 & 8.5)
  const [gpsStatus, setGpsStatus] = useState('OFFLINE'); // 'OFFLINE' | 'ACQUIRING' | 'ACTIVE' | 'DENIED' | 'UNAVAILABLE' | 'TIMEOUT' | 'INSECURE_CONTEXT' | 'UNSUPPORTED'
  const [gpsAccuracy, setGpsAccuracy] = useState(null); // in meters
  const [lastGpsFixTime, setLastGpsFixTime] = useState(null);
  const [gpsErrorMsg, setGpsErrorMsg] = useState('');
  const [isWatchingGps, setIsWatchingGps] = useState(false);
  const watcherRef = useRef(null);
  const isUpdatingGpsRef = useRef(false);

  // Driver presence & heartbeat state (Phase 7F.14)
  const [presenceState, setPresenceState] = useState('OFFLINE'); // 'ONLINE' | 'RECONNECTING' | 'STALE' | 'OFFLINE'
  const [lastHeartbeatTime, setLastHeartbeatTime] = useState(null);

  // Phase 8.5 In-App Emergency Cancellation Modal state
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancellingTrip, setCancellingTrip] = useState(false);
  const [cancelTripError, setCancelTripError] = useState('');

  // Fetch driver profile (also restores active trip if any)
  const fetchProfile = useCallback(async () => {
    try {
      const res = await apiClient.driver.getProfile();
      setProfile(res.data.profile);
      if (res.data.activeRide) {
        setActiveTrip(res.data.activeRide);
      }
      if (res.data.profile?.currentLocation?.latitude != null) {
        setCustomLat(String(res.data.profile.currentLocation.latitude));
        setCustomLon(String(res.data.profile.currentLocation.longitude));
      }
    } catch (err) {
      setError(err.message || 'Failed to load driver profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch eligible matching rides
  const fetchAvailableRides = useCallback(async () => {
    if (!profile?.isAvailable) {
      setAvailableRides([]);
      return;
    }
    setFetchingRides(true);
    try {
      const res = await apiClient.driver.getAvailableRides();
      setAvailableRides(res.data.rides || []);
    } catch (err) {
      console.warn('Could not fetch available rides:', err.message);
    } finally {
      setFetchingRides(false);
    }
  }, [profile?.isAvailable]);

  // Initial load
  useEffect(() => {
    let isCancelled = false;

    async function loadInitialProfile() {
      try {
        const res = await apiClient.driver.getProfile();
        if (isCancelled) return;
        setProfile(res.data.profile);
        if (res.data.activeRide) {
          setActiveTrip(res.data.activeRide);
        }
        if (res.data.profile?.currentLocation?.latitude != null) {
          setCustomLat(String(res.data.profile.currentLocation.latitude));
          setCustomLon(String(res.data.profile.currentLocation.longitude));
        }
      } catch (err) {
        if (!isCancelled) {
          setError(err.message || 'Failed to load driver profile.');
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    loadInitialProfile();

    return () => {
      isCancelled = true;
    };
  }, []);

  // Periodic polling fallback for available matching rides when online
  useEffect(() => {
    if (!profile?.isAvailable) return;
    let isCancelled = false;

    async function pollAvailableRides() {
      try {
        const res = await apiClient.driver.getAvailableRides();
        if (!isCancelled) {
          setAvailableRides(res.data.rides || []);
        }
      } catch (err) {
        console.warn('Could not fetch available rides:', err.message);
      }
    }

    pollAvailableRides();

    const interval = setInterval(() => {
      pollAvailableRides();
    }, 4000);

    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, [profile?.isAvailable]);

  // Phase 7F.13: Real-Time Driver Offer Dispatch & Reconnect Reconciliation
  useEffect(() => {
    if (!profile?.isAvailable) return;

    const socket = getSocket();
    if (socket) {
      const onConnect = () => {
        setSocketConnected(true);
        setSocketExhausted(false);
        fetchAvailableRides();
      };
      const onDisconnect = () => setSocketConnected(false);

      socket.on('connect', onConnect);
      socket.on('disconnect', onDisconnect);

      const unsubExhausted = onReconnectFailed(() => {
        setSocketExhausted(true);
      });

      const unsubOffer = onDriverOffer((offer) => {
        const offerId = offer?.id || offer?.rideId;
        if (!offerId) return;

        setAvailableRides((prev) => {
          const exists = prev.some((r) => (r.id || r.rideId) === offerId);
          if (exists) {
            return prev.map((r) => ((r.id || r.rideId) === offerId ? { ...r, ...offer, id: offerId } : r));
          }
          return [{ ...offer, id: offerId }, ...prev];
        });
      });

      const unsubRevoked = onDriverOfferRevoked((revocation) => {
        const revokedRideId = revocation?.rideId;
        if (!revokedRideId) return;

        setAvailableRides((prev) => prev.filter((r) => (r.id || r.rideId) !== revokedRideId));
      });

      return () => {
        socket.off('connect', onConnect);
        socket.off('disconnect', onDisconnect);
        unsubExhausted();
        unsubOffer();
        unsubRevoked();
      };
    }
  }, [profile?.isAvailable, fetchAvailableRides]);

  // Phase 7F.14: Real-Device Geolocation Watcher Lifecycle
  const stopGpsWatcher = useCallback(() => {
    if (watcherRef.current != null) {
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watcherRef.current);
      }
      watcherRef.current = null;
    }
    setIsWatchingGps(false);
    setGpsStatus('OFFLINE');
    setGpsAccuracy(null);
  }, []);

  const activeTripId = activeTrip?.id;

  const startGpsWatcher = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('UNSUPPORTED');
      setGpsErrorMsg('Browser geolocation is not supported by your current browser.');
      return;
    }

    if (
      typeof window !== 'undefined' &&
      window.isSecureContext === false &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      setGpsStatus('INSECURE_CONTEXT');
      setGpsErrorMsg('Geolocation requires a secure context (HTTPS) or localhost. Please connect over HTTPS.');
      return;
    }

    // Stop existing watcher if already active
    if (watcherRef.current != null) {
      navigator.geolocation.clearWatch(watcherRef.current);
      watcherRef.current = null;
    }

    setIsWatchingGps(true);
    setGpsStatus('ACQUIRING');
    setGpsErrorMsg('');

    const wid = navigator.geolocation.watchPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        const acc = typeof pos.coords.accuracy === 'number' ? pos.coords.accuracy : null;

        setGpsAccuracy(acc);
        setLastGpsFixTime(new Date());
        setGpsStatus('ACTIVE');
        setGpsErrorMsg('');
        setCustomLat(String(lat));
        setCustomLon(String(lon));

        if (isUpdatingGpsRef.current) return;
        isUpdatingGpsRef.current = true;
        const now = Date.now();

        try {
          if (activeTripId) {
            emitDriverLocationUpdate({
              rideId: activeTripId,
              latitude: lat,
              longitude: lon,
              accuracy: acc,
              clientTimestamp: now,
            });
          }

          const res = await apiClient.driver.updateLocation({
            latitude: lat,
            longitude: lon,
            accuracy: acc,
            rideId: activeTripId,
            clientTimestamp: now,
          });

          if (res?.data?.profile) {
            setProfile(res.data.profile);
          }
          setLastStreamedTime(new Date());
        } catch (err) {
          console.warn('Real device location synchronization warning:', err.message);
        } finally {
          isUpdatingGpsRef.current = false;
        }
      },
      (err) => {
        let userMsg = '';
        switch (err.code) {
          case 1: // PERMISSION_DENIED
            setGpsStatus('DENIED');
            userMsg =
              'Location permission was denied. Please allow location permissions in your browser address bar to share your live coordinates.';
            break;
          case 2: // POSITION_UNAVAILABLE
            setGpsStatus('UNAVAILABLE');
            userMsg =
              'GPS location unavailable. Please check that location services or GPS are turned ON in your device settings.';
            break;
          case 3: // TIMEOUT
            setGpsStatus('TIMEOUT');
            userMsg = 'GPS acquisition request timed out. Retrying device location fix…';
            break;
          default:
            setGpsStatus('UNAVAILABLE');
            userMsg = err.message || 'Unknown GPS error occurred.';
            break;
        }
        setGpsErrorMsg(userMsg);
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 5000,
      },
    );

    watcherRef.current = wid;
  }, [activeTripId]);

  // Clean up watcher when component unmounts
  useEffect(() => {
    return () => {
      stopGpsWatcher();
    };
  }, [stopGpsWatcher]);

  // Phase 7F.14: Heartbeat ping loop (15s) with Socket.IO + REST fallback
  useEffect(() => {
    if (!profile?.isAvailable) {
      return;
    }

    const sendHeartbeat = () => {
      if (socketConnected) {
        emitDriverHeartbeat((ack) => {
          if (ack?.success) {
            setPresenceState('ONLINE');
            setLastHeartbeatTime(new Date());
          }
        });
      } else {
        apiClient.driver
          .heartbeat()
          .then((res) => {
            if (res?.success) {
              setPresenceState('ONLINE');
              setLastHeartbeatTime(new Date());
            }
          })
          .catch((err) => {
            console.warn('Heartbeat fallback error:', err.message);
            setPresenceState('RECONNECTING');
          });
      }
    };

    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 15000);

    return () => clearInterval(interval);
  }, [profile?.isAvailable, socketConnected]);

  // Toggle availability
  async function handleToggleAvailability() {
    if (!profile) return;
    const targetState = !profile.isAvailable;
    setActionMessage('');
    setError('');

    try {
      const res = await apiClient.driver.updateAvailability(targetState);
      setProfile(res.data.profile);
      setActionMessage(
        targetState
          ? 'You are now ONLINE and ready to receive ride requests.'
          : 'You are now OFFLINE. New ride requests are paused.',
      );
      if (!targetState) {
        setAvailableRides([]);
        stopGpsWatcher();
        setPresenceState('OFFLINE');
      } else {
        fetchAvailableRides();
        startGpsWatcher();
        setPresenceState(socketConnected ? 'ONLINE' : 'RECONNECTING');
      }
    } catch (err) {
      setError(err.message || 'Could not update availability.');
    }
  }

  // Update location manually
  async function handleUpdateLocation(e) {
    if (e) e.preventDefault();
    const lat = Number(customLat);
    const lon = Number(customLon);

    if (isNaN(lat) || lat < -90 || lat > 90) {
      setError('Please enter a valid latitude (-90 to 90).');
      return;
    }
    if (isNaN(lon) || lon < -180 || lon > 180) {
      setError('Please enter a valid longitude (-180 to 180).');
      return;
    }

    setUpdatingLocation(true);
    setError('');
    setActionMessage('');

    try {
      const res = await apiClient.driver.updateLocation({ latitude: lat, longitude: lon });
      setProfile(res.data.profile);
      setActionMessage(`Location updated to [${lat.toFixed(4)}, ${lon.toFixed(4)}].`);
      fetchAvailableRides();
    } catch (err) {
      setError(err.message || 'Could not update location.');
    } finally {
      setUpdatingLocation(false);
    }
  }

  // Preset location select (development / testing only)
  function applyPresetLocation(preset) {
    if (!isDev) {
      setError('City preset coordinates are only available in development environments.');
      return;
    }
    setCustomLat(String(preset.lat));
    setCustomLon(String(preset.lon));
    apiClient.driver
      .updateLocation({ latitude: preset.lat, longitude: preset.lon })
      .then((res) => {
        setProfile(res.data.profile);
        setActionMessage(`Location updated to ${preset.name} [${preset.lat}, ${preset.lon}].`);
        fetchAvailableRides();
      })
      .catch((err) => setError(err.message));
  }

  // Accept a ride
  async function handleAcceptRide(rideId) {
    setActionInProgress(rideId);
    setError('');
    setActionMessage('');

    try {
      const res = await apiClient.driver.acceptRide(rideId);
      setActionMessage('Ride accepted successfully! Trip is now ACTIVE.');
      setActiveTrip(res.data.ride);
      setAvailableRides((prev) => prev.filter((r) => (r.id || r.rideId) !== rideId));
      fetchProfile();
    } catch (err) {
      setError(err.message || 'Failed to accept ride request.');
      fetchAvailableRides();
    } finally {
      setActionInProgress(null);
    }
  }

  // Reject a ride
  async function handleRejectRide(rideId) {
    setActionInProgress(rideId);
    setError('');
    setActionMessage('');

    try {
      await apiClient.driver.rejectRide(rideId);
      setActionMessage('Ride request rejected and dismissed.');
      setAvailableRides((prev) => prev.filter((r) => (r.id || r.rideId) !== rideId));
    } catch (err) {
      setError(err.message || 'Failed to reject ride request.');
    } finally {
      setActionInProgress(null);
    }
  }

  // Phase 7F.12: Hardened Socket.IO Room & Status Synchronization for active trip
  useEffect(() => {
    if (!activeTrip?.id) return;
    const socket = getSocket();

    const onConnect = () => {
      setSocketConnected(true);
      joinRideRoom(activeTrip.id);
      fetchProfile();
    };
    const onDisconnect = () => setSocketConnected(false);
    socket?.on('connect', onConnect);
    socket?.on('disconnect', onDisconnect);

    joinRideRoom(activeTrip.id);

    const unsubStatus = onRideStatus((payload) => {
      if (payload.rideId === activeTrip.id) {
        if (payload.status === 'CANCELLED') {
          setActiveTrip(null);
          setActionMessage(
            `Trip was cancelled (${payload.cancellationReason || 'No reason specified'}). Driver availability has been restored.`
          );
          fetchProfile();
        } else {
          setActiveTrip((prev) => (prev ? { ...prev, status: payload.status } : null));
          if (payload.status === 'COMPLETED') {
            fetchProfile();
          }
        }
      }
    });

    return () => {
      socket?.off('connect', onConnect);
      socket?.off('disconnect', onDisconnect);
      unsubStatus();
      leaveRideRoom(activeTrip.id);
    };
  }, [activeTrip?.id, fetchProfile]);

  // Phase 8.5: In-App Driver Cancellation of Accepted/Arriving Trip
  function handleOpenCancelModal() {
    setCancelTripError('');
    setShowCancelModal(true);
  }

  async function handleConfirmDriverCancel(reason) {
    if (!activeTrip?.id) return;

    setCancellingTrip(true);
    setCancelTripError('');
    setActionMessage('');

    try {
      await apiClient.driver.cancelRide(activeTrip.id, reason);
      setActiveTrip(null);
      setShowCancelModal(false);
      setActionMessage('Trip successfully cancelled. Your driver availability has been restored.');
      fetchProfile();
    } catch (err) {
      setCancelTripError(err.message || 'Failed to cancel trip.');
    } finally {
      setCancellingTrip(false);
    }
  }

  // Phase 6: Advance Ride Status (Authoritative REST + Socket broadcast)
  async function handleAdvanceStatus(nextStatus) {
    if (!activeTrip?.id) return;
    setAdvancingStatus(true);
    setError('');
    setActionMessage('');

    try {
      const res = await apiClient.driver.updateRideStatus(activeTrip.id, nextStatus);
      setActiveTrip(res.data.ride);
      setActionMessage(`Trip status successfully advanced to ${nextStatus}.`);
      if (nextStatus === 'COMPLETED') {
        fetchProfile();
      }
    } catch (err) {
      setError(err.message || `Failed to advance status to ${nextStatus}.`);
    } finally {
      setAdvancingStatus(false);
    }
  }

  // Phase 6: Dismiss completed trip and return to standby
  function handleDismissCompletedTrip() {
    setActiveTrip(null);
    setActionMessage('Trip finalized. You can now toggle Online when ready for new ride requests.');
    fetchProfile();
  }

  // Phase 6 & Phase 7F.12: Stream Current Coordinates to Passenger
  async function handleStreamCurrentLocation() {
    if (!activeTrip?.id) return;
    const lat = Number(customLat);
    const lon = Number(customLon);

    if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setError('Please enter valid coordinates (-90 to 90, -180 to 180) before streaming.');
      return;
    }

    const now = Date.now();
    try {
      emitDriverLocationUpdate({ rideId: activeTrip.id, latitude: lat, longitude: lon, clientTimestamp: now });
      await apiClient.driver.updateLocation({ latitude: lat, longitude: lon, rideId: activeTrip.id, clientTimestamp: now });
      setLastStreamedTime(new Date());
      setActionMessage(`Live GPS streamed to passenger: [${lat.toFixed(4)}, ${lon.toFixed(4)}].`);
    } catch (err) {
      setError(err.message || 'Failed to stream location.');
    }
  }

  // Phase 6 & Phase 7F.12: Deterministic GPS Simulation with Monotonic Timestamp (development / testing only)
  async function handleSimulateStep(target, targetLabel) {
    if (!isDev || !activeTrip?.id || !target?.coordinates) return;
    const currentLat = Number(customLat) || profile?.currentLocation?.latitude || 12.9716;
    const currentLon = Number(customLon) || profile?.currentLocation?.longitude || 77.5946;
    const targetLon = target.coordinates[0];
    const targetLat = target.coordinates[1];

    const stepFactor = 0.25;
    const nextLat = Number((currentLat + (targetLat - currentLat) * stepFactor).toFixed(5));
    const nextLon = Number((currentLon + (targetLon - currentLon) * stepFactor).toFixed(5));

    setCustomLat(String(nextLat));
    setCustomLon(String(nextLon));

    const now = Date.now();
    try {
      emitDriverLocationUpdate({ rideId: activeTrip.id, latitude: nextLat, longitude: nextLon, clientTimestamp: now });
      const res = await apiClient.driver.updateLocation({
        latitude: nextLat,
        longitude: nextLon,
        rideId: activeTrip.id,
        clientTimestamp: now,
      });
      setProfile(res.data.profile);
      setLastStreamedTime(new Date());
      setActionMessage(`[Development GPS Simulation] Stepped 25% closer to ${targetLabel}: [${nextLat}, ${nextLon}].`);
    } catch (err) {
      setError(err.message || 'Simulation step failed.');
    }
  }

  function handleRetrySocket() {
    setSocketExhausted(false);
    reconnectSocket();
    fetchAvailableRides();
  }

  if (loading) {
    return (
      <div
        id="driver-dashboard-loading"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 'calc(100vh - 128px)',
          color: 'var(--color-text-muted)',
          fontSize: '1rem',
        }}
      >
        Loading Driver Console…
      </div>
    );
  }

  return (
    <div
      id="driver-dashboard-page"
      style={{
        maxWidth: '1200px',
        margin: '0 auto',
        padding: '2rem 1.25rem',
      }}
    >
      {/* Driver Header & Global Online/Offline Toggle */}
      <DriverHeader
        user={user}
        profile={profile}
        onToggleAvailability={handleToggleAvailability}
        actionMessage={actionMessage}
        onDismissActionMessage={() => setActionMessage('')}
        error={error}
        onDismissError={() => setError('')}
      />

      {/* Real-time Dispatch Reconnection Exhaustion Alert */}
      {socketExhausted && (
        <div
          id="driver-socket-reconnect-exhausted-banner"
          role="alert"
          style={{
            padding: '0.85rem 1.15rem',
            backgroundColor: 'rgba(239, 68, 68, 0.08)',
            border: '1.5px solid var(--color-danger)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--color-danger)',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginTop: '1.25rem',
            marginBottom: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span>⚠️</span>
            <span>
              Real-time dispatch connection was lost after repeated attempts. Background REST heartbeat fallback remains active.
            </span>
          </div>
          <button
            id="driver-retry-socket-btn"
            type="button"
            onClick={handleRetrySocket}
            className="btn-secondary"
            style={{
              fontSize: '0.8rem',
              padding: '0.35rem 0.75rem',
              minHeight: '36px',
              borderColor: 'var(--color-danger)',
              color: 'var(--color-danger)',
              fontWeight: '700',
            }}
          >
            🔄 Reconnect Dispatch
          </button>
        </div>
      )}

      {/* Driver Metric & Stats Bar */}
      <DriverStatsBar profile={profile} />

      {/* Dominant Active Trip Console (Elevated above background feeds when active) */}
      {activeTrip && (
        <DriverActiveTripConsole
          activeTrip={activeTrip}
          socketConnected={socketConnected}
          advancingStatus={advancingStatus}
          actionInProgress={actionInProgress}
          lastStreamedTime={lastStreamedTime}
          customLat={customLat}
          customLon={customLon}
          onAdvanceStatus={handleAdvanceStatus}
          onOpenCancelModal={handleOpenCancelModal}
          onDismissCompletedTrip={handleDismissCompletedTrip}
          onStreamCurrentLocation={handleStreamCurrentLocation}
          onSimulateStep={handleSimulateStep}
        />
      )}

      {/* Dual Operational Grid: Geolocation Health + Matching Offers */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '1.75rem',
          alignItems: 'start',
        }}
      >
        {/* Real-Device Geolocation & Presence Card */}
        <DriverGpsCard
          profile={profile}
          gpsStatus={gpsStatus}
          gpsAccuracy={gpsAccuracy}
          lastGpsFixTime={lastGpsFixTime}
          gpsErrorMsg={gpsErrorMsg}
          isWatchingGps={isWatchingGps}
          onStartGps={startGpsWatcher}
          onStopGps={stopGpsWatcher}
          presenceState={presenceState}
          socketConnected={socketConnected}
          lastHeartbeatTime={lastHeartbeatTime}
          customLat={customLat}
          customLon={customLon}
          onChangeLat={setCustomLat}
          onChangeLon={setCustomLon}
          onUpdateLocation={handleUpdateLocation}
          updatingLocation={updatingLocation}
          onApplyPresetLocation={applyPresetLocation}
        />

        {/* Live Matching Feed & Incoming Offers */}
        <DriverOfferFeed
          profile={profile}
          availableRides={availableRides}
          fetchingRides={fetchingRides}
          socketConnected={socketConnected}
          actionInProgress={actionInProgress}
          onRefreshFeed={fetchAvailableRides}
          onToggleAvailability={handleToggleAvailability}
          onAcceptRide={handleAcceptRide}
          onRejectRide={handleRejectRide}
        />
      </div>

      {/* Accessible In-App Emergency Cancellation Modal */}
      <DriverEmergencyCancelModal
        isOpen={showCancelModal}
        onClose={() => {
          if (!cancellingTrip) {
            setShowCancelModal(false);
            setCancelTripError('');
          }
        }}
        onConfirmCancel={handleConfirmDriverCancel}
        cancelling={cancellingTrip}
        cancelError={cancelTripError}
        tripId={activeTrip?.id}
      />
    </div>
  );
}

export default DriverDashboardPage;

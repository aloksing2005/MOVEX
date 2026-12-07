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
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { usePublicConfig } from '../context/PublicConfigContext.jsx';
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

const ALL_14_SERVICES_LIST = [
  { id: 'CAR_CAB', name: 'Car / Cab', icon: '🚗', sector: 'Passenger Mobility', cat: 'CAB' },
  { id: 'BIKE_TAXI', name: 'Bike Taxi', icon: '🏍️', sector: 'Passenger Mobility', cat: 'BIKE' },
  { id: 'SCOOTER_TAXI', name: 'Scooter Taxi', icon: '🛵', sector: 'Passenger Mobility', cat: 'SCOOTER' },
  { id: 'AUTO_RICKSHAW', name: 'Auto-Rickshaw', icon: '🛺', sector: 'Passenger Mobility', cat: 'AUTO' },
  { id: 'E_RICKSHAW', name: 'E-Rickshaw', icon: '⚡🛺', sector: 'Passenger Mobility', cat: 'E_RICKSHAW' },
  { id: 'INTERCITY_CAB', name: 'Intercity Cab', icon: '🛣️', sector: 'Passenger Mobility', cat: 'INTERCITY_CAB' },
  { id: 'CARPOOLING', name: 'Carpooling', icon: '🤝', sector: 'Passenger Mobility', cat: 'CARPOOL' },
  { id: 'BIKE_PARCEL', name: 'Bike Parcel', icon: '📦', sector: 'Hyperlocal Parcel', cat: 'PARCEL_BIKE' },
  { id: 'SCOOTER_PARCEL', name: 'Scooter Parcel', icon: '🛍️', sector: 'Hyperlocal Parcel', cat: 'PARCEL_SCOOTER' },
  { id: 'E_CART_GOODS', name: 'E-Cart Goods', icon: '🔋🛒', sector: 'Hyperlocal Parcel', cat: 'PARCEL_E_CART' },
  { id: 'MINI_TRUCK', name: 'Mini Truck', icon: '🚐', sector: 'Commercial Freight', cat: 'MINI_TRUCK' },
  { id: 'PICKUP_TRUCK', name: 'Pickup Truck', icon: '🛻', sector: 'Commercial Freight', cat: 'PICKUP_TRUCK' },
  { id: 'GOODS_TRUCK', name: 'Goods Truck', icon: '🚚', sector: 'Commercial Freight', cat: 'GOODS_TRUCK' },
  { id: 'INTERCITY_LOGISTICS', name: 'Intercity Logistics', icon: '🚛', sector: 'Commercial Freight', cat: 'INTERCITY_LOGISTICS' },
];

const DRIVER_TABS = [
  { id: 'dashboard', label: '🧭 Dashboard' },
  { id: 'applications', label: '📋 Applications' },
  { id: 'documents', label: '📄 Documents' },
  { id: 'jobs', label: '🚕 Jobs & Demo Earnings' },
  { id: 'profile', label: '👤 Profile' },
];

function DriverDashboardPage() {
  const { user, logout, updateProfile } = useAuth();
  const { demoMode, commercial } = usePublicConfig();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab = DRIVER_TABS.some((t) => t.id === rawTab) ? rawTab : 'dashboard';

  function selectDriverTab(tabId) {
    setSearchParams({ tab: tabId }, { replace: true });
  }

  // Driver operational state
  const [profile, setProfile] = useState(null);
  const [onboardingApps, setOnboardingApps] = useState([]);
  const [jobsData, setJobsData] = useState({
    activeJobs: [],
    completedJobs: [],
    cancelledJobs: [],
    earnings: {
      isDemoOnly: true,
      payoutsEnabled: false,
      commercialDispatchEnabled: false,
      currency: 'INR',
      badge: 'DEMO ONLY',
      notice: 'DEMO ONLY — Simulated trip estimates only. Real payouts and settlements are disabled.',
      completedTripsCount: 0,
      activeTripsCount: 0,
      totalSimulatedEarningsInr: 0,
    },
  });
  const [driverProfileDraft, setDriverProfileDraft] = useState({
    name: null,
    phone: null,
  });
  const [savingDriverProfile, setSavingDriverProfile] = useState(false);

  const driverProfileForm = {
    name: driverProfileDraft.name ?? user?.name ?? '',
    phone: driverProfileDraft.phone ?? user?.phone ?? '',
  };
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

        // Load onboarding applications & simulated jobs in parallel without blocking core profile
        const [onbRes, jobsRes] = await Promise.allSettled([
          apiClient.driver.getOnboarding(),
          apiClient.driver.getJobs(),
        ]);
        if (!isCancelled && onbRes.status === 'fulfilled') {
          const apps = onbRes.value?.data?.applications || (onbRes.value?.data?.application ? [onbRes.value.data.application] : []);
          setOnboardingApps(apps);
        }
        if (!isCancelled && jobsRes.status === 'fulfilled' && jobsRes.value?.data) {
          setJobsData(jobsRes.value.data);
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
    const currentLat = Number(customLat) || profile?.currentLocation?.latitude || 22.7196;
    const currentLon = Number(customLon) || profile?.currentLocation?.longitude || 75.8577;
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

      {/* Driver Role Navigation Tabs */}
      <nav
        aria-label="Driver Dashboard Sections"
        style={{
          display: 'flex',
          gap: '0.45rem',
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 'var(--radius-lg)',
          padding: '0.45rem',
          marginTop: '1.25rem',
          marginBottom: '1.25rem',
          overflowX: 'auto',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        {DRIVER_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`driver-tab-${tab.id}`}
              type="button"
              onClick={() => selectDriverTab(tab.id)}
              style={{
                padding: '0.62rem 1.05rem',
                borderRadius: 'var(--radius-md)',
                border: 'none',
                background: isActive ? '#0f172a' : 'transparent',
                color: isActive ? '#ffffff' : '#475569',
                fontWeight: '700',
                fontSize: '0.86rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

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
      {activeTab === 'dashboard' && <DriverStatsBar profile={profile} />}

      {/* ── Unapproved Driver Onboarding Barrier ── */}
      {(activeTab === 'dashboard' || activeTab === 'applications') && profile?.onboardingStatus !== 'APPROVED' && (
        <div
          id="driver-onboarding-pending-banner"
          role="alert"
          style={{
            padding: '1.25rem 1.5rem',
            backgroundColor: '#fffbeb',
            border: '1.5px solid #fde68a',
            borderRadius: 'var(--radius-lg)',
            marginTop: '1.5rem',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem' }}>
            <span style={{ fontSize: '1.75rem' }}>⏳</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: '800', color: '#92400e', fontSize: '1.05rem', marginBottom: '0.25rem' }}>
                Onboarding &amp; Regulatory Verification In Progress ({profile?.onboardingStatus || 'PENDING_REVIEW'})
              </div>
              <p style={{ fontSize: '0.875rem', color: '#78350f', margin: '0 0 0.85rem 0', lineHeight: '1.5' }}>
                Unapproved drivers cannot access live dispatch operations, toggle availability online, or receive customer trips. Your vehicle documents and statutory credentials are undergoing compliance review for Indore, MP.
              </p>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <Link
                  to="/driver/register?tab=status"
                  style={{
                    padding: '0.45rem 0.95rem',
                    fontSize: '0.82rem',
                    fontWeight: '700',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: '#d97706',
                    color: '#ffffff',
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <span>📋</span>
                  <span>Track Application &amp; Document Status →</span>
                </Link>
                <Link
                  to="/driver/register"
                  style={{
                    padding: '0.45rem 0.95rem',
                    fontSize: '0.82rem',
                    fontWeight: '700',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: '#ffffff',
                    border: '1px solid #d97706',
                    color: '#92400e',
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <span>📤</span>
                  <span>Upload Additional / Corrected Documents</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 14-Service Onboarding & Multi-Service Approval Card ── */}
      {(activeTab === 'applications' || activeTab === 'dashboard') && (
      <div
        id="driver-14-service-matrix-card"
        className="card-surface"
        style={{
          padding: '1.4rem 1.6rem',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid #e2e8f0',
          borderTop: '4px solid #0d9488',
          marginTop: '1.5rem',
          marginBottom: '1.75rem',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.15rem' }}>
          <div>
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.1rem', fontWeight: '800', color: 'var(--color-text-primary)', margin: 0 }}>
              Multi-Service Fleet Authorization Matrix (All 14 Services)
            </h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: '0.25rem 0 0 0' }}>
              Service-specific onboarding review and operational clearance status for your driver partner account.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Link
              to="/driver/register"
              className="btn-secondary"
              style={{ fontSize: '0.8rem', padding: '0.45rem 0.85rem', minHeight: '36px', fontWeight: '700' }}
            >
              + Register Another Service
            </Link>
            <Link
              to="/driver/register?tab=status"
              className="btn-ghost"
              style={{ fontSize: '0.8rem', padding: '0.45rem 0.85rem', minHeight: '36px', fontWeight: '600' }}
            >
              Audit Documents
            </Link>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 245px), 1fr))', gap: '0.8rem' }}>
          {ALL_14_SERVICES_LIST.map((srv) => {
            const isDriverRegisteredForThis =
              profile?.vehicleCategory === srv.cat ||
              (profile?.registeredServices && profile.registeredServices.includes(srv.id));

            const status = isDriverRegisteredForThis
              ? profile?.onboardingStatus === 'APPROVED'
                ? 'APPROVED'
                : profile?.onboardingStatus === 'CORRECTIONS_NEEDED'
                ? 'CORRECTIONS_NEEDED'
                : profile?.onboardingStatus === 'SUSPENDED'
                ? 'SUSPENDED'
                : 'UNDER_REVIEW'
              : 'NOT_REGISTERED';

            const badgeBg =
              status === 'APPROVED'
                ? '#ecfdf5'
                : status === 'UNDER_REVIEW'
                ? '#fffbeb'
                : status === 'NOT_REGISTERED'
                ? '#f1f5f9'
                : '#fef2f2';

            const badgeColor =
              status === 'APPROVED'
                ? '#047857'
                : status === 'UNDER_REVIEW'
                ? '#b45309'
                : status === 'NOT_REGISTERED'
                ? '#475569'
                : '#b91c1c';

            const badgeBorder =
              status === 'APPROVED'
                ? '#a7f3d0'
                : status === 'UNDER_REVIEW'
                ? '#fde68a'
                : status === 'NOT_REGISTERED'
                ? '#cbd5e1'
                : '#fecaca';

            return (
              <div
                key={srv.id}
                className="card-interactive"
                style={{
                  padding: '0.85rem 0.95rem',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: isDriverRegisteredForThis ? '#f0fdfa' : '#ffffff',
                  border: isDriverRegisteredForThis ? '1.5px solid #5eead4' : '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      backgroundColor: isDriverRegisteredForThis ? '#ccfbf1' : '#f8fafc',
                      border: `1px solid ${isDriverRegisteredForThis ? '#99f6e4' : '#e2e8f0'}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.15rem',
                      flexShrink: 0,
                    }}
                  >
                    {srv.icon}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: '700', fontSize: '0.85rem', color: 'var(--color-text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {srv.name}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                      {srv.sector}
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <span
                    style={{
                      fontSize: '0.66rem',
                      fontWeight: '800',
                      padding: '0.2rem 0.5rem',
                      borderRadius: 'var(--radius-full)',
                      backgroundColor: badgeBg,
                      color: badgeColor,
                      border: `1px solid ${badgeBorder}`,
                      display: 'inline-block',
                      textTransform: 'uppercase',
                    }}
                  >
                    {status.replace('_', ' ')}
                  </span>
                  {status === 'NOT_REGISTERED' && (
                    <div style={{ marginTop: '0.25rem' }}>
                      <Link
                        to={`/driver/register?service=${srv.id.toLowerCase()}`}
                        style={{ fontSize: '0.72rem', color: '#0f766e', fontWeight: '700', textDecoration: 'none' }}
                      >
                        + Add
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {/* ── TAB: Documents Verification Status ── */}
      {activeTab === 'documents' && (
        <section id="driver-documents-section" aria-label="Document Verification Status" style={{ marginBottom: '1.75rem' }}>
          <div className="glass-card" style={{ padding: '1.5rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderTop: '4px solid #2563eb', borderRadius: 'var(--radius-lg)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
              <div>
                <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', fontWeight: '800', margin: 0 }}>
                  Document Verification Status
                </h2>
                <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                  Statutory documents submitted for your driver partner applications. Commercial dispatch requires full admin verification.
                </p>
              </div>
              <Link to="/driver/register?tab=status" className="btn-secondary" style={{ textDecoration: 'none', fontSize: '0.82rem', fontWeight: '700' }}>
                Upload / Renew Documents →
              </Link>
            </div>

            {onboardingApps.length === 0 ? (
              <div style={{ padding: '1.35rem', backgroundColor: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 'var(--radius-md)' }}>
                <div style={{ fontWeight: '700', color: 'var(--color-text-primary)', marginBottom: '0.35rem' }}>
                  Onboarding Verification Status: {profile?.onboardingStatus || 'PENDING_REVIEW'}
                </div>
                <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', margin: '0 0 0.75rem 0' }}>
                  No granular uploaded document records returned yet for this session. Manage your Driving License, Vehicle RC, Insurance, Permit, and Police Verification via the Driver Registration portal.
                </p>
                <Link to="/driver/register" className="btn-primary" style={{ textDecoration: 'none', fontSize: '0.82rem' }}>
                  Open Document Upload Center →
                </Link>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {onboardingApps.map((app) => {
                  const docs = Object.entries(app.documents || {});
                  return (
                    <div key={app.id || app._id || app.applicationNumber} style={{ padding: '1.1rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 'var(--radius-md)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                        <strong>{app.serviceCategory || 'DRIVER'} Application ({app.applicationNumber || app.id})</strong>
                        <span style={{ fontSize: '0.74rem', fontWeight: '800', padding: '0.18rem 0.6rem', borderRadius: '999px', backgroundColor: app.status === 'APPROVED' ? '#ecfdf5' : '#fffbeb', color: app.status === 'APPROVED' ? '#047857' : '#b45309' }}>
                          {app.status}
                        </span>
                      </div>
                      {docs.length === 0 ? (
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>No documents uploaded yet for this service category.</div>
                      ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))', gap: '0.65rem' }}>
                          {docs.map(([docKey, docInfo]) => (
                            <div key={docKey} style={{ padding: '0.75rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 'var(--radius-sm)' }}>
                              <div style={{ fontSize: '0.8rem', fontWeight: '700' }}>{docKey}</div>
                              <div style={{ fontSize: '0.74rem', color: docInfo?.verificationStatus === 'VERIFIED' ? '#047857' : '#b45309', fontWeight: '700', marginTop: '0.2rem' }}>
                                Status: {docInfo?.verificationStatus || 'PENDING'}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── TAB: Jobs & DEMO ONLY Earnings ── */}
      {(activeTab === 'jobs' || activeTab === 'dashboard') && (
        <section id="driver-demo-earnings-section" aria-label="Demo Only Driver Earnings" style={{ marginBottom: '1.75rem' }}>
          <div className="glass-card" style={{ padding: '1.35rem 1.5rem', backgroundColor: '#fffbeb', border: '1.5px solid #fde68a', borderLeft: '5px solid #d97706', borderRadius: 'var(--radius-lg)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
              <div>
                <div style={{ display: 'inline-block', fontSize: '0.72rem', fontWeight: '800', padding: '0.18rem 0.6rem', borderRadius: '999px', backgroundColor: '#d97706', color: '#ffffff', marginBottom: '0.35rem' }}>
                  DEMO ONLY — NO REAL PAYOUTS
                </div>
                <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.1rem', fontWeight: '800', margin: 0, color: '#92400e' }}>
                  Simulated Earnings Summary (DEMO ONLY)
                </h2>
              </div>
              <div style={{ fontSize: '1.65rem', fontWeight: '900', color: '#92400e', fontFamily: 'var(--font-heading)' }}>
                ₹{(jobsData.earnings?.totalSimulatedEarningsInr ?? 0).toLocaleString('en-IN')}
              </div>
            </div>
            <p style={{ fontSize: '0.82rem', color: '#78350f', margin: 0, lineHeight: 1.5 }}>
              {jobsData.earnings?.notice || 'DEMO ONLY — Simulated trip estimates only. Real payouts, commercial dispatch, and money movement are strictly disabled.'} Completed simulated trips: <strong>{jobsData.earnings?.completedTripsCount ?? 0}</strong> • Active simulation jobs: <strong>{jobsData.earnings?.activeTripsCount ?? 0}</strong>.
            </p>
          </div>
        </section>
      )}

      {activeTab === 'jobs' && (
        <section id="driver-jobs-history-section" aria-label="Driver Simulation Jobs" style={{ marginBottom: '1.75rem' }}>
          <div className="glass-card" style={{ padding: '1.5rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderTop: '4px solid #0d9488', borderRadius: 'var(--radius-lg)' }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', fontWeight: '800', margin: '0 0 1rem 0' }}>
              Active &amp; Completed Simulation Jobs
            </h2>
            {[...(jobsData.activeJobs || []), ...(jobsData.completedJobs || [])].length === 0 ? (
              <div style={{ padding: '1.5rem', textAlign: 'center', backgroundColor: '#f8fafc', borderRadius: 'var(--radius-md)', border: '1px dashed #cbd5e1', color: 'var(--color-text-muted)' }}>
                No simulation jobs completed or active yet. Approved drivers in simulation mode can accept incoming requests on the Dashboard tab.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {[...(jobsData.activeJobs || []), ...(jobsData.completedJobs || [])].map((job) => (
                  <div key={job.id} style={{ padding: '1rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                    <div>
                      <div style={{ fontSize: '0.75rem', fontWeight: '800', color: '#0f766e', marginBottom: '0.2rem' }}>
                        {job.status} • {job.serviceId} • DEMO ONLY
                      </div>
                      <div style={{ fontSize: '0.9rem', fontWeight: '700', color: 'var(--color-text-primary)' }}>
                        {job.pickupAddress} → {job.destinationAddress}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: '800', fontSize: '1rem', color: '#92400e' }}>₹{job.fareInr ?? 0}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>Simulated Estimate</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── TAB: Driver Profile & Vehicle Info ── */}
      {activeTab === 'profile' && (
        <section id="driver-profile-section" aria-label="Driver Profile and Vehicle Information" style={{ marginBottom: '1.75rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '1.25rem' }}>
            <div className="glass-card" style={{ padding: '1.5rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderTop: '4px solid #0d9488', borderRadius: 'var(--radius-lg)' }}>
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', fontWeight: '800', margin: '0 0 1rem 0' }}>
                Driver Profile &amp; Vehicle Details
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.88rem', color: 'var(--color-text-secondary)', marginBottom: '1.2rem' }}>
                <div><strong>Name:</strong> {user?.name || '—'}</div>
                <div><strong>Email:</strong> {user?.email || '—'}</div>
                <div><strong>Vehicle Category:</strong> {profile?.vehicleCategory || 'Not Assigned'}</div>
                <div><strong>Vehicle Model:</strong> {profile?.vehicleModel || 'Pending Verification'}</div>
                <div><strong>Vehicle Number:</strong> {profile?.vehicleNumber || 'Pending Verification'}</div>
                <div><strong>Onboarding Standing:</strong> {profile?.onboardingStatus || 'PENDING_REVIEW'}</div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingDriverProfile(true);
                  setError('');
                  setActionMessage('');
                  try {
                    await updateProfile({ name: driverProfileForm.name.trim(), phone: driverProfileForm.phone.trim() });
                    setActionMessage('Driver profile contact details updated.');
                  } catch (err) {
                    setError(err.message || 'Could not update driver profile.');
                  } finally {
                    setSavingDriverProfile(false);
                  }
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', paddingTop: '1rem', borderTop: '1px solid #e2e8f0' }}
              >
                <label style={{ fontSize: '0.78rem', fontWeight: '700' }}>
                  Full Name
                  <input
                    type="text"
                    value={driverProfileForm.name}
                    onChange={(e) => setDriverProfileDraft((p) => ({ ...p, name: e.target.value }))}
                    required
                    minLength={2}
                    style={{ width: '100%', marginTop: '0.25rem', padding: '0.5rem 0.7rem', borderRadius: 'var(--radius-md)', border: '1px solid #cbd5e1' }}
                  />
                </label>
                <label style={{ fontSize: '0.78rem', fontWeight: '700' }}>
                  Mobile Number
                  <input
                    type="tel"
                    value={driverProfileForm.phone}
                    onChange={(e) => setDriverProfileDraft((p) => ({ ...p, phone: e.target.value }))}
                    style={{ width: '100%', marginTop: '0.25rem', padding: '0.5rem 0.7rem', borderRadius: 'var(--radius-md)', border: '1px solid #cbd5e1' }}
                  />
                </label>
                <button type="submit" disabled={savingDriverProfile} className="btn-primary" style={{ alignSelf: 'flex-start', fontSize: '0.84rem', fontWeight: '700' }}>
                  {savingDriverProfile ? 'Saving…' : 'Update Contact Details'}
                </button>
              </form>
            </div>

            <div className="glass-card" style={{ padding: '1.5rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderTop: '4px solid #dc2626', borderRadius: 'var(--radius-lg)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1rem' }}>
              <div>
                <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.1rem', fontWeight: '800', margin: '0 0 0.5rem 0' }}>
                  Simulation &amp; Commercial Safeguards
                </h2>
                <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', lineHeight: 1.6 }}>
                  {demoMode
                    ? 'Availability toggles operate solely inside MOVEX simulation mode (DEMO_MODE=true). Commercial dispatch, live passenger billing, and monetary driver settlements remain locked until regulatory clearance.'
                    : (commercial?.dispatchAuthorized
                      ? 'Your driver partner account is verified and commercial dispatch authorization is active under statutory aggregator compliance.'
                      : 'Your driver partner account is verified for onboarding. Commercial passenger dispatch, live billing, and monetary settlements remain locked until statutory aggregator licensing is verified.')}
                </p>
              </div>
              <button
                id="driver-logout-btn"
                type="button"
                onClick={() => {
                  logout();
                  navigate('/login', { replace: true });
                }}
                style={{
                  padding: '0.65rem 1.1rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #fecaca',
                  backgroundColor: '#fef2f2',
                  color: '#b91c1c',
                  fontWeight: '700',
                  cursor: 'pointer',
                  alignSelf: 'flex-start',
                }}
              >
                Sign Out of Driver Console
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Dominant Active Trip Console (Elevated above background feeds when active) */}
      {(activeTab === 'dashboard' || activeTab === 'jobs') && activeTrip && (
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
      {activeTab === 'dashboard' && (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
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
      )}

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

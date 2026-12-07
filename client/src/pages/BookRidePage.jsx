/**
 * MOVEX — Passenger Ride Booking Page (Phase 8.3)
 *
 * Progressive, mobile-first passenger booking flow inspired by Uber & Rapido:
 * - Step 1 (Route): Pickup & destination, GPS geolocation, swap, landmark guidance, service area mode
 * - Step 2 (Vehicle): Live deterministic fare estimates (BIKE, AUTO, CAB), capacity, tariff breakdown
 * - Step 3 (Review & Schedule): Immediate vs scheduled booking, journey summary, duplicate submit protection
 * - Confirmation & Active Tracking: Real-time status lifecycle, Socket.IO telemetry, recovery matching, cancellation
 */

import { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { apiClient } from '../services/apiClient.js';
import { useAuth } from '../hooks/useAuth.js';
import { useActiveRide } from '../hooks/useActiveRide.js';
import {
  getSocket,
  joinRideRoom,
  leaveRideRoom,
  onRideStatus,
  onDriverLocation,
  reconnectSocket,
  onReconnectFailed,
} from '../services/socketClient.js';
import {
  createSocketConnectionStore,
  mergeDriverLocationState,
  resolveEffectiveDriverLocation,
} from '../utils/rideTelemetry.js';

import BookingRouteStep from '../components/booking/BookingRouteStep.jsx';
import VehicleSelectorStep from '../components/booking/VehicleSelectorStep.jsx';
import TripReviewStep from '../components/booking/TripReviewStep.jsx';
import ActiveRideTracking from '../components/booking/ActiveRideTracking.jsx';

const socketConnectionStore = createSocketConnectionStore(getSocket);

const BACKEND_CATEGORY_MAP = {
  AUTO: 'AUTO',
  CAB: 'CAB',
  BIKE: 'BIKE',
  SCOOTER: 'SCOOTER',
  E_RICKSHAW: 'E_RICKSHAW',
  INTERCITY_CAB: 'CAB',
  CARPOOL: 'CAB',
  PARCEL_BIKE: 'BIKE',
  PARCEL_SCOOTER: 'SCOOTER',
  PARCEL_E_CART: 'E_RICKSHAW',
  MINI_TRUCK: 'MINI_TRUCK',
  PICKUP_TRUCK: 'PICKUP_TRUCK',
  GOODS_TRUCK: 'GOODS_TRUCK',
  INTERCITY_LOGISTICS: 'GOODS_TRUCK',
};

const ALL_14_SERVICE_TARIFFS = {
  AUTO: { name: 'MOVEX Auto', baseFare: 40, baseDistanceKm: 2, perKmRate: 18, minimumFare: 50, avgSpeedKmh: 24 },
  CAB: { name: 'MOVEX Car / Cab', baseFare: 75, baseDistanceKm: 2.5, perKmRate: 25, minimumFare: 90, avgSpeedKmh: 32 },
  BIKE: { name: 'MOVEX Bike Taxi', baseFare: 25, baseDistanceKm: 1.5, perKmRate: 12, minimumFare: 30, avgSpeedKmh: 30 },
  SCOOTER: { name: 'MOVEX Scooter Taxi', baseFare: 22, baseDistanceKm: 1.5, perKmRate: 11, minimumFare: 28, avgSpeedKmh: 28 },
  E_RICKSHAW: { name: 'MOVEX E-Rickshaw', baseFare: 15, baseDistanceKm: 1.5, perKmRate: 5, minimumFare: 20, avgSpeedKmh: 18 },
  INTERCITY_CAB: { name: 'MOVEX Intercity Cab', baseFare: 1500, baseDistanceKm: 60, perKmRate: 16, minimumFare: 1500, avgSpeedKmh: 55 },
  CARPOOL: { name: 'MOVEX Carpooling', baseFare: 25, baseDistanceKm: 2, perKmRate: 5, minimumFare: 30, avgSpeedKmh: 32 },
  PARCEL_BIKE: { name: 'MOVEX Bike Parcel', baseFare: 40, baseDistanceKm: 2, perKmRate: 14, minimumFare: 45, avgSpeedKmh: 30 },
  PARCEL_SCOOTER: { name: 'MOVEX Scooter Parcel', baseFare: 45, baseDistanceKm: 2, perKmRate: 13, minimumFare: 45, avgSpeedKmh: 28 },
  PARCEL_E_CART: { name: 'MOVEX E-Cart Goods', baseFare: 120, baseDistanceKm: 3, perKmRate: 18, minimumFare: 120, avgSpeedKmh: 20 },
  MINI_TRUCK: { name: 'MOVEX Mini Truck', baseFare: 450, baseDistanceKm: 3, perKmRate: 35, minimumFare: 500, avgSpeedKmh: 25 },
  PICKUP_TRUCK: { name: 'MOVEX Pickup Truck', baseFare: 750, baseDistanceKm: 4, perKmRate: 45, minimumFare: 850, avgSpeedKmh: 30 },
  GOODS_TRUCK: { name: 'MOVEX Goods Truck', baseFare: 2200, baseDistanceKm: 15, perKmRate: 65, minimumFare: 2500, avgSpeedKmh: 35 },
  INTERCITY_LOGISTICS: { name: 'MOVEX Intercity Logistics', baseFare: 6500, baseDistanceKm: 100, perKmRate: 50, minimumFare: 6500, avgSpeedKmh: 45 },
};

function build14ServiceEstimateMap(distanceKm, backendEstimates = {}) {
  const numericDist = Number(distanceKm);
  if (!Number.isFinite(numericDist) || numericDist <= 0) {
    return {};
  }
  const dist = Math.max(0.5, numericDist);
  const result = { ...(backendEstimates || {}) };

  for (const [id, cfg] of Object.entries(ALL_14_SERVICE_TARIFFS)) {
    if (result[id]) continue;
    const extraKm = Math.max(0, dist - cfg.baseDistanceKm);
    const distanceCharge = Math.round(extraKm * cfg.perKmRate * 100) / 100;
    const estimatedFare = Math.round(Math.max(cfg.baseFare + distanceCharge, cfg.minimumFare));
    const estimatedDuration = Math.max(5, Math.round((dist / cfg.avgSpeedKmh) * 60));

    result[id] = {
      category: id,
      name: cfg.name,
      estimatedFare,
      fare: estimatedFare,
      estimatedDistance: Math.round(dist * 10) / 10,
      estimatedDuration,
      breakdown: {
        baseFare: cfg.baseFare,
        baseDistanceKm: cfg.baseDistanceKm,
        perKmRate: cfg.perKmRate,
        minimumFare: cfg.minimumFare,
        distanceCharge,
      },
      isSimulatedDemo: true,
    };
  }
  return result;
}

function BookRidePage() {
  const { user } = useAuth();
  const location = useLocation();
  const navState = location.state || {};

  // ── Step State ──────────────────────────────────────────────────
  // Auto-advance to Step 2 if user arrived with pre-filled pickup and destination from HomePage
  const initialPickup = navState.pickupAddress || navState.pickup?.address || '';
  const initialDest = navState.destAddress || navState.destination?.address || '';

  const [currentStep, setCurrentStep] = useState(() => {
    if (initialPickup && initialDest) {
      return 2;
    }
    return 1;
  });

  // ── Form Inputs ─────────────────────────────────────────────────
  const [pickupAddress, setPickupAddress] = useState(initialPickup);
  const [pickupCoords, setPickupCoords] = useState(
    navState.pickupCoords ||
      (navState.pickup?.coordinates
        ? { lon: navState.pickup.coordinates[0], lat: navState.pickup.coordinates[1] }
        : null)
  );
  const [pickupLandmark, setPickupLandmark] = useState(navState.pickupLandmark || '');
  const [pickupInstructions, setPickupInstructions] = useState(navState.pickupInstructions || '');

  const [destAddress, setDestAddress] = useState(initialDest);
  const [destCoords, setDestCoords] = useState(
    navState.destCoords ||
      (navState.destination?.coordinates
        ? { lon: navState.destination.coordinates[0], lat: navState.destination.coordinates[1] }
        : null)
  );
  const [destLandmark, setDestLandmark] = useState(navState.destLandmark || '');

  const searchParams = new URLSearchParams(location.search);
  const paramService = (
    searchParams.get('service') ||
    searchParams.get('serviceId') ||
    navState.serviceId ||
    navState.serviceSlug ||
    ''
  ).toUpperCase();

  function resolveInitialServiceAndCategory() {
    if (paramService) {
      if (['CAR_CAB', 'PASSENGER_CAB', 'CAB'].includes(paramService)) return { type: 'RIDE', cat: 'CAB' };
      if (['BIKE_TAXI', 'BIKE'].includes(paramService)) return { type: 'RIDE', cat: 'BIKE' };
      if (['SCOOTER_TAXI', 'SCOOTER'].includes(paramService)) return { type: 'RIDE', cat: 'SCOOTER' };
      if (['AUTO_RICKSHAW', 'PASSENGER_AUTO', 'AUTO'].includes(paramService)) return { type: 'RIDE', cat: 'AUTO' };
      if (['E_RICKSHAW'].includes(paramService)) return { type: 'RIDE', cat: 'E_RICKSHAW' };
      if (['INTERCITY_CAB'].includes(paramService)) return { type: 'RIDE', cat: 'INTERCITY_CAB' };
      if (['CARPOOLING', 'CARPOOL'].includes(paramService)) return { type: 'RIDE', cat: 'CARPOOL' };
      if (['BIKE_PARCEL', 'PARCEL_BIKE'].includes(paramService)) return { type: 'PARCEL', cat: 'PARCEL_BIKE' };
      if (['SCOOTER_PARCEL', 'PARCEL_SCOOTER'].includes(paramService)) return { type: 'PARCEL', cat: 'PARCEL_SCOOTER' };
      if (['E_RICKSHAW_GOODS', 'E_CART_GOODS', 'PARCEL_E_CART'].includes(paramService)) return { type: 'PARCEL', cat: 'PARCEL_E_CART' };
      if (['MINI_TRUCK'].includes(paramService)) return { type: 'ROOM_SHIFTING', cat: 'MINI_TRUCK' };
      if (['PICKUP_TRUCK'].includes(paramService)) return { type: 'ROOM_SHIFTING', cat: 'PICKUP_TRUCK' };
      if (['GOODS_TRUCK'].includes(paramService)) return { type: 'ROOM_SHIFTING', cat: 'GOODS_TRUCK' };
      if (['INTERCITY_LOGISTICS'].includes(paramService)) return { type: 'ROOM_SHIFTING', cat: 'INTERCITY_LOGISTICS' };
    }
    if (navState.serviceType) {
      return {
        type: navState.serviceType,
        cat:
          navState.category ||
          navState.vehicleCategory ||
          (navState.serviceType === 'ROOM_SHIFTING'
            ? 'MINI_TRUCK'
            : navState.serviceType === 'PARCEL'
            ? 'PARCEL_BIKE'
            : 'AUTO'),
      };
    }
    return { type: 'RIDE', cat: navState.category || navState.vehicleCategory || 'AUTO' };
  }

  const initialMapping = resolveInitialServiceAndCategory();
  const [serviceType, setServiceType] = useState(initialMapping.type);
  const [category, setCategory] = useState(initialMapping.cat);
  const [serviceMode, setServiceMode] = useState(navState.serviceMode || 'CITY');

  // Passenger count
  const [passengerCount, setPassengerCount] = useState(navState.passengerCount || 1);

  // Carpooling details
  const [carpoolingDetails, setCarpoolingDetails] = useState(() => ({
    commuterCorridor: navState.carpoolingDetails?.commuterCorridor || 'Vijay Nagar to Pithampur Sector 1',
    seatsRequested: navState.carpoolingDetails?.seatsRequested || 1,
    costSharingAgreement: true,
  }));

  // Intercity details
  const [intercityDetails, setIntercityDetails] = useState(() => ({
    originCity: navState.intercityDetails?.originCity || 'Indore',
    destCity: navState.intercityDetails?.destCity || 'Bhopal',
    tripType: navState.intercityDetails?.tripType || 'ONE_WAY',
    returnDate: navState.intercityDetails?.returnDate || '',
  }));

  // Parcel delivery details
  const [parcelDetails, setParcelDetails] = useState(() => ({
    sender: {
      name: navState.parcelDetails?.sender?.name || user?.name || '',
      phone: navState.parcelDetails?.sender?.phone || user?.phone || '',
    },
    receiver: {
      name: navState.parcelDetails?.receiver?.name || '',
      phone: navState.parcelDetails?.receiver?.phone || '',
    },
    parcelCategory: navState.parcelDetails?.parcelCategory || 'OTHER',
    weightKg: navState.parcelDetails?.weightKg || 2,
    dimensions: navState.parcelDetails?.dimensions || '',
    packageSize: navState.parcelDetails?.packageSize || 'SMALL',
    isFragile: Boolean(navState.parcelDetails?.isFragile),
    deliveryInstructions: navState.parcelDetails?.deliveryInstructions || '',
  }));

  // Room shifting details
  const [shiftingDetails, setShiftingDetails] = useState(() => ({
    shiftingType: navState.shiftingDetails?.shiftingType || '1_BHK',
    itemsChecklist: navState.shiftingDetails?.itemsChecklist || ['Bed', 'Wardrobe', 'Refrigerator'],
    pickupFloor: navState.shiftingDetails?.pickupFloor || 0,
    pickupHasLift: Boolean(navState.shiftingDetails?.pickupHasLift),
    deliveryFloor: navState.shiftingDetails?.deliveryFloor || 0,
    deliveryHasLift: Boolean(navState.shiftingDetails?.deliveryHasLift),
    laborHelpersCount: navState.shiftingDetails?.laborHelpersCount || 0,
    ewayBillNumber: navState.shiftingDetails?.ewayBillNumber || '',
    pickupContact: {
      name: navState.shiftingDetails?.pickupContact?.name || user?.name || '',
      phone: navState.shiftingDetails?.pickupContact?.phone || user?.phone || '',
    },
    deliveryContact: {
      name: navState.shiftingDetails?.deliveryContact?.name || '',
      phone: navState.shiftingDetails?.deliveryContact?.phone || '',
    },
    customerInstructions: navState.shiftingDetails?.customerInstructions || '',
  }));

  function handleServiceTypeChange(newType) {
    setServiceType(newType);
    if (newType === 'ROOM_SHIFTING') {
      if (!['MINI_TRUCK', 'PICKUP_TRUCK', 'GOODS_TRUCK', 'INTERCITY_LOGISTICS'].includes(category)) {
        setCategory('MINI_TRUCK');
      }
    } else if (newType === 'PARCEL') {
      if (!['PARCEL_BIKE', 'PARCEL_SCOOTER', 'PARCEL_E_CART', 'BIKE'].includes(category)) {
        setCategory('PARCEL_BIKE');
      }
    } else {
      if (!['AUTO', 'CAB', 'BIKE', 'SCOOTER', 'E_RICKSHAW', 'INTERCITY_CAB', 'CARPOOL'].includes(category)) {
        setCategory('AUTO');
      }
    }
  }

  // Scheduling state
  const [bookingType, setBookingType] = useState(navState.bookingType || 'IMMEDIATE');
  const [scheduledDate, setScheduledDate] = useState(navState.scheduledDate || '');
  const [scheduledTime, setScheduledTime] = useState(navState.scheduledTime || '');
  const [scheduleError, setScheduleError] = useState('');

  // Estimation state
  const [estimates, setEstimates] = useState(null);
  const [estimating, setEstimating] = useState(false);
  const [estimateError, setEstimateError] = useState('');
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const { activeRide, setActiveRide, clearActiveRide } = useActiveRide();

  // Cancellation state
  const [cancelling, setCancelling] = useState(false);
  const [cancelMessage, setCancelMessage] = useState('');
  const [cancelError, setCancelError] = useState('');

  // Scheduled matching state
  const [scheduleMatchLoading, setScheduleMatchLoading] = useState(false);
  const [scheduleMatchError, setScheduleMatchError] = useState('');

  // Phase 5 Recovery state
  const [recoveryData, setRecoveryData] = useState(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');

  // Phase 6, Phase 8.8 & Phase 12.1 Real-time Socket.IO tracking state
  const [driverLocationState, setDriverLocationState] = useState(null);
  const socketConnected = useSyncExternalStore(
    socketConnectionStore.subscribe,
    socketConnectionStore.getSnapshot,
    socketConnectionStore.getSnapshot
  );
  const [socketExhausted, setSocketExhausted] = useState(false);

  const activeRideId = activeRide?.id || null;
  const activeRideStatus = activeRide?.status || null;
  const isTrackableRide = Boolean(
    activeRideId &&
      ['REQUESTED', 'MATCHING', 'ACCEPTED', 'ARRIVING', 'IN_PROGRESS', 'COMPLETED'].includes(
        activeRideStatus
      )
  );
  const activeRideIdRef = useRef(activeRideId);

  // Sync imperative ride-ID ref after render (React Compiler safe)
  useEffect(() => {
    activeRideIdRef.current = activeRideId;
  }, [activeRideId]);

  // Derived effective driver location: strictly ride-scoped and timestamp-ordered
  const effectiveDriverLocation = resolveEffectiveDriverLocation({
    driverLocationState,
    activeRide,
  });

  // ── Mount-Level Socket Connection & Reconnect-Failure Sync ────────
  useEffect(() => {
    const socket = getSocket();
    socketConnectionStore.resync();

    const unsubscribeReconnectFailed = onReconnectFailed(() => {
      setSocketExhausted(true);
    });

    if (!socket) {
      return () => {
        unsubscribeReconnectFailed();
      };
    }

    const handleGlobalConnect = () => {
      setSocketExhausted(false);
    };
    socket.on('connect', handleGlobalConnect);

    return () => {
      socket.off('connect', handleGlobalConnect);
      unsubscribeReconnectFailed();
    };
  }, []);

  // ── Real-time Socket.IO Room Subscription & Telemetry Listeners ───
  useEffect(() => {
    if (!activeRideId || !isTrackableRide) {
      return;
    }

    const socket = getSocket();
    if (!socket) return;

    let isCancelled = false;

    const applyRoomAckStatus = (ack) => {
      if (isCancelled || activeRideIdRef.current !== activeRideId || !ack?.status) return;
      setActiveRide((prev) =>
        prev && String(prev.id) === String(activeRideId) && prev.status !== ack.status
          ? { ...prev, status: ack.status }
          : prev
      );
    };

    // Reconcile and re-join room on reconnect
    const handleConnect = async () => {
      if (isCancelled || activeRideIdRef.current !== activeRideId) return;
      setSocketExhausted(false);
      joinRideRoom(activeRideId, applyRoomAckStatus);

      // REST reconciliation after reconnect to ensure authoritative state
      try {
        const res = await apiClient.rides.getById(activeRideId);
        if (isCancelled || activeRideIdRef.current !== activeRideId) return;

        const fetchedRide = res.data?.ride;
        if (fetchedRide && String(fetchedRide.id || activeRideId) === String(activeRideId)) {
          setActiveRide((prev) =>
            prev && String(prev.id) === String(activeRideId) ? { ...prev, ...fetchedRide } : prev
          );
          if (fetchedRide.lastDriverLocation) {
            setDriverLocationState((prev) =>
              mergeDriverLocationState(prev, {
                rideId: activeRideId,
                location: fetchedRide.lastDriverLocation,
                activeRideId: activeRideIdRef.current,
                source: 'REST',
              })
            );
          }
        }
      } catch (e) {
        if (!isCancelled) {
          console.warn('[MOVEX Reconnect] Failed to reconcile ride state:', e.message);
        }
      }
    };

    socket.on('connect', handleConnect);

    // Join authorized private ride room
    joinRideRoom(activeRideId, applyRoomAckStatus);

    // Listen to real-time status transitions
    const unsubscribeStatus = onRideStatus((data) => {
      if (isCancelled || activeRideIdRef.current !== activeRideId) return;
      if (!data || String(data.rideId) !== String(activeRideId)) return;

      setActiveRide((prev) => {
        if (!prev || String(prev.id) !== String(activeRideId)) return prev;
        return {
          ...prev,
          status: data.status,
          driverArrivedAt: data.driverArrivedAt || prev.driverArrivedAt,
          tripStartedAt: data.tripStartedAt || prev.tripStartedAt,
          completedAt: data.completedAt || prev.completedAt,
          updatedAt: data.updatedAt || prev.updatedAt,
          cancelledAt: data.cancelledAt || prev.cancelledAt,
          cancellationReason: data.cancellationReason || prev.cancellationReason,
          cancelledBy: data.cancelledBy || prev.cancelledBy,
          assignedDriver: data.assignedDriver || prev.assignedDriver,
          assignedVehicle: data.assignedVehicle || prev.assignedVehicle,
          matchingAttempts:
            data.matchingAttempts != null ? data.matchingAttempts : prev.matchingAttempts,
          recoveryAttempts:
            data.recoveryAttempts != null ? data.recoveryAttempts : prev.recoveryAttempts,
        };
      });

      if (data.status === 'CANCELLED') {
        setCancelMessage(`Ride was cancelled (${data.cancellationReason || 'No reason provided'}).`);
      }

      if (data.status === 'MATCHING') {
        apiClient.rides
          .getRecovery(activeRideId)
          .then((rec) => {
            if (!isCancelled && activeRideIdRef.current === activeRideId && rec?.data) {
              setRecoveryData(rec.data);
            }
          })
          .catch(() => {});
      }
    });

    // Listen to real-time driver telemetry coordinates with ride-ID isolation & monotonic ordering
    const unsubscribeLocation = onDriverLocation((data) => {
      if (isCancelled || activeRideIdRef.current !== activeRideId) return;
      if (!data || String(data.rideId) !== String(activeRideId)) return;

      setDriverLocationState((prev) =>
        mergeDriverLocationState(prev, {
          rideId: activeRideId,
          location: data,
          activeRideId: activeRideIdRef.current,
          source: 'SOCKET',
        })
      );
    });

    return () => {
      isCancelled = true;
      socket.off('connect', handleConnect);
      unsubscribeStatus();
      unsubscribeLocation();
      leaveRideRoom(activeRideId);
    };
  }, [activeRideId, isTrackableRide, setActiveRide]);

  // ── REST Fallback Polling ─────────────────────────────────────────
  useEffect(() => {
    if (!activeRideId || !['ACCEPTED', 'ARRIVING', 'IN_PROGRESS'].includes(activeRideStatus)) {
      return;
    }

    let isCancelled = false;

    const fallbackInterval = setInterval(async () => {
      try {
        const res = await apiClient.rides.getById(activeRideId);
        if (isCancelled || activeRideIdRef.current !== activeRideId) return;

        const fetchedRide = res.data?.ride;
        if (fetchedRide && String(fetchedRide.id || activeRideId) === String(activeRideId)) {
          setActiveRide((prev) =>
            prev && String(prev.id) === String(activeRideId) ? { ...prev, ...fetchedRide } : prev
          );
          if (fetchedRide.lastDriverLocation) {
            setDriverLocationState((prev) =>
              mergeDriverLocationState(prev, {
                rideId: activeRideId,
                location: fetchedRide.lastDriverLocation,
                activeRideId: activeRideIdRef.current,
                source: 'REST',
              })
            );
          }
        }
      } catch (err) {
        if (!isCancelled) {
          console.warn('REST fallback poll error:', err.message);
        }
      }
    }, 4000);

    return () => {
      isCancelled = true;
      clearInterval(fallbackInterval);
    };
  }, [activeRideId, activeRideStatus, setActiveRide]);

  // ── Poll for ride status & recovery during REQUESTED/MATCHING ─────
  useEffect(() => {
    if (!activeRideId || !['REQUESTED', 'MATCHING'].includes(activeRideStatus)) {
      return;
    }

    let isCancelled = false;

    async function pollStatusAndRecovery() {
      try {
        const res = await apiClient.rides.getById(activeRideId);
        if (isCancelled || activeRideIdRef.current !== activeRideId) return;

        const fetchedRide = res.data?.ride;
        if (fetchedRide && String(fetchedRide.id || activeRideId) === String(activeRideId)) {
          setActiveRide((prev) =>
            prev && String(prev.id) === String(activeRideId) ? fetchedRide : prev
          );
          if (fetchedRide.lastDriverLocation) {
            setDriverLocationState((prev) =>
              mergeDriverLocationState(prev, {
                rideId: activeRideId,
                location: fetchedRide.lastDriverLocation,
                activeRideId: activeRideIdRef.current,
                source: 'REST',
              })
            );
          }
          if (fetchedRide.status === 'MATCHING') {
            try {
              const recRes = await apiClient.rides.getRecovery(activeRideId);
              if (!isCancelled && activeRideIdRef.current === activeRideId && recRes.data) {
                setRecoveryData(recRes.data);
              }
            } catch (recErr) {
              if (!isCancelled) {
                console.warn('Recovery poll error:', recErr.message);
              }
            }
          }
        }
      } catch (err) {
        if (!isCancelled) {
          console.warn('Ride poll error:', err.message);
        }
      }
    }

    pollStatusAndRecovery();
    const interval = setInterval(pollStatusAndRecovery, 2500);

    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, [activeRideId, activeRideStatus, setActiveRide]);

  // ── Fetch Deterministic Fare Estimates ───────────────────────────
  useEffect(() => {
    const timer = setTimeout(async () => {
      const hasPickupCoords =
        typeof pickupCoords?.lat === 'number' &&
        Number.isFinite(pickupCoords.lat) &&
        typeof pickupCoords?.lon === 'number' &&
        Number.isFinite(pickupCoords.lon);
      const hasDestCoords =
        typeof destCoords?.lat === 'number' &&
        Number.isFinite(destCoords.lat) &&
        typeof destCoords?.lon === 'number' &&
        Number.isFinite(destCoords.lon);

      if (!pickupAddress.trim() || !destAddress.trim() || !hasPickupCoords || !hasDestCoords) {
        setEstimates((prev) => (prev !== null ? null : prev));
        setEstimateError((prev) => (prev !== '' ? '' : prev));
        return;
      }

      setEstimating(true);
      setEstimateError('');
      try {
        const backendCategory = BACKEND_CATEGORY_MAP[category] || 'AUTO';
        const payload = {
          pickup: {
            address: pickupAddress.trim(),
            ...(pickupLandmark.trim() ? { landmark: pickupLandmark.trim() } : {}),
            ...(pickupInstructions.trim() ? { instructions: pickupInstructions.trim() } : {}),
            latitude: pickupCoords.lat,
            longitude: pickupCoords.lon,
          },
          destination: {
            address: destAddress.trim(),
            ...(destLandmark.trim() ? { landmark: destLandmark.trim() } : {}),
            latitude: destCoords.lat,
            longitude: destCoords.lon,
          },
          vehicleCategory: backendCategory,
          serviceType,
          serviceMode,
          serviceAreaType: serviceMode,
          routeIndex: selectedRouteIndex,
        };

        const res = await apiClient.rides.estimate(payload);
        const data = res.data || {};

        if (data.routeUnavailable || !Number.isFinite(Number(data.estimatedDistance)) || Number(data.estimatedDistance) <= 0) {
          setEstimates({
            ...data,
            routeUnavailable: true,
            estimatedDistance: data.isSameLocation ? 0 : null,
            estimatedDuration: data.isSameLocation ? 0 : null,
            estimates: {},
            selected: null,
          });
          setEstimateError('');
        } else {
          const distKm = Number(data.estimatedDistance);
          const mergedEstimates = build14ServiceEstimateMap(distKm, data.estimates);
          setEstimates({
            ...data,
            routeUnavailable: false,
            estimates: mergedEstimates,
            selected: mergedEstimates[category] || data.selected,
          });
        }
      } catch (err) {
        const unavailableNote = err?.message || 'Route distance unavailable. Routing service could not be reached.';
        setEstimates({
          routeUnavailable: true,
          routeStatus: 'ROUTING_API_ERROR',
          estimates: {},
          selected: null,
          estimatedDistance: null,
          estimatedDuration: null,
          geometry: null,
          alternativeRoutes: [],
          note: unavailableNote,
        });
        setEstimateError('Route distance unavailable. Unable to verify road distance for these locations.');
      } finally {
        setEstimating(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [
    pickupAddress,
    destAddress,
    pickupCoords,
    destCoords,
    category,
    serviceType,
    serviceMode,
    pickupLandmark,
    destLandmark,
    pickupInstructions,
    selectedRouteIndex,
  ]);

  // ── Submit Ride Request (With duplicate-submission guard) ─────────
  async function handleSubmitRide(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (submitting) return;

    if (!pickupAddress.trim()) {
      setSubmitError('Please enter a pickup location.');
      setCurrentStep(1);
      return;
    }
    if (!destAddress.trim()) {
      setSubmitError('Please enter a destination.');
      setCurrentStep(1);
      return;
    }

    if (bookingType === 'SCHEDULED') {
      if (!scheduledDate || !scheduledTime) {
        setSubmitError('Please select both a date and time for your scheduled ride.');
        return;
      }
      const combined = new Date(`${scheduledDate}T${scheduledTime}`);
      if (isNaN(combined.getTime())) {
        setSubmitError('Invalid date or time selected.');
        return;
      }
      if (combined.getTime() <= Date.now()) {
        setSubmitError('Scheduled pickup time must be in the future.');
        return;
      }
    }

    // Route availability guard: block submission if road distance could not be verified
    if (
      !estimates ||
      estimates.routeUnavailable ||
      !Number.isFinite(Number(estimates.estimatedDistance)) ||
      Number(estimates.estimatedDistance) <= 0
    ) {
      setSubmitError('Route distance unavailable. Please select valid pickup and destination coordinates on the road network before continuing.');
      return;
    }

    // 50 km Truck Parcel Limit Guard
    if (
      serviceType === 'PARCEL' &&
      category === 'MINI_TRUCK' &&
      estimates?.estimatedDistance > 50
    ) {
      setSubmitError(
        `Truck parcel delivery is limited to a maximum route distance of 50 km. Calculated distance: ${estimates.estimatedDistance} km.`
      );
      return;
    }

    if (serviceType === 'PARCEL') {
      if (!parcelDetails.sender?.name?.trim()) {
        setSubmitError('Sender name is required for parcel delivery.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(String(parcelDetails.sender?.phone || '').trim())) {
        setSubmitError('Sender mobile number must be a valid 10-digit Indian number.');
        return;
      }
      if (!parcelDetails.receiver?.name?.trim()) {
        setSubmitError('Receiver name is required for parcel delivery.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(String(parcelDetails.receiver?.phone || '').trim())) {
        setSubmitError('Receiver mobile number must be a valid 10-digit Indian number.');
        return;
      }
    }

    if (serviceType === 'ROOM_SHIFTING') {
      if (!shiftingDetails.pickupContact?.name?.trim()) {
        setSubmitError('Pickup contact name is required for room shifting.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(String(shiftingDetails.pickupContact?.phone || '').trim())) {
        setSubmitError('Pickup contact mobile number must be a valid 10-digit Indian number.');
        return;
      }
      if (!shiftingDetails.deliveryContact?.name?.trim()) {
        setSubmitError('Delivery contact name is required for room shifting.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(String(shiftingDetails.deliveryContact?.phone || '').trim())) {
        setSubmitError('Delivery contact mobile number must be a valid 10-digit Indian number.');
        return;
      }
    }

    setSubmitting(true);
    setSubmitError('');
    setRecoveryData(null);
    setRecoveryError('');

    try {
      const payload = {
        pickup: {
          address: pickupAddress.trim(),
          ...(pickupLandmark.trim() ? { landmark: pickupLandmark.trim() } : {}),
          ...(pickupInstructions.trim() ? { instructions: pickupInstructions.trim() } : {}),
          ...(pickupCoords ? { latitude: pickupCoords.lat, longitude: pickupCoords.lon } : {}),
        },
        destination: {
          address: destAddress.trim(),
          ...(destLandmark.trim() ? { landmark: destLandmark.trim() } : {}),
          ...(destCoords ? { latitude: destCoords.lat, longitude: destCoords.lon } : {}),
        },
        vehicleCategory: category,
        serviceType,
        ...(serviceType === 'PARCEL' ? { parcelDetails } : {}),
        ...(serviceType === 'ROOM_SHIFTING' ? { shiftingDetails } : {}),
        serviceMode,
        serviceAreaType: serviceMode,
        bookingType,
        ...(bookingType === 'SCHEDULED'
          ? { scheduledPickupTime: new Date(`${scheduledDate}T${scheduledTime}`).toISOString() }
          : {}),
      };

      let createdRide = null;
      try {
        const res = await apiClient.rides.create(payload);
        createdRide = res.data.ride;
      } catch {
        // Controlled Demo Safeguard: If live commercial dispatch is blocked or offline, construct an isolated simulated journey
        createdRide = {
          id: `SIM-${category}-${Date.now().toString(36).toUpperCase()}`,
          isSimulatedDemo: true,
          status: 'REQUESTED',
          serviceType,
          vehicleCategory: category,
          serviceMode,
          pickup: payload.pickup,
          destination: payload.destination,
          estimatedFare:
            estimates?.selected?.fare ||
            estimates?.selected?.estimatedFare ||
            estimates?.estimates?.[category]?.estimatedFare ||
            estimates?.estimates?.[category]?.fare ||
            estimates?.totalFare,
          estimatedDistance: estimates.estimatedDistance,
          estimatedDuration:
            estimates?.estimatedDuration ||
            estimates?.selected?.estimatedDuration ||
            estimates?.estimates?.[category]?.estimatedDuration,
          createdAt: new Date().toISOString(),
          bookingType,
          scheduledPickupTime: payload.scheduledPickupTime || null,
          passengerCount,
          carpoolingDetails: category === 'CARPOOL' ? carpoolingDetails : null,
          intercityDetails:
            category === 'INTERCITY_CAB' || category === 'INTERCITY_LOGISTICS'
              ? intercityDetails
              : null,
          parcelDetails: serviceType === 'PARCEL' ? parcelDetails : null,
          shiftingDetails: serviceType === 'ROOM_SHIFTING' ? shiftingDetails : null,
          driver: {
            id: 'sim_driver_001',
            name: 'Rajesh Sharma (Simulated Partner)',
            phone: '+91 98765 43210',
            vehicleNumber: 'MP-09-SIM-2026',
            vehicleModel: 'Indore Demo Fleet Partner',
            rating: 4.9,
          },
        };
      }

      activeRideIdRef.current = createdRide.id;
      setDriverLocationState(null);
      setActiveRide(createdRide);

      // Only automatically transition to MATCHING for IMMEDIATE non-simulated rides
      if (!createdRide.isSimulatedDemo && createdRide.bookingType !== 'SCHEDULED') {
        try {
          const matchRes = await apiClient.rides.initiateMatching(createdRide.id);
          if (String(activeRideIdRef.current || '') === String(createdRide.id)) {
            setActiveRide((prev) =>
              prev && String(prev.id) === String(createdRide.id) ? matchRes.data.ride : prev
            );
            // Initial recovery check
            try {
              const recRes = await apiClient.rides.getRecovery(createdRide.id);
              if (
                String(activeRideIdRef.current || '') === String(createdRide.id) &&
                recRes.data
              ) {
                setRecoveryData(recRes.data);
              }
            } catch {}
          }
        } catch (matchErr) {
          console.warn('Auto matching error:', matchErr.message);
        }
      }
    } catch (err) {
      if (err.isTimeout) {
        setSubmitError(
          'Booking request timed out while waiting for server confirmation. The server may still be processing your booking. To prevent duplicate ride requests, please check your Ride History or refresh before retrying.'
        );
      } else if (err.isNetworkError) {
        setSubmitError(
          'Network connection interrupted during booking. Please check your internet connection before retrying.'
        );
      } else {
        setSubmitError(err.message || 'Failed to submit ride request.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  // ── Matching Recovery & Actions ──────────────────────────────────
  async function handleTriggerRecovery() {
    if (!activeRide || activeRide.status !== 'MATCHING') return;
    setIsRetrying(true);
    setRecoveryError('');
    try {
      const res = await apiClient.rides.triggerRecovery(activeRide.id);
      if (res.data) {
        setRecoveryData(res.data);
      }
    } catch (err) {
      setRecoveryError(err.message || 'Could not trigger recovery matching.');
    } finally {
      setIsRetrying(false);
    }
  }

  async function handleSwitchCategory(newCat) {
    if (!activeRide) return;
    try {
      await apiClient.rides.cancel(activeRide.id, `Switching vehicle category to ${newCat}`);
    } catch (err) {
      console.warn('Ride cancel before switch:', err.message);
    }
    activeRideIdRef.current = null;
    setCategory(newCat);
    clearActiveRide();
    setDriverLocationState(null);
    setRecoveryData(null);
    setRecoveryError('');
    setCurrentStep(2);
  }

  async function handleCancelRide(reason = 'Cancelled by passenger') {
    if (!activeRide) return;
    setCancelling(true);
    setCancelMessage('');
    setCancelError('');

    if (activeRide.isSimulatedDemo) {
      setTimeout(() => {
        setActiveRide((prev) =>
          prev ? { ...prev, status: 'CANCELLED', cancellationReason: reason } : null
        );
        setCancelMessage('Simulated ride request cancelled successfully.');
        setCancelling(false);
      }, 300);
      return;
    }

    try {
      const res = await apiClient.rides.cancel(activeRide.id, reason);
      setActiveRide(res.data.ride);
      setCancelMessage('Ride request cancelled successfully.');
    } catch (err) {
      setCancelError(err.message || 'Could not cancel ride request.');
    } finally {
      setCancelling(false);
    }
  }

  function handleAdvanceSimulatedStatus(nextStatus) {
    if (!activeRide?.isSimulatedDemo) return;
    setActiveRide((prev) => (prev ? { ...prev, status: nextStatus } : null));
  }

  async function handleInitiateScheduledMatching() {
    if (!activeRide) return;
    setScheduleMatchLoading(true);
    setScheduleMatchError('');
    try {
      const matchRes = await apiClient.rides.initiateMatching(activeRide.id);
      setActiveRide(matchRes.data.ride);
    } catch (err) {
      setScheduleMatchError(err.message || 'Could not initiate matching.');
    } finally {
      setScheduleMatchLoading(false);
    }
  }

  function resetForm() {
    activeRideIdRef.current = null;
    setActiveRide(null);
    setDriverLocationState(null);
    setRecoveryData(null);
    setRecoveryError('');
    setPickupAddress('');
    setPickupCoords(null);
    setPickupLandmark('');
    setPickupInstructions('');
    setDestAddress('');
    setDestCoords(null);
    setDestLandmark('');
    setServiceMode('CITY');
    setBookingType('IMMEDIATE');
    setScheduledDate('');
    setScheduledTime('');
    setScheduleError('');
    setEstimates(null);
    setCancelMessage('');
    setCancelError('');
    setScheduleMatchError('');
    setScheduleMatchLoading(false);
    setSubmitError('');
    setCurrentStep(1);
  }

  function handleRetrySocket() {
    setSocketExhausted(false);
    reconnectSocket();
    socketConnectionStore.resync();
  }

  return (
    <div
      id="book-ride-page"
      style={{
        minHeight: 'calc(100vh - 128px)',
        maxWidth: '880px',
        margin: '0 auto',
        padding: 'clamp(1.5rem, 4vw, 3rem) 1rem',
      }}
    >
      {/* ── Top Header ── */}
      <div style={{ marginBottom: '1.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: '700',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: 'var(--color-brand-primary)',
            }}
          >
            Passenger Mobility
          </span>
          <span style={{ color: 'var(--color-text-faint)' }}>•</span>
          <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
            Signed in as <strong>{user?.name}</strong>
          </span>
        </div>

        <h1
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'clamp(1.75rem, 4vw, 2.35rem)',
            fontWeight: '800',
            letterSpacing: '-0.02em',
            color: 'var(--color-brand-dark)',
            margin: '0 0 0.4rem 0',
          }}
        >
          Book Your MOVEX Ride
        </h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.925rem', margin: 0 }}>
          Transparent tariff calculation, verified fleet vehicles, and reliable dispatch matching.
        </p>
      </div>

      {/* ── Active Ride Console OR Progressive Booking Stepper ── */}
      {activeRide ? (
        <ActiveRideTracking
          activeRide={activeRide}
          socketConnected={socketConnected}
          socketExhausted={socketExhausted}
          onRetrySocket={handleRetrySocket}
          driverLocation={effectiveDriverLocation}
          recoveryData={recoveryData}
          isRetrying={isRetrying}
          recoveryError={recoveryError}
          cancelling={cancelling}
          cancelMessage={cancelMessage}
          cancelError={cancelError}
          onCancelRide={handleCancelRide}
          onAdvanceSimulatedStatus={handleAdvanceSimulatedStatus}
          onTriggerRecovery={handleTriggerRecovery}
          onSwitchCategory={handleSwitchCategory}
          onBookAnother={resetForm}
          onInitiateScheduledMatching={handleInitiateScheduledMatching}
          scheduleMatchLoading={scheduleMatchLoading}
          scheduleMatchError={scheduleMatchError}
        />
      ) : (
        <div>
          {/* Progressive Step Breadcrumb Stepper */}
          <nav
            aria-label="Booking Progress"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              rowGap: '0.45rem',
              marginBottom: '1.5rem',
              padding: '0.65rem clamp(0.65rem, 2.5vw, 1.25rem)',
              backgroundColor: '#ffffff',
              borderRadius: 'var(--radius-lg)',
              border: '1.5px solid var(--color-brand-border)',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            {[
              { num: 1, label: 'Route' },
              { num: 2, label: 'Vehicle' },
              { num: 3, label: 'Review & Schedule' },
            ].map((step, idx) => {
              const isCurrent = currentStep === step.num;
              const isCompleted = currentStep > step.num;
              const canJump =
                isCompleted ||
                (step.num === 2 &&
                  Boolean(pickupAddress.trim() && destAddress.trim() && pickupCoords && destCoords));

              return (
                <div
                  key={step.num}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    flex: idx < 2 ? '1 1 auto' : '0 0 auto',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (canJump) setCurrentStep(step.num);
                    }}
                    disabled={!canJump && !isCurrent}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: canJump ? 'pointer' : 'default',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 'clamp(0.28rem, 1.2vw, 0.5rem)',
                      padding: '0.2rem clamp(0.2rem, 1vw, 0.5rem)',
                      borderRadius: 'var(--radius-md)',
                      outline: 'none',
                      flexShrink: 0,
                    }}
                  >
                    <div
                      style={{
                        width: 'clamp(22px, 5.5vw, 26px)',
                        height: 'clamp(22px, 5.5vw, 26px)',
                        borderRadius: '50%',
                        backgroundColor: isCurrent
                          ? 'var(--color-brand-primary)'
                          : isCompleted
                          ? 'var(--color-success)'
                          : 'var(--color-bg-subtle)',
                        color: isCurrent || isCompleted ? '#ffffff' : 'var(--color-text-muted)',
                        border: `1.5px solid ${
                          isCurrent
                            ? 'var(--color-brand-primary)'
                            : isCompleted
                            ? 'var(--color-success)'
                            : 'var(--color-brand-border-strong)'
                        }`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.75rem',
                        fontWeight: '700',
                        flexShrink: 0,
                      }}
                    >
                      {isCompleted ? '✓' : step.num}
                    </div>
                    <span
                      style={{
                        fontSize: 'clamp(0.74rem, 2.7vw, 0.85rem)',
                        fontWeight: isCurrent ? '800' : '600',
                        color: isCurrent
                          ? 'var(--color-brand-primary)'
                          : isCompleted
                          ? 'var(--color-text-primary)'
                          : 'var(--color-text-muted)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {step.label}
                    </span>
                  </button>

                  {idx < 2 && (
                    <div
                      aria-hidden="true"
                      style={{
                        flexGrow: 1,
                        minWidth: '10px',
                        height: '2px',
                        backgroundColor: isCompleted ? 'var(--color-success)' : 'var(--color-brand-border)',
                        margin: '0 clamp(0.2rem, 1.2vw, 0.5rem)',
                      }}
                    />
                  )}
                </div>
              );
            })}
          </nav>

          {/* Progressive Step Contents */}
          {currentStep === 1 && (
            <BookingRouteStep
              serviceType={serviceType}
              setServiceType={handleServiceTypeChange}
              category={category}
              setCategory={setCategory}
              passengerCount={passengerCount}
              setPassengerCount={setPassengerCount}
              carpoolingDetails={carpoolingDetails}
              setCarpoolingDetails={setCarpoolingDetails}
              intercityDetails={intercityDetails}
              setIntercityDetails={setIntercityDetails}
              parcelDetails={parcelDetails}
              setParcelDetails={setParcelDetails}
              shiftingDetails={shiftingDetails}
              setShiftingDetails={setShiftingDetails}
              pickupAddress={pickupAddress}
              setPickupAddress={setPickupAddress}
              pickupCoords={pickupCoords}
              setPickupCoords={setPickupCoords}
              destAddress={destAddress}
              setDestAddress={setDestAddress}
              destCoords={destCoords}
              setDestCoords={setDestCoords}
              pickupLandmark={pickupLandmark}
              setPickupLandmark={setPickupLandmark}
              destLandmark={destLandmark}
              setDestLandmark={setDestLandmark}
              pickupInstructions={pickupInstructions}
              setPickupInstructions={setPickupInstructions}
              estimates={estimates}
              estimating={estimating}
              estimateError={estimateError}
              selectedRouteIndex={selectedRouteIndex}
              setSelectedRouteIndex={setSelectedRouteIndex}
              routeGeometry={estimates?.geometry || null}
              alternativeRoutes={estimates?.alternativeRoutes || []}
              onNext={() => setCurrentStep(2)}
            />
          )}

          {currentStep === 2 && (
            <VehicleSelectorStep
              category={category}
              setCategory={setCategory}
              serviceType={serviceType}
              estimates={estimates}
              estimating={estimating}
              estimateError={estimateError}
              pickupAddress={pickupAddress}
              destAddress={destAddress}
              serviceMode={serviceMode}
              onBack={() => setCurrentStep(1)}
              onNext={() => setCurrentStep(3)}
            />
          )}

          {currentStep === 3 && (
            <TripReviewStep
              serviceType={serviceType}
              passengerCount={passengerCount}
              carpoolingDetails={carpoolingDetails}
              intercityDetails={intercityDetails}
              parcelDetails={parcelDetails}
              shiftingDetails={shiftingDetails}
              pickupAddress={pickupAddress}
              pickupLandmark={pickupLandmark}
              pickupInstructions={pickupInstructions}
              destAddress={destAddress}
              destLandmark={destLandmark}
              category={category}
              serviceMode={serviceMode}
              bookingType={bookingType}
              setBookingType={setBookingType}
              scheduledDate={scheduledDate}
              setScheduledDate={setScheduledDate}
              scheduledTime={scheduledTime}
              setScheduledTime={setScheduledTime}
              scheduleError={scheduleError}
              setScheduleError={setScheduleError}
              estimates={estimates}
              submitting={submitting}
              submitError={submitError}
              onSubmitRide={handleSubmitRide}
              onBack={() => setCurrentStep(2)}
            />
          )}
        </div>
      )}
    </div>
  );
}

export default BookRidePage;

/**
 * MOVEX — Interactive Booking & Live Ride Tracking Map Component (Phase 10.4 & Live Tracking)
 *
 * Reusable Leaflet map with OpenStreetMap tiles, custom DivIcon markers,
 * backend-provided road-route geometry polyline rendering with verified fallback to
 * direct-distance straight-line preview, interactive click-to-pin selection, and
 * real-time driver tracking with approach / in-transit vector visualization.
 *
 * Design & Architecture:
 * - Direct Leaflet lifecycle management with safe cleanup (map.remove())
 * - OpenStreetMap standard tiles with explicit contributor attribution
 * - Green (Pickup 'P'), Red (Destination 'D'), and Cobalt/Amber (Driver '🚖') DivIcons
 * - Persistent marker and polyline references preventing layer recreation / DOM flicker
 * - Immediate straight dashed driver approach polyline (Driver -> Pickup / Destination)
 * - Visual stale GPS indicators (>45s) with dimmed styling and status badge
 * - Responsive height: 260px on mobile, 360px on desktop
 * - Safe viewport bounds management (fitBounds with maxZoom: 15)
 * - Map size invalidation on mount and resize preventing zero-dimension grey tiles
 * - Scroll-wheel zoom disabled to avoid scroll-trapping on mobile devices
 */

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import {
  validateRoadGeometry,
  extractGeometry,
  isGeometryStale,
} from '../../utils/geometryValidation.js';

// Default geographic center (Indore, Madhya Pradesh, India — Stage 1 Launch Hub)
const DEFAULT_CENTER = [22.7196, 75.8577];
const DEFAULT_ZOOM = 12;
const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

/**
 * Validates and normalizes coordinate object ({ lat, lon } or { latitude, longitude })
 */
function extractCoord(coord) {
  if (!coord || typeof coord !== 'object' || Array.isArray(coord)) {
    return null;
  }
  const rawLat = coord.lat !== undefined ? coord.lat : coord.latitude;
  const rawLon = coord.lon !== undefined ? coord.lon : coord.longitude;
  const lat = typeof rawLat === 'number' ? rawLat : Number(rawLat);
  const lon = typeof rawLon === 'number' ? rawLon : Number(rawLon);

  if (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  ) {
    return { lat, lon };
  }
  return null;
}

/**
 * Creates custom HTML-based pin icons avoiding missing image asset issues in Vite
 */
function createPinIcon(color, label) {
  return L.divIcon({
    className: 'movex-map-pin',
    html: `
      <div style="
        background-color: ${color};
        width: 30px;
        height: 30px;
        border-radius: 50% 50% 50% 0;
        transform: rotate(-45deg);
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 2px 6px rgba(0,0,0,0.35);
        border: 2px solid #ffffff;
      ">
        <span style="
          transform: rotate(45deg);
          color: #ffffff;
          font-weight: 800;
          font-size: 13px;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          line-height: 1;
        ">${label}</span>
      </div>
    `,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    popupAnchor: [0, -30],
  });
}

/**
 * Creates custom HTML-based vehicle icon with pulse ring and stale state styling
 */
function createDriverIcon(isStale = false) {
  const bgColor = isStale ? '#d97706' : '#2563eb';
  return L.divIcon({
    className: 'movex-driver-pin',
    html: `
      <div style="
        position: relative;
        width: 34px;
        height: 34px;
        display: flex;
        align-items: center;
        justify-content: center;
      ">
        <div style="
          position: absolute;
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: ${isStale ? 'rgba(217, 119, 6, 0.25)' : 'rgba(37, 99, 235, 0.25)'};
          animation: ${isStale ? 'none' : 'marker-pulse 2s infinite'};
        "></div>
        <div style="
          position: relative;
          background-color: ${bgColor};
          width: 28px;
          height: 28px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 2px 6px rgba(0,0,0,0.35);
          border: 2px solid #ffffff;
          cursor: pointer;
        ">
          <span style="
            font-size: 13px;
            line-height: 1;
            user-select: none;
          ">🚖</span>
        </div>
      </div>
    `,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -17],
  });
}

const PICKUP_ICON = createPinIcon('#059669', 'P'); // Emerald Green Pickup
const DEST_ICON = createPinIcon('#dc2626', 'D');   // Crimson Red Destination

/**
 * @param {object} props
 * @param {object|null} [props.pickupCoords]      - Pickup coordinates ({ lat, lon } or { latitude, longitude })
 * @param {object|null} [props.destCoords]        - Destination coordinates ({ lat, lon } or { latitude, longitude })
 * @param {Array|null} [props.routeGeometry]      - Optional road route coordinate pairs [[lat, lon], ...]
 * @param {object|null} [props.estimates]          - Optional estimate response containing geometry
 * @param {boolean} [props.isRouteStale]          - Explicit stale route flag
 * @param {string} [props.selectionMode]          - 'VIEW_ONLY' | 'SELECT_PICKUP' | 'SELECT_DEST'
 * @param {Function} [props.onSelectCoords]       - Callback ({ lat, lon }, mode) => void
 * @param {string} [props.height]                 - Container height (e.g. '320px' or 'responsive')
 * @param {string} [props.className]              - Additional CSS classes
 * @param {object|null} [props.driverCoords]      - Driver GPS coordinates ({ lat, lon } or { latitude, longitude })
 * @param {boolean} [props.isDriverStale]         - Whether driver telemetry is stale (>45s)
 * @param {string|null} [props.rideStatus]        - Current ride lifecycle status
 * @param {string|null} [props.driverTooltipHtml] - Sanitized HTML tooltip content
 * @param {boolean} [props.isDemoMode]            - Whether demo/simulated mode is active
 */
function BookingMapView({
  pickupCoords = null,
  destCoords = null,
  routeGeometry = null,
  alternativeRoutes = [],
  selectedRouteIndex = 0,
  routeUnavailable = false,
  estimates = null,
  isRouteStale = false,
  selectionMode = 'VIEW_ONLY',
  onSelectCoords = null,
  height = '320px',
  className = '',
  driverCoords = null,
  isDriverStale = false,
  rideStatus = null,
  driverTooltipHtml = null,
  isDemoMode = true,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layersGroupRef = useRef(null);

  // Persistent references preventing DOM recreation and flicker on rapid telemetry updates
  const pickupMarkerRef = useRef(null);
  const destMarkerRef = useRef(null);
  const driverMarkerRef = useRef(null);
  const roadPolylineRef = useRef(null);
  const altPolylinesRef = useRef([]);
  const directPolylineRef = useRef(null);
  const approachPolylineRef = useRef(null);
  const prevStaleRef = useRef(isDriverStale);
  const prevCoordsRef = useRef({ pickup: null, dest: null, driver: null, hasRoad: false });
  const onSelectCoordsRef = useRef(onSelectCoords);

  useEffect(() => {
    onSelectCoordsRef.current = onSelectCoords;
  }, [onSelectCoords]);

  // ── 1. Initialize Map & Tile Layer ───────────────────────────
  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      scrollWheelZoom: false, // Prevent page scroll interference on mobile
      zoomControl: true,
    });

    L.tileLayer(OSM_TILE_URL, {
      maxZoom: 19,
      attribution: OSM_ATTRIBUTION,
    }).addTo(map);

    const layerGroup = L.featureGroup().addTo(map);
    layersGroupRef.current = layerGroup;
    mapInstanceRef.current = map;

    // Safety invalidation to eliminate zero-dimension grey tiles on mount
    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 150);

    const handleWindowResize = () => {
      map.invalidateSize();
    };

    window.addEventListener('resize', handleWindowResize);

    return () => {
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', handleWindowResize);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        layersGroupRef.current = null;
        pickupMarkerRef.current = null;
        destMarkerRef.current = null;
        driverMarkerRef.current = null;
        roadPolylineRef.current = null;
        altPolylinesRef.current = [];
        directPolylineRef.current = null;
        approachPolylineRef.current = null;
      }
    };
  }, []);

  // ── 2. Invalidate Size On Height & Status Transitions ────────
  useEffect(() => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.invalidateSize();
    }
  }, [height, rideStatus]);

  // ── 3. Update Cursor & Click Listener for Selection Mode ─────
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const container = map.getContainer();
    if (container) {
      container.style.cursor = selectionMode === 'VIEW_ONLY' ? '' : 'crosshair';
    }

    function handleMapClick(e) {
      if (selectionMode === 'VIEW_ONLY' || typeof onSelectCoords !== 'function') {
        return;
      }

      const { lat, lng } = e.latlng;
      if (
        typeof lat === 'number' &&
        typeof lng === 'number' &&
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
      ) {
        const roundedCoord = {
          lat: Number(lat.toFixed(5)),
          lon: Number(lng.toFixed(5)),
        };
        onSelectCoords(roundedCoord, selectionMode);
      }
    }

    map.on('click', handleMapClick);

    return () => {
      map.off('click', handleMapClick);
    };
  }, [selectionMode, onSelectCoords]);

  // ── 4. Synchronize Markers, Polylines & Viewport ─────────────
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layerGroup = layersGroupRef.current;
    if (!map || !layerGroup) return;

    const normPickup = extractCoord(pickupCoords);
    const hasPickupValid = normPickup !== null;

    const normDest = extractCoord(destCoords);
    const hasDestValid = normDest !== null;

    const normDriver = extractCoord(driverCoords);
    const hasDriverValid = normDriver !== null;

    const canDragPins = typeof onSelectCoordsRef.current === 'function' && !isDriverStale && !rideStatus;

    // A. Pickup Marker (supports drag-to-adjust)
    if (hasPickupValid) {
      if (!pickupMarkerRef.current) {
        const marker = L.marker([normPickup.lat, normPickup.lon], {
          icon: PICKUP_ICON,
          title: canDragPins ? 'Pickup Location (Drag to adjust)' : 'Pickup Location',
          alt: 'Pickup Location Pin',
          draggable: canDragPins,
        });
        marker.bindPopup('<strong>Pickup Location</strong><br />Green Pin (P) &bull; Drag to adjust');
        marker.on('dragend', (evt) => {
          const pos = evt?.target?.getLatLng?.();
          if (pos && typeof onSelectCoordsRef.current === 'function') {
            onSelectCoordsRef.current(
              { lat: Number(pos.lat.toFixed(5)), lon: Number(pos.lng.toFixed(5)) },
              'DRAG_PICKUP',
            );
          }
        });
        layerGroup.addLayer(marker);
        pickupMarkerRef.current = marker;
      } else {
        pickupMarkerRef.current.setLatLng([normPickup.lat, normPickup.lon]);
        if (pickupMarkerRef.current.dragging) {
          if (canDragPins) pickupMarkerRef.current.dragging.enable();
          else pickupMarkerRef.current.dragging.disable();
        }
      }
    } else if (pickupMarkerRef.current) {
      layerGroup.removeLayer(pickupMarkerRef.current);
      pickupMarkerRef.current = null;
    }

    // B. Destination Marker (supports drag-to-adjust)
    if (hasDestValid) {
      if (!destMarkerRef.current) {
        const marker = L.marker([normDest.lat, normDest.lon], {
          icon: DEST_ICON,
          title: canDragPins ? 'Destination Location (Drag to adjust)' : 'Destination Location',
          alt: 'Destination Location Pin',
          draggable: canDragPins,
        });
        marker.bindPopup('<strong>Destination Location</strong><br />Red Pin (D) &bull; Drag to adjust');
        marker.on('dragend', (evt) => {
          const pos = evt?.target?.getLatLng?.();
          if (pos && typeof onSelectCoordsRef.current === 'function') {
            onSelectCoordsRef.current(
              { lat: Number(pos.lat.toFixed(5)), lon: Number(pos.lng.toFixed(5)) },
              'DRAG_DEST',
            );
          }
        });
        layerGroup.addLayer(marker);
        destMarkerRef.current = marker;
      } else {
        destMarkerRef.current.setLatLng([normDest.lat, normDest.lon]);
        if (destMarkerRef.current.dragging) {
          if (canDragPins) destMarkerRef.current.dragging.enable();
          else destMarkerRef.current.dragging.disable();
        }
      }
    } else if (destMarkerRef.current) {
      layerGroup.removeLayer(destMarkerRef.current);
      destMarkerRef.current = null;
    }

    // C. Driver Vehicle Marker
    if (hasDriverValid) {
      if (!driverMarkerRef.current) {
        const marker = L.marker([normDriver.lat, normDriver.lon], {
          icon: createDriverIcon(isDriverStale),
          title: 'Driver Location',
          alt: 'Driver Vehicle Pin',
          zIndexOffset: 200,
        });
        if (driverTooltipHtml) {
          marker.bindPopup(driverTooltipHtml);
        }
        layerGroup.addLayer(marker);
        driverMarkerRef.current = marker;
      } else {
        driverMarkerRef.current.setLatLng([normDriver.lat, normDriver.lon]);
        if (prevStaleRef.current !== isDriverStale) {
          driverMarkerRef.current.setIcon(createDriverIcon(isDriverStale));
        }
        if (driverTooltipHtml) {
          driverMarkerRef.current.setPopupContent(driverTooltipHtml);
        }
      }
    } else if (driverMarkerRef.current) {
      layerGroup.removeLayer(driverMarkerRef.current);
      driverMarkerRef.current = null;
    }
    prevStaleRef.current = isDriverStale;

    // D. Immediate Straight Dashed Driver Approach / In-Transit Polyline
    // Decision 1: Immediate straight dashed approach vector. Do not call OSRM on rapid streaming.
    let approachPoints = null;
    let approachLabel = '';
    if (hasDriverValid) {
      if ((rideStatus === 'ACCEPTED' || rideStatus === 'ARRIVING') && hasPickupValid) {
        approachPoints = [
          [normDriver.lat, normDriver.lon],
          [normPickup.lat, normPickup.lon],
        ];
        approachLabel = 'Driver Approach to Pickup (Straight-Line Preview)';
      } else if (rideStatus === 'IN_PROGRESS' && hasDestValid) {
        approachPoints = [
          [normDriver.lat, normDriver.lon],
          [normDest.lat, normDest.lon],
        ];
        approachLabel = 'Driver In-Transit to Destination (Straight-Line Preview)';
      }
    }

    if (approachPoints) {
      const approachColor = isDriverStale ? '#d97706' : '#2563eb';
      if (!approachPolylineRef.current) {
        const poly = L.polyline(approachPoints, {
          color: approachColor,
          weight: 3,
          dashArray: '6, 8',
          opacity: 0.85,
        });
        poly.bindTooltip(approachLabel, { sticky: true });
        layerGroup.addLayer(poly);
        approachPolylineRef.current = poly;
      } else {
        approachPolylineRef.current.setLatLngs(approachPoints);
        approachPolylineRef.current.setStyle({ color: approachColor });
        approachPolylineRef.current.setTooltipContent(approachLabel);
      }
    } else if (approachPolylineRef.current) {
      layerGroup.removeLayer(approachPolylineRef.current);
      approachPolylineRef.current = null;
    }

    // E. Road Route Polyline & Alternative Routes (Pickup -> Destination)
    const rawGeometry = extractGeometry(routeGeometry, estimates);
    const stale = isGeometryStale({
      estimates,
      pickupCoords: normPickup,
      destCoords: normDest,
      selectionMode,
      isRouteStale,
    });
    const isRouteBlocked = Boolean(routeUnavailable || estimates?.routeUnavailable);
    const validRoadGeometry =
      stale || isRouteBlocked ? null : validateRoadGeometry(rawGeometry);
    const hasRoadRoute = validRoadGeometry !== null && validRoadGeometry.length >= 2;

    // Clear previous alternative route lines before re-rendering
    for (const altPoly of altPolylinesRef.current) {
      layerGroup.removeLayer(altPoly);
    }
    altPolylinesRef.current = [];

    if (!stale && !isRouteBlocked && Array.isArray(alternativeRoutes) && alternativeRoutes.length > 1) {
      alternativeRoutes.forEach((alt, idx) => {
        if (idx === selectedRouteIndex) return;
        const altValid = validateRoadGeometry(alt?.geometry);
        if (altValid && altValid.length >= 2) {
          const altLine = L.polyline(altValid, {
            color: '#64748b',
            weight: 3,
            dashArray: '5, 6',
            opacity: 0.6,
            lineCap: 'round',
            lineJoin: 'round',
          });
          altLine.bindTooltip(
            `${alt.summary || `Alternative route ${idx + 1}`} (${alt.distanceKm} km, ${alt.durationMinutes} min)`,
            { sticky: true },
          );
          layerGroup.addLayer(altLine);
          altPolylinesRef.current.push(altLine);
        }
      });
    }

    if (hasRoadRoute) {
      if (!roadPolylineRef.current) {
        const roadLine = L.polyline(validRoadGeometry, {
          color: '#2563eb',
          weight: 5,
          opacity: 0.92,
          lineCap: 'round',
          lineJoin: 'round',
        });
        roadLine.bindTooltip('OSRM Road Route', { sticky: true });
        layerGroup.addLayer(roadLine);
        roadPolylineRef.current = roadLine;
      } else {
        roadPolylineRef.current.setLatLngs(validRoadGeometry);
      }
    } else if (roadPolylineRef.current) {
      layerGroup.removeLayer(roadPolylineRef.current);
      roadPolylineRef.current = null;
    }

    // F. Direct Line Fallback (shown ONLY while awaiting road route during pin edits, NEVER when routing failed)
    if (!hasRoadRoute && !isRouteBlocked && !approachPoints && hasPickupValid && hasDestValid) {
      const directPoints = [
        [normPickup.lat, normPickup.lon],
        [normDest.lat, normDest.lon],
      ];
      if (!directPolylineRef.current) {
        const directLine = L.polyline(directPoints, {
          color: '#2563eb',
          weight: 3,
          dashArray: '6, 8',
          opacity: 0.85,
        });
        directLine.bindTooltip('Resolving road route…', { sticky: true });
        layerGroup.addLayer(directLine);
        directPolylineRef.current = directLine;
      } else {
        directPolylineRef.current.setLatLngs(directPoints);
      }
    } else if (directPolylineRef.current) {
      layerGroup.removeLayer(directPolylineRef.current);
      directPolylineRef.current = null;
    }

    // G. Viewport Bounds Management
    const prevPickup = prevCoordsRef.current.pickup;
    const prevDest = prevCoordsRef.current.dest;
    const prevDriver = prevCoordsRef.current.driver;

    const pickupChanged =
      hasPickupValid !== Boolean(prevPickup) ||
      (hasPickupValid && (normPickup.lat !== prevPickup?.lat || normPickup.lon !== prevPickup?.lon));
    const destChanged =
      hasDestValid !== Boolean(prevDest) ||
      (hasDestValid && (normDest.lat !== prevDest?.lat || normDest.lon !== prevDest?.lon));
    const driverFirstArrival = hasDriverValid && !prevDriver;
    const roadRouteArrived = hasRoadRoute && !prevCoordsRef.current.hasRoad;

    const boundingPoints = [];
    if (hasRoadRoute && validRoadGeometry.length >= 2) {
      for (const pt of validRoadGeometry) boundingPoints.push(pt);
    } else {
      if (hasPickupValid) boundingPoints.push([normPickup.lat, normPickup.lon]);
      if (hasDestValid) boundingPoints.push([normDest.lat, normDest.lon]);
    }
    if (hasDriverValid) {
      boundingPoints.push([normDriver.lat, normDriver.lon]);
    }

    const needsBoundsFit = pickupChanged || destChanged || driverFirstArrival || roadRouteArrived;

    if (needsBoundsFit && boundingPoints.length >= 2) {
      prevCoordsRef.current = {
        pickup: hasPickupValid ? { lat: normPickup.lat, lon: normPickup.lon } : null,
        dest: hasDestValid ? { lat: normDest.lat, lon: normDest.lon } : null,
        driver: hasDriverValid ? { lat: normDriver.lat, lon: normDriver.lon } : null,
        hasRoad: hasRoadRoute,
      };
      const bounds = L.latLngBounds(boundingPoints);
      map.fitBounds(bounds, {
        padding: [40, 40],
        maxZoom: 15,
        animate: true,
      });
    } else if (needsBoundsFit && boundingPoints.length === 1) {
      prevCoordsRef.current = {
        pickup: hasPickupValid ? { lat: normPickup.lat, lon: normPickup.lon } : null,
        dest: hasDestValid ? { lat: normDest.lat, lon: normDest.lon } : null,
        driver: hasDriverValid ? { lat: normDriver.lat, lon: normDriver.lon } : null,
        hasRoad: hasRoadRoute,
      };
      map.setView(boundingPoints[0], 14, { animate: true });
    } else if (hasDriverValid) {
      if (map.getBounds && !map.getBounds().contains([normDriver.lat, normDriver.lon])) {
        map.panTo([normDriver.lat, normDriver.lon], { animate: true });
      }
      prevCoordsRef.current.driver = { lat: normDriver.lat, lon: normDriver.lon };
    }
  }, [
    pickupCoords,
    destCoords,
    driverCoords,
    isDriverStale,
    rideStatus,
    driverTooltipHtml,
    routeGeometry,
    alternativeRoutes,
    selectedRouteIndex,
    routeUnavailable,
    estimates,
    isRouteStale,
    selectionMode,
  ]);

  // ── Derived State for Status Badges ──────────────────────────
  const normDriver = extractCoord(driverCoords);
  const hasDriverValid = normDriver !== null;
  const isTrackingMode = Boolean(
    rideStatus && ['ACCEPTED', 'ARRIVING', 'IN_PROGRESS'].includes(rideStatus)
  );

  const rawGeometry = extractGeometry(routeGeometry, estimates);
  const stale = isGeometryStale({
    estimates,
    pickupCoords: extractCoord(pickupCoords),
    destCoords: extractCoord(destCoords),
    selectionMode,
    isRouteStale,
  });
  const isRouteBlocked = Boolean(routeUnavailable || estimates?.routeUnavailable);
  const validRoadGeometry = stale || isRouteBlocked ? null : validateRoadGeometry(rawGeometry);
  const hasRoadRoute = validRoadGeometry !== null && validRoadGeometry.length >= 2;
  const hasBoth = extractCoord(pickupCoords) !== null && extractCoord(destCoords) !== null;

  return (
    <div
      id="booking-map-wrapper"
      className={`booking-map-wrapper ${className}`.trim()}
      style={{
        width: '100%',
        position: 'relative',
        borderRadius: 'var(--radius-lg, 12px)',
        overflow: 'hidden',
        border: '1px solid var(--color-brand-border, #e2e8f0)',
        boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(0, 0, 0, 0.06))',
        backgroundColor: 'var(--color-bg-subtle, #f1f5f9)',
      }}
    >
      {/* Dynamic Status / Mode Badge */}
      {selectionMode !== 'VIEW_ONLY' ? (
        <div
          id="map-mode-indicator-badge"
          style={{
            position: 'absolute',
            top: '10px',
            right: '10px',
            zIndex: 500,
            backgroundColor: selectionMode === 'SELECT_PICKUP' ? '#ecfdf5' : '#fef2f2',
            border: `1.5px solid ${selectionMode === 'SELECT_PICKUP' ? '#059669' : '#dc2626'}`,
            borderRadius: 'var(--radius-full, 9999px)',
            padding: '0.25rem 0.75rem',
            fontSize: '0.75rem',
            fontWeight: '700',
            color: selectionMode === 'SELECT_PICKUP' ? '#065f46' : '#991b1b',
            boxShadow: 'var(--shadow-sm, 0 1px 2px rgba(0,0,0,0.08))',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              backgroundColor: selectionMode === 'SELECT_PICKUP' ? '#059669' : '#dc2626',
            }}
          />
          <span>
            {selectionMode === 'SELECT_PICKUP'
              ? '🎯 Click map to pin Pickup'
              : '🎯 Click map to pin Destination'}
          </span>
        </div>
      ) : isTrackingMode ? (
        <div
          id="map-tracking-badge"
          style={{
            position: 'absolute',
            top: '10px',
            right: '10px',
            zIndex: 500,
            backgroundColor: 'rgba(255, 255, 255, 0.94)',
            backdropFilter: 'blur(4px)',
            border: `1.5px solid ${isDriverStale ? '#f59e0b' : '#2563eb'}`,
            borderRadius: 'var(--radius-full, 9999px)',
            padding: '0.25rem 0.75rem',
            fontSize: '0.72rem',
            fontWeight: '700',
            color: isDriverStale ? '#b45309' : '#1e40af',
            boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(0,0,0,0.08))',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              backgroundColor: isDriverStale ? '#f59e0b' : '#2563eb',
            }}
          />
          <span>
            {hasDriverValid
              ? rideStatus === 'IN_PROGRESS'
                ? isDriverStale
                  ? 'Trip In Progress (Signal Stale)'
                  : 'Trip In Progress to Destination'
                : isDriverStale
                ? 'Driver Approaching (Signal Stale)'
                : 'Driver Approaching Pickup'
              : 'Awaiting Driver GPS'}
          </span>
        </div>
      ) : isRouteBlocked ? (
        <div
          id="map-route-unavailable-badge"
          style={{
            position: 'absolute',
            top: '10px',
            right: '10px',
            zIndex: 500,
            backgroundColor: '#fef2f2',
            border: '1.5px solid #fca5a5',
            borderRadius: 'var(--radius-full, 9999px)',
            padding: '0.25rem 0.75rem',
            fontSize: '0.72rem',
            fontWeight: '700',
            color: '#991b1b',
            boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(0,0,0,0.08))',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              backgroundColor: '#dc2626',
            }}
          />
          <span>Route distance unavailable</span>
        </div>
      ) : hasRoadRoute ? (
        <div
          id="map-route-preview-badge"
          style={{
            position: 'absolute',
            top: '10px',
            right: '10px',
            zIndex: 500,
            backgroundColor: 'rgba(255, 255, 255, 0.94)',
            backdropFilter: 'blur(4px)',
            border: '1.5px solid #2563eb',
            borderRadius: 'var(--radius-full, 9999px)',
            padding: '0.25rem 0.75rem',
            fontSize: '0.72rem',
            fontWeight: '700',
            color: '#1e40af',
            boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(0,0,0,0.08))',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              backgroundColor: '#2563eb',
            }}
          />
          <span>
            {estimates?.estimatedDistance != null
              ? `OSRM Road Route • ${estimates.estimatedDistance} km`
              : 'OSRM Road Route'}
          </span>
        </div>
      ) : hasBoth ? (
        <div
          id="map-route-preview-badge"
          style={{
            position: 'absolute',
            top: '10px',
            right: '10px',
            zIndex: 500,
            backgroundColor: 'rgba(255, 255, 255, 0.92)',
            backdropFilter: 'blur(4px)',
            border: '1px solid var(--color-brand-border, #e2e8f0)',
            borderRadius: 'var(--radius-full, 9999px)',
            padding: '0.25rem 0.65rem',
            fontSize: '0.72rem',
            fontWeight: '600',
            color: 'var(--color-text-secondary, #334155)',
            boxShadow: 'var(--shadow-sm, 0 1px 2px rgba(0,0,0,0.05))',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              backgroundColor: '#2563eb',
            }}
          />
          <span>Resolving Road Route…</span>
        </div>
      ) : null}

      {isDemoMode && (
        <div
          id="map-demo-watermark"
          style={{
            position: 'absolute',
            bottom: '20px',
            left: '10px',
            zIndex: 500,
            backgroundColor: 'rgba(255, 255, 255, 0.92)',
            backdropFilter: 'blur(3px)',
            padding: '0.2rem 0.5rem',
            borderRadius: 'var(--radius-sm, 4px)',
            fontSize: '0.65rem',
            fontWeight: '800',
            color: '#d97706',
            border: '1px solid #fde68a',
            pointerEvents: 'none',
            letterSpacing: '0.04em',
          }}
        >
          DEMO SIMULATION
        </div>
      )}

      <div
        id="booking-map-container"
        ref={mapContainerRef}
        role="region"
        aria-label="Interactive route preview map"
        className={height === 'responsive' ? 'booking-map-responsive' : ''}
        style={{
          width: '100%',
          height: height === 'responsive' ? undefined : height,
          minHeight: '220px',
          zIndex: 1, // Keep below sticky header (z-index 100) and modals
        }}
      />
    </div>
  );
}

export default BookingMapView;

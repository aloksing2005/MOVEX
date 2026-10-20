/**
 * MOVEX — Interactive Booking Map Component (Phase 10.4)
 *
 * Reusable Leaflet map with OpenStreetMap tiles, custom DivIcon markers,
 * backend-provided road-route geometry polyline rendering with verified fallback to
 * direct-distance straight-line preview, and interactive click-to-pin selection.
 *
 * Design & Architecture:
 * - Direct Leaflet lifecycle management with safe cleanup (map.remove())
 * - OpenStreetMap standard tiles with explicit contributor attribution
 * - Green (Pickup) & Red (Destination) custom SVG DivIcons
 * - Solid blue road-route polyline when valid geometry is provided
 * - Dashed straight-line fallback preview when geometry is null, missing, or malformed
 * - Stale route suppression upon coordinate/address changes or during selection mode
 * - Safe viewport management (fitBounds with maxZoom: 15)
 * - Scroll-wheel zoom disabled to avoid scroll-trapping
 * - Three selection modes: VIEW_ONLY, SELECT_PICKUP, SELECT_DEST
 * - Visual crosshair cursor and mode badge in pinning modes
 */

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import {
  validateRoadGeometry,
  extractGeometry,
  isGeometryStale,
} from '../../utils/geometryValidation.js';

// Re-export validateRoadGeometry for consumer convenience & testing
export { validateRoadGeometry };

// Default geographic center (Bengaluru, Karnataka, India)
const DEFAULT_CENTER = [12.9716, 77.5946];
const DEFAULT_ZOOM = 12;
const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

/**
 * Validates coordinate object ({ lat: number, lon: number })
 */
function isValidCoord(coord) {
  return (
    coord !== null &&
    typeof coord === 'object' &&
    typeof coord.lat === 'number' &&
    typeof coord.lon === 'number' &&
    Number.isFinite(coord.lat) &&
    Number.isFinite(coord.lon) &&
    coord.lat >= -90 &&
    coord.lat <= 90 &&
    coord.lon >= -180 &&
    coord.lon <= 180
  );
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

const PICKUP_ICON = createPinIcon('#059669', 'P'); // Emerald Green Pickup
const DEST_ICON = createPinIcon('#dc2626', 'D');   // Crimson Red Destination

/**
 * @param {object} props
 * @param {object|null} [props.pickupCoords]    - Pickup coordinates ({ lat, lon })
 * @param {object|null} [props.destCoords]      - Destination coordinates ({ lat, lon })
 * @param {Array|null} [props.routeGeometry]    - Optional road route coordinate pairs [[lat, lon], ...]
 * @param {object|null} [props.estimates]        - Optional estimate response containing geometry
 * @param {boolean} [props.isRouteStale]        - Explicit stale route flag
 * @param {string} [props.selectionMode]        - 'VIEW_ONLY' | 'SELECT_PICKUP' | 'SELECT_DEST'
 * @param {Function} [props.onSelectCoords]     - Callback ({ lat, lon }, mode) => void
 * @param {string} [props.height]               - Container height (default: '320px')
 * @param {string} [props.className]            - Additional CSS classes
 */
function BookingMapView({
  pickupCoords = null,
  destCoords = null,
  routeGeometry = null,
  estimates = null,
  isRouteStale = false,
  selectionMode = 'VIEW_ONLY',
  onSelectCoords = null,
  height = '320px',
  className = '',
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layersGroupRef = useRef(null);
  const prevCoordsRef = useRef({ pickup: null, dest: null });
  const prevGeometryKeyRef = useRef(null);

  // ── Initialize Map & Tile Layer ──────────────────────────────
  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      scrollWheelZoom: false, // Prevent page scroll interference
      zoomControl: true,
    });

    L.tileLayer(OSM_TILE_URL, {
      maxZoom: 19,
      attribution: OSM_ATTRIBUTION,
    }).addTo(map);

    const layerGroup = L.featureGroup().addTo(map);
    layersGroupRef.current = layerGroup;
    mapInstanceRef.current = map;

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        layersGroupRef.current = null;
      }
    };
  }, []);

  // ── Update Cursor & Click Listener for Selection Mode ────────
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

  // ── Sync Markers, Road / Direct Line Preview & Viewport ───────
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layerGroup = layersGroupRef.current;
    if (!map || !layerGroup) return;

    // Check if coordinates are valid
    const hasPickupValid = isValidCoord(pickupCoords);
    const hasDestValid = isValidCoord(destCoords);

    const prevPickup = prevCoordsRef.current.pickup;
    const prevDest = prevCoordsRef.current.dest;

    const pickupChanged =
      hasPickupValid !== Boolean(prevPickup) ||
      (hasPickupValid && (pickupCoords.lat !== prevPickup?.lat || pickupCoords.lon !== prevPickup?.lon));

    const destChanged =
      hasDestValid !== Boolean(prevDest) ||
      (hasDestValid && (destCoords.lat !== prevDest?.lat || destCoords.lon !== prevDest?.lon));

    // Extract & validate road geometry
    const rawGeometry = extractGeometry(routeGeometry, estimates);
    const stale = isGeometryStale({
      estimates,
      pickupCoords,
      destCoords,
      selectionMode,
      isRouteStale,
    });
    const validRoadGeometry = stale ? null : validateRoadGeometry(rawGeometry);
    const hasRoadRoute = validRoadGeometry !== null && validRoadGeometry.length >= 2;

    const currentGeometryKey = hasRoadRoute
      ? `${validRoadGeometry.length}:${validRoadGeometry[0][0]},${validRoadGeometry[0][1]}:${validRoadGeometry[validRoadGeometry.length - 1][0]},${validRoadGeometry[validRoadGeometry.length - 1][1]}`
      : null;
    const geometryChanged = currentGeometryKey !== prevGeometryKeyRef.current;

    // Clear previous overlays
    layerGroup.clearLayers();

    // Render pickup marker
    if (hasPickupValid) {
      const pickupMarker = L.marker([pickupCoords.lat, pickupCoords.lon], {
        icon: PICKUP_ICON,
        title: 'Pickup Location',
        alt: 'Pickup Location Pin',
      });
      pickupMarker.bindPopup('<strong>Pickup Location</strong><br />Green Pin (P)');
      layerGroup.addLayer(pickupMarker);
    }

    // Render destination marker
    if (hasDestValid) {
      const destMarker = L.marker([destCoords.lat, destCoords.lon], {
        icon: DEST_ICON,
        title: 'Destination Location',
        alt: 'Destination Location Pin',
      });
      destMarker.bindPopup('<strong>Destination Location</strong><br />Red Pin (D)');
      layerGroup.addLayer(destMarker);
    }

    // Render route preview: Road Route Polyline if valid geometry available, else Direct Distance Preview
    if (hasRoadRoute) {
      // Solid blue polyline for verified road geometry (Leaflet [lat, lon] order preserved)
      const roadLine = L.polyline(validRoadGeometry, {
        color: '#2563eb', // Movex Brand Primary Blue
        weight: 4,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round',
      });
      roadLine.bindTooltip('Road Route Preview', { sticky: true });
      layerGroup.addLayer(roadLine);
    } else if (hasPickupValid && hasDestValid) {
      // Dashed straight-line preview for direct distance fallback
      const directLine = L.polyline(
        [
          [pickupCoords.lat, pickupCoords.lon],
          [destCoords.lat, destCoords.lon],
        ],
        {
          color: '#2563eb', // Movex Brand Primary Blue
          weight: 3,
          dashArray: '6, 8', // Dashed to explicitly denote direct distance
          opacity: 0.85,
        }
      );
      directLine.bindTooltip('Direct Distance Preview (Straight Line)', { sticky: true });
      layerGroup.addLayer(directLine);
    }

    // Adjust viewport when coordinates changed or when a new valid road route arrives
    if (pickupChanged || destChanged || (geometryChanged && hasRoadRoute)) {
      prevCoordsRef.current = {
        pickup: hasPickupValid ? { lat: pickupCoords.lat, lon: pickupCoords.lon } : null,
        dest: hasDestValid ? { lat: destCoords.lat, lon: destCoords.lon } : null,
      };
      prevGeometryKeyRef.current = currentGeometryKey;

      if (hasRoadRoute && validRoadGeometry.length >= 2) {
        const bounds = L.latLngBounds(validRoadGeometry);
        map.fitBounds(bounds, {
          padding: [45, 45],
          maxZoom: 15,
          animate: true,
        });
      } else if (hasPickupValid && hasDestValid) {
        const bounds = L.latLngBounds([
          [pickupCoords.lat, pickupCoords.lon],
          [destCoords.lat, destCoords.lon],
        ]);
        map.fitBounds(bounds, {
          padding: [45, 45],
          maxZoom: 15,
          animate: true,
        });
      } else if (hasPickupValid) {
        map.setView([pickupCoords.lat, pickupCoords.lon], 14, { animate: true });
      } else if (hasDestValid) {
        map.setView([destCoords.lat, destCoords.lon], 14, { animate: true });
      }
    } else if (geometryChanged) {
      prevGeometryKeyRef.current = currentGeometryKey;
    }
  }, [pickupCoords, destCoords, routeGeometry, estimates, isRouteStale, selectionMode]);

  // Derived state for badge rendering
  const rawGeometry = extractGeometry(routeGeometry, estimates);
  const stale = isGeometryStale({
    estimates,
    pickupCoords,
    destCoords,
    selectionMode,
    isRouteStale,
  });
  const validRoadGeometry = stale ? null : validateRoadGeometry(rawGeometry);
  const hasRoadRoute = validRoadGeometry !== null && validRoadGeometry.length >= 2;
  const hasBoth = isValidCoord(pickupCoords) && isValidCoord(destCoords);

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
            zIndex: 500, // Above Leaflet tiles (z-index 400) but below header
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
          <span>Road Route Preview</span>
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
          <span>Direct Distance Preview</span>
        </div>
      ) : null}

      <div
        id="booking-map-container"
        ref={mapContainerRef}
        role="region"
        aria-label="Interactive route preview map"
        style={{
          width: '100%',
          height: height,
          minHeight: '220px',
          zIndex: 1, // Keep below sticky header (z-index 100) and modals
        }}
      />
    </div>
  );
}

export default BookingMapView;

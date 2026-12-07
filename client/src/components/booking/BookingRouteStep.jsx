/**
 * MOVEX — BookingRouteStep (Phase 8.3)
 * Step 1 of the progressive passenger booking experience:
 * - Pickup and Destination address entry with clear buttons
 * - Geolocation button for current GPS coordinates
 * - Swap button (⇅)
 * - Indore landmark presets for one-tap entry
 * - Service area mode selector (City, Small Town, Rural Area) with guidance text
 * - Optional local landmarks and instructions collapsible drawer
 * - Accessible validation feedback
 */

import { useEffect, useRef, useState } from 'react';
import BookingMapView from './BookingMapView.jsx';
import { apiClient } from '../../services/apiClient.js';
import {
  GPS_FALLBACK_LABEL,
  PIN_FALLBACK_LABEL,
  formatProximityDistance,
  hasValidCoordinates,
  splitHighlightSegments,
} from '../../utils/locationSearch.js';

const QUICK_LOCATIONS = [
  {
    name: 'Indore Railway Station',
    secondaryAddress: 'Chhoti Gwaltoli, Indore, Madhya Pradesh, 452001',
    lat: 22.7196,
    lon: 75.8648,
  },
  {
    name: 'Rajwada Palace, Indore',
    secondaryAddress: 'Sarafa Street, Indore City, Indore, Madhya Pradesh, 452001',
    lat: 22.7186,
    lon: 75.8577,
  },
  {
    name: 'Vijay Nagar Square, Indore',
    secondaryAddress: 'AB Road, Vijay Nagar, Indore, Madhya Pradesh, 452010',
    lat: 22.7509,
    lon: 75.8959,
  },
  {
    name: 'Pithampur Industrial Area, Dhar',
    secondaryAddress: 'Pithampur Tahsil, Dhar, Madhya Pradesh, 454775',
    lat: 22.6106,
    lon: 75.6790,
  },
  {
    name: 'Palasia Square, Indore',
    secondaryAddress: 'New Palasia, Indore, Madhya Pradesh, 452001',
    lat: 22.7244,
    lon: 75.8839,
  },
  {
    name: 'Bhanwarkuan Square, Indore',
    secondaryAddress: 'AB Road, Bhanwarkuan, Indore, Madhya Pradesh, 452014',
    lat: 22.6926,
    lon: 75.8676,
  },
];

function LocationPinIcon({ active = false }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke={active ? '#0d9488' : '#334155'}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function HighlightedText({ text, query }) {
  const segments = splitHighlightSegments(text, query);
  return (
    <>
      {segments.map((seg, i) =>
        seg.match ? (
          <mark
            key={i}
            style={{
              backgroundColor: '#ccfbf1',
              color: '#0f766e',
              fontWeight: '800',
              borderRadius: '2px',
              padding: '0 1px',
            }}
          >
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </>
  );
}

/**
 * Reusable Uber-style autocomplete suggestion list + selected-location nearby tools.
 * Handles loading, empty-result, API error, keyboard active highlight, and nearby adjustment.
 */
function LocationFieldExtras({
  fieldId,
  query,
  coords,
  fullAddress,
  suggestions,
  searching,
  searchAttempted,
  searchError,
  highlightedIndex,
  onSelectSuggestion,
  nearbyOpen,
  nearbyLoading,
  nearbyError,
  nearbyPlaces,
  onToggleNearby,
  onSelectNearby,
  onAdjustOnMap,
  presets,
  onSelectPreset,
}) {
  const showDropdown =
    !coords &&
    query.trim().length >= 3 &&
    (searching || suggestions.length > 0 || searchAttempted || Boolean(searchError));

  return (
    <div className="location-field-extras-indent">
      {/* Secondary Complete Address for Selected Location */}
      {coords && fullAddress && (
        <div
          id={`${fieldId}-secondary-address`}
          style={{
            marginTop: '0.35rem',
            fontSize: '0.76rem',
            color: 'var(--color-text-secondary)',
            lineHeight: '1.35',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.35rem',
          }}
        >
          <span style={{ color: '#059669', fontWeight: '700', flexShrink: 0 }}>✓</span>
          <span>{fullAddress}</span>
        </div>
      )}

      {/* Nearby Adjustment Actions (Adjust on map / Choose nearby location) */}
      {coords && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.45rem',
            marginTop: '0.45rem',
            alignItems: 'center',
          }}
        >
          <button
            type="button"
            id={`btn-adjust-${fieldId}-map`}
            onClick={onAdjustOnMap}
            style={{
              padding: '0.28rem 0.65rem',
              fontSize: '0.74rem',
              fontWeight: '600',
              borderRadius: '9999px',
              border: '1px solid #cbd5e1',
              backgroundColor: '#ffffff',
              color: '#0f172a',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
            }}
          >
            <span>🎯</span>
            <span>Adjust on map</span>
          </button>

          <button
            type="button"
            id={`btn-nearby-${fieldId}`}
            onClick={onToggleNearby}
            aria-expanded={nearbyOpen}
            style={{
              padding: '0.28rem 0.65rem',
              fontSize: '0.74rem',
              fontWeight: '600',
              borderRadius: '9999px',
              border: nearbyOpen ? '1px solid #0d9488' : '1px solid #cbd5e1',
              backgroundColor: nearbyOpen ? '#f0fdfa' : '#ffffff',
              color: nearbyOpen ? '#0f766e' : '#0f172a',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
            }}
          >
            <span>📍</span>
            <span>{nearbyOpen ? 'Hide nearby places' : 'Choose nearby location'}</span>
          </button>
        </div>
      )}

      {/* Nearby Places Drawer */}
      {coords && nearbyOpen && (
        <div
          id={`${fieldId}-nearby-list`}
          role="region"
          aria-label={`Nearby locations for ${fieldId}`}
          style={{
            marginTop: '0.45rem',
            backgroundColor: '#ffffff',
            border: '1px solid var(--color-brand-border-strong)',
            borderRadius: '12px',
            boxShadow: 'var(--shadow-md)',
            overflow: 'hidden',
            maxHeight: '220px',
            overflowY: 'auto',
          }}
        >
          <div
            style={{
              padding: '0.45rem 0.75rem',
              backgroundColor: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              fontSize: '0.72rem',
              fontWeight: '700',
              color: 'var(--color-text-secondary)',
              textTransform: 'uppercase',
              letterSpacing: '0.03em',
            }}
          >
            Nearby Places &amp; Landmarks
          </div>

          {nearbyLoading ? (
            <div style={{ padding: '0.65rem 0.75rem', fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
              ⏳ Finding nearby landmarks and addresses…
            </div>
          ) : nearbyError ? (
            <div style={{ padding: '0.65rem 0.75rem', fontSize: '0.78rem', color: '#dc2626' }}>
              ⚠️ {nearbyError}
            </div>
          ) : nearbyPlaces.length === 0 ? (
            <div style={{ padding: '0.65rem 0.75rem', fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
              No additional nearby places returned. Use <strong>Adjust on map</strong> to drag the pin directly.
            </div>
          ) : (
            nearbyPlaces.map((item, idx) => {
              const valid = hasValidCoordinates(item);
              const prox = formatProximityDistance(item.distanceKm);
              return (
                <button
                  key={`nearby-${fieldId}-${item.lat}-${item.lon}-${idx}`}
                  type="button"
                  disabled={!valid}
                  onClick={() => valid && onSelectNearby(item)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '0.55rem 0.75rem',
                    border: 'none',
                    borderBottom: idx < nearbyPlaces.length - 1 ? '1px solid #f1f5f9' : 'none',
                    backgroundColor: '#ffffff',
                    cursor: valid ? 'pointer' : 'not-allowed',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.6rem',
                  }}
                >
                  <span
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '9999px',
                      backgroundColor: '#f0fdfa',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      marginTop: '2px',
                    }}
                  >
                    <LocationPinIcon active />
                  </span>
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        alignItems: 'baseline',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '0.84rem',
                          fontWeight: '700',
                          color: 'var(--color-text-primary)',
                        }}
                      >
                        {item.label || item.displayName}
                      </span>
                      {prox && (
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: '600',
                            color: '#0f766e',
                            flexShrink: 0,
                          }}
                        >
                          {prox}
                        </span>
                      )}
                    </span>
                    {(item.secondaryAddress || item.displayName) && (
                      <span
                        style={{
                          display: 'block',
                          fontSize: '0.73rem',
                          color: 'var(--color-text-muted)',
                          marginTop: '0.1rem',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.secondaryAddress || item.displayName}
                      </span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Uber-Style Autocomplete Dropdown */}
      {showDropdown && (
        <div
          id={`${fieldId}-suggestions-list`}
          role="listbox"
          aria-label={`${fieldId} address suggestions`}
          style={{
            marginTop: '0.35rem',
            backgroundColor: '#ffffff',
            border: '1px solid var(--color-brand-border-strong)',
            borderRadius: '14px',
            boxShadow: '0 12px 28px -6px rgba(15, 23, 42, 0.16)',
            overflowY: 'auto',
            maxHeight: '240px',
            width: '100%',
            zIndex: 30,
            position: 'relative',
          }}
        >
          {searching && suggestions.length === 0 ? (
            <div
              role="status"
              style={{
                padding: '0.75rem 0.9rem',
                fontSize: '0.8rem',
                color: 'var(--color-text-muted)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <span>⏳</span>
              <span>Searching Indian places, landmarks &amp; PIN codes…</span>
            </div>
          ) : searchError ? (
            <div
              role="alert"
              style={{
                padding: '0.75rem 0.9rem',
                fontSize: '0.8rem',
                color: '#dc2626',
                backgroundColor: '#fef2f2',
              }}
            >
              ⚠️ {searchError}
            </div>
          ) : suggestions.length === 0 ? (
            <div
              style={{
                padding: '0.75rem 0.9rem',
                fontSize: '0.8rem',
                color: 'var(--color-text-muted)',
              }}
            >
              No matching places found for <strong>&ldquo;{query.trim()}&rdquo;</strong>. Try adding
              city name (e.g. Indore, Pithampur) or a 6-digit PIN code.
            </div>
          ) : (
            suggestions.map((item, idx) => {
              const valid = hasValidCoordinates(item);
              const isHighlighted = idx === highlightedIndex;
              const prox = formatProximityDistance(item.distanceKm);
              return (
                <button
                  key={`${fieldId}-${item.lat}-${item.lon}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  disabled={!valid}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    if (valid) onSelectSuggestion(item);
                  }}
                  onClick={() => valid && onSelectSuggestion(item)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '0.65rem 0.85rem',
                    border: 'none',
                    borderBottom: idx < suggestions.length - 1 ? '1px solid #f1f5f9' : 'none',
                    backgroundColor: isHighlighted ? '#f0fdfa' : '#ffffff',
                    cursor: valid ? 'pointer' : 'not-allowed',
                    opacity: valid ? 1 : 0.55,
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.65rem',
                    transition: 'background-color 0.12s ease',
                  }}
                >
                  <span
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '9999px',
                      backgroundColor: isHighlighted ? '#ccfbf1' : '#f1f5f9',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      marginTop: '1px',
                    }}
                  >
                    <LocationPinIcon active={isHighlighted} />
                  </span>
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'baseline',
                        gap: '0.5rem',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '0.875rem',
                          fontWeight: '700',
                          color: 'var(--color-text-primary)',
                        }}
                      >
                        <HighlightedText text={item.label || item.displayName} query={query} />
                      </span>
                      {prox && (
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: '600',
                            color: '#0f766e',
                            flexShrink: 0,
                          }}
                        >
                          {prox}
                        </span>
                      )}
                    </span>
                    {(item.secondaryAddress || item.displayName) && (
                      <span
                        style={{
                          display: 'block',
                          fontSize: '0.75rem',
                          color: 'var(--color-text-muted)',
                          marginTop: '0.15rem',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.secondaryAddress || item.displayName}
                      </span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Quick Regional Presets */}
      <div
        style={{
          display: 'flex',
          gap: '0.35rem',
          flexWrap: 'wrap',
          marginTop: '0.45rem',
          alignItems: 'center',
        }}
      >
        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-faint)', alignSelf: 'center' }}>
          Presets:
        </span>
        {presets.map((loc) => (
          <button
            key={loc.name}
            type="button"
            onClick={() => onSelectPreset(loc)}
            style={{
              padding: '0.2rem 0.55rem',
              fontSize: '0.72rem',
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--color-brand-border)',
              backgroundColor: 'var(--color-bg-subtle)',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
            }}
          >
            {loc.name.split(',')[0].split(' ').slice(0, 2).join(' ')}
          </button>
        ))}
      </div>
    </div>
  );
}

function BookingRouteStep({
  serviceType = 'RIDE',
  setServiceType,
  category = 'AUTO',
  setCategory,
  passengerCount = 1,
  setPassengerCount,
  carpoolingDetails = null,
  setCarpoolingDetails,
  intercityDetails = null,
  setIntercityDetails,
  parcelDetails,
  setParcelDetails,
  shiftingDetails,
  setShiftingDetails,
  pickupAddress,
  setPickupAddress,
  pickupCoords,
  setPickupCoords,
  destAddress,
  setDestAddress,
  destCoords,
  setDestCoords,
  pickupLandmark,
  setPickupLandmark,
  destLandmark,
  setDestLandmark,
  pickupInstructions,
  setPickupInstructions,
  onNext,
  estimates = null,
  estimating = false,
  estimateError = '',
  selectedRouteIndex = 0,
  setSelectedRouteIndex = null,
  routeGeometry = null,
  alternativeRoutes = [],
}) {
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoMessage, setGeoMessage] = useState({ text: '', type: '' });
  const [showOptionalLandmarks, setShowOptionalLandmarks] = useState(
    Boolean(pickupLandmark || destLandmark || pickupInstructions)
  );
  const [stepError, setStepError] = useState('');
  const [mapSelectionMode, setMapSelectionMode] = useState('VIEW_ONLY'); // 'VIEW_ONLY' | 'SELECT_PICKUP' | 'SELECT_DEST'
  const [pinNotice, setPinNotice] = useState(null);
  const [pickupFullAddress, setPickupFullAddress] = useState('');
  const [destFullAddress, setDestFullAddress] = useState('');

  const [pickupSuggestions, setPickupSuggestions] = useState([]);
  const [destSuggestions, setDestSuggestions] = useState([]);
  const [pickupSearching, setPickupSearching] = useState(false);
  const [destSearching, setDestSearching] = useState(false);
  const [pickupSearchAttempted, setPickupSearchAttempted] = useState(false);
  const [destSearchAttempted, setDestSearchAttempted] = useState(false);
  const [pickupSearchError, setPickupSearchError] = useState('');
  const [destSearchError, setDestSearchError] = useState('');
  const [pickupHighlightIdx, setPickupHighlightIdx] = useState(-1);
  const [destHighlightIdx, setDestHighlightIdx] = useState(-1);

  const [nearbyField, setNearbyField] = useState(null); // 'pickup' | 'dest' | null
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyError, setNearbyError] = useState('');
  const [nearbyPlaces, setNearbyPlaces] = useState([]);

  const [resolvingContinue, setResolvingContinue] = useState(false);

  const mapSectionRef = useRef(null);
  const geocodeCacheRef = useRef(new Map());

  // Debounced, abortable Nominatim Indian address search for Pickup (biased around active coords)
  useEffect(() => {
    const q = pickupAddress.trim();
    if (pickupCoords || q.length < 3) {
      return undefined;
    }

    const focusLat = destCoords?.lat ?? 22.7196;
    const focusLon = destCoords?.lon ?? 75.8577;
    const cacheKey = `pickup:${q.toLowerCase()}:${focusLat.toFixed(2)}:${focusLon.toFixed(2)}`;
    const cached = geocodeCacheRef.current.get(cacheKey);
    if (cached) {
      setPickupSuggestions(cached);
      setPickupSearchAttempted(true);
      setPickupSearchError('');
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setPickupSearching(true);
      setPickupSearchError('');
      try {
        const res = await apiClient.rides.geocode(q, {
          limit: 5,
          nearLat: focusLat,
          nearLon: focusLon,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          const results = Array.isArray(res?.data?.results)
            ? res.data.results.filter(hasValidCoordinates)
            : [];
          if (results.length > 0) {
            geocodeCacheRef.current.set(cacheKey, results);
          }
          setPickupSuggestions(results);
          setPickupSearchAttempted(true);
          setPickupHighlightIdx(results.length > 0 ? 0 : -1);
        }
      } catch (err) {
        if (!controller.signal.aborted && err?.name !== 'AbortError') {
          setPickupSuggestions([]);
          setPickupSearchError('Location search is temporarily unavailable. Check connection or pin on the map.');
        }
      } finally {
        if (!controller.signal.aborted) setPickupSearching(false);
      }
    }, 350);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [pickupAddress, pickupCoords, destCoords]);

  // Debounced, abortable Nominatim Indian address search for Destination (biased around pickup/GPS)
  useEffect(() => {
    const q = destAddress.trim();
    if (destCoords || q.length < 3) {
      return undefined;
    }

    const focusLat = pickupCoords?.lat ?? 22.7196;
    const focusLon = pickupCoords?.lon ?? 75.8577;
    const cacheKey = `dest:${q.toLowerCase()}:${focusLat.toFixed(2)}:${focusLon.toFixed(2)}`;
    const cached = geocodeCacheRef.current.get(cacheKey);
    if (cached) {
      setDestSuggestions(cached);
      setDestSearchAttempted(true);
      setDestSearchError('');
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setDestSearching(true);
      setDestSearchError('');
      try {
        const res = await apiClient.rides.geocode(q, {
          limit: 5,
          nearLat: focusLat,
          nearLon: focusLon,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          const results = Array.isArray(res?.data?.results)
            ? res.data.results.filter(hasValidCoordinates)
            : [];
          if (results.length > 0) {
            geocodeCacheRef.current.set(cacheKey, results);
          }
          setDestSuggestions(results);
          setDestSearchAttempted(true);
          setDestHighlightIdx(results.length > 0 ? 0 : -1);
        }
      } catch (err) {
        if (!controller.signal.aborted && err?.name !== 'AbortError') {
          setDestSuggestions([]);
          setDestSearchError('Location search is temporarily unavailable. Check connection or pin on the map.');
        }
      } finally {
        if (!controller.signal.aborted) setDestSearching(false);
      }
    }, 350);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [destAddress, destCoords, pickupCoords]);

  function handleSelectSuggestion(field, item) {
    if (!hasValidCoordinates(item)) return;
    if (typeof setSelectedRouteIndex === 'function') setSelectedRouteIndex(0);
    const label = item.label || item.displayName;
    const secondary = item.secondaryAddress || item.displayName || '';
    const coords = { lat: Number(item.lat), lon: Number(item.lon) };

    if (field === 'pickup') {
      setPickupAddress(label);
      setPickupFullAddress(secondary);
      setPickupCoords(coords);
      setPickupSuggestions([]);
      setPickupSearchAttempted(false);
      setPickupSearchError('');
      setPickupHighlightIdx(-1);
    } else {
      setDestAddress(label);
      setDestFullAddress(secondary);
      setDestCoords(coords);
      setDestSuggestions([]);
      setDestSearchAttempted(false);
      setDestSearchError('');
      setDestHighlightIdx(-1);
    }
    setNearbyField(null);
    setStepError('');
  }

  function handleSuggestionKeyDown(field, e) {
    const list = field === 'pickup' ? pickupSuggestions : destSuggestions;
    const idx = field === 'pickup' ? pickupHighlightIdx : destHighlightIdx;
    const setIdx = field === 'pickup' ? setPickupHighlightIdx : setDestHighlightIdx;
    if (list.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIdx((idx + 1) % list.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIdx((idx - 1 + list.length) % list.length);
    } else if (e.key === 'Enter' && idx >= 0 && list[idx]) {
      e.preventDefault();
      handleSelectSuggestion(field, list[idx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (field === 'pickup') setPickupSuggestions([]);
      else setDestSuggestions([]);
      setIdx(-1);
    }
  }

  function handleAdjustOnMap(field) {
    setMapSelectionMode(field === 'pickup' ? 'SELECT_PICKUP' : 'SELECT_DEST');
    setNearbyField(null);
    mapSectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }

  async function handleToggleNearby(field) {
    if (nearbyField === field) {
      setNearbyField(null);
      return;
    }
    const targetCoords = field === 'pickup' ? pickupCoords : destCoords;
    if (!targetCoords) return;

    setNearbyField(field);
    setNearbyLoading(true);
    setNearbyError('');
    setNearbyPlaces([]);

    try {
      const res = await apiClient.rides.nearby(targetCoords.lat, targetCoords.lon, { limit: 6 });
      const items = Array.isArray(res?.data?.results)
        ? res.data.results.filter(hasValidCoordinates)
        : [];
      setNearbyPlaces(items);
    } catch {
      setNearbyError('Unable to load nearby landmarks right now. Adjust pin directly on the map.');
    } finally {
      setNearbyLoading(false);
    }
  }

  // ── Map Click-to-Pin & Drag-to-Adjust Handler ───────────────────
  async function handleMapSelectCoords(coords, mode) {
    if (typeof setSelectedRouteIndex === 'function') setSelectedRouteIndex(0);
    const isPickup = mode === 'SELECT_PICKUP' || mode === 'DRAG_PICKUP';
    const isDest = mode === 'SELECT_DEST' || mode === 'DRAG_DEST';
    setNearbyField(null);

    if (isPickup) {
      setPickupCoords(coords);
      setPickupSuggestions([]);
      setPickupFullAddress('Resolving street address for pinned location…');
      setPinNotice({
        type: 'pickup',
        text: 'Pickup pin updated. Resolving street address…',
      });
      setStepError('');
      try {
        const rev = await apiClient.rides.reverseGeocode(coords.lat, coords.lon);
        const loc = rev?.data?.location;
        if (loc?.label) {
          setPickupAddress(loc.label);
          setPickupFullAddress(loc.secondaryAddress || loc.displayName || '');
          setPinNotice({
            type: 'pickup',
            text: `Pickup pinned at ${loc.label}.`,
          });
        } else {
          setPickupAddress(PIN_FALLBACK_LABEL);
          setPickupFullAddress('Pin placed on map; type or choose nearby place to refine');
          setPinNotice({
            type: 'pickup',
            text: PIN_FALLBACK_LABEL,
          });
        }
      } catch {
        setPickupAddress(PIN_FALLBACK_LABEL);
        setPickupFullAddress('Pin placed on map; street address lookup unavailable');
      }
    } else if (isDest) {
      setDestCoords(coords);
      setDestSuggestions([]);
      setDestFullAddress('Resolving street address for pinned location…');
      setPinNotice({
        type: 'dest',
        text: 'Destination pin updated. Resolving street address…',
      });
      setStepError('');
      try {
        const rev = await apiClient.rides.reverseGeocode(coords.lat, coords.lon);
        const loc = rev?.data?.location;
        if (loc?.label) {
          setDestAddress(loc.label);
          setDestFullAddress(loc.secondaryAddress || loc.displayName || '');
          setPinNotice({
            type: 'dest',
            text: `Destination pinned at ${loc.label}.`,
          });
        } else {
          setDestAddress(PIN_FALLBACK_LABEL);
          setDestFullAddress('Pin placed on map; type or choose nearby place to refine');
          setPinNotice({
            type: 'dest',
            text: PIN_FALLBACK_LABEL,
          });
        }
      } catch {
        setDestAddress(PIN_FALLBACK_LABEL);
        setDestFullAddress('Pin placed on map; street address lookup unavailable');
      }
    }
  }

  // ── Browser Geolocation with Reverse Geocoding ──────────────────
  function handleUseCurrentLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoMessage({
        text: 'Browser geolocation is not supported on this device.',
        type: 'error',
      });
      return;
    }

    setGeoLoading(true);
    setGeoMessage({ text: 'Detecting your current location & resolving street address…', type: 'info' });
    setStepError('');
    setNearbyField(null);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const coords = {
          lat: Number(latitude.toFixed(6)),
          lon: Number(longitude.toFixed(6)),
        };
        if (typeof setSelectedRouteIndex === 'function') setSelectedRouteIndex(0);
        setPickupCoords(coords);
        setPickupSuggestions([]);
        setPickupFullAddress('Resolving detected street address…');

        try {
          const rev = await apiClient.rides.reverseGeocode(coords.lat, coords.lon);
          const loc = rev?.data?.location;
          if (loc?.label) {
            setPickupAddress(loc.label);
            setPickupFullAddress(loc.secondaryAddress || loc.displayName || '');
            setGeoMessage({
              text: `Pickup set to ${loc.label}.`,
              type: 'success',
            });
          } else {
            setPickupAddress(GPS_FALLBACK_LABEL);
            setPickupFullAddress('GPS coordinates locked; adjust pin or choose nearby location');
            setGeoMessage({
              text: GPS_FALLBACK_LABEL,
              type: 'info',
            });
          }
        } catch {
          setPickupAddress(GPS_FALLBACK_LABEL);
          setPickupFullAddress('GPS coordinates locked; address lookup temporarily unavailable');
          setGeoMessage({
            text: GPS_FALLBACK_LABEL,
            type: 'info',
          });
        } finally {
          setGeoLoading(false);
        }
      },
      (error) => {
        setGeoLoading(false);
        let msg = 'Could not access location.';
        if (error.code === error.PERMISSION_DENIED) {
          msg = 'Location permission was denied. Please type your pickup location.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          msg = 'Location information is unavailable.';
        } else if (error.code === error.TIMEOUT) {
          msg = 'Location request timed out. Please try again.';
        }
        setGeoMessage({ text: msg, type: 'error' });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  // ── Swap pickup and destination ─────────────────────────────────
  function handleSwap() {
    if (typeof setSelectedRouteIndex === 'function') setSelectedRouteIndex(0);
    const tempAddr = pickupAddress;
    const tempFull = pickupFullAddress;
    const tempCoords = pickupCoords;
    const tempLandmark = pickupLandmark;

    setPickupAddress(destAddress);
    setPickupFullAddress(destFullAddress);
    setPickupCoords(destCoords);
    setPickupLandmark(destLandmark);

    setDestAddress(tempAddr);
    setDestFullAddress(tempFull);
    setDestCoords(tempCoords);
    setDestLandmark(tempLandmark);

    setPickupSuggestions([]);
    setDestSuggestions([]);
    setPickupSearchAttempted(false);
    setDestSearchAttempted(false);
    setNearbyField(null);
    setStepError('');
  }

  // ── Preset Selection ────────────────────────────────────────────
  function handleSelectPreset(type, loc) {
    if (typeof setSelectedRouteIndex === 'function') setSelectedRouteIndex(0);
    if (type === 'pickup') {
      setPickupAddress(loc.name);
      setPickupFullAddress(loc.secondaryAddress || '');
      setPickupCoords({ lat: loc.lat, lon: loc.lon });
      setPickupSuggestions([]);
      setPickupSearchAttempted(false);
      setPickupSearchError('');
    } else {
      setDestAddress(loc.name);
      setDestFullAddress(loc.secondaryAddress || '');
      setDestCoords({ lat: loc.lat, lon: loc.lon });
      setDestSuggestions([]);
      setDestSearchAttempted(false);
      setDestSearchError('');
    }
    setNearbyField(null);
    setStepError('');
  }

  // ── Proceed to Step 2 ───────────────────────────────────────────
  async function handleContinue(e) {
    e.preventDefault();
    if (resolvingContinue) return;

    if (!pickupAddress.trim()) {
      setStepError('Please enter a pickup location (at least 3 characters).');
      return;
    }
    if (pickupAddress.trim().length < 3 || pickupAddress.trim().length > 200) {
      setStepError('Pickup address must be between 3 and 200 characters.');
      return;
    }
    if (!destAddress.trim()) {
      setStepError('Please enter a destination (at least 3 characters).');
      return;
    }
    if (destAddress.trim().length < 3 || destAddress.trim().length > 200) {
      setStepError('Destination address must be between 3 and 200 characters.');
      return;
    }

    let resolvedPickupCoords = pickupCoords;
    let resolvedDestCoords = destCoords;

    if (!resolvedPickupCoords || !resolvedDestCoords) {
      setResolvingContinue(true);
      try {
        if (!resolvedPickupCoords) {
          const pRes = await apiClient.rides.geocode(pickupAddress.trim(), {
            limit: 1,
            nearLat: resolvedDestCoords?.lat ?? 22.7196,
            nearLon: resolvedDestCoords?.lon ?? 75.8577,
          });
          const hit = pRes?.data?.results?.[0];
          if (hasValidCoordinates(hit)) {
            resolvedPickupCoords = { lat: Number(hit.lat), lon: Number(hit.lon) };
            setPickupAddress(hit.label || hit.displayName || pickupAddress.trim());
            setPickupFullAddress(hit.secondaryAddress || hit.displayName || '');
            setPickupCoords(resolvedPickupCoords);
            setPickupSuggestions([]);
          }
        }
        if (!resolvedDestCoords) {
          const dRes = await apiClient.rides.geocode(destAddress.trim(), {
            limit: 1,
            nearLat: resolvedPickupCoords?.lat ?? 22.7196,
            nearLon: resolvedPickupCoords?.lon ?? 75.8577,
          });
          const hit = dRes?.data?.results?.[0];
          if (hasValidCoordinates(hit)) {
            resolvedDestCoords = { lat: Number(hit.lat), lon: Number(hit.lon) };
            setDestAddress(hit.label || hit.displayName || destAddress.trim());
            setDestFullAddress(hit.secondaryAddress || hit.displayName || '');
            setDestCoords(resolvedDestCoords);
            setDestSuggestions([]);
          }
        }
      } catch {
        // Handled explicitly below when coordinates remain missing
      } finally {
        setResolvingContinue(false);
      }
    }

    if (!resolvedPickupCoords) {
      setStepError('Could not verify pickup address in India. Please select a location suggestion or pin it on the map.');
      return;
    }
    if (!resolvedDestCoords) {
      setStepError('Could not verify destination address in India. Please select a location suggestion or pin it on the map.');
      return;
    }

    if (
      Math.abs(resolvedPickupCoords.lat - resolvedDestCoords.lat) < 1e-5 &&
      Math.abs(resolvedPickupCoords.lon - resolvedDestCoords.lon) < 1e-5
    ) {
      setStepError('Pickup and destination refer to the same location. Please choose a different destination.');
      return;
    }

    if (estimates?.routeUnavailable || estimateError) {
      setStepError('Route distance unavailable for these locations. Please adjust pickup or destination pins.');
      return;
    }

    if (serviceType === 'PARCEL') {
      if (!parcelDetails?.sender?.name?.trim()) {
        setStepError('Please enter sender contact name.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(String(parcelDetails?.sender?.phone || '').trim())) {
        setStepError('Sender mobile number must be a valid 10-digit Indian number.');
        return;
      }
      if (!parcelDetails?.receiver?.name?.trim()) {
        setStepError('Please enter receiver contact name.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(String(parcelDetails?.receiver?.phone || '').trim())) {
        setStepError('Receiver mobile number must be a valid 10-digit Indian number.');
        return;
      }
    }

    if (serviceType === 'ROOM_SHIFTING') {
      if (!shiftingDetails?.pickupContact?.name?.trim()) {
        setStepError('Please enter pickup contact person name.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(String(shiftingDetails?.pickupContact?.phone || '').trim())) {
        setStepError('Pickup contact mobile number must be a valid 10-digit Indian number.');
        return;
      }
      if (!shiftingDetails?.deliveryContact?.name?.trim()) {
        setStepError('Please enter delivery contact person name.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(String(shiftingDetails?.deliveryContact?.phone || '').trim())) {
        setStepError('Delivery contact mobile number must be a valid 10-digit Indian number.');
        return;
      }
    }

    if (category === 'CARPOOL') {
      if (!carpoolingDetails?.commuterCorridor?.trim()) {
        setStepError('Please enter your daily commuter corridor or route.');
        return;
      }
    }

    if (category === 'INTERCITY_CAB' || category === 'INTERCITY_LOGISTICS') {
      if (!intercityDetails?.originCity?.trim()) {
        setStepError('Please enter origin city for intercity travel.');
        return;
      }
      if (!intercityDetails?.destCity?.trim()) {
        setStepError('Please enter destination city for intercity travel.');
        return;
      }
    }

    setStepError('');
    onNext();
  }

  return (
    <div className="card-surface" style={{ padding: 'clamp(1.5rem, 4vw, 2.25rem)' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <h2
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: '1.35rem',
            fontWeight: '700',
            color: 'var(--color-text-primary)',
            marginBottom: '0.25rem',
          }}
        >
          Step 1: Set Your Route
        </h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
          Specify your pickup point and destination.
        </p>
      </div>

      {stepError && (
        <div
          role="alert"
          style={{
            padding: '0.75rem 1rem',
            backgroundColor: 'var(--color-danger-bg)',
            color: 'var(--color-danger)',
            border: '1px solid #fecaca',
            borderRadius: 'var(--radius-md)',
            fontSize: '0.85rem',
            fontWeight: '500',
            marginBottom: '1.25rem',
          }}
        >
          ⚠️ {stepError}
        </div>
      )}

      {/* ── Service Type Selector ── */}
      <div style={{ marginBottom: '1.5rem' }}>
        <label
          style={{
            display: 'block',
            fontSize: '0.8rem',
            fontWeight: '700',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            color: 'var(--color-text-secondary)',
            marginBottom: '0.5rem',
          }}
        >
          Select Service Type
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
          {[
            { id: 'RIDE', name: 'Passenger Mobility', icon: '🚗', desc: 'Cab, Auto, Bike, Scooter, E-Rickshaw, Intercity & Carpool (7 Services)' },
            { id: 'PARCEL', name: 'Hyperlocal Parcel', icon: '📦', desc: 'Bike, Scooter & E-Cart doorstep courier (3 Services)' },
            { id: 'ROOM_SHIFTING', name: 'Freight & Logistics', icon: '🚚', desc: 'Mini Truck, Pickup Truck, Goods Truck & Intercity (4 Services)' },
          ].map((s) => {
            const isSelected = serviceType === s.id;
            return (
              <button
                key={s.id}
                type="button"
                id={`service-type-tab-${s.id.toLowerCase()}`}
                onClick={() => setServiceType && setServiceType(s.id)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  border: isSelected ? '2px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                  backgroundColor: isSelected ? 'var(--color-brand-primary-light)' : '#ffffff',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.15s ease',
                  boxShadow: isSelected ? 'var(--shadow-sm)' : 'none',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                  <span style={{ fontSize: '1.25rem' }}>{s.icon}</span>
                  <span style={{ fontWeight: '700', fontSize: '0.9rem', color: isSelected ? 'var(--color-brand-primary)' : 'var(--color-text-primary)' }}>
                    {s.name}
                  </span>
                </div>
                <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>
                  {s.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Passenger Mobility Sub-Service Selectors */}
      {serviceType === 'RIDE' && (
        <div style={{ marginBottom: '1.5rem', padding: '0.85rem 1rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--color-bg-subtle)', border: '1px solid var(--color-brand-border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>
              Passenger Service Classification
            </span>
            <span style={{ fontSize: '0.72rem', color: 'var(--color-brand-primary)', fontWeight: '600' }}>
              7 Available Mobility Models
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <button
              type="button"
              id="sub-service-city-rides"
              onClick={() => setCategory && (category === 'CARPOOL' || category === 'INTERCITY_CAB' ? setCategory('AUTO') : null)}
              style={{
                padding: '0.35rem 0.75rem',
                fontSize: '0.8rem',
                borderRadius: 'var(--radius-full)',
                border: category !== 'CARPOOL' && category !== 'INTERCITY_CAB' ? '1.5px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                backgroundColor: category !== 'CARPOOL' && category !== 'INTERCITY_CAB' ? 'var(--color-brand-primary-light)' : '#ffffff',
                color: category !== 'CARPOOL' && category !== 'INTERCITY_CAB' ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
                fontWeight: category !== 'CARPOOL' && category !== 'INTERCITY_CAB' ? '700' : '500',
                cursor: 'pointer',
              }}
            >
              🚗 City Rides (Cab, Auto, Bike, Scooter, E-Rickshaw)
            </button>

            <button
              type="button"
              id="sub-service-intercity-cab"
              onClick={() => setCategory && setCategory('INTERCITY_CAB')}
              style={{
                padding: '0.35rem 0.75rem',
                fontSize: '0.8rem',
                borderRadius: 'var(--radius-full)',
                border: category === 'INTERCITY_CAB' ? '1.5px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                backgroundColor: category === 'INTERCITY_CAB' ? 'var(--color-brand-primary-light)' : '#ffffff',
                color: category === 'INTERCITY_CAB' ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
                fontWeight: category === 'INTERCITY_CAB' ? '700' : '500',
                cursor: 'pointer',
              }}
            >
              🛣️ Intercity Cab (Regional Outstation)
            </button>

            <button
              type="button"
              id="sub-service-carpool"
              onClick={() => setCategory && setCategory('CARPOOL')}
              style={{
                padding: '0.35rem 0.75rem',
                fontSize: '0.8rem',
                borderRadius: 'var(--radius-full)',
                border: category === 'CARPOOL' ? '1.5px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                backgroundColor: category === 'CARPOOL' ? 'var(--color-brand-primary-light)' : '#ffffff',
                color: category === 'CARPOOL' ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
                fontWeight: category === 'CARPOOL' ? '700' : '500',
                cursor: 'pointer',
              }}
            >
              🤝 Carpooling (Commuter Cost-Sharing)
            </button>
          </div>

          {/* Passenger count selector for standard rides */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem 0.65rem', marginTop: '0.5rem' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>Passenger Count:</span>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              {[1, 2, 3, 4].map((count) => (
                <button
                  key={count}
                  type="button"
                  id={`passenger-count-${count}`}
                  onClick={() => setPassengerCount && setPassengerCount(count)}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    border: passengerCount === count ? '1.5px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                    backgroundColor: passengerCount === count ? 'var(--color-brand-primary)' : '#ffffff',
                    color: passengerCount === count ? '#ffffff' : 'var(--color-text-primary)',
                    fontWeight: '700',
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  {count}
                </button>
              ))}
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
              ({passengerCount === 1 ? 'Solo Traveler' : `${passengerCount} Travelers`})
            </span>
          </div>
        </div>
      )}

      {/* Carpooling Service Specific Section */}
      {serviceType === 'RIDE' && category === 'CARPOOL' && carpoolingDetails && (
        <div
          id="carpooling-booking-details-card"
          style={{
            padding: '1.25rem',
            backgroundColor: '#f0fdf4',
            border: '1.5px solid #bbf7d0',
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <span style={{ fontSize: '1.35rem' }}>🤝</span>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: '700', color: '#166534', margin: 0 }}>
                Carpooling Route & Commuter Cost-Sharing
              </h3>
              <p style={{ fontSize: '0.75rem', color: '#15803d', margin: '0.15rem 0 0 0' }}>
                Shared daily commuter trips along common corridors in Indore and surrounding industrial belts.
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.85rem', marginBottom: '0.85rem' }}>
            <div>
              <label htmlFor="carpool-corridor-input" style={{ display: 'block', fontSize: '0.75rem', color: '#166534', fontWeight: '700', marginBottom: '0.25rem' }}>
                Daily Commuter Corridor / Route *
              </label>
              <input
                id="carpool-corridor-input"
                type="text"
                value={carpoolingDetails.commuterCorridor || ''}
                onChange={(e) =>
                  setCarpoolingDetails &&
                  setCarpoolingDetails((prev) => ({ ...prev, commuterCorridor: e.target.value }))
                }
                placeholder="e.g. Vijay Nagar to Pithampur Sector 1 / Super Corridor"
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #86efac',
                  backgroundColor: '#ffffff',
                }}
              />
            </div>

            <div>
              <label htmlFor="carpool-seats-select" style={{ display: 'block', fontSize: '0.75rem', color: '#166534', fontWeight: '700', marginBottom: '0.25rem' }}>
                Seats Requested (1–3) *
              </label>
              <select
                id="carpool-seats-select"
                value={carpoolingDetails.seatsRequested || 1}
                onChange={(e) =>
                  setCarpoolingDetails &&
                  setCarpoolingDetails((prev) => ({
                    ...prev,
                    seatsRequested: parseInt(e.target.value, 10) || 1,
                  }))
                }
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #86efac',
                  backgroundColor: '#ffffff',
                }}
              >
                <option value={1}>1 Seat (Single Commuter)</option>
                <option value={2}>2 Seats (Two Colleagues / Co-travelers)</option>
                <option value={3}>3 Seats (Maximum commuter group)</option>
              </select>
            </div>
          </div>

          <div
            style={{
              padding: '0.65rem 0.85rem',
              borderRadius: 'var(--radius-md)',
              backgroundColor: '#dcfce7',
              border: '1px solid #86efac',
              fontSize: '0.76rem',
              color: '#166534',
              lineHeight: 1.5,
            }}
          >
            ⚖️ <strong>Statutory Compliance Disclosure:</strong> Under the Motor Vehicle Aggregator Guidelines 2020, carpooling on MOVEX is strictly limited to non-commercial commuter cost-sharing (fuel and direct expenses capped at max ₹5/km per seat). Commercial hiring or profit generation is prohibited.
          </div>
        </div>
      )}

      {/* Intercity Cab / Intercity Logistics Specific Section */}
      {(category === 'INTERCITY_CAB' || category === 'INTERCITY_LOGISTICS') && intercityDetails && (
        <div
          id="intercity-booking-details-card"
          style={{
            padding: '1.25rem',
            backgroundColor: '#eff6ff',
            border: '1.5px solid #bfdbfe',
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <span style={{ fontSize: '1.35rem' }}>🛣️</span>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: '700', color: '#1e40af', margin: 0 }}>
                Intercity Travel & Highway Route Planning
              </h3>
              <p style={{ fontSize: '0.75rem', color: '#1d4ed8', margin: '0.15rem 0 0 0' }}>
                Connecting Indore with regional urban centers across Madhya Pradesh.
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem', marginBottom: '0.85rem' }}>
            <div>
              <label htmlFor="intercity-origin-city" style={{ display: 'block', fontSize: '0.75rem', color: '#1e40af', fontWeight: '700', marginBottom: '0.25rem' }}>
                Origin City *
              </label>
              <input
                id="intercity-origin-city"
                type="text"
                value={intercityDetails.originCity || 'Indore'}
                onChange={(e) =>
                  setIntercityDetails &&
                  setIntercityDetails((prev) => ({ ...prev, originCity: e.target.value }))
                }
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #93c5fd',
                  backgroundColor: '#ffffff',
                }}
              />
            </div>

            <div>
              <label htmlFor="intercity-dest-city" style={{ display: 'block', fontSize: '0.75rem', color: '#1e40af', fontWeight: '700', marginBottom: '0.25rem' }}>
                Destination City *
              </label>
              <select
                id="intercity-dest-city"
                value={intercityDetails.destCity || 'Bhopal'}
                onChange={(e) =>
                  setIntercityDetails &&
                  setIntercityDetails((prev) => ({ ...prev, destCity: e.target.value }))
                }
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #93c5fd',
                  backgroundColor: '#ffffff',
                }}
              >
                <option value="Bhopal">Bhopal (Approx. 195 km)</option>
                <option value="Ujjain">Ujjain (Approx. 55 km)</option>
                <option value="Dewas">Dewas (Approx. 35 km)</option>
                <option value="Omkareshwar">Omkareshwar (Approx. 80 km)</option>
                <option value="Jabalpur">Jabalpur (Approx. 505 km)</option>
                <option value="Gwalior">Gwalior (Approx. 510 km)</option>
                <option value="OTHER">Other MP Town / Highway Junction</option>
              </select>
            </div>

            <div>
              <label htmlFor="intercity-trip-type" style={{ display: 'block', fontSize: '0.75rem', color: '#1e40af', fontWeight: '700', marginBottom: '0.25rem' }}>
                Trip Type
              </label>
              <select
                id="intercity-trip-type"
                value={intercityDetails.tripType || 'ONE_WAY'}
                onChange={(e) =>
                  setIntercityDetails &&
                  setIntercityDetails((prev) => ({ ...prev, tripType: e.target.value }))
                }
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #93c5fd',
                  backgroundColor: '#ffffff',
                }}
              >
                <option value="ONE_WAY">One-Way Journey</option>
                <option value="ROUND_TRIP">Round-Trip (Same/Next Day Return)</option>
              </select>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleContinue}>
        {/* Visual Route Container */}
        <div style={{ position: 'relative', marginBottom: '1.5rem' }}>
          {/* Connecting Line */}
          <div
            aria-hidden="true"
            className="route-connecting-line"
            style={{
              position: 'absolute',
              left: '1.25rem',
              top: '1.6rem',
              bottom: '1.6rem',
              width: '2px',
              flexDirection: 'column',
              alignItems: 'center',
              pointerEvents: 'none',
              zIndex: 2,
            }}
          >
            <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: 'var(--color-success)', flexShrink: 0 }} />
            <div style={{ width: '2px', flexGrow: 1, backgroundColor: 'var(--color-brand-border-strong)', margin: '4px 0' }} />
            <div style={{ width: '10px', height: '10px', borderRadius: '2px', backgroundColor: 'var(--color-brand-dark)', flexShrink: 0 }} />
          </div>

          {/* Pickup Input */}
          <div style={{ marginBottom: '0.5rem', position: 'relative' }}>
            <label
              htmlFor="pickup-input"
              style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--color-text-secondary)',
                marginBottom: '0.25rem',
              }}
            >
              Pickup Point
            </label>
            <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
              <input
                id="pickup-input"
                type="text"
                autoComplete="off"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={!pickupCoords && pickupSuggestions.length > 0}
                aria-controls="pickup-suggestions-list"
                value={pickupAddress}
                onFocus={(e) => e.target.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })}
                onKeyDown={(e) => handleSuggestionKeyDown('pickup', e)}
                onChange={(e) => {
                  setPickupAddress(e.target.value);
                  setPickupFullAddress('');
                  setPickupCoords(null);
                  setPickupSuggestions([]);
                  setPickupSearchAttempted(false);
                  setPickupSearchError('');
                  setPickupHighlightIdx(-1);
                  setNearbyField(null);
                  if (typeof setSelectedRouteIndex === 'function') setSelectedRouteIndex(0);
                  setStepError('');
                }}
                className="route-input-pad-pickup"
                placeholder="e.g. Indore Railway Station, Rajwada or PIN code"
                style={{
                  width: '100%',
                  minHeight: '48px',
                  fontSize: '0.9375rem',
                  borderRadius: 'var(--radius-lg)',
                  border: '1px solid var(--color-brand-border-strong)',
                  backgroundColor: '#ffffff',
                }}
                required
              />
              <div style={{ position: 'absolute', right: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                {pickupAddress && (
                  <button
                    type="button"
                    aria-label="Clear pickup location"
                    onClick={() => {
                      setPickupAddress('');
                      setPickupFullAddress('');
                      setPickupCoords(null);
                      setPickupSuggestions([]);
                      setPickupSearchAttempted(false);
                      setPickupSearchError('');
                      setPickupHighlightIdx(-1);
                      setNearbyField(null);
                      if (typeof setSelectedRouteIndex === 'function') setSelectedRouteIndex(0);
                    }}
                    style={{
                      width: '28px',
                      height: '28px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: '50%',
                      border: 'none',
                      backgroundColor: 'var(--color-bg-subtle)',
                      color: 'var(--color-text-muted)',
                      cursor: 'pointer',
                      fontSize: '0.75rem',
                    }}
                  >
                    ✕
                  </button>
                )}
                <button
                  type="button"
                  id="btn-use-current-location"
                  aria-label="Use current GPS location"
                  title="Use my current location"
                  onClick={handleUseCurrentLocation}
                  disabled={geoLoading}
                  style={{
                    minHeight: '36px',
                    padding: '0.35rem 0.65rem',
                    fontSize: '0.75rem',
                    fontWeight: '600',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border)',
                    backgroundColor: geoLoading ? 'var(--color-bg-subtle)' : '#eff6ff',
                    color: 'var(--color-brand-primary)',
                    cursor: geoLoading ? 'wait' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                >
                  <span>📍</span>
                  <span>{geoLoading ? 'GPS…' : 'GPS'}</span>
                </button>
              </div>
            </div>

            <LocationFieldExtras
              fieldId="pickup"
              query={pickupAddress}
              coords={pickupCoords}
              fullAddress={pickupFullAddress}
              suggestions={pickupSuggestions}
              searching={pickupSearching}
              searchAttempted={pickupSearchAttempted}
              searchError={pickupSearchError}
              highlightedIndex={pickupHighlightIdx}
              onSelectSuggestion={(item) => handleSelectSuggestion('pickup', item)}
              nearbyOpen={nearbyField === 'pickup'}
              nearbyLoading={nearbyLoading}
              nearbyError={nearbyError}
              nearbyPlaces={nearbyPlaces}
              onToggleNearby={() => handleToggleNearby('pickup')}
              onSelectNearby={(item) => handleSelectSuggestion('pickup', item)}
              onAdjustOnMap={() => handleAdjustOnMap('pickup')}
              presets={QUICK_LOCATIONS.slice(0, 4)}
              onSelectPreset={(loc) => handleSelectPreset('pickup', loc)}
            />
          </div>

          {/* Swap Control */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingRight: '0.75rem', margin: '-0.25rem 0' }}>
            <button
              type="button"
              id="btn-swap-locations"
              aria-label="Swap pickup and destination"
              title="Swap pickup and destination"
              onClick={handleSwap}
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                border: '1px solid var(--color-brand-border-strong)',
                backgroundColor: '#ffffff',
                color: 'var(--color-text-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                boxShadow: 'var(--shadow-sm)',
                zIndex: 3,
              }}
            >
              ⇅
            </button>
          </div>

          {/* Destination Input */}
          <div>
            <label
              htmlFor="dest-input"
              style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--color-text-secondary)',
                marginBottom: '0.25rem',
              }}
            >
              Destination
            </label>
            <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
              <input
                id="dest-input"
                type="text"
                autoComplete="off"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={!destCoords && destSuggestions.length > 0}
                aria-controls="dest-suggestions-list"
                value={destAddress}
                onFocus={(e) => e.target.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })}
                onKeyDown={(e) => handleSuggestionKeyDown('dest', e)}
                onChange={(e) => {
                  setDestAddress(e.target.value);
                  setDestFullAddress('');
                  setDestCoords(null);
                  setDestSuggestions([]);
                  setDestSearchAttempted(false);
                  setDestSearchError('');
                  setDestHighlightIdx(-1);
                  setNearbyField(null);
                  if (typeof setSelectedRouteIndex === 'function') setSelectedRouteIndex(0);
                  setStepError('');
                }}
                className="route-input-pad-dest"
                placeholder="e.g. Vijay Nagar Square, Palasia or Pithampur"
                style={{
                  width: '100%',
                  minHeight: '48px',
                  fontSize: '0.9375rem',
                  borderRadius: 'var(--radius-lg)',
                  border: '1px solid var(--color-brand-border-strong)',
                  backgroundColor: '#ffffff',
                }}
                required
              />
              {destAddress && (
                <button
                  type="button"
                  aria-label="Clear destination"
                  onClick={() => {
                    setDestAddress('');
                    setDestFullAddress('');
                    setDestCoords(null);
                    setDestSuggestions([]);
                    setDestSearchAttempted(false);
                    setDestSearchError('');
                    setDestHighlightIdx(-1);
                    setNearbyField(null);
                    if (typeof setSelectedRouteIndex === 'function') setSelectedRouteIndex(0);
                  }}
                  style={{
                    position: 'absolute',
                    right: '0.75rem',
                    width: '28px',
                    height: '28px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '50%',
                    border: 'none',
                    backgroundColor: 'var(--color-bg-subtle)',
                    color: 'var(--color-text-muted)',
                    cursor: 'pointer',
                    fontSize: '0.75rem',
                  }}
                >
                  ✕
                </button>
              )}
            </div>

            <LocationFieldExtras
              fieldId="dest"
              query={destAddress}
              coords={destCoords}
              fullAddress={destFullAddress}
              suggestions={destSuggestions}
              searching={destSearching}
              searchAttempted={destSearchAttempted}
              searchError={destSearchError}
              highlightedIndex={destHighlightIdx}
              onSelectSuggestion={(item) => handleSelectSuggestion('dest', item)}
              nearbyOpen={nearbyField === 'dest'}
              nearbyLoading={nearbyLoading}
              nearbyError={nearbyError}
              nearbyPlaces={nearbyPlaces}
              onToggleNearby={() => handleToggleNearby('dest')}
              onSelectNearby={(item) => handleSelectSuggestion('dest', item)}
              onAdjustOnMap={() => handleAdjustOnMap('dest')}
              presets={QUICK_LOCATIONS.slice(2, 6)}
              onSelectPreset={(loc) => handleSelectPreset('dest', loc)}
            />
          </div>
        </div>

        {/* Geolocation Message */}
        {geoMessage.text && (
          <div
            role="status"
            style={{
              padding: '0.5rem 0.75rem',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.8rem',
              marginBottom: '1rem',
              backgroundColor: geoMessage.type === 'error' ? 'var(--color-danger-bg)' : geoMessage.type === 'success' ? 'var(--color-success-bg)' : '#eff6ff',
              color: geoMessage.type === 'error' ? 'var(--color-danger)' : geoMessage.type === 'success' ? 'var(--color-success)' : 'var(--color-brand-primary)',
              border: `1px solid ${geoMessage.type === 'error' ? '#fecaca' : geoMessage.type === 'success' ? '#a7f3d0' : '#bfdbfe'}`,
            }}
          >
            {geoMessage.text}
          </div>
        )}

        {/* Interactive Route Preview & Click-to-Pin Map (Phase 9.4) */}
        <div ref={mapSectionRef} style={{ marginBottom: '1.5rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
              marginBottom: '0.5rem',
            }}
          >
            <div>
              <span
                style={{
                  fontSize: '0.8rem',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  color: 'var(--color-text-secondary)',
                }}
              >
                Interactive Route Map
              </span>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.1rem' }}>
                {mapSelectionMode === 'VIEW_ONLY'
                  ? 'Map navigation only. Clicks will not move pins.'
                  : mapSelectionMode === 'SELECT_PICKUP'
                  ? 'Click map to place Green Pickup Pin (P).'
                  : 'Click map to place Red Destination Pin (D).'}
              </div>
            </div>

            {/* Selection Mode Controls */}
            <div
              role="group"
              aria-label="Map pin selection mode"
              style={{
                display: 'inline-flex',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-bg-subtle)',
                padding: '2px',
                border: '1px solid var(--color-brand-border)',
                gap: '2px',
              }}
            >
              <button
                type="button"
                id="map-mode-view-only"
                aria-pressed={mapSelectionMode === 'VIEW_ONLY'}
                onClick={() => setMapSelectionMode('VIEW_ONLY')}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.72rem',
                  fontWeight: mapSelectionMode === 'VIEW_ONLY' ? '700' : '500',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  backgroundColor: mapSelectionMode === 'VIEW_ONLY' ? '#ffffff' : 'transparent',
                  color: mapSelectionMode === 'VIEW_ONLY' ? 'var(--color-text-primary)' : 'var(--color-text-muted)',
                  boxShadow: mapSelectionMode === 'VIEW_ONLY' ? 'var(--shadow-sm)' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                <span>👁️</span>
                <span>View Only</span>
              </button>

              <button
                type="button"
                id="map-mode-select-pickup"
                aria-pressed={mapSelectionMode === 'SELECT_PICKUP'}
                onClick={() => setMapSelectionMode('SELECT_PICKUP')}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.72rem',
                  fontWeight: mapSelectionMode === 'SELECT_PICKUP' ? '700' : '500',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  backgroundColor: mapSelectionMode === 'SELECT_PICKUP' ? '#ecfdf5' : 'transparent',
                  color: mapSelectionMode === 'SELECT_PICKUP' ? '#059669' : 'var(--color-text-muted)',
                  boxShadow: mapSelectionMode === 'SELECT_PICKUP' ? 'var(--shadow-sm)' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                <span>🟢</span>
                <span>Select Pickup</span>
              </button>

              <button
                type="button"
                id="map-mode-select-dest"
                aria-pressed={mapSelectionMode === 'SELECT_DEST'}
                onClick={() => setMapSelectionMode('SELECT_DEST')}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.72rem',
                  fontWeight: mapSelectionMode === 'SELECT_DEST' ? '700' : '500',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  backgroundColor: mapSelectionMode === 'SELECT_DEST' ? '#fef2f2' : 'transparent',
                  color: mapSelectionMode === 'SELECT_DEST' ? '#dc2626' : 'var(--color-text-muted)',
                  boxShadow: mapSelectionMode === 'SELECT_DEST' ? 'var(--shadow-sm)' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                <span>🔴</span>
                <span>Select Destination</span>
              </button>
            </div>
          </div>

          {/* Pin Notice / Address Confirmation Banner */}
          {pinNotice && (
            <div
              role="status"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '0.45rem 0.75rem',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.78rem',
                marginBottom: '0.65rem',
                backgroundColor: pinNotice.type === 'pickup' ? '#ecfdf5' : '#fef2f2',
                color: pinNotice.type === 'pickup' ? '#065f46' : '#991b1b',
                border: `1px solid ${pinNotice.type === 'pickup' ? '#a7f3d0' : '#fecaca'}`,
              }}
            >
              <span>📍 {pinNotice.text}</span>
              <button
                type="button"
                onClick={() => setPinNotice(null)}
                aria-label="Dismiss notice"
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.75rem',
                  color: 'inherit',
                  fontWeight: '700',
                  marginLeft: '0.5rem',
                }}
              >
                ✕
              </button>
            </div>
          )}

          <BookingMapView
            pickupCoords={pickupCoords}
            destCoords={destCoords}
            routeGeometry={routeGeometry || estimates?.geometry || null}
            alternativeRoutes={alternativeRoutes}
            selectedRouteIndex={selectedRouteIndex}
            routeUnavailable={Boolean(estimates?.routeUnavailable || estimateError)}
            estimates={estimates}
            isRouteStale={Boolean(
              estimating ||
              mapSelectionMode !== 'VIEW_ONLY' ||
              (estimates?.pickup?.address && pickupAddress.trim() !== estimates.pickup.address.trim()) ||
              (estimates?.destination?.address && destAddress.trim() !== estimates.destination.address.trim())
            )}
            selectionMode={mapSelectionMode}
            onSelectCoords={handleMapSelectCoords}
            height="responsive"
          />

          {/* Live Road Route Distance, Travel Time & Alternative Routes Summary */}
          {estimating && pickupAddress.trim() && destAddress.trim() && (
            <div
              id="route-distance-loading"
              role="status"
              style={{
                marginTop: '0.75rem',
                padding: '0.65rem 0.85rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                fontSize: '0.8rem',
                color: '#1e40af',
                fontWeight: '600',
              }}
            >
              ⏳ Calculating road route distance and travel time via OSRM…
            </div>
          )}

          {!estimating && (estimates?.routeUnavailable || estimateError) && (
            <div
              id="route-distance-unavailable"
              role="alert"
              style={{
                marginTop: '0.75rem',
                padding: '0.75rem 0.9rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                fontSize: '0.82rem',
                color: '#991b1b',
              }}
            >
              <strong>Route distance unavailable</strong> —{' '}
              {estimateError || estimates?.note || 'Unable to resolve a road-network route between the selected locations.'}
            </div>
          )}

          {!estimating && estimates && !estimates.routeUnavailable && estimates.estimatedDistance != null && (
            <div
              id="route-distance-summary-card"
              style={{
                marginTop: '0.75rem',
                padding: '0.85rem 1rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: '#f8fafc',
                border: '1px solid var(--color-brand-border-strong)',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--color-text-muted)' }}>
                    {estimates.distanceLabel || 'Estimated road distance'} ({estimates.routingProvider || 'OSRM'})
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.85rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                    <span id="route-summary-km" style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', fontWeight: '800', color: 'var(--color-brand-dark)' }}>
                      {estimates.estimatedDistance} km
                    </span>
                    {estimates.estimatedDuration != null && (
                      <span id="route-summary-duration" style={{ fontSize: '0.9rem', fontWeight: '700', color: 'var(--color-brand-primary)' }}>
                        ~{estimates.estimatedDuration} mins est. travel time
                      </span>
                    )}
                  </div>
                </div>
                {estimates.routeSummary && (
                  <span style={{ fontSize: '0.75rem', fontWeight: '600', color: 'var(--color-text-secondary)', backgroundColor: '#ffffff', padding: '0.25rem 0.6rem', borderRadius: 'var(--radius-full)', border: '1px solid var(--color-brand-border)' }}>
                    🛣️ {estimates.routeSummary}
                  </span>
                )}
              </div>

              <div style={{ marginTop: '0.4rem', fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                Drag P or D pins on the map to adjust coordinates. Confirmed travelled distance is finalized upon trip completion.
              </div>

              {Array.isArray(alternativeRoutes) && alternativeRoutes.length > 1 && typeof setSelectedRouteIndex === 'function' && (
                <div style={{ marginTop: '0.65rem', paddingTop: '0.6rem', borderTop: '1px solid var(--color-brand-border)' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--color-text-secondary)', marginBottom: '0.35rem' }}>
                    Available Road Routes ({alternativeRoutes.length}):
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                    {alternativeRoutes.map((routeOpt, idx) => {
                      const active = idx === selectedRouteIndex;
                      return (
                        <button
                          key={`alt-route-${idx}`}
                          type="button"
                          onClick={() => setSelectedRouteIndex(idx)}
                          style={{
                            padding: '0.35rem 0.7rem',
                            fontSize: '0.75rem',
                            fontWeight: active ? '700' : '600',
                            borderRadius: 'var(--radius-md)',
                            border: active ? '1.5px solid #2563eb' : '1px solid var(--color-brand-border-strong)',
                            backgroundColor: active ? '#eff6ff' : '#ffffff',
                            color: active ? '#1e40af' : 'var(--color-text-secondary)',
                            cursor: 'pointer',
                          }}
                        >
                          Route {idx + 1}: {routeOpt.distanceKm} km • {routeOpt.durationMinutes} min
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Optional Local Landmark References (Expandable) */}
        <div
          id="local-reference-section"
          style={{
            marginBottom: '1.75rem',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-brand-border)',
            overflow: 'hidden',
          }}
        >
          <button
            type="button"
            onClick={() => setShowOptionalLandmarks(!showOptionalLandmarks)}
            style={{
              width: '100%',
              padding: '0.75rem 1rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              backgroundColor: 'var(--color-bg-subtle)',
              border: 'none',
              cursor: 'pointer',
              textAlign: 'left',
              fontWeight: '600',
              fontSize: '0.85rem',
              color: 'var(--color-text-primary)',
            }}
          >
            <span>🏛️ Local Landmarks & Instructions (Optional)</span>
            <span>{showOptionalLandmarks ? '▲ Hide' : '▼ Add Landmarks'}</span>
          </button>

          {showOptionalLandmarks && (
            <div style={{ padding: '1rem', backgroundColor: '#ffffff' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <div>
                  <label htmlFor="pickup-landmark-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                    Pickup Landmark
                  </label>
                  <input
                    id="pickup-landmark-input"
                    type="text"
                    value={pickupLandmark}
                    maxLength={150}
                    onChange={(e) => setPickupLandmark(e.target.value)}
                    placeholder="e.g. Near Metro Gate 2 / Gram Panchayat Bhavan"
                    style={{
                      width: '100%',
                      padding: '0.55rem 0.75rem',
                      fontSize: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border-strong)',
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="dest-landmark-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                    Destination Landmark
                  </label>
                  <input
                    id="dest-landmark-input"
                    type="text"
                    value={destLandmark}
                    maxLength={150}
                    onChange={(e) => setDestLandmark(e.target.value)}
                    placeholder="e.g. Near Main Hospital / Toll Booth"
                    style={{
                      width: '100%',
                      padding: '0.55rem 0.75rem',
                      fontSize: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border-strong)',
                    }}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="pickup-instructions-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  Pickup Guidance / Driver Instructions
                </label>
                <input
                  id="pickup-instructions-input"
                  type="text"
                  value={pickupInstructions}
                  maxLength={250}
                  onChange={(e) => setPickupInstructions(e.target.value)}
                  placeholder="e.g. Wait near building gate, call on reaching"
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border-strong)',
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* ── Parcel Delivery Form Section ── */}
        {serviceType === 'PARCEL' && parcelDetails && (
          <div
            id="parcel-booking-details-card"
            style={{
              padding: '1.25rem',
              backgroundColor: 'var(--color-bg-subtle)',
              border: '1.5px solid var(--color-brand-border)',
              borderRadius: 'var(--radius-lg)',
              marginBottom: '1.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              <span style={{ fontSize: '1.35rem' }}>📦</span>
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: '700', color: 'var(--color-text-primary)', margin: 0 }}>
                  Parcel Contact & Package Details
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', margin: '0.15rem 0 0 0' }}>
                  Sender and receiver phone numbers will be shared exclusively with your assigned delivery driver.
                </p>
              </div>
            </div>

            {/* Contacts Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
              {/* Sender Block */}
              <div style={{ padding: '0.85rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-brand-primary)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                  📤 Sender (Pickup Contact)
                </div>
                <div style={{ marginBottom: '0.65rem' }}>
                  <label htmlFor="parcel-sender-name" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem' }}>
                    Sender Name *
                  </label>
                  <input
                    id="parcel-sender-name"
                    type="text"
                    required
                    value={parcelDetails.sender?.name || ''}
                    onChange={(e) =>
                      setParcelDetails((prev) => ({
                        ...prev,
                        sender: { ...prev.sender, name: e.target.value },
                      }))
                    }
                    placeholder="Full Name"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      fontSize: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border-strong)',
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="parcel-sender-phone" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem' }}>
                    Sender Mobile (10-digit) *
                  </label>
                  <input
                    id="parcel-sender-phone"
                    type="tel"
                    required
                    maxLength={10}
                    value={parcelDetails.sender?.phone || ''}
                    onChange={(e) =>
                      setParcelDetails((prev) => ({
                        ...prev,
                        sender: { ...prev.sender, phone: e.target.value.replace(/\D/g, '') },
                      }))
                    }
                    placeholder="e.g. 9876543210"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      fontSize: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border-strong)',
                    }}
                  />
                </div>
              </div>

              {/* Receiver Block */}
              <div style={{ padding: '0.85rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-brand-secondary)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                  📥 Receiver (Drop Contact)
                </div>
                <div style={{ marginBottom: '0.65rem' }}>
                  <label htmlFor="parcel-receiver-name" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem' }}>
                    Receiver Name *
                  </label>
                  <input
                    id="parcel-receiver-name"
                    type="text"
                    required
                    value={parcelDetails.receiver?.name || ''}
                    onChange={(e) =>
                      setParcelDetails((prev) => ({
                        ...prev,
                        receiver: { ...prev.receiver, name: e.target.value },
                      }))
                    }
                    placeholder="Full Name"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      fontSize: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border-strong)',
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="parcel-receiver-phone" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem' }}>
                    Receiver Mobile (10-digit) *
                  </label>
                  <input
                    id="parcel-receiver-phone"
                    type="tel"
                    required
                    maxLength={10}
                    value={parcelDetails.receiver?.phone || ''}
                    onChange={(e) =>
                      setParcelDetails((prev) => ({
                        ...prev,
                        receiver: { ...prev.receiver, phone: e.target.value.replace(/\D/g, '') },
                      }))
                    }
                    placeholder="e.g. 9123456789"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      fontSize: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-brand-border-strong)',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Package Specifications Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem', marginBottom: '1rem' }}>
              <div>
                <label htmlFor="parcel-category-select" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  Parcel Category
                </label>
                <select
                  id="parcel-category-select"
                  value={parcelDetails.parcelCategory || 'OTHER'}
                  onChange={(e) =>
                    setParcelDetails((prev) => ({ ...prev, parcelCategory: e.target.value }))
                  }
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border-strong)',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <option value="DOCUMENTS">📄 Documents & Papers</option>
                  <option value="ELECTRONICS">💻 Electronics & Gadgets</option>
                  <option value="FOOD_GROCERY">🍱 Food & Grocery</option>
                  <option value="CLOTHING">👕 Clothing & Apparel</option>
                  <option value="FRAGILE">⚠️ Fragile Item</option>
                  <option value="OTHER">📦 General Parcel / Other</option>
                </select>
              </div>

              <div>
                <label htmlFor="parcel-weight-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  Weight (approx. kg)
                </label>
                <input
                  id="parcel-weight-input"
                  type="number"
                  min="0.1"
                  max="500"
                  step="0.1"
                  value={parcelDetails.weightKg || ''}
                  onChange={(e) =>
                    setParcelDetails((prev) => ({ ...prev, weightKg: parseFloat(e.target.value) || 1 }))
                  }
                  placeholder="e.g. 2.5"
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border-strong)',
                  }}
                />
              </div>

              <div>
                <label htmlFor="parcel-dimensions-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  Dimensions (L × W × H)
                </label>
                <input
                  id="parcel-dimensions-input"
                  type="text"
                  maxLength={100}
                  value={parcelDetails.dimensions || ''}
                  onChange={(e) =>
                    setParcelDetails((prev) => ({ ...prev, dimensions: e.target.value }))
                  }
                  placeholder="e.g. 30x20x15 cm"
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border-strong)',
                  }}
                />
              </div>
            </div>

            {/* Fragile & Dual-PIN Protections */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
              <input
                id="parcel-fragile-checkbox"
                type="checkbox"
                checked={Boolean(parcelDetails.isFragile || parcelDetails.parcelCategory === 'FRAGILE')}
                onChange={(e) =>
                  setParcelDetails((prev) => ({ ...prev, isFragile: e.target.checked }))
                }
              />
              <label htmlFor="parcel-fragile-checkbox" style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
                ⚠️ Fragile Item — Requires delicate upright handling
              </label>
            </div>

            <div
              style={{
                padding: '0.65rem 0.85rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                fontSize: '0.76rem',
                color: '#1e40af',
                marginBottom: '1rem',
                lineHeight: 1.5,
              }}
            >
              🔒 <strong>Dual-PIN Delivery Chain of Custody:</strong> For tamper-proof parcel security, a 4-digit pickup PIN is verified with the sender upon handover, and a 4-digit drop OTP is confirmed with the recipient prior to package release.
            </div>

            <div>
              <label htmlFor="parcel-instructions-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                Delivery Instructions (Optional)
              </label>
              <input
                id="parcel-instructions-input"
                type="text"
                maxLength={500}
                value={parcelDetails.deliveryInstructions || ''}
                onChange={(e) =>
                  setParcelDetails((prev) => ({ ...prev, deliveryInstructions: e.target.value }))
                }
                placeholder="e.g. Leave with security desk, call receiver on arrival, fragile package"
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-brand-border-strong)',
                }}
              />
            </div>
          </div>
        )}

        {/* ── Room Shifting Form Section ── */}
        {serviceType === 'ROOM_SHIFTING' && shiftingDetails && (
          <div
            id="room-shifting-details-card"
            style={{
              padding: '1.25rem',
              backgroundColor: 'var(--color-bg-subtle)',
              border: '1.5px solid var(--color-brand-border)',
              borderRadius: 'var(--radius-lg)',
              marginBottom: '1.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              <span style={{ fontSize: '1.35rem' }}>🚚</span>
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: '700', color: 'var(--color-text-primary)', margin: 0 }}>
                  Room Shifting Logistics & Floor Details
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', margin: '0.15rem 0 0 0' }}>
                  Dedicated MOVEX Mini Truck service for safe household relocation and freight transport.
                </p>
              </div>
            </div>

            {/* Shifting Configuration Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
              <div>
                <label htmlFor="shifting-type-select" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  House / Shifting Size *
                </label>
                <select
                  id="shifting-type-select"
                  value={shiftingDetails.shiftingType || '1_BHK'}
                  onChange={(e) =>
                    setShiftingDetails((prev) => ({ ...prev, shiftingType: e.target.value }))
                  }
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border-strong)',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <option value="1_RK">1 RK (Single Room)</option>
                  <option value="1_BHK">1 BHK Apartment</option>
                  <option value="2_BHK">2 BHK Apartment</option>
                  <option value="3_BHK">3 BHK / Independent House</option>
                  <option value="COMMERCIAL_CARGO">Commercial Wholesale Cargo</option>
                  <option value="HEAVY_FREIGHT">Industrial Machinery & Freight</option>
                  <option value="FEW_ITEMS">Few Large Household Items</option>
                </select>
              </div>

              {/* Labor Helpers Selector */}
              <div>
                <label htmlFor="shifting-helpers-select" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  Labor Helpers Needed
                </label>
                <select
                  id="shifting-helpers-select"
                  value={shiftingDetails.laborHelpersCount || 0}
                  onChange={(e) =>
                    setShiftingDetails((prev) => ({ ...prev, laborHelpersCount: parseInt(e.target.value, 10) || 0 }))
                  }
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border-strong)',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <option value={0}>0 Helpers (Driver Only, Self-Loading)</option>
                  <option value={1}>1 Helper (Loading Assistance)</option>
                  <option value={2}>2 Helpers (Recommended for 1/2 BHK)</option>
                  <option value={4}>4 Helpers (Full Shifting Crew)</option>
                </select>
              </div>

              {/* E-Way Bill Number Input */}
              <div>
                <label htmlFor="shifting-eway-bill" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                  E-Way Bill Number (Consignments &gt; ₹50,000)
                </label>
                <input
                  id="shifting-eway-bill"
                  type="text"
                  maxLength={16}
                  value={shiftingDetails.ewayBillNumber || ''}
                  onChange={(e) =>
                    setShiftingDetails((prev) => ({ ...prev, ewayBillNumber: e.target.value }))
                  }
                  placeholder="e.g. 121000123456"
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-brand-border-strong)',
                    backgroundColor: '#ffffff',
                  }}
                />
              </div>

              {/* Floor and Lift at Pickup */}
              <div style={{ padding: '0.75rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--color-brand-primary)', marginBottom: '0.4rem' }}>
                  Pickup Floor & Lift
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{ flex: 1 }}>
                    <label htmlFor="pickup-floor-input" style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', display: 'block' }}>Floor</label>
                    <input
                      id="pickup-floor-input"
                      type="number"
                      min="0"
                      max="50"
                      value={shiftingDetails.pickupFloor ?? 0}
                      onChange={(e) =>
                        setShiftingDetails((prev) => ({ ...prev, pickupFloor: parseInt(e.target.value, 10) || 0 }))
                      }
                      style={{ width: '100%', padding: '0.35rem 0.5rem', fontSize: '0.82rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-brand-border-strong)' }}
                    />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', cursor: 'pointer', marginTop: '1rem' }}>
                    <input
                      id="pickup-has-lift-checkbox"
                      type="checkbox"
                      checked={Boolean(shiftingDetails.pickupHasLift)}
                      onChange={(e) =>
                        setShiftingDetails((prev) => ({ ...prev, pickupHasLift: e.target.checked }))
                      }
                    />
                    <span>Lift Available</span>
                  </label>
                </div>
              </div>

              {/* Floor and Lift at Delivery */}
              <div style={{ padding: '0.75rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--color-brand-secondary)', marginBottom: '0.4rem' }}>
                  Delivery Floor & Lift
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{ flex: 1 }}>
                    <label htmlFor="delivery-floor-input" style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', display: 'block' }}>Floor</label>
                    <input
                      id="delivery-floor-input"
                      type="number"
                      min="0"
                      max="50"
                      value={shiftingDetails.deliveryFloor ?? 0}
                      onChange={(e) =>
                        setShiftingDetails((prev) => ({ ...prev, deliveryFloor: parseInt(e.target.value, 10) || 0 }))
                      }
                      style={{ width: '100%', padding: '0.35rem 0.5rem', fontSize: '0.82rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-brand-border-strong)' }}
                    />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', cursor: 'pointer', marginTop: '1rem' }}>
                    <input
                      id="delivery-has-lift-checkbox"
                      type="checkbox"
                      checked={Boolean(shiftingDetails.deliveryHasLift)}
                      onChange={(e) =>
                        setShiftingDetails((prev) => ({ ...prev, deliveryHasLift: e.target.checked }))
                      }
                    />
                    <span>Lift Available</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Contacts Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
              <div style={{ padding: '0.85rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-brand-primary)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                  Pickup Person Contact *
                </div>
                <div style={{ marginBottom: '0.5rem' }}>
                  <input
                    id="shifting-pickup-contact-name"
                    type="text"
                    required
                    value={shiftingDetails.pickupContact?.name || ''}
                    onChange={(e) =>
                      setShiftingDetails((prev) => ({
                        ...prev,
                        pickupContact: { ...prev.pickupContact, name: e.target.value },
                      }))
                    }
                    placeholder="Contact Name"
                    style={{ width: '100%', padding: '0.45rem 0.65rem', fontSize: '0.85rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-brand-border-strong)' }}
                  />
                </div>
                <div>
                  <input
                    id="shifting-pickup-contact-phone"
                    type="tel"
                    required
                    maxLength={10}
                    value={shiftingDetails.pickupContact?.phone || ''}
                    onChange={(e) =>
                      setShiftingDetails((prev) => ({
                        ...prev,
                        pickupContact: { ...prev.pickupContact, phone: e.target.value.replace(/\D/g, '') },
                      }))
                    }
                    placeholder="10-digit Mobile Number"
                    style={{ width: '100%', padding: '0.45rem 0.65rem', fontSize: '0.85rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-brand-border-strong)' }}
                  />
                </div>
              </div>

              <div style={{ padding: '0.85rem', backgroundColor: '#ffffff', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-brand-border)' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-brand-secondary)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                  Delivery Person Contact *
                </div>
                <div style={{ marginBottom: '0.5rem' }}>
                  <input
                    id="shifting-delivery-contact-name"
                    type="text"
                    required
                    value={shiftingDetails.deliveryContact?.name || ''}
                    onChange={(e) =>
                      setShiftingDetails((prev) => ({
                        ...prev,
                        deliveryContact: { ...prev.deliveryContact, name: e.target.value },
                      }))
                    }
                    placeholder="Contact Name"
                    style={{ width: '100%', padding: '0.45rem 0.65rem', fontSize: '0.85rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-brand-border-strong)' }}
                  />
                </div>
                <div>
                  <input
                    id="shifting-delivery-contact-phone"
                    type="tel"
                    required
                    maxLength={10}
                    value={shiftingDetails.deliveryContact?.phone || ''}
                    onChange={(e) =>
                      setShiftingDetails((prev) => ({
                        ...prev,
                        deliveryContact: { ...prev.deliveryContact, phone: e.target.value.replace(/\D/g, '') },
                      }))
                    }
                    placeholder="10-digit Mobile Number"
                    style={{ width: '100%', padding: '0.45rem 0.65rem', fontSize: '0.85rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-brand-border-strong)' }}
                  />
                </div>
              </div>
            </div>

            {/* Items Checklist Tags */}
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-text-secondary)', marginBottom: '0.4rem' }}>
                Major Furniture & Household Items (Select all that apply)
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {[
                  'Double Bed & Mattress',
                  'Single Bed',
                  'Wardrobe / Almirah',
                  'Sofa Set (3+1+1)',
                  'Dining Table & Chairs',
                  'Refrigerator',
                  'Washing Machine',
                  'Television & TV Unit',
                  'Study Table & Chair',
                  'Kitchen Boxes / Utensils',
                  'Clothing & Luggage Cartons',
                ].map((item) => {
                  const isChecked = shiftingDetails.itemsChecklist?.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        setShiftingDetails((prev) => {
                          const list = prev.itemsChecklist || [];
                          const updated = isChecked
                            ? list.filter((i) => i !== item)
                            : [...list, item];
                          return { ...prev, itemsChecklist: updated };
                        });
                      }}
                      style={{
                        padding: '0.35rem 0.65rem',
                        fontSize: '0.75rem',
                        borderRadius: 'var(--radius-full)',
                        border: isChecked ? '1.5px solid var(--color-brand-primary)' : '1px solid var(--color-brand-border)',
                        backgroundColor: isChecked ? 'var(--color-brand-primary-light)' : '#ffffff',
                        color: isChecked ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
                        fontWeight: isChecked ? '700' : '500',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {isChecked ? '✓ ' : '+ '}
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Special Instructions */}
            <div>
              <label htmlFor="shifting-instructions-input" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.25rem' }}>
                Special Handling Instructions / Notes
              </label>
              <input
                id="shifting-instructions-input"
                type="text"
                maxLength={500}
                value={shiftingDetails.customerInstructions || ''}
                onChange={(e) =>
                  setShiftingDetails((prev) => ({ ...prev, customerInstructions: e.target.value }))
                }
                placeholder="e.g. Fragile glass dining table, extra care for refrigerator, narrow staircase at pickup"
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-brand-border-strong)',
                }}
              />
            </div>
          </div>
        )}

        {/* Action Button */}
        <button
          type="submit"
          id="btn-next-to-vehicles"
          className="btn-primary"
          disabled={resolvingContinue}
          style={{ width: '100%', minHeight: '48px', fontSize: '1rem', fontWeight: '700' }}
        >
          <span>{resolvingContinue ? 'Verifying Road Route…' : 'Next: Choose Vehicle & View Fares'}</span>
          <span>→</span>
        </button>
      </form>
    </div>
  );
}

export default BookingRouteStep;

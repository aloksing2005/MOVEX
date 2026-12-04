/**
 * MOVEX — Indian Address & Location Geocoding Service
 *
 * Uses OpenStreetMap Nominatim (no API key required) to resolve Indian addresses,
 * localities, landmarks, and 6-digit PIN codes with regional preference around
 * Indore, Pithampur, Dewas, Mhow, and Ujjain (Madhya Pradesh), as well as
 * nationwide intercity corridors.
 *
 * Includes query quality validation, India geographic bounds enforcement,
 * polite User-Agent headers, timeout capping, and in-memory TTL caching so
 * incomplete or malformed queries fail cleanly without misleading coordinates.
 */

import { config } from '../config/env.js';

export const DEFAULT_GEOCODING_TIMEOUT_MS = 7000;
export const MAX_GEOCODING_TIMEOUT_MS = 10000;

// Indore & Pithampur corridor viewbox: [minLon, maxLat, maxLon, minLat]
const INDORE_PITHAMPUR_VIEWBOX = '75.35,23.10,76.35,22.35';

// India bounding box (safety guard preventing unrelated global false positives)
const INDIA_BOUNDS = {
  minLat: 6.0,
  maxLat: 38.0,
  minLon: 68.0,
  maxLon: 98.0,
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const NOMINATIM_MIN_INTERVAL_MS = 1050;
const geocodeCache = new Map();
let lastNominatimRequestAt = 0;
let nominatimQueue = Promise.resolve();

function waitForNominatimSlot() {
  const scheduled = nominatimQueue.then(async () => {
    const elapsed = Date.now() - lastNominatimRequestAt;
    const waitMs = Math.max(0, NOMINATIM_MIN_INTERVAL_MS - elapsed);
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastNominatimRequestAt = Date.now();
  });
  nominatimQueue = scheduled.catch(() => {});
  return scheduled;
}

function getCached(key) {
  const entry = geocodeCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    geocodeCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value) {
  if (geocodeCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = geocodeCache.keys().next().value;
    if (oldestKey !== undefined) geocodeCache.delete(oldestKey);
  }
  geocodeCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

export function clearGeocodingCache() {
  geocodeCache.clear();
}

/**
 * Validates Nominatim base URL (`http:` or `https:` only).
 */
export function validateGeocodingBaseUrl(rawUrl) {
  if (rawUrl === undefined || rawUrl === null || typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { valid: false, url: null, reason: 'GEOCODING_NOT_CONFIGURED' };
  }

  const trimmed = rawUrl.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, url: null, reason: 'MALFORMED_URL' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, url: null, reason: 'UNSUPPORTED_PROTOCOL' };
  }

  return { valid: true, url: trimmed.replace(/\/+$/, '') };
}

/**
 * Validates that a free-text Indian address/locality/PIN query is complete enough to geocode.
 * Rejects blank, overly short, punctuation-only, or invalid numeric fragments.
 */
export function isValidAddressQuery(rawQuery) {
  if (typeof rawQuery !== 'string') {
    return { valid: false, reason: 'INVALID_QUERY_TYPE' };
  }

  const cleaned = rawQuery.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 3) {
    return { valid: false, reason: 'QUERY_TOO_SHORT' };
  }

  // Must contain at least two alphanumeric characters
  const alphaNumMatches = cleaned.match(/[a-zA-Z0-9]/g) || [];
  if (alphaNumMatches.length < 2) {
    return { valid: false, reason: 'QUERY_INSUFFICIENT_DETAIL' };
  }

  // Purely numeric queries are accepted only if they match a valid 6-digit Indian PIN code (starts 1-8)
  if (/^\d+$/.test(cleaned)) {
    if (!/^[1-8]\d{5}$/.test(cleaned)) {
      return { valid: false, reason: 'INVALID_INDIAN_PINCODE' };
    }
  }

  // Reject keyboard-mash / repetitive noise (>= 5 identical consecutive characters)
  if (/(.)\1{4,}/i.test(cleaned)) {
    return { valid: false, reason: 'QUERY_NOISE_REJECTED' };
  }

  return { valid: true, query: cleaned };
}

function isWithinIndiaBounds(lat, lon) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= INDIA_BOUNDS.minLat &&
    lat <= INDIA_BOUNDS.maxLat &&
    lon >= INDIA_BOUNDS.minLon &&
    lon <= INDIA_BOUNDS.maxLon
  );
}

function computeStraightDistanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(km * 10) / 10;
}

function buildShortLabel(item) {
  const addr = item.address || {};
  const primary =
    item.name ||
    addr.amenity ||
    addr.shop ||
    addr.building ||
    addr.road ||
    addr.neighbourhood ||
    addr.suburb ||
    addr.residential ||
    addr.town ||
    addr.village ||
    addr.city ||
    '';

  const locality = addr.suburb || addr.neighbourhood || addr.city_district || addr.town || addr.village || '';
  const city = addr.city || addr.state_district || addr.county || '';
  const state = addr.state || '';

  const parts = [];
  for (const part of [primary, locality, city, state]) {
    const trimmed = typeof part === 'string' ? part.trim() : '';
    if (trimmed && !parts.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      parts.push(trimmed);
    }
  }

  if (parts.length > 0) {
    return parts.slice(0, 3).join(', ');
  }

  return String(item.display_name || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(', ');
}

function buildSecondaryAddress(item) {
  const rawDisplay = String(item.display_name || '').trim();
  if (!rawDisplay) return '';
  return rawDisplay.replace(/,\s*India$/i, '').trim();
}

function normalizeNominatimItem(item, nearCoords = null) {
  const lat = Number(item?.lat);
  const lon = Number(item?.lon);
  if (!isWithinIndiaBounds(lat, lon)) {
    return null;
  }

  const addr = item.address || {};
  const label = buildShortLabel(item);
  const displayName = String(item.display_name || '').trim();
  const secondaryAddress = buildSecondaryAddress(item);
  const distanceKm = nearCoords
    ? computeStraightDistanceKm(nearCoords.lat, nearCoords.lon, lat, lon)
    : null;

  return {
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6)),
    displayName,
    secondaryAddress,
    label,
    suburb: addr.suburb || addr.neighbourhood || '',
    city: addr.city || addr.town || addr.village || addr.state_district || '',
    state: addr.state || '',
    postcode: addr.postcode || '',
    category: item.category || item.class || '',
    type: item.type || '',
    placeRank: Number(item.place_rank) || 0,
    importance: Number(item.importance) || 0,
    distanceKm,
  };
}

/**
 * Forward geocoding search for Indian localities, landmarks, and PIN codes.
 */
export async function searchIndianLocations(rawQuery, options = {}) {
  const queryCheck = isValidAddressQuery(rawQuery);
  if (!queryCheck.valid) {
    return {
      success: false,
      reason: queryCheck.reason,
      provider: 'OpenStreetMap Nominatim',
      results: [],
    };
  }

  const rawBaseUrl = options.baseUrl ?? config.geocodingServiceUrl;
  const urlCheck = validateGeocodingBaseUrl(rawBaseUrl);
  if (!urlCheck.valid) {
    return {
      success: false,
      reason: urlCheck.reason,
      provider: 'OpenStreetMap Nominatim',
      results: [],
    };
  }

  const limit = Math.max(1, Math.min(8, Number(options.limit) || 5));
  const rawNearLat = Number(options.nearLat);
  const rawNearLon = Number(options.nearLon);
  const hasNear =
    options.nearLat !== undefined &&
    options.nearLon !== undefined &&
    isWithinIndiaBounds(rawNearLat, rawNearLon);
  const nearCoords = hasNear ? { lat: rawNearLat, lon: rawNearLon } : null;

  const viewbox = nearCoords
    ? `${(nearCoords.lon - 0.18).toFixed(4)},${(nearCoords.lat + 0.18).toFixed(4)},${(nearCoords.lon + 0.18).toFixed(4)},${(nearCoords.lat - 0.18).toFixed(4)}`
    : INDORE_PITHAMPUR_VIEWBOX;
  const boundedFlag = options.bounded === true ? '1' : '0';

  const nearCacheSuffix = nearCoords
    ? `:${nearCoords.lat.toFixed(2)},${nearCoords.lon.toFixed(2)}:${boundedFlag}`
    : '';
  const cacheKey = `search:${urlCheck.url}:${limit}:${queryCheck.query.toLowerCase()}${nearCacheSuffix}`;
  if (!options.fetchFn) {
    const cached = getCached(cacheKey);
    if (cached) return cached;
  }

  const fetchFn = options.fetchFn || globalThis.fetch;
  const timeoutMs = Math.min(
    Number(options.timeoutMs) || DEFAULT_GEOCODING_TIMEOUT_MS,
    MAX_GEOCODING_TIMEOUT_MS,
  );

  const searchParams = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    countrycodes: 'in',
    viewbox,
    bounded: boundedFlag,
    limit: String(limit),
    q: queryCheck.query,
  });

  if (!options.fetchFn) {
    await waitForNominatimSlot();
  }

  const url = `${urlCheck.url}/search?${searchParams.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'en',
        'User-Agent': 'MOVEX-Mobility-Platform/1.0 (https://movex.local)',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response || !response.ok) {
      return {
        success: false,
        reason: 'GEOCODING_HTTP_ERROR',
        statusCode: response?.status ?? 0,
        provider: 'OpenStreetMap Nominatim',
        results: [],
      };
    }

    const payload = await response.json();
    if (!Array.isArray(payload)) {
      return {
        success: false,
        reason: 'GEOCODING_INVALID_RESPONSE',
        provider: 'OpenStreetMap Nominatim',
        results: [],
      };
    }

    const normalized = payload
      .map((item) => normalizeNominatimItem(item, nearCoords))
      .filter(Boolean);

    // Prioritize matches near active map/GPS focus, within Indore/Pithampur, and major transit hubs
    const queryLower = queryCheck.query.toLowerCase();
    const sorted = [...normalized].sort((a, b) => {
      if (nearCoords && a.distanceKm !== null && b.distanceKm !== null) {
        const aLocal = a.distanceKm <= 25;
        const bLocal = b.distanceKm <= 25;
        if (aLocal !== bLocal) return aLocal ? -1 : 1;
      }

      const aInRegion =
        a.state.toLowerCase().includes('madhya pradesh') ||
        a.displayName.toLowerCase().includes('indore') ||
        a.displayName.toLowerCase().includes('pithampur');
      const bInRegion =
        b.state.toLowerCase().includes('madhya pradesh') ||
        b.displayName.toLowerCase().includes('indore') ||
        b.displayName.toLowerCase().includes('pithampur');

      if (aInRegion !== bInRegion) return aInRegion ? -1 : 1;

      const aIsHub =
        a.label.toLowerCase().includes('square') ||
        a.type === 'city' ||
        a.type === 'town' ||
        a.type === 'suburb' ||
        a.type === 'postcode' ||
        a.label.toLowerCase() === queryLower;
      const bIsHub =
        b.label.toLowerCase().includes('square') ||
        b.type === 'city' ||
        b.type === 'town' ||
        b.type === 'suburb' ||
        b.type === 'postcode' ||
        b.label.toLowerCase() === queryLower;

      if (aIsHub !== bIsHub) return aIsHub ? -1 : 1;
      if (nearCoords && a.distanceKm !== null && b.distanceKm !== null && Math.abs(a.distanceKm - b.distanceKm) > 3) {
        return a.distanceKm - b.distanceKm;
      }
      return b.importance - a.importance;
    });

    const result = {
      success: sorted.length > 0,
      reason: sorted.length > 0 ? null : 'ADDRESS_NOT_FOUND',
      provider: 'OpenStreetMap Nominatim',
      query: queryCheck.query,
      results: sorted,
    };

    if (!options.fetchFn && result.success) {
      setCached(cacheKey, result);
    }

    return result;
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err?.name === 'AbortError' || err?.code === 20;
    return {
      success: false,
      reason: isTimeout ? 'GEOCODING_TIMEOUT' : 'GEOCODING_NETWORK_ERROR',
      provider: 'OpenStreetMap Nominatim',
      results: [],
    };
  }
}

/**
 * Resolves the single highest-relevance Indian match for an address string.
 */
export async function geocodeBestMatch(rawQuery, options = {}) {
  const searchRes = await searchIndianLocations(rawQuery, { ...options, limit: 5 });
  if (!searchRes.success || searchRes.results.length === 0) {
    return {
      success: false,
      reason: searchRes.reason || 'ADDRESS_NOT_FOUND',
      provider: searchRes.provider,
      match: null,
    };
  }

  return {
    success: true,
    reason: null,
    provider: searchRes.provider,
    match: searchRes.results[0],
  };
}

/**
 * Reverse geocodes a coordinate pair to a human-readable Indian street/locality label.
 */
export async function reverseGeocodeCoordinate(rawLat, rawLon, options = {}) {
  const lat = Number(rawLat);
  const lon = Number(rawLon);

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return {
      success: false,
      reason: 'INVALID_COORDINATES',
      provider: 'OpenStreetMap Nominatim',
      location: null,
    };
  }

  const rawBaseUrl = options.baseUrl ?? config.geocodingServiceUrl;
  const urlCheck = validateGeocodingBaseUrl(rawBaseUrl);
  if (!urlCheck.valid) {
    return {
      success: false,
      reason: urlCheck.reason,
      provider: 'OpenStreetMap Nominatim',
      location: null,
    };
  }

  const cacheKey = `rev:${urlCheck.url}:${lat.toFixed(4)}:${lon.toFixed(4)}`;
  if (!options.fetchFn) {
    const cached = getCached(cacheKey);
    if (cached) return cached;
  }

  const fetchFn = options.fetchFn || globalThis.fetch;
  const timeoutMs = Math.min(
    Number(options.timeoutMs) || DEFAULT_GEOCODING_TIMEOUT_MS,
    MAX_GEOCODING_TIMEOUT_MS,
  );

  const searchParams = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    lat: String(lat),
    lon: String(lon),
  });

  if (!options.fetchFn) {
    await waitForNominatimSlot();
  }

  const url = `${urlCheck.url}/reverse?${searchParams.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'en',
        'User-Agent': 'MOVEX-Mobility-Platform/1.0 (https://movex.local)',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response || !response.ok) {
      return {
        success: false,
        reason: 'GEOCODING_HTTP_ERROR',
        provider: 'OpenStreetMap Nominatim',
        location: null,
      };
    }

    const payload = await response.json();
    if (!payload || payload.error || !payload.display_name) {
      return {
        success: false,
        reason: 'REVERSE_GEOCODE_NOT_FOUND',
        provider: 'OpenStreetMap Nominatim',
        location: null,
      };
    }

    const location = {
      lat: Number(lat.toFixed(6)),
      lon: Number(lon.toFixed(6)),
      displayName: String(payload.display_name).trim(),
      secondaryAddress: buildSecondaryAddress(payload),
      label: buildShortLabel(payload),
      suburb: payload.address?.suburb || payload.address?.neighbourhood || '',
      city: payload.address?.city || payload.address?.town || payload.address?.village || payload.address?.state_district || '',
      state: payload.address?.state || '',
      postcode: payload.address?.postcode || '',
    };

    const result = {
      success: true,
      reason: null,
      provider: 'OpenStreetMap Nominatim',
      location,
    };

    if (!options.fetchFn) {
      setCached(cacheKey, result);
    }

    return result;
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err?.name === 'AbortError' || err?.code === 20;
    return {
      success: false,
      reason: isTimeout ? 'GEOCODING_TIMEOUT' : 'GEOCODING_NETWORK_ERROR',
      provider: 'OpenStreetMap Nominatim',
      location: null,
    };
  }
}

/**
 * Finds real nearby alternative places/landmarks around a selected GPS or map coordinate
 * using Nominatim reverse context + tight bounded local search (~2.5 km box).
 * Never fabricates synthetic place names.
 */
export async function findNearbyLocations(rawLat, rawLon, options = {}) {
  const lat = Number(rawLat);
  const lon = Number(rawLon);

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !isWithinIndiaBounds(lat, lon)) {
    return {
      success: false,
      reason: 'INVALID_COORDINATES',
      provider: 'OpenStreetMap Nominatim',
      results: [],
    };
  }

  const rawBaseUrl = options.baseUrl ?? config.geocodingServiceUrl;
  const urlCheck = validateGeocodingBaseUrl(rawBaseUrl);
  if (!urlCheck.valid) {
    return {
      success: false,
      reason: urlCheck.reason,
      provider: 'OpenStreetMap Nominatim',
      results: [],
    };
  }

  const limit = Math.max(1, Math.min(8, Number(options.limit) || 6));
  const cacheKey = `nearby:${urlCheck.url}:${lat.toFixed(3)}:${lon.toFixed(3)}:${limit}`;
  if (!options.fetchFn) {
    const cached = getCached(cacheKey);
    if (cached) return cached;
  }

  // First resolve the anchor address so we can search real nearby places in the same city/locality
  const anchorRes = await reverseGeocodeCoordinate(lat, lon, options);
  const anchorCity =
    anchorRes?.location?.city ||
    anchorRes?.location?.suburb ||
    'Indore';

  const fetchFn = options.fetchFn || globalThis.fetch;
  const timeoutMs = Math.min(
    Number(options.timeoutMs) || DEFAULT_GEOCODING_TIMEOUT_MS,
    MAX_GEOCODING_TIMEOUT_MS,
  );

  const tightViewbox = `${(lon - 0.025).toFixed(4)},${(lat + 0.025).toFixed(4)},${(lon + 0.025).toFixed(4)},${(lat - 0.025).toFixed(4)}`;
  const searchParams = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    countrycodes: 'in',
    viewbox: tightViewbox,
    bounded: '1',
    limit: String(Math.min(10, limit + 3)),
    q: anchorCity,
  });

  if (!options.fetchFn) {
    await waitForNominatimSlot();
  }

  const url = `${urlCheck.url}/search?${searchParams.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'en',
        'User-Agent': 'MOVEX-Mobility-Platform/1.0 (https://movex.local)',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    const candidateList = [];
    if (anchorRes?.success && anchorRes.location) {
      candidateList.push({
        ...anchorRes.location,
        distanceKm: 0,
      });
    }

    if (response && response.ok) {
      const payload = await response.json();
      if (Array.isArray(payload)) {
        for (const item of payload) {
          const normalized = normalizeNominatimItem(item, { lat, lon });
          if (normalized) {
            candidateList.push(normalized);
          }
        }
      }
    }

    // Deduplicate identical labels or nearly identical positions
    const deduped = [];
    for (const item of candidateList) {
      const exists = deduped.some(
        (seen) =>
          seen.label.toLowerCase() === item.label.toLowerCase() ||
          (Math.abs(seen.lat - item.lat) < 0.0004 && Math.abs(seen.lon - item.lon) < 0.0004),
      );
      if (!exists) {
        deduped.push(item);
      }
    }

    deduped.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
    const trimmed = deduped.slice(0, limit);

    const result = {
      success: trimmed.length > 0,
      reason: trimmed.length > 0 ? null : 'NO_NEARBY_PLACES_FOUND',
      provider: 'OpenStreetMap Nominatim',
      results: trimmed,
    };

    if (!options.fetchFn && result.success) {
      setCached(cacheKey, result);
    }

    return result;
  } catch (err) {
    clearTimeout(timer);
    if (anchorRes?.success && anchorRes.location) {
      return {
        success: true,
        reason: null,
        provider: 'OpenStreetMap Nominatim',
        results: [{ ...anchorRes.location, distanceKm: 0 }],
      };
    }
    const isTimeout = err?.name === 'AbortError' || err?.code === 20;
    return {
      success: false,
      reason: isTimeout ? 'GEOCODING_TIMEOUT' : 'GEOCODING_NETWORK_ERROR',
      provider: 'OpenStreetMap Nominatim',
      results: [],
    };
  }
}

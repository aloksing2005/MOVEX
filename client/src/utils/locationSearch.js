/**
 * MOVEX — Location Search, Highlighting & Coordinate Guard Helpers
 */

export const GPS_FALLBACK_LABEL = 'Current location — address unavailable';
export const PIN_FALLBACK_LABEL = 'Pinned location — address unavailable';

/**
 * Verifies that a location/suggestion item has valid, finite geographic coordinates.
 * Prevents selecting incomplete or malformed results lacking coordinates.
 *
 * @param {Record<string, unknown> | null | undefined} item
 * @returns {boolean}
 */
export function hasValidCoordinates(item) {
  if (!item || typeof item !== 'object') return false;
  const lat = Number(item.lat !== undefined ? item.lat : item.latitude);
  const lon = Number(
    item.lon !== undefined ? item.lon : item.lng !== undefined ? item.lng : item.longitude,
  );
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

/**
 * Formats straight-line proximity distance relative to the user's current map/GPS point.
 *
 * @param {number | null | undefined} distanceKm
 * @returns {string}
 */
export function formatProximityDistance(distanceKm) {
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return '';
  }
  if (distanceKm === 0) return 'Selected point';
  if (distanceKm < 1) {
    return `${Math.max(50, Math.round(distanceKm * 1000))} m away`;
  }
  return `${Math.round(distanceKm * 10) / 10} km away`;
}

/**
 * Splits display text into highlighted/non-highlighted segments matching tokens in `query`.
 * Uses regex escaping so special characters in user input never throw.
 *
 * @param {string} text
 * @param {string} query
 * @returns {Array<{ text: string, match: boolean }>}
 */
export function splitHighlightSegments(text, query) {
  const source = typeof text === 'string' ? text : '';
  const cleanedQuery = typeof query === 'string' ? query.trim() : '';
  if (!source || !cleanedQuery) {
    return [{ text: source, match: false }];
  }

  const tokens = Array.from(
    new Set(
      cleanedQuery
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2),
    ),
  );

  if (tokens.length === 0) {
    return [{ text: source, match: false }];
  }

  const escaped = tokens
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(`(${escaped.join('|')})`, 'gi');

  const parts = source.split(pattern).filter((segment) => segment.length > 0);
  const exactRegex = new RegExp(`^(?:${escaped.join('|')})$`, 'i');

  return parts.map((segment) => ({
    text: segment,
    match: exactRegex.test(segment),
  }));
}

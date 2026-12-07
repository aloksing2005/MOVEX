/**
 * MOVEX — Unified 14-Service Visibility & Controlled Availability Configuration
 *
 * Single source of truth governing:
 *  - Customer-facing visibility for all 14 planned MOVEX services
 *  - Category grouping (Passenger Mobility, Parcel & Local Goods, Commercial & Freight Logistics)
 *  - Rollout phases (A through E — roadmap only; NOT authorization to launch)
 *  - Exact availability labels (no LIVE or BOOK NOW claims for unauthorized services)
 *  - Backend fail-closed booking, dispatch, and payment gates
 *
 * Governance Invariants:
 *  - Service visibility NEVER implies commercial activation.
 *  - DEMO_MODE=true remains strictly enforced across DEV, STAGING, and PROD.
 *  - Changing a UI label never activates a backend booking or dispatch path.
 *  - Future service activation requires an explicit authorized config change AND
 *    applicable regulatory, insurance, tax, security, and Platform Owner readiness approvals.
 */

import { SERVICE_IDS, SERVICE_CATALOG } from './serviceCatalog.js';
import { AppError } from '../utils/AppError.js';
import { config } from './env.js';

export const AVAILABILITY_LABELS = Object.freeze({
  RESTRICTED_DEMO: 'AVAILABLE IN RESTRICTED DEMO',
  COMING_SOON: 'COMING SOON',
  PILOT_PENDING: 'PILOT PENDING',
  NOT_AVAILABLE: 'NOT AVAILABLE IN YOUR AREA',
});

export const CATALOG_CATEGORIES = Object.freeze([
  Object.freeze({
    id: 'PASSENGER_MOBILITY',
    label: 'Passenger Mobility',
    shortLabel: 'Passenger',
    description: 'Urban, neighborhood, intercity, and commuter passenger mobility services.',
    order: 1,
  }),
  Object.freeze({
    id: 'PARCEL_LOCAL_GOODS',
    label: 'Parcel & Local Goods',
    shortLabel: 'Parcel & Local',
    description: 'Hyperlocal two-wheeler parcel and electric local commercial goods delivery.',
    order: 2,
  }),
  Object.freeze({
    id: 'COMMERCIAL_FREIGHT',
    label: 'Commercial & Freight Logistics',
    shortLabel: 'Freight & Cargo',
    description: 'Light, medium, heavy, and intercity commercial cargo transportation.',
    order: 3,
  }),
]);

const CATEGORY_LABEL_MAP = Object.freeze(
  CATALOG_CATEGORIES.reduce((acc, cat) => {
    acc[cat.id] = cat.label;
    return acc;
  }, {}),
);

/**
 * Controlled availability configuration for all 14 canonical MOVEX services.
 * Preserves existing canonical SERVICE_IDS while mapping snake_case slugs and legacy aliases.
 */
export const SERVICE_AVAILABILITY_CONFIG = Object.freeze({
  // ── A. Passenger Mobility (7 Services) ───────────────────────────────────
  [SERVICE_IDS.CAR_CAB]: Object.freeze({
    id: SERVICE_IDS.CAR_CAB,
    slug: 'passenger_cab',
    displayName: 'Car / Cab',
    icon: '🚗',
    category: 'PASSENGER_MOBILITY',
    rolloutPhase: 'A',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Air-conditioned 4-seater city car mobility for everyday personal and family travel.',
    overview:
      'Planned urban car and cab aggregation service for comfortable 4-seater city travel. Currently visible exclusively as a restricted synthetic demonstration (A0) with zero live bookings, dispatch, or payment processing.',
    plannedHighlights: [
      'Up to 4 passengers with trunk luggage space',
      'OTP-verified trip start workflow (synthetic demo)',
      'Emergency SOS & live route visibility design',
    ],
    aliases: ['CAR_CAB', 'PASSENGER_CAB', 'PASSENGER_CAR_CAB', 'CAB', 'CAR'],
  }),

  [SERVICE_IDS.BIKE_TAXI]: Object.freeze({
    id: SERVICE_IDS.BIKE_TAXI,
    slug: 'bike_taxi',
    displayName: 'Bike Taxi',
    icon: '🏍️',
    category: 'PASSENGER_MOBILITY',
    rolloutPhase: 'B',
    availabilityLabel: AVAILABILITY_LABELS.COMING_SOON,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: false,
    shortDescription: 'Quick solo two-wheeler transit designed for navigating busy urban corridors.',
    overview:
      'Planned point-to-point solo motorcycle passenger transit for short urban commutes. Currently Coming Soon and disabled for booking or dispatch pending separate state regulatory review and safety prerequisites.',
    plannedHighlights: [
      '1 solo passenger with compact backpack capacity',
      'Mandatory dual-helmet safety protocol planned',
      'Subject to state two-wheeler commercial regulations',
    ],
    aliases: ['BIKE_TAXI', 'PASSENGER_BIKE_TAXI', 'BIKE', 'MOTORCYCLE'],
  }),

  [SERVICE_IDS.SCOOTER_TAXI]: Object.freeze({
    id: SERVICE_IDS.SCOOTER_TAXI,
    slug: 'scooter_taxi',
    displayName: 'Scooter Taxi',
    icon: '🛵',
    category: 'PASSENGER_MOBILITY',
    rolloutPhase: 'B',
    availabilityLabel: AVAILABILITY_LABELS.COMING_SOON,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: false,
    shortDescription: 'Step-through gearless scooter mobility for comfortable short city rides.',
    overview:
      'Planned gearless petrol and electric scooter passenger service for accessible solo neighborhood and campus commutes. Currently Coming Soon and non-transactional pending regulatory and safety approvals.',
    plannedHighlights: [
      '1 solo passenger with flat footboard hand-baggage space',
      'Step-through design suited for everyday city trips',
      'Disabled pending separate regulatory & insurance approvals',
    ],
    aliases: ['SCOOTER_TAXI', 'PASSENGER_SCOOTER_TAXI', 'SCOOTER'],
  }),

  [SERVICE_IDS.AUTO_RICKSHAW]: Object.freeze({
    id: SERVICE_IDS.AUTO_RICKSHAW,
    slug: 'passenger_auto',
    displayName: 'Auto-Rickshaw',
    icon: '🛺',
    category: 'PASSENGER_MOBILITY',
    rolloutPhase: 'A',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Everyday 3-seater auto-rickshaw rides for accessible doorstep urban travel.',
    overview:
      'Planned 3-wheeler auto-rickshaw mobility for everyday city commutes. Currently visible exclusively as a restricted synthetic demonstration (A0); GPS estimates are non-payable and zero live rides or payments are active.',
    plannedHighlights: [
      'Up to 3 passengers for everyday city connectivity',
      'Physical fare meter compliance model under legal review',
      'Restricted synthetic demonstration only — no live dispatch',
    ],
    aliases: ['AUTO_RICKSHAW', 'PASSENGER_AUTO', 'PASSENGER_AUTO_RICKSHAW', 'AUTO'],
  }),

  [SERVICE_IDS.E_RICKSHAW]: Object.freeze({
    id: SERVICE_IDS.E_RICKSHAW,
    slug: 'e_rickshaw',
    displayName: 'E-Rickshaw',
    icon: '⚡🛺',
    category: 'PASSENGER_MOBILITY',
    rolloutPhase: 'C',
    availabilityLabel: AVAILABILITY_LABELS.COMING_SOON,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: false,
    shortDescription: 'Zero-emission electric neighborhood feeder rides for short last-mile hops.',
    overview:
      'Planned battery-powered feeder mobility connecting residential neighborhoods and local transit hubs within designated low-speed municipal zones. Currently Coming Soon and unavailable for booking.',
    plannedHighlights: [
      'Up to 4 passengers for short neighborhood feeder routes',
      'Geofenced to local feeder zones (highways excluded)',
      'Disabled pending municipal zone & safety clearance',
    ],
    aliases: ['E_RICKSHAW', 'PASSENGER_E_RICKSHAW', 'ERICKSHAW'],
  }),

  [SERVICE_IDS.INTERCITY_CAB]: Object.freeze({
    id: SERVICE_IDS.INTERCITY_CAB,
    slug: 'intercity_cab',
    displayName: 'Intercity Cab',
    icon: '🛣️',
    category: 'PASSENGER_MOBILITY',
    rolloutPhase: 'C',
    availabilityLabel: AVAILABILITY_LABELS.COMING_SOON,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: false,
    shortDescription: 'Scheduled outstation AC cars for highway travel between cities and towns.',
    overview:
      'Planned intercity highway car service for scheduled one-way and round-trip travel between regional cities. Currently Coming Soon and disabled pending interstate permit, insurance, and safety readiness.',
    plannedHighlights: [
      'Up to 4 passengers with outstation luggage capacity',
      'Scheduled departure and highway safety tracking planned',
      'Disabled pending tourist/intercity permit & tax review',
    ],
    aliases: ['INTERCITY_CAB', 'PASSENGER_INTERCITY_CAB', 'OUTSTATION_CAB'],
  }),

  [SERVICE_IDS.CARPOOLING]: Object.freeze({
    id: SERVICE_IDS.CARPOOLING,
    slug: 'carpooling',
    displayName: 'Carpooling',
    icon: '🤝',
    category: 'PASSENGER_MOBILITY',
    rolloutPhase: 'C',
    availabilityLabel: AVAILABILITY_LABELS.COMING_SOON,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: false,
    shortDescription: 'Shared commuter seat-pooling along common daily office and campus routes.',
    overview:
      'Planned non-commercial commuter seat-sharing designed around verified daily corridors. Currently Coming Soon and strictly disabled pending independent state legal, insurance, and tax confirmation.',
    plannedHighlights: [
      '1 to 3 shared commuter seats on matched corridors',
      'Strict non-commercial cost-sharing governance planned',
      'Disabled pending legal, insurer & tax confirmation',
    ],
    aliases: ['CARPOOLING', 'PASSENGER_CARPOOLING', 'CARPOOL'],
  }),

  // ── B. Parcel & Local Goods (3 Services) ─────────────────────────────────
  [SERVICE_IDS.BIKE_PARCEL]: Object.freeze({
    id: SERVICE_IDS.BIKE_PARCEL,
    slug: 'bike_parcel',
    displayName: 'Bike Parcel',
    icon: '📦',
    category: 'PARCEL_LOCAL_GOODS',
    rolloutPhase: 'D',
    availabilityLabel: AVAILABILITY_LABELS.COMING_SOON,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: false,
    shortDescription: 'Point-to-point intra-city express delivery for small documents and packages.',
    overview:
      'Planned hyperlocal two-wheeler delivery for small parcels, documents, and retail packages with Dual-PIN and Proof-of-Delivery verification. Currently Coming Soon and non-transactional.',
    plannedHighlights: [
      'Compact parcels and documents up to 5 kg (planned limit)',
      'Dual-PIN pickup/delivery & photo POD workflow planned',
      'Disabled pending courier legal, GST & cargo-cover review',
    ],
    aliases: ['BIKE_PARCEL', 'PARCEL_BIKE'],
  }),

  [SERVICE_IDS.SCOOTER_PARCEL]: Object.freeze({
    id: SERVICE_IDS.SCOOTER_PARCEL,
    slug: 'scooter_parcel',
    displayName: 'Scooter Parcel',
    icon: '🛍️',
    category: 'PARCEL_LOCAL_GOODS',
    rolloutPhase: 'D',
    availabilityLabel: AVAILABILITY_LABELS.COMING_SOON,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: false,
    shortDescription: 'Flat-floorboard local delivery suited for retail boxes and careful handling.',
    overview:
      'Planned scooter-based hyperlocal delivery utilizing flat-floorboard storage for retail orders and delicate packages. Currently Coming Soon and disabled pending courier, tax, and cargo insurance readiness.',
    plannedHighlights: [
      'Flat-floorboard carrying capacity up to 10 kg (planned limit)',
      'Tamper-evident handling and Dual-PIN verification planned',
      'Disabled pending courier legal, GST & cargo-cover review',
    ],
    aliases: ['SCOOTER_PARCEL', 'PARCEL_SCOOTER'],
  }),

  [SERVICE_IDS.E_RICKSHAW_GOODS]: Object.freeze({
    id: SERVICE_IDS.E_RICKSHAW_GOODS,
    slug: 'e_cart_goods',
    displayName: 'E-Cart Goods',
    icon: '🔋🛒',
    category: 'PARCEL_LOCAL_GOODS',
    rolloutPhase: 'D',
    availabilityLabel: AVAILABILITY_LABELS.COMING_SOON,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: false,
    shortDescription: 'Electric cargo carts for short-distance local shop and market restocking.',
    overview:
      'Planned zero-emission electric three-wheeler goods delivery tailored for local markets, shops, and short commercial trips. Currently Coming Soon and disabled pending commercial goods permit and tax approvals.',
    plannedHighlights: [
      'Local commercial goods carriage up to 250 kg (planned class)',
      'Zero-emission electric cart operations in urban market zones',
      'Disabled pending L5N goods permit & cargo-cover review',
    ],
    aliases: ['E_RICKSHAW_GOODS', 'E_CART_GOODS', 'PARCEL_E_CART_GOODS', 'E_CART'],
  }),

  // ── C. Commercial & Freight Logistics (4 Services) ───────────────────────
  [SERVICE_IDS.MINI_TRUCK]: Object.freeze({
    id: SERVICE_IDS.MINI_TRUCK,
    slug: 'mini_truck',
    displayName: 'Mini Truck',
    icon: '🚐',
    category: 'COMMERCIAL_FREIGHT',
    rolloutPhase: 'E',
    availabilityLabel: AVAILABILITY_LABELS.COMING_SOON,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: false,
    shortDescription: 'Compact commercial mini-trucks for intra-city furniture and shop shifting.',
    overview:
      'Planned light commercial vehicle logistics for apartment shifting, appliance transport, and wholesale deliveries. Currently Coming Soon and disabled pending goods-carriage, Common Carrier, and GTA tax readiness.',
    plannedHighlights: [
      'Light commercial payload class up to planned 750 kg limit',
      'Structured cargo manifest and Dual-PIN handover planned',
      'Disabled pending goods permit, GTA tax & cargo insurance',
    ],
    aliases: ['MINI_TRUCK', 'LOGISTICS_MINI_TRUCK'],
  }),

  [SERVICE_IDS.PICKUP_TRUCK]: Object.freeze({
    id: SERVICE_IDS.PICKUP_TRUCK,
    slug: 'pickup_truck',
    displayName: 'Pickup Truck',
    icon: '🛻',
    category: 'COMMERCIAL_FREIGHT',
    rolloutPhase: 'E',
    availabilityLabel: AVAILABILITY_LABELS.COMING_SOON,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: false,
    shortDescription: 'Medium-capacity commercial pickups for wholesale supplies and bulk loads.',
    overview:
      'Planned commercial pickup logistics for industrial hardware, bulk retail stock, and multi-stop business deliveries. Currently Coming Soon and disabled pending freight regulatory and insurance approvals.',
    plannedHighlights: [
      'Commercial pickup class up to planned 1,500 kg limit',
      'Secured load checklist and electronic POD planned',
      'Disabled pending goods permit, GTA tax & cargo insurance',
    ],
    aliases: ['PICKUP_TRUCK', 'LOGISTICS_PICKUP_TRUCK', 'PICKUP'],
  }),

  [SERVICE_IDS.GOODS_TRUCK]: Object.freeze({
    id: SERVICE_IDS.GOODS_TRUCK,
    slug: 'goods_truck',
    displayName: 'Goods Truck',
    icon: '🚚',
    category: 'COMMERCIAL_FREIGHT',
    rolloutPhase: 'E',
    availabilityLabel: AVAILABILITY_LABELS.COMING_SOON,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: false,
    shortDescription: 'Full-truckload commercial freight for warehouse and industrial distribution.',
    overview:
      'Planned medium and heavy goods truck service for factory, warehouse, and industrial corridor freight. Currently Coming Soon and disabled pending Common Carrier registration, E-Way Bill integration, and cargo insurance.',
    plannedHighlights: [
      'Full-truckload commercial cargo up to planned 9,000 kg class',
      'Consignment Note (Bilty) and E-Way Bill workflow planned',
      'Disabled pending Common Carrier & freight compliance',
    ],
    aliases: ['GOODS_TRUCK', 'LOGISTICS_GOODS_TRUCK', 'HEAVY_TRUCK'],
  }),

  [SERVICE_IDS.INTERCITY_LOGISTICS]: Object.freeze({
    id: SERVICE_IDS.INTERCITY_LOGISTICS,
    slug: 'intercity_logistics',
    displayName: 'Intercity Logistics',
    icon: '🚛',
    category: 'COMMERCIAL_FREIGHT',
    rolloutPhase: 'E',
    availabilityLabel: AVAILABILITY_LABELS.COMING_SOON,
    visibleInCatalog: true,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: false,
    shortDescription: 'Long-haul multi-axle highway cargo transport across intercity corridors.',
    overview:
      'Planned long-haul intercity freight corridor service for commercial supply chains. Currently Coming Soon and disabled pending National Permit verification, Common Carrier registration, IGST/E-Way Bill compliance, and marine cargo cover.',
    plannedHighlights: [
      'Long-haul highway freight up to planned 16,000 kg class',
      'AIS-140 GPS corridor tracking and E-Way Bill checks planned',
      'Disabled pending National Permit, Common Carrier & cargo cover',
    ],
    aliases: ['INTERCITY_LOGISTICS', 'LOGISTICS_INTERCITY', 'INTERCITY_FREIGHT'],
  }),
});

/**
 * Canonical ordered list matching the 14-service catalog sequence.
 */
export const ORDERED_SERVICE_IDS = Object.freeze([
  // A. Passenger Mobility (1–7)
  SERVICE_IDS.CAR_CAB,
  SERVICE_IDS.BIKE_TAXI,
  SERVICE_IDS.SCOOTER_TAXI,
  SERVICE_IDS.AUTO_RICKSHAW,
  SERVICE_IDS.E_RICKSHAW,
  SERVICE_IDS.INTERCITY_CAB,
  SERVICE_IDS.CARPOOLING,
  // B. Parcel & Local Goods (8–10)
  SERVICE_IDS.BIKE_PARCEL,
  SERVICE_IDS.SCOOTER_PARCEL,
  SERVICE_IDS.E_RICKSHAW_GOODS,
  // C. Commercial & Freight Logistics (11–14)
  SERVICE_IDS.MINI_TRUCK,
  SERVICE_IDS.PICKUP_TRUCK,
  SERVICE_IDS.GOODS_TRUCK,
  SERVICE_IDS.INTERCITY_LOGISTICS,
]);

// Build alias lookup table once at module load
const ALIAS_TO_CANONICAL = (() => {
  const map = new Map();
  for (const canonicalId of ORDERED_SERVICE_IDS) {
    const entry = SERVICE_AVAILABILITY_CONFIG[canonicalId];
    map.set(canonicalId.toUpperCase(), canonicalId);
    map.set(entry.slug.toUpperCase(), canonicalId);
    for (const alias of entry.aliases) {
      map.set(alias.toUpperCase(), canonicalId);
    }
  }
  return map;
})();

/**
 * Resolves any canonical ID, snake_case slug, wave alias, or vehicle category
 * to its single canonical SERVICE_IDS entry (zero duplicate service types).
 *
 * @param {string|null|undefined} rawInput
 * @returns {string|null}
 */
export function resolveCanonicalServiceId(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const normalized = rawInput.trim().toUpperCase().replace(/[-\s]+/g, '_');
  if (!normalized) return null;
  return ALIAS_TO_CANONICAL.get(normalized) || null;
}

/**
 * Retrieves the controlled availability record for a service.
 *
 * @param {string} rawInput
 * @returns {object|null}
 */
export function getServiceAvailability(rawInput) {
  const canonicalId = resolveCanonicalServiceId(rawInput);
  if (!canonicalId) return null;
  return SERVICE_AVAILABILITY_CONFIG[canonicalId] || null;
}

/**
 * Formats a public, non-transactional customer-facing service item merging
 * controlled availability with core non-commercial catalog descriptors.
 *
 * @param {string} canonicalId
 * @returns {object}
 */
export function buildPublicServiceRecord(canonicalId) {
  const availability = SERVICE_AVAILABILITY_CONFIG[canonicalId];
  const catalogEntry = SERVICE_CATALOG[canonicalId];
  if (!availability || !catalogEntry) return null;

  return {
    id: availability.id,
    slug: availability.slug,
    name: availability.displayName,
    catalogName: catalogEntry.name,
    icon: availability.icon,
    category: availability.category,
    categoryLabel: CATEGORY_LABEL_MAP[availability.category],
    sector: catalogEntry.sector,
    vehicleCategory: catalogEntry.vehicleCategory,
    rolloutPhase: availability.rolloutPhase,
    availabilityLabel: availability.availabilityLabel,
    visibleInCatalog: availability.visibleInCatalog,
    bookingEnabled: availability.bookingEnabled,
    dispatchEnabled: availability.dispatchEnabled,
    paymentEnabled: availability.paymentEnabled,
    restrictedSyntheticDemoEnabled: availability.restrictedSyntheticDemoEnabled,
    shortDescription: availability.shortDescription,
    overview: availability.overview,
    plannedHighlights: [...availability.plannedHighlights],
    capacityDescription: catalogEntry.capacity?.description || null,
    demoSafetyNotice: availability.restrictedSyntheticDemoEnabled
      ? 'Restricted synthetic demonstration only (DEMO_MODE=true). Public booking, live driver dispatch, real PII collection, and payment processing remain disabled.'
      : 'Coming Soon — informational preview only. Real booking, driver dispatch, customer/driver PII collection, and payment processing are strictly disabled pending readiness and authorization.',
  };
}

/**
 * Returns the complete unified 14-service catalog payload for GET /api/services.
 *
 * @returns {object}
 */
export function getUnifiedServiceCatalog() {
  const services = ORDERED_SERVICE_IDS.map((id) => buildPublicServiceRecord(id));
  const categories = CATALOG_CATEGORIES.map((cat) => ({
    ...cat,
    count: services.filter((s) => s.category === cat.id).length,
    services: services.filter((s) => s.category === cat.id),
  }));

  const commercialAuthorized = Boolean(config.commercial?.dispatchAuthorized) && !config.demoMode;
  return {
    demoMode: Boolean(config.demoMode),
    commercialLaunchAuthorized: commercialAuthorized,
    commercialDispatchAuthorized: Boolean(config.commercial?.dispatchAuthorized),
    aggregatorLicenseVerified: Boolean(config.commercial?.aggregatorLicenseVerified),
    approvedOperatingScope: commercialAuthorized ? 'LICENSED_COMMERCIAL_OPERATIONS' : 'A0_SYNTHETIC_DEMO_ONLY',
    count: services.length,
    availabilityLabels: { ...AVAILABILITY_LABELS },
    categories,
    services,
  };
}

/**
 * Returns detailed public view for a single service by ID or slug.
 *
 * @param {string} rawInput
 * @returns {object|null}
 */
export function getUnifiedServiceDetail(rawInput) {
  const canonicalId = resolveCanonicalServiceId(rawInput);
  if (!canonicalId) return null;
  const base = buildPublicServiceRecord(canonicalId);
  const catalogEntry = SERVICE_CATALOG[canonicalId];
  const commercialAuthorized = Boolean(config.commercial?.dispatchAuthorized) && !config.demoMode;
  return {
    ...base,
    demoMode: Boolean(config.demoMode),
    commercialLaunchAuthorized: commercialAuthorized,
    commercialDispatchAuthorized: Boolean(config.commercial?.dispatchAuthorized),
    readinessStatus: catalogEntry.readinessStatus,
    dispatchModel: catalogEntry.dispatch?.model || null,
    safetyDesign: {
      otpStartRequired: Boolean(catalogEntry.safety?.otpStartRequired),
      sosIntegrated: Boolean(catalogEntry.safety?.sosIntegrated),
    },
  };
}

/**
 * Backend fail-closed authorization gate preventing direct API booking or dispatch
 * for any service not explicitly authorized for live bookings.
 *
 * Note: Changing any frontend label NEVER affects this server-side check.
 *
 * @param {object} params
 * @param {string} [params.serviceId]
 * @param {string} [params.vehicleCategory]
 * @param {string} [params.channel='API']
 * @throws {AppError} HTTP 400 if unknown service, HTTP 403 if booking/dispatch disabled
 */
export function assertServiceBookingAllowed({ serviceId, vehicleCategory, channel = 'API' } = {}) {
  const resolvedId = resolveCanonicalServiceId(serviceId) || resolveCanonicalServiceId(vehicleCategory);

  if (!resolvedId) {
    throw new AppError(
      `Requested service '${serviceId || vehicleCategory || 'UNKNOWN'}' is not recognized in the MOVEX service catalogue.`,
      400,
      'ERR_UNKNOWN_SERVICE',
    );
  }

  const availability = SERVICE_AVAILABILITY_CONFIG[resolvedId];
  if (!availability || availability.bookingEnabled !== true || availability.dispatchEnabled !== true) {
    throw new AppError(
      `${availability.displayName} (${availability.slug}) is currently '${availability.availabilityLabel}' via ${channel}. Live bookings, driver dispatch, and payment processing are disabled.`,
      403,
      'ERR_SERVICE_BOOKING_DISABLED',
    );
  }

  return availability;
}

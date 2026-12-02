/**
 * MOVEX — Unified 14-Service Client Catalogue & Controlled Availability Mirror
 *
 * Mirrors the server-side single source of truth (`server/src/config/serviceAvailability.js`).
 * Syncs live with GET /api/services while failing closed:
 *  - All 14 services are accessible in controlled demonstration mode (`DEMO_MODE=true`).
 *  - Real live commercial bookings, physical dispatch, and payment gateways remain disabled.
 *  - All 14 services provide full interactive simulation journeys.
 */

export const AVAILABILITY_LABELS = Object.freeze({
  RESTRICTED_DEMO: 'AVAILABLE IN RESTRICTED DEMO',
  COMING_SOON: 'COMING SOON',
  PILOT_PENDING: 'PILOT PENDING',
  NOT_AVAILABLE: 'NOT AVAILABLE IN YOUR AREA',
});

export const SERVICE_CATEGORIES = Object.freeze([
  {
    id: 'PASSENGER_MOBILITY',
    code: 'A',
    label: 'Passenger Mobility',
    shortLabel: 'Passenger (7)',
    description: 'Urban, neighborhood, intercity, and commuter passenger mobility services.',
  },
  {
    id: 'PARCEL_LOCAL_GOODS',
    code: 'B',
    label: 'Parcel & Local Goods',
    shortLabel: 'Parcel & Local (3)',
    description: 'Hyperlocal two-wheeler parcel and electric local commercial goods delivery.',
  },
  {
    id: 'COMMERCIAL_FREIGHT',
    code: 'C',
    label: 'Commercial & Freight Logistics',
    shortLabel: 'Freight & Cargo (4)',
    description: 'Light, medium, heavy, and intercity commercial cargo transportation.',
  },
]);

export const DEFAULT_SERVICES_CATALOGUE = Object.freeze([
  // ── A. Passenger Mobility (1–7) ──────────────────────────────────────────
  {
    id: 'CAR_CAB',
    slug: 'passenger_cab',
    name: 'Car / Cab',
    icon: '🚗',
    category: 'PASSENGER_MOBILITY',
    categoryLabel: 'Passenger Mobility',
    vehicleCategory: 'CAB',
    rolloutPhase: 'A',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Air-conditioned 4-seater city car mobility for everyday personal and family travel.',
    overview:
      'Urban car and cab aggregation service for comfortable 4-seater city travel. Accessible in controlled demonstration mode with interactive simulated route planning, fare estimation, and trip lifecycle.',
    capacityDescription: 'Up to 4 passengers + 2 medium suitcases',
    plannedHighlights: [
      'Up to 4 passengers with trunk luggage space',
      'OTP-verified trip start workflow (synthetic demo)',
      'Emergency SOS & live route visibility design',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },
  {
    id: 'BIKE_TAXI',
    slug: 'bike_taxi',
    name: 'Bike Taxi',
    icon: '🏍️',
    category: 'PASSENGER_MOBILITY',
    categoryLabel: 'Passenger Mobility',
    vehicleCategory: 'BIKE',
    rolloutPhase: 'B',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Quick solo two-wheeler transit designed for navigating busy urban corridors.',
    overview:
      'Point-to-point solo motorcycle passenger transit for fast urban commutes. Accessible in controlled demonstration mode with interactive simulated route planning and dual-helmet safety checklist.',
    capacityDescription: '1 solo passenger + 1 small backpack',
    plannedHighlights: [
      '1 solo passenger with compact backpack capacity',
      'Mandatory dual-helmet safety protocol simulation',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },
  {
    id: 'SCOOTER_TAXI',
    slug: 'scooter_taxi',
    name: 'Scooter Taxi',
    icon: '🛵',
    category: 'PASSENGER_MOBILITY',
    categoryLabel: 'Passenger Mobility',
    vehicleCategory: 'BIKE',
    rolloutPhase: 'B',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Step-through gearless scooter mobility for comfortable short city rides.',
    overview:
      'Gearless petrol and electric scooter passenger service for accessible solo neighborhood and campus commutes. Accessible in controlled demonstration mode with interactive simulated booking.',
    capacityDescription: '1 solo passenger + footboard hand-baggage space',
    plannedHighlights: [
      '1 solo passenger with flat footboard hand-baggage space',
      'Step-through design suited for everyday city trips',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },
  {
    id: 'AUTO_RICKSHAW',
    slug: 'passenger_auto',
    name: 'Auto-Rickshaw',
    icon: '🛺',
    category: 'PASSENGER_MOBILITY',
    categoryLabel: 'Passenger Mobility',
    vehicleCategory: 'AUTO',
    rolloutPhase: 'A',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Everyday 3-seater auto-rickshaw rides for accessible doorstep urban travel.',
    overview:
      '3-wheeler auto-rickshaw mobility for everyday city commutes. Accessible in controlled demonstration mode with transparent simulated fare calculation and landmark-based routing.',
    capacityDescription: 'Up to 3 passengers + small luggage',
    plannedHighlights: [
      'Up to 3 passengers for everyday city connectivity',
      'Transparent rate formula derived from road distance geometry',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },
  {
    id: 'E_RICKSHAW',
    slug: 'e_rickshaw',
    name: 'E-Rickshaw',
    icon: '⚡🛺',
    category: 'PASSENGER_MOBILITY',
    categoryLabel: 'Passenger Mobility',
    vehicleCategory: 'E_RICKSHAW',
    rolloutPhase: 'C',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Zero-emission electric neighborhood feeder rides for short last-mile hops.',
    overview:
      'Battery-powered feeder mobility connecting residential neighborhoods and local transit hubs within designated low-speed municipal zones. Accessible in controlled demonstration mode.',
    capacityDescription: 'Up to 4 passengers on short feeder routes',
    plannedHighlights: [
      'Up to 4 passengers for short neighborhood feeder routes',
      'Geofenced to local feeder zones (highways excluded in design)',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },
  {
    id: 'INTERCITY_CAB',
    slug: 'intercity_cab',
    name: 'Intercity Cab',
    icon: '🛣️',
    category: 'PASSENGER_MOBILITY',
    categoryLabel: 'Passenger Mobility',
    vehicleCategory: 'CAB',
    rolloutPhase: 'C',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Scheduled outstation AC cars for highway travel between cities and towns.',
    overview:
      'Intercity highway car service for scheduled one-way and round-trip travel between regional cities. Accessible in controlled demonstration mode with intercity route options and simulated booking.',
    capacityDescription: 'Up to 4 passengers + outstation luggage',
    plannedHighlights: [
      'Up to 4 passengers with outstation luggage capacity',
      'Scheduled departure and highway safety tracking simulation',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },
  {
    id: 'CARPOOLING',
    slug: 'carpooling',
    name: 'Carpooling',
    icon: '🤝',
    category: 'PASSENGER_MOBILITY',
    categoryLabel: 'Passenger Mobility',
    vehicleCategory: 'CAB',
    rolloutPhase: 'C',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Shared commuter seat-pooling along common daily office and campus routes.',
    overview:
      'Non-commercial commuter seat-sharing designed around verified daily corridors. Accessible in controlled demonstration mode with simulated corridor matching and cost-sharing calculations.',
    capacityDescription: '1 to 3 shared commuter seats per car',
    plannedHighlights: [
      '1 to 3 shared commuter seats on matched corridors',
      'Non-commercial cost-sharing governance model',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },

  // ── B. Parcel & Local Goods (8–10) ───────────────────────────────────────
  {
    id: 'BIKE_PARCEL',
    slug: 'bike_parcel',
    name: 'Bike Parcel',
    icon: '📦',
    category: 'PARCEL_LOCAL_GOODS',
    categoryLabel: 'Parcel & Local Goods',
    vehicleCategory: 'BIKE',
    rolloutPhase: 'D',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Point-to-point intra-city express delivery for small documents and packages.',
    overview:
      'Hyperlocal two-wheeler delivery for small parcels, documents, and retail packages with Dual-PIN custody chain and Proof-of-Delivery verification. Accessible in controlled demonstration mode.',
    capacityDescription: 'Documents, food, small electronics up to 5 kg',
    plannedHighlights: [
      'Compact parcels and documents up to 5 kg',
      'Dual-PIN pickup/delivery & photo POD workflow simulation',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },
  {
    id: 'SCOOTER_PARCEL',
    slug: 'scooter_parcel',
    name: 'Scooter Parcel',
    icon: '🛍️',
    category: 'PARCEL_LOCAL_GOODS',
    categoryLabel: 'Parcel & Local Goods',
    vehicleCategory: 'BIKE',
    rolloutPhase: 'D',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Flat-floorboard local delivery suited for retail boxes and careful handling.',
    overview:
      'Scooter-based hyperlocal delivery utilizing flat-floorboard storage for retail orders, bakery boxes, and delicate packages. Accessible in controlled demonstration mode.',
    capacityDescription: 'Delicate food, retail boxes, parcels up to 10 kg',
    plannedHighlights: [
      'Flat-floorboard carrying capacity up to 10 kg',
      'Tamper-evident handling and Dual-PIN verification simulation',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },
  {
    id: 'E_RICKSHAW_GOODS',
    slug: 'e_cart_goods',
    name: 'E-Cart Goods',
    icon: '🔋🛒',
    category: 'PARCEL_LOCAL_GOODS',
    categoryLabel: 'Parcel & Local Goods',
    vehicleCategory: 'E_RICKSHAW',
    rolloutPhase: 'D',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Electric cargo carts for short-distance local shop and market restocking.',
    overview:
      'Zero-emission electric three-wheeler goods delivery tailored for local markets, shops, and short commercial trips. Accessible in controlled demonstration mode.',
    capacityDescription: 'Bulk cartons, wholesale sacks up to 250 kg',
    plannedHighlights: [
      'Local commercial goods carriage up to 250 kg payload',
      'Zero-emission electric cart operations in urban market zones',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },

  // ── C. Commercial & Freight Logistics (11–14) ────────────────────────────
  {
    id: 'MINI_TRUCK',
    slug: 'mini_truck',
    name: 'Mini Truck',
    icon: '🚐',
    category: 'COMMERCIAL_FREIGHT',
    categoryLabel: 'Commercial & Freight Logistics',
    vehicleCategory: 'MINI_TRUCK',
    rolloutPhase: 'E',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Compact commercial mini-trucks for intra-city furniture and shop shifting.',
    overview:
      'Light commercial vehicle logistics for apartment shifting, appliance transport, and wholesale deliveries. Accessible in controlled demonstration mode with payload selection and simulated dispatch.',
    capacityDescription: 'Light commercial cargo (750 kg class)',
    plannedHighlights: [
      'Light commercial payload class up to 750 kg limit',
      'Structured cargo manifest and Dual-PIN handover simulation',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },
  {
    id: 'PICKUP_TRUCK',
    slug: 'pickup_truck',
    name: 'Pickup Truck',
    icon: '🛻',
    category: 'COMMERCIAL_FREIGHT',
    categoryLabel: 'Commercial & Freight Logistics',
    vehicleCategory: 'MINI_TRUCK',
    rolloutPhase: 'E',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Medium-capacity commercial pickups for wholesale supplies and bulk loads.',
    overview:
      'Commercial pickup logistics for industrial hardware, bulk retail stock, and multi-stop business deliveries. Accessible in controlled demonstration mode.',
    capacityDescription: 'Commercial pickup cargo (1,500 kg class)',
    plannedHighlights: [
      'Commercial pickup class up to 1,500 kg limit',
      'Secured load checklist and electronic POD simulation',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },
  {
    id: 'GOODS_TRUCK',
    slug: 'goods_truck',
    name: 'Goods Truck',
    icon: '🚚',
    category: 'COMMERCIAL_FREIGHT',
    categoryLabel: 'Commercial & Freight Logistics',
    vehicleCategory: 'MINI_TRUCK',
    rolloutPhase: 'E',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Full-truckload commercial freight for warehouse and industrial distribution.',
    overview:
      'Medium and heavy goods truck service for factory, warehouse, and industrial corridor freight. Accessible in controlled demonstration mode with electronic Consignment Note and simulated E-Way Bill fields.',
    capacityDescription: 'Full-truckload commercial cargo (9,000 kg class)',
    plannedHighlights: [
      'Full-truckload commercial cargo up to 9,000 kg class',
      'Consignment Note (Bilty) and E-Way Bill simulation workflow',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },
  {
    id: 'INTERCITY_LOGISTICS',
    slug: 'intercity_logistics',
    name: 'Intercity Logistics',
    icon: '🚛',
    category: 'COMMERCIAL_FREIGHT',
    categoryLabel: 'Commercial & Freight Logistics',
    vehicleCategory: 'MINI_TRUCK',
    rolloutPhase: 'E',
    availabilityLabel: AVAILABILITY_LABELS.RESTRICTED_DEMO,
    bookingEnabled: false,
    dispatchEnabled: false,
    paymentEnabled: false,
    restrictedSyntheticDemoEnabled: true,
    shortDescription: 'Long-haul multi-axle highway cargo transport across intercity corridors.',
    overview:
      'Long-haul intercity freight corridor service for commercial supply chains. Accessible in controlled demonstration mode with multi-axle cargo simulations and highway route tracking.',
    capacityDescription: 'Long-haul multi-axle corridor freight (16,000 kg class)',
    plannedHighlights: [
      'Long-haul highway freight up to 16,000 kg class',
      'Corridor tracking and E-Way Bill check simulation',
      'Tested in controlled simulation mode with simulated partner matching',
    ],
    demoSafetyNotice:
      'Available in controlled demonstration mode (DEMO_MODE=true). Interactive simulated booking, routing, and lifecycle testing enabled; live commercial booking, dispatch, and payments remain disabled.',
  },
]);

export function findServiceBySlugOrId(rawKey, list = DEFAULT_SERVICES_CATALOGUE) {
  if (!rawKey || typeof rawKey !== 'string') return null;
  const norm = rawKey.trim().toLowerCase().replace(/[-\s]+/g, '_');
  return (
    list.find(
      (s) =>
        s.slug.toLowerCase() === norm ||
        s.id.toLowerCase() === norm,
    ) || null
  );
}

export function getAvailabilityBadgeStyle(label) {
  if (label === AVAILABILITY_LABELS.RESTRICTED_DEMO) {
    return {
      backgroundColor: '#ecfdf5',
      color: '#047857',
      border: '1px solid #a7f3d0',
    };
  }
  if (label === AVAILABILITY_LABELS.PILOT_PENDING) {
    return {
      backgroundColor: '#eff6ff',
      color: '#1d4ed8',
      border: '1px solid #bfdbfe',
    };
  }
  if (label === AVAILABILITY_LABELS.NOT_AVAILABLE) {
    return {
      backgroundColor: '#f1f5f9',
      color: '#475569',
      border: '1px solid #cbd5e1',
    };
  }
  return {
    backgroundColor: '#fffbeb',
    color: '#b45309',
    border: '1px solid #fde68a',
  };
}

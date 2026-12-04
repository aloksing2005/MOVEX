/**
 * MOVEX — Fare Configuration & Constants
 *
 * Defines vehicle categories, service types, base rates, per-km rates, and estimation rules.
 * All numbers are centralized here rather than scattered across controllers.
 */

export const SERVICE_TYPES = Object.freeze({
  RIDE: 'RIDE',
  ROOM_SHIFTING: 'ROOM_SHIFTING',
  PARCEL: 'PARCEL',
});

export const SERVICE_TYPE_LIST = Object.values(SERVICE_TYPES);

export const VEHICLE_CATEGORIES = Object.freeze({
  BIKE: 'BIKE',
  SCOOTER: 'SCOOTER',
  AUTO: 'AUTO',
  CAB: 'CAB',
  E_RICKSHAW: 'E_RICKSHAW',
  MINI_TRUCK: 'MINI_TRUCK',
  PICKUP_TRUCK: 'PICKUP_TRUCK',
  GOODS_TRUCK: 'GOODS_TRUCK',
});

export const VEHICLE_CATEGORY_LIST = Object.values(VEHICLE_CATEGORIES);

/**
 * Normalizes vehicle category input, supporting 'CAR' as a seamless alias for 'CAB',
 * 'TRUCK' as an alias for 'MINI_TRUCK', 'ELECTRIC_RICKSHAW' as an alias for 'E_RICKSHAW',
 * 'MOTORCYCLE' / 'BIKE_TAXI' as aliases for 'BIKE', and 'SCOOTER_TAXI' as alias for 'SCOOTER'.
 *
 * @param {string} [category]
 * @returns {string|null}
 */
export function normalizeVehicleCategory(category) {
  if (!category || typeof category !== 'string') return null;
  const upper = category.trim().toUpperCase().replace(/[-\s]+/g, '_');
  if (upper === 'CAR') return VEHICLE_CATEGORIES.CAB;
  if (upper === 'TRUCK') return VEHICLE_CATEGORIES.MINI_TRUCK;
  if (upper === 'PICKUP' || upper === 'PICKUP_TRUCK') return VEHICLE_CATEGORIES.PICKUP_TRUCK;
  if (upper === 'HEAVY_TRUCK' || upper === 'GOODS_TRUCK') return VEHICLE_CATEGORIES.GOODS_TRUCK;
  if (upper === 'ELECTRIC_RICKSHAW' || upper === 'E_RICKSHAW') return VEHICLE_CATEGORIES.E_RICKSHAW;
  if (upper === 'BIKE_TAXI' || upper === 'MOTORCYCLE') return VEHICLE_CATEGORIES.BIKE;
  if (upper === 'SCOOTER_TAXI') return VEHICLE_CATEGORIES.SCOOTER;
  return upper;
}

/**
 * Deterministic pricing configuration per vehicle category.
 * - baseFare: Fixed cost covering the base distance
 * - baseDistanceKm: Distance included in the base fare
 * - perKmRate: Charge per kilometer after base distance
 * - minimumFare: Absolute minimum ride charge
 * - avgSpeedKmh: Average urban travel speed used for duration estimation
 */
export const FARE_CONFIG = Object.freeze({
  [VEHICLE_CATEGORIES.BIKE]: {
    name: 'MOVEX Bike',
    baseFare: 25,
    baseDistanceKm: 1.5,
    perKmRate: 12,
    minimumFare: 30,
    avgSpeedKmh: 30,
    capacity: '1 Passenger',
    description: 'Fastest through traffic for solo travellers',
    eligibleServices: [SERVICE_TYPES.RIDE, SERVICE_TYPES.PARCEL],
  },
  [VEHICLE_CATEGORIES.SCOOTER]: {
    name: 'MOVEX Scooter',
    baseFare: 22,
    baseDistanceKm: 1.5,
    perKmRate: 11,
    minimumFare: 28,
    avgSpeedKmh: 28,
    capacity: '1 Passenger',
    description: 'Comfortable, step-through urban gearless two-wheeler mobility',
    eligibleServices: [SERVICE_TYPES.RIDE, SERVICE_TYPES.PARCEL],
  },
  [VEHICLE_CATEGORIES.AUTO]: {
    name: 'MOVEX Auto',
    baseFare: 40,
    baseDistanceKm: 2.0,
    perKmRate: 18,
    minimumFare: 50,
    avgSpeedKmh: 24,
    capacity: '3 Passengers',
    description: 'Convenient and economical for daily commutes',
    eligibleServices: [SERVICE_TYPES.RIDE],
  },
  [VEHICLE_CATEGORIES.CAB]: {
    name: 'MOVEX Car',
    baseFare: 75,
    baseDistanceKm: 2.5,
    perKmRate: 25,
    minimumFare: 90,
    avgSpeedKmh: 32,
    capacity: '4 Passengers',
    description: 'Comfortable air-conditioned city travel',
    eligibleServices: [SERVICE_TYPES.RIDE],
  },
  [VEHICLE_CATEGORIES.E_RICKSHAW]: {
    name: 'MOVEX E-Rickshaw',
    baseFare: 15,
    baseDistanceKm: 1.5,
    perKmRate: 5,
    minimumFare: 20,
    avgSpeedKmh: 18,
    capacity: '4 Passengers',
    description: 'Eco-friendly, budget-first neighbourhood transit',
    eligibleServices: [SERVICE_TYPES.RIDE, SERVICE_TYPES.PARCEL],
  },
  [VEHICLE_CATEGORIES.MINI_TRUCK]: {
    name: 'MOVEX Mini Truck',
    baseFare: 450,
    baseDistanceKm: 3.0,
    perKmRate: 35,
    minimumFare: 500,
    avgSpeedKmh: 25,
    capacity: 'Room Shifting & Cargo',
    description: 'Dependable mini-truck for room shifting and freight delivery',
    eligibleServices: [SERVICE_TYPES.ROOM_SHIFTING, SERVICE_TYPES.PARCEL],
  },
  [VEHICLE_CATEGORIES.PICKUP_TRUCK]: {
    name: 'MOVEX Pickup Truck (1.5T)',
    baseFare: 750,
    baseDistanceKm: 4.0,
    perKmRate: 45,
    minimumFare: 850,
    avgSpeedKmh: 30,
    capacity: '1.5 Tonne Payload',
    description: 'Medium commercial pickup for home relocation and machinery',
    eligibleServices: [SERVICE_TYPES.ROOM_SHIFTING, SERVICE_TYPES.PARCEL],
  },
  [VEHICLE_CATEGORIES.GOODS_TRUCK]: {
    name: 'MOVEX Heavy Goods Truck',
    baseFare: 2200,
    baseDistanceKm: 15.0,
    perKmRate: 65,
    minimumFare: 2500,
    avgSpeedKmh: 35,
    capacity: 'Full Truck Load (FTL)',
    description: 'Heavy multi-axle freight and industrial transport',
    eligibleServices: [SERVICE_TYPES.PARCEL],
  },
});

/**
 * Parcel delivery operational limits
 */
export const PARCEL_LIMITS = Object.freeze({
  TRUCK_MAX_DISTANCE_KM: 50,
});

/**
 * Parcel delivery category and package classifications
 */
export const PARCEL_CATEGORIES = Object.freeze({
  DOCUMENTS: 'DOCUMENTS',
  ELECTRONICS: 'ELECTRONICS',
  FOOD_GROCERY: 'FOOD_GROCERY',
  CLOTHING: 'CLOTHING',
  FRAGILE: 'FRAGILE',
  OTHER: 'OTHER',
});

export const PARCEL_CATEGORY_LIST = Object.values(PARCEL_CATEGORIES);

export const PACKAGE_SIZES = Object.freeze({
  SMALL: 'SMALL',
  MEDIUM: 'MEDIUM',
  LARGE: 'LARGE',
});

export const PACKAGE_SIZE_LIST = Object.values(PACKAGE_SIZES);

/**
 * Room shifting classification types
 */
export const SHIFTING_TYPES = Object.freeze({
  ONE_RK: '1_RK',
  ONE_BHK: '1_BHK',
  TWO_BHK: '2_BHK',
  THREE_BHK: '3_BHK',
  FEW_ITEMS: 'FEW_ITEMS',
});

export const SHIFTING_TYPE_LIST = Object.values(SHIFTING_TYPES);

/**
 * Constraints on ride distance and duration for validation
 */
export const RIDE_LIMITS = Object.freeze({
  MIN_DISTANCE_KM: 0.5,
  MAX_DISTANCE_KM: 150,
  INTERCITY_MAX_DISTANCE_KM: 2500,
  ROAD_DETOUR_FACTOR: 1.25, // Multiplier for straight-line Haversine to simulate road curvature
  DEFAULT_PROTOTYPE_DISTANCE_KM: 6.5, // Standard sample distance when text addresses have no coordinates
});

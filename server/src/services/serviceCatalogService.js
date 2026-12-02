/**
 * MOVEX — Multi-Service Catalog Engine & Specialized Tariff Calculator
 *
 * Implements distinct, non-generic fare calculation, operational constraint
 * checking, and dispatch modeling across all 14 MOVEX services.
 */

import {
  SERVICE_IDS,
  SERVICE_SECTORS,
  SERVICE_CATALOG,
  getServiceDefinition,
  READINESS_STATUS,
} from '../config/serviceCatalog.js';
import {
  SERVICE_AVAILABILITY_CONFIG,
  ORDERED_SERVICE_IDS,
} from '../config/serviceAvailability.js';
import { AppError } from '../utils/AppError.js';

/**
 * Validates whether a trip distance and parameters satisfy service-specific constraints.
 *
 * @param {string} serviceId
 * @param {object} params
 * @param {number} params.distanceKm
 * @param {number} [params.weightKg]
 * @param {number} [params.seatsRequested]
 * @param {number} [params.helpersCount]
 * @param {number} [params.floorsWithoutLift]
 * @param {boolean} [params.isOneWay]
 * @param {boolean} [params.isNightTime]
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateServiceBookingConstraints(serviceId, params = {}) {
  const service = getServiceDefinition(serviceId);
  if (!service) {
    return { valid: false, errors: [`Unknown service identifier '${serviceId}'`] };
  }

  const errors = [];
  const distance = Number(params.distanceKm);

  if (isNaN(distance) || distance <= 0) {
    errors.push('Valid trip distance in kilometers is required.');
  }

  // Service-specific distance thresholds
  if (serviceId === SERVICE_IDS.E_RICKSHAW && distance > 12) {
    errors.push('E-Rickshaw passenger transit is restricted to short neighborhood feeder trips up to 12 km.');
  }

  if (serviceId === SERVICE_IDS.E_RICKSHAW_GOODS && distance > 15) {
    errors.push('E-Cart goods delivery is restricted to local commercial zones up to 15 km.');
  }

  if (serviceId === SERVICE_IDS.INTERCITY_CAB && distance < 30) {
    errors.push('Intercity Cab booking requires a minimum highway distance of 30 km.');
  }

  if (serviceId === SERVICE_IDS.INTERCITY_LOGISTICS && distance < 50) {
    errors.push('Intercity Logistics requires a minimum regional freight corridor distance of 50 km.');
  }

  // Weight constraints for parcel and logistics
  if (params.weightKg !== undefined && params.weightKg !== null) {
    const w = Number(params.weightKg);
    if (isNaN(w) || w <= 0) {
      errors.push('Parcel/cargo weight must be a positive number.');
    } else if (service.capacity.maxWeightKg && w > service.capacity.maxWeightKg) {
      errors.push(
        `Cargo weight ${w} kg exceeds maximum permitted capacity of ${service.capacity.maxWeightKg} kg for ${service.name}.`,
      );
    }
  }

  // Seat constraints for carpooling
  if (serviceId === SERVICE_IDS.CARPOOLING) {
    const seats = Number(params.seatsRequested || 1);
    if (isNaN(seats) || seats < 1 || seats > 3) {
      errors.push('Carpooling allows booking between 1 and 3 seats per vehicle.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Calculates deterministic fare for any of the 14 MOVEX services using its unique algorithm.
 *
 * @param {string} serviceId
 * @param {object} params
 * @param {number} params.distanceKm
 * @param {number} [params.durationMinutes]
 * @param {number} [params.weightKg]
 * @param {number} [params.seatsRequested=1]
 * @param {number} [params.helpersCount=0]
 * @param {number} [params.floorsWithoutLift=0]
 * @param {boolean} [params.isOneWay=true]
 * @param {boolean} [params.isNightTime=false]
 * @param {boolean} [params.fragile=false]
 * @returns {object} Detailed itemized fare breakdown
 */
export function calculateServiceFare(serviceId, params = {}) {
  const service = getServiceDefinition(serviceId);
  if (!service) {
    throw new AppError(`Unknown service identifier '${serviceId}'`, 400);
  }

  const validation = validateServiceBookingConstraints(serviceId, params);
  if (!validation.valid) {
    throw new AppError(validation.errors.join(' '), 400);
  }

  const distance = Math.max(0.1, Number(params.distanceKm));
  const pricing = service.pricingModel;

  let baseFare = pricing.baseFare;
  let distanceCharge = 0;
  let timeCharge = 0;
  let extraCharges = {};
  let subtotal = 0;

  // 1. Distance & Time charges based on service pricing model
  if (distance > pricing.baseDistanceKm) {
    const extraKm = distance - pricing.baseDistanceKm;
    distanceCharge = Math.round(extraKm * pricing.perKmRate * 100) / 100;
  }

  if (pricing.perMinuteRate && params.durationMinutes) {
    timeCharge = Math.round(Number(params.durationMinutes) * pricing.perMinuteRate * 100) / 100;
  }

  subtotal = baseFare + distanceCharge + timeCharge;

  // 2. Service-specific surcharge / fee calculation
  switch (serviceId) {
    case SERVICE_IDS.CAR_CAB:
    case SERVICE_IDS.BIKE_TAXI:
    case SERVICE_IDS.SCOOTER_TAXI:
    case SERVICE_IDS.AUTO_RICKSHAW:
    case SERVICE_IDS.E_RICKSHAW: {
      if (params.isNightTime && pricing.nightSurchargeMultiplier > 1.0) {
        const nightExtra = Math.round(subtotal * (pricing.nightSurchargeMultiplier - 1.0));
        extraCharges.nightSurcharge = nightExtra;
        subtotal += nightExtra;
      }
      break;
    }

    case SERVICE_IDS.INTERCITY_CAB: {
      extraCharges.driverDailyAllowance = pricing.driverDailyAllowance;
      subtotal += pricing.driverDailyAllowance;

      if (params.isOneWay && pricing.deadheadKmCharge > 0) {
        const deadheadCharge = Math.round(distance * pricing.deadheadKmCharge);
        extraCharges.deadheadCharge = deadheadCharge;
        subtotal += deadheadCharge;
      }
      break;
    }

    case SERVICE_IDS.CARPOOLING: {
      const seats = Math.max(1, Math.min(3, Number(params.seatsRequested || 1)));
      // Per-seat pricing with strict statutory cost-recovery ceiling
      const rawSeatFare = Math.round(subtotal * seats);
      const statutoryCeiling = Math.round(distance * pricing.maxStatutoryFareCapPerKm * seats);
      const cappedFare = Math.min(rawSeatFare, statutoryCeiling);
      extraCharges.seatsBooked = seats;
      extraCharges.statutoryCostCeiling = statutoryCeiling;
      subtotal = cappedFare;
      break;
    }

    case SERVICE_IDS.BIKE_PARCEL: {
      const weight = Number(params.weightKg || pricing.baseWeightKg);
      if (weight > pricing.baseWeightKg) {
        const extraKg = Math.ceil(weight - pricing.baseWeightKg);
        const weightFee = extraKg * pricing.perKgSurchargeAboveBase;
        extraCharges.weightSurcharge = weightFee;
        subtotal += weightFee;
      }
      break;
    }

    case SERVICE_IDS.SCOOTER_PARCEL: {
      const weight = Number(params.weightKg || pricing.baseWeightKg);
      if (weight > pricing.baseWeightKg) {
        const extraKg = Math.ceil(weight - pricing.baseWeightKg);
        const weightFee = extraKg * pricing.perKgSurchargeAboveBase;
        extraCharges.weightSurcharge = weightFee;
        subtotal += weightFee;
      }
      if (params.fragile && pricing.fragileHandlingFee) {
        extraCharges.fragileHandlingFee = pricing.fragileHandlingFee;
        subtotal += pricing.fragileHandlingFee;
      }
      break;
    }

    case SERVICE_IDS.E_RICKSHAW_GOODS:
    case SERVICE_IDS.MINI_TRUCK:
    case SERVICE_IDS.PICKUP_TRUCK: {
      const helpers = Math.max(0, Number(params.helpersCount || 0));
      if (helpers > 0 && pricing.helperFeePerPerson) {
        const totalHelperFee = helpers * pricing.helperFeePerPerson;
        extraCharges.helperLaborFee = totalHelperFee;
        extraCharges.helpersCount = helpers;
        subtotal += totalHelperFee;
      }
      const floors = Math.max(0, Number(params.floorsWithoutLift || 0));
      if (floors > 0 && pricing.floorSurchargeWithoutLiftPerFloor) {
        const floorFee = floors * pricing.floorSurchargeWithoutLiftPerFloor;
        extraCharges.floorCarryingFee = floorFee;
        extraCharges.floorsWithoutLift = floors;
        subtotal += floorFee;
      }
      break;
    }

    case SERVICE_IDS.GOODS_TRUCK: {
      extraCharges.eWayBillMandatory = true;
      break;
    }

    case SERVICE_IDS.INTERCITY_LOGISTICS: {
      extraCharges.transitTollTerms = 'Settled at actuals via Fastag / Customer bill';
      break;
    }
  }

  // 3. Minimum fare enforcement
  const enforcedFare = Math.round(Math.max(subtotal, pricing.minimumFare || 0));

  // 4. GST calculation
  const gstRate = pricing.gstRate || 0.0;
  const gstAmount = Math.round(enforcedFare * gstRate * 100) / 100;
  const totalCustomerPayable = Math.round(enforcedFare + gstAmount);

  return {
    serviceId: service.id,
    serviceName: service.name,
    sector: service.sector,
    vehicleCategory: service.vehicleCategory,
    distanceKm: distance,
    baseFare,
    distanceCharge,
    timeCharge,
    extraCharges,
    minimumFareEnforced: enforcedFare > subtotal,
    netFare: enforcedFare,
    gst: {
      rate: gstRate,
      ratePercentage: `${gstRate * 100}%`,
      amount: gstAmount,
      model: pricing.gstModel,
    },
    totalPayable: totalCustomerPayable,
    platformCommission: pricing.platformCommission, // 0.0 under DEC-001
    currency: 'INR',
    governanceNotice: 'Calculated using MOVEX deterministic tariff engine. Zero hidden markups.',
  };
}

/**
 * Returns complete service portfolio with current implementation and legal status.
 *
 * @returns {Array<object>}
 */
export function getServicePortfolioOverview() {
  return ORDERED_SERVICE_IDS.map((serviceId) => {
    const service = SERVICE_CATALOG[serviceId];
    const availability = SERVICE_AVAILABILITY_CONFIG[serviceId];
    return {
      id: service.id,
      slug: availability.slug,
      name: service.name,
      displayName: availability.displayName,
      icon: availability.icon,
      category: availability.category,
      sector: service.sector,
      vehicleCategory: service.vehicleCategory,
      rolloutPhase: availability.rolloutPhase,
      availabilityLabel: availability.availabilityLabel,
      visibleInCatalog: availability.visibleInCatalog,
      bookingEnabled: availability.bookingEnabled,
      dispatchEnabled: availability.dispatchEnabled,
      paymentEnabled: availability.paymentEnabled,
      restrictedSyntheticDemoEnabled: availability.restrictedSyntheticDemoEnabled,
      shortDescription: availability.shortDescription,
      readinessStatus: service.readinessStatus,
      pricingType: service.pricingModel.type,
      baseFare: service.pricingModel.baseFare,
      perKmRate: service.pricingModel.perKmRate,
      dispatchModel: service.dispatch.model,
      regulatoryDependenciesCount: service.regulatoryDependencies.length,
      regulatoryDependencies: service.regulatoryDependencies,
    };
  });
}


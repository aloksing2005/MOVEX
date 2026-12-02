/**
 * MOVEX — Real-World Multi-Service Catalog & Operational Configuration
 *
 * Implements the complete 14-service Indian mobility, passenger transport,
 * hyperlocal parcel delivery, and logistics catalog.
 *
 * Each service is configured with dedicated, non-generic operational rules:
 * - Specific vehicle categories and technical specifications
 * - Distinct fare calculation algorithm & tariff parameters
 * - Specialized dispatch & matching model
 * - Service-specific cancellation and refund policies
 * - Safety, tracking, and transit insurance controls
 * - State and municipal regulatory prerequisites (MP / Indore Pilot)
 */

export const SERVICE_SECTORS = Object.freeze({
  PASSENGER_MOBILITY: 'PASSENGER_MOBILITY',
  PARCEL_LOGISTICS: 'PARCEL_LOGISTICS',
});

export const SERVICE_IDS = Object.freeze({
  // Passenger Mobility (1 to 7)
  CAR_CAB: 'CAR_CAB',
  BIKE_TAXI: 'BIKE_TAXI',
  SCOOTER_TAXI: 'SCOOTER_TAXI',
  AUTO_RICKSHAW: 'AUTO_RICKSHAW',
  E_RICKSHAW: 'E_RICKSHAW',
  INTERCITY_CAB: 'INTERCITY_CAB',
  CARPOOLING: 'CARPOOLING',

  // Parcel & Logistics (8 to 14)
  BIKE_PARCEL: 'BIKE_PARCEL',
  SCOOTER_PARCEL: 'SCOOTER_PARCEL',
  E_RICKSHAW_GOODS: 'E_RICKSHAW_GOODS',
  MINI_TRUCK: 'MINI_TRUCK',
  PICKUP_TRUCK: 'PICKUP_TRUCK',
  GOODS_TRUCK: 'GOODS_TRUCK',
  INTERCITY_LOGISTICS: 'INTERCITY_LOGISTICS',
});

export const SERVICE_ID_LIST = Object.values(SERVICE_IDS);

export const DISPATCH_MODELS = Object.freeze({
  PROXIMITY_SEQUENTIAL: 'PROXIMITY_SEQUENTIAL',
  BATCHED_RING: 'BATCHED_RING',
  BROADCAST_POOL: 'BROADCAST_POOL',
  CORRIDOR_WAYPOINT_MATCH: 'CORRIDOR_WAYPOINT_MATCH',
  SCHEDULED_AUCTION: 'SCHEDULED_AUCTION',
});

export const READINESS_STATUS = Object.freeze({
  NOT_IMPLEMENTED: 'NOT IMPLEMENTED',
  PARTIALLY_IMPLEMENTED: 'PARTIALLY IMPLEMENTED',
  IMPLEMENTED_TESTING_REQUIRED: 'IMPLEMENTED — TESTING REQUIRED',
  SOFTWARE_READY: 'SOFTWARE READY',
  LEGAL_OPERATIONAL_BLOCKED: 'LEGAL / OPERATIONAL BLOCKED',
  APPROVED_CONTROLLED_PILOT: 'APPROVED FOR CONTROLLED PILOT',
  APPROVED_PUBLIC_COMMERCIAL_LAUNCH: 'APPROVED FOR PUBLIC COMMERCIAL LAUNCH',
});

/**
 * Complete Service Definition Catalog for all 14 MOVEX Services
 */
export const SERVICE_CATALOG = Object.freeze({
  // =========================================================================
  // PASSENGER MOBILITY SERVICES (1–7)
  // =========================================================================

  [SERVICE_IDS.CAR_CAB]: {
    id: SERVICE_IDS.CAR_CAB,
    name: 'MOVEX Cab (Car)',
    sector: SERVICE_SECTORS.PASSENGER_MOBILITY,
    description: 'Comfortable air-conditioned 4-seater city car travel for personal and family commutes.',
    icon: '🚗',
    vehicleCategory: 'CAB',
    capacity: {
      passengers: 4,
      luggageKg: 50,
      description: 'Up to 4 passengers + 2 medium suitcases',
    },
    vehicleRequirements: {
      types: ['Sedan', 'Hatchback', 'Compact SUV'],
      plateColor: 'Yellow Commercial (Transport)',
      minEngineCc: 1000,
      airConditioning: true,
      gpsSpeedGovernor: true,
      emergencyButton: true,
    },
    pricingModel: {
      type: 'URBAN_METERED',
      baseFare: 75,
      baseDistanceKm: 2.5,
      perKmRate: 25,
      perMinuteRate: 1.5,
      minimumFare: 90,
      nightSurchargeMultiplier: 1.25, // 23:00 to 05:00
      deadheadKmCharge: 0,
      gstRate: 0.05, // 5% CGST/SGST under Section 9(5) CGST Act
      gstModel: 'AGGREGATOR_REMITTANCE_SEC_9_5',
      platformCommission: 0.0, // DEC-001 0% driver commission model
    },
    dispatch: {
      model: DISPATCH_MODELS.PROXIMITY_SEQUENTIAL,
      searchRadiusKm: 5.0,
      offerTimeoutSeconds: 30,
      maxOfferRounds: 3,
    },
    cancellation: {
      freeCancellationMinutes: 3,
      cancellationFee: 50,
      driverWaitGraceMinutes: 5,
      driverWaitPerMinuteFee: 2.0,
    },
    safety: {
      sosIntegrated: true,
      otpStartRequired: true,
      routeDevianceAlert: true,
      maxContinuousDriverHours: 10,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'MP Aggregator Rules 2017 License',
      'Contract Carriage Permit (Form 47)',
      'Commercial Motor Insurance (Third-Party + Passenger Liability)',
      'Driver Commercial Badge (Indore RTO)',
      'Indore Police Verification',
    ],
  },

  [SERVICE_IDS.BIKE_TAXI]: {
    id: SERVICE_IDS.BIKE_TAXI,
    name: 'MOVEX Bike Taxi',
    sector: SERVICE_SECTORS.PASSENGER_MOBILITY,
    description: 'Fastest point-to-point urban transit for solo commuters navigating city congestion.',
    icon: '🏍️',
    vehicleCategory: 'BIKE',
    capacity: {
      passengers: 1,
      luggageKg: 5,
      description: '1 Solo passenger + 1 small backpack',
    },
    vehicleRequirements: {
      types: ['Motorcycle (Geared)'],
      minEngineCc: 100,
      maxAgeYears: 8,
      twoHelmetsMandatory: true,
      firstAidKit: true,
    },
    pricingModel: {
      type: 'URBAN_SOLO_METERED',
      baseFare: 25,
      baseDistanceKm: 1.5,
      perKmRate: 12,
      perMinuteRate: 0.75,
      minimumFare: 30,
      nightSurchargeMultiplier: 1.2,
      deadheadKmCharge: 0,
      gstRate: 0.05,
      gstModel: 'AGGREGATOR_REMITTANCE_SEC_9_5',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.PROXIMITY_SEQUENTIAL,
      searchRadiusKm: 3.5,
      offerTimeoutSeconds: 20,
      maxOfferRounds: 4,
    },
    cancellation: {
      freeCancellationMinutes: 2,
      cancellationFee: 20,
      driverWaitGraceMinutes: 3,
      driverWaitPerMinuteFee: 1.0,
    },
    safety: {
      sosIntegrated: true,
      otpStartRequired: true,
      speedGovernorLimitKmh: 60,
      helmetsVerifiedBySelfie: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'MP State Bike Taxi Regulatory Policy Notification',
      'Commercial Two-Wheeler Transport Conversion / Permit',
      'Mandatory Comprehensive Helmet Insurance',
      'Driver Character Certificate from Indore Police',
    ],
  },

  [SERVICE_IDS.SCOOTER_TAXI]: {
    id: SERVICE_IDS.SCOOTER_TAXI,
    name: 'MOVEX Scooter Taxi',
    sector: SERVICE_SECTORS.PASSENGER_MOBILITY,
    description: 'Comfortable, step-through urban gearless two-wheeler mobility for students and daily workers.',
    icon: '🛵',
    vehicleCategory: 'BIKE',
    capacity: {
      passengers: 1,
      luggageKg: 7,
      description: '1 Solo passenger + footboard luggage space',
    },
    vehicleRequirements: {
      types: ['Scooter (Gearless / EV Scooter)'],
      minEngineCc: 90,
      maxAgeYears: 7,
      twoHelmetsMandatory: true,
      womenCommuterPreferenceEligible: true,
    },
    pricingModel: {
      type: 'URBAN_SOLO_METERED',
      baseFare: 22,
      baseDistanceKm: 1.5,
      perKmRate: 11,
      perMinuteRate: 0.7,
      minimumFare: 28,
      nightSurchargeMultiplier: 1.2,
      deadheadKmCharge: 0,
      gstRate: 0.05,
      gstModel: 'AGGREGATOR_REMITTANCE_SEC_9_5',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.PROXIMITY_SEQUENTIAL,
      searchRadiusKm: 3.0,
      offerTimeoutSeconds: 20,
      maxOfferRounds: 4,
    },
    cancellation: {
      freeCancellationMinutes: 2,
      cancellationFee: 20,
      driverWaitGraceMinutes: 3,
      driverWaitPerMinuteFee: 1.0,
    },
    safety: {
      sosIntegrated: true,
      otpStartRequired: true,
      speedGovernorLimitKmh: 55,
      helmetsVerifiedBySelfie: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'MP State Two-Wheeler Aggregation Permission',
      'Commercial Registration / Transport Permit',
      'Pillion Rider Transit Personal Accident Cover',
    ],
  },

  [SERVICE_IDS.AUTO_RICKSHAW]: {
    id: SERVICE_IDS.AUTO_RICKSHAW,
    name: 'MOVEX Auto-Rickshaw',
    sector: SERVICE_SECTORS.PASSENGER_MOBILITY,
    description: 'Everyday economical doorstep 3-seater auto travel across Indore residential and commercial hubs.',
    icon: '🛺',
    vehicleCategory: 'AUTO',
    capacity: {
      passengers: 3,
      luggageKg: 20,
      description: 'Up to 3 passengers + 1 small suitcase / shopping bags',
    },
    vehicleRequirements: {
      types: ['CNG / Petrol Auto-Rickshaw (3-Wheeler)'],
      plateColor: 'Yellow Commercial',
      validMeterOrGPS: true,
      fitnessCertificate: true,
    },
    pricingModel: {
      type: 'GOVERNMENT_TARIFF_TIED',
      baseFare: 40,
      baseDistanceKm: 2.0,
      perKmRate: 18,
      perMinuteRate: 1.0,
      minimumFare: 50,
      nightSurchargeMultiplier: 1.25, // 23:00 to 05:00
      deadheadKmCharge: 0,
      gstRate: 0.05,
      gstModel: 'AGGREGATOR_REMITTANCE_SEC_9_5',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.PROXIMITY_SEQUENTIAL,
      searchRadiusKm: 4.0,
      offerTimeoutSeconds: 25,
      maxOfferRounds: 3,
    },
    cancellation: {
      freeCancellationMinutes: 3,
      cancellationFee: 30,
      driverWaitGraceMinutes: 4,
      driverWaitPerMinuteFee: 1.5,
    },
    safety: {
      sosIntegrated: true,
      otpStartRequired: true,
      driverBadgeVerification: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'Indore RTO Auto-Rickshaw Stage/Contract Carriage Permit',
      'Driver 3-Wheeler Transport Badge',
      'Commercial Vehicle Fitness & PUC',
      'Section 9(5) CGST Compliance',
    ],
  },

  [SERVICE_IDS.E_RICKSHAW]: {
    id: SERVICE_IDS.E_RICKSHAW,
    name: 'MOVEX E-Rickshaw',
    sector: SERVICE_SECTORS.PASSENGER_MOBILITY,
    description: 'Eco-friendly, quiet neighborhood feeder transit connecting residential colonies to metro & bus stands.',
    icon: '🛺⚡',
    vehicleCategory: 'E_RICKSHAW',
    capacity: {
      passengers: 4,
      luggageKg: 15,
      description: 'Up to 4 passengers for short-hop neighborhood rides',
    },
    vehicleRequirements: {
      types: ['Electric E-Rickshaw (L3M / L5M)'],
      maxMotorPowerKw: 4.0,
      maxSpeedKmh: 25,
      zoneRestricted: true,
    },
    pricingModel: {
      type: 'FEEDER_LOW_COST',
      baseFare: 15,
      baseDistanceKm: 1.5,
      perKmRate: 5,
      perMinuteRate: 0.5,
      minimumFare: 20,
      nightSurchargeMultiplier: 1.1,
      deadheadKmCharge: 0,
      gstRate: 0.05,
      gstModel: 'AGGREGATOR_REMITTANCE_SEC_9_5',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.BATCHED_RING,
      searchRadiusKm: 2.5,
      offerTimeoutSeconds: 30,
      maxOfferRounds: 2,
    },
    cancellation: {
      freeCancellationMinutes: 2,
      cancellationFee: 10,
      driverWaitGraceMinutes: 3,
      driverWaitPerMinuteFee: 0.5,
    },
    safety: {
      sosIntegrated: true,
      otpStartRequired: true,
      geoFencedZoneEnforcement: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'Indore Municipal Corporation (IMC) E-Rickshaw Route Feeder Permit',
      'E-Rickshaw Driving License (Form 4)',
      'Vehicle Trade / Fitness Certificate',
    ],
  },

  [SERVICE_IDS.INTERCITY_CAB]: {
    id: SERVICE_IDS.INTERCITY_CAB,
    name: 'MOVEX Intercity Cab',
    sector: SERVICE_SECTORS.PASSENGER_MOBILITY,
    description: 'Dedicated long-distance highway travel connecting Indore to Bhopal, Ujjain, Dewas, Omkareshwar, etc.',
    icon: '🛣️🚗',
    vehicleCategory: 'CAB',
    capacity: {
      passengers: 4,
      luggageKg: 80,
      description: '4 passengers + 3 large suitcases',
    },
    vehicleRequirements: {
      types: ['Sedan', 'SUV (Innova, Ertiga)'],
      allIndiaTouristPermit_AITP: true,
      stateEntryTaxEnabled: true,
      fastagMandatory: true,
      dualAirbags_ABS: true,
    },
    pricingModel: {
      type: 'HIGHWAY_CORRIDOR',
      baseFare: 1500,
      baseDistanceKm: 60.0,
      perKmRate: 15,
      perMinuteRate: 0,
      minimumFare: 1500,
      driverDailyAllowance: 300,
      deadheadKmCharge: 12, // Charged when trip is one-way out-of-station
      tollIncluded: false, // Tolls settled at actuals via Fastag
      gstRate: 0.05,
      gstModel: 'AGGREGATOR_REMITTANCE_SEC_9_5',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.SCHEDULED_AUCTION,
      searchRadiusKm: 20.0,
      offerTimeoutSeconds: 120,
      advanceBookingNoticeHours: 2,
    },
    cancellation: {
      freeCancellationMinutes: 60,
      cancellationFee: 250,
      driverWaitGraceMinutes: 15,
      driverWaitPerMinuteFee: 3.0,
    },
    safety: {
      sosIntegrated: true,
      otpStartRequired: true,
      continuousHighwayGpsMonitoring: true,
      driverFatigueNightAlert: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'All India Tourist Permit (AITP) or MP State Intercity Permit',
      'Interstate Toll & State Border Tax Clearance',
      'Commercial Comprehensive Transit Insurance',
    ],
  },

  [SERVICE_IDS.CARPOOLING]: {
    id: SERVICE_IDS.CARPOOLING,
    name: 'MOVEX Carpooling',
    sector: SERVICE_SECTORS.PASSENGER_MOBILITY,
    description: 'Shared-cost corridor travel for verified verified commuters sharing identical work/intercity routes.',
    icon: '👥🚘',
    vehicleCategory: 'CAB',
    capacity: {
      passengers: 3,
      luggageKg: 15,
      description: 'Per-seat booking in private commuter car',
    },
    vehicleRequirements: {
      types: ['Private Passenger Car (White Plate)'],
      maxSeatsOffered: 3,
      validPrivateRegistration: true,
      strictNoProfitRule: true,
    },
    pricingModel: {
      type: 'COST_SHARING_PER_SEAT',
      baseFare: 40,
      baseDistanceKm: 5.0,
      perKmRate: 4.5,
      perMinuteRate: 0,
      minimumFare: 50,
      maxStatutoryFareCapPerKm: 6.0, // MoRTH advisory strict cost-recovery ceiling
      gstRate: 0.0, // Not a commercial carriage service; pure expense reimbursement
      gstModel: 'EXEMPT_EXPENSE_REIMBURSEMENT',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.CORRIDOR_WAYPOINT_MATCH,
      corridorToleranceKm: 2.0,
      departureWindowMinutes: 30,
    },
    cancellation: {
      freeCancellationMinutes: 120,
      cancellationFee: 30,
      driverWaitGraceMinutes: 5,
      driverWaitPerMinuteFee: 0,
    },
    safety: {
      sosIntegrated: true,
      otpStartRequired: true,
      corporateEmailOrGovtIdVerified: true,
      womenOnlyPoolOption: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'MoRTH Carpooling Advisory & Cost-Recovery Exemption Compliance',
      'White-Plate Private Vehicle Non-Commerciality Audit',
      'User Identity & Corporate Employer Verification Protocol',
    ],
  },

  // =========================================================================
  // PARCEL & LOGISTICS SERVICES (8–14)
  // =========================================================================

  [SERVICE_IDS.BIKE_PARCEL]: {
    id: SERVICE_IDS.BIKE_PARCEL,
    name: 'MOVEX Bike Parcel (Express)',
    sector: SERVICE_SECTORS.PARCEL_LOGISTICS,
    description: 'On-demand intra-city instant courier for documents, electronics, medicines, and packages up to 5 kg.',
    icon: '📦🏍️',
    vehicleCategory: 'BIKE',
    capacity: {
      maxWeightKg: 5.0,
      maxDimensionsCm: '40 x 30 x 20',
      description: 'Documents, food, small electronics up to 5 kg',
    },
    vehicleRequirements: {
      types: ['Motorcycle with courier carrier / delivery bag'],
      sealedDeliveryBag: true,
      waterproofCover: true,
    },
    pricingModel: {
      type: 'PARCEL_WEIGHT_TIERED',
      baseFare: 40,
      baseDistanceKm: 2.0,
      perKmRate: 14,
      perKgSurchargeAboveBase: 5,
      baseWeightKg: 2.0,
      minimumFare: 45,
      insuranceFeeOptIn: 10,
      gstRate: 0.18, // 18% GST under SAC 9968 (Courier & Parcel Services)
      gstModel: 'FORWARD_CHARGE_LOGISTICS',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.PROXIMITY_SEQUENTIAL,
      searchRadiusKm: 4.0,
      offerTimeoutSeconds: 30,
    },
    cancellation: {
      freeCancellationMinutes: 3,
      cancellationFee: 25,
      returnToOriginRateMultiplier: 0.8, // 80% charge if package rejected by receiver
    },
    safety: {
      senderOtpRequired: true,
      receiverOtpRequired: true,
      photoProofOfDelivery: true,
      restrictedGoodsDisclaimer: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'Goods Carriage Regulatory Compliance',
      'Commercial Courier & Logistics Registration',
      'Transit Goods Marine Insurance Policy',
      'Post Office Act & Prohibited Goods Protocol',
    ],
  },

  [SERVICE_IDS.SCOOTER_PARCEL]: {
    id: SERVICE_IDS.SCOOTER_PARCEL,
    name: 'MOVEX Scooter Parcel',
    sector: SERVICE_SECTORS.PARCEL_LOGISTICS,
    description: 'Fast local delivery for delicate food parcels, cakes, retail items, and packages up to 10 kg.',
    icon: '🍰🛵',
    vehicleCategory: 'BIKE',
    capacity: {
      maxWeightKg: 10.0,
      maxDimensionsCm: '50 x 40 x 30',
      description: 'Delicate food, retail boxes, parcels up to 10 kg',
    },
    vehicleRequirements: {
      types: ['Gearless Scooter with flat floorboard & insulated box'],
      levelPlatformFootboard: true,
    },
    pricingModel: {
      type: 'PARCEL_WEIGHT_TIERED',
      baseFare: 45,
      baseDistanceKm: 2.0,
      perKmRate: 13,
      perKgSurchargeAboveBase: 5,
      baseWeightKg: 3.0,
      minimumFare: 50,
      fragileHandlingFee: 15,
      gstRate: 0.18,
      gstModel: 'FORWARD_CHARGE_LOGISTICS',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.PROXIMITY_SEQUENTIAL,
      searchRadiusKm: 3.5,
      offerTimeoutSeconds: 30,
    },
    cancellation: {
      freeCancellationMinutes: 3,
      cancellationFee: 25,
      returnToOriginRateMultiplier: 0.8,
    },
    safety: {
      senderOtpRequired: true,
      receiverOtpRequired: true,
      photoProofOfDelivery: true,
      temperatureCareTag: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'Intra-City Goods Transportation Permission',
      'Courier Registration and Transit Coverage',
    ],
  },

  [SERVICE_IDS.E_RICKSHAW_GOODS]: {
    id: SERVICE_IDS.E_RICKSHAW_GOODS,
    name: 'MOVEX E-Cart Local Goods',
    sector: SERVICE_SECTORS.PARCEL_LOGISTICS,
    description: 'Zero-emission local freight delivery for wholesale market merchants, kirana stores & textile stock.',
    icon: '🛒⚡',
    vehicleCategory: 'E_RICKSHAW',
    capacity: {
      maxWeightKg: 250.0,
      maxVolumeCubicFeet: 35,
      description: 'Bulk cartons, wholesale sacks up to 250 kg',
    },
    vehicleRequirements: {
      types: ['Electric E-Cart / Loader (L5N Category)'],
      rearOpenOrCoveredTray: true,
      speedGovernorLimitKmh: 25,
    },
    pricingModel: {
      type: 'LOCAL_BULK_FREIGHT',
      baseFare: 120,
      baseDistanceKm: 2.0,
      perKmRate: 18,
      loadingWaitPerMinuteRate: 1.0,
      freeLoadingMinutes: 15,
      helperFeePerPerson: 100,
      minimumFare: 150,
      gstRate: 0.18,
      gstModel: 'FORWARD_CHARGE_LOGISTICS',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.BATCHED_RING,
      searchRadiusKm: 3.0,
      offerTimeoutSeconds: 45,
    },
    cancellation: {
      freeCancellationMinutes: 5,
      cancellationFee: 50,
      returnToOriginRateMultiplier: 1.0,
    },
    safety: {
      senderOtpRequired: true,
      receiverOtpRequired: true,
      photoProofOfDelivery: true,
      weightScaleValidation: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'E-Loader Commercial Registration (L5N)',
      'Indore Municipal Wholesale Market Loading Permit',
      'Commercial Goods Carriage Insurance',
    ],
  },

  [SERVICE_IDS.MINI_TRUCK]: {
    id: SERVICE_IDS.MINI_TRUCK,
    name: 'MOVEX Mini Truck (Tata Ace)',
    sector: SERVICE_SECTORS.PARCEL_LOGISTICS,
    description: 'Popular "Chhota Hathi" 750 kg payload vehicle for apartment shifting, electronic appliances & industrial cargo.',
    icon: '🚚',
    vehicleCategory: 'MINI_TRUCK',
    capacity: {
      maxWeightKg: 750.0,
      maxVolumeCubicFeet: 120,
      description: 'Tata Ace / Mahindra Jeeto / Maruti Super Carry (750 kg payload)',
    },
    vehicleRequirements: {
      types: ['Tata Ace, Mahindra Jeeto, Piaggio Ape Extra'],
      plateColor: 'Yellow Commercial (Goods)',
      fitnessCertificate: true,
      tarpaulinCoverMandatory: true,
      tieDownRopesMandatory: true,
    },
    pricingModel: {
      type: 'FREIGHT_TRUCK_DISTANCE',
      baseFare: 450,
      baseDistanceKm: 3.0,
      perKmRate: 35,
      helperFeePerPerson: 250, // Optional loading helper
      floorSurchargeWithoutLiftPerFloor: 50,
      freeLoadingUnloadingMinutes: 30,
      detentionWaitPerMinuteFee: 3.0,
      minimumFare: 500,
      gstRate: 0.05, // 5% GTA without ITC or 18% Courier depending on classification
      gstModel: 'GOODS_TRANSPORT_AGENCY_OR_FORWARD',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.BATCHED_RING,
      searchRadiusKm: 7.0,
      offerTimeoutSeconds: 60,
    },
    cancellation: {
      freeCancellationMinutes: 10,
      cancellationFee: 150,
      returnToOriginRateMultiplier: 1.0,
    },
    safety: {
      senderOtpRequired: true,
      receiverOtpRequired: true,
      photoProofOfLoadingAndDelivery: true,
      transitInsurancePolicyOptIn: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'Goods Carriage Permit (Section 79 MV Act)',
      'Carriage by Road Act 2007 Transporter Registration',
      'Goods Commercial Vehicle Insurance',
      'E-Way Bill Compliance (for cargo > ₹50,000)',
    ],
  },

  [SERVICE_IDS.PICKUP_TRUCK]: {
    id: SERVICE_IDS.PICKUP_TRUCK,
    name: 'MOVEX Pickup Truck (Bolero 1.5T)',
    sector: SERVICE_SECTORS.PARCEL_LOGISTICS,
    description: 'Heavy 1.5 Tonne pickup truck for 1–2 BHK home relocation, construction materials & machinery freight.',
    icon: '🚛',
    vehicleCategory: 'MINI_TRUCK',
    capacity: {
      maxWeightKg: 1500.0,
      maxVolumeCubicFeet: 220,
      description: 'Mahindra Bolero Maxi Truck / Isuzu D-Max (1.5 Tonne)',
    },
    vehicleRequirements: {
      types: ['Mahindra Bolero Maxi Truck, Ashok Leyland Dost, Tata Yodha'],
      plateColor: 'Yellow Commercial (Goods)',
      commercialPermit: true,
      heavyLashingStraps: true,
    },
    pricingModel: {
      type: 'FREIGHT_TRUCK_DISTANCE',
      baseFare: 750,
      baseDistanceKm: 4.0,
      perKmRate: 45,
      helperFeePerPerson: 350,
      floorSurchargeWithoutLiftPerFloor: 75,
      freeLoadingUnloadingMinutes: 45,
      detentionWaitPerMinuteFee: 4.0,
      minimumFare: 850,
      gstRate: 0.05,
      gstModel: 'GOODS_TRANSPORT_AGENCY_OR_FORWARD',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.BATCHED_RING,
      searchRadiusKm: 10.0,
      offerTimeoutSeconds: 90,
    },
    cancellation: {
      freeCancellationMinutes: 15,
      cancellationFee: 250,
      returnToOriginRateMultiplier: 1.0,
    },
    safety: {
      senderOtpRequired: true,
      receiverOtpRequired: true,
      photoProofOfLoadingAndDelivery: true,
      transitInsuranceCoverage: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'Light Goods Vehicle Commercial Permit',
      'Carriage by Road Act 2007 Common Carrier Compliance',
      'Consignment Note (Bilty) Issuance System',
    ],
  },

  [SERVICE_IDS.GOODS_TRUCK]: {
    id: SERVICE_IDS.GOODS_TRUCK,
    name: 'MOVEX Heavy Goods Transport (3.5T–9T)',
    sector: SERVICE_SECTORS.PARCEL_LOGISTICS,
    description: 'Full-truckload (FTL) commercial transport for agricultural produce, industrial supplies & factory goods.',
    icon: '🚚🏢',
    vehicleCategory: 'MINI_TRUCK',
    capacity: {
      maxWeightKg: 9000.0,
      maxVolumeCubicFeet: 700,
      description: 'Eicher 14ft / 17ft / 19ft or Tata 1109 (3.5 Tonne to 9 Tonne)',
    },
    vehicleRequirements: {
      types: ['Eicher Pro 2049/2095, Tata 407, Tata 1109'],
      nationalOrStatePermit: true,
      gpsVltdMandatory: true,
      experiencedHeavyDriver: true,
    },
    pricingModel: {
      type: 'TONNE_KILOMETER_FREIGHT',
      baseFare: 2200,
      baseDistanceKm: 15.0,
      perKmRate: 65,
      detentionChargesPerHour: 200,
      freeLoadingUnloadingHours: 2.0,
      minimumFare: 2500,
      eWayBillMandatory: true,
      gstRate: 0.05, // 5% GTA with RCM on registered recipient
      gstModel: 'GTA_REVERSE_CHARGE_MANDATE',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.SCHEDULED_AUCTION,
      searchRadiusKm: 25.0,
      offerTimeoutSeconds: 300,
      advanceBookingNoticeHours: 4,
    },
    cancellation: {
      freeCancellationMinutes: 60,
      cancellationFee: 500,
      returnToOriginRateMultiplier: 1.0,
    },
    safety: {
      senderOtpRequired: true,
      receiverOtpRequired: true,
      consignmentNoteIssued: true,
      mandatoryWeighbridgeSlip: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'State Transport Authority Goods Permit (Form 48)',
      'GST E-Way Bill Integration & Verification',
      'Carriage by Road Act Common Carrier License',
      'All India Transporter Association Dispute Forum Standard',
    ],
  },

  [SERVICE_IDS.INTERCITY_LOGISTICS]: {
    id: SERVICE_IDS.INTERCITY_LOGISTICS,
    name: 'MOVEX Intercity Freight & Parcel Corridors',
    sector: SERVICE_SECTORS.PARCEL_LOGISTICS,
    description: 'Scheduled regional corridor logistics connecting Indore-Pithampur industrial zone to Mumbai, Delhi, Ahmedabad, Bhopal.',
    icon: '🛣️🚛',
    vehicleCategory: 'MINI_TRUCK',
    capacity: {
      maxWeightKg: 16000.0,
      maxVolumeCubicFeet: 1400,
      description: 'Multi-axle trucks, 22ft–32ft container bodies',
    },
    vehicleRequirements: {
      types: ['BharatBenz, Tata Signa, Ashok Leyland 2820'],
      nationalPermit_NP: true,
      fastagCommercial: true,
      ais140GpsDevice: true,
      eWayBillSystemIntegrated: true,
    },
    pricingModel: {
      type: 'INTERCITY_HIGHWAY_CORRIDOR_FREIGHT',
      baseFare: 6500,
      baseDistanceKm: 100.0,
      perKmRate: 50,
      transitTollPaidBy: 'CUSTOMER_AT_ACTUALS',
      detentionDayRate: 2000,
      minimumFare: 7500,
      gstRate: 0.05,
      gstModel: 'GTA_REVERSE_CHARGE_MANDATE',
      platformCommission: 0.0,
    },
    dispatch: {
      model: DISPATCH_MODELS.SCHEDULED_AUCTION,
      searchRadiusKm: 40.0,
      offerTimeoutSeconds: 600,
      advanceBookingNoticeHours: 8,
    },
    cancellation: {
      freeCancellationMinutes: 180,
      cancellationFee: 1000,
      returnToOriginRateMultiplier: 1.0,
    },
    safety: {
      ais140GpsLiveTracking: true,
      eWayBillTracking: true,
      consignmentNoteTracking: true,
      transitMarineCargoCoverRequired: true,
    },
    readinessStatus: READINESS_STATUS.PARTIALLY_IMPLEMENTED,
    regulatoryDependencies: [
      'National Permit (Goods Carriage)',
      'Central GST E-Way Bill Portal Registration',
      'Carriage by Road Act 2007 Transporter Registration',
      'State Border Checkpost Clearance Compliance',
    ],
  },
});

/**
 * Returns list of all services in a sector
 * @param {string} sector
 * @returns {Array<object>}
 */
export function getServicesBySector(sector) {
  return Object.values(SERVICE_CATALOG).filter((s) => s.sector === sector);
}

/**
 * Returns service definition by ID
 * @param {string} serviceId
 * @returns {object|null}
 */
export function getServiceDefinition(serviceId) {
  if (!serviceId) return null;
  const upper = String(serviceId).trim().toUpperCase();
  return SERVICE_CATALOG[upper] || null;
}


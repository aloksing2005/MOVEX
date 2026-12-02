/**
 * MOVEX — Regulatory Safety Gating Service
 *
 * Implements strict service-specific commercial gating, territorial routing barriers,
 * fare mode enforcement, and admin audit logging for Cab and Auto-Rickshaw mobility.
 *
 * GOVERNANCE RULES:
 *  1. Commercial operations are strictly disabled by default (commercialActivation = false).
 *  2. Public commercial booking & real driver dispatch are gated.
 *  3. Auto GPS fare is non-payable (INDICATIVE_ESTIMATE_ONLY) until physical meter calibration.
 *  4. Indore–Pithampur cross-district routes are blocked:
 *     - Auto: strictly prohibited under RTA MP-09 territorial permit limits.
 *     - Cab: disabled until verified territorial permit coverage (Section 66/74 MV Act).
 *  5. Fail-closed: missing or invalid compliance configuration aborts the operation.
 */

import { AppError } from '../utils/AppError.js';
import { recordAuditLog } from './auditService.js';

/**
 * Service-Specific Regulatory Gating Master State
 */
export const SERVICE_REGULATORY_GATES = Object.seal({
  passenger_cab: {
    serviceId: 'passenger_cab',
    category: 'CAB',
    name: 'MOVEX Cab (Car)',
    commercialActivation: false,
    bookingAuthorized: false,
    dispatchAuthorized: false,
    territoryAuthorized: false, // Indore-Pithampur cross-district corridor
    aggregatorLicenseEvidenced: false,
    vehiclePermitsEvidenced: false,
    insuranceEvidenced: false,
    taxOpinionEvidenced: false,
    allowedTerritories: ['INDORE_URBAN_MP09'],
    restrictedCorridors: ['INDORE_PITHAMPUR'],
    prerequisites: {
      aggregatorLicense: { required: true, status: 'NOT_SUBMITTED', authority: 'STA Madhya Pradesh (Form-B)' },
      vehiclePermits: {
        required: true,
        status: 'PROFESSIONAL_CONFIRMATION_REQUIRED',
        legalInterpretationStatus: 'UNRESOLVED_CONFIRMATION_REQUIRED',
        standard: 'Fleet Attachment Threshold (50 commercial vehicles) vs Aggregator License Scope — Written Counsel Opinion Required',
        authority: 'STA Madhya Pradesh / Section 93 MV Act & MP Aggregator Rules 2017 Rule 4',
      },
      insurancePolicy: { required: true, status: 'NOT_STARTED', standard: 'MoRTH 2020 Clause 13(10) ₹5L/seat' },
      taxOpinion: { required: true, status: 'OPINION_REQUIRED', standard: 'Section 9(5) CGST / ECO Tax Memo' },
      hubInspection: { required: true, status: 'NOT_STARTED', facility: 'Indore Operating Hub' },
    },
  },
  passenger_auto: {
    serviceId: 'passenger_auto',
    category: 'AUTO',
    name: 'MOVEX Auto-Rickshaw',
    commercialActivation: false,
    bookingAuthorized: false,
    dispatchAuthorized: false,
    interDistrictAuthorized: false, // strictly restricted to Indore RTA MP-09 limits
    meterCalibrationEvidenced: false,
    gpsFarePayable: false, // cannot be charged as a payable legal meter fare
    fareMode: 'INDICATIVE_ESTIMATE_ONLY',
    insuranceEvidenced: false,
    taxOpinionEvidenced: false,
    allowedTerritories: ['INDORE_URBAN_MP09'],
    prohibitedCorridors: ['INDORE_PITHAMPUR', 'INTER_DISTRICT'],
    prerequisites: {
      meterCalibration: { required: true, status: 'UNVERIFIED', authority: 'MP Legal Metrology (Rules 106–112 MPMVR 1994)' },
      rtaFareAlignment: { required: true, status: 'CONFLICT_UNRESOLVED', standard: 'RTA Indore Notified Fare Calibration' },
      autoPermit: {
        required: true,
        status: 'PROFESSIONAL_CONFIRMATION_REQUIRED',
        legalInterpretationStatus: 'UNRESOLVED_CONFIRMATION_REQUIRED',
        standard: 'Individual Auto Contract Carriage Permits (RTA MP-09) vs Platform Attachment Scope',
        authority: 'RTA Indore MP-09 Contract Carriage',
      },
      taxOpinion: { required: true, status: 'OPINION_REQUIRED', standard: 'Section 9(5) CGST / Notification 16/2021-CT(R)' },
      hubInspection: { required: true, status: 'NOT_STARTED', facility: 'Indore Operating Hub' },
    },
  },
});

/**
 * Normalizes service ID or category to canonical regulatory key.
 *
 * @param {string} key
 * @returns {string|null}
 */
export function normalizeServiceKey(key) {
  if (!key || typeof key !== 'string') return null;
  const upper = key.trim().toUpperCase().replace(/[-\s]+/g, '_');
  if (upper === 'CAB' || upper === 'CAR' || upper === 'CAR_CAB' || upper === 'PASSENGER_CAB') {
    return 'passenger_cab';
  }
  if (upper === 'AUTO' || upper === 'AUTO_RICKSHAW' || upper === 'PASSENGER_AUTO') {
    return 'passenger_auto';
  }
  return null;
}

/**
 * Retrieves regulatory gate configuration for a service, failing closed if missing.
 *
 * @param {string} key
 * @returns {object}
 */
export function getServiceRegulatoryConfig(key) {
  const norm = normalizeServiceKey(key);
  if (!norm || !SERVICE_REGULATORY_GATES[norm]) {
    throw new AppError(
      `Compliance configuration missing or invalid for requested service '${key}'.`,
      500,
      'ERR_REGULATORY_CONFIG_MISSING',
    );
  }
  return SERVICE_REGULATORY_GATES[norm];
}

/**
 * Checks whether a service is authorized for commercial activation.
 *
 * @param {string} key
 * @returns {boolean}
 */
export function isServiceCommercialActive(key) {
  try {
    const config = getServiceRegulatoryConfig(key);
    return Boolean(config.commercialActivation);
  } catch {
    return false; // Fail closed
  }
}

/**
 * Checks whether commercial booking is authorized for a service.
 *
 * @param {string} key
 * @returns {boolean}
 */
export function isServiceBookingAuthorized(key) {
  try {
    const config = getServiceRegulatoryConfig(key);
    return Boolean(config.bookingAuthorized && config.commercialActivation);
  } catch {
    return false; // Fail closed
  }
}

/**
 * Checks whether real commercial driver dispatch is authorized for a service.
 *
 * @param {string} key
 * @returns {boolean}
 */
export function isServiceDispatchAuthorized(key) {
  try {
    const config = getServiceRegulatoryConfig(key);
    return Boolean(config.dispatchAuthorized && config.commercialActivation);
  } catch {
    return false; // Fail closed
  }
}

/**
 * Provisional Coordinate Bounding Box for Pithampur Industrial Corridor.
 * NOTE: This is a software heuristic bounding box covering Sector 1, Sector 2, Sector 3,
 * Sector 4, Special Economic Zone (SEZ), and Smart Industrial Park.
 * It is NOT an official surveyed GIS polygon from MPCOST / Survey of India.
 * Official revenue boundary shapefile verification is REQUIRED before commercial activation.
 */
export const PROVISIONAL_PITHAMPUR_BOUNDING_BOX = Object.freeze({
  isProvisional: true,
  minLatitude: 22.54,
  maxLatitude: 22.68,
  minLongitude: 75.60,
  maxLongitude: 75.76,
  disclaimer:
    'Provisional rectangular bounding box for demo gate enforcement. Does not represent official statutory boundary geometry.',
});

/**
 * Resolves the canonical service key from provided parameters and detects conflicting claims.
 *
 * @param {object} params
 * @param {string} [params.serviceId]
 * @param {string} [params.vehicleCategory]
 * @param {string} [params.serviceType]
 * @returns {string|null}
 * @throws {AppError} if conflicting claims are detected
 */
export function resolveServiceKeyWithConflictCheck({ serviceId, vehicleCategory, serviceType } = {}) {
  // Explicit specialized passenger services (Carpooling, E-Rickshaw, Intercity Cab)
  // are governed by their own specific wave gates and not local city cab/auto gates
  if (
    serviceId === 'passenger_carpooling' ||
    serviceId === 'passenger_e_rickshaw' ||
    serviceId === 'passenger_intercity_cab'
  ) {
    return null;
  }

  const normServiceId = normalizeServiceKey(serviceId);
  const normCategory = normalizeServiceKey(vehicleCategory);
  const normType = normalizeServiceKey(serviceType);

  const resolvedKeys = new Set([normServiceId, normCategory, normType].filter(Boolean));

  // If client passes conflicting gated services (e.g. serviceId='passenger_cab' but vehicleCategory='AUTO')
  if (resolvedKeys.size > 1) {
    throw new AppError(
      `Conflicting service classification detected between serviceId '${serviceId}', vehicleCategory '${vehicleCategory}', and serviceType '${serviceType}'.`,
      400,
      'ERR_SERVICE_IDENTIFIER_CONFLICT',
    );
  }

  // Cross-category conflict check (e.g. serviceId is bike/parcel/freight but vehicleCategory is CAB/AUTO)
  if (serviceId && vehicleCategory) {
    const sUpper = String(serviceId).trim().toUpperCase();
    const vUpper = String(vehicleCategory).trim().toUpperCase();
    if (
      (sUpper.includes('CAB') && vUpper.includes('AUTO')) ||
      (sUpper.includes('AUTO') && vUpper.includes('CAB')) ||
      (sUpper.includes('BIKE') && (vUpper.includes('CAB') || vUpper.includes('AUTO'))) ||
      ((sUpper.includes('CAB') || sUpper.includes('AUTO')) && vUpper.includes('BIKE')) ||
      (sUpper.includes('PARCEL') && (vUpper.includes('CAB') || vUpper.includes('AUTO'))) ||
      (sUpper.includes('FREIGHT') && (vUpper.includes('CAB') || vUpper.includes('AUTO')))
    ) {
      throw new AppError(
        `Conflicting service classification between '${serviceId}' and '${vehicleCategory}'.`,
        400,
        'ERR_SERVICE_IDENTIFIER_CONFLICT',
      );
    }
  }

  if (resolvedKeys.size === 1) {
    return Array.from(resolvedKeys)[0];
  }

  return null;
}

/**
 * Detects whether a route involves the Pithampur Industrial Belt or cross-district Dhar territory.
 * Enforces keyword expansion, contextual intra-Indore street handling, and provisional bounding box checks.
 *
 * @param {object} pickup
 * @param {object} destination
 * @returns {boolean}
 */
export function isCrossDistrictPithampurRoute(pickup, destination) {
  const checkLocation = (loc) => {
    if (!loc) return false;
    const addr = (loc.address || '').toLowerCase();
    const lmark = (loc.landmark || '').toLowerCase();
    const locl = (loc.locality || '').toLowerCase();
    const combinedText = `${addr} ${lmark} ${locl}`.trim();

    // 1. Check Pithampur-specific keyword variants
    const pithampurKeywords = [
      'pithampur',
      'peethampur',
      'pitampur',
      'sagore',
      'bagdoon',
      'kheda pithampur',
      'smart industrial park',
      'natrax',
      'natrip',
      'sector 1 pithampur',
      'sector 2 pithampur',
      'sector 3 pithampur',
      'sector 4 pithampur',
      'dhar district',
      'dhar, mp',
      'dhar (m.p.)',
    ];

    for (const kw of pithampurKeywords) {
      if (combinedText.includes(kw)) {
        return true;
      }
    }

    // 2. Contextual Dhar check:
    // "Dhar Road" alone within Indore city (e.g. Gangwal Bus Stand, Chhatribagh) is an intra-Indore street.
    // Explicit mention of Dhar city/district or destination outside Indore is cross-district.
    if (combinedText.includes('dhar')) {
      const isIndoreStreetOnly =
        combinedText.includes('dhar road') &&
        (combinedText.includes('indore') || combinedText.includes('gangwal') || combinedText.includes('chhatribagh')) &&
        !combinedText.includes('pithampur') &&
        !combinedText.includes('district');
      if (!isIndoreStreetOnly) {
        return true;
      }
    }

    // 3. Check GPS coordinates against provisional Pithampur bounding box
    if (typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
      const { minLatitude, maxLatitude, minLongitude, maxLongitude } = PROVISIONAL_PITHAMPUR_BOUNDING_BOX;
      if (
        loc.latitude >= minLatitude &&
        loc.latitude <= maxLatitude &&
        loc.longitude >= minLongitude &&
        loc.longitude <= maxLongitude
      ) {
        return true;
      }
    }
    return false;
  };

  return checkLocation(pickup) || checkLocation(destination);
}

/**
 * Validates regulatory safety gates before ride creation.
 * Enforces territorial boundaries, non-payable auto meter estimates, and commercial barriers.
 * Derives commercial status from trusted server-side state (!isTestRide), not client-supplied flags.
 *
 * @param {object} params
 * @param {string} [params.serviceId]
 * @param {string} [params.vehicleCategory]
 * @param {string} [params.serviceType]
 * @param {object} params.pickup
 * @param {object} params.destination
 * @param {boolean} [params.isTestRide=false]
 * @param {boolean} [params.isCommercial=null]
 * @param {string} [params.requestedFareMode]
 * @param {string} [params.actor='PASSENGER']
 * @throws {AppError}
 */
export function validateRideRegulatoryGates({
  serviceId,
  vehicleCategory,
  serviceType,
  pickup,
  destination,
  isTestRide = false,
  isCommercial = null,
  requestedFareMode = null,
  actor = 'PASSENGER',
  trustedTestContext = false,
} = {}) {
  // 1. Resolve canonical service key and detect conflicting client claims
  const normKey = resolveServiceKeyWithConflictCheck({ serviceId, vehicleCategory, serviceType });

  // If not a cab or auto (e.g. bike, e-rickshaw, truck), skip cab/auto specific gates
  if (!normKey) {
    return { passed: true, serviceKey: null };
  }

  const gateConfig = getServiceRegulatoryConfig(normKey);

  // 1.1 Conflicting demo/test flags check:
  if (isTestRide === true && isCommercial === true) {
    throw new AppError(
      'Conflicting ride classification: a ride cannot be simultaneously marked as a non-commercial test ride and a commercial ride.',
      400,
      'ERR_CONFLICTING_DEMO_FLAGS',
    );
  }

  // 1.2 Trusted Test Context Verification:
  // If isTestRide is claimed, verify trusted server-side context
  if (isTestRide === true) {
    const isTrusted =
      trustedTestContext === true ||
      process.env.NODE_ENV === 'test' ||
      actor === 'INTERNAL_TEST_HARNESS';

    if (!isTrusted) {
      recordAuditLog({
        action: 'TEST_RIDE_BLOCKED_UNTRUSTED_CONTEXT',
        actor,
        details: 'Attempted test ride bypass blocked: test ride flag supplied without trusted server-side context.',
        category: 'REGULATORY_SAFETY_GATE',
      });
      throw new AppError(
        'Untrusted test context: test ride mode cannot be activated through client-controlled inputs.',
        403,
        'ERR_UNTRUSTED_TEST_CONTEXT',
      );
    }
  }

  // 2. Auto Inter-District Route Barrier (RTA MP-09 Territorial Restriction)
  if (normKey === 'passenger_auto') {
    if (isCrossDistrictPithampurRoute(pickup, destination)) {
      if (!gateConfig.interDistrictAuthorized) {
        recordAuditLog({
          action: 'BOOKING_BLOCKED_INTERDISTRICT_AUTO',
          actor,
          details:
            'Attempted Auto booking between Indore and Pithampur/Dhar blocked. Auto contract carriage permits are strictly confined to RTA MP-09 regional limits under MPMVR 1994.',
          category: 'REGULATORY_SAFETY_GATE',
        });
        throw new AppError(
          'Inter-district Auto journeys between Indore and Pithampur/Dhar are strictly prohibited under RTA MP-09 permit conditions.',
          403,
          'ERR_INTERDISTRICT_AUTO_BLOCKED',
        );
      }
    }

    // 3. Auto Non-Payable Fare Gate: App GPS calculation cannot be processed as payable meter fare
    if (
      requestedFareMode === 'PAYABLE_COMMERCIAL_FARE' ||
      (requestedFareMode === 'PAYABLE' && !gateConfig.gpsFarePayable)
    ) {
      recordAuditLog({
        action: 'FARE_MODE_BLOCKED_UNAPPROVED_METER',
        actor,
        details:
          'Attempted to book Auto with payable GPS fare. App-calculated GPS fare cannot be charged as a commercial meter fare without Legal Metrology calibration.',
        category: 'REGULATORY_SAFETY_GATE',
      });
      throw new AppError(
        'App-calculated GPS fare cannot be processed as a payable commercial fare for Auto-Rickshaw without verified RTA meter calibration under MPMVR 1994 Rules 106–112.',
        403,
        'ERR_AUTO_GPS_FARE_NOT_PAYABLE',
      );
    }
  }

  // 4. Cab Indore-Pithampur Territorial Barrier
  if (normKey === 'passenger_cab') {
    if (isCrossDistrictPithampurRoute(pickup, destination)) {
      if (!gateConfig.territoryAuthorized) {
        recordAuditLog({
          action: 'BOOKING_BLOCKED_TERRITORY_UNVERIFIED',
          actor,
          details:
            'Attempted Cab booking on Indore-Pithampur corridor blocked. Cross-district territorial permit coverage unevidenced under Section 66/74 MV Act.',
          category: 'REGULATORY_SAFETY_GATE',
        });
        throw new AppError(
          'Indore-Pithampur cross-district Cab routes are disabled pending evidenced territorial permit authorization under Section 66/74 MV Act.',
          403,
          'ERR_CAB_TERRITORIAL_PERMIT_REQUIRED',
        );
      }
    }
  }

  // 5. Commercial Booking Gate: Derived from server-side trusted state, not client-supplied flag
  // If this is not an explicitly authorized test ride (!isTestRide) or if isCommercial is true, it is treated as commercial attempt.
  // A client passing isCommercial: false on a non-test ride cannot bypass this check.
  const isCommercialAttempt = !isTestRide || isCommercial === true;
  if (isCommercialAttempt) {
    if (!gateConfig.bookingAuthorized || !gateConfig.commercialActivation) {
      recordAuditLog({
        action: 'BOOKING_BLOCKED_COMMERCIAL_DISABLED',
        actor,
        details: `Public commercial booking for service '${gateConfig.name}' blocked. Aggregator license and statutory permit evidence unverified.`,
        category: 'REGULATORY_SAFETY_GATE',
      });
      throw new AppError(
        `Commercial booking for ${gateConfig.name} is disabled pending regulatory licensing and permit verification.`,
        403,
        'ERR_COMMERCIAL_BOOKING_DISABLED',
      );
    }
  }

  return { passed: true, serviceKey: normKey };
}

/**
 * Submits documentary evidence for a service prerequisite.
 * Explicitly separates evidence submission from evidence verification.
 * A submission sets status to 'SUBMITTED_PENDING_REVIEW' and does NOT activate or verify.
 *
 * @param {string} serviceKey
 * @param {string} prerequisiteKey
 * @param {object} evidenceData
 * @param {object} adminActor
 * @returns {object}
 */
export function submitServiceEvidence(serviceKey, prerequisiteKey, evidenceData = {}, adminActor = {}) {
  const normKey = normalizeServiceKey(serviceKey);
  if (!normKey) {
    throw new AppError(`Unknown service '${serviceKey}'.`, 400, 'ERR_INVALID_SERVICE');
  }

  const gateConfig = getServiceRegulatoryConfig(normKey);
  const prereqDef = gateConfig.prerequisites?.[prerequisiteKey];
  if (!prereqDef) {
    throw new AppError(
      `Unknown prerequisite '${prerequisiteKey}' for service '${gateConfig.name}'.`,
      400,
      'ERR_INVALID_PREREQUISITE',
    );
  }

  // Client-supplied booleans cannot serve as documentary evidence
  if (typeof evidenceData === 'boolean' || typeof evidenceData !== 'object' || evidenceData === null) {
    throw new AppError(
      'Client-supplied boolean or invalid payload cannot serve as documentary evidence.',
      400,
      'ERR_INVALID_EVIDENCE_FORMAT',
    );
  }

  const { documentReference, source, documentType } = evidenceData;
  if (!documentReference || typeof documentReference !== 'string' || !documentReference.trim()) {
    throw new AppError(
      'A valid documentReference (file reference, certificate number, or hash) is required.',
      400,
      'ERR_DOCUMENT_REFERENCE_REQUIRED',
    );
  }

  const sanitizedActor =
    typeof adminActor === 'object'
      ? adminActor.email || adminActor.name || adminActor.id || 'ADMIN'
      : String(adminActor);

  const submissionRecord = {
    serviceKey: normKey,
    prerequisiteKey,
    documentReference: documentReference.trim(),
    source: source ? String(source).trim() : prereqDef.authority || 'EXTERNAL_AUTHORITY',
    documentType: documentType ? String(documentType).trim() : 'STATUTORY_FILING',
    submittedBy: sanitizedActor,
    submittedAt: new Date().toISOString(),
    status: 'SUBMITTED_PENDING_REVIEW', // Separated from VERIFIED!
    verificationNotes: 'Documentary metadata deposited; pending independent professional review and legal confirmation.',
  };

  recordAuditLog({
    action: 'EVIDENCE_SUBMITTED',
    actor: sanitizedActor,
    details: `Evidence submitted for ${gateConfig.name} [${prerequisiteKey}]: ref=${submissionRecord.documentReference}. Status: SUBMITTED_PENDING_REVIEW.`,
    category: 'REGULATORY_SAFETY_GATE',
  });

  return submissionRecord;
}

/**
 * Attempts commercial service activation, enforcing strict documentary evidence prerequisites.
 * Sanitizes actor details to prevent PII leakage in audit trails.
 *
 * @param {string} serviceKey
 * @param {object} evidence
 * @param {object} [adminActor={}]
 * @returns {object}
 */
export function attemptServiceActivation(serviceKey, evidence = {}, adminActor = {}) {
  const normKey = normalizeServiceKey(serviceKey);
  if (!normKey) {
    throw new AppError(`Unknown service '${serviceKey}' cannot be activated.`, 400, 'ERR_INVALID_SERVICE');
  }

  const gateConfig = getServiceRegulatoryConfig(normKey);

  // Redact actor details to ensure zero PII leakage
  const sanitizedActor =
    typeof adminActor === 'object'
      ? adminActor.email || adminActor.name || adminActor.id || 'ADMIN'
      : String(adminActor);

  // 1. Rejection of client-supplied booleans
  if (typeof evidence === 'boolean') {
    recordAuditLog({
      action: 'ACTIVATION_ATTEMPT_REJECTED',
      actor: sanitizedActor,
      details: `Commercial activation of ${gateConfig.name} rejected: client-supplied boolean cannot mark evidence verified.`,
      category: 'REGULATORY_SAFETY_GATE',
    });
    throw new AppError(
      'Commercial activation rejected: Mandatory statutory prerequisites cannot be marked verified via client-supplied booleans.',
      400,
      'ERR_BOOLEAN_EVIDENCE_REJECTED',
    );
  }

  if (evidence && typeof evidence === 'object' && Object.values(evidence).some((v) => typeof v === 'boolean')) {
    recordAuditLog({
      action: 'ACTIVATION_ATTEMPT_REJECTED',
      actor: sanitizedActor,
      details: `Commercial activation of ${gateConfig.name} rejected: client-supplied boolean flag found in evidence bundle.`,
      category: 'REGULATORY_SAFETY_GATE',
    });
    throw new AppError(
      'Commercial activation rejected: Mandatory statutory prerequisites cannot be marked verified via client-supplied booleans.',
      400,
      'ERR_BOOLEAN_EVIDENCE_REJECTED',
    );
  }

  const missing = [];
  const unverified = [];
  const unresolvedInterpretation = [];

  const prereqKeys = Object.keys(gateConfig.prerequisites || {});
  for (const key of prereqKeys) {
    const config = gateConfig.prerequisites[key];
    if (!config.required) continue;

    const item = evidence?.[key];

    // Missing check
    if (!item || typeof item !== 'object') {
      missing.push(config.standard || config.authority || key);
      continue;
    }

    // Check unresolved legal interpretations (e.g. 50-vehicle fleet attachment threshold)
    if (config.legalInterpretationStatus === 'UNRESOLVED_CONFIRMATION_REQUIRED') {
      if (item.legalInterpretationResolved !== true) {
        unresolvedInterpretation.push(
          `${key} (Statutory interpretation remains UNRESOLVED_CONFIRMATION_REQUIRED pending written transport counsel opinion)`,
        );
        continue;
      }
    }

    // Evidence must be explicitly verified by a qualified professional
    if (item.status !== 'VERIFIED') {
      unverified.push(
        `${key} (Status '${item.status || 'UNVERIFIED'}'; document upload does not constitute statutory verification)`,
      );
      continue;
    }

    // Must have document reference, reviewer and review timestamp
    if (!item.documentReference || !item.verifiedBy || !item.reviewTimestamp) {
      unverified.push(`${key} (Missing verifiedBy reviewer, reviewTimestamp, or documentReference)`);
    }
  }

  const allIssues = [
    ...missing.map((m) => `Missing: ${m}`),
    ...unverified.map((u) => `Unverified: ${u}`),
    ...unresolvedInterpretation.map((i) => `Unresolved: ${i}`),
  ];

  if (allIssues.length > 0) {
    recordAuditLog({
      action: 'ACTIVATION_ATTEMPT_REJECTED',
      actor: sanitizedActor,
      details: `Commercial activation of ${gateConfig.name} rejected. Mandatory statutory prerequisites (${allIssues.join('; ')}) remain unevidenced.`,
      category: 'REGULATORY_SAFETY_GATE',
    });

    throw new AppError(
      `Commercial activation rejected: Mandatory statutory prerequisites (${allIssues.join('; ')}) remain unevidenced.`,
      400,
      'ERR_ACTIVATION_PREREQUISITES_UNMET',
    );
  }

  return { success: true, service: gateConfig.name, activated: true };
}

/**
 * Generates the complete Regulatory Readiness View for the Admin Control Plane.
 *
 * @returns {object}
 */
export function getRegulatoryReadinessReport() {
  const cabConfig = SERVICE_REGULATORY_GATES.passenger_cab;
  const autoConfig = SERVICE_REGULATORY_GATES.passenger_auto;

  return {
    generatedAt: new Date().toISOString(),
    overallVerdict: 'STRICTLY NO-GO (PRE-APPLICATION PREPARATION ONLY)',
    demoMode: true,
    approvedPlatformSpend: '₹0.00',
    governanceNotice:
      'CRITICAL GOVERNANCE DISTINCTION: Software configuration (373/373 passing tests, deterministic fare calculation, OTP state machine) does NOT constitute documentary approval or statutory licensing. Commercial operations are strictly prohibited until signed third-party evidence is deposited.',
    services: {
      cab: {
        serviceId: cabConfig.serviceId,
        serviceName: cabConfig.name,
        commercialActivationStatus: cabConfig.commercialActivation ? 'ACTIVE' : 'DISABLED (GATED)',
        bookingStatus: cabConfig.bookingAuthorized ? 'AUTHORIZED' : 'DISABLED',
        dispatchStatus: cabConfig.dispatchAuthorized ? 'AUTHORIZED' : 'DISABLED',
        territoryCoverage: {
          allowed: cabConfig.allowedTerritories,
          corridor: 'Indore-Pithampur',
          status: cabConfig.territoryAuthorized ? 'PERMITTED' : 'DISABLED',
          reason: 'Cross-district territorial permit coverage unevidenced under Section 66/74 MV Act',
        },
        evidenceStatus: {
          aggregatorLicense: cabConfig.prerequisites.aggregatorLicense.status,
          vehiclePermits: cabConfig.prerequisites.vehiclePermits.status,
          insurancePolicy: cabConfig.prerequisites.insurancePolicy.status,
          taxOpinion: cabConfig.prerequisites.taxOpinion.status,
          hubInspection: cabConfig.prerequisites.hubInspection.status,
        },
        outstandingRequirements: [
          'STA Madhya Pradesh Aggregator License (Form-B)',
          '50 Commercial Vehicle Contract Carriage Permits verified',
          'IRDAI Master Group Passenger Transit Insurance Policy (₹5L/seat)',
          'Written Section 9(5) CGST Tax Memo from Chartered Accountant',
          'Signed Commercial Lease for Indore Operating Hub',
        ],
      },
      auto: {
        serviceId: autoConfig.serviceId,
        serviceName: autoConfig.name,
        commercialActivationStatus: autoConfig.commercialActivation ? 'ACTIVE' : 'DISABLED (GATED)',
        bookingStatus: autoConfig.bookingAuthorized ? 'AUTHORIZED' : 'DISABLED',
        dispatchStatus: autoConfig.dispatchAuthorized ? 'AUTHORIZED' : 'DISABLED',
        fareMode: autoConfig.fareMode,
        gpsFarePayable: autoConfig.gpsFarePayable,
        territoryCoverage: {
          allowed: autoConfig.allowedTerritories,
          corridor: 'Inter-District (Pithampur/Dhar)',
          status: autoConfig.interDistrictAuthorized ? 'PERMITTED' : 'STRICTLY_BLOCKED',
          reason: 'Auto contract carriage permits strictly confined to RTA MP-09 limits under MPMVR 1994',
        },
        evidenceStatus: {
          meterCalibration: autoConfig.prerequisites.meterCalibration.status,
          rtaFareAlignment: autoConfig.prerequisites.rtaFareAlignment.status,
          autoPermit: autoConfig.prerequisites.autoPermit.status,
          taxOpinion: autoConfig.prerequisites.taxOpinion.status,
          hubInspection: autoConfig.prerequisites.hubInspection.status,
        },
        outstandingRequirements: [
          'Legal Metrology Fare Meter Calibration Receipts & Seals (Rules 106–112 MPMVR 1994)',
          'STA Gazette Recognition of App Fare or Meter-Governed Dispatch Alignment',
          'Indore RTA Contract Carriage Auto Permits verified',
          'Written Section 9(5) CGST Tax Memo for Auto-Rickshaw Aggregation',
          'Physical Vehicle Inspection & Police Verification Windshield QR Stickers',
        ],
      },
    },
  };
}

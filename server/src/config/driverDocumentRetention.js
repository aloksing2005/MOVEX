/**
 * MOVEX — Driver Document Retention & Privacy Lifecycle Configuration
 *
 * Configures retention standards, purpose specifications, and legal hold rules
 * for commercial driver onboarding records.
 *
 * Statutory Framework:
 *  - Digital Personal Data Protection (DPDP) Act, 2023 (Section 8 — Data Minimization & Retention)
 *  - Motor Vehicles Act, 1988 & Central Motor Vehicles Rules, 1989
 *  - Madhya Pradesh Motor Vehicle Aggregator Rules, 2017 (Rule 13 — Record Maintenance)
 *  - CERT-In Cyber Security Directions, 2022 (Annexure I — Log and Evidence Retention)
 */

/**
 * Reconciled Legal Status Classifications for Document Retention & Compliance
 */
export const RETENTION_LEGAL_STATUS = Object.freeze({
  CONFIRMED_BY_PRIMARY_SOURCE: 'CONFIRMED_BY_PRIMARY_SOURCE',
  INTERNAL_POLICY: 'INTERNAL_POLICY',
  PROFESSIONAL_CONFIRMATION_REQUIRED: 'PROFESSIONAL_CONFIRMATION_REQUIRED',
  UNRESOLVED: 'UNRESOLVED',
});

export const DOCUMENT_RETENTION_POLICIES = Object.freeze({
  DRIVER_QUALIFICATION: {
    category: 'DRIVER_QUALIFICATION',
    label: 'Driving Licence & Commercial Badges',
    purpose: 'Statutory verification of driver authorization to operate public service vehicles.',
    retentionYears: 3,
    citedSource: 'Rule 13 MP Motor Vehicle Aggregator Rules 2017 & Section 8 DPDP Act 2023',
    statutorySpecifiesDuration: false,
    legalStatus: RETENTION_LEGAL_STATUS.INTERNAL_POLICY,
    counselConfirmationRequired: true,
    legalHoldOverridesPurge: true,
    analysis: 'Rule 13 mandates maintaining vehicle & driver records, but does not prescribe an explicit 3-year post-tenure timeline. The 3-year period is an internal policy benchmarked against transport audit cycles.',
    actionPostRetention: 'SECURE_PURGE_OR_ANONYMIZE',
  },

  VEHICLE_IDENTITY: {
    category: 'VEHICLE_IDENTITY',
    label: 'Registration Certificate (RC Yellow Board)',
    purpose: 'Proof of commercial vehicle registration and ownership.',
    retentionYears: 3,
    citedSource: 'Section 39 MVA 1988 & Vahan 4.0 Registration Guidelines',
    statutorySpecifiesDuration: false,
    legalStatus: RETENTION_LEGAL_STATUS.INTERNAL_POLICY,
    counselConfirmationRequired: false,
    legalHoldOverridesPurge: true,
    analysis: 'Section 39 MVA 1988 governs duty to register vehicles, not post-tenure retention. 3-year duration is an internal policy.',
    actionPostRetention: 'SECURE_PURGE_OR_ANONYMIZE',
  },

  VEHICLE_ROADWORTHINESS: {
    category: 'VEHICLE_ROADWORTHINESS',
    label: 'Fitness Certificate (Form 38)',
    purpose: 'Roadworthiness inspection certification by Regional Transport Authority.',
    retentionYears: 2,
    citedSource: 'Section 56 Motor Vehicles Act 1988; Rule 62 Central Motor Vehicles Rules',
    statutorySpecifiesDuration: false,
    legalStatus: RETENTION_LEGAL_STATUS.INTERNAL_POLICY,
    counselConfirmationRequired: false,
    legalHoldOverridesPurge: true,
    analysis: 'Section 56 MVA mandates fitness for commercial status. 2-year retention post-expiry covers annual inspection dispute cycles.',
    actionPostRetention: 'SECURE_PURGE_OR_ANONYMIZE',
  },

  FINANCIAL_SECURITY: {
    category: 'FINANCIAL_SECURITY',
    label: 'Commercial Passenger Insurance Policy',
    purpose: 'Passenger transit and third-party liability insurance coverage.',
    retentionYears: 5,
    citedSource: 'Section 146 MVA 1988 & Limitation Act 1963 (Motor Accident Claims)',
    statutorySpecifiesDuration: false,
    legalStatus: RETENTION_LEGAL_STATUS.INTERNAL_POLICY,
    counselConfirmationRequired: false,
    legalHoldOverridesPurge: true,
    analysis: 'Section 146 mandates insurance. 5-year retention is an internal risk-management policy covering motor accident claims limitation timelines.',
    actionPostRetention: 'SECURE_PURGE_OR_ANONYMIZE',
  },

  OPERATING_PERMIT: {
    category: 'OPERATING_PERMIT',
    label: 'Contract Carriage Operating Permit',
    purpose: 'Statutory carriage permit within authorized territorial limits (Indore / MP).',
    retentionYears: 3,
    citedSource: 'Section 74 Motor Vehicles Act 1988 & MP Aggregator Rules 2017 Rule 4',
    statutorySpecifiesDuration: false,
    legalStatus: RETENTION_LEGAL_STATUS.PROFESSIONAL_CONFIRMATION_REQUIRED,
    counselConfirmationRequired: true,
    legalHoldOverridesPurge: true,
    notes: 'Cab 50-vehicle fleet aggregation vs individual driver permits requires transport counsel confirmation.',
    analysis: 'Significant statutory ambiguity between individual vehicle contract carriage permits and the 50-vehicle fleet minimum under MP Aggregator Rules 2017.',
    actionPostRetention: 'SECURE_PURGE_OR_ANONYMIZE',
  },

  FARE_METROLOGY: {
    category: 'FARE_METROLOGY',
    label: 'Auto Fare Meter Calibration Certificate',
    purpose: 'Legal Metrology stamping and calibration verification for Auto-Rickshaw fare meter.',
    retentionYears: 2,
    citedSource: 'Rules 106–112 Madhya Pradesh Motor Vehicles Rules 1994 & Legal Metrology Act 2009',
    statutorySpecifiesDuration: false,
    legalStatus: RETENTION_LEGAL_STATUS.INTERNAL_POLICY,
    counselConfirmationRequired: false,
    legalHoldOverridesPurge: true,
    analysis: 'Rules 106-112 MPMVR 1994 mandate fare meter installation, calibration, and inspection. 2-year retention covers annual stamping periods.',
    actionPostRetention: 'SECURE_PURGE_OR_ANONYMIZE',
  },

  ENVIRONMENTAL_COMPLIANCE: {
    category: 'ENVIRONMENTAL_COMPLIANCE',
    label: 'Pollution Under Control Certificate (PUCC)',
    purpose: 'Emission testing compliance.',
    retentionYears: 1,
    citedSource: 'Rule 115 Central Motor Vehicles Rules 1989',
    statutorySpecifiesDuration: false,
    legalStatus: RETENTION_LEGAL_STATUS.INTERNAL_POLICY,
    counselConfirmationRequired: false,
    legalHoldOverridesPurge: true,
    analysis: 'CMVR Rule 115 sets vehicle emission standards. 1-year retention is an internal policy matching annual test periodicity.',
    actionPostRetention: 'SECURE_PURGE_OR_ANONYMIZE',
  },

  BACKGROUND_CHECK: {
    category: 'BACKGROUND_CHECK',
    label: 'Police Character Verification Certificate',
    purpose: 'Public passenger safety character clearance by local police department.',
    retentionYears: 1,
    citedSource: 'MoRTH Aggregator Guidelines 2020 Clause 11(2)',
    statutorySpecifiesDuration: true,
    legalStatus: RETENTION_LEGAL_STATUS.CONFIRMED_BY_PRIMARY_SOURCE,
    counselConfirmationRequired: false,
    legalHoldOverridesPurge: true,
    analysis: 'MoRTH Guidelines Clause 11(2) specifically mandates police verification at onboarding with annual renewal, establishing a confirmed 1-year statutory baseline.',
    actionPostRetention: 'SECURE_PURGE_OR_ANONYMIZE',
  },

  IDENTITY_VERIFICATION: {
    category: 'IDENTITY_VERIFICATION',
    label: 'Driver Identity Proof (Aadhaar / Voter ID)',
    purpose: 'Identity verification pursuant to Indian Digital Personal Data Protection Act 2023.',
    retentionYears: 3,
    citedSource: 'Digital Personal Data Protection Act 2023 (Section 8 Minimization & Masking)',
    statutorySpecifiesDuration: false,
    legalStatus: RETENTION_LEGAL_STATUS.INTERNAL_POLICY,
    counselConfirmationRequired: true,
    legalHoldOverridesPurge: true,
    analysis: 'Masking of Aadhaar/confidential ID is statutory under UIDAI guidelines. 3-year post-tenure retention is an internal policy requiring formal counsel confirmation.',
    actionPostRetention: 'SECURE_PURGE_OR_ANONYMIZE',
  },

  DEMO_TEST_DATA: {
    category: 'DEMO_TEST_DATA',
    label: 'Demonstration and Testing Telemetry & Synthetic Records',
    purpose: 'Internal test execution and non-commercial simulation auditing.',
    retentionYears: 0.25, // 90 days
    citedSource: 'Internal MOVEX Safety Engineering Protocol',
    statutorySpecifiesDuration: false,
    legalStatus: RETENTION_LEGAL_STATUS.INTERNAL_POLICY,
    counselConfirmationRequired: false,
    legalHoldOverridesPurge: true,
    analysis: '90-day retention for synthetic telemetry and mock test rides is an internal safety engineering rule.',
    actionPostRetention: 'SECURE_PURGE_OR_ANONYMIZE',
  },
});

export const PRIVACY_REQUEST_TYPES = Object.freeze({
  DATA_ACCESS: 'DATA_ACCESS',
  DATA_CORRECTION: 'DATA_CORRECTION',
  DATA_DELETION: 'DATA_DELETION',
  GRIEVANCE: 'GRIEVANCE',
  CONSENT_WITHDRAWAL: 'CONSENT_WITHDRAWAL',
});

export const PRIVACY_REQUEST_STATUS = Object.freeze({
  PENDING: 'PENDING',
  UNDER_INVESTIGATION: 'UNDER_INVESTIGATION',
  RESOLVED: 'RESOLVED',
  REJECTED: 'REJECTED',
});

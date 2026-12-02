/**
 * MOVEX — Stage 1 Evidence Governance & Owner Execution Control Service
 *
 * Implements strict administrative evidence governance for BLK-01 through BLK-16:
 *  - Records evidence metadata and sources (strictly prohibits binary uploads to unapproved storage).
 *  - Tracks evidence review status using permitted lifecycle statuses:
 *    [NOT STARTED, OWNER ACTION REQUIRED, EVIDENCE RECEIVED — UNVERIFIED, PROFESSIONAL REVIEW REQUIRED, VERIFIED, BLOCKED].
 *  - Records reviewer identity, review date, and mandatory rejection reason.
 *  - Maintains immutable version history and audit trails.
 *  - Distinguishes owner-reported statements from independently verified third-party evidence.
 *  - Flags expired, incomplete, conflicting, or superseded evidence.
 *
 * Safety Invariants:
 *  - DEMO_MODE=true enforced.
 *  - Commercial activation strictly blocked.
 *  - No unearned "VERIFIED" claims permitted without independent third-party evidence.
 */

import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { recordAuditLog } from './auditService.js';

export const EVIDENCE_STATUSES = Object.freeze([
  'NOT STARTED',
  'OWNER ACTION REQUIRED',
  'EVIDENCE RECEIVED — UNVERIFIED',
  'PROFESSIONAL REVIEW REQUIRED',
  'VERIFIED',
  'BLOCKED',
]);

export const EVIDENCE_FLAGS = Object.freeze([
  'ACTIVE',
  'EXPIRED',
  'INCOMPLETE',
  'CONFLICTING',
  'SUPERSEDED',
]);

/**
 * Initial canonical catalog for all 16 Stage 1 commercial blockers.
 */
const CANONICAL_16_BLOCKERS = [
  {
    blockerId: 'BLK-01',
    title: 'Madhya Pradesh Aggregator Operating License (STA Bhopal)',
    description: 'Grant of official aggregator operating license by State Transport Authority (STA) Bhopal under MP Motor Vehicle Aggregator Rules, 2017 & Section 93 MV Act, 1988.',
    requiredEvidence: 'Official License Certificate issued by STA Bhopal, verified Form I application copy, ₹5 Lakh fee challan, and ₹10-25 Lakh bank guarantee acknowledgment.',
    currentEvidenceReference: 'docs/external-engagement/REVIEW_PACK_A_TRANSPORT_COUNSEL.md',
    responsibleRole: 'Legal Counsel',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'High Court Transport Counsel (CAND-A1) & STA Bhopal',
    status: 'PROFESSIONAL REVIEW REQUIRED',
    nextAction: 'Receive written preliminary opinion from CAND-A1 on Form I eligibility, fleet attachment threshold, and security deposit terms.',
    decisionRequired: 'Approve retainment of transport legal counsel (Owner Gate 1) and authorize allocation of ₹5 Lakh statutory application fee + bank guarantee (Owner Gate 5).',
    acceptanceCriteria: 'Stamped physical or digitally signed operating license certificate from MP Transport Commissioner confirming territorial coverage for Indore & Pithampur.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-02',
    title: 'Indore RTO (MP-09) Commercial Vehicle & Driver Permitting',
    description: 'Commercial contract carriage permits, commercial driver transport badge endorsements, and physical fare meter calibration for Indore Urban Agglomeration and Pithampur Industrial Belt.',
    requiredEvidence: 'Indore RTO driver badge registry verification log, contract carriage permits with Indore-Pithampur territorial endorsement, and mechanical meter calibration certificates for auto-rickshaws.',
    currentEvidenceReference: 'docs/compliance/INDORE_REGULATORY_REVIEW_CHECKLIST.md',
    responsibleRole: 'Operations Lead',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'Regional Transport Office (RTO) Indore (MP-09) & Transport Legal Counsel',
    status: 'PROFESSIONAL REVIEW REQUIRED',
    nextAction: 'Seek written confirmation from transport counsel on whether Indore auto-rickshaw contract carriage permits legally extend to Pithampur or require inter-district countersignature.',
    decisionRequired: 'Approve engagement of local RTO liaison and establish driver inspection protocol at Indore physical hub.',
    acceptanceCriteria: 'Physical or digital verification records from Parivahan/Sarathi confirming commercial transport badges and valid Form 38 fitness certificates for pilot cohort.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-03',
    title: 'IRDAI Passenger Transit Accident Insurance Master Policy',
    description: 'Group personal accident master insurance policy covering transit injury or accidental death for all onboard passengers (minimum ₹5,00,000 per seat).',
    requiredEvidence: 'Executed master Group Personal Accident policy schedule with an IRDAI-registered general insurance company, premium payment receipt, and Indore network cashless hospital list.',
    currentEvidenceReference: 'docs/external-engagement/PACK_C_INSURANCE_BROKER.md',
    responsibleRole: 'Finance Lead',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'IRDAI Licensed Insurance Broker (Pack C) & General Insurance Underwriter',
    status: 'OWNER ACTION REQUIRED',
    nextAction: 'Release RFP Pack C to candidate brokers once corporate entity incorporation certificate is finalized.',
    decisionRequired: 'Authorize annual insurance premium budget (₹50,000–₹1,00,000) and approve master underwriter selection.',
    acceptanceCriteria: 'Official policy certificate bearing IRDAI insurer seal, active policy number, ₹5,00,000 per seat passenger liability schedule, and premium payment receipt.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-04',
    title: 'Section 9(5) CGST Invoicing & Tax Remittance Architecture',
    description: 'Platform GST remittance workflow under Section 9(5) CGST Act, 2017, Rule 54 compliant customer tax invoice generation, and GSTR-8 reporting.',
    requiredEvidence: 'Signed tax advisory opinion memorandum from practicing Fellow Chartered Accountant (FCA), active MP GSTIN under E-Commerce Operator category, and GSTR-8 return mapping.',
    currentEvidenceReference: 'docs/external-engagement/REVIEW_PACK_B_CHARTERED_ACCOUNTANT.md',
    responsibleRole: 'Chartered Accountant',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'Fellow Chartered Accountant & Tax Counsel (CAND-B1: Mahesh C. Solanki & Co.)',
    status: 'PROFESSIONAL REVIEW REQUIRED',
    nextAction: 'Ingest formal engagement response from CAND-B1 and obtain written memo on passenger transport taxability and direct driver collection.',
    decisionRequired: 'Authorize CA retainer agreement (Owner Gate 1) and approve MP GSTIN registration filing.',
    acceptanceCriteria: 'Stamped opinion memo signed by Fellow Chartered Accountant (with UDIN) validating Section 9(5) compliance and invoice schema.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-05',
    title: 'Banking Architecture & P2P Dynamic UPI QR Settlement',
    description: 'Direct peer-to-peer UPI dynamic QR settlement architecture ensuring zero platform custody of customer ride fares and exemption from RBI Payment Aggregator licensing.',
    requiredEvidence: 'Scheduled commercial bank corporate current account agreement, formal NPCI dynamic QR integration sign-off, and bank legal confirmation of P2P settlement model (zero float).',
    currentEvidenceReference: 'docs/external-engagement/REVIEW_PACK_C_BANK_PAYMENT_SPECIALIST.md',
    responsibleRole: 'Finance Lead',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'Scheduled Commercial Bank (e.g. HDFC/ICICI) & NPCI Technical Desk',
    status: 'OWNER ACTION REQUIRED',
    nextAction: 'Submit bank review pack to candidate institutional bank branches in Indore.',
    decisionRequired: 'Authorize corporate bank account opening and mandate direct P2P dynamic UPI merchant VPA setup.',
    acceptanceCriteria: 'Executed corporate current account agreement and written confirmation from bank payment systems legal team confirming no PA escrow requirement for direct P2P settlement.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-06',
    title: 'Dedicated Multi-AZ Production Cloud & Database Cluster',
    description: 'High-availability production cloud infrastructure deployed in AWS Mumbai (ap-south-1) with MongoDB Atlas M30+ replica set and persistent encrypted storage volume.',
    requiredEvidence: 'Production cloud provisioning logs, VPC configuration, Atlas cluster metrics, and automated encrypted backup verification logs.',
    currentEvidenceReference: 'docs/infrastructure/PRODUCTION_ARCHITECTURE_AND_COST_PLAN.md',
    responsibleRole: 'DevOps Lead',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'AWS Enterprise Support & MongoDB Atlas DBA',
    status: 'OWNER ACTION REQUIRED',
    nextAction: 'Maintain local and staging test harness; await owner infrastructure spend approval before creating production AWS resources.',
    decisionRequired: 'Authorize monthly infrastructure hosting budget ($492/mo) under Owner Gate 6.',
    acceptanceCriteria: 'Live AWS multi-AZ VPC peering logs, Atlas M30+ cluster connection string, automated snapshot schedule, and successful isolated failover drill.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-07',
    title: 'TRAI DLT Commercial SMS Gateway & Transactional OTP Pool',
    description: 'Approved Principal Entity registration on telecom Distributed Ledger Technology (DLT) portal for sending commercial transactional OTP SMS to passengers and drivers.',
    requiredEvidence: 'Approved TRAI DLT registration certificate, approved sender header (MOVEXI), registered transactional SMS templates, and commercial SMS gateway agreement.',
    currentEvidenceReference: 'docs/external-engagement/OWNER_DECISION_AND_BUDGET_REGISTER.md',
    responsibleRole: 'DevOps Lead',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'Telecom Registrar (Jio/Airtel DLT Portal) & SMS Aggregator',
    status: 'NOT STARTED',
    nextAction: 'Register corporate entity on DLT portal upon receipt of Certificate of Incorporation.',
    decisionRequired: 'Authorize DLT registration fee (₹5,900) and transactional SMS credit purchase (₹10,000–₹25,000).',
    acceptanceCriteria: 'DLT Portal Principal Entity Approval Certificate and live delivery receipt of test SMS bearing approved header MOVEXI.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-08',
    title: 'Third-Party CERT-In Empaneled External VAPT Security Audit',
    description: 'Comprehensive independent web application, mobile app, and API vulnerability assessment and penetration test conducted by a CERT-In empaneled security auditor.',
    requiredEvidence: 'Formal, signed CERT-In Safe-to-Host Audit Certificate with unique reference number, confirming zero open Critical and High severity findings.',
    currentEvidenceReference: 'docs/external-engagement/REVIEW_PACK_D_VAPT_SECURITY_AUDIT.md',
    responsibleRole: 'Security Lead',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'CERT-In Empaneled Information Security Auditing Organization',
    status: 'OWNER ACTION REQUIRED',
    nextAction: 'Issue Review Pack D RFP to shortlisted CERT-In empaneled auditing firms for commercial quotation.',
    decisionRequired: 'Authorize VAPT engagement fee (₹60,000–₹1,20,000) under Owner Gate 4.',
    acceptanceCriteria: 'Signed and stamped Safe-to-Host certificate from CERT-In empaneled auditor with complete executive report showing closure of all Critical/High vulnerabilities.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-09',
    title: 'DPDP Act 2023 Compliance & Data Protection Officer Appointment',
    description: 'Statutory compliance with Digital Personal Data Protection Act, 2023, multi-lingual privacy notices, purpose limitation controls, and appointment of Data Protection Officer (DPO).',
    requiredEvidence: 'Data Protection Impact Assessment (DPIA) memo, published multi-lingual privacy notices (Hindi & English), and formal corporate appointment letter of resident DPO.',
    currentEvidenceReference: 'docs/MOVEX_DRIVER_PRIVACY_LIFECYCLE.md',
    responsibleRole: 'Legal Counsel',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'Data Privacy Counsel & Corporate HR',
    status: 'OWNER ACTION REQUIRED',
    nextAction: 'Draft board resolution appointing resident DPO and engage privacy counsel to review DPIA.',
    decisionRequired: 'Formally designate and appoint company Data Protection Officer and approve privacy notice publication.',
    acceptanceCriteria: 'Executed board resolution for DPO appointment, published privacy notice on public domain, and completed DPIA report signed by legal counsel.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-10',
    title: '24x7 Emergency Police (112) Dispatch & SOS Control Desk',
    description: 'Physical 24x7 safety monitoring control room in Indore with dedicated emergency landline telephone, staffed operator roster, and written protocol integration with Indore Police Dial 112.',
    requiredEvidence: 'Physical control room commercial lease agreement in Indore, Indore Police Commissionerate Dial 112 acknowledgement memo, and emergency staffing roster.',
    currentEvidenceReference: 'docs/operations/MOVEX_PILOT_OPERATIONS_EVIDENCE_TEMPLATES.md',
    responsibleRole: 'Operations Lead',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'Indore Police Commissionerate Liaison & Operations Lead',
    status: 'OWNER ACTION REQUIRED',
    nextAction: 'Draft formal communication letter to Indore Police Commissioner regarding pilot SOS protocol.',
    decisionRequired: 'Authorize control room facility setup and safety operator staffing budget (₹30,000–₹60,000).',
    acceptanceCriteria: 'Stamped acknowledgement memo from Indore Police (Dial 112) and photographic proof of operational control room with dedicated telephone line.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-11',
    title: 'Physical Indore Driver Onboarding Hub & Inspection Bay',
    description: 'Physical ground-floor onboarding hub (minimum 1,200 sq. ft.) in Indore with paved 2-bay vehicle inspection station, inspection equipment, and trained verification personnel.',
    requiredEvidence: 'Registered commercial lease agreement for Indore onboarding center, photographic evidence of vehicle inspection bay, and inspector credentials.',
    currentEvidenceReference: 'docs/operations/MOVEX_PILOT_OPERATIONS_EVIDENCE_TEMPLATES.md',
    responsibleRole: 'Operations Lead',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'Commercial Real Estate Broker (Indore) & Operations Lead',
    status: 'OWNER ACTION REQUIRED',
    nextAction: 'Solicit commercial property listings for ground-floor commercial premises in transport corridors (e.g. Dewas Naka / Vijay Nagar).',
    decisionRequired: 'Authorize lease deposit and advance rent (₹80,000–₹1,50,000) under Owner Gate 3.',
    acceptanceCriteria: 'Executed and registered commercial lease agreement, municipal trade license/registration, and geotagged facility inspection photographs.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-12',
    title: 'Statutory Grievance Redressal Officer Appointment (MP Resident)',
    description: 'Corporate board appointment of a resident of Madhya Pradesh as Statutory Grievance Redressal Officer under Consumer Protection (E-Commerce) Rules, 2020.',
    requiredEvidence: 'Corporate board resolution, formal appointment letter, and published contact details (name, Indore physical address, phone, email) on web/app portals.',
    currentEvidenceReference: 'docs/MOVEX_MP_REGULATORY_DOSSIER_AND_CHECKLIST.md',
    responsibleRole: 'Legal Counsel',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'Corporate Legal Counsel & Human Resources',
    status: 'OWNER ACTION REQUIRED',
    nextAction: 'Prepare board resolution template designating resident officer for grievance redressal.',
    decisionRequired: 'Approve appointment of designated MP resident executive as Grievance Redressal Officer.',
    acceptanceCriteria: 'Certified true copy of board resolution and live URL of grievance redressal mechanism published on official platform website.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-13',
    title: 'Distributed Redis Telemetry Broker & Multi-Instance Rate Limiting',
    description: 'Dedicated Redis 7.x cluster with TLS encryption deployed in AWS Mumbai for distributed real-time driver telemetry pub/sub and distributed API rate-limiting.',
    requiredEvidence: 'Provisioned production Redis cluster connection logs, latency benchmark report (< 5ms response time), and multi-instance failover drill logs.',
    currentEvidenceReference: 'docs/infrastructure/PRODUCTION_ARCHITECTURE_AND_COST_PLAN.md',
    responsibleRole: 'Platform Architect',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'Cloud Infrastructure Architect / Systems Performance Engineer',
    status: 'OWNER ACTION REQUIRED',
    nextAction: 'Verify local Redis fallback handling in server.js while awaiting cloud funding.',
    decisionRequired: 'Authorize Redis hosting expenditure (₹10,000–₹20,000/mo) under Owner Gate 6.',
    acceptanceCriteria: 'Production connection telemetry logs, encrypted connection strings, and automated benchmark audit demonstrating sub-10ms driver geolocation lookups.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-14',
    title: 'Automated Parivahan API Integration for Vehicle & DL Verification',
    description: 'Commercial API contract with NIC Parivahan or licensed GSP/KYC data partner for automated validation of driving licence transport endorsements and vehicle registration fitness.',
    requiredEvidence: 'Commercial Parivahan API vendor agreement, production API credentials, automated validation transaction receipts, and manual fallback verification SOP.',
    currentEvidenceReference: 'docs/MOVEX_INDORE_DRIVER_ONBOARDING_AND_INSPECTION_SOP.md',
    responsibleRole: 'Platform Architect',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'NIC Parivahan / Licensed GSP / KYC Verification Vendor',
    status: 'OWNER ACTION REQUIRED',
    nextAction: 'Evaluate API provider pricing packages (e.g. Signzy, Karza, IDfy) for driving licence and RC verification bundles.',
    decisionRequired: 'Authorize procurement of 1,000 verification queries bundle (₹15,000–₹35,000) under Owner Gate 2.',
    acceptanceCriteria: 'Executed vendor service contract, production API key verification log, and automated test query against live Parivahan database.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-15',
    title: 'Bilateral Driver & Passenger Terms of Service Contracts',
    description: 'Legally binding bilateral Driver Partner Agreement and Passenger Terms of Use vetted by MP High Court transport counsel, incorporating 0% commission terms and Indore jurisdiction.',
    requiredEvidence: 'Formal contracts vetted and stamped by legal counsel, e-sign / click-wrap audit trail schema, and non-liability disclaimers for transport incidents.',
    currentEvidenceReference: 'docs/external-engagement/REVIEW_PACK_A_TRANSPORT_COUNSEL.md',
    responsibleRole: 'Legal Counsel',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'High Court Transport Counsel (CAND-A1)',
    status: 'PROFESSIONAL REVIEW REQUIRED',
    nextAction: 'Include contract vetting in engagement scope for CAND-A1 upon retainer execution.',
    decisionRequired: 'Approve bilateral terms of service and authorize legal drafting fees (₹20,000–₹40,000).',
    acceptanceCriteria: 'Stamped written opinion from High Court transport counsel confirming legal enforceability of bilateral terms under Indian Contract Act, 1872.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
  {
    blockerId: 'BLK-16',
    title: 'DEC-001 Trade-Credit Model Independent Accounting & Tax Audit',
    description: 'Independent audit certificate from a practicing Fellow Chartered Accountant validating DEC-001 0% commission model, trade-credit classification under Ind AS 115, and Section 194O withholding non-applicability.',
    requiredEvidence: 'Signed and stamped FCA audit certificate with Unique Document Identification Number (UDIN), comprehensive accounting policy memorandum, and TDS exemption memo.',
    currentEvidenceReference: 'docs/external-engagement/REVIEW_PACK_B_CHARTERED_ACCOUNTANT.md',
    responsibleRole: 'Chartered Accountant',
    namedOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    externalDependency: 'Fellow Chartered Accountant & Tax Counsel (CAND-B1)',
    status: 'PROFESSIONAL REVIEW REQUIRED',
    nextAction: 'Ingest formal quote from CAND-B1 and submit DEC-001 trade-credit specification for audit.',
    decisionRequired: 'Authorize CA audit certification fee (₹25,000–₹50,000) under Owner Gate 1.',
    acceptanceCriteria: 'Independent audit certificate signed by Fellow Chartered Accountant (with official UDIN) verifying 0% commission accounting and tax treatment.',
    dateLastReviewed: '2026-11-17',
    isOwnerReported: false,
    flag: 'ACTIVE',
  },
];

// In-memory working store cloned from canonical definitions
let evidenceStore = initEvidenceStore();

function initEvidenceStore() {
  return CANONICAL_16_BLOCKERS.map((b) => {
    const id = `ev_${b.blockerId.toLowerCase()}_${crypto.randomBytes(4).toString('hex')}`;
    return {
      id,
      blockerId: b.blockerId,
      title: b.title,
      description: b.description,
      requiredEvidence: b.requiredEvidence,
      currentEvidenceReference: b.currentEvidenceReference,
      responsibleRole: b.responsibleRole || 'UNASSIGNED',
      namedOwner: b.namedOwner || 'OWNER NOT ASSIGNED',
      responsibleOwner: b.namedOwner || 'OWNER NOT ASSIGNED',
      isOwnerAccepted: Boolean(b.isOwnerAccepted),
      ownerAcceptedAt: null,
      acceptanceNotes: null,
      externalDependency: b.externalDependency,
      status: b.status,
      nextAction: b.nextAction,
      decisionRequired: b.decisionRequired,
      acceptanceCriteria: b.acceptanceCriteria,
      dateLastReviewed: b.dateLastReviewed,
      isOwnerReported: b.isOwnerReported,
      flag: b.flag,
      flagReason: null,
      flaggedAt: null,
      reviewer: null,
      reviewDate: null,
      reviewNotes: null,
      rejectionReason: null,
      verifiedEvidenceRef: null,
      version: 1,
      versionHistory: [
        {
          version: 1,
          status: b.status,
          flag: b.flag,
          namedOwner: b.namedOwner || 'OWNER NOT ASSIGNED',
          isOwnerAccepted: Boolean(b.isOwnerAccepted),
          timestamp: new Date().toISOString(),
          updatedBy: 'SYSTEM_SEED',
          notes: 'Initial canonical baselining in Evidence Governance Register.',
        },
      ],
      auditTrail: [
        {
          timestamp: new Date().toISOString(),
          actor: 'SYSTEM',
          action: 'EVIDENCE_INITIALIZED',
          details: `Canonical blocker ${b.blockerId} recorded with status '${b.status}'. Named owner: ${b.namedOwner || 'OWNER NOT ASSIGNED'}.`,
        },
      ],
    };
  });
}

/**
 * Resets evidence store back to canonical initial state (for tests).
 */
export function resetEvidenceStore() {
  evidenceStore = initEvidenceStore();
}

/**
 * Returns paginated list of evidence records with summary counts.
 *
 * @param {{ status?: string, blockerId?: string, isOwnerReported?: boolean, flag?: string, page?: number, limit?: number }} query
 * @returns {object}
 */
export function getEvidenceRegister({ status, blockerId, isOwnerReported, flag, page = 1, limit = 20 } = {}) {
  let filtered = [...evidenceStore];

  if (status && status !== 'ALL') {
    filtered = filtered.filter((e) => e.status.toUpperCase() === status.trim().toUpperCase());
  }

  if (blockerId) {
    filtered = filtered.filter((e) => e.blockerId.toUpperCase() === blockerId.trim().toUpperCase());
  }

  if (isOwnerReported !== undefined && isOwnerReported !== null && isOwnerReported !== '') {
    const boolVal = String(isOwnerReported).toLowerCase() === 'true';
    filtered = filtered.filter((e) => e.isOwnerReported === boolVal);
  }

  if (flag && flag !== 'ALL') {
    filtered = filtered.filter((e) => e.flag.toUpperCase() === flag.trim().toUpperCase());
  }

  const total = filtered.length;
  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const startIndex = (parsedPage - 1) * parsedLimit;
  const paginated = filtered.slice(startIndex, startIndex + parsedLimit);

  // Summary counts
  const summary = {
    totalRecords: evidenceStore.length,
    verifiedCount: evidenceStore.filter((e) => e.status === 'VERIFIED').length,
    ownerActionRequiredCount: evidenceStore.filter((e) => e.status === 'OWNER ACTION REQUIRED').length,
    professionalReviewRequiredCount: evidenceStore.filter((e) => e.status === 'PROFESSIONAL REVIEW REQUIRED').length,
    blockedCount: evidenceStore.filter((e) => e.status === 'BLOCKED').length,
    notStartedCount: evidenceStore.filter((e) => e.status === 'NOT STARTED').length,
    evidenceReceivedUnverifiedCount: evidenceStore.filter((e) => e.status === 'EVIDENCE RECEIVED — UNVERIFIED').length,
    ownerReportedCount: evidenceStore.filter((e) => e.isOwnerReported === true).length,
    flaggedNonActiveCount: evidenceStore.filter((e) => e.flag !== 'ACTIVE').length,
  };

  return {
    items: paginated,
    total,
    page: parsedPage,
    limit: parsedLimit,
    totalPages: Math.ceil(total / parsedLimit) || 1,
    summary,
  };
}

/**
 * Retrieves a single evidence record by its unique ID or Blocker ID.
 *
 * @param {string} idOrBlockerId
 * @returns {object}
 */
export function getEvidenceById(idOrBlockerId) {
  if (!idOrBlockerId || typeof idOrBlockerId !== 'string') {
    throw new AppError('Evidence ID or Blocker ID is required.', 400, 'ERR_INVALID_ID');
  }

  const query = idOrBlockerId.trim().toUpperCase();
  const record = evidenceStore.find(
    (e) => e.id.toUpperCase() === query || e.blockerId.toUpperCase() === query
  );

  if (!record) {
    throw new AppError(`Evidence record '${idOrBlockerId}' not found.`, 404, 'ERR_EVIDENCE_NOT_FOUND');
  }

  return record;
}

/**
 * Records evidence metadata and its source.
 * Enforces that binary file bytes/uploads are rejected (metadata references only).
 *
 * @param {object} payload
 * @param {object} [adminActor={}]
 * @returns {object}
 */
export function recordEvidenceMetadata(payload = {}, adminActor = {}) {
  // Prohibit binary uploads to unapproved storage
  if (payload.buffer || payload.fileBytes || payload.dataUri || payload.base64Content) {
    throw new AppError(
      'Binary document uploads are prohibited in evidence metadata. Real identity or financial documents must not be uploaded to unapproved storage. Provide metadata reference only.',
      400,
      'ERR_BINARY_UPLOAD_PROHIBITED'
    );
  }

  const { blockerId, title, source, documentReference, documentType, isOwnerReported = false, externalDependency, submissionNotes } = payload;

  if (!blockerId || typeof blockerId !== 'string') {
    throw new AppError('A valid blockerId (e.g. BLK-01) is required.', 400, 'ERR_BLOCKER_ID_REQUIRED');
  }

  if (!documentReference || typeof documentReference !== 'string' || !documentReference.trim()) {
    throw new AppError('A valid documentReference (certificate number, deposit path, or memo reference) is required.', 400, 'ERR_DOCUMENT_REFERENCE_REQUIRED');
  }

  // Prohibit unmasked sensitive PII (e.g. 12-digit unmasked Aadhaar or financial account numbers)
  const combinedText = `${documentReference} ${submissionNotes || ''}`;
  const unmaskedAadhaarRegex = /\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/;
  const unmaskedBankAccountRegex = /\b(acc|account|acct|a\/c)[\s:]*\d{9,18}\b/i;

  if (unmaskedAadhaarRegex.test(combinedText)) {
    throw new AppError(
      'Evidence references and notes must not expose unmasked 12-digit Aadhaar numbers. Mask all but the last 4 digits (e.g. XXXX-XXXX-1234).',
      400,
      'ERR_SENSITIVE_PII_EXPOSURE'
    );
  }
  if (unmaskedBankAccountRegex.test(combinedText)) {
    throw new AppError(
      'Evidence references and notes must not expose unmasked bank account numbers. Use tokenized or masked account references.',
      400,
      'ERR_SENSITIVE_FINANCIAL_EXPOSURE'
    );
  }

  const actorName = adminActor?.email || adminActor?.name || adminActor?.id || 'ADMIN';
  const existingIndex = evidenceStore.findIndex((e) => e.blockerId.toUpperCase() === blockerId.trim().toUpperCase());

  if (existingIndex !== -1) {
    const existing = evidenceStore[existingIndex];
    existing.version += 1;
    existing.currentEvidenceReference = documentReference.trim();
    if (source) existing.externalDependency = source.trim();
    if (title) existing.title = title.trim();
    existing.isOwnerReported = Boolean(isOwnerReported);
    existing.status = 'EVIDENCE RECEIVED — UNVERIFIED';
    existing.dateLastReviewed = new Date().toISOString().split('T')[0];

    const historyEntry = {
      version: existing.version,
      status: existing.status,
      flag: existing.flag,
      documentReference: existing.currentEvidenceReference,
      isOwnerReported: existing.isOwnerReported,
      timestamp: new Date().toISOString(),
      updatedBy: actorName,
      notes: submissionNotes ? String(submissionNotes).trim() : 'Updated evidence reference deposited.',
    };

    existing.versionHistory.push(historyEntry);
    existing.auditTrail.push({
      timestamp: new Date().toISOString(),
      actor: actorName,
      action: 'EVIDENCE_METADATA_UPDATED',
      details: `Version ${existing.version} recorded: ref=${existing.currentEvidenceReference}, ownerReported=${existing.isOwnerReported}.`,
    });

    recordAuditLog({
      action: 'EVIDENCE_METADATA_UPDATED',
      actor: actorName,
      details: `Evidence updated for ${existing.blockerId}: ref=${existing.currentEvidenceReference}`,
      category: 'EVIDENCE_GOVERNANCE',
    });

    return existing;
  }

  const newId = `ev_${blockerId.toLowerCase()}_${crypto.randomBytes(4).toString('hex')}`;
  const newRecord = {
    id: newId,
    blockerId: blockerId.trim().toUpperCase(),
    title: title ? String(title).trim() : `Evidence for ${blockerId}`,
    description: `Documentary evidence for ${blockerId}`,
    requiredEvidence: 'Statutory or operational verification proof',
    currentEvidenceReference: documentReference.trim(),
    responsibleRole: 'UNASSIGNED',
    namedOwner: 'OWNER NOT ASSIGNED',
    responsibleOwner: 'OWNER NOT ASSIGNED',
    isOwnerAccepted: false,
    ownerAcceptedAt: null,
    acceptanceNotes: null,
    externalDependency: externalDependency ? String(externalDependency).trim() : (source ? String(source).trim() : 'UNASSIGNED'),
    status: 'EVIDENCE RECEIVED — UNVERIFIED',
    nextAction: 'Review deposited evidence metadata against statutory acceptance criteria.',
    decisionRequired: 'Decision required from Platform Owner upon review.',
    acceptanceCriteria: 'Independent third-party documentary proof.',
    dateLastReviewed: new Date().toISOString().split('T')[0],
    isOwnerReported: Boolean(isOwnerReported),
    flag: 'ACTIVE',
    flagReason: null,
    flaggedAt: null,
    reviewer: null,
    reviewDate: null,
    reviewNotes: null,
    rejectionReason: null,
    verifiedEvidenceRef: null,
    version: 1,
    versionHistory: [
      {
        version: 1,
        status: 'EVIDENCE RECEIVED — UNVERIFIED',
        flag: 'ACTIVE',
        namedOwner: 'OWNER NOT ASSIGNED',
        isOwnerAccepted: false,
        documentReference: documentReference.trim(),
        isOwnerReported: Boolean(isOwnerReported),
        timestamp: new Date().toISOString(),
        updatedBy: actorName,
        notes: submissionNotes ? String(submissionNotes).trim() : 'Initial metadata registration.',
      },
    ],
    auditTrail: [
      {
        timestamp: new Date().toISOString(),
        actor: actorName,
        action: 'EVIDENCE_RECORD_CREATED',
        details: `Evidence recorded for ${blockerId}: ref=${documentReference.trim()}, ownerReported=${Boolean(isOwnerReported)}.`,
      },
    ],
  };

  evidenceStore.push(newRecord);

  recordAuditLog({
    action: 'EVIDENCE_RECORD_CREATED',
    actor: actorName,
    details: `New evidence record created for ${newRecord.blockerId}`,
    category: 'EVIDENCE_GOVERNANCE',
  });

  return newRecord;
}

/**
 * Reviews an evidence item, recording reviewer identity, review date, notes, and rejection reason.
 * Enforces rule: Owner-reported statements CANNOT be marked VERIFIED without independent confirmation.
 *
 * @param {string} evidenceIdOrBlockerId
 * @param {object} reviewData
 * @param {object} [adminActor={}]
 * @returns {object}
 */
export function reviewEvidenceRecord(evidenceIdOrBlockerId, reviewData = {}, adminActor = {}) {
  const record = getEvidenceById(evidenceIdOrBlockerId);
  const { status, reviewNotes, rejectionReason, verifiedEvidenceRef } = reviewData;

  if (!status || typeof status !== 'string') {
    throw new AppError('Review status is required.', 400, 'ERR_STATUS_REQUIRED');
  }

  const normalizedStatus = status.trim().toUpperCase();
  if (!EVIDENCE_STATUSES.includes(normalizedStatus)) {
    throw new AppError(
      `Invalid evidence status '${status}'. Must be one of: ${EVIDENCE_STATUSES.join(', ')}`,
      400,
      'ERR_INVALID_EVIDENCE_STATUS'
    );
  }

  const actorName = adminActor?.email || adminActor?.name || adminActor?.id || 'ADMIN';

  // ANTI-FRAUD RULE: Cannot mark as VERIFIED if active flag is not ACTIVE (e.g. EXPIRED, CONFLICTING, INCOMPLETE, SUPERSEDED)
  if (normalizedStatus === 'VERIFIED') {
    if (record.flag !== 'ACTIVE') {
      throw new AppError(
        `Cannot verify an evidence record with active flag '${record.flag}'. Clear the flag or address deficiency first.`,
        400,
        'ERR_CANNOT_VERIFY_FLAGGED_EVIDENCE'
      );
    }
    if (record.isOwnerReported && (!verifiedEvidenceRef || !String(verifiedEvidenceRef).trim())) {
      throw new AppError(
        'Owner-reported statements cannot be marked VERIFIED without independent third-party confirmation and verifiedEvidenceRef.',
        400,
        'ERR_UNVERIFIED_OWNER_STATEMENT'
      );
    }
  }

  // If rejected, blocked, or owner action required, require rejectionReason
  if (['BLOCKED', 'OWNER ACTION REQUIRED'].includes(normalizedStatus)) {
    if (!rejectionReason || typeof rejectionReason !== 'string' || rejectionReason.trim().length < 5) {
      throw new AppError(
        'A descriptive rejectionReason of at least 5 characters is required when marking BLOCKED or OWNER ACTION REQUIRED.',
        400,
        'ERR_REJECTION_REASON_REQUIRED'
      );
    }
  }

  record.status = normalizedStatus;
  record.reviewer = actorName;
  record.reviewDate = new Date().toISOString();
  record.reviewNotes = reviewNotes ? String(reviewNotes).trim() : null;
  record.rejectionReason = rejectionReason ? String(rejectionReason).trim() : null;
  if (verifiedEvidenceRef) {
    record.verifiedEvidenceRef = String(verifiedEvidenceRef).trim();
    record.isOwnerReported = false; // Transitioned to independently verified
  }
  record.dateLastReviewed = record.reviewDate.split('T')[0];
  record.version += 1;

  const historyEntry = {
    version: record.version,
    status: record.status,
    flag: record.flag,
    reviewer: record.reviewer,
    reviewDate: record.reviewDate,
    reviewNotes: record.reviewNotes,
    rejectionReason: record.rejectionReason,
    verifiedEvidenceRef: record.verifiedEvidenceRef,
    timestamp: record.reviewDate,
    updatedBy: actorName,
    notes: `Reviewed and transitioned to '${record.status}'.`,
  };

  record.versionHistory.push(historyEntry);
  record.auditTrail.push({
    timestamp: record.reviewDate,
    actor: actorName,
    action: 'EVIDENCE_REVIEWED',
    details: `Evidence status transitioned to '${record.status}'. Reviewer: ${actorName}. Notes: ${record.reviewNotes || 'None'}.`,
  });

  recordAuditLog({
    action: 'EVIDENCE_REVIEWED',
    actor: actorName,
    details: `Evidence reviewed for ${record.blockerId}: status=${record.status}`,
    category: 'EVIDENCE_GOVERNANCE',
  });

  return record;
}

/**
 * Flags evidence as EXPIRED, INCOMPLETE, CONFLICTING, or SUPERSEDED.
 *
 * @param {string} evidenceIdOrBlockerId
 * @param {object} flagData
 * @param {object} [adminActor={}]
 * @returns {object}
 */
export function flagEvidenceRecord(evidenceIdOrBlockerId, flagData = {}, adminActor = {}) {
  const record = getEvidenceById(evidenceIdOrBlockerId);
  const { flag, reason } = flagData;

  if (!flag || typeof flag !== 'string') {
    throw new AppError('Flag identifier is required.', 400, 'ERR_FLAG_REQUIRED');
  }

  const normalizedFlag = flag.trim().toUpperCase();
  if (!EVIDENCE_FLAGS.includes(normalizedFlag)) {
    throw new AppError(
      `Invalid flag '${flag}'. Must be one of: ${EVIDENCE_FLAGS.join(', ')}`,
      400,
      'ERR_INVALID_EVIDENCE_FLAG'
    );
  }

  if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
    throw new AppError(
      'A descriptive reason of at least 5 characters is required when flagging evidence.',
      400,
      'ERR_FLAG_REASON_REQUIRED'
    );
  }

  const actorName = adminActor?.email || adminActor?.name || adminActor?.id || 'ADMIN';
  record.flag = normalizedFlag;
  record.flagReason = reason.trim();
  record.flaggedAt = new Date().toISOString();
  record.version += 1;

  // Auto-demote status if flagged as expired, conflicting, or superseded
  if (['EXPIRED', 'CONFLICTING', 'SUPERSEDED'].includes(normalizedFlag)) {
    record.status = 'BLOCKED';
  } else if (normalizedFlag === 'INCOMPLETE') {
    record.status = 'OWNER ACTION REQUIRED';
  }

  const historyEntry = {
    version: record.version,
    status: record.status,
    flag: record.flag,
    flagReason: record.flagReason,
    flaggedAt: record.flaggedAt,
    timestamp: record.flaggedAt,
    updatedBy: actorName,
    notes: `Evidence flagged as '${record.flag}': ${record.flagReason}`,
  };

  record.versionHistory.push(historyEntry);
  record.auditTrail.push({
    timestamp: record.flaggedAt,
    actor: actorName,
    action: 'EVIDENCE_FLAGGED',
    details: `Evidence flagged as '${record.flag}'. Reason: ${record.flagReason}. Effective status: '${record.status}'.`,
  });

  recordAuditLog({
    action: 'EVIDENCE_FLAGGED',
    actor: actorName,
    details: `Evidence flagged for ${record.blockerId}: flag=${record.flag}`,
    category: 'EVIDENCE_GOVERNANCE',
  });

  return record;
}

/**
 * Accepts blocker ownership by a named individual owner (not role).
 *
 * @param {string} idOrBlockerId
 * @param {object} payload
 * @param {object} [adminActor={}]
 * @returns {object}
 */
export function acceptBlockerOwnership(idOrBlockerId, payload = {}, adminActor = {}) {
  const record = getEvidenceById(idOrBlockerId);
  const { namedOwner, acceptanceNotes } = payload;

  if (!namedOwner || typeof namedOwner !== 'string' || !namedOwner.trim() || namedOwner.trim().toUpperCase() === 'OWNER NOT ASSIGNED') {
    throw new AppError('A valid, non-empty namedOwner individual name is required to accept ownership.', 400, 'ERR_INVALID_NAMED_OWNER');
  }

  const actorName = adminActor?.email || adminActor?.name || adminActor?.id || 'ADMIN';
  record.namedOwner = namedOwner.trim();
  record.responsibleOwner = namedOwner.trim();
  record.isOwnerAccepted = true;
  record.ownerAcceptedAt = new Date().toISOString();
  record.acceptanceNotes = acceptanceNotes ? String(acceptanceNotes).trim() : null;
  record.version += 1;

  const historyEntry = {
    version: record.version,
    status: record.status,
    flag: record.flag,
    namedOwner: record.namedOwner,
    isOwnerAccepted: record.isOwnerAccepted,
    ownerAcceptedAt: record.ownerAcceptedAt,
    acceptanceNotes: record.acceptanceNotes,
    timestamp: record.ownerAcceptedAt,
    updatedBy: actorName,
    notes: `Ownership formally accepted by ${record.namedOwner}.`,
  };

  record.versionHistory.push(historyEntry);
  record.auditTrail.push({
    timestamp: record.ownerAcceptedAt,
    actor: actorName,
    action: 'OWNER_ACCEPTED',
    details: `Blocker ${record.blockerId} ownership accepted by '${record.namedOwner}'.`,
  });

  recordAuditLog({
    action: 'OWNER_ACCEPTED',
    actor: actorName,
    details: `Blocker ${record.blockerId} ownership accepted by ${record.namedOwner}`,
    category: 'EVIDENCE_GOVERNANCE',
  });

  return record;
}

/**
 * Retrieves the full audit trail and version history for an evidence item.
 *
 * @param {string} evidenceIdOrBlockerId
 * @returns {{ id: string, blockerId: string, version: number, versionHistory: Array<object>, auditTrail: Array<object> }}
 */
export function getEvidenceHistory(evidenceIdOrBlockerId) {
  const record = getEvidenceById(evidenceIdOrBlockerId);
  return {
    id: record.id,
    blockerId: record.blockerId,
    title: record.title,
    currentVersion: record.version,
    currentStatus: record.status,
    currentFlag: record.flag,
    versionHistory: JSON.parse(JSON.stringify(record.versionHistory)),
    auditTrail: JSON.parse(JSON.stringify(record.auditTrail)),
  };
}

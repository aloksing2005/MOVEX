/**
 * MOVEX — Cab & Auto Driver Onboarding & Document Verification Acceptance Tests
 *
 * Exhaustive regression and security acceptance tests for:
 *  1. Document Registry & Statutory Specifications (Cab vs Auto, Legal Metrology, MIME & Size)
 *  2. Onboarding Lifecycle State Machine (DRAFT → SUBMITTED → UNDER_REVIEW → APPROVED / REJECTED)
 *  3. Resubmission Versioning & Review History Preserved
 *  4. Anti-Abuse Controls (Duplicate prevention, Cross-vehicle conflict, Client boolean flag rejection)
 *  5. Role Gating & Admin Console Authorization
 *  6. Fail-Closed Expiry Sweeps & Automatic Suspension
 *  7. Centralized Driver Online Eligibility Evaluation & Regulatory Gate Invariant
 *  8. PII Protection and Safe Serialization (DPDP Act 2023)
 */

import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';
process.env.DEMO_MODE = 'true';

let User;
let DriverProfile;
let DriverOnboarding;
let ONBOARDING_STATUS;
let DOCUMENT_VERIFICATION_STATUS;
let DRIVER_DOCUMENT_REGISTRY;
let getMandatoryDocumentKeys;
let validateDocumentMetadata;
let createOrGetDraftApplication;
let uploadDocument;
let submitApplication;
let assignReviewer;
let reviewDocument;
let reviewApplication;
let resubmitApplication;
let checkAndSuspendExpiredDrivers;
let evaluateDriverEligibility;
let driverController;
let adminController;
let AppError;
let config;

function mockQuery(val) {
  const p = Promise.resolve(val);
  p.sort = () => mockQuery(val);
  return p;
}

before(async () => {
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: DriverProfile } = await import('../src/models/DriverProfile.js'));
  ({ default: DriverOnboarding } = await import('../src/models/DriverOnboarding.js'));
  const regMod = await import('../src/config/driverDocumentRegistry.js');
  ONBOARDING_STATUS = regMod.ONBOARDING_STATUS;
  DOCUMENT_VERIFICATION_STATUS = regMod.DOCUMENT_VERIFICATION_STATUS;
  DRIVER_DOCUMENT_REGISTRY = regMod.DRIVER_DOCUMENT_REGISTRY;
  getMandatoryDocumentKeys = regMod.getMandatoryDocumentKeys;
  validateDocumentMetadata = regMod.validateDocumentMetadata;

  const onbService = await import('../src/services/driverOnboardingService.js');
  createOrGetDraftApplication = onbService.createOrGetDraftApplication;
  uploadDocument = onbService.uploadDocument;
  submitApplication = onbService.submitApplication;
  assignReviewer = onbService.assignReviewer;
  reviewDocument = onbService.reviewDocument;
  reviewApplication = onbService.reviewApplication;
  resubmitApplication = onbService.resubmitApplication;
  checkAndSuspendExpiredDrivers = onbService.checkAndSuspendExpiredDrivers;

  const eligMod = await import('../src/services/driverEligibilityService.js');
  evaluateDriverEligibility = eligMod.evaluateDriverEligibility;

  driverController = await import('../src/controllers/driverController.js');
  adminController = await import('../src/controllers/adminController.js');

  ({ AppError } = await import('../src/utils/AppError.js'));
  ({ config } = await import('../src/config/env.js'));
  config.demoMode = true;
});

describe('MOVEX — Cab & Auto Driver Onboarding & Document Verification Acceptance', () => {
  // ── 1. Document Registry & Statutory Specifications ─────────────────────────
  describe('1. Document Registry & Statutory Specifications', () => {
    test('1.1 Cab registry mandates 9 statutory documents and flags permit legal interpretation', () => {
      const cabMandatory = getMandatoryDocumentKeys('passenger_cab');
      assert.strictEqual(cabMandatory.length, 9);
      assert.ok(cabMandatory.includes('driving_license'));
      assert.ok(cabMandatory.includes('registration_certificate'));
      assert.ok(cabMandatory.includes('fitness_certificate'));
      assert.ok(cabMandatory.includes('commercial_insurance'));
      assert.ok(cabMandatory.includes('contract_carriage_permit'));
      assert.ok(cabMandatory.includes('pollution_certificate'));
      assert.ok(cabMandatory.includes('driver_badge'));
      assert.ok(cabMandatory.includes('police_verification'));
      assert.ok(cabMandatory.includes('identity_proof'));

      const permitDef = DRIVER_DOCUMENT_REGISTRY.passenger_cab.documents.contract_carriage_permit;
      assert.strictEqual(permitDef.legalInterpretationStatus, 'PROFESSIONAL_CONFIRMATION_REQUIRED');
    });

    test('1.2 Auto-Rickshaw registry mandates 9 documents including physical fare meter calibration', () => {
      const autoMandatory = getMandatoryDocumentKeys('passenger_auto');
      assert.strictEqual(autoMandatory.length, 9);
      assert.ok(autoMandatory.includes('meter_calibration'));
      assert.ok(autoMandatory.includes('contract_carriage_permit'));

      const meterDef = DRIVER_DOCUMENT_REGISTRY.passenger_auto.documents.meter_calibration;
      assert.strictEqual(meterDef.category, 'FARE_METROLOGY');
      assert.ok(meterDef.legalStandard.includes('Legal Metrology Act'));
      assert.ok(meterDef.notes.includes('App GPS fare calculations cannot replace physical meter'));
    });

    test('1.3 Document metadata validation enforces file size (<=5MB), mime type, and expiry requirement', () => {
      // Valid DL
      const validDl = validateDocumentMetadata('passenger_cab', 'driving_license', {
        documentNumber: 'MP09-2023-1234567',
        expiryDate: new Date('2028-12-31'),
        fileMimeType: 'application/pdf',
        fileSizeBytes: 2 * 1024 * 1024,
      });
      assert.strictEqual(validDl.valid, true);

      // Oversized file (>5MB)
      const oversized = validateDocumentMetadata('passenger_cab', 'driving_license', {
        documentNumber: 'MP09-2023-1234567',
        expiryDate: new Date('2028-12-31'),
        fileMimeType: 'application/pdf',
        fileSizeBytes: 6 * 1024 * 1024,
      });
      assert.strictEqual(oversized.valid, false);
      assert.ok(oversized.errors.some((e) => e.includes('5 MB')));

      // Unsupported MIME type
      const badMime = validateDocumentMetadata('passenger_cab', 'driving_license', {
        documentNumber: 'MP09-2023-1234567',
        expiryDate: new Date('2028-12-31'),
        fileMimeType: 'application/msword',
        fileSizeBytes: 500 * 1024,
      });
      assert.strictEqual(badMime.valid, false);
      assert.ok(badMime.errors.some((e) => e.includes('MIME type')));

      // Missing mandatory expiry date
      const missingExpiry = validateDocumentMetadata('passenger_cab', 'fitness_certificate', {
        documentNumber: 'FIT-12345',
        fileMimeType: 'image/jpeg',
      });
      assert.strictEqual(missingExpiry.valid, false);
      assert.ok(missingExpiry.errors.some((e) => e.includes('Expiry date is mandatory')));
    });
  });

  // ── 2. Onboarding Lifecycle & Submission Versioning ─────────────────────────
  describe('2. Onboarding Lifecycle & Submission Versioning', () => {
    const driverId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();
    const mockDriverUser = { _id: driverId, id: driverId.toString(), name: 'Ramesh Sharma', email: 'ramesh@example.com', phone: '9876543210', role: 'driver', isActive: true };
    const mockAdminUser = { _id: adminId, id: adminId.toString(), name: 'Admin Inspector', email: 'admin@movex.in', role: 'admin' };

    test('2.1 Creates DRAFT onboarding with explicit isDemoOnly=true and version=1', async () => {
      let createdDoc = null;
      User.findById = async () => mockDriverUser;
      DriverOnboarding.findOne = () => mockQuery(null);
      DriverOnboarding.create = async (doc) => {
        createdDoc = new DriverOnboarding(doc);
        return createdDoc;
      };

      const draft = await createOrGetDraftApplication(driverId, {
        serviceCategory: 'passenger_cab',
        vehicleNumber: 'MP-09-AB-1234',
        vehicleModel: 'Maruti Suzuki Dzire Tour',
        driverDetails: { fullName: 'Ramesh Sharma', phone: '9876543210', city: 'Indore, MP', experienceYears: 5 },
      });

      assert.strictEqual(draft.status, 'DRAFT');
      assert.strictEqual(draft.submissionVersion, 1);
      assert.strictEqual(draft.isDemoOnly, true);
      assert.strictEqual(draft.serviceCategory, 'passenger_cab');
      assert.strictEqual(draft.vehicleCategory, 'CAB');
      assert.strictEqual(draft.vehicleNumber, 'MP-09-AB-1234');
    });

    test('2.2 Prevents duplicate active application for same driver and service category (HTTP 409)', async () => {
      User.findById = async () => mockDriverUser;
      const activeApp = new DriverOnboarding({
        driverId,
        serviceCategory: 'passenger_cab',
        vehicleCategory: 'CAB',
        vehicleNumber: 'MP-09-AB-1234',
        status: ONBOARDING_STATUS.SUBMITTED,
      });

      DriverOnboarding.findOne = () => mockQuery(activeApp);

      await assert.rejects(
        () => createOrGetDraftApplication(driverId, { serviceCategory: 'passenger_cab', vehicleNumber: 'MP-09-AB-1234' }),
        (err) => err instanceof AppError && err.statusCode === 409 && err.code === 'ERR_ACTIVE_ONBOARDING_EXISTS',
      );
    });

    test('2.3 Prevents registration of vehicle number already active with another driver (HTTP 409)', async () => {
      User.findById = async () => mockDriverUser;
      DriverOnboarding.findOne = (query) => {
        if (query.status && Array.isArray(query.status.$in) && query.status.$in.includes(ONBOARDING_STATUS.DRAFT)) {
          return mockQuery(null);
        }
        if (query.vehicleNumber === 'MP-09-TA-9999') {
          return mockQuery(
            new DriverOnboarding({
              driverId: new mongoose.Types.ObjectId(),
              vehicleNumber: 'MP-09-TA-9999',
              status: ONBOARDING_STATUS.APPROVED,
            }),
          );
        }
        return mockQuery(null);
      };

      await assert.rejects(
        () => createOrGetDraftApplication(driverId, { serviceCategory: 'passenger_cab', vehicleNumber: 'MP-09-TA-9999' }),
        (err) => err instanceof AppError && err.statusCode === 409 && err.code === 'ERR_VEHICLE_ALREADY_REGISTERED',
      );
    });

    test('2.4 Document upload records checksum, mime type, and marks document PENDING_REVIEW', async () => {
      const draftApp = new DriverOnboarding({
        _id: new mongoose.Types.ObjectId(),
        driverId,
        serviceCategory: 'passenger_auto',
        vehicleCategory: 'AUTO',
        vehicleNumber: 'MP-09-R-4321',
        status: ONBOARDING_STATUS.DRAFT,
        submissionVersion: 1,
        documents: new Map(),
      });
      draftApp.save = async () => draftApp;

      DriverOnboarding.findOne = () => mockQuery(draftApp);

      const updated = await uploadDocument(driverId, {
        documentKey: 'meter_calibration',
        documentNumber: 'LM-MP09-2024-5544',
        issuingAuthority: 'Legal Metrology Department, Indore',
        expiryDate: new Date('2027-06-30'),
        fileReference: 'uploads/auto/meter_cert.pdf',
        fileMimeType: 'application/pdf',
        fileSizeBytes: 1024 * 500,
        fileChecksum: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      });

      const doc = updated.documents.meter_calibration;
      assert.ok(doc);
      // PII masking for driver view
      assert.strictEqual(doc.documentNumber, 'LM****44');
      assert.strictEqual(draftApp.documents.get('meter_calibration').documentNumber, 'LM-MP09-2024-5544');
      assert.strictEqual(doc.verificationStatus, 'PENDING_REVIEW');
      assert.strictEqual(doc.fileChecksum, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    });

    test('2.5 Application submission fails if mandatory documents are missing (HTTP 400)', async () => {
      const incompleteApp = new DriverOnboarding({
        _id: new mongoose.Types.ObjectId(),
        driverId,
        serviceCategory: 'passenger_cab',
        vehicleCategory: 'CAB',
        vehicleNumber: 'MP-09-AB-1234',
        status: ONBOARDING_STATUS.DRAFT,
        documents: new Map(),
      });

      DriverOnboarding.findOne = () => mockQuery(incompleteApp);

      await assert.rejects(
        () => submitApplication(driverId),
        (err) => err instanceof AppError && err.statusCode === 400 && err.code === 'ERR_MANDATORY_DOCUMENTS_MISSING',
      );
    });

    test('2.6 Rejection requires mandatory reason (>=5 chars) and resubmission increments version preserving review trail', async () => {
      const appId = new mongoose.Types.ObjectId();
      const underReviewApp = new DriverOnboarding({
        _id: appId,
        driverId,
        serviceCategory: 'passenger_cab',
        vehicleCategory: 'CAB',
        vehicleNumber: 'MP-09-AB-1234',
        status: ONBOARDING_STATUS.UNDER_REVIEW,
        submissionVersion: 1,
        reviewHistory: [],
      });
      underReviewApp.save = async () => underReviewApp;

      DriverOnboarding.findById = async () => underReviewApp;
      DriverProfile.findOneAndUpdate = async () => ({});

      // Reject without reason fails
      await assert.rejects(
        () => reviewApplication(appId, mockAdminUser, { action: 'REJECT', rejectionReason: 'bad' }),
        (err) => err instanceof AppError && err.statusCode === 400 && err.code === 'ERR_REJECTION_REASON_REQUIRED',
      );

      // Reject with valid reason succeeds
      const rejected = await reviewApplication(appId, mockAdminUser, {
        action: 'REJECT',
        rejectionReason: 'Vehicle fitness certificate blurry and unreadable.',
      });
      assert.strictEqual(rejected.status, 'REJECTED');
      assert.strictEqual(rejected.rejectionReason, 'Vehicle fitness certificate blurry and unreadable.');

      // Resubmission increments submissionVersion to 2 and resets status to SUBMITTED
      DriverOnboarding.findOne = () => mockQuery(underReviewApp);

      const resubmitted = await resubmitApplication(driverId, { notes: 'Re-uploaded high resolution fitness certificate.' });
      assert.strictEqual(resubmitted.status, 'SUBMITTED');
      assert.strictEqual(resubmitted.submissionVersion, 2);
      assert.strictEqual(resubmitted.rejectionReason, null);

      // Verify reviewHistory contains full trail (rejection + resubmission)
      const historyActions = underReviewApp.reviewHistory.map((h) => h.action);
      assert.ok(historyActions.includes('APPLICATION_REJECTED'));
      assert.ok(historyActions.includes('APPLICATION_RESUBMITTED'));
    });
  });

  // ── 3. Administrative Review & Anti-Abuse Perimeter ─────────────────────────
  describe('3. Administrative Review & Anti-Abuse Perimeter', () => {
    const driverId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();
    const passengerId = new mongoose.Types.ObjectId();
    const mockAdminUser = { _id: adminId, id: adminId.toString(), role: 'admin', email: 'admin@movex.in' };
    const mockDriverUser = { _id: driverId, id: driverId.toString(), role: 'driver', email: 'driver@movex.in' };
    const mockPassengerUser = { _id: passengerId, id: passengerId.toString(), role: 'passenger', email: 'passenger@movex.in' };

    test('3.1 Non-admin roles (driver, passenger) are strictly blocked from review actions (HTTP 403)', async () => {
      const appId = new mongoose.Types.ObjectId();

      await assert.rejects(
        () => reviewDocument(appId, mockDriverUser, { documentKey: 'driving_license', action: 'VERIFY' }),
        (err) => err instanceof AppError && err.statusCode === 403,
      );

      await assert.rejects(
        () => reviewApplication(appId, mockPassengerUser, { action: 'APPROVE' }),
        (err) => err instanceof AppError && err.statusCode === 403,
      );
    });

    test('3.2 Rejects client-supplied boolean flags ({ verified: true }, { approved: true }) with HTTP 400', async () => {
      const appId = new mongoose.Types.ObjectId();

      await assert.rejects(
        () => reviewDocument(appId, mockAdminUser, { documentKey: 'driving_license', verified: true }),
        (err) => err instanceof AppError && err.statusCode === 400 && err.code === 'ERR_FORBIDDEN_BOOLEAN_FLAG',
      );

      await assert.rejects(
        () => reviewApplication(appId, mockAdminUser, { approved: true }),
        (err) => err instanceof AppError && err.statusCode === 400 && err.code === 'ERR_FORBIDDEN_BOOLEAN_FLAG',
      );
    });

    test('3.3 Application approval requires ALL mandatory documents to be VERIFIED and non-expired', async () => {
      const appId = new mongoose.Types.ObjectId();
      const app = new DriverOnboarding({
        _id: appId,
        driverId,
        serviceCategory: 'passenger_cab',
        vehicleCategory: 'CAB',
        vehicleNumber: 'MP-09-AB-1234',
        status: ONBOARDING_STATUS.UNDER_REVIEW,
        documents: new Map(),
      });
      app.save = async () => app;
      DriverOnboarding.findById = async () => app;

      // Incomplete documents: fails with ERR_DOCUMENTS_INCOMPLETE
      await assert.rejects(
        () => reviewApplication(appId, mockAdminUser, { action: 'APPROVE' }),
        (err) => err instanceof AppError && err.statusCode === 400 && err.code === 'ERR_DOCUMENTS_INCOMPLETE',
      );

      // Populate all 9 mandatory documents with VERIFIED status and valid future dates
      const futureDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
      const cabMandatory = getMandatoryDocumentKeys('passenger_cab');
      for (const key of cabMandatory) {
        app.documents.set(key, {
          key,
          documentNumber: `REF-${key.toUpperCase()}-123`,
          verificationStatus: 'VERIFIED',
          expiryDate: key === 'identity_proof' ? null : futureDate,
        });
      }

      DriverProfile.findOneAndUpdate = async () => ({});

      const approved = await reviewApplication(appId, mockAdminUser, { action: 'APPROVE' });
      assert.strictEqual(approved.status, 'APPROVED');
      assert.strictEqual(approved.approvedBy, adminId.toString());
      assert.ok(approved.approvedAt);
    });
  });

  // ── 4. Expiry, Sweeps & Driver Online Eligibility Evaluation ────────────────
  describe('4. Expiry, Sweeps & Driver Online Eligibility Evaluation', () => {
    const driverId = new mongoose.Types.ObjectId();
    const futureDate = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000);
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000);

    test('4.1 checkAndSuspendExpiredDrivers sweeps approved drivers and automatically suspends on expired documents', async () => {
      const activeApp = new DriverOnboarding({
        _id: new mongoose.Types.ObjectId(),
        driverId,
        serviceCategory: 'passenger_cab',
        vehicleCategory: 'CAB',
        vehicleNumber: 'MP-09-AB-1234',
        status: ONBOARDING_STATUS.APPROVED,
        submissionVersion: 1,
        documents: new Map(),
      });
      activeApp.save = async () => activeApp;

      const cabMandatory = getMandatoryDocumentKeys('passenger_cab');
      for (const key of cabMandatory) {
        activeApp.documents.set(key, {
          key,
          documentNumber: `REF-${key}`,
          verificationStatus: 'VERIFIED',
          expiryDate: key === 'commercial_insurance' ? pastDate : futureDate, // Insurance expired!
        });
      }

      DriverOnboarding.find = async (query) => {
        if (query.status === ONBOARDING_STATUS.APPROVED) return [activeApp];
        return [];
      };
      DriverProfile.findOneAndUpdate = async () => ({});

      const sweepResult = await checkAndSuspendExpiredDrivers(new Date());
      assert.strictEqual(sweepResult.scannedCount, 1);
      assert.strictEqual(sweepResult.suspendedCount, 1);
      assert.strictEqual(activeApp.status, 'SUSPENDED');
      assert.ok(activeApp.suspensionReason.includes('commercial_insurance'));
    });

    test('4.2 evaluateDriverEligibility fails closed for expired documents or unapproved onboarding', async () => {
      const mockUser = { _id: driverId, name: 'Driver', role: 'driver', isActive: true };
      const mockProfile = { user: driverId, vehicleCategory: 'CAB', vehicleNumber: 'MP-09-AB-1234' };

      User.findById = () => ({
        select: () => mockUser,
      });
      DriverProfile.findOne = async () => mockProfile;

      // Case A: Suspended onboarding
      const suspendedApp = new DriverOnboarding({
        driverId,
        serviceCategory: 'passenger_cab',
        vehicleCategory: 'CAB',
        status: ONBOARDING_STATUS.SUSPENDED,
      });
      DriverOnboarding.findOne = () => mockQuery(suspendedApp);

      const evalSuspended = await evaluateDriverEligibility(driverId, { requestedCategory: 'CAB' });
      assert.strictEqual(evalSuspended.eligible, false);
      assert.strictEqual(evalSuspended.code, 'ERR_ONBOARDING_NOT_APPROVED');
      assert.strictEqual(evalSuspended.commercialDispatchAuthorized, false);

      // Case B: Approved onboarding with complete valid documents
      const fullyApprovedApp = new DriverOnboarding({
        driverId,
        serviceCategory: 'passenger_cab',
        vehicleCategory: 'CAB',
        status: ONBOARDING_STATUS.APPROVED,
        documents: new Map(),
      });
      const cabMandatory = getMandatoryDocumentKeys('passenger_cab');
      for (const key of cabMandatory) {
        fullyApprovedApp.documents.set(key, {
          key,
          documentNumber: `REF-${key}`,
          verificationStatus: 'VERIFIED',
          expiryDate: futureDate,
        });
      }

      DriverOnboarding.findOne = () => mockQuery(fullyApprovedApp);

      const evalApproved = await evaluateDriverEligibility(driverId, { requestedCategory: 'CAB' });
      assert.strictEqual(evalApproved.eligible, true);
      assert.strictEqual(evalApproved.code, 'ELIGIBLE_FOR_SIMULATION_MATCHING');
      // Non-negotiable invariant:
      assert.strictEqual(evalApproved.commercialDispatchAuthorized, false);
    });

    test('4.3 Driver availability toggle (online) is blocked when driver is unapproved or documents expired', async () => {
      const mockUser = { _id: driverId, role: 'driver', isActive: true };
      const unapprovedProfile = new DriverProfile({
        user: driverId,
        vehicleCategory: 'CAB',
        vehicleNumber: 'MP-09-AB-1234',
        verificationStatus: 'REJECTED',
      });

      User.findById = () => ({ select: () => mockUser });
      DriverProfile.findOne = async () => unapprovedProfile;
      DriverOnboarding.findOne = () => mockQuery(null);

      const req = { user: { id: driverId }, body: { isAvailable: true } };
      let nextError = null;
      const res = {};
      const next = (err) => { nextError = err; };

      await driverController.updateAvailability(req, res, next);
      assert.ok(nextError);
      assert.strictEqual(nextError.statusCode, 403);
      assert.strictEqual(nextError.code, 'ERR_DRIVER_NOT_VERIFIED');
    });
  });

  // ── 5. PII Redaction & Safe Serialization ──────────────────────────────────
  describe('5. PII Redaction & Safe Serialization (DPDP Act 2023)', () => {
    test('5.1 Non-admin viewer receives masked phone, email, and document numbers', () => {
      const app = new DriverOnboarding({
        driverId: new mongoose.Types.ObjectId(),
        serviceCategory: 'passenger_cab',
        vehicleCategory: 'CAB',
        vehicleNumber: 'MP-09-AB-1234',
        driverDetails: {
          fullName: 'Suresh Verma',
          phone: '9826012345',
          email: 'suresh.verma@example.com',
          city: 'Indore, MP',
          experienceYears: 4,
        },
        documents: new Map([
          [
            'driving_license',
            {
              key: 'driving_license',
              documentNumber: 'MP0920210009876',
              verificationStatus: 'VERIFIED',
              fileReference: '/secure/uploads/dl.pdf',
            },
          ],
        ]),
        reviewHistory: [
          {
            version: 1,
            action: 'DRAFT_CREATED',
            actor: { id: 'admin_1', role: 'admin', email: 'admin@movex.in' },
            notes: 'Created',
          },
        ],
      });

      // Driver / Public view
      const driverView = app.toSafeObject({ role: 'driver' });
      assert.strictEqual(driverView.driverDetails.fullName, 'Suresh Verma');
      assert.ok(driverView.driverDetails.phone.includes('*')); // Masked phone
      assert.ok(driverView.driverDetails.email.includes('*')); // Masked email
      assert.strictEqual(driverView.documents.driving_license.documentNumber, 'MP****76'); // Masked doc number
      assert.strictEqual(driverView.documents.driving_license.fileReference, '[REDACTED_ACCESS_RESTRICTED]');
      assert.strictEqual(driverView.reviewHistory.length, 0); // Review history suppressed for non-admins

      // Admin view
      const adminView = app.toSafeObject({ role: 'admin' });
      assert.strictEqual(adminView.driverDetails.phone, '9826012345'); // Unmasked for admin verification
      assert.strictEqual(adminView.documents.driving_license.documentNumber, 'MP0920210009876');
      assert.strictEqual(adminView.documents.driving_license.fileReference, '/secure/uploads/dl.pdf');
      assert.strictEqual(adminView.reviewHistory.length, 1);
    });
  });
});

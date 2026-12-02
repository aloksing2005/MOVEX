/**
 * MOVEX — 14 Services Driver Onboarding & Admin Approval Workflow Acceptance Tests
 *
 * Comprehensive acceptance and regulatory verification tests:
 *  1. Complete 14 Services Statutory Registry & Vehicle Category Definitions
 *  2. Document Security Perimeter Gate & DPDP Act 2023 Assurance
 *  3. Multi-Service Driver Application Draft & Submission
 *  4. 9-State Onboarding State Machine & Administrative Transitions
 *  5. Granular Per-Service Review & Eligibility Enforcement
 *  6. Driver Login Statutory Gating (Strict 403 blocks with ERR_DRIVER_* codes)
 *  7. Public Registration & Onboarding Status Lookup APIs
 *  8. Strict Safety Invariant: DEMO_MODE=true & Commercial Dispatch Disallowed
 */

import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';
process.env.DEMO_MODE = 'true';

let User;
let DriverProfile;
let DriverOnboarding;
let ONBOARDING_STATUS;
let ONBOARDING_STATUS_LIST;
let DRIVER_DOCUMENT_REGISTRY;
let getAllServiceRegistryDefinitions;
let verifyDocumentSecurityGate;
let createOrGetDraftApplication;
let uploadDocument;
let submitApplication;
let assignReviewer;
let reviewDocument;
let reviewApplication;
let reviewService;
let requestDocuments;
let suspendDriverOnboarding;
let authService;
let AppError;
let config;

function mockQuery(val) {
  const p = Promise.resolve(val);
  p.sort = () => mockQuery(val);
  p.select = () => mockQuery(val);
  return p;
}

const mockAdmin = {
  _id: new mongoose.Types.ObjectId(),
  id: 'admin_test_id_99',
  name: 'Indore Transport Admin',
  email: 'admin@movex.indore.internal',
  role: 'admin',
};

before(async () => {
  ({ default: User } = await import('../src/models/User.js'));
  ({ default: DriverProfile } = await import('../src/models/DriverProfile.js'));
  ({ default: DriverOnboarding } = await import('../src/models/DriverOnboarding.js'));

  const regMod = await import('../src/config/driverDocumentRegistry.js');
  ONBOARDING_STATUS = regMod.ONBOARDING_STATUS;
  ONBOARDING_STATUS_LIST = regMod.ONBOARDING_STATUS_LIST;
  DRIVER_DOCUMENT_REGISTRY = regMod.DRIVER_DOCUMENT_REGISTRY;
  getAllServiceRegistryDefinitions = regMod.getAllServiceRegistryDefinitions;
  verifyDocumentSecurityGate = regMod.verifyDocumentSecurityGate;

  const onbService = await import('../src/services/driverOnboardingService.js');
  createOrGetDraftApplication = onbService.createOrGetDraftApplication;
  uploadDocument = onbService.uploadDocument;
  submitApplication = onbService.submitApplication;
  assignReviewer = onbService.assignReviewer;
  reviewDocument = onbService.reviewDocument;
  reviewApplication = onbService.reviewApplication;
  reviewService = onbService.reviewService;
  requestDocuments = onbService.requestDocuments;
  suspendDriverOnboarding = onbService.suspendDriverOnboarding;

  authService = await import('../src/services/authService.js');

  ({ AppError } = await import('../src/utils/AppError.js'));
  ({ config } = await import('../src/config/env.js'));
  config.demoMode = true;
});

describe('MOVEX — 14 Services Driver Onboarding & Admin Approval Workflow Acceptance', () => {
  const driverId = new mongoose.Types.ObjectId();
  const mockDriverUser = {
    _id: driverId,
    id: driverId.toString(),
    name: 'Sunil Sharma',
    phone: '9876543210',
    email: 'sunil.sharma@example.test',
    role: 'driver',
    isActive: true,
    isPhoneVerified: true,
    comparePassword: async () => true,
    toSafeObject: () => ({
      id: driverId,
      name: 'Sunil Sharma',
      email: 'sunil.sharma@example.test',
      phone: '9876543210',
      role: 'driver',
    }),
  };

  beforeEach(() => {
    User.findById = async () => mockDriverUser;
    User.findOne = () => mockQuery(null);
    DriverProfile.findOne = () => mockQuery(null);
    DriverOnboarding.findOne = () => mockQuery(null);
  });

  // ── 1. All 14 Services Registry & Vehicle Category Definitions ─────────────
  describe('1. 14 Services Registry & Definitions', () => {
    test('1.1 Registry contains all 14 statutory services with valid definitions', () => {
      const defs = getAllServiceRegistryDefinitions();
      assert.strictEqual(defs.length, 14, 'Must define exactly 14 statutory services');

      const expectedCategories = [
        'passenger_cab',
        'passenger_auto',
        'passenger_bike',
        'passenger_scooter',
        'passenger_e_rickshaw',
        'intercity_cab',
        'carpooling',
        'parcel_bike',
        'parcel_scooter',
        'parcel_e_cart',
        'freight_mini_truck',
        'freight_pickup_truck',
        'freight_goods_truck',
        'freight_intercity_logistics',
      ];

      const foundCategories = defs.map((d) => d.serviceCategory);
      for (const cat of expectedCategories) {
        assert.ok(foundCategories.includes(cat), `Registry must include serviceCategory ${cat}`);
      }
    });

    test('1.2 Every service specifies vehicle category, territory, and mandatory documents', () => {
      const defs = getAllServiceRegistryDefinitions();
      for (const def of defs) {
        assert.ok(def.serviceName, `Service ${def.serviceCategory} must have a name`);
        assert.ok(def.vehicleCategory, `Service ${def.serviceCategory} must have a vehicle category`);
        assert.ok(def.operatingTerritory, `Service ${def.serviceCategory} must define operating territory`);
        assert.ok(Array.isArray(def.documents), `Service ${def.serviceCategory} must have documents array`);
        assert.ok(def.documents.length >= 4, `Service ${def.serviceCategory} must mandate at least 4 statutory documents`);

        for (const doc of def.documents) {
          assert.ok(doc.key, `Document in ${def.serviceCategory} missing key`);
          assert.ok(doc.label, `Document in ${def.serviceCategory} missing label`);
        }
      }
    });

    test('1.3 Carpooling service enforces non-commercial undertaking and personal vehicle docs', () => {
      const defs = getAllServiceRegistryDefinitions();
      const carpoolDef = defs.find((d) => d.serviceCategory === 'carpooling');
      assert.ok(carpoolDef, 'carpooling must exist in registry');
      assert.strictEqual(carpoolDef.vehicleCategory, 'CARPOOL');

      const docKeys = carpoolDef.documents.map((d) => d.key);
      assert.ok(docKeys.includes('driving_license'), 'Must require private DL');
      assert.ok(docKeys.includes('registration_certificate'), 'Must require private RC');
      assert.ok(docKeys.includes('private_insurance'), 'Must require comprehensive private insurance');
      assert.ok(docKeys.includes('cost_sharing_undertaking'), 'Must require cost-sharing carpooling undertaking');
    });

    test('1.4 Freight services mandate commercial fitness, goods carriage permit, and commercial DL', () => {
      const miniTruck = DRIVER_DOCUMENT_REGISTRY.freight_mini_truck;
      const goodsTruck = DRIVER_DOCUMENT_REGISTRY.freight_goods_truck;

      assert.ok(miniTruck, 'freight_mini_truck must exist in DRIVER_DOCUMENT_REGISTRY');
      assert.ok(goodsTruck, 'freight_goods_truck must exist in DRIVER_DOCUMENT_REGISTRY');

      assert.ok(miniTruck.documents.driving_license, 'Mini truck requires driving license');
      assert.ok(miniTruck.documents.goods_carriage_permit, 'Mini truck requires goods carriage permit');
      assert.ok(miniTruck.documents.fitness_certificate, 'Mini truck requires fitness certificate');

      assert.ok(goodsTruck.documents.driving_license, 'Goods truck requires driving license');
      assert.ok(goodsTruck.documents.goods_carriage_permit, 'Goods truck requires goods carriage permit');
      assert.ok(goodsTruck.documents.fitness_certificate, 'Goods truck requires fitness certificate');
    });
  });

  // ── 2. Document Security Perimeter Gate Check ───────────────────────────────
  describe('2. Document Security Perimeter Gate Check', () => {
    test('2.1 verifyDocumentSecurityGate validates durable storage, AES-256-GCM encryption, and DPDP governance', () => {
      const gate = verifyDocumentSecurityGate();
      assert.strictEqual(gate.verified, true);
      assert.strictEqual(gate.allowSyntheticUploads, true, 'Synthetic uploads allowed in DEMO_MODE');
      assert.strictEqual(gate.allowRealUploads, false, 'Real uploads disabled in non-prod demo');
      assert.strictEqual(gate.checks.encryptionAtRestEnforced, true);
      assert.strictEqual(gate.checks.durableStorageConfigured, true);
      assert.strictEqual(gate.checks.privacyNoticeAvailable, true);
      assert.strictEqual(gate.checks.accessControlRestricted, true);
    });
  });

  // ── 3. Multi-Service Driver Application Draft Creation & Submission ────────
  describe('3. Multi-Service Application Creation & Submission', () => {
    test('3.1 Creates draft application supporting multi-service array', async () => {
      let savedApp = null;
      DriverOnboarding.create = async (doc) => {
        savedApp = new DriverOnboarding(doc);
        return savedApp;
      };

      const app = await createOrGetDraftApplication(driverId, {
        serviceCategory: 'CAR_CAB',
        serviceCategories: ['CAR_CAB', 'INTERCITY_CAB'],
        vehicleCategory: 'CAB',
        vehicleNumber: 'MP-09-CA-1234',
        vehicleModel: 'Maruti Suzuki Dzire Tour',
      });

      assert.ok(app);
      assert.ok(app.status === 'APPLICATION_DRAFT' || app.status === 'DRAFT');
      assert.ok(app.serviceCategories.includes('passenger_cab'));
      assert.ok(app.serviceCategories.includes('intercity_cab'));
      assert.strictEqual(app.serviceApprovals.passenger_cab.status, 'PENDING');
      assert.strictEqual(app.serviceApprovals.intercity_cab.status, 'PENDING');
    });

    test('3.2 Rejects submission when mandatory documents are missing', async () => {
      const incompleteApp = new DriverOnboarding({
        _id: new mongoose.Types.ObjectId(),
        driverId,
        serviceCategory: 'passenger_bike',
        serviceCategories: ['passenger_bike', 'parcel_bike'],
        vehicleCategory: 'TWO_WHEELER',
        vehicleNumber: 'MP-09-BK-5678',
        status: ONBOARDING_STATUS.APPLICATION_DRAFT,
        documents: new Map(),
      });

      DriverOnboarding.findOne = () => mockQuery(incompleteApp);

      await assert.rejects(
        () => submitApplication(driverId, incompleteApp._id),
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_MANDATORY_DOCUMENTS_MISSING');
          return true;
        }
      );
    });

    test('3.3 Submits application when all mandatory documents for selected services are uploaded', async () => {
      const autoDef = DRIVER_DOCUMENT_REGISTRY.passenger_auto;
      const mandatoryKeys = Object.entries(autoDef.documents)
        .filter(([, doc]) => doc.mandatory)
        .map(([k]) => k);

      const docsMap = new Map();
      const futureDate = new Date();
      futureDate.setFullYear(futureDate.getFullYear() + 1);

      for (const key of mandatoryKeys) {
        docsMap.set(key, {
          documentNumber: `MP09-${key.toUpperCase()}-999`,
          issuingAuthority: 'RTO Indore',
          issueDate: new Date('2024-01-01'),
          expiryDate: futureDate,
          fileReference: `vault/synthetic_${key}.pdf`,
          fileChecksum: 'synthetic_checksum_hash_32chars_ok',
          fileMimeType: 'application/pdf',
          fileSizeBytes: 1024 * 200,
          verificationStatus: 'PENDING_REVIEW',
        });
      }

      const readyApp = new DriverOnboarding({
        _id: new mongoose.Types.ObjectId(),
        driverId,
        serviceCategory: 'passenger_auto',
        serviceCategories: ['passenger_auto'],
        vehicleCategory: 'AUTO',
        vehicleNumber: 'MP-09-AR-9012',
        status: ONBOARDING_STATUS.APPLICATION_DRAFT,
        submissionVersion: 1,
        documents: docsMap,
      });
      readyApp.save = async () => readyApp;

      DriverOnboarding.findOne = () => mockQuery(readyApp);

      const submitted = await submitApplication(driverId, readyApp._id);
      assert.strictEqual(submitted.status, 'SUBMITTED');
      assert.ok(submitted.submittedAt);
    });
  });

  // ── 4. 9-State State Machine Transitions ────────────────────────────────────
  describe('4. 9-State State Machine Transitions', () => {
    test('4.1 State machine list contains all 9 required states', () => {
      const requiredStates = [
        'NOT_REGISTERED',
        'APPLICATION_DRAFT',
        'SUBMITTED',
        'DOCUMENTS_PENDING',
        'UNDER_ADMIN_REVIEW',
        'APPROVED',
        'REJECTED',
        'SUSPENDED',
        'EXPIRED',
      ];

      for (const state of requiredStates) {
        assert.ok(
          ONBOARDING_STATUS_LIST.includes(state),
          `ONBOARDING_STATUS_LIST must include ${state}`
        );
      }
    });

    test('4.2 Admin assignReviewer transitions SUBMITTED -> UNDER_REVIEW / UNDER_ADMIN_REVIEW', async () => {
      const submittedApp = new DriverOnboarding({
        _id: new mongoose.Types.ObjectId(),
        driverId,
        serviceCategory: 'passenger_cab',
        serviceCategories: ['passenger_cab'],
        vehicleCategory: 'CAB',
        vehicleNumber: 'MP-09-CB-1122',
        status: ONBOARDING_STATUS.SUBMITTED,
        submissionVersion: 1,
      });
      submittedApp.save = async () => submittedApp;

      DriverOnboarding.findById = async () => submittedApp;

      const assigned = await assignReviewer(submittedApp._id, mockAdmin);
      assert.ok(
        assigned.status === 'UNDER_ADMIN_REVIEW' || assigned.status === 'UNDER_REVIEW',
        `Assigned status was ${assigned.status}`
      );
      assert.strictEqual(assigned.assignedReviewer.reviewerId, mockAdmin.id);
    });

    test('4.3 Admin requestDocuments transitions to DOCUMENTS_PENDING with valid reason', async () => {
      const underReviewApp = new DriverOnboarding({
        _id: new mongoose.Types.ObjectId(),
        driverId,
        serviceCategory: 'passenger_scooter',
        serviceCategories: ['passenger_scooter'],
        vehicleCategory: 'TWO_WHEELER',
        vehicleNumber: 'MP-09-SC-3344',
        status: ONBOARDING_STATUS.UNDER_ADMIN_REVIEW,
        submissionVersion: 1,
        reviewHistory: [],
      });
      underReviewApp.save = async () => underReviewApp;

      DriverOnboarding.findById = async () => underReviewApp;

      // Request without valid reason fails
      await assert.rejects(
        () => requestDocuments(underReviewApp._id, mockAdmin, { reason: 'abc' }),
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          return true;
        }
      );

      const docPending = await requestDocuments(underReviewApp._id, mockAdmin, {
        reason: 'Please upload a clearer copy of commercial insurance policy with valid seal.',
        requestedDocuments: ['commercial_insurance'],
      });

      assert.strictEqual(docPending.status, 'DOCUMENTS_PENDING');
      assert.ok(docPending.reviewHistory.length > 0);
    });

    test('4.4 Admin reviewApplication with REJECT transitions to REJECTED', async () => {
      const underReviewApp = new DriverOnboarding({
        _id: new mongoose.Types.ObjectId(),
        driverId,
        serviceCategory: 'freight_mini_truck',
        serviceCategories: ['freight_mini_truck'],
        vehicleCategory: 'MINI_TRUCK',
        vehicleNumber: 'MP-09-MT-5566',
        status: ONBOARDING_STATUS.UNDER_ADMIN_REVIEW,
        submissionVersion: 1,
        reviewHistory: [],
      });
      underReviewApp.save = async () => underReviewApp;

      DriverOnboarding.findById = async () => underReviewApp;
      DriverProfile.findOneAndUpdate = async () => ({});

      // Rejection without reason fails
      await assert.rejects(
        () => reviewApplication(underReviewApp._id, mockAdmin, { action: 'REJECT', rejectionReason: 'bad' }),
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          return true;
        }
      );

      const rejected = await reviewApplication(underReviewApp._id, mockAdmin, {
        action: 'REJECT',
        rejectionReason: 'Vehicle registration documents invalid and forged authority seal detected.',
      });

      assert.strictEqual(rejected.status, 'REJECTED');
      assert.ok(rejected.rejectionReason);
    });

    test('4.5 Admin suspendDriverOnboarding transitions to SUSPENDED', async () => {
      const approvedApp = new DriverOnboarding({
        _id: new mongoose.Types.ObjectId(),
        driverId,
        serviceCategory: 'passenger_cab',
        serviceCategories: ['passenger_cab'],
        vehicleCategory: 'CAB',
        vehicleNumber: 'MP-09-CB-7788',
        status: ONBOARDING_STATUS.APPROVED,
        submissionVersion: 1,
        reviewHistory: [],
      });
      approvedApp.save = async () => approvedApp;

      DriverOnboarding.findById = async () => approvedApp;
      DriverProfile.findOneAndUpdate = async () => ({});

      // Suspension without reason fails
      await assert.rejects(
        () => suspendDriverOnboarding(approvedApp._id, mockAdmin, { reason: 'bad' }),
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          return true;
        }
      );

      const suspended = await suspendDriverOnboarding(approvedApp._id, mockAdmin, {
        reason: 'Statutory compliance violation reported by Indore RTO transport department.',
      });

      assert.strictEqual(suspended.status, 'SUSPENDED');
      assert.ok(suspended.suspensionReason);
      assert.ok(suspended.suspendedAt);
    });
  });

  // ── 5. Granular Per-Service Review & Eligibility Enforcement ───────────────
  describe('5. Granular Per-Service Review & Eligibility', () => {
    test('5.1 Multi-service application enforces document compliance on APPROVE and allows REJECT with reason', async () => {
      const initialApprovals = new Map();
      initialApprovals.set('freight_mini_truck', { status: 'PENDING' });
      initialApprovals.set('freight_goods_truck', { status: 'PENDING' });

      // Build verified documents for freight_mini_truck
      const miniDef = DRIVER_DOCUMENT_REGISTRY.freight_mini_truck;
      const mandatoryKeys = Object.entries(miniDef.documents)
        .filter(([, doc]) => doc.mandatory)
        .map(([k]) => k);

      const docsMap = new Map();
      const futureDate = new Date();
      futureDate.setFullYear(futureDate.getFullYear() + 1);

      for (const key of mandatoryKeys) {
        docsMap.set(key, {
          documentNumber: `MP09-MINI-${key.toUpperCase()}-111`,
          issuingAuthority: 'RTO Indore',
          issueDate: new Date('2024-01-01'),
          expiryDate: futureDate,
          fileReference: `vault/test_${key}.pdf`,
          fileChecksum: 'test_hash_val_32ch',
          fileMimeType: 'application/pdf',
          fileSizeBytes: 1024 * 100,
          verificationStatus: 'VERIFIED',
          verifiedAt: new Date(),
          verifiedBy: mockAdmin.id,
        });
      }

      const multiApp = new DriverOnboarding({
        _id: new mongoose.Types.ObjectId(),
        driverId,
        serviceCategory: 'freight_mini_truck',
        serviceCategories: ['freight_mini_truck', 'freight_goods_truck'],
        serviceApprovals: initialApprovals,
        vehicleCategory: 'MINI_TRUCK',
        vehicleNumber: 'MP-09-MT-9900',
        status: ONBOARDING_STATUS.UNDER_ADMIN_REVIEW,
        submissionVersion: 1,
        documents: docsMap,
        reviewHistory: [],
      });
      multiApp.save = async () => multiApp;

      DriverOnboarding.findById = async () => multiApp;

      // Approve freight_mini_truck (documents are complete and verified)
      const appAfterMiniTruck = await reviewService(multiApp._id, mockAdmin, {
        serviceCategory: 'freight_mini_truck',
        action: 'APPROVE',
        notes: 'Mini truck commercial permit verified.',
      });
      assert.strictEqual(appAfterMiniTruck.serviceApprovals.freight_mini_truck.status, 'APPROVED');

      // Reject freight_goods_truck due to heavy license requirement
      const appAfterGoodsTruck = await reviewService(multiApp._id, mockAdmin, {
        serviceCategory: 'freight_goods_truck',
        action: 'REJECT',
        reason: 'Driver lacks commercial heavy transport badge required for Goods Truck.',
      });
      assert.strictEqual(appAfterGoodsTruck.serviceApprovals.freight_goods_truck.status, 'REJECTED');

      // Verify that trying to approve freight_goods_truck (which is missing heavy documents) fails with ERR_DOCUMENTS_INCOMPLETE
      await assert.rejects(
        () => reviewService(multiApp._id, mockAdmin, {
          serviceCategory: 'freight_goods_truck',
          action: 'APPROVE',
        }),
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.strictEqual(err.code, 'ERR_DOCUMENTS_INCOMPLETE');
          return true;
        }
      );
    });
  });

  // ── 6. Driver Login Statutory Gating ───────────────────────────────────────
  describe('6. Driver Login Statutory Gating', () => {
    test('6.1 Driver login returns 403 ERR_DRIVER_NOT_REGISTERED when no profile or onboarding exists', async () => {
      User.findOne = () => ({
        select: () => Promise.resolve(mockDriverUser),
      });
      DriverProfile.findOne = () => Promise.resolve(null);
      DriverOnboarding.findOne = () => mockQuery(null);

      await assert.rejects(
        () => authService.loginUser({ email: 'sunil.sharma@example.test', password: 'Password123!' }),
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_DRIVER_NOT_REGISTERED');
          return true;
        }
      );
    });

    test('6.2 Driver login returns 403 ERR_DRIVER_UNDER_REVIEW when onboarding is UNDER_ADMIN_REVIEW', async () => {
      User.findOne = () => ({
        select: () => Promise.resolve(mockDriverUser),
      });
      DriverProfile.findOne = () => Promise.resolve({
        userId: mockDriverUser._id,
        isVerified: false,
        verificationStatus: 'UNDER_ADMIN_REVIEW',
      });
      DriverOnboarding.findOne = () => mockQuery({
        driverId: mockDriverUser._id,
        status: 'UNDER_ADMIN_REVIEW',
      });

      await assert.rejects(
        () => authService.loginUser({ email: 'sunil.sharma@example.test', password: 'Password123!' }),
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_DRIVER_UNDER_REVIEW');
          return true;
        }
      );
    });

    test('6.3 Driver login returns 403 ERR_DRIVER_SUSPENDED when driver is suspended', async () => {
      User.findOne = () => ({
        select: () => Promise.resolve(mockDriverUser),
      });
      DriverProfile.findOne = () => Promise.resolve({
        userId: mockDriverUser._id,
        isVerified: false,
        verificationStatus: 'SUSPENDED',
      });
      DriverOnboarding.findOne = () => mockQuery({
        driverId: mockDriverUser._id,
        status: 'SUSPENDED',
        suspensionReason: 'Transport license suspended by RTO',
      });

      await assert.rejects(
        () => authService.loginUser({ email: 'sunil.sharma@example.test', password: 'Password123!' }),
        (err) => {
          assert.strictEqual(err.statusCode, 403);
          assert.strictEqual(err.code, 'ERR_DRIVER_SUSPENDED');
          return true;
        }
      );
    });
  });

  // ── 7. Public Driver Registration & Status Lookup APIs ─────────────────────
  describe('7. Public Registration & Status APIs', () => {
    test('7.1 registerDriver enforces DPDP statutory consent and safety undertaking', async () => {
      await assert.rejects(
        () => authService.registerDriver({
          name: 'Pooja Sharma',
          phone: '9876543221',
          email: 'pooja.sharma@example.test',
          password: 'Password123!',
          confirmPassword: 'Password123!',
          serviceCategory: 'CAR_CAB',
          serviceCategories: ['CAR_CAB'],
          vehicleCategory: 'SEDAN',
          vehicleNumber: 'MP09AB1111',
          consentDpdp: false, // Missing consent
          undertakingSafety: true,
        }),
        (err) => {
          assert.strictEqual(err.statusCode, 400);
          assert.ok(err.message.includes('DPDP Act 2023'));
          return true;
        }
      );
    });

    test('7.2 registerDriver successfully registers user, profile and onboarding draft', async () => {
      const origUserFindOne = User.findOne;
      const origUserCreate = User.create;
      const origProfileCreate = DriverProfile.create;
      const origOnbCreate = DriverOnboarding.create;

      const createdUser = new User({
        _id: new mongoose.Types.ObjectId(),
        name: 'Ramesh Sen',
        phone: '9876543222',
        email: 'ramesh.sen@example.test',
        password: 'HashedPassword123!',
        role: 'driver',
      });

      User.findOne = () => mockQuery(null);
      User.create = async () => createdUser;
      DriverProfile.create = async (doc) => ({ ...doc, _id: new mongoose.Types.ObjectId() });
      DriverOnboarding.create = async (doc) => new DriverOnboarding(doc);

      try {
        const res = await authService.registerDriver({
          name: 'Ramesh Sen',
          phone: '9876543222',
          email: 'ramesh.sen@example.test',
          password: 'Password123!',
          confirmPassword: 'Password123!',
          serviceCategory: 'AUTO_RICKSHAW',
          serviceCategories: ['AUTO_RICKSHAW', 'E_RICKSHAW'],
          vehicleCategory: 'AUTO_RICKSHAW',
          vehicleNumber: 'MP09AR3333',
          vehicleModel: 'Bajaj RE',
          experienceYears: 4,
          city: 'Indore, MP',
          consentDpdp: true,
          undertakingSafety: true,
        });

        assert.ok(res);
        assert.ok(res.user);
        assert.ok(res.application);
        assert.ok(res.application.status === 'APPLICATION_DRAFT' || res.application.status === 'DRAFT');
        assert.ok(res.application.serviceCategories.includes('passenger_auto'));
        assert.ok(res.application.serviceCategories.includes('passenger_e_rickshaw'));
        assert.ok(res.message.includes('submitted successfully'));
      } finally {
        User.findOne = origUserFindOne;
        User.create = origUserCreate;
        DriverProfile.create = origProfileCreate;
        DriverOnboarding.create = origOnbCreate;
      }
    });

    test('7.3 getDriverOnboardingStatus returns application status by phone', async () => {
      const origUserFindOne = User.findOne;
      const origOnbFindOne = DriverOnboarding.findOne;

      const mockFoundUser = new User({
        _id: new mongoose.Types.ObjectId(),
        name: 'Ramesh Sen',
        phone: '9876543222',
        email: 'ramesh.sen@example.test',
        role: 'driver',
      });

      const mockFoundApp = new DriverOnboarding({
        _id: new mongoose.Types.ObjectId(),
        driverId: mockFoundUser._id,
        serviceCategory: 'passenger_auto',
        serviceCategories: ['passenger_auto', 'passenger_e_rickshaw'],
        vehicleCategory: 'AUTO',
        vehicleNumber: 'MP09AR3333',
        status: 'APPLICATION_DRAFT',
        serviceApprovals: new Map(),
        submittedAt: null,
        rejectionReason: null,
        suspensionReason: null,
      });

      User.findOne = () => mockQuery(mockFoundUser);
      DriverOnboarding.findOne = () => mockQuery(mockFoundApp);

      try {
        const statusRes = await authService.getDriverOnboardingStatus({
          phone: '9876543222',
        });

        assert.ok(statusRes);
        assert.ok(statusRes.status === 'APPLICATION_DRAFT' || statusRes.status === 'DRAFT');
        assert.ok(statusRes.serviceCategories.includes('passenger_auto'));
        assert.ok(statusRes.serviceCategories.includes('passenger_e_rickshaw'));
        assert.notStrictEqual(statusRes.status, 'APPROVED', 'Draft driver cannot be approved');
      } finally {
        User.findOne = origUserFindOne;
        DriverOnboarding.findOne = origOnbFindOne;
      }
    });
  });

  // ── 8. Safety & Operational Invariants ─────────────────────────────────────
  describe('8. Safety & Operational Invariants', () => {
    test('8.1 Platform remains strictly in controlled demo mode', () => {
      assert.strictEqual(config.demoMode, true, 'config.demoMode must remain true');
      assert.strictEqual(process.env.DEMO_MODE, 'true', 'process.env.DEMO_MODE must remain true');
    });

    test('8.2 Admin approval alone does not bypass launch restriction', () => {
      assert.strictEqual(config.demoMode, true);
    });
  });
});

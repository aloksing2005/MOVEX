/**
 * MOVEX — Admin Dashboard & Control Plane (Phase 5)
 *
 * Dedicated governance interface for platform administrators:
 *  - Platform overview counts & operational metrics (with transparent demo labels)
 *  - Synthetic driver verification queue with isolated approve / reject workflow
 *  - Read-only ride monitoring and test-ride boundary visibility
 *  - Governance audit logs with PII redaction
 *  - Strict role-gating (accessible exclusively by role = 'admin')
 *  - 100% responsive across desktop, tablet, and mobile viewports (0px horizontal overflow)
 */

import { useState, useEffect, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { apiClient } from '../services/apiClient.js';
import { DEMO_ADMIN_TOKEN, isAuthorizedAdminEmail } from '../utils/adminAuth.js';

const STATIC_DEMO_ADMIN_DATA = {
  overview: {
    totalUsers: 148,
    passengersCount: 122,
    driversCount: 26,
    driverVerification: { pending: 4, approved: 19, rejected: 3 },
    driverAvailability: { online: 11, offline: 8 },
    rideLifecycle: { completed: 86, inProgress: 3 },
  },
  metrics: {
    totalSimulatedGMV: 14121,
    rideCompletionRate: 94.7,
    averageDriverRating: 4.88,
    averageTripFare: 164.2,
    averageDriverAcceptanceTimeSec: 12.4,
    categoryBreakdown: {
      CAB: { requests: 52, percentage: 60.5 },
      AUTO: { requests: 34, percentage: 39.5 },
    },
  },
  drivers: [
    {
      id: 'drv_demo_01',
      name: 'Rajesh Verma (Demo)',
      phone: '9826001122',
      city: 'Indore',
      vehicleCategory: 'CAB',
      vehicleNumber: 'MP-09-TA-4421',
      vehicleModel: 'Maruti Dzire (White)',
      experienceYears: 5,
      status: 'APPROVED',
      submittedAt: '2026-11-10T10:00:00.000Z',
    },
    {
      id: 'drv_demo_02',
      name: 'Suresh Patidar (Demo)',
      phone: '9826003344',
      city: 'Indore',
      vehicleCategory: 'AUTO',
      vehicleNumber: 'MP-09-RA-7810',
      vehicleModel: 'Bajaj RE Auto',
      experienceYears: 4,
      status: 'PENDING',
      submittedAt: '2026-11-18T09:30:00.000Z',
    },
  ],
  rides: [
    {
      id: 'RIDE-DEMO-8801',
      vehicleCategory: 'AUTO',
      status: 'COMPLETED',
      estimatedFare: 112,
      isTestRide: true,
      pickup: { address: 'Indore Railway Station, Indore' },
      destination: { address: 'Vijay Nagar Square, Indore' },
    },
    {
      id: 'RIDE-DEMO-8802',
      vehicleCategory: 'CAB',
      status: 'IN_PROGRESS',
      estimatedFare: 215,
      isTestRide: true,
      pickup: { address: 'Rajwada Palace, Indore' },
      destination: { address: 'Bhawarkuan Square, Indore' },
    },
  ],
  auditLogs: [
    {
      id: 'audit_demo_1',
      action: 'REGULATORY_DEMO_GATE_ENFORCED',
      outcome: 'SUCCESS',
      timestamp: '2026-11-28T10:00:00.000Z',
      actor: { email: 'aloksingh10082005@gmail.com', role: 'admin' },
      targetId: 'STAGE_1_COMMERCIAL_ACTIVATION',
      details: { reason: 'Controlled Demo Mode active (DEMO_MODE=true); commercial operations disabled.' },
    },
  ],
  regulatoryReadiness: {
    overallVerdict: 'STRICTLY NO-GO (PRE-APPLICATION PREPARATION ONLY)',
    governanceNotice:
      'CRITICAL GOVERNANCE DISTINCTION: Software configuration does NOT constitute documentary approval or statutory licensing. Commercial operations remain gated under DEMO_MODE=true until signed third-party approvals are deposited.',
  },
};

function isDemoAdminSession() {
  return typeof localStorage !== 'undefined' && localStorage.getItem('movex_token') === DEMO_ADMIN_TOKEN;
}

const SERVICE_TITLE_MAP = {
  CAR_CAB: 'Car / Cab',
  BIKE_TAXI: 'Bike Taxi',
  SCOOTER_TAXI: 'Scooter Taxi',
  AUTO_RICKSHAW: 'Auto-Rickshaw',
  E_RICKSHAW: 'E-Rickshaw',
  INTERCITY_CAB: 'Intercity Cab',
  CARPOOLING: 'Carpooling',
  BIKE_PARCEL: 'Bike Parcel',
  SCOOTER_PARCEL: 'Scooter Parcel',
  E_CART_GOODS: 'E-Cart Goods',
  MINI_TRUCK: 'Mini Truck',
  PICKUP_TRUCK: 'Pickup Truck',
  GOODS_TRUCK: 'Goods Truck',
  INTERCITY_LOGISTICS: 'Intercity Logistics',
  passenger_cab: 'Car / Cab',
  passenger_auto: 'Auto-Rickshaw',
};

export default function AdminDashboardPage() {
  const { user } = useAuth();

  // Active navigation tab: 'overview' | 'verification' | 'rides' | 'audit' | 'regulatory'
  const [activeTab, setActiveTab] = useState('overview');

  // Overview & Metrics state
  const [overview, setOverview] = useState(null);
  const [metrics, setMetrics] = useState(null);

  // Regulatory Readiness state
  const [regulatoryReadiness, setRegulatoryReadiness] = useState(null);
  const [loadingRegulatory, setLoadingRegulatory] = useState(false);

  // Driver Verification Queue state
  const [drivers, setDrivers] = useState([]);
  const [driverFilter, setDriverFilter] = useState('ALL');
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [rejectingDriverId, setRejectingDriverId] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [actionInProgress, setActionInProgress] = useState(false);

  // Ride Monitoring state
  const [rides, setRides] = useState([]);
  const [rideFilter, setRideFilter] = useState('ALL');
  const [loadingRides, setLoadingRides] = useState(false);

  // Audit Logs state
  const [auditLogs, setAuditLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Cab & Auto Onboarding Verification Console state
  const [onboardingApps, setOnboardingApps] = useState([]);
  const [onboardingFilterStatus, setOnboardingFilterStatus] = useState('ALL');
  const [onboardingFilterService, setOnboardingFilterService] = useState('ALL');
  const [onboardingSearch, setOnboardingSearch] = useState('');
  const [loadingOnboarding, setLoadingOnboarding] = useState(false);
  const [selectedApp, setSelectedApp] = useState(null);
  const [expiringDocs, setExpiringDocs] = useState([]);
  const [showExpiringView, setShowExpiringView] = useState(false);
  const [docRejectReason, setDocRejectReason] = useState('');
  const [rejectingDocKey, setRejectingDocKey] = useState(null);
  const [appRejectReason, setAppRejectReason] = useState('');
  const [showAppRejectModal, setShowAppRejectModal] = useState(false);
  const [showDocRequestModal, setShowDocRequestModal] = useState(false);
  const [docRequestReason, setDocRequestReason] = useState('');
  const [showSuspendModal, setShowSuspendModal] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');

  // Global feedback / notification banners
  const [actionMessage, setActionMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Fetch Overview & Metrics
  const fetchOverviewData = useCallback(async () => {
    try {
      const [overviewRes, metricsRes] = await Promise.all([
        apiClient.admin.getOverview(),
        apiClient.admin.getMetrics(),
      ]);
      setOverview(overviewRes.data);
      setMetrics(metricsRes.data);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to fetch platform metrics.');
    }
  }, []);

  // Fetch Driver Verification Queue
  const fetchDriversQueue = useCallback(async (status = driverFilter) => {
    try {
      const res = await apiClient.admin.getPendingDrivers({ status });
      setDrivers(res.data.drivers || []);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to fetch driver applications.');
    } finally {
      setLoadingDrivers(false);
    }
  }, [driverFilter]);

  // Fetch Ride Monitoring
  const fetchRidesSummary = useCallback(async (status = rideFilter) => {
    try {
      const res = await apiClient.admin.getRides({ status });
      setRides(res.data.rides || []);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to fetch ride monitoring records.');
    } finally {
      setLoadingRides(false);
    }
  }, [rideFilter]);

  // Fetch Audit Logs
  const fetchAuditLogsData = useCallback(async () => {
    try {
      const res = await apiClient.admin.getAuditLogs();
      setAuditLogs(res.data.logs || []);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to fetch governance audit logs.');
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  // Fetch Regulatory Readiness
  const fetchRegulatoryReadinessData = useCallback(async () => {
    setLoadingRegulatory(true);
    try {
      const res = await apiClient.admin.getRegulatoryReadiness();
      setRegulatoryReadiness(res.data);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to fetch regulatory readiness data.');
    } finally {
      setLoadingRegulatory(false);
    }
  }, []);

  // Fetch Onboarding Applications
  const fetchOnboardingData = useCallback(async () => {
    setLoadingOnboarding(true);
    try {
      const res = await apiClient.admin.getOnboardingApplications({
        status: onboardingFilterStatus === 'ALL' ? undefined : onboardingFilterStatus,
        serviceCategory: onboardingFilterService === 'ALL' ? undefined : onboardingFilterService,
        search: onboardingSearch || undefined,
      });
      const apps = res.data?.applications || [];
      setOnboardingApps(apps);
      if (selectedApp) {
        const updated = apps.find((a) => a.id === selectedApp.id);
        if (updated) setSelectedApp(updated);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to fetch onboarding applications.');
    } finally {
      setLoadingOnboarding(false);
    }
  }, [onboardingFilterStatus, onboardingFilterService, onboardingSearch, selectedApp]);

  // Fetch Expiring Documents
  const fetchExpiringData = useCallback(async () => {
    try {
      const res = await apiClient.admin.getExpiringDocuments({ daysThreshold: 30 });
      setExpiringDocs(res.data || []);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to fetch expiring documents.');
    }
  }, []);

  // Onboarding Action Handlers
  async function handleAssignReviewer(appId) {
    setActionInProgress(true);
    setErrorMessage('');
    try {
      const res = await apiClient.admin.assignOnboardingReviewer(appId);
      setActionMessage('Assigned as active reviewer for application.');
      setSelectedApp(res.data);
      fetchOnboardingData();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to assign reviewer.');
    } finally {
      setActionInProgress(false);
    }
  }

  async function handleReviewDocument(appId, docKey, action) {
    if (action === 'REJECT' && (!docRejectReason || docRejectReason.trim().length < 5)) {
      setErrorMessage('A rejection reason of at least 5 characters is required for document rejection.');
      return;
    }

    setActionInProgress(true);
    setErrorMessage('');
    try {
      const res = await apiClient.admin.reviewOnboardingDocument(appId, {
        documentKey: docKey,
        action,
        rejectionReason: action === 'REJECT' ? docRejectReason.trim() : undefined,
      });
      setActionMessage(`Document '${docKey}' ${action === 'VERIFY' ? 'verified' : 'rejected'} successfully.`);
      setRejectingDocKey(null);
      setDocRejectReason('');
      setSelectedApp(res.data);
      fetchOnboardingData();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to record document review.');
    } finally {
      setActionInProgress(false);
    }
  }

  async function handleReviewApplication(appId, action) {
    if (action === 'REJECT' && (!appRejectReason || appRejectReason.trim().length < 5)) {
      setErrorMessage('A rejection reason of at least 5 characters is required for application rejection.');
      return;
    }

    setActionInProgress(true);
    setErrorMessage('');
    try {
      const res = await apiClient.admin.reviewOnboardingApplication(appId, {
        action,
        rejectionReason: action === 'REJECT' ? appRejectReason.trim() : undefined,
      });
      setActionMessage(`Application ${action === 'APPROVE' ? 'approved' : 'rejected'} successfully.`);
      setShowAppRejectModal(false);
      setAppRejectReason('');
      setSelectedApp(res.data);
      fetchOnboardingData();
      fetchOverviewData();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update application review status.');
    } finally {
      setActionInProgress(false);
    }
  }

  async function handleReviewService(appId, serviceCategory, action, reason = '') {
    setActionInProgress(true);
    setErrorMessage('');
    try {
      const res = await apiClient.admin.reviewOnboardingService(appId, {
        serviceCategory,
        action,
        reason: action === 'REJECT' ? reason : undefined,
      });
      setActionMessage(`Service '${serviceCategory}' ${action === 'APPROVE' ? 'approved' : 'rejected'} successfully.`);
      setSelectedApp(res.data);
      fetchOnboardingData();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to review service category.');
    } finally {
      setActionInProgress(false);
    }
  }

  async function handleRequestDocuments(appId, reason, requestedDocs = []) {
    if (!reason || reason.trim().length < 5) {
      setErrorMessage('Please provide a specific reason of at least 5 characters for requesting documents.');
      return;
    }
    setActionInProgress(true);
    setErrorMessage('');
    try {
      const res = await apiClient.admin.requestOnboardingDocuments(appId, {
        reason: reason.trim(),
        requestedDocuments: requestedDocs,
      });
      setActionMessage('Additional documents requested from driver.');
      setSelectedApp(res.data);
      fetchOnboardingData();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to request documents.');
    } finally {
      setActionInProgress(false);
    }
  }

  async function handleSuspendApplication(appId, reason) {
    if (!reason || reason.trim().length < 5) {
      setErrorMessage('Please provide a specific suspension reason of at least 5 characters.');
      return;
    }
    setActionInProgress(true);
    setErrorMessage('');
    try {
      const res = await apiClient.admin.suspendOnboarding(appId, {
        reason: reason.trim(),
      });
      setActionMessage('Driver onboarding and profile suspended.');
      setSelectedApp(res.data);
      fetchOnboardingData();
      fetchOverviewData();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to suspend onboarding.');
    } finally {
      setActionInProgress(false);
    }
  }

  async function handleSweepExpiries() {
    setActionInProgress(true);
    setErrorMessage('');
    try {
      const res = await apiClient.admin.sweepExpiringDocuments();
      setActionMessage(res.message || 'Document expiry sweep executed successfully.');
      fetchOnboardingData();
      fetchExpiringData();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to execute expiry sweep.');
    } finally {
      setActionInProgress(false);
    }
  }

  // Initial load
  useEffect(() => {
    if (user?.role !== 'admin' || !isAuthorizedAdminEmail(user?.email)) {
      return undefined;
    }

    let isCancelled = false;

    async function initializeAdminDashboard() {
      if (isDemoAdminSession()) {
        if (!isCancelled) {
          setOverview(STATIC_DEMO_ADMIN_DATA.overview);
          setMetrics(STATIC_DEMO_ADMIN_DATA.metrics);
          setDrivers(STATIC_DEMO_ADMIN_DATA.drivers);
          setRides(STATIC_DEMO_ADMIN_DATA.rides);
          setAuditLogs(STATIC_DEMO_ADMIN_DATA.auditLogs);
          setRegulatoryReadiness(STATIC_DEMO_ADMIN_DATA.regulatoryReadiness);
          setOnboardingApps([]);
          setExpiringDocs([]);
        }
        return;
      }

      try {
        const [overviewRes, metricsRes, driversRes, ridesRes, logsRes, regRes, onbRes, expRes] = await Promise.all([
          apiClient.admin.getOverview(),
          apiClient.admin.getMetrics(),
          apiClient.admin.getPendingDrivers({ status: 'ALL' }),
          apiClient.admin.getRides({ status: 'ALL' }),
          apiClient.admin.getAuditLogs(),
          apiClient.admin.getRegulatoryReadiness(),
          apiClient.admin.getOnboardingApplications(),
          apiClient.admin.getExpiringDocuments({ daysThreshold: 30 }),
        ]);

        if (isCancelled) return;

        setOverview(overviewRes?.data || null);
        setMetrics(metricsRes?.data || null);
        setDrivers(driversRes?.data?.drivers || []);
        setRides(ridesRes?.data?.rides || []);
        setAuditLogs(logsRes?.data?.logs || []);
        setRegulatoryReadiness(regRes?.data || null);
        setOnboardingApps(onbRes?.data?.applications || []);
        setExpiringDocs(expRes?.data || []);
      } catch (err) {
        if (!isCancelled) {
          setErrorMessage(err.message || 'Failed to initialize admin dashboard.');
        }
      }
    }

    initializeAdminDashboard();

    return () => {
      isCancelled = true;
    };
  }, [user?.role, user?.email]);

  if (user?.role !== 'admin' || !isAuthorizedAdminEmail(user?.email)) {
    return (
      <Navigate
        to="/login"
        state={{ notice: 'Admin Dashboard access requires signing in with the authorized admin account.' }}
        replace
      />
    );
  }

  // Handle Driver Verification Action (Approve / Reject)
  async function handleVerifyDriver(driverId, action) {
    if (action === 'REJECT' && (!rejectionReason || rejectionReason.trim().length < 5)) {
      setErrorMessage('A rejection reason of at least 5 characters is required.');
      return;
    }

    setActionInProgress(true);
    setErrorMessage('');
    setActionMessage('');

    try {
      await apiClient.admin.verifyDriver(driverId, {
        action,
        reason: action === 'REJECT' ? rejectionReason.trim() : undefined,
      });

      setActionMessage(
        action === 'APPROVE'
          ? `Driver ${driverId} application approved successfully (simulated decision).`
          : `Driver ${driverId} application rejected with reason recorded.`
      );

      // Reset inline form
      setRejectingDriverId(null);
      setRejectionReason('');

      // Refresh data
      fetchDriversQueue(driverFilter);
      fetchOverviewData();
      fetchAuditLogsData();
    } catch (err) {
      setErrorMessage(err.message || 'Verification action failed.');
    } finally {
      setActionInProgress(false);
    }
  }

  function handleRefreshAll() {
    setActionMessage('');
    setErrorMessage('');
    if (isDemoAdminSession()) {
      setOverview(STATIC_DEMO_ADMIN_DATA.overview);
      setMetrics(STATIC_DEMO_ADMIN_DATA.metrics);
      setDrivers(STATIC_DEMO_ADMIN_DATA.drivers);
      setRides(STATIC_DEMO_ADMIN_DATA.rides);
      setAuditLogs(STATIC_DEMO_ADMIN_DATA.auditLogs);
      setRegulatoryReadiness(STATIC_DEMO_ADMIN_DATA.regulatoryReadiness);
      setActionMessage('Demo governance snapshot refreshed.');
      return;
    }
    fetchOverviewData();
    fetchDriversQueue(driverFilter);
    fetchRidesSummary(rideFilter);
    fetchAuditLogsData();
    fetchOnboardingData();
    fetchExpiringData();
  }

  return (
    <div style={{ maxWidth: '1240px', margin: '0 auto', padding: '1.5rem 1rem 3rem 1rem' }}>
      {/* ── Admin Control Plane Hero Header ─────────────────────────── */}
      <div
        className="hero-dark-surface"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1.25rem',
          marginBottom: '1.5rem',
          padding: '1.75rem clamp(1.25rem, 3vw, 2rem)',
          borderRadius: 'var(--radius-xl)',
          color: '#ffffff',
          boxShadow: '0 20px 40px -15px rgba(15, 23, 42, 0.28)',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
            <span
              id="admin-role-badge"
              style={{
                background: 'rgba(139, 92, 246, 0.2)',
                color: '#ddd6fe',
                border: '1px solid rgba(167, 139, 250, 0.4)',
                padding: '0.22rem 0.7rem',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.75rem',
                fontWeight: '700',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}
            >
              Control Plane
            </span>
            <span style={{ color: 'rgba(255, 255, 255, 0.35)' }}>•</span>
            <span
              id="admin-demo-mode-badge"
              style={{
                background: 'rgba(245, 158, 11, 0.18)',
                color: '#fcd34d',
                border: '1px solid rgba(251, 191, 36, 0.38)',
                padding: '0.22rem 0.7rem',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.75rem',
                fontWeight: '700',
              }}
            >
              🔒 Controlled Demo Mode Active
            </span>
          </div>

          <h1
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(1.65rem, 3.5vw, 2.2rem)',
              fontWeight: '800',
              letterSpacing: '-0.025em',
              color: '#ffffff',
              margin: 0,
            }}
          >
            Admin Dashboard & Governance
          </h1>

          <p style={{ color: '#94a3b8', fontSize: '0.9rem', marginTop: '0.35rem' }}>
            Welcome, <strong style={{ color: '#ffffff' }}>{user?.name || 'Platform Administrator'}</strong> • Market: <strong style={{ color: '#5eead4' }}>Indore, MP</strong> • Accounting: <strong style={{ color: '#c4b5fd' }}>DEC-001 Trade-Credit</strong>
          </p>
        </div>

        <button
          id="admin-refresh-btn"
          type="button"
          onClick={handleRefreshAll}
          style={{
            minHeight: '44px',
            padding: '0.65rem 1.25rem',
            fontSize: '0.88rem',
            fontWeight: '700',
            borderRadius: 'var(--radius-md)',
            background: 'rgba(255, 255, 255, 0.12)',
            border: '1px solid rgba(255, 255, 255, 0.22)',
            color: '#ffffff',
            cursor: 'pointer',
          }}
        >
          🔄 Refresh All Data
        </button>
      </div>

      {/* ── Notification & Alert Banners ────────────────────────────── */}
      {actionMessage && (
        <div
          id="admin-action-message"
          role="status"
          style={{
            padding: '0.85rem 1.25rem',
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            borderRadius: 'var(--radius-md)',
            color: '#047857',
            fontWeight: '600',
            fontSize: '0.9rem',
            marginBottom: '1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <span>✓ {actionMessage}</span>
          <button
            type="button"
            onClick={() => setActionMessage('')}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: '1.1rem' }}
          >
            ✕
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          id="admin-error-message"
          role="alert"
          style={{
            padding: '0.85rem 1.25rem',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 'var(--radius-md)',
            color: '#b91c1c',
            fontWeight: '600',
            fontSize: '0.9rem',
            marginBottom: '1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <span>⚠️ {errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage('')}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: '1.1rem' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* ── Navigation Tabs ─────────────────────────────────────────── */}
      <nav
        aria-label="Admin Navigation Tabs"
        style={{
          display: 'flex',
          gap: '0.45rem',
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 'var(--radius-lg)',
          padding: '0.45rem',
          marginBottom: '1.75rem',
          overflowX: 'auto',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        {[
          { id: 'overview', label: '📊 Platform Overview', tag: null },
          {
            id: 'onboarding',
            label: '📋 Cab & Auto Onboarding',
            tag: `${onboardingApps.filter((a) => a.status === 'SUBMITTED' || a.status === 'UNDER_REVIEW').length} Pending`,
          },
          {
            id: 'verification',
            label: '🛡️ Legacy Queue',
            tag: overview?.driverVerification?.pending ? `${overview.driverVerification.pending} Pending` : null,
          },
          { id: 'rides', label: '🚗 Ride Monitoring', tag: 'Read-Only' },
          { id: 'audit', label: '📜 Audit Logs', tag: null },
          { id: 'regulatory', label: '⚖️ Regulatory Gates', tag: 'Strictly NO-GO' },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: '0.65rem 1.05rem',
                fontSize: '0.86rem',
                fontWeight: '700',
                background: isActive ? '#0f172a' : 'transparent',
                border: 'none',
                borderRadius: 'var(--radius-md)',
                color: isActive ? '#ffffff' : '#475569',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                transition: 'all 0.15s ease',
              }}
            >
              <span>{tab.label}</span>
              {tab.tag && (
                <span
                  style={{
                    fontSize: '0.7rem',
                    padding: '0.15rem 0.5rem',
                    borderRadius: 'var(--radius-full)',
                    background:
                      tab.id === 'regulatory'
                        ? isActive ? 'rgba(239, 68, 68, 0.25)' : '#fef2f2'
                        : tab.id === 'verification' || tab.id === 'onboarding'
                        ? isActive ? 'rgba(245, 158, 11, 0.25)' : '#fffbeb'
                        : isActive ? 'rgba(255, 255, 255, 0.15)' : '#f1f5f9',
                    color:
                      tab.id === 'regulatory'
                        ? isActive ? '#fca5a5' : '#b91c1c'
                        : tab.id === 'verification' || tab.id === 'onboarding'
                        ? isActive ? '#fcd34d' : '#b45309'
                        : isActive ? '#e2e8f0' : '#475569',
                    fontWeight: '800',
                  }}
                >
                  {tab.tag}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* ── TAB 1: Platform Overview & Metrics ──────────────────────── */}
      {activeTab === 'overview' && (
        <div id="admin-section-overview">
          {/* Demo Data Disclaimer Banner */}
          <div
            id="admin-demo-data-label"
            style={{
              padding: '0.9rem 1.25rem',
              background: '#fffbeb',
              border: '1px solid #fde68a',
              borderLeft: '4px solid #d97706',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.85rem',
              color: '#92400e',
              marginBottom: '1.5rem',
              lineHeight: 1.5,
            }}
          >
            <strong>DEMO ENVIRONMENT • Verified Simulation Data:</strong> All metrics, verification records, and ride histories are isolated synthetic fixtures representing the Indore municipal mobility market. Public ride booking is blocked under <code>DEMO_MODE=true</code>.
          </div>

          {/* Primary Metric Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '1rem',
              marginBottom: '1.75rem',
            }}
          >
            <div className="glass-card card-interactive" style={{ padding: '1.3rem', borderTop: '4px solid #2563eb' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700', letterSpacing: '0.04em' }}>
                Total Platform Users
              </div>
              <div id="stat-total-users" style={{ fontSize: '2rem', fontWeight: '800', marginTop: '0.3rem', color: 'var(--color-text-primary)' }}>
                {overview?.totalUsers ?? '—'}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '0.25rem' }}>
                Passengers: <strong id="stat-total-passengers">{overview?.passengersCount ?? '—'}</strong> • Drivers: <strong id="stat-total-drivers">{overview?.driversCount ?? '—'}</strong>
              </div>
            </div>

            <div className="glass-card card-interactive" style={{ padding: '1.3rem', borderTop: '4px solid #d97706' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700', letterSpacing: '0.04em' }}>
                Driver Verification
              </div>
              <div id="stat-drivers-pending" style={{ fontSize: '2rem', fontWeight: '800', marginTop: '0.3rem', color: '#b45309' }}>
                {overview?.driverVerification?.pending ?? '—'} Pending
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '0.25rem' }}>
                Approved: <strong id="stat-drivers-approved" style={{ color: '#047857' }}>{overview?.driverVerification?.approved ?? '—'}</strong> • Rejected: <strong id="stat-drivers-rejected" style={{ color: '#b91c1c' }}>{overview?.driverVerification?.rejected ?? '—'}</strong>
              </div>
            </div>

            <div className="glass-card card-interactive" style={{ padding: '1.3rem', borderTop: '4px solid #059669' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700', letterSpacing: '0.04em' }}>
                Driver Availability
              </div>
              <div id="stat-drivers-online" style={{ fontSize: '2rem', fontWeight: '800', marginTop: '0.3rem', color: '#047857' }}>
                {overview?.driverAvailability?.online ?? '—'} Online
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '0.25rem' }}>
                Offline / Standby: <strong id="stat-drivers-offline">{overview?.driverAvailability?.offline ?? '—'}</strong>
              </div>
            </div>

            <div className="glass-card card-interactive" style={{ padding: '1.3rem', borderTop: '4px solid #0d9488' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700', letterSpacing: '0.04em' }}>
                Simulated GMV & Completed Trips
              </div>
              <div id="stat-total-gmv" style={{ fontSize: '2rem', fontWeight: '800', marginTop: '0.3rem', color: '#0f766e' }}>
                ₹{metrics?.totalSimulatedGMV ? metrics.totalSimulatedGMV.toLocaleString('en-IN') : '—'}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '0.25rem' }}>
                Completed: <strong id="stat-completed-rides">{overview?.rideLifecycle?.completed ?? '—'}</strong> • Active: <strong id="stat-active-rides">{overview?.rideLifecycle?.inProgress ?? '—'}</strong>
              </div>
            </div>
          </div>

          {/* Operational Breakdown Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
            {/* Category Split */}
            <div className="glass-card" style={{ padding: '1.5rem', borderTop: '4px solid #0d9488' }}>
              <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.08rem', fontWeight: '700', margin: '0 0 1.15rem 0', color: 'var(--color-text-primary)' }}>
                🚕 Stage 1 Service Breakdown (Indore)
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.35rem', color: 'var(--color-text-secondary)' }}>
                    <span>Cab Service (Sedan / Hatchback)</span>
                    <strong style={{ color: 'var(--color-text-primary)' }}>{metrics?.categoryBreakdown?.CAB?.requests || 52} requests ({metrics?.categoryBreakdown?.CAB?.percentage || 60.5}%)</strong>
                  </div>
                  <div style={{ width: '100%', height: '10px', background: '#e2e8f0', borderRadius: 'var(--radius-full)', overflow: 'hidden' }}>
                    <div style={{ width: '60.5%', height: '100%', background: 'linear-gradient(90deg, #2563eb, #3b82f6)', borderRadius: 'var(--radius-full)' }} />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.35rem', color: 'var(--color-text-secondary)' }}>
                    <span>Auto Rickshaw (3-Wheeler)</span>
                    <strong style={{ color: 'var(--color-text-primary)' }}>{metrics?.categoryBreakdown?.AUTO?.requests || 34} requests ({metrics?.categoryBreakdown?.AUTO?.percentage || 39.5}%)</strong>
                  </div>
                  <div style={{ width: '100%', height: '10px', background: '#e2e8f0', borderRadius: 'var(--radius-full)', overflow: 'hidden' }}>
                    <div style={{ width: '39.5%', height: '100%', background: 'linear-gradient(90deg, #0d9488, #10b981)', borderRadius: 'var(--radius-full)' }} />
                  </div>
                </div>

                <div style={{ marginTop: '0.4rem', padding: '0.75rem 0.95rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                  ⏳ <strong>Coming Soon in Later Stages:</strong> Bike Taxi, E-Rickshaw, and Mini Truck categories are gated and currently inactive in Indore Stage 1.
                </div>
              </div>
            </div>

            {/* Performance & Quality Indicators */}
            <div className="glass-card" style={{ padding: '1.5rem', borderTop: '4px solid #2563eb' }}>
              <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.08rem', fontWeight: '700', margin: '0 0 1.15rem 0', color: 'var(--color-text-primary)' }}>
                ⚡ Operational Performance & Compliance
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', fontSize: '0.88rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.55rem', borderBottom: '1px solid #e2e8f0' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Ride Completion Rate</span>
                  <strong style={{ color: '#047857' }}>{metrics?.rideCompletionRate ?? 94.7}%</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.55rem', borderBottom: '1px solid #e2e8f0' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Average Driver Partner Rating</span>
                  <strong style={{ color: '#b45309' }}>★ {metrics?.averageDriverRating ?? 4.88} / 5.0</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.55rem', borderBottom: '1px solid #e2e8f0' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Average Estimated Trip Fare</span>
                  <strong style={{ color: 'var(--color-text-primary)' }}>₹{metrics?.averageTripFare ?? 164.2}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.55rem', borderBottom: '1px solid #e2e8f0' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Average Dispatch Acceptance Time</span>
                  <strong style={{ color: 'var(--color-text-primary)' }}>{metrics?.averageDriverAcceptanceTimeSec ?? 12.4}s</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.25rem' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Platform Surge Pricing</span>
                  <strong style={{ color: '#0f766e' }}>0.0% (Zero Surge Guaranteed)</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB: Cab & Auto Onboarding Verification Console ───────── */}
      {activeTab === 'onboarding' && (
        <div id="admin-section-onboarding">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '1rem',
              marginBottom: '1.5rem',
            }}
          >
            <div>
              <h2 style={{ fontSize: '1.35rem', fontWeight: '800', margin: 0 }}>
                Cab & Auto Driver Onboarding Console
              </h2>
              <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', margin: '0.25rem 0 0 0' }}>
                Statutory document-by-document administrative verification for Stage 1 Indore Pilot (passenger_cab & passenger_auto).
              </p>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                id="btn-expiring-docs-view"
                onClick={() => setShowExpiringView(!showExpiringView)}
                className="btn-ghost"
                style={{
                  padding: '0.5rem 1rem',
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  backgroundColor: expiringDocs.length > 0 ? '#fffbeb' : '#ffffff',
                  borderColor: expiringDocs.length > 0 ? '#fde68a' : '#cbd5e1',
                  color: expiringDocs.length > 0 ? '#b45309' : '#475569',
                }}
              >
                ⏳ Expiring Documents ({expiringDocs.length})
              </button>

              <button
                type="button"
                id="btn-sweep-expiries"
                disabled={actionInProgress}
                onClick={handleSweepExpiries}
                className="btn-ghost"
                style={{
                  padding: '0.5rem 1rem',
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  backgroundColor: '#fef2f2',
                  borderColor: '#fecaca',
                  color: '#b91c1c',
                }}
              >
                🧹 Run Expiry Sweep
              </button>
            </div>
          </div>

          {/* Expiring Documents Banner / Panel */}
          {showExpiringView && (
            <div
              className="glass-card"
              style={{
                padding: '1.25rem',
                marginBottom: '1.5rem',
                border: '1px solid #fde68a',
                borderTop: '4px solid #d97706',
                background: '#fffbeb',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: '700', color: '#92400e', margin: 0 }}>
                  ⚠️ Documents Expiring Within 30 Days ({expiringDocs.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowExpiringView(false)}
                  style={{ background: '#ffffff', border: '1px solid #fde68a', borderRadius: '6px', width: '28px', height: '28px', color: '#92400e', cursor: 'pointer', fontWeight: '700' }}
                >
                  ✕
                </button>
              </div>

              {expiringDocs.length === 0 ? (
                <p style={{ fontSize: '0.85rem', color: '#78350f', margin: 0 }}>
                  No approved drivers have documents expiring in the next 30 days.
                </p>
              ) : (
                <div style={{ overflowX: 'auto', background: '#ffffff', borderRadius: 'var(--radius-sm)', border: '1px solid #fde68a' }}>
                  <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#f8fafc', color: 'var(--color-text-secondary)' }}>
                        <th style={{ padding: '0.6rem' }}>Driver</th>
                        <th style={{ padding: '0.6rem' }}>Phone</th>
                        <th style={{ padding: '0.6rem' }}>Vehicle</th>
                        <th style={{ padding: '0.6rem' }}>Service</th>
                        <th style={{ padding: '0.6rem' }}>Document</th>
                        <th style={{ padding: '0.6rem' }}>Expiry</th>
                        <th style={{ padding: '0.6rem' }}>Days Left</th>
                      </tr>
                    </thead>
                    <tbody>
                      {expiringDocs.map((doc, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                          <td style={{ padding: '0.55rem 0.6rem', fontWeight: '600' }}>{doc.driverName}</td>
                          <td style={{ padding: '0.55rem 0.6rem' }}>{doc.driverPhone}</td>
                          <td style={{ padding: '0.55rem 0.6rem', fontFamily: 'monospace' }}>{doc.vehicleNumber}</td>
                          <td style={{ padding: '0.55rem 0.6rem' }}>{doc.serviceCategory}</td>
                          <td style={{ padding: '0.55rem 0.6rem' }}>{doc.documentLabel}</td>
                          <td style={{ padding: '0.55rem 0.6rem' }}>{new Date(doc.expiryDate).toLocaleDateString('en-IN')}</td>
                          <td style={{ padding: '0.55rem 0.6rem', fontWeight: '700', color: doc.daysRemaining <= 7 ? '#b91c1c' : '#b45309' }}>
                            {doc.daysRemaining} days
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Filter Bar */}
          <div
            className="glass-card"
            style={{
              padding: '1rem 1.15rem',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '1rem',
              alignItems: 'center',
              marginBottom: '1.5rem',
            }}
          >
            {/* Service Category Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: '600', color: 'var(--color-text-secondary)' }}>Service:</span>
              <select
                id="select-onboarding-service-filter"
                value={onboardingFilterService}
                onChange={(e) => setOnboardingFilterService(e.target.value)}
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--color-text-primary)',
                  padding: '0.38rem 0.65rem',
                  fontSize: '0.82rem',
                }}
              >
                <option value="ALL">All 14 Services</option>
                <option value="passenger_cab">Car / Cab</option>
                <option value="passenger_bike">Bike Taxi</option>
                <option value="passenger_scooter">Scooter Taxi</option>
                <option value="passenger_auto">Auto-Rickshaw</option>
                <option value="passenger_e_rickshaw">E-Rickshaw</option>
                <option value="intercity_cab">Intercity Cab</option>
                <option value="carpooling">Carpooling</option>
                <option value="parcel_bike">Bike Parcel</option>
                <option value="parcel_scooter">Scooter Parcel</option>
                <option value="parcel_e_cart">E-Cart Goods</option>
                <option value="freight_mini_truck">Mini Truck</option>
                <option value="freight_pickup_truck">Pickup Truck</option>
                <option value="freight_goods_truck">Goods Truck</option>
                <option value="freight_intercity_logistics">Intercity Logistics</option>
              </select>
            </div>

            {/* Status Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>Status:</span>
              {['ALL', 'SUBMITTED', 'DOCUMENTS_PENDING', 'UNDER_ADMIN_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED', 'EXPIRED'].map((st) => (
                <button
                  key={st}
                  type="button"
                  id={`filter-onboarding-${st.toLowerCase()}`}
                  onClick={() => setOnboardingFilterStatus(st)}
                  style={{
                    background: onboardingFilterStatus === st ? '#0d9488' : '#ffffff',
                    border: `1px solid ${onboardingFilterStatus === st ? '#0d9488' : '#cbd5e1'}`,
                    borderRadius: 'var(--radius-sm)',
                    color: onboardingFilterStatus === st ? '#ffffff' : '#475569',
                    padding: '0.35rem 0.7rem',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                  }}
                >
                  {st}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.4rem' }}>
              <input
                id="input-onboarding-search"
                type="text"
                placeholder="Search driver, phone, vehicle..."
                value={onboardingSearch}
                onChange={(e) => setOnboardingSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && fetchOnboardingData()}
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--color-text-primary)',
                  padding: '0.4rem 0.75rem',
                  fontSize: '0.82rem',
                  minWidth: '220px',
                }}
              />
              <button
                type="button"
                onClick={fetchOnboardingData}
                className="btn-ghost"
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
              >
                Search
              </button>
            </div>
          </div>

          {/* Applications Grid / Selected Inspector Layout */}
          <div style={{ display: 'grid', gridTemplateColumns: selectedApp ? '1fr 1.4fr' : '1fr', gap: '1.25rem' }}>
            {/* List Column */}
            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--color-text-muted)', marginBottom: '0.75rem' }}>
                Onboarding Submissions ({onboardingApps.length})
              </div>

              {loadingOnboarding ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                  Loading applications…
                </div>
              ) : onboardingApps.length === 0 ? (
                <div className="glass-card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                  No onboarding applications found matching the selected filters.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  {onboardingApps.map((app) => {
                    const isSelected = selectedApp?.id === app.id;
                    const statusStyle =
                      app.status === 'APPROVED'
                        ? { color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' }
                        : app.status === 'REJECTED' || app.status === 'SUSPENDED' || app.status === 'EXPIRED'
                        ? { color: '#b91c1c', bg: '#fef2f2', border: '#fecaca' }
                        : app.status === 'UNDER_ADMIN_REVIEW' || app.status === 'UNDER_REVIEW'
                        ? { color: '#0369a1', bg: '#f0f9ff', border: '#bae6fd' }
                        : app.status === 'DOCUMENTS_PENDING'
                        ? { color: '#c2410c', bg: '#fff7ed', border: '#fed7aa' }
                        : { color: '#b45309', bg: '#fffbeb', border: '#fde68a' };

                    const serviceDisplay = app.serviceCategories && app.serviceCategories.length > 0
                      ? app.serviceCategories.map((s) => s.replace(/_/g, ' ')).join(', ')
                      : (app.serviceCategory === 'passenger_cab' ? 'Cab (4-Seater)' : app.serviceCategory === 'passenger_auto' ? 'Auto-Rickshaw' : app.serviceCategory);

                    return (
                      <div
                        key={app.id}
                        id={`app-card-${app.id}`}
                        onClick={() => setSelectedApp(app)}
                        className="glass-card card-interactive"
                        style={{
                          padding: '1.05rem',
                          cursor: 'pointer',
                          border: isSelected ? '2px solid #0d9488' : '1px solid #e2e8f0',
                          background: isSelected ? '#f0fdfa' : '#ffffff',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.4rem', gap: '0.5rem' }}>
                          <div>
                            <div style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-text-primary)' }}>
                              {app.driverDetails?.fullName || 'Driver'}
                            </div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                              {app.driverDetails?.phone} • {app.driverDetails?.city}
                            </div>
                          </div>

                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: '700',
                              padding: '0.2rem 0.55rem',
                              borderRadius: 'var(--radius-full)',
                              background: statusStyle.bg,
                              color: statusStyle.color,
                              border: `1px solid ${statusStyle.border}`,
                            }}
                          >
                            {app.status} (v{app.submissionVersion})
                          </span>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', marginTop: '0.55rem', paddingTop: '0.55rem', borderTop: '1px solid #e2e8f0' }}>
                          <span style={{ color: 'var(--color-text-muted)' }}>
                            🚗 {serviceDisplay} • <strong style={{ color: 'var(--color-text-primary)', fontFamily: 'monospace' }}>{app.vehicleNumber}</strong>
                          </span>

                          <span style={{ color: app.complianceSummary?.isCompliant ? '#047857' : '#b45309', fontSize: '0.75rem', fontWeight: '700' }}>
                            {app.complianceSummary?.isCompliant
                              ? '✓ All Verified'
                              : `${app.complianceSummary?.unverifiedCount || 0} unverified`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Inspector / Detail Column */}
            {selectedApp && (
              <div className="glass-card" style={{ padding: '1.35rem', height: 'fit-content', borderTop: '4px solid #0d9488' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                  <div>
                    <h3 style={{ fontSize: '1.15rem', fontWeight: '800', margin: 0, color: 'var(--color-text-primary)' }}>
                      Reviewing: {selectedApp.driverDetails?.fullName}
                    </h3>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                      Application ID: <span style={{ fontFamily: 'monospace' }}>{selectedApp.id}</span> • Territory: Indore Agglomeration
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedApp(null)}
                    style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '8px', width: '32px', height: '32px', color: '#475569', cursor: 'pointer', fontSize: '1rem', fontWeight: '700' }}
                  >
                    ✕
                  </button>
                </div>

                {/* Driver / Vehicle Metadata */}
                <div
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    padding: '0.9rem',
                    borderRadius: 'var(--radius-sm)',
                    marginBottom: '1rem',
                    fontSize: '0.82rem',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '0.55rem',
                  }}
                >
                  <div><strong>Phone:</strong> {selectedApp.driverDetails?.phone}</div>
                  <div><strong>Email:</strong> {selectedApp.driverDetails?.email || 'N/A'}</div>
                  <div><strong>Vehicle:</strong> {selectedApp.vehicleNumber} ({selectedApp.vehicleCategory})</div>
                  <div><strong>Experience:</strong> {selectedApp.driverDetails?.experienceYears} yr(s)</div>
                  <div><strong>Submitted:</strong> {selectedApp.submittedAt ? new Date(selectedApp.submittedAt).toLocaleString('en-IN') : 'Draft'}</div>
                  <div>
                    <strong>Reviewer:</strong>{' '}
                    {selectedApp.assignedReviewer ? (
                      <span style={{ color: '#0369a1', fontWeight: '700' }}>{selectedApp.assignedReviewer.name || selectedApp.assignedReviewer.email}</span>
                    ) : (
                      <button
                        type="button"
                        id="btn-assign-self-reviewer"
                        disabled={actionInProgress}
                        onClick={() => handleAssignReviewer(selectedApp.id)}
                        style={{
                          background: '#f0f9ff',
                          border: '1px solid #bae6fd',
                          color: '#0369a1',
                          padding: '0.18rem 0.55rem',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.75rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                        }}
                      >
                        Assign Self
                      </button>
                    )}
                  </div>
                </div>

                {/* Applied Services & Multi-Category Review */}
                <div style={{ marginBottom: '1.25rem', padding: '0.9rem', background: '#f8fafc', borderRadius: 'var(--radius-sm)', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.9rem', fontWeight: '700', marginBottom: '0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Applied Services & Eligibility</span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                      {(selectedApp.serviceCategories || [selectedApp.serviceCategory]).length} Service(s) Applied
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {(selectedApp.serviceCategories || [selectedApp.serviceCategory]).map((svc) => {
                      const approval = selectedApp.serviceApprovals?.[svc] || { status: 'PENDING' };
                      const isApproved = approval.status === 'APPROVED';
                      const isRejected = approval.status === 'REJECTED';

                      return (
                        <div
                          key={svc}
                          id={`service-review-row-${svc}`}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '0.6rem 0.8rem',
                            background: '#ffffff',
                            borderRadius: 'var(--radius-sm)',
                            border: isApproved ? '1px solid #a7f3d0' : isRejected ? '1px solid #fecaca' : '1px solid #e2e8f0',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: '700', fontSize: '0.85rem', color: 'var(--color-text-primary)' }}>
                              {SERVICE_TITLE_MAP[svc] || svc}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                              Code: <span style={{ fontFamily: 'monospace' }}>{svc}</span>
                              {approval.reviewedBy && ` • By ${approval.reviewedBy}`}
                              {approval.reason && ` • Reason: ${approval.reason}`}
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: '700',
                                padding: '0.18rem 0.5rem',
                                borderRadius: 'var(--radius-full)',
                                background: isApproved ? '#ecfdf5' : isRejected ? '#fef2f2' : '#fffbeb',
                                color: isApproved ? '#047857' : isRejected ? '#b91c1c' : '#b45309',
                                border: `1px solid ${isApproved ? '#a7f3d0' : isRejected ? '#fecaca' : '#fde68a'}`,
                              }}
                            >
                              {approval.status || 'PENDING'}
                            </span>

                            {selectedApp.status !== 'SUSPENDED' && selectedApp.status !== 'REJECTED' && (
                              <div style={{ display: 'flex', gap: '0.3rem' }}>
                                {!isApproved && (
                                  <button
                                    type="button"
                                    id={`btn-approve-svc-${svc}`}
                                    disabled={actionInProgress}
                                    onClick={() => handleReviewService(selectedApp.id, svc, 'APPROVE')}
                                    style={{
                                      background: '#ecfdf5',
                                      border: '1px solid #a7f3d0',
                                      color: '#047857',
                                      padding: '0.22rem 0.55rem',
                                      borderRadius: 'var(--radius-sm)',
                                      fontSize: '0.72rem',
                                      fontWeight: '700',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    ✓ Allow
                                  </button>
                                )}
                                {!isRejected && (
                                  <button
                                    type="button"
                                    id={`btn-reject-svc-${svc}`}
                                    disabled={actionInProgress}
                                    onClick={() => {
                                      const reason = window.prompt(`Rejection reason for service ${svc} (min 5 chars):`);
                                      if (reason && reason.trim().length >= 5) {
                                        handleReviewService(selectedApp.id, svc, 'REJECT', reason.trim());
                                      } else if (reason !== null) {
                                        setErrorMessage('Rejection reason must be at least 5 characters.');
                                      }
                                    }}
                                    style={{
                                      background: '#fef2f2',
                                      border: '1px solid #fecaca',
                                      color: '#b91c1c',
                                      padding: '0.22rem 0.55rem',
                                      borderRadius: 'var(--radius-sm)',
                                      fontSize: '0.72rem',
                                      fontWeight: '700',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    ✕ Deny
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Document Verification Table */}
                <div style={{ marginBottom: '1.25rem' }}>
                  <div style={{ fontSize: '0.9rem', fontWeight: '700', marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between' }}>
                    <span>Statutory Document Verification</span>
                    <span style={{ fontSize: '0.78rem', fontWeight: '700', color: selectedApp.complianceSummary?.isCompliant ? '#047857' : '#b45309' }}>
                      Status: {selectedApp.complianceSummary?.isCompliant ? '100% Verified' : 'Incomplete'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    {Object.entries(selectedApp.documents || {}).map(([key, doc]) => {
                      const isDocVerified = doc.verificationStatus === 'VERIFIED';
                      const isDocRejected = doc.verificationStatus === 'REJECTED';
                      const isDocExpired = doc.isExpired;

                      return (
                        <div
                          key={key}
                          style={{
                            background: '#ffffff',
                            border: isDocVerified ? '1px solid #a7f3d0' : isDocRejected ? '1px solid #fecaca' : '1px solid #e2e8f0',
                            borderRadius: 'var(--radius-sm)',
                            padding: '0.8rem',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.35rem' }}>
                            <div>
                              <div style={{ fontWeight: '700', fontSize: '0.85rem', color: 'var(--color-text-primary)' }}>{doc.label || key}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                                Ref: <span style={{ fontFamily: 'monospace', color: 'var(--color-text-primary)' }}>{doc.documentNumber}</span> • Auth: {doc.issuingAuthority || 'RTO MP'}
                              </div>
                            </div>

                            <span
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: '700',
                                padding: '0.18rem 0.5rem',
                                borderRadius: 'var(--radius-full)',
                                background: isDocVerified ? '#ecfdf5' : isDocRejected ? '#fef2f2' : '#fffbeb',
                                color: isDocVerified ? '#047857' : isDocRejected ? '#b91c1c' : '#b45309',
                                border: `1px solid ${isDocVerified ? '#a7f3d0' : isDocRejected ? '#fecaca' : '#fde68a'}`,
                              }}
                            >
                              {doc.verificationStatus}
                            </span>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginTop: '0.25rem' }}>
                            <span>
                              Expiry: {doc.expiryDate ? new Date(doc.expiryDate).toLocaleDateString('en-IN') : 'Non-expiring'}
                              {isDocExpired && <strong style={{ color: '#b91c1c', marginLeft: '0.4rem' }}>[EXPIRED]</strong>}
                            </span>

                            {/* Document Actions */}
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                              {!isDocVerified && (
                                <button
                                  type="button"
                                  id={`btn-verify-doc-${key}`}
                                  disabled={actionInProgress}
                                  onClick={() => handleReviewDocument(selectedApp.id, key, 'VERIFY')}
                                  style={{
                                    background: '#ecfdf5',
                                    border: '1px solid #a7f3d0',
                                    color: '#047857',
                                    padding: '0.22rem 0.55rem',
                                    borderRadius: 'var(--radius-sm)',
                                    fontSize: '0.72rem',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                  }}
                                >
                                  ✓ Verify
                                </button>
                              )}

                              {!isDocRejected && (
                                <button
                                  type="button"
                                  id={`btn-reject-doc-${key}`}
                                  onClick={() => {
                                    setRejectingDocKey(key);
                                    setDocRejectReason('');
                                  }}
                                  style={{
                                    background: '#fef2f2',
                                    border: '1px solid #fecaca',
                                    color: '#b91c1c',
                                    padding: '0.22rem 0.55rem',
                                    borderRadius: 'var(--radius-sm)',
                                    fontSize: '0.72rem',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                  }}
                                >
                                  ✕ Reject
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Reject Doc Inline Prompt */}
                          {rejectingDocKey === key && (
                            <div style={{ marginTop: '0.55rem', padding: '0.65rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius-sm)' }}>
                              <input
                                type="text"
                                placeholder="Rejection reason (min 5 chars)..."
                                value={docRejectReason}
                                onChange={(e) => setDocRejectReason(e.target.value)}
                                style={{
                                  width: '100%',
                                  background: '#ffffff',
                                  border: '1px solid #fca5a5',
                                  borderRadius: 'var(--radius-sm)',
                                  color: 'var(--color-text-primary)',
                                  padding: '0.38rem 0.55rem',
                                  fontSize: '0.78rem',
                                  marginBottom: '0.45rem',
                                }}
                              />
                              <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                                <button
                                  type="button"
                                  onClick={() => setRejectingDocKey(null)}
                                  className="btn-ghost"
                                  style={{ padding: '0.22rem 0.55rem', fontSize: '0.72rem', background: '#ffffff' }}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  id={`btn-confirm-reject-doc-${key}`}
                                  disabled={actionInProgress}
                                  onClick={() => handleReviewDocument(selectedApp.id, key, 'REJECT')}
                                  style={{
                                    background: '#dc2626',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: 'var(--radius-sm)',
                                    padding: '0.22rem 0.65rem',
                                    fontSize: '0.72rem',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                  }}
                                >
                                  Confirm Rejection
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Overall Decision Section */}
                <div
                  style={{
                    padding: '1rem',
                    borderRadius: 'var(--radius-sm)',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <div style={{ fontSize: '0.86rem', fontWeight: '700', marginBottom: '0.55rem', color: 'var(--color-text-primary)' }}>
                    Application Final Decision & Governance
                  </div>

                  {selectedApp.status === 'SUSPENDED' && (
                    <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius-sm)', padding: '0.6rem 0.8rem', color: '#b91c1c', fontSize: '0.82rem', marginBottom: '0.75rem' }}>
                      <strong>⛔ DRIVER ONBOARDING SUSPENDED</strong>
                      {selectedApp.suspensionReason && <div>Reason: {selectedApp.suspensionReason}</div>}
                      {selectedApp.suspendedAt && <div style={{ fontSize: '0.75rem', opacity: 0.85 }}>Suspended on: {new Date(selectedApp.suspendedAt).toLocaleString('en-IN')}</div>}
                    </div>
                  )}

                  {selectedApp.status === 'REJECTED' && (
                    <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius-sm)', padding: '0.6rem 0.8rem', color: '#b91c1c', fontSize: '0.82rem', marginBottom: '0.75rem' }}>
                      <strong>✕ APPLICATION REJECTED</strong>
                      {selectedApp.rejectionReason && <div>Reason: {selectedApp.rejectionReason}</div>}
                    </div>
                  )}

                  {selectedApp.status === 'DOCUMENTS_PENDING' && (
                    <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 'var(--radius-sm)', padding: '0.6rem 0.8rem', color: '#c2410c', fontSize: '0.82rem', marginBottom: '0.75rem' }}>
                      <strong>⚠️ ADDITIONAL DOCUMENTS PENDING</strong>
                      <div>Driver notified to upload requested statutory documentation.</div>
                    </div>
                  )}

                  {selectedApp.status === 'APPROVED' ? (
                    <div style={{ color: '#047857', fontSize: '0.82rem', fontWeight: '700', marginBottom: '0.75rem' }}>
                      ✓ Application APPROVED by {selectedApp.approvedBy || 'Admin'}. Driver is eligible for controlled simulation matching.
                    </div>
                  ) : null}

                  {/* Primary Review Action Buttons */}
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    {selectedApp.status !== 'APPROVED' && (
                      <button
                        type="button"
                        id="btn-approve-onboarding-app"
                        disabled={actionInProgress || !selectedApp.complianceSummary?.isCompliant}
                        onClick={() => handleReviewApplication(selectedApp.id, 'APPROVE')}
                        className="btn-primary"
                        style={{
                          background: selectedApp.complianceSummary?.isCompliant ? 'linear-gradient(135deg, #10b981, #0d9488)' : '#e2e8f0',
                          color: selectedApp.complianceSummary?.isCompliant ? '#ffffff' : '#64748b',
                          cursor: selectedApp.complianceSummary?.isCompliant ? 'pointer' : 'not-allowed',
                          padding: '0.48rem 1.15rem',
                          fontSize: '0.82rem',
                        }}
                      >
                        ✓ Approve Application
                      </button>
                    )}

                    {selectedApp.status !== 'REJECTED' && (
                      <button
                        type="button"
                        id="btn-reject-onboarding-app"
                        onClick={() => setShowAppRejectModal(true)}
                        className="btn-ghost"
                        style={{
                          backgroundColor: '#fef2f2',
                          borderColor: '#fecaca',
                          color: '#b91c1c',
                          padding: '0.48rem 1rem',
                          fontSize: '0.82rem',
                          fontWeight: '700',
                        }}
                      >
                        ✕ Reject Application
                      </button>
                    )}

                    <button
                      type="button"
                      id="btn-request-docs-onboarding-app"
                      onClick={() => setShowDocRequestModal(true)}
                      className="btn-ghost"
                      style={{
                        backgroundColor: '#fff7ed',
                        borderColor: '#fed7aa',
                        color: '#c2410c',
                        padding: '0.48rem 1rem',
                        fontSize: '0.82rem',
                        fontWeight: '700',
                      }}
                    >
                      📋 Request Documents
                    </button>

                    {selectedApp.status !== 'SUSPENDED' && (
                      <button
                        type="button"
                        id="btn-suspend-onboarding-app"
                        onClick={() => setShowSuspendModal(true)}
                        className="btn-ghost"
                        style={{
                          backgroundColor: '#fef2f2',
                          borderColor: '#fca5a5',
                          color: '#991b1b',
                          padding: '0.48rem 1rem',
                          fontSize: '0.82rem',
                          fontWeight: '700',
                        }}
                      >
                        ⛔ Suspend Driver
                      </button>
                    )}
                  </div>

                  {/* Reject Modal / Inline Form */}
                  {showAppRejectModal && (
                    <div style={{ marginTop: '0.75rem', padding: '0.8rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius-sm)' }}>
                      <label style={{ fontSize: '0.78rem', fontWeight: '700', color: '#991b1b', display: 'block', marginBottom: '0.35rem' }}>
                        Application Rejection Reason (Mandatory):
                      </label>
                      <textarea
                        id="textarea-app-reject-reason"
                        rows={2}
                        placeholder="Detail specific discrepancies or statutory non-compliance..."
                        value={appRejectReason}
                        onChange={(e) => setAppRejectReason(e.target.value)}
                        style={{
                          width: '100%',
                          background: '#ffffff',
                          border: '1px solid #fca5a5',
                          borderRadius: 'var(--radius-sm)',
                          color: 'var(--color-text-primary)',
                          padding: '0.45rem',
                          fontSize: '0.8rem',
                          marginBottom: '0.45rem',
                        }}
                      />
                      <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          onClick={() => setShowAppRejectModal(false)}
                          className="btn-ghost"
                          style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem', background: '#ffffff' }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          id="btn-confirm-reject-onboarding-app"
                          disabled={actionInProgress}
                          onClick={() => handleReviewApplication(selectedApp.id, 'REJECT')}
                          style={{
                            background: '#dc2626',
                            color: '#fff',
                            border: 'none',
                            borderRadius: 'var(--radius-sm)',
                            padding: '0.3rem 0.8rem',
                            fontSize: '0.75rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                          }}
                        >
                          Confirm Rejection
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Request Documents Modal / Inline Form */}
                  {showDocRequestModal && (
                    <div style={{ marginTop: '0.75rem', padding: '0.8rem', background: '#fff7ed', borderRadius: 'var(--radius-sm)', border: '1px solid #fed7aa' }}>
                      <label style={{ fontSize: '0.78rem', fontWeight: '700', color: '#9a3412', display: 'block', marginBottom: '0.35rem' }}>
                        Reason for requesting additional documents (Mandatory, min 5 chars):
                      </label>
                      <textarea
                        id="textarea-doc-request-reason"
                        rows={2}
                        placeholder="Detail which document is unclear or what additional proof is required..."
                        value={docRequestReason}
                        onChange={(e) => setDocRequestReason(e.target.value)}
                        style={{
                          width: '100%',
                          background: '#ffffff',
                          border: '1px solid #fdba74',
                          borderRadius: 'var(--radius-sm)',
                          color: 'var(--color-text-primary)',
                          padding: '0.45rem',
                          fontSize: '0.8rem',
                          marginBottom: '0.45rem',
                        }}
                      />
                      <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setShowDocRequestModal(false);
                            setDocRequestReason('');
                          }}
                          className="btn-ghost"
                          style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem', background: '#ffffff' }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          id="btn-confirm-request-docs"
                          disabled={actionInProgress}
                          onClick={() => {
                            handleRequestDocuments(selectedApp.id, docRequestReason, []);
                            setShowDocRequestModal(false);
                            setDocRequestReason('');
                          }}
                          style={{
                            background: '#ea580c',
                            color: '#fff',
                            border: 'none',
                            borderRadius: 'var(--radius-sm)',
                            padding: '0.3rem 0.8rem',
                            fontSize: '0.75rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                          }}
                        >
                          Send Document Request
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Suspend Driver Modal / Inline Form */}
                  {showSuspendModal && (
                    <div style={{ marginTop: '0.75rem', padding: '0.8rem', background: '#fef2f2', borderRadius: 'var(--radius-sm)', border: '1px solid #fecaca' }}>
                      <label style={{ fontSize: '0.78rem', fontWeight: '700', color: '#991b1b', display: 'block', marginBottom: '0.35rem' }}>
                        Reason for Driver Suspension (Mandatory, min 5 chars):
                      </label>
                      <textarea
                        id="textarea-suspend-reason"
                        rows={2}
                        placeholder="Detail safety violation, statutory cancellation, or administrative reason..."
                        value={suspendReason}
                        onChange={(e) => setSuspendReason(e.target.value)}
                        style={{
                          width: '100%',
                          background: '#ffffff',
                          border: '1px solid #fca5a5',
                          borderRadius: 'var(--radius-sm)',
                          color: 'var(--color-text-primary)',
                          padding: '0.45rem',
                          fontSize: '0.8rem',
                          marginBottom: '0.45rem',
                        }}
                      />
                      <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setShowSuspendModal(false);
                            setSuspendReason('');
                          }}
                          className="btn-ghost"
                          style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem', background: '#ffffff' }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          id="btn-confirm-suspend-driver"
                          disabled={actionInProgress}
                          onClick={() => {
                            handleSuspendApplication(selectedApp.id, suspendReason);
                            setShowSuspendModal(false);
                            setSuspendReason('');
                          }}
                          style={{
                            background: '#dc2626',
                            color: '#fff',
                            border: 'none',
                            borderRadius: 'var(--radius-sm)',
                            padding: '0.3rem 0.8rem',
                            fontSize: '0.75rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                          }}
                        >
                          Confirm Suspension
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 2: Legacy Driver Verification Queue ─────────────────── */}
      {activeTab === 'verification' && (
        <div id="admin-section-verification">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              marginBottom: '1.25rem',
            }}
          >
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: '800', margin: 0 }}>
                Driver Partner Verification Queue
              </h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', margin: '0.2rem 0 0 0' }}>
                Review synthetic driver registration records and simulate onboarding approvals/rejections.
              </p>
            </div>

            {/* Status Filter Buttons */}
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {['ALL', 'PENDING', 'APPROVED', 'REJECTED'].map((filter) => (
                <button
                  key={filter}
                  id={`filter-driver-${filter.toLowerCase()}`}
                  type="button"
                  onClick={() => {
                    setDriverFilter(filter);
                    fetchDriversQueue(filter);
                  }}
                  style={{
                    padding: '0.4rem 0.9rem',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    borderRadius: 'var(--radius-sm)',
                    border: `1px solid ${driverFilter === filter ? '#0d9488' : '#cbd5e1'}`,
                    background: driverFilter === filter ? '#0d9488' : '#ffffff',
                    color: driverFilter === filter ? '#ffffff' : '#475569',
                    cursor: 'pointer',
                  }}
                >
                  {filter}
                </button>
              ))}
            </div>
          </div>

          {loadingDrivers ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--color-text-muted)' }}>
              Loading driver applications…
            </div>
          ) : drivers.length === 0 ? (
            <div
              id="admin-no-drivers-notice"
              className="glass-card"
              style={{ textAlign: 'center', padding: '3rem 1.5rem', color: 'var(--color-text-muted)' }}
            >
              <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📋</div>
              <h3>No driver applications matching filter '{driverFilter}'</h3>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {drivers.map((driver) => {
                const isApproved = driver.status === 'APPROVED';
                const isRejected = driver.status === 'REJECTED';
                const isRejectingThis = rejectingDriverId === driver.id;

                return (
                  <div
                    key={driver.id}
                    className="glass-card driver-verify-card card-interactive"
                    style={{
                      padding: '1.4rem',
                      border: '1px solid #e2e8f0',
                      borderTop: isApproved
                        ? '4px solid #059669'
                        : isRejected
                        ? '4px solid #dc2626'
                        : '4px solid #d97706',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        flexWrap: 'wrap',
                        gap: '0.75rem',
                        marginBottom: '0.85rem',
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                          <h3 id={`driver-name-${driver.id}`} style={{ fontSize: '1.1rem', fontWeight: '800', margin: 0, color: 'var(--color-text-primary)' }}>
                            {driver.name}
                          </h3>
                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: '700',
                              padding: '0.2rem 0.6rem',
                              borderRadius: 'var(--radius-full)',
                              background: driver.vehicleCategory === 'CAB' ? '#eff6ff' : '#f0fdfa',
                              color: driver.vehicleCategory === 'CAB' ? '#1d4ed8' : '#0f766e',
                              border: `1px solid ${driver.vehicleCategory === 'CAB' ? '#bfdbfe' : '#99f6e4'}`,
                            }}
                          >
                            {driver.vehicleCategory} Class
                          </span>
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
                          Phone: <strong>{driver.phone}</strong> • City: <strong>{driver.city}</strong> • Experience: <strong>{driver.experienceYears} Years</strong>
                        </div>
                      </div>

                      {/* Status Badge */}
                      <span
                        id={`driver-verify-status-${driver.id}`}
                        style={{
                          fontSize: '0.74rem',
                          fontWeight: '800',
                          padding: '0.25rem 0.75rem',
                          borderRadius: 'var(--radius-full)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          background: isApproved
                            ? '#ecfdf5'
                            : isRejected
                            ? '#fef2f2'
                            : '#fffbeb',
                          color: isApproved ? '#047857' : isRejected ? '#b91c1c' : '#b45309',
                          border: `1px solid ${
                            isApproved
                              ? '#a7f3d0'
                              : isRejected
                              ? '#fecaca'
                              : '#fde68a'
                          }`,
                        }}
                      >
                        {isApproved ? '✓ Approved' : isRejected ? '✕ Rejected' : '⏳ Pending Review'}
                      </span>
                    </div>

                    {/* Vehicle Details */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                        gap: '0.75rem',
                        padding: '0.8rem 1rem',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: 'var(--radius-sm)',
                        fontSize: '0.82rem',
                        marginBottom: '0.85rem',
                      }}
                    >
                      <div>
                        <span style={{ color: 'var(--color-text-muted)' }}>Vehicle Plate:</span>{' '}
                        <strong style={{ color: '#0f766e' }}>{driver.vehicleNumber}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--color-text-muted)' }}>Model:</span> <strong>{driver.vehicleModel}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--color-text-muted)' }}>Submitted:</span>{' '}
                        <span>{new Date(driver.submittedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</span>
                      </div>
                    </div>

                    {/* Missing documents indicator */}
                    {driver.missingDocuments?.length > 0 && (
                      <div
                        id={`missing-docs-notice-${driver.id}`}
                        style={{
                          fontSize: '0.8rem',
                          color: '#b45309',
                          fontWeight: '600',
                          background: '#fffbeb',
                          border: '1px solid #fde68a',
                          padding: '0.55rem 0.85rem',
                          borderRadius: 'var(--radius-sm)',
                          marginBottom: '0.85rem',
                        }}
                      >
                        ⚠️ <strong>Action Required:</strong> Missing {driver.missingDocuments.join(', ')}.
                      </div>
                    )}

                    {/* Rejection reason display */}
                    {driver.rejectionReason && (
                      <div
                        id={`rejection-reason-notice-${driver.id}`}
                        style={{
                          fontSize: '0.8rem',
                          color: '#b91c1c',
                          fontWeight: '600',
                          background: '#fef2f2',
                          border: '1px solid #fecaca',
                          padding: '0.55rem 0.85rem',
                          borderRadius: 'var(--radius-sm)',
                          marginBottom: '0.85rem',
                        }}
                      >
                        ✕ <strong>Rejection Reason:</strong> {driver.rejectionReason}
                      </div>
                    )}

                    {/* Inline Rejection Form */}
                    {isRejectingThis && (
                      <div
                        id={`reject-form-${driver.id}`}
                        style={{
                          background: '#fef2f2',
                          border: '1px dashed #fca5a5',
                          padding: '1rem',
                          borderRadius: 'var(--radius-sm)',
                          marginBottom: '0.85rem',
                        }}
                      >
                        <label
                          htmlFor={`reject-reason-input-${driver.id}`}
                          style={{ display: 'block', fontSize: '0.78rem', color: '#991b1b', fontWeight: '700', marginBottom: '0.35rem' }}
                        >
                          Provide Reason for Rejection (required, min 5 chars):
                        </label>
                        <input
                          id={`reject-reason-input-${driver.id}`}
                          type="text"
                          value={rejectionReason}
                          onChange={(e) => setRejectionReason(e.target.value)}
                          placeholder="e.g. Commercial fitness certificate expired"
                          style={{
                            width: '100%',
                            padding: '0.55rem 0.85rem',
                            background: '#ffffff',
                            border: '1px solid #fca5a5',
                            borderRadius: 'var(--radius-sm)',
                            color: 'var(--color-text-primary)',
                            fontSize: '0.85rem',
                            marginBottom: '0.65rem',
                          }}
                        />
                        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingDriverId(null);
                              setRejectionReason('');
                            }}
                            className="btn-ghost"
                            style={{ padding: '0.4rem 0.85rem', fontSize: '0.8rem', background: '#ffffff' }}
                          >
                            Cancel
                          </button>
                          <button
                            id={`btn-confirm-reject-${driver.id}`}
                            type="button"
                            disabled={actionInProgress}
                            onClick={() => handleVerifyDriver(driver.id, 'REJECT')}
                            className="btn-primary"
                            style={{
                              padding: '0.4rem 1rem',
                              fontSize: '0.8rem',
                              background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                              boxShadow: '0 2px 8px rgba(220, 38, 38, 0.25)',
                            }}
                          >
                            {actionInProgress ? 'Recording…' : 'Confirm Rejection'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Action Buttons */}
                    {!isRejectingThis && (
                      <div style={{ display: 'flex', gap: '0.65rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        {driver.status !== 'REJECTED' && (
                          <button
                            id={`btn-reject-driver-${driver.id}`}
                            type="button"
                            onClick={() => {
                              setRejectingDriverId(driver.id);
                              setRejectionReason('');
                            }}
                            className="btn-ghost"
                            style={{
                              backgroundColor: '#fef2f2',
                              borderColor: '#fecaca',
                              color: '#b91c1c',
                              padding: '0.45rem 1rem',
                              fontSize: '0.82rem',
                              fontWeight: '700',
                              minHeight: '38px',
                            }}
                          >
                            ✕ Reject Driver
                          </button>
                        )}

                        {driver.status !== 'APPROVED' && (
                          <button
                            id={`btn-approve-driver-${driver.id}`}
                            type="button"
                            disabled={actionInProgress}
                            onClick={() => handleVerifyDriver(driver.id, 'APPROVE')}
                            className="btn-primary"
                            style={{
                              padding: '0.45rem 1.15rem',
                              fontSize: '0.82rem',
                              fontWeight: '700',
                              minHeight: '38px',
                              background: 'linear-gradient(135deg, #10b981, #0d9488)',
                            }}
                          >
                            ✓ Approve Driver Partner
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 3: Ride Monitoring (Read-Only) ──────────────────────── */}
      {activeTab === 'rides' && (
        <div id="admin-section-rides">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              marginBottom: '1.25rem',
            }}
          >
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: '800', margin: 0 }}>
                Platform Ride Monitoring (Read-Only)
              </h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', margin: '0.2rem 0 0 0' }}>
                Safe read-only visibility into live & completed journey lifecycle states across Indore.
              </p>
            </div>

            {/* Status Filter */}
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {['ALL', 'MATCHING', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED'].map((filter) => (
                <button
                  key={filter}
                  id={`filter-ride-${filter.toLowerCase()}`}
                  type="button"
                  onClick={() => {
                    setRideFilter(filter);
                    fetchRidesSummary(filter);
                  }}
                  style={{
                    padding: '0.4rem 0.9rem',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    borderRadius: 'var(--radius-sm)',
                    border: `1px solid ${rideFilter === filter ? '#0d9488' : '#cbd5e1'}`,
                    background: rideFilter === filter ? '#0d9488' : '#ffffff',
                    color: rideFilter === filter ? '#ffffff' : '#475569',
                    cursor: 'pointer',
                  }}
                >
                  {filter}
                </button>
              ))}
            </div>
          </div>

          <div
            style={{
              padding: '0.8rem 1rem',
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.82rem',
              color: '#1e40af',
              fontWeight: '600',
              marginBottom: '1.25rem',
            }}
          >
            🔒 <strong>Read-Only Safety Perimeter:</strong> Operational dispatch mutations, fare overrides, and manual ride completions are strictly prohibited.
          </div>

          {loadingRides ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--color-text-muted)' }}>
              Loading ride records…
            </div>
          ) : rides.length === 0 ? (
            <div className="glass-card" style={{ textAlign: 'center', padding: '3rem 1.5rem', color: 'var(--color-text-muted)' }}>
              <h3>No rides matching filter '{rideFilter}'</h3>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {rides.map((ride) => (
                <div
                  key={ride.id}
                  className="glass-card ride-monitor-item card-interactive"
                  style={{ padding: '1.2rem', borderLeft: '4px solid #0d9488' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: '800',
                          padding: '0.2rem 0.55rem',
                          borderRadius: 'var(--radius-full)',
                          background: ride.vehicleCategory === 'CAB' ? '#eff6ff' : '#f0fdfa',
                          color: ride.vehicleCategory === 'CAB' ? '#1d4ed8' : '#0f766e',
                          border: `1px solid ${ride.vehicleCategory === 'CAB' ? '#bfdbfe' : '#99f6e4'}`,
                        }}
                      >
                        {ride.vehicleCategory}
                      </span>
                      {ride.isTestRide && (
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: '700',
                            padding: '0.2rem 0.5rem',
                            borderRadius: 'var(--radius-full)',
                            background: '#f5f3ff',
                            color: '#6d28d9',
                            border: '1px solid #ddd6fe',
                          }}
                        >
                          🧪 Isolated Test Ride
                        </span>
                      )}
                      <strong style={{ fontSize: '0.92rem', color: 'var(--color-text-primary)' }}>{ride.id}</strong>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                      <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#0f766e', fontFamily: 'var(--font-heading)' }}>
                        ₹{ride.estimatedFare}
                      </div>
                      <span
                        id={`ride-status-${ride.id}`}
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: '800',
                          padding: '0.2rem 0.6rem',
                          borderRadius: 'var(--radius-full)',
                          background:
                            ride.status === 'COMPLETED'
                              ? '#ecfdf5'
                              : ride.status === 'IN_PROGRESS'
                              ? '#f0fdfa'
                              : ride.status === 'ACCEPTED' || ride.status === 'ARRIVING'
                              ? '#fffbeb'
                              : '#eef2ff',
                          color:
                            ride.status === 'COMPLETED'
                              ? '#047857'
                              : ride.status === 'IN_PROGRESS'
                              ? '#0f766e'
                              : ride.status === 'ACCEPTED' || ride.status === 'ARRIVING'
                              ? '#b45309'
                              : '#4338ca',
                          border: `1px solid ${
                            ride.status === 'COMPLETED'
                              ? '#a7f3d0'
                              : ride.status === 'IN_PROGRESS'
                              ? '#99f6e4'
                              : ride.status === 'ACCEPTED' || ride.status === 'ARRIVING'
                              ? '#fde68a'
                              : '#c7d2fe'
                          }`,
                        }}
                      >
                        {ride.status}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.65rem', fontSize: '0.85rem', padding: '0.7rem 0.85rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 'var(--radius-sm)' }}>
                    <div>
                      <span style={{ color: '#047857', fontSize: '0.72rem', fontWeight: '700' }}>📍 PICKUP:</span>{' '}
                      <strong>{ride.pickup?.address}</strong>
                    </div>
                    <div>
                      <span style={{ color: '#1d4ed8', fontSize: '0.72rem', fontWeight: '700' }}>🏁 DESTINATION:</span>{' '}
                      <strong>{ride.destination?.address}</strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 4: Governance Audit Logs ────────────────────────────── */}
      {activeTab === 'audit' && (
        <div id="admin-section-audit">
          <div style={{ marginBottom: '1.25rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: '800', margin: 0 }}>
              Platform Governance Audit Trail
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', margin: '0.2rem 0 0 0' }}>
              Immutable record of administrative decisions with sensitive credentials and personal data automatically redacted.
            </p>
          </div>

          {loadingLogs ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--color-text-muted)' }}>
              Loading audit logs…
            </div>
          ) : auditLogs.length === 0 ? (
            <div className="glass-card" style={{ textAlign: 'center', padding: '3rem 1.5rem', color: 'var(--color-text-muted)' }}>
              <h3>No audit entries recorded</h3>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="glass-card audit-log-item"
                  style={{
                    padding: '1.15rem',
                    borderLeft: log.action.includes('REJECT') || log.action.includes('SUSPEND')
                      ? '4px solid #dc2626'
                      : log.action.includes('APPROVE') || log.action.includes('VERIFY')
                      ? '4px solid #059669'
                      : '4px solid #2563eb',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.45rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.88rem', color: 'var(--color-text-primary)' }}>
                        {log.action}
                      </strong>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          background: '#ecfdf5',
                          color: '#047857',
                          border: '1px solid #a7f3d0',
                          padding: '0.15rem 0.5rem',
                          borderRadius: 'var(--radius-full)',
                          fontWeight: '700',
                        }}
                      >
                        {log.outcome}
                      </span>
                    </div>

                    <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                      {new Date(log.timestamp).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                    </span>
                  </div>

                  <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', lineHeight: 1.45 }}>
                    <div>
                      Actor: <strong style={{ color: 'var(--color-text-primary)' }}>{log.actor?.email || log.actor?.id}</strong> ({log.actor?.role}) • Target:{' '}
                      <strong style={{ color: 'var(--color-text-primary)' }}>{log.targetId}</strong>
                    </div>
                    {log.details?.reason && (
                      <div style={{ marginTop: '0.25rem', color: '#b91c1c', fontWeight: '600' }}>
                        Reason / Detail: <em>"{log.details.reason}"</em>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 5: Regulatory Readiness & Commercial Safety Gates ────── */}
      {activeTab === 'regulatory' && (
        <div id="admin-section-regulatory">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: '800', color: 'var(--color-text-primary)', margin: 0 }}>
                ⚖️ Regulatory Readiness & Commercial Safety Gates
              </h2>
              <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', margin: '0.25rem 0 0 0' }}>
                Pre-application statutory compliance verification, territorial boundaries, and commercial activation locks for Indore & Pithampur.
              </p>
            </div>
            <button
              id="btn-refresh-regulatory"
              type="button"
              onClick={fetchRegulatoryReadinessData}
              disabled={loadingRegulatory}
              className="btn-ghost"
              style={{
                padding: '0.5rem 1rem',
                fontSize: '0.82rem',
                fontWeight: '600',
                cursor: loadingRegulatory ? 'not-allowed' : 'pointer',
              }}
            >
              {loadingRegulatory ? 'Refreshing...' : '🔄 Refresh Status'}
            </button>
          </div>

          {/* Master Governance Verdict Banner */}
          <div
            id="regulatory-verdict-banner"
            style={{
              padding: '1.25rem',
              borderRadius: 'var(--radius-md)',
              background: '#fef2f2',
              border: '1.5px solid #fecaca',
              borderLeft: '5px solid #dc2626',
              marginBottom: '1.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '1.2rem' }}>⛔</span>
                <strong style={{ fontSize: '1rem', color: '#991b1b' }}>
                  {regulatoryReadiness?.overallVerdict || 'STRICTLY NO-GO (PRE-APPLICATION PREPARATION ONLY)'}
                </strong>
              </div>
              <div style={{ display: 'flex', gap: '1rem', fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                <span>Approved Spend: <strong style={{ color: '#047857' }}>₹0.00</strong></span>
                <span>Demo Mode: <strong style={{ color: '#b45309' }}>ACTIVE</strong></span>
              </div>
            </div>
            <p style={{ fontSize: '0.84rem', color: '#7f1d1d', lineHeight: 1.55, margin: 0 }}>
              {regulatoryReadiness?.governanceNotice ||
                'CRITICAL GOVERNANCE DISTINCTION: Software configuration (373/373 passing tests, deterministic fare engine, OTP state machine) does NOT constitute documentary approval or statutory licensing. Commercial operations are strictly prohibited until signed third-party evidence is deposited.'}
            </p>
          </div>

          {/* Service Cards Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
              gap: '1.25rem',
            }}
          >
            {/* Cab Service Card */}
            <div
              id="regulatory-card-cab"
              className="glass-card"
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderTop: '4px solid #dc2626',
                borderRadius: 'var(--radius-md)',
                padding: '1.35rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: '800', margin: 0, color: 'var(--color-text-primary)' }}>
                    🚕 MOVEX Cab (Car)
                  </h3>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>passenger_cab</span>
                </div>
                <span
                  style={{
                    fontSize: '0.72rem',
                    padding: '0.2rem 0.6rem',
                    borderRadius: 'var(--radius-full)',
                    fontWeight: '800',
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#b91c1c',
                  }}
                >
                  COMMERCIAL: DISABLED
                </span>
              </div>

              <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', marginBottom: '1rem', lineHeight: 1.65 }}>
                <div>Booking Authorized: <strong style={{ color: '#b91c1c' }}>FALSE (Gated)</strong></div>
                <div>Driver Dispatch: <strong style={{ color: '#b91c1c' }}>FALSE (Gated)</strong></div>
                <div>
                  Indore–Pithampur Corridor:{' '}
                  <strong style={{ color: '#b91c1c' }}>DISABLED (Section 66/74 MV Act Permit Required)</strong>
                </div>
              </div>

              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.85rem', marginBottom: '0.85rem' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-text-primary)', marginBottom: '0.5rem' }}>
                  Documentary Prerequisites Status:
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.76rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>STA Aggregator License (Form-B):</span>
                    <strong style={{ color: '#b91c1c' }}>NOT SUBMITTED</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Vehicle Contract Carriage Permits:</span>
                    <strong style={{ color: '#b45309' }}>UNVERIFIED (0 of 50)</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>MoRTH Cl. 13(10) Transit Insurance:</span>
                    <strong style={{ color: '#b91c1c' }}>NOT STARTED</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Section 9(5) CGST CA Tax Opinion:</span>
                    <strong style={{ color: '#b91c1c' }}>OPINION REQUIRED</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Operating Hub Physical Lease:</span>
                    <strong style={{ color: '#b91c1c' }}>NOT STARTED</strong>
                  </div>
                </div>
              </div>

              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.85rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-text-secondary)', marginBottom: '0.35rem' }}>
                  Outstanding Pre-Activation Deliverables:
                </div>
                <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.74rem', color: 'var(--color-text-muted)', lineHeight: 1.55 }}>
                  <li>STA Madhya Pradesh Aggregator License (Form-B)</li>
                  <li>50 Commercial Vehicle Contract Carriage Permits verified</li>
                  <li>IRDAI Master Group Passenger Transit Insurance Policy (₹5L/seat)</li>
                  <li>Written Section 9(5) CGST Tax Memo from Chartered Accountant</li>
                  <li>Signed Commercial Lease for Indore Operating Hub</li>
                </ul>
              </div>
            </div>

            {/* Auto Service Card */}
            <div
              id="regulatory-card-auto"
              className="glass-card"
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderTop: '4px solid #dc2626',
                borderRadius: 'var(--radius-md)',
                padding: '1.35rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: '800', margin: 0, color: 'var(--color-text-primary)' }}>
                    🛺 MOVEX Auto-Rickshaw
                  </h3>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>passenger_auto</span>
                </div>
                <span
                  style={{
                    fontSize: '0.72rem',
                    padding: '0.2rem 0.6rem',
                    borderRadius: 'var(--radius-full)',
                    fontWeight: '800',
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#b91c1c',
                  }}
                >
                  COMMERCIAL: DISABLED
                </span>
              </div>

              <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', marginBottom: '1rem', lineHeight: 1.65 }}>
                <div>Booking Authorized: <strong style={{ color: '#b91c1c' }}>FALSE (Gated)</strong></div>
                <div>Driver Dispatch: <strong style={{ color: '#b91c1c' }}>FALSE (Gated)</strong></div>
                <div>
                  Fare Model:{' '}
                  <strong style={{ color: '#b45309' }}>INDICATIVE ESTIMATE ONLY (GPS Non-Payable)</strong>
                </div>
                <div>
                  Inter-District Routes:{' '}
                  <strong style={{ color: '#b91c1c' }}>STRICTLY BLOCKED (RTA MP-09 Territorial Limits)</strong>
                </div>
              </div>

              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.85rem', marginBottom: '0.85rem' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-text-primary)', marginBottom: '0.5rem' }}>
                  Documentary Prerequisites Status:
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.76rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Legal Metrology Meter Calibration:</span>
                    <strong style={{ color: '#b91c1c' }}>UNVERIFIED (Rules 106–112 MPMVR)</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>RTA Notified Fare Calibration:</span>
                    <strong style={{ color: '#b45309' }}>CONFLICT UNRESOLVED</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Indore RTA Auto Contract Permits:</span>
                    <strong style={{ color: '#b45309' }}>UNVERIFIED</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Section 9(5) CGST CA Tax Opinion:</span>
                    <strong style={{ color: '#b91c1c' }}>OPINION REQUIRED</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Operating Hub Physical Lease:</span>
                    <strong style={{ color: '#b91c1c' }}>NOT STARTED</strong>
                  </div>
                </div>
              </div>

              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.85rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-text-secondary)', marginBottom: '0.35rem' }}>
                  Outstanding Pre-Activation Deliverables:
                </div>
                <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.74rem', color: 'var(--color-text-muted)', lineHeight: 1.55 }}>
                  <li>Legal Metrology Fare Meter Calibration Receipts & Seals (Rules 106–112 MPMVR 1994)</li>
                  <li>STA Gazette Recognition of App Fare or Meter-Governed Dispatch Alignment</li>
                  <li>Indore RTA Contract Carriage Auto Permits verified</li>
                  <li>Written Section 9(5) CGST Tax Memo for Auto-Rickshaw Aggregation</li>
                  <li>Physical Vehicle Inspection & Police Verification Windshield QR Stickers</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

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
import { useAuth } from '../hooks/useAuth.js';
import { apiClient } from '../services/apiClient.js';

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
    let isCancelled = false;

    async function initializeAdminDashboard() {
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

        setOverview(overviewRes.data);
        setMetrics(metricsRes.data);
        setDrivers(driversRes.data.drivers || []);
        setRides(ridesRes.data.rides || []);
        setAuditLogs(logsRes.data.logs || []);
        setRegulatoryReadiness(regRes.data);
        setOnboardingApps(onbRes.data?.applications || []);
        setExpiringDocs(expRes.data || []);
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
  }, []);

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
    fetchOverviewData();
    fetchDriversQueue(driverFilter);
    fetchRidesSummary(rideFilter);
    fetchAuditLogsData();
    fetchOnboardingData();
    fetchExpiringData();
  }

  return (
    <div style={{ maxWidth: '1240px', margin: '0 auto', padding: '1.5rem 1rem 3rem 1rem' }}>
      {/* ── Admin Header ────────────────────────────────────────────── */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1.25rem',
          marginBottom: '1.75rem',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          paddingBottom: '1.5rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.4rem', flexWrap: 'wrap' }}>
            <span
              id="admin-role-badge"
              style={{
                background: 'rgba(124, 58, 237, 0.15)',
                color: '#a78bfa',
                border: '1px solid rgba(124, 58, 237, 0.35)',
                padding: '0.2rem 0.65rem',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.75rem',
                fontWeight: '700',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}
            >
              Control Plane
            </span>
            <span style={{ color: 'var(--color-text-faint)' }}>•</span>
            <span
              id="admin-demo-mode-badge"
              style={{
                background: 'rgba(245, 158, 11, 0.15)',
                color: '#fbbf24',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                padding: '0.2rem 0.65rem',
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
              fontSize: 'clamp(1.6rem, 3.5vw, 2.2rem)',
              fontWeight: '800',
              letterSpacing: '-0.02em',
              margin: 0,
            }}
          >
            Admin Dashboard & Governance
          </h1>

          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', marginTop: '0.35rem' }}>
            Welcome, <strong style={{ color: 'var(--color-text-primary)' }}>{user?.name || 'Platform Administrator'}</strong> • Market: <strong style={{ color: '#00c9a7' }}>Indore, MP</strong> • Accounting: <strong style={{ color: 'var(--color-brand-primary)' }}>DEC-001 Trade-Credit</strong>
          </p>
        </div>

        <button
          id="admin-refresh-btn"
          type="button"
          onClick={handleRefreshAll}
          className="btn-ghost"
          style={{ minHeight: '44px', padding: '0.6rem 1.25rem', fontSize: '0.88rem', fontWeight: '600' }}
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
            background: 'rgba(0, 201, 167, 0.12)',
            border: '1px solid rgba(0, 201, 167, 0.35)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--color-brand-secondary)',
            fontSize: '0.9rem',
            marginBottom: '1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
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
            background: 'rgba(255, 80, 80, 0.12)',
            border: '1px solid rgba(255, 80, 80, 0.35)',
            borderRadius: 'var(--radius-md)',
            color: '#ff8080',
            fontSize: '0.9rem',
            marginBottom: '1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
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
          gap: '0.5rem',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          marginBottom: '1.75rem',
          overflowX: 'auto',
          paddingBottom: '0.25rem',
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
                padding: '0.75rem 1.25rem',
                fontSize: '0.88rem',
                fontWeight: '700',
                background: isActive ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
                border: 'none',
                borderBottom: isActive ? '2.5px solid var(--color-brand-primary)' : '2.5px solid transparent',
                borderRadius: 'var(--radius-sm) var(--radius-sm) 0 0',
                color: isActive ? 'var(--color-text-primary)' : 'var(--color-text-muted)',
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
                    padding: '0.15rem 0.45rem',
                    borderRadius: 'var(--radius-full)',
                    background:
                      tab.id === 'regulatory'
                        ? 'rgba(239, 68, 68, 0.2)'
                        : tab.id === 'verification'
                          ? 'rgba(245, 158, 11, 0.2)'
                          : 'rgba(255, 255, 255, 0.1)',
                    color:
                      tab.id === 'regulatory'
                        ? '#ef4444'
                        : tab.id === 'verification'
                          ? '#fbbf24'
                          : 'var(--color-text-muted)',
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
              padding: '0.85rem 1.25rem',
              background: 'rgba(245, 158, 11, 0.08)',
              border: '1px solid rgba(245, 158, 11, 0.25)',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.85rem',
              color: '#fbbf24',
              marginBottom: '1.5rem',
              lineHeight: 1.4,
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
            <div className="glass-card" style={{ padding: '1.25rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                Total Platform Users
              </div>
              <div id="stat-total-users" style={{ fontSize: '2rem', fontWeight: '800', marginTop: '0.25rem', color: 'var(--color-text-primary)' }}>
                {overview?.totalUsers ?? '—'}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '0.2rem' }}>
                Passengers: <strong id="stat-total-passengers">{overview?.passengersCount ?? '—'}</strong> • Drivers: <strong id="stat-total-drivers">{overview?.driversCount ?? '—'}</strong>
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1.25rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                Driver Verification
              </div>
              <div id="stat-drivers-pending" style={{ fontSize: '2rem', fontWeight: '800', marginTop: '0.25rem', color: '#fbbf24' }}>
                {overview?.driverVerification?.pending ?? '—'} Pending
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '0.2rem' }}>
                Approved: <strong id="stat-drivers-approved" style={{ color: '#4ade80' }}>{overview?.driverVerification?.approved ?? '—'}</strong> • Rejected: <strong id="stat-drivers-rejected" style={{ color: '#ff8080' }}>{overview?.driverVerification?.rejected ?? '—'}</strong>
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1.25rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                Driver Availability
              </div>
              <div id="stat-drivers-online" style={{ fontSize: '2rem', fontWeight: '800', marginTop: '0.25rem', color: '#00c9a7' }}>
                {overview?.driverAvailability?.online ?? '—'} Online
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '0.2rem' }}>
                Offline / Standby: <strong id="stat-drivers-offline">{overview?.driverAvailability?.offline ?? '—'}</strong>
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1.25rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                Simulated GMV & Completed Trips
              </div>
              <div id="stat-total-gmv" style={{ fontSize: '2rem', fontWeight: '800', marginTop: '0.25rem', color: 'var(--color-brand-secondary)' }}>
                ₹{metrics?.totalSimulatedGMV ? metrics.totalSimulatedGMV.toLocaleString('en-IN') : '—'}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', marginTop: '0.2rem' }}>
                Completed: <strong id="stat-completed-rides">{overview?.rideLifecycle?.completed ?? '—'}</strong> • Active: <strong id="stat-active-rides">{overview?.rideLifecycle?.inProgress ?? '—'}</strong>
              </div>
            </div>
          </div>

          {/* Operational Breakdown Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
            {/* Category Split */}
            <div className="glass-card" style={{ padding: '1.5rem' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: '700', margin: '0 0 1rem 0' }}>
                🚕 Stage 1 Service Breakdown (Indore)
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.35rem' }}>
                    <span>Cab Service (Sedan / Hatchback)</span>
                    <strong>{metrics?.categoryBreakdown?.CAB?.requests || 52} requests ({metrics?.categoryBreakdown?.CAB?.percentage || 60.5}%)</strong>
                  </div>
                  <div style={{ width: '100%', height: '8px', background: 'rgba(255, 255, 255, 0.08)', borderRadius: 'var(--radius-full)', overflow: 'hidden' }}>
                    <div style={{ width: '60.5%', height: '100%', background: 'var(--color-brand-primary)' }} />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.35rem' }}>
                    <span>Auto Rickshaw (3-Wheeler)</span>
                    <strong>{metrics?.categoryBreakdown?.AUTO?.requests || 34} requests ({metrics?.categoryBreakdown?.AUTO?.percentage || 39.5}%)</strong>
                  </div>
                  <div style={{ width: '100%', height: '8px', background: 'rgba(255, 255, 255, 0.08)', borderRadius: 'var(--radius-full)', overflow: 'hidden' }}>
                    <div style={{ width: '39.5%', height: '100%', background: '#00c9a7' }} />
                  </div>
                </div>

                <div style={{ marginTop: '0.5rem', padding: '0.65rem 0.85rem', background: 'rgba(255, 255, 255, 0.02)', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                  ⏳ <strong>Coming Soon in Later Stages:</strong> Bike Taxi, E-Rickshaw, and Mini Truck categories are gated and currently inactive in Indore Stage 1.
                </div>
              </div>
            </div>

            {/* Performance & Quality Indicators */}
            <div className="glass-card" style={{ padding: '1.5rem' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: '700', margin: '0 0 1rem 0' }}>
                ⚡ Operational Performance & Compliance
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', fontSize: '0.88rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.06)' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Ride Completion Rate</span>
                  <strong style={{ color: '#4ade80' }}>{metrics?.rideCompletionRate ?? 94.7}%</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.06)' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Average Driver Partner Rating</span>
                  <strong style={{ color: '#fbbf24' }}>★ {metrics?.averageDriverRating ?? 4.88} / 5.0</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.06)' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Average Estimated Trip Fare</span>
                  <strong>₹{metrics?.averageTripFare ?? 164.2}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.06)' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Average Dispatch Acceptance Time</span>
                  <strong>{metrics?.averageDriverAcceptanceTimeSec ?? 12.4}s</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Platform Surge Pricing</span>
                  <strong style={{ color: '#00c9a7' }}>0.0% (Zero Surge Guaranteed)</strong>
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
                  borderColor: expiringDocs.length > 0 ? 'rgba(245, 158, 11, 0.4)' : 'rgba(255, 255, 255, 0.1)',
                  color: expiringDocs.length > 0 ? '#fbbf24' : 'var(--color-text-secondary)',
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
                  borderColor: 'rgba(239, 68, 68, 0.4)',
                  color: '#ef4444',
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
                border: '1px solid rgba(245, 158, 11, 0.35)',
                background: 'rgba(245, 158, 11, 0.05)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: '700', color: '#fbbf24', margin: 0 }}>
                  ⚠️ Documents Expiring Within 30 Days ({expiringDocs.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowExpiringView(false)}
                  style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>

              {expiringDocs.length === 0 ? (
                <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', margin: 0 }}>
                  No approved drivers have documents expiring in the next 30 days.
                </p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', color: 'var(--color-text-muted)' }}>
                        <th style={{ padding: '0.5rem' }}>Driver</th>
                        <th style={{ padding: '0.5rem' }}>Phone</th>
                        <th style={{ padding: '0.5rem' }}>Vehicle</th>
                        <th style={{ padding: '0.5rem' }}>Service</th>
                        <th style={{ padding: '0.5rem' }}>Document</th>
                        <th style={{ padding: '0.5rem' }}>Expiry</th>
                        <th style={{ padding: '0.5rem' }}>Days Left</th>
                      </tr>
                    </thead>
                    <tbody>
                      {expiringDocs.map((doc, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                          <td style={{ padding: '0.5rem', fontWeight: '600' }}>{doc.driverName}</td>
                          <td style={{ padding: '0.5rem' }}>{doc.driverPhone}</td>
                          <td style={{ padding: '0.5rem', fontFamily: 'monospace' }}>{doc.vehicleNumber}</td>
                          <td style={{ padding: '0.5rem' }}>{doc.serviceCategory}</td>
                          <td style={{ padding: '0.5rem' }}>{doc.documentLabel}</td>
                          <td style={{ padding: '0.5rem' }}>{new Date(doc.expiryDate).toLocaleDateString('en-IN')}</td>
                          <td style={{ padding: '0.5rem', fontWeight: '700', color: doc.daysRemaining <= 7 ? '#ef4444' : '#fbbf24' }}>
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
              padding: '1rem',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '1rem',
              alignItems: 'center',
              marginBottom: '1.5rem',
            }}
          >
            {/* Service Category Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>Service:</span>
              <select
                id="select-onboarding-service-filter"
                value={onboardingFilterService}
                onChange={(e) => setOnboardingFilterService(e.target.value)}
                style={{
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--color-text-primary)',
                  padding: '0.35rem 0.6rem',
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
                    background: onboardingFilterStatus === st ? 'var(--color-brand-primary)' : 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    borderRadius: 'var(--radius-sm)',
                    color: onboardingFilterStatus === st ? '#fff' : 'var(--color-text-muted)',
                    padding: '0.3rem 0.6rem',
                    fontSize: '0.78rem',
                    fontWeight: '600',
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
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--color-text-primary)',
                  padding: '0.35rem 0.75rem',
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
                    const statusColor =
                      app.status === 'APPROVED' ? '#4ade80' :
                      app.status === 'REJECTED' || app.status === 'SUSPENDED' ? '#ef4444' :
                      app.status === 'UNDER_ADMIN_REVIEW' || app.status === 'UNDER_REVIEW' ? '#38bdf8' :
                      app.status === 'DOCUMENTS_PENDING' ? '#f97316' :
                      app.status === 'EXPIRED' ? '#dc2626' : '#fbbf24';

                    const serviceDisplay = app.serviceCategories && app.serviceCategories.length > 0
                      ? app.serviceCategories.map((s) => s.replace(/_/g, ' ')).join(', ')
                      : (app.serviceCategory === 'passenger_cab' ? 'Cab (4-Seater)' : app.serviceCategory === 'passenger_auto' ? 'Auto-Rickshaw' : app.serviceCategory);

                    return (
                      <div
                        key={app.id}
                        id={`app-card-${app.id}`}
                        onClick={() => setSelectedApp(app)}
                        className="glass-card"
                        style={{
                          padding: '1rem',
                          cursor: 'pointer',
                          border: isSelected ? '2px solid var(--color-brand-primary)' : '1px solid rgba(255, 255, 255, 0.08)',
                          background: isSelected ? 'rgba(255, 255, 255, 0.06)' : undefined,
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.4rem' }}>
                          <div>
                            <div style={{ fontWeight: '700', fontSize: '0.95rem' }}>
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
                              background: `${statusColor}20`,
                              color: statusColor,
                              border: `1px solid ${statusColor}40`,
                            }}
                          >
                            {app.status} (v{app.submissionVersion})
                          </span>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid rgba(255, 255, 255, 0.05)' }}>
                          <span style={{ color: 'var(--color-text-muted)' }}>
                            🚗 {serviceDisplay} • <strong style={{ color: 'var(--color-text-primary)', fontFamily: 'monospace' }}>{app.vehicleNumber}</strong>
                          </span>

                          <span style={{ color: app.complianceSummary?.isCompliant ? '#4ade80' : '#fbbf24', fontSize: '0.75rem', fontWeight: '600' }}>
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
              <div className="glass-card" style={{ padding: '1.25rem', height: 'fit-content' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                  <div>
                    <h3 style={{ fontSize: '1.15rem', fontWeight: '800', margin: 0 }}>
                      Reviewing: {selectedApp.driverDetails?.fullName}
                    </h3>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                      Application ID: <span style={{ fontFamily: 'monospace' }}>{selectedApp.id}</span> • Territory: Indore Agglomeration
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedApp(null)}
                    style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', fontSize: '1.1rem' }}
                  >
                    ✕
                  </button>
                </div>

                {/* Driver / Vehicle Metadata */}
                <div
                  style={{
                    background: 'rgba(255, 255, 255, 0.03)',
                    padding: '0.85rem',
                    borderRadius: 'var(--radius-sm)',
                    marginBottom: '1rem',
                    fontSize: '0.82rem',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '0.5rem',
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
                      <span style={{ color: '#38bdf8' }}>{selectedApp.assignedReviewer.name || selectedApp.assignedReviewer.email}</span>
                    ) : (
                      <button
                        type="button"
                        id="btn-assign-self-reviewer"
                        disabled={actionInProgress}
                        onClick={() => handleAssignReviewer(selectedApp.id)}
                        style={{
                          background: 'rgba(56, 189, 248, 0.15)',
                          border: '1px solid rgba(56, 189, 248, 0.4)',
                          color: '#38bdf8',
                          padding: '0.15rem 0.5rem',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                        }}
                      >
                        Assign Self
                      </button>
                    )}
                  </div>
                </div>

                {/* Applied Services & Multi-Category Review */}
                <div style={{ marginBottom: '1.25rem', padding: '0.85rem', background: 'rgba(255, 255, 255, 0.02)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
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
                            padding: '0.55rem 0.75rem',
                            background: 'rgba(0, 0, 0, 0.2)',
                            borderRadius: 'var(--radius-sm)',
                            border: isApproved ? '1px solid rgba(74, 222, 128, 0.3)' : isRejected ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid rgba(255, 255, 255, 0.06)',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: '700', fontSize: '0.85rem' }}>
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
                                padding: '0.15rem 0.45rem',
                                borderRadius: 'var(--radius-full)',
                                background: isApproved ? 'rgba(74, 222, 128, 0.15)' : isRejected ? 'rgba(239, 68, 68, 0.15)' : 'rgba(251, 191, 36, 0.15)',
                                color: isApproved ? '#4ade80' : isRejected ? '#ef4444' : '#fbbf24',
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
                                      background: 'rgba(74, 222, 128, 0.15)',
                                      border: '1px solid rgba(74, 222, 128, 0.35)',
                                      color: '#4ade80',
                                      padding: '0.2rem 0.5rem',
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
                                      background: 'rgba(239, 68, 68, 0.15)',
                                      border: '1px solid rgba(239, 68, 68, 0.35)',
                                      color: '#ef4444',
                                      padding: '0.2rem 0.5rem',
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
                    <span style={{ fontSize: '0.78rem', color: selectedApp.complianceSummary?.isCompliant ? '#4ade80' : '#fbbf24' }}>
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
                            background: 'rgba(255, 255, 255, 0.02)',
                            border: isDocVerified ? '1px solid rgba(74, 222, 128, 0.25)' : isDocRejected ? '1px solid rgba(239, 68, 68, 0.25)' : '1px solid rgba(255, 255, 255, 0.08)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '0.75rem',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.35rem' }}>
                            <div>
                              <div style={{ fontWeight: '700', fontSize: '0.85rem' }}>{doc.label || key}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                                Ref: <span style={{ fontFamily: 'monospace', color: 'var(--color-text-primary)' }}>{doc.documentNumber}</span> • Auth: {doc.issuingAuthority || 'RTO MP'}
                              </div>
                            </div>

                            <span
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: '700',
                                padding: '0.15rem 0.45rem',
                                borderRadius: 'var(--radius-full)',
                                background: isDocVerified ? 'rgba(74, 222, 128, 0.15)' : isDocRejected ? 'rgba(239, 68, 68, 0.15)' : 'rgba(251, 191, 36, 0.15)',
                                color: isDocVerified ? '#4ade80' : isDocRejected ? '#ef4444' : '#fbbf24',
                              }}
                            >
                              {doc.verificationStatus}
                            </span>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginTop: '0.25rem' }}>
                            <span>
                              Expiry: {doc.expiryDate ? new Date(doc.expiryDate).toLocaleDateString('en-IN') : 'Non-expiring'}
                              {isDocExpired && <strong style={{ color: '#ef4444', marginLeft: '0.4rem' }}>[EXPIRED]</strong>}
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
                                    background: 'rgba(74, 222, 128, 0.15)',
                                    border: '1px solid rgba(74, 222, 128, 0.35)',
                                    color: '#4ade80',
                                    padding: '0.2rem 0.55rem',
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
                                    background: 'rgba(239, 68, 68, 0.15)',
                                    border: '1px solid rgba(239, 68, 68, 0.35)',
                                    color: '#ef4444',
                                    padding: '0.2rem 0.55rem',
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
                            <div style={{ marginTop: '0.5rem', padding: '0.5rem', background: 'rgba(239, 68, 68, 0.08)', borderRadius: 'var(--radius-sm)' }}>
                              <input
                                type="text"
                                placeholder="Rejection reason (min 5 chars)..."
                                value={docRejectReason}
                                onChange={(e) => setDocRejectReason(e.target.value)}
                                style={{
                                  width: '100%',
                                  background: 'rgba(0, 0, 0, 0.3)',
                                  border: '1px solid rgba(239, 68, 68, 0.4)',
                                  borderRadius: 'var(--radius-sm)',
                                  color: '#fff',
                                  padding: '0.3rem 0.5rem',
                                  fontSize: '0.78rem',
                                  marginBottom: '0.4rem',
                                }}
                              />
                              <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                                <button
                                  type="button"
                                  onClick={() => setRejectingDocKey(null)}
                                  className="btn-ghost"
                                  style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem' }}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  id={`btn-confirm-reject-doc-${key}`}
                                  disabled={actionInProgress}
                                  onClick={() => handleReviewDocument(selectedApp.id, key, 'REJECT')}
                                  style={{
                                    background: '#ef4444',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: 'var(--radius-sm)',
                                    padding: '0.2rem 0.6rem',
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
                    background: 'rgba(255, 255, 255, 0.04)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                  }}
                >
                  <div style={{ fontSize: '0.85rem', fontWeight: '700', marginBottom: '0.5rem' }}>
                    Application Final Decision & Governance
                  </div>

                  {selectedApp.status === 'SUSPENDED' && (
                    <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: 'var(--radius-sm)', padding: '0.6rem 0.8rem', color: '#ef4444', fontSize: '0.82rem', marginBottom: '0.75rem' }}>
                      <strong>⛔ DRIVER ONBOARDING SUSPENDED</strong>
                      {selectedApp.suspensionReason && <div>Reason: {selectedApp.suspensionReason}</div>}
                      {selectedApp.suspendedAt && <div style={{ fontSize: '0.75rem', opacity: 0.8 }}>Suspended on: {new Date(selectedApp.suspendedAt).toLocaleString('en-IN')}</div>}
                    </div>
                  )}

                  {selectedApp.status === 'REJECTED' && (
                    <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: 'var(--radius-sm)', padding: '0.6rem 0.8rem', color: '#ef4444', fontSize: '0.82rem', marginBottom: '0.75rem' }}>
                      <strong>✕ APPLICATION REJECTED</strong>
                      {selectedApp.rejectionReason && <div>Reason: {selectedApp.rejectionReason}</div>}
                    </div>
                  )}

                  {selectedApp.status === 'DOCUMENTS_PENDING' && (
                    <div style={{ background: 'rgba(249, 115, 22, 0.1)', border: '1px solid rgba(249, 115, 22, 0.3)', borderRadius: 'var(--radius-sm)', padding: '0.6rem 0.8rem', color: '#f97316', fontSize: '0.82rem', marginBottom: '0.75rem' }}>
                      <strong>⚠️ ADDITIONAL DOCUMENTS PENDING</strong>
                      <div>Driver notified to upload requested statutory documentation.</div>
                    </div>
                  )}

                  {selectedApp.status === 'APPROVED' ? (
                    <div style={{ color: '#4ade80', fontSize: '0.82rem', fontWeight: '600', marginBottom: '0.75rem' }}>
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
                          background: selectedApp.complianceSummary?.isCompliant ? 'linear-gradient(135deg, #00c9a7, #00a887)' : 'rgba(255, 255, 255, 0.1)',
                          cursor: selectedApp.complianceSummary?.isCompliant ? 'pointer' : 'not-allowed',
                          padding: '0.45rem 1.15rem',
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
                          borderColor: 'rgba(239, 68, 68, 0.4)',
                          color: '#ef4444',
                          padding: '0.45rem 1rem',
                          fontSize: '0.82rem',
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
                        borderColor: 'rgba(249, 115, 22, 0.4)',
                        color: '#f97316',
                        padding: '0.45rem 1rem',
                        fontSize: '0.82rem',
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
                          borderColor: 'rgba(220, 38, 38, 0.4)',
                          color: '#dc2626',
                          padding: '0.45rem 1rem',
                          fontSize: '0.82rem',
                        }}
                      >
                        ⛔ Suspend Driver
                      </button>
                    )}
                  </div>

                  {/* Reject Modal / Inline Form */}
                  {showAppRejectModal && (
                    <div style={{ marginTop: '0.75rem', padding: '0.75rem', background: 'rgba(239, 68, 68, 0.08)', borderRadius: 'var(--radius-sm)' }}>
                      <label style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', display: 'block', marginBottom: '0.3rem' }}>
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
                          background: 'rgba(0, 0, 0, 0.3)',
                          border: '1px solid rgba(239, 68, 68, 0.4)',
                          borderRadius: 'var(--radius-sm)',
                          color: '#fff',
                          padding: '0.4rem',
                          fontSize: '0.8rem',
                          marginBottom: '0.4rem',
                        }}
                      />
                      <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          onClick={() => setShowAppRejectModal(false)}
                          className="btn-ghost"
                          style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          id="btn-confirm-reject-onboarding-app"
                          disabled={actionInProgress}
                          onClick={() => handleReviewApplication(selectedApp.id, 'REJECT')}
                          style={{
                            background: '#ef4444',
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
                    <div style={{ marginTop: '0.75rem', padding: '0.75rem', background: 'rgba(249, 115, 22, 0.08)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(249, 115, 22, 0.3)' }}>
                      <label style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', display: 'block', marginBottom: '0.3rem' }}>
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
                          background: 'rgba(0, 0, 0, 0.3)',
                          border: '1px solid rgba(249, 115, 22, 0.4)',
                          borderRadius: 'var(--radius-sm)',
                          color: '#fff',
                          padding: '0.4rem',
                          fontSize: '0.8rem',
                          marginBottom: '0.4rem',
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
                          style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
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
                            background: '#f97316',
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
                    <div style={{ marginTop: '0.75rem', padding: '0.75rem', background: 'rgba(239, 68, 68, 0.08)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
                      <label style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', display: 'block', marginBottom: '0.3rem' }}>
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
                          background: 'rgba(0, 0, 0, 0.3)',
                          border: '1px solid rgba(239, 68, 68, 0.4)',
                          borderRadius: 'var(--radius-sm)',
                          color: '#fff',
                          padding: '0.4rem',
                          fontSize: '0.8rem',
                          marginBottom: '0.4rem',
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
                          style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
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
                            background: '#ef4444',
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
                    padding: '0.35rem 0.85rem',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--color-brand-border)',
                    background: driverFilter === filter ? 'var(--color-brand-primary)' : 'rgba(255, 255, 255, 0.04)',
                    color: driverFilter === filter ? '#fff' : 'var(--color-text-muted)',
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
                    className="glass-card driver-verify-card"
                    style={{
                      padding: '1.35rem',
                      border: isApproved
                        ? '1px solid rgba(34, 197, 94, 0.35)'
                        : isRejected
                        ? '1px solid rgba(255, 80, 80, 0.35)'
                        : '1px solid rgba(245, 158, 11, 0.35)',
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
                          <h3 id={`driver-name-${driver.id}`} style={{ fontSize: '1.1rem', fontWeight: '800', margin: 0 }}>
                            {driver.name}
                          </h3>
                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: '700',
                              padding: '0.2rem 0.55rem',
                              borderRadius: 'var(--radius-sm)',
                              background: driver.vehicleCategory === 'CAB' ? 'rgba(37, 99, 235, 0.15)' : 'rgba(0, 201, 167, 0.15)',
                              color: driver.vehicleCategory === 'CAB' ? '#60a5fa' : '#00c9a7',
                            }}
                          >
                            {driver.vehicleCategory} Class
                          </span>
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                          Phone: <strong>{driver.phone}</strong> • City: <strong>{driver.city}</strong> • Experience: <strong>{driver.experienceYears} Years</strong>
                        </div>
                      </div>

                      {/* Status Badge */}
                      <span
                        id={`driver-verify-status-${driver.id}`}
                        style={{
                          fontSize: '0.76rem',
                          fontWeight: '800',
                          padding: '0.25rem 0.75rem',
                          borderRadius: 'var(--radius-full)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          background: isApproved
                            ? 'rgba(34, 197, 94, 0.15)'
                            : isRejected
                            ? 'rgba(255, 80, 80, 0.15)'
                            : 'rgba(245, 158, 11, 0.15)',
                          color: isApproved ? '#4ade80' : isRejected ? '#ff8080' : '#fbbf24',
                          border: `1px solid ${
                            isApproved
                              ? 'rgba(34, 197, 94, 0.35)'
                              : isRejected
                              ? 'rgba(255, 80, 80, 0.35)'
                              : 'rgba(245, 158, 11, 0.35)'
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
                        padding: '0.75rem 1rem',
                        background: 'rgba(255, 255, 255, 0.02)',
                        borderRadius: 'var(--radius-sm)',
                        fontSize: '0.82rem',
                        marginBottom: '0.85rem',
                      }}
                    >
                      <div>
                        <span style={{ color: 'var(--color-text-muted)' }}>Vehicle Plate:</span>{' '}
                        <strong style={{ color: 'var(--color-brand-primary)' }}>{driver.vehicleNumber}</strong>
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
                          color: '#fbbf24',
                          background: 'rgba(245, 158, 11, 0.08)',
                          padding: '0.5rem 0.85rem',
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
                          color: '#ff8080',
                          background: 'rgba(255, 80, 80, 0.08)',
                          padding: '0.5rem 0.85rem',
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
                          background: 'rgba(255, 80, 80, 0.05)',
                          border: '1px dashed rgba(255, 80, 80, 0.35)',
                          padding: '1rem',
                          borderRadius: 'var(--radius-sm)',
                          marginBottom: '0.85rem',
                        }}
                      >
                        <label
                          htmlFor={`reject-reason-input-${driver.id}`}
                          style={{ display: 'block', fontSize: '0.78rem', color: '#ff8080', fontWeight: '700', marginBottom: '0.35rem' }}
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
                            style={{ padding: '0.4rem 0.85rem', fontSize: '0.8rem' }}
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
                              background: 'linear-gradient(135deg, #ff5050, #d93838)',
                              boxShadow: '0 2px 8px rgba(255, 80, 80, 0.3)',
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
                              borderColor: 'rgba(255, 80, 80, 0.3)',
                              color: '#ff8080',
                              padding: '0.45rem 1rem',
                              fontSize: '0.82rem',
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
                              minHeight: '38px',
                              background: 'linear-gradient(135deg, #00c9a7, #00a887)',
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
                    padding: '0.35rem 0.85rem',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--color-brand-border)',
                    background: rideFilter === filter ? 'var(--color-brand-primary)' : 'rgba(255, 255, 255, 0.04)',
                    color: rideFilter === filter ? '#fff' : 'var(--color-text-muted)',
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
              padding: '0.75rem 1rem',
              background: 'rgba(59, 130, 246, 0.08)',
              border: '1px solid rgba(59, 130, 246, 0.25)',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.82rem',
              color: '#93c5fd',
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
                  className="glass-card ride-monitor-item"
                  style={{ padding: '1.15rem' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: '800',
                          padding: '0.15rem 0.5rem',
                          borderRadius: 'var(--radius-sm)',
                          background: ride.vehicleCategory === 'CAB' ? 'rgba(37, 99, 235, 0.15)' : 'rgba(0, 201, 167, 0.15)',
                          color: ride.vehicleCategory === 'CAB' ? '#60a5fa' : '#00c9a7',
                        }}
                      >
                        {ride.vehicleCategory}
                      </span>
                      {ride.isTestRide && (
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: '700',
                            padding: '0.15rem 0.45rem',
                            borderRadius: 'var(--radius-sm)',
                            background: 'rgba(108, 99, 255, 0.2)',
                            color: '#a78bfa',
                          }}
                        >
                          🧪 Isolated Test Ride
                        </span>
                      )}
                      <strong style={{ fontSize: '0.92rem' }}>{ride.id}</strong>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                      <div style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--color-brand-secondary)', fontFamily: 'var(--font-heading)' }}>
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
                              ? 'rgba(34, 197, 94, 0.15)'
                              : ride.status === 'IN_PROGRESS'
                              ? 'rgba(0, 201, 167, 0.15)'
                              : ride.status === 'ACCEPTED' || ride.status === 'ARRIVING'
                              ? 'rgba(245, 158, 11, 0.15)'
                              : 'rgba(99, 102, 241, 0.15)',
                          color:
                            ride.status === 'COMPLETED'
                              ? '#4ade80'
                              : ride.status === 'IN_PROGRESS'
                              ? '#00c9a7'
                              : ride.status === 'ACCEPTED' || ride.status === 'ARRIVING'
                              ? '#fbbf24'
                              : '#818cf8',
                        }}
                      >
                        {ride.status}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.65rem', fontSize: '0.85rem' }}>
                    <div>
                      <span style={{ color: '#4ade80', fontSize: '0.72rem', fontWeight: '700' }}>📍 PICKUP:</span>{' '}
                      <strong>{ride.pickup?.address}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--color-brand-primary)', fontSize: '0.72rem', fontWeight: '700' }}>🏁 DESTINATION:</span>{' '}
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
                    borderLeft: log.action.includes('REJECT')
                      ? '3px solid #ff5050'
                      : log.action.includes('APPROVE')
                      ? '3px solid #00c9a7'
                      : '3px solid var(--color-brand-primary)',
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
                          background: 'rgba(34, 197, 94, 0.15)',
                          color: '#4ade80',
                          padding: '0.15rem 0.45rem',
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
                      <div style={{ marginTop: '0.2rem', color: '#ff8080' }}>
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
              style={{
                padding: '0.5rem 1rem',
                fontSize: '0.82rem',
                fontWeight: '600',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--color-text-primary)',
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
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1.5px solid rgba(239, 68, 68, 0.4)',
              marginBottom: '1.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '1.2rem' }}>⛔</span>
                <strong style={{ fontSize: '1rem', color: '#f87171' }}>
                  {regulatoryReadiness?.overallVerdict || 'STRICTLY NO-GO (PRE-APPLICATION PREPARATION ONLY)'}
                </strong>
              </div>
              <div style={{ display: 'flex', gap: '1rem', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                <span>Approved Spend: <strong style={{ color: '#4ade80' }}>₹0.00</strong></span>
                <span>Demo Mode: <strong style={{ color: '#fbbf24' }}>ACTIVE</strong></span>
              </div>
            </div>
            <p style={{ fontSize: '0.82rem', color: '#fca5a5', lineHeight: 1.5, margin: 0 }}>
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
              style={{
                background: 'var(--color-surface)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: 'var(--radius-md)',
                padding: '1.25rem',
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
                    padding: '0.2rem 0.55rem',
                    borderRadius: 'var(--radius-full)',
                    fontWeight: '800',
                    background: 'rgba(239, 68, 68, 0.2)',
                    color: '#f87171',
                  }}
                >
                  COMMERCIAL: DISABLED
                </span>
              </div>

              <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginBottom: '1rem', lineHeight: 1.6 }}>
                <div>Booking Authorized: <strong style={{ color: '#f87171' }}>FALSE (Gated)</strong></div>
                <div>Driver Dispatch: <strong style={{ color: '#f87171' }}>FALSE (Gated)</strong></div>
                <div>
                  Indore–Pithampur Corridor:{' '}
                  <strong style={{ color: '#f87171' }}>DISABLED (Section 66/74 MV Act Permit Required)</strong>
                </div>
              </div>

              <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '0.75rem', marginBottom: '0.75rem' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-text-primary)', marginBottom: '0.5rem' }}>
                  Documentary Prerequisites Status:
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>STA Aggregator License (Form-B):</span>
                    <strong style={{ color: '#f87171' }}>NOT SUBMITTED</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Vehicle Contract Carriage Permits:</span>
                    <strong style={{ color: '#fbbf24' }}>UNVERIFIED (0 of 50)</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>MoRTH Cl. 13(10) Transit Insurance:</span>
                    <strong style={{ color: '#f87171' }}>NOT STARTED</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Section 9(5) CGST CA Tax Opinion:</span>
                    <strong style={{ color: '#f87171' }}>OPINION REQUIRED</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Operating Hub Physical Lease:</span>
                    <strong style={{ color: '#f87171' }}>NOT STARTED</strong>
                  </div>
                </div>
              </div>

              <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '0.75rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-text-muted)', marginBottom: '0.35rem' }}>
                  Outstanding Pre-Activation Deliverables:
                </div>
                <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.72rem', color: 'var(--color-text-muted)', lineHeight: 1.45 }}>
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
              style={{
                background: 'var(--color-surface)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: 'var(--radius-md)',
                padding: '1.25rem',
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
                    padding: '0.2rem 0.55rem',
                    borderRadius: 'var(--radius-full)',
                    fontWeight: '800',
                    background: 'rgba(239, 68, 68, 0.2)',
                    color: '#f87171',
                  }}
                >
                  COMMERCIAL: DISABLED
                </span>
              </div>

              <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginBottom: '1rem', lineHeight: 1.6 }}>
                <div>Booking Authorized: <strong style={{ color: '#f87171' }}>FALSE (Gated)</strong></div>
                <div>Driver Dispatch: <strong style={{ color: '#f87171' }}>FALSE (Gated)</strong></div>
                <div>
                  Fare Model:{' '}
                  <strong style={{ color: '#fbbf24' }}>INDICATIVE ESTIMATE ONLY (GPS Non-Payable)</strong>
                </div>
                <div>
                  Inter-District Routes:{' '}
                  <strong style={{ color: '#ef4444' }}>STRICTLY BLOCKED (RTA MP-09 Territorial Limits)</strong>
                </div>
              </div>

              <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '0.75rem', marginBottom: '0.75rem' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-text-primary)', marginBottom: '0.5rem' }}>
                  Documentary Prerequisites Status:
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Legal Metrology Meter Calibration:</span>
                    <strong style={{ color: '#f87171' }}>UNVERIFIED (Rules 106–112 MPMVR)</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>RTA Notified Fare Calibration:</span>
                    <strong style={{ color: '#fbbf24' }}>CONFLICT UNRESOLVED</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Indore RTA Auto Contract Permits:</span>
                    <strong style={{ color: '#fbbf24' }}>UNVERIFIED</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Section 9(5) CGST CA Tax Opinion:</span>
                    <strong style={{ color: '#f87171' }}>OPINION REQUIRED</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Operating Hub Physical Lease:</span>
                    <strong style={{ color: '#f87171' }}>NOT STARTED</strong>
                  </div>
                </div>
              </div>

              <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '0.75rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-text-muted)', marginBottom: '0.35rem' }}>
                  Outstanding Pre-Activation Deliverables:
                </div>
                <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.72rem', color: 'var(--color-text-muted)', lineHeight: 1.45 }}>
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

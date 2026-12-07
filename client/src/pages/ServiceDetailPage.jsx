/**
 * MOVEX — Non-Transactional Service Details Page (/services/:serviceSlug)
 *
 * Displays structured informational details for any of the 14 MOVEX services.
 * Strictly enforces controlled availability:
 *  - Syncs service metadata from GET /api/services/:serviceId (fails closed on fallback).
 *  - Never displays LIVE, BOOK NOW, commercial fare guarantees, or invented launch dates.
 *  - Phase A (Car / Cab & Auto-Rickshaw): provides link to restricted synthetic demo planner ONLY.
 *  - Phases B–E (all 12 Coming Soon services): strictly non-transactional info view with zero booking forms.
 */

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiClient } from '../services/apiClient.js';
import { usePublicConfig } from '../context/PublicConfigContext.jsx';
import {
  DEFAULT_SERVICES_CATALOGUE,
  findServiceBySlugOrId,
  getAvailabilityBadgeStyle,
} from '../config/serviceCatalogue.js';

function ServiceDetailPage() {
  const { demoMode, commercial } = usePublicConfig();
  const { serviceSlug } = useParams();
  const localMatch = findServiceBySlugOrId(serviceSlug);
  const [remoteResult, setRemoteResult] = useState({
    slug: null,
    data: null,
    notFound: false,
  });

  useEffect(() => {
    let active = true;

    async function fetchDetail() {
      try {
        const res = await apiClient.services.getById(serviceSlug);
        if (active && res?.data?.id) {
          setRemoteResult({ slug: serviceSlug, data: res.data, notFound: false });
        }
      } catch (err) {
        if (active && err?.status === 404) {
          setRemoteResult({ slug: serviceSlug, data: null, notFound: true });
        }
      }
    }

    if (serviceSlug) {
      fetchDetail();
    }

    return () => {
      active = false;
    };
  }, [serviceSlug]);

  const matchedRemote = remoteResult.slug === serviceSlug ? remoteResult : null;
  const service = localMatch
    ? {
        ...localMatch,
        ...(matchedRemote?.data
          ? {
              name: matchedRemote.data.name || localMatch.name,
              icon: matchedRemote.data.icon || localMatch.icon,
              shortDescription: matchedRemote.data.shortDescription || localMatch.shortDescription,
              capacityDescription: matchedRemote.data.capacityDescription || localMatch.capacityDescription,
              vehicleCategory: matchedRemote.data.vehicleCategory || localMatch.vehicleCategory,
            }
          : {}),
      }
    : matchedRemote?.data;
  const notFound = !service && (matchedRemote?.notFound || !localMatch);

  if (notFound || !service) {
    return (
      <div style={{ maxWidth: '720px', margin: '4rem auto', padding: '2rem 1.25rem', textAlign: 'center' }}>
        <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.75rem', fontWeight: '800', marginBottom: '0.75rem' }}>
          Service Not Found
        </h1>
        <p style={{ color: 'var(--color-text-secondary)', marginBottom: '1.5rem' }}>
          The requested MOVEX service identifier could not be found in the 14-service catalogue.
        </p>
        <Link
          to="/services"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: '44px',
            padding: '0.65rem 1.25rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--color-brand-primary)',
            color: '#ffffff',
            fontWeight: '700',
            textDecoration: 'none',
          }}
        >
          ← Back to All 14 Services
        </Link>
      </div>
    );
  }

  const badgeStyle = getAvailabilityBadgeStyle(service.availabilityLabel);
  const isRestrictedDemo = service.restrictedSyntheticDemoEnabled === true;
  const relatedServices = DEFAULT_SERVICES_CATALOGUE.filter(
    (s) => s.category === service.category && s.id !== service.id,
  ).slice(0, 3);

  return (
    <div style={{ backgroundColor: 'var(--color-bg-canvas)', minHeight: '100vh', padding: '2rem 1.25rem 4rem' }}>
      <div style={{ maxWidth: '960px', margin: '0 auto' }}>
        {/* Breadcrumb Navigation */}
        <nav aria-label="Breadcrumb" style={{ marginBottom: '1.5rem', fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
          <Link to="/" style={{ color: 'var(--color-brand-primary)', textDecoration: 'none', fontWeight: '600' }}>
            Home
          </Link>
          <span style={{ margin: '0 0.5rem' }}>/</span>
          <Link to="/services" style={{ color: 'var(--color-brand-primary)', textDecoration: 'none', fontWeight: '600' }}>
            All 14 Services
          </Link>
          <span style={{ margin: '0 0.5rem' }}>/</span>
          <span style={{ color: 'var(--color-brand-dark)', fontWeight: '700' }}>{service.name}</span>
        </nav>

        {/* Main Non-Transactional Service Info Card */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 'var(--radius-xl)',
            border: '1px solid var(--color-brand-border)',
            borderTop: isRestrictedDemo ? '5px solid #0d9488' : '5px solid #f59e0b',
            padding: 'clamp(1.5rem, 4vw, 2.5rem)',
            boxShadow: 'var(--shadow-md)',
            marginBottom: '2rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: '1rem',
              marginBottom: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <span aria-hidden="true" style={{ fontSize: '3rem', lineHeight: 1 }}>
                {service.icon}
              </span>
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {service.categoryLabel} • Roadmap Phase {service.rolloutPhase}
                </div>
                <h1
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: 'clamp(1.65rem, 3.5vw, 2.25rem)',
                    fontWeight: '900',
                    color: 'var(--color-brand-dark)',
                    margin: '0.15rem 0 0',
                  }}
                >
                  MOVEX {service.name}
                </h1>
              </div>
            </div>

            <span
              style={{
                ...badgeStyle,
                fontSize: '0.75rem',
                fontWeight: '800',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                padding: '0.38rem 0.85rem',
                borderRadius: '999px',
              }}
            >
              {service.availabilityLabel}
            </span>
          </div>

          <p
            style={{
              fontSize: '1.02rem',
              color: 'var(--color-text-secondary)',
              lineHeight: '1.7',
              marginBottom: '1.75rem',
            }}
          >
            {service.overview}
          </p>

          {/* Controlled Availability Status Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '0.85rem',
              marginBottom: '1.75rem',
            }}
          >
            <div style={{ padding: '0.9rem 1rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--color-bg-subtle)', border: '1px solid var(--color-brand-border)' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                Canonical Identifier
              </div>
              <div style={{ fontSize: '0.9rem', fontWeight: '700', color: 'var(--color-brand-dark)', marginTop: '0.2rem' }}>
                <code>{service.slug}</code> <span style={{ color: 'var(--color-text-muted)', fontWeight: '500' }}>({service.id})</span>
              </div>
            </div>

            <div style={{ padding: '0.9rem 1rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--color-bg-subtle)', border: '1px solid var(--color-brand-border)' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                Live Commercial Booking
              </div>
              <div style={{ fontSize: '0.9rem', fontWeight: '800', color: commercial?.dispatchAuthorized && !demoMode ? '#047857' : '#b91c1c', marginTop: '0.2rem' }}>
                {demoMode ? 'Disabled (DEMO_MODE=true)' : (commercial?.dispatchAuthorized ? 'Authorized' : 'Locked Pending Statutory License')}
              </div>
            </div>

            <div style={{ padding: '0.9rem 1rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--color-bg-subtle)', border: '1px solid var(--color-brand-border)' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                Live Dispatch &amp; Payment
              </div>
              <div style={{ fontSize: '0.9rem', fontWeight: '800', color: '#b91c1c', marginTop: '0.2rem' }}>
                Disabled (No Money Movement)
              </div>
            </div>
          </div>

          {/* Planned Highlights */}
          {Array.isArray(service.plannedHighlights) && service.plannedHighlights.length > 0 && (
            <div style={{ marginBottom: '1.75rem' }}>
              <h2
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: '1.05rem',
                  fontWeight: '800',
                  color: 'var(--color-brand-dark)',
                  marginBottom: '0.65rem',
                }}
              >
                Planned Service Overview
              </h2>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', color: 'var(--color-text-secondary)', lineHeight: '1.75', fontSize: '0.93rem' }}>
                {service.plannedHighlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Mandatory Governance & Safety Notice */}
          <div
            role="note"
            aria-label="Service Availability and Safety Restrictions"
            style={{
              padding: '1rem 1.25rem',
              borderRadius: 'var(--radius-lg)',
              backgroundColor: isRestrictedDemo ? '#ecfdf5' : '#fffbeb',
              border: isRestrictedDemo ? '1px solid #a7f3d0' : '1px solid #fde68a',
              color: isRestrictedDemo ? '#065f46' : '#92400e',
              fontSize: '0.88rem',
              lineHeight: '1.6',
              marginBottom: '1.75rem',
            }}
          >
            <strong>Availability &amp; Safety Notice:</strong> {service.demoSafetyNotice}
          </div>

          {/* Controlled Actions — Strictly Non-Commercial */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem', alignItems: 'center' }}>
            <Link
              to={`/book-ride?service=${encodeURIComponent(service.slug)}`}
              state={{
                serviceId: service.id,
                serviceSlug: service.slug,
                category:
                  service.vehicleCategory ||
                  (service.category === 'PASSENGER_MOBILITY'
                    ? 'CAB'
                    : service.category === 'PARCEL_LOCAL_GOODS'
                    ? 'BIKE'
                    : 'MINI_TRUCK'),
                serviceName: service.name,
                sector: service.category,
                fromServiceDetail: true,
              }}
              id="open-simulation-planner-button"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                padding: '0.7rem 1.25rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-brand-primary)',
                color: '#ffffff',
                fontWeight: '700',
                fontSize: '0.9rem',
                textDecoration: 'none',
              }}
            >
              Open Controlled Simulation Planner for {service.name} →
            </Link>

            <Link
              to={`/driver/register?service=${encodeURIComponent(service.id || serviceSlug)}`}
              id="driver-partner-register-button"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                padding: '0.7rem 1.25rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'rgba(2, 132, 199, 0.1)',
                border: '1.5px solid #0284c7',
                color: '#0369a1',
                fontWeight: '700',
                fontSize: '0.9rem',
                textDecoration: 'none',
              }}
            >
              Register as Driver Partner for {service.name} →
            </Link>
            <Link
              to="/services"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                padding: '0.7rem 1.15rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: '#ffffff',
                border: '1px solid var(--color-brand-border-strong)',
                color: 'var(--color-brand-dark)',
                fontWeight: '700',
                fontSize: '0.88rem',
                textDecoration: 'none',
              }}
            >
              ← Browse All 14 Services
            </Link>
          </div>
        </div>

        {/* Related Services in Same Category */}
        {relatedServices.length > 0 && (
          <div>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '1.1rem',
                fontWeight: '800',
                color: 'var(--color-brand-dark)',
                marginBottom: '0.9rem',
              }}
            >
              More in {service.categoryLabel}
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              {relatedServices.map((rel) => {
                const relBadge = getAvailabilityBadgeStyle(rel.availabilityLabel);
                return (
                  <Link
                    key={rel.id}
                    to={`/services/${rel.slug}`}
                    style={{
                      display: 'block',
                      padding: '1rem',
                      backgroundColor: '#ffffff',
                      borderRadius: 'var(--radius-lg)',
                      border: '1px solid var(--color-brand-border)',
                      textDecoration: 'none',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
                      <span aria-hidden="true" style={{ fontSize: '1.5rem' }}>{rel.icon}</span>
                      <span style={{ ...relBadge, fontSize: '0.62rem', fontWeight: '800', padding: '0.16rem 0.45rem', borderRadius: '999px' }}>
                        {rel.availabilityLabel}
                      </span>
                    </div>
                    <strong style={{ display: 'block', color: 'var(--color-brand-dark)', fontSize: '0.95rem', marginBottom: '0.2rem' }}>
                      {rel.name}
                    </strong>
                    <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                      {rel.shortDescription}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default ServiceDetailPage;

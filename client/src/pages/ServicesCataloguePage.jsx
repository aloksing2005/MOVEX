/**
 * MOVEX — Unified 14-Service Platform Catalogue (/services)
 *
 * Displays all 14 MOVEX mobility and logistics services grouped into:
 *  A. Passenger Mobility (7)
 *  B. Parcel & Local Goods (3)
 *  C. Commercial & Freight Logistics (4)
 *
 * Controlled Availability Invariants:
 *  - All 14 services are accessible in controlled demonstration mode (DEMO_MODE=true).
 *  - Full interactive simulated booking, route estimation, and lifecycle testing enabled.
 *  - Real live commercial booking, dispatch, and payment gateways remain strictly disabled.
 *  - Every card navigates cleanly to /book-ride (demo simulator) or /services/:slug (detail view).
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../services/apiClient.js';
import { usePublicConfig } from '../context/PublicConfigContext.jsx';
import {
  DEFAULT_SERVICES_CATALOGUE,
  SERVICE_CATEGORIES,
  getAvailabilityBadgeStyle,
} from '../config/serviceCatalogue.js';

function ServicesCataloguePage() {
  const { demoMode, commercial } = usePublicConfig();
  const [services, setServices] = useState(DEFAULT_SERVICES_CATALOGUE);
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [syncStatus, setSyncStatus] = useState('static');

  useEffect(() => {
    let active = true;
    async function loadCatalogue() {
      try {
        const res = await apiClient.services.list();
        const remoteList = res?.data?.services;
        if (active && Array.isArray(remoteList) && remoteList.length === 14) {
          setServices((prev) =>
            prev.map((localSvc) => {
              const remoteMatch = remoteList.find((r) => r.id === localSvc.id || r.slug === localSvc.slug);
              if (!remoteMatch) return localSvc;
              return {
                ...localSvc,
                name: remoteMatch.name || localSvc.name,
                icon: remoteMatch.icon || localSvc.icon,
                shortDescription: remoteMatch.shortDescription || localSvc.shortDescription,
                capacityDescription: remoteMatch.capacityDescription || localSvc.capacityDescription,
                vehicleCategory: remoteMatch.vehicleCategory || localSvc.vehicleCategory,
              };
            })
          );
          setSyncStatus('synced');
        }
      } catch {
        // Fail closed cleanly using frozen default catalogue mirror
        if (active) setSyncStatus('fallback');
      }
    }
    loadCatalogue();
    return () => {
      active = false;
    };
  }, []);

  const visibleCategories =
    activeCategory === 'ALL'
      ? SERVICE_CATEGORIES
      : SERVICE_CATEGORIES.filter((c) => c.id === activeCategory);

  return (
    <div style={{ backgroundColor: 'var(--color-bg-canvas)', minHeight: '100vh' }}>
      {/* Hero Banner */}
      <section
        style={{
          background: 'linear-gradient(135deg, #070d1e 0%, #0f172a 60%, #0d3b38 100%)',
          color: '#ffffff',
          padding: 'clamp(2.75rem, 6vw, 4.25rem) 1.25rem',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', marginBottom: '1rem' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.28rem 0.75rem',
                borderRadius: '999px',
                backgroundColor: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid rgba(52, 211, 153, 0.35)',
                color: '#6ee7b7',
                fontSize: '0.75rem',
                fontWeight: '700',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}
            >
              UNIFIED 14-SERVICE PLATFORM CATALOGUE
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '0.28rem 0.75rem',
                borderRadius: '999px',
                backgroundColor: 'rgba(59, 130, 246, 0.18)',
                border: '1px solid rgba(96, 165, 250, 0.38)',
                color: '#93c5fd',
                fontSize: '0.75rem',
                fontWeight: '700',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}
            >
              DEMO SIMULATION ACTIVE • ALL 14 SERVICES
            </span>
          </div>

          <h1
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(2rem, 4.5vw, 3rem)',
              fontWeight: '900',
              lineHeight: '1.12',
              letterSpacing: '-0.02em',
              color: '#ffffff',
              marginBottom: '0.9rem',
              maxWidth: '820px',
            }}
          >
            All 14 MOVEX Mobility &amp; Logistics Services
          </h1>

          <p
            style={{
              fontSize: '1.02rem',
              color: '#cbd5e1',
              lineHeight: '1.65',
              maxWidth: '760px',
              marginBottom: '1.5rem',
            }}
          >
            Explore MOVEX&apos;s unified Indian mobility, hyperlocal parcel, and commercial freight architecture.
            {demoMode
              ? <> All 14 services are accessible in controlled simulation mode (<code style={{ color: '#34d399' }}>DEMO_MODE=true</code>). Select any service below to test interactive route estimation, simulated driver dispatch, and booking lifecycle.</>
              : <> Driver partner onboarding is active across all 14 services. Live commercial booking remains gated until statutory licensing is verified.</>}
          </p>

          {/* Driver Partner Registration Callout Banner */}
          <div
            id="catalogue-driver-cta-banner"
            style={{
              padding: '1.25rem 1.5rem',
              borderRadius: 'var(--radius-lg)',
              background: 'linear-gradient(90deg, rgba(2, 132, 199, 0.25) 0%, rgba(15, 23, 42, 0.6) 100%)',
              border: '1.5px solid rgba(56, 189, 248, 0.4)',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1rem',
              marginBottom: '1.75rem',
            }}
          >
            <div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#ffffff', marginBottom: '0.25rem' }}>
                Become a Driver Partner Across All 14 Services
              </div>
              <div style={{ fontSize: '0.875rem', color: '#cbd5e1' }}>
                Cab, Auto, Bike Taxi, Hyperlocal Courier, and Heavy Logistics drivers can apply and submit statutory verification documents.
              </div>
            </div>
            <Link
              to="/driver/register"
              id="catalogue-driver-register-cta"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                padding: '0.65rem 1.35rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: '#0284c7',
                color: '#ffffff',
                fontWeight: '700',
                fontSize: '0.875rem',
                textDecoration: 'none',
                boxShadow: '0 2px 8px rgba(2, 132, 199, 0.4)',
              }}
            >
              Driver Registration Portal →
            </Link>
          </div>

          {/* Category Filter Pills */}
          <div
            role="tablist"
            aria-label="Filter MOVEX service categories"
            style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeCategory === 'ALL'}
              onClick={() => setActiveCategory('ALL')}
              style={{
                padding: '0.55rem 1rem',
                minHeight: '44px',
                borderRadius: '999px',
                border: activeCategory === 'ALL' ? '1.5px solid #34d399' : '1px solid rgba(255,255,255,0.2)',
                backgroundColor: activeCategory === 'ALL' ? 'rgba(16, 185, 129, 0.22)' : 'rgba(255,255,255,0.06)',
                color: '#ffffff',
                fontSize: '0.85rem',
                fontWeight: '700',
                cursor: 'pointer',
              }}
            >
              All Services ({services.length})
            </button>
            {SERVICE_CATEGORIES.map((cat) => {
              const selected = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveCategory(cat.id)}
                  style={{
                    padding: '0.55rem 1rem',
                    minHeight: '44px',
                    borderRadius: '999px',
                    border: selected ? '1.5px solid #34d399' : '1px solid rgba(255,255,255,0.2)',
                    backgroundColor: selected ? 'rgba(16, 185, 129, 0.22)' : 'rgba(255,255,255,0.06)',
                    color: '#ffffff',
                    fontSize: '0.85rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                  }}
                >
                  {cat.code}. {cat.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Category-Grouped Service Catalogue */}
      <section style={{ maxWidth: '1200px', margin: '0 auto', padding: '2.5rem 1.25rem 4rem' }}>
        {/* Governance & Availability Disclosure */}
        <div
          role="note"
          aria-label="Controlled Availability Notice"
          style={{
            padding: '1rem 1.25rem',
            borderRadius: 'var(--radius-lg)',
            backgroundColor: '#eff6ff',
            border: '1px solid #bfdbfe',
            color: '#1e40af',
            fontSize: '0.875rem',
            lineHeight: '1.6',
            marginBottom: '2.5rem',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <span>
            {demoMode ? (
              <>
                <strong>Controlled Demonstration Environment:</strong> All 14 services are accessible for end-to-end simulation.
                Live commercial booking, driver dispatch, and payment gateways remain strictly disabled (<code>DEMO_MODE=true</code>).
                All generated fares and driver tracking represent synthetic test telemetry.
              </>
            ) : (
              <>
                <strong>Regulatory Readiness &amp; Commercial Gate:</strong> Driver partner registration and verification are active.
                {commercial?.dispatchAuthorized
                  ? ' Commercial dispatch is authorized under verified aggregator licensing.'
                  : ' Live commercial booking, driver dispatch, and payment gateways remain locked until statutory aggregator licensing is verified.'}
              </>
            )}
          </span>
          <span style={{ fontSize: '0.75rem', fontWeight: '700', color: '#1d4ed8' }}>
            Catalogue Sync: {syncStatus === 'synced' ? 'Verified with API' : 'Controlled Local Mirror'}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '3rem' }}>
          {visibleCategories.map((cat) => {
            const items = services.filter((s) => s.category === cat.id);
            return (
              <div key={cat.id} aria-labelledby={`cat-heading-${cat.id}`}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    gap: '0.5rem',
                    marginBottom: '1.25rem',
                    paddingBottom: '0.75rem',
                    borderBottom: '2px solid var(--color-brand-border)',
                  }}
                >
                  <div>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: '800',
                        color: 'var(--color-brand-primary)',
                        letterSpacing: '0.06em',
                        textTransform: 'uppercase',
                      }}
                    >
                      Category {cat.code} • {items.length} Services
                    </span>
                    <h2
                      id={`cat-heading-${cat.id}`}
                      style={{
                        fontFamily: 'var(--font-heading)',
                        fontSize: 'clamp(1.35rem, 2.5vw, 1.75rem)',
                        fontWeight: '800',
                        color: 'var(--color-brand-dark)',
                        marginTop: '0.15rem',
                      }}
                    >
                      {cat.label}
                    </h2>
                  </div>
                  <p style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', margin: 0 }}>
                    {cat.description}
                  </p>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
                    gap: '1.25rem',
                  }}
                >
                  {items.map((service) => {
                    const badgeStyle = getAvailabilityBadgeStyle(service.availabilityLabel);

                    return (
                      <article
                        key={service.id}
                        style={{
                          backgroundColor: '#ffffff',
                          borderRadius: 'var(--radius-lg)',
                          border: '1.5px solid #99f6e4',
                          borderTop: '4px solid #0d9488',
                          padding: '1.35rem',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: '1rem',
                          boxShadow: 'var(--shadow-sm)',
                        }}
                      >
                        <div>
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'flex-start',
                              gap: '0.5rem',
                              marginBottom: '0.85rem',
                            }}
                          >
                            <span
                              aria-hidden="true"
                              style={{
                                fontSize: '2.1rem',
                                lineHeight: 1,
                              }}
                            >
                              {service.icon}
                            </span>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.3rem' }}>
                              <span
                                style={{
                                  ...badgeStyle,
                                  fontSize: '0.67rem',
                                  fontWeight: '800',
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.03em',
                                  padding: '0.22rem 0.55rem',
                                  borderRadius: '999px',
                                  textAlign: 'right',
                                }}
                              >
                                {service.availabilityLabel}
                              </span>
                              <span
                                style={{
                                  fontSize: '0.68rem',
                                  fontWeight: '700',
                                  color: 'var(--color-text-muted)',
                                }}
                              >
                                Roadmap Phase {service.rolloutPhase}
                              </span>
                            </div>
                          </div>

                          <h3
                            style={{
                              fontFamily: 'var(--font-heading)',
                              fontSize: '1.15rem',
                              fontWeight: '800',
                              color: 'var(--color-brand-dark)',
                              marginBottom: '0.35rem',
                            }}
                          >
                            {service.name}
                          </h3>

                          <p
                            style={{
                              fontSize: '0.875rem',
                              color: 'var(--color-text-secondary)',
                              lineHeight: '1.55',
                              marginBottom: '0.65rem',
                            }}
                          >
                            {service.shortDescription}
                          </p>

                          {service.capacityDescription && (
                            <div
                              style={{
                                fontSize: '0.76rem',
                                color: 'var(--color-text-muted)',
                                fontWeight: '600',
                              }}
                            >
                              Capacity / Class: {service.capacityDescription}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid var(--color-brand-border)' }}>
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
                              fromServiceCatalogue: true,
                            }}
                            aria-label={`Simulate booking for ${service.name}`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: '100%',
                              minHeight: '40px',
                              padding: '0.55rem 0.85rem',
                              borderRadius: 'var(--radius-md)',
                              backgroundColor: '#0d9488',
                              color: '#ffffff',
                              fontSize: '0.84rem',
                              fontWeight: '700',
                              textDecoration: 'none',
                              boxShadow: '0 2px 4px rgba(13, 148, 136, 0.25)',
                            }}
                          >
                            Simulate Booking →
                          </Link>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Link
                              to={`/services/${service.slug}`}
                              aria-label={`View details for ${service.name}`}
                              style={{
                                fontSize: '0.78rem',
                                fontWeight: '700',
                                color: 'var(--color-brand-primary)',
                                textDecoration: 'none',
                              }}
                            >
                              View Details →
                            </Link>
                            <Link
                              to={`/driver/register?service=${encodeURIComponent(service.id || service.slug)}`}
                              style={{
                                fontSize: '0.75rem',
                                fontWeight: '600',
                                color: '#0284c7',
                                textDecoration: 'none',
                              }}
                            >
                              Driver Portal →
                            </Link>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export default ServicesCataloguePage;

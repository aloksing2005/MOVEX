/**
 * MOVEX — Premium Mobility & Freight Platform Homepage
 *
 * Unified 14-Service Modernized Experience:
 * - All 14 services visible, accessible, and functionally usable in DEMO/SIMULATION mode.
 * - Categories: Passenger Mobility (7), Hyperlocal Parcel (3), Commercial Freight (4).
 * - Interactive multi-modal Quick Demo Booking Planner with sector switching.
 * - Complete 14-service visual showcase grid with direct simulation launchers.
 * - How MOVEX Works 4-step progressive architecture.
 * - Customer and Driver Partner split entry points.
 * - Trust, Safety, and Platform Transparency governance section.
 * - Factual, evidence-based content: zero fake ratings, testimonials, or awards.
 * - DEMO_MODE=true strictly enforced: all journeys marked isSimulatedDemo: true.
 */

import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { apiClient } from '../services/apiClient.js';
import {
  DEFAULT_SERVICES_CATALOGUE,
  SERVICE_CATEGORIES,
} from '../config/serviceCatalogue.js';

function HomePage() {
  const location = useLocation();
  const [catalogCategoryFilter, setCatalogCategoryFilter] = useState('ALL');
  const [catalogServices, setCatalogServices] = useState(DEFAULT_SERVICES_CATALOGUE);

  // Sync unified 14-service metadata from backend while preserving controlled demo simulation state
  useEffect(() => {
    let active = true;
    async function loadServices() {
      try {
        const res = await apiClient.services.list();
        const remoteList = res?.data?.services;
        if (active && Array.isArray(remoteList) && remoteList.length === 14) {
          setCatalogServices((prev) =>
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
        }
      } catch {
        // Keep controlled local fallback mirror
      }
    }
    loadServices();
    return () => {
      active = false;
    };
  }, []);

  // Handle URL hash navigation on mount or hash change
  useEffect(() => {
    const hash = location.hash || window.location.hash;
    if (hash) {
      const id = hash.replace('#', '');
      const el = document.getElementById(id);
      if (el) {
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth' }), 100);
      }
    }
  }, [location.hash]);

  function handleJumpToSector(sectorId) {
    setCatalogCategoryFilter(sectorId);
    const el = document.getElementById('services');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }

  const visibleShowcaseServices =
    catalogCategoryFilter === 'ALL'
      ? catalogServices
      : catalogServices.filter((s) => s.category === catalogCategoryFilter);

  const sectorOverviewCards = [
    {
      id: 'PASSENGER_MOBILITY',
      icon: '🚗',
      title: 'Book a Ride',
      count: '7 Options • From ₹15 base',
      items: 'AC Cabs, Autos, Bike & Scooter Taxis, E-Rickshaws, Intercity & Carpool',
      accent: '#34d399',
      border: 'rgba(52, 211, 153, 0.35)',
      bg: 'rgba(16, 185, 129, 0.14)',
    },
    {
      id: 'PARCEL_LOCAL_GOODS',
      icon: '📦',
      title: 'Send a Parcel',
      count: '3 Options • From ₹40 base',
      items: 'Express Bike & Scooter Delivery plus E-Cart Cargo with Dual-PIN handover',
      accent: '#38bdf8',
      border: 'rgba(56, 189, 248, 0.35)',
      bg: 'rgba(56, 189, 248, 0.14)',
    },
    {
      id: 'COMMERCIAL_FREIGHT',
      icon: '🚚',
      title: 'Move Goods & Trucks',
      count: '4 Options • From ₹450 base',
      items: 'Mini Trucks, 1.5T Pickups, Goods Trucks & Intercity Logistics up to 16T',
      accent: '#fbbf24',
      border: 'rgba(251, 191, 36, 0.35)',
      bg: 'rgba(245, 158, 11, 0.14)',
    },
  ];

  return (
    <div style={{ width: '100%', overflowX: 'clip', backgroundColor: 'var(--color-bg-canvas)' }}>
      {/* ── 1. HERO SECTION (Deep Navy Surface with Modern Glowing Mesh) ── */}
      <section
        id="hero"
        className="hero-dark-surface"
        style={{
          padding: 'clamp(3.25rem, 6vw, 5.25rem) clamp(1rem, 3.5vw, 1.5rem)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <div
          style={{
            maxWidth: '1240px',
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 'clamp(2rem, 4vw, 3.5rem)',
            alignItems: 'center',
            position: 'relative',
            zIndex: 1,
          }}
        >
          {/* Left Column: Platform Identity, Value Proposition & Scope */}
          <div>
            {/* Clean Consumer Eyebrow Pills */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.35rem 0.85rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(16, 185, 129, 0.18)',
                  border: '1px solid rgba(16, 185, 129, 0.4)',
                  color: '#34d399',
                  fontSize: '0.78rem',
                  fontWeight: '700',
                  letterSpacing: '0.04em',
                }}
              >
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#34d399', boxShadow: '0 0 10px #34d399' }} />
                14 MOBILITY &amp; DELIVERY OPTIONS
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '0.35rem 0.75rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(2, 132, 199, 0.2)',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  color: '#7dd3fc',
                  fontSize: '0.76rem',
                  fontWeight: '700',
                  letterSpacing: '0.03em',
                }}
              >
                INDORE &amp; MP CORRIDORS
              </span>
            </div>

            {/* Powerful Headline */}
            <h1
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(2.45rem, 5.5vw, 3.95rem)',
                fontWeight: '900',
                lineHeight: '1.08',
                letterSpacing: '-0.03em',
                color: '#ffffff',
                marginBottom: '1.25rem',
              }}
            >
              Go anywhere.<br />
              <span style={{ background: 'linear-gradient(90deg, #34d399, #38bdf8)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                Send anything with MOVEX.
              </span>
            </h1>

            {/* Sub-headline */}
            <p
              style={{
                fontSize: 'clamp(1.02rem, 2vw, 1.15rem)',
                color: '#cbd5e1',
                lineHeight: '1.65',
                marginBottom: '1.85rem',
                maxWidth: '600px',
              }}
            >
              From quick bike hops and comfortable AC cabs to express doorstep parcels and commercial freight trucks — one clean app built for Indian cities, towns, and rural routes.
            </p>

            {/* Action Row */}
            <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '2.5rem' }}>
              <a
                href="#services"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  minHeight: '48px',
                  padding: '0.75rem 1.75rem',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: '#0d9488',
                  color: '#ffffff',
                  fontWeight: '700',
                  fontSize: '0.95rem',
                  textDecoration: 'none',
                  boxShadow: '0 4px 14px rgba(13, 148, 136, 0.4)',
                }}
              >
                Explore Rides &amp; Delivery ↓
              </a>
              <Link
                to="/book-ride"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  minHeight: '48px',
                  padding: '0.75rem 1.65rem',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  color: '#ffffff',
                  border: '1.5px solid rgba(255, 255, 255, 0.22)',
                  fontWeight: '700',
                  fontSize: '0.95rem',
                  textDecoration: 'none',
                }}
              >
                Try Trip Simulator →
              </Link>
              <Link
                to="/driver/register"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  minHeight: '48px',
                  padding: '0.75rem 1.35rem',
                  borderRadius: 'var(--radius-md)',
                  color: '#38bdf8',
                  fontWeight: '700',
                  fontSize: '0.92rem',
                  textDecoration: 'none',
                }}
              >
                Drive with MOVEX →
              </Link>
            </div>

            {/* 3 Value Metric Cards */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '1rem',
                paddingTop: '1.5rem',
                borderTop: '1px solid rgba(255, 255, 255, 0.1)',
                maxWidth: '560px',
              }}
            >
              <div>
                <div style={{ fontSize: '1.5rem', fontWeight: '900', color: '#34d399', fontFamily: 'var(--font-heading)' }}>
                  14 Modes
                </div>
                <div style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: '600' }}>
                  Rides, Parcels &amp; Cargo
                </div>
              </div>
              <div>
                <div style={{ fontSize: '1.5rem', fontWeight: '900', color: '#38bdf8', fontFamily: 'var(--font-heading)' }}>
                  Upfront
                </div>
                <div style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: '600' }}>
                  Transparent Fare Estimates
                </div>
              </div>
              <div>
                <div style={{ fontSize: '1.5rem', fontWeight: '900', color: '#fbbf24', fontFamily: 'var(--font-heading)' }}>
                  City to Rural
                </div>
                <div style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: '600' }}>
                  Complete Regional Coverage
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Uber/Ola Style Service Explorer Card */}
          <div
            className="card-navy-glass"
            style={{
              padding: 'clamp(1.35rem, 3vw, 2rem)',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase', color: '#34d399' }}>
                  WAYS TO MOVE WITH MOVEX
                </div>
                <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.25rem', fontWeight: '800', color: '#ffffff', margin: '0.15rem 0 0' }}>
                  What are you moving today?
                </h2>
              </div>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: '800',
                  padding: '0.25rem 0.65rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(16, 185, 129, 0.16)',
                  border: '1px solid rgba(52, 211, 153, 0.35)',
                  color: '#6ee7b7',
                  textTransform: 'uppercase',
                }}
              >
                14 Services
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {sectorOverviewCards.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => handleJumpToSector(sec.id)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '0.95rem 1.05rem',
                    borderRadius: 'var(--radius-lg)',
                    backgroundColor: 'rgba(15, 23, 42, 0.72)',
                    border: `1px solid ${sec.border}`,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.85rem',
                    transition: 'transform 0.15s ease, background-color 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
                    <span
                      aria-hidden="true"
                      style={{
                        width: '42px',
                        height: '42px',
                        borderRadius: '10px',
                        backgroundColor: sec.bg,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '1.35rem',
                        flexShrink: 0,
                      }}
                    >
                      {sec.icon}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <strong style={{ color: '#ffffff', fontSize: '0.95rem', fontFamily: 'var(--font-heading)' }}>
                          {sec.title}
                        </strong>
                        <span style={{ fontSize: '0.72rem', fontWeight: '800', color: sec.accent }}>
                          • {sec.count}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.15rem', lineHeight: 1.4 }}>
                        {sec.items}
                      </div>
                    </div>
                  </div>
                  <span aria-hidden="true" style={{ color: sec.accent, fontWeight: '800', fontSize: '1rem', flexShrink: 0 }}>
                    →
                  </span>
                </button>
              ))}
            </div>

            {/* Consumer Experience Highlights */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '0.6rem',
                paddingTop: '0.65rem',
                borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                fontSize: '0.76rem',
                color: '#cbd5e1',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ color: '#34d399' }}>✓</span>
                <span>Upfront Fare Estimates</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ color: '#38bdf8' }}>✓</span>
                <span>OTP &amp; Dual-PIN Security</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ color: '#fbbf24' }}>✓</span>
                <span>City • Town • Rural Ready</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ color: '#34d399' }}>✓</span>
                <span>Live Map Route Tracking</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 2. UNIFIED 14-SERVICE VISUAL SHOWCASE GRID (#services) ── */}
      <section
        id="services"
        style={{
          padding: 'clamp(3.5rem, 6vw, 6rem) clamp(1rem, 3.5vw, 1.5rem)',
          backgroundColor: '#ffffff',
          borderBottom: '1px solid var(--color-brand-border)',
        }}
      >
        <div style={{ maxWidth: '1240px', margin: '0 auto' }}>
          {/* Section Header */}
          <div style={{ textAlign: 'center', maxWidth: '780px', margin: '0 auto 2.5rem' }}>
            <span
              style={{
                display: 'inline-block',
                padding: '0.3rem 0.85rem',
                borderRadius: '999px',
                backgroundColor: 'rgba(13, 148, 136, 0.1)',
                border: '1px solid rgba(13, 148, 136, 0.3)',
                color: '#0f766e',
                fontSize: '0.78rem',
                fontWeight: '800',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                marginBottom: '0.75rem',
              }}
            >
              CHOOSE YOUR RIDE OR DELIVERY
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(2rem, 4vw, 2.75rem)',
                fontWeight: '900',
                color: 'var(--color-brand-dark)',
                letterSpacing: '-0.02em',
                marginBottom: '0.9rem',
              }}
            >
              Every journey, every load. Covered.
            </h2>
            <p style={{ fontSize: '1.02rem', color: 'var(--color-text-secondary)', lineHeight: '1.7', margin: 0 }}>
              Whether you need a fast 5-minute bike hop through traffic, a comfortable family AC cab, or a 16-tonne commercial truck — pick any of 14 services below to preview fares and run the live trip simulator.
            </p>
          </div>

          {/* Category Filter Pills */}
          <div
            role="tablist"
            aria-label="Filter service categories"
            style={{
              display: 'flex',
              justifyContent: 'center',
              flexWrap: 'wrap',
              gap: '0.6rem',
              marginBottom: '2.5rem',
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={catalogCategoryFilter === 'ALL'}
              onClick={() => setCatalogCategoryFilter('ALL')}
              style={{
                padding: '0.55rem 1.15rem',
                borderRadius: '999px',
                border: catalogCategoryFilter === 'ALL' ? '2px solid #0d9488' : '1px solid var(--color-brand-border)',
                backgroundColor: catalogCategoryFilter === 'ALL' ? 'rgba(13, 148, 136, 0.12)' : '#ffffff',
                color: catalogCategoryFilter === 'ALL' ? '#0f766e' : 'var(--color-text-secondary)',
                fontSize: '0.88rem',
                fontWeight: '700',
                cursor: 'pointer',
              }}
            >
              All 14 Services (14)
            </button>
            {SERVICE_CATEGORIES.map((cat) => {
              const selected = catalogCategoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setCatalogCategoryFilter(cat.id)}
                  style={{
                    padding: '0.55rem 1.15rem',
                    borderRadius: '999px',
                    border: selected ? '2px solid #0d9488' : '1px solid var(--color-brand-border)',
                    backgroundColor: selected ? 'rgba(13, 148, 136, 0.12)' : '#ffffff',
                    color: selected ? '#0f766e' : 'var(--color-text-secondary)',
                    fontSize: '0.88rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                  }}
                >
                  {cat.code === 'A' ? '🚗' : cat.code === 'B' ? '📦' : '🚚'} {cat.label} ({cat.shortLabel.match(/\d+/)?.[0] || ''})
                </button>
              );
            })}
          </div>

          {/* 14-Service Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: '1.35rem',
            }}
          >
            {visibleShowcaseServices.map((svc) => {
              const sectorBadge =
                svc.category === 'PASSENGER_MOBILITY'
                  ? { label: 'Passenger Ride', bg: 'rgba(13, 148, 136, 0.1)', color: '#0f766e', border: 'rgba(13, 148, 136, 0.25)' }
                  : svc.category === 'PARCEL_LOCAL_GOODS'
                  ? { label: 'Express Parcel', bg: 'rgba(2, 132, 199, 0.1)', color: '#0369a1', border: 'rgba(2, 132, 199, 0.25)' }
                  : { label: 'Freight & Cargo', bg: 'rgba(217, 119, 6, 0.1)', color: '#b45309', border: 'rgba(217, 119, 6, 0.25)' };

              return (
                <article
                  key={svc.id}
                  className="card-interactive"
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1.5px solid #e2e8f0',
                    borderTop: '4px solid #0d9488',
                    borderRadius: 'var(--radius-xl)',
                    padding: '1.4rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '1rem',
                    height: '100%',
                  }}
                >
                  <div>
                    {/* Top row: Icon & Clean Category Pill */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
                      <div
                        aria-hidden="true"
                        style={{
                          width: '52px',
                          height: '52px',
                          borderRadius: '14px',
                          backgroundColor: 'rgba(13, 148, 136, 0.08)',
                          border: '1px solid rgba(13, 148, 136, 0.16)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1.85rem',
                          lineHeight: 1,
                        }}
                      >
                        {svc.icon}
                      </div>
                      <span
                        style={{
                          backgroundColor: sectorBadge.bg,
                          color: sectorBadge.color,
                          border: `1px solid ${sectorBadge.border}`,
                          fontSize: '0.7rem',
                          fontWeight: '700',
                          padding: '0.26rem 0.65rem',
                          borderRadius: '999px',
                        }}
                      >
                        {sectorBadge.label}
                      </span>
                    </div>

                    {/* Service Name & Description */}
                    <h3
                      style={{
                        fontFamily: 'var(--font-heading)',
                        fontSize: '1.2rem',
                        fontWeight: '800',
                        color: 'var(--color-brand-dark)',
                        marginBottom: '0.4rem',
                      }}
                    >
                      {svc.name}
                    </h3>
                    <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)', lineHeight: '1.55', margin: '0 0 0.65rem' }}>
                      {svc.shortDescription}
                    </p>
                    {svc.capacityDescription && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', fontWeight: '600' }}>
                        {svc.capacityDescription}
                      </div>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid var(--color-brand-border)' }}>
                    <Link
                      to={`/book-ride?service=${encodeURIComponent(svc.slug)}`}
                      state={{
                        serviceId: svc.id,
                        serviceSlug: svc.slug,
                        category:
                          svc.vehicleCategory ||
                          (svc.category === 'PASSENGER_MOBILITY'
                            ? 'CAB'
                            : svc.category === 'PARCEL_LOCAL_GOODS'
                            ? 'BIKE'
                            : 'MINI_TRUCK'),
                        serviceName: svc.name,
                        sector: svc.category,
                        fromHomeShowcase: true,
                      }}
                      className="btn-primary"
                      style={{
                        width: '100%',
                        minHeight: '42px',
                        fontSize: '0.86rem',
                      }}
                    >
                      Book Demo →
                    </Link>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Link
                        to={`/services/${svc.slug}`}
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
                        to={`/driver/register?service=${encodeURIComponent(svc.id || svc.slug)}`}
                        style={{
                          fontSize: '0.76rem',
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
      </section>

      {/* ── 3. HOW MOVEX WORKS SECTION (#how-it-works) ─────────── */}
      <section
        id="how-it-works"
        style={{
          padding: 'clamp(3.5rem, 6vw, 6rem) clamp(1rem, 3.5vw, 1.5rem)',
          backgroundColor: 'var(--color-bg-canvas)',
          borderBottom: '1px solid var(--color-brand-border)',
        }}
      >
        <div style={{ maxWidth: '1240px', margin: '0 auto' }}>
          <div style={{ textAlign: 'center', maxWidth: '720px', margin: '0 auto 3.5rem' }}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '0.3rem 0.85rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(13, 148, 136, 0.1)',
                  border: '1px solid rgba(13, 148, 136, 0.3)',
                  color: '#0f766e',
                  fontSize: '0.78rem',
                  fontWeight: '800',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  marginBottom: '0.75rem',
                }}
              >
                SIMPLE BY DESIGN
              </span>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(2rem, 4vw, 2.75rem)',
                fontWeight: '900',
                color: 'var(--color-brand-dark)',
                letterSpacing: '-0.02em',
                marginBottom: '0.9rem',
              }}
            >
              From pickup to drop-off in 4 easy steps
            </h2>
            <p style={{ fontSize: '1.02rem', color: 'var(--color-text-secondary)', lineHeight: '1.7' }}>
              A smooth, rider-first experience built for daily commutes, doorstep deliveries, and intercity cargo.
            </p>
          </div>

          {/* 4 Steps Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '1.5rem',
            }}
          >
            {[
              {
                step: '01',
                title: 'Set pickup & drop',
                desc: 'Type your address, tap a popular Indore landmark, or drop a pin right on the interactive map.',
                icon: '🗺️',
              },
              {
                step: '02',
                title: 'Compare rides & fares',
                desc: 'See upfront distance-based estimates and arrival times across autos, cabs, bikes, parcels, and trucks.',
                icon: '📊',
              },
              {
                step: '03',
                title: 'Match & verify with OTP',
                desc: 'Follow your simulated partner live on the map and confirm handover with a 4-digit trip OTP or Dual-PIN.',
                icon: '🛰️',
              },
              {
                step: '04',
                title: 'Arrive with total clarity',
                desc: 'Track every stage from pickup to drop-off with transparent trip summaries and zero unexpected fees.',
                icon: '🏁',
              },
            ].map((st) => (
              <div
                key={st.step}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid var(--color-brand-border)',
                  borderRadius: 'var(--radius-xl)',
                  padding: '2rem 1.75rem',
                  position: 'relative',
                  overflow: 'hidden',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: '1rem',
                    right: '1.25rem',
                    fontSize: '2.5rem',
                    fontWeight: '900',
                    fontFamily: 'var(--font-heading)',
                    color: 'rgba(13, 148, 136, 0.12)',
                    lineHeight: 1,
                  }}
                >
                  {st.step}
                </div>
                <div style={{ fontSize: '2.25rem', marginBottom: '1.25rem' }}>{st.icon}</div>
                <h3
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: '1.2rem',
                    fontWeight: '800',
                    color: 'var(--color-brand-dark)',
                    marginBottom: '0.65rem',
                  }}
                >
                  {st.title}
                </h3>
                <p style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', lineHeight: '1.65', margin: 0 }}>
                  {st.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 4. CUSTOMER & DRIVER SPLIT ENTRY POINTS (#driver-partner) ── */}
      <section
        id="driver-partner"
        style={{
          padding: 'clamp(3.5rem, 6vw, 6rem) clamp(1rem, 3.5vw, 1.5rem)',
          backgroundColor: '#070d1e',
          color: '#ffffff',
        }}
      >
        <div style={{ maxWidth: '1240px', margin: '0 auto' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '2.5rem',
              alignItems: 'center',
            }}
          >
            {/* Customer Box */}
            <div
              style={{
                backgroundColor: 'rgba(15, 23, 42, 0.7)',
                border: '1.5px solid rgba(52, 211, 153, 0.3)',
                borderRadius: 'var(--radius-2xl)',
                padding: 'clamp(1.75rem, 4vw, 2.75rem)',
              }}
            >
              <span
                style={{
                  display: 'inline-block',
                  padding: '0.3rem 0.85rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(16, 185, 129, 0.18)',
                  color: '#34d399',
                  fontSize: '0.78rem',
                  fontWeight: '800',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  marginBottom: '1rem',
                }}
              >
                For Riders &amp; Businesses
              </span>
              <h3
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: 'clamp(1.75rem, 3.5vw, 2.35rem)',
                  fontWeight: '900',
                  color: '#ffffff',
                  marginBottom: '1rem',
                  lineHeight: '1.2',
                }}
              >
                Go anywhere — or send across town
              </h3>
              <p style={{ color: '#cbd5e1', fontSize: '0.95rem', lineHeight: '1.7', marginBottom: '1.75rem' }}>
                Compare upfront fares, pin pickups on our live Indore map, protect parcels with Dual-PIN handovers, and test all 14 services risk-free in demo mode.
              </p>
              <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap' }}>
                <Link
                  to="/book-ride"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: '44px',
                    padding: '0.75rem 1.5rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: '#10b981',
                    color: '#ffffff',
                    fontWeight: '800',
                    fontSize: '0.9rem',
                    textDecoration: 'none',
                    boxShadow: '0 4px 12px rgba(16, 185, 129, 0.4)',
                  }}
                >
                  Try Ride Simulator →
                </Link>
                <Link
                  to="/services"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: '44px',
                    padding: '0.75rem 1.35rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    color: '#ffffff',
                    border: '1px solid rgba(255, 255, 255, 0.2)',
                    fontWeight: '700',
                    fontSize: '0.9rem',
                    textDecoration: 'none',
                  }}
                >
                  View All 14 Services
                </Link>
              </div>
            </div>

            {/* Driver Partner Box */}
            <div
              style={{
                backgroundColor: 'rgba(15, 23, 42, 0.7)',
                border: '1.5px solid rgba(56, 189, 248, 0.3)',
                borderRadius: 'var(--radius-2xl)',
                padding: 'clamp(1.75rem, 4vw, 2.75rem)',
              }}
            >
              <span
                style={{
                  display: 'inline-block',
                  padding: '0.3rem 0.85rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(2, 132, 199, 0.2)',
                  color: '#38bdf8',
                  fontSize: '0.78rem',
                  fontWeight: '800',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  marginBottom: '1rem',
                }}
              >
                For Driver Partners
              </span>
              <h3
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: 'clamp(1.75rem, 3.5vw, 2.35rem)',
                  fontWeight: '900',
                  color: '#ffffff',
                  marginBottom: '1rem',
                  lineHeight: '1.2',
                }}
              >
                Drive when you want. Built to be fair.
              </h3>
              <p style={{ color: '#cbd5e1', fontSize: '0.95rem', lineHeight: '1.7', marginBottom: '1.75rem' }}>
                Register across bike, auto, cab, courier, or freight categories. Built for flexible partner earnings, transparent trip summaries, and zero prepaid wallet lock-ins.
              </p>
              <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap' }}>
                <Link
                  to="/driver/register"
                  id="homepage-driver-register-cta"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: '44px',
                    padding: '0.75rem 1.5rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: '#0284c7',
                    color: '#ffffff',
                    fontWeight: '800',
                    fontSize: '0.9rem',
                    textDecoration: 'none',
                    boxShadow: '0 4px 12px rgba(2, 132, 199, 0.4)',
                  }}
                >
                  Register as Driver Partner →
                </Link>
                <Link
                  to="/login"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: '44px',
                    padding: '0.75rem 1.35rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    color: '#ffffff',
                    border: '1px solid rgba(255, 255, 255, 0.2)',
                    fontWeight: '700',
                    fontSize: '0.9rem',
                    textDecoration: 'none',
                  }}
                >
                  Driver Login
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 5. WHY MOVEX, TRUST & PLATFORM TRANSPARENCY (#why-movex / #safety-transparency) ── */}
      <section
        id="why-movex"
        style={{
          padding: 'clamp(3.5rem, 6vw, 6rem) clamp(1rem, 3.5vw, 1.5rem)',
          backgroundColor: '#ffffff',
          borderBottom: '1px solid var(--color-brand-border)',
        }}
      >
        <div id="safety-transparency" style={{ maxWidth: '1240px', margin: '0 auto' }}>
          <div style={{ textAlign: 'center', maxWidth: '750px', margin: '0 auto 3rem' }}>
            <span
              style={{
                display: 'inline-block',
                padding: '0.3rem 0.85rem',
                borderRadius: '999px',
                backgroundColor: 'rgba(13, 148, 136, 0.1)',
                border: '1px solid rgba(13, 148, 136, 0.3)',
                color: '#0f766e',
                fontSize: '0.78rem',
                fontWeight: '800',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                marginBottom: '0.75rem',
              }}
            >
              WHY MOVEX
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(2rem, 4vw, 2.75rem)',
                fontWeight: '900',
                color: 'var(--color-brand-dark)',
                letterSpacing: '-0.02em',
                marginBottom: '0.9rem',
              }}
            >
              Built for Indian roads, towns &amp; peace of mind
            </h2>
            <p style={{ fontSize: '1.02rem', color: 'var(--color-text-secondary)', lineHeight: '1.7', margin: 0 }}>
              Clear pricing before you move, verified safety handovers, and dependable design for every street and highway.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '1.5rem',
            }}
          >
            {[
              {
                title: 'Know your fare upfront',
                desc: 'See transparent distance-based fare estimates before you confirm — with zero hidden markups or opaque surge pricing.',
                icon: '📐',
              },
              {
                title: 'OTP & Dual-PIN handover',
                desc: 'Trip-start OTPs for riders and two-step pickup/delivery PINs ensure parcels and freight reach the right hands.',
                icon: '🔐',
              },
              {
                title: 'Safety on every trip',
                desc: 'Built-in emergency SOS alerts, live route monitoring, and clear partner telemetry from pickup to drop-off.',
                icon: '🚨',
              },
              {
                title: 'Verified partner onboarding',
                desc: 'Structured verification workflow for driver licenses, vehicle RC, fitness, insurance, and background checks.',
                icon: '📋',
              },
            ].map((f) => (
              <div
                key={f.title}
                style={{
                  backgroundColor: 'var(--color-bg-canvas)',
                  border: '1px solid var(--color-brand-border)',
                  borderRadius: 'var(--radius-xl)',
                  padding: '2rem 1.75rem',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '12px',
                    backgroundColor: 'rgba(13, 148, 136, 0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.5rem',
                    marginBottom: '1.25rem',
                  }}
                >
                  {f.icon}
                </div>
                <h3
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: '1.15rem',
                    fontWeight: '800',
                    color: 'var(--color-brand-dark)',
                    marginBottom: '0.65rem',
                  }}
                >
                  {f.title}
                </h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-text-secondary)', lineHeight: '1.65', margin: 0 }}>
                  {f.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 6. ABOUT MOVEX & REGIONAL CORRIDOR TESTBED (#about) ── */}
      <section
        id="about"
        style={{
          padding: 'clamp(3.25rem, 5.5vw, 5rem) clamp(1rem, 3.5vw, 1.5rem)',
          backgroundColor: 'var(--color-bg-canvas)',
          borderBottom: '1px solid var(--color-brand-border)',
        }}
      >
        <div style={{ maxWidth: '1240px', margin: '0 auto' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: '2rem',
              alignItems: 'center',
            }}
          >
            <div>
              <span className="pill-badge-teal" style={{ marginBottom: '0.85rem' }}>
                INDORE MP-09 &amp; BEYOND
              </span>
              <h2
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: 'clamp(1.75rem, 3.5vw, 2.35rem)',
                  fontWeight: '900',
                  color: 'var(--color-brand-dark)',
                  letterSpacing: '-0.02em',
                  marginBottom: '0.9rem',
                }}
              >
                Connecting every city street, mandi &amp; village stop
              </h2>
              <p style={{ fontSize: '0.96rem', color: 'var(--color-text-secondary)', lineHeight: '1.7', marginBottom: '1.25rem' }}>
                Starting from Indore District, MOVEX is built for how India actually travels — from busy city junctions and industrial belts to nearby tehsil towns and rural landmarks where street numbers don&apos;t exist.
              </p>
              <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap' }}>
                <Link to="/services" className="btn-primary">
                  Browse All 14 Services →
                </Link>
                <Link to="/book-ride" className="btn-ghost">
                  Open Trip Simulator
                </Link>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                gap: '1rem',
              }}
            >
              {[
                {
                  icon: '🏙️',
                  title: 'Urban City Hubs',
                  desc: 'Railway junctions, Vijay Nagar, Rajwada, and major work corridors.',
                },
                {
                  icon: '🏘️',
                  title: 'Small Towns & Tehsils',
                  desc: 'Local mandis, bus stands, and fast highway connections.',
                },
                {
                  icon: '🌾',
                  title: 'Rural & Village Routes',
                  desc: 'Community landmark pickups near panchayats and village stops.',
                },
              ].map((tier) => (
                <div
                  key={tier.title}
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid var(--color-brand-border)',
                    borderRadius: 'var(--radius-xl)',
                    padding: '1.35rem',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  <div style={{ fontSize: '1.65rem', marginBottom: '0.65rem' }}>{tier.icon}</div>
                  <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', fontWeight: '800', color: 'var(--color-brand-dark)', marginBottom: '0.4rem' }}>
                    {tier.title}
                  </h3>
                  <p style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', lineHeight: '1.55', margin: 0 }}>
                    {tier.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default HomePage;

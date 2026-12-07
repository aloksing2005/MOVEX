/**
 * MOVEX — Premium Animated Mobility & Logistics Landing Page
 *
 * Pre-login public storefront designed with modern navy/blue glassmorphism,
 * animated city skyline + route map, custom SVG fleet vehicles, and scroll-reveal timelines:
 *  1. Hero Section ("Move Smarter. Move Faster. Move with MOVEX." + Get Started & Explore Services)
 *  2. Animated Services Section (6 animated cards: Bike, Auto, Car, E-Rickshaw, Parcel Delivery, Room Shifting + 14-service explorer)
 *  3. How MOVEX Works (4 animated steps ending with "Book and track your ride.")
 *  4. Why Choose MOVEX? (verified animated capability counters + 6 glassmorphic feature cards)
 *  5. Driver Partner Banner ("Drive with MOVEX" + 5 vehicle categories + Driver Portal / Registration)
 *  6. About MOVEX & Final CTA
 *
 * Strictly uses verified configuration/tariffs only — zero fabricated testimonials, ratings, or counts.
 */

import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { isAuthorizedAdminEmail } from '../utils/adminAuth.js';
import { apiClient } from '../services/apiClient.js';
import {
  DEFAULT_SERVICES_CATALOGUE,
  SERVICE_CATEGORIES,
} from '../config/serviceCatalogue.js';
import HeroMobilityScene from '../components/landing/HeroMobilityScene.jsx';
import {
  AutoRickshawSvg,
  BikeSvg,
  CarSvg,
  ElectricRickshawSvg,
  MiniTruckSvg,
  ParcelBoxIllustrationSvg,
} from '../components/landing/VehicleIllustrations.jsx';
import {
  useAnimatedCounter,
  useScrollReveal,
} from '../components/landing/useLandingAnimations.js';

function FeatureSvgIcon({ type }) {
  const common = {
    width: 24,
    height: 24,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: '#2563eb',
    strokeWidth: '2',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };

  if (type === 'pricing') {
    return (
      <svg {...common}>
        <path d="M6 4h12" />
        <path d="M6 9h12" />
        <path d="M6 14l8 7" />
        <path d="M6 14h4a4 4 0 0 0 0-8" />
      </svg>
    );
  }
  if (type === 'tracking') {
    return (
      <svg {...common}>
        <path d="M12 21s-6-5.33-6-10a6 6 0 1 1 12 0c0 4.67-6 10-6 10Z" />
        <circle cx="12" cy="11" r="2.2" />
      </svg>
    );
  }
  if (type === 'drivers') {
    return (
      <svg {...common}>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  if (type === 'payments') {
    return (
      <svg {...common}>
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <line x1="2" y1="10" x2="22" y2="10" />
        <line x1="6" y1="15" x2="10" y2="15" />
      </svg>
    );
  }
  if (type === 'parcel') {
    return (
      <svg {...common}>
        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
        <path d="m3.3 7 8.7 5 8.7-5" />
        <path d="M12 22V12" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M3 10L12 3l9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1V10Z" />
    </svg>
  );
}

function RevealBlock({ children, className = '', style = {}, id = undefined }) {
  const [revealRef, visible] = useScrollReveal({ threshold: 0.12 });
  return (
    <div
      ref={revealRef}
      id={id}
      className={`movex-reveal ${visible ? 'is-visible' : ''} ${className}`.trim()}
      style={style}
    >
      {children}
    </div>
  );
}

function HomePage() {
  const location = useLocation();
  const { isAuthenticated, user } = useAuth();
  const isPublicTheme = !isAuthenticated;
  const [catalogCategoryFilter, setCatalogCategoryFilter] = useState('ALL');
  const [showFullCatalogue, setShowFullCatalogue] = useState(false);
  const [catalogServices, setCatalogServices] = useState(DEFAULT_SERVICES_CATALOGUE);

  const isDriver = isAuthenticated && user?.role === 'driver';
  const isAdmin = isAuthenticated && user?.role === 'admin' && isAuthorizedAdminEmail(user?.email);

  const primaryBookTarget = isDriver
    ? '/driver/dashboard'
    : isAdmin
    ? '/admin/dashboard'
    : '/book-ride';

  const getStartedTarget = isAuthenticated
    ? isDriver
      ? '/driver/dashboard'
      : isAdmin
      ? '/admin/dashboard'
      : '/customer/dashboard'
    : '/register';

  const signInTarget = isAuthenticated
    ? isDriver
      ? '/driver/dashboard'
      : isAdmin
      ? '/admin/dashboard'
      : '/book-ride'
    : '/login';

  // Sync unified 14-service metadata from backend while preserving local fallback
  useEffect(() => {
    let active = true;
    async function loadServices() {
      try {
        const res = await apiClient.services.list();
        const remoteList = res?.data?.services;
        if (active && Array.isArray(remoteList) && remoteList.length === 14) {
          setCatalogServices((prev) =>
            prev.map((localSvc) => {
              const remoteMatch = remoteList.find(
                (r) => r.id === localSvc.id || r.slug === localSvc.slug,
              );
              if (!remoteMatch) return localSvc;
              return {
                ...localSvc,
                name: remoteMatch.name || localSvc.name,
                icon: remoteMatch.icon || localSvc.icon,
                shortDescription: remoteMatch.shortDescription || localSvc.shortDescription,
                capacityDescription:
                  remoteMatch.capacityDescription || localSvc.capacityDescription,
                vehicleCategory: remoteMatch.vehicleCategory || localSvc.vehicleCategory,
              };
            }),
          );
        }
      } catch {
        // Keep static 14-service catalogue fallback
      }
    }
    loadServices();
    return () => {
      active = false;
    };
  }, []);

  // Support smooth anchor scrolling from Navbar/Footer links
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

  const [whyRef, whyVisible] = useScrollReveal({ threshold: 0.16 });
  const servicesCount = useAnimatedCounter(14, { active: whyVisible, durationMs: 850 });
  const vehicleCategoryCount = useAnimatedCounter(5, { active: whyVisible, durationMs: 750 });
  const bookingStepsCount = useAnimatedCounter(4, { active: whyVisible, durationMs: 650 });

  const visibleShowcaseServices =
    catalogCategoryFilter === 'ALL'
      ? catalogServices
      : catalogServices.filter((s) => s.category === catalogCategoryFilter);

  const animatedServiceCards = [
    {
      id: 'service-card-bike-rides',
      badge: 'TWO-WHEELER',
      title: 'Bike Rides',
      rate: '₹12/km',
      description: 'Beat urban traffic with quick solo two-wheeler commutes.',
      ctaLabel: 'Book Bike Ride',
      to: primaryBookTarget,
      slug: 'bike_taxi',
      Illustration: BikeSvg,
      accentBg: 'rgba(37, 99, 235, 0.08)',
    },
    {
      id: 'service-card-auto-rides',
      badge: 'THREE-WHEELER',
      title: 'Auto Rides',
      rate: '₹18/km',
      description: 'Everyday doorstep 3-seater auto rides across neighborhoods and junctions.',
      ctaLabel: 'Book Auto Ride',
      to: primaryBookTarget,
      slug: 'passenger_auto',
      Illustration: AutoRickshawSvg,
      accentBg: 'rgba(14, 165, 233, 0.08)',
    },
    {
      id: 'service-card-car-rides',
      badge: 'COMFORT CAB',
      title: 'Car Rides',
      rate: '₹25/km',
      description: 'Air-conditioned 4-seater city cabs for personal, family, and work travel.',
      ctaLabel: 'Book Car Ride',
      to: primaryBookTarget,
      slug: 'passenger_cab',
      Illustration: CarSvg,
      accentBg: 'rgba(29, 78, 216, 0.08)',
    },
    {
      id: 'service-card-e-rickshaw',
      badge: 'ECO EV RIDE',
      title: 'Electric Rickshaw',
      rate: '₹5/km',
      description: 'Zero-emission short-hop rides built for local affordability.',
      ctaLabel: 'Book E-Rickshaw',
      to: primaryBookTarget,
      slug: 'e_rickshaw',
      Illustration: ElectricRickshawSvg,
      accentBg: 'rgba(16, 185, 129, 0.09)',
    },
    {
      id: 'service-card-parcel-delivery',
      badge: 'EXPRESS LOGISTICS',
      title: 'Parcel Delivery',
      rate: 'Dual-PIN Secure',
      description: 'Bike, Electric Rickshaw and Truck. Truck parcel delivery limit: 50 km.',
      ctaLabel: 'Explore Parcel Delivery',
      to: '/services/bike_parcel',
      slug: 'bike_parcel',
      Illustration: ParcelBoxIllustrationSvg,
      accentBg: 'rgba(2, 132, 199, 0.08)',
    },
    {
      id: 'service-card-room-shifting',
      badge: 'HOME RELOCATION',
      title: 'Room Shifting',
      rate: '1 RK – 3 BHK',
      description: 'Mini Truck and moving services for Few Items, 1 RK, 1 BHK, 2 BHK, and 3 BHK.',
      ctaLabel: 'Explore Room Shifting',
      to: '/services/mini_truck',
      slug: 'mini_truck',
      Illustration: MiniTruckSvg,
      accentBg: 'rgba(30, 58, 138, 0.08)',
    },
  ];

  const howItWorksSteps = [
    {
      step: '01',
      title: 'Select your service.',
      desc: 'Choose passenger rides, parcel delivery, or Mini Truck room shifting.',
    },
    {
      step: '02',
      title: 'Enter pickup and destination.',
      desc: 'Search live addresses or use GPS auto-detection for road-network route distance.',
    },
    {
      step: '03',
      title: 'Choose your vehicle.',
      desc: 'Compare Bike, Auto, Car, Electric Rickshaw, or Mini Truck fares upfront.',
    },
    {
      step: '04',
      title: 'Book and track your ride.',
      desc: 'Confirm in simulation mode with handover PIN security and live route updates.',
    },
  ];

  const whyChooseFeatures = [
    {
      icon: 'pricing',
      title: 'Affordable Pricing',
      desc: 'Transparent ₹5 to ₹25/km vehicle rates calculated using actual road-network distance with zero hidden surcharges.',
    },
    {
      icon: 'tracking',
      title: 'Live Ride Tracking',
      desc: 'Animated route visualization, pickup/destination map pins, and active trip status monitoring.',
    },
    {
      icon: 'drivers',
      title: 'Verified Drivers',
      desc: 'Mandatory driving licence, vehicle RC, insurance verification, and DPDP Act 2023 consent compliance.',
    },
    {
      icon: 'payments',
      title: 'Secure Payments',
      desc: 'Upfront transparent fare estimation and ₹0 platform commission model in controlled DEMO simulation mode.',
    },
    {
      icon: 'parcel',
      title: 'Parcel Delivery',
      desc: 'Dedicated Bike, Electric Rickshaw, and Truck parcel options up to 50 km with Dual-PIN handover.',
    },
    {
      icon: 'shifting',
      title: 'Easy Room Shifting',
      desc: 'Mini Truck and moving services sized for Few Items, 1 RK, 1 BHK, 2 BHK, and 3 BHK moves.',
    },
  ];

  return (
    <div
      style={{
        width: '100%',
        overflowX: 'clip',
        backgroundColor: isPublicTheme ? '#FFF9E8' : '#f8fafc',
        color: isPublicTheme ? '#172033' : undefined,
      }}
    >
      {/* ── 1. HERO SECTION ── */}
      <section
        id="hero"
        className={isPublicTheme ? 'landing-yellow-hero' : 'landing-navy-hero'}
        style={{
          padding: 'clamp(2.5rem, 5.5vw, 5rem) clamp(1rem, 3.5vw, 1.75rem)',
          borderBottom: isPublicTheme ? '1px solid #EFE4C4' : '1px solid rgba(148, 163, 184, 0.18)',
        }}
      >
        <div
          style={{
            maxWidth: '1240px',
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 310px), 1fr))',
            gap: 'clamp(2rem, 4vw, 3.25rem)',
            alignItems: 'center',
            position: 'relative',
            zIndex: 1,
          }}
        >
          {/* Left Hero Identity & Messaging */}
          <div>
            {/* Professional MOVEX Brand Emblem */}
            <div
              className={isPublicTheme ? 'movex-logo-enter' : 'movex-logo-enter movex-glass-dark'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.65rem',
                padding: '0.4rem 0.95rem 0.4rem 0.45rem',
                borderRadius: '9999px',
                marginBottom: '1.35rem',
                ...(isPublicTheme
                  ? {
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E5D9B6',
                      boxShadow: '0 4px 12px -4px rgba(23, 32, 51, 0.08)',
                    }
                  : {}),
              }}
            >
              <span
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '9999px',
                  background: 'linear-gradient(135deg, #0d9488 0%, #2563eb 100%)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: 'var(--font-heading)',
                  fontWeight: '900',
                  fontSize: '1.05rem',
                  color: '#ffffff',
                  boxShadow: '0 4px 12px rgba(37, 99, 235, 0.35)',
                  flexShrink: 0,
                }}
              >
                M
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontWeight: '800',
                  fontSize: '0.82rem',
                  letterSpacing: '0.06em',
                  color: isPublicTheme ? '#172033' : '#e0f2fe',
                }}
              >
                MOVEX • SMART MOBILITY &amp; LOGISTICS
              </span>
            </div>

            <h1
              className="movex-hero-stagger-1"
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(2rem, 4.7vw, 3.55rem)',
                fontWeight: '900',
                lineHeight: 1.08,
                letterSpacing: '-0.03em',
                color: isPublicTheme ? '#172033' : '#ffffff',
                marginBottom: '1.15rem',
              }}
            >
              Move Smarter. Move Faster. Move with{' '}
              <span
                style={{
                  background: isPublicTheme
                    ? 'linear-gradient(135deg, #0d9488 0%, #2563eb 100%)'
                    : 'linear-gradient(135deg, #60a5fa 0%, #38bdf8 60%, #e0f2fe 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                }}
              >
                MOVEX.
              </span>
            </h1>

            <p
              className="movex-hero-stagger-2"
              style={{
                fontSize: 'clamp(1rem, 1.8vw, 1.16rem)',
                color: isPublicTheme ? '#64748B' : '#cbd5e1',
                lineHeight: 1.68,
                maxWidth: '570px',
                marginBottom: '1.85rem',
              }}
            >
              One unified platform for daily <strong style={isPublicTheme ? { color: '#172033' } : undefined}>passenger rides</strong>, secure <strong style={isPublicTheme ? { color: '#172033' } : undefined}>parcel delivery</strong>, and stress-free <strong style={isPublicTheme ? { color: '#172033' } : undefined}>room shifting</strong> — connecting urban and neighborhood routes transparently.
            </p>

            {/* Primary & Secondary Hero Buttons */}
            <div
              className="movex-hero-stagger-3"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.9rem',
                marginBottom: '2rem',
              }}
            >
              <Link
                to={getStartedTarget}
                id="landing-hero-get-started-btn"
                className="landing-btn-primary"
              >
                <span>{isAuthenticated ? 'Go to Dashboard' : 'Get Started'}</span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                to="/services"
                id="landing-hero-explore-btn"
                className={isPublicTheme ? 'landing-btn-secondary-light' : 'landing-btn-secondary'}
              >
                <span>Explore Services</span>
              </Link>
            </div>

            {/* Quick Verified Fleet Rates */}
            <div
              className="movex-hero-stagger-3"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))',
                gap: '0.75rem',
              }}
            >
              {[
                { headline: '₹5 – ₹25 / km', sub: 'E-Rickshaw, Bike, Auto & Car' },
                { headline: 'Up to 50 km', sub: 'Truck parcel delivery limit' },
                { headline: '1 RK – 3 BHK', sub: 'Mini Truck room shifting' },
              ].map((stat) => (
                <div
                  key={stat.headline}
                  className={isPublicTheme ? undefined : 'movex-glass-dark'}
                  style={{
                    borderRadius: '14px',
                    padding: '0.85rem 0.95rem',
                    ...(isPublicTheme
                      ? {
                          backgroundColor: '#FFFFFF',
                          border: '1px solid #EDE2C2',
                          boxShadow: '0 4px 12px -4px rgba(23, 32, 51, 0.06)',
                        }
                      : {}),
                  }}
                >
                  <div style={{ fontSize: '0.95rem', fontWeight: '800', color: isPublicTheme ? '#0d9488' : '#7dd3fc', fontFamily: 'var(--font-heading)' }}>
                    {stat.headline}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: isPublicTheme ? '#64748B' : '#cbd5e1', marginTop: '0.15rem' }}>
                    {stat.sub}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Animated City Skyline, Route Map & Moving Vehicles Canvas */}
          <div className="movex-hero-stagger-2" style={{ minWidth: 0 }}>
            <HeroMobilityScene />
          </div>
        </div>
      </section>

      {/* ── 2. ANIMATED SERVICES SECTION ── */}
      <section
        id="services"
        style={{
          padding: 'clamp(3rem, 6vw, 5.5rem) clamp(1rem, 3.5vw, 1.75rem)',
          backgroundColor: isPublicTheme ? '#FFFDF5' : '#ffffff',
          borderBottom: isPublicTheme ? '1px solid #EFE4C4' : '1px solid #e2e8f0',
        }}
      >
        <div style={{ maxWidth: '1240px', margin: '0 auto' }}>
          <RevealBlock style={{ textAlign: 'center', maxWidth: '720px', margin: '0 auto 3rem' }}>
            <span
              style={{
                display: 'inline-block',
                padding: '0.32rem 0.9rem',
                borderRadius: '9999px',
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                color: '#1d4ed8',
                fontSize: '0.76rem',
                fontWeight: '800',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                marginBottom: '0.8rem',
              }}
            >
              OUR SERVICES
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(1.9rem, 3.8vw, 2.7rem)',
                fontWeight: '900',
                color: '#0b1736',
                letterSpacing: '-0.025em',
                marginBottom: '0.75rem',
              }}
            >
              Rides, parcels &amp; moving trucks built for every trip
            </h2>
            <p style={{ fontSize: '1rem', color: '#475569', lineHeight: 1.65 }}>
              Select the exact vehicle tier for your commute, local package, or household relocation with upfront rate clarity.
            </p>
          </RevealBlock>

          {/* 6 Animated Service Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))',
              gap: '1.35rem',
              marginBottom: '2.5rem',
            }}
          >
            {animatedServiceCards.map((svc) => {
              const VehicleIllustration = svc.Illustration;
              return (
                <RevealBlock
                  key={svc.id}
                  id={svc.id}
                  className="movex-landing-card movex-glass-light"
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: isPublicTheme ? '1px solid #EDE2C2' : '1px solid #dbeafe',
                    borderRadius: '20px',
                    padding: 'clamp(1.25rem, 3.5vw, 1.65rem)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxShadow: '0 10px 26px -12px rgba(15, 23, 42, 0.08)',
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: '1rem',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: '800',
                          letterSpacing: '0.05em',
                          color: '#1d4ed8',
                          backgroundColor: '#eff6ff',
                          border: '1px solid #bfdbfe',
                          padding: '0.26rem 0.65rem',
                          borderRadius: '9999px',
                        }}
                      >
                        {svc.badge}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-heading)',
                          fontSize: '0.96rem',
                          fontWeight: '900',
                          color: '#0b1736',
                          backgroundColor: svc.accentBg,
                          padding: '0.32rem 0.72rem',
                          borderRadius: '10px',
                        }}
                      >
                        {svc.rate}
                      </span>
                    </div>

                    <div
                      className="movex-vehicle-bob"
                      style={{
                        height: '66px',
                        borderRadius: '14px',
                        background: `linear-gradient(135deg, ${svc.accentBg}, rgba(248, 250, 252, 0.9))`,
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: '1.1rem',
                      }}
                    >
                      <VehicleIllustration width={92} height={46} />
                    </div>

                    <h3
                      style={{
                        fontFamily: 'var(--font-heading)',
                        fontSize: '1.22rem',
                        fontWeight: '800',
                        color: '#0b1736',
                        marginBottom: '0.45rem',
                      }}
                    >
                      {svc.title} — <span style={{ color: '#2563eb' }}>{svc.rate}</span>
                    </h3>
                    <p style={{ fontSize: '0.9rem', color: '#475569', lineHeight: 1.6, marginBottom: '1.35rem' }}>
                      {svc.description}
                    </p>
                  </div>

                  <Link
                    to={svc.to}
                    className="btn-primary"
                    style={{
                      width: '100%',
                      justifyContent: 'center',
                      background: 'linear-gradient(135deg, #2563eb, #0284c7)',
                    }}
                  >
                    {svc.ctaLabel} →
                  </Link>
                </RevealBlock>
              );
            })}
          </div>

          {/* Expandable Full 14-Service Catalogue Explorer */}
          <div style={{ textAlign: 'center' }}>
            <button
              id="toggle-full-catalogue-btn"
              type="button"
              onClick={() => setShowFullCatalogue((prev) => !prev)}
              className="btn-ghost"
              style={{
                borderColor: '#93c5fd',
                color: '#1d4ed8',
                fontWeight: '700',
              }}
            >
              {showFullCatalogue ? 'Hide All 14 MOVEX Services ▲' : 'View All 14 MOVEX Services ▼'}
            </button>
          </div>

          {showFullCatalogue && (
            <div style={{ marginTop: '2rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', justifyContent: 'center', marginBottom: '1.5rem' }}>
                <button
                  type="button"
                  onClick={() => setCatalogCategoryFilter('ALL')}
                  className={catalogCategoryFilter === 'ALL' ? 'btn-primary' : 'btn-ghost'}
                  style={catalogCategoryFilter === 'ALL' ? { background: '#2563eb' } : {}}
                >
                  All 14 Services
                </button>
                {SERVICE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCatalogCategoryFilter(cat.id)}
                    className={catalogCategoryFilter === cat.id ? 'btn-primary' : 'btn-ghost'}
                    style={catalogCategoryFilter === cat.id ? { background: '#2563eb' } : {}}
                  >
                    {cat.shortLabel}
                  </button>
                ))}
              </div>

              <div className="catalogue-services-grid">
                {visibleShowcaseServices.map((svc) => (
                  <Link
                    key={svc.id}
                    to={`/services/${svc.slug}`}
                    className="movex-landing-card"
                    style={{
                      textDecoration: 'none',
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '14px',
                      padding: '1.15rem',
                      color: '#0f172a',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '0.65rem',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.55rem' }}>
                        <span style={{ fontSize: '1.5rem' }}>{svc.icon}</span>
                        <span style={{ fontSize: '0.68rem', fontWeight: '700', color: '#1d4ed8', backgroundColor: '#eff6ff', padding: '0.18rem 0.5rem', borderRadius: '9999px' }}>
                          {svc.categoryLabel}
                        </span>
                      </div>
                      <h4 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', fontWeight: '800', marginBottom: '0.35rem' }}>
                        {svc.name}
                      </h4>
                      <p style={{ fontSize: '0.82rem', color: '#475569', lineHeight: 1.5, margin: 0 }}>
                        {svc.shortDescription}
                      </p>
                    </div>
                    <span style={{ fontSize: '0.78rem', fontWeight: '700', color: '#2563eb' }}>
                      View details →
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── 3. HOW MOVEX WORKS (4 ANIMATED STEPS) ── */}
      <section
        id="how-it-works"
        style={{
          padding: 'clamp(3rem, 6vw, 5.5rem) clamp(1rem, 3.5vw, 1.75rem)',
          backgroundColor: isPublicTheme ? '#FFF9E8' : '#f1f5f9',
          borderBottom: isPublicTheme ? '1px solid #EFE4C4' : '1px solid #e2e8f0',
        }}
      >
        <div style={{ maxWidth: '1240px', margin: '0 auto' }}>
          <RevealBlock style={{ textAlign: 'center', maxWidth: '720px', margin: '0 auto 3.25rem' }}>
            <span
              style={{
                display: 'inline-block',
                padding: '0.32rem 0.9rem',
                borderRadius: '9999px',
                backgroundColor: isPublicTheme ? '#FFFFFF' : '#dbeafe',
                border: isPublicTheme ? '1px solid #E5D9B6' : '1px solid #93c5fd',
                color: isPublicTheme ? '#0d9488' : '#1e40af',
                fontSize: '0.76rem',
                fontWeight: '800',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                marginBottom: '0.8rem',
              }}
            >
              HOW MOVEX WORKS
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(1.75rem, 3.8vw, 2.7rem)',
                fontWeight: '900',
                color: isPublicTheme ? '#172033' : '#0b1736',
                letterSpacing: '-0.025em',
              }}
            >
              Move from search to booking in 4 quick steps
            </h2>
          </RevealBlock>

          <div className="workflow-steps-grid">
            {howItWorksSteps.map((st, idx) => (
              <RevealBlock
                key={st.step}
                className="movex-landing-card movex-glass-light"
                style={{
                  backgroundColor: '#FFFFFF',
                  border: isPublicTheme ? '1px solid #EDE2C2' : '1px solid #dbeafe',
                  borderRadius: '18px',
                  padding: 'clamp(1.25rem, 3.5vw, 1.65rem)',
                  position: 'relative',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
                  <span
                    style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '12px',
                      background: 'linear-gradient(135deg, #2563eb, #0284c7)',
                      color: '#ffffff',
                      fontFamily: 'var(--font-heading)',
                      fontWeight: '900',
                      fontSize: '1.02rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 6px 14px -4px rgba(37, 99, 235, 0.45)',
                    }}
                  >
                    {st.step}
                  </span>
                  {idx < howItWorksSteps.length - 1 && (
                    <span
                      aria-hidden="true"
                      style={{
                        flex: 1,
                        height: '2px',
                        background: 'linear-gradient(90deg, #3b82f6, rgba(59, 130, 246, 0.15))',
                      }}
                    />
                  )}
                </div>
                <h3
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: '1.12rem',
                    fontWeight: '800',
                    color: '#0b1736',
                    marginBottom: '0.55rem',
                  }}
                >
                  {st.title}
                </h3>
                <p style={{ fontSize: '0.88rem', color: '#475569', lineHeight: 1.6, margin: 0 }}>
                  {st.desc}
                </p>
              </RevealBlock>
            ))}
          </div>
        </div>
      </section>

      {/* ── 4. WHY CHOOSE MOVEX? (ANIMATED COUNTERS & FEATURE CARDS) ── */}
      <section
        id="why-movex"
        style={{
          padding: 'clamp(3rem, 6vw, 5.5rem) clamp(1rem, 3.5vw, 1.75rem)',
          background: isPublicTheme
            ? '#FFFDF5'
            : 'linear-gradient(160deg, #070f26 0%, #0d1e47 55%, #0f2961 100%)',
          color: isPublicTheme ? '#172033' : '#ffffff',
          borderBottom: isPublicTheme ? '1px solid #EFE4C4' : '1px solid rgba(148, 163, 184, 0.2)',
        }}
      >
        <div id="safety-transparency" ref={whyRef} style={{ maxWidth: '1240px', margin: '0 auto' }}>
          <div style={{ textAlign: 'center', maxWidth: '720px', margin: '0 auto 2.75rem' }}>
            <span
              style={{
                display: 'inline-block',
                padding: '0.32rem 0.9rem',
                borderRadius: '9999px',
                backgroundColor: isPublicTheme ? '#FFF9E8' : 'rgba(56, 189, 248, 0.16)',
                border: isPublicTheme ? '1px solid #E5D9B6' : '1px solid rgba(96, 165, 250, 0.35)',
                color: isPublicTheme ? '#0d9488' : '#93c5fd',
                fontSize: '0.76rem',
                fontWeight: '800',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                marginBottom: '0.8rem',
              }}
            >
              WHY CHOOSE MOVEX?
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'clamp(1.75rem, 3.8vw, 2.7rem)',
                fontWeight: '900',
                color: isPublicTheme ? '#172033' : '#ffffff',
                letterSpacing: '-0.025em',
                marginBottom: '0.75rem',
              }}
            >
              Modern mobility engineering built for trust
            </h2>
            <p style={{ fontSize: '0.98rem', color: isPublicTheme ? '#64748B' : '#cbd5e1', lineHeight: 1.65 }}>
              Transparent pricing, verified onboarding controls, and real road-network routing across passenger and freight journeys.
            </p>
          </div>

          {/* Verified Platform Animated Counters Row */}
          <div
            id="statistics"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))',
              gap: '1.15rem',
              marginBottom: '2.5rem',
            }}
          >
            {[
              { id: 'stat-services-offered', value: `${servicesCount}`, label: 'Services Offered' },
              { id: 'stat-vehicle-categories', value: `${vehicleCategoryCount}`, label: 'Vehicle Categories' },
              { id: 'stat-booking-steps', value: `${bookingStepsCount}-Step`, label: 'Booking Workflow' },
              { id: 'stat-platform-commission', value: '₹0', label: 'Platform Commission (Demo)' },
            ].map((counter) => (
              <div
                key={counter.id}
                id={counter.id}
                className={isPublicTheme ? undefined : 'movex-glass-dark'}
                style={{
                  borderRadius: '16px',
                  padding: '1.35rem 1.25rem',
                  textAlign: 'center',
                  ...(isPublicTheme
                    ? {
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #EDE2C2',
                        boxShadow: '0 8px 20px -12px rgba(23, 32, 51, 0.08)',
                      }
                    : {}),
                }}
              >
                <div
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: 'clamp(2rem, 3.4vw, 2.6rem)',
                    fontWeight: '900',
                    color: isPublicTheme ? '#2563eb' : '#60a5fa',
                    lineHeight: 1.1,
                    marginBottom: '0.35rem',
                  }}
                >
                  {counter.value}
                </div>
                <div style={{ fontSize: '0.88rem', fontWeight: '700', color: isPublicTheme ? '#64748B' : '#e2e8f0' }}>
                  {counter.label}
                </div>
              </div>
            ))}
          </div>

          {/* 6 Animated Feature Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))',
              gap: '1.35rem',
            }}
          >
            {whyChooseFeatures.map((item) => (
              <RevealBlock
                key={item.title}
                className={isPublicTheme ? 'movex-landing-card' : 'movex-landing-card movex-glass-dark'}
                style={{
                  borderRadius: '18px',
                  padding: 'clamp(1.25rem, 3.5vw, 1.7rem)',
                  ...(isPublicTheme
                    ? {
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #EDE2C2',
                        boxShadow: '0 10px 24px -12px rgba(23, 32, 51, 0.08)',
                      }
                    : {}),
                }}
              >
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '12px',
                    backgroundColor: isPublicTheme ? '#eff6ff' : 'rgba(239, 246, 255, 0.96)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '1.1rem',
                  }}
                >
                  <FeatureSvgIcon type={item.icon} />
                </div>
                <h3
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: '1.14rem',
                    fontWeight: '800',
                    color: isPublicTheme ? '#172033' : '#ffffff',
                    marginBottom: '0.5rem',
                  }}
                >
                  {item.title}
                </h3>
                <p style={{ fontSize: '0.89rem', color: isPublicTheme ? '#64748B' : '#cbd5e1', lineHeight: 1.62, margin: 0 }}>
                  {item.desc}
                </p>
              </RevealBlock>
            ))}
          </div>
        </div>
      </section>

      {/* ── 5. DRIVER PARTNER BANNER ── */}
      <section
        id="driver-partner"
        style={{
          padding: 'clamp(3rem, 6vw, 5.25rem) clamp(1rem, 3.5vw, 1.75rem)',
          backgroundColor: isPublicTheme ? '#FFF9E8' : '#f8fafc',
          borderBottom: isPublicTheme ? '1px solid #EFE4C4' : '1px solid #e2e8f0',
        }}
      >
        <div style={{ maxWidth: '1240px', margin: '0 auto' }}>
          <RevealBlock
            style={{
              background: isPublicTheme
                ? '#FFFFFF'
                : 'linear-gradient(145deg, #0b1736 0%, #132a5e 55%, #1e3a8a 100%)',
              borderRadius: '24px',
              padding: 'clamp(1.5rem, 4.5vw, 3.5rem)',
              color: isPublicTheme ? '#172033' : '#ffffff',
              border: isPublicTheme ? '1.5px solid #E5D9B6' : '1px solid rgba(96, 165, 250, 0.3)',
              boxShadow: isPublicTheme
                ? '0 20px 44px -18px rgba(23, 32, 51, 0.12)'
                : '0 24px 48px -18px rgba(11, 23, 54, 0.5)',
            }}
          >
            <div className="driver-partner-grid">
              <div>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '0.3rem 0.85rem',
                    borderRadius: '9999px',
                    backgroundColor: isPublicTheme ? '#FFF9E8' : 'rgba(56, 189, 248, 0.16)',
                    border: isPublicTheme ? '1px solid #E5D9B6' : '1px solid rgba(56, 189, 248, 0.35)',
                    color: isPublicTheme ? '#0d9488' : '#7dd3fc',
                    fontSize: '0.76rem',
                    fontWeight: '800',
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    marginBottom: '1rem',
                  }}
                >
                  DRIVER PARTNER PORTAL
                </span>
                <h2
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: 'clamp(1.75rem, 3.8vw, 2.75rem)',
                    fontWeight: '900',
                    color: isPublicTheme ? '#172033' : '#ffffff',
                    lineHeight: 1.15,
                    marginBottom: '0.85rem',
                  }}
                >
                  Drive with MOVEX
                </h2>
                <p style={{ fontSize: '1.02rem', color: isPublicTheme ? '#64748B' : '#dbeafe', lineHeight: 1.65, marginBottom: '1.5rem' }}>
                  Join MOVEX as a Driver Partner and start earning with your vehicle.
                </p>

                <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap' }}>
                  <Link
                    to="/login?role=driver"
                    id="homepage-driver-login-cta"
                    className="landing-btn-primary"
                  >
                    <span>Driver Portal</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                  <Link
                    to="/driver/register"
                    id="homepage-driver-register-cta"
                    className={isPublicTheme ? 'landing-btn-secondary-light' : 'landing-btn-secondary'}
                  >
                    <span>Become a Driver / Register</span>
                  </Link>
                </div>
              </div>

              <div
                className={isPublicTheme ? undefined : 'movex-glass-dark'}
                style={{
                  borderRadius: '18px',
                  padding: 'clamp(1rem, 3vw, 1.35rem)',
                  ...(isPublicTheme
                    ? {
                        backgroundColor: '#FFFDF5',
                        border: '1px solid #EDE2C2',
                      }
                    : {}),
                }}
              >
                <div style={{ fontSize: '0.8rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', color: isPublicTheme ? '#0d9488' : '#93c5fd', marginBottom: '0.9rem' }}>
                  Eligible Driver Vehicle Categories
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))', gap: '0.65rem' }}>
                  {[
                    { label: 'Bike Driver', icon: '🏍️', service: 'BIKE_TAXI' },
                    { label: 'Auto Driver', icon: '🛺', service: 'AUTO_RICKSHAW' },
                    { label: 'Car Driver', icon: '🚗', service: 'CAR_CAB' },
                    { label: 'Electric Rickshaw Driver', icon: '⚡', service: 'E_RICKSHAW' },
                    { label: 'Mini Truck / Parcel Driver', icon: '🚚', service: 'MINI_TRUCK' },
                  ].map((item) => (
                    <Link
                      key={item.label}
                      to={`/driver/register?service=${item.service}`}
                      className={isPublicTheme ? 'movex-driver-vehicle-pill--light' : 'movex-driver-vehicle-pill'}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.55rem',
                        padding: '0.68rem 0.8rem',
                        borderRadius: '10px',
                        backgroundColor: isPublicTheme ? '#FFFFFF' : 'rgba(15, 23, 42, 0.65)',
                        border: isPublicTheme ? '1px solid #E2E8F0' : '1px solid rgba(56, 189, 248, 0.25)',
                        color: isPublicTheme ? '#172033' : '#f8fafc',
                        fontSize: '0.82rem',
                        fontWeight: '700',
                        textDecoration: 'none',
                      }}
                    >
                      <span aria-hidden="true" style={{ fontSize: '1.1rem' }}>{item.icon}</span>
                      <span>{item.label}</span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </RevealBlock>
        </div>
      </section>

      {/* ── 6. ABOUT MOVEX (#about) & FINAL CTA ── */}
      <section
        id="about"
        style={{
          padding: 'clamp(3rem, 5vw, 4.25rem) clamp(1rem, 3.5vw, 1.75rem)',
          backgroundColor: isPublicTheme ? '#FFFDF5' : '#ffffff',
          borderBottom: isPublicTheme ? '1px solid #EFE4C4' : '1px solid #e2e8f0',
        }}
      >
        <div style={{ maxWidth: '1240px', margin: '0 auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '2rem', alignItems: 'center' }}>
          <div>
            <span
              style={{
                display: 'inline-block',
                padding: '0.28rem 0.8rem',
                borderRadius: '9999px',
                backgroundColor: isPublicTheme ? '#FFF9E8' : '#eff6ff',
                border: isPublicTheme ? '1px solid #E5D9B6' : undefined,
                color: isPublicTheme ? '#0d9488' : '#1d4ed8',
                fontSize: '0.75rem',
                fontWeight: '800',
                letterSpacing: '0.05em',
                marginBottom: '0.75rem',
              }}
            >
              ABOUT US
            </span>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: 'clamp(1.6rem, 3vw, 2.2rem)', fontWeight: '900', color: isPublicTheme ? '#172033' : '#0b1736', marginBottom: '0.75rem' }}>
              Designed in Indore for daily commutes, deliveries &amp; home moves
            </h2>
            <p style={{ fontSize: '0.95rem', color: isPublicTheme ? '#64748B' : '#475569', lineHeight: 1.7, margin: 0 }}>
              MOVEX brings passenger rides, parcel logistics, and Mini Truck home shifting together with verified driver onboarding, road-network distance routing, and strict DEMO_MODE transparency.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))', gap: '0.9rem' }}>
            {[
              { title: 'Passenger Mobility', desc: 'Bike, Auto, Car, and Electric Rickshaw options tailored to distance.' },
              { title: 'Parcel Logistics', desc: 'Bike, Electric Rickshaw & Truck parcels up to 50 km with PIN verification.' },
              { title: 'Room Shifting', desc: 'Mini Truck relocation options from Few Items up to 3 BHK.' },
            ].map((pill) => (
              <div
                key={pill.title}
                style={{
                  backgroundColor: isPublicTheme ? '#FFFFFF' : '#f8fafc',
                  border: isPublicTheme ? '1px solid #EDE2C2' : '1px solid #e2e8f0',
                  borderRadius: '14px',
                  padding: '1.15rem',
                }}
              >
                <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '0.98rem', fontWeight: '800', color: isPublicTheme ? '#172033' : '#0b1736', marginBottom: '0.35rem' }}>
                  {pill.title}
                </h3>
                <p style={{ fontSize: '0.82rem', color: isPublicTheme ? '#64748B' : '#475569', lineHeight: 1.55, margin: 0 }}>
                  {pill.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="final-cta"
        style={{
          padding: 'clamp(3rem, 6vw, 5.25rem) clamp(1rem, 3.5vw, 1.75rem)',
          background: isPublicTheme
            ? '#FFF9E8'
            : 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 55%, #e0f2fe 100%)',
        }}
      >
        <RevealBlock
          style={{
            maxWidth: '880px',
            margin: '0 auto',
            textAlign: 'center',
            ...(isPublicTheme
              ? {
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #EDE2C2',
                  borderRadius: '24px',
                  padding: 'clamp(2rem, 5vw, 3.25rem) clamp(1.25rem, 4vw, 2.5rem)',
                  boxShadow: '0 16px 36px -18px rgba(23, 32, 51, 0.1)',
                }
              : {}),
          }}
        >
          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(1.75rem, 4.2vw, 3rem)',
              fontWeight: '900',
              color: isPublicTheme ? '#172033' : '#0b1736',
              letterSpacing: '-0.025em',
              marginBottom: '0.9rem',
            }}
          >
            Ready to Move Smarter with MOVEX?
          </h2>
          <p style={{ fontSize: 'clamp(0.95rem, 2vw, 1.05rem)', color: isPublicTheme ? '#64748B' : '#334155', lineHeight: 1.65, maxWidth: '580px', margin: '0 auto 2rem' }}>
            Create an account or sign in to calculate road routes, explore all 14 services, or manage your Driver Partner profile.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <Link
              to={getStartedTarget}
              id="landing-final-get-started-btn"
              className="landing-btn-primary"
            >
              <span>{isAuthenticated ? 'Go to Dashboard' : 'Get Started'}</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link
              to={signInTarget}
              id="landing-final-signin-btn"
              className="btn-ghost"
              style={{
                minHeight: '48px',
                padding: '0.85rem 1.65rem',
                borderRadius: '12px',
                backgroundColor: '#ffffff',
                border: isPublicTheme ? '1.5px solid #cbd5e1' : '1.5px solid #93c5fd',
                color: isPublicTheme ? '#172033' : '#0b1736',
                fontWeight: '800',
                fontSize: '0.96rem',
              }}
            >
              <span>{isAuthenticated ? 'Book or Open App' : 'Sign In'}</span>
            </Link>
          </div>
        </RevealBlock>
      </section>
    </div>
  );
}

export default HomePage;

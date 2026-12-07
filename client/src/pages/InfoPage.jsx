/**
 * MOVEX — Public Informational & Governance Pages (/help, /terms, /privacy)
 *
 * Accessible without authentication from Footer links so every visitor link
 * resolves cleanly with accurate DEMO_MODE=true and DPDP Act 2023 disclosures.
 */

import { Link } from 'react-router-dom';

const DOC_CONTENT = {
  help: {
    badge: 'HELP & SUPPORT',
    title: 'MOVEX Help & Support',
    subtitle: 'Guidance for booking passenger rides, parcel deliveries, room shifting, and driver partner onboarding.',
    cards: [
      {
        heading: 'How to Book a Ride or Delivery',
        body: 'Sign in or create a free passenger account, select from Bike, Auto, Car, Electric Rickshaw, Parcel Delivery, or Room Shifting, enter pickup and destination locations, and review your upfront road-distance fare estimate.',
      },
      {
        heading: 'Parcel & Room Shifting Safety',
        body: 'Mini Truck parcel deliveries operate within a 50 km distance limit. Parcel and freight bookings include Dual-PIN handover verification for sender pickup and recipient delivery.',
      },
      {
        heading: 'Driver Partner Onboarding',
        body: 'Register via the Driver Portal (/driver/register), upload required Driving Licence, Vehicle RC, and Insurance documents, accept the DPDP Act 2023 consent notice, and await verification approval before signing in.',
      },
      {
        heading: 'Direct Support Contact',
        body: 'For platform inquiries or grievance redressal during controlled demonstration testing in Indore District, email aloksingh10082005@gmail.com.',
      },
    ],
  },
  terms: {
    badge: 'TERMS & CONDITIONS',
    title: 'MOVEX Terms & Platform Disclosures',
    subtitle: 'Transparent rules governing controlled demonstration mode usage across passenger, parcel, freight, and driver roles.',
    cards: [
      {
        heading: '1. Controlled Demonstration Environment (DEMO_MODE=true)',
        body: 'MOVEX currently operates strictly in controlled demonstration and simulation mode. Shown fares are indicative road-distance estimates, live commercial dispatch is disabled, and zero real financial payments are processed.',
      },
      {
        heading: '2. Service Boundaries',
        body: 'Passenger rides support Bike (₹12/km), Auto (₹18/km), Car (₹25/km), and Electric Rickshaw (₹5/km) rate structures. Truck parcel delivery is capped at 50 km. Room shifting offers Few Items, 1 RK, 1 BHK, 2 BHK, and 3 BHK Mini Truck options.',
      },
      {
        heading: '3. Account & Role Separation',
        body: 'Passenger, Driver, and Admin portals maintain strict backend role isolation. Driver partners must hold valid vehicle and statutory permits for commercial activation once non-demo pilot gates are satisfied.',
      },
    ],
  },
  privacy: {
    badge: 'PRIVACY POLICY',
    title: 'MOVEX Privacy & Data Protection Notice',
    subtitle: 'Aligned with the Digital Personal Data Protection (DPDP) Act 2023 for customer privacy and encrypted driver records.',
    cards: [
      {
        heading: 'Contact Privacy & Phone Masking',
        body: 'Matched driver and passenger views mask direct contact numbers and protect sensitive trip handover PINs from unauthorized exposure.',
      },
      {
        heading: 'Encrypted Driver Document Vault',
        body: 'Driver verification documents (Driving Licence, RC, Insurance, Permits) are stored using authenticated encryption at rest and processed only upon explicit DPDP Act 2023 statutory consent.',
      },
      {
        heading: 'Session Security',
        body: 'Authentication sessions use HttpOnly cookies with server-side logout revocation and strict administrative access controls restricted to authorized Super Admin verification.',
      },
    ],
  },
};

function InfoPage({ docKey = 'help' }) {
  const doc = DOC_CONTENT[docKey] || DOC_CONTENT.help;

  return (
    <div style={{ backgroundColor: '#f8fafc', minHeight: 'calc(100vh - 200px)', padding: 'clamp(2.5rem, 5vw, 4rem) 1.25rem' }}>
      <div style={{ maxWidth: '920px', margin: '0 auto' }}>
        <div style={{ marginBottom: '2rem' }}>
          <span
            style={{
              display: 'inline-block',
              padding: '0.28rem 0.85rem',
              borderRadius: '9999px',
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              color: '#1d4ed8',
              fontSize: '0.74rem',
              fontWeight: '800',
              letterSpacing: '0.06em',
              marginBottom: '0.75rem',
            }}
          >
            {doc.badge}
          </span>
          <h1
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(1.8rem, 3.6vw, 2.5rem)',
              fontWeight: '900',
              color: '#0b1736',
              marginBottom: '0.65rem',
            }}
          >
            {doc.title}
          </h1>
          <p style={{ fontSize: '1rem', color: '#475569', lineHeight: 1.65 }}>
            {doc.subtitle}
          </p>
        </div>

        <div style={{ display: 'grid', gap: '1.1rem', marginBottom: '2.25rem' }}>
          {doc.cards.map((card) => (
            <section
              key={card.heading}
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '16px',
                padding: '1.4rem 1.6rem',
                boxShadow: '0 4px 12px -6px rgba(15, 23, 42, 0.08)',
              }}
            >
              <h2
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: '1.1rem',
                  fontWeight: '800',
                  color: '#0b1736',
                  marginBottom: '0.45rem',
                }}
              >
                {card.heading}
              </h2>
              <p style={{ fontSize: '0.92rem', color: '#475569', lineHeight: 1.65, margin: 0 }}>
                {card.body}
              </p>
            </section>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap' }}>
          <Link to="/" className="btn-primary" style={{ background: 'linear-gradient(135deg, #2563eb, #0284c7)' }}>
            ← Back to MOVEX Home
          </Link>
          <Link to="/services" className="btn-ghost">
            Explore Services
          </Link>
        </div>
      </div>
    </div>
  );
}

export default InfoPage;

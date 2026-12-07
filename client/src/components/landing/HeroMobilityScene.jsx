/**
 * MOVEX — Hero Animated Mobility Scene
 *
 * Interactive-style vector transit canvas featuring:
 *  - Self-drawing blue/cyan route curve on an urban grid map
 *  - Pulsing Pickup & Destination location pins
 *  - Subtle floating status cards
 *  - Animated multi-lane transit corridor showcasing all 5 MOVEX vehicles:
 *    Bike, Auto Rickshaw, Car, Electric Rickshaw, and Mini Truck.
 */

import {
  AutoRickshawSvg,
  BikeSvg,
  CarSvg,
  ElectricRickshawSvg,
  MiniTruckSvg,
} from './VehicleIllustrations.jsx';

const ROAD_LANES = [
  {
    id: 'lane-upper',
    label: 'Express Commute & EV',
    vehicles: [
      { id: 'bike', name: 'Bike', duration: '11s', delay: '-1.5s', Component: BikeSvg },
      { id: 'car', name: 'Car', duration: '11s', delay: '-7s', Component: CarSvg },
    ],
  },
  {
    id: 'lane-middle',
    label: 'Doorstep Auto & E-Rickshaw',
    vehicles: [
      { id: 'auto', name: 'Auto Rickshaw', duration: '13.5s', delay: '-2.5s', Component: AutoRickshawSvg },
      { id: 'erickshaw', name: 'Electric Rickshaw', duration: '13.5s', delay: '-9.2s', Component: ElectricRickshawSvg },
    ],
  },
  {
    id: 'lane-freight',
    label: 'Parcels & Room Shifting',
    vehicles: [
      { id: 'truck', name: 'Mini Truck', duration: '16s', delay: '-4s', Component: MiniTruckSvg },
    ],
  },
];

function HeroMobilityScene() {
  return (
    <div
      id="hero-mobility-scene"
      style={{
        position: 'relative',
        borderRadius: '24px',
        background: 'linear-gradient(160deg, rgba(15, 29, 66, 0.92) 0%, rgba(11, 20, 46, 0.96) 100%)',
        border: '1px solid rgba(96, 165, 250, 0.28)',
        boxShadow: '0 28px 60px -16px rgba(2, 6, 23, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.05) inset',
        padding: 'clamp(1rem, 2.5vw, 1.5rem)',
        overflow: 'hidden',
      }}
    >
      {/* Top Map Chrome */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
          marginBottom: '0.9rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span
            style={{
              width: '9px',
              height: '9px',
              borderRadius: '9999px',
              backgroundColor: '#38bdf8',
              boxShadow: '0 0 10px #38bdf8',
            }}
          />
          <span style={{ fontSize: '0.78rem', fontWeight: '700', color: '#e2e8f0', letterSpacing: '0.03em' }}>
            MOVEX Live Route Network
          </span>
        </div>
        <span
          style={{
            fontSize: '0.7rem',
            fontWeight: '700',
            color: '#93c5fd',
            backgroundColor: 'rgba(37, 99, 235, 0.22)',
            border: '1px solid rgba(96, 165, 250, 0.35)',
            padding: '0.2rem 0.6rem',
            borderRadius: '9999px',
          }}
        >
          Road-Network Routing
        </span>
      </div>

      {/* Animated City Skyline & Vector Route Map Panel */}
      <div
        className="landing-grid-bg"
        style={{
          position: 'relative',
          height: '215px',
          borderRadius: '16px',
          backgroundColor: '#09132e',
          border: '1px solid rgba(148, 163, 184, 0.16)',
          overflow: 'hidden',
          marginBottom: '1rem',
        }}
      >
        {/* Subtle Animated City Skyline Silhouette */}
        <svg
          id="hero-city-skyline"
          className="movex-city-skyline"
          viewBox="0 0 600 95"
          width="108%"
          height="95"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '-2%',
            bottom: 0,
            opacity: 0.55,
            pointerEvents: 'none',
          }}
        >
          <path
            d="M0 95V58H26V34H54V66H76V20H110V48H134V26H164V72H192V14H228V60H254V32H292V68H318V18H352V52H380V28H418V64H446V12H486V56H514V34H550V66H574V24H600V95H0Z"
            fill="rgba(30, 58, 138, 0.52)"
          />
          <rect x="86" y="30" width="5" height="6" fill="rgba(125, 211, 252, 0.45)" />
          <rect x="96" y="30" width="5" height="6" fill="rgba(125, 211, 252, 0.25)" />
          <rect x="202" y="24" width="6" height="7" fill="rgba(125, 211, 252, 0.45)" />
          <rect x="212" y="36" width="6" height="7" fill="rgba(125, 211, 252, 0.35)" />
          <rect x="328" y="28" width="5" height="6" fill="rgba(147, 197, 253, 0.45)" />
          <rect x="458" y="22" width="6" height="7" fill="rgba(125, 211, 252, 0.45)" />
          <rect x="470" y="34" width="6" height="7" fill="rgba(125, 211, 252, 0.3)" />
        </svg>
        {/* Subtle Floating Cards */}
        <div
          className="movex-float-card"
          style={{
            position: 'absolute',
            top: '12px',
            left: '12px',
            zIndex: 3,
            padding: '0.45rem 0.7rem',
            borderRadius: '10px',
            backgroundColor: 'rgba(15, 23, 42, 0.88)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            backdropFilter: 'blur(6px)',
          }}
        >
          <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#38bdf8', textTransform: 'uppercase' }}>
            Pickup Pin
          </div>
          <div style={{ fontSize: '0.76rem', fontWeight: '700', color: '#ffffff' }}>
            City Center / Hub
          </div>
        </div>

        <div
          className="movex-float-card-delayed"
          style={{
            position: 'absolute',
            bottom: '12px',
            right: '12px',
            zIndex: 3,
            padding: '0.45rem 0.7rem',
            borderRadius: '10px',
            backgroundColor: 'rgba(15, 23, 42, 0.88)',
            border: '1px solid rgba(96, 165, 250, 0.35)',
            backdropFilter: 'blur(6px)',
          }}
        >
          <div style={{ fontSize: '0.65rem', fontWeight: '700', color: '#93c5fd', textTransform: 'uppercase' }}>
            Destination Pin
          </div>
          <div style={{ fontSize: '0.76rem', fontWeight: '700', color: '#ffffff' }}>
            Upfront Fare Estimate
          </div>
        </div>

        <svg
          viewBox="0 0 520 210"
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid slice"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="movex-route-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="50%" stopColor="#3b82f6" />
              <stop offset="100%" stopColor="#22d3ee" />
            </linearGradient>
          </defs>

          {/* Subtle Decorative Roads on Map */}
          <path d="M0 55H520M0 145H520M140 0V210M370 0V210" stroke="rgba(148, 163, 184, 0.12)" strokeWidth="2" />
          <path d="M45 190L195 42L485 118" stroke="rgba(59, 130, 246, 0.14)" strokeWidth="10" strokeLinecap="round" fill="none" />

          {/* Self-drawing Road Route Line */}
          <path
            d="M 78 148 C 145 148, 175 68, 256 76 C 328 84, 355 138, 438 66"
            stroke="rgba(37, 99, 235, 0.25)"
            strokeWidth="8"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M 78 148 C 145 148, 175 68, 256 76 C 328 84, 355 138, 438 66"
            className="movex-route-path-draw"
            stroke="url(#movex-route-grad)"
            strokeWidth="4.5"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M 78 148 C 145 148, 175 68, 256 76 C 328 84, 355 138, 438 66"
            className="movex-route-flow-overlay"
            stroke="#e0f2fe"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />

          {/* Pickup Animated Location Pin */}
          <g transform="translate(78, 148)">
            <circle cx="0" cy="0" r="18" fill="rgba(56, 189, 248, 0.28)" className="movex-pin-ring" />
            <circle cx="0" cy="0" r="8.5" fill="#0ea5e9" stroke="#ffffff" strokeWidth="2.5" />
          </g>

          {/* Waypoint Marker */}
          <g transform="translate(256, 76)">
            <circle cx="0" cy="0" r="5" fill="#ffffff" stroke="#2563eb" strokeWidth="2.5" />
          </g>

          {/* Destination Animated Location Pin */}
          <g transform="translate(438, 66)">
            <circle cx="0" cy="0" r="18" fill="rgba(59, 130, 246, 0.34)" className="movex-pin-ring" />
            <path d="M0 -22C-7.2 -22 -13 -16.2 -13 -9C-13 0.2 0 11 0 11C0 11 13 0.2 13 -9C13 -16.2 7.2 -22 0 -22Z" fill="#2563eb" stroke="#ffffff" strokeWidth="2" />
            <circle cx="0" cy="-9" r="4" fill="#ffffff" />
          </g>
        </svg>
      </div>

      {/* Multi-Lane Animated Vehicle Fleet Track (All 5 Fleet Types) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
        {ROAD_LANES.map((lane) => (
          <div
            key={lane.id}
            className="movex-lane-track"
            style={{
              height: '52px',
              borderRadius: '12px',
              backgroundColor: 'rgba(15, 23, 42, 0.85)',
              border: '1px solid rgba(148, 163, 184, 0.18)',
            }}
          >
            {/* Dashed Center Road Line */}
            <div
              className="movex-road-dash-track"
              style={{
                position: 'absolute',
                top: '50%',
                left: 0,
                height: '2px',
                transform: 'translateY(-1px)',
              }}
            />

            {/* Animated Vehicles in Lane */}
            {lane.vehicles.map((v) => {
              const VehicleComp = v.Component;
              return (
                <div
                  key={v.id}
                  className="movex-lane-runner"
                  style={{
                    '--lane-duration': v.duration,
                    '--lane-delay': v.delay,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <VehicleComp width={66} height={34} />
                </div>
              );
            })}

            {/* Subtle Lane Label Chip */}
            <span
              style={{
                position: 'relative',
                zIndex: 2,
                display: 'inline-block',
                margin: '5px 0 0 10px',
                fontSize: '0.62rem',
                fontWeight: '700',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: '#93c5fd',
                backgroundColor: 'rgba(11, 23, 54, 0.8)',
                padding: '0.1rem 0.42rem',
                borderRadius: '4px',
              }}
            >
              {lane.label}
            </span>
          </div>
        ))}
      </div>

      {/* Explicit Vehicle Roster Strip (Accessibility & Quick Label Verification) */}
      <div
        style={{
          marginTop: '0.85rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.4rem',
          justifyContent: 'center',
        }}
      >
        {['Bike', 'Auto Rickshaw', 'Car', 'Electric Rickshaw', 'Mini Truck'].map((vehicle) => (
          <span
            key={vehicle}
            style={{
              fontSize: '0.72rem',
              fontWeight: '600',
              color: '#dbeafe',
              backgroundColor: 'rgba(37, 99, 235, 0.18)',
              border: '1px solid rgba(96, 165, 250, 0.25)',
              padding: '0.24rem 0.6rem',
              borderRadius: '9999px',
            }}
          >
            {vehicle}
          </span>
        ))}
      </div>
    </div>
  );
}

export default HeroMobilityScene;

/**
 * MOVEX — Custom Crisp Vector Vehicle & Service Illustrations
 *
 * Lightweight, zero-dependency inline SVG illustrations designed with a
 * modern blue, white, and deep navy mobility palette. Explicit aspect ratios
 * prevent Cumulative Layout Shift (CLS) on both desktop and mobile viewports.
 */

export function BikeSvg({ width = 76, height = 40, className = '' }) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 88 46"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Rear & Front Wheels */}
      <circle cx="20" cy="34" r="9.5" fill="#0b1736" stroke="#38bdf8" strokeWidth="2.5" />
      <circle cx="20" cy="34" r="3.5" fill="#93c5fd" />
      <circle cx="67" cy="34" r="9.5" fill="#0b1736" stroke="#38bdf8" strokeWidth="2.5" />
      <circle cx="67" cy="34" r="3.5" fill="#93c5fd" />
      {/* Frame & Fuel Tank */}
      <path d="M20 34L36 22H52L67 34" stroke="#60a5fa" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M35 20C38 14 48 13 54 17L50 24H33L35 20Z" fill="#2563eb" />
      {/* Seat */}
      <path d="M23 20C27 18 33 18 37 21L34 24H21L23 20Z" fill="#1e293b" />
      {/* Handlebar & Headlight */}
      <path d="M54 14L61 20L67 34" stroke="#cbd5e1" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M51 12H58" stroke="#f8fafc" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="61.5" cy="18.5" r="3" fill="#fde047" />
    </svg>
  );
}

export function AutoRickshawSvg({ width = 80, height = 42, className = '' }) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 92 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Canopy & Cabin */}
      <path d="M16 14C16 9.5 20 6 25 6H58C64 6 69 10 71 17L76 28V35H14V24L16 14Z" fill="#0f2350" />
      {/* Roof Canopy Accent */}
      <path d="M18 14C18 10 21.5 7 26 7H57C61.5 7 65 9.8 66.5 14H18Z" fill="#0284c7" />
      {/* Lower Body */}
      <path d="M14 25H76V35C76 36.6 74.7 38 73 38H17C15.3 38 14 36.6 14 35V25Z" fill="#2563eb" />
      {/* Windshield & Passenger Cutout */}
      <path d="M23 15H39V24H21L23 15Z" fill="#e0f2fe" />
      <path d="M44 15H63L67 24H44V15Z" fill="#bae6fd" />
      {/* Yellow Classic Stripe & Headlight */}
      <rect x="14" y="29" width="62" height="3.2" fill="#facc15" />
      <circle cx="75.5" cy="27" r="2.6" fill="#fef08a" />
      {/* Wheels */}
      <circle cx="24" cy="38" r="7.5" fill="#070d1e" stroke="#93c5fd" strokeWidth="2.4" />
      <circle cx="24" cy="38" r="2.8" fill="#e2e8f0" />
      <circle cx="66" cy="38" r="7.5" fill="#070d1e" stroke="#93c5fd" strokeWidth="2.4" />
      <circle cx="66" cy="38" r="2.8" fill="#e2e8f0" />
    </svg>
  );
}

export function CarSvg({ width = 88, height = 42, className = '' }) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 100 46"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Cabin Silhouette */}
      <path d="M22 20L33 9H64L77 20H22Z" fill="#1d4ed8" />
      {/* Windows */}
      <path d="M26 19L35 11.5H49V19H26Z" fill="#e0f2fe" />
      <path d="M52 11.5H62.5L72.5 19H52V11.5Z" fill="#bae6fd" />
      {/* Sedan Body */}
      <path d="M10 24C10 21.2 12.2 19 15 19H84C87.8 19 91 22.1 91 26V32C91 33.7 89.7 35 88 35H13C11.3 35 10 33.7 10 32V24Z" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
      <rect x="12" y="25" width="77" height="3.5" rx="1.75" fill="#2563eb" />
      {/* Headlight & Taillight */}
      <rect x="86" y="22.5" width="4.5" height="3" rx="1.2" fill="#fef08a" />
      <rect x="10.5" y="22.5" width="3.5" height="3" rx="1" fill="#f87171" />
      {/* Wheels */}
      <circle cx="26" cy="35.5" r="7.5" fill="#0b1736" stroke="#60a5fa" strokeWidth="2.3" />
      <circle cx="26" cy="35.5" r="3" fill="#e2e8f0" />
      <circle cx="74" cy="35.5" r="7.5" fill="#0b1736" stroke="#60a5fa" strokeWidth="2.3" />
      <circle cx="74" cy="35.5" r="3" fill="#e2e8f0" />
    </svg>
  );
}

export function ElectricRickshawSvg({ width = 82, height = 42, className = '' }) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 94 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Clean EV Roof & Pillars */}
      <rect x="16" y="7" width="54" height="5" rx="2.5" fill="#0ea5e9" />
      <path d="M18 12V27M41 12V27M67 12L72 27" stroke="#93c5fd" strokeWidth="2.4" strokeLinecap="round" />
      {/* EV Body */}
      <path d="M14 25H74C76.2 25 78 26.8 78 29V35C78 36.7 76.7 38 75 38H16C14.3 38 13 36.7 13 35V26C13 25.4 13.4 25 14 25Z" fill="#0284c7" />
      {/* Windshield */}
      <path d="M62 12L67 25H54V12H62Z" fill="#e0f2fe" opacity="0.85" />
      {/* EV Lightning Bolt Badge */}
      <path d="M46 27.5L42.5 32H45.5L44.5 35.8L48.5 31H45.5L46 27.5Z" fill="#fde047" />
      <circle cx="76.5" cy="29.5" r="2.3" fill="#fef08a" />
      {/* Wheels */}
      <circle cx="24" cy="38" r="7" fill="#070d1e" stroke="#38bdf8" strokeWidth="2.4" />
      <circle cx="24" cy="38" r="2.6" fill="#e2e8f0" />
      <circle cx="67" cy="38" r="7" fill="#070d1e" stroke="#38bdf8" strokeWidth="2.4" />
      <circle cx="67" cy="38" r="2.6" fill="#e2e8f0" />
    </svg>
  );
}

export function MiniTruckSvg({ width = 96, height = 44, className = '' }) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 112 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Cargo Container */}
      <rect x="8" y="8" width="58" height="27" rx="3.5" fill="#f8fafc" stroke="#93c5fd" strokeWidth="1.8" />
      <rect x="13" y="13" width="48" height="16" rx="2" fill="#eff6ff" />
      <path d="M20 21H42M20 25H34" stroke="#2563eb" strokeWidth="2.2" strokeLinecap="round" />
      {/* Cab */}
      <path d="M68 15H86C90 15 94 18 96 23L99 30V35H68V15Z" fill="#2563eb" />
      <path d="M72 18H84.5L90 25H72V18Z" fill="#e0f2fe" />
      {/* Chassis */}
      <rect x="8" y="34" width="91" height="4" rx="1.5" fill="#1e3a8a" />
      <rect x="95" y="28" width="4" height="3" rx="1" fill="#fef08a" />
      {/* Wheels */}
      <circle cx="25" cy="38.5" r="7.5" fill="#070d1e" stroke="#60a5fa" strokeWidth="2.5" />
      <circle cx="25" cy="38.5" r="3" fill="#e2e8f0" />
      <circle cx="82" cy="38.5" r="7.5" fill="#070d1e" stroke="#60a5fa" strokeWidth="2.5" />
      <circle cx="82" cy="38.5" r="3" fill="#e2e8f0" />
    </svg>
  );
}

export function ParcelBoxIllustrationSvg({ width = 64, height = 48 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 72 54" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M12 17L36 6L60 17V39L36 50L12 39V17Z" fill="#eff6ff" stroke="#2563eb" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M12 17L36 28L60 17" stroke="#2563eb" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M36 28V50" stroke="#2563eb" strokeWidth="2.2" />
      <path d="M24 11.5L48 22.5" stroke="#0284c7" strokeWidth="3.2" strokeLinecap="round" />
      <rect x="44" y="31" width="10" height="6" rx="1.5" fill="#38bdf8" />
    </svg>
  );
}

export function RoomShiftingIllustrationSvg({ width = 68, height = 48 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 78 54" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      {/* House & Moving Boxes */}
      <path d="M8 24L28 9L48 24V46H8V24Z" fill="#eff6ff" stroke="#1d4ed8" strokeWidth="2.2" strokeLinejoin="round" />
      <rect x="21" y="30" width="14" height="16" rx="2" fill="#93c5fd" />
      {/* Stacked Shifting Boxes */}
      <rect x="44" y="28" width="18" height="18" rx="2.5" fill="#2563eb" stroke="#1e3a8a" strokeWidth="1.5" />
      <rect x="49" y="16" width="16" height="14" rx="2" fill="#38bdf8" stroke="#0369a1" strokeWidth="1.5" />
      <path d="M51 22H63M48 35H58" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

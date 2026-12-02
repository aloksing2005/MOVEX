/**
 * MOVEX — Main Layout (Phase 8.1)
 *
 * Global responsive application shell with sticky Navbar, main content outlet,
 * and site Footer. Standardized canvas background and light palette.
 */

import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import Footer from '../components/Footer.jsx';
import ActiveTripBanner from '../components/ActiveTripBanner.jsx';

function PageFallback() {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 'calc(100vh - 128px)',
        color: 'var(--color-text-muted)',
        fontFamily: 'var(--font-body)',
        fontSize: '0.9rem',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
        <span className="spinner-sm" aria-hidden="true" />
        <span>Loading MOVEX…</span>
      </div>
    </div>
  );
}

function MainLayout() {
  return (
    <div
      id="movex-app-shell"
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        backgroundColor: 'var(--color-bg-canvas)',
        color: 'var(--color-text-primary)',
        width: '100%',
        overflowX: 'clip',
      }}
    >
      <Navbar />
      <main id="main-content" style={{ flex: 1, width: '100%' }}>
        <Suspense fallback={<PageFallback />}>
          <Outlet />
        </Suspense>
      </main>
      <ActiveTripBanner />
      <Footer />
    </div>
  );
}

export default MainLayout;

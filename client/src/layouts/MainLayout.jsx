/**
 * MOVEX — Main Layout (Phase 8.1)
 *
 * Global responsive application shell with sticky Navbar, main content outlet,
 * and site Footer. Standardized canvas background and light palette.
 */

import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import Footer from '../components/Footer.jsx';
import ActiveTripBanner from '../components/ActiveTripBanner.jsx';
import { useAuth } from '../hooks/useAuth.js';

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
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const isPublicHomePage = !isAuthenticated && location.pathname === '/';

  return (
    <div
      id="movex-app-shell"
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        backgroundColor: isPublicHomePage ? '#FFF9E8' : 'var(--color-bg-canvas)',
        color: isPublicHomePage ? '#172033' : 'var(--color-text-primary)',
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

/**
 * MOVEX — Main Layout (Phase 8.1)
 *
 * Global responsive application shell with sticky Navbar, main content outlet,
 * and site Footer. Standardized canvas background and light palette.
 */

import { Outlet } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import Footer from '../components/Footer.jsx';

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
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

export default MainLayout;

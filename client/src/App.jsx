import { lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import MainLayout from './layouts/MainLayout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { useAuth } from './hooks/useAuth.js';
import { isAuthorizedAdminEmail } from './utils/adminAuth.js';

function RoleDashboardRedirect() {
  const { isAuthenticated, loading, user } = useAuth();
  if (loading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.role === 'admin' && isAuthorizedAdminEmail(user?.email)) {
    return <Navigate to="/admin/dashboard" replace />;
  }
  if (user?.role === 'driver') {
    return <Navigate to="/driver/dashboard" replace />;
  }
  return <Navigate to="/customer/dashboard" replace />;
}

const HomePage = lazy(() => import('./pages/HomePage.jsx'));
const ServicesCataloguePage = lazy(() => import('./pages/ServicesCataloguePage.jsx'));
const ServiceDetailPage = lazy(() => import('./pages/ServiceDetailPage.jsx'));
const LoginPage = lazy(() => import('./pages/LoginPage.jsx'));
const RegisterPage = lazy(() => import('./pages/RegisterPage.jsx'));
const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const BookRidePage = lazy(() => import('./pages/BookRidePage.jsx'));
const MyRidesPage = lazy(() => import('./pages/MyRidesPage.jsx'));
const DriverDashboardPage = lazy(() => import('./pages/DriverDashboardPage.jsx'));
const DriverRegisterPage = lazy(() => import('./pages/DriverRegisterPage.jsx'));
const AdminLoginPage = lazy(() => import('./pages/AdminLoginPage.jsx'));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage.jsx'));
const InfoPage = lazy(() => import('./pages/InfoPage.jsx'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage.jsx'));

/**
 * MOVEX — Root Application Router
 *
 * Route structure:
 *  /                  — Public landing page (MainLayout)
 *  /login             — Login page (MainLayout)
 *  /register          — Register page (MainLayout)
 *  /dashboard         — Protected — basic user dashboard
 *  /book-ride         — Protected — passenger ride booking interface (Phase 3)
 *  /my-rides          — Protected — passenger ride history (Phase 3)
 *  /driver/dashboard  — Protected (driver only) — driver console (Phase 4)
 *  *                  — 404 fallback (MainLayout)
 */
function App() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        {/* Public routes */}
        <Route path="/" element={<HomePage />} />
        <Route path="/services" element={<ServicesCataloguePage />} />
        <Route path="/services/:serviceSlug" element={<ServiceDetailPage />} />
        <Route path="/help" element={<InfoPage docKey="help" />} />
        <Route path="/terms" element={<InfoPage docKey="terms" />} />
        <Route path="/privacy" element={<InfoPage docKey="privacy" />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/driver/register" element={<DriverRegisterPage />} />
        <Route path="/driver-register" element={<DriverRegisterPage />} />

        {/* Role-aware legacy /dashboard redirect */}
        <Route path="/dashboard" element={<RoleDashboardRedirect />} />

        {/* Protected Customer routes */}
        <Route
          path="/customer/dashboard"
          element={
            <ProtectedRoute requiredRole="passenger">
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/customer"
          element={
            <ProtectedRoute requiredRole="passenger">
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/book-ride"
          element={
            <ProtectedRoute requiredRole="passenger">
              <BookRidePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/rides/book"
          element={
            <ProtectedRoute requiredRole="passenger">
              <BookRidePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-rides"
          element={
            <ProtectedRoute requiredRole="passenger">
              <MyRidesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/rides/my"
          element={
            <ProtectedRoute requiredRole="passenger">
              <MyRidesPage />
            </ProtectedRoute>
          }
        />

        {/* Protected Driver routes (Phase 4) */}
        <Route
          path="/driver/dashboard"
          element={
            <ProtectedRoute requiredRole="driver">
              <DriverDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/driver"
          element={
            <ProtectedRoute requiredRole="driver">
              <DriverDashboardPage />
            </ProtectedRoute>
          }
        />

        {/* Protected Admin routes (Phase 5) */}
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route
          path="/admin/dashboard"
          element={
            <ProtectedRoute requiredRole="admin">
              <AdminDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute requiredRole="admin">
              <AdminDashboardPage />
            </ProtectedRoute>
          }
        />

        {/* Future routes — add per phase:
            <Route path="/rentals"   element={<ProtectedRoute><RentalsPage /></ProtectedRoute>} />
            <Route path="/logistics" element={<ProtectedRoute><LogisticsPage /></ProtectedRoute>} />
        */}

        {/* 404 fallback */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default App;

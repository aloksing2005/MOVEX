import { lazy } from 'react';
import { Routes, Route } from 'react-router-dom';
import MainLayout from './layouts/MainLayout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';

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
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage.jsx'));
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
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/driver/register" element={<DriverRegisterPage />} />
        <Route path="/driver-register" element={<DriverRegisterPage />} />

        {/* Protected Passenger routes */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/book-ride"
          element={
            <ProtectedRoute>
              <BookRidePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/rides/book"
          element={
            <ProtectedRoute>
              <BookRidePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-rides"
          element={
            <ProtectedRoute>
              <MyRidesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/rides/my"
          element={
            <ProtectedRoute>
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

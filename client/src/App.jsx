import { Routes, Route } from 'react-router-dom';
import MainLayout from './layouts/MainLayout.jsx';
import HomePage from './pages/HomePage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import BookRidePage from './pages/BookRidePage.jsx';
import MyRidesPage from './pages/MyRidesPage.jsx';
import DriverDashboardPage from './pages/DriverDashboardPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';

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
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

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

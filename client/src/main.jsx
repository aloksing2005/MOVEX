import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { ActiveRideProvider } from './context/ActiveRideContext.jsx';
import { PublicConfigProvider } from './context/PublicConfigContext.jsx';
import './index.css';
import 'leaflet/dist/leaflet.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <PublicConfigProvider>
        <AuthProvider>
          <ActiveRideProvider>
            <App />
          </ActiveRideProvider>
        </AuthProvider>
      </PublicConfigProvider>
    </BrowserRouter>
  </StrictMode>,
);


import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiClient } from '../services/apiClient.js';

const INITIAL_FALLBACK_DEMO = import.meta.env.VITE_DEMO_MODE === 'true';

const DEFAULT_PUBLIC_CONFIG = Object.freeze({
  loaded: false,
  demoMode: INITIAL_FALLBACK_DEMO,
  appStage: INITIAL_FALLBACK_DEMO ? 'staging' : 'production',
  commercial: {
    aggregatorLicenseVerified: false,
    dispatchEnabled: false,
    dispatchAuthorized: false,
  },
  driverWorkflow: {
    registrationEnabled: true,
    mobileOtpRequired: true,
    dpdpConsentRequired: true,
    adminApprovalRequired: true,
  },
});

const PublicConfigContext = createContext({
  ...DEFAULT_PUBLIC_CONFIG,
  refreshConfig: async () => {},
});

export function PublicConfigProvider({ children }) {
  const [publicConfig, setPublicConfig] = useState(DEFAULT_PUBLIC_CONFIG);

  const refreshConfig = useCallback(async () => {
    try {
      const response = await apiClient.config.getPublic();
      const data = response?.data || {};
      setPublicConfig({
        loaded: true,
        demoMode: Boolean(data.demoMode),
        appStage: data.appStage || (data.demoMode ? 'staging' : 'production'),
        commercial: {
          aggregatorLicenseVerified: Boolean(data.commercial?.aggregatorLicenseVerified),
          dispatchEnabled: Boolean(data.commercial?.dispatchEnabled),
          dispatchAuthorized: Boolean(data.commercial?.dispatchAuthorized),
        },
        driverWorkflow: {
          registrationEnabled: data.driverWorkflow?.registrationEnabled !== false,
          mobileOtpRequired: data.driverWorkflow?.mobileOtpRequired !== false,
          dpdpConsentRequired: data.driverWorkflow?.dpdpConsentRequired !== false,
          adminApprovalRequired: data.driverWorkflow?.adminApprovalRequired !== false,
        },
      });
    } catch {
      setPublicConfig((prev) => ({ ...prev, loaded: true }));
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function loadPublicConfig() {
      try {
        const response = await apiClient.config.getPublic();
        if (!active) return;
        const data = response?.data || {};
        setPublicConfig({
          loaded: true,
          demoMode: Boolean(data.demoMode),
          appStage: data.appStage || (data.demoMode ? 'staging' : 'production'),
          commercial: {
            aggregatorLicenseVerified: Boolean(data.commercial?.aggregatorLicenseVerified ?? data.aggregatorLicenseVerified),
            dispatchEnabled: Boolean(data.commercial?.dispatchEnabled),
            dispatchAuthorized: Boolean(data.commercial?.dispatchAuthorized ?? data.commercialDispatchAuthorized),
          },
          driverWorkflow: {
            registrationEnabled: data.driverWorkflow?.registrationEnabled !== false,
            mobileOtpRequired: data.driverWorkflow?.mobileOtpRequired !== false,
            dpdpConsentRequired: data.driverWorkflow?.dpdpConsentRequired !== false,
            adminApprovalRequired: data.driverWorkflow?.adminApprovalRequired !== false,
          },
        });
      } catch {
        if (active) {
          setPublicConfig((prev) => ({ ...prev, loaded: true }));
        }
      }
    }
    loadPublicConfig();
    return () => { active = false; };
  }, []);

  return (
    <PublicConfigContext.Provider value={{ ...publicConfig, refreshConfig }}>
      {children}
    </PublicConfigContext.Provider>
  );
}

export function usePublicConfig() {
  return useContext(PublicConfigContext);
}

/**
 * MOVEX — Driver Partner Registration & 14-Service Onboarding Page
 *
 * Enables driver registration across all 14 MOVEX services:
 *  1. Car / Cab (passenger_cab)
 *  2. Bike Taxi (passenger_bike)
 *  3. Scooter Taxi (passenger_scooter)
 *  4. Auto-Rickshaw (passenger_auto)
 *  5. E-Rickshaw (passenger_e_rickshaw)
 *  6. Intercity Cab (intercity_cab)
 *  7. Carpooling (carpooling)
 *  8. Bike Parcel (parcel_bike)
 *  9. Scooter Parcel (parcel_scooter)
 *  10. E-Cart Goods (parcel_e_cart)
 *  11. Mini Truck (freight_mini_truck)
 *  12. Pickup Truck (freight_pickup_truck)
 *  13. Goods Truck (freight_goods_truck)
 *  14. Intercity Logistics (freight_intercity_logistics)
 *
 * Implements:
 *  - Multi-service selection with dynamic statutory document requirements
 *  - URL pre-selection support (?service=car_cab, etc.)
 *  - Personal, contact and vehicle registration details
 *  - DPDP Act 2023 privacy consent & statutory undertakings
 *  - Security gate verification display
 *  - Independent application status lookup tool
 */

import { useState, useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiClient } from '../services/apiClient.js';

const FALLBACK_14_SERVICES = [
  {
    serviceCategory: 'passenger_cab',
    serviceId: 'CAR_CAB',
    serviceName: 'Car / Cab',
    categoryGroup: 'Passenger Mobility',
    vehicleCategory: 'CAB',
    operatingTerritory: 'Indore Urban Agglomeration & Pithampur Belt',
    mandatoryDocuments: [
      { key: 'COMMERCIAL_DRIVING_LICENSE', label: 'Commercial Driving License (LMV-Transport / LMV with badge)' },
      { key: 'VEHICLE_REGISTRATION_CERTIFICATE', label: 'Vehicle Registration Certificate (RC) — Yellow Plate' },
      { key: 'VEHICLE_FITNESS_CERTIFICATE', label: 'Vehicle Fitness Certificate (Form 38)' },
      { key: 'COMMERCIAL_VEHICLE_INSURANCE', label: 'Commercial Vehicle Insurance (Third-Party + Passenger)' },
      { key: 'CONTRACT_CARRIAGE_PERMIT', label: 'Contract Carriage Permit (Indore Region)' },
      { key: 'PUC_CERTIFICATE', label: 'Pollution Under Control (PUC) Certificate' },
      { key: 'POLICE_VERIFICATION_CERTIFICATE', label: 'Police Character Verification Certificate' },
    ],
  },
  {
    serviceCategory: 'passenger_bike',
    serviceId: 'BIKE_TAXI',
    serviceName: 'Bike Taxi',
    categoryGroup: 'Passenger Mobility',
    vehicleCategory: 'BIKE',
    operatingTerritory: 'Indore Municipal Area & Agglomeration',
    mandatoryDocuments: [
      { key: 'DRIVING_LICENSE_TWO_WHEELER', label: 'Driving License (Motorcycle with Gear)' },
      { key: 'VEHICLE_REGISTRATION_TWO_WHEELER', label: 'Vehicle Registration Certificate (RC)' },
      { key: 'VEHICLE_INSURANCE_TWO_WHEELER', label: 'Comprehensive Motor Insurance (Pillion Coverage)' },
      { key: 'TWO_HELMETS_DECLARATION', label: 'Dual ISI-Marked Helmets Verification' },
      { key: 'POLICE_VERIFICATION_CERTIFICATE', label: 'Police Verification / Character Certificate' },
    ],
  },
  {
    serviceCategory: 'passenger_scooter',
    serviceId: 'SCOOTER_TAXI',
    serviceName: 'Scooter Taxi',
    categoryGroup: 'Passenger Mobility',
    vehicleCategory: 'SCOOTER',
    operatingTerritory: 'Indore Municipal Area & Agglomeration',
    mandatoryDocuments: [
      { key: 'DRIVING_LICENSE_TWO_WHEELER', label: 'Driving License (Two-Wheeler)' },
      { key: 'VEHICLE_REGISTRATION_TWO_WHEELER', label: 'Vehicle Registration Certificate (RC)' },
      { key: 'VEHICLE_INSURANCE_TWO_WHEELER', label: 'Comprehensive Motor Insurance (Pillion Coverage)' },
      { key: 'TWO_HELMETS_DECLARATION', label: 'Dual ISI-Marked Helmets Verification' },
      { key: 'POLICE_VERIFICATION_CERTIFICATE', label: 'Police Verification Certificate' },
    ],
  },
  {
    serviceCategory: 'passenger_auto',
    serviceId: 'AUTO_RICKSHAW',
    serviceName: 'Auto-Rickshaw',
    categoryGroup: 'Passenger Mobility',
    vehicleCategory: 'AUTO',
    operatingTerritory: 'Indore Urban Agglomeration (3-Seater Passenger)',
    mandatoryDocuments: [
      { key: 'COMMERCIAL_DRIVING_LICENSE', label: 'Commercial Driving License (3-Wheeler Passenger)' },
      { key: 'VEHICLE_REGISTRATION_CERTIFICATE', label: 'Registration Certificate (3-Wheeler Contract Carriage)' },
      { key: 'VEHICLE_FITNESS_CERTIFICATE', label: 'Fitness Certificate (Form 38)' },
      { key: 'COMMERCIAL_VEHICLE_INSURANCE', label: 'Commercial Auto Insurance with Passenger Liability' },
      { key: 'CONTRACT_CARRIAGE_PERMIT', label: 'Auto-Rickshaw Contract Carriage Permit' },
      { key: 'FARE_METER_CALIBRATION_CERTIFICATE', label: 'Electronic Fare Meter Calibration Certificate' },
      { key: 'POLICE_VERIFICATION_CERTIFICATE', label: 'Police Verification Certificate' },
    ],
  },
  {
    serviceCategory: 'passenger_e_rickshaw',
    serviceId: 'E_RICKSHAW',
    serviceName: 'E-Rickshaw',
    categoryGroup: 'Passenger Mobility',
    vehicleCategory: 'E_RICKSHAW',
    operatingTerritory: 'Designated Municipal Feeder Routes & Zones, Indore',
    mandatoryDocuments: [
      { key: 'E_RICKSHAW_DRIVING_LICENSE', label: 'Special E-Rickshaw Driving License' },
      { key: 'VEHICLE_REGISTRATION_CERTIFICATE', label: 'E-Rickshaw Registration Certificate' },
      { key: 'COMMERCIAL_VEHICLE_INSURANCE', label: 'Third-Party & Passenger Insurance' },
      { key: 'MUNICIPAL_ZONE_PERMIT', label: 'Designated Municipal Zone Feeder Permit' },
      { key: 'BATTERY_SAFETY_CERTIFICATE', label: 'AIS-048 Battery & Electrical Safety Undertaking' },
    ],
  },
  {
    serviceCategory: 'intercity_cab',
    serviceId: 'INTERCITY_CAB',
    serviceName: 'Intercity Cab',
    categoryGroup: 'Passenger Mobility',
    vehicleCategory: 'CAB',
    operatingTerritory: 'Indore to Bhopal, Ujjain, Pithampur & National Corridors',
    mandatoryDocuments: [
      { key: 'COMMERCIAL_DRIVING_LICENSE', label: 'Commercial Driving License (LMV-Transport)' },
      { key: 'VEHICLE_REGISTRATION_CERTIFICATE', label: 'Commercial Vehicle RC' },
      { key: 'ALL_INDIA_TOURIST_PERMIT', label: 'All India Tourist Permit (AITP) / State Permit Form 48' },
      { key: 'COMMERCIAL_VEHICLE_INSURANCE', label: 'Comprehensive Interstate Passenger Insurance' },
      { key: 'VEHICLE_FITNESS_CERTIFICATE', label: 'Valid Fitness Certificate' },
      { key: 'FASTAG_COMMERCIAL_ACCOUNT', label: 'Active Commercial FASTag Account' },
      { key: 'AIS140_VLTD_CERTIFICATE', label: 'AIS-140 GPS Device & Panic Button Certificate' },
    ],
  },
  {
    serviceCategory: 'carpooling',
    serviceId: 'CARPOOLING',
    serviceName: 'Carpooling',
    categoryGroup: 'Passenger Mobility',
    vehicleCategory: 'CARPOOL',
    operatingTerritory: 'Commuter Corridors (Indore-Dewas, Indore-Pithampur)',
    mandatoryDocuments: [
      { key: 'PRIVATE_DRIVING_LICENSE', label: 'Valid Permanent Driving License (LMV-NT)' },
      { key: 'PRIVATE_VEHICLE_RC', label: 'Private Vehicle Registration Certificate' },
      { key: 'COMPREHENSIVE_PRIVATE_INSURANCE', label: 'Comprehensive Private Vehicle Insurance' },
      { key: 'COMMUTER_IDENTITY_VERIFICATION', label: 'Aadhaar / Government ID Verification' },
      { key: 'NON_COMMERCIAL_UNDERTAKING', label: 'Statutory Non-Commercial Cost-Sharing Undertaking' },
    ],
  },
  {
    serviceCategory: 'parcel_bike',
    serviceId: 'BIKE_PARCEL',
    serviceName: 'Bike Parcel',
    categoryGroup: 'Hyperlocal Parcel',
    vehicleCategory: 'PARCEL_BIKE',
    operatingTerritory: 'Indore Urban Agglomeration (< 10 kg express deliveries)',
    mandatoryDocuments: [
      { key: 'DRIVING_LICENSE_TWO_WHEELER', label: 'Two-Wheeler Driving License' },
      { key: 'VEHICLE_REGISTRATION_TWO_WHEELER', label: 'Vehicle Registration Certificate' },
      { key: 'VEHICLE_INSURANCE_TWO_WHEELER', label: 'Motor Insurance' },
      { key: 'PARCEL_BAG_SPECIFICATION', label: 'Insulated / Weatherproof Secure Courier Box Declaration' },
      { key: 'POLICE_VERIFICATION_CERTIFICATE', label: 'Police Verification Certificate' },
    ],
  },
  {
    serviceCategory: 'parcel_scooter',
    serviceId: 'SCOOTER_PARCEL',
    serviceName: 'Scooter Parcel',
    categoryGroup: 'Hyperlocal Parcel',
    vehicleCategory: 'PARCEL_SCOOTER',
    operatingTerritory: 'Indore Urban Agglomeration (< 15 kg deliveries)',
    mandatoryDocuments: [
      { key: 'DRIVING_LICENSE_TWO_WHEELER', label: 'Two-Wheeler Driving License' },
      { key: 'VEHICLE_REGISTRATION_TWO_WHEELER', label: 'Vehicle Registration Certificate' },
      { key: 'VEHICLE_INSURANCE_TWO_WHEELER', label: 'Motor Insurance' },
      { key: 'PARCEL_BAG_SPECIFICATION', label: 'Weatherproof Delivery Bag & Floorboard Carrier Declaration' },
      { key: 'POLICE_VERIFICATION_CERTIFICATE', label: 'Police Verification Certificate' },
    ],
  },
  {
    serviceCategory: 'parcel_e_cart',
    serviceId: 'E_CART_GOODS',
    serviceName: 'E-Cart Goods',
    categoryGroup: 'Hyperlocal Parcel',
    vehicleCategory: 'PARCEL_E_CART',
    operatingTerritory: 'Commercial Hubs, Rajwada, Sarafa, Siya Ganj, Indore (< 350 kg)',
    mandatoryDocuments: [
      { key: 'E_CART_DRIVING_LICENSE', label: 'E-Cart Commercial Goods License' },
      { key: 'VEHICLE_REGISTRATION_GOODS', label: 'Commercial E-Cart Registration Certificate' },
      { key: 'COMMERCIAL_VEHICLE_INSURANCE', label: 'Commercial Goods Carriage Insurance' },
      { key: 'COMMERCIAL_LOADER_PERMIT', label: 'Municipal Goods Movement Clearance' },
      { key: 'BATTERY_SAFETY_CERTIFICATE', label: 'Battery Safety & Fire Extinguisher Declaration' },
    ],
  },
  {
    serviceCategory: 'freight_mini_truck',
    serviceId: 'MINI_TRUCK',
    serviceName: 'Mini Truck (Tata Ace)',
    categoryGroup: 'Freight Logistics',
    vehicleCategory: 'MINI_TRUCK',
    operatingTerritory: 'Intra-City & Industrial Logistics, Indore & Pithampur (< 1,000 kg)',
    mandatoryDocuments: [
      { key: 'COMMERCIAL_DRIVING_LICENSE_HMV', label: 'Commercial Transport Driving License (LMV-GV / Trans)' },
      { key: 'COMMERCIAL_VEHICLE_RC', label: 'Commercial Goods Carriage RC (Yellow Plate)' },
      { key: 'GOODS_CARRIAGE_PERMIT', label: 'Goods Carriage Permit (State / Regional)' },
      { key: 'VEHICLE_FITNESS_CERTIFICATE', label: 'Commercial Fitness Certificate (Form 38)' },
      { key: 'COMMERCIAL_VEHICLE_INSURANCE', label: 'Comprehensive Goods Vehicle Insurance' },
      { key: 'PUC_CERTIFICATE', label: 'Pollution Under Control (PUC) Certificate' },
    ],
  },
  {
    serviceCategory: 'freight_pickup_truck',
    serviceId: 'PICKUP_TRUCK',
    serviceName: 'Pickup Truck (Bolero Pickup)',
    categoryGroup: 'Freight Logistics',
    vehicleCategory: 'PICKUP_TRUCK',
    operatingTerritory: 'Indore, Pithampur Industrial Belt & MP State Routes (< 2,000 kg)',
    mandatoryDocuments: [
      { key: 'COMMERCIAL_DRIVING_LICENSE_HMV', label: 'Commercial Transport License (Transport/Heavy)' },
      { key: 'COMMERCIAL_VEHICLE_RC', label: 'Goods Carriage Registration Certificate' },
      { key: 'GOODS_CARRIAGE_PERMIT', label: 'State Goods Carriage Permit' },
      { key: 'VEHICLE_FITNESS_CERTIFICATE', label: 'Valid Fitness Certificate (Form 38)' },
      { key: 'COMMERCIAL_VEHICLE_INSURANCE', label: 'Commercial Vehicle Insurance' },
      { key: 'FASTAG_COMMERCIAL_ACCOUNT', label: 'Active Commercial FASTag Account' },
    ],
  },
  {
    serviceCategory: 'freight_goods_truck',
    serviceId: 'GOODS_TRUCK',
    serviceName: 'Goods Truck',
    categoryGroup: 'Freight Logistics',
    vehicleCategory: 'GOODS_TRUCK',
    operatingTerritory: 'Industrial Corridors, Pithampur SEZ & MP Highway (< 7,500 kg)',
    mandatoryDocuments: [
      { key: 'HEAVY_MOTOR_VEHICLE_LICENSE', label: 'Heavy Motor Vehicle License (HMV / Trans)' },
      { key: 'COMMERCIAL_VEHICLE_RC', label: 'Commercial Heavy Goods Vehicle RC' },
      { key: 'GOODS_CARRIAGE_PERMIT', label: 'Commercial Goods Carriage Permit' },
      { key: 'VEHICLE_FITNESS_CERTIFICATE', label: 'Annual Fitness Certificate (Form 38)' },
      { key: 'COMMERCIAL_VEHICLE_INSURANCE', label: 'Comprehensive Commercial Heavy Insurance' },
      { key: 'AIS140_VLTD_CERTIFICATE', label: 'AIS-140 GPS / VLTD Device Certificate' },
      { key: 'FASTAG_COMMERCIAL_ACCOUNT', label: 'Commercial FASTag Tag & Active Account' },
    ],
  },
  {
    serviceCategory: 'freight_intercity_logistics',
    serviceId: 'INTERCITY_LOGISTICS',
    serviceName: 'Intercity Logistics',
    categoryGroup: 'Freight Logistics',
    vehicleCategory: 'INTERCITY_LOGISTICS',
    operatingTerritory: 'National Corridors & Heavy Cargo (MP to All-India, < 16,000 kg)',
    mandatoryDocuments: [
      { key: 'HEAVY_MOTOR_VEHICLE_LICENSE', label: 'Heavy Goods Transport Driving License (HMV)' },
      { key: 'COMMERCIAL_VEHICLE_RC', label: 'Commercial Heavy Goods RC (Multi-Axle)' },
      { key: 'NATIONAL_PERMIT_FORM_48', label: 'National Permit (Form 48 / Central Motor Vehicles Rules)' },
      { key: 'VEHICLE_FITNESS_CERTIFICATE', label: 'Valid Heavy Commercial Fitness Certificate' },
      { key: 'COMMERCIAL_VEHICLE_INSURANCE', label: 'All-India Heavy Commercial Insurance' },
      { key: 'AIS140_VLTD_CERTIFICATE', label: 'AIS-140 GPS & Emergency Button Certificate' },
      { key: 'SPEED_GOVERNOR_CERTIFICATE', label: 'Certified Speed Limiting Device (SLD) Certificate' },
      { key: 'FASTAG_COMMERCIAL_ACCOUNT', label: 'Active Commercial FASTag Account' },
    ],
  },
];

export default function DriverRegisterPage() {
  const [searchParams] = useSearchParams();
  const preselectedServiceParam = searchParams.get('service');

  const [activeTab, setActiveTab] = useState('register'); // 'register' | 'status'
  const [services, setServices] = useState(FALLBACK_14_SERVICES);
  const [selectedServices, setSelectedServices] = useState(() => {
    if (preselectedServiceParam) {
      const paramLower = preselectedServiceParam.toLowerCase().replace(/[-_]/g, '');
      const match = FALLBACK_14_SERVICES.find((s) => {
        const idLower = s.serviceId.toLowerCase().replace(/[-_]/g, '');
        const catLower = s.serviceCategory.toLowerCase().replace(/[-_]/g, '');
        return idLower.includes(paramLower) || catLower.includes(paramLower) || paramLower.includes(idLower);
      });
      if (match) return [match.serviceCategory];
    }
    return ['passenger_cab'];
  });
  const [securityGate, setSecurityGate] = useState(null);

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    city: 'Indore, MP',
    experienceYears: '2',
    vehicleNumber: '',
    vehicleModel: '',
    consentDpdp: false,
    undertakingSafety: false,
    undertakingNonCommercial: false,
  });

  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successResult, setSuccessResult] = useState(null);

  // Status Lookup State
  const [statusQuery, setStatusQuery] = useState('');
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusResult, setStatusResult] = useState(null);
  const [statusError, setStatusError] = useState('');

  // Load services and security gate on mount
  useEffect(() => {
    async function loadMetadata() {
      try {
        const [servicesRes, gateRes] = await Promise.allSettled([
          apiClient.auth.getDriverServices(),
          apiClient.auth.getDriverSecurityGate(),
        ]);

        if (servicesRes.status === 'fulfilled' && servicesRes.value?.data?.services) {
          const apiServices = servicesRes.value.data.services;
          const merged = apiServices.map((apiSvc) => {
            const fallback = FALLBACK_14_SERVICES.find(
              (f) => f.serviceCategory === apiSvc.serviceCategory || f.serviceId === apiSvc.serviceId
            );
            return {
              serviceCategory: apiSvc.serviceCategory,
              serviceId: apiSvc.serviceId,
              serviceName: apiSvc.serviceName,
              categoryGroup: fallback?.categoryGroup || 'Mobility Service',
              vehicleCategory: apiSvc.vehicleCategory,
              operatingTerritory: apiSvc.operatingTerritory,
              mandatoryDocuments: apiSvc.documents
                ? apiSvc.documents.filter((d) => d.mandatory)
                : fallback?.mandatoryDocuments || [],
            };
          });
          setServices(merged);
        }

        if (gateRes.status === 'fulfilled' && gateRes.value?.data) {
          setSecurityGate(gateRes.value.data);
        }
      } catch {
        // Fallback definitions remain active
      }
    }
    loadMetadata();
  }, []);

  function toggleService(serviceCategory) {
    setSelectedServices((prev) => {
      if (prev.includes(serviceCategory)) {
        if (prev.length === 1) return prev; // Keep at least one
        return prev.filter((s) => s !== serviceCategory);
      }
      return [...prev, serviceCategory];
    });
  }

  // Aggregate mandatory document requirements across selected services
  const aggregatedDocuments = useMemo(() => {
    const docMap = new Map();
    for (const cat of selectedServices) {
      const svc = services.find((s) => s.serviceCategory === cat);
      if (svc && Array.isArray(svc.mandatoryDocuments)) {
        for (const doc of svc.mandatoryDocuments) {
          if (!docMap.has(doc.key)) {
            docMap.set(doc.key, {
              ...doc,
              services: [svc.serviceName],
            });
          } else {
            const existing = docMap.get(doc.key);
            if (!existing.services.includes(svc.serviceName)) {
              existing.services.push(svc.serviceName);
            }
          }
        }
      }
    }
    return Array.from(docMap.values());
  }, [selectedServices, services]);

  const hasCarpoolingSelected = selectedServices.includes('carpooling');

  function handleChange(e) {
    const { name, value, type, checked } = e.target;
    const val = type === 'checkbox' ? checked : value;
    setForm((prev) => ({ ...prev, [name]: val }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
    setApiError('');
  }

  function validate() {
    const e = {};
    if (!form.name.trim()) e.name = 'Full name is required.';
    else if (form.name.trim().length < 2) e.name = 'Name must be at least 2 characters.';

    if (!form.email.trim()) e.email = 'Email address is required.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
      e.email = 'Please enter a valid email address.';

    if (!form.phone.trim()) e.phone = 'Mobile phone number is required.';
    else if (!/^[6-9]\d{9}$/.test(form.phone))
      e.phone = 'Enter a valid 10-digit Indian mobile number (starts with 6-9).';

    if (!form.password) e.password = 'Password is required.';
    else if (form.password.length < 8) e.password = 'Password must be at least 8 characters.';
    else if (!/[a-zA-Z]/.test(form.password) || !/\d/.test(form.password))
      e.password = 'Password must contain at least one letter and one number.';

    if (!form.confirmPassword) e.confirmPassword = 'Confirm your password.';
    else if (form.password !== form.confirmPassword)
      e.confirmPassword = 'Passwords do not match.';

    if (!form.vehicleNumber.trim()) e.vehicleNumber = 'Vehicle registration number is required.';
    else if (form.vehicleNumber.trim().length < 5)
      e.vehicleNumber = 'Enter a valid vehicle registration number (e.g. MP-09-AB-1234).';

    if (!form.consentDpdp) {
      e.consentDpdp = 'Statutory consent under DPDP Act 2023 is mandatory to process driver documents.';
    }

    if (!form.undertakingSafety) {
      e.undertakingSafety = 'Acceptance of the driver safety undertaking is required.';
    }

    if (hasCarpoolingSelected && !form.undertakingNonCommercial) {
      e.undertakingNonCommercial = 'Carpooling drivers must sign the statutory non-commercial declaration.';
    }

    if (selectedServices.length === 0) {
      e.services = 'Please select at least one service category.';
    }

    return e;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const validation = validate();
    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      return;
    }

    setSubmitting(true);
    setApiError('');

    try {
      const primaryService = selectedServices[0];
      const primarySvcDef = services.find((s) => s.serviceCategory === primaryService);

      const payload = {
        name: form.name.trim(),
        email: form.email.toLowerCase().trim(),
        phone: form.phone.trim(),
        password: form.password,
        confirmPassword: form.confirmPassword,
        serviceCategories: selectedServices,
        serviceCategory: primaryService,
        vehicleCategory: primarySvcDef?.vehicleCategory || 'CAB',
        vehicleNumber: form.vehicleNumber.trim().toUpperCase(),
        vehicleModel: form.vehicleModel.trim(),
        city: form.city.trim(),
        experienceYears: Number(form.experienceYears) || 2,
      };

      const result = await apiClient.auth.driverRegister(payload);
      setSuccessResult({
        user: result.data.user,
        application: result.data.application,
        message: result.message,
      });
    } catch (err) {
      setApiError(err.message || 'Driver registration failed. Please review your details.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusLookup(e) {
    e.preventDefault();
    if (!statusQuery.trim()) {
      setStatusError('Please enter phone number, email, or Application ID.');
      return;
    }

    setStatusLoading(true);
    setStatusError('');
    setStatusResult(null);

    try {
      const q = statusQuery.trim();
      const params = {};
      if (/^[6-9]\d{9}$/.test(q)) {
        params.phone = q;
      } else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(q)) {
        params.email = q;
      } else {
        params.applicationId = q;
      }

      const res = await apiClient.auth.getDriverOnboardingStatus(params);
      setStatusResult(res.data?.application || res.data);
    } catch (err) {
      setStatusError(err.message || 'Could not locate driver onboarding record with provided details.');
    } finally {
      setStatusLoading(false);
    }
  }

  // Group services by category group
  const groupedServices = useMemo(() => {
    const groups = {};
    for (const svc of services) {
      const grp = svc.categoryGroup || 'Other Mobility';
      if (!groups[grp]) groups[grp] = [];
      groups[grp].push(svc);
    }
    return groups;
  }, [services]);

  return (
    <div
      id="driver-register-page"
      style={{
        minHeight: 'calc(100vh - 64px)',
        padding: '2.5rem 1rem 4rem',
        background: 'linear-gradient(180deg, rgba(13, 20, 36, 0.95) 0%, rgba(7, 10, 19, 1) 100%)',
        color: '#f8fafc',
      }}
    >
      <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
        {/* Header Breadcrumb & Title */}
        <div style={{ marginBottom: '2rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem', fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.75rem' }}>
            <Link to="/" style={{ color: '#38bdf8', textDecoration: 'none' }}>Home</Link>
            <span>/</span>
            <Link to="/services" style={{ color: '#38bdf8', textDecoration: 'none' }}>Services</Link>
            <span>/</span>
            <span style={{ color: '#cbd5e1' }}>Driver Partner Onboarding</span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
            <div>
              <h1 style={{ fontSize: '2rem', fontWeight: 700, margin: '0 0 0.5rem', color: '#ffffff' }}>
                MOVEX Driver Partner Registration
              </h1>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '1rem', maxWidth: '640px' }}>
                Join as an authorized driver partner across all 14 Stage 1 passenger, hyperlocal parcel, and freight logistics services in Madhya Pradesh.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => { setActiveTab('register'); setSuccessResult(null); }}
                style={{
                  padding: '0.625rem 1.25rem',
                  borderRadius: '0.5rem',
                  border: activeTab === 'register' ? '1px solid #38bdf8' : '1px solid #334155',
                  background: activeTab === 'register' ? 'rgba(56, 189, 248, 0.15)' : 'rgba(30, 41, 59, 0.5)',
                  color: activeTab === 'register' ? '#38bdf8' : '#cbd5e1',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  cursor: 'pointer',
                }}
              >
                Apply for Services
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('status')}
                style={{
                  padding: '0.625rem 1.25rem',
                  borderRadius: '0.5rem',
                  border: activeTab === 'status' ? '1px solid #38bdf8' : '1px solid #334155',
                  background: activeTab === 'status' ? 'rgba(56, 189, 248, 0.15)' : 'rgba(30, 41, 59, 0.5)',
                  color: activeTab === 'status' ? '#38bdf8' : '#cbd5e1',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  cursor: 'pointer',
                }}
              >
                Track Status
              </button>
            </div>
          </div>
        </div>

        {/* Regulatory & Safety Boundary Notice */}
        <div
          style={{
            padding: '1rem 1.25rem',
            background: 'rgba(234, 179, 8, 0.08)',
            border: '1px solid rgba(234, 179, 8, 0.3)',
            borderRadius: '0.75rem',
            marginBottom: '2rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '1rem',
          }}
        >
          <span style={{ fontSize: '1.5rem', lineHeight: 1 }}>⚠️</span>
          <div style={{ fontSize: '0.875rem', color: '#fef08a', lineHeight: 1.5 }}>
            <strong>Controlled Demonstration Mode active (DEMO_MODE=true)</strong>
            <p style={{ margin: '0.25rem 0 0', color: '#fef9c3' }}>
              Registration captures statutory qualifications and required documents for compliance review. Driver login is strictly gated behind formal administrative approval. Commercial passenger dispatch remains disabled pending statutory aggregator licensing.
            </p>
          </div>
        </div>

        {/* Tab 2: Track Application Status */}
        {activeTab === 'status' && (
          <div
            style={{
              background: '#0f172a',
              border: '1px solid #1e293b',
              borderRadius: '1rem',
              padding: '2rem',
              maxWidth: '680px',
              margin: '0 auto',
            }}
          >
            <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#f8fafc', margin: '0 0 0.5rem' }}>
              Check Driver Onboarding Application Status
            </h2>
            <p style={{ color: '#94a3b8', fontSize: '0.875rem', margin: '0 0 1.5rem' }}>
              Enter the registered 10-digit mobile number, email address, or Application ID to view current review status and pending document requirements.
            </p>

            <form onSubmit={handleStatusLookup} style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem' }}>
              <input
                type="text"
                value={statusQuery}
                onChange={(e) => setStatusQuery(e.target.value)}
                placeholder="e.g. 9876543210, driver@movex.test, or 65f...appId"
                style={{
                  flex: 1,
                  padding: '0.75rem 1rem',
                  background: '#1e293b',
                  border: '1px solid #334155',
                  borderRadius: '0.5rem',
                  color: '#fff',
                  fontSize: '0.9375rem',
                }}
              />
              <button
                type="submit"
                disabled={statusLoading}
                style={{
                  padding: '0.75rem 1.5rem',
                  background: '#0284c7',
                  border: 'none',
                  borderRadius: '0.5rem',
                  color: '#fff',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  cursor: statusLoading ? 'not-allowed' : 'pointer',
                  opacity: statusLoading ? 0.7 : 1,
                }}
              >
                {statusLoading ? 'Searching...' : 'Lookup Status'}
              </button>
            </form>

            {statusError && (
              <div
                style={{
                  padding: '0.75rem 1rem',
                  background: 'rgba(239, 68, 68, 0.15)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: '0.5rem',
                  color: '#fca5a5',
                  fontSize: '0.875rem',
                  marginBottom: '1rem',
                }}
              >
                {statusError}
              </div>
            )}

            {statusResult && (
              <div
                style={{
                  background: 'rgba(30, 41, 59, 0.7)',
                  border: '1px solid #334155',
                  borderRadius: '0.75rem',
                  padding: '1.5rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', letterSpacing: '0.05em' }}>
                      Application ID
                    </span>
                    <div style={{ fontFamily: 'monospace', color: '#38bdf8', fontWeight: 600 }}>
                      {statusResult.id || statusResult._id || 'N/A'}
                    </div>
                  </div>

                  <span
                    style={{
                      padding: '0.35rem 0.75rem',
                      borderRadius: '9999px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      background:
                        statusResult.status === 'APPROVED'
                          ? 'rgba(34, 197, 94, 0.2)'
                          : statusResult.status === 'REJECTED' || statusResult.status === 'SUSPENDED'
                          ? 'rgba(239, 68, 68, 0.2)'
                          : statusResult.status === 'DOCUMENTS_PENDING'
                          ? 'rgba(245, 158, 11, 0.2)'
                          : 'rgba(56, 189, 248, 0.2)',
                      color:
                        statusResult.status === 'APPROVED'
                          ? '#4ade80'
                          : statusResult.status === 'REJECTED' || statusResult.status === 'SUSPENDED'
                          ? '#f87171'
                          : statusResult.status === 'DOCUMENTS_PENDING'
                          ? '#fbbf24'
                          : '#38bdf8',
                    }}
                  >
                    {statusResult.status}
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.25rem', fontSize: '0.875rem' }}>
                  <div>
                    <span style={{ color: '#94a3b8' }}>Driver Name:</span>{' '}
                    <strong style={{ color: '#f1f5f9' }}>{statusResult.driverDetails?.fullName || 'N/A'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#94a3b8' }}>Vehicle:</span>{' '}
                    <strong style={{ color: '#f1f5f9' }}>{statusResult.vehicleNumber || 'N/A'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#94a3b8' }}>Services:</span>{' '}
                    <strong style={{ color: '#f1f5f9' }}>
                      {Array.isArray(statusResult.serviceCategories)
                        ? statusResult.serviceCategories.join(', ')
                        : statusResult.serviceCategory}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: '#94a3b8' }}>Compliance:</span>{' '}
                    <strong style={{ color: statusResult.complianceSummary?.isCompliant ? '#4ade80' : '#f59e0b' }}>
                      {statusResult.complianceSummary?.isCompliant ? 'Compliant' : 'Documents Incomplete'}
                    </strong>
                  </div>
                </div>

                {statusResult.rejectionReason && (
                  <div style={{ padding: '0.75rem', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '0.5rem', marginBottom: '1rem', color: '#fca5a5', fontSize: '0.875rem' }}>
                    <strong>Rejection Reason:</strong> {statusResult.rejectionReason}
                  </div>
                )}

                {statusResult.suspensionReason && (
                  <div style={{ padding: '0.75rem', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '0.5rem', marginBottom: '1rem', color: '#fca5a5', fontSize: '0.875rem' }}>
                    <strong>Suspension Reason:</strong> {statusResult.suspensionReason}
                  </div>
                )}

                <div style={{ fontSize: '0.8125rem', color: '#94a3b8', borderTop: '1px solid #334155', paddingTop: '0.75rem' }}>
                  {statusResult.status === 'APPROVED' ? (
                    <span style={{ color: '#4ade80' }}>
                      ✓ Your driver account is approved. You may proceed to driver login.
                    </span>
                  ) : (
                    <span>
                      ℹ️ Driver login remains locked while application status is {statusResult.status}. An administrator must verify all statutory documents.
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 1: Registration Success View */}
        {activeTab === 'register' && successResult && (
          <div
            style={{
              background: '#0f172a',
              border: '1px solid rgba(34, 197, 94, 0.4)',
              borderRadius: '1rem',
              padding: '2.5rem',
              maxWidth: '720px',
              margin: '0 auto',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🎉</div>
            <h2 style={{ fontSize: '1.75rem', fontWeight: 700, color: '#f8fafc', margin: '0 0 0.5rem' }}>
              Registration Application Submitted!
            </h2>
            <p style={{ color: '#94a3b8', fontSize: '1rem', marginBottom: '1.5rem', lineHeight: 1.5 }}>
              Your driver partner registration has been recorded under Application ID:{' '}
              <strong style={{ color: '#38bdf8', fontFamily: 'monospace' }}>
                {successResult.application?.id || 'SUBMITTED'}
              </strong>
            </p>

            <div
              style={{
                background: 'rgba(30, 41, 59, 0.8)',
                border: '1px solid #334155',
                borderRadius: '0.75rem',
                padding: '1.5rem',
                textAlign: 'left',
                marginBottom: '1.5rem',
              }}
            >
              <h3 style={{ fontSize: '1rem', color: '#f1f5f9', margin: '0 0 0.75rem' }}>Application Overview</h3>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#cbd5e1', fontSize: '0.875rem', lineHeight: 1.7 }}>
                <li>Status: <strong style={{ color: '#fbbf24' }}>{successResult.application?.status || 'APPLICATION_DRAFT'}</strong></li>
                <li>Applied Services: <strong>{selectedServices.join(', ')}</strong></li>
                <li>Vehicle Registration: <strong>{form.vehicleNumber}</strong></li>
                <li>Registered Phone: <strong>{form.phone}</strong></li>
              </ul>
            </div>

            <div
              style={{
                background: 'rgba(56, 189, 248, 0.08)',
                border: '1px solid rgba(56, 189, 248, 0.25)',
                borderRadius: '0.75rem',
                padding: '1.25rem',
                textAlign: 'left',
                color: '#bae6fd',
                fontSize: '0.875rem',
                lineHeight: 1.5,
                marginBottom: '2rem',
              }}
            >
              <strong>🔒 Statutory Administrative Approval Gate Active</strong>
              <p style={{ margin: '0.5rem 0 0' }}>
                Your account is currently in pending state. Driver login and console access will strictly remain blocked until an administrator reviews and verifies all mandatory documents in accordance with MP Aggregator Rules.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => setActiveTab('status')}
                style={{
                  padding: '0.75rem 1.5rem',
                  background: '#0284c7',
                  border: 'none',
                  borderRadius: '0.5rem',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Track Review Status
              </button>
              <Link
                to="/login"
                style={{
                  display: 'inline-block',
                  padding: '0.75rem 1.5rem',
                  background: '#1e293b',
                  border: '1px solid #334155',
                  borderRadius: '0.5rem',
                  color: '#cbd5e1',
                  textDecoration: 'none',
                  fontWeight: 600,
                }}
              >
                Go to Login
              </Link>
            </div>
          </div>
        )}

        {/* Tab 1: Registration Form */}
        {activeTab === 'register' && !successResult && (
          <form onSubmit={handleSubmit}>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: '2rem' }}>
              {/* Left Column: Form & Services */}
              <div>
                {/* 1. Multi-Service Selection */}
                <div
                  style={{
                    background: '#0f172a',
                    border: '1px solid #1e293b',
                    borderRadius: '1rem',
                    padding: '1.5rem',
                    marginBottom: '1.5rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h2 style={{ fontSize: '1.125rem', fontWeight: 600, color: '#f8fafc', margin: 0 }}>
                      1. Select MOVEX Services ({selectedServices.length} Selected)
                    </h2>
                    <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                      Apply for 1 or multiple eligible services
                    </span>
                  </div>

                  {errors.services && (
                    <div style={{ color: '#f87171', fontSize: '0.8125rem', marginBottom: '0.75rem' }}>
                      {errors.services}
                    </div>
                  )}

                  {Object.entries(groupedServices).map(([groupName, groupList]) => (
                    <div key={groupName} style={{ marginBottom: '1.25rem' }}>
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          color: '#38bdf8',
                          marginBottom: '0.5rem',
                        }}
                      >
                        {groupName}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.625rem' }}>
                        {groupList.map((svc) => {
                          const isSelected = selectedServices.includes(svc.serviceCategory);
                          return (
                            <div
                              key={svc.serviceCategory}
                              onClick={() => toggleService(svc.serviceCategory)}
                              style={{
                                padding: '0.75rem 1rem',
                                borderRadius: '0.5rem',
                                border: isSelected ? '1px solid #0284c7' : '1px solid #334155',
                                background: isSelected ? 'rgba(2, 132, 199, 0.15)' : 'rgba(30, 41, 59, 0.4)',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.75rem',
                                transition: 'all 0.15s ease',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}} // Controlled by container onClick
                                style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#0284c7' }}
                              />
                              <div>
                                <div style={{ fontSize: '0.875rem', fontWeight: 600, color: isSelected ? '#ffffff' : '#cbd5e1' }}>
                                  {svc.serviceName}
                                </div>
                                <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                                  {svc.vehicleCategory}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {/* 2. Driver & Vehicle Information */}
                <div
                  style={{
                    background: '#0f172a',
                    border: '1px solid #1e293b',
                    borderRadius: '1rem',
                    padding: '1.5rem',
                    marginBottom: '1.5rem',
                  }}
                >
                  <h2 style={{ fontSize: '1.125rem', fontWeight: 600, color: '#f8fafc', margin: '0 0 1.25rem' }}>
                    2. Personal & Vehicle Information
                  </h2>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Full Name *
                      </label>
                      <input
                        type="text"
                        name="name"
                        value={form.name}
                        onChange={handleChange}
                        placeholder="e.g. Ramesh Kumar Verma"
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.name ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                      {errors.name && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.name}</div>}
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Mobile Phone Number *
                      </label>
                      <input
                        type="tel"
                        name="phone"
                        value={form.phone}
                        onChange={handleChange}
                        placeholder="10-digit number (e.g. 9876543210)"
                        maxLength={10}
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.phone ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                      {errors.phone && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.phone}</div>}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Email Address *
                      </label>
                      <input
                        type="email"
                        name="email"
                        value={form.email}
                        onChange={handleChange}
                        placeholder="driver@movex.test"
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.email ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                      {errors.email && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.email}</div>}
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Operating City / Base
                      </label>
                      <input
                        type="text"
                        name="city"
                        value={form.city}
                        onChange={handleChange}
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Vehicle Registration Number *
                      </label>
                      <input
                        type="text"
                        name="vehicleNumber"
                        value={form.vehicleNumber}
                        onChange={handleChange}
                        placeholder="e.g. MP-09-AB-1234"
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.vehicleNumber ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                          textTransform: 'uppercase',
                        }}
                      />
                      {errors.vehicleNumber && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.vehicleNumber}</div>}
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Vehicle Make & Model
                      </label>
                      <input
                        type="text"
                        name="vehicleModel"
                        value={form.vehicleModel}
                        onChange={handleChange}
                        placeholder="e.g. Maruti Dzire / Bajaj Auto / Tata Ace"
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Password *
                      </label>
                      <input
                        type="password"
                        name="password"
                        value={form.password}
                        onChange={handleChange}
                        placeholder="Min 8 chars (letter + digit)"
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.password ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                      {errors.password && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.password}</div>}
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Confirm Password *
                      </label>
                      <input
                        type="password"
                        name="confirmPassword"
                        value={form.confirmPassword}
                        onChange={handleChange}
                        placeholder="Confirm password"
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.confirmPassword ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                      {errors.confirmPassword && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.confirmPassword}</div>}
                    </div>
                  </div>
                </div>

                {/* 3. Statutory Undertakings & DPDP Act 2023 Disclosures */}
                <div
                  style={{
                    background: '#0f172a',
                    border: '1px solid #1e293b',
                    borderRadius: '1rem',
                    padding: '1.5rem',
                    marginBottom: '1.5rem',
                  }}
                >
                  <h2 style={{ fontSize: '1.125rem', fontWeight: 600, color: '#f8fafc', margin: '0 0 1rem' }}>
                    3. Statutory Declarations & DPDP Act 2023 Consent
                  </h2>

                  <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        name="consentDpdp"
                        checked={form.consentDpdp}
                        onChange={handleChange}
                        style={{ marginTop: '3px', accentColor: '#0284c7' }}
                      />
                      <span style={{ fontSize: '0.8125rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                        <strong>Digital Personal Data Protection Act 2023 Consent:</strong> I voluntarily consent to MOVEX processing and storing my driver credentials, identity proof, and vehicle documents in an AES-256 encrypted vault solely for compliance verification under the Motor Vehicles Act 1988 and MP Aggregator Rules.
                      </span>
                    </label>
                    {errors.consentDpdp && <div style={{ color: '#f87171', fontSize: '0.75rem', marginLeft: '1.75rem', marginTop: '0.25rem' }}>{errors.consentDpdp}</div>}
                  </div>

                  <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        name="undertakingSafety"
                        checked={form.undertakingSafety}
                        onChange={handleChange}
                        style={{ marginTop: '3px', accentColor: '#0284c7' }}
                      />
                      <span style={{ fontSize: '0.8125rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                        <strong>Driver Safety & Regulatory Undertaking:</strong> I confirm that I possess a valid driving license for the selected vehicle category, valid third-party and passenger liability insurance, and adhere to zero tolerance for intoxicating substances during operational shifts.
                      </span>
                    </label>
                    {errors.undertakingSafety && <div style={{ color: '#f87171', fontSize: '0.75rem', marginLeft: '1.75rem', marginTop: '0.25rem' }}>{errors.undertakingSafety}</div>}
                  </div>

                  {hasCarpoolingSelected && (
                    <div style={{ marginBottom: '1rem' }}>
                      <label style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          name="undertakingNonCommercial"
                          checked={form.undertakingNonCommercial}
                          onChange={handleChange}
                          style={{ marginTop: '3px', accentColor: '#0284c7' }}
                        />
                        <span style={{ fontSize: '0.8125rem', color: '#fef08a', lineHeight: 1.5 }}>
                          <strong>Non-Commercial Carpooling Undertaking:</strong> I declare that all carpooling rides will operate strictly on a non-profit, actual fuel/toll cost-sharing basis (max 3 commuter co-passengers) as required by MP carpooling guidelines.
                        </span>
                      </label>
                      {errors.undertakingNonCommercial && <div style={{ color: '#f87171', fontSize: '0.75rem', marginLeft: '1.75rem', marginTop: '0.25rem' }}>{errors.undertakingNonCommercial}</div>}
                    </div>
                  )}
                </div>

                {apiError && (
                  <div
                    style={{
                      padding: '0.875rem 1rem',
                      background: 'rgba(239, 68, 68, 0.15)',
                      border: '1px solid rgba(239, 68, 68, 0.4)',
                      borderRadius: '0.5rem',
                      color: '#fca5a5',
                      fontSize: '0.875rem',
                      marginBottom: '1.5rem',
                    }}
                  >
                    {apiError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    width: '100%',
                    padding: '0.875rem 1.5rem',
                    background: '#0284c7',
                    border: 'none',
                    borderRadius: '0.5rem',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '1rem',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    opacity: submitting ? 0.7 : 1,
                    boxShadow: '0 4px 12px rgba(2, 132, 199, 0.3)',
                  }}
                >
                  {submitting ? 'Submitting Registration...' : `Register for ${selectedServices.length} Selected Service(s)`}
                </button>
              </div>

              {/* Right Column: Aggregated Statutory Document Requirements */}
              <div>
                <div
                  style={{
                    background: '#0f172a',
                    border: '1px solid #1e293b',
                    borderRadius: '1rem',
                    padding: '1.5rem',
                    position: 'sticky',
                    top: '80px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#f8fafc', margin: 0 }}>
                      Statutory Document Checklist
                    </h3>
                    <span
                      style={{
                        padding: '0.2rem 0.5rem',
                        background: 'rgba(56, 189, 248, 0.15)',
                        border: '1px solid rgba(56, 189, 248, 0.3)',
                        borderRadius: '9999px',
                        fontSize: '0.75rem',
                        color: '#38bdf8',
                        fontWeight: 600,
                      }}
                    >
                      {aggregatedDocuments.length} Required
                    </span>
                  </div>

                  <p style={{ color: '#94a3b8', fontSize: '0.8125rem', margin: '0 0 1rem', lineHeight: 1.4 }}>
                    The following statutory documents must be verified and approved by the MOVEX administrator before driver login is permitted:
                  </p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem', maxHeight: '520px', overflowY: 'auto' }}>
                    {aggregatedDocuments.map((doc, idx) => (
                      <div
                        key={doc.key}
                        style={{
                          padding: '0.75rem',
                          background: 'rgba(30, 41, 59, 0.5)',
                          border: '1px solid #334155',
                          borderRadius: '0.5rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                          <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#f1f5f9' }}>
                            {idx + 1}. {doc.label}
                          </span>
                          <span
                            style={{
                              fontSize: '0.6875rem',
                              fontWeight: 700,
                              padding: '0.15rem 0.4rem',
                              borderRadius: '0.25rem',
                              background: 'rgba(239, 68, 68, 0.15)',
                              color: '#f87171',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            Mandatory
                          </span>
                        </div>
                        <div style={{ fontSize: '0.6875rem', color: '#94a3b8', marginTop: '0.35rem' }}>
                          Applies to: {doc.services?.join(', ') || 'Selected services'}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div
                    style={{
                      marginTop: '1.25rem',
                      padding: '0.75rem',
                      background: 'rgba(56, 189, 248, 0.05)',
                      border: '1px solid rgba(56, 189, 248, 0.15)',
                      borderRadius: '0.5rem',
                      fontSize: '0.75rem',
                      color: '#94a3b8',
                      lineHeight: 1.4,
                    }}
                  >
                    💡 <em>Documents can be uploaded in PDF, JPEG, or PNG format after registering. Cryptographic checksums ({securityGate?.encryptionStandard || 'AES-256-GCM'}) and tamper-evidence are preserved under DPDP Act 2023.</em>
                  </div>
                </div>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

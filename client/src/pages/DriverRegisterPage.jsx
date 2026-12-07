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
import { usePublicConfig } from '../context/PublicConfigContext.jsx';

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
  const { demoMode, commercial } = usePublicConfig();
  const [searchParams] = useSearchParams();
  const preselectedServiceParam = searchParams.get('service');

  const [activeTab, setActiveTab] = useState('register'); // 'register' | 'status'
  const [services, setServices] = useState(FALLBACK_14_SERVICES);
  const [selectedService, setSelectedService] = useState(() => {
    if (preselectedServiceParam) {
      const paramLower = preselectedServiceParam.toLowerCase().replace(/[-_]/g, '');
      const match = FALLBACK_14_SERVICES.find((s) => {
        const idLower = s.serviceId.toLowerCase().replace(/[-_]/g, '');
        const catLower = s.serviceCategory.toLowerCase().replace(/[-_]/g, '');
        return idLower.includes(paramLower) || catLower.includes(paramLower) || paramLower.includes(idLower);
      });
      if (match) return match.serviceCategory;
    }
    return 'passenger_cab';
  });
  const [securityGate, setSecurityGate] = useState(null);

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    residentialAddress: '',
    emergencyContact: '',
    password: '',
    confirmPassword: '',
    city: 'Indore, MP',
    experienceYears: '2',
    licenceNumber: '',
    licenceCategory: 'LMV-TR',
    licenceExpiryDate: '',
    vehicleAuthorization: 'Commercial Transport / Passenger',
    otherQualifications: '',
    vehicleNumber: '',
    rcExpiryDate: '',
    vehicleModel: '',
    insurancePolicyNumber: '',
    insuranceProvider: '',
    insuranceExpiryDate: '',
    fitnessCertificateNumber: '',
    fitnessExpiryDate: '',
    permitNumber: '',
    permitType: '',
    permitExpiryDate: '',
    drivingLicenceDocRef: '',
    identityProofDocRef: '',
    vehicleRcDocRef: '',
    insuranceDocRef: '',
    permitFitnessDocRef: '',
    additionalDocRef: '',
    consentDpdp: false,
    consentOptionalDocs: false,
    undertakingSafety: false,
    undertakingNonCommercial: false,
  });

  // Mobile OTP verification state
  const [otpState, setOtpState] = useState({
    requested: false,
    code: '',
    demoOtpHint: '',
    verified: false,
    verificationToken: '',
    loading: false,
    error: '',
    message: '',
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

  const selectedServices = useMemo(
    () => (selectedService ? [selectedService] : []),
    [selectedService],
  );

  const selectedServiceDef = useMemo(
    () => services.find((s) => s.serviceCategory === selectedService) || null,
    [services, selectedService],
  );

  function selectService(serviceCategory) {
    setSelectedService(serviceCategory);
    if (errors.services) setErrors((prev) => ({ ...prev, services: '' }));
    setApiError('');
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

    if (!form.rcExpiryDate.trim()) {
      e.rcExpiryDate = 'Vehicle RC expiry date is required.';
    }

    if (!form.dateOfBirth.trim()) e.dateOfBirth = 'Date of birth is required.';
    if (!form.residentialAddress.trim() || form.residentialAddress.trim().length < 6) {
      e.residentialAddress = 'Residential address is required.';
    }
    if (!/^[6-9]\d{9}$/.test(form.emergencyContact.trim())) {
      e.emergencyContact = 'Enter a valid 10-digit emergency contact number.';
    }
    if (!form.licenceNumber.trim() || form.licenceNumber.trim().length < 6) {
      e.licenceNumber = 'Driving licence number is required.';
    }
    if (!form.licenceExpiryDate.trim()) {
      e.licenceExpiryDate = 'Driving licence expiry date is required.';
    }
    if (!form.insurancePolicyNumber.trim()) {
      e.insurancePolicyNumber = 'Vehicle insurance policy details are required.';
    }
    if (!form.insuranceExpiryDate.trim()) {
      e.insuranceExpiryDate = 'Vehicle insurance expiry date is required.';
    }
    if (form.additionalDocRef.trim() && form.consentOptionalDocs !== true) {
      e.consentOptionalDocs = 'Explicit optional document consent is required before submitting additional documents.';
    }

    if (form.consentDpdp !== true) {
      e.consentDpdp = 'Please provide consent before submitting your driver registration. Statutory DPDP Act 2023 consent is required.';
    }

    if (form.undertakingSafety !== true) {
      e.undertakingSafety = 'Acceptance of the Driver Safety & Regulatory Undertaking is mandatory.';
    }

    if (hasCarpoolingSelected && form.undertakingNonCommercial !== true) {
      e.undertakingNonCommercial = 'Carpooling drivers must accept the Non-Commercial Carpooling Undertaking.';
    }

    if (!selectedService || !selectedServiceDef) {
      e.services = 'Please select exactly one MOVEX service to apply for.';
    }

    return e;
  }

  async function handleRequestMobileOtp() {
    if (!/^[6-9]\d{9}$/.test(form.phone.trim())) {
      setOtpState((prev) => ({
        ...prev,
        error: 'Enter a valid 10-digit Indian mobile number first.',
        message: '',
      }));
      return;
    }
    setOtpState((prev) => ({ ...prev, loading: true, error: '', message: '' }));
    try {
      const res = await apiClient.auth.requestDriverOtp(form.phone.trim());
      setOtpState((prev) => ({
        ...prev,
        requested: true,
        loading: false,
        demoOtpHint: res?.data?.demoOtp || '',
        message: res?.data?.demoOtp
          ? `OTP generated for verification ([DEMO OTP]: ${res.data.demoOtp}).`
          : 'Verification OTP sent to your mobile number.',
      }));
    } catch (err) {
      setOtpState((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Could not generate OTP.',
      }));
    }
  }

  async function handleVerifyMobileOtp() {
    if (!/^\d{6}$/.test(otpState.code.trim())) {
      setOtpState((prev) => ({ ...prev, error: 'Enter the 6-digit OTP code.' }));
      return;
    }
    setOtpState((prev) => ({ ...prev, loading: true, error: '', message: '' }));
    try {
      const res = await apiClient.auth.verifyDriverOtp(form.phone.trim(), otpState.code.trim());
      setOtpState((prev) => ({
        ...prev,
        loading: false,
        verified: Boolean(res?.data?.verified),
        verificationToken: res?.data?.verificationToken || '',
        message: 'Mobile OTP verified cleanly.',
      }));
    } catch (err) {
      setOtpState((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'OTP verification failed.',
      }));
    }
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
      const primaryService = selectedService;
      const primarySvcDef = selectedServiceDef;

      const submittedDocuments = [];
      if (form.drivingLicenceDocRef.trim() || form.licenceNumber.trim()) {
        const dlKey = aggregatedDocuments.find((d) => d.key.toLowerCase().includes('licens') || d.key.toLowerCase().includes('licenc'))?.key;
        if (dlKey) {
          submittedDocuments.push({
            documentKey: dlKey,
            documentNumber: form.drivingLicenceDocRef.trim() || form.licenceNumber.trim(),
            issuingAuthority: 'RTO Madhya Pradesh',
            expiryDate: form.licenceExpiryDate || null,
          });
        }
      }
      if (form.vehicleRcDocRef.trim() || form.vehicleNumber.trim()) {
        const rcKey = aggregatedDocuments.find((d) => d.key.toLowerCase().includes('registration'))?.key;
        if (rcKey) {
          submittedDocuments.push({
            documentKey: rcKey,
            documentNumber: form.vehicleRcDocRef.trim() || form.vehicleNumber.trim(),
            issuingAuthority: 'Transport Dept MP',
            expiryDate: form.rcExpiryDate || null,
          });
        }
      }
      if (form.insuranceDocRef.trim() || form.insurancePolicyNumber.trim()) {
        const insKey = aggregatedDocuments.find((d) => d.key.toLowerCase().includes('insurance'))?.key;
        if (insKey) {
          submittedDocuments.push({
            documentKey: insKey,
            documentNumber: form.insuranceDocRef.trim() || form.insurancePolicyNumber.trim(),
            issuingAuthority: form.insuranceProvider.trim() || 'IRDAI Insurer',
            expiryDate: form.insuranceExpiryDate || null,
          });
        }
      }

      const payload = {
        submitRegistration: true,
        name: form.name.trim(),
        email: form.email.toLowerCase().trim(),
        phone: form.phone.trim(),
        dateOfBirth: form.dateOfBirth.trim(),
        residentialAddress: form.residentialAddress.trim(),
        emergencyContact: form.emergencyContact.trim(),
        mobileOtpVerified: otpState.verified,
        mobileOtpToken: otpState.verificationToken || undefined,
        password: form.password,
        confirmPassword: form.confirmPassword,
        serviceCategories: primaryService ? [primaryService] : [],
        serviceCategory: primaryService,
        vehicleCategory: primarySvcDef?.vehicleCategory || 'CAB',
        vehicleNumber: form.vehicleNumber.trim().toUpperCase(),
        vehicleModel: form.vehicleModel.trim(),
        licenceNumber: form.licenceNumber.trim().toUpperCase(),
        licenceCategory: form.licenceCategory.trim(),
        licenceExpiryDate: form.licenceExpiryDate,
        vehicleAuthorization: form.vehicleAuthorization.trim(),
        otherQualifications: form.otherQualifications.trim(),
        insurancePolicyNumber: form.insurancePolicyNumber.trim().toUpperCase(),
        insuranceProvider: form.insuranceProvider.trim(),
        insuranceExpiryDate: form.insuranceExpiryDate || undefined,
        fitnessCertificateNumber: form.fitnessCertificateNumber.trim().toUpperCase(),
        fitnessExpiryDate: form.fitnessExpiryDate || undefined,
        permitNumber: form.permitNumber.trim().toUpperCase(),
        permitType: form.permitType.trim(),
        permitExpiryDate: form.permitExpiryDate || undefined,
        city: form.city.trim(),
        experienceYears: Number(form.experienceYears) || 2,
        documents: submittedDocuments,
        optionalDocumentsProvided: Boolean(form.additionalDocRef.trim()),
        consentDpdp: form.consentDpdp === true,
        consentOptionalDocs: form.consentOptionalDocs === true,
        consentTimestamp: new Date().toISOString(),
        consentPolicyVersion: 'DPDP-DRIVER-NOTICE-2026-v1',
        undertakingSafety: form.undertakingSafety === true,
        undertakingNonCommercial: hasCarpoolingSelected ? form.undertakingNonCommercial === true : false,
      };

      const result = await apiClient.auth.driverRegister(payload);
      setSuccessResult({
        user: result.data.user,
        application: result.data.application,
        message: result.message,
      });
    } catch (err) {
      const errCode = err?.code || err?.data?.code;
      const errField = err?.data?.field;
      if (errCode === 'ERR_DPDP_CONSENT_REQUIRED' || errField === 'consentDpdp') {
        setErrors((prev) => ({ ...prev, consentDpdp: err.message }));
      } else if (errCode === 'ERR_SAFETY_UNDERTAKING_REQUIRED' || errField === 'undertakingSafety') {
        setErrors((prev) => ({ ...prev, undertakingSafety: err.message }));
      } else if (errCode === 'ERR_OPTIONAL_CONSENT_REQUIRED' || errField === 'consentOptionalDocs') {
        setErrors((prev) => ({ ...prev, consentOptionalDocs: err.message }));
      } else if (errCode === 'ERR_NON_COMMERCIAL_UNDERTAKING_REQUIRED' || errField === 'undertakingNonCommercial') {
        setErrors((prev) => ({ ...prev, undertakingNonCommercial: err.message }));
      } else if (
        errCode === 'ERR_SINGLE_SERVICE_REQUIRED' ||
        errCode === 'ERR_MULTIPLE_SERVICES_NOT_ALLOWED' ||
        errCode === 'ERR_INVALID_SERVICE_CATEGORY' ||
        errField === 'serviceCategory'
      ) {
        setErrors((prev) => ({ ...prev, services: err.message }));
      } else if (errCode === 'ERR_MOBILE_OTP_REQUIRED') {
        setOtpState((prev) => ({ ...prev, error: err.message }));
      }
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
              <h1 style={{ fontSize: 'clamp(1.45rem, 4vw, 2rem)', fontWeight: 700, margin: '0 0 0.5rem', color: '#ffffff' }}>
                MOVEX Driver Partner Registration
              </h1>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '1rem', maxWidth: '640px' }}>
                Join as an authorized driver partner across all 14 Stage 1 passenger, hyperlocal parcel, and freight logistics services in Madhya Pradesh.
              </p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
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
            background: demoMode ? 'rgba(234, 179, 8, 0.08)' : 'rgba(56, 189, 248, 0.08)',
            border: demoMode ? '1px solid rgba(234, 179, 8, 0.3)' : '1px solid rgba(56, 189, 248, 0.3)',
            borderRadius: '0.75rem',
            marginBottom: '2rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '1rem',
          }}
        >
          <span style={{ fontSize: '1.5rem', lineHeight: 1 }}>{demoMode ? '⚠️' : '🛡️'}</span>
          <div style={{ fontSize: '0.875rem', color: demoMode ? '#fef08a' : '#bae6fd', lineHeight: 1.5 }}>
            <strong>
              {demoMode
                ? 'Controlled Demonstration Mode Active (DEMO_MODE=true)'
                : 'Driver Partner Onboarding & Statutory Compliance Verification'}
            </strong>
            <p style={{ margin: '0.25rem 0 0', color: demoMode ? '#fef9c3' : '#e0f2fe' }}>
              Registration captures verified mobile OTP, statutory qualifications, required documents, and DPDP Act 2023 consent for administrative review. Driver login requires explicit Admin approval.
              {!commercial?.dispatchAuthorized && ' Live commercial passenger dispatch remains locked until statutory aggregator licensing is verified.'}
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
                <li>Status: <strong style={{ color: '#fbbf24' }}>{successResult.application?.status || 'SUBMITTED'}</strong></li>
                <li>Applied Service: <strong>{selectedServiceDef?.serviceName || successResult.application?.serviceCategory || selectedService}</strong></li>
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
            <div className="driver-register-grid">
              {/* Left Column: Form & Services */}
              <div style={{ minWidth: 0 }}>
                {/* 1. Single-Service Selection */}
                <div
                  style={{
                    background: '#0f172a',
                    border: '1px solid #1e293b',
                    borderRadius: '1rem',
                    padding: 'clamp(1rem, 3.5vw, 1.5rem)',
                    marginBottom: '1.5rem',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                    <h2 style={{ fontSize: '1.125rem', fontWeight: 600, color: '#f8fafc', margin: 0 }}>
                      1. Select MOVEX Service ({selectedService ? '1 Selected' : '0 Selected'})
                    </h2>
                    <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                      1 service per registration application
                    </span>
                  </div>

                  {errors.services && (
                    <div id="driver-service-error" role="alert" style={{ color: '#f87171', fontSize: '0.8125rem', marginBottom: '0.75rem', fontWeight: 600 }}>
                      {errors.services}
                    </div>
                  )}

                  <div role="radiogroup" aria-label="Select MOVEX Service">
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

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))', gap: '0.625rem' }}>
                          {groupList.map((svc) => {
                            const isSelected = selectedService === svc.serviceCategory;
                            return (
                              <label
                                key={svc.serviceCategory}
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
                                  type="radio"
                                  name="driverServiceSelection"
                                  value={svc.serviceCategory}
                                  checked={isSelected}
                                  onChange={() => selectService(svc.serviceCategory)}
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
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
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
                    2. Personal Details &amp; Mobile OTP Verification
                  </h2>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Full Legal Name *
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
                        Date of Birth *
                      </label>
                      <input
                        type="date"
                        name="dateOfBirth"
                        value={form.dateOfBirth}
                        onChange={handleChange}
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.dateOfBirth ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                      {errors.dateOfBirth && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.dateOfBirth}</div>}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Mobile Number (OTP Verified) *
                      </label>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <input
                          type="tel"
                          name="phone"
                          value={form.phone}
                          onChange={handleChange}
                          placeholder="10-digit number (e.g. 9876543210)"
                          maxLength={10}
                          style={{
                            flex: 1,
                            padding: '0.625rem 0.75rem',
                            background: '#1e293b',
                            border: errors.phone ? '1px solid #ef4444' : '1px solid #334155',
                            borderRadius: '0.375rem',
                            color: '#fff',
                            fontSize: '0.875rem',
                            boxSizing: 'border-box',
                          }}
                        />
                        <button
                          type="button"
                          id="btn-driver-request-otp"
                          onClick={handleRequestMobileOtp}
                          disabled={otpState.loading || otpState.verified}
                          style={{
                            padding: '0.5rem 0.75rem',
                            borderRadius: '0.375rem',
                            background: otpState.verified ? '#059669' : '#0284c7',
                            border: 'none',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: '0.76rem',
                            cursor: otpState.loading || otpState.verified ? 'default' : 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {otpState.verified ? '✓ Verified' : otpState.loading ? 'Sending...' : 'Send OTP'}
                        </button>
                      </div>
                      {errors.phone && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.phone}</div>}
                      {otpState.requested && !otpState.verified && (
                        <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.5rem' }}>
                          <input
                            type="text"
                            id="input-driver-otp-code"
                            value={otpState.code}
                            onChange={(e) => setOtpState((prev) => ({ ...prev, code: e.target.value }))}
                            placeholder="6-digit OTP"
                            maxLength={6}
                            style={{
                              flex: 1,
                              padding: '0.45rem 0.65rem',
                              background: '#0f172a',
                              border: '1px solid #38bdf8',
                              borderRadius: '0.375rem',
                              color: '#fff',
                              fontSize: '0.82rem',
                            }}
                          />
                          <button
                            type="button"
                            id="btn-driver-verify-otp"
                            onClick={handleVerifyMobileOtp}
                            disabled={otpState.loading}
                            style={{
                              padding: '0.45rem 0.8rem',
                              borderRadius: '0.375rem',
                              background: '#10b981',
                              border: 'none',
                              color: '#fff',
                              fontWeight: 700,
                              fontSize: '0.76rem',
                              cursor: 'pointer',
                            }}
                          >
                            Verify OTP
                          </button>
                        </div>
                      )}
                      {otpState.message && <div style={{ color: '#7dd3fc', fontSize: '0.74rem', marginTop: '0.3rem' }}>{otpState.message}</div>}
                      {otpState.error && <div style={{ color: '#f87171', fontSize: '0.74rem', marginTop: '0.3rem' }}>{otpState.error}</div>}
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Emergency Contact Number *
                      </label>
                      <input
                        type="tel"
                        name="emergencyContact"
                        value={form.emergencyContact}
                        onChange={handleChange}
                        placeholder="10-digit emergency number"
                        maxLength={10}
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.emergencyContact ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                      {errors.emergencyContact && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.emergencyContact}</div>}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '1rem', marginBottom: '1rem' }}>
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

                  <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                      Residential Address *
                    </label>
                    <input
                      type="text"
                      name="residentialAddress"
                      value={form.residentialAddress}
                      onChange={handleChange}
                      placeholder="House/Flat No, Locality, City, State & PIN"
                      style={{
                        width: '100%',
                        padding: '0.625rem 0.75rem',
                        background: '#1e293b',
                        border: errors.residentialAddress ? '1px solid #ef4444' : '1px solid #334155',
                        borderRadius: '0.375rem',
                        color: '#fff',
                        fontSize: '0.875rem',
                        boxSizing: 'border-box',
                      }}
                    />
                    {errors.residentialAddress && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.residentialAddress}</div>}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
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

                  {/* Driving Qualifications Sub-section */}
                  <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#38bdf8', margin: '1.25rem 0 0.85rem', borderTop: '1px solid #1e293b', paddingTop: '1rem' }}>
                    Driving Qualifications
                  </h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Driving Licence Number *
                      </label>
                      <input
                        type="text"
                        name="licenceNumber"
                        value={form.licenceNumber}
                        onChange={handleChange}
                        placeholder="e.g. MP0920190012345"
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.licenceNumber ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                          textTransform: 'uppercase',
                        }}
                      />
                      {errors.licenceNumber && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.licenceNumber}</div>}
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Licence Category / Class *
                      </label>
                      <select
                        name="licenceCategory"
                        value={form.licenceCategory}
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
                      >
                        <option value="MCWG">MCWG (Two-Wheeler)</option>
                        <option value="LMV-NT">LMV-NT (Non-Transport)</option>
                        <option value="LMV-TR">LMV-TR (Commercial Cab / Auto)</option>
                        <option value="E-RICKSHAW">E-Rickshaw Special Class</option>
                        <option value="HMV">HMV / Heavy Commercial Goods</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Licence Expiry Date *
                      </label>
                      <input
                        type="date"
                        name="licenceExpiryDate"
                        value={form.licenceExpiryDate}
                        onChange={handleChange}
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.licenceExpiryDate ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                      {errors.licenceExpiryDate && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.licenceExpiryDate}</div>}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Relevant Vehicle Authorization
                      </label>
                      <input
                        type="text"
                        name="vehicleAuthorization"
                        value={form.vehicleAuthorization}
                        onChange={handleChange}
                        placeholder="e.g. Commercial Passenger / Goods Badge"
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
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Other Applicable Statutory Qualifications
                      </label>
                      <input
                        type="text"
                        name="otherQualifications"
                        value={form.otherQualifications}
                        onChange={handleChange}
                        placeholder="e.g. First-Aid / Hazardous Goods / Police Badge"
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

                  {/* Vehicle Information Sub-section */}
                  <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#38bdf8', margin: '1.25rem 0 0.85rem', borderTop: '1px solid #1e293b', paddingTop: '1rem' }}>
                    Vehicle Information, Insurance, Fitness &amp; Permit
                  </h3>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '1rem', marginBottom: '1rem' }}>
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
                        Vehicle RC Expiry Date *
                      </label>
                      <input
                        type="date"
                        name="rcExpiryDate"
                        value={form.rcExpiryDate}
                        onChange={handleChange}
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.rcExpiryDate ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                      {errors.rcExpiryDate && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.rcExpiryDate}</div>}
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Vehicle Make &amp; Model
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

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Vehicle Insurance Policy Number *
                      </label>
                      <input
                        type="text"
                        name="insurancePolicyNumber"
                        value={form.insurancePolicyNumber}
                        onChange={handleChange}
                        placeholder="e.g. INS-MP09-2026-8842"
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.insurancePolicyNumber ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                      {errors.insurancePolicyNumber && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.insurancePolicyNumber}</div>}
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Insurance Expiry Date *
                      </label>
                      <input
                        type="date"
                        name="insuranceExpiryDate"
                        value={form.insuranceExpiryDate}
                        onChange={handleChange}
                        style={{
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: '#1e293b',
                          border: errors.insuranceExpiryDate ? '1px solid #ef4444' : '1px solid #334155',
                          borderRadius: '0.375rem',
                          color: '#fff',
                          fontSize: '0.875rem',
                          boxSizing: 'border-box',
                        }}
                      />
                      {errors.insuranceExpiryDate && <div style={{ color: '#f87171', fontSize: '0.75rem', marginTop: '0.25rem' }}>{errors.insuranceExpiryDate}</div>}
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Fitness Certificate (where applicable)
                      </label>
                      <input
                        type="text"
                        name="fitnessCertificateNumber"
                        value={form.fitnessCertificateNumber}
                        onChange={handleChange}
                        placeholder="Form 38 Fitness No. (if commercial)"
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

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Permit Number (where applicable)
                      </label>
                      <input
                        type="text"
                        name="permitNumber"
                        value={form.permitNumber}
                        onChange={handleChange}
                        placeholder="Contract Carriage / National Permit No."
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
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Identity &amp; Address Proof Reference
                      </label>
                      <input
                        type="text"
                        name="identityProofDocRef"
                        value={form.identityProofDocRef}
                        onChange={handleChange}
                        placeholder="Masked ID reference (never logged)"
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
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8125rem', color: '#cbd5e1', marginBottom: '0.375rem' }}>
                        Optional / Additional Statutory Doc Ref
                      </label>
                      <input
                        type="text"
                        name="additionalDocRef"
                        value={form.additionalDocRef}
                        onChange={handleChange}
                        placeholder="Optional document reference (requires consent)"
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
                  <h2 style={{ fontSize: '1.125rem', fontWeight: 600, color: '#f8fafc', margin: '0 0 0.85rem' }}>
                    3. Statutory Declarations & DPDP Act 2023 Consent
                  </h2>

                  {/* Driver Personal Data Processing Notice */}
                  <div
                    id="driver-dpdp-processing-notice"
                    style={{
                      background: 'rgba(15, 23, 42, 0.85)',
                      border: '1px solid #334155',
                      borderLeft: '4px solid #0284c7',
                      borderRadius: '0.65rem',
                      padding: '0.95rem 1.05rem',
                      marginBottom: '1rem',
                      fontSize: '0.79rem',
                      color: '#cbd5e1',
                      lineHeight: 1.55,
                    }}
                  >
                    <div style={{ fontWeight: 700, color: '#f8fafc', marginBottom: '0.35rem' }}>
                      Driver Personal Data Processing Notice (Policy DPDP-DRIVER-NOTICE-2026-v1)
                    </div>
                    <div>
                      <strong>Purpose:</strong> Driver onboarding verification, regulatory compliance checks, and service-category eligibility review.
                    </div>
                    <div>
                      <strong>Personal Data Collected:</strong> Name, email, 10-digit mobile number, city, vehicle details (number/model/category), and uploaded statutory verification documents.
                    </div>
                    <div>
                      <strong>Storage, Retention &amp; Withdrawal:</strong> Submitted documents are encrypted in MOVEX&apos;s AES-256 document vault during active onboarding/compliance periods (or statutory legal holds such as Section 74 Motor Vehicles Act 1988). You may request data access, correction, deletion, or consent withdrawal via the Driver Privacy Portal or <code>privacy@movex.demo</code>. Certain document checks remain subject to statutory compliance obligations under applicable transport law.
                    </div>
                  </div>

                  <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', cursor: 'pointer' }}>
                      <input
                        id="driver-consent-dpdp"
                        type="checkbox"
                        name="consentDpdp"
                        checked={form.consentDpdp === true}
                        onChange={handleChange}
                        aria-invalid={Boolean(errors.consentDpdp)}
                        style={{ marginTop: '3px', accentColor: '#0284c7' }}
                      />
                      <span style={{ fontSize: '0.84rem', color: '#f8fafc', fontWeight: 600, lineHeight: 1.5 }}>
                        I have read and agree to the Driver Personal Data Processing Notice.
                      </span>
                    </label>
                    {errors.consentDpdp && (
                      <div id="driver-consent-error" role="alert" style={{ color: '#f87171', fontSize: '0.78rem', marginLeft: '1.75rem', marginTop: '0.3rem', fontWeight: 600 }}>
                        {errors.consentDpdp}
                      </div>
                    )}
                  </div>

                  <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', cursor: 'pointer' }}>
                      <input
                        id="driver-consent-optional-docs"
                        type="checkbox"
                        name="consentOptionalDocs"
                        checked={form.consentOptionalDocs === true}
                        onChange={handleChange}
                        aria-invalid={Boolean(errors.consentOptionalDocs)}
                        style={{ marginTop: '3px', accentColor: '#0284c7' }}
                      />
                      <span style={{ fontSize: '0.8125rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                        <strong>Optional Document Processing Consent (Optional):</strong> I explicitly consent to processing additional/optional statutory qualification documents submitted for verification.
                      </span>
                    </label>
                    {errors.consentOptionalDocs && (
                      <div id="driver-optional-consent-error" role="alert" style={{ color: '#f87171', fontSize: '0.75rem', marginLeft: '1.75rem', marginTop: '0.25rem', fontWeight: 600 }}>
                        {errors.consentOptionalDocs}
                      </div>
                    )}
                  </div>

                  <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', cursor: 'pointer' }}>
                      <input
                        id="driver-undertaking-safety"
                        type="checkbox"
                        name="undertakingSafety"
                        checked={form.undertakingSafety === true}
                        onChange={handleChange}
                        aria-invalid={Boolean(errors.undertakingSafety)}
                        style={{ marginTop: '3px', accentColor: '#0284c7' }}
                      />
                      <span style={{ fontSize: '0.8125rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                        <strong>Driver Safety & Regulatory Undertaking:</strong> I confirm that I possess a valid driving license for the selected vehicle category, valid third-party and passenger liability insurance, and adhere to zero tolerance for intoxicating substances during operational shifts.
                      </span>
                    </label>
                    {errors.undertakingSafety && (
                      <div id="driver-safety-error" role="alert" style={{ color: '#f87171', fontSize: '0.75rem', marginLeft: '1.75rem', marginTop: '0.25rem', fontWeight: 600 }}>
                        {errors.undertakingSafety}
                      </div>
                    )}
                  </div>

                  {hasCarpoolingSelected && (
                    <div style={{ marginBottom: '1rem' }}>
                      <label style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', cursor: 'pointer' }}>
                        <input
                          id="driver-undertaking-noncommercial"
                          type="checkbox"
                          name="undertakingNonCommercial"
                          checked={form.undertakingNonCommercial === true}
                          onChange={handleChange}
                          aria-invalid={Boolean(errors.undertakingNonCommercial)}
                          style={{ marginTop: '3px', accentColor: '#0284c7' }}
                        />
                        <span style={{ fontSize: '0.8125rem', color: '#fef08a', lineHeight: 1.5 }}>
                          <strong>Non-Commercial Carpooling Undertaking:</strong> I declare that all carpooling rides will operate strictly on a non-profit, actual fuel/toll cost-sharing basis (max 3 commuter co-passengers) as required by MP carpooling guidelines.
                        </span>
                      </label>
                      {errors.undertakingNonCommercial && (
                        <div id="driver-noncommercial-error" role="alert" style={{ color: '#f87171', fontSize: '0.75rem', marginLeft: '1.75rem', marginTop: '0.25rem', fontWeight: 600 }}>
                          {errors.undertakingNonCommercial}
                        </div>
                      )}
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
                  {submitting
                    ? 'Submitting Registration...'
                    : selectedServiceDef
                      ? `Register for ${selectedServiceDef.serviceName}`
                      : 'Register for Selected Service'}
                </button>
              </div>

              {/* Right Column: Aggregated Statutory Document Requirements */}
              <div style={{ minWidth: 0 }}>
                <div
                  className="driver-register-sticky"
                  style={{
                    background: '#0f172a',
                    border: '1px solid #1e293b',
                    borderRadius: '1rem',
                    padding: 'clamp(1rem, 3.5vw, 1.5rem)',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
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
                          Applies to: {doc.services?.join(', ') || 'Selected service'}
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

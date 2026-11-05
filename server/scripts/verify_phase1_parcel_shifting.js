/**
 * MOVEX Phase 1 Offline Verification Suite:
 * Parcel + Room Shifting + Passenger & Logistics Vehicle Categories
 *
 * Validates:
 *  1. Passenger Vehicle Rates & Eligibility:
 *     - Bike: ₹12/km
 *     - Auto: ₹18/km
 *     - Cab / Car: ₹25/km
 *     - Electric Rickshaw: ₹5/km
 *  2. Parcel Vehicle Eligibility & 50 km Truck Limit:
 *     - Parcel Vehicles: BIKE, E_RICKSHAW, MINI_TRUCK (Truck)
 *     - Auto and Cab are excluded from Parcel service
 *     - Truck parcel delivery maximum route distance: 50 km
 *     - Rejection of truck parcel bookings above 50 km with clear message
 *  3. Room Shifting Vehicle & Requirements:
 *     - Dedicated MINI_TRUCK service
 *     - Validates floor, lift, items checklist, pickup/delivery contacts
 *     - Rejects room shifting with non-truck categories
 *  4. Parcel Driver Contact Security & Authorization:
 *     - Prior to acceptance, public / available ride APIs do not expose sender/receiver numbers
 *     - Unauthorized viewers and other drivers receive phone: null (zero leakage)
 *     - Upon successful acceptance, assigned driver receives full contact numbers
 *     - Passenger owner receives full contact numbers
 *  5. Schema & Phone Validation:
 *     - Validates 10-digit Indian mobile numbers (regex: ^[6-9]\d{9}$)
 *     - Dimensions, package sizes, parcel categories
 *
 * SAFETY GUARANTEE:
 *  - 100% offline. Zero network calls, zero mutations to staging or production.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import {
  SERVICE_TYPES,
  SERVICE_TYPE_LIST,
  VEHICLE_CATEGORIES,
  VEHICLE_CATEGORY_LIST,
  FARE_CONFIG,
  PARCEL_LIMITS,
  PARCEL_CATEGORIES,
  PACKAGE_SIZES,
  SHIFTING_TYPES,
  normalizeVehicleCategory,
} from '../src/config/fareConstants.js';
import {
  calculateFareForCategory,
  getFareEstimates,
} from '../src/services/fareService.js';
import RideRequest, {
  RIDE_STATUS,
  maskPhoneNumber,
  INDIAN_PHONE_REGEX,
} from '../src/models/RideRequest.js';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;
const failures = [];

function assert(condition, testName, details = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [PASS] ${testName}${details ? ` -> ${details}` : ''}`);
  } else {
    failedTests++;
    console.error(`  ❌ [FAIL] ${testName}${details ? ` -> ${details}` : ''}`);
    failures.push(`${testName}: ${details}`);
  }
}

console.log('================================================================');
console.log('MOVEX Phase 1 — Parcel, Room Shifting & Vehicle Tariffs Suite');
console.log('================================================================\n');

// ── Section 1: Passenger Vehicle Rates & Tariffs ──
console.log('── Section 1: Passenger Vehicle Rates & Tariffs ──');

assert(
  FARE_CONFIG[VEHICLE_CATEGORIES.BIKE].perKmRate === 12,
  'Bike tariff rate is ₹12/km',
  `Found: ₹${FARE_CONFIG[VEHICLE_CATEGORIES.BIKE].perKmRate}/km`
);
assert(
  FARE_CONFIG[VEHICLE_CATEGORIES.AUTO].perKmRate === 18,
  'Auto tariff rate is ₹18/km',
  `Found: ₹${FARE_CONFIG[VEHICLE_CATEGORIES.AUTO].perKmRate}/km`
);
assert(
  FARE_CONFIG[VEHICLE_CATEGORIES.CAB].perKmRate === 25,
  'Car/Cab tariff rate is ₹25/km',
  `Found: ₹${FARE_CONFIG[VEHICLE_CATEGORIES.CAB].perKmRate}/km`
);
assert(
  FARE_CONFIG[VEHICLE_CATEGORIES.E_RICKSHAW].perKmRate === 5,
  'Electric Rickshaw tariff rate is ₹5/km',
  `Found: ₹${FARE_CONFIG[VEHICLE_CATEGORIES.E_RICKSHAW].perKmRate}/km`
);

// Fare calculations for 10 km
const bikeFare10km = calculateFareForCategory(VEHICLE_CATEGORIES.BIKE, 10);
// Bike: base 25 (includes 1.5km), extra 8.5km * 12 = 102 => 127
assert(
  bikeFare10km.estimatedFare === 127,
  'Bike 10km fare calculation deterministic',
  `Expected: 127, Got: ${bikeFare10km.estimatedFare}`
);

const autoFare10km = calculateFareForCategory(VEHICLE_CATEGORIES.AUTO, 10);
// Auto: base 40 (includes 2km), extra 8km * 18 = 144 => 184
assert(
  autoFare10km.estimatedFare === 184,
  'Auto 10km fare calculation deterministic',
  `Expected: 184, Got: ${autoFare10km.estimatedFare}`
);

const cabFare10km = calculateFareForCategory(VEHICLE_CATEGORIES.CAB, 10);
// Cab: base 75 (includes 2.5km), extra 7.5km * 25 = 187.5 => 263 (rounded)
assert(
  cabFare10km.estimatedFare === 263,
  'Car/Cab 10km fare calculation deterministic',
  `Expected: 263, Got: ${cabFare10km.estimatedFare}`
);

const erickFare10km = calculateFareForCategory(VEHICLE_CATEGORIES.E_RICKSHAW, 10);
// E-Rickshaw: base 15 (includes 1.5km), extra 8.5km * 5 = 42.5 => 58 (rounded)
assert(
  erickFare10km.estimatedFare === 58,
  'Electric Rickshaw 10km fare calculation deterministic',
  `Expected: 58, Got: ${erickFare10km.estimatedFare}`
);

// Category Normalization
assert(
  normalizeVehicleCategory('car') === VEHICLE_CATEGORIES.CAB,
  'CAR normalizes to CAB'
);
assert(
  normalizeVehicleCategory('TRUCK') === VEHICLE_CATEGORIES.MINI_TRUCK,
  'TRUCK normalizes to MINI_TRUCK'
);
assert(
  normalizeVehicleCategory('electric_rickshaw') === VEHICLE_CATEGORIES.E_RICKSHAW,
  'ELECTRIC_RICKSHAW normalizes to E_RICKSHAW'
);
assert(
  normalizeVehicleCategory('e-rickshaw') === VEHICLE_CATEGORIES.E_RICKSHAW,
  'E-RICKSHAW normalizes to E_RICKSHAW'
);

// ── Section 2: Parcel Delivery Vehicles & Eligibility ──
console.log('\n── Section 2: Parcel Delivery Vehicles & Eligibility ──');

assert(
  FARE_CONFIG[VEHICLE_CATEGORIES.BIKE].eligibleServices.includes(SERVICE_TYPES.PARCEL),
  'Bike is eligible for Parcel delivery'
);
assert(
  FARE_CONFIG[VEHICLE_CATEGORIES.E_RICKSHAW].eligibleServices.includes(SERVICE_TYPES.PARCEL),
  'Electric Rickshaw is eligible for Parcel delivery'
);
assert(
  FARE_CONFIG[VEHICLE_CATEGORIES.MINI_TRUCK].eligibleServices.includes(SERVICE_TYPES.PARCEL),
  'Truck (MINI_TRUCK) is eligible for Parcel delivery'
);
assert(
  !FARE_CONFIG[VEHICLE_CATEGORIES.AUTO].eligibleServices.includes(SERVICE_TYPES.PARCEL),
  'Auto is strictly excluded from Parcel delivery'
);
assert(
  !FARE_CONFIG[VEHICLE_CATEGORIES.CAB].eligibleServices.includes(SERVICE_TYPES.PARCEL),
  'Car/Cab is strictly excluded from Parcel delivery'
);

// ── Section 3: Room Shifting Service & Vehicle Rules ──
console.log('\n── Section 3: Room Shifting Service & Vehicle Rules ──');

assert(
  FARE_CONFIG[VEHICLE_CATEGORIES.MINI_TRUCK].eligibleServices.includes(SERVICE_TYPES.ROOM_SHIFTING),
  'Mini Truck is eligible for Room Shifting'
);
assert(
  !FARE_CONFIG[VEHICLE_CATEGORIES.BIKE].eligibleServices.includes(SERVICE_TYPES.ROOM_SHIFTING),
  'Bike is excluded from Room Shifting'
);
assert(
  !FARE_CONFIG[VEHICLE_CATEGORIES.AUTO].eligibleServices.includes(SERVICE_TYPES.ROOM_SHIFTING),
  'Auto is excluded from Room Shifting'
);
assert(
  !FARE_CONFIG[VEHICLE_CATEGORIES.CAB].eligibleServices.includes(SERVICE_TYPES.ROOM_SHIFTING),
  'Cab is excluded from Room Shifting'
);

// ── Section 4: 50 km Truck Parcel Delivery Limit ──
console.log('\n── Section 4: 50 km Truck Parcel Delivery Limit ──');

assert(
  PARCEL_LIMITS.TRUCK_MAX_DISTANCE_KM === 50,
  'PARCEL_LIMITS.TRUCK_MAX_DISTANCE_KM is strictly 50 km'
);

// Estimate for Truck Parcel at 25 km (within limit)
const estimateTruck25km = getFareEstimates({
  pickup: { address: 'Sector 62, Noida' },
  destination: { address: 'Connaught Place, New Delhi' },
  distanceKm: 25,
  vehicleCategory: 'MINI_TRUCK',
  serviceType: 'PARCEL',
});
assert(
  estimateTruck25km.estimates.MINI_TRUCK !== undefined,
  'Truck parcel estimate at 25 km succeeds',
  `Fare: ₹${estimateTruck25km.estimates.MINI_TRUCK.estimatedFare}`
);

// Estimate for Truck Parcel at 50 km (boundary check)
const estimateTruck50km = getFareEstimates({
  pickup: { address: 'Sector 62, Noida' },
  destination: { address: 'Greater Noida West' },
  distanceKm: 50,
  vehicleCategory: 'MINI_TRUCK',
  serviceType: 'PARCEL',
});
assert(
  estimateTruck50km.estimates.MINI_TRUCK !== undefined,
  'Truck parcel estimate at exact 50 km boundary succeeds'
);

// Estimate for Truck Parcel at 50.1 km (over limit)
let overLimitError = null;
try {
  getFareEstimates({
    pickup: { address: 'Sector 62, Noida' },
    destination: { address: 'Meerut City Centre' },
    distanceKm: 50.5,
    vehicleCategory: 'MINI_TRUCK',
    serviceType: 'PARCEL',
  });
} catch (err) {
  overLimitError = err;
}
assert(
  overLimitError !== null,
  'Truck parcel estimate over 50 km throws error'
);
assert(
  overLimitError?.message?.includes('50 km'),
  'Over-limit error message explicitly mentions 50 km limit',
  overLimitError?.message
);
assert(
  overLimitError?.statusCode === 400,
  'Over-limit error HTTP status is 400'
);

// Multi-vehicle estimate at 60 km: BIKE and E_RICKSHAW present, MINI_TRUCK excluded
const multiEstimate60km = getFareEstimates({
  pickup: { address: 'Sector 62, Noida' },
  destination: { address: 'Faridabad NIT' },
  distanceKm: 60,
  serviceType: 'PARCEL',
});
assert(
  multiEstimate60km.estimates.MINI_TRUCK === undefined,
  'Truck is excluded from parcel estimates when route distance exceeds 50 km'
);
assert(
  multiEstimate60km.estimates.BIKE !== undefined,
  'Bike parcel estimate remains available at 60 km'
);

// ── Section 5: Parcel Driver Contact Security & Authorization ──
console.log('\n── Section 5: Parcel Driver Contact Security & Authorization ──');

const passengerId = '507f1f77bcf86cd799439011';
const driverId1 = '507f1f77bcf86cd799439022';
const driverId2 = '507f1f77bcf86cd799439033';

const mockParcelRide = new RideRequest({
  passenger: passengerId,
  serviceType: SERVICE_TYPES.PARCEL,
  pickup: { address: 'Warehouse A, Okhla Phase 3' },
  destination: { address: 'Client Office, Cyber City' },
  vehicleCategory: VEHICLE_CATEGORIES.BIKE,
  estimatedDistance: 12.5,
  estimatedDuration: 30,
  estimatedFare: 157,
  status: RIDE_STATUS.MATCHING,
  parcelDetails: {
    sender: { name: 'Ramesh Kumar', phone: '9876543210' },
    receiver: { name: 'Pooja Sharma', phone: '9123456789' },
    parcelCategory: PARCEL_CATEGORIES.ELECTRONICS,
    weightKg: 2.5,
    dimensions: '25x20x10 cm',
    packageSize: PACKAGE_SIZES.MEDIUM,
    deliveryInstructions: 'Handle with care. Call receiver upon arrival.',
  },
});

// A. Unauthenticated / Public access before acceptance
const publicView = mockParcelRide.toSafeObject();
assert(
  publicView.parcelDetails.sender.phone === null,
  'Public view does NOT expose sender phone before acceptance'
);
assert(
  publicView.parcelDetails.receiver.phone === null,
  'Public view does NOT expose receiver phone before acceptance'
);
assert(
  publicView.parcelDetails.sender.name === 'Ramesh Kumar',
  'Sender name is preserved for identification'
);
assert(
  publicView.parcelDetails.dimensions === '25x20x10 cm',
  'Dimensions are serialized correctly'
);

// B. Candidate driver before acceptance (status = MATCHING)
const candidateDriverView = mockParcelRide.toSafeObject({
  user: { _id: driverId1, role: 'driver' },
});
assert(
  candidateDriverView.parcelDetails.sender.phone === null,
  'Candidate driver cannot view sender phone before acceptance'
);
assert(
  candidateDriverView.parcelDetails.receiver.phone === null,
  'Candidate driver cannot view receiver phone before acceptance'
);

// C. Passenger owner view
const passengerOwnerView = mockParcelRide.toSafeObject({
  user: { _id: passengerId, role: 'passenger' },
});
assert(
  passengerOwnerView.parcelDetails.sender.phone === '9876543210',
  'Passenger owner CAN view sender phone'
);
assert(
  passengerOwnerView.parcelDetails.receiver.phone === '9123456789',
  'Passenger owner CAN view receiver phone'
);

// D. Assigned driver after acceptance (status = ACCEPTED, matchedDriver = driverId1)
mockParcelRide.status = RIDE_STATUS.ACCEPTED;
mockParcelRide.matchedDriver = driverId1;

const assignedDriverView = mockParcelRide.toSafeObject({
  user: { _id: driverId1, role: 'driver' },
});
assert(
  assignedDriverView.parcelDetails.sender.phone === '9876543210',
  'Assigned driver CAN view full sender mobile number upon acceptance'
);
assert(
  assignedDriverView.parcelDetails.receiver.phone === '9123456789',
  'Assigned driver CAN view full receiver mobile number upon acceptance'
);

// E. Other non-assigned driver after acceptance
const otherDriverView = mockParcelRide.toSafeObject({
  user: { _id: driverId2, role: 'driver' },
});
assert(
  otherDriverView.parcelDetails.sender.phone === null,
  'Other driver CANNOT view sender phone after assignment to driverId1'
);
assert(
  otherDriverView.parcelDetails.receiver.phone === null,
  'Other driver CANNOT view receiver phone after assignment to driverId1'
);

// ── Section 6: Phone Number Validation ──
console.log('\n── Section 6: Phone Number Validation ──');

assert(
  INDIAN_PHONE_REGEX.test('9876543210') === true,
  'Valid 10-digit mobile starting with 9 accepted'
);
assert(
  INDIAN_PHONE_REGEX.test('8765432109') === true,
  'Valid 10-digit mobile starting with 8 accepted'
);
assert(
  INDIAN_PHONE_REGEX.test('7654321098') === true,
  'Valid 10-digit mobile starting with 7 accepted'
);
assert(
  INDIAN_PHONE_REGEX.test('6543210987') === true,
  'Valid 10-digit mobile starting with 6 accepted'
);
assert(
  INDIAN_PHONE_REGEX.test('5432109876') === false,
  'Invalid mobile starting with 5 rejected'
);
assert(
  INDIAN_PHONE_REGEX.test('987654321') === false,
  'Invalid 9-digit mobile rejected'
);
assert(
  INDIAN_PHONE_REGEX.test('98765432101') === false,
  'Invalid 11-digit mobile rejected'
);
assert(
  INDIAN_PHONE_REGEX.test('98765abcde') === false,
  'Alphanumeric phone rejected'
);

// ── Section 7: Room Shifting Contact Authorization ──
console.log('\n── Section 7: Room Shifting Contact Authorization ──');

const mockShiftingRide = new RideRequest({
  passenger: passengerId,
  serviceType: SERVICE_TYPES.ROOM_SHIFTING,
  pickup: { address: 'Flat 402, Sunshine Apartments, Indirapuram' },
  destination: { address: 'Villa 12, Golf Links, Greater Noida' },
  vehicleCategory: VEHICLE_CATEGORIES.MINI_TRUCK,
  estimatedDistance: 28,
  estimatedDuration: 65,
  estimatedFare: 1325,
  status: RIDE_STATUS.MATCHING,
  shiftingDetails: {
    shiftingType: SHIFTING_TYPES.TWO_BHK,
    itemsChecklist: ['Double Bed', 'Wardrobe', 'Refrigerator', 'Washing Machine', '10 Cartons'],
    pickupFloor: 4,
    pickupHasLift: true,
    deliveryFloor: 1,
    deliveryHasLift: false,
    pickupContact: { name: 'Alok', phone: '9812345678' },
    deliveryContact: { name: 'Sanjay', phone: '9876501234' },
    customerInstructions: 'Extra care required for refrigerator and glass tables.',
  },
});

const unassignedShiftingView = mockShiftingRide.toSafeObject({
  user: { _id: driverId1, role: 'driver' },
});
assert(
  unassignedShiftingView.shiftingDetails.pickupContact.phone === null,
  'Unassigned driver cannot view shifting pickup contact phone'
);
assert(
  unassignedShiftingView.shiftingDetails.deliveryContact.phone === null,
  'Unassigned driver cannot view shifting delivery contact phone'
);
assert(
  unassignedShiftingView.shiftingDetails.pickupFloor === 4,
  'Floor information is visible to driver for logistics assessment'
);
assert(
  unassignedShiftingView.shiftingDetails.pickupHasLift === true,
  'Lift information is visible to driver for logistics assessment'
);

mockShiftingRide.status = RIDE_STATUS.ACCEPTED;
mockShiftingRide.matchedDriver = driverId1;

const assignedShiftingView = mockShiftingRide.toSafeObject({
  user: { _id: driverId1, role: 'driver' },
});
assert(
  assignedShiftingView.shiftingDetails.pickupContact.phone === '9812345678',
  'Assigned driver CAN view shifting pickup contact phone'
);
assert(
  assignedShiftingView.shiftingDetails.deliveryContact.phone === '9876501234',
  'Assigned driver CAN view shifting delivery contact phone'
);

// ── Section 8: Passenger Booking, Matching, Cancellation & History Regression ──
console.log('\n── Section 8: Passenger Booking, Matching, Cancellation & History Regression ──');

// 8.1 Passenger ride default status and fields
const passengerRide = new RideRequest({
  passenger: passengerId,
  serviceType: SERVICE_TYPES.RIDE,
  pickup: { address: 'Sector 62, Noida', latitude: 28.628, longitude: 77.364 },
  destination: { address: 'Connaught Place, New Delhi', latitude: 28.631, longitude: 77.219 },
  vehicleCategory: VEHICLE_CATEGORIES.CAB,
  estimatedDistance: 16.5,
  estimatedDuration: 40,
  estimatedFare: 425,
  status: RIDE_STATUS.REQUESTED,
});

assert(passengerRide.status === RIDE_STATUS.REQUESTED, 'Passenger ride initializes with REQUESTED status');
assert(passengerRide.serviceType === SERVICE_TYPES.RIDE, 'Passenger ride serviceType is RIDE');
assert(passengerRide.vehicleCategory === VEHICLE_CATEGORIES.CAB, 'Passenger ride vehicleCategory is CAB');

// 8.2 Transition to MATCHING
passengerRide.status = RIDE_STATUS.MATCHING;
assert(passengerRide.status === RIDE_STATUS.MATCHING, 'Passenger ride transitions to MATCHING');

// 8.3 Transition to ACCEPTED
passengerRide.status = RIDE_STATUS.ACCEPTED;
passengerRide.matchedDriver = driverId1;
assert(passengerRide.status === RIDE_STATUS.ACCEPTED, 'Passenger ride transitions to ACCEPTED');
assert(passengerRide.matchedDriver.toString() === driverId1.toString(), 'Passenger ride assigns matchedDriver');

// 8.4 Transition to CANCELLED with cancellation reason and metadata
passengerRide.status = RIDE_STATUS.CANCELLED;
passengerRide.cancelledBy = 'PASSENGER';
passengerRide.cancellationReason = 'Change of plans';
passengerRide.cancellationFee = 0; // standard / demo policy

assert(passengerRide.status === RIDE_STATUS.CANCELLED, 'Passenger ride transitions to CANCELLED');
assert(passengerRide.cancelledBy === 'PASSENGER', 'CancelledBy records PASSENGER');
assert(passengerRide.cancellationReason === 'Change of plans', 'Cancellation reason is preserved');
assert(passengerRide.cancellationFee === 0, 'Cancellation fee reflects 0 penalty policy');

// 8.5 Safe serialization for passenger ride history
const passengerHistoryObj = passengerRide.toSafeObject({
  user: { _id: passengerId, role: 'passenger' },
});
assert(passengerHistoryObj.id !== undefined, 'Passenger ride history item has safe id');
assert(passengerHistoryObj.serviceType === 'RIDE', 'Passenger history item preserves serviceType');
assert(passengerHistoryObj.status === 'CANCELLED', 'Passenger history item preserves status');
assert(passengerHistoryObj.vehicleCategory === 'CAB', 'Passenger history item preserves vehicleCategory');

// ── Section 9: Backward Compatibility for Legacy CAB Records ──
console.log('\n── Section 9: Backward Compatibility for Legacy CAB Records ──');

// 9.1 Legacy ride document with category 'CAB'
const legacyCabRide = new RideRequest({
  passenger: passengerId,
  pickup: { address: 'Old Delhi Railway Station' },
  destination: { address: 'Indira Gandhi International Airport' },
  vehicleCategory: 'CAB',
  estimatedDistance: 22.0,
  estimatedDuration: 55,
  estimatedFare: 563,
  status: RIDE_STATUS.COMPLETED,
});

const legacyCabView = legacyCabRide.toSafeObject();
assert(legacyCabView.vehicleCategory === 'CAB', 'Legacy ride with CAB category serializes intact');
assert(normalizeVehicleCategory('CAB') === VEHICLE_CATEGORIES.CAB, 'normalizeVehicleCategory("CAB") returns CAB');
assert(normalizeVehicleCategory('cab') === VEHICLE_CATEGORIES.CAB, 'normalizeVehicleCategory("cab") is case-insensitive');
assert(normalizeVehicleCategory('CAR') === VEHICLE_CATEGORIES.CAB, 'normalizeVehicleCategory("CAR") returns CAB');
assert(normalizeVehicleCategory('car') === VEHICLE_CATEGORIES.CAB, 'normalizeVehicleCategory("car") returns CAB');
assert(FARE_CONFIG[VEHICLE_CATEGORIES.CAB].perKmRate === 25, 'CAB tariff per-km rate is ₹25/km');
assert(FARE_CONFIG[VEHICLE_CATEGORIES.CAB].baseFare === 75, 'CAB base fare is ₹75');
assert(FARE_CONFIG[VEHICLE_CATEGORIES.CAB].minimumFare === 90, 'CAB minimum fare is ₹90');

// ── Section 10: Strict Category Validation & Normalization Consistency ──
console.log('\n── Section 10: Strict Category Validation & Normalization Consistency ──');

assert(VEHICLE_CATEGORY_LIST.length === 5, 'Exact 5 official vehicle categories exist');
assert(VEHICLE_CATEGORY_LIST.includes('BIKE'), 'VEHICLE_CATEGORY_LIST contains BIKE');
assert(VEHICLE_CATEGORY_LIST.includes('AUTO'), 'VEHICLE_CATEGORY_LIST contains AUTO');
assert(VEHICLE_CATEGORY_LIST.includes('CAB'), 'VEHICLE_CATEGORY_LIST contains CAB');
assert(VEHICLE_CATEGORY_LIST.includes('E_RICKSHAW'), 'VEHICLE_CATEGORY_LIST contains E_RICKSHAW');
assert(VEHICLE_CATEGORY_LIST.includes('MINI_TRUCK'), 'VEHICLE_CATEGORY_LIST contains MINI_TRUCK');

// Invalid category rejection / normalization
assert(normalizeVehicleCategory(null) === null, 'null category normalizes to null');
assert(normalizeVehicleCategory('') === null, 'empty category normalizes to null');
assert(normalizeVehicleCategory(undefined) === null, 'undefined category normalizes to null');
assert(normalizeVehicleCategory('HELICOPTER') === 'HELICOPTER', 'Unknown category string preserved for validator rejection');
assert(VEHICLE_CATEGORY_LIST.includes('HELICOPTER') === false, 'HELICOPTER is rejected by category whitelist');
assert(VEHICLE_CATEGORY_LIST.includes('BUS') === false, 'BUS is rejected by category whitelist');

// ── Section 11: Contact Redaction Across All Roles (Bypass Protection) ──
console.log('\n── Section 11: Contact Redaction Across All Roles (Bypass Protection) ──');

const securityTestRide = new RideRequest({
  passenger: passengerId,
  serviceType: SERVICE_TYPES.PARCEL,
  pickup: { address: 'H-Block, Sector 63, Noida' },
  destination: { address: 'Cyber City, Gurugram' },
  vehicleCategory: VEHICLE_CATEGORIES.BIKE,
  status: RIDE_STATUS.MATCHING,
  parcelDetails: {
    parcelCategory: PARCEL_CATEGORIES.ELECTRONICS,
    packageSize: PACKAGE_SIZES.MEDIUM,
    weightKg: 2.5,
    sender: { name: 'Sensitive Sender', phone: '9876543210' },
    receiver: { name: 'Sensitive Receiver', phone: '9123456789' },
  },
});

// 11.1 Unauthenticated viewer (user = null or undefined)
const unauthView1 = securityTestRide.toSafeObject({ user: null });
assert(unauthView1.parcelDetails.sender.phone === null, 'Unauthenticated viewer (null) receives phone: null');
assert(unauthView1.parcelDetails.receiver.phone === null, 'Unauthenticated viewer (null) receives phone: null');

const unauthView2 = securityTestRide.toSafeObject({});
assert(unauthView2.parcelDetails.sender.phone === null, 'Unauthenticated viewer (empty options) receives phone: null');

// 11.2 Other passenger (not the owner)
const otherPassengerId = '507f1f77bcf86cd799439044';
const otherPassengerView = securityTestRide.toSafeObject({
  user: { _id: otherPassengerId, role: 'passenger' },
});
assert(otherPassengerView.parcelDetails.sender.phone === null, 'Other passenger cannot view sender phone');
assert(otherPassengerView.parcelDetails.receiver.phone === null, 'Other passenger cannot view receiver phone');

// 11.3 Driver with spoofed role but unassigned ID
const unassignedDriverView = securityTestRide.toSafeObject({
  user: { _id: driverId2, role: 'driver' },
});
assert(unassignedDriverView.parcelDetails.sender.phone === null, 'Unassigned driver cannot view sender phone');
assert(unassignedDriverView.parcelDetails.receiver.phone === null, 'Unassigned driver cannot view receiver phone');

// 11.4 After assignment, driverId1 is accepted
securityTestRide.status = RIDE_STATUS.ACCEPTED;
securityTestRide.matchedDriver = driverId1;

const assignedDriverSecView = securityTestRide.toSafeObject({
  user: { _id: driverId1, role: 'driver' },
});
assert(assignedDriverSecView.parcelDetails.sender.phone === '9876543210', 'Assigned driver sees full sender phone');
assert(assignedDriverSecView.parcelDetails.receiver.phone === '9123456789', 'Assigned driver sees full receiver phone');

// 11.5 Competitor / other driver after assignment still blocked
const competitorDriverView = securityTestRide.toSafeObject({
  user: { _id: driverId2, role: 'driver' },
});
assert(competitorDriverView.parcelDetails.sender.phone === null, 'Competitor driver blocked from sender phone even after ride is accepted');
assert(competitorDriverView.parcelDetails.receiver.phone === null, 'Competitor driver blocked from receiver phone even after ride is accepted');

// 11.6 Admin viewer can view
const adminId = '507f1f77bcf86cd799439055';
const adminView = securityTestRide.toSafeObject({
  user: { _id: adminId, role: 'admin' },
});
assert(adminView.parcelDetails.sender.phone === '9876543210', 'Admin viewer can view sender phone for auditing');

// ── Section 12: Deterministic Calculation Parity Check ──
console.log('\n── Section 12: Deterministic Calculation Parity Check ──');

const testDistances = [3, 8.5, 14, 25, 48];
const testCategories = [
  VEHICLE_CATEGORIES.BIKE,
  VEHICLE_CATEGORIES.AUTO,
  VEHICLE_CATEGORIES.CAB,
  VEHICLE_CATEGORIES.E_RICKSHAW,
  VEHICLE_CATEGORIES.MINI_TRUCK,
];

let allParityMatched = true;
for (const cat of testCategories) {
  const cfg = FARE_CONFIG[cat];
  for (const d of testDistances) {
    const rawFormulaFare = Math.round(
      Math.max(
        cfg.minimumFare,
        cfg.baseFare + Math.max(0, d - cfg.baseDistanceKm) * cfg.perKmRate,
      )
    );
    const serviceFare = calculateFareForCategory(cat, d).estimatedFare;
    if (rawFormulaFare !== serviceFare) {
      allParityMatched = false;
      console.error(`Mismatch for ${cat} at ${d}km: formula=${rawFormulaFare}, service=${serviceFare}`);
    }
  }
}
assert(
  allParityMatched === true,
  'Deterministic fare formula matches calculateFareForCategory 100% across all categories and distances'
);

// ── Section 13: Frontend vs Backend Static Parity Scan ──
console.log('\n── Section 13: Frontend vs Backend Static Parity Scan ──');

const vehicleSelectorPath = path.resolve(__dirname, '../../client/src/components/booking/VehicleSelectorStep.jsx');
const vehicleSelectorContent = fs.readFileSync(vehicleSelectorPath, 'utf8');

assert(vehicleSelectorContent.includes("₹12/km"), 'Frontend VehicleSelectorStep specifies Bike rate ₹12/km');
assert(vehicleSelectorContent.includes("₹18/km"), 'Frontend VehicleSelectorStep specifies Auto rate ₹18/km');
assert(vehicleSelectorContent.includes("₹25/km"), 'Frontend VehicleSelectorStep specifies Cab rate ₹25/km');
assert(vehicleSelectorContent.includes("₹5/km"), 'Frontend VehicleSelectorStep specifies E-Rickshaw rate ₹5/km');
assert(vehicleSelectorContent.includes("₹35/km"), 'Frontend VehicleSelectorStep specifies Mini Truck rate ₹35/km');
assert(vehicleSelectorContent.includes("50"), 'Frontend VehicleSelectorStep contains 50 km parcel limit rule');

const homePagePath = path.resolve(__dirname, '../../client/src/pages/HomePage.jsx');
const homePageContent = fs.readFileSync(homePagePath, 'utf8');
assert(homePageContent.includes("₹12/km"), 'Frontend HomePage displays Bike ₹12/km');
assert(homePageContent.includes("₹18/km"), 'Frontend HomePage displays Auto ₹18/km');
assert(homePageContent.includes("₹25/km"), 'Frontend HomePage displays Car ₹25/km');
assert(homePageContent.includes("₹5/km"), 'Frontend HomePage displays E-Rickshaw ₹5/km');

console.log('\n================================================================');
console.log(`SUMMARY: ${passedTests}/${totalTests} tests passed (${failedTests} failed)`);
console.log('================================================================\n');

if (failedTests > 0) {
  console.error('FAILURES:', failures);
  process.exit(1);
} else {
  console.log('✅ ALL PHASE 1 REQUIREMENTS VERIFIED SUCCESSFULLY.');
  process.exit(0);
}

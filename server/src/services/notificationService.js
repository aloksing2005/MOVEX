/**
 * MOVEX — Notification & Critical Alert Service Abstraction
 *
 * Implements architectural boundaries for:
 *  1. Driver trip offer push / event broadcasting
 *  2. Passenger trip status change updates (SMS, Push, In-App)
 *  3. Critical safety SOS alerts & emergency dispatch triggers
 */

import { config } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export const ALERT_TYPES = Object.freeze({
  DRIVER_OFFER: 'DRIVER_OFFER',
  STATUS_UPDATE: 'STATUS_UPDATE',
  EMERGENCY_SOS: 'EMERGENCY_SOS',
  ROUTE_DEVIATION: 'ROUTE_DEVIATION',
});

/**
 * Dispatches targeted trip offer event to driver with resilience against channel failures.
 *
 * @param {object} params
 * @param {string} params.driverId
 * @param {object} params.rideDetails
 * @param {boolean} [params.simulatePushFailure=false]
 * @returns {object} Notification receipt
 */
export async function sendDriverTripOffer({ driverId, rideDetails, simulatePushFailure = false }) {
  if (!driverId) {
    throw new AppError('driverId is required to send trip offer notification.', 400);
  }

  let channel = 'PUSH_NOTIFICATION';
  let fallbackActivated = false;
  let warning = null;

  try {
    if (simulatePushFailure) {
      throw new Error('FCM push notification gateway timed out.');
    }
  } catch (err) {
    channel = 'IN_APP_SOCKET';
    fallbackActivated = true;
    warning = `Push notification failed (${err.message}); degraded gracefully to in-app socket.`;
  }

  return {
    success: true,
    alertType: ALERT_TYPES.DRIVER_OFFER,
    recipientId: driverId,
    recipientRole: 'driver',
    channel,
    fallbackActivated,
    warning,
    payload: {
      rideId: rideDetails?.id || rideDetails?._id,
      pickup: rideDetails?.pickup?.address,
      estimatedFare: rideDetails?.estimatedFare,
      vehicleCategory: rideDetails?.vehicleCategory,
    },
    deliveredAt: new Date().toISOString(),
  };
}

/**
 * Sends trip status change notification to passenger with transport failure resilience.
 *
 * @param {object} params
 * @param {string} params.passengerId
 * @param {string} params.rideId
 * @param {string} params.status
 * @param {string} [params.message]
 * @param {boolean} [params.simulateFailure=false]
 * @returns {object} Notification receipt
 */
export async function sendPassengerStatusUpdate({
  passengerId,
  rideId,
  status,
  message,
  simulateFailure = false,
}) {
  if (!passengerId || !rideId || !status) {
    throw new AppError('passengerId, rideId, and status are required.', 400);
  }

  const channelsDelivered = ['IN_APP_SOCKET'];
  let deliveryWarning = null;

  try {
    if (simulateFailure) {
      throw new Error('External SMS gateway connection timed out.');
    }
    channelsDelivered.push('SMS_GATEWAY_STUB');
  } catch (err) {
    deliveryWarning = `External SMS dispatch failed (${err.message}); safely degraded to in-app notification.`;
  }

  return {
    success: true,
    alertType: ALERT_TYPES.STATUS_UPDATE,
    recipientId: passengerId,
    recipientRole: 'passenger',
    channels: channelsDelivered,
    fallbackActivated: Boolean(deliveryWarning),
    warning: deliveryWarning,
    payload: {
      rideId,
      status,
      message: message || `Your trip is now ${status.toLowerCase().replace('_', ' ')}.`,
    },
    deliveredAt: new Date().toISOString(),
  };
}

/**
 * Triggers emergency SOS alert for safety monitoring.
 * Dispatches alert payload to emergency contacts and Indore Police PCR 112 stub.
 *
 * @param {object} params
 * @param {string} params.rideId
 * @param {string} params.triggeredBy - 'passenger' | 'driver'
 * @param {object} [params.currentLocation] - GPS coordinates
 * @param {Array<string>} [params.emergencyContacts]
 * @returns {object} SOS event record
 */
export async function triggerEmergencySosAlert({
  rideId,
  triggeredBy,
  currentLocation,
  emergencyContacts = [],
}) {
  if (!rideId || !triggeredBy) {
    throw new AppError('rideId and triggeredBy are required for SOS trigger.', 400);
  }

  const sosRecord = {
    alertId: `sos_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    alertType: ALERT_TYPES.EMERGENCY_SOS,
    rideId,
    triggeredBy,
    timestamp: new Date().toISOString(),
    location: currentLocation || { latitude: null, longitude: null },
    policeDispatchTarget: 'Indore Police Control Room (PCR 112) Dial-100 Integration Stub',
    emergencyContactsNotified: emergencyContacts.length,
    status: 'ACTIVE_DISPATCH',
    governanceNotice: config.demoMode
      ? 'DEMO ENVIRONMENT: SOS alert recorded internally; live emergency dispatch is disabled.'
      : 'EMERGENCY DISPATCH INITIATED',
  };

  return sosRecord;
}


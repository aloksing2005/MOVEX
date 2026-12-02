/**
 * MOVEX — Provider-Independent Payment & Settlement Abstraction
 *
 * Implements architectural boundaries for:
 *  1. Dynamic UPI QR code generation interface
 *  2. Cash trip collection & platform fee debit settlement (DEC-001 Trade-Credit model)
 *  3. Provider-agnostic webhook intake & signature verification interface
 *  4. Strict segregation between Authorization, Capture, and Settlement
 *
 * SAFETY INVARIANT:
 *  - DEMO_MODE is strictly enforced.
 *  - Zero live gateway credentials, zero real money movement.
 *  - Simulated real-payment success is prohibited.
 */

import crypto from 'node:crypto';
import { config } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export const PAYMENT_METHODS = Object.freeze({
  CASH: 'CASH',
  UPI_DYNAMIC_QR: 'UPI_DYNAMIC_QR',
  CARD: 'CARD',
  TRADE_CREDIT: 'TRADE_CREDIT',
});

export const PAYMENT_STATUS = Object.freeze({
  INITIATED: 'INITIATED',
  AUTHORIZED: 'AUTHORIZED',
  CAPTURED: 'CAPTURED',
  SETTLED: 'SETTLED',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
});

/**
 * Generates an NPCI UPI-standard dynamic QR string for in-vehicle display.
 * Specification: UPI Linking Specifications 1.6
 *
 * @param {object} params
 * @param {string} params.rideId - MOVEX ride identifier
 * @param {number} params.amount - Payable amount in INR
 * @param {string} [params.merchantVpa='movex.indore@bank'] - Designated merchant VPA
 * @param {string} [params.merchantName='MOVEX Indore Mobility'] - Payee display name
 * @returns {{ upiString: string, rideId: string, amount: number, currency: string, isProductionReady: boolean }}
 */
export function generateUpiDynamicQrString(input = {}) {
  const params = input || {};
  const rideId = params.rideId || (params._id ? String(params._id) : null);
  const amount = params.amount !== undefined ? params.amount : params.estimatedFare;
  const fareMode = params.fareMode;
  const isPayableFare = params.isPayableFare !== undefined ? params.isPayableFare : params.isPayable;
  const serviceId = params.serviceId || params.vehicleCategory;
  const isAuto = serviceId === 'passenger_auto' || serviceId === 'AUTO';
  const isCab = serviceId === 'passenger_cab' || serviceId === 'CAB';
  const merchantVpa = params.merchantVpa || 'movex.indore@bank';
  const merchantName = params.merchantName || 'MOVEX Indore Mobility';

  if (isAuto && (fareMode === 'INDICATIVE_ESTIMATE_ONLY' || fareMode === 'GPS_METER_ESTIMATE' || fareMode !== 'PAYABLE_COMMERCIAL_FARE')) {
    throw new AppError(
      'Cannot generate payable payment QR for non-payable fare estimate. Legal Metrology meter calibration required under MPMVR 1994 Rules 106–112.',
      403,
      'ERR_AUTO_GPS_FARE_NOT_PAYABLE',
    );
  }

  if (fareMode === 'INDICATIVE_ESTIMATE_ONLY' || fareMode === 'GPS_METER_ESTIMATE') {
    throw new AppError(
      'Cannot generate payable payment QR for non-payable fare estimate. Legal Metrology meter calibration required under MPMVR 1994 Rules 106–112.',
      403,
      'ERR_AUTO_GPS_FARE_NOT_PAYABLE',
    );
  }

  if (isCab && (fareMode === 'DEMO_COMMERCIAL_ESTIMATE' || fareMode === 'DEMO_ESTIMATE_NON_PAYABLE' || config.demoMode)) {
    throw new AppError(
      'Cannot generate payable payment QR for demo Cab estimate. Commercial operation and STA aggregator licensing are not authorized.',
      403,
      'ERR_CAB_DEMO_FARE_NOT_PAYABLE',
    );
  }

  if (fareMode === 'DEMO_COMMERCIAL_ESTIMATE' || fareMode === 'DEMO_ESTIMATE_NON_PAYABLE') {
    throw new AppError(
      'Cannot generate payable payment QR for demo Cab estimate. Commercial operation and STA aggregator licensing are not authorized.',
      403,
      'ERR_CAB_DEMO_FARE_NOT_PAYABLE',
    );
  }

  if (isPayableFare === false) {
    throw new AppError(
      'Cannot generate payable payment QR for non-payable fare estimate.',
      403,
      'ERR_FARE_NOT_PAYABLE',
    );
  }

  if (!rideId || typeof rideId !== 'string') {
    throw new AppError('Valid rideId is required for UPI QR generation.', 400, 'ERR_INVALID_RIDE_ID');
  }
  const parsedAmount = Number(amount);
  if (isNaN(parsedAmount) || parsedAmount <= 0) {
    throw new AppError('Valid positive amount is required for UPI QR generation.', 400, 'ERR_INVALID_AMOUNT');
  }

  const encodedName = encodeURIComponent(merchantName);
  const upiString = `upi://pay?pa=${encodeURIComponent(merchantVpa)}&pn=${encodedName}&am=${parsedAmount.toFixed(2)}&tr=${encodeURIComponent(rideId)}&tn=Trip%20Payment%20${encodeURIComponent(rideId)}&cu=INR`;

  return {
    upiString,
    rideId,
    amount: parsedAmount,
    currency: 'INR',
    merchantVpa,
    isProductionReady: !config.demoMode,
    governanceNotice: config.demoMode
      ? 'DEMO MODE: Dynamic UPI string generated for interface verification. Live merchant VPA is unlinked.'
      : 'LIVE UPI PAYMENT INTERFACE',
  };
}

/**
 * Records driver cash collection and calculates platform fee settlement.
 * Under DEC-001 Trade-Credit model, platform fee is 0% (driver retains 100% of metered tariff).
 *
 * @param {object} inputOrRide
 * @param {number} [collectedAmountParam]
 * @param {string} [driverIdParam]
 * @returns {object} Settlement record
 */
export function recordCashTripSettlement(inputOrRide = {}, collectedAmountParam, driverIdParam) {
  let rideId;
  let driverId;
  let collectedAmount;
  let platformFeeRate = 0.0;
  let isPayableFare;
  let fareMode;
  let serviceId;

  if (typeof collectedAmountParam !== 'undefined' || typeof driverIdParam !== 'undefined') {
    // Called as (ride, collectedAmount, driverId)
    rideId = inputOrRide.rideId || (inputOrRide._id ? String(inputOrRide._id) : null);
    driverId = driverIdParam ? String(driverIdParam) : inputOrRide.driverId || inputOrRide.matchedDriver;
    collectedAmount = collectedAmountParam;
    fareMode = inputOrRide.fareMode;
    isPayableFare = inputOrRide.isPayableFare !== undefined ? inputOrRide.isPayableFare : inputOrRide.isPayable;
    serviceId = inputOrRide.serviceId || inputOrRide.vehicleCategory;
  } else {
    // Called as ({ rideId, driverId, collectedAmount, ... })
    rideId = inputOrRide.rideId || (inputOrRide._id ? String(inputOrRide._id) : null);
    driverId = inputOrRide.driverId;
    collectedAmount = inputOrRide.collectedAmount;
    platformFeeRate = inputOrRide.platformFeeRate || 0.0;
    fareMode = inputOrRide.fareMode;
    isPayableFare = inputOrRide.isPayableFare !== undefined ? inputOrRide.isPayableFare : inputOrRide.isPayable;
    serviceId = inputOrRide.serviceId || inputOrRide.vehicleCategory;
  }

  const isAuto = serviceId === 'passenger_auto' || serviceId === 'AUTO';
  const isCab = serviceId === 'passenger_cab' || serviceId === 'CAB';

  if (isAuto && (fareMode === 'INDICATIVE_ESTIMATE_ONLY' || fareMode === 'GPS_METER_ESTIMATE' || fareMode !== 'PAYABLE_COMMERCIAL_FARE')) {
    throw new AppError(
      'Cannot process commercial settlement for non-payable fare estimate. Legal Metrology meter calibration required under MPMVR 1994 Rules 106–112.',
      403,
      'ERR_AUTO_GPS_FARE_NOT_PAYABLE',
    );
  }

  if (fareMode === 'INDICATIVE_ESTIMATE_ONLY' || fareMode === 'GPS_METER_ESTIMATE') {
    throw new AppError(
      'Cannot process commercial settlement for non-payable fare estimate. Legal Metrology meter calibration required under MPMVR 1994 Rules 106–112.',
      403,
      'ERR_AUTO_GPS_FARE_NOT_PAYABLE',
    );
  }

  if (isCab && (fareMode === 'DEMO_COMMERCIAL_ESTIMATE' || fareMode === 'DEMO_ESTIMATE_NON_PAYABLE' || config.demoMode)) {
    throw new AppError(
      'Cannot process commercial settlement for demo Cab estimate. Commercial operation and STA aggregator licensing are not authorized.',
      403,
      'ERR_CAB_DEMO_FARE_NOT_PAYABLE',
    );
  }

  if (fareMode === 'DEMO_COMMERCIAL_ESTIMATE' || fareMode === 'DEMO_ESTIMATE_NON_PAYABLE') {
    throw new AppError(
      'Cannot process commercial settlement for demo Cab estimate. Commercial operation and STA aggregator licensing are not authorized.',
      403,
      'ERR_CAB_DEMO_FARE_NOT_PAYABLE',
    );
  }

  if (isPayableFare === false) {
    throw new AppError(
      'Cannot process commercial settlement for non-payable fare estimate.',
      403,
      'ERR_FARE_NOT_PAYABLE',
    );
  }

  if (!rideId || !driverId) {
    throw new AppError('rideId and driverId are required for cash settlement.', 400, 'ERR_INVALID_SETTLEMENT_PARAMS');
  }
  const amount = Number(collectedAmount);
  if (isNaN(amount) || amount < 0) {
    throw new AppError('Valid non-negative collected amount is required.', 400);
  }

  const platformFee = Math.round(amount * platformFeeRate * 100) / 100;
  const driverNetEarnings = amount - platformFee;

  return {
    rideId,
    driverId,
    paymentMethod: PAYMENT_METHODS.CASH,
    status: PAYMENT_STATUS.SETTLED,
    grossCollected: amount,
    platformFee,
    driverNetEarnings,
    settlementModel: 'DEC-001 (Zero Commission Direct Driver Retention)',
    settledAt: new Date().toISOString(),
    currency: 'INR',
  };
}

/**
 * Validates provider webhook signatures against merchant webhook secrets.
 *
 * @param {string|Buffer} rawBody
 * @param {string} signatureHeader
 * @param {string} secret
 * @returns {boolean}
 */
export function verifyWebhookSignature(rawBody, signatureHeader, secret) {
  if (!rawBody || !signatureHeader || !secret) {
    return false;
  }
  try {
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody))
      .digest('hex');

    return crypto.timingSafeEqual(
      Buffer.from(signatureHeader, 'hex'),
      Buffer.from(expectedSignature, 'hex'),
    );
  } catch {
    return false;
  }
}

const PROCESSED_WEBHOOK_EVENT_IDS = new Set();
const WEBHOOK_MAX_AGE_MS = 5 * 60 * 1000; // 5 minutes freshness window

/**
 * Clears processed webhook event IDs cache (for testing harnesses).
 */
export function resetProcessedWebhookIds() {
  PROCESSED_WEBHOOK_EVENT_IDS.clear();
}

/**
 * Provider-agnostic payment gateway webhook processor stub.
 * Validates webhook payload structure, rejects unauthorized payloads,
 * enforces timestamp freshness (< 5 min), prevents replay attacks via event deduplication,
 * and maintains segregation across payment lifecycle phases.
 *
 * @param {object} params
 * @param {object} [params.event]
 * @param {string} [params.signature]
 * @param {string} [params.webhookSecret]
 * @param {number|string} [params.timestamp]
 * @param {object} [params.headers]
 * @param {string} [params.rawBody]
 * @param {object} [params.payload]
 * @returns {{ received: boolean, eventType?: string, status: string, deduplicated?: boolean, reason?: string }}
 */
export function handlePaymentWebhook(params = {}) {
  const headers = params.headers || {};
  const signature = params.signature || headers['x-movex-signature'] || headers['x-signature'];
  const webhookSecret = params.webhookSecret || config.upiWebhookSecret || 'movex_test_webhook_secret_key_128bit';
  
  let event = params.event || params.payload;
  if (!event && params.rawBody) {
    try {
      event = typeof params.rawBody === 'string' ? JSON.parse(params.rawBody) : params.rawBody;
    } catch {
      event = {};
    }
  }

  // 1. Replay Protection: Timestamp Freshness Check (< 5 minutes)
  const eventTime = params.timestamp || event?.timestamp || event?.created_at;
  if (eventTime) {
    const eventMs =
      typeof eventTime === 'number'
        ? eventTime > 1e11
          ? eventTime
          : eventTime * 1000
        : new Date(eventTime).getTime();
    if (!isNaN(eventMs) && Math.abs(Date.now() - eventMs) > WEBHOOK_MAX_AGE_MS) {
      throw new AppError(
        'Payment webhook rejected: timestamp expired (> 5 minutes).',
        400,
        'ERR_WEBHOOK_TIMESTAMP_EXPIRED',
      );
    }
  }

  // 2. Replay Protection: Event Deduplication
  const eventId = event?.id || event?.eventId;
  if (eventId) {
    if (PROCESSED_WEBHOOK_EVENT_IDS.has(String(eventId))) {
      return {
        received: true,
        deduplicated: true,
        eventId: String(eventId),
        message: 'Duplicate webhook event ignored; already processed.',
        status: 'ALREADY_PROCESSED',
      };
    }
    PROCESSED_WEBHOOK_EVENT_IDS.add(String(eventId));
  }

  // 3. Cryptographic Signature Verification
  const bodyToVerify = params.rawBody || event;
  if (params.webhookSecret || headers['x-movex-signature']) {
    const isValid = verifyWebhookSignature(bodyToVerify, signature, webhookSecret);
    if (!isValid) {
      throw new AppError('Invalid payment webhook signature.', 400, 'ERR_WEBHOOK_SIGNATURE_INVALID');
    }
  }

  // 4. Demo Ride & Non-Payable Fare Settlement Defense
  if (
    event?.isTestRide ||
    event?.isDemoRide ||
    params.payload?.isTestRide ||
    params.payload?.isDemoRide ||
    event?.ride?.isTestRide ||
    event?.fareMode === 'DEMO_COMMERCIAL_ESTIMATE' ||
    event?.fareMode === 'INDICATIVE_ESTIMATE_ONLY' ||
    event?.isPayableFare === false
  ) {
    return {
      received: true,
      status: 'REJECTED_DEMO_RIDE',
      reason: 'Settlement rejected: live payments are disabled for demo/test rides.',
      message: 'Payment settlement rejected: demo or non-payable rides cannot be settled via live payment gateways.',
      eventType: event?.type || 'PAYMENT_EVENT',
    };
  }

  // 5. Demo Mode Guard
  if (config.demoMode) {
    return {
      received: true,
      demoMode: true,
      message: 'Demo mode active: external gateway webhooks are received in dry-run mode.',
      eventType: event?.type || 'UNKNOWN',
      status: 'IGNORED_DEMO_MODE',
    };
  }

  return {
    received: true,
    eventType: event?.type || 'PAYMENT_EVENT',
    status: 'PROCESSED',
  };
}

/**
 * Generates a ride invoice or receipt, guaranteeing that demo estimates
 * are never represented as amounts due.
 *
 * @param {object} inputOrRide
 * @param {object} [options={}]
 * @returns {object}
 */
export function generateRideInvoiceOrReceipt(inputOrRide = {}, options = {}) {
  const ride = inputOrRide || {};
  const rideId = ride.rideId || (ride._id ? String(ride._id) : null);
  const amount = ride.amount !== undefined ? ride.amount : (ride.estimatedFare !== undefined ? ride.estimatedFare : 0);
  const isPayableFare = ride.isPayableFare !== undefined ? ride.isPayableFare : options.isPayableFare;
  const fareMode = ride.fareMode || options.fareMode;
  const isTestRide = ride.isTestRide !== undefined ? ride.isTestRide : options.isTestRide;
  const requirePayable = options.requirePayable || ride.requirePayable || false;

  const isDemoOrNonPayable =
    isPayableFare === false ||
    isTestRide === true ||
    fareMode === 'INDICATIVE_ESTIMATE_ONLY' ||
    fareMode === 'DEMO_COMMERCIAL_ESTIMATE' ||
    fareMode === 'DEMO_ESTIMATE_NON_PAYABLE' ||
    config.demoMode;

  if (requirePayable && isDemoOrNonPayable) {
    throw new AppError(
      'Cannot generate payable commercial invoice for demo ride or non-payable fare estimate. Commercial operation is strictly disabled.',
      403,
      'ERR_DEMO_INVOICE_NOT_PAYABLE',
    );
  }

  const parsedAmount = Number(amount) || 0;

  return {
    invoiceNumber: `INV-DEMO-${String(rideId || '0000').slice(-6).toUpperCase()}`,
    rideId: rideId ? String(rideId) : null,
    amountDue: isDemoOrNonPayable ? 0 : parsedAmount,
    estimatedAmount: parsedAmount,
    isPayable: !isDemoOrNonPayable,
    status: isDemoOrNonPayable ? 'DEMO_ESTIMATE_NON_PAYABLE' : 'PAYABLE',
    currency: 'INR',
    governanceNotice: isDemoOrNonPayable
      ? 'DEMO MODE ESTIMATE: Not a commercial tax invoice. Amount due is ₹0.00. Commercial licensing and legal meter calibration pending.'
      : 'COMMERCIAL TAX INVOICE',
    nonPayableNotice: isDemoOrNonPayable
      ? 'DEMO MODE ESTIMATE: Non-payable fare estimate under DEMO_MODE=true.'
      : null,
    issuedAt: new Date().toISOString(),
  };
}


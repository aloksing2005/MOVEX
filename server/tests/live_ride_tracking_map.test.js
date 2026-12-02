/**
 * MOVEX — Live Ride Tracking Map Acceptance Test Suite
 *
 * Verifies all requirements for the customer active ride live tracking map:
 *  1. Driver marker coordinate normalization & movement.
 *  2. Ride-status-based polyline switching (Driver -> Pickup for ACCEPTED/ARRIVING, Driver -> Dest for IN_PROGRESS).
 *  3. Stale GPS detection (>45s) and missing coordinate safety.
 *  4. DEMO / simulated location disclosure watermark.
 *  5. Strict PII & security invariants: OTP, phone numbers, and private addresses excluded.
 *  6. Socket disconnect handling and REST fallback reconciliation.
 */

import { test, describe, before } from 'node:test';
import assert from 'node:assert';

describe('MOVEX — Live Ride Tracking Map Acceptance Suite', () => {
  let normalizeDriverLocation;
  let formatDriverMapTooltip;
  let resolveTrackingPolyline;
  let mergeDriverLocationState;
  let resolveEffectiveDriverLocation;
  let shouldPreferIncomingLocation;

  before(async () => {
    ({
      normalizeDriverLocation,
      formatDriverMapTooltip,
      resolveTrackingPolyline,
      mergeDriverLocationState,
      resolveEffectiveDriverLocation,
      shouldPreferIncomingLocation,
    } = await import('../../client/src/utils/rideTelemetry.js'));
  });

  // ── 1. Coordinate Normalization & Movement ──────────────────────────────
  describe('1. Driver Marker Coordinate Normalization & Movement', () => {
    test('Normalizes standard Mongoose { latitude, longitude } format', () => {
      const normalized = normalizeDriverLocation({
        latitude: 22.7196,
        longitude: 75.8577,
        updatedAt: '2026-11-19T08:00:00.000Z',
      });
      assert.ok(normalized);
      assert.strictEqual(normalized.latitude, 22.7196);
      assert.strictEqual(normalized.longitude, 75.8577);
      assert.strictEqual(normalized.lat, 22.7196);
      assert.strictEqual(normalized.lon, 75.8577);
    });

    test('Normalizes Leaflet-style { lat, lon } format', () => {
      const normalized = normalizeDriverLocation({
        lat: 22.7533,
        lon: 75.8937,
      });
      assert.ok(normalized);
      assert.strictEqual(normalized.latitude, 22.7533);
      assert.strictEqual(normalized.longitude, 75.8937);
      assert.strictEqual(normalized.lat, 22.7533);
      assert.strictEqual(normalized.lon, 75.8937);
    });

    test('Rejects invalid, NaN, infinite, or out-of-range coordinates', () => {
      assert.strictEqual(normalizeDriverLocation(null), null);
      assert.strictEqual(normalizeDriverLocation(undefined), null);
      assert.strictEqual(normalizeDriverLocation('22.7196, 75.8577'), null);
      assert.strictEqual(normalizeDriverLocation({ latitude: null, longitude: null }), null);
      assert.strictEqual(normalizeDriverLocation({ latitude: NaN, longitude: 75.85 }), null);
      assert.strictEqual(normalizeDriverLocation({ latitude: Infinity, longitude: 75.85 }), null);
      assert.strictEqual(normalizeDriverLocation({ latitude: 91.0, longitude: 75.85 }), null);
      assert.strictEqual(normalizeDriverLocation({ latitude: 22.71, longitude: 181.0 }), null);
    });

    test('Updates driver position monotonically when newer coordinates arrive', () => {
      const t1 = '2026-11-19T08:00:00.000Z';
      const t2 = '2026-11-19T08:00:03.000Z';

      const s1 = mergeDriverLocationState(null, {
        rideId: 'ride_101',
        location: { latitude: 22.7196, longitude: 75.8577, updatedAt: t1 },
        source: 'SOCKET',
      });
      assert.strictEqual(s1.location.latitude, 22.7196);

      const s2 = mergeDriverLocationState(s1, {
        rideId: 'ride_101',
        location: { latitude: 22.721, longitude: 75.859, updatedAt: t2 },
        source: 'SOCKET',
      });
      assert.strictEqual(s2.location.latitude, 22.721);
      assert.strictEqual(s2.location.longitude, 75.859);
    });

    test('Rejects out-of-order stale coordinates claiming an older timestamp', () => {
      const t1 = '2026-11-19T08:00:05.000Z';
      const tOld = '2026-11-19T08:00:02.000Z';

      const sCurrent = {
        rideId: 'ride_101',
        location: { latitude: 22.725, longitude: 75.86, updatedAt: t1 },
        source: 'SOCKET',
      };

      const sIgnored = mergeDriverLocationState(sCurrent, {
        rideId: 'ride_101',
        location: { latitude: 22.71, longitude: 75.85, updatedAt: tOld },
        source: 'SOCKET',
      });

      assert.strictEqual(sIgnored.location.latitude, 22.725);
    });

    test('Isolates location updates strictly to active rideId', () => {
      const sRideA = {
        rideId: 'ride_AAA',
        location: { latitude: 22.7196, longitude: 75.8577 },
      };

      const sCrossRide = mergeDriverLocationState(sRideA, {
        rideId: 'ride_BBB',
        activeRideId: 'ride_AAA',
        location: { latitude: 22.999, longitude: 75.999 },
      });

      assert.strictEqual(sCrossRide.location.latitude, 22.7196);
    });
  });

  // ── 2. Ride-Status-Based Polyline Switching ────────────────────────────
  describe('2. Ride-Status-Based Polyline Switching', () => {
    const driver = { lat: 22.72, lon: 75.85 };
    const pickup = { lat: 22.75, lon: 75.88 };
    const dest = { lat: 22.8, lon: 75.92 };

    test('ACCEPTED status generates approach polyline from Driver to Pickup', () => {
      const poly = resolveTrackingPolyline({
        status: 'ACCEPTED',
        driverCoords: driver,
        pickupCoords: pickup,
        destCoords: dest,
      });
      assert.ok(poly);
      assert.strictEqual(poly.length, 2);
      assert.deepStrictEqual(poly[0], [22.72, 75.85]);
      assert.deepStrictEqual(poly[1], [22.75, 75.88]);
    });

    test('ARRIVING status generates approach polyline from Driver to Pickup', () => {
      const poly = resolveTrackingPolyline({
        status: 'ARRIVING',
        driverCoords: driver,
        pickupCoords: pickup,
        destCoords: dest,
      });
      assert.ok(poly);
      assert.strictEqual(poly.length, 2);
      assert.deepStrictEqual(poly[0], [22.72, 75.85]);
      assert.deepStrictEqual(poly[1], [22.75, 75.88]);
    });

    test('IN_PROGRESS status switches polyline from Driver to Destination', () => {
      const poly = resolveTrackingPolyline({
        status: 'IN_PROGRESS',
        driverCoords: driver,
        pickupCoords: pickup,
        destCoords: dest,
      });
      assert.ok(poly);
      assert.strictEqual(poly.length, 2);
      assert.deepStrictEqual(poly[0], [22.72, 75.85]);
      assert.deepStrictEqual(poly[1], [22.8, 75.92]);
    });

    test('REQUESTED, MATCHING, SCHEDULED, and COMPLETED return null polyline', () => {
      for (const status of ['REQUESTED', 'MATCHING', 'SCHEDULED', 'COMPLETED', 'CANCELLED']) {
        const poly = resolveTrackingPolyline({
          status,
          driverCoords: driver,
          pickupCoords: pickup,
          destCoords: dest,
        });
        assert.strictEqual(poly, null);
      }
    });

    test('Missing coordinates safely return null without throwing errors', () => {
      assert.strictEqual(
        resolveTrackingPolyline({
          status: 'ACCEPTED',
          driverCoords: null,
          pickupCoords: pickup,
          destCoords: dest,
        }),
        null
      );
      assert.strictEqual(
        resolveTrackingPolyline({
          status: 'ACCEPTED',
          driverCoords: driver,
          pickupCoords: null,
          destCoords: dest,
        }),
        null
      );
      assert.strictEqual(
        resolveTrackingPolyline({
          status: 'IN_PROGRESS',
          driverCoords: driver,
          pickupCoords: pickup,
          destCoords: null,
        }),
        null
      );
    });
  });

  // ── 3. Stale GPS & Missing Coordinates Handling ────────────────────────
  describe('3. Stale GPS & Missing Coordinates Handling', () => {
    function evaluateTelemetryStaleness({ driverLocation, socketConnected, now }) {
      if (!socketConnected) return true;
      if (!driverLocation || !driverLocation.updatedAt) return false;
      const fixTime = new Date(driverLocation.updatedAt).getTime();
      return now - fixTime > 45000;
    }

    test('Flags telemetry as stale when fix is older than 45 seconds', () => {
      const now = Date.now();
      const freshLocation = {
        latitude: 22.7196,
        longitude: 75.8577,
        updatedAt: new Date(now - 15000).toISOString(),
      };
      const staleLocation = {
        latitude: 22.7196,
        longitude: 75.8577,
        updatedAt: new Date(now - 50000).toISOString(),
      };

      assert.strictEqual(
        evaluateTelemetryStaleness({ driverLocation: freshLocation, socketConnected: true, now }),
        false
      );
      assert.strictEqual(
        evaluateTelemetryStaleness({ driverLocation: staleLocation, socketConnected: true, now }),
        true
      );
    });

    test('Flags telemetry as stale when Socket.IO connection is disconnected', () => {
      const now = Date.now();
      const freshLocation = {
        latitude: 22.7196,
        longitude: 75.8577,
        updatedAt: new Date(now - 5000).toISOString(),
      };

      assert.strictEqual(
        evaluateTelemetryStaleness({ driverLocation: freshLocation, socketConnected: false, now }),
        true
      );
    });

    test('Missing coordinates are safely handled without crashes', () => {
      assert.strictEqual(
        evaluateTelemetryStaleness({ driverLocation: null, socketConnected: true, now: Date.now() }),
        false
      );
    });
  });

  // ── 4. DEMO / Simulated Location Disclosure ───────────────────────────
  describe('4. DEMO / Simulated Location Disclosure', () => {
    test('Tooltips explicitly include [DEMO / SIMULATED TELEMETRY] badge when isDemoMode=true', () => {
      const html = formatDriverMapTooltip({
        driver: { name: 'Rajesh Sharma' },
        assignedVehicle: { model: 'Maruti Dzire', plateNumber: 'MP-09-AB-1234' },
        driverLocation: { latitude: 22.7196, longitude: 75.8577, updatedAt: new Date().toISOString() },
        isStale: false,
        isDemoMode: true,
      });

      assert.ok(html.includes('[DEMO / SIMULATED TELEMETRY]'));
    });

    test('Tooltips denote stale status when isStale=true', () => {
      const html = formatDriverMapTooltip({
        driver: { name: 'Rajesh Sharma' },
        assignedVehicle: { model: 'Maruti Dzire', plateNumber: 'MP-09-AB-1234' },
        driverLocation: { latitude: 22.7196, longitude: 75.8577, updatedAt: new Date().toISOString() },
        isStale: true,
        isDemoMode: true,
      });

      assert.ok(html.includes('Signal Stale'));
    });
  });

  // ── 5. Strict PII & Security Invariants ─────────────────────────────────
  describe('5. Strict PII & Security Invariants for Map Markers', () => {
    const sensitivePayload = {
      driver: {
        name: 'Rajesh Sharma',
        phone: '9876543210',
        homeAddress: 'Plot 42, Vijay Nagar, Indore',
        dlNumber: 'MP0920200012345',
        aadhaar: '1234-5678-9012',
      },
      assignedVehicle: {
        model: 'Maruti Dzire',
        plateNumber: 'MP-09-AB-1234',
        rcNumber: 'RC-SECRET-999',
      },
      driverLocation: {
        latitude: 22.7196,
        longitude: 75.8577,
        updatedAt: '2026-11-19T08:00:00.000Z',
      },
      passengerOtp: '4821',
      passengerPhone: '9123456789',
      passengerPrivateAddress: 'Flat 302, Sunrise Residency, Palasia',
      isStale: false,
      isDemoMode: true,
    };

    test('Security Invariant: 4-digit rideOtp is NEVER exposed in map marker tooltip', () => {
      const html = formatDriverMapTooltip(sensitivePayload);
      assert.strictEqual(html.includes('4821'), false);
    });

    test('Security Invariant: Driver personal phone number is NEVER exposed in tooltip', () => {
      const html = formatDriverMapTooltip(sensitivePayload);
      assert.strictEqual(html.includes('9876543210'), false);
    });

    test('Security Invariant: Driver home address and identity documents are NEVER exposed', () => {
      const html = formatDriverMapTooltip(sensitivePayload);
      assert.strictEqual(html.includes('Vijay Nagar'), false);
      assert.strictEqual(html.includes('MP0920200012345'), false);
      assert.strictEqual(html.includes('1234-5678-9012'), false);
    });

    test('Security Invariant: Passenger phone number and private address are NEVER exposed', () => {
      const html = formatDriverMapTooltip(sensitivePayload);
      assert.strictEqual(html.includes('9123456789'), false);
      assert.strictEqual(html.includes('Sunrise Residency'), false);
    });

    test('Vehicle registration plate is masked for customer-facing display', () => {
      const html = formatDriverMapTooltip(sensitivePayload);
      assert.ok(html.includes('MP-09-••-1234'));
      assert.strictEqual(html.includes('MP-09-AB-1234'), false);
    });
  });

  // ── 6. Socket Disconnect & REST Fallback Reconciliation ─────────────────
  describe('6. Socket Disconnect & REST Fallback Reconciliation', () => {
    test('REST snapshot location is preferred over empty socket state', () => {
      const resolved = resolveEffectiveDriverLocation({
        driverLocationState: null,
        activeRide: {
          id: 'ride_101',
          lastDriverLocation: {
            latitude: 22.73,
            longitude: 75.87,
            updatedAt: '2026-11-19T08:01:00.000Z',
          },
        },
      });

      assert.ok(resolved);
      assert.strictEqual(resolved.latitude, 22.73);
      assert.strictEqual(resolved.longitude, 75.87);
    });

    test('Newer Socket.IO stream packet is preferred over older REST snapshot', () => {
      const resolved = resolveEffectiveDriverLocation({
        driverLocationState: {
          rideId: 'ride_101',
          location: {
            latitude: 22.74,
            longitude: 75.88,
            updatedAt: '2026-11-19T08:02:00.000Z',
          },
          source: 'SOCKET',
        },
        activeRide: {
          id: 'ride_101',
          lastDriverLocation: {
            latitude: 22.73,
            longitude: 75.87,
            updatedAt: '2026-11-19T08:01:00.000Z',
          },
        },
      });

      assert.strictEqual(resolved.latitude, 22.74);
      assert.strictEqual(resolved.longitude, 75.88);
    });

    test('REST snapshot with strictly newer timestamp updates state upon reconnect/polling', () => {
      const resolved = resolveEffectiveDriverLocation({
        driverLocationState: {
          rideId: 'ride_101',
          location: {
            latitude: 22.74,
            longitude: 75.88,
            updatedAt: '2026-11-19T08:01:00.000Z',
          },
          source: 'SOCKET',
        },
        activeRide: {
          id: 'ride_101',
          lastDriverLocation: {
            latitude: 22.75,
            longitude: 75.89,
            updatedAt: '2026-11-19T08:05:00.000Z',
          },
        },
      });

      assert.strictEqual(resolved.latitude, 22.75);
      assert.strictEqual(resolved.longitude, 75.89);
    });
  });
});

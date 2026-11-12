/**
 * MOVEX Phase 12.1 — Targeted PATCH-07 Telemetry & Socket Lifecycle Verification Suite
 *
 * Offline unit & EventEmitter mock-socket verification for:
 * 1. Socket connection external store (`createSocketConnectionStore`) across pre-booking,
 *    active-ride, disconnect/reconnect, resync, StrictMode double-subscribe, and
 *    non-destructive listener cleanup.
 * 2. Ride-ID-scoped driver GPS validation (`normalizeDriverLocation`), monotonic
 *    timestamp preference (`shouldPreferIncomingLocation`), delayed-response isolation
 *    (`mergeDriverLocationState`), and UI effective-location resolution
 *    (`resolveEffectiveDriverLocation`).
 */

import assert from 'node:assert';
import { EventEmitter } from 'node:events';
import {
  createSocketConnectionStore,
  parseLocationTimestamp,
  normalizeDriverLocation,
  shouldPreferIncomingLocation,
  mergeDriverLocationState,
  resolveEffectiveDriverLocation,
} from '../../client/src/utils/rideTelemetry.js';

let passed = 0;
let failed = 0;

function test(description, fn) {
  try {
    fn();
    console.log(`  ✅ [PASS] ${description}`);
    passed++;
  } catch (err) {
    console.error(`  ❌ [FAIL] ${description}`);
    console.error(`     Error: ${err.message}`);
    failed++;
  }
}

class MockSocket extends EventEmitter {
  constructor(initialConnected = false) {
    super();
    this.connected = initialConnected;
    this.disconnectCallCount = 0;
  }

  connect() {
    this.connected = true;
    this.emit('connect');
  }

  disconnect() {
    this.disconnectCallCount += 1;
    this.connected = false;
    this.emit('disconnect');
  }

  simulateServerDisconnect() {
    this.connected = false;
    this.emit('disconnect');
  }
}

console.log('================================================================');
console.log('MOVEX Phase 12.1 — Telemetry & Socket Lifecycle Verification');
console.log('================================================================\n');

// ── Section 1: Socket Connection Store Lifecycle ─────────────────
console.log('── Section 1: Socket Connection Store Lifecycle ──');

test('Reflects already-connected socket immediately upon mount subscribe', () => {
  const socket = new MockSocket(true);
  const store = createSocketConnectionStore(() => socket);
  let notifications = 0;

  const unsubscribe = store.subscribe(() => {
    notifications += 1;
  });

  assert.strictEqual(store.getSnapshot(), true);
  assert.strictEqual(notifications, 1);
  assert.strictEqual(socket.listenerCount('connect'), 1);
  assert.strictEqual(socket.listenerCount('disconnect'), 1);

  unsubscribe();
});

test('Synchronizes pre-booking connect event before any activeRide exists', () => {
  const socket = new MockSocket(false);
  const store = createSocketConnectionStore(() => socket);
  const snapshots = [];

  const unsubscribe = store.subscribe(() => {
    snapshots.push(store.getSnapshot());
  });

  assert.strictEqual(store.getSnapshot(), false);
  socket.connect();
  assert.strictEqual(store.getSnapshot(), true);
  assert.deepStrictEqual(snapshots, [true]);

  unsubscribe();
});

test('Tracks connect -> disconnect -> reconnect sequence faithfully', () => {
  const socket = new MockSocket(false);
  const store = createSocketConnectionStore(() => socket);
  const transitions = [];

  const unsubscribe = store.subscribe(() => {
    transitions.push(store.getSnapshot());
  });

  socket.connect();
  socket.simulateServerDisconnect();
  socket.connect();

  assert.deepStrictEqual(transitions, [true, false, true]);
  assert.strictEqual(store.getSnapshot(), true);

  unsubscribe();
});

test('Handles null initial socket followed by lazy initialization and resync()', () => {
  let socket = null;
  const store = createSocketConnectionStore(() => socket);
  let notifications = 0;

  const unsubscribe = store.subscribe(() => {
    notifications += 1;
  });

  assert.strictEqual(store.getSnapshot(), false);

  socket = new MockSocket(true);
  store.resync();

  assert.strictEqual(store.getSnapshot(), true);
  assert.strictEqual(notifications, 1);
  assert.strictEqual(socket.listenerCount('connect'), 1);

  socket.simulateServerDisconnect();
  assert.strictEqual(store.getSnapshot(), false);
  assert.strictEqual(notifications, 2);

  unsubscribe();
});

test('Switches tracked listeners cleanly when getSocket() returns a new socket instance', () => {
  let socket = new MockSocket(false);
  const store = createSocketConnectionStore(() => socket);
  const unsubscribe = store.subscribe(() => {});

  const oldSocket = socket;
  const newSocket = new MockSocket(true);
  socket = newSocket;
  store.resync();

  assert.strictEqual(oldSocket.listenerCount('connect'), 0);
  assert.strictEqual(oldSocket.listenerCount('disconnect'), 0);
  assert.strictEqual(newSocket.listenerCount('connect'), 1);
  assert.strictEqual(newSocket.listenerCount('disconnect'), 1);
  assert.strictEqual(store.getSnapshot(), true);

  unsubscribe();
});

test('React StrictMode double subscribe/cleanup avoids duplicate listeners and preserves shared socket', () => {
  const socket = new MockSocket(false);
  const externalConnect = () => {};
  socket.on('connect', externalConnect);

  const store = createSocketConnectionStore(() => socket);
  let changeEvents = 0;

  // Mount 1 -> Cleanup 1 -> Remount 2 (StrictMode pattern)
  const unsub1 = store.subscribe(() => {
    changeEvents += 1;
  });
  unsub1();

  assert.strictEqual(socket.disconnectCallCount, 0);
  assert.strictEqual(socket.listenerCount('connect'), 1); // only externalConnect remains

  const unsub2 = store.subscribe(() => {
    changeEvents += 1;
  });

  assert.strictEqual(socket.listenerCount('connect'), 2); // externalConnect + 1 store listener
  assert.strictEqual(socket.listenerCount('disconnect'), 1);

  socket.connect();
  assert.strictEqual(changeEvents, 1);
  assert.strictEqual(store.getSnapshot(), true);

  unsub2();
  assert.strictEqual(socket.disconnectCallCount, 0);
  assert.strictEqual(socket.listenerCount('connect'), 1); // externalConnect untouched
  assert.strictEqual(socket.listenerCount('disconnect'), 0);
});

// ── Section 2: GPS Coordinate Validation & Normalization ─────────
console.log('\n── Section 2: GPS Coordinate Validation & Normalization ──');

test('Rejects Mongoose default { latitude: null, longitude: null } and empty inputs', () => {
  assert.strictEqual(
    normalizeDriverLocation({ latitude: null, longitude: null, updatedAt: null }),
    null
  );
  assert.strictEqual(normalizeDriverLocation(null), null);
  assert.strictEqual(normalizeDriverLocation(undefined), null);
  assert.strictEqual(normalizeDriverLocation([]), null);
  assert.strictEqual(normalizeDriverLocation('28.61,77.20'), null);
});

test('Rejects string, NaN, Infinity, partial, and out-of-bounds coordinates', () => {
  assert.strictEqual(normalizeDriverLocation({ latitude: '28.61', longitude: '77.20' }), null);
  assert.strictEqual(normalizeDriverLocation({ latitude: 28.61, longitude: null }), null);
  assert.strictEqual(normalizeDriverLocation({ latitude: NaN, longitude: 77.2 }), null);
  assert.strictEqual(normalizeDriverLocation({ latitude: Infinity, longitude: 77.2 }), null);
  assert.strictEqual(normalizeDriverLocation({ latitude: 28.61, longitude: -Infinity }), null);
  assert.strictEqual(normalizeDriverLocation({ latitude: -90.0001, longitude: 0 }), null);
  assert.strictEqual(normalizeDriverLocation({ latitude: 90.0001, longitude: 0 }), null);
  assert.strictEqual(normalizeDriverLocation({ latitude: 0, longitude: -180.0001 }), null);
  assert.strictEqual(normalizeDriverLocation({ latitude: 0, longitude: 180.0001 }), null);
});

test('Accepts valid equator (0, 0) and exact geographic boundary coordinates', () => {
  assert.deepStrictEqual(normalizeDriverLocation({ latitude: 0, longitude: 0 }), {
    latitude: 0,
    longitude: 0,
  });
  assert.deepStrictEqual(normalizeDriverLocation({ latitude: -90, longitude: 180 }), {
    latitude: -90,
    longitude: 180,
  });
  assert.deepStrictEqual(
    normalizeDriverLocation({
      latitude: 90,
      longitude: -180,
      accuracy: 5,
      updatedAt: '2026-11-12T00:00:00.000Z',
    }),
    {
      latitude: 90,
      longitude: -180,
      accuracy: 5,
      updatedAt: '2026-11-12T00:00:00.000Z',
    }
  );
});

test('Parses ISO dates, Date instances, and epoch numbers while rejecting invalid timestamps', () => {
  const iso = '2026-11-12T05:30:00.000Z';
  const expected = Date.parse(iso);
  assert.strictEqual(parseLocationTimestamp(iso), expected);
  assert.strictEqual(parseLocationTimestamp(new Date(iso)), expected);
  assert.strictEqual(parseLocationTimestamp(expected), expected);
  assert.strictEqual(parseLocationTimestamp(null), null);
  assert.strictEqual(parseLocationTimestamp(''), null);
  assert.strictEqual(parseLocationTimestamp('not-a-timestamp'), null);
  assert.strictEqual(parseLocationTimestamp(true), null);
  assert.strictEqual(parseLocationTimestamp(NaN), null);
});

// ── Section 3: Cross-Booking Isolation & Monotonic Ordering ──────
console.log('\n── Section 3: Cross-Booking Isolation & Monotonic Ordering ──');

test('Isolates Ride 1 GPS from Ride 2 even when stale state was not cleared', () => {
  const staleRide1State = {
    rideId: 'ride-1',
    source: 'SOCKET',
    location: {
      latitude: 19.076,
      longitude: 72.8777,
      updatedAt: '2026-11-12T10:00:00.000Z',
    },
  };

  const ride2WithDefaultNullLocation = {
    id: 'ride-2',
    status: 'ACCEPTED',
    lastDriverLocation: { latitude: null, longitude: null, updatedAt: null },
  };

  // Critical Bug-2 regression test: Ride 1 coordinates must NOT appear on Ride 2
  const resolved = resolveEffectiveDriverLocation({
    driverLocationState: staleRide1State,
    activeRide: ride2WithDefaultNullLocation,
  });
  assert.strictEqual(resolved, null);
});

test('Uses Ride 2 snapshot even if Ride 1 stale state carries a newer timestamp', () => {
  const staleRide1State = {
    rideId: 'ride-1',
    source: 'SOCKET',
    location: {
      latitude: 19.076,
      longitude: 72.8777,
      updatedAt: '2026-11-12T12:00:00.000Z',
    },
  };

  const ride2WithOlderSnapshot = {
    id: 'ride-2',
    status: 'ARRIVING',
    lastDriverLocation: {
      latitude: 28.6139,
      longitude: 77.209,
      updatedAt: '2026-11-12T11:00:00.000Z',
    },
  };

  const resolved = resolveEffectiveDriverLocation({
    driverLocationState: staleRide1State,
    activeRide: ride2WithOlderSnapshot,
  });
  assert.strictEqual(resolved.latitude, 28.6139);
  assert.strictEqual(resolved.longitude, 77.209);
});

test('Rejects delayed Socket/REST updates for Ride 1 after switching to Ride 2', () => {
  let state = mergeDriverLocationState(null, {
    rideId: 'ride-1',
    location: {
      rideId: 'ride-1',
      latitude: 19.076,
      longitude: 72.8777,
      updatedAt: '2026-11-12T10:00:00.000Z',
    },
    activeRideId: 'ride-1',
    source: 'SOCKET',
  });
  assert.strictEqual(state.rideId, 'ride-1');

  // Switch activeRideId to ride-2, then a delayed async response from ride-1 arrives
  const afterDelayedRide1 = mergeDriverLocationState(state, {
    rideId: 'ride-1',
    location: {
      rideId: 'ride-1',
      latitude: 19.08,
      longitude: 72.88,
      updatedAt: '2026-11-12T10:01:00.000Z',
    },
    activeRideId: 'ride-2',
    source: 'REST',
  });
  assert.strictEqual(afterDelayedRide1, state);

  // Delayed REST response when user has reset form (activeRideId === null) clears to null
  const afterReset = mergeDriverLocationState(state, {
    rideId: 'ride-1',
    location: {
      latitude: 19.08,
      longitude: 72.88,
      updatedAt: '2026-11-12T10:01:00.000Z',
    },
    activeRideId: null,
    source: 'REST',
  });
  assert.strictEqual(afterReset, null);
});

test('Rejects payloads whose embedded location.rideId disagrees with target rideId', () => {
  const initial = mergeDriverLocationState(null, {
    rideId: 'ride-2',
    location: {
      rideId: 'ride-1',
      latitude: 19.076,
      longitude: 72.8777,
      updatedAt: '2026-11-12T10:00:00.000Z',
    },
    activeRideId: 'ride-2',
    source: 'SOCKET',
  });
  assert.strictEqual(initial, null);
});

test('Enforces monotonic timestamp ordering across same-ride Socket updates and REST polls', () => {
  // Initial socket packet at T=2000
  let state = mergeDriverLocationState(null, {
    rideId: 'ride-1',
    location: {
      rideId: 'ride-1',
      latitude: 12.97,
      longitude: 77.59,
      updatedAt: '2026-11-12T10:00:02.000Z',
    },
    activeRideId: 'ride-1',
    source: 'SOCKET',
  });

  // Older REST snapshot at T=1000 arrives late -> ignored
  state = mergeDriverLocationState(state, {
    rideId: 'ride-1',
    location: {
      latitude: 12.96,
      longitude: 77.58,
      updatedAt: '2026-11-12T10:00:01.000Z',
    },
    activeRideId: 'ride-1',
    source: 'REST',
  });
  assert.strictEqual(state.location.latitude, 12.97);
  assert.strictEqual(state.source, 'SOCKET');

  // Same-timestamp REST snapshot -> does NOT overwrite SOCKET source
  state = mergeDriverLocationState(state, {
    rideId: 'ride-1',
    location: {
      latitude: 12.97,
      longitude: 77.59,
      updatedAt: '2026-11-12T10:00:02.000Z',
    },
    activeRideId: 'ride-1',
    source: 'REST',
  });
  assert.strictEqual(state.source, 'SOCKET');

  // Out-of-order Socket packet at T=1500 -> ignored
  state = mergeDriverLocationState(state, {
    rideId: 'ride-1',
    location: {
      rideId: 'ride-1',
      latitude: 12.965,
      longitude: 77.585,
      updatedAt: '2026-11-12T10:00:01.500Z',
    },
    activeRideId: 'ride-1',
    source: 'SOCKET',
  });
  assert.strictEqual(state.location.latitude, 12.97);

  // Newer REST snapshot at T=5000 (e.g. missed socket frame) -> accepted
  state = mergeDriverLocationState(state, {
    rideId: 'ride-1',
    location: {
      latitude: 12.98,
      longitude: 77.6,
      updatedAt: '2026-11-12T10:00:05.000Z',
    },
    activeRideId: 'ride-1',
    source: 'REST',
  });
  assert.strictEqual(state.location.latitude, 12.98);
  assert.strictEqual(state.source, 'REST');

  // Newer Socket update at T=6000 -> accepted
  state = mergeDriverLocationState(state, {
    rideId: 'ride-1',
    location: {
      rideId: 'ride-1',
      latitude: 12.99,
      longitude: 77.61,
      updatedAt: '2026-11-12T10:00:06.000Z',
    },
    activeRideId: 'ride-1',
    source: 'SOCKET',
  });
  assert.strictEqual(state.location.latitude, 12.99);
  assert.strictEqual(state.source, 'SOCKET');
});

test('Prevents untimestamped data from overwriting timestamped coordinates', () => {
  const existing = {
    latitude: 12.97,
    longitude: 77.59,
    updatedAt: '2026-11-12T10:00:05.000Z',
  };
  const untimestamped = {
    latitude: 12.91,
    longitude: 77.51,
    updatedAt: null,
  };

  assert.strictEqual(shouldPreferIncomingLocation(existing, untimestamped, 'SOCKET', 'REST'), false);
  assert.strictEqual(
    shouldPreferIncomingLocation(existing, untimestamped, 'SOCKET', 'SOCKET'),
    false
  );
  assert.strictEqual(shouldPreferIncomingLocation(untimestamped, existing, 'REST', 'SOCKET'), true);

  const resolvedPreferSnapshot = resolveEffectiveDriverLocation({
    driverLocationState: {
      rideId: 'ride-1',
      source: 'REST',
      location: untimestamped,
    },
    activeRide: {
      id: 'ride-1',
      lastDriverLocation: existing,
    },
  });
  assert.strictEqual(resolvedPreferSnapshot.latitude, 12.97);
});

test('resolveEffectiveDriverLocation returns newer of stored state vs activeRide snapshot', () => {
  const older = { latitude: 12.95, longitude: 77.55, updatedAt: '2026-11-12T10:00:01.000Z' };
  const newer = { latitude: 12.99, longitude: 77.61, updatedAt: '2026-11-12T10:00:09.000Z' };

  const fromSnapshot = resolveEffectiveDriverLocation({
    driverLocationState: { rideId: 'ride-1', source: 'SOCKET', location: older },
    activeRide: { id: 'ride-1', lastDriverLocation: newer },
  });
  assert.strictEqual(fromSnapshot.latitude, 12.99);

  const fromStored = resolveEffectiveDriverLocation({
    driverLocationState: { rideId: 'ride-1', source: 'SOCKET', location: newer },
    activeRide: { id: 'ride-1', lastDriverLocation: older },
  });
  assert.strictEqual(fromStored.latitude, 12.99);
});

console.log('\n================================================================');
console.log(`Phase 12.1 Results: ${passed} PASSED, ${failed} FAILED (Total: ${passed + failed})`);
console.log('================================================================');

if (failed > 0) {
  process.exit(1);
}


import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { icons } from 'lucide-react';
import { NullEngine, Scene, MeshBuilder, StandardMaterial } from '@babylonjs/core';
import { ExteriorMeshPool } from '../src/babylon/ExteriorMeshPool';
import { reloadAfterRestore } from '../src/babylon/ContextLossRecovery';
import { fetchHistory } from '../src/services/haHistoryApi';
import { HAConnection, setActiveHAConnection, type HALike } from '../src/services/haWebSocket';
import { computeGraphGeometry } from '../src/utils/graphGeometry';
import { iconLoaders } from '../src/services/iconLoaders.generated';
import { loadLucideIcon } from '../src/services/lucideIcons';
import { indexByEntity, selectEntityStates } from '../src/utils/entityIndex';

test('entity index preserves shared targets and excludes unrelated HA states', () => {
  const a = { id: 'a', entity: 'sensor.temperature' }, b = { id: 'b', entity: 'sensor.temperature' };
  const other = { id: 'c', entity: 'sensor.power' };
  const index = indexByEntity([a, other, b, { id: 'unassigned', entity: '' }], e => e.entity);
  assert.deepEqual(index.get(a.entity), [a, b]);
  assert.deepEqual(index.get(other.entity), [other]);
  assert.equal(index.has(''), false);
  assert.equal(index.get('missing'), undefined);
  const rebuilt = indexByEntity([other], e => e.entity);
  assert.equal(rebuilt.has(a.entity), false, 'removed targets cannot survive an index rebuild');
});

const connection = (request: HALike['request']): HALike => ({ request, isConnected: true, callService: async () => {}, forceReconnect() {}, dispose() {} });

test('popup selection preserves full dependency states, refreshes initial states and isolates other sources', async () => {
  const { displayStateDependencies } = await import('../src/services/tvMedia');
  const display = { sources: [{ entityId: 'sensor.temperature' }, { entityId: 'sensor.power' }] } as import('../src/types').DisplayConfig;
  const ids = new Set(displayStateDependencies(display));
  const temperature = { entity_id: 'sensor.temperature', state: '21', attributes: { unit_of_measurement: '°C' } };
  const power = { entity_id: 'sensor.power', state: '42', attributes: { unit_of_measurement: 'W' } };
  const seed = { [temperature.entity_id]: temperature, 'sensor.indoor_humidity': power };
  const selected = selectEntityStates(seed, ids);
  assert.deepEqual(Object.keys(selected), ['sensor.temperature']);
  assert.equal(selected[temperature.entity_id], temperature, 'attributes and state identity are preserved');
  assert.equal(seed['sensor.indoor_humidity'], power, 'the full HA state cache is unchanged');
  const refreshed = selectEntityStates({ ...seed, [power.entity_id]: power }, ids);
  assert.equal(refreshed[power.entity_id], power, 'a dependency absent at opening can appear on reconnect');
  const nextPopup = selectEntityStates(seed, new Set(['sensor.indoor_humidity']));
  assert.deepEqual(Object.keys(nextPopup), ['sensor.indoor_humidity'], 'switching popups leaves no old dependencies');
  assert.deepEqual(selectEntityStates(seed, []), {});
});

test('concurrent identical histories share one request and preserve the cache TTL', async () => {
  let calls = 0, resolve!: (value: unknown) => void;
  const now = Date.now;
  let clock = now(); Date.now = () => clock;
  setActiveHAConnection(connection(async () => { calls++; return new Promise(r => { resolve = r; }); }));
  try {
    const first = fetchHistory('sensor.temperature', '24h');
    const second = fetchHistory('sensor.temperature', '24h');
    await Promise.resolve();
    assert.equal(calls, 1);
    resolve({ 'sensor.temperature': [{ s: '21.5', lu: 1000 }] });
    const [a, b] = await Promise.all([first, second]);
    assert.equal(a, b);
    assert.deepEqual(a, [{ state: '21.5', last_changed: new Date(1000000).toISOString() }]);
    clock += 59999;
    assert.equal(await fetchHistory('sensor.temperature', '24h'), a);
    assert.equal(calls, 1);
    clock++;
    const refreshed = fetchHistory('sensor.temperature', '24h');
    await Promise.resolve(); assert.equal(calls, 2);
    resolve({ 'sensor.temperature': [{ s: '22', lu: 1001 }] });
    assert.equal((await refreshed)[0].state, '22');
  } finally { Date.now = now; setActiveHAConnection(null); }
});

test('history failures can retry and connections, entities and periods stay isolated', async () => {
  let calls = 0;
  const old = connection(async message => {
    calls++; if (calls === 1) throw new Error('temporary failure');
    return { [(message.entity_ids as string[])[0]]: [{ s: 'old', lu: 1000 }] };
  });
  setActiveHAConnection(old);
  try {
    await assert.rejects(fetchHistory('sensor.a', '24h'), /temporary/);
    assert.equal((await fetchHistory('sensor.a', '24h'))[0].state, 'old');
    await Promise.all([fetchHistory('sensor.a', '1h'), fetchHistory('sensor.b', '24h')]);
    assert.equal(calls, 4);
    setActiveHAConnection(connection(async () => ({ 'sensor.a': [{ s: 'new', lu: 1002 }] })));
    assert.equal((await fetchHistory('sensor.a', '24h'))[0].state, 'new');
  } finally { setActiveHAConnection(null); }
});

test('graph geometry retains exact SVG coordinates, flat series and large histories', () => {
  const points = [{ state: '10', last_changed: '2026-01-01T00:00:00Z' }, { state: 'unavailable', last_changed: '2026-01-01T00:30:00Z' }, { state: '20', last_changed: '2026-01-01T01:00:00Z' }];
  assert.deepEqual(computeGraphGeometry(points), { count: 2, minVal: 10, maxVal: 20, polylinePoints: '40,100 300,20' });
  const flat = computeGraphGeometry([points[0], points[0]]);
  assert.equal(flat.polylinePoints, '40,100 40,100');
  const large = computeGraphGeometry(Array.from({ length: 200000 }, (_, i) => ({ state: String(i), last_changed: new Date(i * 1000).toISOString() })));
  assert.equal(large.count, 200000); assert.equal(large.polylinePoints.split(' ').length, 200000);
  assert.equal(large.maxVal, 199999);
});

test('all existing icon names survive and dynamically loaded icons produce the same SVG', async () => {
  assert.deepEqual(Object.keys(iconLoaders).sort(), Object.keys(icons).sort());
  for (const name of ['Thermometer', 'AlarmClock', 'Wifi', 'AArrowDown', 'CircleQuestionMark'] as const) {
    const first = loadLucideIcon(name);
    assert.equal(first, loadLucideIcon(name));
    const loaded = (await first)!;
    const props = { size: 32, color: '#38bdf8', strokeWidth: 2 };
    assert.equal(renderToStaticMarkup(createElement(loaded.default, props)), renderToStaticMarkup(createElement(icons[name], props)));
  }
  assert.equal(await loadLucideIcon('not-an-icon'), null);
  assert.equal(await loadLucideIcon('constructor'), null);
});

test('failed icon imports can retry without retaining a rejected promise', async () => {
  const original = iconLoaders.Accessibility;
  iconLoaders.Accessibility = () => Promise.reject(new Error('offline'));
  try { await assert.rejects(loadLucideIcon('Accessibility'), /offline/); }
  finally { iconLoaders.Accessibility = original; }
  assert.ok((await loadLucideIcon('Accessibility'))?.default);
});

test('exterior instances share geometry/material but keep independent transforms and disposal', () => {
  const engine = new NullEngine(), scene = new Scene(engine);
  try {
    const pool = new ExteriorMeshPool();
    const root = MeshBuilder.CreateBox('root', {}, scene);
    let builds = 0;
    const build = () => { builds++; return MeshBuilder.CreateSphere('tree', { diameter: 3, segments: 7 }, scene); };
    const source = pool.create('tree:green:3', 'tree', build);
    source.parent = root; source.material = new StandardMaterial('green', scene);
    source.position.set(2, 3, 4); source.scaling.set(1, 1.1, 1); source.rotation.y = .7;
    const instance = pool.create('tree:green:3', 'tree', build);
    assert.equal(builds, 1); assert.ok(instance.isAnInstance);
    assert.equal(instance.material, source.material);
    assert.deepEqual(instance.position.asArray(), [0, 0, 0]);
    assert.deepEqual(instance.scaling.asArray(), [1, 1, 1]);
    instance.parent = root; instance.position.x = 10;
    assert.equal(source.position.x, 2);
    assert.equal(instance.getTotalVertices(), source.getTotalVertices());
    pool.create('tree:red:3', 'tree-red', build);
    assert.equal(builds, 2);
    root.dispose(); assert.equal(instance.isDisposed(), true);
  } finally { scene.dispose(); engine.dispose(); }
});

test('a rejected token is not retried: HA bans the device after repeated failed logins', async () => {
  const { HAConnection } = await import('../src/services/haWebSocket');
  const sockets: FakeSocket[] = [];
  class FakeSocket {
    onopen: (() => void) | null = null; onmessage: ((ev: { data: string }) => void) | null = null;
    onerror: (() => void) | null = null; onclose: (() => void) | null = null;
    sent: string[] = [];
    constructor(public url: string) { sockets.push(this); }
    send(data: string) { this.sent.push(data); }
    close() { this.onclose?.(); }
    receive(msg: object) { this.onmessage?.({ data: JSON.stringify(msg) }); }
  }
  const originals = { WebSocket: globalThis.WebSocket, window: (globalThis as { window?: unknown }).window };
  Object.assign(globalThis, { WebSocket: FakeSocket, window: { location: { protocol: 'http:' } } });
  const statuses: string[] = [];
  const connection = new HAConnection({ url: '192.0.2.10', port: 8123, token: 'wrong' }, { onStatusChanged: s => statuses.push(s) } as never);
  try {
    connection.connect();
    sockets[0].receive({ type: 'auth_required' });
    sockets[0].receive({ type: 'auth_invalid' });
    sockets[0].close(); // HA closes the socket after rejecting the token
    connection.forceReconnect(); // returning to the foreground must not retry either
    await new Promise(resolve => setTimeout(resolve, 5300));
    assert.equal(sockets.length, 1, 'no further login attempt with the rejected token');
    assert.equal(statuses.at(-1), 'auth_error');
  } finally {
    connection.dispose();
    Object.assign(globalThis, originals);
  }
});


test('entity signals preserve batched dependencies and ignore unrelated updates', async () => {
  const { configuredEntityIds, entityStatesVersion, notifyEntityStates } = await import('../src/services/entityStateSignal');
  const ids = configuredEntityIds({ entityId: 'sensor.temperature', nested: [{ entityId: 'sensor.power' }], label: 'plain label' });
  assert.deepEqual(ids, ['sensor.power', 'sensor.temperature']);
  const before = entityStatesVersion(ids);
  notifyEntityStates('media_player.living_room_tv');
  await Promise.resolve();
  assert.equal(entityStatesVersion(ids), before);
  notifyEntityStates('sensor.temperature');
  notifyEntityStates('sensor.power');
  await Promise.resolve();
  const changed = entityStatesVersion(ids);
  assert.ok(changed > before);
  assert.equal(entityStatesVersion(['sensor.power']), changed);
  assert.equal(entityStatesVersion(['sensor.temperature']), changed);
  notifyEntityStates();
  await Promise.resolve();
  assert.ok(entityStatesVersion([]) > changed);
});


test('door pose timer waits for the earliest transition and stops after tilt', async () => {
  const { nextDoorPoseDelay, DOOR_TILT_AFTER_MS, doorPose } = await import('../src/services/doorState');
  const now = Date.parse('2026-01-01T12:00:00Z');
  const state = { state: 'on', attributes: {}, last_changed: new Date(now).toISOString() } as import('../src/types').HAState;
  const states = { 'sensor.temperature': state };
  const doors = [{ entityId: 'sensor.temperature' }];
  assert.equal(nextDoorPoseDelay(doors, states, now), DOOR_TILT_AFTER_MS + 1);
  assert.equal(nextDoorPoseDelay(doors, states, now + DOOR_TILT_AFTER_MS), 1);
  assert.equal(nextDoorPoseDelay(doors, states, now + DOOR_TILT_AFTER_MS + 1), null);
  assert.equal(doorPose(state, now + DOOR_TILT_AFTER_MS + 1), 'tilted');
  assert.equal(nextDoorPoseDelay([{ ...doors[0], door: { kind: 'entrance' } }], states, now), null);
  assert.equal(nextDoorPoseDelay(doors, { 'sensor.temperature': { ...state, state: 'off' } }, now), null);
});

/** Fake HA socket: records sent messages; `receive` delivers a server message. */
async function fakeHASockets() {
  const { HAConnection } = await import('../src/services/haWebSocket');
  const sockets: FakeHASocket[] = [];
  class FakeHASocket {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    readyState = 1;
    onopen: (() => void) | null = null; onmessage: ((ev: { data: string }) => void) | null = null;
    onerror: (() => void) | null = null; onclose: (() => void) | null = null;
    sent: Record<string, unknown>[] = [];
    constructor(public url: string) { sockets.push(this); }
    send(data: string) { this.sent.push(JSON.parse(data)); }
    close() { this.readyState = 3; this.onclose?.(); }
    receive(msg: object) { this.onmessage?.({ data: JSON.stringify(msg) }); }
    types() { return this.sent.map(m => m.type); }
  }
  const originals = { WebSocket: globalThis.WebSocket, window: (globalThis as { window?: unknown }).window };
  Object.assign(globalThis, { WebSocket: FakeHASocket, window: { location: { protocol: 'http:' } } });
  const login = (socket: FakeHASocket) => { socket.receive({ type: 'auth_required' }); socket.receive({ type: 'auth_ok' }); };
  return { HAConnection, sockets, login, restore: () => Object.assign(globalThis, originals) };
}
const testOptions = { url: '192.0.2.10', port: 8123, token: 'test-only' };

test('an open socket is not usable before auth_ok: requests are refused, subscriptions are sent once', async () => {
  const { HAConnection, sockets, restore } = await fakeHASockets();
  const connection = new HAConnection(testOptions, {});
  try {
    connection.connect();
    sockets[0].receive({ type: 'auth_required' });
    assert.equal(connection.isConnected, false, 'open but unauthenticated is not connected');
    await assert.rejects(connection.request({ type: 'get_config' }), /not open/);
    connection.subscribe({ type: 'render_template', template: 'x' }, () => {});
    assert.deepEqual(sockets[0].types(), ['auth'], 'nothing but the login goes out before auth_ok');
    sockets[0].receive({ type: 'auth_ok' });
    assert.equal(connection.isConnected, true);
    assert.equal(sockets[0].types().filter(t => t === 'render_template').length, 1, 'subscription sent exactly once');
  } finally { connection.dispose(); restore(); }
});

test('auth_invalid before our login is a protocol slip and does not stop reconnects', async () => {
  const { HAConnection, sockets, restore } = await fakeHASockets();
  const statuses: string[] = [];
  const connection = new HAConnection(testOptions, { onStatusChanged: s => statuses.push(s) });
  try {
    connection.connect();
    sockets[0].receive({ type: 'auth_invalid' });
    assert.ok(!statuses.includes('auth_error'));
    assert.equal(sockets[0].readyState, 3, 'the slipped socket is dropped');
    connection.forceReconnect();
    assert.equal(sockets.length, 2, 'the connection keeps trying');
  } finally { connection.dispose(); restore(); }
});

test('verify pings a healthy socket and reconnects only without pong', async () => {
  const { HAConnection, sockets, login, restore } = await fakeHASockets();
  const statuses: string[] = [];
  const connection = new HAConnection(testOptions, { onStatusChanged: s => statuses.push(s) });
  try {
    connection.connect(); login(sockets[0]);
    const before = statuses.length;
    connection.verify(40);
    const pings = sockets[0].sent.filter(m => m.type === 'ping');
    assert.equal(pings.length, 1, 'one ping');
    sockets[0].receive({ id: pings[0].id, type: 'pong' });
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.equal(sockets.length, 1, 'healthy socket is kept');
    assert.equal(statuses.length, before, 'no status flicker');
    connection.verify(40);
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.equal(sockets.length, 2, 'a silent socket is replaced');
    assert.equal(statuses.at(-1), 'connecting');
    connection.verify(40); // handshake in progress: left to the watchdog
    assert.equal(sockets.length, 2);
  } finally { connection.dispose(); restore(); }
});

test('state stream and state list are requested only by callers that use them', async () => {
  const { HAConnection, sockets, login, restore } = await fakeHASockets();
  const statusOnly = new HAConnection(testOptions, { onStatusChanged: () => {} });
  const full = new HAConnection(testOptions, { onStateChanged: () => {}, onInitialStates: () => {} });
  const optedOut = new HAConnection({ ...testOptions, receiveStates: false }, { onStateChanged: () => {}, onInitialStates: () => {} });
  try {
    statusOnly.connect(); login(sockets[0]);
    full.connect(); login(sockets[1]);
    optedOut.connect(); login(sockets[2]);
    assert.deepEqual(sockets[0].types(), ['auth']);
    assert.deepEqual(sockets[1].types(), ['auth', 'subscribe_events', 'get_states']);
    assert.deepEqual(sockets[2].types(), ['auth']);
  } finally { statusOnly.dispose(); full.dispose(); optedOut.dispose(); restore(); }
});

test('a reconnect neither rewrites the config nor skips the snapshot signal', async () => {
  const { readFileSync } = await import('node:fs');
  // Bundled into .qa/, so the source sits one level up as well.
  const source = readFileSync(new URL('../src/pages/Dashboard/Dashboard.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /updateConfig\(\s*\{\s*location\s*\}\s*\)/, 'HA coordinates must not publish a shared config revision');
  const initial = source.slice(source.indexOf('onInitialStates:'), source.indexOf('onInitialStates:') + 1500);
  assert.match(initial, /snapshotSignalRef\.current = true/, 'the state snapshot must broadcast to entity signal consumers');
  // A broadcast in the socket handler renders signal consumers with the old states
  // object; it has to wait for the commit that passes the new one.
  assert.doesNotMatch(initial.slice(0, initial.indexOf('refreshQuickStates')), /notifyEntityStates\(\)/, 'no broadcast before the snapshot render commits');
  assert.match(source, /useEffect\(\(\) => \{\s*if \(!snapshotSignalRef\.current\) return;\s*snapshotSignalRef\.current = false;\s*notifyEntityStates\(\);\s*\}\);/, 'post-commit broadcast effect');
});

test('a subscription Home Assistant refuses after a restart is sent again', async context => {
  context.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const globals = globalThis as Record<string, unknown>;
  const before = { WebSocket: globals.WebSocket, window: globals.window };
  const sent: Array<{ id: number; type: string }> = [];
  let socket: { onmessage(event: { data: string }): void };
  class FakeSocket {
    static OPEN = 1;
    readyState = 1;
    onmessage!: (event: { data: string }) => void;
    constructor() { socket = this as never; }
    send(text: string) { sent.push(JSON.parse(text)); }
    close() {}
  }
  globals.WebSocket = FakeSocket;
  globals.window = { location: { protocol: 'http:', href: 'http://localhost/' }, setTimeout, clearTimeout, setInterval, clearInterval };
  const answer = (message: object) => socket.onmessage({ data: JSON.stringify(message) });
  const subscriptions = () => sent.filter(message => message.type === 'calendar/event/subscribe');
  try {
    const connection = new HAConnection({ url: 'http://ha.example', port: 8123, token: 'qa', receiveStates: false }, {} as never);
    connection.connect();
    answer({ type: 'auth_required' }); answer({ type: 'auth_ok' });
    const events: unknown[] = [];
    const stop = connection.subscribe({ type: 'calendar/event/subscribe' }, event => events.push(event));
    assert.equal(subscriptions().length, 1);
    answer({ type: 'result', id: subscriptions()[0].id, success: false, error: { message: 'not loaded' } });
    context.mock.timers.tick(5000);
    assert.equal(subscriptions().length, 2);
    answer({ type: 'result', id: subscriptions()[1].id, success: false });
    context.mock.timers.tick(5000);
    assert.equal(subscriptions().length, 2, 'the pause grows');
    context.mock.timers.tick(5000);
    assert.equal(subscriptions().length, 3);
    answer({ type: 'result', id: subscriptions()[2].id, success: true });
    answer({ type: 'event', id: subscriptions()[2].id, event: { events: [] } });
    assert.deepEqual(events, [{ events: [] }]);
    stop();
    connection.dispose();
  } finally { Object.assign(globals, before); }
});

test('a restored graphics context reloads the board, but not the editor or while typing', () => {
  const element = (editable: boolean) => ({ matches: () => editable }) as unknown as Element;
  assert.equal(reloadAfterRestore('#/board', null), 'yes');
  assert.equal(reloadAfterRestore('#/', element(false)), 'yes');
  assert.equal(reloadAfterRestore('#/board', element(true)), 'wait');
  assert.equal(reloadAfterRestore('#/editor', null), 'no');
  assert.equal(reloadAfterRestore('#/onboarding', null), 'no');
});

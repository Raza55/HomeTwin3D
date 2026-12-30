import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { icons } from 'lucide-react';
import { NullEngine, Scene, MeshBuilder, StandardMaterial } from '@babylonjs/core';
import { ExteriorMeshPool } from '../src/babylon/ExteriorMeshPool';
import { installContextLossRecovery, reloadAfterRestore } from '../src/babylon/ContextLossRecovery';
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


test('a rejected login survives reloads, is tried again after an hour and never names the token', async context => {
  context.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-01-01T12:00:00Z') });
  const HOUR = 60 * 60_000, KEY = 'hometwin:rejectedLogin';
  const { forgetRejectedLogin } = await import('../src/services/haWebSocket');
  const { HAConnection, sockets, login, restore } = await fakeHASockets();
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); },
  } });
  const open: Array<{ dispose(): void }> = [];
  const load = (options = testOptions) => {
    const statuses: string[] = [], page = new HAConnection(options, { onStatusChanged: s => statuses.push(s) });
    open.push(page); page.connect();
    return { page, statuses };
  };
  const reject = (socket: (typeof sockets)[number]) => { socket.receive({ type: 'auth_required' }); socket.receive({ type: 'auth_invalid' }); socket.close(); };
  try {
    const first = load();
    reject(sockets[0]);
    assert.equal(first.statuses.at(-1), 'auth_error');
    first.page.dispose();
    const entry = values.get(KEY)!;
    assert.ok(!entry.includes(testOptions.token) && !entry.includes(testOptions.url), 'only a hash is kept');
    assert.ok(JSON.parse(entry).login.length <= 7);

    // Reloads, returning to the page and a network change send no further login.
    load().page.dispose();
    const board = load();
    board.page.forceReconnect(); board.page.verify();
    assert.equal(sockets.length, 1);
    assert.deepEqual(board.statuses, ['auth_error'], 'the page still says what is wrong');

    // A corrected token does not wait.
    load({ ...testOptions, token: 'another' }).page.dispose();
    assert.equal(sockets.length, 2);

    // The board tries again by itself; after a second rejection it waits twice as long.
    context.mock.timers.tick(HOUR - 1);
    assert.equal(sockets.length, 2);
    context.mock.timers.tick(1);
    assert.equal(sockets.length, 3);
    reject(sockets[2]);
    context.mock.timers.tick(HOUR);
    assert.equal(sockets.length, 3);
    context.mock.timers.tick(HOUR);
    assert.equal(sockets.length, 4);
    login(sockets[3]);
    assert.equal(board.statuses.at(-1), 'connected');
    assert.equal(values.has(KEY), false, 'a login that works clears the memory');
    board.page.dispose();

    // Saving the connection in the settings: the new connection tries at once.
    const again = load(); reject(sockets[4]); again.page.dispose();
    load().page.dispose();
    assert.equal(sockets.length, 5);
    forgetRejectedLogin();
    load().page.dispose();
    assert.equal(sockets.length, 6);

    // Two pages sending the same login at the same moment count as one rejection.
    forgetRejectedLogin();
    const pages = [load(), load()], count = sockets.length;
    reject(sockets[count - 2]); reject(sockets[count - 1]);
    pages[1].page.dispose();
    context.mock.timers.tick(HOUR);
    assert.equal(sockets.length, count + 1, 'the first pause stays one hour');
    pages[0].page.dispose();

    // An entry from the future (clock set back) or a broken one never blocks.
    values.set(KEY, JSON.stringify({ ...JSON.parse(entry), at: Date.now() + 5 * HOUR }));
    load().page.dispose();
    values.set(KEY, '{');
    load().page.dispose();
    assert.equal(sockets.length, count + 3);
  } finally {
    for (const page of open) page.dispose();
    restore();
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage); else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('the weather service only gets a position of about one kilometre', async () => {
  const { fetchWeather } = await import('../src/services/weatherApi');
  const originalFetch = globalThis.fetch, requests: URL[] = [];
  globalThis.fetch = async url => { requests.push(new URL(String(url))); return Response.json({ current: { weather_code: 0, cloud_cover: 0, rain: 0, snowfall: 0 } }); };
  try {
    await fetchWeather(1 / 8.1, -1 / 1.3);
    assert.deepEqual([requests[0].searchParams.get('latitude'), requests[0].searchParams.get('longitude')], ['0.12', '-0.77']);
    await fetchWeather(0.12, -0.77); // the exact position arriving later is the same place
    assert.equal(requests.length, 1);
    await fetchWeather(0.14, -0.77);
    assert.equal(requests.length, 2);
  } finally { globalThis.fetch = originalFetch; }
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
    // On a busy machine the timer is late and grants one more short wait.
    for (let i = 0; i < 40 && sockets.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 80));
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
    assert.deepEqual(sockets[1].types(), ['auth', 'subscribe_entities'], 'one subscription delivers list and changes');
    assert.deepEqual(sockets[2].types(), ['auth']);
  } finally { statusOnly.dispose(); full.dispose(); optedOut.dispose(); restore(); }
});

test('the compressed stream yields the same states as full events', async () => {
  const { HAConnection, sockets, login, restore } = await fakeHASockets();
  const lists: import('../src/types').HAState[][] = [];
  const changes: import('../src/types').HAState[] = [];
  const connection = new HAConnection(testOptions, { onInitialStates: list => lists.push(list), onStateChanged: (_id, state) => changes.push(state) });
  try {
    connection.connect(); login(sockets[0]);
    const id = sockets[0].sent.find(m => m.type === 'subscribe_entities')!.id;
    const push = (event: object) => sockets[0].receive({ id, type: 'event', event });
    sockets[0].receive({ id, type: 'result', success: true, result: null });
    push({ a: { 'sensor.power': { s: '40', a: { unit_of_measurement: 'W', old: 1 }, c: 'x', lc: 1000.5 }, 'sensor.temperature': { s: '21', a: {}, lc: 1000 } } });
    assert.equal(lists.length, 1);
    assert.deepEqual(lists[0][0], { entity_id: 'sensor.power', state: '40', attributes: { unit_of_measurement: 'W', old: 1 }, last_changed: '1970-01-01T00:16:40.500Z' });
    assert.equal(changes.length, 0, 'the list is not reported as changes');
    push({ c: { 'sensor.power': { '+': { s: '42', c: 'y', lc: 1010 } } } });
    assert.deepEqual(changes[0], { entity_id: 'sensor.power', state: '42', attributes: { unit_of_measurement: 'W', old: 1 }, last_changed: new Date(1010000).toISOString() });
    push({ c: { 'sensor.power': { '+': { a: { extra: true }, lu: 1020 }, '-': { a: ['old'] } } } });
    assert.deepEqual(changes[1], { entity_id: 'sensor.power', state: '42', attributes: { unit_of_measurement: 'W', extra: true }, last_changed: new Date(1010000).toISOString() }, 'an attribute update keeps last_changed');
    assert.notEqual(changes[1], changes[0], 'every change is a new object');
    assert.deepEqual(changes[0].attributes, { unit_of_measurement: 'W', old: 1 }, 'earlier objects stay as they were');
    push({ a: { 'light.second': { s: 'on', a: { brightness: 5 }, lc: 1030 } }, r: ['sensor.temperature'] });
    assert.deepEqual(changes.slice(2).map(s => [s.entity_id, s.state]), [['light.second', 'on'], ['sensor.temperature', 'unavailable']]);
    push({ c: { 'sensor.temperature': { '+': { s: '22' } } } });
    assert.equal(changes.length, 4, 'a change of an unknown entity is ignored');
    assert.equal(lists.length, 1);
    // A new socket starts over with a complete list.
    connection.forceReconnect(); login(sockets[1]);
    const next = sockets[1].sent.find(m => m.type === 'subscribe_entities')!.id;
    sockets[1].receive({ id: next, type: 'event', event: { a: { 'sensor.power': { s: '7', a: {}, lc: 2000 } } } });
    assert.deepEqual(lists[1].map(s => s.state), ['7']);
  } finally { connection.dispose(); restore(); }
});

test('a server without the compressed stream gets the full events and one list', async () => {
  const { HAConnection, sockets, login, restore } = await fakeHASockets();
  const lists: unknown[] = [], changes: string[] = [];
  const connection = new HAConnection(testOptions, { onInitialStates: list => lists.push(list), onStateChanged: (_id, state) => changes.push(state.state) });
  try {
    connection.connect(); login(sockets[0]);
    const id = sockets[0].sent.find(m => m.type === 'subscribe_entities')!.id;
    sockets[0].receive({ id, type: 'result', success: false, error: { code: 'unknown_command', message: 'Unknown command.' } });
    assert.deepEqual(sockets[0].types(), ['auth', 'subscribe_entities', 'subscribe_events', 'get_states']);
    const [, , events, states] = sockets[0].sent;
    sockets[0].receive({ id: states.id, type: 'result', success: true, result: [{ entity_id: 'sensor.power', state: '1', attributes: {} }] });
    sockets[0].receive({ id: events.id, type: 'event', event: { event_type: 'state_changed', data: { entity_id: 'sensor.power', new_state: { entity_id: 'sensor.power', state: '2', attributes: {} } } } });
    assert.equal(lists.length, 1);
    assert.deepEqual(changes, ['2']);
  } finally { connection.dispose(); restore(); }
});

test('any answer keeps the socket, and a busy page gets one more wait before a reconnect', async () => {
  const { HAConnection, sockets, login, restore } = await fakeHASockets();
  const connection = new HAConnection(testOptions, {});
  const now = performance.now;
  try {
    connection.connect(); login(sockets[0]);
    connection.verify(40);
    sockets[0].receive({ id: 999, type: 'result', success: true, result: null });
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.equal(sockets.length, 1, 'another message proves the connection, too');
    connection.verify(40);
    performance.now = () => now.call(performance) + 5000; // the timer seems to fire five seconds late
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.equal(sockets.length, 1, 'the messages of a blocked page are read first');
    sockets[0].receive({ id: 1000, type: 'pong' });
    performance.now = now;
    await new Promise(resolve => setTimeout(resolve, 2100));
    assert.equal(sockets.length, 1);
  } finally { performance.now = now; connection.dispose(); restore(); }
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

test('a lost graphics context never ends in an empty view without a word', context => {
  const globals = globalThis as Record<string, unknown>;
  const names = ['document', 'location', 'sessionStorage'];
  const originals = names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  context.mock.method(performance, 'now', () => Date.now());
  for (const method of ['warn', 'error'] as const) context.mock.method(console, method, () => {});
  let listeners: Array<{ type: string; run: () => void }> = [];
  const send = (type: string) => { for (const entry of [...listeners]) if (entry.type === type) entry.run(); };
  let reloads = 0, typing = false;
  const page = {
    hidden: false, activeElement: { matches: () => typing },
    addEventListener: (type: string, run: () => void) => { listeners.push({ type, run }); },
    removeEventListener: (type: string, run: () => void) => { listeners = listeners.filter(entry => entry.type !== type || entry.run !== run); },
  };
  const address = { hash: '#/', reload: () => { reloads++; } };
  const stubs: Record<string, unknown> = { document: page, location: address, sessionStorage: { getItem: () => null, setItem() {} } };
  for (const name of names) Object.defineProperty(globals, name, { configurable: true, writable: true, value: stubs[name] });
  const minutes = (count: number) => { for (let i = 0; i < count * 60; i++) context.mock.timers.tick(1000); };
  try {
    const engine = new NullEngine(), calls: string[] = [];
    const lose = () => engine.onContextLostObservable.notifyObservers(engine), restore = () => engine.onContextRestoredObservable.notifyObservers(engine);
    const dispose = installContextLossRecovery(engine, () => calls.push('restored'), () => calls.push('given up'));

    // The editor keeps its unsaved work, with or without a restore.
    address.hash = '#/editor';
    lose(); minutes(1);
    assert.deepEqual([reloads, ...calls], [0, 'given up'], 'an empty editor says so and leaves the reload to the user');
    calls.length = 0;
    restore(); minutes(1);
    assert.deepEqual([reloads, ...calls], [0, 'restored']);

    // The board waits for whoever is typing, whether the context is back or not.
    address.hash = '#/'; typing = true; calls.length = 0;
    lose(); minutes(5);
    assert.equal(reloads, 0);
    typing = false; context.mock.timers.tick(2000);
    assert.equal(reloads, 1);
    typing = true;
    lose(); minutes(29);
    assert.equal(reloads, 1);
    minutes(2);
    assert.equal(reloads, 2, 'a forgotten form does not keep the board empty for good');
    lose();
    for (let i = 0; i < 9; i++) { minutes(5); send('keydown'); }
    assert.equal(reloads, 2, 'someone who writes for longer keeps the text');
    // A form left open in the background: whoever comes back finds it, and has time to finish it.
    page.hidden = true; send('visibilitychange'); minutes(50);
    page.hidden = false; send('visibilitychange'); minutes(20);
    assert.equal(reloads, 2);
    minutes(11);
    assert.equal(reloads, 3);
    typing = false;
    assert.deepEqual(calls, []);

    // The fourth loss within ten minutes.
    minutes(11); reloads = 0;
    for (let i = 0; i < 3; i++) { lose(); context.mock.timers.tick(4000); minutes(1); }
    assert.equal(reloads, 3);
    lose(); context.mock.timers.tick(4000);
    assert.deepEqual([reloads, ...calls], [3, 'given up'], 'no reload right away, but the page is told');
    minutes(6);
    assert.deepEqual([reloads, ...calls], [3, 'given up']);
    minutes(1);
    assert.equal(reloads, 4, 'next attempt as soon as the oldest reload is ten minutes old');

    // A restore replaces the planned attempt; at the limit the incomplete board is announced as well.
    calls.length = 0;
    lose(); context.mock.timers.tick(4000);
    restore();
    assert.deepEqual(calls, ['given up', 'restored']);
    context.mock.timers.tick(200);
    assert.deepEqual([reloads, ...calls], [4, 'given up', 'restored', 'given up']);

    // A hidden page may get its context back when it is shown.
    minutes(11); reloads = 0; calls.length = 0;
    page.hidden = true;
    lose(); minutes(2);
    assert.equal(reloads, 0);
    const waiting = listeners.length;
    page.hidden = false; send('visibilitychange');
    context.mock.timers.tick(1000); restore();
    assert.equal(listeners.length, waiting - 1);
    context.mock.timers.tick(200);
    assert.equal(reloads, 1);

    lose(); dispose(); minutes(1);
    assert.equal(reloads, 1, 'nothing happens after the scene is gone');
    assert.equal(listeners.length, 0);
    engine.dispose();
  } finally {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globals[name];
    }
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// One bundle, so that the cache and the active connection are shared like in the app.
const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: ['haRegistry', 'matchingInventory', 'haWebSocket', 'energyFlow'].map(name => `export * from './src/services/${name}';`).join('\n'),
    resolveDir: fileURLToPath(new URL('..', import.meta.url)), loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'esm', write: false, define: { 'import.meta.env': '{}' },
});
const { registryList, invalidateRegistries, loadMatchingInventory, loadEnergyConsumers, setActiveHAConnection, HAConnection } =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`);

const LISTS = {
  'config/area_registry/list': [{ area_id: 'den', name: 'Den' }],
  'config/device_registry/list': [{ id: 'motor', area_id: 'den', name: 'Motor' }],
  'config/entity_registry/list': [{ entity_id: 'cover.a', device_id: 'motor' }, { entity_id: 'cover.b', area_id: 'den' }],
};
const covers = ['cover.a', 'cover.b'].map(entity_id => ({ entity_id, state: 'open', attributes: { friendly_name: entity_id } }));

/** Connection that counts its requests; `emit` delivers a registry event to the subscribers. */
function fakeConnection(answer = message => LISTS[message.type], { live = true } = {}) {
  const sent = [], listeners = new Map();
  return {
    isConnected: true, sent, listeners,
    count: type => sent.filter(sentType => sentType === type).length,
    emit: event => listeners.get(event)?.({ event_type: event }),
    async request(message) { sent.push(message.type); return answer(message); },
    ...(live ? { subscribe(message, onEvent) { listeners.set(message.event_type, onEvent); return () => {}; } } : {}),
  };
}

test('all readers of a connection share one request per list', async () => {
  const ha = fakeConnection();
  const [first, second] = await Promise.all([registryList(ha, 'entity'), registryList(ha, 'entity')]);
  assert.equal(first, second);
  assert.equal(await registryList(ha, 'entity'), first);
  assert.deepEqual(ha.sent, ['config/entity_registry/list'], 'only the list that was asked for is read');
  assert.deepEqual([...ha.listeners.keys()].sort(), ['area_registry_updated', 'device_registry_updated', 'entity_registry_updated']);
  const other = fakeConnection();
  await registryList(other, 'entity');
  assert.equal(other.sent.length, 1, 'another connection has its own lists');
});

test('a failed read rejects for everyone waiting and is repeated by the next one', async () => {
  let fail = true;
  const ha = fakeConnection(message => { if (fail) throw new Error('Timeout'); return LISTS[message.type]; });
  const waiting = [registryList(ha, 'area'), registryList(ha, 'area')];
  for (const read of waiting) await assert.rejects(read, /Timeout/);
  fail = false;
  assert.equal((await registryList(ha, 'area')).length, 1);
  assert.equal(ha.sent.length, 2);
});

test('a burst of registry events leads to one new read of that list only', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const ha = fakeConnection();
  await registryList(ha, 'entity'); await registryList(ha, 'area');
  for (let i = 0; i < 20; i++) { ha.emit('entity_registry_updated'); context.mock.timers.tick(40); }
  await registryList(ha, 'entity');
  assert.equal(ha.count('config/entity_registry/list'), 1, 'still settling');
  // The burst goes on: the list must not stay old for as long as events arrive.
  for (let i = 0; i < 10; i++) { ha.emit('entity_registry_updated'); context.mock.timers.tick(40); }
  await registryList(ha, 'entity'); await registryList(ha, 'area');
  assert.equal(ha.count('config/entity_registry/list'), 2);
  assert.equal(ha.count('config/area_registry/list'), 1, 'the other lists are unchanged');
  context.mock.timers.tick(2000);
  await registryList(ha, 'entity');
  assert.equal(ha.count('config/entity_registry/list'), 3, 'events after the drop count again');
  context.mock.timers.tick(5000);
  await registryList(ha, 'entity');
  assert.equal(ha.count('config/entity_registry/list'), 3, 'nothing is read without a change');
});

test('an answer that arrives after an invalidation does not come back into the cache', async () => {
  const answers = [];
  const ha = fakeConnection(() => new Promise((resolve, reject) => answers.push({ resolve, reject })));
  const old = registryList(ha, 'entity');
  invalidateRegistries(ha);
  const current = registryList(ha, 'entity');
  answers[1].resolve([{ entity_id: 'cover.c' }]);
  answers[0].reject(new Error('Connection closed'));
  await assert.rejects(old, /closed/);
  assert.equal((await current)[0].entity_id, 'cover.c');
  assert.equal(await registryList(ha, 'entity'), await current, 'the late failure leaves the new list alone');
  assert.equal(answers.length, 2);
});

test('demo connections work without subscriptions; their empty answers are not kept', async () => {
  let lists = false;
  const demo = fakeConnection(message => lists ? LISTS[message.type] : {}, { live: false });
  assert.deepEqual(await registryList(demo, 'entity'), []);
  lists = true; // the day demo supplies its data a moment later
  assert.equal((await registryList(demo, 'entity')).length, 2);
  await registryList(demo, 'entity');
  assert.equal(demo.sent.length, 2);
});

test('known states are joined with the shared lists; without them everything is read afresh', async () => {
  const ha = fakeConnection(message => message.type === 'get_states' ? covers : LISTS[message.type]);
  setActiveHAConnection(ha);
  try {
    for (let opening = 0; opening < 3; opening++) {
      const { entities } = await loadMatchingInventory(covers);
      assert.deepEqual(entities.map(e => [e.entity_id, e.areaName]), [['cover.a', 'Den'], ['cover.b', 'Den']]);
    }
    assert.equal(ha.count('get_states'), 0, 'a popup never asks for all states');
    assert.equal(ha.sent.length, 3, 'and reads each list once');
    assert.equal((await loadMatchingInventory()).entities.length, 2);
    await loadMatchingInventory();
    assert.equal(ha.count('get_states'), 2);
    assert.equal(ha.count('config/entity_registry/list'), 3, 'the matching page reloads the lists each time');
    const { consumers } = await loadEnergyConsumers(ha, {});
    assert.deepEqual(consumers, []);
    assert.equal(ha.count('config/device_registry/list'), 3, 'the energy view uses the shared lists');
  } finally { setActiveHAConnection(null); }
});

test('missing registry access leaves the entities without rooms', async () => {
  setActiveHAConnection(fakeConnection(() => { throw new Error('Unauthorized'); }));
  try {
    const { entities, note } = await loadMatchingInventory(covers);
    assert.deepEqual(entities.map(e => e.areaName), [undefined, undefined]);
    assert.ok(note);
  } finally { setActiveHAConnection(null); }
});

test('with a real connection: refused subscriptions keep the cache, a reconnect renews them', async context => {
  context.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const before = { WebSocket: globalThis.WebSocket, window: globalThis.window };
  const sockets = [];
  class FakeSocket {
    static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    readyState = 1; sent = [];
    constructor() { sockets.push(this); }
    send(text) { this.sent.push(JSON.parse(text)); }
    close() { this.readyState = 3; }
    receive(message) { this.onmessage({ data: JSON.stringify(message) }); }
    login() { this.receive({ type: 'auth_required' }); this.receive({ type: 'auth_ok' }); }
    find(type) { return this.sent.filter(message => message.type === type); }
    answerLists() { for (const { id, type } of this.sent) if (LISTS[type]) this.receive({ id, type: 'result', success: true, result: LISTS[type] }); }
  }
  Object.assign(globalThis, { WebSocket: FakeSocket, window: { location: { protocol: 'http:' } } });
  const ha = new HAConnection({ url: '192.0.2.10', port: 8123, token: 'test-only' }, {
    onStatusChanged: status => { if (status === 'connected') invalidateRegistries(ha); }, // as the Dashboard does
  });
  try {
    ha.connect(); sockets[0].login();
    const first = registryList(ha, 'entity');
    for (const { id } of sockets[0].find('subscribe_events')) sockets[0].receive({ id, type: 'result', success: false, error: { code: 'unauthorized', message: 'Unauthorized' } });
    sockets[0].answerLists();
    assert.equal((await first).length, 2);
    assert.equal(await registryList(ha, 'entity'), await first, 'cached without events');
    ha.forceReconnect(); sockets[1].login();
    const events = sockets[1].find('subscribe_events');
    assert.deepEqual(events.map(e => e.event_type).sort(), ['area_registry_updated', 'device_registry_updated', 'entity_registry_updated']);
    const second = registryList(ha, 'entity');
    assert.equal(sockets[1].find('config/entity_registry/list').length, 1, 'read again after the reconnect');
    sockets[1].answerLists(); await second;
    const entityEvents = events.find(e => e.event_type === 'entity_registry_updated');
    sockets[1].receive({ id: entityEvents.id, type: 'event', event: { event_type: 'entity_registry_updated', data: { action: 'create' } } });
    context.mock.timers.tick(1000);
    const third = registryList(ha, 'entity');
    assert.equal(sockets[1].find('config/entity_registry/list').length, 2, 'and after an event');
    sockets[1].answerLists(); await third;
  } finally { ha.dispose(); Object.assign(globalThis, before); }
});

test('the Dashboard uses the shared list, keeps the old one until the new one arrives and reacts to a returning network', () => {
  const source = readFileSync(new URL('../src/pages/Dashboard/Dashboard.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /setHomeStatusRegistry\(\[\]\)/);
  assert.doesNotMatch(source, /_registry\/list/);
  assert.match(source, /if\(status==='connected' && haRef\.current\) invalidateRegistries\(haRef\.current\);/, 'a reconnect must drop the lists');
  assert.match(source, /addEventListener\('online', onOnline\)/);
  assert.match(source, /removeEventListener\('online', onOnline\)/);
  // The thermostat dialog needs the promise to restore a rejected value.
  assert.match(source, /onSetTemperature=\{\([^)]*\) => runCommand\(/);
  assert.match(source, /onSetHvacMode=\{\([^)]*\) => runCommand\(/);
});

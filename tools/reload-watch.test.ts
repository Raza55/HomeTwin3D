import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';

/**
 * Both version watchers against a small fake page with a fake clock: a new build or a new
 * shared version waits for a half entered form, but not for ever.
 */
const SECOND = 1000, MINUTE = 60 * SECOND;

function fakePage(context: TestContext, hash: string) {
  context.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: 1_700_000_000_000 });
  const values = new Map<string, string>([['config', JSON.stringify({ lights: [], rooms: [], onboarding: { completed: true } })], ['shared:revision', '1']]);
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, String(value)); }, removeItem: (key: string) => { values.delete(key); } };
  const target = new EventTarget();
  const events = {
    addEventListener: target.addEventListener.bind(target), removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  };
  const page = { reloads: 0, focused: false, revision: 1, build: 'build 1', values, onObject: () => {}, objects: [] as { id: string; format: string; revision: number }[], input: () => { target.dispatchEvent(new Event('keydown')); } };
  const location = { hash, href: 'http://localhost/', reload: () => { page.reloads++; } };
  const globals: Record<string, unknown> = {
    __BASE: 'http://localhost/', __hometwinAssets: new Map(), __HOMETWIN_BUILD__: 'build 1', location, localStorage: storage, sessionStorage: { ...storage },
    window: { ...events, location, setInterval, clearInterval, setTimeout, clearTimeout },
    document: { ...events, hidden: false, get activeElement() { return page.focused ? { matches: () => true } : null; } },
    fetch: async (url: string) => String(url).includes('version.json') ? Response.json({ build: page.build })
      : String(url).includes('state.json') ? Response.json({ format: 1, revision: page.revision, updatedAt: 'test', config: { lights: [], rooms: [] }, model: null, objects: page.objects })
      : (page.onObject(), new Response('object')),
  };
  const before = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const restore = () => { for (const [key, old] of before) if (old) Object.defineProperty(globalThis, key, old); else delete (globalThis as Record<string, unknown>)[key]; };
  /** Steps of 5 s, with room for the requests in between. */
  const pass = async (ms: number) => {
    for (let gone = 0; gone < ms; gone += 5 * SECOND) {
      context.mock.timers.tick(5 * SECOND);
      for (let i = 0; i < 40; i++) await new Promise(resolve => setImmediate(resolve));
    }
  };
  return { page, pass, restore };
}

test('a new build waits for a typed text and reloads soon after it is gone', async context => {
  const { page, pass, restore } = fakePage(context, '#/mobile/calendar');
  try {
    const { watchBuildUpdates } = await import('../src/services/buildWatch');
    const stop = watchBuildUpdates();
    await pass(4 * MINUTE);
    page.build = 'build 2'; page.focused = true; page.input();
    await pass(10 * MINUTE);
    assert.equal(page.reloads, 0, 'the text field has the focus');
    page.focused = false;
    await pass(10 * SECOND);
    assert.equal(page.reloads, 1);
    stop();
  } finally { restore(); }
});

test('a new shared version is not even stored under an open form, and a forgotten form ends after half an hour', async context => {
  const { page, pass, restore } = fakePage(context, '#/board');
  try {
    const { watchSharedUpdates } = await import('../src/services/sharedStore');
    const { holdReload } = await import('../src/services/reloadGuard');
    const stop = watchSharedUpdates();
    page.input();
    const release = holdReload();
    page.revision = 2;
    await pass(29 * MINUTE);
    assert.equal(page.values.get('shared:revision'), '1');
    assert.equal(page.reloads, 0);
    await pass(2 * MINUTE);
    assert.equal(page.values.get('shared:revision'), '2');
    assert.equal(page.reloads, 1, 'a wall tablet does not stay on the old version');
    release(); stop();
  } finally { restore(); }
});

test('a form opened while the new version is still downloading keeps the stored version and the page', async context => {
  const { page, pass, restore } = fakePage(context, '#/board');
  try {
    const { watchSharedUpdates } = await import('../src/services/sharedStore');
    const { holdReload } = await import('../src/services/reloadGuard');
    const stop = watchSharedUpdates();
    page.revision = 2; page.objects = [{ id: 'chair', format: 'glb', revision: 2 }];
    let downloads = 0, release = () => {};
    page.onObject = () => { if (!downloads++) { page.input(); release = holdReload(); } };
    await pass(5 * MINUTE);
    assert.equal(downloads, 1, 'no further download while the form is open');
    assert.equal(page.values.get('shared:revision'), '1');
    assert.equal(page.reloads, 0);
    release();
    await pass(2 * MINUTE);
    assert.equal(page.values.get('shared:revision'), '2');
    assert.equal(page.reloads, 1);
    stop();
  } finally { restore(); }
});

test('the open editor hears about a newer version and takes it once it is left', async context => {
  const { page, pass, restore } = fakePage(context, '#/editor');
  try {
    const { onSharedStatus, watchSharedUpdates } = await import('../src/services/sharedStore');
    const heard: unknown[] = [];
    const off = onSharedStatus(status => heard.push(status));
    const stop = watchSharedUpdates();
    page.revision = 3;
    await pass(5 * MINUTE);
    assert.deepEqual(heard, [{ kind: 'conflict', revision: 3 }], 'told once, not on every try');
    assert.equal(page.reloads, 0);
    window.location.hash = '#/board';
    await pass(10 * SECOND);
    assert.equal(page.reloads, 1);
    off(); stop();
  } finally { restore(); }
});

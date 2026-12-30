import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { privatePathGuard } from './private-path-guard.mjs';
import { createSharedStoreMiddleware } from './shared-store-middleware.mjs';

async function withStore(pin, run) {
  const dir = await mkdtemp(path.join(tmpdir(), 'hometwin-shared-'));
  const middleware = createSharedStoreMiddleware({ base: '/HomeTwin3D/', dir, pin });
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 418; res.end(); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/HomeTwin3D/shared/`;
  try { await run(url, dir); } finally { server.close(); await rm(dir, { recursive: true, force: true }); }
}

test('everyone reads, only the PIN writes, and unknown paths never reach the disk', async () => {
  await withStore('1234', async (url, dir) => {
    assert.equal((await fetch(`${url}state.json`)).status, 404);
    assert.equal((await fetch(`${url}state.json`, { method: 'PUT', body: '{}' })).status, 403);
    assert.equal((await fetch(`${url}state.json`, { method: 'PUT', body: '{}', headers: { 'X-HomeTwin-Pin': '9999' } })).status, 403);
    const put = await fetch(`${url}state.json`, { method: 'PUT', body: '{"format":1,"revision":1}', headers: { 'X-HomeTwin-Pin': '1234' } });
    assert.equal(put.status, 204);
    const get = await fetch(`${url}state.json`);
    assert.equal(get.status, 200);
    assert.deepEqual(await get.json(), { format: 1, revision: 1 });
    // Revalidation lets polling browsers skip unchanged state.
    assert.equal((await fetch(`${url}state.json`, { headers: { 'If-None-Match': get.headers.get('etag') } })).status, 304);
    assert.equal((await fetch(`${url}objects/lamp-1.glb`, { method: 'PUT', body: 'glb', headers: { 'X-HomeTwin-Pin': '1234' } })).status, 204);
    assert.equal(await (await fetch(`${url}objects/lamp-1.glb`)).text(), 'glb');
    assert.equal((await fetch(`${url}objects/lamp-1.glb`, { method: 'DELETE', headers: { 'X-HomeTwin-Pin': '1234' } })).status, 204);
    assert.equal((await fetch(`${url}objects/lamp-1.glb`)).status, 404);
    for (const bad of ['..%2F..%2Fsecret.json', 'config.json', 'objects/..%2Fstate.json', 'objects/a b.glb']) {
      assert.equal((await fetch(`${url}${bad}`, { method: 'PUT', body: 'x', headers: { 'X-HomeTwin-Pin': '1234' } })).status, 404, bad);
    }
    assert.deepEqual((await readdir(dir)).sort(), ['objects', 'state.json'], 'no temp files left behind');
    assert.equal((await fetch(`${url}check-pin`, { method: 'POST', headers: { 'X-HomeTwin-Pin': '1234' } })).status, 204);
    assert.equal((await fetch(`${url}check-pin`, { method: 'POST', headers: { 'X-HomeTwin-Pin': 'nope' } })).status, 403);
  });
});

test('without a configured PIN the store is read-only', async () => {
  await withStore(undefined, async url => {
    assert.equal((await fetch(`${url}state.json`, { method: 'PUT', body: '{}', headers: { 'X-HomeTwin-Pin': '' } })).status, 403);
    assert.equal((await fetch(`${url}check-pin`, { method: 'POST' })).status, 403);
  });
});

test('the add-on export publishes no exact home position', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hometwin-export-'));
  try {
    await mkdir(path.join(dir, '.private/shared'), { recursive: true });
    const exact = { latitude: 1 / 8.1, longitude: -1 / 1.3 };
    await writeFile(path.join(dir, '.private/shared/state.json'), JSON.stringify({
      format: 1, revision: 3, config: { location: { ...exact, northOffset: 12 }, lights: [] }, model: null, objects: [], installation: { location: { label: 'Old', ...exact } },
    }));
    await writeFile(path.join(dir, '.private/installation.json'), JSON.stringify({ location: { label: 'Example', ...exact }, mediaProxyTarget: 'http://ha.invalid' }));
    execFileSync(process.execPath, [fileURLToPath(new URL('./addon-export.mjs', import.meta.url))], { cwd: dir, env: { ...process.env, HOMETWIN_ADDON_SHARE: '' } });
    const state = JSON.parse(await readFile(path.join(dir, '.private/addon-export/shared/state.json'), 'utf8'));
    assert.deepEqual(state.installation, { location: { label: 'Example', latitude: 0.12, longitude: -0.77 } });
    assert.deepEqual(state.config.location, { latitude: 0.12, longitude: -0.77, northOffset: 12 });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('requests outside the shared prefix pass through', async () => {
  await withStore('1234', async url => {
    assert.equal((await fetch(url.replace('shared/', 'index.html'))).status, 418);
  });
});

/** Send a path exactly as written; fetch() would correct or refuse it. */
const raw = (url, target) => new Promise((resolve, reject) => {
  const { port } = new URL(url);
  request({ host: '127.0.0.1', port, path: target }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject).end();
});

test('a malformed address gets an answer and the server goes on', async () => {
  await withStore('1234', async url => {
    for (const target of ['/HomeTwin3D/shared/%', '/HomeTwin3D/shared/objects/%E0%A4%A.glb', '//', 'http://[']) assert.equal(await raw(url, target), 400, target);
    assert.equal((await fetch(`${url}state.json`)).status, 404);
  });
});

test('only 3D files and pictures are stored, and never sent as a page', async () => {
  await withStore('1234', async (url, dir) => {
    const headers = { 'X-HomeTwin-Pin': '1234' };
    await mkdir(path.join(dir, 'objects'), { recursive: true });
    for (const type of ['html', 'svg', 'js', 'xml', 'json']) {
      await writeFile(path.join(dir, 'objects', `old.${type}`), '<script></script>');
      assert.equal((await fetch(`${url}objects/old.${type}`)).status, 404, type);
      assert.equal((await fetch(`${url}objects/new.${type}`, { method: 'PUT', body: 'x', headers })).status, 404, type);
    }
    for (const type of ['glb', 'gltf', 'obj', 'stl', 'fbx', 'jpg', 'jpeg', 'png', 'webp']) {
      assert.equal((await fetch(`${url}objects/new.${type}`, { method: 'PUT', body: 'x', headers })).status, 204, type);
      const get = await fetch(`${url}objects/new.${type}`);
      assert.equal(get.headers.get('content-type'), { glb: 'model/gltf-binary', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[type] ?? 'application/octet-stream');
      assert.equal(get.headers.get('x-content-type-options'), 'nosniff');
    }
  });
});

test('after ten wrong PINs in a minute even the right one has to wait', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  await withStore('1234', async url => {
    const check = async pin => (await fetch(`${url}check-pin`, { method: 'POST', headers: { 'X-HomeTwin-Pin': pin } })).status;
    const put = async pin => (await fetch(`${url}state.json`, { method: 'PUT', body: '{}', headers: { 'X-HomeTwin-Pin': pin } })).status;
    for (let i = 0; i < 20; i++) assert.equal(await check('1234'), 204, 'the right PIN is not limited');
    for (let i = 0; i < 5; i++) { assert.equal(await check('9999'), 403); assert.equal(await put('9999'), 403); }
    assert.deepEqual([await check('9999'), await check('1234'), await put('1234')], [429, 429, 429]);
    assert.equal((await fetch(`${url}state.json`)).status, 404, 'reads are never limited');
    t.mock.timers.tick(60_000);
    assert.deepEqual([await check('1234'), await put('1234')], [204, 204]);
  });
});

test('the dev server keeps private folders from other devices', () => {
  const visit = (url, remoteAddress, localAddress = '::ffff:198.51.100.7') => {
    const res = { statusCode: 200, end() {} };
    let passed = false;
    privatePathGuard({ url, socket: { remoteAddress, localAddress } }, res, () => { passed = true; });
    return passed ? 'passed' : res.statusCode;
  };
  const hidden = ['/HomeTwin3D/.qa/model.glb', '/@fs/D:/work/.qa/model.glb?url', '/HomeTwin3D/.claude/settings.json', '/HomeTwin3D/%2Eqa/x.png',
    '/HomeTwin3D/.QA/x.png', '/HomeTwin3D/x%5C.qa%5Cx.png', '/HomeTwin3D/.private./x.json', '/HomeTwin3D/.qa%20/x.png'];
  for (const url of hidden) {
    assert.equal(visit(url, '::ffff:198.51.100.20'), 403, url);
    for (const own of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '::ffff:198.51.100.7']) assert.equal(visit(url, own), 'passed', `${url} from ${own}`);
  }
  for (const url of ['/HomeTwin3D/', '/HomeTwin3D/src/main.tsx?path=/.qa/', '/HomeTwin3D/tools/x.qa/y.html', '/HomeTwin3D/shared/state.json']) assert.equal(visit(url, '198.51.100.20'), 'passed', url);
  assert.equal(visit('/HomeTwin3D/%', '198.51.100.20'), 400);
});

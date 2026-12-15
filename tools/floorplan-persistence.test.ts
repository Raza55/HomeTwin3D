import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { createBackupZip, getConfig, importBackup, updateConfig } from '../src/services/configApi';
import { mergeFloorplan } from '../src/services/floorplanImport';
import { getSettings, updateSettings } from '../src/services/settingsStore';
import { deleteModel, deleteObjectAsset, deleteObjectAssets, saveModel, saveObjectAsset } from '../src/services/storageApi';
import type { AppConfig, FloorplanManifest } from '../src/types';

function installLocalStorage(): Map<string, string> {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } });
  return values;
}

type Handler = (() => void) | null;
/** Minimal IndexedDB stand in: writes commit asynchronously, or abort (quota) when asked. */
function installFakeIndexedDB(options: { abortWrites?: boolean; blocked?: boolean } = {}) {
  const data = new Map<string, unknown>();
  let closed = 0;
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => undefined,
    close: () => { closed++; },
    transaction: (_name: string, mode: string) => {
      const ops: (() => void)[] = [];
      const tx: { error: Error | null; oncomplete: Handler; onerror: Handler; onabort: Handler; abort: () => void; objectStore: () => unknown } = {
        error: null, oncomplete: null, onerror: null, onabort: null,
        abort: () => { ops.length = 0; },
        objectStore: () => ({
          put: (value: unknown, key: string) => { ops.push(() => data.set(key, value)); return {}; },
          delete: (key: string) => { ops.push(() => data.delete(key)); return {}; },
          get: (key: string) => {
            const req: { result?: unknown; onsuccess: Handler; onerror: Handler } = { onsuccess: null, onerror: null };
            setTimeout(() => { req.result = data.get(key); req.onsuccess?.(); });
            return req;
          },
        }),
      };
      setTimeout(() => {
        if (mode === 'readwrite' && options.abortWrites) {
          // A quota failure at commit fires only 'abort', never 'error'.
          tx.error = Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError' });
          tx.onabort?.();
          return;
        }
        ops.forEach(op => op());
        tx.oncomplete?.();
      });
      return tx;
    },
  };
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {
    open: () => {
      const req: { result?: unknown; onsuccess: Handler; onerror: Handler; onblocked: Handler; onupgradeneeded: Handler } = { onsuccess: null, onerror: null, onblocked: null, onupgradeneeded: null };
      setTimeout(() => {
        if (options.blocked) { req.onblocked?.(); return; }
        req.result = db;
        req.onsuccess?.();
      });
      return req;
    },
  } });
  return { data, closed: () => closed };
}

// JSZip reads Blob input through FileReader, which Node does not provide.
if (!('FileReader' in globalThis)) {
  Object.defineProperty(globalThis, 'FileReader', { configurable: true, value: class {
    result: ArrayBuffer | null = null;
    onload: ((event: { target: unknown }) => void) | null = null;
    onerror: ((error: unknown) => void) | null = null;
    readAsArrayBuffer(blob: Blob) {
      blob.arrayBuffer().then(buffer => { this.result = buffer; this.onload?.({ target: this }); }, error => this.onerror?.(error));
    }
  } });
}

test('legacy saved mappings migrate and survive persisted model replacement', () => {
  const values = installLocalStorage();
  const plan: FloorplanManifest = { version: 1, source: 'legacy.blend', coordinateSystem: 'babylon-lh-meters', objects: [
    { id: 'stable-rollo', domain: 'cover', label: 'Rollo', entityId: 'cover.saved', position: { x: 0, y: 1, z: 0 }, size: { width: 1, height: 2, depth: .1 }, rotationY: 0 },
  ] };
  const legacy: AppConfig = { location: { latitude: 0, longitude: 0 }, lights: [], model: { floorplan: plan } };
  values.set('config', JSON.stringify(legacy));
  updateConfig({ model: { scale: 1 } });
  const disk = JSON.parse(values.get('config')!);
  assert.equal(disk.model.floorplan, undefined);
  assert.equal(disk.floorplanBindings[0].entityId, 'cover.saved');
  const reimport = structuredClone(plan); reimport.objects[0].entityId = ''; reimport.objects[0].position.x = 4;
  updateConfig(mergeFloorplan(getConfig(), reimport));
  assert.equal(getConfig().blinds![0].entityId, 'cover.saved');
  assert.equal(getConfig().blinds![0].position.x, 4);
  const before = values.get('config');
  localStorage.setItem = () => { throw new Error('Quota exceeded'); };
  assert.throws(() => updateConfig({ model: undefined }), /Quota exceeded/);
  assert.equal(values.get('config'), before);
});

const settingsIn = async (zipBlob: Blob) => {
  const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  return JSON.parse(await zip.file('settings.json')!.async('string'));
};

test('backup export leaves the HA token out unless it is included on request', async () => {
  installLocalStorage();
  installFakeIndexedDB();
  updateSettings('connection', { haSettings: { url: 'https://example.invalid', port: 8123, token: 'test-token-value' } });

  const plain = await settingsIn(await createBackupZip());
  assert.equal(plain.connection.haSettings.token, '');
  assert.equal(plain.connection.haSettings.url, 'https://example.invalid');
  assert.equal(getSettings().connection.haSettings.token, 'test-token-value', 'export must not touch the stored token');

  const withToken = await settingsIn(await createBackupZip(true));
  assert.equal(withToken.connection.haSettings.token, 'test-token-value');
});

test('backup import without connection settings keeps the current token and writes nothing on failure', async () => {
  const values = installLocalStorage();
  const idb = installFakeIndexedDB();
  updateSettings('connection', { haSettings: { url: 'https://example.invalid', port: 8123, token: 'current-token' } });
  updateSettings('appearance', { theme: 'dark' });

  const zip = new JSZip();
  zip.file('config.json', JSON.stringify({ location: { latitude: 0, longitude: 0 }, lights: [] }));
  zip.file('settings.json', JSON.stringify({ appearance: { theme: 'light' } }));
  zip.file('apartment.glb', 'model bytes');
  const file = new File([await zip.generateAsync({ type: 'uint8array' })], 'backup.zip');

  const result = await importBackup(file);
  assert.deepEqual(result, { ok: true, hasModel: true, hasSettings: true });
  const settings = getSettings();
  assert.equal(settings.connection.haSettings.token, 'current-token');
  assert.equal(settings.connection.haSettings.url, 'https://example.invalid');
  assert.equal(settings.appearance.theme, 'light');
  assert.ok(idb.data.get('model') instanceof Blob);

  // A broken settings.json fails before anything is written.
  const before = new Map(values);
  const broken = new JSZip();
  broken.file('config.json', JSON.stringify({ lights: [] }));
  broken.file('settings.json', '[1, 2]');
  broken.file('apartment.glb', 'other model');
  await assert.rejects(importBackup(new File([await broken.generateAsync({ type: 'uint8array' })], 'broken.zip')));
  assert.deepEqual(new Map(values), before);
  assert.equal(await (idb.data.get('model') as Blob).text(), 'model bytes');
});

test('older backups that still carry the token restore it on a fresh browser', async () => {
  installLocalStorage();
  installFakeIndexedDB();
  const zip = new JSZip();
  zip.file('config.json', JSON.stringify({ lights: [] }));
  zip.file('settings.json', JSON.stringify({
    connection: { mode: 'live', haSettings: { url: 'https://example.invalid', port: 8123, token: 'backup-token' } },
    appearance: { theme: 'light' },
  }));
  const result = await importBackup(new File([await zip.generateAsync({ type: 'uint8array' })], 'old.zip'));
  assert.deepEqual(result, { ok: true, hasModel: false, hasSettings: true });
  const settings = getSettings();
  assert.equal(settings.connection.haSettings.token, 'backup-token');
  assert.equal(settings.connection.haSettings.url, 'https://example.invalid');
  assert.equal(settings.appearance.theme, 'light');

  // A token free backup on a fresh browser leaves the token empty (onboarding asks for it).
  installLocalStorage();
  const plain = new JSZip();
  plain.file('config.json', JSON.stringify({ lights: [] }));
  plain.file('settings.json', JSON.stringify({ connection: { haSettings: { url: 'https://example.invalid', port: 8123, token: '' } } }));
  await importBackup(new File([await plain.generateAsync({ type: 'uint8array' })], 'plain.zip'));
  assert.equal(getSettings().connection.haSettings.token, '');
  assert.equal(getSettings().connection.haSettings.url, 'https://example.invalid');
});

test('asset writes reject when the IndexedDB transaction aborts', async () => {
  const idb = installFakeIndexedDB({ abortWrites: true });
  const blob = new Blob(['x']);
  await assert.rejects(saveModel(blob), /Quota exceeded/);
  await assert.rejects(deleteModel(), /Quota exceeded/);
  await assert.rejects(saveObjectAsset('chair', blob), /Quota exceeded/);
  await assert.rejects(deleteObjectAsset('chair'), /Quota exceeded/);
  await assert.rejects(deleteObjectAssets(['chair']), /Quota exceeded/);
  assert.equal(idb.closed(), 5, 'every aborted write closes its database once');

  installFakeIndexedDB({ blocked: true });
  await assert.rejects(saveModel(blob), /blocked/);
});

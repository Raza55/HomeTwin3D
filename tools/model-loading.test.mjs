import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Both loaders with everything they need, the glTF loader included, in one bundle for Node.
const outfile = new URL('../.qa/model-loading.mjs', import.meta.url);
await mkdir(new URL('../.qa/', import.meta.url), { recursive: true });
await build({
  stdin: { resolveDir: fileURLToPath(new URL('../src/babylon/', import.meta.url)), loader: 'ts', contents: `
    export { ArcRotateCamera, InternalTexture, NullEngine, PBRMaterial, Scene, Vector3 } from '@babylonjs/core';
    export { loadModel } from './ModelLoader';
    export { loadImportedObject } from './ImportedObjectLoader';` },
  bundle: true, platform: 'node', format: 'esm', outfile: fileURLToPath(outfile),
  define: { 'import.meta.env': '{"DEV":false,"MODE":"qa","BASE_URL":"./"}' },
});

/** The part of XMLHttpRequest Babylon's file loading uses (Node has fetch only, which reads blob: URLs too). */
globalThis.XMLHttpRequest = class extends EventTarget {
  static DONE = 4;
  readyState = 0; status = 0; statusText = ''; responseType = ''; response = null; responseText = ''; responseURL = '';
  #controller = new AbortController();
  open(method, url) { this.url = url; this.readyState = 1; }
  setRequestHeader() {}
  getResponseHeader(name) { return this.headers?.get(name) ?? null; }
  abort() { this.#controller.abort(); }
  async send() {
    try {
      const answer = await fetch(this.url, { signal: this.#controller.signal });
      const data = await answer.arrayBuffer(), total = data.byteLength;
      Object.assign(this, { status: answer.status, statusText: answer.statusText, headers: answer.headers, responseURL: answer.url });
      for (const loaded of [total / 2, total]) this.dispatchEvent(Object.assign(new Event('progress'), { lengthComputable: true, loaded, total }));
      this.response = this.responseType === 'arraybuffer' ? data : new TextDecoder().decode(data);
      if (!this.responseType) this.responseText = this.response;
    } catch { this.status = 0; }
    this.readyState = 4;
    this.dispatchEvent(new Event('readystatechange'));
    this.dispatchEvent(new Event('loadend'));
  }
};
const { ArcRotateCamera, InternalTexture, NullEngine, PBRMaterial, Scene, Vector3, loadModel, loadImportedObject } = await import(outfile);

/** Two squares, a wall and a pane with real refraction (KHR_materials_transmission). */
function glassModel(changes = {}) {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const bin = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(normals.buffer), Buffer.from(new Uint16Array([0, 1, 2, 0, 2, 3]).buffer)]);
  const primitive = material => ({ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material }] });
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 1] }],
    nodes: [{ name: 'Wall', mesh: 0 }, { name: 'Pane', mesh: 1, translation: [0, 0, 1] }],
    meshes: [primitive(0), primitive(1)],
    materials: [{ name: 'Paint' }, { name: 'Pane', extensions: { KHR_materials_transmission: { transmissionFactor: 1 } } }],
    extensionsUsed: ['KHR_materials_transmission'],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 48 }, { buffer: 0, byteOffset: 48, byteLength: 48 }, { buffer: 0, byteOffset: 96, byteLength: 12 }],
    buffers: [{ byteLength: bin.length }],
    ...changes,
  }));
  const padded = Buffer.concat([json, Buffer.alloc(-json.length & 3, 32)]);
  const chunk = (type, data) => { const head = Buffer.alloc(8); head.writeUInt32LE(data.length, 0); head.write(type, 4, 'latin1'); return Buffer.concat([head, data]); };
  const body = Buffer.concat([chunk('JSON', padded), chunk('BIN\0', bin)]), head = Buffer.alloc(12);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([head, body]);
}

const glb = glassModel();
const server = createServer((req, res) => {
  if (req.url === '/data/house.glb') { res.setHeader('Content-Length', glb.length); res.end(glb); return; }
  res.statusCode = 404; res.end('missing');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());

async function withScene(run) {
  const engine = new NullEngine(), scene = new Scene(engine);
  engine.createRawCubeTexture = () => new InternalTexture(engine, 0); // needs WebGL there; the metals get their room from it
  try {
    new ArcRotateCamera('camera', 0, 1, 10, Vector3.Zero(), scene);
    await run(scene);
  } finally { scene.dispose(); engine.dispose(); }
}
const settle = () => new Promise(resolve => setTimeout(resolve, 20)); // the glTF loader and its helper finish in later tasks
const refractive = scene => scene.materials.filter(m => m instanceof PBRMaterial && m.subSurface.isRefractionEnabled).map(m => m.name);
const objectConfig = { id: 'vase', label: 'Vase', format: 'glb' };

for (const [name, source] of [['a file from the browser', () => new Blob([glb])], ['a URL', () => `${origin}/data/house.glb`]]) {
  test(`the model from ${name} loads with progress and without the refraction copy of the scene`, () => withScene(async scene => {
    const progress = [];
    const model = await loadModel(scene, source(), percent => progress.push(percent), { showTextures: true });
    await settle();
    assert.deepEqual(model.shadowCasters.concat().map(m => m.name).sort(), ['Pane', 'Wall']);
    assert.deepEqual(progress, [50, 100]);
    assert.ok(!scene._transmissionHelper);
    assert.deepEqual(refractive(scene), [], 'the glass is plain transparency');
    assert.equal(scene.textures.filter(texture => texture.isRenderTarget).length, 0);
  }));
}

test('a missing or broken model is an error the board can show', () => withScene(async scene => {
  await assert.rejects(loadModel(scene, `${origin}/data/missing.glb`), /missing\.glb: Not Found/);
  await assert.rejects(loadModel(scene, new Blob([glassModel({ extensionsRequired: ['UNKNOWN_format'] })])), /Unable to load.*UNKNOWN_format/s);
}));

test('an imported object keeps its refraction, with the culling of the scene copy', () => withScene(async scene => {
  await loadModel(scene, new Blob([glb]), undefined, { showTextures: true });
  const progress = [];
  const first = await loadImportedObject(scene, new Blob([glb]), objectConfig, { onProgress: percent => progress.push(percent) });
  await settle();
  assert.deepEqual(progress, [50, 100]);
  assert.equal(first.meshes.length, 2);
  assert.deepEqual(refractive(scene), ['Pane']);
  const target = scene._transmissionHelper.getOpaqueTarget();
  assert.equal(typeof target.getCustomRenderList, 'function');
  assert.equal(target.refreshRate, 0, 'drawn on demand only');
}));

import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine, Scene, MeshBuilder, StandardMaterial, Vector3, DirectionalLight, PointLight, ShadowGenerator, ArcRotateCamera, RenderTargetTexture, TransformNode, PBRMaterial, Ray, type AbstractMesh, type Geometry } from '@babylonjs/core';
import { batchStaticSunShadows, rebatchSunShadows } from '../src/babylon/ShadowCasterBatch';
import { releasePickCache } from '../src/babylon/PickCache';
import { setupMirrorProbes } from '../src/babylon/MirrorProbes';
import { optimizeTransmissionPass } from '../src/babylon/TransmissionCulling';
import { setupSunShadows } from '../src/babylon/SceneManager';
import { limitShadowCastersToRange, invalidateShadowsNear } from '../src/babylon/ShadowRange';

test('shadow batches preserve sources and fall back when a source moves', () => {
  const engine = new NullEngine(); const scene = new Scene(engine);
  try {
    const material = new StandardMaterial('opaque', scene);
    const meshes = Array.from({ length: 4 }, (_, i) => { const m = MeshBuilder.CreateBox(`box${i}`, {}, scene); m.material = material; return m; });
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene); const shadow = new ShadowGenerator(256, light);
    meshes.forEach(m => shadow.addShadowCaster(m, false));
    const dispose = batchStaticSunShadows(shadow)!; const map = shadow.getShadowMap()!;
    assert.equal(map.renderList!.length, 1); const proxy = map.renderList![0];
    assert.equal(proxy.isVisible, false); assert.equal(proxy.layerMask, 0); assert.equal(proxy.isPickable, false);
    assert.ok(meshes.every(m => m.isVisible && !m.isDisposed() && m.material === material));
    map.onBeforeBindObservable.notifyObservers(map); assert.equal(proxy.isVisible, true);
    map.onAfterUnbindObservable.notifyObservers(map); assert.equal(proxy.isVisible, false);
    meshes[0].position.x = 1; meshes[0].computeWorldMatrix(true);
    scene.onBeforeRenderObservable.notifyObservers(scene);
    assert.equal(proxy.isDisposed(), true); assert.deepEqual(new Set(map.renderList), new Set(meshes));
    dispose(); dispose(); assert.equal(map.renderList!.length, 4);
  } finally { scene.dispose(); engine.dispose(); }
});

test('HA devices and differing transforms cannot be batched', () => {
  const engine = new NullEngine(); const scene = new Scene(engine);
  try {
    const material = new StandardMaterial('opaque', scene); const parent = new TransformNode('device', scene);
    parent.metadata = { gltf: { extras: { ha_id: 'preserve-device' } } };
    const meshes = Array.from({ length: 6 }, (_, i) => { const m = MeshBuilder.CreateBox(`box${i}`, {}, scene); m.material = material; if (i < 3) m.parent = parent; else m.position.x = i; return m; });
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene); const shadow = new ShadowGenerator(256, light);
    meshes.forEach(m => shadow.addShadowCaster(m, false)); batchStaticSunShadows(shadow);
    assert.deepEqual([...shadow.getShadowMap()!.renderList!], meshes);
  } finally { scene.dispose(); engine.dispose(); }
});

test('idle shadow validation reads no vertex arrays and detects changed shared parents', () => {
  const engine = new NullEngine(), scene = new Scene(engine);
  try {
    const parent = new TransformNode('shared', scene), material = new StandardMaterial('opaque', scene);
    const meshes = Array.from({ length: 12 }, (_, i) => { const m = MeshBuilder.CreateBox(`mesh${i}`, {}, scene); m.parent = parent; m.material = material; return m; });
    const light = new DirectionalLight('sun', Vector3.Down(), scene), shadow = new ShadowGenerator(64, light);
    meshes.forEach(m => shadow.addShadowCaster(m, false)); batchStaticSunShadows(shadow);
    let reads = 0;
    meshes.forEach(m => { const original = m.getVerticesData.bind(m); m.getVerticesData = (...args) => { reads++; return original(...args); }; });
    for (let i = 0; i < 60; i++) scene.onBeforeRenderObservable.notifyObservers(scene);
    assert.equal(reads, 0, 'normal arrays are not fetched during idle validation');
    assert.equal(shadow.getShadowMap()!.renderList!.length, 1);
    parent.metadata = { gltf: { extras: { ha_room_door: { id: 'new-door' } } } };
    scene.onBeforeRenderObservable.notifyObservers(scene);
    assert.deepEqual(new Set(shadow.getShadowMap()!.renderList), new Set(meshes), 'new dynamic metadata invalidates immediately');
  } finally { scene.dispose(); engine.dispose(); }
});

test('large shadow batches drop hidden sources next frame and moved sources within the round-robin', () => {
  const engine = new NullEngine(), scene = new Scene(engine);
  try {
    const material = new StandardMaterial('opaque', scene);
    const meshes = Array.from({ length: 100 }, (_, i) => { const m = MeshBuilder.CreateBox(`box${i}`, {}, scene); m.material = material; return m; });
    const light = new DirectionalLight('sun', Vector3.Down(), scene), shadow = new ShadowGenerator(64, light);
    meshes.forEach(m => shadow.addShadowCaster(m, false)); batchStaticSunShadows(shadow);
    const map = shadow.getShadowMap()!;
    assert.equal(map.renderList!.length, 1);
    let worldChecks = 0;
    meshes.forEach(m => { const original = m.computeWorldMatrix.bind(m); m.computeWorldMatrix = (...args) => { worldChecks++; return original(...args); }; });
    scene.onBeforeRenderObservable.notifyObservers(scene);
    assert.ok(worldChecks <= 32, 'world matrices are checked round-robin, not all per frame');
    meshes[99].setEnabled(false);
    scene.onBeforeRenderObservable.notifyObservers(scene);
    assert.equal(map.renderList!.length, 100, 'a hidden source drops the batch on the next frame');

    const others = Array.from({ length: 100 }, (_, i) => { const m = MeshBuilder.CreateBox(`other${i}`, {}, scene); m.material = material; m.position.y = 5; return m; });
    const second = new ShadowGenerator(64, new DirectionalLight('sun2', Vector3.Down(), scene));
    others.forEach(m => second.addShadowCaster(m, false)); batchStaticSunShadows(second);
    const secondMap = second.getShadowMap()!;
    assert.equal(secondMap.renderList!.length, 1);
    others[57].position.x = 1;
    for (let i = 0; i < 4; i++) { scene.incrementRenderId(); scene.onBeforeRenderObservable.notifyObservers(scene); }
    assert.equal(secondMap.renderList!.length, 100, 'a moved source falls back within ceil(100 / 32) frames');
  } finally { scene.dispose(); engine.dispose(); }
});

test('disposing shadow target restores the original list and frees proxies', () => {
  const engine = new NullEngine(); const scene = new Scene(engine);
  try {
    const material = new StandardMaterial('opaque', scene);
    const meshes = Array.from({ length: 3 }, (_, i) => { const m = MeshBuilder.CreateBox(`box${i}`, {}, scene); m.material = material; return m; });
    const light = new DirectionalLight('sun', Vector3.Down(), scene); const shadow = new ShadowGenerator(256, light);
    meshes.forEach(m => shadow.addShadowCaster(m, false)); batchStaticSunShadows(shadow);
    assert.equal(scene.meshes.length, 4); shadow.dispose(); assert.equal(scene.meshes.length, 3);
    assert.ok(meshes.every(m => !m.isDisposed())); assert.equal(scene.materials.filter(m => m.name.startsWith('sun-shadow-batch:')).length, 0);
  } finally { scene.dispose(); engine.dispose(); }
});

test('sun shadow batches come back after a material swap without piling up', async () => {
  const engine = new NullEngine(), scene = new Scene(engine);
  try {
    const textured = new StandardMaterial('textured', scene), sketch = new StandardMaterial('sketch', scene);
    const meshes = Array.from({ length: 40 }, (_, i) => { const m = MeshBuilder.CreateBox(`box${i}`, {}, scene); m.material = textured; return m; });
    const shadow = new ShadowGenerator(64, new DirectionalLight('sun', Vector3.Down(), scene)), map = shadow.getShadowMap()!;
    rebatchSunShadows(shadow); // nothing was merged yet, so there is nothing to renew
    meshes.forEach(m => shadow.addShadowCaster(m, false)); batchStaticSunShadows(shadow);
    const frame = () => scene.onBeforeRenderObservable.notifyObservers(scene);
    const casters = () => map.renderList!.length;
    let proxy = map.renderList![0];
    let refreshes = 0; map.resetRefreshCounter = () => { refreshes++; };
    frame(); rebatchSunShadows(shadow);
    assert.ok(map.renderList![0] === proxy, 'a standing merge is kept (edge mode change)');
    assert.equal(refreshes, 0);

    meshes.forEach(m => { m.material = sketch; }); frame();
    assert.equal(casters(), 40, 'the swap dissolves the batches');
    refreshes = 0; rebatchSunShadows(shadow);
    assert.deepEqual([casters(), refreshes], [1, 1]);
    // The dashboard rebuilds right after the swap, before any frame looked at the batches.
    for (let i = 0; i < 6; i++) {
      proxy = map.renderList![0];
      meshes.forEach(m => { m.material = i % 2 ? sketch : textured; });
      rebatchSunShadows(shadow);
      assert.equal(casters(), 1); assert.ok(proxy.isDisposed() && map.renderList![0] !== proxy);
      frame(); assert.equal(casters(), 1, 'the new merge fits the new materials');
    }
    // The energy view sees through the model: nothing to merge there, but again afterwards.
    sketch.alpha = .45; meshes.forEach(m => { m.material = sketch; }); rebatchSunShadows(shadow);
    assert.equal(casters(), 40);
    meshes.forEach(m => { m.material = textured; }); rebatchSunShadows(shadow);
    assert.equal(casters(), 1);
    meshes.forEach(m => { m.material = sketch; }); rebatchSunShadows(shadow);
    sketch.alpha = 1; rebatchSunShadows(shadow);
    assert.equal(casters(), 1, 'opaque again with the same material');

    assert.equal(scene.meshes.length, 41); assert.equal(scene.materials.filter(m => m.name.startsWith('sun-shadow-batch:')).length, 1);
    await new Promise(resolve => setTimeout(resolve)); // Babylon unregisters observers in a later task
    assert.equal(map.onDisposeObservable.observers.length, 1, 'only the last merge waits for the end of the map');
    assert.equal(scene.onBeforeRenderObservable.observers.length, 1);
    shadow.dispose(); assert.equal(scene.meshes.length, 40);
  } finally { scene.dispose(); engine.dispose(); }
});

const cachedPoints = (mesh: AbstractMesh) => ((mesh as AbstractMesh & { geometry: Geometry }).geometry as unknown as { _positionsCache: unknown[] })._positionsCache.length;

test('released pick caches free the points and the next pick hits the same spot', () => {
  const engine = new NullEngine(), scene = new Scene(engine);
  try {
    const box = MeshBuilder.CreateBox('box', {}, scene), copy = box.createInstance('copy'); copy.position.x = 3;
    const pick = (x: number) => scene.pickWithRay(new Ray(new Vector3(x + .2, 5, .1), Vector3.Down(), 10))!;
    const before = [pick(0), pick(3)];
    assert.deepEqual(before.map(hit => hit.pickedMesh?.name), ['box', 'copy']);
    assert.ok(cachedPoints(box) > 0, 'Babylon caches the points under the expected name');
    releasePickCache(scene);
    assert.equal(cachedPoints(box), 0);
    const after = [pick(0), pick(3)];
    assert.deepEqual(after.map(hit => [hit.pickedMesh?.name, hit.distance, hit.faceId]), before.map(hit => [hit.pickedMesh?.name, hit.distance, hit.faceId]));
    assert.ok(cachedPoints(box) > 0);
  } finally { scene.dispose(); engine.dispose(); }
});

test('mirrors measure their room without the batches and leave no pick cache behind', t => {
  const engine = new NullEngine(), scene = new Scene(engine);
  let now = 10_000;
  t.mock.method(performance, 'now', () => now);
  try {
    new ArcRotateCamera('camera', 0, 1, 10, Vector3.Zero(), scene);
    const walls = MeshBuilder.CreateBox('walls', { size: 4, sideOrientation: 2 }, scene);
    const batch = MeshBuilder.CreateBox('batch', { size: 4, sideOrientation: 2 }, scene); batch.metadata = { renderBatch: true };
    const shadowBatch = MeshBuilder.CreateBox('shadow-batch', { size: 1.5 }, scene); shadowBatch.metadata = { shadowBatch: true };
    const material = new PBRMaterial('mirror', scene), fallback = new RenderTargetTexture('environment', 16, scene);
    const panels = [0, 1].map(i => { const m = MeshBuilder.CreatePlane('mirror' + i, { size: .5 }, scene); m.position.set(i, i, 1); m.material = material; return m; });
    scene.meshes.forEach(m => m.computeWorldMatrix(true));
    const groups = new Map([[material, [panels[0]]], [new PBRMaterial('second', scene), [panels[1]]]]);
    const mirrors = setupMirrorProbes(scene, groups, fallback);
    assert.ok(cachedPoints(walls) > 0, 'the rays of the setup fill the cache');
    let batchPicks = 0; const original = batch.intersects.bind(batch);
    batch.intersects = (...args) => { batchPicks++; return original(...args); };
    const frame = () => scene.onBeforeRenderObservable.notifyObservers(scene);
    frame(); assert.ok(cachedPoints(walls) > 0, 'the captures still need it');
    now += 3000; frame();
    const probe = scene.customRenderTargets[0];
    assert.ok(probe, 'the first capture started');
    assert.deepEqual(probe.boundingBoxSize!.asArray().map(v => +v.toFixed(3)), [4, 4, 4], 'the shadow batch in the way is ignored');
    assert.equal(batchPicks, 0);
    assert.ok(cachedPoints(walls) > 0, 'the second mirror is still to come');
    for (let face = 0; face < 6; face++) for (let i = 0; i < 6; i++) probe.onAfterRenderObservable.notifyObservers(i);
    frame();
    assert.equal(cachedPoints(walls), 0, 'released with the last room');
    mirrors.dispose();
  } finally { scene.dispose(); engine.dispose(); }
});

test('without mirrors the pick cache of the scene setup is released once', async t => {
  const engine = new NullEngine(), scene = new Scene(engine);
  let now = 10_000;
  t.mock.method(performance, 'now', () => now);
  try {
    const box = MeshBuilder.CreateBox('box', {}, scene);
    const pick = () => scene.pickWithRay(new Ray(new Vector3(.2, 5, .1), Vector3.Down(), 10));
    setupMirrorProbes(scene, new Map(), new RenderTargetTexture('environment', 16, scene));
    const frame = () => scene.onBeforeRenderObservable.notifyObservers(scene);
    pick(); frame(); assert.ok(cachedPoints(box) > 0);
    now += 3000; frame(); assert.equal(cachedPoints(box), 0);
    await new Promise(resolve => setTimeout(resolve));
    pick(); now += 3000; frame(); assert.ok(cachedPoints(box) > 0, 'later taps keep their cache');
  } finally { scene.dispose(); engine.dispose(); }
});

test('transmission skips disposed and off-screen meshes while preserving instance families', () => {
  const engine = new NullEngine(); const scene = new Scene(engine);
  try {
    new ArcRotateCamera('camera', -Math.PI / 2, Math.PI / 2, 10, Vector3.Zero(), scene);
    scene.updateTransformMatrix(true);
    const inside = MeshBuilder.CreateBox('inside', {}, scene), outside = MeshBuilder.CreateBox('outside', {}, scene);
    outside.position.x = 10000; outside.computeWorldMatrix(true);
    const disposed = MeshBuilder.CreateBox('disposed', {}, scene); disposed.dispose();
    const family = MeshBuilder.CreateBox('family', {}, scene); family.position.x = 10000; family.computeWorldMatrix(true);
    const instance = family.createInstance('instance'); instance.position.x = 0;
    const target = new RenderTargetTexture('transmission', 256, scene);
    (scene as any)._transmissionHelper = { getOpaqueTarget: () => target };
    optimizeTransmissionPass(scene);
    const list = [inside, outside, disposed, family, instance];
    assert.deepEqual(target.getCustomRenderList!(0, list, list.length), [inside, family, instance]);
    outside.position.x = 0; outside.computeWorldMatrix(true);
    assert.deepEqual(target.getCustomRenderList!(0, list, list.length), [inside, outside, family, instance]);
  } finally { scene.dispose(); engine.dispose(); }
});

test('transmission drops disposed entries and refreshes only while glass is on screen', () => {
  const engine = new NullEngine(); const scene = new Scene(engine);
  try {
    const camera = new ArcRotateCamera('camera', -Math.PI / 2, Math.PI / 2, 10, Vector3.Zero(), scene);
    scene.updateTransformMatrix(true);
    const opaque = MeshBuilder.CreateBox('opaque', {}, scene), stale = MeshBuilder.CreateBox('stale', {}, scene);
    const glass = MeshBuilder.CreateBox('glass', {}, scene);
    const target = new RenderTargetTexture('transmission', 256, scene);
    target.renderList = [opaque, stale];
    (scene as any)._transmissionHelper = { getOpaqueTarget: () => target, _transparentMeshesCache: [glass] };
    optimizeTransmissionPass(scene);
    stale.dispose();
    target.getCustomRenderList!(0, target.renderList, target.renderList!.length);
    assert.deepEqual([...target.renderList!], [opaque], 'disposed meshes are removed, not retained');
    assert.equal(target.refreshRate, 0);
    let refreshes = 0; target.resetRefreshCounter = () => { refreshes++; };
    const frame = () => { scene.updateTransformMatrix(true); scene.onBeforeRenderObservable.notifyObservers(scene); };
    frame(); assert.equal(refreshes, 1, 'glass coming into view refreshes immediately');
    for (let i = 0; i < 14; i++) frame();
    assert.equal(refreshes, 1, 'a still view does not refresh every frame');
    frame(); assert.equal(refreshes, 2, 'a still view still refreshes periodically');
    camera.alpha += 0.1; frame(); frame(); frame();
    assert.ok(refreshes >= 3, 'camera movement refreshes');
    glass.position.x = 10000; glass.computeWorldMatrix(true);
    const before = refreshes; for (let i = 0; i < 40; i++) { camera.alpha += 0.01; frame(); }
    assert.equal(refreshes, before, 'no refresh while all glass is off screen');
  } finally { scene.dispose(); engine.dispose(); }
});

test('sun shadows render on demand when the light or a dynamic caster changes', () => {
  const engine = new NullEngine(); const scene = new Scene(engine);
  try {
    const sun = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const wall = MeshBuilder.CreateBox('wall', {}, scene), blind = MeshBuilder.CreateBox('blind', {}, scene);
    const shadow = setupSunShadows({ sunLight: sun } as any, [wall, blind], 10, 256)!;
    const map = shadow.getShadowMap()!;
    assert.equal(map.refreshRate, 0);
    let refreshes = 0; map.resetRefreshCounter = () => { refreshes++; };
    const frame = () => { scene.incrementRenderId(); scene.onBeforeRenderObservable.notifyObservers(scene); };
    for (let i = 0; i < 130; i++) frame(); // warm-up frames
    refreshes = 0;
    for (let i = 0; i < 30; i++) frame();
    assert.equal(refreshes, 0, 'an unchanged scene does not re-render the shadow map');
    blind.scaling.y = 0.5; frame(); assert.equal(refreshes, 1, 'moving a caster invalidates');
    frame(); assert.equal(refreshes, 1);
    blind.setEnabled(false); frame(); assert.equal(refreshes, 2, 'hiding a caster invalidates');
    sun.direction = new Vector3(1, -1, 0); frame(); assert.equal(refreshes, 3, 'sun movement invalidates');
  } finally { scene.dispose(); engine.dispose(); }
});

test('point-light shadows skip casters outside the light range and only nearby lights are invalidated', () => {
  const engine = new NullEngine(); const scene = new Scene(engine);
  try {
    new ArcRotateCamera('camera', 0, 1, 10, Vector3.Zero(), scene);
    const near = new PointLight('near', new Vector3(0, 2, 0), scene); near.range = 3;
    const far = new PointLight('far', new Vector3(50, 2, 0), scene); far.range = 3;
    const inside = MeshBuilder.CreateBox('inside', {}, scene);
    const edge = MeshBuilder.CreateBox('edge', { size: 2 }, scene); edge.position.x = 3.5; // bounds touch the sphere
    const outside = MeshBuilder.CreateBox('outside', {}, scene); outside.position.x = 20;
    const shadow = new ShadowGenerator(64, near);
    [inside, edge, outside].forEach(m => shadow.addShadowCaster(m, false));
    limitShadowCastersToRange(shadow);
    const map = shadow.getShadowMap()!;
    scene.incrementRenderId();
    assert.deepEqual(map.getCustomRenderList!(0, map.renderList!, map.renderList!.length), [inside, edge]);
    outside.position.x = 1; outside.computeWorldMatrix(true); scene.incrementRenderId();
    assert.deepEqual(map.getCustomRenderList!(0, map.renderList!, map.renderList!.length), [inside, edge, outside], 'moved casters are re-evaluated');
    const farShadow = new ShadowGenerator(64, far);
    let nearResets = 0, farResets = 0;
    map.resetRefreshCounter = () => { nearResets++; };
    farShadow.getShadowMap()!.resetRefreshCounter = () => { farResets++; };
    invalidateShadowsNear(scene, [inside]);
    // Released with the next frame (a few maps per frame).
    scene.onBeforeRenderObservable.notifyObservers(scene);
    assert.equal(nearResets, 1); assert.equal(farResets, 0, 'a distant light keeps its cached shadow');
  } finally { scene.dispose(); engine.dispose(); }
});

test('shadow refreshes spread over frames and wait for dark lamps', () => {
  const engine = new NullEngine(); const scene = new Scene(engine);
  try {
    new ArcRotateCamera('camera', 0, 1, 10, Vector3.Zero(), scene);
    const lamps = Array.from({ length: 9 }, (_, i) => { const l = new PointLight('lamp' + i, new Vector3(i * .1, 2, 0), scene); l.range = 5; return l; });
    const resets = lamps.map(() => 0);
    lamps.forEach((lamp, i) => { const map = new ShadowGenerator(64, lamp).getShadowMap()!; map.resetRefreshCounter = () => { resets[i]++; }; });
    lamps[8].intensity = 0;
    const box = MeshBuilder.CreateBox('door', {}, scene);
    invalidateShadowsNear(scene, [box]);
    scene.onBeforeRenderObservable.notifyObservers(scene);
    assert.equal(resets.reduce((a, b) => a + b, 0), 4, 'at most four maps in one frame (desktop)');
    scene.onBeforeRenderObservable.notifyObservers(scene);
    scene.onBeforeRenderObservable.notifyObservers(scene);
    assert.deepEqual(resets, [1, 1, 1, 1, 1, 1, 1, 1, 0], 'the dark lamp waits');
    lamps[8].intensity = 1;
    scene.onBeforeRenderObservable.notifyObservers(scene);
    assert.equal(resets[8], 1, 'refreshed once it lights up');
  } finally { scene.dispose(); engine.dispose(); }
});

test('a caster that keeps moving refreshes the sun shadow a few times per second and ends in place', t => {
  const engine = new NullEngine(), scene = new Scene(engine);
  let now = 10_000;
  t.mock.method(performance, 'now', () => now);
  try {
    const sun = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const wall = MeshBuilder.CreateBox('wall', {}, scene), robot = MeshBuilder.CreateBox('robot', {}, scene);
    const map = setupSunShadows({ sunLight: sun } as any, [wall, robot], 10, 256)!.getShadowMap()!;
    let refreshes = 0, drawnAt = NaN;
    map.resetRefreshCounter = () => { refreshes++; drawnAt = robot.position.x; };
    const frame = (ms = 1000 / 60) => { now += ms; scene.incrementRenderId(); scene.onBeforeRenderObservable.notifyObservers(scene); };
    for (let i = 0; i < 130; i++) frame(); // warm-up frames
    const drive = (frames: number) => { refreshes = 0; for (let i = 0; i < frames; i++) { robot.position.x += .01; frame(); } return refreshes; };
    assert.equal(drive(1), 1, 'the first move after a rest shows at once');
    frame(2000);
    const during = drive(60);
    assert.ok(during >= 4 && during <= 5, `${during} refreshes in a second of movement`);
    assert.notEqual(drawnAt, robot.position.x);
    refreshes = 0;
    frame(500); // the next frame of a resting board
    assert.equal(refreshes, 1, 'one more after the movement');
    assert.equal(drawnAt, robot.position.x, 'the shadow ends where the caster stands');
    for (let i = 0; i < 5; i++) frame(500);
    assert.equal(refreshes, 1);
    drive(3); refreshes = 0;
    wall.setEnabled(false); frame();
    assert.equal(refreshes, 1, 'hiding a caster does not wait');
    assert.equal(drawnAt, robot.position.x, 'and brings the pending move along');
    robot.position.x += .01; frame();
    assert.equal(refreshes, 1);
    sun.direction = new Vector3(1, -1, 0); frame();
    assert.equal(refreshes, 2, 'neither does the sun');
    scene.metadata = { alwaysAnimateWeather: true };
    assert.equal(drive(20), 20, 'the day demo keeps moving shadows smooth');
  } finally { scene.dispose(); engine.dispose(); }
});

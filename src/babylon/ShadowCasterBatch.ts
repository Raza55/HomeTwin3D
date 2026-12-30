import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Node } from '@babylonjs/core/node.js';
import type { Matrix } from '@babylonjs/core/Maths/math.vector.js';
import type { Geometry } from '@babylonjs/core/Meshes/geometry.js';

/** Sources whose full eligibility and world matrix are re-checked per frame (round-robin). */
const DEEP_CHECKS_PER_FRAME = 32;

type Snapshot = {
  mesh: Mesh; matrix: Matrix; material: Material | null; geometry: Geometry | null; orientation: number;
  backFaceCulling: boolean; cullBackFaces: boolean; alpha: number; transparencyMode: number | null;
};
type Batch = { proxy: Mesh; sources: Mesh[]; snapshots: Snapshot[] };

/** The current batches of each generator, for rebatchSunShadows(). */
const batchSets = new WeakMap<ShadowGenerator, { outdated(): boolean; dispose(): void }>();

/** Shadow-only batches: original meshes, picking, materials and animations stay intact. */
export function batchStaticSunShadows(generator: ShadowGenerator): (() => void) | undefined {
  const map = generator.getShadowMap();
  if (!map?.renderList) return;
  const scene = generator.getLight().getScene();
  const animated = new Set(scene.animationGroups.flatMap(g => g.targetedAnimations.map(a => a.target)));
  const groups = new Map<string, Mesh[]>();
  function eligible(mesh: AbstractMesh): mesh is Mesh {
    if (!(mesh instanceof Mesh) || mesh.skeleton || mesh.morphTargetManager || mesh.instances.length || mesh.hasThinInstances
      || mesh.isAnInstance || mesh.subMeshes?.length !== 1 || !mesh.isEnabled() || !mesh.isVisible || mesh.visibility !== 1
      || mesh.nonUniformScaling || mesh.bakedVertexAnimationManager || !mesh.isVerticesDataPresent(VertexBuffer.NormalKind)
      || mesh.getVertexBuffer(VertexBuffer.PositionKind)?.isUpdatable() || mesh.getVertexBuffer(VertexBuffer.NormalKind)?.isUpdatable()) return false;
    const mat = mesh.material;
    if (!(mat instanceof PBRMaterial || mat instanceof StandardMaterial) || mat.shadowDepthWrapper
      || mat.clipPlane || mat.clipPlane2 || mat.clipPlane3 || mat.clipPlane4 || mat.clipPlane5 || mat.clipPlane6
      || mat.fillMode !== Material.TriangleFillMode || mat.needAlphaTestingForMesh(mesh) || mat.needAlphaBlendingForMesh(mesh)) return false;
    for (let node: Node | null = mesh; node; node = node.parent) {
      const extras = node.metadata?.gltf?.extras;
      if (extras?.ha_id || extras?.ha_door || extras?.ha_room_door || extras?.ha_appliance || animated.has(node) || node.animations.length) return false;
    }
    return mesh.getTotalIndices() > 0 && mesh.getTotalIndices() % 3 === 0;
  }
  for (const mesh of map.renderList) {
    mesh.computeWorldMatrix(true);
    if (!eligible(mesh)) continue;
    const mat = mesh.material!;
    // Keep the exact GPU transformation. Baking world-space positions on the CPU
    // changes float rounding and can shift shadow edges even without simplification.
    const key = [mat.backFaceCulling, mat.cullBackFaces, mat.sideOrientation ?? mesh.sideOrientation,
      ...mesh.getWorldMatrix().m].join(':');
    const group = groups.get(key) ?? []; group.push(mesh); groups.set(key, group);
  }
  const batches: Batch[] = [];
  let dissolved = false;
  const looks = map.renderList.map(mesh => ({ mesh, material: mesh.material, alpha: mesh.material?.alpha }));
  for (const sources of groups.values()) {
    if (sources.length < 3) continue;
    const snapshots: Snapshot[] = sources.map(mesh => ({ mesh, matrix: mesh.getWorldMatrix().clone(), material: mesh.material,
      geometry: mesh.geometry, orientation: mesh.material!.sideOrientation ?? mesh.sideOrientation,
      backFaceCulling: mesh.material!.backFaceCulling, cullBackFaces: mesh.material!.cullBackFaces,
      alpha: mesh.material!.alpha, transparencyMode: mesh.material!.transparencyMode }));
    const vertices = sources.reduce((n, m) => n + m.getTotalVertices(), 0);
    const positions = new Float32Array(vertices * 3), normals = new Float32Array(vertices * 3);
    const indices = new Uint32Array(sources.reduce((n, m) => n + m.getTotalIndices(), 0));
    let vertexOffset = 0, indexOffset = 0;
    for (const mesh of sources) {
      const p = mesh.getVerticesData(VertexBuffer.PositionKind)!, n = mesh.getVerticesData(VertexBuffer.NormalKind)!;
      positions.set(p, vertexOffset * 3); normals.set(n, vertexOffset * 3);
      const sourceIndices = mesh.getIndices()!;
      for (let i = 0; i < sourceIndices.length; i++) indices[indexOffset++] = sourceIndices[i] + vertexOffset;
      vertexOffset += mesh.getTotalVertices();
    }
    const proxy = new Mesh(`sun-shadow-batch:${batches.length}`, scene);
    const data = new VertexData(); data.positions = positions; data.normals = normals; data.indices = indices; data.applyToMesh(proxy);
    const material = new StandardMaterial(`${proxy.name}:material`, scene);
    material.backFaceCulling = snapshots[0].backFaceCulling; material.cullBackFaces = snapshots[0].cullBackFaces;
    material.sideOrientation = snapshots[0].orientation;
    proxy.material = material; proxy.layerMask = 0; proxy.isVisible = false; proxy.isPickable = false; proxy.freezeWorldMatrix(snapshots[0].matrix);
    proxy.metadata = { shadowBatch: true };
    batches.push({ proxy, sources, snapshots });
  }
  // Cheap per-frame checks: cutaway/visibility changes, material swaps (textured or
  // sketch) and alpha changes must drop a batch on the very next frame.
  const cheapValid = (s: Snapshot) => {
    const mesh = s.mesh, mat = mesh.material;
    return !mesh.isDisposed() && mesh.isEnabled() && mesh.isVisible && mesh.visibility === 1
      && mesh.geometry === s.geometry && mat === s.material && mat !== null
      && mat.alpha === s.alpha && mat.transparencyMode === s.transparencyMode
      && (mat.sideOrientation ?? mesh.sideOrientation) === s.orientation
      && mat.backFaceCulling === s.backFaceCulling && mat.cullBackFaces === s.cullBackFaces;
  };
  // Full eligibility and world-matrix checks run round-robin over all sources.
  const deepValid = (s: Snapshot) => eligible(s.mesh) && s.mesh.computeWorldMatrix().equals(s.matrix);
  let deepChecks: Array<{ batch: Batch; snapshot: Snapshot }> = [], deepCursor = 0;
  const rebuildDeepChecks = () => {
    deepChecks = batches.flatMap(batch => batch.snapshots.map(snapshot => ({ batch, snapshot })));
    deepCursor = 0;
  };
  rebuildDeepChecks();
  const replace = new Map<Mesh, Mesh>();
  for (const batch of batches) for (const source of batch.sources) replace.set(source, batch.proxy);
  map.renderList = [...new Set(map.renderList.map(m => replace.get(m as Mesh) ?? m))];
  // Explicit render lists (notably glTF glass refraction) can ignore layer masks.
  // Proxies must be visible exclusively while this shadow target renders.
  const beforeBind = map.onBeforeBindObservable.add(() => batches.forEach(b => { b.proxy.isVisible = true; }));
  const afterUnbind = map.onAfterUnbindObservable.add(() => batches.forEach(b => { b.proxy.isVisible = false; }));
  // If a previously static object changes, fall back to its originals: visibility and
  // material changes on the next frame, transform or eligibility changes within a few.
  const observer = scene.onBeforeRenderObservable.add(() => {
    let invalid: Set<Batch> | null = null;
    for (const batch of batches) {
      for (const snapshot of batch.snapshots) {
        if (!cheapValid(snapshot)) { (invalid ??= new Set()).add(batch); break; }
      }
    }
    const deepCount = Math.min(DEEP_CHECKS_PER_FRAME, deepChecks.length);
    for (let k = 0; k < deepCount; k++) {
      if (deepCursor >= deepChecks.length) deepCursor = 0;
      const check = deepChecks[deepCursor++];
      if (invalid?.has(check.batch)) continue;
      if (!deepValid(check.snapshot)) (invalid ??= new Set()).add(check.batch);
    }
    if (!invalid) return;
    dissolved = true;
    for (let i = batches.length - 1; i >= 0; i--) {
      const batch = batches[i];
      if (!invalid.has(batch)) continue;
      const index = map.renderList?.indexOf(batch.proxy) ?? -1;
      if (index >= 0) map.renderList!.splice(index, 1, ...batch.sources.filter(m => !m.isDisposed()));
      batch.proxy.dispose(false, true); batches.splice(i, 1); map.resetRefreshCounter();
    }
    rebuildDeepChecks();
  });
  const dispose = () => {
    scene.onBeforeRenderObservable.remove(observer);
    map.onDisposeObservable.remove(mapDisposed);
    map.onBeforeBindObservable.remove(beforeBind); map.onAfterUnbindObservable.remove(afterUnbind);
    for (const batch of batches) {
      const index = map.renderList?.indexOf(batch.proxy) ?? -1;
      if (index >= 0) map.renderList!.splice(index, 1, ...batch.sources.filter(m => !m.isDisposed()));
      batch.proxy.dispose(false, true);
    }
    batches.length = 0; deepChecks = [];
  };
  const mapDisposed = map.onDisposeObservable.addOnce(dispose);
  // A swap that just happened has not dissolved anything yet, hence the look at the materials.
  batchSets.set(generator, { dispose, outdated: () => dissolved || looks.some(({ mesh, material, alpha }) => mesh.material !== material || material?.alpha !== alpha) });
  return dispose;
}

/**
 * Merges the static casters again after a swap of their materials (textured or sketch)
 * dissolved the batches. Does nothing while the last merge still stands, because merging
 * copies the vertices of every caster.
 */
export function rebatchSunShadows(generator: ShadowGenerator): void {
  const current = batchSets.get(generator);
  if (!current?.outdated()) return;
  current.dispose();
  batchStaticSunShadows(generator);
  generator.getShadowMap()?.resetRefreshCounter();
}

import { Constants } from '@babylonjs/core/Engines/constants.js';
import type { PointLight } from '@babylonjs/core/Lights/pointLight.js';
import type { SpotLight } from '@babylonjs/core/Lights/spotLight.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import type { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh.js';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { FloorplanEmitter } from '../types';

/**
 * Visible light around strong lamps. Ceiling fixtures emit downwards, so the board's
 * view from above only ever showed their dark back: at full brightness the surfaces
 * below clip to white, but the lamp itself never looked like the source. Every
 * ceiling emitter (each spot of a multi-spot fixture) and bulb gets a soft additive
 * halo that the fixture and walls still occlude.
 *
 * All halos are instances of one plane: one draw call and one small texture, and
 * they never take part in lighting, shadows, picking or the glow pass.
 */

const TEXTURE_SIZE = 64;
/** Halo diameter in metres: base plus a part growing with the emitter's luminous flux. */
const BASE_SIZE = .5;
const FLUX_SIZE = .9;
/** Flux at which a halo reaches its full size and strength. */
const FULL_FLUX = 1800;
const MIN_STRENGTH = .45;
const MAX_STRENGTH = .85;

const sources = new WeakMap<Scene, Mesh>();

function haloSource(scene: Scene): Mesh {
  const existing = sources.get(scene);
  if (existing && !existing.isDisposed()) return existing;
  const data = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4), center = (TEXTURE_SIZE - 1) / 2;
  for (let y = 0, k = 0; y < TEXTURE_SIZE; y++) for (let x = 0; x < TEXTURE_SIZE; x++, k += 4) {
    const edge = Math.max(0, 1 - Math.hypot(x - center, y - center) / center);
    // Bright core with a wide, soft skirt that ends exactly at zero.
    const value = Math.round(255 * Math.min(1, .55 * edge ** 2 + .6 * edge ** 6));
    data[k] = data[k + 1] = data[k + 2] = value;
    data[k + 3] = 255;
  }
  const texture = RawTexture.CreateRGBATexture(data, TEXTURE_SIZE, TEXTURE_SIZE, scene, false, false, Constants.TEXTURE_BILINEAR_SAMPLINGMODE);
  const material = new StandardMaterial('lamp-halo', scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.diffuseTexture = texture;
  material.transparencyMode = Material.MATERIAL_ALPHABLEND;
  material.alphaMode = Constants.ALPHA_ONEONE;
  material.disableDepthWrite = true;
  material.backFaceCulling = false;
  material.fogEnabled = false; // Added light: fog would turn the transparent edge into a visible square.
  const mesh = CreatePlane('lamp-halo', { size: 1 }, scene);
  mesh.material = material;
  mesh.isVisible = false; // Only the instances are drawn.
  mesh.isPickable = false;
  mesh.metadata = { lampHalo: true };
  mesh.registerInstancedBuffer('color', 4);
  mesh.instancedBuffers.color = new Color4(0, 0, 0, 1);
  sources.set(scene, mesh);
  return mesh;
}

export function hasVisibleLampHalo(scene: Scene): boolean {
  return !!sources.get(scene)?.instances.some(halo => halo.isEnabled());
}

/** The lamp can hang below a scaled model root; the halo itself has no parent. */
function placeHalo(halo: InstancedMesh, lamp: PointLight | SpotLight): void {
  lamp.computeTransformedInformation();
  halo.position.copyFrom(lamp.getAbsolutePosition());
}

export function createLampHalo(scene: Scene, lamp: PointLight | SpotLight, source: FloorplanEmitter, scale: number): InstancedMesh {
  const halo = haloSource(scene).createInstance(`lamp-halo:${lamp.name}`);
  const flux = Math.sqrt(Math.min(1, source.lumens / FULL_FLUX));
  halo.metadata = { lampHalo: true };
  halo.isPickable = false;
  halo.billboardMode = 7; // TransformNode.BILLBOARDMODE_ALL
  placeHalo(halo, lamp);
  halo.scaling.setAll((BASE_SIZE + FLUX_SIZE * flux) * scale);
  halo.instancedBuffers.color = new Color4(0, 0, 0, 1);
  halo.setEnabled(false);
  lamp.onDisposeObservable.addOnce(() => halo.dispose());
  return halo;
}

/** `factor` is the lamp's brightness 0..1; the halo grows faster than linear, so strong light stands out. */
export function updateLampHalo(halo: InstancedMesh, lamp: PointLight | SpotLight, source: FloorplanEmitter, color: Color3, factor: number): void {
  const enabled = factor > 0;
  if (enabled) {
    const flux = Math.sqrt(Math.min(1, source.lumens / FULL_FLUX));
    const strength = (MIN_STRENGTH + (MAX_STRENGTH - MIN_STRENGTH) * flux) * factor ** 1.5;
    (halo.instancedBuffers.color as Color4).set(color.r * strength, color.g * strength, color.b * strength, 1);
    placeHalo(halo, lamp);
  }
  if (halo.isEnabled(false) !== enabled) halo.setEnabled(enabled);
}

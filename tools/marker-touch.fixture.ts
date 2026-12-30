import { ArcRotateCamera, Engine, MeshBuilder, Scene, Vector3 } from '@babylonjs/core';
import { getMarkerLayer } from '../src/babylon/MarkerLayer';

/**
 * Two map markers drawn by WebGL over a real camera. The runner sends real touches and
 * compares what the camera, the marker and the scene got (see run-marker-react-tests.mjs).
 */
const canvas = document.querySelector('canvas')!;
const engine = new Engine(canvas, false), scene = new Scene(engine);
const camera = new ArcRotateCamera('camera', 0, .5, 22, Vector3.Zero(), scene);
camera.inputs.clear(); camera.inputs.addPointers(); camera.attachControl(canvas, true);
camera.pinchPrecision = 200; camera.lowerRadiusLimit = 4; camera.upperRadiusLimit = 60;
// The object below the markers: the scene presses it on pointerdown, as the dashboard does.
MeshBuilder.CreateGround('floor', { width: 40, height: 40 }, scene);

const seen = { clicks: 0, actions: 0, cancels: 0, downs: 0, taps: 0 };
let press: { x: number; y: number } | null = null, handled = true;
scene.onPointerDown = event => { seen.downs++; press = { x: event.clientX, y: event.clientY }; };
scene.onPointerMove = event => { if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) press = null; };
scene.onPointerUp = () => { if (press) seen.taps++; press = null; };

const button = (label: string) => {
  const element = document.createElement('button');
  element.textContent = label;
  element.style.cssText = 'position:fixed;width:36px;height:36px;padding:0;border:0;border-radius:18px;background:#246;color:#fff';
  element.addEventListener('click', () => { seen.clicks++; });
  element.addEventListener('pointercancel', () => { seen.cancels++; });
  document.body.append(element);
  return element;
};
const lamp = button('L'), door = button('D');
const markers = getMarkerLayer(scene).add([
  { id: 'lamp', element: () => lamp, anchor: out => out.set(0, 0, -4), display: 'grid', primaryAction: () => { seen.actions++; return handled; } },
  { id: 'door', element: () => door, anchor: out => out.set(0, 0, 4), display: 'grid' },
]);
engine.runRenderLoop(() => scene.render());

const degrees = (radians: number) => +(radians * 180 / Math.PI).toFixed(1);
export const place = (id: string) => { const { x, y, visible } = markers.placement(id)!; return { x, y, visible }; };
export const reset = (actionHandled = true) => {
  camera.alpha = 0; camera.beta = .5; camera.radius = 22; camera.target.setAll(0);
  camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = camera.inertialPanningX = camera.inertialPanningY = 0;
  Object.assign(seen, { clicks: 0, actions: 0, cancels: 0, downs: 0, taps: 0 });
  handled = actionHandled;
};
export const result = () => ({
  ...seen, turned: degrees(camera.alpha), tilted: degrees(camera.beta - .5), zoom: +(22 / camera.radius).toFixed(2),
  // Both elements are back off screen and in their normal look once nothing touches them.
  resting: [lamp, door].every(element => element.dataset.mapMarker === 'proxy' && element.getBoundingClientRect().right < 0),
});

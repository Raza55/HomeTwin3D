import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import { EngineStore } from '@babylonjs/core/Engines/engineStore.js';
import { HashRouter } from 'react-router';
import App from '../src/App';
import { ha } from './phone-pages.fixture';
import { saveModel } from '../src/services/storageApi';
import '../src/App.css';
import '../src/kiosk.css';
import '../src/uiScale.css';

/** The whole app with the public demo model on the synthetic Home Assistant of the phone pages. */
export * from './phone-pages.fixture';

const LAMP = 'light.example_lamp';

export async function prepare() {
  ha.states.push({ entity_id: LAMP, state: 'off', attributes: { friendly_name: 'Lampe', brightness: null, supported_color_modes: ['hs'] } });
  await saveModel(await (await fetch('/model.glb')).blob());
  localStorage.setItem('config', JSON.stringify({
    location: { latitude: 0, longitude: 0 }, onboarding: { completed: true },
    lights: [{ entityId: LAMP, label: 'Lampe', type: 'rgb', shape: 'sphere', position: { x: 0, y: 0, z: 2 } }],
  }));
  localStorage.setItem('calendar.prefs', JSON.stringify({ regions: [], setupDone: true }));
  localStorage.setItem('shopping.selected', JSON.stringify('todo.groceries'));
  localStorage.setItem('settings', JSON.stringify({
    connection: { mode: 'live', haSettings: { url: 'ha.example', port: 8123, token: 'test' } },
    environment: { weatherEnabled: false }, misc: { language: 'de-DE' },
  }));
}

export const breakModel = () => saveModel(new Blob(['no model']));
export function asWallTablet() {
  const settings = JSON.parse(localStorage.getItem('settings')!);
  localStorage.setItem('settings', JSON.stringify({ ...settings, appearance: { kioskMode: 'on' } }));
}

export function start(strict = false) {
  document.body.innerHTML = '<div id="root"></div>';
  const app = <HashRouter><App /></HashRouter>;
  createRoot(document.getElementById('root')!).render(strict ? <StrictMode>{app}</StrictMode> : app);
}

const scene = () => EngineStore.LastCreatedScene!;
const orbit = () => scene().activeCamera as ArcRotateCamera;
let drawn = 0;
export const frames = () => drawn;
/** The model is loaded and Home Assistant answered; counts the frames from then on. */
export function ready() {
  if (document.querySelector('.model-load-overlay, .editor-load-state, .app-loading') || !EngineStore.LastCreatedScene || !scene().meshes.length) return false;
  if (!location.hash.includes('editor') && !document.querySelector('.dashboard-marker-filter')) return false;
  if (!drawn) scene().onAfterRenderObservable.add(() => { drawn++; });
  return drawn > 2;
}
export const camera = () => ({ alpha: orbit().alpha, beta: orbit().beta, radius: orbit().radius });
export const turn = (angle: number) => { orbit().alpha += angle; };
let last = 0, way = 0, changedAt = 0;
export function recordTurn() {
  last = orbit().alpha; way = 0; changedAt = 0;
  scene().onAfterRenderObservable.add(() => { const step = Math.abs(orbit().alpha - last); if (step) { way += step; last += orbit().alpha - last; changedAt = performance.now(); } });
}
export const travelled = () => way;
export const still = () => changedAt > 0 && performance.now() - changedAt > 500;
export const loseGraphics = () => { (scene().getEngine() as Engine)._gl.getExtension('WEBGL_lose_context')!.loseContext(); };
export const useUpReloads = () => { sessionStorage.setItem('hometwin.contextLoss', JSON.stringify({ lost: 3, restored: 0, reloads: [3, 2, 1].map(minutes => Date.now() - minutes * 60_000) })); };

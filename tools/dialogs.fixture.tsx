// Mounts single dialogs and hooks for tools/run-dialog-tests.mjs (no 3D scene, invented values).
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { MemoryRouter, Route, Routes } from 'react-router';
import { FreeCamera, NullEngine, Scene, Vector3 } from '@babylonjs/core';
// As in the app: the component styles load after this one.
import '../src/uiScale.css';
import DisplayModal from '../src/components/DisplayModal';
import SettingsModal from '../src/components/SettingsModal';
import LightModal from '../src/components/LightModal';
import LightClusterControls from '../src/components/LightClusterControls';
import LightQuickControls from '../src/components/LightQuickControls';
import HueSyncControls from '../src/components/HueSyncControls';
import ITMarkers from '../src/components/ITMarkers';
import FanMarkers from '../src/components/FanMarkers';
import EchoMarkers from '../src/components/EchoMarkers';
import '../src/components/DoorMarkers.css';
import '../src/components/ApplianceMarkers.css';
import '../src/pages/Dashboard/Dashboard.css';
import { getMarkerLayer } from '../src/babylon/MarkerLayer';
import translations from '../src/i18n/translations.json';
import { useImmichPictures } from '../src/components/Calendar/ImmichPictures';
import { CameraControlsProvider } from '../src/contexts/CameraControlsContext';
import { DemoModeProvider } from '../src/contexts/DemoModeContext';
import { LanguageProvider } from '../src/contexts/LanguageContext';
import { ThemeProvider } from '../src/contexts/ThemeContext';
import { monthPicture } from '../src/services/calendar/monthPictures';
import { CommandError, HAConnection, forgetRejectedLogin } from '../src/services/haWebSocket';
import { HUE_SYNC_AREA, HUE_SYNC_AREA_NAME, HUE_SYNC_MEMBERS, HUE_SYNC_SWITCH } from '../src/services/hueSync';
import { applyUiScale } from '../src/services/uiScale';
import { getSettings, updateSettings } from '../src/services/settingsStore';
import { saveModel, getModel } from '../src/services/storageApi';
import type { HAState } from '../src/types';

let root: Root | null = null;
function render(element: React.ReactNode) {
  root ??= createRoot(document.body.appendChild(document.createElement('div')));
  root.render(element);
}
export function clear() { root?.unmount(); root = null; }

/* ── Thermostat in the display dialog ── */

const ID = 'climate.test_thermostat';
export const sent: Array<[string, unknown]> = [];
let refuse = false;
export function refuseCommands(value: boolean) { refuse = value; sent.length = 0; }
const command = (name: string) => async (_id: string, value: unknown) => {
  sent.push([name, value]);
  await new Promise(resolve => setTimeout(resolve, 20));
  if (refuse) throw new Error('refused');
};
const setTemperature = command('temperature'), setMode = command('mode'), nothing = async () => {};
export function thermostat(state: string, attributes: HAState['attributes']) {
  flushSync(() => render(<DisplayModal visible onClose={() => {}} states={{ [ID]: { entity_id: ID, state, attributes } }}
    display={{ id: 'display', label: 'Thermostat', sources: [{ entityId: ID }] } as never}
    onSetTemperature={setTemperature} onSetHvacMode={setMode} onMediaTurnOn={nothing} onMediaTurnOff={nothing} onMediaPlayPause={nothing}
    onMediaStop={nothing} onMediaSetVolume={nothing} onMediaSelectSource={nothing} onToggle={nothing} />));
}

/* ── Immich pictures ── */

function Pictures() {
  const { error, reload } = useImmichPictures(true, 10);
  return <button id="reload" data-error={error} onClick={reload}>reload</button>;
}
export function pictures() {
  updateSettings('connection', { mode: 'live', haSettings: { url: 'ha.invalid', port: 8123, token: 'test-only' } });
  render(<Pictures />);
}
/** The page's own connection is refused by Home Assistant, as after a reload with a revoked token. */
export function rejectLogin() {
  const { WebSocket: original } = window;
  class Refusing {
    static OPEN = 1; readyState = 1; onmessage?: (event: { data: string }) => void;
    constructor() { this.answer('auth_required'); }
    answer(type: string) { queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ type }) })); }
    send() { this.answer('auth_invalid'); }
    close() {}
  }
  Object.assign(window, { WebSocket: Refusing });
  return new Promise<void>(resolve => {
    const connection = new HAConnection(getSettings().connection.haSettings, { onStatusChanged: status => {
      if (status === 'auth_error') { connection.dispose(); Object.assign(window, { WebSocket: original }); resolve(); }
    } });
    connection.connect();
  });
}
export { forgetRejectedLogin };

/* ── Reset in the settings ── */

export async function prepareBrowser() {
  updateSettings('connection', { mode: 'live', haSettings: { url: 'ha.invalid', port: 8123, token: 'test-only' } });
  localStorage.setItem('config', JSON.stringify({ location: { latitude: 0, longitude: 0 }, lights: [], onboarding: { completed: true } }));
  localStorage.setItem('shopping.items.local', JSON.stringify([{ uid: '1', summary: 'Example', status: 'needs_action' }]));
  localStorage.setItem('calendar.learned', '[]');
  localStorage.setItem('hometwin:installation', JSON.stringify({ calendarStudent: 'Example' }));
  await saveModel(new Blob(['MODEL']));
  await monthPicture(1, new Blob(['PICTURE']));
}
export const token = () => getSettings().connection.haSettings.token;
export const model = () => getModel();

export function settings() {
  const noop = () => {};
  const props = {
    open: true, onClose: noop, sliderValue: 0, scrubberTime: '12:00', sunLiveMode: true, northOffset: 0, edgeWidth: 3, edgeMode: 'enhanced',
    groundGrid: false, weatherEnabled: false, perspective: true, parkMinBrightness: 0, wildlifeEnabled: false,
    cameraSensitivity: { rotate: 100, tilt: 100, zoom: 100, pan: 100 }, sunShadowRes: 512, pointShadowRes: 256, showTextures: true,
    sketchColor: '#ffffff', sketchSpecular: 0.1, haSettings: { url: 'ha.invalid', port: 8123, token: 'test-only' }, onHASettingsSave: noop,
    haStatus: 'disconnected', modelStatus: 'ready', onReloadModel: noop, onSliderChange: noop, onLiveClick: noop, onNorthOffsetChange: noop,
  };
  render(<ThemeProvider><LanguageProvider><DemoModeProvider><CameraControlsProvider><MemoryRouter>
    <Routes>
      <Route path="/" element={<SettingsModal {...props as never} />} />
      <Route path="/onboarding" element={<p id="onboarding">onboarding</p>} />
    </Routes>
  </MemoryRouter></CameraControlsProvider></DemoModeProvider></LanguageProvider></ThemeProvider>);
}

/* ── Light dialog and device popups ── */

const lookup = translations['de-DE'] as Record<string, string>;
export const text = (key: string) => lookup[key] ?? key;
/** Every command a popup sent: name or service, entity id and values. */
export const commands: unknown[][] = [];
let failure: Error | null = null;
export function failWith(error: { reason: string; message: string }) {
  commands.length = 0;
  failure = new CommandError(error.reason as 'timeout', error.message);
}
const record = (...name: string[]) => async (...args: unknown[]) => { commands.push([...name, ...args.filter(arg => arg !== undefined)]); if (failure) throw failure; };
const entity = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes }) as HAState;

export function lightDialog(entityId: string, state: string | null, attributes: Record<string, unknown> = {}) {
  flushSync(() => render(<LightModal visible entityId={entityId} label="Example lamp" state={state === null ? null : entity(entityId, state, attributes)} onClose={() => {}}
    onToggle={record('toggle')} onBrightness={record('brightness')} onColorTemp={record('kelvin')} onColor={record('color')} onWhiteChannel={record('white')}
    onEffect={record('effect')} onActivateScene={record('scene')} sceneOptions={[{ entityId: 'scene.example', label: 'Example' }] as never} />));
}

const popupProps = { connected: true, anchor: { x: 20, y: 20, pinned: true }, onClose: () => {}, onPin: () => {}, onEnter: () => {}, onLeave: () => {} };
export function lampGroup(members: Array<[string, Record<string, unknown>?]>) {
  flushSync(() => render(<LightClusterControls key={members.length} {...popupProps} label="Example group" onMore={record('more')} onCommand={record()}
    members={members.map(([state, attributes], i) => ({ entityId: `light.test_${i + 1}`, label: `Spot ${i + 1}`, state: state === 'missing' ? null : entity(`light.test_${i + 1}`, state, attributes) }))} />));
}
export function lamp(attributes: Record<string, unknown>) {
  flushSync(() => render(<LightQuickControls {...popupProps} label="Example lamp" state={entity('light.test', 'on', attributes)} onMore={() => {}} onCommand={record()} />));
}
/** Looks ready but finds no states when a command starts, so every command is refused with a text of the app. */
export function syncZone() {
  const states = Object.fromEntries([[HUE_SYNC_SWITCH, 'off'], [HUE_SYNC_AREA, HUE_SYNC_AREA_NAME], ...HUE_SYNC_MEMBERS.map(id => [id, 'on'])].map(([id, state]) => [id, entity(id, state)]));
  const connection = { isConnected: true, callService: record() } as never;
  flushSync(() => render(<LightQuickControls {...popupProps} label="Example lamp" state={entity('light.test', 'on', { supported_color_modes: ['hs'] })} onMore={() => {}} onCommand={record()}
    syncControls={<HueSyncControls states={states} connected getConnection={() => connection} getStates={() => ({})} onContinue={() => {}} />} />));
}

let scene: Scene | null = null;
/** Popups follow their marker, so they need a camera that has drawn once. */
function onPlan(element: (scene: Scene) => React.ReactNode) {
  if (!scene) {
    scene = new Scene(new NullEngine({ renderWidth: innerWidth, renderHeight: innerHeight, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 1 }));
    new FreeCamera('camera', new Vector3(0, 0, -10), scene).setTarget(Vector3.Zero());
  }
  flushSync(() => render(element(scene!)));
  scene.render();
}
const placed = { label: 'Example', room: 'Room', position: { x: 0, y: 0, z: 0 }, size: { width: 1, height: 1, depth: 1 }, rotationY: 0 };
const planWith = (object: object) => ({ lights: [], model: { scale: 1, floorplan: { objects: [{ id: 'example', ...placed, ...object }] } } }) as never;

const itPlan = planWith({ domain: 'sensor', entityId: '', it: { kind: 'pc', devices: [{ id: 'pc', label: 'Example PC', kind: 'pc', statusMode: 'power', statusEntityId: 'binary_sensor.example', metrics: [], actions: [
  { id: 'power', label: 'Hauptschalter', kind: 'toggle', entityId: 'switch.example' }, { id: 'sleep', label: 'Schlafen', kind: 'button', entityId: 'button.sleep' }] }] } });
export function computerPopup(running: string, plug: string) {
  const states = Object.fromEntries([['binary_sensor.example', running], ['switch.example', plug], ['button.sleep', 'unknown']].map(([id, state]) => [id, entity(id, state)]));
  onPlan(scene => <ITMarkers scene={scene} config={itPlan} states={states} connected open="example" onOpen={() => {}} onSave={() => {}} onCommand={record()} />);
}
export const longPress = () => getMarkerLayer(scene!).markers()[0].spec.primaryAction?.();
export function fan() {
  const states = { 'fan.balcony': entity('fan.balcony', 'on', { percentage: 40, supported_features: 1 }) };
  onPlan(scene => <FanMarkers scene={scene} config={fanPlan} states={states} connected open="example" onOpen={() => {}} onAssign={() => {}} onCommand={record()} />);
}
export function speaker() {
  const states = { 'media_player.test_tv': entity('media_player.test_tv', 'playing', { volume_level: .4, supported_features: 0xffff }) };
  onPlan(scene => <EchoMarkers scene={scene} config={speakerPlan} states={states} connected open="example" onOpen={() => {}} onAssign={() => {}} onCommand={record()} />);
}
const fanPlan = planWith({ domain: 'fan', entityId: 'fan.balcony' }), speakerPlan = planWith({ domain: 'media_player', entityId: 'media_player.test_tv', echo: { kind: 'dot' } });

/** Only the markup that src/uiScale.css sizes; the components need a model. */
export function otherTouchTargets() {
  flushSync(() => render(<>
    <div className="door-popup" style={{ visibility: 'visible' }}><button className="door-reassign">Neu zuordnen</button></div>
    <div className="appliance-popup"><details><summary>Entitäten</summary></details></div>
    <div className="walkthrough-controls"><div className="walkthrough-buttons">{['←', '↑', '↓', '→', '−', '+', '×'].map(icon => <button key={icon}>{icon}</button>)}</div></div>
  </>));
}
export { applyUiScale };

import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { MeshBuilder, NullEngine, Scene } from '@babylonjs/core';
import EnergyFlowView from '../src/components/EnergyFlow/EnergyFlowView';
import BlindQuickControls from '../src/components/BlindQuickControls';
import BatteryWarningMarkers from '../src/components/BatteryWarningMarkers';
import ApplianceControls from '../src/components/ApplianceControls';
import { LanguageProvider } from '../src/contexts/LanguageContext';
import { setActiveHAConnection, type HALike } from '../src/services/haWebSocket';
import { invalidateRegistries } from '../src/services/haRegistry';
import type { AppConfig, HAState } from '../src/types';

const host = document.createElement('div'); document.body.append(host);
const root = createRoot(host);
const scene = new Scene(new NullEngine());
MeshBuilder.CreateBox('room', { size: 4 }, scene);

const state = (id: string, value: string, attributes = {}): HAState => ({ entity_id: id, state: value, attributes });
const states: Record<string, HAState> = Object.fromEntries([
  state('sensor.plug_tv_watt', '100', { unit_of_measurement: 'W', device_class: 'power' }),
  state('sensor.example_lamp_power', '300', { unit_of_measurement: 'W', device_class: 'power' }),
  state('cover.a', 'open', { supported_features: 15, current_position: 100 }),
  state('cover.b', 'open', { supported_features: 15, current_position: 100 }),
  state('binary_sensor.door', 'off'),
  state('sensor.battery', '5', { unit_of_measurement: '%', device_class: 'battery' }),
  state('sensor.washer', 'off'),
  state('select.washer_program', 'cotton', { options: ['cotton'] }),
].map(s => [s.entity_id, s]));
const lists: Record<string, unknown[]> = {
  'config/area_registry/list': [{ area_id: 'den', name: 'Den' }],
  'config/device_registry/list': [{ id: 'tv', name: 'Screen', area_id: 'den' }, { id: 'lamp', name: 'Licht Den', area_id: 'den' }],
  'config/entity_registry/list': [
    { entity_id: 'sensor.plug_tv_energy', device_id: 'tv' }, { entity_id: 'sensor.plug_tv_watt', device_id: 'tv' },
    { entity_id: 'sensor.example_lamp_energy', device_id: 'lamp' }, { entity_id: 'sensor.example_lamp_power', device_id: 'lamp' },
    { entity_id: 'cover.a', area_id: 'den' }, { entity_id: 'cover.b', area_id: 'den' },
    { entity_id: 'binary_sensor.door', device_id: 'door' }, { entity_id: 'sensor.battery', device_id: 'door' },
    { entity_id: 'sensor.washer', device_id: 'washer' }, { entity_id: 'select.washer_program', device_id: 'washer', original_name: 'Program uid' },
  ],
};

const sent: string[] = [];
/** Statistics requests wait for `answer`; everything else is answered at once. */
let waiting: { resolve: (value: unknown) => void; reject: (error: Error) => void }[] = [];
const connection: HALike = {
  isConnected: true, callService: async () => {}, forceReconnect() {}, dispose() {},
  async request(message) {
    const type = String(message.type);
    sent.push(type);
    if (lists[type]) return lists[type];
    if (type === 'get_states') return Object.values(states);
    if (type === 'energy/get_prefs') return { device_consumption: ['sensor.plug_tv_energy', 'sensor.example_lamp_energy'].map(stat_consumption => ({ stat_consumption })) };
    if (type === 'recorder/statistics_during_period') return new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    return {};
  },
};
setActiveHAConnection(connection);

const object = (id: string, entityId: string, extra = {}) => ({ id, label: id, entityId, domain: entityId.split('.')[0], position: { x: 0, y: 1, z: 0 }, size: { width: 1, height: 1, depth: 1 }, rotationY: 0, ...extra });
const config = {
  lights: [], blinds: [{ id: 'left', label: 'Left', entityId: 'cover.a' }, { id: 'right', label: 'Right', entityId: 'cover.b' }],
  model: { scale: 1, floorplan: { objects: [object('contact', 'binary_sensor.door')] } },
} as unknown as AppConfig;
const render = (element: React.ReactNode) => flushSync(() => root.render(<LanguageProvider>{element}</LanguageProvider>));
const noop = async () => {};

export const requests = () => sent.splice(0);
export const pending = () => waiting.length;
/** Answers the waiting statistics requests: kWh per consumer, or null for a failure. */
export function answer(values: Record<string, number> | null) {
  const open = waiting; waiting = [];
  for (const request of open) {
    if (values) request.resolve(Object.fromEntries(Object.entries(values).map(([id, change]) => [id, [{ change }]])));
    else request.reject(new Error('Timeout'));
  }
}
export function showEnergy() {
  const now = () => states;
  const none = () => [];
  const nowhere = () => null;
  render(<EnergyFlowView scene={scene} config={config} connection={connection} states={now} displays={none} lampPoint={nowhere} onClose={() => {}} />);
}
export const showBlind = (id: string | null, known = states) => render(<BlindQuickControls visible={!!id} entityId={id} label="Blind" state={id ? known[id] ?? null : null} states={known} config={config}
  connected={true} anchor={null} onClose={() => {}} onOpenCover={noop} onCloseCover={noop} onStopCover={noop} onSetPosition={noop} />);
export const showBattery = (connected: boolean) => render(<BatteryWarningMarkers scene={scene} config={config} states={states} connected={connected} />);
export const showWasher = () => render(<ApplianceControls appliance={{ kind: 'washer' } as never} entityId="sensor.washer" states={states} connected={true} running={false} />);
export const clear = () => render(null);
export const reconnect = () => invalidateRegistries(connection);

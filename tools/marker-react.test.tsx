import { Profiler, StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { MeshBuilder, NullEngine, Quaternion, Scene, TransformNode } from '@babylonjs/core';
import { isEntityStateWatched, notifyEntityStates, useEntityStatesVersion } from '../src/services/entityStateSignal';
import { HUE_SYNC_AREA, HUE_SYNC_AREA_NAME, HUE_SYNC_MEMBERS, HUE_SYNC_SWITCH } from '../src/services/hueSync';
import LightClusterMarkers from '../src/components/LightClusterMarkers';
import BlindMarkers from '../src/components/BlindMarkers';
import WaterLeakMarkers from '../src/components/WaterLeakMarkers';
import ApplianceMarkers from '../src/components/ApplianceMarkers';
import TVDialControl from '../src/components/TVDialControl';
import BlindQuickControls from '../src/components/BlindQuickControls';
import DisplayModal from '../src/components/DisplayModal';
import LightQuickControls from '../src/components/LightQuickControls';
import LightClusterControls from '../src/components/LightClusterControls';
import { BoardTouch, type PopupControl } from '../src/components/DayDemo/boardTouch';
import { LanguageProvider } from '../src/contexts/LanguageContext';
import { getSetting, updateSettings, type LanguageCode } from '../src/services/settingsStore';
import DoorStatus from '../src/components/DoorStatus';
import { TV_DIAL_AUTOMATION } from '../src/services/tvDial';
import { LIVING_ROOM_TV } from '../src/services/tvMedia';
import { installationEntity } from '../src/services/installationConfig';
import { WATER_LEAK_SENSORS } from '../src/services/waterLeak';
import type { AppConfig, HAState } from '../src/types';

const check = (value: unknown, message: string) => { if (!value) throw new Error(message); };
const settle = () => new Promise(resolve => setTimeout(resolve, 30));

export async function runMarkerTests() {
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  const engine = new NullEngine(); const scene = new Scene(engine);
  let renders = 0;
  function Probe({ ids }: { ids?: string[] }) {
    useEntityStatesVersion(ids); renders++; return null;
  }
  const render = (element: React.ReactNode) => flushSync(() => root.render(element));
  const signal = async (id?: string) => { notifyEntityStates(id); await settle(); };
  const state = (id: string, value: string, attributes = {}): HAState => ({ entity_id: id, state: value, attributes });
  try {
    render(<StrictMode><Probe ids={['sensor.first']} /><Probe ids={['sensor.first']} /></StrictMode>);
    check(isEntityStateWatched('sensor.first'), 'StrictMode subscriptions must register interests');
    const before = renders;
    await signal('sensor.unrelated');
    check(renders === before, 'unrelated events must not render scoped consumers');
    await signal('sensor.first');
    check(renders > before, 'relevant updates must render');
    render(<StrictMode><Probe ids={['sensor.first']} /></StrictMode>);
    check(isEntityStateWatched('sensor.first'), 'removing one consumer must preserve the other interest');
    render(<StrictMode><Probe ids={['sensor.second']} /></StrictMode>);
    check(!isEntityStateWatched('sensor.first') && isEntityStateWatched('sensor.second'), 'reassignment must replace interests');
    const reassigned = renders;
    await signal('sensor.first');
    check(renders === reassigned, 'old assignment must stop rendering');
    await signal('sensor.second');
    check(renders > reassigned, 'initially missing/new entities must still update');
    const broadcast = renders;
    await signal();
    check(renders > broadcast, 'broadcast refresh must remain supported');

    const id = HUE_SYNC_MEMBERS[0];
    const light = { entityId: id, label: 'Test lamp', position: { x: 0, y: 0, z: 0 } };
    let groupLookups = 0;
    const lights = new Proxy([light], { get(target, property, receiver) {
      if (property === 'find') groupLookups++;
      return Reflect.get(target, property, receiver);
    } });
    let config = { lights, blinds: [], model: { scale: 1, floorplan: { objects: [] } } } as unknown as AppConfig;
    const icon = MeshBuilder.CreateBox('test-icon', {}, scene);
    const meshes: any = { [id]: { touchIconMesh: icon, bulb: icon } };
    const states: Record<string, HAState> = { [id]: state(id, 'on', { rgb_color: [255, 0, 0] }) };
    let commits = 0;
    const showLights = () => render(<Profiler id="lights" onRender={() => commits++}><LightClusterMarkers scene={scene} config={config} meshes={meshes} states={states} onOpen={() => {}} onLeave={() => {}} /></Profiler>);
    showLights();
    check(!isEntityStateWatched('sensor.second'), 'unmounted consumers must release interests');
    check(host.querySelectorAll('button').length === 1, 'single light with icon must remain visible');
    const initialLookups = groupLookups;
    check(initialLookups > 0, 'initial grouping must run');
    const lightCommits = commits;
    await signal('cover.unrelated');
    check(commits === lightCommits, 'cover events must not rerender light markers');
    states[HUE_SYNC_SWITCH] = state(HUE_SYNC_SWITCH, 'on');
    states[HUE_SYNC_AREA] = state(HUE_SYNC_AREA, HUE_SYNC_AREA_NAME);
    await signal(HUE_SYNC_AREA);
    check(host.querySelector('.hue-sync-locked'), 'Hue Sync area must update the lock');
    states[id] = state(id, 'unavailable'); await signal(id);
    check(!host.querySelector('.hue-sync-locked'), 'unavailable lights must update lock state');
    states[id] = state(id, 'on', { rgb_color: [0, 255, 0] });
    states[HUE_SYNC_SWITCH] = state(HUE_SYNC_SWITCH, 'off'); await signal(HUE_SYNC_SWITCH);
    check(host.querySelector('button')?.style.color === 'rgb(0, 255, 0)', 'unlock must restore latest light color');
    check(groupLookups === initialLookups, 'HA state updates must reuse calculated light groups');
    delete meshes[id].touchIconMesh; showLights();
    check(host.querySelectorAll('button').length === 0, 'in-place icon removal must invalidate group cache');
    meshes[id].touchIconMesh = icon; showLights();
    check(host.querySelectorAll('button').length === 1, 'in-place icon addition must invalidate group cache');
    const second = { ...light, entityId: 'light.second', label: 'Second lamp', group: 'test' };
    config = { ...config, lights: [{ ...light, group: 'test' }, second] } as AppConfig;
    showLights();
    check(host.querySelector('button')?.getAttribute('aria-label')?.startsWith('2 '), 'changed configuration must regroup lights');
    check(isEntityStateWatched(second.entityId), 'all group members must be subscribed');

    const cover = 'cover.test';
    const blindMeshes: any = { [cover]: { config: { id: 'blind', label: 'Blind' }, frame: icon } };
    states[cover] = state(cover, 'open', { friendly_name: 'Before' });
    render(<BlindMarkers scene={scene} meshes={blindMeshes} config={config} states={states} onAssign={() => {}} onOpen={() => {}} />);
    states[cover] = state(cover, 'open', { friendly_name: 'After' }); await signal(cover);
    check(host.textContent?.includes('After'), 'attribute-only changes must update blind captions');

    const water = WATER_LEAK_SENSORS[0].entityId;
    render(<WaterLeakMarkers scene={scene} config={config} states={states} connected={true} />);
    check(!host.querySelector('[role=alert]'), 'no leak means no warning');
    states[water] = state(water, 'on'); await signal(water);
    check(host.querySelector('[role=alert]')?.textContent === 'Wasserleck erkanntWaschmaschine', 'new leak must appear immediately');
    states[water] = state(water, 'off'); await signal(water);
    check(!host.querySelector('[role=alert]'), 'cleared leak must disappear');

    const appliance = { id: 'appliance', label: 'Dryer', entityId: 'sensor.dryer', position: { x: 0, y: 0, z: 0 },
      appliance: { kind: 'dryer', remainingEntityId: 'sensor.remaining', finishedEntityId: 'input_boolean.finished' } };
    const applianceConfig = { ...config, model: { ...config.model, floorplan: { objects: [appliance] } } } as unknown as AppConfig;
    states[appliance.entityId] = state(appliance.entityId, 'running');
    render(<ApplianceMarkers scene={scene} config={applianceConfig} states={states} connected={true} onAssign={() => {}} />);
    states['sensor.remaining'] = state('sensor.remaining', '12', { unit_of_measurement: 'min' }); await signal('sensor.remaining');
    check(host.textContent?.includes('12 min'), 'nested remaining-time sensor must update');
    states[appliance.entityId] = state(appliance.entityId, 'off');
    states['input_boolean.finished'] = state('input_boolean.finished', 'on'); await signal('input_boolean.finished');
    check(host.textContent?.includes('Fertig'), 'nested completion helper must update');

    states[TV_DIAL_AUTOMATION] = state(TV_DIAL_AUTOMATION, 'on');
    states[LIVING_ROOM_TV.television] = state(LIVING_ROOM_TV.television, 'on');
    states[LIVING_ROOM_TV.receiver] = state(LIVING_ROOM_TV.receiver, 'on', { source: 'PC' });
    render(<TVDialControl scene={scene} states={states} connected={true} />);
    check(isEntityStateWatched(TV_DIAL_AUTOMATION), 'custom TV automation ID must be routed');
    check(host.querySelector('.tv-dial-marker.is-on'), 'TV power/source must remain visible');
    states[LIVING_ROOM_TV.receiver] = state(LIVING_ROOM_TV.receiver, 'off'); await signal(LIVING_ROOM_TV.receiver);
    check(!host.querySelector('.tv-dial-marker.is-on'), 'receiver updates must change TV marker');

    const balcony = installationEntity('cover.living_room_balcony');
    const roomConfig = { ...config, blinds: [{ entityId: cover }, { entityId: 'cover.other' }, { entityId: balcony }] } as AppConfig;
    states[cover] = state(cover, 'closed', { supported_features: 15, current_position: 0 });
    states['cover.other'] = state('cover.other', 'closed', { supported_features: 15 });
    render(<BlindQuickControls visible={true} entityId={cover} label="Blind" state={states[cover]} states={states} config={roomConfig} connected={true}
      anchor={null} onClose={() => {}} onOpenCover={async () => {}} onCloseCover={async () => {}} onStopCover={async () => {}} onSetPosition={async () => {}} />);
    await settle();
    check(host.textContent?.includes('Alle aufwachen'), 'closed shutters must offer wake-up action');
    states['cover.other'] = state('cover.other', 'opening', { supported_features: 15 }); await signal('cover.other');
    check(host.querySelector<HTMLButtonElement>('.blind-sleep-button')?.disabled === false && host.textContent?.includes('Alle stoppen'), 'moving shutters must turn the batch button into a stop button');
    // A state snapshot (connect or reconnect) changes neither config nor connected:
    // only the broadcast signal tells the door rigs to re-pose.
    const doorEntity = 'input_boolean.test_door';
    const doorNode = new TransformNode('test-door', scene);
    doorNode.metadata = { gltf: { extras: { ha_id: 'door-test', ha_door: { hinge: [0, 0, 0], swingAxis: [0, 1, 0], tiltAxis: [1, 0, 0], swingDegrees: 90, tiltDegrees: 10 } } } };
    const doorConfig = { ...config, model: { scale: 1, floorplan: { objects: [{ id: 'door-test', label: 'Door', entityId: doorEntity, position: { x: 0, y: 0, z: 0 }, door: { kind: 'entrance' } }] } } } as unknown as AppConfig;
    // Same flow as the Dashboard: the snapshot replaces the states object and bumps a
    // counter from a socket message (outside a React event); the broadcast follows
    // the commit, because a signal render alone would still see the old object.
    const snapshot: { apply?: () => void } = {};
    function SnapshotOwner() {
      const statesRef = useRef<Record<string, HAState>>({});
      const signalAfterCommit = useRef(false);
      const [, refresh] = useState(0);
      snapshot.apply = () => {
        statesRef.current = { [doorEntity]: state(doorEntity, 'on') };
        signalAfterCommit.current = true;
        refresh(n => n + 1);
      };
      useEffect(() => { if (!signalAfterCommit.current) return; signalAfterCommit.current = false; notifyEntityStates(); });
      return <DoorStatus scene={scene} config={doorConfig} states={statesRef.current} connected={true} />;
    }
    render(<SnapshotOwner />);
    check(!doorNode.rotationQuaternion || doorNode.rotationQuaternion.equals(Quaternion.Identity()), 'door without state keeps its pose');
    await new Promise<void>(resolve => setTimeout(() => { snapshot.apply!(); resolve(); }, 0)); await settle();
    check(doorNode.rotationQuaternion && !doorNode.rotationQuaternion.equals(Quaternion.Identity()), 'snapshot broadcast must pose an open door');

    // A temperature set right before the dialog closes is sent, not dropped.
    const thermostat = 'climate.test_thermostat', temperatures: number[] = [];
    const warm = (temperature: number) => ({ [thermostat]: state(thermostat, 'heat', { temperature, min_temp: 7, max_temp: 30, current_temperature: 20 }) });
    const nothing = async () => {};
    const dialog = (states: Record<string, HAState>) => <DisplayModal visible={true} states={states} onClose={() => {}}
      display={{ id: 'display', label: 'Thermostat', sources: [{ entityId: thermostat }] } as never}
      onSetTemperature={(_, value) => { temperatures.push(value); }} onSetHvacMode={nothing} onMediaTurnOn={nothing} onMediaTurnOff={nothing}
      onMediaPlayPause={nothing} onMediaStop={nothing} onMediaSetVolume={nothing} onMediaSelectSource={nothing} onToggle={nothing} />;
    render(dialog(warm(20))); await settle();
    const dial = [...host.querySelectorAll('svg')].find(svg => svg.getAttribute('viewBox')?.startsWith('0 0 220'))!;
    check(dial, 'thermostat dial must render');
    const box = dial.getBoundingClientRect();
    const point = (type: string, target: Element) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: box.left + box.width * .9, clientY: box.top + box.height * .5 }));
    dial.querySelectorAll('*').forEach(part => point('pointerdown', part));
    point('pointermove', dial); await settle();
    render(dialog(warm(21))); await settle(); // an update meanwhile must not reset the dial
    check(temperatures.length === 0, 'the dial waits before sending');
    render(null);
    check(temperatures.length === 1 && temperatures[0] > 21, 'closing the dialog must send the pending temperature: ' + temperatures);

    // The day demo's fingertip operates the popups in every language: it finds the controls without their labels.
    const now = performance.now.bind(performance), saved = getSetting('misc').language;
    for (const language of ['de-DE', 'en-GB'] as LanguageCode[]) {
      updateSettings('misc', { language });
      const sent: unknown[] = [];
      const lamp = (entityId: string) => state(entityId, 'on', { supported_color_modes: ['color_temp', 'hs'], brightness: 255, color_temp_kelvin: 2700, min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500 });
      const base = { connected: true, anchor: { x: 20, y: 20, pinned: true }, onEnter() {}, onLeave() {}, onPin() {}, onClose: () => { sent.push('close'); }, onMore() {} };
      const operate = async (element: React.ReactNode, control: PopupControl) => {
        sent.length = 0;
        render(<LanguageProvider key={language + control.kind + ('kelvin' in control)}>{element}</LanguageProvider>); await settle();
        const touch = new BoardTouch({ point: () => ({ x: 50, y: 50 }), open: () => { if (control.kind === 'tv') { host.querySelector<HTMLButtonElement>('.tv-dial-marker')!.click(); setTimeout(() => sent.push(!!document.querySelector('.tv-dial-popup'))); } } });
        // Same steps, without the waiting a viewer needs.
        Object.assign(touch, { wait: (ms: number) => new Promise(resolve => setTimeout(resolve, Math.min(ms, 12))) });
        performance.now = () => now() * 15;
        try { await touch.run(control); } finally { performance.now = now; touch.dispose(); }
        return JSON.stringify(sent);
      };
      const expect = (actual: string, wanted: unknown[], what: string) => check(actual === JSON.stringify(wanted), language + ', ' + what + ': ' + actual);
      const own = lamp('light.test'), pair = ['light.test', 'light.second'].map(entityId => ({ entityId, label: entityId, state: lamp(entityId) }));
      expect(await operate(<LightQuickControls {...base} label="Lamp" state={own} onCommand={async (service, data) => { sent.push([service, data]); }} />,
        { kind: 'light', entityId: 'light.test', swatch: 'violet', brightness: 45 }), [['turn_on', { rgb_color: [197, 138, 255] }], ['turn_on', { brightness: 115 }], 'close'], 'lamp colour');
      const kelvin = await operate(<LightClusterControls {...base} label="Group" members={pair} onCommand={async (entityId, service, data) => { sent.push([entityId, service, data]); }} />,
        { kind: 'light', entityId: 'light.test', kelvin: 5500, brightness: 80 });
      check(pair.every(m => kelvin.includes(JSON.stringify([m.entityId, 'turn_on', { color_temp_kelvin: 5500 }])) && kelvin.includes(JSON.stringify([m.entityId, 'turn_on', { brightness: 204 }]))) && kelvin.endsWith('"close"]'), language + ', lamp group white: ' + kelvin);
      const open = { [cover]: state(cover, 'open', { supported_features: 15, current_position: 100 }) }, command = (name: string) => async (id: string) => { sent.push([name, id]); };
      expect(await operate(<BlindQuickControls visible={true} entityId={cover} label="Blind" state={open[cover]} states={open} config={roomConfig} connected={true} anchor={{ x: 20, y: 20 }}
        onClose={base.onClose} onOpenCover={command('open')} onCloseCover={command('close')} onStopCover={command('stop')} onSetPosition={command('position')} />,
        { kind: 'blinds', entityId: cover, position: 0 }), [['close', cover], 'close'], 'blind');
      expect(await operate(<TVDialControl scene={scene} states={states} connected={true} />, { kind: 'tv', source: 'SHIELD' }), [true], 'TV popup opens');
      check(!host.querySelector('.tv-dial-popup') && !document.querySelector('.tv-dial-popup'), language + ', TV popup must be closed again');
    }
    updateSettings('misc', { language: saved });

    render(null);
    check(!isEntityStateWatched(water) && !isEntityStateWatched(id), 'all interests must clean up');
    return 'PASS: scoped React updates, StrictMode cleanup, reassignment, broadcast, Hue Sync, colors, mesh rebuilds, groups, blind attributes, water warnings, appliance dependencies, TV and shutter batch controls, door snapshot, thermostat, day demo touches in both languages';
  } finally { root.unmount(); scene.dispose(); engine.dispose(); host.remove(); }
}

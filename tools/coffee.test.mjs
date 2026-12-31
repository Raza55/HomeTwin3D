import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coffeeState, coffeeProgram } from '../src/services/coffeeState.ts';
import { de, en } from './translate.mjs';
import { validateManifest, applyFloorplanMappings, mergeFloorplan, exportFloorplanBindings, importFloorplanBindings } from '../src/services/floorplanImport.ts';
const object = { id: 'coffee', label: 'Siemens', domain: 'switch', entityId: 'switch.coffee_power',
  position: { x: 1, y: 1, z: 1 }, size: { width: .3, height: .4, depth: .5 }, rotationY: 0,
  coffee: { statusEntityId: 'sensor.operation', activeProgramEntityId: 'select.program', remainingEntityId: 'sensor.end_time', progressEntityId: 'sensor.progress', remoteStartEntityId: 'binary_sensor.remote', connectivityEntityId: 'binary_sensor.connected', localControlEntityId: 'binary_sensor.local', stopEntityId: 'button.stop' } };
const c = object.coffee, now = Date.parse('2026-09-28T09:00:00Z');
const s = (state, attributes = {}, last_changed = '2026-09-28T08:59:30Z') => ({ state, attributes, last_changed });
const program = 'consumer_products_coffee_maker_program_beverage_cappuccino';
const states = () => ({
  [object.entityId]: s('on'), [c.statusEntityId]: s('ready'),
  [c.connectivityEntityId]: s('on'), [c.remoteStartEntityId]: s('on'), [c.localControlEntityId]: s('off'),
  [c.activeProgramEntityId]: s('unknown', { options: [program] }), [c.stopEntityId]: s('unknown'),
  [c.remainingEntityId]: s('2026-09-28T09:00:45Z', { device_class: 'timestamp' }), [c.progressEntityId]: s('40'),
});
test('running uses operation state rather than power, with real program and countdown', () => {
  const data = states();
  assert.equal(coffeeState(object, data, true, de, now).running, false);
  data[c.statusEntityId] = s('run'); data[c.activeProgramEntityId] = s(program);
  const value = coffeeState(object, data, true, de, now);
  assert.equal(value.running, true); assert.equal(value.program, 'Cappuccino');
  assert.equal(value.remaining, '0:45'); assert.equal(value.elapsed, '0:30'); assert.equal(value.progress, 40);
  data[c.remainingEntityId] = s('unavailable');
  assert.equal(coffeeState(object, data, true, de, now).remaining, '');
  data[c.statusEntityId] = s('pause');
  assert.equal(coffeeState(object, data, true, de, now).running, false);
  assert.equal(coffeeState(object, data, true, de, now).elapsed, '');
});
test('start requires online ready machine, remote permission and no local operation', () => {
  assert.equal(coffeeState(object, states(), true, de, now).canStart, true);
  for (const [id, state] of [[object.entityId,'off'], [c.connectivityEntityId,'off'], [c.remoteStartEntityId,'off'], [c.localControlEntityId,'on'], [c.statusEntityId,'run'], [c.statusEntityId,'error'], [c.statusEntityId,'unknown'], [c.activeProgramEntityId,'unavailable']]) {
    const data = states(); data[id] = s(state);
    assert.equal(coffeeState(object, data, true, de, now).canStart, false, `${id}: ${state}`);
  }
  const data = states(); data[c.statusEntityId] = s('run');
  assert.equal(coffeeState(object, data, true, de, now).canStop, true, 'Never-pressed button state unknown is valid');
  const offline = coffeeState(object, data, false, de, now);
  assert.equal(offline.canStop, false); assert.equal(offline.running, false); assert.equal(offline.program, ''); assert.equal(offline.remaining, '');
});
test('invalid and stale times or progress never show invented countdowns', () => {
  const data = states(); data[c.statusEntityId] = s('run', {}, 'not a date');
  data[c.remainingEntityId] = s('2020-01-01T00:00:00Z', { device_class: 'timestamp' }); data[c.progressEntityId] = s('unavailable');
  const value = coffeeState(object, data, true, de, now);
  assert.equal(value.remaining, ''); assert.equal(value.elapsed, ''); assert.equal(value.progress, null);
  assert.equal(coffeeProgram('consumer_products_coffee_maker_program_beverage_hot_water', de), 'Heißwasser');
  assert.equal(coffeeProgram('consumer_products_coffee_maker_program_beverage_hot_water', en), 'Hot water');
  assert.equal(coffeeProgram('consumer_products_coffee_maker_program_beverage_flat_white', en), 'Flat White');
});
test('state, alerts and start hints follow the language', () => {
  const machine = { ...object, id: 'machine-texts', coffee: { ...c, statusEntityId: 'sensor.coffee_maker_operation_state' } };
  const view = (status, t, change = {}, connected = true) => coffeeState(machine, { ...states(), [machine.coffee.statusEntityId]: s(status), ...change }, connected, t, now);
  const labels = { ready: ['Bereit', 'Ready'], run: ['Läuft', 'Running'], pause: ['Pausiert', 'Paused'], actionrequired: ['Aktion am Gerät nötig', 'Action needed at the machine'],
    finished: ['Fertig', 'Finished'], error: ['Fehler am Gerät', 'Error at the machine'], aborting: ['Wird gestoppt', 'Stopping'], delayedstart: ['Start geplant', 'Start scheduled'],
    inactive: ['Bereit', 'Ready'], unknown: ['Status nicht verfügbar', 'Status unavailable'] };
  for (const [status, expected] of Object.entries(labels)) assert.deepEqual([de, en].map(t => view(status, t).label), expected, status);
  const off = { [machine.entityId]: s('off') }, tray = { 'sensor.coffee_maker_drip_tray_full': s('present') };
  assert.deepEqual([de, en].map(t => view('inactive', t, off).label), ['Aus', 'Off']);
  assert.deepEqual([de, en].map(t => view('ready', t, {}, false).label), ['Nicht verbunden', 'Not connected']);
  assert.deepEqual([de, en].map(t => coffeeState({ ...machine, entityId: '' }, states(), true, t, now).label), ['Noch nicht zugeordnet', 'Not assigned yet']);
  assert.deepEqual([de, en].map(t => view('ready', t, tray).alerts), [['Tropfschale voll'], ['Drip tray full']]);
  assert.deepEqual([de, en].map(t => view('ready', t, off).startHint), ['Maschine zuerst einschalten', 'Turn the machine on first']);
  assert.equal(view('ready', de).startHint, '');
});
test('coffee companion entities survive binding backup and model reimport', () => {
  const manifest = { version: 1, source: 'coffee.blend', coordinateSystem: 'babylon-lh-meters', objects: [object] };
  const config = applyFloorplanMappings({ lights: [] }, validateManifest(manifest));
  const restored = importFloorplanBindings(config, JSON.parse(exportFloorplanBindings(config)));
  assert.deepEqual(restored.floorplanBindings[0].coffee, c);
  const plain = structuredClone(manifest); delete plain.objects[0].coffee;
  assert.deepEqual(mergeFloorplan(restored, plain).model.floorplan.objects[0].coffee, c);
  const bad = structuredClone(manifest); bad.objects[0].coffee.stopEntityId = 'switch.wrong';
  assert.throws(() => validateManifest(bad));
});

test('drip tray, water tank and bean alerts come from Home Connect event sensors next to the operation state', () => {
  const machine = { ...object, coffee: { ...c, statusEntityId: 'sensor.coffee_maker_operation_state' } };
  const data = { ...states(), 'sensor.coffee_maker_operation_state': s('inactive'), 'sensor.coffee_maker_drip_tray_full': s('off'), 'sensor.coffee_maker_water_tank_empty': s('off') };
  assert.deepEqual(coffeeState(machine, data, true, de, now).alerts, []);
  data['sensor.coffee_maker_drip_tray_full'] = s('present');
  assert.deepEqual(coffeeState(machine, data, true, de, now).alerts, ['Tropfschale voll']);
  data['sensor.coffee_maker_drip_tray_full'] = s('confirmed'); data['sensor.coffee_maker_water_tank_empty'] = s('present');
  assert.deepEqual(coffeeState(machine, data, true, de, now).alerts, ['Tropfschale voll', 'Wassertank leer']);
  // Offline machines show no stale alerts; unknown naming schemes show none.
  assert.deepEqual(coffeeState(machine, data, false, de, now).alerts, []);
  assert.deepEqual(coffeeState(object, { ...data, ...states() }, true, de, now).alerts, []);
});

test('started at the machine: countdown from progress rate, program from the last selection', () => {
  const machine = { ...object, id: 'machine-started', coffee: { ...c, activeProgramEntityId: 'select.coffee_active_program' } };
  const selectedId = 'select.coffee_selected_program', t = sec => new Date(Date.parse('2026-10-20T06:06:00Z') + sec * 1000).toISOString();
  const data = { ...states(), [machine.coffee.activeProgramEntityId]: s('unknown'), [selectedId]: s('consumer_products_coffee_maker_program_beverage_coffee'),
    [c.remainingEntityId]: s('unknown', { device_class: 'timestamp' }), [c.progressEntityId]: s('unavailable') };
  coffeeState(machine, data, true, de, Date.parse(t(0)));
  data[selectedId] = s('unknown'); data[c.statusEntityId] = s('run');
  let value = coffeeState(machine, data, true, de, Date.parse(t(1)));
  assert.equal(value.program, 'Kaffee'); assert.equal(value.remaining, '');
  for (const [sec, p] of [[2, 5], [3, 9], [4, 13], [5, 16], [6, 19], [7, 24]]) {
    data[c.progressEntityId] = s(String(p), {}, t(sec)); value = coffeeState(machine, data, true, de, Date.parse(t(sec)));
  }
  assert.equal(value.remainingEstimated, true); assert.equal(value.remaining, '0:21');
  assert.equal(coffeeState(machine, data, true, de, Date.parse(t(12))).remaining, '0:16', 'ticks down between samples');
});
test('cup warmer switch is derived from the device name and blocked by local control', () => {
  const machine = { ...object, id: 'machine-warmer', coffee: { ...c, statusEntityId: 'sensor.kaffee_operation_state' } };
  const data = { ...states(), [machine.coffee.statusEntityId]: s('ready') };
  assert.equal(coffeeState(machine, data, true, de, now).cupWarmer, null);
  data['switch.kaffee_tassenwarmer'] = s('off');
  assert.deepEqual(coffeeState(machine, data, true, de, now).cupWarmer, { entityId: 'switch.kaffee_tassenwarmer', on: false, canToggle: true });
  data['switch.kaffee_tassenwarmer'] = s('on');
  assert.equal(coffeeState(machine, data, true, de, now).cupWarmer.on, true);
  // Home Connect leaves the switch unavailable while the machine still accepts the setting.
  data['switch.kaffee_tassenwarmer'] = s('unavailable');
  assert.deepEqual(coffeeState(machine, data, true, de, now).cupWarmer, { entityId: 'switch.kaffee_tassenwarmer', on: null, canToggle: true });
  data[c.localControlEntityId] = s('on');
  assert.equal(coffeeState(machine, data, true, de, now).cupWarmer.canToggle, false);
  assert.equal(coffeeState(machine, data, false, de, now).cupWarmer.on, null);
  assert.equal(coffeeState(machine, data, false, de, now).cupWarmer.canToggle, false);
});

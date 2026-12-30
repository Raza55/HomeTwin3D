import { test } from 'node:test';
import assert from 'node:assert/strict';
import { affectsHomeStatus, summarizeHomeStatus, homeWarnings, offlineSafetySensors, setHomeStatusRegistry } from '../src/services/homeStatus.ts';

const state = (entity_id, value, attributes = {}) => ({ entity_id, state: value, attributes });
const summary = (...states) => summarizeHomeStatus(Object.fromEntries(states.map(s => [s.entity_id, s])));

test('QNAP aggregate warnings are advisory, but errors and other device warnings remain important', () => {
  setHomeStatusRegistry([{ entity_id: 'sensor.example', platform: 'qnap', original_name: 'Status' }]);
  try {
    const warning = state('sensor.example', 'warning');
    assert.equal(summary(warning), 'unknown');
    assert.deepEqual(homeWarnings({ [warning.entity_id]: warning }), []);
    assert.equal(summary(state('sensor.example', 'error')), 'warning');
    assert.equal(summary(state('sensor.example', 'fault')), 'warning');
    setHomeStatusRegistry([{ entity_id: 'sensor.example', platform: 'qnap', original_name: 'Disk' }]);
    assert.equal(summary(warning), 'warning');
    setHomeStatusRegistry([{ entity_id: 'sensor.example', platform: 'other', original_name: 'Status' }]);
    assert.equal(summary(warning), 'warning');
  } finally { setHomeStatusRegistry([]); }
});

test('warning details explain the same states that turn the home indicator red', () => {
  const battery = state('sensor.example', '12', { device_class: 'battery', unit_of_measurement: '%', friendly_name: 'Example battery' });
  const states = { [battery.entity_id]: battery };
  assert.deepEqual(homeWarnings(states), [{ entityId: 'sensor.example', label: 'Example battery', kind: 'battery', value: '12 %' }]);
  assert.equal(summarizeHomeStatus(states), 'warning');
  states[battery.entity_id] = { ...battery, state: '80' };
  assert.deepEqual(homeWarnings(states), []);
  assert.notEqual(summarizeHomeStatus(states), 'warning');
});

test('presence uses people or the home zone, never ordinary powered devices', () => {
  assert.equal(summary(state('person.example', 'home')), 'home');
  assert.equal(summary(state('person.example', 'not_home')), 'away');
  assert.equal(summary(state('person.example', 'work')), 'away');
  assert.equal(summary(state('zone.home', '2')), 'home');
  assert.equal(summary(state('zone.home', '0')), 'away');
  assert.equal(summary(state('person.example', 'unavailable')), 'unknown');
  assert.equal(summary(state('zone.home', ''), state('switch.example', 'on')), 'unknown');
  assert.equal(summary(state('person.example', 'home'), state('person.other', 'unknown')), 'home');
});

test('active warnings override presence and clearing them restores presence', () => {
  const home = state('person.example', 'home');
  for (const device_class of ['problem', 'smoke', 'gas', 'moisture', 'carbon_monoxide', 'battery', 'safety', 'tamper']) {
    const warning = state('binary_sensor.example', 'on', { device_class });
    assert.equal(affectsHomeStatus(warning), true);
    assert.equal(summary(home, warning), 'warning');
    assert.equal(summary(home, { ...warning, state: 'off' }), 'home');
  }
  for (const warning of [state('alert.example', 'on'), state('alarm_control_panel.example', 'triggered'), state('vacuum.example', 'error'), state('sensor.example', 'warning')]) {
    assert.equal(summary(home, warning), 'warning');
  }
  for (const device_class of ['door', 'window', 'motion', 'connectivity']) {
    assert.equal(summary(home, state('binary_sensor.example', 'on', { device_class })), 'home');
  }
  assert.equal(summary(home, state('alert.example', 'idle')), 'home');
});

test('battery percentage validates values and includes the existing 20 percent threshold', () => {
  for (const value of ['0', '20']) assert.equal(summary(state('sensor.example', value, { device_class: 'battery', unit_of_measurement: '%' })), 'warning');
  for (const value of ['', 'unknown', 'unavailable', '-1', '21']) assert.equal(summary(state('sensor.example', value, { device_class: 'battery', unit_of_measurement: '%' })), 'unknown');
  assert.equal(summary(state('sensor.example', '3', { device_class: 'battery', unit_of_measurement: 'V' })), 'unknown');
});

test('Companion app phone and tablet batteries never turn the home indicator red', () => {
  const phone = state('sensor.first', '10', { device_class: 'battery', unit_of_measurement: '%' });
  const device = state('sensor.battery', '10', { device_class: 'battery', unit_of_measurement: '%' });
  setHomeStatusRegistry([
    { entity_id: phone.entity_id, platform: 'mobile_app', original_name: 'Battery level' },
    { entity_id: device.entity_id, platform: 'zha', original_name: 'Battery' },
  ]);
  try {
    assert.equal(summary(state('person.example', 'home'), phone), 'home');
    assert.equal(affectsHomeStatus(phone), false);
    assert.deepEqual(homeWarnings({ [phone.entity_id]: phone }), []);
    assert.equal(summary(state('person.example', 'home'), phone, device), 'warning');
    assert.deepEqual(homeWarnings({ [phone.entity_id]: phone, [device.entity_id]: device }).map(w => w.entityId), [device.entity_id]);
  } finally { setHomeStatusRegistry([]); }
  // Without registry data the phone battery counts like any other battery.
  assert.equal(summary(phone), 'warning');
});

test('safety sensors without a connection are listed, but are no alarm', () => {
  const now = Date.parse('2026-06-01T12:00:00Z');
  const sensor = (value, minutes, device_class = 'moisture') => ({ ...state('binary_sensor.example', value, { device_class, friendly_name: 'Example sensor' }),
    last_changed: minutes === undefined ? undefined : new Date(now - minutes * 60_000).toISOString() });
  const offline = entry => offlineSafetySensors({ [entry.entity_id]: entry }, now);
  assert.deepEqual(offline(sensor('unavailable', 15)), [{ entityId: 'binary_sensor.example', label: 'Example sensor', since: now - 15 * 60_000 }]);
  assert.deepEqual(offline(sensor('unavailable', 9)), [], 'a restart of Home Assistant does not list every sensor');
  assert.equal(offline(sensor('unavailable', undefined)).length, 1, 'unknown duration');
  assert.equal(offline(sensor('unavailable', undefined))[0].since, undefined);
  for (const device_class of ['smoke', 'gas', 'carbon_monoxide', 'safety']) assert.equal(offline(sensor('unavailable', 15, device_class)).length, 1, device_class);
  for (const device_class of ['door', 'battery', 'problem']) assert.deepEqual(offline(sensor('unavailable', 15, device_class)), [], device_class);
  for (const value of ['on', 'off', 'unknown']) assert.deepEqual(offline(sensor(value, 15)), [], value);
  assert.deepEqual(offline(state('binary_sensor.example', 'unavailable')), [], 'a removed entity has no class');
  // The home indicator keeps its colour, but an open list hears about the sensor.
  const lost = sensor('unavailable', 15);
  assert.equal(summary(state('person.example', 'home'), lost), 'home');
  assert.deepEqual(homeWarnings({ [lost.entity_id]: lost }), []);
  assert.equal(affectsHomeStatus(lost), true);
  assert.equal(affectsHomeStatus(sensor('off', 15)), false);
});

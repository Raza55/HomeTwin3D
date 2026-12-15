import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CommittedSliderCore } from '../src/components/useCommittedSlider.ts';
import { whiteChannelServiceData, whiteChannelLevel } from '../src/utils/lightWhiteChannel.ts';

function fakeClock() {
  let now = 0, next = 1;
  const timers = new Map();
  return {
    now: () => now,
    setTimeout: (fn, ms) => { const id = next++; timers.set(id, { at: now + ms, fn }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]); now = due[1].at; due[1].fn();
      }
      now = end;
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

function slider(sendImpl = async () => {}) {
  const clock = fakeClock(), sent = [];
  let updates = 0;
  const core = new CommittedSliderCore((value) => { sent.push(value); return sendImpl(value); }, () => { updates++; }, { throttleMs: 200, echoHoldMs: 1000 }, clock);
  return { core, clock, sent, updates: () => updates };
}

test('a 2 s drag sends a throttled stream plus one final value', () => {
  const { core, clock, sent } = slider();
  for (let t = 0; t < 2000; t += 16) { core.change(Math.round(t / 10)); clock.advance(16); }
  core.commit();
  assert.ok(sent.length <= 12, `sent ${sent.length} calls`);
  assert.ok(sent.length >= 9);
  assert.equal(sent[0], 0, 'leading send');
  assert.equal(sent.at(-1), Math.round(1984 / 10), 'final value is sent on commit');
  const count = sent.length;
  core.commit();
  assert.equal(sent.length, count, 'a second commit (blur after pointer up) sends nothing');
});

test('the draft hides the remote echo during the hold window, then the remote value wins', () => {
  const { core, clock } = slider();
  core.change(80);
  assert.equal(core.display(10), 80);
  core.commit();
  clock.advance(500);
  assert.equal(core.display(10), 80, 'old remote value ignored while holding');
  clock.advance(600);
  assert.equal(core.display(10), 10, 'remote value shown again after the hold');
});

test('commit without a preceding change sends exactly once (colour wheel release)', () => {
  const { core, sent } = slider();
  core.commit(120);
  assert.deepEqual(sent, [120]);
  core.commit();
  assert.deepEqual(sent, [120]);
});

test('trailing send carries the latest value and is skipped when nothing changed', () => {
  const { core, clock, sent } = slider();
  core.change(1);
  clock.advance(50); core.change(2);
  clock.advance(50); core.change(3);
  assert.deepEqual(sent, [1]);
  clock.advance(100);
  assert.deepEqual(sent, [1, 3]);
  core.commit();
  assert.deepEqual(sent, [1, 3], 'final value equals the last send');
});

test('a rejected send sets the error and drops the draft once editing ended', async () => {
  const { core, sent } = slider(async () => { throw new Error('offline'); });
  core.commit(42);
  assert.equal(core.busy, true);
  await flush();
  assert.deepEqual(sent, [42]);
  assert.equal(core.busy, false);
  assert.match(String(core.error), /offline/);
  assert.equal(core.display(7), 7, 'value rolls back to the device value');
});

test('a later success clears the error and reset forgets everything', async () => {
  let fail = true;
  const { core } = slider(async () => { if (fail) throw new Error('x'); });
  core.commit(1); await flush();
  assert.ok(core.error);
  fail = false;
  core.commit(2); await flush();
  assert.equal(core.error, null);
  core.change(9);
  core.reset();
  assert.equal(core.display(5), 5);
  assert.equal(core.busy, false);
});

test('white channel uses the current HA keys instead of the removed white_value', () => {
  assert.deepEqual(whiteChannelServiceData({ supported_color_modes: ['white', 'color_temp'] }, 128), { white: 128 });
  assert.deepEqual(whiteChannelServiceData({ supported_color_modes: ['rgbw'], rgbw_color: [10, 20, 30, 40] }, 200), { rgbw_color: [10, 20, 30, 200] });
  assert.deepEqual(whiteChannelServiceData({ supported_color_modes: ['rgbw'] }, 300), { rgbw_color: [0, 0, 0, 255] });
  assert.deepEqual(whiteChannelServiceData({ supported_color_modes: ['rgbw', 'hs'], color_mode: 'hs', rgb_color: [255, 80, 0] }, 60), { rgbw_color: [255, 80, 0, 60] }, 'keeps the colour outside RGBW mode');
  assert.deepEqual(whiteChannelServiceData({ supported_color_modes: ['RGBWW'], rgbww_color: [1, 2, 3, 4, 5] }, 90), { rgbww_color: [1, 2, 3, 90, 90] });
  assert.equal(whiteChannelLevel({ rgbw_color: [0, 0, 0, 77] }), 77);
  assert.equal(whiteChannelLevel({ rgbww_color: [0, 0, 0, 10, 60] }), 60);
  assert.equal(whiteChannelLevel({ color_mode: 'white', brightness: 99 }), 99);
  assert.equal(whiteChannelLevel({ brightness: 99 }), null);
});

test('history downsampling keeps extremes, first and last and stays bounded', async () => {
  const { downsampleHistory, computeGraphLayout } = await import('../src/utils/graphGeometry.ts');
  const points = Array.from({ length: 120000 }, (_, i) => ({ state: String(Math.sin(i / 500) * 10 + (i === 777 ? 50 : 0) - (i === 90001 ? 70 : 0)), last_changed: new Date(1e12 + i * 5000).toISOString() }));
  points.splice(5000, 0, { state: 'unavailable', last_changed: new Date(1e12 + 5000 * 5000 + 1).toISOString() });
  const reduced = downsampleHistory(points, 600);
  assert.ok(reduced.length <= 1200, `kept ${reduced.length}`);
  assert.equal(reduced[0], points[0]);
  assert.equal(reduced.at(-1), points.at(-1));
  assert.ok(reduced.includes(points[777]), 'maximum kept');
  assert.ok(reduced.includes(points.find((p) => Number(p.state) < -60)), 'minimum kept');
  assert.ok(reduced.some((p) => p.state === 'unavailable'), 'non numeric states untouched');
  for (let i = 1; i < reduced.length; i++) assert.ok(reduced[i - 1].last_changed <= reduced[i].last_changed, 'order preserved');
  const short = points.slice(0, 10);
  assert.equal(downsampleHistory(short, 600), short);
  const layout = computeGraphLayout(points, { padX: 40, padY: 20, w: 400, h: 160, graphH: 120, right: 10 });
  assert.equal(layout.count, 120000);
  assert.ok(layout.maxVal >= 50 && layout.minVal <= -60);
  assert.equal(layout.minTime, 1e12);
});

test('device commands report offline and failures and never reject in the fire and forget form', async () => {
  const ws = await import('../src/services/haWebSocket.ts');
  const events = [];
  globalThis.window ??= new EventTarget();
  const listener = (e) => events.push(e.detail);
  window.addEventListener(ws.COMMAND_FAILED_EVENT, listener);
  const warn = console.warn; console.warn = () => {};
  try {
    ws.setActiveHAConnection(null);
    assert.equal(await ws.sendActiveCommand('input_boolean', 'turn_on', 'input_boolean.example'), false);
    ws.setActiveHAConnection({ isConnected: true, callService: async () => { throw new Error('failed'); } });
    assert.equal(await ws.sendActiveCommand('input_boolean', 'turn_on', 'input_boolean.example'), false);
    await assert.rejects(ws.runCommand({ isConnected: true, callService: async () => { throw new Error('x'); } }, 'input_boolean', 'turn_off', 'input_boolean.example'), /x/);
    ws.setActiveHAConnection({ isConnected: true, callService: async () => {} });
    assert.equal(await ws.sendActiveCommand('input_boolean', 'turn_on', 'input_boolean.example'), true);
    assert.deepEqual(events.map((e) => e.reason), ['offline', 'failed', 'failed']);
  } finally {
    console.warn = warn; ws.setActiveHAConnection(null); window.removeEventListener(ws.COMMAND_FAILED_EVENT, listener);
  }
});

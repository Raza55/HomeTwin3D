import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayMinutes } from '../src/services/calendar/dayMinutes.ts';
import { loadStartPage, startPath } from '../src/services/startPage.ts';

test('automatic start selects mobile only for small screens', () => {
  assert.equal(startPath('auto', true), '/mobile');
  assert.equal(startPath('auto', false), '/board');
});
test('explicit choice overrides size; simulation keeps the board', () => {
  assert.equal(startPath('board', true), '/board');
  assert.equal(startPath('mobile', false), '/mobile');
  assert.equal(startPath('mobile', true, true), '/board');
});
test('invalid or inaccessible preferences use automatic routing', () => {
  globalThis.localStorage = { getItem: () => 'invalid' };
  assert.equal(loadStartPage(), 'auto');
  globalThis.localStorage.getItem = () => 'mobile';
  assert.equal(loadStartPage(), 'mobile');
  globalThis.localStorage.getItem = () => { throw Error('Storage unavailable'); };
  assert.equal(loadStartPage(), 'auto');
  delete globalThis.localStorage;
});

test('the week view places appointments by the clock, on the days the clocks change, too', () => {
  const zone = process.env.TZ;
  process.env.TZ = 'Europe/Berlin';
  try {
    const spring = new Date(2027, 2, 28), autumn = new Date(2027, 9, 31);
    assert.equal(new Date(2027, 2, 29).getTime() - spring.getTime(), 23 * 3_600_000, 'the test runs in a zone with a clock change');
    assert.equal(dayMinutes(new Date(2027, 2, 28, 10), spring), 600);
    assert.equal(dayMinutes(new Date(2027, 9, 31, 10, 30), autumn), 630);
    // Clipped to the column of the day
    assert.equal(dayMinutes(new Date(2027, 2, 27, 23), spring), 0);
    assert.equal(dayMinutes(spring, spring), 0);
    assert.equal(dayMinutes(new Date(2027, 2, 29), spring), 1440);
    assert.equal(dayMinutes(new Date(2027, 10, 1), autumn), 1440);
    assert.equal(dayMinutes(new Date(2027, 9, 31, 23, 59), autumn), 1439);
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isChunkLoadError, isNewerBuild, mayReloadNow } from '../src/services/buildWatch.ts';

test('a different production build triggers the update, the same or a dev build does not', () => {
  assert.equal(isNewerBuild('2026-12-15 10:00', '2026-12-15 10:00'), false);
  assert.equal(isNewerBuild('2026-12-15 10:00', '2026-12-15 11:30'), true);
  assert.equal(isNewerBuild('dev', '2026-12-15 11:30'), false, 'development servers never reload');
  assert.equal(isNewerBuild('2026-12-15 10:00', 'dev'), false);
  assert.equal(isNewerBuild('2026-12-15 10:00', undefined), false, 'missing version.json');
  assert.equal(isNewerBuild('2026-12-15 10:00', ''), false);
  assert.equal(isNewerBuild('2026-12-15 10:00', 42), false, 'malformed version.json');
  assert.equal(isNewerBuild(undefined, '2026-12-15 11:30'), false);
});

test('automatic reloads are limited to one per minute', () => {
  assert.equal(mayReloadNow(100_000, null), true);
  assert.equal(mayReloadNow(100_000, 90_000), false);
  assert.equal(mayReloadNow(160_000, 90_000), true);
  assert.equal(mayReloadNow(100_000, Number.NaN), true, 'unreadable timestamp');
  assert.equal(mayReloadNow(100_000, 500_000), true, 'clock moved back');
});

test('chunk load failures of Chrome, Firefox and Safari are recognised', () => {
  assert.equal(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: /assets/CalendarView-abc.js')), true);
  assert.equal(isChunkLoadError(new TypeError('error loading dynamically imported module')), true);
  assert.equal(isChunkLoadError(new TypeError('Importing a module script failed.')), true);
  assert.equal(isChunkLoadError(new RangeError('Maximum call stack size exceeded')), false);
  assert.equal(isChunkLoadError(null), false);
});

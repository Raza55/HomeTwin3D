import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isChunkLoadError, isNewerBuild, mayReloadNow } from '../src/services/buildWatch.ts';
import { RELOAD_HOLD_LIMIT_MS, holdReload, mayReload, reloadAfterRestore } from '../src/services/reloadGuard.ts';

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

// Answers matches() for the few selectors of the guard.
const field = (type) => ({ matches: selector => selector.split(', ').some(part => part.startsWith('input') && !part.includes(`[type=${type}]`)) });

test('a typed text, an open form, the editor and the setup hold a reload, but never for good', () => {
  const minute = 60_000;
  assert.equal(mayReload(minute, '#/board', null), true);
  assert.equal(mayReload(minute, '#/mobile/calendar', field('text')), false, 'someone types');
  assert.equal(mayReload(minute, '#/board', field('range')), true, 'a slider keeps the focus after a tap');
  assert.equal(mayReload(minute, '#/editor', null), false);
  assert.equal(mayReload(minute, '#/onboarding', null), false);
  const release = holdReload(), second = holdReload();
  assert.equal(mayReload(minute, '#/board', null), false, 'an unsaved form is open');
  assert.equal(reloadAfterRestore('#/board', null), 'wait', 'a restored graphics context waits for it, too');
  release(); release();
  assert.equal(mayReload(minute, '#/board', null), false, 'the other form is still open');
  assert.equal(mayReload(RELOAD_HOLD_LIMIT_MS - 1, '#/board', field('text')), false);
  for (const hash of ['#/board', '#/editor', '#/onboarding']) assert.equal(mayReload(RELOAD_HOLD_LIMIT_MS, hash, field('text')), true, `${hash} follows new versions in the end`);
  second();
  assert.equal(mayReload(minute, '#/board', null), true);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveUiScale } from '../src/services/uiScale.ts';
import { contrast, onAccent } from '../src/utils/onAccent.ts';

const source = path => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('automatic scale adapts to touch and CSS viewport size without multiplying Retina density', () => {
  assert.equal(resolveUiScale(undefined, true, 1366, 1024), 1.4);
  assert.equal(resolveUiScale(undefined, true, 1024, 1366), 1.4);
  assert.equal(resolveUiScale(undefined, true, 390, 844), 1.3);
  assert.equal(resolveUiScale(undefined, false, 2560, 1440), 1);
});
test('manual preference wins and malformed values remain safe', () => {
  assert.equal(resolveUiScale(1.75, true, 1024, 1366), 1.75);
  assert.equal(resolveUiScale(0, true, 1024, 1366), 1);
  assert.equal(resolveUiScale(8, false, 1024, 1366), 1.8);
  assert.equal(resolveUiScale(NaN, true, 1024, 1366), 1.4);
});
test('text on every selectable accent is readable; the blue of the light theme keeps white', () => {
  const presets = [...source('contexts/ThemeContext.tsx').match(/PRIMARY_ACCENTS = \[([^\]]+)/)[1].matchAll(/#[0-9a-f]{6}/g)].map(([hex]) => hex);
  assert.equal(presets.length, 6);
  for (const accent of presets) {
    assert.equal(onAccent(accent), '#06121c', accent);
    assert.ok(contrast(accent, onAccent(accent)) >= 4.5, accent);
  }
  assert.equal(onAccent('#0284c7'), '#ffffff');
  assert.equal(onAccent('#1e3a8a'), '#ffffff');
  assert.equal(contrast('#000000', '#ffffff'), 21);
});
test('the first paint has the same text colour, and no style puts fixed white on the accent', () => {
  const app = source('App.css');
  for (const [, accent, text] of app.matchAll(/--accent:\s*(#\w{6});[^}]*?--on-accent:\s*(#\w{6});/g)) assert.equal(text, onAccent(accent), accent);
  assert.equal(app.match(/--on-accent:/g).length, 2);
  for (const path of ['components/Calendar/CalendarView.css', 'components/HUD.css', 'pages/Dashboard/Dashboard.css']) {
    for (const [rule] of source(path).matchAll(/\{[^}]*background: var\(--accent\);[^}]*\}/g)) assert.doesNotMatch(rule, /[^-]color: (#fff|white)/, path);
  }
});

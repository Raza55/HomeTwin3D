import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { TEXTS, de, en } from './translate.mjs';
import { entitiesIn } from './check-public-data.mjs';
import { ensisChannel, lightClusterName } from '../src/services/lightClusters.ts';

const german = TEXTS['de-DE'], english = TEXTS['en-GB'];
const own = key => /^((popup|matching|floorplan|blenderSources|tvScreen)\.|dashboard\.(plan$|walkBar|navMouse|navKey|navTouch))/.test(key);
const source = readdirSync(new URL('../src/', import.meta.url), { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && /\.tsx?$/.test(entry.name))
  .map(entry => readFileSync(`${entry.parentPath}/${entry.name}`, 'utf8')).join('\n');
// Keys written out in the code, and the fixed beginnings of keys that end in a state or an action.
const literal = [...new Set([...source.matchAll(/['"`]((?:popup|matching|floorplan|blenderSources|tvScreen|dashboard)\.[\w.]*\w)['"`]/g)].map(m => m[1]).filter(own))];
const prefixes = [...new Set([...source.matchAll(/`((?:popup|matching|floorplan|blenderSources|tvScreen|dashboard)\.(?:[\w.]*\.)?)\$\{/g)].map(m => m[1]).filter(own))];

test('both languages have the same texts with the same placeholders', () => {
  assert.deepEqual(Object.keys(english).sort(), Object.keys(german).sort());
  const placeholders = text => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
  for (const key of Object.keys(german).filter(own)) {
    assert.ok(german[key] && english[key], `${key} is empty`);
    assert.deepEqual(placeholders(english[key]), placeholders(german[key]), key);
  }
});

test('every popup text used in the code exists, and none is left over', () => {
  assert.ok(literal.length > 150 && prefixes.length > 5, 'the search finds the texts');
  assert.deepEqual(literal.filter(key => !(key in german)), []);
  const keys = Object.keys(german).filter(own);
  assert.deepEqual(prefixes.filter(prefix => !keys.some(key => key.startsWith(prefix))), []);
  assert.deepEqual(keys.filter(key => !literal.includes(key) && !prefixes.some(prefix => key.startsWith(prefix))), []);
});

test('text keys do not look like entity ids', () => {
  // The privacy check reads commits only and would block the push. A part named after a device domain needs another word: popup.lamp, popup.robot.
  assert.deepEqual(entitiesIn(Object.keys(german).filter(own).join('\n')), []);
});

test('English popup texts contain no German', () => {
  // Coffee specialities keep the name printed on the machine.
  const names = ['popup.coffee.drink.verlaengerter', 'popup.coffee.drink.verlaengerter_braun', 'popup.coffee.drink.grosser_brauner'];
  const words = /[äöüß]|\b(alle|aus|bitte|das|der|die|ein|einen|fehlt|fertig|für|geräte?|im|ist|keine?|lampen?|läuft|licht|mit|nicht|noch|nur|oder|offen|raum|rollos?|sind|steuern|stopp|und|unbekannt|von|wird|zuordnen|zum|zur)\b/i;
  assert.deepEqual(Object.keys(english).filter(own).filter(key => !names.includes(key) && words.test(english[key])).map(key => `${key}: ${english[key]}`), []);
});

test('no code finds a control by its label: labels follow the language', () => {
  assert.deepEqual([...source.matchAll(/\[(?:aria-label|title)[$^*~|]?=[^\]]*\]|textContent\??\.trim\(\) === '[^']*'/g)].map(m => m[0]), []);
});

test('lamp groups are named after the fixture, the own group or the room, in both languages', () => {
  const groups = [{ id: 'shelf', name: 'Regal' }], name = (light, t) => lightClusterName(light, groups, t);
  assert.equal(name({ label: 'Ensis Up' }, de), 'Ensis · Tisch & Decke');
  assert.equal(name({ label: 'Ensis Up' }, en), 'Ensis · table & ceiling');
  assert.equal(name({ label: 'Spot 1', group: 'shelf' }, en), 'Regal', 'names from the configuration stay as they are');
  assert.equal(name({ label: 'Spot 1', group: 'gone' }, de), 'Leuchtengruppe');
  assert.equal(name({ label: 'Hue Kuechenspot 1' }, de), 'Küchenspots');
  assert.equal(name({ label: 'Hue Kuechenspot 1' }, en), 'Kitchen spots');
  assert.equal(name({ label: 'Hue Quadratspot 1' }, de), 'Spotgruppe');
  assert.deepEqual(['Ensis Up', 'Ensis Down'].map(label => de(ensisChannel(label))), ['Oben', 'Unten']);
});

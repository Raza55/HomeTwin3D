import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addonChangelog } from './addon-changelog.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const config = read('3dash-addon/config.yaml');
const nginx = read('3dash-addon/nginx.conf');
const version = config.match(/^version: "(.+)"$/m)[1];

/** Keys directly below a top level block of a YAML file. */
const keysOf = (yaml, block) => [...(yaml.split(new RegExp(`^${block}:\\n`, 'm'))[1] ?? '').split(/^\S/m)[0].matchAll(/^ {2}([^\s:#]+):/gm)].map(match => match[1]);

test('the add-on changelog is up to date', () => {
  const changelog = read('CHANGELOG.md');
  assert.ok(read('3dash-addon/CHANGELOG.md') === addonChangelog(changelog), '3dash-addon/CHANGELOG.md is out of date: run "npm run changelog:addon" and commit the file.');
  assert.equal(changelog.match(/^## (\S+)/m)[1], version, 'The newest version in CHANGELOG.md and the version in 3dash-addon/config.yaml differ: add the missing entry or raise the version.');
});

test('the update dialog of Home Assistant finds the new versions', () => {
  const changelog = addonChangelog(`# Verlauf\n\n${Array.from({ length: 12 }, (_, i) => `## 1.0.${12 - i} · Titel ${12 - i} (01.02.2026)\r\n\r\n- Punkt ${12 - i}, siehe [Seite](docs/X.md) und [Web](https://example.com/)\n`).join('\n')}`);
  // Same expression as async_release_notes in the hassio integration.
  const notes = (latest, installed) => changelog.match(new RegExp(`^#* ${latest.replaceAll('.', '\\.')}\\n(?:^(?!#* ${installed.replaceAll('.', '\\.')}).*\\n)*`, 'm'))?.[0];
  assert.equal(notes('1.0.12', '1.0.10').match(/^## .*/gm).join(), '## 1.0.12,## 1.0.11');
  assert.match(notes('1.0.12', '1.0.11'), /^## 1\.0\.12\n\n\*\*Titel 12\*\* \(01\.02\.2026\)\n\n- Punkt 12/);
  assert.equal(changelog.match(/^## /gm).length, 10);
  assert.match(changelog, /\[Seite\]\(https:\/\/github\.com\/.+\/docs\/X\.md\) und \[Web\]\(https:\/\/example\.com\/\)/);
});

test('every add-on option and port is explained in both languages', () => {
  const options = keysOf(config, 'schema');
  assert.ok(options.length >= 13);
  for (const language of ['de', 'en']) {
    const texts = read(`3dash-addon/translations/${language}.yaml`);
    assert.deepEqual(keysOf(texts, 'configuration'), options, `translations/${language}.yaml and the schema in config.yaml list different options`);
    for (const option of options) assert.match(texts, new RegExp(`^  ${option}:\\n    name: ".+"\\n    description: ".+"$`, 'm'), `${language}: ${option}`);
    assert.deepEqual(keysOf(texts, 'network'), keysOf(config, 'ports'), language);
  }
  const docs = read('3dash-addon/DOCS.md');
  for (const option of options) assert.ok(docs.includes(`\`${option}\``), `DOCS.md does not explain ${option}`);
});

test('dev server and add-on store the same kinds of files', () => {
  const kinds = text => text.match(/\{1,80\}\\\.\(([a-z?|]+)\)/)[1];
  assert.equal(kinds(nginx), kinds(read('tools/shared-store-middleware.mjs')));
});

// Otherwise a guesser sees 201 for the right PIN after the wrong ones have run into 429.
test('writes with a right and a wrong PIN share one budget', () => {
  const limit = path => nginx.split(/^    location /m).find(text => text.split('\n')[0].includes(path)).match(/^        limit_req (.+);$/m)[1];
  assert.equal(limit('/.hometwin-write-denied'), limit('^/shared/(state'));
  assert.notEqual(limit('/shared/check-pin'), limit('^/shared/(state'));
});

// The error log quotes the request line. The CI job addon-nginx checks the same in a running nginx.
test('locations with a token in the address keep a silent error log', () => {
  const locations = nginx.split(/^    location /m).slice(1);
  for (const path of ['/ha-media/', '/ha-camera/', '/api/immich/', '/api/kalo/', '/api/calendar']) {
    const block = locations.filter(text => text.split('\n')[0].includes(path));
    assert.equal(block.length, 1, path);
    assert.match(block[0], /^        error_log \/dev\/null crit;$/m, path);
    assert.match(block[0], /^        access_log off;$/m, path);
  }
});

// Node closes idle connections after 5 seconds; a request on one of them would end in 502.
test('requests to the services of the add-on do not reuse connections', () => {
  const locations = nginx.split(/^    location /m).slice(1).filter(text => /proxy_pass http:\/\/127\.0\.0\.1:/.test(text));
  assert.equal(locations.length, 3);
  for (const block of locations) assert.match(block, /^        proxy_set_header Connection "close";$/m, block.split('\n')[0]);
});

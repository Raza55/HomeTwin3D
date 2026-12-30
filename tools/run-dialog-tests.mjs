// Browser tests for dialogs and device popups without a model: thermostat, reset, Immich after a
// rejected token, light dialog and group, main switches, failed commands, touch sizes.
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

// Use the machine's bounded Chromium launcher; never launch Playwright directly.
const require = createRequire(import.meta.url);
const { withBrowser } = require(process.env.SAFE_BROWSER_MODULE || resolve(process.env.USERPROFILE || process.env.HOME, '.claude/tools/safe-browser.cjs'));
const output = new URL('../.qa/dialog-tests.js', import.meta.url);
await mkdir(new URL('../.qa/', import.meta.url), { recursive: true });
await build({ entryPoints: [fileURLToPath(new URL('./dialogs.fixture.tsx', import.meta.url))], outfile: fileURLToPath(output),
  bundle: true, format: 'iife', globalName: 'dialogs', jsx: 'automatic',
  define: { 'import.meta.env': '{"DEV":false,"MODE":"qa","BASE_URL":"./"}', 'process.env.NODE_ENV': '"development"', __HOMETWIN_BUILD__: '"qa"' } });
const files = { '/test.js': ['text/javascript', await readFile(output)], '/test.css': ['text/css', await readFile(new URL('../.qa/dialog-tests.css', import.meta.url))] };
const server = createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const file = files[pathname];
  if (!file && pathname !== '/') { res.statusCode = 404; res.end(); return; }
  res.setHeader('Content-Type', `${file?.[0] ?? 'text/html'}; charset=utf-8`);
  res.end(file?.[1] ?? '<!doctype html><html lang="de"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/test.css"><body style="--border:#888;--muted:#888;--text:#111;--bg:#fff;--red:#c00"><script src="/test.js"></script></body></html>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

async function thermostat(page) {
  const show = (state, attributes) => page.evaluate(([state, attributes]) => dialogs.thermostat(state, attributes), [state, attributes]);
  const gauge = () => page.evaluate(() => {
    const buttons = [...document.querySelectorAll('.im-mode-side')];
    return {
      status: document.querySelector('.im-gauge-status').classList[1],
      handle: !!document.querySelector('.im-gauge-handle'),
      target: document.querySelector('.im-gauge-temp-whole')?.textContent ?? null,
      modes: buttons.map(b => b.classList[1]),
      active: buttons.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.classList[1]),
      disabled: buttons.length > 0 && buttons.every(b => b.disabled),
    };
  });
  const sent = () => page.evaluate(() => dialogs.sent);
  const warm = { temperature: 21, min_temp: 7, max_temp: 30, current_temperature: 20 };

  await show('unavailable', { hvac_modes: ['off', 'heat'] });
  assert.deepEqual(await gauge(), { status: 'unavailable', handle: false, target: null, modes: ['off', 'heat'], active: [], disabled: true });

  await show('heat', { ...warm, hvac_action: 'heating' });
  assert.deepEqual(await gauge(), { status: 'heating', handle: true, target: '21', modes: ['off', 'heat'], active: ['heat'], disabled: false }, 'back again, and without hvac_modes the two basic ones');

  const all = ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only'];
  await show('auto', { ...warm, hvac_modes: [...all].reverse() });
  assert.deepEqual((await gauge()).modes, all);
  assert.deepEqual((await gauge()).active, ['auto'], 'auto is not shown as heating');
  const row = await page.evaluate(() => {
    const card = document.querySelector('.indicator-modal').getBoundingClientRect();
    const buttons = [...document.querySelectorAll('.im-mode-side')].map(b => b.getBoundingClientRect());
    return { inside: buttons.every(b => b.left >= card.left && b.right <= card.right), rows: new Set(buttons.map(b => b.top)).size };
  });
  assert.deepEqual(row, { inside: true, rows: 1 }, 'all seven modes fit into one row');
  await page.click('.im-mode-side.auto');
  assert.deepEqual(await sent(), [], 'the active mode is not sent again');
  await page.click('.im-mode-side.cool');
  assert.deepEqual(await sent(), [['mode', 'cool']]);
  assert.deepEqual((await gauge()).active, ['cool']);

  // Rejected commands: mode and dial return to what Home Assistant reports.
  await page.evaluate(() => dialogs.refuseCommands(true));
  await show('heat', { ...warm, hvac_modes: all });
  await page.click('.im-mode-side.off');
  await page.waitForFunction(() => dialogs.sent.length === 1 && document.querySelector('.im-mode-side.heat.active'));
  const handle = await page.locator('.im-gauge-handle').boundingBox(), dial = await page.locator('.im-gauge-svg').boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(dial.x + dial.width * .9, dial.y + dial.height * .55, { steps: 4 });
  await page.mouse.up();
  const turned = (await gauge()).target;
  assert.ok(Number(turned) > 21, 'the dial follows the pointer: ' + turned);
  await page.waitForFunction(() => dialogs.sent.length === 2 && document.querySelector('.im-gauge-temp-whole').textContent === '21');
  assert.equal((await sent())[1][0], 'temperature');

  // A range has no single target: no invented 20 °C.
  await show('heat_cool', { ...warm, temperature: null, target_temp_low: 19, target_temp_high: 24, hvac_modes: all });
  assert.equal((await gauge()).handle, false);
  assert.equal((await gauge()).target, null);
  await page.evaluate(() => dialogs.clear());
}

async function pictures(page) {
  let answer = { status: 401, body: { error: 'authentication' } }, requests = 0;
  await page.route('**/api/immich/**', route => { requests++; return route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) }); });
  const back = async () => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(150); };
  await page.evaluate(() => dialogs.pictures());
  await page.waitForSelector('#reload[data-error="authentication"]');
  await back(); await back();
  assert.equal(requests, 1, 'a rejected token is not sent again on returning to the page');
  answer = { status: 503, body: { error: 'not_configured' } };
  await page.click('#reload');
  await page.waitForSelector('#reload[data-error="not_configured"]');
  assert.equal(requests, 2, 'the button asks again');
  await back();
  assert.equal(requests, 3, 'an album set up meanwhile is found: that check is no failed login');
  await page.evaluate(() => dialogs.clear());

  // A reload after the page's own login was refused: the bridge would only add another failed one.
  await page.evaluate(() => dialogs.rejectLogin());
  await page.evaluate(() => dialogs.pictures());
  await page.waitForSelector('#reload[data-error="authentication"]');
  await back(); await page.click('#reload'); await page.waitForTimeout(150);
  assert.equal(requests, 3, 'a rejected token is not sent through the bridge either');
  await page.evaluate(() => dialogs.forgetRejectedLogin()); // the login works again
  await back();
  await page.waitForSelector('#reload[data-error="not_configured"]');
  assert.equal(requests, 4, 'the pictures come back by themselves');
  await page.evaluate(() => dialogs.clear());
}

async function reset(page) {
  await page.evaluate(() => dialogs.prepareBrowser());
  await page.evaluate(() => dialogs.settings());
  await page.click('[data-settings-section="setup"]');
  await page.click('.settings-btn.danger');
  // The picture database refuses once.
  await page.evaluate(() => {
    const original = IDBFactory.prototype.deleteDatabase;
    IDBFactory.prototype.deleteDatabase = function () { IDBFactory.prototype.deleteDatabase = original; throw new Error('refused'); };
  });
  const personal = () => page.evaluate(() => Object.keys(localStorage).filter(key => /^(config|shopping|calendar|hometwin:installation)/.test(key)));
  await page.click('.settings-btn.danger.solid');
  await page.waitForSelector('.settings-inline-feedback.error[role="alert"]');
  assert.equal(await page.locator('#onboarding').count(), 0, 'an error keeps the dialog open');
  assert.equal(await page.evaluate(() => dialogs.token()), '', 'the token is gone all the same');
  assert.deepEqual(await personal(), []);
  await page.click('.settings-btn.danger.solid');
  await page.waitForSelector('#onboarding');
  assert.deepEqual(await page.evaluate(async () => (await indexedDB.databases()).map(d => d.name)), ['appart3d']);
  assert.equal(await page.evaluate(() => dialogs.model()), null);
}

/* ── Light dialog and device popups ── */

const commands = page => page.evaluate(() => dialogs.commands.splice(0));
/** The popups take over a new state in an effect, which draws once more. */
const settled = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const until = (page, count) => page.waitForFunction(count => dialogs.commands.length >= count, count);

async function lightDialog(page) {
  const LAMP = { supported_color_modes: ['hs', 'color_temp'], effect_list: ['Example'] };
  const show = async (id, state, attributes) => { await page.evaluate(args => dialogs.lightDialog(...args), [id, state, attributes]); await settled(page); };
  const words = await page.evaluate(() => ({ on: dialogs.text('common.on'), off: dialogs.text('common.off'), missing: dialogs.text('modal.unavailable') }));
  const view = () => page.evaluate(() => ({
    subtitle: document.querySelector('.modal-subtitle').textContent,
    level: document.querySelector('.modal-slider.brightness')?.closest('.modal-slider-wrap').querySelector('.slider-value').textContent,
    on: document.querySelector('.toggle-switch').getAttribute('aria-checked') === 'true',
    enabled: [...document.querySelectorAll('.toggle-switch, .modal-slider, .modal-select')].filter(control => !control.disabled).length,
  }));
  const ring = async (x, y) => { const box = await page.locator('canvas').boundingBox(); await page.mouse.click(box.x + box.width * x, box.y + box.height * y); };

  await show('light.example_lamp', 'on', { ...LAMP, brightness: 180, hs_color: [10, 40] });
  assert.deepEqual(await view(), { subtitle: `${words.on} · 71 %`, level: '71%', on: true, enabled: 6 });
  await ring(.95, .5);
  await until(page, 1);
  let sent = await commands(page);
  assert.ok(sent.every(call => call.length === 4 && call[0] === 'color' && Math.abs(call[2] - 90) < 2 && call[3] === 40), 'hue and saturation, no brightness: ' + JSON.stringify(sent));

  // Home Assistant reports null for a lamp that is off; the dialog is the same as for the lamp before.
  const nothing = { ...LAMP, brightness: null, hs_color: null, rgb_color: null, color_temp_kelvin: null, color_temp: null };
  await show('light.second', 'off', nothing);
  assert.deepEqual(await view(), { subtitle: words.off, level: '–', on: false, enabled: 6 });
  assert.equal(await page.locator('.modal-slider.warmcold').first().inputValue(), '3000');
  await ring(.95, .5);
  await until(page, 1);
  sent = await commands(page);
  assert.ok(sent.every(call => call.length === 4 && call[1] === 'light.second' && call[3] === 100), 'neither a brightness nor the last lamp\'s saturation: ' + JSON.stringify(sent));
  // Full brightness for a lamp that is off is one tap at the end of the slider.
  const end = await page.locator('.modal-slider.brightness').boundingBox();
  await page.mouse.click(end.x + end.width - 3, end.y + end.height / 2);
  await until(page, 1);
  assert.deepEqual(await commands(page), [['brightness', 'light.second', 255]]);
  assert.equal((await view()).level, '100%', 'a value being set is shown');
  await page.locator('.modal-slider.brightness').focus();
  await page.keyboard.press('ArrowLeft');
  assert.deepEqual((await commands(page))[0], ['brightness', 'light.second', 254]);

  await show('light.example_strip', 'on', { supported_color_modes: ['onoff'] });
  assert.equal((await view()).subtitle, words.on, 'a plain switch has no percentage');

  await show('light.test', 'unavailable', LAMP);
  assert.deepEqual(await view(), { subtitle: words.missing, level: '–', on: false, enabled: 0 });
  await ring(.95, .5);
  await page.mouse.click(...await page.locator('.toggle-switch').boundingBox().then(box => [box.x + box.width / 2, box.y + box.height / 2]));
  assert.deepEqual(await commands(page), [], 'nothing pretends to work');
  await page.click('.scene-chip');
  assert.deepEqual(await commands(page), [['scene', 'scene.example']]);
  await show('light.test', 'on', { ...LAMP, brightness: 51 });
  assert.deepEqual(await view(), { subtitle: `${words.on} · 20 %`, level: '20%', on: true, enabled: 6 }, 'usable again without reopening');
  await show('light.example_lamp', null);
  assert.deepEqual([(await view()).subtitle, (await view()).on], [words.missing, false]);

  // A state that flickers during a drag must not take the slider away.
  await show('light.example_lamp', 'on', { ...LAMP, brightness: 51 });
  const slider = page.locator('.modal-slider.brightness'), box = await slider.boundingBox(), y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * .2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .5, y, { steps: 3 });
  await show('light.example_lamp', 'unavailable', LAMP);
  assert.equal(await slider.isDisabled(), false);
  await page.mouse.move(box.x + box.width * .8, y, { steps: 3 });
  await page.mouse.up();
  sent = await commands(page);
  assert.ok(sent.at(-1)[2] > 180, 'the released value is sent: ' + JSON.stringify(sent));
  await page.waitForFunction(() => document.querySelector('.modal-slider.brightness').disabled);
}

const lampId = i => `light.test_${i}`;
async function lampGroup(page) {
  const show = async members => { await page.evaluate(members => dialogs.lampGroup(members), members); await settled(page); };
  const lamp = (hue, brightness = 128) => ['on', { supported_color_modes: ['hs', 'color_temp'], brightness, hs_color: [hue, 50] }];
  const dead = ['unavailable', { supported_color_modes: ['hs', 'color_temp'] }];
  const view = () => page.evaluate(() => ({
    status: document.querySelector('.light-quick header small').textContent,
    locked: [...document.querySelectorAll('.light-quick-power, .light-quick-slider input, .cluster-presets button')].map(control => control.disabled),
    missing: [...document.querySelectorAll('.cluster-members .is-missing')].map(button => button.getAttribute('aria-label')),
    line: document.querySelector('.cluster-missing')?.textContent ?? null,
    gradient: getComputedStyle(document.querySelector('.cluster-gradient')).background.match(/rgb/g).length,
  }));
  const free = [false, false, false, false];

  await show([lamp(0), lamp(90), dead, lamp(200)]);
  assert.deepEqual(await view(), { status: 'An · 50 %', locked: free, missing: ['Spot 3 einzeln bedienen · nicht erreichbar'], line: '3 von 4 erreichbar', gradient: 4 });
  await page.click('.light-quick-power');
  assert.deepEqual(await commands(page), [1, 2, 4].map(i => [lampId(i), 'turn_off']));
  await page.click('text=Warm → Blau');
  assert.deepEqual(await commands(page), [[1, 35], [2, 312.5], [4, 230]].map(([i, hue]) => [lampId(i), 'turn_on', { hs_color: [hue, 85] }]));
  // The missing lamp itself: its button says which one it is, its controls are locked, its colour is not copied.
  await page.click('.cluster-members .is-missing');
  assert.deepEqual([(await view()).status, (await view()).locked], ['Nicht verfügbar', [true, false, false, true]]);
  await page.click('text=Gleiche Farbe');
  assert.deepEqual(await commands(page), [1, 2, 4].map(i => [lampId(i), 'turn_on', { hs_color: [0, 50] }]));

  await show([['missing'], lamp(90)]);
  assert.deepEqual(await view(), { status: 'An · 50 %', locked: free, missing: ['Spot 1 einzeln bedienen · nicht erreichbar'], line: '1 von 2 erreichbar', gradient: 1 });
  await page.click('text=Warm → Blau');
  assert.deepEqual(await commands(page), [[lampId(2), 'turn_on', { hs_color: [35, 85] }]], 'one lamp left: no division by zero');
  await page.click('[aria-label="Weitere Lichtoptionen"]');
  assert.deepEqual(await commands(page), [['more', lampId(2)]], 'the dialog opens for a lamp that answers');
  await page.click('.cluster-members .is-missing');
  assert.equal((await view()).status, 'Nicht verfügbar', 'a lamp Home Assistant does not know shows no group state');

  await show([dead, dead, dead, dead]);
  assert.deepEqual([(await view()).status, (await view()).locked, (await view()).line], ['Nicht verfügbar', [true, true, true, true], null]);
}

async function mainSwitch(page) {
  const show = (running, plug) => page.evaluate(args => dialogs.computerPopup(...args), [running, plug]);
  const question = () => page.evaluate(() => document.querySelector('.it-confirm p')?.textContent ?? null);
  const power = '.it-power', yes = '.it-confirm button:first-of-type', no = '.it-confirm button:last-of-type';
  const read = () => page.waitForTimeout(550);

  await show('on', 'on');
  await page.click(power);
  assert.equal(await question(), 'Example PC: Hauptschalter ausschalten?');
  assert.deepEqual(await commands(page), []);
  await page.click(no);
  assert.equal(await question(), null);
  // In a long list the question opens under the finger: a double tap must not answer it.
  await page.click(power); await page.click(yes);
  assert.deepEqual([await commands(page), await question()], [[], 'Example PC: Hauptschalter ausschalten?']);
  await read();
  await page.click(yes);
  assert.deepEqual(await commands(page), [['switch', 'turn_off', 'switch.example']]);
  assert.equal(await question(), null);

  // The plug went off while the question was open: 'Bestätigen' must not switch it on.
  await page.click(power);
  await show('off', 'off');
  await read();
  await page.click(yes);
  assert.deepEqual([await commands(page), await question()], [[], null]);
  await page.click(power);
  assert.deepEqual(await commands(page), [['switch', 'turn_on', 'switch.example']], 'switching on stays one tap');

  await show('on', 'on');
  await page.click('.it-actions button:last-child');
  assert.equal(await question(), 'Example PC: Schlafen?');
  await read();
  await page.click(yes);
  assert.deepEqual(await commands(page), [['button', 'press', 'button.sleep']]);

  // Long press: no question, so never the power of a computer that is off with its plug on.
  await show('off', 'on');
  assert.equal(await page.evaluate(() => dialogs.longPress()), false);
  await show('off', 'off');
  assert.equal(await page.evaluate(() => dialogs.longPress()), true);
  assert.deepEqual(await commands(page), [['switch', 'turn_on', 'switch.example']]);
}

async function failedCommands(page) {
  const alert = () => page.waitForSelector('[role=alert]').then(element => element.textContent());
  const text = key => page.evaluate(key => dialogs.text(key), key);
  for (const [reason, message, key] of [['timeout', 'Timeout', 'command.timeout'], ['offline', 'Connection closed', 'command.interrupted']]) {
    await page.evaluate(args => dialogs.failWith(args), { reason, message });
    for (const [popup, button] of [['fan', '.fan-power button'], ['speaker', '.echo-actions button']]) {
      await page.evaluate(popup => { dialogs.clear(); dialogs[popup](); }, popup);
      await page.click(button);
      assert.equal(await alert(), await text(key), popup);
    }
  }
  // A refusal keeps the reason Home Assistant gave, and the popup stays usable.
  await page.evaluate(() => { dialogs.failWith({ reason: 'rejected', message: 'Example refused' }); dialogs.clear(); dialogs.computerPopup('off', 'off'); });
  await page.click('.it-power');
  assert.equal(await alert(), (await text('command.rejected')).replace('{message}', 'Example refused'));
  assert.equal(await page.locator('.it-power').isDisabled(), false);
  // Texts of the app itself stay.
  await page.evaluate(() => { dialogs.clear(); dialogs.syncZone(); });
  await page.click('text=Sync starten');
  assert.equal(await alert(), 'Hue Sync ist nicht erreichbar.');
}

async function touchSizes(page) {
  /** Controls below 44 px and popups that leave the screen or scroll sideways. */
  const problems = root => page.evaluate(root => {
    const popup = document.querySelector(root), box = popup.getBoundingClientRect(), found = [];
    for (const control of popup.querySelectorAll('button:not(.cluster-handle), summary, select, input[type=color]')) {
      const { width, height } = control.getBoundingClientRect();
      if (Math.round(height) < 44 || Math.round(width) < 32) found.push(`${control.textContent || control.ariaLabel}: ${Math.round(width)}x${Math.round(height)}`);
    }
    if (popup.scrollWidth > popup.clientWidth) found.push(`scrolls sideways: ${popup.scrollWidth} > ${popup.clientWidth}`);
    if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) found.push(`outside: ${[box.left, box.top, box.right, box.bottom]}`);
    return found;
  }, root);
  const found = [];
  for (const [width, height, scale] of [[1180, 820], [390, 844], [320, 640], [320, 640, 1], [1180, 820, 1]]) {
    await page.setViewportSize({ width, height });
    const used = await page.evaluate(scale => dialogs.applyUiScale(scale), scale);
    const check = async (name, call, root) => {
      await page.evaluate(([call, args]) => { dialogs.clear(); dialogs[call](...args); }, call);
      await settled(page);
      const list = await problems(root);
      if (list.length) found.push(`${name} at ${width}x${height}, scale ${used}: ${list.join('; ')}`);
    };
    const colour = { supported_color_modes: ['hs', 'color_temp'], brightness: 128, hs_color: [30, 50] };
    await check('lamp', ['lamp', [colour]], '.light-quick');
    assert.equal(await page.locator('.light-quick footer span').textContent(), 'Außerhalb tippen zum Schließen', 'no Escape key on a touch screen');
    const perRow = await page.evaluate(() => new Set([...document.querySelectorAll('.light-quick-colors > *')].map(e => e.getBoundingClientRect().top)).size);
    assert.equal(perRow, width === 320 || used === 1 ? 2 : 1, `colour rows at ${width}, scale ${used}`);
    await check('group', ['lampGroup', [[['on', colour], ['unavailable', colour], ['on', colour], ['on', colour]]]], '.light-quick');
    await check('sync', ['syncZone', []], '.light-quick');
    await check('fan', ['fan', []], '.fan-popup');
    await check('speaker', ['speaker', []], '.echo-popup');
    await check('computer', ['computerPopup', ['on', 'on']], '.it-popup');
    await check('door', ['otherTouchTargets', []], '.door-popup');
    await check('walk', ['otherTouchTargets', []], '.walkthrough-buttons');
    await check('appliance', ['otherTouchTargets', []], '.appliance-popup');
  }
  assert.deepEqual(found, []);
}

// Names on the command line run only those, e.g. 'lampGroup touchSizes'.
const only = process.argv.slice(2);
try {
  await withBrowser(async browser => {
    for (const run of [thermostat, pictures, reset, lightDialog, lampGroup, mainSwitch, failedCommands, touchSizes]) {
      if (only.length && !only.includes(run.name)) continue;
      const context = await browser.newContext({ locale: 'de-DE', ...(run === touchSizes ? { hasTouch: true, isMobile: true } : {}) });
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      try {
        await page.goto(`${url}?markers=dom`);
        await run(page);
        assert.deepEqual(errors, []);
        console.log('PASS:', run.name);
      } finally { await context.close(); }
    }
  }, { gpu: false, timeoutMs: 120000 });
} finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }

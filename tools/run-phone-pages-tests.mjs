import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

// Use the machine's bounded launcher; never launch Playwright directly.
const require = createRequire(import.meta.url);
const { withBrowser } = require(process.env.SAFE_BROWSER_MODULE || resolve(process.env.USERPROFILE || process.env.HOME, '.claude/tools/safe-browser.cjs'));
const here = path => fileURLToPath(new URL(path, import.meta.url));
await mkdir(here('../.qa/'), { recursive: true });
await build({ entryPoints: [here('./phone-pages.fixture.tsx')], outfile: here('../.qa/phone-pages-tests.js'),
  bundle: true, format: 'iife', globalName: 'phone', jsx: 'automatic', external: ['*.woff2', '*.png', '*.jpg', '*.svg', '*.webp'],
  define: { 'import.meta.env': '{"DEV":false,"MODE":"qa","BASE_URL":"./"}', 'process.env.NODE_ENV': '"development"' } });
const files = { '/test.js': ['text/javascript', await readFile(here('../.qa/phone-pages-tests.js'))], '/test.css': ['text/css', Buffer.concat([await readFile(here('../src/App.css')), await readFile(here('../.qa/phone-pages-tests.css'))])] };
const server = createServer((req, res) => {
  const [type, body] = files[req.url] ?? (req.url === '/' ? ['text/html', '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/test.css"><body><script src="/test.js"></script></body>'] : [undefined, '']);
  if (!type) res.statusCode = 404; else res.setHeader('Content-Type', `${type}; charset=utf-8`);
  res.end(body);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));

try {
  await withBrowser(async browser => {
    /** One page per topic: fresh storage, fixed zone and a clock the test can move. */
    const on = async (topic, path, run, { now, setup } = {}) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      try {
        await page.clock.install({ time: new Date(now ?? '2027-02-10T10:00:00+01:00') });
        await page.goto(`http://127.0.0.1:${server.address().port}/`);
        await page.evaluate(() => {
          localStorage.setItem('settings', JSON.stringify({ connection: { mode: 'live', haSettings: { url: 'ha.example', port: 8123, token: 'test' } }, misc: { language: 'de-DE' } }));
          localStorage.setItem('shopping.selected', JSON.stringify('todo.groceries'));
          localStorage.setItem('calendar.prefs', JSON.stringify({ regions: [], setupDone: true }));
        });
        await page.reload();
        if (setup) await page.evaluate(setup);
        await page.evaluate(at => phone.mount(at), path);
        await run(page);
        assert.deepEqual(errors, []);
        console.log('PASS:', topic);
      } finally { await page.close(); await context.close(); }
    };
    const visible = (page, selector) => page.locator(selector).first().waitFor({ timeout: 10_000 });

    await on('a half entered event survives a dropped connection', '/mobile/calendar', async page => {
      await visible(page, '.cal-overlay');
      await page.getByRole('button', { name: /^Termin/ }).and(page.locator(':visible')).first().click();
      await page.locator('.cal-title-input').fill('Elternabend');
      assert.equal(await page.evaluate(() => phone.reloadAllowed()), false, 'an app update waits for the event');
      await page.evaluate(() => { phone.ha.online = false; phone.drop(); });
      await visible(page, '.mobile-connection-line');
      assert.equal(await page.locator('.cal-title-input').inputValue(), 'Elternabend');
      await page.clock.runFor(20_000);
      assert.match(await page.locator('.mobile-connection-line').innerText(), /nicht erreichbar|wird hergestellt/);
      assert.equal(await page.locator('.cal-title-input').inputValue(), 'Elternabend', 'a longer outage keeps it, too');
      // Fades in after a moment (CSS runs on the real clock) and then lies above the open editor.
      const line = page.locator('.mobile-connection-line');
      await line.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
      assert.equal(await line.evaluate(element => {
        element.style.pointerEvents = 'auto';
        const box = element.getBoundingClientRect();
        const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        element.style.pointerEvents = '';
        return top === element && getComputedStyle(element).opacity === '1';
      }), true, 'the line is really visible');
      if (process.env.PHONE_SHOT) await page.screenshot({ path: `${process.env.PHONE_SHOT}-offline.png` });
      await page.evaluate(() => { phone.ha.online = true; });
      await page.clock.runFor(8_000);
      await page.waitForFunction(() => !document.querySelector('.mobile-connection-line'));
      assert.equal(await page.locator('.cal-title-input').inputValue(), 'Elternabend');
      await page.getByRole('button', { name: 'Speichern', exact: true }).click();
      await page.waitForFunction(() => phone.count('calendar/event/create') === 1);
      await page.waitForFunction(() => !document.querySelector('.cal-editor'));
      assert.equal(await page.evaluate(() => phone.reloadAllowed()), true, 'a saved event holds nothing');
    });

    await on('a rejected sign-in shows the connection panel', '/mobile/calendar', async page => {
      await visible(page, '.cal-overlay');
      await page.evaluate(() => { phone.ha.accepts = false; phone.drop(); });
      await page.clock.runFor(8_000);
      await visible(page, '.mobile-home-unconfigured');
      assert.equal(await page.locator('.cal-overlay').count(), 0);
      assert.match(await page.locator('.mobile-home-unconfigured').innerText(), /Anmeldung prüfen/);
    });

    await on('the calendar opens with the connection panel until Home Assistant answers', '/mobile/calendar', async page => {
      await visible(page, '.mobile-home-unconfigured');
      await page.evaluate(() => { phone.ha.online = true; });
      await page.clock.runFor(8_000);
      await visible(page, '.cal-overlay');
    }, { setup: () => { phone.ha.online = false; } });

    await on('the start page keeps its values for a moment, not longer', '/mobile', async page => {
      const tile = page.locator('.mobile-tile.status > span');
      await page.waitForFunction(() => /Keine aktiven/.test(document.querySelector('.mobile-tile.status > span').textContent));
      await page.evaluate(() => { phone.ha.online = false; phone.drop(); });
      await page.clock.runFor(1_500);
      assert.equal(await tile.innerText(), 'Keine aktiven Warnungen');
      assert.match(await page.locator('.mobile-home-connection').innerText(), /nicht erreichbar/);
      await page.clock.runFor(2_500);
      assert.equal(await tile.innerText(), 'Status nicht verfügbar');
    });

    await on('a leak sensor without a connection is named after ten minutes', '/mobile/status', async page => {
      await visible(page, '#home-warnings-title');
      await page.waitForFunction(() => /Keine aktiven Warnungen/.test(document.querySelector('.settings-body').textContent));
      assert.equal(await page.locator('.home-warnings-offline').count(), 0, 'offline for five minutes');
      await page.clock.runFor(6 * 60_000);
      assert.match(await page.locator('.home-warnings-offline li').innerText(), /Wassermelder/);
      assert.match(await page.locator('.settings-body').innerText(), /Keine aktiven Warnungen/);
      if (process.env.PHONE_SHOT) await page.screenshot({ path: `${process.env.PHONE_SHOT}-status.png` });
      await page.locator('.settings-icon-btn').click();
      await page.waitForFunction(() => /1 Sensor offline/.test(document.querySelector('.mobile-tile.status > span').textContent));
    }, { setup: () => Object.assign(phone.ha.states.find(entry => entry.entity_id === 'binary_sensor.example'), { state: 'unavailable', last_changed: new Date(Date.now() - 5 * 60_000).toISOString() }) });

    await on('an appointment on the day of the clock change sits at its hour', '/mobile/calendar', async page => {
      await visible(page, '.cal-overlay');
      await page.getByRole('tab', { name: 'Woche' }).click();
      await visible(page, '.cal-week-event');
      const top = await page.locator('.cal-week-event').first().evaluate(element => element.style.top);
      const label = await page.locator('.cal-hour-label').nth(10).evaluate(element => element.style.top);
      assert.equal(top, label);
      assert.equal(await page.locator('.cal-week-event-time').first().innerText(), '10:00');
    }, { now: '2027-03-28T09:00:00+02:00', setup: () => { phone.ha.events = [{ uid: 'e', summary: 'Osterfrühstück', start: '2027-03-28T10:00:00+02:00', end: '2027-03-28T12:00:00+02:00' }]; } });

    const row = (page, name) => page.locator('.shopping-items').getByRole('checkbox', { name: new RegExp(name) });
    await on('the shopping list follows Home Assistant and polls only as a safety net', '/shopping', async page => {
      await row(page, 'Milch').waitFor();
      await page.waitForFunction(() => phone.count('get_items') === 2);
      assert.equal(await page.evaluate(() => phone.count('get_states')), 1, 'the large state list is read once');
      await page.evaluate(() => { phone.ha.items = [...phone.ha.items, { uid: 'c', summary: 'Eier', status: 'needs_action' }]; phone.announce(); });
      await row(page, 'Eier').waitFor();
      assert.equal(await page.evaluate(() => phone.count('get_items')), 3);
      await page.clock.runFor(50_000);
      assert.equal(await page.evaluate(() => phone.count('get_items')), 3, 'no poll in the first 50 s');
      await page.clock.runFor(15_000);
      assert.equal(await page.evaluate(() => phone.count('get_items')), 4);
    });

    await on('a list that is pushed again after every load does not load for ever', '/shopping', async page => {
      await row(page, 'Milch').waitFor();
      await page.clock.runFor(5_000);
      assert.equal(await page.evaluate(() => phone.count('get_items')), 2);
      await page.evaluate(() => { phone.ha.items = [...phone.ha.items, { uid: 'c', summary: 'Eier', status: 'needs_action' }]; phone.announce(); });
      await row(page, 'Eier').waitFor();
      await page.clock.runFor(5_000);
      assert.equal(await page.evaluate(() => phone.count('get_items')), 3);
    }, { setup: () => { phone.ha.polled = true; } });

    await on('an announced change never overwrites a check-off in flight', '/shopping', async page => {
      await row(page, 'Milch').waitFor();
      await page.waitForFunction(() => phone.count('get_items') === 2);
      await page.evaluate(() => { phone.ha.holdUpdates = true; });
      await row(page, 'Milch').click();
      // Someone else adds an item while the check-off is still on its way; the list still has Milch as open.
      await page.evaluate(() => { phone.ha.items = [...phone.ha.items, { uid: 'c', summary: 'Eier', status: 'needs_action' }]; phone.announce(); });
      await page.clock.runFor(1_000);
      assert.equal(await page.evaluate(() => phone.count('get_items')), 2, 'no load under the pending change');
      assert.match(await page.locator('.shopping-progress').innerText(), /1 noch offen/);
      await page.evaluate(() => phone.settleUpdates());
      await row(page, 'Eier').waitFor();
      assert.match(await page.locator('.shopping-progress').innerText(), /2 noch offen/);
    });

    await on('a refused subscription keeps the poll of 15 s; the error leaves with the outage', '/shopping', async page => {
      await row(page, 'Milch').waitFor();
      await page.clock.runFor(31_000);
      assert.equal(await page.evaluate(() => phone.count('get_items')), 3);
      await page.evaluate(() => { phone.ha.listFails = true; });
      await page.clock.runFor(15_000);
      assert.match(await page.getByRole('alert').innerText(), /Liste nicht erreichbar/);
      await page.evaluate(() => { phone.ha.listFails = false; });
      await page.clock.runFor(15_000);
      await page.waitForFunction(() => !document.querySelector('.shopping-error'));
    }, { setup: () => { phone.ha.announces = false; } });

    await on('after an outage the list polls quickly again, then listens again', '/shopping', async page => {
      await row(page, 'Milch').waitFor();
      await page.waitForFunction(() => phone.count('get_items') === 2);
      await page.evaluate(() => { phone.ha.listFails = true; phone.ha.items = phone.ha.items.slice(0, 1); phone.announce(); });
      await page.getByRole('alert').waitFor();
      await page.evaluate(() => { phone.ha.listFails = false; });
      await page.clock.runFor(16_000);
      await page.waitForFunction(() => !document.querySelector('.shopping-error') && phone.count('todo/item/subscribe') === 2);
      // A new socket: subscribed again, still one large state list per connection.
      const states = await page.evaluate(() => phone.count('get_states'));
      await page.evaluate(() => phone.drop());
      await page.clock.runFor(7_000);
      await page.waitForFunction(() => phone.count('todo/item/subscribe') === 3);
      await page.clock.runFor(1_000);
      assert.equal(await page.evaluate(() => phone.count('get_states')), states + 1);
    });

    const draft = page => page.locator('#shopping-input');
    const focused = page => page.evaluate(() => document.activeElement.id || document.activeElement.className || document.activeElement.tagName);
    await on('the next item can be typed while the last one is still being saved', '/shopping', async page => {
      await row(page, 'Milch').waitFor();
      await page.evaluate(() => { phone.ha.holdUpdates = true; });
      await draft(page).click();
      await page.keyboard.type('Nudeln');
      assert.equal(await page.evaluate(() => phone.reloadAllowed()), false, 'an app update waits for the draft');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => phone.count('add_item') === 1);
      assert.equal(await focused(page), 'shopping-input');
      await page.keyboard.type('Reis');
      await page.keyboard.press('Enter');
      assert.equal(await draft(page).inputValue(), 'Reis', 'Enter during the save keeps the text');
      await page.evaluate(() => phone.settleUpdates());
      await row(page, 'Nudeln').waitFor();
      assert.equal(await draft(page).inputValue(), 'Reis');
      assert.equal(await focused(page), 'shopping-input');
      assert.equal(await page.evaluate(() => phone.count('add_item')), 1);

      // A refused item comes back in front of what was typed meanwhile.
      await page.waitForFunction(() => !document.querySelector('.shopping-primary').disabled);
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => phone.count('add_item') === 2);
      await page.keyboard.type('Tee');
      await page.evaluate(() => { phone.ha.refusesItems = true; phone.settleUpdates(); });
      await page.getByRole('alert').waitFor();
      assert.equal(await draft(page).inputValue(), 'Reis, Tee');
      await draft(page).fill('');
      assert.equal(await page.evaluate(() => phone.reloadAllowed()), true);
    });

    await on('a tapped suggestion opens no keyboard', '/shopping', async page => {
      await row(page, 'Milch').waitFor();
      await page.locator('.shopping-suggestions button').first().click();
      await page.waitForFunction(() => phone.ha.items.length === 3 && /Auf der Liste/.test(document.querySelector('.shopping-notice').textContent));
      assert.notEqual(await focused(page), 'shopping-input');
    });

    await on('above the board the list uses its connection and hands the focus back', '/', async page => {
      await page.waitForFunction(() => phone.boardConnected());
      await page.locator('#open-list').click();
      await row(page, 'Milch').waitFor();
      const dialog = page.getByRole('dialog', { name: 'Einkaufsliste' });
      assert.equal(await dialog.evaluate(element => element.contains(document.activeElement)), true);
      assert.equal(await dialog.evaluate(element => { const box = element.getBoundingClientRect(); return box.width === innerWidth && box.height === innerHeight; }), true);
      if (process.env.PHONE_SHOT) await page.screenshot({ path: `${process.env.PHONE_SHOT}-shopping.png` });
      await page.keyboard.press('Shift+Tab');
      assert.equal(await dialog.evaluate(element => element.contains(document.activeElement)), true, 'Tab stays inside');
      // The board tells the open list about a new item and about an outage.
      await page.evaluate(() => { phone.ha.items = [...phone.ha.items, { uid: 'c', summary: 'Eier', status: 'needs_action' }]; phone.announce(); });
      await row(page, 'Eier').waitFor();
      await page.evaluate(() => phone.drop());
      await page.clock.runFor(1_500);
      assert.match(await page.locator('.shopping-sync').innerText(), /Offline/);
      await page.clock.runFor(8_000);
      await page.waitForFunction(() => /Mit Home Assistant/.test(document.querySelector('.shopping-sync').textContent));
      assert.equal(await page.evaluate(() => phone.opened), 2, 'only the board opens sockets: the first one and the one after the outage');

      // Escape first leaves a field with text, then the list.
      await draft(page).click();
      await page.keyboard.type('Reis');
      await page.locator('.shopping-presets summary').click();
      await page.getByRole('searchbox').click();
      await page.keyboard.type('Hafer');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.shopping-page').count(), 1, 'Escape in the product search keeps the list and the draft');
      await draft(page).click();
      await page.keyboard.press('Escape');
      assert.equal(await draft(page).inputValue(), 'Reis');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.shopping-page'));
      assert.equal(await focused(page), 'open-list');
      assert.equal(await page.evaluate(() => phone.boardConnected()), true, 'closing leaves the connection of the board alone');
      await page.keyboard.press('Enter');
      await page.getByRole('button', { name: 'Zurück zum Board' }).click();
      await page.waitForFunction(() => !document.querySelector('.shopping-page'));
      assert.equal(await focused(page), 'open-list');
    });

    await on('the board says so while the connection is lost, without flicker', '/', async page => {
      const notice = page.locator('.command-notice');
      const lost = /^Keine Verbindung zu Home Assistant\. Angaben können veraltet sein\.$/;
      await page.waitForFunction(() => phone.boardConnected());
      // A short gap is no news.
      await page.evaluate(() => { phone.ha.online = false; phone.drop(); });
      await page.clock.runFor(3_000);
      await page.evaluate(() => { phone.ha.online = true; });
      await page.clock.runFor(4_000);
      await page.waitForFunction(() => phone.boardConnected());
      await page.clock.runFor(4_000);
      assert.equal(await notice.innerText(), '');

      await page.evaluate(() => {
        phone.ha.online = false; phone.drop();
        window.texts = [];
        new MutationObserver(() => texts.push(document.querySelector('.command-notice').textContent)).observe(document.querySelector('.command-notice'), { childList: true, characterData: true, subtree: true });
      });
      await page.clock.runFor(4_500);
      assert.equal(await notice.innerText(), '');
      await page.clock.runFor(25_000);
      assert.match(await notice.innerText(), lost);
      assert.equal(await page.evaluate(() => texts.length), 1, 'the attempts to reconnect do not touch the line');
      // A failed command speaks first, then the line returns.
      assert.equal(await page.evaluate(() => phone.failCommand()), 'failed');
      await page.waitForFunction(() => /nicht gesendet/.test(document.querySelector('.command-notice').textContent));
      await page.clock.runFor(4_500);
      assert.match(await notice.innerText(), lost);
      await page.evaluate(() => { phone.ha.online = true; });
      await page.clock.runFor(6_000);
      await page.waitForFunction(() => document.querySelector('.command-notice').textContent === '');

      // A connection lost in the background gets the same time when the page returns.
      const show = visible => page.evaluate(value => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: !value });
        document.dispatchEvent(new Event('visibilitychange'));
      }, visible);
      await show(false);
      await page.evaluate(() => { phone.ha.online = false; phone.drop(); });
      await page.clock.runFor(60_000);
      assert.equal(await notice.innerText(), '', 'nothing left over for the first moment');
      await show(true);
      await page.clock.runFor(4_000);
      assert.equal(await notice.innerText(), '', 'no line right after waking up');
      await page.clock.runFor(2_000);
      assert.match(await notice.innerText(), lost);
      await page.evaluate(() => { phone.ha.online = true; });
      await page.clock.runFor(6_000);
      await page.waitForFunction(() => phone.boardConnected());

      await page.evaluate(() => { phone.ha.accepts = false; phone.drop(); });
      await page.clock.runFor(12_000);
      assert.match(await notice.innerText(), /Zugriffstoken/, 'a rejected token is named');
    });

    await on('a board that never had a connection shows no line', '/', async page => {
      await page.clock.runFor(30_000);
      assert.equal(await page.locator('.command-notice').innerText(), '');
    }, { setup: () => { phone.ha.online = false; } });
  }, { gpu: false, timeoutMs: 180_000 });
} finally { await new Promise(done => server.close(done)); }

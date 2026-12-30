import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { withBrowser } = require(process.env.SAFE_BROWSER_MODULE || resolve(process.env.USERPROFILE || process.env.HOME, '.claude/tools/safe-browser.cjs'));
const here = path => fileURLToPath(new URL(path, import.meta.url));
await mkdir(new URL('../.qa/', import.meta.url), { recursive: true });
const bundle = (fixture, name, globalName) => build({ entryPoints: [here(fixture)], outfile: here(`../.qa/${name}.js`),
  bundle: true, format: 'iife', globalName, jsx: 'automatic', external: ['*.woff2', '*.png', '*.jpg', '*.svg', '*.webp'],
  define: { 'import.meta.env': '{"DEV":false,"MODE":"qa","BASE_URL":"./"}', 'process.env.NODE_ENV': '"development"' } });
await bundle('./calendar-editor.fixture.tsx', 'calendar-editor-tests', 'editorTest');
// The calendar inside the phone start page
await bundle('./phone-pages.fixture.tsx', 'calendar-phone-tests', 'phone');
const app = await readFile(here('../src/App.css'));
const files = { '/': ['text/html', '<!doctype html><body><script src="/calendar-editor-tests.js"></script></body>'] };
for (const name of ['calendar-editor-tests', 'calendar-phone-tests']) {
  files[`/${name}`] = ['text/html', `<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/${name}.css"><body><script src="/${name}.js"></script></body>`];
  files[`/${name}.js`] = ['text/javascript', await readFile(here(`../.qa/${name}.js`))];
  files[`/${name}.css`] = ['text/css', Buffer.concat([app, await readFile(here(`../.qa/${name}.css`))])];
}
const server = createServer((req, res) => {
  const [type, body] = files[req.url] ?? [undefined, ''];
  if (!type) res.statusCode = 404; else res.setHeader('Content-Type', `${type}; charset=utf-8`);
  res.end(body);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  await withBrowser(async browser => {
    const page = await browser.newPage({ timezoneId: 'Europe/Berlin' });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    try {
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      const mount = mode => page.evaluate(mode => editorTest.mount(mode), mode);
      const save = async () => {
        await page.getByRole('button', { name: 'Speichern', exact: true }).click();
        await page.waitForFunction(() => editorTest.result());
        return page.evaluate(() => { const d = editorTest.result(); return { ...d, hour: d.start.getHours(), minute: d.start.getMinutes(), length: (d.end - d.start) / 60000 }; });
      };
      const chooseUl = async () => {
        await mount('new');
        await page.getByRole('button', { name: 'ÜL', exact: true }).click();
        assert.ok((await page.getByRole('combobox').locator('option').allTextContents()).includes('Math'), await page.locator('form').innerText());
        await page.getByRole('combobox').selectOption('Math');
      };
      await chooseUl();
      assert.equal(await page.getByRole('button', { name: /· Math/ }).count(), 2, 'only same date, subject and student');
      let draft = await save();
      assert.equal(draft.allDay, true); assert.equal(draft.length, 1440);
      await chooseUl();
      await page.getByRole('button', { name: '10:00–10:45 · Math', exact: true }).click();
      draft = await save();
      assert.equal(draft.allDay, false); assert.equal(draft.hour, 10); assert.equal(draft.length, 45);
      assert.match(draft.description, /Für: Student/); assert.doesNotMatch(draft.description, /Art: Stundenplan/);
      await mount('all-day');
      await page.getByRole('button', { name: '08:00–08:45 · Math', exact: true }).click();
      draft = await save(); assert.equal(draft.allDay, false); assert.equal(draft.length, 45);
      await mount('timed');
      draft = await save(); assert.equal(draft.allDay, false); assert.equal(draft.hour, 8); assert.equal(draft.length, 45);
      await mount('timed');
      await page.getByRole('button', { name: '0', exact: true }).click();
      await page.waitForFunction(() => editorTest.result());
      draft = await page.evaluate(() => editorTest.result());
      assert.equal(draft.allDay, false); assert.match(draft.description, /Note: 0 Punkte/);
      await mount('timed');
      await page.getByRole('button', { name: 'Ganztägig', exact: true }).click();
      draft = await save(); assert.equal(draft.allDay, true); assert.equal(draft.length, 1440);
      await chooseUl();
      await page.locator('input[type=date]').first().fill('2026-11-04');
      assert.equal(await page.getByRole('button', { name: /· Math/ }).count(), 0);
      await page.getByRole('button', { name: 'Ganztägig', exact: true }).click();
      await page.locator('input[type=time]').fill('11:15');
      draft = await save(); assert.equal(draft.allDay, false); assert.equal(draft.hour, 11); assert.equal(draft.minute, 15);
      await page.evaluate(() => editorTest.mount('timed', true));
      assert.equal(await page.getByRole('button', { name: '10:00–10:45 · Math', exact: true }).isDisabled(), true);
      // Typed input survives Escape and a tap outside; an untouched form closes at once
      const closed = () => page.evaluate(() => editorTest.closedCount());
      const before = await closed();
      await mount('new');
      await page.locator('.cal-title-input').fill('Elternabend');
      await page.keyboard.press('Escape');
      assert.equal(await closed(), before, 'Escape with typed title does not close');
      assert.equal(await page.getByRole('alert').filter({ hasText: 'Änderungen verwerfen?' }).count(), 1);
      await page.keyboard.press('Escape');
      assert.equal(await page.getByRole('alert').filter({ hasText: 'Änderungen verwerfen?' }).count(), 0, 'second Escape keeps editing');
      await page.locator('.cal-editor-backdrop').dispatchEvent('pointerdown');
      assert.equal(await closed(), before, 'tap outside with typed title does not close');
      await page.getByRole('button', { name: 'Verwerfen', exact: true }).click();
      assert.equal(await closed(), before + 1);
      await mount('new');
      await page.locator('.cal-editor-backdrop').dispatchEvent('pointerdown');
      assert.equal(await closed(), before + 2, 'unchanged form closes on a tap outside');
      await mount('all-day');
      await page.keyboard.press('Escape');
      assert.equal(await closed(), before + 3, 'unchanged existing event closes on Escape');
      // A trip of five days stays five days long when it moves, by field and by chip
      const day = d => new Intl.DateTimeFormat('sv-SE').format(d);
      await mount('trip');
      await page.locator('input[type=date]').first().fill('2026-11-09');
      draft = await save(); assert.equal(day(draft.start), '2026-11-09'); assert.equal(draft.length, 5 * 1440);
      await mount('trip');
      await page.getByRole('button', { name: 'Morgen', exact: true }).click();
      draft = await save(); assert.equal(Math.round(draft.length / 1440), 5);
      // A date recognised in the title survives the choice of a duration or of another time
      await mount('new');
      await page.locator('.cal-title-input').fill('Zahnarzt 25.11.2026 15 Uhr');
      await page.getByRole('button', { name: '30 min', exact: true }).click();
      draft = await save();
      assert.equal(draft.summary, 'Zahnarzt'); assert.equal(day(draft.start), '2026-11-25'); assert.equal(draft.hour, 15); assert.equal(draft.length, 30);
      await mount('new');
      await page.locator('.cal-title-input').fill('Zahnarzt 25.11.2026 15 Uhr');
      await page.getByRole('button', { name: 'Ganztägig', exact: true }).click();
      draft = await save();
      assert.equal(day(draft.start), '2026-11-25'); assert.equal(draft.allDay, true); assert.equal(draft.length, 1440);
      // A lost connection is explained in plain words; the text stays and Tab does not leave the form
      await page.evaluate(() => editorTest.mount('new', false, 'offline'));
      await page.locator('.cal-title-input').fill('Elternabend');
      await page.getByRole('button', { name: 'Speichern', exact: true }).focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.cal-error').innerText(), 'Speichern fehlgeschlagen: Verbindung zu Home Assistant unterbrochen. Bitte Zustand prüfen.');
      assert.equal(await page.locator('.cal-title-input').inputValue(), 'Elternabend');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => !!document.activeElement.closest('.cal-editor')), true, 'the disabled button took the focus with it');
      assert.deepEqual(errors, []);
      console.log('PASS: ÜL all-day/timed creation, lesson filtering, 45-minute slots, editing, grade preservation, conversions, manual time, read-only controls, discard question and the text of a failed save');
    } finally { await page.close(); }

    /** One page per topic: fresh storage and a clock the test can move. */
    const on = async (topic, path, options, run) => {
      const context = await browser.newContext({ locale: 'de-DE', timezoneId: 'Europe/Berlin', ...options });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      try {
        await page.clock.install({ time: new Date('2027-02-10T10:00:00+01:00') });
        await page.goto(`http://127.0.0.1:${server.address().port}${path}`);
        await run(page);
        assert.deepEqual(errors, []);
        console.log('PASS:', topic);
      } finally { await page.close(); await context.close(); }
    };
    const focus = page => page.evaluate(() => {
      const active = document.activeElement;
      return { name: active.getAttribute('aria-label') || active.placeholder || active.innerText || active.tagName,
        area: active.closest('dialog, .cal-editor, .cal-overlay')?.classList[0] ?? 'board' };
    });
    /** Presses the key until the focus is back where it started; every stop must be in the area. */
    const round = async (page, key, area) => {
      const start = await focus(page); let stops = 0, next;
      do { await page.keyboard.press(key); next = await focus(page); assert.equal(next.area, area, `${key} ${++stops}: ${next.name}`); }
      while (next.name !== start.name && stops < 150);
      assert.ok(stops > 3 && stops < 150, `${key} in ${area}: ${stops} stops`);
    };
    const board = async (page, setupDone = true) => {
      await page.evaluate(done => editorTest.mountBoard(done), setupDone);
      await page.getByRole('button', { name: 'Uhr', exact: true }).focus();
      await page.keyboard.press('Enter');
      await page.locator('.cal-more').waitFor();
    };

    await on('the focus stays inside the calendar and its dialogs and returns to the board', '/calendar-editor-tests', { viewport: { width: 1280, height: 1000 } }, async page => {
      await board(page);
      assert.deepEqual(await focus(page), { name: 'Schließen', area: 'cal-overlay' });
      await round(page, 'Tab', 'cal-overlay');
      await round(page, 'Shift+Tab', 'cal-overlay');
      // A new event: the title keeps the focus it has today
      await page.locator('.cal-agenda').getByRole('button', { name: 'Termin', exact: true }).click();
      assert.equal(await page.locator('.cal-title-input').evaluate(element => element === document.activeElement), true);
      await round(page, 'Tab', 'cal-editor');
      await round(page, 'Shift+Tab', 'cal-editor');
      await page.keyboard.press('Escape');
      await page.locator('.cal-editor').waitFor({ state: 'detached' });
      assert.equal((await focus(page)).area, 'cal-overlay', 'not lost to the page');
      await page.keyboard.press('Shift+Tab');
      assert.equal((await focus(page)).area, 'cal-overlay', 'backwards from the calendar itself');
      await page.keyboard.press('Tab');
      assert.equal((await focus(page)).area, 'cal-overlay');
      // A click on an empty spot in or beside the editor does not open the way to the calendar behind it
      await page.locator('.cal-agenda').getByRole('button', { name: 'Termin', exact: true }).click();
      await page.locator('.cal-title-input').fill('Elternabend');
      for (const key of ['Tab', 'Shift+Tab']) {
        await page.locator('.cal-editor h3').click();
        await page.keyboard.press(key);
        assert.equal((await focus(page)).area, 'cal-editor', `${key} after a click in the editor`);
        await page.locator('.cal-editor-backdrop').click({ position: { x: 5, y: 5 } });
        await page.keyboard.press(key);
        assert.equal((await focus(page)).area, 'cal-editor', `${key} after a click beside the editor`);
      }
      await page.getByRole('button', { name: 'Verwerfen', exact: true }).click();
      await page.locator('.cal-editor').waitFor({ state: 'detached' });
      // An existing event starts at the close button (no keyboard on touch screens) and returns to its chip
      const chip = page.locator('.cal-chip').first();
      await chip.click();
      assert.deepEqual(await focus(page), { name: 'Schließen', area: 'cal-editor' });
      await page.keyboard.press('Escape');
      assert.equal(await chip.evaluate(element => element === document.activeElement), true);
      // The day dialog is a native one with its own order
      await page.locator('.cal-more').click();
      await page.keyboard.press('Tab');
      const second = await focus(page); assert.equal(second.area, 'cal-day-dialog');
      await page.keyboard.press('Tab');
      const third = await focus(page); assert.equal(third.area, 'cal-day-dialog'); assert.notEqual(third.name, second.name);
      await page.locator('.cal-day-dialog').getByRole('button', { name: 'Termin', exact: true }).click();
      assert.equal(await page.locator('.cal-title-input').evaluate(element => element === document.activeElement), true, 'title after the day dialog');
      await page.keyboard.press('Escape');
      await page.locator('.cal-editor').waitFor({ state: 'detached' });
      // The pressed day of the year view is gone in the month view
      await page.getByRole('tab', { name: 'Jahr' }).click();
      await page.locator('.cal-mini-day.today').focus();
      await page.keyboard.press('Enter');
      await page.locator('.cal-month').waitFor();
      await page.keyboard.press('Tab');
      assert.equal((await focus(page)).area, 'cal-overlay');
      await page.keyboard.press('Escape');
      await page.locator('.cal-overlay').waitFor({ state: 'detached' });
      assert.deepEqual(await focus(page), { name: 'Uhr', area: 'board' });
      // A day with nothing but the folded timetable: the lessons it hides are no stops, the calendar ends before them
      await page.evaluate(() => {
        editorTest.link.events = [{ uid: 'lesson', summary: 'Mathe', description: 'Art: Stundenplan\nFür: Student', start: '2027-02-10T08:00:00+01:00', end: '2027-02-10T08:45:00+01:00' }];
        editorTest.mountBoard();
      });
      await page.getByRole('button', { name: 'Uhr', exact: true }).click();
      await page.locator('.cal-timetable summary').focus();
      await page.keyboard.press('Tab');
      assert.deepEqual(await focus(page), { name: 'Schließen', area: 'cal-overlay' });
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.locator('.cal-timetable summary').evaluate(element => element === document.activeElement), true);
      await page.evaluate(() => { editorTest.link.events = undefined; });
      // The first start: only the question above the calendar can be reached
      await board(page, false);
      assert.equal((await focus(page)).area, 'cal-editor');
      await round(page, 'Shift+Tab', 'cal-editor');
      await page.locator('.cal-setup .cal-btn-primary').click();
      await page.locator('.cal-setup').waitFor({ state: 'detached' });
      assert.equal((await focus(page)).area, 'cal-overlay');
    });

    const line = page => page.locator('.cal-status').allInnerTexts();
    await on('the calendar says which state it shows while the connection is lost', '/calendar-editor-tests', { viewport: { width: 1280, height: 1000 } }, async page => {
      await board(page);
      await page.clock.runFor(10_000);
      assert.deepEqual(await line(page), []);
      const cut = value => page.evaluate(value => { editorTest.link.isConnected = value; }, value);
      await cut(false); await page.clock.runFor(6_000);
      assert.deepEqual(await line(page), [], 'a drop that the first new attempt after 5 s repairs shows nothing');
      await cut(true); await page.clock.runFor(2_000);
      assert.deepEqual(await line(page), []);
      await cut(false); await page.clock.runFor(8_000);
      assert.deepEqual(await line(page), ['Keine Verbindung. Gezeigt wird der Stand von 10:00.']);
      assert.equal(await page.locator('.cal-status').getAttribute('role'), 'status');
      assert.ok(await page.locator('.cal-chip').count(), 'the last events stay');
      await page.clock.runFor(5 * 60_000);
      assert.deepEqual(await line(page), ['Keine Verbindung. Gezeigt wird der Stand von 10:00.']);
      await cut(true); await page.clock.runFor(2_000);
      assert.deepEqual(await line(page), []);
      // A tablet that slept for three hours: the dead socket looks alive for some seconds
      await page.clock.runFor(60_000);
      await page.clock.fastForward(3 * 3600_000); await page.clock.runFor(4_000);
      await cut(false); await page.clock.runFor(8_000);
      assert.deepEqual(await line(page), ['Keine Verbindung. Gezeigt wird der Stand von 10:06.']);
      // The next day the time alone would mislead
      await page.clock.fastForward(24 * 3600_000); await page.clock.runFor(31_000);
      assert.deepEqual(await line(page), ['Keine Verbindung. Gezeigt wird der Stand von Mittwoch, 10. Februar, 10:06.']);
      // A clock that was wrong and is set back: no time in the future
      await cut(true); await page.clock.runFor(60_000);
      await page.clock.setSystemTime(new Date('2027-02-10T09:00:00+01:00')); await page.clock.runFor(120_000);
      await cut(false); await page.clock.runFor(8_000);
      assert.deepEqual(await line(page), ['Keine Verbindung. Gezeigt wird der Stand von 09:01.']);
    });

    await on('the start page leaves the look of its calendar alone', '/calendar-phone-tests', { viewport: { width: 390, height: 844 } }, async page => {
      await page.evaluate(() => {
        localStorage.setItem('settings', JSON.stringify({ connection: { mode: 'live', haSettings: { url: 'ha.example', port: 8123, token: 'test' } }, misc: { language: 'de-DE' } }));
        localStorage.setItem('calendar.prefs', JSON.stringify({ regions: [], setupDone: true, view: 'week' }));
      });
      await page.reload();
      await page.evaluate(() => {
        phone.ha.events = [{ uid: 'e', summary: 'Elternabend', start: '2027-02-10T10:00:00+01:00', end: '2027-02-10T10:20:00+01:00' }];
        phone.mount('/mobile');
      });
      const reconnect = await page.locator('.mobile-home-connection button').boundingBox();
      assert.ok(reconnect.width >= 44 && reconnect.height >= 44, 'the page keeps its large buttons');
      await page.locator('.mobile-tile.calendar').click();
      // The calendar as start page: no focus ring around its close button before anything was touched
      const context = await page.context().browser().newContext({ locale: 'de-DE', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      try {
        const direct = await context.newPage();
        await direct.goto(page.url());
        await direct.evaluate(entries => { for (const [key, value] of entries) localStorage.setItem(key, value); }, await page.evaluate(() => Object.entries(localStorage)));
        await direct.reload();
        await direct.evaluate(() => phone.mount('/mobile/calendar'));
        await direct.locator('.cal-week').waitFor();
        assert.deepEqual(await direct.evaluate(() => [document.activeElement.className, document.querySelectorAll('.cal-overlay button:focus-visible').length]), ['cal-overlay', 0]);
        await direct.close();
      } finally { await context.close(); }
      const look = (selector, name) => page.locator(selector).first().evaluate((element, name) => getComputedStyle(element)[name], name);
      const accent = 'rgb(56, 189, 248)';
      await page.locator('.cal-week-event').waitFor();
      assert.equal(await look('.cal-week-event', 'borderLeftWidth'), '3px');
      assert.ok((await page.locator('.cal-week-event').boundingBox()).height < 30, '20 minutes are not stretched to a button');
      assert.equal(await look('.cal-fab', 'backgroundColor'), accent);
      assert.equal(await look('.cal-fab', 'borderTopLeftRadius'), '50%');
      assert.equal(await look('.cal-week-day.today .cal-week-num', 'color'), 'rgb(6, 18, 28)', 'dark text on the light accent');
      if (process.env.CALENDAR_SHOT) await page.screenshot({ path: `${process.env.CALENDAR_SHOT}-week.png` });
      await page.getByRole('tab', { name: '7 Tage' }).click();
      assert.equal(await look('.cal-agenda-item', 'borderLeftWidth'), '4px', 'edge in the colour of the calendar');
      if (process.env.CALENDAR_SHOT) await page.screenshot({ path: `${process.env.CALENDAR_SHOT}-days.png` });
      await page.getByRole('button', { name: 'Termin', exact: true }).last().click();
      await page.locator('.cal-title-input').fill('Elternabend');
      assert.equal(await look('.cal-editor .cal-btn-primary', 'backgroundColor'), accent);
      if (process.env.CALENDAR_SHOT) await page.screenshot({ path: `${process.env.CALENDAR_SHOT}-editor.png` });
      await page.getByRole('button', { name: 'Abbrechen', exact: true }).click();
      await page.getByRole('tab', { name: 'Jahr' }).click();
      const below = await page.locator('.cal-year').evaluate(element => element.querySelector('.current').getBoundingClientRect().bottom - element.getBoundingClientRect().bottom);
      assert.ok(below < 1, 'the current month is in view');
      const columns = {};
      for (const width of [360, 390, 430, 480, 667, 700, 768, 820, 932, 960, 1024, 1180, 1920]) {
        await page.setViewportSize({ width, height: 844 });
        const year = await page.locator('.cal-year').evaluate(element => ({ cut: element.scrollWidth - element.clientWidth,
          columns: new Set([...element.children].map(month => Math.round(month.getBoundingClientRect().left))).size }));
        assert.equal(year.cut, 0, `year view cut at ${width}`);
        columns[width] = year.columns;
        if (process.env.CALENDAR_SHOT && [390, 932].includes(width)) await page.screenshot({ path: `${process.env.CALENDAR_SHOT}-year-${width}.png` });
      }
      assert.deepEqual([390, 700, 820, 1180, 1920].map(width => columns[width]), [1, 2, 3, 4, 4]);
      // The page has its own line for a lost connection: the calendar does not add a second one
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => { phone.ha.online = false; phone.drop(); });
      await page.clock.runFor(12_000);
      await page.locator('.mobile-connection-line').waitFor();
      assert.deepEqual(await line(page), []);
    });
  }, { gpu: false, timeoutMs: 120000 });
} finally { await new Promise(resolve => server.close(resolve)); }

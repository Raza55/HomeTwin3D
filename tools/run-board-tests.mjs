// The whole board with the public demo model in a real browser (software rendering, invented Home Assistant).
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
await build({ entryPoints: [here('./board.fixture.tsx')], outfile: here('../.qa/board-tests.js'),
  bundle: true, format: 'iife', globalName: 'board', jsx: 'automatic', external: ['*.woff2', '*.png', '*.jpg', '*.svg', '*.webp'],
  define: { 'import.meta.env': '{"DEV":false,"MODE":"qa","BASE_URL":"./"}', 'process.env.NODE_ENV': '"production"', __HOMETWIN_BUILD__: '"qa"' } });
const files = {
  '/': ['text/html', '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/test.css"><body><script src="/test.js"></script></body>'],
  '/test.js': ['text/javascript', await readFile(here('../.qa/board-tests.js'))],
  '/test.css': ['text/css', await readFile(here('../.qa/board-tests.css'))],
  '/model.glb': ['model/gltf-binary', await readFile(here('../public/simulation_model.glb'))],
};
const server = createServer((req, res) => {
  const [type, body] = files[new URL(req.url, 'http://x').pathname] ?? [];
  if (!type) { res.statusCode = 404; res.end(); return; }
  res.setHeader('Content-Type', type.startsWith('text') ? `${type}; charset=utf-8` : type);
  res.end(body);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${server.address().port}`;

try {
  await withBrowser(async browser => {
    /** One board per topic, in fresh storage. */
    const on = async (topic, hash, run, { touch = false, strict = false, setup, until = () => board.ready() } = {}) => {
      if (process.env.BOARD_ONLY && !topic.includes(process.env.BOARD_ONLY)) return;
      const context = await browser.newContext({ viewport: { width: 900, height: 600 }, locale: 'de-DE', timezoneId: 'Europe/Berlin', hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.route(url => url.origin !== origin, route => route.abort());
      try {
        await page.goto(`${origin}/?off=exterior,shadows${hash}`);
        await page.evaluate(() => board.prepare());
        if (setup) await page.evaluate(setup);
        await page.evaluate(value => board.start(value), strict);
        await page.waitForFunction(until);
        await run(page);
        assert.deepEqual(errors, []);
        console.log('PASS:', topic);
      } catch (error) {
        if (process.env.BOARD_SHOT) await page.screenshot({ path: `${process.env.BOARD_SHOT}-failed.png` }).catch(() => {});
        throw error;
      } finally { await page.close(); await context.close(); }
    };
    const focused = page => page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.tagName);
    const frames = page => page.evaluate(() => board.frames());
    /** Also with the focus on the body, where a tapped button that was removed or disabled leaves it. */
    const boardKeysOff = async page => {
      await page.evaluate(() => document.activeElement.blur());
      await page.keyboard.press('s');
      await page.waitForTimeout(300);
      assert.equal(await page.locator('.settings-modal').count(), 0, 'the keys of the board are off');
    };

    await on('the shopping list lies above the living board', '', async page => {
      const button = page.locator('.hud-shopping');
      const name = await button.getAttribute('aria-label');
      await page.evaluate(() => { window.canvas = document.querySelector('.dashboard > canvas'); });
      const before = await page.evaluate(() => board.camera());
      const sockets = await page.evaluate(() => board.opened);
      await button.click();
      await page.getByRole('checkbox', { name: /Milch/ }).waitFor();
      const drawn = await frames(page);
      for (let i = 0; i < 40; i++) { await page.mouse.move(300 + i, 300); await page.waitForTimeout(20); }
      assert.equal(await frames(page), drawn, 'nothing is drawn behind the list');
      assert.equal(await page.evaluate(() => board.opened), sockets, 'the list opens no connection of its own');
      if (process.env.BOARD_SHOT) await page.screenshot({ path: `${process.env.BOARD_SHOT}-shopping.png` });
      await boardKeysOff(page);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.shopping-page'));
      assert.equal(await page.evaluate(() => window.canvas.isConnected && !document.querySelector('.model-load-overlay')), true);
      await page.waitForFunction(count => board.frames() > count, drawn);
      assert.deepEqual(await page.evaluate(() => board.camera()), before);
      assert.equal(await focused(page), name);
    });

    await on('the back button leads from the shopping list to the board', '', async page => {
      const list = page.locator('.shopping-page'), button = page.locator('.hud-shopping');
      await page.evaluate(() => { window.canvas = document.querySelector('.dashboard > canvas'); });
      const entries = await page.evaluate(() => history.length);
      for (const leave of [() => page.goBack(), () => page.keyboard.press('Escape'), () => page.goBack()]) {
        await button.click();
        await list.waitFor();
        await page.waitForTimeout(200);
        assert.equal(await list.count(), 1, 'the list stays open');
        assert.equal(await page.evaluate(() => history.length), entries + 1, 'one entry, however often it opens');
        await leave();
        await list.waitFor({ state: 'detached' });
        await page.waitForFunction(() => !history.state?.overlay);
        assert.equal(await page.evaluate(() => window.canvas.isConnected), true, 'the board was never left');
      }
    }, { strict: true });

    // The board connects only once its model is there, so the list may not wait for it.
    await on('without the 3D model the shopping list brings its own connection', '', async page => {
      await page.locator('.model-load-card').waitFor();
      await page.locator('.hud-shopping').click();
      await page.getByRole('checkbox', { name: /Milch/ }).waitFor();
      await page.getByRole('link', { name: 'Zurück zum Board' }).click();
      await page.locator('.model-load-card').waitFor();
    }, { setup: () => board.breakModel(), until: () => document.querySelector('.model-load-card') });

    await on('the calendar pauses the board as well', '', async page => {
      await page.locator('.hud-clock-button').click();
      await page.locator('.cal-overlay').waitFor();
      await page.waitForTimeout(300);
      const drawn = await frames(page);
      for (let i = 0; i < 40; i++) { await page.mouse.move(300 + i, 300); await page.waitForTimeout(20); }
      assert.equal(await frames(page), drawn);
      await boardKeysOff(page);
      await page.locator('.cal-overlay').getByRole('button', { name: /schließen/i }).first().click();
      await page.waitForFunction(count => board.frames() > count, drawn);
    });

    await on('the space bar presses a focused button and recentres from the plan', '', async page => {
      const filter = page.locator('.dashboard-marker-filter button').first();
      assert.equal(await filter.getAttribute('aria-pressed'), 'true');
      await filter.focus();
      await page.keyboard.press('Space');
      assert.equal(await filter.getAttribute('aria-pressed'), 'false');
      // The letter keys still work after a click on a button of the board.
      await page.keyboard.press('s');
      await page.locator('.settings-modal').waitFor();
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.settings-modal'));

      // Two and a half turns further: the way home is half a turn at most.
      const home = await page.evaluate(() => { const { alpha } = board.camera(); board.turn(4 * Math.PI + 2.5); return alpha; });
      await page.evaluate(() => board.recordTurn());
      await page.locator('.dashboard > canvas').focus();
      await page.keyboard.press('Space');
      await page.waitForFunction(() => board.still());
      const { alpha, travelled } = await page.evaluate(() => ({ ...board.camera(), travelled: board.travelled() }));
      assert.ok(Math.abs(alpha - home - 4 * Math.PI) < .01, `home after ${alpha - home} rad`);
      assert.ok(travelled > 2.4 && travelled < 2.6, `turned ${travelled} rad`);
      // At home after some full turns is still at home.
      await page.evaluate(() => { board.recordTurn(); });
      await page.keyboard.press('Space');
      await page.waitForTimeout(500);
      assert.ok(await page.evaluate(() => board.travelled()) < .01);
    });

    await on('the space bar confirms the home view with the focus still on the gear', '', async page => {
      await page.keyboard.press('s');
      await page.locator('.settings-modal').waitFor();
      await page.locator('[data-settings-section="view"]').click();
      await page.getByRole('button', { name: 'Startansicht ändern' }).click();
      await page.locator('.home-view-overlay').waitFor();
      await page.locator('.hud-settings').first().focus();
      await page.evaluate(() => board.turn(1));
      await page.keyboard.press('Space');
      await page.waitForFunction(() => !document.querySelector('.home-view-overlay'));
      assert.equal(await page.locator('.settings-modal').count(), 0);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('settings')).controls.homeView.alpha), (await page.evaluate(() => board.camera())).alpha);
    });

    await on('a lost picture is named and the button reloads the page', '', async page => {
      await page.evaluate(() => board.loseGraphics());
      const card = page.getByRole('alert');
      await card.waitFor();
      assert.match(await card.innerText(), /3D Ansicht ist ausgefallen/);
      if (process.env.BOARD_SHOT) await page.screenshot({ path: `${process.env.BOARD_SHOT}-graphics.png` });
      await Promise.all([page.waitForEvent('load'), card.getByRole('button', { name: 'Seite neu laden' }).click()]);
    }, { setup: () => board.useUpReloads() });

    await on('the editor names it, too, and never reloads by itself', '#/editor', async page => {
      await page.evaluate(() => { window.kept = true; board.loseGraphics(); });
      const card = page.getByRole('alert');
      await card.waitFor();
      assert.match(await card.innerText(), /Speichere zuerst/);
      assert.equal(await page.evaluate(() => window.kept), true);
    });

    for (const [device, touch, sizes, setup] of [
      ['with a mouse', false, [[1280, 800], [900, 600], [768, 1024], [390, 844]]],
      ['on a touch screen', true, [[1180, 820], [820, 1180], [600, 960], [844, 390], [390, 844]]],
      // Installed on the home screen: date, weather and toolbar form their own row below the logo.
      ['on a wall tablet', true, [[1180, 820], [820, 1180], [768, 1024], [390, 844]], () => board.asWallTablet()],
    ]) await on(`the line about the lost connection covers no control ${device}`, '', async page => {
      await page.waitForFunction(() => board.boardConnected() && board.count('get_config') > 0);
      await page.evaluate(() => { board.ha.online = false; board.drop(); });
      await page.locator('.command-notice.visible').waitFor();
      const found = {};
      for (const [width, height, walk] of [...sizes, [...sizes.at(-1), true]]) {
        await page.setViewportSize({ width, height });
        if (walk) await page.getByRole('button', { name: /^Ansicht:/ }).click();
        await page.waitForTimeout(400);
        if (process.env.BOARD_SHOT) await page.screenshot({ path: `${process.env.BOARD_SHOT}-lost-${touch ? 'touch-' : ''}${width}${walk ? '-walk' : ''}.png` });
        const covered = await page.evaluate(() => {
          const line = document.querySelector('.command-notice').getBoundingClientRect();
          return [...document.querySelectorAll('.dashboard button, .dashboard a, .time-display')].filter(control => {
            const box = control.getBoundingClientRect();
            return control.checkVisibility({ opacityProperty: true, visibilityProperty: true })
              && box.left < line.right && box.right > line.left && box.top < line.bottom && box.bottom > line.top;
          }).map(control => control.getAttribute('aria-label') ?? control.className);
        });
        if (covered.length) found[`${width} x ${height}`] = covered;
      }
      assert.deepEqual(found, {});
    }, { touch, setup });

    await on('touch devices get their own hint for the walk', '', async page => {
      await page.getByRole('button', { name: /^Ansicht:/ }).tap();
      const hint = page.locator('.walkthrough-controls > span');
      await hint.waitFor();
      assert.match(await hint.innerText(), /Tür antippen/);
      assert.doesNotMatch(await hint.innerText(), /WASD|Esc/);
      if (process.env.BOARD_SHOT) await page.screenshot({ path: `${process.env.BOARD_SHOT}-walk.png` });
    }, { touch: true });
  }, { gpu: false, timeoutMs: 240_000 });
} finally { server.closeAllConnections(); await new Promise(done => server.close(done)); }

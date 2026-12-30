import { build } from 'esbuild';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

// Use the machine's bounded browser launcher; never launch Playwright directly.
const require = createRequire(import.meta.url);
const { withBrowser } = require(process.env.SAFE_BROWSER_MODULE || resolve(process.env.USERPROFILE || process.env.HOME, '.claude/tools/safe-browser.cjs'));
const { outputFiles: [bundle] } = await build({ entryPoints: [fileURLToPath(new URL('./ha-views.fixture.tsx', import.meta.url))], write: false,
  bundle: true, format: 'iife', globalName: 'views', jsx: 'automatic', loader: { '.css': 'empty' },
  define: { 'import.meta.env': '{"DEV":false,"MODE":"qa","BASE_URL":"./"}', 'process.env.NODE_ENV': '"development"' } });
const server = createServer((req, res) => {
  res.setHeader('Content-Type', req.url === '/test.js' ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8');
  res.end(req.url === '/test.js' ? bundle.text : '<!doctype html><body><script src="/test.js"></script></body>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  await withBrowser(async browser => {
    const page = await browser.newPage();
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    try {
      await page.clock.install();
      await page.goto(`http://127.0.0.1:${server.address().port}/?markers=dom`);
      const pending = count => page.waitForFunction(count => views.pending() === count, count);
      const answer = values => page.evaluate(values => views.answer(values), values);
      const both = (tv, lamp) => ({ 'sensor.plug_tv_energy': tv, 'sensor.example_lamp_energy': lamp });
      const lines = selector => page.locator(selector).evaluateAll(nodes => nodes.map(node => node.textContent.replace(/\u00a0/g, ' ')));
      const total = async () => (await lines('.energy-totals strong'))[1];
      const until = async (read, expected, message) => {
        for (let i = 0; i < 100; i++) { if (JSON.stringify(await read()) === JSON.stringify(expected)) return; await new Promise(r => setTimeout(r, 20)); }
        assert.deepEqual(await read(), expected, message);
      };
      const zeros = async () => (await page.locator('body').innerText()).match(/(?<![\d,.])0 (?:kWh|%)/g);

      // Energy view: a number appears only once it is known
      await page.evaluate(() => views.showEnergy());
      await pending(1);
      await until(total, '…', 'the first answer is still loading');
      await page.locator('.energy-periods button').nth(1).click(); // today
      await until(() => lines('.energy-value'), ['…', '…']);
      await until(() => lines('.energy-legend b'), ['…']);
      assert.equal(await zeros(), null, 'no zero stands in for an unknown value');
      await answer(both(3, 1));
      await until(total, '4 kWh');
      await until(() => lines('.energy-value'), ['3 kWh75 %', '1 kWh25 %']);
      // A failed refresh keeps the last values, says so and comes back after 15 seconds
      await page.clock.runFor(300_000); await pending(1);
      await answer(null);
      await page.locator('.energy-note').waitFor();
      assert.equal(await total(), '4 kWh');
      await page.clock.runFor(15_000); await pending(1);
      await answer(both(3, 2));
      await until(total, '5 kWh');
      assert.equal(await page.locator('.energy-note').count(), 0);
      // Another period: the values of the day do not count for the week, a failure leaves them unknown
      await page.locator('.energy-periods button').nth(2).click();
      await until(total, '…'); await pending(1);
      await answer(null);
      await page.locator('.energy-note').waitFor();
      assert.equal(await total(), '…'); assert.equal(await zeros(), null);
      await page.clock.runFor(15_000); await pending(1);
      await answer({ 'sensor.plug_tv_energy': 30 });
      await until(total, '30 kWh', 'a consumer missing in a successful answer counts as 0');
      // Hiding and showing a layer: only the values that are not known yet are open
      const lightLayer = page.locator('.energy-layers button').nth(2);
      await lightLayer.click();
      await until(total, '30 kWh'); await pending(1); await answer({ 'sensor.plug_tv_energy': 30 });
      await page.waitForFunction(() => views.pending() === 0);
      await page.clock.runFor(50);
      await lightLayer.click(); await pending(1);
      await until(total, '…');
      await until(() => lines('.energy-value'), ['30 kWh', '…']);
      await answer(both(30, 10));
      await until(total, '40 kWh');
      await page.evaluate(() => views.clear());

      // The registry lists are shared: the energy view has read all three already
      await page.evaluate(() => { views.requests(); views.reconnect(); });
      await page.evaluate(() => { views.showBattery(false); views.showBattery(true); });
      await page.locator('.battery-warning-marker').waitFor({ state: 'attached' });
      assert.deepEqual(await page.evaluate(() => views.requests()), ['config/entity_registry/list']);
      for (const cover of ['cover.a', 'cover.b', 'cover.a']) {
        await page.evaluate(cover => views.showBlind(cover), cover);
        await page.locator('.blind-room strong', { hasText: 'Den' }).first().waitFor();
        await page.evaluate(() => views.showBlind(null));
      }
      assert.deepEqual((await page.evaluate(() => views.requests())).sort(), ['config/area_registry/list', 'config/device_registry/list'], 'popups ask neither for states nor for known lists');
      // Opened while the board still connects: the login comes before the first states
      await page.evaluate(() => views.showBlind('cover.a', {}));
      await page.locator('.blind-room strong', { hasText: 'Den' }).first().waitFor({ timeout: 5000 });
      await page.evaluate(() => { views.showBlind(null); views.requests(); });
      await page.evaluate(() => views.showWasher());
      await page.waitForFunction(() => document.querySelector('.appliance-controls select')?.value === 'cotton');
      assert.ok(!(await page.evaluate(() => views.requests())).some(type => type.includes('registry')), 'the washer popup uses the shared list');
      await page.evaluate(() => views.clear());
      assert.deepEqual(errors, []);
      console.log('PASS: energy view (loading, failure, retry, periods, layers) and shared registry lists in the battery, blind and washer controls');
    } finally { await page.close(); }
  }, { gpu: false, timeoutMs: 60000 });
} finally { await new Promise(resolve => server.close(resolve)); }

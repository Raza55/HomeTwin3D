import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Use the machine's bounded Chromium launcher; never launch Playwright directly.
const require = createRequire(import.meta.url);
const { withBrowser } = require(process.env.SAFE_BROWSER_MODULE || resolve(process.env.USERPROFILE || process.env.HOME, '.claude/tools/safe-browser.cjs'));
const output = new URL('../.qa/marker-react-tests.js', import.meta.url);
await mkdir(new URL('../.qa/', import.meta.url), { recursive: true });
await build({ entryPoints: [fileURLToPath(new URL('./marker-react.test.tsx', import.meta.url))], outfile: fileURLToPath(output),
  bundle: true, format: 'iife', globalName: 'markerTests', jsx: 'automatic', loader: { '.css': 'empty' },
  define: { 'import.meta.env': '{"DEV":false,"MODE":"qa","BASE_URL":"./"}', 'process.env.NODE_ENV': '"development"' } });
const touchOutput = new URL('../.qa/marker-touch-tests.js', import.meta.url);
await build({ entryPoints: [fileURLToPath(new URL('./marker-touch.fixture.ts', import.meta.url))], outfile: fileURLToPath(touchOutput),
  bundle: true, format: 'iife', globalName: 'touchTests', define: { 'import.meta.env': '{"DEV":false,"MODE":"qa","BASE_URL":"./"}' } });
const scripts = { '/test.js': await readFile(output), '/touch.js': await readFile(touchOutput) };
const pages = { '/touch': '<!doctype html><body style="margin:0"><canvas style="width:640px;height:480px;touch-action:none;display:block"></canvas><script src="/touch.js"></script></body>' };
const server = createServer((req, res) => {
  const script = scripts[req.url];
  res.setHeader('Content-Type', script ? 'text/javascript' : 'text/html');
  res.end(script ?? pages[req.url] ?? '<!doctype html><script src="/test.js"></script>');
});

/** Real touches on markers drawn by WebGL, over a real camera (tools/marker-touch.fixture.ts). */
async function runTouchTests(browser) {
  const context = await browser.newContext({ viewport: { width: 640, height: 480 }, hasTouch: true });
  try {
    const page = await context.newPage();
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const cdp = await context.newCDPSession(page);
    // Before the engine starts: Babylon reads the number of touch points only once.
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await page.goto(`http://127.0.0.1:${server.address().port}/touch`);
    await page.waitForFunction(() => touchTests.place('lamp').visible && touchTests.place('door').visible && touchTests.result().resting);
    const [lamp, door] = await page.evaluate(() => [touchTests.place('lamp'), touchTests.place('door')]);
    const floor = { x: 320, y: 440 };
    const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ id, x: p.x, y: p.y })) });
    const by = (p, dx) => ({ x: p.x + dx, y: p.y });
    // Each move takes one or two frames here; a small one must end before the long press starts.
    const swipe = async (from, distance = 120) => { const steps = Math.ceil(distance / 10); for (let i = 1; i <= steps; i++) await send('touchMove', [by(from, distance * i / steps)]); };
    const gesture = async (run, handled = true, end = 'touchEnd') => {
      await page.evaluate(ok => touchTests.reset(ok), handled);
      await run();
      await send(end, []);
      await page.waitForTimeout(600); // inertia
      return page.evaluate(() => touchTests.result());
    };
    // Both fingers move apart by the same distance; the one at `first` lands first.
    const pinch = (first, second, hold = 30) => gesture(async () => {
      await send('touchStart', [first]); await page.waitForTimeout(hold);
      await send('touchStart', [first, second]);
      const side = Math.sign(second.x - first.x);
      for (let i = 1; i <= 12; i++) await send('touchMove', [by(first, -side * i * 5), by(second, side * i * 5)]);
    });
    const drag = (from, distance, hold = 0, handled = true) => gesture(async () => {
      await send('touchStart', [from]); await page.waitForTimeout(hold);
      await swipe(from, distance);
    }, handled);
    const tap = from => gesture(() => send('touchStart', [from]));
    const still = { turned: 0, tilted: 0, zoom: 1, resting: true };
    const checks = {
      async 'tap opens the marker only'() {
        for (const marker of [lamp, door]) assert.deepEqual(await tap(marker), { ...still, clicks: 1, actions: 0, cancels: 0, downs: 0, taps: 0 });
      },
      async 'a tap with a little jitter still opens it'() {
        assert.deepEqual(await drag(lamp, 8), { ...still, clicks: 1, actions: 0, cancels: 0, downs: 0, taps: 0 });
      },
      async 'long press runs the action only'() {
        assert.deepEqual(await drag(lamp, 0, 650), { ...still, clicks: 0, actions: 1, cancels: 0, downs: 0, taps: 0 });
      },
      async 'a finger that slides away after the long press does nothing more'() {
        assert.deepEqual(await drag(lamp, 120, 650), { ...still, clicks: 0, actions: 1, cancels: 0, downs: 0, taps: 0 });
      },
      async 'dragging from a marker turns the plan like dragging the floor'() {
        const reference = await drag(floor, 120);
        assert.ok(Math.abs(reference.turned) > 10, JSON.stringify(reference));
        for (const [marker, hold, handled, actions] of [[lamp, 0, true, 0], [door, 0, true, 0], [door, 650, true, 0], [lamp, 650, false, 1]]) {
          const dragged = await drag(marker, 120, hold, handled);
          assert.ok(Math.abs(dragged.turned - reference.turned) < 3, JSON.stringify({ reference, dragged }));
          assert.deepEqual(dragged, { ...still, turned: dragged.turned, clicks: 0, actions, cancels: 1, downs: 1, taps: 0 });
        }
      },
      async 'pinching with either finger on a marker zooms without turning'() {
        const across = { x: 520, y: lamp.y };
        const reference = await pinch({ x: 200, y: 440 }, { x: 400, y: 440 });
        assert.ok(reference.zoom > 1.05 && Math.abs(reference.turned) < 1, JSON.stringify(reference));
        for (const [first, second, claimed] of [[lamp, across, 1], [across, lamp, 0], [lamp, door, 1]]) {
          const pinched = await pinch(first, second);
          assert.ok(pinched.zoom > 1.05 && Math.abs(pinched.turned) < 1 && Math.abs(pinched.tilted) < 1, JSON.stringify({ reference, pinched }));
          assert.deepEqual([pinched.clicks, pinched.actions, pinched.cancels, pinched.taps, pinched.resting], [0, 0, claimed, 0, true], JSON.stringify(pinched));
        }
      },
      async 'a second finger after the long press zooms as well'() {
        const pinched = await pinch(lamp, { x: 520, y: lamp.y }, 650);
        assert.ok(pinched.zoom > 1.05 && Math.abs(pinched.turned) < 1, JSON.stringify(pinched));
        assert.deepEqual([pinched.clicks, pinched.actions, pinched.taps, pinched.resting], [0, 1, 0, true], JSON.stringify(pinched));
      },
      async 'a cancelled touch opens nothing and the next one works'() {
        const cancelled = await gesture(() => send('touchStart', [lamp]), true, 'touchCancel');
        assert.deepEqual(cancelled, { ...still, clicks: 0, actions: 0, cancels: 1, downs: 0, taps: 0 });
        const midDrag = await gesture(async () => { await send('touchStart', [lamp]); await swipe(lamp); }, true, 'touchCancel');
        assert.ok(Math.abs(midDrag.turned) > 10 && !midDrag.clicks && !midDrag.taps, JSON.stringify(midDrag));
        assert.equal((await tap(door)).clicks, 1);
        assert.ok(Math.abs((await drag(floor, 120)).turned) > 10);
      },
      async 'a touch whose release never arrived does not block the camera'() {
        const pinchFloor = () => pinch({ x: 200, y: 440 }, { x: 400, y: 440 });
        const reference = await pinchFloor();
        await page.evaluate(at => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 77,
          pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: at.x, clientY: at.y })), door);
        const pinched = await pinchFloor();
        assert.ok(pinched.zoom > 1.05, JSON.stringify({ reference, pinched }));
        assert.deepEqual([pinched.downs, pinched.clicks, pinched.resting], [reference.downs, 0, true], 'the camera gets the two real fingers only');
        assert.ok(Math.abs((await drag(floor, 120)).turned) > 10, 'one finger turns the plan again');
      },
      async 'the mouse keeps its behaviour: a marker is no handle for the camera'() {
        await page.evaluate(() => touchTests.reset());
        await page.mouse.move(lamp.x, lamp.y); await page.mouse.down();
        await page.mouse.move(lamp.x + 60, lamp.y, { steps: 6 }); await page.mouse.up();
        await page.waitForTimeout(300);
        const { turned, clicks, downs } = await page.evaluate(() => touchTests.result());
        assert.deepEqual([turned, clicks, downs], [0, 0, 0]);
      },
    };
    for (const [name, check] of Object.entries(checks)) {
      try { await check(); } catch (error) { error.message = `${name}: ${error.message}`; throw error; }
    }
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('PASS: marker touches:', Object.keys(checks).join('; '));
  } finally { await context.close(); }
}
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  await withBrowser(async browser => {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.addInitScript(() => localStorage.setItem('hometwin:installation', JSON.stringify({ entities: {
        'automation.tv_dial_hdmi1': 'automation.test_tv_control',
        'media_player.living_room_receiver': 'media_player.test_receiver',
        'media_player.living_room_tv': 'media_player.test_tv',
      } })));
      await page.goto(`http://127.0.0.1:${server.address().port}/?markers=dom`);
      console.log(await page.evaluate(() => markerTests.runMarkerTests()));
      if (errors.length) throw new Error(errors.join('\n'));
    } finally { await page.close(); }
    await runTouchTests(browser);
  }, { gpu: false, timeoutMs: 120000 });
} finally { await new Promise(resolve => server.close(resolve)); }

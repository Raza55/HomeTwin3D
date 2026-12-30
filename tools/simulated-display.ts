/**
 * A display with its own clock for tests of the render loop: animation frames, timers and
 * performance.now() advance together, so a minute without input takes no time and every frame
 * comes exactly on a display refresh. Call restore() when done.
 */
export function simulateDisplay({ refreshRate = 60, search = '?device=tablet' } = {}) {
  const refresh = 1000 / refreshRate;
  let now = 1000, nextRefresh = now + refresh, nextId = 1;
  const frames = new Map<number, (time: number) => void>();
  const timers = new Map<number, { at: number; run: () => void }>();
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const clock = { now: () => now };
  const target = {
    addEventListener: (type: string, run: (event: unknown) => void) => { listeners.set(type, (listeners.get(type) ?? new Set()).add(run)); },
    removeEventListener: (type: string, run: (event: unknown) => void) => { listeners.get(type)?.delete(run); },
  };
  // Enough of a 2D canvas for the drawn weather textures.
  const context = new Proxy({}, { get: (_target, key) => /^create.*Gradient$/.test(String(key)) ? () => ({ addColorStop() {} }) : () => undefined, set: () => true });
  const location = { search, hash: '' };
  const stubs: Record<string, unknown> = {
    performance: clock,
    location,
    window: {
      ...target, location, performance: clock, devicePixelRatio: 1,
      requestAnimationFrame: (run: (time: number) => void) => { frames.set(nextId, run); return nextId++; },
      cancelAnimationFrame: (id: number) => { frames.delete(id); },
    },
    document: { ...target, hidden: false, createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => context }) },
    // Browsers drop the fraction of a delay.
    setTimeout: (run: () => void, delay = 0) => { timers.set(nextId, { at: now + Math.max(1, Math.floor(delay)), run }); return nextId++; },
    clearTimeout: (id: number) => { timers.delete(id); },
  };
  const originals = Object.keys(stubs).map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  for (const [name, value] of Object.entries(stubs)) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });

  return {
    /** Lets `ms` pass: due timers first, then the animation frames of each refresh. */
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const next = Math.min(nextRefresh, ...[...timers.values()].map(timer => timer.at));
        if (next > end) break;
        now = Math.max(now, next);
        for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.run(); }
        if (now < nextRefresh) continue;
        nextRefresh += refresh;
        const due = [...frames.values()];
        frames.clear();
        for (const run of due) run(now);
      }
      now = end;
    },
    /** Sends an event to the window and document listeners. */
    send(type: string) { for (const run of [...listeners.get(type) ?? []]) run({ type }); },
    restore() {
      for (const [name, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete (globalThis as Record<string, unknown>)[name];
      }
    },
  };
}

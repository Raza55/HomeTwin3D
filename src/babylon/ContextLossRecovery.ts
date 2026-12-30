import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import { RELOAD_HOLD_LIMIT_MS, reloadAfterRestore } from '../services/reloadGuard';

export { reloadAfterRestore };

/**
 * Safari on iPadOS drops the WebGL context under GPU memory pressure, after the
 * screen was locked or when the tab stayed in the background. The HUD stays, but
 * the canvas turns empty. Babylon rebuilds all GPU resources when the browser
 * restores the context; WebKit often never does. Without a restore within a few
 * seconds the page reloads (only while visible, at most a few times in ten
 * minutes, so a device that keeps losing its context does not reload all the time).
 *
 * A restored context is not enough either: Babylon's rebuild leaves out merged
 * surfaces, so floors and walls stay missing. The board therefore reloads after a
 * restore, too. Neither reload happens while someone types or a form is open, and
 * never in the editor (unsaved work, see reloadGuard.ts).
 *
 * Where no reload follows, `onGivenUp` lets the page say so and offer one. At the
 * reload limit the next attempt comes as soon as the limit allows it.
 *
 * Counts survive the reload (sessionStorage) and show in the `?perf` overlay.
 */
const RESTORE_TIMEOUT_MS = 4000;
const RELOAD_WINDOW_MS = 10 * 60_000;
const MAX_RELOADS_PER_WINDOW = 3;
const STATS_KEY = 'hometwin.contextLoss';
/** Signs of someone at the page; coming back to it counts as well. */
const INPUT_EVENTS = ['pointerdown', 'keydown', 'visibilitychange'] as const;

interface Stats { lost: number; restored: number; reloads: number[] }

function readStats(): Stats {
  try {
    const stored = JSON.parse(sessionStorage.getItem(STATS_KEY) ?? 'null') as Partial<Stats> | null;
    if (stored) return { lost: stored.lost ?? 0, restored: stored.restored ?? 0, reloads: stored.reloads ?? [] };
  } catch { /* storage blocked: counts stay per page */ }
  return { lost: 0, restored: 0, reloads: [] };
}

let stats = readStats();
function saveStats(): void {
  try { sessionStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch { /* see readStats */ }
}

/** Overlay text, e.g. "ctx lost 2 restored 1 reloads 1". */
export function contextLossSummary(): string {
  return `ctx lost ${stats.lost} restored ${stats.restored} reloads ${stats.reloads.length}`;
}

/**
 * Calls `onRestored` after Babylon rebuilt the context; reloads when it never comes
 * back. `onGivenUp`: the view is empty or incomplete and no reload follows for now.
 */
export function installContextLossRecovery(engine: AbstractEngine, onRestored: () => void, onGivenUp?: () => void): () => void {
  // One timer for every step: a new loss, a restore or the end of the scene replaces what was planned.
  let timer: ReturnType<typeof setTimeout> | null = null;
  let waitingForVisible = false;
  let contextLost = false, lastInput = 0;

  const later = (step: () => void, delay: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; step(); }, delay);
  };
  const reloadWhenFree = () => {
    const answer = reloadAfterRestore();
    // A restored editor is usable again. Without a context it stays empty, and only the user knows what is unsaved.
    if (answer === 'no') { if (contextLost) onGivenUp?.(); }
    // A forgotten form must not leave a wall tablet without floors and walls for good. Nobody loses a
    // text while writing it, though, or by returning to a tab that lost its context in the background.
    else if (answer === 'wait' && performance.now() - lastInput <= RELOAD_HOLD_LIMIT_MS) later(reloadWhenFree, 2000);
    else reload();
  };

  const reload = () => {
    if (document.hidden) {
      // A hidden page may still get its context back when shown again.
      if (!waitingForVisible) { waitingForVisible = true; document.addEventListener('visibilitychange', onVisible); }
      return;
    }
    const now = Date.now();
    stats.reloads = stats.reloads.filter(time => now - time < RELOAD_WINDOW_MS);
    if (stats.reloads.length >= MAX_RELOADS_PER_WINDOW) {
      console.error('[ContextLoss] reload limit reached');
      onGivenUp?.();
      later(reloadWhenFree, RELOAD_WINDOW_MS - (now - stats.reloads[0]) + 1000);
      return;
    }
    stats.reloads.push(now);
    saveStats();
    console.warn('[ContextLoss] reloading');
    location.reload();
  };
  const onVisible = () => {
    if (document.hidden) return;
    waitingForVisible = false;
    document.removeEventListener('visibilitychange', onVisible);
    later(reloadWhenFree, RESTORE_TIMEOUT_MS);
  };

  const onInput = () => { lastInput = performance.now(); };
  INPUT_EVENTS.forEach(type => document.addEventListener(type, onInput, { passive: true, capture: true }));

  const lost = engine.onContextLostObservable.add(() => {
    stats.lost++;
    saveStats();
    console.warn('[ContextLoss] WebGL context lost');
    contextLost = true; onInput();
    later(reloadWhenFree, RESTORE_TIMEOUT_MS);
  });
  const restored = engine.onContextRestoredObservable.add(() => {
    stats.restored++;
    saveStats();
    console.warn('[ContextLoss] WebGL context restored');
    contextLost = false; onInput();
    if (waitingForVisible) { waitingForVisible = false; document.removeEventListener('visibilitychange', onVisible); }
    onRestored();
    later(reloadWhenFree, 200);
  });

  return () => {
    if (timer) clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
    INPUT_EVENTS.forEach(type => document.removeEventListener(type, onInput, { capture: true }));
    engine.onContextLostObservable.remove(lost);
    engine.onContextRestoredObservable.remove(restored);
  };
}

/**
 * New app versions: open tablets keep running the old bundle until they reload,
 * and after an add-on update the old hashed chunks are gone from the server. The
 * build writes version.json (vite.config.ts); this module polls it, reloads once
 * nobody interacts, and reloads after a failed chunk load (at most once a minute).
 */

import { mayReload } from './reloadGuard.ts';

declare const __HOMETWIN_BUILD__: string;

/** True when the server offers a different production build than the one running. */
export function isNewerBuild(current: string | undefined, remote: unknown): boolean {
  if (!current || current === 'dev') return false;
  if (typeof remote !== 'string' || !remote || remote === 'dev') return false;
  return remote !== current;
}

/** Chunk load failures (Chrome/Edge, Firefox, Safari wording). */
export function isChunkLoadError(error: unknown): boolean {
  const message = String((error as Error)?.message ?? error ?? '');
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to fetch dynamically|Unable to preload CSS/i.test(message);
}

const RELOAD_KEY = 'hometwin:staleReload';
const TRIED_KEY = 'hometwin:buildReloadFor';

/** Allows one automatic reload per minute, so a broken server cannot cause a reload loop. */
export function mayReloadNow(now: number, last: number | null, minGapMs = 60_000): boolean {
  return last === null || !Number.isFinite(last) || now - last >= minGapMs || now < last;
}

/** Reload for stale chunks or a new build; returns false when a reload just happened. */
export function reloadOnce(): boolean {
  let last: number | null = null;
  try {
    const raw = sessionStorage.getItem(RELOAD_KEY);
    last = raw === null ? null : Number(raw);
  } catch { /* storage blocked: still reload once */ }
  if (!mayReloadNow(Date.now(), last)) return false;
  try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch { /* ignore */ }
  window.location.reload();
  return true;
}

function versionUrl(): string {
  // The add-on build uses a relative base ('./'), so resolve against the page.
  return new URL('version.json', new URL(import.meta.env.BASE_URL, window.location.href)).href;
}

async function fetchRemoteBuild(): Promise<string | null> {
  try {
    const response = await fetch(versionUrl(), { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const data = await response.json() as { build?: unknown };
    return typeof data?.build === 'string' ? data.build : null;
  } catch {
    return null;
  }
}

/**
 * Poll version.json and reload when a newer build is deployed, with the same
 * quiet rule as watchSharedUpdates: 20 s without pointer or key input, the page
 * visible and nothing half entered (reloadGuard.ts). Development builds ('dev')
 * never reload.
 */
export function watchBuildUpdates(intervalMs = 5 * 60_000, quietMs = 20_000): () => void {
  const current = typeof __HOMETWIN_BUILD__ === 'string' ? __HOMETWIN_BUILD__ : 'dev';
  if (current === 'dev') return () => {};
  let lastInput = Date.now();
  const onInput = () => { lastInput = Date.now(); };
  const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
  events.forEach(type => window.addEventListener(type, onInput, { passive: true, capture: true }));
  let waiting = false;
  let stopped = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  const tryReload = () => {
    if (stopped) return;
    const idle = Date.now() - lastInput;
    if (idle < quietMs || document.hidden || !mayReload(idle)) { retryTimer = setTimeout(tryReload, 5000); return; }
    // A reload in the last minute (stale chunk): try again once the guard allows it,
    // since this build is already marked as tried for the tab session.
    if (!reloadOnce()) retryTimer = setTimeout(tryReload, 60_000);
  };
  const check = async () => {
    if (stopped || waiting || document.hidden) return;
    const remote = await fetchRemoteBuild();
    if (stopped || waiting || !isNewerBuild(current, remote)) return;
    // A cache in front of the server can still hand out the old page after the
    // reload: try each new build only once per tab session.
    try {
      if (sessionStorage.getItem(TRIED_KEY) === remote) return;
      sessionStorage.setItem(TRIED_KEY, remote as string);
    } catch { /* storage blocked: the one minute guard still applies */ }
    waiting = true;
    tryReload();
  };
  const timer = window.setInterval(() => { void check(); }, intervalMs);
  const onVisible = () => { if (!document.hidden) void check(); };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    events.forEach(type => window.removeEventListener(type, onInput, { capture: true }));
  };
}

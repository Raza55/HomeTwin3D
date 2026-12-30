/**
 * When the page may reload on its own (new build, new shared version, lost
 * graphics context) without throwing away what someone is entering.
 */

/** Focus and open forms hold a reload this long after the last input, so a forgotten dialog cannot keep a wall tablet on an old version. */
export const RELOAD_HOLD_LIMIT_MS = 30 * 60_000;

/** Sliders and switches keep the focus after a tap, but have nothing to lose. */
const TEXT_FIELDS = 'input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable]';

const holds = new Set<symbol>();

/** For forms with unsaved input: holds automatic reloads until the returned function is called. */
export function holdReload(): () => void {
  const hold = Symbol('unsaved input');
  holds.add(hold);
  return () => { holds.delete(hold); };
}

/** Reload after a graphics restore? 'wait' while someone types or a form is open, 'no' where unsaved work would be lost. */
export function reloadAfterRestore(hash = location.hash, active: Element | null = document.activeElement): 'yes' | 'wait' | 'no' {
  if (/^#\/(editor|onboarding)/.test(hash)) return 'no';
  return holds.size || active?.matches(TEXT_FIELDS) ? 'wait' : 'yes';
}

/** For the version watchers: `idleMs` is the time since the last input. The limit covers the editor and the setup, too. */
export function mayReload(idleMs: number, hash?: string, active?: Element | null): boolean {
  return idleMs >= RELOAD_HOLD_LIMIT_MS || reloadAfterRestore(hash, active) === 'yes';
}

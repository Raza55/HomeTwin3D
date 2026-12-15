// Some callers run per frame (marker layout): the query is parsed only when it
// changes and the pointer capability is cached until the next resize.
let cachedSearch: string | null = null;
let cachedQuery: URLSearchParams | null = null;
function query(): URLSearchParams {
  const search = window.location.search;
  if (!cachedQuery || search !== cachedSearch) { cachedSearch = search; cachedQuery = new URLSearchParams(search); }
  return cachedQuery;
}

let touchCapable: boolean | null = null;
let resizeHooked = false;
function hasTouchInput(): boolean {
  if (touchCapable === null) {
    touchCapable = (window.matchMedia?.('(any-pointer: coarse)').matches ?? false) || (navigator.maxTouchPoints ?? 0) > 1;
    if (!resizeHooked && typeof window.addEventListener === 'function') {
      resizeHooked = true;
      // A keyboard case or an external pointer can change it; re-read after a resize.
      window.addEventListener('resize', () => { touchCapable = null; }, { passive: true });
    }
  }
  return touchCapable;
}

/**
 * Tablets and phones get the lighter rendering tier (fewer lamps per surface,
 * no clustered lighting, capped pixel ratio and textures): they are GPU- and
 * memory-bound. An iPad with a keyboard/trackpad case reports a fine primary
 * pointer, so touch capability decides, not `(pointer: coarse)`. Camera input
 * handling still follows the pointer type. `?device=tablet|desktop` overrides.
 */
export function isTabletClass(): boolean {
  if (typeof window === 'undefined') return false;
  const requested = query().get('device');
  if (requested === 'tablet') return true;
  if (requested === 'desktop') return false;
  return hasTouchInput();
}

/**
 * Tablet tier effects: sun shadows with single-tap (hardware-filtered) PCF and
 * a quarter-resolution glow with a smaller blur. Both are per-pixel costs of
 * every frame on a GPU-bound tablet. `?fx=full` keeps full quality there.
 */
export function reducedEffects(): boolean {
  if (typeof window === 'undefined') return false;
  return isTabletClass() && query().get('fx') !== 'full';
}

/**
 * Map marker size factor: tablets are used at arm's length and tapped with a
 * finger, so markers grow with the screen (short side / 760 CSS px, at most
 * 1.4; an iPad Pro in landscape gets ~1.35). Desktops keep 1. `?iconscale=`
 * overrides (0.5-2).
 */
export function markerSizeScale(): number {
  if (typeof window === 'undefined') return 1;
  const requested = Number(query().get('iconscale'));
  if (requested >= 0.5 && requested <= 2) return requested;
  if (!isTabletClass()) return 1;
  return Math.min(1.4, Math.max(1, Math.min(window.innerWidth, window.innerHeight) / 760));
}

import type { Scene } from '@babylonjs/core/scene.js';

/**
 * Ray picks make Babylon build one Vector3 per vertex for every mesh whose bounds the
 * ray crosses, and the geometry keeps them for good. A one time setup that casts rays
 * through the whole model leaves millions of points behind, more than a third of the
 * board's JavaScript objects. Babylon rebuilds them with the next pick, which makes that
 * pick slower: call this once after such a setup, never after single taps.
 */
export function releasePickCache(scene: Scene): void {
  for (const geometry of scene.geometries) {
    // Private fields. Babylon's own reset clears the first one only and keeps the array.
    const cache = geometry as unknown as { _positions: unknown; _positionsCache?: unknown[] };
    if (!cache._positionsCache?.length) continue;
    cache._positions = null;
    cache._positionsCache = [];
  }
}

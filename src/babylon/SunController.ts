import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';

import { getSunPosition } from '../services/sunPosition.ts';

// The pure maths lives in services/sunPosition (no Babylon, used by the theme on every route).
export { getSunPosition, setSunDateOverride, isDaytime, minutesToLabel } from '../services/sunPosition.ts';
export type { SunPosition } from '../services/sunPosition.ts';

export function updateSunPosition(
  sun: DirectionalLight,
  hemi: HemisphericLight,
  latitude: number,
  longitude: number,
  minutes?: number,
  northOffset?: number,
  cloudCoverFactor?: number,
): void {
  const ccf = cloudCoverFactor ?? 1;
  const { altitude, azimuth, isDay } = getSunPosition(latitude, longitude, minutes, northOffset);

  sun.getScene().metadata={...sun.getScene().metadata,sunAltitudeDeg:altitude*180/Math.PI};
  // Babylon still renders shadow maps for enabled lights with zero intensity.
  if (sun.shadowEnabled !== isDay) {
    sun.shadowEnabled = isDay;
    if (isDay) sun.getShadowGenerator()?.getShadowMap()?.resetRefreshCounter();
  }
  if (isDay) {
    const dir = new Vector3(
      -Math.cos(altitude) * Math.sin(azimuth),
      -Math.sin(altitude),
      -Math.cos(altitude) * Math.cos(azimuth),
    );
    sun.direction = dir;
    // Place the light far behind the direction so the shadow camera
    // is positioned correctly to cover the whole scene.
    sun.position = dir.scale(-50);
    const t = Math.min(altitude / (Math.PI / 6), 1);
    sun.diffuse = new Color3(1.0, 0.7 + 0.25 * t, 0.5 + 0.35 * t);
    sun.intensity = (0.45 + 0.65 * t) * ccf;
    hemi.intensity = (HORIZON_AMBIENT + 0.1 * t) * ambientCloudFactor(ccf);
    hemi.diffuse = new Color3(0.85, 0.9, 1.0);
  } else {
    sun.intensity = 0;
    // Twilight: the sky stays bright for a while after sunset. Blend from the
    // horizon ambient down to night over the twilight (0° to -10°).
    const dusk = Math.max(0, Math.min(1, (altitude * 180 / Math.PI + TWILIGHT_DEG) / TWILIGHT_DEG));
    const k = Math.pow(dusk, 1.3);
    hemi.intensity = NIGHT_AMBIENT + (HORIZON_AMBIENT * ambientCloudFactor(ccf) - NIGHT_AMBIENT) * k;
    hemi.diffuse = Color3.Lerp(NIGHT_TINT, DUSK_TINT, k);
  }
}

const HORIZON_AMBIENT = 0.5;
const NIGHT_AMBIENT = 0.08;
const TWILIGHT_DEG = 10;
const NIGHT_TINT = new Color3(0.2, 0.25, 0.4);
const DUSK_TINT = new Color3(0.7, 0.72, 0.9);

/** Overcast sky still lights the scene diffusely: clouds dim ambient half as much as direct sun. */
function ambientCloudFactor(ccf: number): number {
  return 1 - (1 - ccf) * 0.5;
}

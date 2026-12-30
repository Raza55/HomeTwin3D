/**
 * `target` plus the number of full turns that brings it closest to `current`.
 * ArcRotateCamera never wraps its angles, so every orbit adds up; a flight to the
 * plain target would turn all of them back.
 */
export const nearestAngle = (target: number, current: number): number =>
  target + 2 * Math.PI * Math.round((current - target) / (2 * Math.PI));

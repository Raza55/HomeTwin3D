/**
 * Sun position maths without Babylon: the theme (auto day/night) needs it on
 * every route, also on phone pages that never load the 3D engine.
 * src/babylon/SunController re-exports these names for the scene code.
 */

/**
 * Equation of time in minutes — correction for Earth's elliptical orbit
 * and axial tilt. Positive means solar noon is later than clock noon.
 */
function equationOfTime(dayOfYear: number): number {
  const b = (360 / 365) * (dayOfYear - 81) * Math.PI / 180;
  return 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
}

/**
 * Convert local clock minutes to local solar time minutes.
 * Accounts for longitude offset within timezone and equation of time.
 */
function toSolarTime(clockMinutes: number, longitude: number, dayOfYear: number): number {
  // Timezone offset in minutes (e.g. UTC+1 → -60, UTC+2 → -120)
  const tzOffsetMin = new Date().getTimezoneOffset(); // negative for east of UTC
  // Standard meridian for the timezone (degrees east)
  const stdMeridian = -tzOffsetMin / 60 * 15;
  // Longitude correction: 4 minutes per degree of difference
  const longitudeCorrection = 4 * (longitude - stdMeridian);
  const eot = equationOfTime(dayOfYear);
  return clockMinutes + longitudeCorrection + eot;
}

export interface SunPosition {
  altitude: number;
  azimuth: number;
  altitudeDeg: number;
  azimuthDeg: number;
  isDay: boolean;
}

/** Calendar day for sun calculations; the day demo pins one so its story fits the daylight. */
let dateOverride: Date | null = null;
export function setSunDateOverride(date: Date | null): void {
  dateOverride = date;
}

export function getSunPosition(
  latitude: number,
  longitude: number,
  minutes?: number,
  northOffset?: number,
): SunPosition {
  const now = dateOverride ?? new Date();
  const clockMins = minutes !== undefined
    ? minutes
    : now.getHours() * 60 + now.getMinutes();

  const lat = latitude * Math.PI / 180;
  const dayOfYear = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86400000,
  );
  const declination =
    -23.45 * Math.cos(((360 / 365) * (dayOfYear + 10) * Math.PI) / 180) *
    (Math.PI / 180);
  const solarMins = toSolarTime(clockMins, longitude, dayOfYear);
  const hourAngle = ((solarMins / 60 - 12) * 15 * Math.PI) / 180;

  const altitude = Math.asin(
    Math.sin(lat) * Math.sin(declination) +
    Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle),
  );
  const rawAzimuth = Math.atan2(
    -Math.cos(declination) * Math.sin(hourAngle),
    Math.sin(declination) * Math.cos(lat) -
    Math.cos(declination) * Math.cos(hourAngle) * Math.sin(lat),
  );
  const azimuth = rawAzimuth + (northOffset ?? 0) * Math.PI / 180;
  const altitudeDeg = altitude * 180 / Math.PI;
  const azimuthDeg = ((azimuth * 180 / Math.PI) % 360 + 360) % 360;

  return {
    altitude,
    azimuth,
    altitudeDeg,
    azimuthDeg,
    isDay: altitude > 0,
  };
}

/**
 * Returns true if the sun is above the horizon for the given location and time.
 */
export function isDaytime(
  latitude: number,
  longitude: number,
  minutes?: number,
): boolean {
  return getSunPosition(latitude, longitude, minutes).isDay;
}

export function minutesToLabel(m: number): string {
  const h = String(Math.floor(m / 60)).padStart(2, '0');
  const min = String(m % 60).padStart(2, '0');
  return `${h}:${min}`;
}

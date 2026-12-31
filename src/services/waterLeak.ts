import { installationEntity } from './installationConfig.ts';
import type { HAState } from '../types';

/** `location` is a text key. */
export const WATER_LEAK_SENSORS = [
  { entityId: installationEntity('binary_sensor.laundry_water_leak'), location: 'popup.warning.washer', anchor: 'washer' },
  { entityId: installationEntity('binary_sensor.kitchen_water_leak'), location: 'popup.warning.sink', anchor: 'sink' },
] as const;

export function waterLeakActive(state: HAState | undefined, connected: boolean): boolean {
  return connected && state?.state === 'on';
}

export function isWaterLeakEntity(entityId: string): boolean {
  return WATER_LEAK_SENSORS.some(sensor => sensor.entityId === entityId);
}

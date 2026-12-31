import type { HAState, Translate } from '../types';

export type DoorPose = 'closed' | 'open' | 'tilted';
export const DOOR_TILT_AFTER_MS = 15 * 60 * 1000;

/**
 * last_changed survives reloads and attribute-only updates. Never use last_updated.
 * A tilt-only sash (furniture in front) is tilted whenever its contact is open.
 */
export function doorPose(state: HAState | undefined, now = Date.now(), kind?: string, tiltOnly = false): DoorPose | null {
  if (!state) return null;
  if (state.state === 'off' || state.state === 'closed') return 'closed';
  if (state.state !== 'on' && state.state !== 'open') return null;
  if (kind === 'entrance') return 'open';
  if (tiltOnly) return 'tilted';
  const opened = state.last_changed ? Date.parse(state.last_changed) : NaN;
  return Number.isFinite(opened) && now - opened > DOOR_TILT_AFTER_MS ? 'tilted' : 'open';
}

const LOCK_STATES = ['locked', 'unlocked', 'locking', 'unlocking', 'jammed', 'open', 'opening'];
export function lockStatus(state: HAState | undefined, t: Translate): string {
  return t(`popup.door.lockState.${state && LOCK_STATES.includes(state.state) ? state.state : 'unknown'}`);
}

export function doorStatus(pose: DoorPose | null, t: Translate, tiltOnly = false): string {
  return t(pose === 'closed' ? 'popup.closed' : pose === 'open' ? 'popup.door.openSideways'
    : pose === 'tilted' ? tiltOnly ? 'popup.door.tilted' : 'popup.door.tiltedAssumed' : 'popup.statusUnknown');
}

export function doorDuration(state: HAState | undefined, t: Translate, now = Date.now()): string {
  if (!state || !['on', 'open', 'off', 'closed'].includes(state.state)) return t('popup.door.durationUnknown');
  const changed = state.last_changed ? Date.parse(state.last_changed) : NaN;
  if (!Number.isFinite(changed) || changed > now) return t('popup.door.durationUnknown');
  const seconds = Math.floor((now - changed) / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ${minutes % 60} min` : t('popup.door.durationDays', { days: Math.floor(hours / 24), hours: hours % 24 });
}

/** Next time a contact's inferred pose can change; closed/entrance doors need no timer. */
export function nextDoorPoseDelay(doors: readonly { entityId: string; door?: { kind?: string; tiltOnly?: boolean } }[], states: Record<string, HAState>, now = Date.now()): number | null {
  let delay = Infinity;
  for (const door of doors) {
    const state = states[door.entityId];
    if (door.door?.kind === 'entrance' || door.door?.tiltOnly || !state || !['on', 'open'].includes(state.state)) continue;
    const deadline = Date.parse(state.last_changed ?? '') + DOOR_TILT_AFTER_MS + 1;
    if (Number.isFinite(deadline) && deadline > now) delay = Math.min(delay, deadline - now);
  }
  return Number.isFinite(delay) ? delay : null;
}

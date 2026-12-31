import type { HAState, Translate } from '../types';

// MediaPlayerEntityFeature: https://developers.home-assistant.io/docs/core/entity/media-player/
export const ECHO_FEATURE = { media_pause: 1, volume_set: 4, volume_mute: 8, media_previous_track: 16, media_next_track: 32, turn_on: 128, turn_off: 256, media_stop: 4096, media_play: 16384 } as const;
export type EchoService = keyof typeof ECHO_FEATURE;
const LABELS: Record<string, string> = { playing: 'popup.echo.playing', paused: 'popup.paused', idle: 'popup.ready', standby: 'popup.echo.standby', off: 'common.off', on: 'popup.on', buffering: 'popup.echo.buffering', unavailable: 'modal.unavailable' };
export function echoState(state: HAState | undefined, connected: boolean, t: Translate) {
  const available = connected && !!state && !['unknown', 'unavailable'].includes(state.state) && state.attributes.available !== false;
  const value = available ? state!.state : 'unavailable';
  const volume = state?.attributes.volume_level;
  return { available, value, label: value in LABELS ? t(LABELS[value]) : value, active: value === 'playing' || value === 'buffering',
    volume: available && typeof volume === 'number' && Number.isFinite(volume) ? Math.round(Math.max(0, Math.min(1, volume)) * 100) : null,
    muted: available && state?.attributes.is_volume_muted === true,
    title: available && ['playing', 'paused', 'buffering'].includes(value) && typeof state?.attributes.media_title === 'string' ? state.attributes.media_title : '',
    supports: (service: EchoService) => available && (Number(state?.attributes.supported_features) & ECHO_FEATURE[service]) !== 0 };
}

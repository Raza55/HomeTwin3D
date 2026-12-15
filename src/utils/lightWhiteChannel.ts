import type { HAStateAttributes } from '../types';

function channels(value: unknown, length: number): number[] | null {
  return Array.isArray(value) && value.length === length && value.every((v) => typeof v === 'number' && Number.isFinite(v))
    ? (value as number[]) : null;
}

function modesOf(attrs: HAStateAttributes | undefined): Set<string> {
  const modes = Array.isArray(attrs?.supported_color_modes) ? attrs!.supported_color_modes : [];
  const set = new Set(modes.filter((m): m is string => typeof m === 'string').map((m) => m.toLowerCase()));
  if (!set.size && typeof attrs?.color_mode === 'string') set.add(attrs.color_mode.toLowerCase());
  return set;
}

const level = (value: number) => Math.round(Math.min(255, Math.max(0, value)));

/**
 * Service data for the white channel slider. The old white_value key was
 * removed from Home Assistant: white mode takes a level, RGBW and RGBWW lamps
 * take the full channel list with the white channels replaced.
 */
export function whiteChannelServiceData(attrs: HAStateAttributes | undefined, value: number): Record<string, unknown> {
  const white = level(value);
  const modes = modesOf(attrs);
  if (modes.has('white')) return { white };
  // Outside RGBW / RGBWW mode HA reports no channel list: keep the current colour
  // from rgb_color instead of switching the colour channels off.
  const rgb = channels(attrs?.rgb_color, 3) ?? [0, 0, 0];
  if (modes.has('rgbw')) {
    const current = channels(attrs?.rgbw_color, 4) ?? rgb;
    return { rgbw_color: [current[0], current[1], current[2], white] };
  }
  if (modes.has('rgbww')) {
    const current = channels(attrs?.rgbww_color, 5) ?? rgb;
    return { rgbww_color: [current[0], current[1], current[2], white, white] };
  }
  return { white };
}

/** Current white channel level (0 to 255) as reported by HA, or null when unknown. */
export function whiteChannelLevel(attrs: HAStateAttributes | undefined): number | null {
  if (!attrs) return null;
  const rgbww = channels(attrs.rgbww_color, 5);
  if (rgbww) return level(Math.max(rgbww[3], rgbww[4]));
  const rgbw = channels(attrs.rgbw_color, 4);
  if (rgbw) return level(rgbw[3]);
  if (typeof attrs.color_mode === 'string' && attrs.color_mode.toLowerCase() === 'white' && typeof attrs.brightness === 'number') return level(attrs.brightness);
  if (typeof attrs.white_value === 'number') return level(attrs.white_value);
  return null;
}

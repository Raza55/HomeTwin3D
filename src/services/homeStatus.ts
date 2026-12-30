import type { HAState } from '../types';

export type HomeStatus = 'home' | 'away' | 'warning' | 'unknown';

const WARNING_CLASSES = new Set(['problem', 'safety', 'smoke', 'gas', 'moisture', 'carbon_monoxide', 'battery', 'tamper']);
const SAFETY_CLASSES = new Set(['moisture', 'smoke', 'gas', 'carbon_monoxide', 'safety']);
/** Shorter gaps are normal: a restart of Home Assistant, a new battery. */
const SENSOR_OFFLINE_MS = 10 * 60_000;
let qnapStatusEntities = new Set<string>();
let companionAppEntities = new Set<string>();

/**
 * QNAP's aggregate warning is advisory; keep explicit error/fault states important.
 * Phone and tablet batteries of the Companion app (platform mobile_app) drop
 * below 20 % every day and are not a household warning.
 */
export function setHomeStatusRegistry(entries: { entity_id: string; platform?: string; original_name?: string | null }[]): void {
  qnapStatusEntities = new Set(entries.filter(entry => entry.platform === 'qnap'
    && entry.original_name?.toLowerCase() === 'status').map(entry => entry.entity_id));
  companionAppEntities = new Set(entries.filter(entry => entry.platform === 'mobile_app').map(entry => entry.entity_id));
}

/** Semantic HA states only: an open window or a powered-on device is not an alarm. */
export function homeWarningKind(state: HAState): string | undefined {
  const { entity_id: id, attributes, state: value } = state;
  if (value.toLowerCase() === 'warning' && qnapStatusEntities.has(id)) return undefined;
  if (id.startsWith('binary_sensor.')) return value === 'on' && WARNING_CLASSES.has(String(attributes.device_class)) ? String(attributes.device_class) : undefined;
  if (id.startsWith('alert.')) return value === 'on' ? 'alert' : undefined;
  if (id.startsWith('alarm_control_panel.')) return value === 'triggered' ? 'alarm' : undefined;
  if (id.startsWith('sensor.') && attributes.device_class === 'battery' && attributes.unit_of_measurement === '%') {
    if (companionAppEntities.has(id)) return undefined;
    const level = value.trim() ? Number(value) : NaN;
    return Number.isFinite(level) && level >= 0 && level <= 20 ? 'battery' : undefined;
  }
  return /^(sensor|vacuum)\./.test(id) && ['error', 'fault', 'warning', 'actionrequired'].includes(value.toLowerCase()) ? 'device' : undefined;
}

export function homeWarnings(states: Record<string, HAState>) {
  return Object.values(states).flatMap(state => {
    const kind = homeWarningKind(state);
    return kind ? [{ entityId: state.entity_id, label: String(state.attributes.friendly_name || state.entity_id), kind,
      value: `${state.state}${state.attributes.unit_of_measurement ? ` ${state.attributes.unit_of_measurement}` : ''}` }] : [];
  }).sort((a, b) => a.label.localeCompare(b.label));
}

const safetySensorOffline = (state: HAState): boolean => state.state === 'unavailable'
  && state.entity_id.startsWith('binary_sensor.') && SAFETY_CLASSES.has(String(state.attributes.device_class));

/**
 * Water, smoke and gas sensors without a connection: they raise no warning, but they
 * could not report a leak or a fire either. No alarm, so the home indicator ignores them.
 */
export function offlineSafetySensors(states: Record<string, HAState>, now = Date.now()) {
  return Object.values(states).flatMap(state => {
    if (!safetySensorOffline(state)) return [];
    const since = Date.parse(state.last_changed ?? '');
    // Without a time the outage may be a long one: list the sensor rather than hide it.
    if (now - since < SENSOR_OFFLINE_MS) return [];
    return [{ entityId: state.entity_id, label: String(state.attributes.friendly_name || state.entity_id), since: Number.isFinite(since) ? since : undefined }];
  }).sort((a, b) => a.label.localeCompare(b.label));
}

const hasWarning = (state: HAState): boolean => homeWarningKind(state) !== undefined;

/** Used before and after updates so clearing the final warning also refreshes the logo and an open list. */
export function affectsHomeStatus(state: HAState): boolean {
  return state.entity_id.startsWith('person.') || state.entity_id === 'zone.home' || hasWarning(state) || safetySensorOffline(state);
}

export function summarizeHomeStatus(states: Record<string, HAState>): HomeStatus {
  const values = Object.values(states);
  if (values.some(hasWarning)) return 'warning';
  const people = values.filter(state => state.entity_id.startsWith('person.'));
  if (people.some(person => person.state === 'home')) return 'home';
  const zoneValue = states['zone.home']?.state;
  const count = zoneValue?.trim() ? Number(zoneValue) : NaN;
  if (Number.isFinite(count) && count >= 0) return count > 0 ? 'home' : 'away';
  if (people.length && people.every(person => !['unknown', 'unavailable', ''].includes(person.state))) return 'away';
  return 'unknown';
}

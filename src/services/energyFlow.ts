/**
 * Energy flow: the consumers of Home Assistant's energy dashboard
 * (`energy/get_prefs` → device_consumption), each with its live power sensor
 * and its area. Nothing is configured in the board: the list, names, rooms and
 * power sensors are read from Home Assistant at runtime.
 */
import type { HAState } from '../types';
import { registryList, type RegistrySource } from './haRegistry.ts';

/** Filter layers of the energy view. */
export type EnergyCategory = 'device' | 'blind' | 'light';

export interface EnergyConsumer {
  /** The energy statistic (kWh) from the energy dashboard. */
  id: string;
  category: EnergyCategory;
  /** A single lamp (its own PowerCalc sensor), shown at the lamp: the light entity. */
  lamp?: string;
  name: string;
  /** Live power sensor (W): the dashboard's `stat_rate`, else a power sensor of the same device. */
  powerEntityId?: string;
  deviceId?: string;
  areaId?: string;
  /** Parent meter this consumer is part of (energy dashboard `included_in_stat`). */
  includedIn?: string;
}

export type EnergyPrefs = Prefs;
interface Prefs { device_consumption?: { stat_consumption: string; stat_rate?: string; name?: string; included_in_stat?: string }[] }
interface EntityEntry { entity_id: string; device_id?: string | null; area_id?: string | null; name?: string | null; original_name?: string | null; disabled_by?: string | null; platform?: string | null }
interface DeviceEntry { id: string; area_id?: string | null; name?: string | null; name_by_user?: string | null }

export interface EnergyRegistry {
  entities: EntityEntry[];
  devices: DeviceEntry[];
  areas: { area_id: string; name: string }[];
}

type Requester = Pick<RegistrySource, 'request'>;

/** Reads the energy dashboard and the registries (read-only). Empty without an energy dashboard. */
export async function loadEnergyConsumers(ha: RegistrySource, states: Record<string, HAState>): Promise<{ consumers: EnergyConsumer[]; registry: EnergyRegistry; prefs: EnergyPrefs }> {
  const [prefs, entities, devices, areas] = await Promise.all([
    ha.request({ type: 'energy/get_prefs' }).catch(() => ({})),
    registryList<EntityEntry>(ha, 'entity').catch(() => []),
    registryList<DeviceEntry>(ha, 'device').catch(() => []),
    registryList<EnergyRegistry['areas'][number]>(ha, 'area').catch(() => []),
  ]);
  const registry: EnergyRegistry = { entities, devices, areas };
  return { consumers: resolveConsumers((prefs ?? {}) as Prefs, registry, states), registry, prefs: (prefs ?? {}) as Prefs };
}

/** Energy dashboard entries → consumers with name, area and live power sensor. */
export function resolveConsumers(prefs: Prefs, registry: EnergyRegistry, states: Record<string, HAState>): EnergyConsumer[] {
  const entityById = new Map(registry.entities.map(e => [e.entity_id, e]));
  const deviceById = new Map(registry.devices.map(d => [d.id, d]));
  const byDevice = new Map<string, EntityEntry[]>();
  for (const entity of registry.entities) if (entity.device_id && !entity.disabled_by) byDevice.set(entity.device_id, [...(byDevice.get(entity.device_id) ?? []), entity]);
  const raw = (prefs.device_consumption ?? []).filter(d => typeof d.stat_consumption === 'string' && d.stat_consumption);
  const consumers = raw.map(entry => {
    const entity = entityById.get(entry.stat_consumption);
    const device = entity?.device_id ? deviceById.get(entity.device_id) : undefined;
    const friendly = states[entry.stat_consumption]?.attributes.friendly_name;
    const name = entry.name || device?.name_by_user || device?.name || (typeof friendly === 'string' ? friendly : '') || entry.stat_consumption.split('.')[1];
    const siblings = entity?.device_id ? byDevice.get(entity.device_id) ?? [] : [];
    // Blind motors drive a cover; lights are lamps or estimated light groups (e.g. PowerCalc "Licht Küche").
    const category: EnergyCategory = siblings.some(e => e.entity_id.startsWith('cover.')) ? 'blind'
      : siblings.some(e => e.entity_id.startsWith('light.')) || (entity?.platform === 'powercalc' && !entity.device_id) || /^(licht|light|lights|beleuchtung)\b/i.test(name) ? 'light' : 'device';
    return {
      id: entry.stat_consumption,
      category,
      name,
      powerEntityId: entry.stat_rate || powerSensorOf(entry.stat_consumption, entity?.device_id ? byDevice.get(entity.device_id) ?? [] : [], states),
      deviceId: entity?.device_id || undefined,
      areaId: entity?.area_id || device?.area_id || undefined,
      includedIn: entry.included_in_stat || undefined,
    };
  });
  const names = cleanNames(consumers.map(c => c.name));
  return consumers.map((c, i) => ({ ...c, name: names[i] }));
}

/**
 * Single lamps with their own estimated sensors (PowerCalc puts them on the lamp's device):
 * the "individual lamps" layer shows them at the lamps instead of the room groups.
 */
export function lampConsumers(registry: EnergyRegistry, states: Record<string, HAState>, lights: { entityId: string; label: string }[]): EnergyConsumer[] {
  const entityById = new Map(registry.entities.map(e => [e.entity_id, e]));
  const deviceById = new Map(registry.devices.map(d => [d.id, d]));
  const seen = new Set<string>();
  const result: EnergyConsumer[] = [];
  for (const light of lights) {
    const entry = entityById.get(light.entityId);
    if (!entry?.device_id) continue;
    const siblings = registry.entities.filter(e => e.device_id === entry.device_id && e.platform === 'powercalc' && !e.disabled_by && e.entity_id.startsWith('sensor.'));
    const unit = (id: string) => String(states[id]?.attributes.unit_of_measurement ?? '');
    const energy = siblings.find(e => states[e.entity_id]?.attributes.device_class === 'energy' || /wh$/i.test(unit(e.entity_id)) || /_energy$/.test(e.entity_id));
    if (!energy || seen.has(energy.entity_id)) continue;
    seen.add(energy.entity_id);
    const power = siblings.find(e => e !== energy && (isPowerState(states[e.entity_id]) || /_power$/.test(e.entity_id)));
    result.push({
      id: energy.entity_id, category: 'light', lamp: light.entityId, name: light.label,
      powerEntityId: power?.entity_id, deviceId: entry.device_id, areaId: entry.area_id || deviceById.get(entry.device_id)?.area_id || undefined,
    });
  }
  return result;
}

const isPowerState = (state: HAState | undefined) => {
  if (!state) return false;
  const unit = String(state.attributes.unit_of_measurement ?? '');
  return state.attributes.device_class === 'power' || unit === 'W' || unit === 'kW';
};

/** A power sensor next to the energy sensor: same device, else the same name with "power". */
function powerSensorOf(energyId: string, siblings: EntityEntry[], states: Record<string, HAState>): string | undefined {
  const sibling = siblings.find(e => e.entity_id.startsWith('sensor.') && isPowerState(states[e.entity_id]));
  if (sibling) return sibling.entity_id;
  for (const guess of [energyId.replace(/_(energy|energie|consumption|verbrauch)(_\w+)?$/, '_power'), energyId.replace(/energy/, 'power')]) {
    if (guess !== energyId && isPowerState(states[guess])) return guess;
  }
  // Right after a reload not every state may be known yet: the device's "…_power" sensor by name.
  const named = siblings.find(e => e.entity_id.startsWith('sensor.') && /_power$/.test(e.entity_id) && !states[e.entity_id]);
  return named?.entity_id;
}

/**
 * Readable names: drops words every few consumer share (a plug brand like "mPowerPlug")
 * and units/suffixes, splits glued words ("WohnzimmerRolloLinks").
 */
export function cleanNames(names: string[]): string[] {
  const words = names.map(name => name
    .replace(/[_.-]+/g, ' ')
    .replace(/([a-zäöü])([A-ZÄÖÜ])/g, '$1 $2')
    .split(/\s+/).filter(Boolean));
  const count = new Map<string, number>();
  for (const list of words) for (const word of new Set(list.map(w => w.toLowerCase()))) count.set(word, (count.get(word) ?? 0) + 1);
  const common = (word: string) => names.length >= 4 && (count.get(word.toLowerCase()) ?? 0) >= names.length * .4;
  return words.map((list, i) => {
    const kept = list.filter(w => !/^(energy|energie|verbrauch|consumption|kwh|power|leistung)$/i.test(w) && !common(w));
    const text = (kept.length ? kept : list).join(' ').trim();
    return text ? text[0].toUpperCase() + text.slice(1) : names[i];
  });
}

/** Watts from a power sensor state (kW converted, unknown/negative → 0). */
export function powerWatts(state: HAState | undefined): number {
  if (!state) return 0;
  const value = parseFloat(state.state);
  if (!Number.isFinite(value) || value < 0) return 0;
  return String(state.attributes.unit_of_measurement ?? '') === 'kW' ? value * 1000 : value;
}

export interface EnergyShare { consumer: EnergyConsumer; watts: number; share: number }

/**
 * Current shares of the measured total, largest first. Consumers measured inside a
 * parent meter (`included_in_stat`) are not counted twice.
 */
export function energyShares(consumers: EnergyConsumer[], watts: (consumer: EnergyConsumer) => number): { total: number; items: EnergyShare[] } {
  const ids = new Set(consumers.map(c => c.id));
  const items = consumers.map(consumer => ({ consumer, watts: watts(consumer), share: 0 }));
  const total = items.reduce((sum, item) => sum + (item.consumer.includedIn && ids.has(item.consumer.includedIn) ? 0 : item.watts), 0);
  for (const item of items) item.share = total > 0 ? item.watts / total : 0;
  return { total, items: items.sort((a, b) => b.watts - a.watts) };
}

export type EnergyPeriod = 'day' | 'week' | 'month' | 'quarter' | 'half' | 'year';

/** Start of the current day, week (Monday), month, quarter, half-year or year in local time. */
export function periodStart(period: EnergyPeriod, now = new Date()): Date {
  const month = now.getMonth();
  // Quarter, half-year and year are rolling: the last 3, 6 or 12 months up to today.
  const back = { quarter: 3, half: 6, year: 12 } as Record<string, number>;
  if (period in back) return new Date(now.getFullYear(), month - back[period], now.getDate());
  const start = new Date(now.getFullYear(), month, period === 'month' ? 1 : now.getDate());
  if (period === 'week') start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  return start;
}

/**
 * Energy per statistic (kWh) since the start of the day, week or month, or over the last 3/6/12 months,
 * from the recorder's statistics. Without rows an id counts as 0; rejects when they cannot be read,
 * so that a failed request never looks like no consumption.
 */
export async function energyInPeriod(ha: Requester, ids: string[], period: EnergyPeriod = 'day', now = new Date()): Promise<Record<string, number>> {
  if (!ids.length) return {};
  const midnight = periodStart(period, now);
  const rows = (start: Date, end: Date | undefined, step: 'day' | 'month') => ha.request({
    type: 'recorder/statistics_during_period', start_time: start.toISOString(), ...(end ? { end_time: end.toISOString() } : {}),
    statistic_ids: ids, period: step, types: ['change'], units: { energy: 'kWh' },
  }) as Promise<Record<string, { change?: number | null }[]>>;
  // Daily rows up to a month. Longer periods: monthly rows count whole calendar months,
  // so the partial first month comes from daily rows and the rest from monthly rows (fewer rows, same sum).
  const firstOfNext = new Date(midnight.getFullYear(), midnight.getMonth() + 1, 1);
  const parts = ['day', 'week', 'month'].includes(period) || midnight.getDate() === 1
    ? [rows(midnight, undefined, ['day', 'week', 'month'].includes(period) ? 'day' : 'month')]
    : [rows(midnight, firstOfNext, 'day'), rows(firstOfNext, undefined, 'month')];
  const results = await Promise.all(parts);
  const today: Record<string, number> = {};
  for (const id of ids) today[id] = results.reduce((total, result) => total + (result?.[id] ?? []).reduce((sum, row) => sum + (Number(row.change) || 0), 0), 0);
  return today;
}

const USAGE_REFRESH_MS = 5 * 60 * 1000;
const USAGE_RETRY_MS = 15 * 1000;
/** Without a connection a read fails at once; one that fails later has kept Home Assistant busy. */
const USAGE_SLOW_MS = 10 * 1000;

/**
 * Reads the energy of a period now and every 5 minutes until the returned function is called.
 * A failed read is reported as null and repeated after 15 seconds. After a timeout Home Assistant
 * still works on the old query, so the pause doubles each time, up to the normal 5 minutes.
 */
export function watchEnergy(ha: Requester, ids: string[], period: EnergyPeriod, report: (values: Record<string, number> | null) => void): () => void {
  let ended = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retry = USAGE_RETRY_MS;
  const read = async () => {
    const asked = Date.now();
    const values = await energyInPeriod(ha, ids, period).catch(() => null);
    if (ended) return;
    retry = !values && Date.now() - asked >= USAGE_SLOW_MS ? Math.min(USAGE_REFRESH_MS, retry * 2) : USAGE_RETRY_MS;
    report(values);
    timer = setTimeout(read, values ? USAGE_REFRESH_MS : retry);
  };
  void read();
  return () => { ended = true; clearTimeout(timer); };
}

/** Normalised words of a label for matching devices to model objects ("Kaffeemaschine" ~ "Kaffeemachine"). */
export function matchWords(text: string): string[] {
  return text.toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^a-z0-9]+/).filter(w => w.length >= 3);
}

/**
 * How well a consumer name fits a model label: the longest shared word start
 * (≥ 5 letters) or a whole word of ≥ 4 letters contained in the other. 0 = no fit.
 */
export function matchScore(name: string, label: string): number {
  const a = matchWords(name), b = matchWords(label);
  let best = 0;
  for (const x of a) for (const y of b) {
    let prefix = 0;
    while (prefix < x.length && prefix < y.length && x[prefix] === y[prefix]) prefix++;
    if (prefix >= 5) best = Math.max(best, prefix);
    else if (x.length >= 4 && y.includes(x)) best = Math.max(best, x.length);
    else if (y.length >= 4 && x.includes(y)) best = Math.max(best, y.length);
  }
  return best;
}

/** Device types a name or label stands for (spelling variants included): placement by type. */
const KINDS: [string, RegExp][] = [
  ['tv', /(^|[^a-z])(tv|fernseh\w*|fernsehr\w*|television|beamer)/i],
  ['pc', /(^|[^a-z])(pc|computer|rechner|desktop|gaming)/i],
  ['washer', /wasch\w*masch|waschmachine|washer|washing/i],
  ['dryer', /trockner|dryer/i],
  ['coffee', /kaffee|coffee|espresso/i],
  ['fridge', /k(ü|ue|u)hl(schrank|box)|fridge|freezer|gefrier/i],
  ['nas', /(^|[^a-z])(nas|qnap|synology|server)/i],
  // A desk plug feeds the PC workplace (monitor, lamp, PC).
  ['desk', /schreibtisch|desk|arbeitsplatz/i],
];

export function deviceKinds(text: string): Set<string> {
  return new Set(KINDS.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind));
}

/** The supply point: a consumer named like the main switch or meter (fuse box). */
export function isSupplyName(name: string): boolean {
  return /main\s*switch|haupt(schalter|verteil\w*|z(ä|ae)hler)|z(ä|ae)hler|stromz|meter|sicherungskasten|verteilerkasten/i.test(name);
}

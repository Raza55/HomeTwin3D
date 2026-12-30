import type { HAState, LightType } from '../types';
import { getActiveHAConnection } from './haWebSocket.ts';
import { invalidateRegistries, registryList } from './haRegistry.ts';
import type { MatchEntity } from './floorplanMatching';

export interface MatchingInventory { entities: MatchEntity[]; lightTypes: Record<string, LightType>; note: string }
/**
 * Entities with their rooms and devices. A caller that brings the states it needs gets them
 * joined with the shared registry lists; without an argument everything is read afresh.
 */
export async function loadMatchingInventory(known?: HAState[]): Promise<MatchingInventory> {
  const ha = getActiveHAConnection();
  if (!ha?.isConnected) throw new Error('Bitte Home Assistant verbinden und erneut laden.');
  if (!known) invalidateRegistries(ha);
  const raw = known ?? await ha.request({ type: 'get_states' });
  // The demo connection answers every request with an empty object.
  if (!Array.isArray(raw)) throw new Error('Diese Verbindung liefert keine Entity-Liste (z. B. im Demo-Modus). Bitte im Live-Modus zuordnen.');
  const states = raw as HAState[];
  const registry = await Promise.allSettled([
    registryList(ha, 'area'), registryList(ha, 'device'), registryList(ha, 'entity'),
  ]);
  const list = <T,>(i: number): T[] => { const result = registry[i]; return result.status === 'fulfilled' ? result.value as T[] : []; };
  const areas = list<{ area_id: string; name: string }>(0);
  const devices = new Map(list<{ id: string; area_id?: string; name?: string; name_by_user?: string }>(1).map(d => [d.id, d]));
  const registered = new Map(list<{ entity_id: string; area_id?: string; device_id?: string; disabled_by?: string; platform?: string }>(2).map(e => [e.entity_id, e]));
  const lightTypes: Record<string, LightType> = {};
  for (const s of states.filter(s => s.entity_id.startsWith('light.'))) {
    const modes = s.attributes.supported_color_modes ?? [];
    const rgb = modes.some(m => ['rgb', 'rgbw', 'rgbww', 'xy', 'hs'].includes(m));
    lightTypes[s.entity_id] = rgb ? (modes.includes('color_temp') || modes.includes('rgbww') ? 'rgbw' : 'rgb') : modes.includes('color_temp') ? 'warmCold' : modes.includes('brightness') ? 'dimmeable' : 'toggle';
  }
  return { lightTypes, note: registry.some(r => r.status === 'rejected') ? 'Raumregister teilweise nicht verfügbar. Vorschläge nutzen die verfügbaren Angaben.' : '',
    entities: states.map(s => {
      const entry = registered.get(s.entity_id), device = devices.get(entry?.device_id ?? '');
      const areaId = entry?.area_id || device?.area_id;
      return { entity_id: s.entity_id, friendly_name: s.attributes.friendly_name, deviceClass: s.attributes.device_class as string | undefined, areaId, areaName: areas.find(a => a.area_id === areaId)?.name,
        deviceName: device?.name_by_user || device?.name, disabled: !!entry?.disabled_by,
        group: entry?.platform === 'group' || Array.isArray((s.attributes as Record<string, unknown>).entity_id) };
    }),
  };
}

import type { HALike } from './haWebSocket';
import { matchesShoppingSearch } from './shoppingPresets.ts';

export interface ShoppingItem { uid: string; summary: string; status: 'needs_action' | 'completed' }
export interface ShoppingList { id: string; name: string; features: number; available: boolean }
export interface Purchase { name: string; count: number; last: number }
export const LOCAL_LIST = 'local';
export const itemKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de');

/** Commas between digits belong to quantities (1,5 l), not separators. */
export function parseShoppingInput(text: string): string[] {
  const seen = new Set<string>();
  return text.split(/(?<!\d),|,(?!\d)|[;\n]+/u).map(s => s.trim().replace(/\s+/g, ' '))
    .filter(s => { const key = itemKey(s); if (!key || seen.has(key)) return false; seen.add(key); return true; });
}

export function readStored<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; } catch { return fallback; }
}
export function readItems(key: string): ShoppingItem[] {
  const value = readStored<unknown>(key, []);
  return Array.isArray(value) ? value.filter((i): i is ShoppingItem => !!i && typeof i.uid === 'string' && typeof i.summary === 'string' && ['needs_action', 'completed'].includes(i.status)) : [];
}
export function readPurchases(key: string): Purchase[] {
  const value = readStored<unknown>(key, []);
  return Array.isArray(value) ? value.filter((i): i is Purchase => !!i && typeof i.name === 'string' && Number.isFinite(i.count) && i.count > 0 && Number.isFinite(i.last)) : [];
}
export function learnPurchase(history: Purchase[], name: string, now = Date.now()): Purchase[] {
  const old = history.find(p => itemKey(p.name) === itemKey(name));
  return [{ name, count: (old?.count ?? 0) + 1, last: now }, ...history.filter(p => itemKey(p.name) !== itemKey(name))].slice(0, 200);
}
export function shoppingSuggestions(history: Purchase[], items: ShoppingItem[], query: string, defaults: string[]): string[] {
  const open = new Set(items.filter(i => i.status === 'needs_action').map(i => itemKey(i.summary)));
  const candidates = [...history].sort((a, b) => b.count - a.count || b.last - a.last).map(p => p.name);
  candidates.push(...items.filter(i => i.status === 'completed').map(i => i.summary), ...defaults);
  const seen = new Set<string>();
  return candidates.filter(name => {
    const key = itemKey(name);
    if (seen.has(key) || open.has(key) || !matchesShoppingSearch(name, query)) return false;
    seen.add(key); return true;
  }).slice(0, 8);
}

export async function fetchShoppingLists(conn: HALike): Promise<ShoppingList[]> {
  const states = await conn.request({ type: 'get_states' }) as { entity_id: string; state: string; attributes?: { friendly_name?: string; supported_features?: number } }[];
  if (!Array.isArray(states)) throw new Error('Invalid states');
  return states.filter(s => s.entity_id.startsWith('todo.')).map(s => ({
    id: s.entity_id, name: s.attributes?.friendly_name ?? s.entity_id,
    features: s.attributes?.supported_features ?? 0, available: !['unavailable', 'unknown'].includes(s.state),
  }));
}
export async function fetchShoppingItems(conn: HALike, entity: string): Promise<ShoppingItem[]> {
  const result = await conn.request({ type: 'call_service', domain: 'todo', service: 'get_items', target: { entity_id: entity }, return_response: true }) as { response?: Record<string, { items?: ShoppingItem[] }> };
  const items = result?.response?.[entity]?.items;
  if (!Array.isArray(items) || items.some(i => !i || typeof i.uid !== 'string' || typeof i.summary !== 'string' || !['needs_action', 'completed'].includes(i.status))) throw new Error('Invalid list response');
  return items;
}
/** Holds the todo lists between polls; null means they have to be fetched again. */
export interface ShoppingListCache { lists: ShoppingList[] | null }
export interface ShoppingPoll { lists: ShoppingList[]; items: ShoppingItem[] | null }
/**
 * One load of the selected list. The available lists come from a full get_states, so they are
 * fetched only when the cache is empty: first load, reconnect, manual refresh or after a failed
 * load. items is null for the local list and when the selected HA list is unavailable.
 */
export async function pollShopping(conn: HALike, list: string, cache: ShoppingListCache): Promise<ShoppingPoll> {
  try {
    const usable = (all: ShoppingList[]) => all.some(l => l.id === list && l.available);
    let lists = cache.lists ?? await fetchShoppingLists(conn);
    // A cached catalogue may be older than the selection (list unavailable then, or new since): check it once more.
    if (cache.lists && list !== LOCAL_LIST && !usable(lists)) lists = await fetchShoppingLists(conn);
    cache.lists = lists;
    if (list === LOCAL_LIST) return { lists, items: null };
    if (!usable(lists)) { cache.lists = null; return { lists, items: null }; }
    return { lists, items: await fetchShoppingItems(conn, list) };
  } catch (err) { cache.lists = null; throw err; }
}

/** Checks the list while the page is open, without help from Home Assistant. */
export const POLL_MS = 15_000;
/** The same as a safety net while Home Assistant announces changes itself. */
export const SAFETY_POLL_MS = 60_000;
/** Every POLL_MS: is the next load due, `sinceMs` after the last good one? */
export const pollDue = (announced: boolean, sinceMs: number): boolean => !announced || sinceMs > SAFETY_POLL_MS - POLL_MS / 2;

/**
 * Tells about changes of a todo list. Home Assistant sends the items along, but an empty list
 * for one that is unavailable, too: so this is only the signal to load, which can tell the two
 * apart. The first call comes right after the subscription; without one it was refused.
 * Older versions push the same items again after every refresh, and a list that Home Assistant
 * polls is refreshed by each load: only other items count, or one load would cause the next.
 */
export function watchShoppingList(conn: HALike, entity: string, onChange: () => void): () => void {
  let known: string | undefined;
  return conn.subscribe?.({ type: 'todo/item/subscribe', entity_id: entity }, event => {
    const items = JSON.stringify(event) ?? '';
    if (items === known) return;
    known = items;
    onChange();
  }) ?? (() => {});
}

export const withStatus = (items: ShoppingItem[], uid: string, status: ShoppingItem['status']): ShoppingItem[] =>
  items.map(i => i.uid === uid ? { ...i, status } : i);

/**
 * Optimistic check-offs for HA lists. The row changes at once, the service call runs in the
 * background and a failure restores the old status. Polls take a stamp before they start and
 * may replace the items only if no change was started or finished in between.
 */
export class ShoppingChanges {
  readonly pending = new Set<string>();
  private version = 0;
  stamp(): number { return this.version; }
  accepts(stamp: number): boolean { return stamp === this.version && this.pending.size === 0; }
  /** Resolves false when the item is already being changed; rejects after a rollback. */
  async toggle(item: ShoppingItem, send: (status: ShoppingItem['status']) => Promise<void>, apply: (update: (items: ShoppingItem[]) => ShoppingItem[]) => void): Promise<boolean> {
    if (this.pending.has(item.uid)) return false;
    const status = item.status === 'completed' ? 'needs_action' : 'completed';
    this.pending.add(item.uid); this.version++;
    apply(items => withStatus(items, item.uid, status));
    try { await send(status); return true; }
    catch (err) { apply(items => withStatus(items, item.uid, item.status)); throw err; }
    finally { this.pending.delete(item.uid); this.version++; }
  }
}

export async function addShoppingItem(conn: HALike, entity: string, name: string, items: ShoppingItem[], canUpdate: boolean): Promise<void> {
  if (items.some(i => i.status === 'needs_action' && itemKey(i.summary) === itemKey(name))) return;
  const done = items.find(i => i.status === 'completed' && itemKey(i.summary) === itemKey(name));
  if (done && canUpdate) await conn.callService('todo', 'update_item', entity, { item: done.uid, status: 'needs_action' });
  else await conn.callService('todo', 'add_item', entity, { item: name });
}
/** Removes items by UID; needs the delete feature (bit 2) of the todo entity. */
export async function removeShoppingItems(conn: HALike, entity: string, uids: string[]): Promise<void> {
  if (uids.length) await conn.callService('todo', 'remove_item', entity, { item: uids });
}
export async function removeCompletedShoppingItems(conn: HALike, entity: string): Promise<void> {
  await conn.callService('todo', 'remove_completed_items', entity);
}

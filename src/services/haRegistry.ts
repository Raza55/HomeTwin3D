/**
 * Area, device and entity registry of Home Assistant, shared by everything on the board
 * that needs names, rooms or devices. The entity registry alone is often larger than a
 * megabyte, so each list is read once per connection and again only after it changed.
 */
export type RegistryKind = 'area' | 'device' | 'entity';

export interface RegistrySource {
  request(message: Record<string, unknown>): Promise<unknown>;
  /** Missing on demo connections: their lists stay until invalidateRegistries. */
  subscribe?(message: Record<string, unknown>, onEvent: (event: unknown) => void): () => void;
}

type Lists = Map<RegistryKind, Promise<unknown[]>>;

const KINDS: RegistryKind[] = ['area', 'device', 'entity'];
/** Changes often come as a burst of events; together they cost at most one new read per second. */
const SETTLE_MS = 1000;

const caches = new WeakMap<RegistrySource, Lists>();

function listsOf(source: RegistrySource): Lists {
  const cached = caches.get(source);
  if (cached) return cached;
  const lists: Lists = new Map();
  caches.set(source, lists);
  // Users without admin rights may subscribe to these events, too. Where they are
  // refused all the same, the lists simply stay until the next reconnect.
  for (const kind of KINDS) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    source.subscribe?.({ type: 'subscribe_events', event_type: `${kind}_registry_updated` }, () => {
      timer ??= setTimeout(() => { timer = undefined; lists.delete(kind); }, SETTLE_MS);
    });
  }
  return lists;
}

/** One registry list. Rejects like the request itself; a failed read is not kept. */
export function registryList<T>(source: RegistrySource, kind: RegistryKind): Promise<T[]> {
  const lists = listsOf(source);
  const cached = lists.get(kind);
  if (cached) return cached as Promise<T[]>;
  const forget = () => { if (lists.get(kind) === read) lists.delete(kind); };
  const read: Promise<unknown[]> = source.request({ type: `config/${kind}_registry/list` }).then(result => {
    if (Array.isArray(result)) return result;
    // Demo connections answer with an empty object until a demo supplies its own lists.
    forget();
    return [];
  }, (error: unknown) => { forget(); throw error; });
  lists.set(kind, read);
  return read as Promise<T[]>;
}

/** Drops the lists: after a reconnect (changes meanwhile went unnoticed) and when current data is asked for. */
export function invalidateRegistries(source: RegistrySource): void {
  caches.get(source)?.clear();
}

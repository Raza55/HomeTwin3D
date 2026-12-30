import { useEffect, useRef, useState } from 'react';
import { HAConnection, getActiveHAConnection, type HALike } from '../../services/haWebSocket';
import { getSetting } from '../../services/settingsStore';
import { LOCAL_LIST, POLL_MS, ShoppingChanges, addShoppingItem, itemKey, learnPurchase, parseShoppingInput, pollDue, pollShopping, readItems, readPurchases, readStored, removeCompletedShoppingItems, removeShoppingItems, watchShoppingList, withStatus, type ShoppingItem, type ShoppingList, type ShoppingListCache } from '../../services/shopping';

/** How often the overlay looks whether the connection of the board is still the same and open. */
const FOLLOW_MS = 1000;

/** `shared`: opened above the board, which owns the connection. Otherwise the page opens its own. */
export function useShopping(demo: boolean, de: boolean, shared = false) {
  const [list, setList] = useState(() => { const v = readStored<unknown>('shopping.selected', LOCAL_LIST); return typeof v === 'string' ? v : LOCAL_LIST; });
  const [lists, setLists] = useState<ShoppingList[]>([]);
  const [connected, setConnected] = useState(false);
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [history, setHistory] = useState(() => readPurchases('shopping.history.' + list));
  const [error, setError] = useState('');
  /** The last load failed. Apart from `error`: the next good load ends this, but not a message about an unconfirmed change. */
  const [unreachable, setUnreachable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [tick, setTick] = useState(0);
  const conn = useRef<HALike | null>(null);
  const locked = useRef(false);
  const epoch = useRef(0);
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const changes = useRef(new ShoppingChanges());
  /** A load met a check-off in flight, or a change was announced during either: load again once they settle. */
  const skipped = useRef(false);
  /** Generation of the running load, 0 for none. */
  const loading = useRef(0);
  /** Home Assistant announces changes of the selected list. */
  const announced = useRef(false);
  /** performance.now() of the last good load. */
  const loadedAt = useRef(0);
  const listCache = useRef<ShoppingListCache>({ lists: null });
  const listRef = useRef(list);
  listRef.current = list;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const local = list === LOCAL_LIST;
  const cacheKey = 'shopping.items.' + list;
  const info = lists.find(l => l.id === list);
  const writable = local || connected && loaded && !!info?.available;
  const canAdd = writable && (local || !!((info?.features ?? 0) & 1));
  const canUpdate = writable && (local || !!((info?.features ?? 0) & 4));
  const canDelete = writable && (local || !!((info?.features ?? 0) & 2));
  const notConfirmed = de ? 'Nicht bestätigt. Bitte aktualisieren und prüfen, bevor du es erneut versuchst.' : 'Not confirmed. Refresh and check before trying again.';

  useEffect(() => {
    const settings = getSetting('connection');
    if (demo || settings.mode === 'demo' || !settings.haSettings.url || !settings.haSettings.token) return;
    if (shared) {
      let up = false;
      const follow = () => {
        const next = getActiveHAConnection();
        // A replaced connection counts as lost for one round, so that the subscription starts again on the new one.
        const open = !!next?.isConnected && (!conn.current || next === conn.current);
        conn.current = next;
        if (open && !up) { listCache.current.lists = null; setTick(n => n + 1); }
        up = open;
        setConnected(open);
      };
      follow();
      const timer = setInterval(follow, FOLLOW_MS);
      return () => { clearInterval(timer); conn.current = null; };
    }
    let alive = true;
    const connection = new HAConnection(settings.haSettings, { onStatusChanged: status => {
      if (!alive) return;
      setConnected(status === 'connected');
      if (status === 'connected') { listCache.current.lists = null; setTick(n => n + 1); }
    } });
    conn.current = connection; connection.connect();
    const resume = () => { if (!document.hidden && !locked.current) connection.verify(); };
    // A changed network needs a fresh socket; a returning tab only a liveness check.
    const online = () => { if (!locked.current) connection.forceReconnect(); };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', online);
    return () => { alive = false; conn.current = null; document.removeEventListener('visibilitychange', resume); window.removeEventListener('online', online); connection.dispose(); };
  }, [demo, shared]);

  // Saved copy of the selected list; polls and changes below must not reset it.
  useEffect(() => {
    setItems(readItems(cacheKey)); setHistory(readPurchases('shopping.history.' + list));
    setLoaded(local);
  }, [list, local, cacheKey]);

  useEffect(() => {
    const generation = ++epoch.current;
    const load = async () => {
      const c = conn.current;
      if (!c?.isConnected || loading.current === generation || locked.current) return;
      loading.current = generation;
      skipped.current = false;
      const stamp = changes.current.stamp();
      try {
        const result = await pollShopping(c, list, listCache.current);
        if (epoch.current !== generation) return;
        setLists(result.lists);
        if (!local) {
          if (!result.items) throw new Error('Unavailable');
          const next = result.items;
          if (epoch.current !== generation || locked.current) return;
          if (!changes.current.accepts(stamp)) { skipped.current = true; return; }
          setItems(next); setLoaded(true); setUnreachable(false);
          loadedAt.current = performance.now();
          try { localStorage.setItem(cacheKey, JSON.stringify(next)); } catch { /* online list still works */ }
        }
      } catch {
        if (epoch.current === generation && !local) { setLoaded(false); setUnreachable(true); }
      } finally {
        if (loading.current === generation) loading.current = 0;
        if (epoch.current === generation && skipped.current && !changes.current.pending.size) { skipped.current = false; setTick(n => n + 1); }
      }
    };
    void load();
    const timer = setInterval(() => { if (!document.hidden && pollDue(announced.current, performance.now() - loadedAt.current)) void load(); }, POLL_MS);
    const focus = () => { if (local) setItems(readItems(cacheKey)); else void load(); };
    window.addEventListener('focus', focus); window.addEventListener('storage', focus); document.addEventListener('visibilitychange', focus);
    return () => { ++epoch.current; clearInterval(timer); window.removeEventListener('focus', focus); window.removeEventListener('storage', focus); document.removeEventListener('visibilitychange', focus); };
  }, [list, tick, connected, local, cacheKey]);

  // Changes made elsewhere show at once. Only while the list loads: after an outage this subscribes
  // again, and until then the poll above keeps its short rhythm.
  useEffect(() => {
    const c = conn.current;
    if (!c || !connected || !loaded || local) return;
    const stop = watchShoppingList(c, list, () => {
      announced.current = true;
      if (loading.current || changes.current.pending.size) skipped.current = true;
      else setTick(n => n + 1);
    });
    return () => { announced.current = false; stop(); };
  }, [list, local, connected, loaded]);

  function select(id: string) {
    if (locked.current) return;
    ++epoch.current; setLoaded(false); setItems([]); setError(''); setUnreachable(false); setList(id);
    try { localStorage.setItem('shopping.selected', JSON.stringify(id)); } catch { /* selection is usable for this visit */ }
  }
  async function mutate(action: (c: HALike | null, current: ShoppingItem[]) => Promise<ShoppingItem[] | null>): Promise<boolean> {
    if (locked.current) return false;
    locked.current = true; setBusy(true); setError(''); ++epoch.current;
    try {
      const current = local ? readItems(cacheKey) : items;
      const next = await action(conn.current, current);
      if (next) { localStorage.setItem(cacheKey, JSON.stringify(next)); setItems(next); }
      return true;
    } catch {
      setError(notConfirmed);
      return false;
    } finally { locked.current = false; setBusy(false); setTick(n => n + 1); }
  }
  /** exact: add text as one item without learning it (undo of a removal). */
  async function add(text: string, exact = false) {
    if (!canAdd) return false;
    return mutate(async (c, current) => {
      let next = [...current];
      let learned = readPurchases('shopping.history.' + list);
      for (const name of exact ? [text.trim()].filter(Boolean) : parseShoppingInput(text)) {
        if (next.some(i => i.status === 'needs_action' && itemKey(i.summary) === itemKey(name))) continue;
        if (!local) { if (!c?.isConnected) throw new Error('Offline'); await addShoppingItem(c, list, name, next, canUpdate); }
        const done = next.find(i => i.status === 'completed' && itemKey(i.summary) === itemKey(name));
        if (done && (local || canUpdate)) next = next.map(i => i.uid === done.uid ? { ...i, status: 'needs_action' } : i);
        else next.push({ uid: `local-${Date.now()}-${Math.random().toString(36).slice(2)}`, summary: name, status: 'needs_action' });
        // Persist learning only after a successful operation; it is device-local.
        if (!exact) learned = learnPurchase(learned, name);
        if (local) { localStorage.setItem(cacheKey, JSON.stringify(next)); setItems(next); }
        if (!exact) try { localStorage.setItem('shopping.history.' + list, JSON.stringify(learned)); setHistory(learned); } catch { /* optional history */ }
      }
      return local ? next : null;
    });
  }
  async function toggle(item: ShoppingItem) {
    if (!canUpdate) return;
    if (local) {
      if (locked.current) return;
      const status = item.status === 'completed' ? 'needs_action' : 'completed';
      const next = withStatus(readItems(cacheKey), item.uid, status);
      try { localStorage.setItem(cacheKey, JSON.stringify(next)); setItems(next); setError(''); } catch { setError(notConfirmed); }
      return;
    }
    // HA list: change the row at once and confirm in the background; other rows stay usable.
    const c = conn.current;
    const target = list, key = cacheKey;
    if (!c?.isConnected) { setError(notConfirmed); return; }
    setError('');
    const tracker = changes.current;
    const run = tracker.toggle(item, status => c.callService('todo', 'update_item', target, { item: item.uid, status }), update => {
      if (listRef.current === target) setItems(update);
    });
    setPending(new Set(tracker.pending));
    try {
      if (await run && listRef.current === target) {
        const status = item.status === 'completed' ? 'needs_action' : 'completed';
        try { localStorage.setItem(key, JSON.stringify(withStatus(itemsRef.current, item.uid, status))); } catch { /* online list still works */ }
      }
    } catch {
      if (listRef.current === target) setError(notConfirmed);
    } finally {
      setPending(new Set(tracker.pending));
      if (!tracker.pending.size && skipped.current) { skipped.current = false; setTick(n => n + 1); }
    }
  }
  /** Removes items (open or completed) by UID; needs the delete feature of the list. */
  async function remove(targets: ShoppingItem[]) {
    if (!canDelete || !targets.length) return false;
    const uids = targets.map(i => i.uid);
    return mutate(async (c, current) => {
      const keep = (i: ShoppingItem) => !uids.includes(i.uid);
      if (!local) {
        if (!c?.isConnected) throw new Error('Offline');
        await removeShoppingItems(c, list, uids);
        if (listRef.current === list) setItems(prev => prev.filter(keep));
        return null;
      }
      return current.filter(keep);
    });
  }
  async function removeCompleted() {
    if (!canDelete) return false;
    return mutate(async (c, current) => {
      const open = (i: ShoppingItem) => i.status !== 'completed';
      if (!local) {
        if (!c?.isConnected) throw new Error('Offline');
        await removeCompletedShoppingItems(c, list);
        if (listRef.current === list) setItems(prev => prev.filter(open));
        return null;
      }
      return current.filter(open);
    });
  }
  async function refresh() {
    listCache.current.lists = null;
    await mutate(async c => {
      if (!local) { if (!c?.isConnected) throw new Error('Offline'); await c.callService('homeassistant', 'update_entity', list); }
      return null;
    });
  }
  const problem = error || (unreachable && !local
    ? de ? 'Liste nicht erreichbar. Du siehst den gespeicherten Stand.' : 'List unavailable. Showing saved items.' : '');
  return { list, lists, items, history, local, connected, loaded, busy, pending, error: problem, canAdd, canUpdate, canDelete, select, add, toggle, remove, removeCompleted, refresh };
}

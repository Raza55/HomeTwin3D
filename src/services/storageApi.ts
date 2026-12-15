/**
 * IndexedDB helper for storing large assets (GLB model).
 * DB: "appart3d", object store: "assets", key: "model"
 */

const DB_NAME = 'appart3d';
const DB_VERSION = 1;
const STORE_NAME = 'assets';
const MODEL_KEY = 'model';
const OBJECT_PREFIX = 'object:';

export interface AssetChanges {
  model?: Blob | null;
  objects: Map<string, Blob>;
  deleted: string[];
}

/** Commit a complete shared download together; quota/abort never leaves half a model set. */
export async function replaceAssets(changes: AssetChanges): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    let failure: unknown;
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); reject(failure ?? tx.error ?? new Error('Asset transaction aborted')); };
    const store = tx.objectStore(STORE_NAME);
    try {
      if (changes.model !== undefined) {
        if (changes.model === null) store.delete(MODEL_KEY);
        else store.put(changes.model, MODEL_KEY);
      }
      for (const id of changes.deleted) store.delete(`${OBJECT_PREFIX}${id}`);
      for (const [id, blob] of changes.objects) store.put(blob, `${OBJECT_PREFIX}${id}`);
    } catch (error) {
      failure = error;
      tx.abort();
    }
  });
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    let blocked = false;
    // A connection that opens after the caller already gave up is closed again.
    req.onsuccess = () => { if (blocked) req.result.close(); else resolve(req.result); };
    req.onerror = () => reject(req.error);
    // Another tab still holds an older version open: fail instead of waiting forever.
    req.onblocked = () => { blocked = true; reject(new Error('Asset database blocked')); };
  });
}

/**
 * Run one readwrite transaction. Settles exactly once: on complete, or on abort
 * (a quota failure at commit fires only 'abort') and error; the database is always closed.
 */
async function write(run: (store: IDBObjectStore) => void): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error?: unknown) => {
      if (settled) return;
      settled = true;
      db.close();
      if (error === undefined) resolve(); else reject(error);
    };
    let tx: IDBTransaction;
    try {
      tx = db.transaction(STORE_NAME, 'readwrite');
    } catch (error) {
      finish(error);
      return;
    }
    // On 'error' the failing request carries the cause; tx.error is only set once aborted.
    const failed = (event?: Event) =>
      finish((event?.target as IDBRequest | null)?.error ?? tx.error ?? new Error('Asset transaction aborted'));
    tx.oncomplete = () => finish();
    tx.onabort = failed;
    tx.onerror = failed;
    try {
      run(tx.objectStore(STORE_NAME));
    } catch (error) {
      try { tx.abort(); } catch { /* already finished */ }
      finish(error);
    }
  });
}

export function saveModel(blob: Blob): Promise<void> {
  return write(store => { store.put(blob, MODEL_KEY); });
}

export async function getModel(): Promise<Blob | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(MODEL_KEY);
    req.onsuccess = () => { db.close(); resolve(req.result ?? null); };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}

export function deleteModel(): Promise<void> {
  return write(store => { store.delete(MODEL_KEY); });
}

export function saveObjectAsset(id: string, blob: Blob): Promise<void> {
  return write(store => { store.put(blob, `${OBJECT_PREFIX}${id}`); });
}

export async function getObjectAsset(id: string): Promise<Blob | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(`${OBJECT_PREFIX}${id}`);
    req.onsuccess = () => { db.close(); resolve(req.result ?? null); };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}

export function deleteObjectAsset(id: string): Promise<void> {
  return write(store => { store.delete(`${OBJECT_PREFIX}${id}`); });
}

export function deleteObjectAssets(ids: string[]): Promise<void> {
  return write(store => { ids.forEach((id) => store.delete(`${OBJECT_PREFIX}${id}`)); });
}

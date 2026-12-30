import type { AppConfig } from '../types';
import { getConfig, writeStoredConfig } from './configApi';
import { getModel, getObjectAsset, replaceAssets, type AssetChanges } from './storageApi';
import { publishableInstallation, storeInstallation, type InstallationConfig } from './installationConfig';
import { mayReload } from './reloadGuard';
import { generateUUID } from '../utils/uuid';

/**
 * Shared installation: one published version of the configuration (entity
 * assignments, rooms, lights ...), the apartment model and imported objects,
 * served next to the app (`shared/`). Every browser loads the latest version on
 * start and checks for newer ones; browsers with the write PIN publish their
 * changes. Appearance, camera and the Home Assistant connection stay per
 * browser, and the HA token never leaves it.
 *
 * Local copies in localStorage/IndexedDB remain the working storage, so the
 * dashboard also starts offline with the last received version.
 */

/** Read per request (tests serve the store from different addresses). */
const storeBase = () => `${import.meta.env.BASE_URL}shared/`;
const KEYS = {
  enabled: 'shared:enabled',
  pin: 'shared:pin',
  revision: 'shared:revision',
  model: 'shared:modelRevision',
  objects: 'shared:objectRevisions',
  pending: 'shared:pending',
  joined: 'shared:joined',
  change: 'shared:change',
} as const;

export interface SharedState {
  format: 1;
  revision: number;
  updatedAt: string;
  /** Configuration without the per-browser onboarding flag. */
  config: Omit<AppConfig, 'onboarding'>;
  model: { revision: number; size: number } | null;
  objects: Array<{ id: string; format: string; revision: number }>;
  /** Entity mapping and location for public builds (add-on); see installationConfig. */
  installation?: InstallationConfig;
}

interface Pending { config?: boolean; model?: boolean; objects?: string[]; deleted?: string[] }

export type SharedStatus =
  | { kind: 'disabled' }
  | { kind: 'unavailable' }
  | { kind: 'empty' }
  | { kind: 'current'; revision: number }
  | { kind: 'updated'; revision: number }
  | { kind: 'published'; revision: number }
  | { kind: 'conflict'; revision: number }
  | { kind: 'readonly' }
  | { kind: 'error'; message: string };

const read = <T>(key: string, fallback: T): T => {
  try { const raw = localStorage.getItem(key); return raw === null ? fallback : JSON.parse(raw) as T; } catch { return fallback; }
};
const write = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));

export function isSharedEnabled(): boolean { return read(KEYS.enabled, true); }
export function setSharedEnabled(enabled: boolean): void { write(KEYS.enabled, enabled); }
export function getSharedPin(): string { return read(KEYS.pin, ''); }
export function setSharedPin(pin: string): void { if (pin) write(KEYS.pin, pin); else localStorage.removeItem(KEYS.pin); }
export function getSharedRevision(): number { return read(KEYS.revision, 0); }
/** True once this browser took its configuration from the shared version (skips model/location onboarding). */
export function joinedSharedInstallation(): boolean { return read(KEYS.joined, false); }
export function hasPendingSharedChanges(): boolean { return Object.keys(read<Pending>(KEYS.pending, {})).length > 0; }

const withPin = (init: RequestInit = {}): RequestInit => ({ ...init, headers: { ...(init.headers ?? {}), 'X-HomeTwin-Pin': getSharedPin() } });
const objectPath = (id: string, format: string) => `objects/${id}.${format.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

export async function fetchSharedState(timeoutMs = 4000): Promise<SharedState | null | 'unavailable'> {
  try {
    const response = await fetch(`${storeBase()}state.json`, { cache: 'no-cache', signal: AbortSignal.timeout(timeoutMs) });
    if (response.status === 404) return null;
    if (!response.ok) return 'unavailable';
    const state = await response.json() as SharedState;
    return state?.format === 1 ? state : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/** 'busy': the add-on limits PIN attempts per address (429); the PIN may still be right. */
export type SharedPinCheck = 'ok' | 'wrong' | 'busy';

export async function checkSharedPin(pin: string): Promise<SharedPinCheck> {
  try {
    const response = await fetch(`${storeBase()}check-pin`, { method: 'POST', headers: { 'X-HomeTwin-Pin': pin }, cache: 'no-store' });
    if (response.status === 204) return 'ok';
    return response.status === 429 ? 'busy' : 'wrong';
  } catch {
    return 'wrong';
  }
}

/** Waits before retrying a write the add-on answered with 429 (write rate limit). */
const RATE_LIMIT_RETRY_MS = [1000, 2000, 4000, 8000];

/** Send a write; on 429 wait (Retry-After if given) and send it again a few times. */
async function sendWrite(send: () => Promise<Response>): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const response = await send();
    if (response.status !== 429 || attempt >= RATE_LIMIT_RETRY_MS.length) return response;
    const header = response.headers.get('Retry-After');
    const seconds = header === null ? NaN : Number(header);
    const wait = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : RATE_LIMIT_RETRY_MS[attempt];
    await new Promise(resolve => setTimeout(resolve, Math.min(wait, 30_000)));
  }
}

// Keep the existing nginx/DAV protocol. Serialize this browser's transfers;
// Web Locks also cover other tabs on the same origin when available (Safari included).
let transferQueue: Promise<unknown> = Promise.resolve();
function transfer<T>(run: () => Promise<T>): Promise<T> {
  const next = transferQueue.then(() => {
    if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request('hometwin-shared-transfer', run);
    return run();
  });
  transferQueue = next.catch(() => undefined);
  return next;
}

const changed = () => localStorage.getItem(KEYS.change);
const conflict = (revision: number) => Object.assign(new Error('Shared installation changed during transfer'), { revision });

/** Download progress as a fraction from 0 to 1, or null while the size is unknown. */
export type DownloadProgress = (fraction: number | null) => void;

async function download(path: string, onProgress?: DownloadProgress, expectedSize?: number): Promise<Blob> {
  // A large apartment GLB can need longer than the small state.json request.
  const response = await fetch(`${storeBase()}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  if (!onProgress || !response.body) return response.blob();
  const total = expectedSize || Number(response.headers.get('content-length')) || 0;
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  onProgress(total ? 0 : null);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.byteLength;
    onProgress(total ? Math.min(1, loaded / total) : null);
  }
  return new Blob(parts as BlobPart[], { type: response.headers.get('content-type') ?? '' });
}

export interface SharedSyncOptions {
  /** false: leave the 3D model as it is (phone pages); it stays marked stale for ensureSharedModel. */
  model?: boolean;
  onProgress?: DownloadProgress;
  /** Asked after the downloads: true leaves the stored version alone, the answer is then 'conflict'. */
  interrupted?: () => boolean;
}

/** Phone pages (shopping list, mobile start page) never render the 3D model. */
export function isPhoneRoute(hash = typeof location === 'undefined' ? '' : location.hash): boolean {
  return /^#\/(mobile|shopping)(?:[/?]|$)/.test(hash);
}

const modelStale = async (state: SharedState) =>
  !!state.model && (state.model.revision !== read(KEYS.model, 0) || !(await getModel()));

/** Store a received version locally. The onboarding flag stays this browser's own. */
async function apply(state: SharedState, options: SharedSyncOptions = {}): Promise<void> {
  const withModel = options.model !== false;
  const stamp = changed();
  const known = read<Record<string, number>>(KEYS.objects, {});
  const next: Record<string, number> = {};
  const changes: AssetChanges = { objects: new Map(), deleted: [] };
  if (withModel && state.model && await modelStale(state)) {
    changes.model = await download('model.glb', options.onProgress, state.model.size);
    if (changes.model.size !== state.model.size) throw new Error('Incomplete shared model');
  }
  for (const object of state.objects) {
    if (known[object.id] !== object.revision || !(await getObjectAsset(object.id))) {
      changes.objects.set(object.id, await download(objectPath(object.id, object.format)));
    }
    next[object.id] = object.revision;
  }
  changes.deleted = Object.keys(known).filter(id => !(id in next));
  // No local writes until every download has succeeded and the manifest is still current.
  const latest = await fetchSharedState();
  if (!latest || latest === 'unavailable') throw new Error('Shared installation unavailable');
  if (latest.revision !== state.revision || latest.updatedAt !== state.updatedAt || changed() !== stamp || options.interrupted?.()) throw conflict(latest.revision);
  const backup: AssetChanges = { objects: new Map(), deleted: [] };
  if (changes.model !== undefined) backup.model = await getModel();
  for (const id of new Set([...changes.objects.keys(), ...changes.deleted])) {
    const blob = await getObjectAsset(id);
    if (blob) backup.objects.set(id, blob); else backup.deleted.push(id);
  }
  const storageKeys = ['config', 'hometwin:installation', KEYS.model, KEYS.objects, KEYS.revision, KEYS.joined];
  const before = storageKeys.map(key => [key, localStorage.getItem(key)] as const);
  await replaceAssets(changes);
  try {
    if (changed() !== stamp) throw conflict(state.revision);
    // Without the model download the stored model revision stays old, so the
    // board and editor still fetch it (ensureSharedModel).
    if (state.model && withModel) write(KEYS.model, state.model.revision);
    if (state.installation) storeInstallation(state.installation);
    write(KEYS.objects, next);
    const local = getConfig();
    writeStoredConfig({ ...state.config, onboarding: local.onboarding ?? { completed: false } } as AppConfig);
    write(KEYS.revision, state.revision);
    write(KEYS.joined, true);
  } catch (error) {
    await replaceAssets(backup);
    // Edits made while the IndexedDB transaction was running must survive rollback.
    if (changed() === stamp) {
      // Restore the module's live installation before restoring its raw storage value.
      storeInstallation(JSON.parse(before.find(([key]) => key === 'hometwin:installation')?.[1] ?? '{}'));
      for (const [key, value] of before) {
        if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
      }
    }
    throw error;
  }
}

/**
 * Take a newer published version, unless this browser has unpublished changes
 * of its own (those are published first, see publishShared).
 */
export function syncFromShared(timeoutMs = 4000, options: SharedSyncOptions = {}): Promise<SharedStatus> {
  return transfer(() => syncFromSharedNow(timeoutMs, options));
}

const failure = (error: unknown): SharedStatus => {
  if (typeof (error as { revision?: number }).revision === 'number') return { kind: 'conflict', revision: (error as { revision: number }).revision };
  return { kind: 'error', message: String((error as Error)?.message ?? error) };
};

/** Set when the store did not answer, so the board does not wait for it a second time right after start. */
let unavailableUntil = 0;

async function syncFromSharedNow(timeoutMs: number, options: SharedSyncOptions = {}): Promise<SharedStatus> {
  if (!isSharedEnabled()) return { kind: 'disabled' };
  const state = await fetchSharedState(timeoutMs);
  unavailableUntil = state === 'unavailable' ? Date.now() + 60_000 : 0;
  if (state === 'unavailable') return { kind: 'unavailable' };
  if (state === null) return { kind: 'empty' };
  if (state.revision === getSharedRevision()) return { kind: 'current', revision: state.revision };
  if (hasPendingSharedChanges() && getSharedPin()) return { kind: 'conflict', revision: state.revision };
  try {
    await apply(state, options);
    localStorage.removeItem(KEYS.pending);
    return { kind: 'updated', revision: state.revision };
  } catch (error) {
    return failure(error);
  }
}

const INSTALLATION_KEY = 'hometwin:installation';

/**
 * The board and the editor call this before they read the local model. Phone
 * pages sync without the model, so a changed model is fetched here, with
 * progress. A newer shared version is taken completely (config and model
 * together); this browser's unpublished model change is never replaced.
 */
export function ensureSharedModel(onProgress?: DownloadProgress): Promise<SharedStatus> {
  return transfer(async (): Promise<SharedStatus> => {
    if (!isSharedEnabled()) return { kind: 'disabled' };
    if (Date.now() < unavailableUntil) return { kind: 'unavailable' };
    const state = await fetchSharedState();
    if (state === 'unavailable') { unavailableUntil = Date.now() + 60_000; return { kind: 'unavailable' }; }
    if (state === null) return { kind: 'empty' };
    if (state.revision !== getSharedRevision()) {
      const installationBefore = localStorage.getItem(INSTALLATION_KEY);
      const status = await syncFromSharedNow(4000, { model: true, onProgress });
      // Modules read the installation values when they load (storeInstallation):
      // reload like watchSharedUpdates would have done for this version.
      if (status.kind === 'updated' && localStorage.getItem(INSTALLATION_KEY) !== installationBefore && typeof window !== 'undefined') window.location.reload();
      return status;
    }
    const current: SharedStatus = { kind: 'current', revision: state.revision };
    if (!state.model || (getSharedPin() && read<Pending>(KEYS.pending, {}).model)) return current;
    if (!(await modelStale(state))) return current;
    const stamp = changed();
    try {
      const model = await download('model.glb', onProgress, state.model.size);
      if (model.size !== state.model.size) throw new Error('Incomplete shared model');
      const latest = await fetchSharedState();
      if (!latest || latest === 'unavailable') throw new Error('Shared installation unavailable');
      if (latest.revision !== state.revision || latest.updatedAt !== state.updatedAt || changed() !== stamp) throw conflict(latest.revision);
      await replaceAssets({ model, objects: new Map(), deleted: [] });
      write(KEYS.model, state.model.revision);
      return { kind: 'updated', revision: state.revision };
    } catch (error) {
      return failure(error);
    }
  });
}

let publishTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<(status: SharedStatus) => void>();
export function onSharedStatus(listener: (status: SharedStatus) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const notify = (status: SharedStatus) => listeners.forEach(listener => listener(status));

/** Called by configApi whenever the local configuration, model or objects change. */
export function markSharedChange(part: 'config' | 'model' | { object: string } | { deleted: string }): void {
  if (!isSharedEnabled() || !getSharedPin()) return;
  const pending = read<Pending>(KEYS.pending, {});
  if (part === 'config') pending.config = true;
  else if (part === 'model') pending.model = true;
  else if ('object' in part) pending.objects = [...new Set([...(pending.objects ?? []), part.object])];
  else pending.deleted = [...new Set([...(pending.deleted ?? []), part.deleted])];
  write(KEYS.pending, pending);
  write(KEYS.change, generateUUID());
  if (publishTimer) clearTimeout(publishTimer);
  publishTimer = setTimeout(() => {
    publishTimer = null;
    void transfer(() => hasPendingSharedChanges() ? publishSharedNow(false) : Promise.resolve({ kind: 'current', revision: getSharedRevision() } as SharedStatus)).then(notify);
  }, 1500);
}

/**
 * Part of the reset: forget everything about the shared installation, the PIN
 * included. A publish still waiting or running would otherwise send the emptied
 * configuration to every other board.
 */
export function forgetSharedInstallation(): void {
  if (publishTimer) clearTimeout(publishTimer);
  publishTimer = null;
  for (const key of [KEYS.pin, KEYS.revision, KEYS.model, KEYS.objects, KEYS.pending, KEYS.joined, KEYS.change]) localStorage.removeItem(key);
}

/**
 * Publish this browser's version. Files first, state.json last, so readers
 * never see a state that points at missing files. `force` publishes the whole
 * local version even if someone else published in the meantime.
 */
export function publishShared(force = false): Promise<SharedStatus> {
  return transfer(() => publishSharedNow(force));
}

async function publishSharedNow(force: boolean): Promise<SharedStatus> {
  if (!isSharedEnabled()) return { kind: 'disabled' };
  if (!getSharedPin()) return { kind: 'readonly' };
  const current = await fetchSharedState();
  if (current === 'unavailable') return { kind: 'unavailable' };
  if (!getSharedPin()) return { kind: 'readonly' }; // reset while the request was running
  const base = current?.revision ?? 0;
  if (current && base !== getSharedRevision() && !force) return { kind: 'conflict', revision: base };
  const pending: Pending = force || !current
    ? { config: true, model: true, objects: (getConfig().model?.importedObjects ?? []).map(o => o.id) }
    : read<Pending>(KEYS.pending, {});
  const stamp = changed();
  const revision = base + 1;
  const put = async (file: string, body: Blob | string, type: string) => {
    const response = await sendWrite(() => fetch(`${storeBase()}${file}`, withPin({ method: 'PUT', body, headers: { 'Content-Type': type }, signal: AbortSignal.timeout(120_000) })));
    if (response.status === 403) throw Object.assign(new Error('PIN'), { readonly: true });
    if (!response.ok) throw new Error(`${file} ${response.status}`);
  };
  try {
    const config = getConfig();
    let model = current?.model ?? null;
    let uploadedModel = false;
    if (pending.model) {
      const blob = await getModel();
      if (blob) { await put('model.glb', blob, 'model/gltf-binary'); model = { revision, size: blob.size }; uploadedModel = true; }
    }
    const previous = new Map((current?.objects ?? []).map(o => [o.id, o]));
    const objects: SharedState['objects'] = [];
    for (const object of config.model?.importedObjects ?? []) {
      let revisionOf = previous.get(object.id)?.revision;
      if (pending.objects?.includes(object.id) || revisionOf === undefined) {
        const blob = await getObjectAsset(object.id);
        if (!blob) continue;
        await put(objectPath(object.id, object.format), blob, 'application/octet-stream');
        revisionOf = revision;
      }
      objects.push({ id: object.id, format: object.format, revision: revisionOf });
    }
    if (!getSharedPin()) return { kind: 'readonly' }; // reset during the uploads: objects may be missing
    const { onboarding: _onboarding, ...shared } = config;
    const installation = publishableInstallation() ?? publishableInstallation(current?.installation);
    const state: SharedState = { format: 1, revision, updatedAt: new Date().toISOString(), config: shared, model, objects, ...(installation ? { installation } : {}) };
    await put('state.json', JSON.stringify(state), 'application/json');
    // Old object files are removed after the new state no longer references them.
    for (const [id, object] of previous) {
      if (!objects.some(o => o.id === id)) await sendWrite(() => fetch(`${storeBase()}${objectPath(id, object.format)}`, withPin({ method: 'DELETE' }))).catch(() => undefined);
    }
    write(KEYS.revision, revision);
    // Only a model uploaded right now is known to be the local one: a phone page
    // may have skipped the shared model (apply with model: false), so it stays stale.
    if (model && uploadedModel) write(KEYS.model, model.revision);
    write(KEYS.objects, Object.fromEntries(objects.map(o => [o.id, o.revision])));
    if (changed() === stamp) localStorage.removeItem(KEYS.pending);
    return { kind: 'published', revision };
  } catch (error) {
    if ((error as { readonly?: boolean }).readonly) return { kind: 'readonly' };
    return { kind: 'error', message: String((error as Error)?.message ?? error) };
  }
}

/**
 * Check for newer versions while the dashboard is open and reload once nobody
 * interacts and nothing is half entered (reloadGuard.ts), so wall tablets follow
 * the latest version on their own.
 */
export function watchSharedUpdates(intervalMs = 60_000, quietMs = 20_000): () => void {
  let lastInput = Date.now();
  const onInput = () => { lastInput = Date.now(); };
  const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
  events.forEach(type => window.addEventListener(type, onInput, { passive: true, capture: true }));
  let waiting = false;
  let stopped = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  // A version that cannot be taken (storage full) must not download the model every minute.
  let failed = { revision: 0, count: 0, until: 0 };
  const check = async () => {
    if (stopped || waiting || document.hidden || !isSharedEnabled()) return;
    const state = await fetchSharedState();
    if (!state || state === 'unavailable' || state.revision === getSharedRevision()) return;
    if (failed.revision === state.revision && Date.now() < failed.until) return;
    if (hasPendingSharedChanges() && getSharedPin()) { notify({ kind: 'conflict', revision: state.revision }); return; }
    if (stopped || waiting) return;
    waiting = true;
    // The editor can hold the reload for a while: it shows that a newer version is waiting.
    notify({ kind: 'conflict', revision: state.revision });
    const busy = () => { const idle = Date.now() - lastInput; return idle < quietMs || !mayReload(idle); };
    const tryReload = async () => {
      if (stopped) return;
      if (document.hidden || busy()) { retryTimer = setTimeout(tryReload, 5000); return; }
      // The board keeps showing while the new model downloads; phone pages skip it. Asked again before
      // the new version replaces the stored one: a form may have been opened during the download.
      const status = await syncFromShared(4000, { model: !isPhoneRoute(), interrupted: busy });
      if (!stopped && status.kind === 'updated') window.location.reload();
      if (status.kind === 'error') {
        const count = failed.revision === state.revision ? failed.count + 1 : 1;
        failed = { revision: state.revision, count, until: Date.now() + Math.min(60 * 60_000, intervalMs * 2 ** count) };
      }
      waiting = false;
    };
    void tryReload();
  };
  const timer = window.setInterval(check, intervalMs);
  const onVisible = () => { if (!document.hidden) void check(); };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    events.forEach(type => window.removeEventListener(type, onInput, { capture: true }));
  };
}

/** Drop this browser's unpublished changes and take the published version. */
export async function loadLatestShared(): Promise<SharedStatus> {
  return transfer(() => {
    localStorage.removeItem(KEYS.pending);
    localStorage.removeItem(KEYS.revision);
    return syncFromSharedNow(4000);
  });
}

/**
 * App start: take the newest version before the first render, then publish
 * anything this browser still owes (pending edits, or the first version when the
 * shared store is still empty and this browser is fully set up). Phone pages
 * pass `model: false`: they render without waiting for the 3D model.
 */
export async function startSharedInstallation(options: SharedSyncOptions = {}): Promise<SharedStatus> {
  const status = await syncFromShared(4000, options);
  const setUp = getConfig().onboarding?.completed ?? false;
  if (getSharedPin() && setUp && ((status.kind === 'empty') || (status.kind === 'current' && hasPendingSharedChanges()))) {
    void publishShared().then(notify);
  }
  return status;
}

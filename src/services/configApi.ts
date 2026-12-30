import { collectFloorplanBindings, exportFloorplanBindings, importFloorplanBindings, mergeFloorplan, readFloorplanManifest } from './floorplanImport';
import type { AppConfig, BlindConfig, DisplayConfig, LightConfig, LightGroup, ModelConfig, RoomConfig, ShadowWallConfig, SmartDeviceConfig, TubeConfig } from '../types';
import {
  saveModel as dbSaveModel,
  getModel as dbGetModel,
  deleteModel as dbDeleteModel,
  saveObjectAsset as dbSaveObjectAsset,
  getObjectAsset as dbGetObjectAsset,
  deleteObjectAsset as dbDeleteObjectAsset,
  deleteObjectAssets as dbDeleteObjectAssets,
  replaceAssets as dbReplaceAssets,
} from './storageApi';
import { clearSettings, getSettings, setAllSettings, updateSettings, type AppSettings, type SettingsSection } from './settingsStore';
import { isSimulationActive } from '../contexts/SimulationModeContext';
import { systemLocationWithNorthOffset } from '../constants/location';
import { forgetSharedInstallation, markSharedChange } from './sharedStore';
import { storeInstallation } from './installationConfig';
import { setEntityCache } from './entityCache';

const CONFIG_KEY = 'config';
// JSZip (with pako) is only needed for backups: load it on demand, not with every start.
const loadZip = async () => (await import('jszip')).default;

const DEFAULT_CONFIG: AppConfig = {
  location: systemLocationWithNorthOffset(),
  lights: [],
  model: { scale: 1, objectOverrides: [] },
  onboarding: { completed: false },
};

function normalizeConfig(config: Partial<AppConfig>): AppConfig {
  return {
    ...DEFAULT_CONFIG,
    ...config,
    floorplanBindings: collectFloorplanBindings(config as AppConfig),
    location: systemLocationWithNorthOffset(config.location?.northOffset),
    lights: config.lights ?? [],
    smartDevices: config.smartDevices ?? [],
    rooms: config.rooms ?? [],
    model: {
      floorplan: config.model?.floorplan,
      scale: config.model?.scale ?? 1,
      objectOverrides: config.model?.objectOverrides ?? [],
      importedObjects: config.model?.importedObjects ?? [],
    },
  };
}

/** Store a complete config as received from the shared installation (no change notification). */
export function writeStoredConfig(config: AppConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(normalizeConfig(config)));
}

/** Returns true if a config has been saved to localStorage. */
export function hasConfig(): boolean {
  return localStorage.getItem(CONFIG_KEY) !== null;
}

/**
 * In-memory config override used by simulation mode.
 */
let simulationConfigOverride: AppConfig | null = null;

/** Set (or clear) the in-memory simulation config. */
export function setSimulationConfigOverride(c: AppConfig | null): void {
  simulationConfigOverride = c ? structuredClone(c) : null;
}

/** Read config from localStorage (or from the simulation override). */
export function getConfig(): AppConfig {
  if (simulationConfigOverride) return normalizeConfig(simulationConfigOverride);

  const raw = localStorage.getItem(CONFIG_KEY);
  if (!raw) return normalizeConfig(DEFAULT_CONFIG);
  try {
    return normalizeConfig(JSON.parse(raw) as AppConfig);
  } catch {
    return normalizeConfig(DEFAULT_CONFIG);
  }
}

/** Merge partial updates into the stored config and persist. */
export function updateConfig(data: {
  floorplanBindings?: AppConfig['floorplanBindings'];
  lights?: LightConfig[];
  blinds?: BlindConfig[];
  lightGroups?: LightGroup[];
  model?: ModelConfig;
  displays?: DisplayConfig[];
  shadowWalls?: ShadowWallConfig[];
  smartDevices?: SmartDeviceConfig[];
  rooms?: RoomConfig[];
  location?: { latitude: number; longitude: number; northOffset?: number };
  tubes?: TubeConfig[];
  homeView?: AppConfig['homeView'];
  onboarding?: { completed: boolean };
}): void {
  if (isSimulationActive()) {
    // Update in-memory override so the UI reacts, but never persist
    if (simulationConfigOverride) {
      Object.assign(simulationConfigOverride, data);
    }
    return;
  }
  const current = getConfig();
  const merged = { ...current, ...data };
  merged.floorplanBindings = collectFloorplanBindings(merged);
  localStorage.setItem(CONFIG_KEY, JSON.stringify(merged));
  // The per-browser onboarding flag alone is not a shared change.
  if (Object.keys(data).some(key => key !== 'onboarding')) markSharedChange('config');
}

/** Store a GLB model in IndexedDB. Accepts Blob so a failed replacement can be rolled back. */
export async function uploadModel(model: Blob, importEntities = true): Promise<void> {
  const manifest = await readFloorplanManifest(model);
  const previous = getConfig();
  const next = importEntities ? mergeFloorplan(previous, manifest) : previous;
  const previousBlob = await dbGetModel();
  await dbSaveModel(model);
  markSharedChange('model');
  try {
    if (importEntities) updateConfig(next);
  } catch (error) {
    if (previousBlob) await dbSaveModel(previousBlob);
    else await dbDeleteModel();
    throw error;
  }
}

/** Get the GLB model blob from IndexedDB. */
export async function getModelBlob(): Promise<Blob | null> {
  return dbGetModel();
}

export async function restoreModel(model: Blob | null, config: AppConfig): Promise<void> {
  if (model) await dbSaveModel(model);
  else await dbDeleteModel();
  markSharedChange('model');
  updateConfig(config);
}

export async function uploadModelObject(id: string, file: File): Promise<void> {
  await dbSaveObjectAsset(id, file);
  markSharedChange({ object: id });
}

export async function getModelObjectBlob(id: string): Promise<Blob | null> {
  return dbGetObjectAsset(id);
}

export async function deleteModelObjectAsset(id: string): Promise<void> {
  await dbDeleteObjectAsset(id);
  markSharedChange({ deleted: id });
}

/**
 * localStorage names of this app that say something about the home or its people:
 * installation values, calendar, shopping, appliance use, demo lamps and the connection of
 * very old versions. Everything new under these prefixes is covered; config, settings and
 * the shared installation have their own clean-up below.
 */
const PERSONAL_KEYS = /^(?:hometwin:|home\.|calendar\.|shopping\.|(?:demoLightStates|haSettings|showTour)$)/;
/** Display choices and a scene cache that reveal nothing. */
const KEPT_KEYS = ['hometwin:energyLayers', 'hometwin:birdRoutes'];

/** Private pictures of the calendar months (calendar/monthPictures.ts). */
function deleteCalendarPictures(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('hometwin-calendar-pictures');
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    // Another tab reads a picture right now: that takes a moment, not longer.
    request.onblocked = () => { setTimeout(() => reject(new Error('Calendar pictures are in use')), 3000); };
  });
}

/**
 * Forget everything this browser knows about the home; only the language stays. The
 * Home Assistant token goes first and never depends on a database. Rejects when
 * something could not be deleted; calling it again continues there.
 */
export async function resetConfig(): Promise<void> {
  const { language } = getSettings().misc;
  clearSettings();
  updateSettings('misc', { language });
  forgetSharedInstallation();
  storeInstallation({}); // also the values in memory
  setEntityCache([]);
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key && PERSONAL_KEYS.test(key) && !KEPT_KEYS.includes(key)) localStorage.removeItem(key);
  }
  let objectIds: string[] = [];
  try { // The stored configuration: getConfig() answers with the example home during a simulation.
    const stored = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null') as AppConfig | null;
    objectIds = stored?.model?.importedObjects?.map((obj) => obj.id) ?? [];
  } catch { /* unreadable: nothing to look up */ }
  const assets = Promise.all([dbDeleteModel(), dbDeleteObjectAssets(objectIds)])
    // Last: the configuration names the imported objects, which a second try still needs.
    .then(() => localStorage.removeItem(CONFIG_KEY));
  const failed = (await Promise.allSettled([assets, deleteCalendarPictures()])).find(result => result.status === 'rejected');
  if (failed) throw (failed as PromiseRejectedResult).reason;
}

/**
 * Build the backup ZIP (config, settings, model, imported objects).
 * The Home Assistant access token is left out unless `includeToken` is set
 * explicitly (opt in for moving to another device of the same owner).
 */
export async function createBackupZip(includeToken = false): Promise<Blob> {
  const JSZip = await loadZip();
  const zip = new JSZip();

  // Config
  const config = getConfig();
  zip.file('config.json', JSON.stringify(config, null, 2));
  zip.file('floorplan-bindings.json', exportFloorplanBindings(config));

  // Settings (HA address, theme, camera controls, etc.; token only on request)
  const settings = structuredClone(getSettings());
  if (!includeToken) settings.connection.haSettings.token = '';
  zip.file('settings.json', JSON.stringify(settings, null, 2));

  // Model from IndexedDB
  const modelBlob = await dbGetModel();
  if (modelBlob) {
    zip.file('apartment.glb', modelBlob);
  }

  for (const object of config.model?.importedObjects ?? []) {
    const objectBlob = await dbGetObjectAsset(object.id);
    if (objectBlob) {
      zip.file(`objects/${object.id}.${object.format}`, objectBlob);
    }
  }

  return zip.generateAsync({ type: 'blob' });
}

/** Export config + settings + model as a downloadable ZIP (without the HA token by default). */
export async function exportBackup(includeToken = false): Promise<void> {
  const blob = await createBackupZip(includeToken);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `appart3d-backup-${new Date().toISOString().slice(0, 10)}.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Merge imported settings section by section over the current ones. Missing or
 * malformed sections keep the current values; an empty token keeps the current token.
 */
function mergeImportedSettings(imported: unknown, current: AppSettings): AppSettings {
  if (!isRecord(imported)) throw new Error('settings.json is not an object');
  const merged = structuredClone(current);
  for (const section of Object.keys(current) as SettingsSection[]) {
    const part = imported[section];
    if (isRecord(part)) Object.assign(merged[section], part);
  }
  const importedConnection = isRecord(imported.connection) ? imported.connection : {};
  const importedHA = isRecord(importedConnection.haSettings) ? importedConnection.haSettings : {};
  const importedToken = typeof importedHA.token === 'string' ? importedHA.token : '';
  merged.connection.haSettings = {
    ...current.connection.haSettings,
    ...importedHA,
    token: importedToken || current.connection.haSettings.token,
  };
  return merged;
}

/**
 * Import a ZIP backup. Keeps the current HA token when the backup has none
 * (the default export leaves it out). Everything is read and validated first;
 * assets are written in one transaction, then config and settings, so a broken
 * backup leaves the previous state intact. Returns whether a model was included.
 */
export async function importBackup(file: File): Promise<{ ok: boolean; hasModel: boolean; hasSettings: boolean }> {
  const JSZip = await loadZip();
  const zip = await JSZip.loadAsync(file);

  // Config
  const configFile = zip.file('config.json');
  if (!configFile) throw new Error('No config.json found in backup');
  const parsedConfig: unknown = JSON.parse(await configFile.async('string'));
  if (!isRecord(parsedConfig)) throw new Error('config.json is not an object');
  let importedConfig = normalizeConfig(parsedConfig as Partial<AppConfig>);
  const bindingsFile = zip.file('floorplan-bindings.json');
  if (bindingsFile) importedConfig = importFloorplanBindings(importedConfig, JSON.parse(await bindingsFile.async('string')));

  // Settings (if present in backup)
  const settingsFile = zip.file('settings.json');
  const hasSettings = !!settingsFile;
  const importedSettings = settingsFile
    ? mergeImportedSettings(JSON.parse(await settingsFile.async('string')), getSettings())
    : null;

  // Model and imported objects
  const modelFile = zip.file('apartment.glb');
  const model = modelFile ? await modelFile.async('blob') : undefined;
  const objects = new Map<string, Blob>();
  for (const object of importedConfig.model?.importedObjects ?? []) {
    const objectFile = zip.file(`objects/${object.id}.${object.format}`);
    if (objectFile) objects.set(object.id, await objectFile.async('blob'));
  }

  // Write: assets first (atomic), then config and settings.
  if (model !== undefined || objects.size) {
    await dbReplaceAssets({ model, objects, deleted: [] });
    if (model !== undefined) markSharedChange('model');
    for (const id of objects.keys()) markSharedChange({ object: id });
  }

  localStorage.setItem(CONFIG_KEY, JSON.stringify(importedConfig));
  markSharedChange('config');
  if (importedSettings) setAllSettings(importedSettings);

  return { ok: true, hasModel: model !== undefined, hasSettings };
}

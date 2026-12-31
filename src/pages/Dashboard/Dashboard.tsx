import { configureMarkerOcclusion } from '../../babylon/MarkerOcclusion';
import CoffeeMarkers from '../../components/CoffeeMarkers';
import ITMarkers from '../../components/ITMarkers';
import ITVisuals from '../../components/ITVisuals';
import TVDialControl from '../../components/TVDialControl';
import { itEntityIds } from '../../services/itState';
import EchoMarkers from '../../components/EchoMarkers';
import FanMarkers from '../../components/FanMarkers';
import WaterLeakMarkers from '../../components/WaterLeakMarkers';
import BatteryWarningMarkers from '../../components/BatteryWarningMarkers';
import { isBatteryState } from '../../services/batteryWarning';
import { coverLongPressService } from '../../services/coverLongPress';
import { affectsHomeStatus, summarizeHomeStatus, setHomeStatusRegistry, type HomeStatus } from '../../services/homeStatus';
import HomeWarnings from '../../components/HomeWarnings';
import { isWaterLeakEntity } from '../../services/waterLeak';
import { displayStateDependencies } from '../../services/tvMedia';
import { createLivingRoomTVDisplay } from '../../babylon/LivingRoomTVDisplay';
import { hueSyncDisplayState, isHueSyncLocked, isHueSyncControl, isHueSyncMember, HUE_SYNC_SWITCH, HUE_SYNC_MEMBERS } from '../../services/hueSync';
import HueSyncControls from '../../components/HueSyncControls';
import { coffeeAlertEntityIds, coffeeCupWarmerEntityIds } from '../../services/coffeeState';
import { notifyEntityStates, isEntityStateWatched } from '../../services/entityStateSignal';
import ApplianceMarkers from '../../components/ApplianceMarkers';
import DoorStatus, { type HaDoorClicks } from '../../components/DoorStatus';
import DoorMarkers from '../../components/DoorMarkers';
import VacuumTracker from '../../components/VacuumTracker';
import VacuumMarkers from '../../components/VacuumMarkers';
import { lazy, Suspense, useRef, useEffect, useState, useCallback, type RefObject } from 'react';
import { useNavigate } from 'react-router';
import { Blinds, Crosshair, DoorOpen, Fan, Flame, Footprints, Lightbulb, Move3d, Orbit, Image as ImageIcon, Tv, WashingMachine, Zap } from 'lucide-react';
import { MarkerCategoryScope } from '../../components/useMapMarkers';
import { MARKER_CATEGORIES, getMarkerLayer, type MarkerCategory } from '../../babylon/MarkerLayer';
import { CHAPTER_MARKERS } from '../../services/dayDemo/story';
import { WalkthroughCamera, nextNavigationMode, type NavigationMode } from '../../babylon/WalkthroughCamera';
import { Animation } from '@babylonjs/core/Animations/animation.js';
import { CubicEase, EasingFunction } from '@babylonjs/core/Animations/easing.js';
import { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { PickingInfo } from '@babylonjs/core/Collisions/pickingInfo.js';
import type { IPointerEvent } from '@babylonjs/core/Events/deviceInputEvents.js';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Observer } from '@babylonjs/core/Misc/observable.js';
import { Tools } from '@babylonjs/core/Misc/tools.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { createParkEnvironment } from '../../babylon/ParkEnvironment';
import { findFrontFacade } from '../../babylon/SiteLayout';
import { CAMERA_CONTROL_SENSITIVITY, createScene, createSceneAsync, prefersWebGPU, setupSunShadows, type SceneContext } from '../../babylon/SceneManager';
import { batchStaticRendering } from '../../babylon/RenderBatch';
import { isDisabledForDebug } from '../../babylon/DebugFlags';
import { setupGlowOccluders } from '../../babylon/GlowOccluder';
import { invalidateShadowsNear } from '../../babylon/ShadowRange';
import { rebatchSunShadows } from '../../babylon/ShadowCasterBatch';
import { loadModel, createShadowWalls, setTexturesEnabled, setSketchAppearance } from '../../babylon/ModelLoader';
import { disposeImportedObject, loadImportedObject, type ImportedObjectLoadResult } from '../../babylon/ImportedObjectLoader';
import { createEdgeOutline, type EdgeOutlineControls } from '../../babylon/EdgeOutline';
import {
  createLightMesh,
  createPointShadowGen,
  removeLightMesh,
  freezePointLightShadows,
  setLightTouchZoneHovered,
  updateLightInteractionVisual,
  type MeshMap,
  type StripConfig,
} from '../../babylon/LightMeshFactory';
import {
  createDisplayMesh,
  removeDisplayMesh,
  updateDisplayTexture,
  redrawDisplay,
  resolveDisplayAnimation,
  setDisplayAnimation,
  type DisplayMeshMap,
} from '../../babylon/DisplayMeshFactory';
import {
  createBlindMesh,
  removeBlindMesh,
  updateBlindState,
  type BlindMeshMap,
} from '../../babylon/BlindMeshFactory';
import { createSmartDeviceMesh, removeSmartDeviceMesh, updateSmartDeviceState, type SmartDeviceMeshMap } from '../../babylon/SmartDeviceMeshFactory';
import { getConfig, updateConfig, getModelBlob, getModelObjectBlob } from '../../services/configApi';
import { ensureSharedModel } from '../../services/sharedStore';
import { SceneLoaderFlags } from '@babylonjs/core/Loading/sceneLoaderFlags.js';
import ModelLoadOverlay from '../../components/ModelLoadOverlay';
import { bindFloorplanMeshes } from '../../babylon/FloorplanBindings';
import { applyFloorplanLightState, configureFloorplanShadows, configureFloorplanLightInfluence, createLightVariantPrewarmer, createShadowMapPrewarmer, enableClusteredFloorplanLights, individualFloorplanLights, invalidateFloorplanShadows, prewarmFloorplanShadowShaders } from '../../babylon/FloorplanLighting';
import { nearestAngle } from '../../services/cameraAngles';
import { setEntityCache } from '../../services/entityCache';
import { getSetting, updateSettings, DEFAULT_CAMERA_SENSITIVITY, type CameraSensitivity, type HomeViewPose } from '../../services/settingsStore';
import { HAConnection, type HAConnectionStatus, type HALike, setActiveHAConnection, runCommand } from '../../services/haWebSocket';
import { invalidateRegistries, registryList } from '../../services/haRegistry';
import { whiteChannelServiceData } from '../../utils/lightWhiteChannel';
import CommandNotice from '../../components/CommandNotice';
import { useBackButton } from '../../components/useBackButton';
import { DemoHAConnection } from '../../services/demoHAConnection';
import { useDemoMode } from '../../contexts/DemoModeContext';
import DayDemoOverlay from '../../components/DayDemo/DayDemoOverlay';
import { useSimulationMode } from '../../contexts/SimulationModeContext';
import { useCameraControls } from '../../contexts/CameraControlsContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useLanguage, useTranslation } from '../../contexts/LanguageContext';
import { buildCast } from '../../services/dayDemo/cast';
import type { DayDemoController } from '../../services/dayDemo/controller';
import { miredToKelvin, kelvinToRGB } from '../../utils/color';
import { updateSunPosition, minutesToLabel } from '../../babylon/SunController';
import { createWeatherEffects, type WeatherEffectsContext } from '../../babylon/WeatherEffects';
import { createWildlife, type Wildlife } from '../../babylon/Wildlife';
import { buildDemoEnergy } from '../../services/dayDemo/energyDemo';
import { TV_DIAL_AUTOMATION } from '../../services/tvDial';
import { reducedEffects } from '../../babylon/DeviceClass';
import { fetchWeather, type WeatherData } from '../../services/weatherApi';
import { showGroundGrid, hideGroundGrid, syncGridColors, disposeGroundGrid, createModelShadow } from '../../babylon/GroundGrid';
import { createTubeMeshes, updateTubeEntryValue, disposeAllTubes, setTubeTheme, type TubeMap } from '../../babylon/TubeMeshFactory';
import { createSceneScaleRoot, getModelScale } from '../../babylon/SceneScale';
import { SYSTEM_LOCATION, systemLocationWithNorthOffset } from '../../constants/location';
import HUD from '../../components/HUD';
import LightModal from '../../components/LightModal';
import LightQuickControls from '../../components/LightQuickControls';
import LightClusterControls from '../../components/LightClusterControls';
import LightClusterMarkers from '../../components/LightClusterMarkers';
import { quickLightCluster, lightClusterName, lightMappingTargets } from '../../services/lightClusters';
import RemoteModal from '../../components/RemoteModal';
import BlindModal from '../../components/BlindQuickControls';
import BlindMarkers from '../../components/BlindMarkers';
import DisplayModal from '../../components/DisplayModal';
import { dashboardTourSteps } from '../../components/GuidedTour/tourSteps';
import { SIMULATION_CONFIG, SIMULATION_MODEL_URL } from '../../data/simulationData';
import type { AppConfig, DisplayConfig, LightConfig, RemoteButton, HAState, LightSceneOption } from '../../types';
import './Dashboard.css';
import { markStartup } from '../../babylon/StartupTiming';
import { enableTouchZoneBatching } from '../../babylon/TouchZoneBatch';
import { indexByEntity, selectEntityStates } from '../../utils/entityIndex';

// Rarely used dialogs load on demand to keep the dashboard chunk small.
const VisualMatchingGuide = lazy(() => import('../../components/VisualMatchingGuide'));
const SettingsModal = lazy(() => import('../../components/SettingsModal'));
const DebugPanel = lazy(() => import('../../components/DebugPanel'));
const EnergyFlowView = lazy(() => import('../../components/EnergyFlow/EnergyFlowView'));
const CalendarView = lazy(() => import('../../components/Calendar/CalendarView'));
const ShoppingPage = lazy(() => import('../../components/Shopping/ShoppingPage'));
const KaloPanel = lazy(() => import('../../components/Kalo/KaloPanel'));
const GuidedTour = lazy(() => import('../../components/GuidedTour/GuidedTour'));

const LONG_PRESS_MS = 500;
const LIGHT_INTENSITY_BASE = 0.8;
const MIN_ON_LIGHT_FACTOR = 0.08;
const MIN_ON_BULB_GLOW = 0.22;

function sceneLabelFromState(state: HAState): string {
  const friendly = state.attributes.friendly_name;
  if (friendly) return friendly;
  return state.entity_id.replace(/^scene\./, '').replace(/_/g, ' ');
}

function buildSceneOptions(states: Iterable<HAState>): LightSceneOption[] {
  return Array.from(states)
    .filter((state) => state.entity_id.startsWith('scene.'))
    .map((state) => ({
      entityId: state.entity_id,
      label: sceneLabelFromState(state),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

function hsToColor3(hue: number, saturation: number): Color3 {
  const h = ((hue % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, saturation)) / 100;
  const c = s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = 0.5 - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60)       { r = c; g = x; b = 0; }
  else if (h < 120) { r = x; g = c; b = 0; }
  else if (h < 180) { r = 0; g = c; b = x; }
  else if (h < 240) { r = 0; g = x; b = c; }
  else if (h < 300) { r = x; g = 0; b = c; }
  else              { r = c; g = 0; b = x; }
  return new Color3(r + m, g + m, b + m);
}

/** Every entity id string anywhere in the configuration (lights, displays, tubes, floorplan bindings...). */
function collectEntityIds(config: AppConfig | null): Set<string> {
  const ids = new Set<string>();
  const visit = (value: unknown): void => {
    if (typeof value === 'string') { if (/^[a-z_]+\.[a-z0-9_]+$/.test(value)) ids.add(value); }
    else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') Object.values(value).forEach(visit);
  };
  visit(config);
  return ids;
}

/**
 * Pauses the 3D picture while an opaque full screen page lies above it. Put it beside the
 * page inside the same Suspense: it mounts only once the page is really on screen.
 */
function BoardCover({ context }: { context: RefObject<SceneContext | null> }) {
  useEffect(() => {
    const board = context.current;
    board?.setCovered(true);
    return () => board?.setCovered(false);
  }, [context]);
  return null;
}

export default function Dashboard() {
  const { demoMode } = useDemoMode();
  const { simulationMode, setSimulationMode } = useSimulationMode();
  // Day demo (`?daydemo` or settings): a scripted day on the demo adapter, never on real HA.
  const [dayDemo, setDayDemo] = useState(() => new URLSearchParams(location.search).has('daydemo'));
  const dayDemoRef = useRef(dayDemo);
  dayDemoRef.current = dayDemo;
  const [dayDemoController, setDayDemoController] = useState<DayDemoController | null>(null);
  const { language } = useLanguage();
  const camControls = useCameraControls();
  const [cameraSensitivity, setCameraSensitivity] = useState<CameraSensitivity>(() => ({ ...DEFAULT_CAMERA_SENSITIVITY, ...getSetting('controls').sensitivity }));
  const handleCameraSensitivityChange = useCallback((patch: Partial<CameraSensitivity>) => {
    setCameraSensitivity(current => {
      const next = { ...current, ...patch };
      updateSettings('controls', { sensitivity: next });
      return next;
    });
  }, []);
  const { resolved: theme, updateAutoTheme } = useTheme();
  const t = useTranslation();
  const navigate = useNavigate();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneCtxRef = useRef<SceneContext | null>(null);
  const meshMapRef = useRef<MeshMap>({});
  const blindMeshMapRef = useRef<BlindMeshMap>({});
  const smartDeviceMeshMapRef = useRef<SmartDeviceMeshMap>({});
  const smartDevicesByEntityRef = useRef<Map<string, SmartDeviceMeshMap[string][]>>(new Map());
  const displayMeshMapRef = useRef<DisplayMeshMap>({});
  const tubeMapRef = useRef<TubeMap>({});
  /** Entities referenced by the 3D configuration; only their events need a new frame. */
  const sceneEntityIdsRef = useRef<Set<string>>(new Set());
  const displayIdsByEntityRef = useRef<Map<string, string[]>>(new Map());
  const tubeIdsBySensorRef = useRef<Map<string, string[]>>(new Map());
  const entityScaleRootRef = useRef<TransformNode | null>(null);
  const haRef = useRef<HALike | null>(null);
  const configRef = useRef<AppConfig | null>(null);
  const lastStatesRef = useRef<Record<string, HAState>>({});
  const pendingRef = useRef<Map<string, {
    observer: Observer<Scene>;
    meshes: Mesh[];
    state: { error: boolean };
    timer?: ReturnType<typeof setTimeout>;
  }>>(new Map());
  const [sceneReady, setSceneReady] = useState(false);
  const [matchingOpen, setMatchingOpen] = useState(false);
  const [matchingCategory,setMatchingCategory] = useState<'light'|'other'>('light');
  const [matchingObjectIds,setMatchingObjectIds] = useState<string[] | undefined>();
  const [matchingObjectId,setMatchingObjectId] = useState<string | undefined>();
  const matchingRef = useRef(false); matchingRef.current = matchingOpen;
  const matchingChanged = useRef(false);

  const [coffeeOpen, setCoffeeOpen] = useState<string | null>(null);
  const [itOpen, setITOpen] = useState<string | null>(null);
  const [echoOpen, setEchoOpen] = useState<string | null>(null);
  const [fanOpen, setFanOpen] = useState<string | null>(null);
  const [vacuumOpen, setVacuumOpen] = useState<string | null>(null);
  const [haStatus, setHaStatus] = useState<HAConnectionStatus>('disconnected');
  const [homeStatus, setHomeStatus] = useState<HomeStatus>('unknown');
  const [homeWarningsOpen, setHomeWarningsOpen] = useState(false);
  const homeWarningsOpenRef = useRef(false);
  homeWarningsOpenRef.current = homeWarningsOpen;
  const closeHomeWarnings = useCallback(() => setHomeWarningsOpen(false), []);
  const [haSettingsVersion, setHaSettingsVersion] = useState(0);
  const [modelStatus, setModelStatus] = useState('loading');
  // The graphics context is gone and automatic reloads are used up (see ContextLossRecovery.ts).
  const [graphicsLost, setGraphicsLost] = useState(false);
  // Shown in ModelLoadOverlay until the scene is ready.
  const [modelProgress, setModelProgress] = useState<{ phase: 'download' | 'loading'; percent: number | null }>({ phase: 'loading', percent: null });
  const [modelStatusColor, setModelStatusColor] = useState<string | undefined>(undefined);
  const [modelReloadVersion, setModelReloadVersion] = useState(0);

  const handleReloadModel = useCallback(() => {
    setSceneReady(false);
    setModelStatus('loading');
    setModelProgress({ phase: 'loading', percent: null });
    setModelStatusColor('var(--yellow)');
    setModelReloadVersion((version) => version + 1);
  }, []);

  const [modalVisible, setModalVisible] = useState(false);
  const [modalEntityId, setModalEntityId] = useState<string | null>(null);
  const [quickLight, setQuickLight] = useState<{ entityId: string; x: number; y: number; pinned: boolean } | null>(null);
  const [, refreshQuickStates] = useState(0);
  const quickMembers = quickLight ? quickLightCluster(configRef.current?.lights ?? [], quickLight.entityId) : [];
  const quickRef = useRef(quickLight); quickRef.current = quickLight;
  const quickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelQuickTimer = useCallback(() => { if (quickTimer.current) clearTimeout(quickTimer.current); quickTimer.current = null; }, []);
  const closeQuick = useCallback(() => { cancelQuickTimer(); setQuickLight(null); }, [cancelQuickTimer]);
  const quickMappingIds = lightMappingTargets(configRef.current?.model?.floorplan?.objects ?? [], quickMembers);
  const editQuickMapping = quickMappingIds.length ? () => {
    closeQuick(); setMatchingCategory('light'); setMatchingObjectId(undefined);
    setMatchingObjectIds(quickMappingIds); setMatchingOpen(true);
  } : undefined;

  const leaveQuick = useCallback(() => { cancelQuickTimer(); quickTimer.current = setTimeout(() => { if (!quickRef.current?.pinned) setQuickLight(null); }, 320); }, [cancelQuickTimer]);
  const showQuick = useCallback((entityId: string, x: number, y: number, pinned: boolean) => {
    if (matchingRef.current || !configRef.current?.lights.some(l => l.entityId === entityId)) return;
    if (!pinned && quickRef.current?.pinned) return;
    cancelQuickTimer();
    const show = () => {
      setModalEntityId(entityId); setModalState(lastStatesRef.current[entityId] ?? null);
      setQuickLight({ entityId, x, y, pinned });
    };
    if (pinned) show(); else quickTimer.current = setTimeout(show, 220);
  }, [cancelQuickTimer]);
  useEffect(() => () => cancelQuickTimer(), [cancelQuickTimer]);

  const [modalLabel, setModalLabel] = useState('');
  const [modalState, setModalState] = useState<HAState | null>(null);
  const [modalDoubleTapEntityId, setModalDoubleTapEntityId] = useState<string | undefined>();
  const [modalDoubleTapState, setModalDoubleTapState] = useState<HAState | null>(null);
  const [lightSceneOptions, setLightSceneOptions] = useState<LightSceneOption[]>([]);

  const [remoteModalVisible, setRemoteModalVisible] = useState(false);
  const [remoteModalEntityId, setRemoteModalEntityId] = useState<string | null>(null);
  const [remoteModalLabel, setRemoteModalLabel] = useState('');
  const [remoteModalButtons, setRemoteModalButtons] = useState<RemoteButton[]>([]);
  const [remoteModalState, setRemoteModalState] = useState<HAState | null>(null);

  const [blindAnchor, setBlindAnchor] = useState<{x:number;y:number}|null>(null);
  const [blindModalVisible, setBlindModalVisible] = useState(false);
  const [blindModalEntityId, setBlindModalEntityId] = useState<string | null>(null);
  const [blindModalLabel, setBlindModalLabel] = useState('');
  const [blindModalState, setBlindModalState] = useState<HAState | null>(null);

  const [displayModalVisible, setDisplayModalVisible] = useState(false);
  const [displayModalConfig, setDisplayModalConfig] = useState<DisplayConfig | null>(null);
  const [displayModalStates, setDisplayModalStates] = useState<Record<string, HAState>>({});
  const displayModalEntityIdsRef = useRef<Set<string>>(new Set());

  const [defaultTarget, setDefaultTarget] = useState<{ x: number; y: number; z: number } | null>(null);
  const modelSizeRef = useRef<{ x: number; z: number } | null>(null);
  const walkthroughRef = useRef<WalkthroughCamera | null>(null);
  const walkthroughBoundsRef = useRef<{ center: Vector3; size: Vector3; scale: number } | null>(null);
  const [navigationMode, setNavigationMode] = useState<NavigationMode>('normal');
  const changeNavigationMode = useCallback((mode: NavigationMode) => {
    if (!walkthroughRef.current) return;
    homingRef.current = false;
    walkthroughRef.current.setMode(mode);
    setNavigationMode(mode);
    closeQuick();
  }, [closeQuick]);
  const modelDiagonalRef = useRef(1);
  const [debugOpen, setDebugOpen] = useState(false);
  const [homeViewSetting, setHomeViewSetting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [shoppingOpen, setShoppingOpen] = useState(false);
  const closeShopping = useCallback(() => setShoppingOpen(false), []);
  useBackButton(shoppingOpen, closeShopping);
  const [kaloOpen, setKaloOpen] = useState(false);
  const [settingsMounted, setSettingsMounted] = useState(false);
  useEffect(() => { if (settingsOpen) setSettingsMounted(true); }, [settingsOpen]);
  const [showTour, setShowTour] = useState(
    () => localStorage.getItem('showTour') === 'true',
  );

  // Entities shown by floorplan status/Echo/IT/coffee markers, rebuilt only when the object list changes.
  const floorplanMarkerIdsRef = useRef<{ objects?: unknown; ids: Set<string> }>({ ids: new Set() });
  const floorplanMarkerEntityIds = () => {
    const objects = configRef.current?.model?.floorplan?.objects;
    const cache = floorplanMarkerIdsRef.current;
    if (cache.objects === objects) return cache.ids;
    const ids = new Set<string>();
    for (const o of objects ?? []) {
      // Door contacts and locks move the leaf and switch the door marker icon.
      if ((o.statusIndicator || o.echo || o.door || o.doorLock) && o.entityId) ids.add(o.entityId);
      if (o.it) itEntityIds(o.it).forEach(id => ids.add(id));
      if (o.appliance) {
        if (o.entityId) ids.add(o.entityId);
        for (const id of [o.appliance.finishedEntityId, o.appliance.remainingEntityId, o.appliance.programEntityId,
          o.appliance.programSelectEntityId, o.appliance.startEntityId, o.appliance.stopEntityId]) if (id) ids.add(id);
      }
      // A robot's state decides whether its live position is polled.
      if (o.domain === 'vacuum' && o.entityId) ids.add(o.entityId);
      if (o.vacuum) ids.add(o.vacuum.positionEntityId);
      if (o.coffee) {
        if (o.entityId) ids.add(o.entityId);
        Object.values(o.coffee).forEach(id => { if (typeof id === 'string') ids.add(id); });
        coffeeAlertEntityIds(o.coffee.statusEntityId).forEach(alert => ids.add(alert.entityId));
        coffeeCupWarmerEntityIds(o.coffee.statusEntityId).forEach(id => ids.add(id));
      }
    }
    floorplanMarkerIdsRef.current = { objects, ids };
    return ids;
  };

  const rebuildEntityIndexes = useCallback((config: AppConfig | null) => {
    const displayIdsByEntity = new Map<string, string[]>();
    const tubeIdsBySensor = new Map<string, string[]>();

    const addToIndex = (map: Map<string, string[]>, entityId: string, id: string) => {
      const ids = map.get(entityId);
      if (ids) ids.push(id);
      else map.set(entityId, [id]);
    };

    for (const display of [...(config?.displays ?? []), ...Object.values(displayMeshMapRef.current).map(e=>e.config)]) {
      for (const entityId of displayStateDependencies(display)) {
        if (displayIdsByEntity.get(entityId)?.includes(display.id)) continue;
        addToIndex(displayIdsByEntity, entityId, display.id);
      }
    }

    for (const tube of config?.tubes ?? []) {
      for (const line of tube.lines) {
        addToIndex(tubeIdsBySensor, line.sensorId, tube.id);
      }
    }

    smartDevicesByEntityRef.current = indexByEntity(Object.values(smartDeviceMeshMapRef.current), entry => entry.config.entityId);
    sceneEntityIdsRef.current = collectEntityIds(config);
    displayIdsByEntityRef.current = displayIdsByEntity;
    tubeIdsBySensorRef.current = tubeIdsBySensor;
  }, []);

  useEffect(() => {
    if (showTour) localStorage.removeItem('showTour');
  }, [showTour]);
  const modelMeshesRef = useRef<AbstractMesh[]>([]);
  const shadowCastersRef = useRef<AbstractMesh[]>([]);
  const importedObjectResultsRef = useRef<Record<string, ImportedObjectLoadResult>>({});
  const edgeOutlineRef = useRef<EdgeOutlineControls | null>(null);
  const weatherRef = useRef<WeatherEffectsContext | null>(null);
  const pollWeatherRef = useRef<() => void>(() => {});
  const cloudCoverFactorRef = useRef(1);
  const [cloudCoverFactor, setCloudCoverFactor] = useState(1);
  const [currentWeather, setCurrentWeather] = useState<WeatherData | null>(null);

  // Sun / edge state (lifted here so both HUD and SettingsModal can use it)
  const [sunLiveMode, setSunLiveMode] = useState(true);
  const [sliderValue, setSliderValue] = useState(720);
  const [scrubberTime, setScrubberTime] = useState('12:00');
  const [edgeWidth, setEdgeWidth] = useState(() => getSetting('render').edgeWidth);
  const [edgeMode, setEdgeMode] = useState<'classic' | 'enhanced'>(() => getSetting('render').edgeMode);
  const [northOffset, setNorthOffset] = useState(0);
  const [groundGrid, setGroundGrid] = useState(() => getSetting('render').groundGrid);
  const [weatherEnabled, setWeatherEnabled] = useState(() => getSetting('environment').weatherEnabled);
  const [parkMinBrightness, setParkMinBrightness] = useState(() => getSetting('environment').parkMinBrightness ?? 0);
  const handleParkMinBrightnessChange = useCallback((percent: number) => {
    setParkMinBrightness(percent);
    updateSettings('environment', { parkMinBrightness: percent });
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    ctx.scene.metadata = { ...ctx.scene.metadata, parkMinBrightness: percent / 100 };
    ctx.requestRender();
  }, []);
  const [wildlifeEnabled, setWildlifeEnabled] = useState(() => !!getSetting('environment').wildlifeEnabled);
  const wildlifeEnabledRef = useRef(wildlifeEnabled);
  const wildlifeRef = useRef<Wildlife | null>(null);
  const handleWildlifeEnabledChange = useCallback((enabled: boolean) => {
    setWildlifeEnabled(enabled);
    wildlifeEnabledRef.current = enabled;
    updateSettings('environment', { wildlifeEnabled: enabled });
    wildlifeRef.current?.dispose();
    wildlifeRef.current = null;
    const ctx = sceneCtxRef.current;
    if (enabled && ctx) wildlifeRef.current = createWildlife(ctx.scene, { reduced: reducedEffects() });
    ctx?.requestRender();
  }, []);
  const weatherEnabledRef = useRef(weatherEnabled);
  weatherEnabledRef.current = weatherEnabled;
  const [perspective, setPerspective] = useState(() => getSetting('render').perspective);
  const [sunShadowRes, setSunShadowRes] = useState(() => getSetting('render').sunShadowRes);
  const [pointShadowRes, setPointShadowRes] = useState(() => getSetting('render').pointShadowRes);
  const [showTextures, setShowTextures] = useState(() => getSetting('render').showTextures);
  // Energy flow over the sketch model (textures off).
  // Older settings could store "no textures, no energy view": that bare state no longer exists.
  const [energyView, setEnergyView] = useState(() => !getSetting('render').showTextures || (getSetting('render').energyView ?? true));
  const changeEnergyView = useCallback((on: boolean) => { setEnergyView(on); updateSettings('render', { energyView: on }); }, []);
  // Once connected, the energy view stays open through short reconnects instead of dropping to the bare sketch.
  const [haSeen, setHaSeen] = useState(false);
  useEffect(() => { if (haStatus === 'connected') setHaSeen(true); }, [haStatus]);
  // Only the real Home Assistant counts here: the demo adapters report 'connected', too.
  const [liveSeen, setLiveSeen] = useState(false);
  const connectionLost = liveSeen && !demoMode && !simulationMode && !dayDemo && haStatus !== 'connected';
  const energyStates = useCallback(() => lastStatesRef.current, []);
  const energyLampPoint = useCallback((entityId: string) => meshMapRef.current[entityId]?.bulb?.getAbsolutePosition().clone() ?? null, []);
  const energyDisplays = useCallback(() => Object.values(displayMeshMapRef.current).map(entry => ({ config: entry.config, plane: entry.plane })), []);
  const [sketchColor, setSketchColor] = useState(() => getSetting('render').sketchColor);
  const [sketchSpecular, setSketchSpecular] = useState(() => getSetting('render').sketchSpecular);

  // Sync 3D background with theme (respects custom bgColor)
  const syncSceneBg = useCallback(() => {
    const scene = sceneCtxRef.current?.scene;
    if (!scene) return;
    const customBg = getSetting('appearance').bgColor;
    if (customBg) {
      const n = parseInt(customBg.replace('#', ''), 16);
      scene.clearColor = new Color4(
        ((n >> 16) & 255) / 255,
        ((n >> 8) & 255) / 255,
        (n & 255) / 255,
        1,
      );
    } else {
      scene.clearColor = theme === 'light'
        ? new Color4(0.94, 0.95, 0.96, 1)
        : new Color4(0.04, 0.055, 0.1, 1);
    }
  }, [theme]);

  useEffect(() => {
    syncSceneBg();
    setTubeTheme(tubeMapRef.current, theme);
  }, [theme, sceneReady, syncSceneBg]);

  // Listen for real-time appearance changes (e.g. bgColor picker)
  useEffect(() => {
    const handler = () => syncSceneBg();
    window.addEventListener('appearance-changed', handler);
    return () => window.removeEventListener('appearance-changed', handler);
  }, [syncSceneBg]);

  // Sync ground grid colors when theme changes
  useEffect(() => {
    const scene = sceneCtxRef.current?.scene;
    if (!scene || !groundGrid) return;
    syncGridColors(scene);
  }, [theme, sceneReady, groundGrid]);

  // Show/hide ground grid
  const handleGroundGridChange = useCallback((enabled: boolean) => {
    setGroundGrid(enabled);
    updateSettings('render', { groundGrid: enabled });
    const scene = sceneCtxRef.current?.scene;
    if (!scene) return;
    if (enabled) showGroundGrid(scene);
    else hideGroundGrid();
  }, []);

  const handleWeatherEnabledChange = useCallback((enabled: boolean) => {
    setWeatherEnabled(enabled);
    weatherEnabledRef.current = enabled;
    updateSettings('environment', { weatherEnabled: enabled });
    if (enabled) {
      // Immediately fetch and apply weather
      pollWeatherRef.current();
    } else {
      // Stop particles and reset cloud cover
      weatherRef.current?.updateWeather(
        { weather_code: 0, cloud_cover: 0, rain: 0, snowfall: 0 },
      );
      cloudCoverFactorRef.current = 1;
      setCloudCoverFactor(1);
      // Re-apply sun without cloud dimming
      const ctx = sceneCtxRef.current;
      if (ctx?.sunLight && ctx?.hemiLight) {
        const mins = sunLiveMode ? undefined : sliderValue;
        updateSunPosition(ctx.sunLight, ctx.hemiLight, (configRef.current?.location.latitude ?? SYSTEM_LOCATION.latitude), (configRef.current?.location.longitude ?? SYSTEM_LOCATION.longitude), mins, northOffsetRef.current, 1);
      }
    }
  }, [sunLiveMode, sliderValue]);

  // Toggle perspective / orthographic camera mode
  const handlePerspectiveChange = useCallback((enabled: boolean) => {
    setPerspective(enabled);
    updateSettings('render', { perspective: enabled });
  }, []);

  const handleSunShadowResChange = useCallback((res: number) => {
    setSunShadowRes(res);
    updateSettings('render', { sunShadowRes: res });
    const ctx = sceneCtxRef.current;
    const casters = shadowCastersRef.current;
    if (!ctx || !casters) return;
    const oldSg = ctx.sunLight.getShadowGenerator();
    if (oldSg) oldSg.dispose();
    // Same setup as at load (static batches, on-demand refresh); the frustum set at
    // load stays as it is and resolution 0 leaves shadows off. Weather effects pick
    // up the new generator by themselves.
    setupSunShadows(ctx, casters, undefined, res);
    ctx.requestRender();
  }, []);

  const handlePointShadowResChange = useCallback((res: number) => {
    setPointShadowRes(res);
    updateSettings('render', { pointShadowRes: res });
    const map = meshMapRef.current;
    const casters = shadowCastersRef.current;
    if (!casters) return;
    for (const key of Object.keys(map)) {
      const entry = map[key];
      if (entry.floorplanRig) {
        configureFloorplanShadows(entry.floorplanRig, casters, res);
        continue;
      }
      if (!entry.shadowLight) continue;
      entry.shadowGen?.dispose();
      entry.shadowGen = res === 0 ? undefined : createPointShadowGen(entry.shadowLight, casters, res);
    }
    // Re-freeze shadow maps
    freezePointLightShadows(meshMapRef.current);
  }, []);

  // Apply perspective mode to the camera
  useEffect(() => {
    const camera = sceneCtxRef.current?.camera;
    const engine = sceneCtxRef.current?.engine;
    const scene = sceneCtxRef.current?.scene;
    if (!camera || !engine || !scene || navigationMode !== 'normal') return;

    if (perspective) {
      camera.mode = Camera.PERSPECTIVE_CAMERA;
    } else {
      camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
      const updateOrtho = () => {
        const aspect = engine.getAspectRatio(camera);
        const halfHeight = camera.radius * Math.tan(camera.fov / 2);
        camera.orthoTop = halfHeight;
        camera.orthoBottom = -halfHeight;
        camera.orthoLeft = -halfHeight * aspect;
        camera.orthoRight = halfHeight * aspect;
      };
      updateOrtho();
      const obs = scene.onBeforeRenderObservable.add(updateOrtho);
      return () => { scene.onBeforeRenderObservable.remove(obs); };
    }
  }, [perspective, sceneReady, navigationMode]);

  // Compute camera radius so the model fills 90% of the smallest canvas dimension.
  // At alpha=270° top-down: model Z → screen height, model X → screen width.
  const computeIdealRadius = useCallback(() => {
    const canvas = canvasRef.current;
    const ms = modelSizeRef.current;
    const camera = sceneCtxRef.current?.camera;
    if (!canvas || !ms || !camera) return modelDiagonalRef.current * 1.6;

    const fov = camera.fov; // vertical FOV in radians
    const aspect = canvas.clientWidth / canvas.clientHeight;

    // Visible extents at target plane:
    //   visibleHeight = 2 * radius * tan(fov/2)
    //   visibleWidth  = visibleHeight * aspect
    const radiusForHeight = (ms.z / 2) / (Math.tan(fov / 2) * 0.75);
    const radiusForWidth = (ms.x / 2) / (Math.tan(fov / 2) * aspect * 0.75);

    return Math.max(radiusForHeight, radiusForWidth);
  }, []);

  const northOffsetRef = useRef(northOffset);
  northOffsetRef.current = northOffset;

  const handleSliderChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const mins = parseInt(e.target.value);
      setSunLiveMode(false);
      setSliderValue(mins);
      setScrubberTime(minutesToLabel(mins));
      const ctx = sceneCtxRef.current;
      if (ctx?.sunLight && ctx?.hemiLight) {
        updateSunPosition(ctx.sunLight, ctx.hemiLight, (configRef.current?.location.latitude ?? SYSTEM_LOCATION.latitude), (configRef.current?.location.longitude ?? SYSTEM_LOCATION.longitude), mins, northOffsetRef.current, cloudCoverFactorRef.current);
      }
      updateAutoTheme(mins);
    },
    [updateAutoTheme],
  );

  const handleLiveClick = useCallback(() => {
    setSunLiveMode(true);
    const ctx = sceneCtxRef.current;
    if (ctx?.sunLight && ctx?.hemiLight) {
      const now = new Date();
      const liveMin = now.getHours() * 60 + now.getMinutes();
      setSliderValue(liveMin);
      setScrubberTime(minutesToLabel(liveMin));
      updateSunPosition(ctx.sunLight, ctx.hemiLight, (configRef.current?.location.latitude ?? SYSTEM_LOCATION.latitude), (configRef.current?.location.longitude ?? SYSTEM_LOCATION.longitude), undefined, northOffsetRef.current, cloudCoverFactorRef.current);
    }
  }, []);

  const northSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleNorthOffsetChange = useCallback((degrees: number) => {
    setNorthOffset(degrees);
    northOffsetRef.current = degrees;
    // Immediately update sun
    const ctx = sceneCtxRef.current;
    if (ctx?.sunLight && ctx?.hemiLight) {
      const mins = sunLiveMode ? undefined : sliderValue;
      updateSunPosition(ctx.sunLight, ctx.hemiLight, (configRef.current?.location.latitude ?? SYSTEM_LOCATION.latitude), (configRef.current?.location.longitude ?? SYSTEM_LOCATION.longitude), mins, degrees, cloudCoverFactorRef.current);
    }
    // Debounced save to config
    if (northSaveTimerRef.current) clearTimeout(northSaveTimerRef.current);
    northSaveTimerRef.current = setTimeout(() => {
      const loc = configRef.current?.location;
      if (loc) {
        const updatedLocation = systemLocationWithNorthOffset(degrees);
        // Keep the position Home Assistant reported; only the compass changed.
        if (configRef.current) configRef.current.location = { ...loc, northOffset: degrees };
        try { updateConfig({ location: updatedLocation }); } catch (err) {
          console.warn('[Config] Failed to save north offset:', err);
        }
      }
    }, 400);
  }, [sunLiveMode, sliderValue]);

  /** Re-merge static meshes after their materials or edge renderers changed. */
  const rebuildRenderBatches = useCallback(() => {
    const scene = sceneCtxRef.current?.scene;
    if (!scene || !modelMeshesRef.current.length) return;
    batchStaticRendering(scene, modelMeshesRef.current,
      individualFloorplanLights(Object.values(meshMapRef.current)));
    // Changed materials dissolved the merged sun shadow casters as well.
    const sunShadows = sceneCtxRef.current?.sunLight.getShadowGenerator();
    if (sunShadows) rebatchSunShadows(sunShadows as ShadowGenerator);
  }, []);

  const handleEdgeModeChange = useCallback((mode: 'classic' | 'enhanced') => {
    setEdgeMode(mode);
    updateSettings('render', { edgeMode: mode });
    edgeOutlineRef.current?.setEnabled(mode === 'enhanced' && !showTextures);
    if (!showTextures) {
      for (const mesh of modelMeshesRef.current) {
        if (mode === 'classic') {
          mesh.enableEdgesRendering();
          mesh.edgesWidth = edgeWidth;
        } else {
          mesh.disableEdgesRendering();
        }
      }
    }
    rebuildRenderBatches();
  }, [edgeWidth, showTextures, rebuildRenderBatches]);

  const handleEdgeWidthChange = useCallback((width: number) => {
    setEdgeWidth(width);
    updateSettings('render', { edgeWidth: width });
    for (const mesh of modelMeshesRef.current) {
      mesh.edgesWidth = width;
    }
  }, []);

  const applyTextures = useCallback((enabled: boolean, persist = true) => {
    setShowTextures(enabled);
    // The day demo switches textures for its energy chapters without touching the saved choice.
    if (persist) updateSettings('render', { showTextures: enabled });
    const scene = sceneCtxRef.current?.scene;
    if (!scene) return;
    setTexturesEnabled(scene, modelMeshesRef.current, enabled, edgeWidth, edgeMode === 'classic');
    edgeOutlineRef.current?.setEnabled(!enabled && edgeMode === 'enhanced');
    rebuildRenderBatches();
  }, [edgeWidth, edgeMode, rebuildRenderBatches]);
  const handleShowTexturesChange = useCallback((enabled: boolean) => applyTextures(enabled), [applyTextures]);
  const applyTexturesRef = useRef(applyTextures);
  applyTexturesRef.current = applyTextures;
  // Marker filter (right edge): hidden main categories, remembered; the day demo sets its own per chapter.
  const [hiddenCategories, setHiddenCategories] = useState<MarkerCategory[]>(() => (getSetting('render').hiddenMarkerCategories ?? []).filter((c): c is MarkerCategory => (MARKER_CATEGORIES as string[]).includes(c)));
  const [demoCategories, setDemoCategories] = useState<MarkerCategory[] | null>(null);
  const demoCategoriesRef = useRef(demoCategories);
  demoCategoriesRef.current = demoCategories;
  // During the demo the bar operates the demo's own selection (the finger taps it).
  const toggleDemoCategory = useCallback((category: MarkerCategory) => setDemoCategories(current => {
    const list = current ?? MARKER_CATEGORIES;
    return list.includes(category) ? list.filter(c => c !== category) : [...list, category];
  }), []);
  const toggleCategory = useCallback((category: MarkerCategory) => setHiddenCategories(current => {
    const next = current.includes(category) ? current.filter(c => c !== category) : [...current, category];
    updateSettings('render', { hiddenMarkerCategories: next });
    return next;
  }), []);
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const shown = demoCategories ?? MARKER_CATEGORIES.filter(c => !hiddenCategories.includes(c));
    ctx.scene.metadata = { ...ctx.scene.metadata, markerCategories: shown.length === MARKER_CATEGORIES.length ? undefined : new Set(shown) };
    ctx.requestRender();
  }, [hiddenCategories, demoCategories, sceneReady]);
  // Day demo: its energy chapters show the energy view ('now', then the week).
  const [demoEnergyMode, setDemoEnergyMode] = useState<'now' | 'week' | null>(null);
  // Day demo: a dark veil while the plan switches between textures and the sketch model
  // (every material prepares its shader again: frames of up to ~1 s for a few seconds).
  const [demoVeil, setDemoVeil] = useState(false);

  const handleSketchColorChange = useCallback((color: string) => {
    setSketchColor(color);
    updateSettings('render', { sketchColor: color });
    const scene = sceneCtxRef.current?.scene;
    if (!scene) return;
    setSketchAppearance(scene, color, getSetting('render').sketchSpecular);
  }, []);

  const handleSketchSpecularChange = useCallback((value: number) => {
    setSketchSpecular(value);
    updateSettings('render', { sketchSpecular: value });
    const scene = sceneCtxRef.current?.scene;
    if (!scene) return;
    setSketchAppearance(scene, getSetting('render').sketchColor, value);
  }, []);

  // Parse hex color string to Color3
  const hexToColor3 = useCallback((hex: string) => {
    const h = hex.replace('#', '');
    const r = parseInt(h.substring(0, 2), 16) / 255;
    const g = parseInt(h.substring(2, 4), 16) / 255;
    const b = parseInt(h.substring(4, 6), 16) / 255;
    return new Color3(r, g, b);
  }, []);

  // Apply a remote mode color to a light mesh (called when mode sensor changes)
  const applyRemoteMode = useCallback(
    (lightEntityId: string, mode: string) => {
      const entry = meshMapRef.current[lightEntityId];
      if (!entry || !entry.light) return;

      const cfg = configRef.current?.lights.find((l) => l.entityId === lightEntityId);
      if (!cfg?.remoteButtons) return;

      // Find the button whose entityId ends with _<mode>
      const modeLower = mode.toLowerCase();
      const btn = cfg.remoteButtons.find((b) =>
        b.entityId.endsWith('_' + modeLower),
      );
      if (!btn?.color) return;

      // Only apply color if the light is currently on
      const switchState = lastStatesRef.current[lightEntityId];
      if (!switchState || switchState.state !== 'on') return;

      const col = hexToColor3(btn.color);
      const multiplier = cfg.brightness ?? 1;
      const { stripLights } = entry;
      const allLights = stripLights.length > 0 ? stripLights : (entry.light ? [entry.light] : []);

      for (const pl of allLights) {
        pl.diffuse = col;
      }
      entry.mat.emissiveColor = new Color3(
        col.r * multiplier,
        col.g * multiplier,
        col.b * multiplier,
      ).clampToRef(0, 1, entry.mat.emissiveColor);
      updateLightInteractionVisual(entry, col, true);
    },
    [hexToColor3],
  );

  // Apply HA state to a light mesh (handles single lights and strip sub-lights)
  const applyLightState = useCallback(
    (entityId: string, state: HAState) => {
      lastStatesRef.current[entityId] = state;
      state = hueSyncDisplayState(state, lastStatesRef.current);
      const entry = meshMapRef.current[entityId];
      if (!entry || !entry.light) return;

      if (entry.floorplanRig) {
        const config = configRef.current?.lights.find(l => l.entityId === entityId);
        if (!config) return;
        const color = applyFloorplanLightState(entry.floorplanRig, config, state);
        entry.mat.emissiveColor.copyFrom(color);
        updateLightInteractionVisual(entry, color, state.state === 'on');
        return;
      }

      const { mat, stripLights } = entry;
      const isOn = state.state === 'on';
      const attrs = state.attributes || {};

      // Collect all point lights for this entry (primary + strip sub-lights)
      const allLights = stripLights.length > 0 ? stripLights : (entry.light ? [entry.light] : []);
      const isStrip = stripLights.length > 0;

      if (!isOn) {
        for (const pl of allLights) {
          pl.intensity = 0;
          if (pl.isEnabled(false)) pl.setEnabled(false);
        }
        mat.emissiveColor = new Color3(0, 0, 0);
        updateLightInteractionVisual(entry, new Color3(0.22, 0.42, 0.58), false);
        return;
      }

      for (const pl of allLights) if (!pl.isEnabled(false)) pl.setEnabled(true);

      const cfg = configRef.current?.lights.find((l) => l.entityId === entityId);
      const haBrightness = Math.max(0, Math.min(1, (attrs.brightness ?? 255) / 255));
      const lightBrightness = Math.max(haBrightness, MIN_ON_LIGHT_FACTOR);
      const bulbGlow = Math.max(haBrightness, MIN_ON_BULB_GLOW);
      const multiplier = cfg?.brightness ?? 1;
      // Strip sub-lights share the total intensity; single lights get full intensity
      const perLightIntensity = isStrip
        ? (lightBrightness * LIGHT_INTENSITY_BASE * multiplier) / allLights.length
        : lightBrightness * LIGHT_INTENSITY_BASE * multiplier;

      // Determine color: remote mode > HA color > HA color_temp > config warmth > default warm white
      let col = new Color3(1, 0.9, 0.7);

      // For remote lights, check the mode sensor for current color
      let usedRemoteColor = false;
      if (cfg?.type === 'remote' && cfg.modeEntityId) {
        const modeState = lastStatesRef.current[cfg.modeEntityId];
        if (modeState?.state && modeState.state !== 'unknown' && modeState.state !== 'unavailable') {
          const modeLower = modeState.state.toLowerCase();
          const btn = cfg.remoteButtons?.find((b) =>
            b.entityId.endsWith('_' + modeLower),
          );
          if (btn?.color) {
            col = hexToColor3(btn.color);
            usedRemoteColor = true;
          }
        }
      }

      if (!usedRemoteColor) {
        if (attrs.rgb_color) {
          const [r, g, b] = attrs.rgb_color;
          col = new Color3(r / 255, g / 255, b / 255);
        } else if (attrs.hs_color) {
          col = hsToColor3(attrs.hs_color[0], attrs.hs_color[1]);
        } else if (attrs.color_temp_kelvin) {
          const rgb = kelvinToRGB(attrs.color_temp_kelvin);
          col = new Color3(rgb.r, rgb.g, rgb.b);
        } else if (attrs.color_temp) {
          const rgb = kelvinToRGB(miredToKelvin(attrs.color_temp));
          col = new Color3(rgb.r, rgb.g, rgb.b);
        } else if (cfg?.warmth) {
          const rgb = kelvinToRGB(cfg.warmth);
          col = new Color3(rgb.r, rgb.g, rgb.b);
        }
      }

      for (const pl of allLights) {
        pl.intensity = perLightIntensity;
        pl.diffuse = col;
      }

      new Color3(
        col.r * bulbGlow,
        col.g * bulbGlow,
        col.b * bulbGlow,
      ).clampToRef(0, 1, mat.emissiveColor);
      updateLightInteractionVisual(entry, col, true);
    },
    [],
  );

  // ── Pending-command highlight feedback ──────────────────────────
  const PENDING_COLOR = new Color3(0, 0.8, 1);   // cyan
  const ERROR_COLOR = new Color3(1, 0.15, 0.1);  // red
  const PULSE_SPEED = 0.06;
  const ERROR_BLINK_SPEED = 0.15;
  const ERROR_DISPLAY_MS = 1500;
  const PENDING_TIMEOUT_MS = 5000; // safety: auto-error if no state change

  const stopPendingFeedback = useCallback((entityId: string) => {
    const ctx = sceneCtxRef.current;
    const hl = ctx?.highlightLayer;
    const pending = pendingRef.current.get(entityId);
    if (!hl || !pending) return;

    if (pending.timer) clearTimeout(pending.timer);
    for (const m of pending.meshes) hl.removeMesh(m);
    ctx.scene.onBeforeRenderObservable.remove(pending.observer);
    pendingRef.current.delete(entityId);

    // Reset blur if no more pending
    if (pendingRef.current.size === 0) {
      hl.blurHorizontalSize = 1;
      hl.blurVerticalSize = 1;
    }
  }, []);

  const showErrorFeedback = useCallback((entityId: string) => {
    const ctx = sceneCtxRef.current;
    const hl = ctx?.highlightLayer;
    const pending = pendingRef.current.get(entityId);
    if (!hl || !pending) return;

    // Switch color to red and flag error mode
    if (pending.timer) clearTimeout(pending.timer);
    pending.state.error = true;
    for (const m of pending.meshes) {
      hl.removeMesh(m);
      hl.addMesh(m, ERROR_COLOR);
    }

    // Auto-clear after a short delay
    pending.timer = setTimeout(() => stopPendingFeedback(entityId), ERROR_DISPLAY_MS);
  }, [stopPendingFeedback]);

  const startPendingFeedback = useCallback((entityId: string) => {
    const ctx = sceneCtxRef.current;
    const hl = ctx?.highlightLayer;
    if (!hl) return;
    // Already pending — skip
    if (pendingRef.current.has(entityId)) return;

    const entry = meshMapRef.current[entityId];
    if (!entry) return;

    const meshes = [entry.bulb, ...entry.extraBulbs, ...entry.fixtureMeshes].filter(Boolean) as Mesh[];
    for (const m of meshes) hl.addMesh(m, PENDING_COLOR);

    let t = 0;
    const state = { error: false };
    const observer = ctx.scene.onBeforeRenderObservable.add(() => {
      t += state.error ? ERROR_BLINK_SPEED : PULSE_SPEED;
      if (state.error) {
        // Hard on/off blink for error
        const on = Math.sin(t) > 0;
        hl.blurHorizontalSize = on ? 1.5 : 0.2;
        hl.blurVerticalSize = on ? 1.5 : 0.2;
      } else {
        const v = 0.4 + 1.0 * Math.abs(Math.sin(t));
        hl.blurHorizontalSize = v;
        hl.blurVerticalSize = v;
      }
    });

    // Safety timeout: if no state change arrives, show error
    const timer = setTimeout(() => showErrorFeedback(entityId), PENDING_TIMEOUT_MS);

    pendingRef.current.set(entityId, { observer: observer!, meshes, state, timer });
  }, [showErrorFeedback]);

  // Initialize everything
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let weatherIntervalRef: ReturnType<typeof setInterval> | null = null;
    let prewarmTimerRef: ReturnType<typeof setInterval> | null = null;
    // WebGL starts synchronously as before; WebGPU (opt-in) needs an async engine start.
    const sceneOptions = {
      enableGlow: !isDisabledForDebug('glow'),
      onGraphicsLost: () => setGraphicsLost(true),
      onGraphicsRestored: () => setGraphicsLost(false),
    };
    let ctx: SceneContext;
    let ctxPromise: Promise<SceneContext>;
    if (prefersWebGPU()) {
      ctxPromise = createSceneAsync(canvas, sceneOptions);
    } else {
      ctx = createScene(canvas, sceneOptions);
      if (isDisabledForDebug('shadows')) ctx.scene.shadowsEnabled = false;
      sceneCtxRef.current = ctx;
      ctxPromise = Promise.resolve(ctx);
    }
    // Light touch zones are drawn as one mesh on the dashboard (see TouchZoneBatch).
    void ctxPromise.then(context => enableTouchZoneBatching(context.scene));

    let pressTimer: ReturnType<typeof setTimeout> | null = null;
    let blindPressTimer: ReturnType<typeof setTimeout> | null = null;
    let pressedEntity: string | null = null;
    let pressStartX = 0;
    let pressStartY = 0;
    const MOVE_THRESHOLD = 10; // px – ignore small finger jitter on touch



    async function init() {
      if (sceneCtxRef.current !== ctx) {
        ctx = await ctxPromise;
        if (disposed) return;
        sceneCtxRef.current = ctx;
      }
      // Phone pages start without the shared 3D model: fetch a changed one now
      // (with progress), before the config and the model are read.
      if (!simulationMode) {
        try {
          await ensureSharedModel(fraction => {
            if (!disposed) setModelProgress({ phase: 'download', percent: fraction === null ? null : fraction * 100 });
          });
        } catch (err) {
          // Like the editor: a failed shared update falls back to the locally stored model.
          console.warn('[Model] Shared model update failed', err);
        }
        if (disposed) return;
        setModelProgress({ phase: 'loading', percent: null });
      }
      // Load config
      if (simulationMode) {
        configRef.current = SIMULATION_CONFIG;
        rebuildEntityIndexes(SIMULATION_CONFIG);
      } else {
        try {
          const config = await getConfig();
          if (disposed) return;
          configRef.current = config;
          rebuildEntityIndexes(config);
          if (config.location.northOffset !== undefined) setNorthOffset(config.location.northOffset);
        } catch (e) {
          console.warn('[Config] Failed to load:', e);
          configRef.current = { location: systemLocationWithNorthOffset(), lights: [] };
          rebuildEntityIndexes(configRef.current);
        }
      }
      // HA settings now live exclusively in the settings store
      if (disposed) return;
      const modelScale = getModelScale(configRef.current?.model);
      entityScaleRootRef.current = createSceneScaleRoot(ctx.scene, modelScale);

      // Load 3D model
      let modelBlob: Blob | null;
      if (simulationMode) {
        try {
          const resp = await fetch(SIMULATION_MODEL_URL);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          modelBlob = await resp.blob();
        } catch (e) {
          console.error('[Simulation] Failed to load model:', e);
          setModelStatus('failed');
          setModelStatusColor('var(--red)');
          return;
        }
      } else {
        modelBlob = await getModelBlob();
      }
      if (!modelBlob) {
        navigate('/onboarding');
        return;
      }
      try {
        const renderAtLoad = getSetting('render');
        const showTexturesAtLoad = renderAtLoad.showTextures;
        // The app's own overlay (ModelLoadOverlay) replaces Babylon's branded loading screen.
        SceneLoaderFlags.ShowLoadingScreen = false;
        const result = await loadModel(ctx.scene, modelBlob, percent => {
          if (!disposed) setModelProgress({ phase: 'loading', percent });
        }, {
          showTextures: showTexturesAtLoad,
          sketchColor: renderAtLoad.sketchColor,
          sketchSpecular: renderAtLoad.sketchSpecular,
          edgeRendering: renderAtLoad.edgeMode === 'classic',
          modelScale,
          objectOverrides: configRef.current?.model?.objectOverrides ?? [],
        });
        markStartup('model');
        if (disposed) return;
        // The remaining scene setup has no measurable progress.
        setModelProgress({ phase: 'loading', percent: null });

        ctx.camera.lowerRadiusLimit = result.diagonal * 0.27;
        ctx.camera.upperRadiusLimit = result.diagonal * 5;

        modelSizeRef.current = { x: result.size.x, z: result.size.z };
        walkthroughBoundsRef.current = { center: result.center.clone(), size: result.size.clone(), scale: modelScale };
        modelDiagonalRef.current = result.diagonal;

        const savedPose = getSetting('controls').homeView ?? configRef.current?.homeView ?? null;
        if (savedPose) {
          ctx.camera.target = new Vector3(savedPose.target.x, savedPose.target.y, savedPose.target.z);
          ctx.camera.alpha = savedPose.alpha;
          ctx.camera.beta = savedPose.beta;
          ctx.camera.radius = savedPose.radius;
        } else {
          // Default: center at floor level, top-down view
          const target = result.center.clone();
          target.y = 0;
          ctx.camera.target = target;
          ctx.camera.alpha = Tools.ToRadians(270);
          ctx.camera.beta = Tools.ToRadians(0.5);
          ctx.camera.radius = computeIdealRadius();
        }

        createModelShadow(ctx.scene, result.center, result.size);

        setDefaultTarget({ x: result.center.x, y: 0, z: result.center.z });

        modelMeshesRef.current = result.meshes.filter(
          (m) => m.getTotalVertices?.() > 0,
        );

        // Apply persisted edge width to model meshes (ModelLoader defaults to 3)
        {
          const w = getSetting('render').edgeWidth;
          for (const mesh of modelMeshesRef.current) mesh.edgesWidth = w;
        }

        // Screen-space edge detection for inner corners (only on model meshes, not lights)
        edgeOutlineRef.current = createEdgeOutline(ctx.scene, ctx.camera, {
          meshes: modelMeshesRef.current,
          enabled: getSetting('render').edgeMode !== 'classic' && !showTexturesAtLoad,
        });

        setModelStatus('ready');
        setModelStatusColor('var(--green)');

        // Load user-added model objects into the same scaled scene space.
        const importedShadowCasters: AbstractMesh[] = [];
        for (const object of configRef.current?.model?.importedObjects ?? []) {
          const blob = await getModelObjectBlob(object.id);
          if (!blob) continue;
          try {
            const loaded = await loadImportedObject(ctx.scene, blob, object, {
              parent: entityScaleRootRef.current ?? undefined,
              editor: false,
            });
            if (disposed) {
              disposeImportedObject(loaded);
              return;
            }
            importedObjectResultsRef.current[object.id] = loaded;
            importedShadowCasters.push(...loaded.shadowCasters);
          } catch (error) {
            console.warn('[Dashboard] Failed to load imported object:', object.fileName, error);
          }
        }

        // Create invisible shadow wall meshes from config
        const wallMeshes = createShadowWalls(ctx.scene, configRef.current?.shadowWalls || [], entityScaleRootRef.current ?? undefined);
        const facadeCovers=configRef.current?.model?.floorplan?.objects.filter(o=>o.domain==='cover')??[];
        ctx.scene.metadata = { ...ctx.scene.metadata, parkMinBrightness: (getSetting('environment').parkMinBrightness ?? 0) / 100 };
        if (!isDisabledForDebug('exterior')) createParkEnvironment(ctx.scene,result.center,result.size,facadeCovers.length?Math.min(...facadeCovers.map(o=>o.position.x))*modelScale-.12*modelScale:undefined,findFrontFacade(facadeCovers,modelScale));
        const modelCasters = [...result.shadowCasters, ...importedShadowCasters];
        const allCasters = [...modelCasters, ...wallMeshes];

        shadowCastersRef.current = allCasters;

        // Setup sun shadows with model geometry + shadow walls
        const sunShadowGen = setupSunShadows(ctx, allCasters, result.diagonal, getSetting('render').sunShadowRes);

        // Create light meshes with shadow-casting PointLights
        // Cap point-light shadow generators to avoid VRAM exhaustion
        // (each cube shadow map = 6 × 2048² ≈ 100 MB)
        const MAX_POINT_SHADOWS = 4;
        let shadowCount = 0;
        const config = configRef.current!;
        const coverCasters = (config.blinds ?? []).flatMap(cfg => {
          const entry = createBlindMesh(ctx.scene, cfg, 0, entityScaleRootRef.current ?? undefined);
          blindMeshMapRef.current[cfg.entityId] = entry;
          sunShadowGen?.addShadowCaster(entry.panel, false);
          return [entry.panel];
        });
        shadowCastersRef.current = [...allCasters, ...coverCasters];
        config.lights.forEach((cfg) => {
          const canShadow = shadowCount < MAX_POINT_SHADOWS;
          const entry = createLightMesh(ctx.scene, cfg, cfg.entityId, {
            withPointLight: true,
            shadowCasters: cfg.emitters?.length ? [...allCasters, ...coverCasters] : canShadow ? [...modelCasters, ...coverCasters] : undefined,
            shadowResolution: getSetting('render').pointShadowRes,
            parent: entityScaleRootRef.current ?? undefined,
            sceneScale: modelScale,
          });
          if (entry.shadowGen) shadowCount++;
          meshMapRef.current[cfg.entityId] = entry;
        });

        for (const configDevice of config.smartDevices || []) {
          smartDeviceMeshMapRef.current[configDevice.id] = createSmartDeviceMesh(ctx.scene, configDevice, entityScaleRootRef.current ?? undefined);
        }
        bindFloorplanMeshes(ctx.scene, result.meshes, config, meshMapRef.current);
        // Multi-emitter fixtures share one clustered light (GPU-binned); single lamps keep shadows.
        enableClusteredFloorplanLights(ctx.scene, Object.values(meshMapRef.current).flatMap(e => e.floorplanRig ? [e.floorplanRig] : []));
        configureFloorplanLightInfluence(ctx.scene, Object.values(meshMapRef.current).flatMap(e => e.floorplanRig ? [e.floorplanRig] : []), [...allCasters, ...coverCasters]);

        // Freeze PointLight shadow maps after first render (static geometry)
        ctx.scene.onAfterRenderObservable.addOnce(() => {
          freezePointLightShadows(meshMapRef.current);
        });

        // Create wall display meshes
        const displayConfigs = config.displays || [];
        for (const dc of displayConfigs) {
          const entry = createDisplayMesh(ctx.scene, dc, entityScaleRootRef.current ?? undefined);
          if (dc.clickable) {
            entry.plane.isPickable = true;
            entry.plane.metadata = { displayId: dc.id };
          } else {
            entry.plane.isPickable = false;
          }
          displayMeshMapRef.current[dc.id] = entry;
        }

        // Bind the imported living-room screen even when no manually placed TV display exists.
        if (!displayConfigs.some(dc => dc.kind === 'tv' && displayStateDependencies(dc).includes('media_player.living_room_receiver'))) {
          const tv = createLivingRoomTVDisplay(ctx.scene, result.meshes);
          if (tv) displayMeshMapRef.current[tv.config.id] = tv;
        }
        rebuildEntityIndexes(config);

        // Create tube meshes
        const tubeConfigs = config.tubes || [];
        for (const tc of tubeConfigs) {
          tubeMapRef.current[tc.id] = createTubeMeshes(ctx.scene, tc, ctx.glowLayer, entityScaleRootRef.current ?? undefined);
        }

        // Compile lamp shadow shaders in the background so switching a lamp on does not stall.
        const floorplanRigs = Object.values(meshMapRef.current).flatMap(e => e.floorplanRig ? [e.floorplanRig] : []);
        void prewarmFloorplanShadowShaders(floorplanRigs, () => disposed);
        // Prepare lighting shader variants one circuit at a time while nobody interacts.
        // A step may hold one frame briefly; that is better than a stall while a
        // user switches the lamp. Running animations (RGB) do not block it.
        const prewarmNextCircuit = createLightVariantPrewarmer(ctx.scene, floorplanRigs);
        const prewarmNextShadowMap = createShadowMapPrewarmer(ctx.scene, floorplanRigs);
        const prewarmTimer = window.setInterval(() => {
          if (disposed || !ctx.isStatic(10_000, true)) return;
          // Shader variants first, then the shadow maps of switched-off lamps.
          if (!prewarmNextCircuit() && !prewarmNextShadowMap()) window.clearInterval(prewarmTimer);
        }, 3000);
        prewarmTimerRef = prewarmTimer;

        // Merge static model meshes into render-only batches (fewer draw calls).
        // Runs last so display/TV material swaps above are already in place.
        if (!isDisabledForDebug('batches')) batchStaticRendering(ctx.scene, result.meshes,
          individualFloorplanLights(Object.values(meshMapRef.current)));
        // Glow pass: emissive meshes plus merged static occluders instead of the whole scene.
        if (ctx.glowLayer) setupGlowOccluders(ctx.scene, ctx.glowLayer, result.meshes, modelScale);
        markStartup('ready');

        // Weather effects (rain/snow particles + cloud cover)
        weatherRef.current = createWeatherEffects(ctx.scene, sunShadowGen ?? undefined);
        if (wildlifeEnabledRef.current) wildlifeRef.current = createWildlife(ctx.scene, { reduced: reducedEffects() });
        const pollWeather = async () => {
          if (!weatherEnabledRef.current || dayDemoRef.current) return;
          try {
            const data = await fetchWeather((configRef.current?.location.latitude ?? SYSTEM_LOCATION.latitude), (configRef.current?.location.longitude ?? SYSTEM_LOCATION.longitude));
            if (disposed || !weatherRef.current) return;
            setCurrentWeather(data);
            const ccf = weatherRef.current.updateWeather(data);
            cloudCoverFactorRef.current = ccf;
            setCloudCoverFactor(ccf);
          } catch (err) {
            console.warn('[Weather] Poll failed:', err);
          }
        };
        pollWeatherRef.current = pollWeather;
        pollWeather();
        const weatherInterval = setInterval(pollWeather, 600_000);
        weatherIntervalRef = weatherInterval;
      } catch (e) {
        console.error('[Model] Load error:', e);
        setModelStatus('failed');
        setModelStatusColor('var(--red)');
        return;
      }

      // Pointer handlers: short click = toggle, long press = modal
      // Also handles clickable display, blind, and tube meshes.
      let pressedFloorplanId: string | null = null;
      let pressedITId: string | null = null;
      let pressedDisplayId: string | null = null;
      let pressedBlindId: string | null = null;
      let pressedTubeId: string | null = null;
      let pressedSmartDeviceId: string | null = null;
      let pressedDoorMesh: AbstractMesh | null = null;
      let hoveredLightEntityId: string | null = null;

      ctx.scene.onPointerDown = (evt, pickResult) => {
        if (walkthroughRef.current?.mode !== 'normal' && walkthroughRef.current) return;
        if (matchingRef.current) return;
        if (evt.button > 0) return;
        if (!pickResult.hit || !pickResult.pickedMesh) return;
        if ((ctx.scene.metadata?.haDoorClicks as HaDoorClicks | undefined)?.has(pickResult.pickedMesh)) {
          pressedDoorMesh = pickResult.pickedMesh; pressStartX = evt.clientX; pressStartY = evt.clientY; return;
        }
        const meta = pickResult.pickedMesh.metadata as { itFloorplanId?: string; entityId?: string; unassignedFloorplanId?: string; displayId?: string; blindId?: string; tubeId?: string; smartDeviceId?: string } | null;
        if(meta?.itFloorplanId){pressedITId=meta.itFloorplanId;pressStartX=evt.clientX;pressStartY=evt.clientY;return;}

        if(meta?.unassignedFloorplanId){pressedFloorplanId=meta.unassignedFloorplanId;pressStartX=evt.clientX;pressStartY=evt.clientY;return;}
        if (meta?.smartDeviceId) {
          pressedSmartDeviceId = meta.smartDeviceId;
          pressStartX = evt.clientX;
          pressStartY = evt.clientY;
          return;
        }

        // Display click — immediate open, no long-press
        if (meta?.displayId) {
          pressedDisplayId = meta.displayId;
          pressStartX = evt.clientX;
          pressStartY = evt.clientY;
          return;
        }

        // Blind: a tap opens its popup, a long press drives it (open when closed, else close).
        if (meta?.blindId) {
          pressedBlindId = meta.blindId;
          pressStartX = evt.clientX;
          pressStartY = evt.clientY;
          const blindEntityId = meta.entityId;
          if (blindPressTimer !== null) clearTimeout(blindPressTimer);
          blindPressTimer = blindEntityId ? setTimeout(() => {
            blindPressTimer = null;
            const ha = haRef.current, service = coverLongPressService(lastStatesRef.current[blindEntityId]);
            if (!pressedBlindId || !ha?.isConnected || !service) return;
            // The press is used up: releasing it opens no popup.
            pressedBlindId = null;
            closeQuick();
            (navigator as Navigator & { vibrate?: (ms: number) => boolean }).vibrate?.(15);
            ha.callService('cover', service, blindEntityId).catch((error) => console.warn('[Blind] Long press failed:', error));
          }, LONG_PRESS_MS) : null;
          return;
        }

        // Tube click — immediate open, no long-press
        if (meta?.tubeId) {
          pressedTubeId = meta.tubeId;
          pressStartX = evt.clientX;
          pressStartY = evt.clientY;
          return;
        }

        if (!meta?.entityId) return;

        pressedEntity = meta.entityId;
        pressStartX = evt.clientX;
        pressStartY = evt.clientY;
        pressTimer = setTimeout(() => {
          pressTimer = null;
          if (pressedEntity) showQuick(pressedEntity, pressStartX, pressStartY, true);
        }, LONG_PRESS_MS);
      };

      ctx.scene.onPointerUp = (_evt) => {
        if(pressedITId){const id=pressedITId;pressedITId=null;if(Math.hypot(_evt.clientX-pressStartX,_evt.clientY-pressStartY)<=MOVE_THRESHOLD){closeQuick();setITOpen(id);}return;}
        if (walkthroughRef.current?.mode !== 'normal' && walkthroughRef.current) return;
        if (matchingRef.current) return;
        if (pressedDoorMesh) {
          const mesh = pressedDoorMesh; pressedDoorMesh = null;
          if (Math.hypot(_evt.clientX - pressStartX, _evt.clientY - pressStartY) <= MOVE_THRESHOLD) (ctx.scene.metadata?.haDoorClicks as HaDoorClicks | undefined)?.toggle(mesh);
          return;
        }
        if(pressedFloorplanId){const id=pressedFloorplanId;pressedFloorplanId=null;if(Math.hypot(_evt.clientX-pressStartX,_evt.clientY-pressStartY)<=MOVE_THRESHOLD){closeQuick();setMatchingCategory(configRef.current?.model?.floorplan?.objects.find(o=>o.id===id)?.domain==='light'?'light':'other');setMatchingObjectId(id);setMatchingOpen(true);}return;}
        if (pressedSmartDeviceId) {
          const dx = _evt.clientX - pressStartX;
          const dy = _evt.clientY - pressStartY;
          if (dx * dx + dy * dy <= MOVE_THRESHOLD * MOVE_THRESHOLD) {
            const device = configRef.current?.smartDevices?.find((candidate) => candidate.id === pressedSmartDeviceId);
            const coffeeObject = device && configRef.current?.model?.floorplan?.objects.find(o => o.coffee && o.entityId === device.entityId);
            if (coffeeObject) { closeQuick(); setCoffeeOpen(coffeeObject.id); pressedSmartDeviceId = null; return; }
            const echoObject = device && configRef.current?.model?.floorplan?.objects.find(o => o.echo && o.entityId === device.entityId);
            if (echoObject) { closeQuick(); setEchoOpen(echoObject.id); pressedSmartDeviceId = null; return; }
            const fanObject = device && configRef.current?.model?.floorplan?.objects.find(o => o.domain === 'fan' && o.entityId === device.entityId);
            if (fanObject) {
              closeQuick(); setFanOpen(fanObject.id); pressedSmartDeviceId = null; return;
            }
            // A robot opens its controls (rooms, pause, return) instead of starting right away.
            const vacuumObject = device && configRef.current?.model?.floorplan?.objects.find(o => o.domain === 'vacuum' && o.entityId === device.entityId);
            if (vacuumObject) { closeQuick(); setVacuumOpen(vacuumObject.id); pressedSmartDeviceId = null; return; }
            if (device && haRef.current && device.action !== 'none') {
              const domain = device.entityId.split('.')[0];
              const service = device.action === 'start' ? (domain === 'vacuum' ? 'start' : 'turn_on')
                : device.action === 'returnHome' ? 'return_to_base'
                : device.action === 'press' ? (domain === 'button' ? 'press' : 'turn_on')
                : 'toggle';
              haRef.current.callService(domain, service, device.entityId).catch((error) => {
                console.warn('[SmartDevice] Action failed:', error);
              });
            }
          }
          pressedSmartDeviceId = null;
          return;
        }

        // Handle display tap
        if (pressedDisplayId) {
          const dx = _evt.clientX - pressStartX;
          const dy = _evt.clientY - pressStartY;
          if (dx * dx + dy * dy <= MOVE_THRESHOLD * MOVE_THRESHOLD) {
            openDisplayModal(pressedDisplayId);
          }
          pressedDisplayId = null;
          return;
        }

        if (blindPressTimer !== null) { clearTimeout(blindPressTimer); blindPressTimer = null; }
        // Handle blind tap
        if (pressedBlindId) {
          const dx = _evt.clientX - pressStartX;
          const dy = _evt.clientY - pressStartY;
          if (dx * dx + dy * dy <= MOVE_THRESHOLD * MOVE_THRESHOLD) {
            openBlindModal(pressedBlindId, _evt.clientX, _evt.clientY);
          }
          pressedBlindId = null;
          return;
        }

        // Handle tube tap
        if (pressedTubeId) {
          const dx = _evt.clientX - pressStartX;
          const dy = _evt.clientY - pressStartY;
          if (dx * dx + dy * dy <= MOVE_THRESHOLD * MOVE_THRESHOLD) {
            openTubeModal(pressedTubeId);
          }
          pressedTubeId = null;
          return;
        }

        if (pressTimer !== null) {
          clearTimeout(pressTimer);
          pressTimer = null;
          if (pressedEntity) showQuick(pressedEntity, _evt.clientX, _evt.clientY, true);
        }
        pressedEntity = null;
      };

      // Babylon would ray-pick the whole model on every pointermove event (~1.7 ms
      // each, often several per frame). Hover only needs the latest position, so
      // it is picked at most once per rendered frame with Babylon's own predicate.
      ctx.scene.skipPointerMovePicking = true;
      let pendingHover: IPointerEvent | null = null;
      const hoverPredicate = (mesh: AbstractMesh) => mesh.isPickable && mesh.isVisible && mesh.isReady() && mesh.isEnabled();
      const updateHover = (evt: IPointerEvent, pickResult: PickingInfo) => {
        const meshMeta = pickResult.pickedMesh?.metadata as { entityId?: string; unassignedFloorplanId?: string; displayId?: string; blindId?: string; tubeId?: string; smartDeviceId?: string } | null;
        const nextHoveredLight = (!evt.buttons || evt.pointerType === 'touch') && pickResult.hit && meshMeta?.entityId && meshMapRef.current[meshMeta.entityId] && !meshMeta.blindId && !meshMeta.smartDeviceId ? meshMeta.entityId : null;
        if (nextHoveredLight !== hoveredLightEntityId) {
          if (hoveredLightEntityId) {
            const previous = meshMapRef.current[hoveredLightEntityId];
            if (previous) setLightTouchZoneHovered(previous, false);
          }
          hoveredLightEntityId = nextHoveredLight;
          if (nextHoveredLight && evt.pointerType !== 'touch') showQuick(nextHoveredLight, evt.clientX, evt.clientY, false);
          else leaveQuick();
        }
        if (nextHoveredLight) setLightTouchZoneHovered(meshMapRef.current[nextHoveredLight], true);
        const door = pickResult.hit && pickResult.pickedMesh && (ctx.scene.metadata?.haDoorClicks as HaDoorClicks | undefined)?.has(pickResult.pickedMesh);
        if (door || pickResult.hit && (meshMeta?.unassignedFloorplanId || meshMeta?.entityId || meshMeta?.displayId || meshMeta?.blindId || meshMeta?.tubeId || meshMeta?.smartDeviceId)) {
          canvas!.style.cursor = 'pointer';
        } else {
          canvas!.style.cursor = 'default';
        }
      };
      // Same result as updateHover() for a pick that hits nothing hoverable.
      const clearHover = () => {
        if (hoveredLightEntityId) {
          const previous = meshMapRef.current[hoveredLightEntityId];
          if (previous) setLightTouchZoneHovered(previous, false);
          hoveredLightEntityId = null;
          leaveQuick();
        }
        if (canvas!.style.cursor !== 'default') canvas!.style.cursor = 'default';
      };
      ctx.scene.onBeforeRenderObservable.add(() => {
        if (!pendingHover) return;
        const evt = pendingHover;
        pendingHover = null;
        if (walkthroughRef.current?.mode !== 'normal' && walkthroughRef.current) return;
        if (matchingRef.current) return;
        const pick = ctx.scene.pick(ctx.scene.pointerX, ctx.scene.pointerY, hoverPredicate, false);
        if (pick) updateHover(evt, pick);
      });

      // Active touch points, so a pinch never picks.
      const touchPointers = new Set<number>();
      const touchTracking = new AbortController();
      canvas!.addEventListener('pointerdown', (event) => {
        if (event.pointerType !== 'touch') return;
        if (event.isPrimary) touchPointers.clear(); // a new gesture; drops missed releases
        touchPointers.add(event.pointerId);
      }, { capture: true, passive: true, signal: touchTracking.signal });
      const releaseTouch = (event: PointerEvent) => { touchPointers.delete(event.pointerId); };
      window.addEventListener('pointerup', releaseTouch, { capture: true, passive: true, signal: touchTracking.signal });
      window.addEventListener('pointercancel', releaseTouch, { capture: true, passive: true, signal: touchTracking.signal });
      ctx.scene.onDisposeObservable.addOnce(() => touchTracking.abort());

      ctx.scene.onPointerMove = (_evt, _pickResult) => {
        if (walkthroughRef.current?.mode !== 'normal' && walkthroughRef.current) return;
        if (matchingRef.current) return;
        if (pressedSmartDeviceId) {
          const dx = _evt.clientX - pressStartX;
          const dy = _evt.clientY - pressStartY;
          if (dx * dx + dy * dy > MOVE_THRESHOLD * MOVE_THRESHOLD) pressedSmartDeviceId = null;
        }
        if (pressedDisplayId) {
          const dx = _evt.clientX - pressStartX;
          const dy = _evt.clientY - pressStartY;
          if (dx * dx + dy * dy > MOVE_THRESHOLD * MOVE_THRESHOLD) {
            pressedDisplayId = null;
          }
        }
        if (pressedBlindId) {
          const dx = _evt.clientX - pressStartX;
          const dy = _evt.clientY - pressStartY;
          if (dx * dx + dy * dy > MOVE_THRESHOLD * MOVE_THRESHOLD) {
            pressedBlindId = null;
            if (blindPressTimer !== null) { clearTimeout(blindPressTimer); blindPressTimer = null; }
          }
        }
        if (pressedTubeId) {
          const dx = _evt.clientX - pressStartX;
          const dy = _evt.clientY - pressStartY;
          if (dx * dx + dy * dy > MOVE_THRESHOLD * MOVE_THRESHOLD) {
            pressedTubeId = null;
          }
        }
        if (pressTimer !== null) {
          const dx = _evt.clientX - pressStartX;
          const dy = _evt.clientY - pressStartY;
          if (dx * dx + dy * dy > MOVE_THRESHOLD * MOVE_THRESHOLD) {
            clearTimeout(pressTimer);
            pressTimer = null;
            pressedEntity = null;
          }
        }
        // Mouse drags (orbit, pan) and touch gestures that did not start on a
        // pressable object cannot hover anything: skip the whole model pick.
        const isTouch = _evt.pointerType === 'touch';
        // A completed long press keeps its entity until the finger lifts; small
        // jitter while holding must keep the touch zone lit.
        const heldAfterLongPress = pressedEntity !== null && Math.hypot(_evt.clientX - pressStartX, _evt.clientY - pressStartY) <= MOVE_THRESHOLD;
        const pressCandidate = pressTimer !== null || heldAfterLongPress || !!pressedSmartDeviceId || !!pressedDisplayId || !!pressedBlindId || !!pressedTubeId;
        if ((!isTouch && _evt.buttons) || (isTouch && (!pressCandidate || touchPointers.size > 1))) {
          clearHover();
          pendingHover = null;
          return;
        }
        // Hover picking is deferred to the next frame (see below).
        pendingHover = _evt;
      };

      if (disposed) return;
      const bounds = walkthroughBoundsRef.current;
      if (bounds && canvas) {
        walkthroughRef.current?.dispose();
        walkthroughRef.current = new WalkthroughCamera(ctx.scene, ctx.camera, canvas, bounds.center, bounds.size,
          modelMeshesRef.current, () => changeNavigationMode('normal'), bounds.scale);
        setNavigationMode('normal');
      }
      configureMarkerOcclusion(ctx.scene, [...new Set([...modelMeshesRef.current, ...shadowCastersRef.current])], bounds?.scale ?? 1);
      setSceneReady(true);
    }

    // An unexpected error (e.g. IndexedDB unavailable) must not leave the load
    // overlay spinning: show the error card with retry instead.
    init().catch((e) => {
      if (disposed) return;
      console.error('[Model] Start error:', e);
      setModelStatus('failed');
      setModelStatusColor('var(--red)');
    });

    return () => {
      disposed = true;
      walkthroughRef.current?.dispose();
      walkthroughRef.current = null;
      cancelQuickTimer();
      // Clear all pending highlights
      for (const entityId of pendingRef.current.keys()) stopPendingFeedback(entityId);
      Object.keys(meshMapRef.current).forEach((id) =>
        removeLightMesh(meshMapRef.current, id),
      );
      Object.keys(blindMeshMapRef.current).forEach((id) =>
        removeBlindMesh(blindMeshMapRef.current, id),
      );
      Object.keys(displayMeshMapRef.current).forEach((id) =>
        removeDisplayMesh(displayMeshMapRef.current, id),
      );
      Object.keys(smartDeviceMeshMapRef.current).forEach((id) =>
        removeSmartDeviceMesh(smartDeviceMeshMapRef.current, id),
      );
      disposeAllTubes(tubeMapRef.current);
      for (const result of Object.values(importedObjectResultsRef.current)) {
        disposeImportedObject(result);
      }
      importedObjectResultsRef.current = {};
      if (weatherIntervalRef) clearInterval(weatherIntervalRef);
      if (prewarmTimerRef) clearInterval(prewarmTimerRef);
      weatherRef.current?.dispose();
      weatherRef.current = null;
      wildlifeRef.current?.dispose();
      wildlifeRef.current = null;
      disposeGroundGrid();
      // A re-run of this effect (model reload, StrictMode) creates the next engine
      // on the same canvas, i.e. the same WebGL context, right after this cleanup.
      // Disposing later would unbind that shared context's textures behind the new
      // engine's texture cache; its BRDF lookup texture then decodes from an empty
      // unit and every PBR surface turns black/white. Dispose now when possible.
      if (ctx) ctx.dispose();
      else void ctxPromise.then(scene => scene.dispose());
    };
  }, [modelReloadVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  // Restore ground grid from localStorage once scene is ready
  useEffect(() => {
    if (!sceneReady || !groundGrid) return;
    const scene = sceneCtxRef.current?.scene;
    if (scene) showGroundGrid(scene);
  }, [sceneReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // A state snapshot replaces lastStatesRef.current. Signal consumers (doors, vacuum)
  // re-render from a broadcast with the props of the last commit, so the broadcast
  // waits until the render that passes them the new object has committed.
  const snapshotSignalRef = useRef(false);
  useEffect(() => {
    if (!snapshotSignalRef.current) return;
    snapshotSignalRef.current = false;
    notifyEntityStates();
  });

  // Connect to Home Assistant (or demo adapter) — re-runs when demoMode changes
  useEffect(() => {
    if (!sceneReady) return;

    const config = configRef.current;
    if (!config) return;

    // Build lookup: modeEntityId → light entityId (for remote lights)
    const modeSensorToLight: Record<string, string> = {};
    for (const l of config.lights) {
      if (l.type === 'remote' && l.modeEntityId) {
        modeSensorToLight[l.modeEntityId] = l.entityId;
      }
    }

    // A short drop (e.g. a stale socket replaced after the tablet wakes) must not
    // flash every lamp and blind to unavailable; blank the scene only after a grace period.
    let offlineTimer: ReturnType<typeof setTimeout> | null = null;
    const showOffline = () => {
      delete lastStatesRef.current[HUE_SYNC_SWITCH];
      for (const entry of Object.values(displayMeshMapRef.current)) updateDisplayTexture(entry, {});
      refreshQuickStates(n=>n+1);
      Object.values(smartDeviceMeshMapRef.current).filter(e=>e.config.appliance).forEach(e=>updateSmartDeviceState(e,null));
      for (const [entityId, entry] of Object.entries(meshMapRef.current)) {
        if (entry.floorplanRig) applyLightState(entityId, { entity_id: entityId, state: 'unavailable', attributes: {} });
      }
      for (const entry of Object.values(blindMeshMapRef.current)) {
        updateBlindState(entry, { entity_id: entry.config.entityId, state: 'unavailable', attributes: {} });
      }
    };
    const callbacks = {
      onStatusChanged: (status: HAConnectionStatus) => {
        setHaStatus(status);
        // Registry changes during the interruption went unnoticed. The markers below read the
        // lists again as soon as they see the new status, so this comes first.
        if(status==='connected' && haRef.current) invalidateRegistries(haRef.current);
        if(status==='connected' && !demoMode && !simulationMode && !dayDemo) {
          setLiveSeen(true);
          const connection=haRef.current;
          void connection?.request({type:'get_config'}).then(raw=>{
            if(haRef.current!==connection)return;
            const data=raw as {latitude?:number;longitude?:number};
            if(typeof data.latitude!=='number'||typeof data.longitude!=='number'||!Number.isFinite(data.latitude)||!Number.isFinite(data.longitude)||Math.abs(data.latitude)>90||Math.abs(data.longitude)>180)return;
            const current=configRef.current;if(!current)return;
            if(current.location.latitude===data.latitude&&current.location.longitude===data.longitude)return;
            // In place like the north offset: the stored config drops HA coordinates anyway,
            // and a new config object would re-run every [config] effect and publish a shared revision.
            current.location={...current.location,latitude:data.latitude,longitude:data.longitude};
            refreshQuickStates(n=>n+1);
          }).catch(()=>{/* Keep the last configured location when HA config is unavailable. */});
        }
        if (status === 'connected') {
          if (offlineTimer) { clearTimeout(offlineTimer); offlineTimer = null; }
          return;
        }
        if (status !== 'auth_error') {
          if (!offlineTimer) offlineTimer = setTimeout(() => { offlineTimer = null; showOffline(); }, 3000);
          return;
        }
        if (offlineTimer) { clearTimeout(offlineTimer); offlineTimer = null; }
        showOffline();
      },
      onStateChanged: (entityId: string, state: HAState) => {
        // Scene-bound entities render promptly instead of at the static floor rate;
        // other sensors only affect DOM overlays.
        if (sceneEntityIdsRef.current.has(entityId) || displayIdsByEntityRef.current.has(entityId) || isHueSyncControl(entityId)) {
          // Sensors arrive all the time (power, temperature) and change a number at most;
          // lamps, covers and fans keep the longer hold for what follows the change.
          if (entityId.startsWith('sensor.')) sceneCtxRef.current?.requestFrame();
          else sceneCtxRef.current?.requestRender();
        }
        stopPendingFeedback(entityId);
        const wasBattery = lastStatesRef.current[entityId] && isBatteryState(lastStatesRef.current[entityId]);
        const homeStatusChanged = affectsHomeStatus(state) || (lastStatesRef.current[entityId] && affectsHomeStatus(lastStatesRef.current[entityId]));
        lastStatesRef.current[entityId] = state;
        if (isEntityStateWatched(entityId)) notifyEntityStates(entityId);
        if (homeStatusChanged) setHomeStatus(summarizeHomeStatus(lastStatesRef.current));
        if (homeStatusChanged && homeWarningsOpenRef.current) refreshQuickStates(n => n + 1);
        // Plan overlays (markers, door status, IT) re-render themselves; the
        // Dashboard only re-renders where its own JSX shows the state: the
        // Hue Sync lock and an open light popup (below).
        if (isWaterLeakEntity(entityId) || wasBattery || isBatteryState(state) || /battery|batterie/.test(entityId)) notifyEntityStates(entityId);
        if (isHueSyncControl(entityId)) {
          for (const id of Object.keys(meshMapRef.current)) {
            const cached = lastStatesRef.current[id];
            if (cached) applyLightState(id, cached);
          }
        }
        if (entityId.startsWith('fan.') || floorplanMarkerEntityIds().has(entityId)) notifyEntityStates(entityId);
        if (entityId.startsWith('light.') || ['automation.tv_dial_hdmi1','media_player.living_room_receiver','media_player.living_room_tv'].includes(entityId)) notifyEntityStates(entityId);
        if (isHueSyncControl(entityId) || (HUE_SYNC_MEMBERS as readonly string[]).includes(entityId)) refreshQuickStates(n=>n+1);
        if (entityId.startsWith('scene.')) {
          setLightSceneOptions(buildSceneOptions(Object.values(lastStatesRef.current)));
        }
        if (meshMapRef.current[entityId]) applyLightState(entityId, state);
        if (blindMeshMapRef.current[entityId]) {
          const blind = blindMeshMapRef.current[entityId];
          // The frame spans every position the panel can take, old and new. While the
          // cover is still moving, lamp shadow maps wait for the final position
          // (each refresh re-renders several lamp maps).
          // The day demo moves many blinds in a row and refreshes all lamp maps once when it ends.
          const moving = state.state === 'opening' || state.state === 'closing';
          const scene = sceneCtxRef.current?.scene;
          if (updateBlindState(blind, state, sceneCtxRef.current?.requestRender) && !moving && scene && !scene.metadata?.steadyLamps) invalidateShadowsNear(scene, [blind.frame, blind.panel]);
        }
        for (const entry of smartDevicesByEntityRef.current.get(entityId) ?? []) updateSmartDeviceState(entry, state);
        if (entityId === modalEntityIdRef.current) setModalState(state);
        if (quickRef.current && quickLightCluster(configRef.current?.lights ?? [], quickRef.current.entityId).some(l => l.entityId === entityId)) refreshQuickStates(n=>n+1);
        if (entityId === modalDoubleTapEntityIdRef.current) setModalDoubleTapState(state);
        if (entityId === remoteModalEntityIdRef.current) setRemoteModalState(state);
        if (entityId.startsWith('cover.')) notifyEntityStates(entityId);
        if (entityId.startsWith('cover.') && blindModalEntityIdRef.current) setBlindModalState(lastStatesRef.current[blindModalEntityIdRef.current] ? { ...lastStatesRef.current[blindModalEntityIdRef.current] } : null);

        // Mode sensor changed → re-apply color to the associated remote light
        if (modeSensorToLight[entityId]) {
          const lightId = modeSensorToLight[entityId];
          applyRemoteMode(lightId, state.state);
        }

        // Update tube labels referencing this sensor.
        for (const tubeId of tubeIdsBySensorRef.current.get(entityId) ?? []) {
          const entry = tubeMapRef.current[tubeId];
          if (entry) updateTubeEntryValue(entry, entityId, state.state);
        }
        // Update wall displays referencing this entity.
        for (const displayId of displayIdsByEntityRef.current.get(entityId) ?? []) {
          const entry = displayMeshMapRef.current[displayId];
          if (entry) {
            updateDisplayTexture(entry, lastStatesRef.current);
            setDisplayAnimation(entry, resolveDisplayAnimation(entry.config, lastStatesRef.current));
          }
        }
        // Only the open popup's dependencies need a React update, including initially missing entities.
        if (displayModalEntityIdsRef.current.has(entityId)) {
          setDisplayModalStates(prev => prev[entityId] === state ? prev : { ...prev, [entityId]: state });
        }
      },
      onInitialStates: (states: HAState[]) => {
        sceneCtxRef.current?.requestRender();
        setEntityCache(
          states
            .map(s => ({ entity_id: s.entity_id, friendly_name: s.attributes.friendly_name as string | undefined }))
            .sort((a, b) => a.entity_id.localeCompare(b.entity_id)),
        );
        setLightSceneOptions(buildSceneOptions(states));
        lastStatesRef.current = Object.fromEntries(states.map(state => [state.entity_id, state]));
        // Consumers keyed on the entity signal (doors, vacuum, markers) must see the new
        // snapshot: broadcast after the render below commits (see snapshotSignalRef).
        snapshotSignalRef.current = true;
        // The previous list stays valid until the new one arrives; without it, phone batteries flash as warnings.
        const statusConnection = haRef.current;
        if (statusConnection) void registryList<Parameters<typeof setHomeStatusRegistry>[0][number]>(statusConnection, 'entity').then(entries => {
          if (haRef.current !== statusConnection) return;
          setHomeStatusRegistry(entries);
          setHomeStatus(summarizeHomeStatus(lastStatesRef.current));
          refreshQuickStates(n => n + 1);
        }).catch(() => { /* Without metadata keep warnings visible. */ });
        setHomeStatus(summarizeHomeStatus(lastStatesRef.current));
        if (displayModalEntityIdsRef.current.size) {
          setDisplayModalStates(selectEntityStates(lastStatesRef.current, displayModalEntityIdsRef.current));
        }
        refreshQuickStates(n=>n+1);
        states.forEach((state) => {
          lastStatesRef.current[state.entity_id] = state;
          if (state.entity_id === modalEntityIdRef.current) setModalState(state);
          if (meshMapRef.current[state.entity_id]) applyLightState(state.entity_id, state);
          if (blindMeshMapRef.current[state.entity_id]) {
            const blind = blindMeshMapRef.current[state.entity_id];
            if (updateBlindState(blind, state, sceneCtxRef.current?.requestRender) && sceneCtxRef.current) invalidateShadowsNear(sceneCtxRef.current.scene, [blind.frame, blind.panel]);
          }
          for (const entry of smartDevicesByEntityRef.current.get(state.entity_id) ?? []) updateSmartDeviceState(entry, state);
        });
        // Apply initial remote mode colors (mode sensor states are now in lastStatesRef)
        for (const [modeEntityId, lightId] of Object.entries(modeSensorToLight)) {
          const modeState = lastStatesRef.current[modeEntityId];
          if (modeState?.state && modeState.state !== 'unknown' && modeState.state !== 'unavailable') {
            applyRemoteMode(lightId, modeState.state);
          }
        }
        // Update all tube labels with initial state
        for (const state of states) {
          for (const tubeId of tubeIdsBySensorRef.current.get(state.entity_id) ?? []) {
            const entry = tubeMapRef.current[tubeId];
            if (entry) updateTubeEntryValue(entry, state.entity_id, state.state);
          }
        }
        // Update all wall display textures with initial state
        for (const entry of Object.values(displayMeshMapRef.current)) {
          updateDisplayTexture(entry, lastStatesRef.current);
          setDisplayAnimation(entry, resolveDisplayAnimation(entry.config, lastStatesRef.current));
        }
      },
    };

    if (demoMode || simulationMode || dayDemo) {
      const demo = new DemoHAConnection(callbacks, { persist: !dayDemo });
      haRef.current = demo;
      setActiveHAConnection(demo);
      const sensorIds: string[] = [];
      // Include display source entity IDs in demo mode
      for (const d of config.displays ?? []) {
        for (const s of d.sources) {
          if (!sensorIds.includes(s.entityId)) sensorIds.push(s.entityId);
        }
      }
      // Include tube sensor entity IDs in demo mode
      for (const t of config.tubes ?? []) {
        for (const line of t.lines) {
          if (!sensorIds.includes(line.sensorId)) sensorIds.push(line.sensorId);
        }
      }
      demo.start(config.lights, sensorIds, config.blinds || []);
    } else {
      const haSettings = getSetting('connection').haSettings;
      const ha = new HAConnection(
        { url: haSettings.url, port: haSettings.port, token: haSettings.token },
        callbacks,
      );
      haRef.current = ha;
      setActiveHAConnection(ha);
      ha.connect();
    }

    // When the app returns to the foreground (e.g. after the WebView was
    // suspended in the background for a long time), the socket may be a dead
    // "zombie" that still reports OPEN. Verify it with a ping and reconnect only
    // when it is dead, so a healthy socket keeps the scene as it is.
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const connection = haRef.current;
      if (connection?.verify) connection.verify(); else connection?.forceReconnect();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    // The network itself changed: start a fresh socket, as the mobile pages do.
    const onOnline = () => haRef.current?.forceReconnect();
    window.addEventListener('online', onOnline);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
      if (offlineTimer) { clearTimeout(offlineTimer); offlineTimer = null; }
      haRef.current?.dispose();
      haRef.current = null;
      setActiveHAConnection(null);
    };
  }, [demoMode, simulationMode, dayDemo, sceneReady, applyLightState, applyRemoteMode, haSettingsVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  // Day demo: runs after the effect above has swapped in the demo adapter.
  useEffect(() => {
    if (!dayDemo || !sceneReady) return;
    const ctx = sceneCtxRef.current, config = configRef.current, ha = haRef.current;
    if (!ctx || !config || !(ha instanceof DemoHAConnection)) return;
    let disposed = false;
    let controller: DayDemoController | null = null;
    setSunLiveMode(false);
    let lastWeatherKey = '';
    let touch: import('../../components/DayDemo/boardTouch').BoardTouch | null = null;
    let powerTimer: ReturnType<typeof setInterval> | null = null;
    let unsubscribeChapters: (() => void) | null = null;
    let demoWildlife = false;
    void Promise.all([import('../../services/dayDemo/controller'), import('../../components/DayDemo/boardTouch')]).then(([{ DayDemoController }, { BoardTouch }]) => {
      if (disposed) return;
      const cast = buildCast(config, Object.values(displayMeshMapRef.current).map(entry => entry.config));
      // A fingertip operates the board's own popups: lamp colour and brightness, all blinds of a room.
      const toScreen = (point: Vector3) => {
        const camera = ctx.scene.activeCamera, canvas = ctx.engine.getRenderingCanvas();
        if (!camera || !canvas) return null;
        const w = ctx.engine.getRenderWidth(), h = ctx.engine.getRenderHeight();
        const p = Vector3.Project(point, Matrix.Identity(), ctx.scene.getTransformMatrix(), camera.viewport.toGlobal(w, h));
        const rect = canvas.getBoundingClientRect();
        const x = rect.left + p.x * rect.width / w, y = rect.top + p.y * rect.height / h;
        // Visible and clear of the demo panel at the bottom.
        return p.z > 0 && p.z < 1 && x > 40 && x < innerWidth - 40 && y > 40 && y < innerHeight - 200 ? { x, y } : null;
      };
      // Where the marker layer drew a marker this frame (screen coordinates), if it is shown.
      // Markers are drawn in WebGL and their buttons are parked off screen, so the finger
      // aims at the drawn symbol rather than at the device it belongs to.
      const markerAt = (ids: Iterable<string>) => {
        const wanted = new Set(ids);
        const marker = getMarkerLayer(ctx.scene).markers().find(m => wanted.has(m.spec.id) && m.placement.visible);
        return marker ? { x: marker.placement.x, y: marker.placement.y } : null;
      };
      touch = new BoardTouch({
        point: control => {
          if (control.kind === 'hold') {
            // (Several PCs: the one whose marker is in view, i.e. the one the camera frames.)
            return markerAt((configRef.current?.model?.floorplan?.objects ?? []).filter(o => o.it?.kind === 'pc').map(o => o.id));
          }
          if (control.kind === 'tv') {
            const marker = markerAt(['tv-dial']);
            if (marker) return marker;
            // Fallback: the TV marker sits just above the screen.
            const plane = Object.values(displayMeshMapRef.current).find(entry => entry.config.kind === 'tv')?.plane;
            if (!plane) return null;
            const box = plane.getBoundingInfo().boundingBox;
            return toScreen(new Vector3(box.centerWorld.x, box.maximumWorld.y + .12, box.centerWorld.z));
          }
          if (control.kind === 'light') {
            // A lamp group's marker is keyed by its first member; lamps without a marker are tapped on the bulb.
            const group = quickLightCluster(configRef.current?.lights ?? [], control.entityId);
            const marker = markerAt([control.entityId, ...group.slice(0, 1).map(l => l.entityId)]);
            if (marker) return marker;
            const bulb = meshMapRef.current[control.entityId]?.bulb;
            return bulb ? toScreen(bulb.getAbsolutePosition()) : null;
          }
          const marker = markerAt([control.entityId]);
          if (marker) return marker;
          const blind = configRef.current?.blinds?.find(b => b.entityId === control.entityId);
          const panel = blind ? ctx.scene.getMeshByName(`blind_panel_${blind.id}`) ?? ctx.scene.getMeshByName(`blind_frame_${blind.id}`) : null;
          return panel ? toScreen(panel.getBoundingInfo().boundingBox.centerWorld) : null;
        },
        open: (control, x, y) => control.kind === 'hold' ? undefined
          : control.kind === 'tv' ? document.querySelector<HTMLButtonElement>('.tv-dial-marker')?.click()
          : control.kind === 'light' ? showQuick(control.entityId, x, y, true) : openBlindModal(control.entityId, x, y),
      });
      controller = new DayDemoController(cast, {
        setState: (entityId, state, attributes) => ha.setState(entityId, state, attributes),
        getState: entityId => ha.getState(entityId),
        // The coffee machine's popup opens while it brews (and closes afterwards).
        popup: (_target, open) => setCoffeeOpen(open ? configRef.current?.model?.floorplan?.objects.find(object => object.coffee)?.id ?? null : null),
        // A beat's board interaction runs after the chapter's filter change (queued a moment later),
        // so the device's marker is already shown when the finger reaches it.
        control: request => setTimeout(() => {
          if (request.kind === 'blinds') { void touch?.run(request); return; }
          if (request.kind === 'pc') { void touch?.run({ kind: 'hold', target: 'pc' }); return; }
          if (request.kind === 'tv') { void touch?.run({ kind: 'tv', source: request.choice === 'shield' ? 'SHIELD' : request.choice }); return; }
          // A single lamp in view (a lamp group opens another popup).
          const lights = configRef.current?.lights ?? [];
          const single = request.candidates.filter(id => quickLightCluster(lights, id).length <= 1);
          const entityId = single.find(id => { const bulb = meshMapRef.current[id]?.bulb; return !!bulb && !!toScreen(bulb.getAbsolutePosition()); }) ?? single[0] ?? request.entityId;
          void touch?.run({ kind: 'light', entityId, swatch: request.swatch, kelvin: request.kelvin, brightness: request.brightness });
        }, 80),
      }, {
        scene: ctx.scene, engine: ctx.engine, sun: ctx.sunLight, hemi: ctx.hemiLight, requestRender: ctx.requestRender,
        location: () => ({
          latitude: configRef.current?.location.latitude ?? SYSTEM_LOCATION.latitude,
          longitude: configRef.current?.location.longitude ?? SYSTEM_LOCATION.longitude,
          northOffset: northOffsetRef.current,
        }),
        applyWeather: weather => {
          const ccf = weatherRef.current?.updateWeather(weather) ?? 1;
          cloudCoverFactorRef.current = ccf;
          return ccf;
        },
        walk: {
          enter: () => { if (walkthroughRef.current) walkthroughRef.current.scriptedEntry = true; changeNavigationMode('walk'); },
          exit: () => changeNavigationMode('normal'),
          active: () => walkthroughRef.current?.mode === 'walk',
          pose: (eye, look) => walkthroughRef.current?.setPose(eye, look),
          floorY: () => walkthroughRef.current?.floorY ?? 0,
          unit: () => walkthroughRef.current?.unit ?? 1,
          groundAt: (x, z) => walkthroughRef.current?.groundAt(x, z),
          lock: on => { if (walkthroughRef.current) walkthroughRef.current.inputLocked = on; },
        },
        tvPlanes: () => Object.values(displayMeshMapRef.current).filter(entry => entry.config.kind === 'tv').map(entry => entry.plane),
        cancelControl: () => touch?.cancel(),
        onClock: (minutes, weather) => {
          // Coarse steps keep the (large) dashboard from re-rendering every frame.
          const step = Math.floor(minutes / 5) * 5;
          setSliderValue(step);
          setScrubberTime(minutesToLabel(step));
          const key = `${weather.weather_code}:${Math.round(weather.cloud_cover / 5)}:${weather.rain.toFixed(1)}:${weather.snowfall.toFixed(1)}:${Math.round(weather.temperature_2m ?? 0)}`;
          if (key !== lastWeatherKey) { lastWeatherKey = key; setCurrentWeather({ ...weather }); }
          updateAutoTheme(minutes);
        },
      }, language);
      // Commands from the popups: blinds move at motor speed, everything counts in the day's statistics.
      const engine = controller.engine;
      ha.serviceHook = (domain, service, entityId, data) => {
        const before = ha.getState(entityId)?.state;
        if (domain === 'cover' && ['open_cover', 'close_cover', 'set_cover_position'].includes(service)) {
          const position = service === 'open_cover' ? 100 : service === 'close_cover' ? 0 : Number(data?.position ?? 0);
          if (engine.moveBlind(entityId, position, 4, false) !== undefined) return true;
        }
        queueMicrotask(() => engine.noteCommand(entityId, before, ha.getState(entityId)?.state));
        return false;
      };
      const params = new URLSearchParams(location.search);
      const from = params.get('from');
      weatherRef.current?.setParticleScale(1.5);
      void controller.start(Number(params.get('speed')) || 1, from && /^\d{2}:\d{2}$/.test(from) ? from : undefined);
      (window as unknown as { __hometwinDayDemo?: DayDemoController }).__hometwinDayDemo = controller;
      // Energy chapters: the demo answers the energy view's requests with typical values of a flat;
      // lamp groups follow the demo's lights.
      // The energy chapter's PC is the one the gaming chapter shows (it has a screen), not any PC-like object.
      const gamingPc = cast.pcs.find(pc => pc.device.screenMaterials?.length) ?? cast.pcs[0];
      const energyDemo = buildDemoEnergy(config, cast.lights, language.startsWith('en') ? 'en' : 'de', kind => controller!.engine.deviceActivity(kind),
        gamingPc ? { pc: gamingPc.objectId } : {});
      ha.requestHandler = message => energyDemo.request(message);
      // The board's TV Dial is usable in the demo (its automation counts as active; requests go nowhere).
      ha.setState(TV_DIAL_AUTOMATION, 'on', { friendly_name: 'TV Dial', current: 0 });
      const updatePower = () => {
        for (const { entityId, watts } of energyDemo.powerStates(id => ha.getState(id))) {
          if (ha.getState(entityId)?.state !== String(watts)) ha.setState(entityId, String(watts), { unit_of_measurement: 'W', device_class: 'power' });
        }
      };
      updatePower();
      powerTimer = setInterval(updatePower, 2000);
      // The courtyard cat and the birds take part even when they are off in the settings.
      if (!wildlifeRef.current) { wildlifeRef.current = createWildlife(ctx.scene, { reduced: reducedEffects() }); demoWildlife = true; }
      let lastChapter = '';
      let energyShown = false;
      let veilSwitch = 0;
      unsubscribeChapters = controller.subscribe(() => {
        const id = controller!.getView().chapter?.id ?? '';
        if (id === lastChapter) return;
        lastChapter = id;
        const mode = id === 'energy' ? 'now' : id === 'energy-week' ? 'week' : null;
        // Only when the view actually changes ('now' → 'week' keeps it): a switch rebuilds the render batches.
        if (!!mode === energyShown) { setDemoEnergyMode(mode); }
        else {
          energyShown = !!mode;
          const switchId = ++veilSwitch;
          setDemoVeil(true);
          // Two frames so the veil is on screen before the main thread is busy.
          requestAnimationFrame(() => requestAnimationFrame(() => {
            if (disposed || switchId !== veilSwitch) return;
            applyTexturesRef.current(mode ? false : getSetting('render').showTextures, false);
            setDemoEnergyMode(mode);
            // Lift the veil once three frames in a row are quick again (at most 3 s).
            let quick = 0, last = performance.now();
            const lift = () => { ctx.scene.onAfterRenderObservable.remove(observer); clearTimeout(timer); if (switchId === veilSwitch) setDemoVeil(false); };
            const observer = ctx.scene.onAfterRenderObservable.add(() => {
              const now = performance.now();
              quick = now - last < 40 ? quick + 1 : 0;
              last = now;
              if (quick >= 3) lift();
            });
            // At the latest after 3 s, also when no frames come (paused demo, resting render loop).
            const timer = setTimeout(lift, 3000);
          }));
        }
        if (id === 'visitor') wildlifeRef.current?.visit();
        // Only the markers the chapter is about (the plan is calmer, e.g. none at all outside).
        // While the day plays, the finger switches them in the filter bar; otherwise they change at once.
        const target = CHAPTER_MARKERS[id] ? [...CHAPTER_MARKERS[id]] : null;
        if (!target) return;
        const current = demoCategoriesRef.current ?? MARKER_CATEGORIES;
        const flip = MARKER_CATEGORIES.filter(c => current.includes(c) !== target.includes(c));
        const view = controller!.getView();
        if (flip.length && touch && view.playing && !view.intro && !view.inShot) void touch.run({ kind: 'filter', categories: flip }).finally(() => { if (!disposed) setDemoCategories(target); });
        else setDemoCategories(target);
      });
      setDayDemoController(controller);
    }).catch(error => {
      console.error('[DayDemo] Failed to start:', error);
      setDayDemo(false);
    });
    return () => {
      disposed = true;
      unsubscribeChapters?.();
      if (powerTimer) clearInterval(powerTimer);
      ha.requestHandler = null;
      setDemoEnergyMode(null);
      setDemoVeil(false);
      setDemoCategories(null);
      applyTexturesRef.current(getSetting('render').showTextures, false);
      if (demoWildlife && !wildlifeEnabledRef.current) { wildlifeRef.current?.dispose(); wildlifeRef.current = null; }
      controller?.dispose();
      touch?.dispose();
      ha.serviceHook = null;
      setDayDemoController(null);
      setCoffeeOpen(null);
      delete (window as unknown as { __hometwinDayDemo?: DayDemoController }).__hometwinDayDemo;
      // Back to the real day: live sun, real (or no) weather, live theme.
      setSunLiveMode(true);
      const now = new Date(), liveMin = now.getHours() * 60 + now.getMinutes();
      setSliderValue(liveMin);
      setScrubberTime(minutesToLabel(liveMin));
      cloudCoverFactorRef.current = 1;
      weatherRef.current?.setParticleScale(1);
      weatherRef.current?.updateWeather({ weather_code: 0, cloud_cover: 0, rain: 0, snowfall: 0 });
      setCurrentWeather(null);
      const scene = sceneCtxRef.current;
      if (scene) updateSunPosition(scene.sunLight, scene.hemiLight, configRef.current?.location.latitude ?? SYSTEM_LOCATION.latitude, configRef.current?.location.longitude ?? SYSTEM_LOCATION.longitude, undefined, northOffsetRef.current, 1);
      updateAutoTheme();
      pollWeatherRef.current();
    };
  }, [dayDemo, sceneReady]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { dayDemoController?.setLanguage(language); }, [dayDemoController, language]);
  // The television in the model draws its texts itself.
  useEffect(() => {
    Object.values(displayMeshMapRef.current).forEach(redrawDisplay);
    sceneCtxRef.current?.requestRender();
  }, [language]);

  const exitDayDemo = useCallback(() => {
    setDayDemo(false);
    const url = new URL(location.href);
    ['daydemo', 'speed', 'from'].forEach(key => url.searchParams.delete(key));
    history.replaceState(history.state, '', url);
  }, []);

  // Keep refs to modal entity IDs for use in callbacks
  const modalEntityIdRef = useRef<string | null>(null);
  modalEntityIdRef.current = modalEntityId;
  const modalDoubleTapEntityIdRef = useRef<string | undefined>();
  modalDoubleTapEntityIdRef.current = modalDoubleTapEntityId;
  const remoteModalEntityIdRef = useRef<string | null>(null);
  remoteModalEntityIdRef.current = remoteModalEntityId;
  const blindModalEntityIdRef = useRef<string | null>(null);
  blindModalEntityIdRef.current = blindModalEntityId;

  const openModal = useCallback((entityId: string) => {
    closeQuick();
    const config = configRef.current;
    if (!config) return;
    const cfg = config.lights.find((l) => l.entityId === entityId);
    if (!cfg) return;

    const lbl = cfg.label || entityId.split('.')[1].replace(/_/g, ' ');

    if (cfg.type === 'remote') {
      setRemoteModalEntityId(entityId);
      setRemoteModalLabel(lbl);
      setRemoteModalButtons(cfg.remoteButtons ?? []);
      setRemoteModalState(lastStatesRef.current[entityId] || null);
      setRemoteModalVisible(true);
      return;
    }

    setModalEntityId(entityId);
    setModalLabel(lbl);
    setModalState(lastStatesRef.current[entityId] || null);
    setModalDoubleTapEntityId(cfg.doubleTapEntityId);
    setModalDoubleTapState(cfg.doubleTapEntityId ? lastStatesRef.current[cfg.doubleTapEntityId] || null : null);
    setModalVisible(true);
  }, []);

  const handleModalClose = useCallback(() => {
    setModalVisible(false);
    setModalEntityId(null);
  }, []);

  const openDisplayModal = useCallback((displayId: string) => {
    const config = configRef.current;
    if (!config) return;
    const dc = config.displays?.find((d) => d.id === displayId);
    if (!dc) return;
    setDisplayModalConfig(dc);
    displayModalEntityIdsRef.current = new Set(displayStateDependencies(dc));
    setDisplayModalStates(selectEntityStates(lastStatesRef.current, displayModalEntityIdsRef.current));
    setDisplayModalVisible(true);
  }, []);

  const openTubeModal = useCallback((tubeId: string) => {
    const config = configRef.current;
    if (!config) return;
    const tc = config.tubes?.find((t) => t.id === tubeId);
    if (!tc) return;
    // Synthesize a DisplayConfig so we can reuse DisplayModal for sensor graphs
    const syntheticDisplay: DisplayConfig = {
      id: tc.id,
      label: tc.label,
      sources: tc.lines.map((line) => ({
        entityId: line.sensorId,
        color: line.color,
      })),
      position: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      width: 1,
      height: 1,
    };
    setDisplayModalConfig(syntheticDisplay);
    displayModalEntityIdsRef.current = new Set(displayStateDependencies(syntheticDisplay));
    setDisplayModalStates(selectEntityStates(lastStatesRef.current, displayModalEntityIdsRef.current));
    setDisplayModalVisible(true);
  }, []);

  const handleDisplayModalClose = useCallback(() => {
    setDisplayModalVisible(false);
    setDisplayModalConfig(null);
    displayModalEntityIdsRef.current.clear();
    setDisplayModalStates({});
  }, []);

  const handleRemoteModalClose = useCallback(() => {
    setRemoteModalVisible(false);
    setRemoteModalEntityId(null);
  }, []);

  const openBlindModal = useCallback((blindId: string, x?: number, y?: number) => {
    const config = configRef.current;
    if (!config) return;
    const cfg = (config.blinds || []).find((b) => b.id === blindId || b.entityId === blindId);
    if (!cfg) return;
    closeQuick();
    setBlindAnchor(x === undefined || y === undefined ? null : {x,y});
    setBlindModalEntityId(cfg.entityId);
    setBlindModalLabel(cfg.label || cfg.entityId.split('.')[1]?.replace(/_/g, ' ') || cfg.entityId);
    setBlindModalState(lastStatesRef.current[cfg.entityId] || null);
    setBlindModalVisible(true);
  }, []);

  const handleBlindModalClose = useCallback(() => {
    setBlindModalVisible(false);
    setBlindModalEntityId(null);
  }, []);

  const handleBlindOpen = useCallback((entityId: string) => {
    return haRef.current?.callService('cover', 'open_cover', entityId) ?? Promise.reject(new Error('Nicht verbunden'));
  }, []);

  const handleBlindClose = useCallback((entityId: string) => {
    return haRef.current?.callService('cover', 'close_cover', entityId) ?? Promise.reject(new Error('Nicht verbunden'));
  }, []);

  const handleBlindStop = useCallback((entityId: string) => {
    return haRef.current?.callService('cover', 'stop_cover', entityId) ?? Promise.reject(new Error('Nicht verbunden'));
  }, []);

  const handleBlindSetPosition = useCallback((entityId: string, position: number) => {
    return haRef.current?.callService('cover', 'set_cover_position', entityId, { position }) ?? Promise.reject(new Error('Nicht verbunden'));
  }, []);

  // Device commands: failures are logged and shown briefly by CommandNotice.
  // runCommand rejects (dialogs roll back); sendCommand is fire and forget.
  const sendCommand = useCallback((domain: string, service: string, entityId: string, data?: Record<string, unknown>) => {
    void runCommand(haRef.current, domain, service, entityId, data).catch(() => {});
  }, []);

  const handleMediaTurnOn = useCallback((entityId: string) => {
    sendCommand('media_player', 'turn_on', entityId);
  }, [sendCommand]);

  const handleMediaTurnOff = useCallback((entityId: string) => {
    sendCommand('media_player', 'turn_off', entityId);
  }, [sendCommand]);

  const handleMediaPlayPause = useCallback((entityId: string) => {
    sendCommand('media_player', 'media_play_pause', entityId);
  }, [sendCommand]);

  const handleMediaStop = useCallback((entityId: string) => {
    sendCommand('media_player', 'media_stop', entityId);
  }, [sendCommand]);

  const handleMediaSetVolume = useCallback((entityId: string, volume: number) => {
    return runCommand(haRef.current, 'media_player', 'volume_set', entityId, { volume_level: volume });
  }, []);

  const handleMediaSelectSource = useCallback((entityId: string, source: string) => {
    sendCommand('media_player', 'select_source', entityId, { source });
  }, [sendCommand]);

  const handleRemoteButtonPress = useCallback((entityId: string) => {
    const domain = entityId.split('.')[0];
    sendCommand(domain, 'press', entityId);
  }, [sendCommand]);

  // Light dialog commands return the promise; Hue Sync keeps its lock (no call, rejected).
  const lampCommand = useCallback((entityId: string, service: string, data?: Record<string, unknown>) => {
    if (isHueSyncLocked(entityId, lastStatesRef.current)) return Promise.reject(new Error('Hue Sync active'));
    return runCommand(haRef.current, entityId.split('.')[0], service, entityId, data);
  }, []);

  const handleToggle = useCallback((entityId: string) => lampCommand(entityId, 'toggle'), [lampCommand]);

  const handleBrightness = useCallback((entityId: string, brightness: number) =>
    lampCommand(entityId, 'turn_on', { brightness }), [lampCommand]);

  const handleColorTemp = useCallback((entityId: string, colorTempKelvin: number) =>
    lampCommand(entityId, 'turn_on', { color_temp_kelvin: colorTempKelvin }), [lampCommand]);

  // Without a brightness: Home Assistant keeps the level, also for a lamp that is still off.
  const handleColor = useCallback((entityId: string, hue: number, saturation: number) =>
    lampCommand(entityId, 'turn_on', { hs_color: [hue, saturation] }), [lampCommand]);

  const handleWhiteChannel = useCallback((entityId: string, white: number) =>
    lampCommand(entityId, 'turn_on', whiteChannelServiceData(lastStatesRef.current[entityId]?.attributes, white)), [lampCommand]);

  const handleEffect = useCallback((entityId: string, effect: string) =>
    lampCommand(entityId, 'turn_on', { effect }), [lampCommand]);

  const handleActivateScene = useCallback((entityId: string) => {
    sendCommand('scene', 'turn_on', entityId);
  }, [sendCommand]);

  const handleRebuildLights = useCallback((stripConfig: StripConfig, singleRange: number) => {
    const ctx = sceneCtxRef.current;
    const config = configRef.current;
    const casters = shadowCastersRef.current;
    if (!ctx || !config || !casters.length) return;

    // Dispose all existing light meshes
    Object.keys(meshMapRef.current).forEach((id) =>
      removeLightMesh(meshMapRef.current, id),
    );

    // Recreate with new strip config (cap shadows like initial creation)
    const MAX_POINT_SHADOWS = 4;
    let shadowCount = 0;
    config.lights.forEach((cfg) => {
      const canShadow = shadowCount < MAX_POINT_SHADOWS;
      const entry = createLightMesh(ctx.scene, cfg, cfg.entityId, {
        withPointLight: true,
        shadowCasters: cfg.emitters?.length || canShadow ? casters : undefined,
        stripConfig,
        singleRange,
        shadowResolution: getSetting('render').pointShadowRes,
        parent: entityScaleRootRef.current ?? undefined,
        sceneScale: getModelScale(config.model),
      });
      if (entry.shadowGen) shadowCount++;
      meshMapRef.current[cfg.entityId] = entry;
    });

    // Re-apply current HA states
    enableClusteredFloorplanLights(ctx.scene, Object.values(meshMapRef.current).flatMap(e => e.floorplanRig ? [e.floorplanRig] : []));
    configureFloorplanLightInfluence(ctx.scene, Object.values(meshMapRef.current).flatMap(e => e.floorplanRig ? [e.floorplanRig] : []), casters);
    for (const entityId of Object.keys(lastStatesRef.current)) {
      if (meshMapRef.current[entityId]) {
        applyLightState(entityId, lastStatesRef.current[entityId]);
      }
    }
  }, [applyLightState]);

  // Save current camera pose as the home view
  const saveHomeView = useCallback(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const { camera } = ctx;
    const pose: HomeViewPose = {
      alpha: camera.alpha,
      beta: camera.beta,
      radius: camera.radius,
      target: { x: camera.target.x, y: camera.target.y, z: camera.target.z },
    };
    updateSettings('controls', { homeView: pose });
    // Also the installation's home view: published to every browser with the PIN.
    try { updateConfig({ homeView: pose }); if (configRef.current) configRef.current = { ...configRef.current, homeView: pose }; } catch { /* stays per browser */ }
    setHomeViewSetting(false);
  }, []);

  // Reset camera to home view with smooth animation
  const homingRef = useRef(false);
  const resetView = useCallback(() => {
    if (dayDemoRef.current) return; // The day demo owns the camera.
    if (walkthroughRef.current && walkthroughRef.current.mode !== 'normal') { walkthroughRef.current.recenter(); return; }
    const ctx = sceneCtxRef.current;
    if (!ctx || !defaultTarget || homingRef.current) return;
    const { camera, scene } = ctx;
    const fps = 60;
    const frames = 45; // ~750ms

    // Lock user input during animation
    homingRef.current = true;
    camera.detachControl();

    const ease = new CubicEase();
    ease.setEasingMode(EasingFunction.EASINGMODE_EASEINOUT);

    const makeAnim = (prop: string, from: number, to: number) => {
      const a = new Animation(`home_${prop}`, prop, fps, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CONSTANT);
      a.setKeys([{ frame: 0, value: from }, { frame: frames, value: to }]);
      a.setEasingFunction(ease);
      return a;
    };

    const saved = getSetting('controls').homeView ?? configRef.current?.homeView ?? null;
    const targetRadius = saved ? saved.radius : computeIdealRadius();
    // Before the check below: home after some full turns is still home.
    const targetAlpha = nearestAngle(saved ? saved.alpha : Tools.ToRadians(270), camera.alpha);
    const targetBeta = saved ? saved.beta : Tools.ToRadians(0.5);
    const targetPos = saved
      ? new Vector3(saved.target.x, saved.target.y, saved.target.z)
      : new Vector3(defaultTarget.x, defaultTarget.y, defaultTarget.z);

    // Skip if already at home — avoids detach/reattach glitch
    const EPS = 0.002;
    if (
      Math.abs(camera.radius - targetRadius) < EPS &&
      Math.abs(camera.alpha - targetAlpha) < EPS &&
      Math.abs(camera.beta - targetBeta) < EPS &&
      Vector3.Distance(camera.target, targetPos) < EPS
    ) {
      homingRef.current = false;
      camera.attachControl(true);
      return;
    }

    // Animate target (Vector3) separately
    const targetAnim = new Animation('home_target', 'target', fps, Animation.ANIMATIONTYPE_VECTOR3, Animation.ANIMATIONLOOPMODE_CONSTANT);
    targetAnim.setKeys([{ frame: 0, value: camera.target.clone() }, { frame: frames, value: targetPos }]);
    targetAnim.setEasingFunction(ease);

    camera.animations = [
      makeAnim('radius', camera.radius, targetRadius),
      makeAnim('alpha', camera.alpha, targetAlpha),
      makeAnim('beta', camera.beta, targetBeta),
      targetAnim,
    ];

    scene.beginAnimation(camera, 0, frames, false, 1, () => {
      // Re-enable user input
      camera.attachControl(true);
      homingRef.current = false;
    });
  }, [defaultTarget, computeIdealRadius]);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (matchingRef.current) return;
      // These cover the board and handle their own keys.
      if (calendarOpen || shoppingOpen || homeWarningsOpen || kaloOpen) return;
      // Skip shortcuts when typing in an input
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable) return;

      // Skip shortcuts when a modifier key is held (allow native Ctrl+C, etc.)
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (walkthroughRef.current && walkthroughRef.current.mode !== 'normal') {
        if (e.key === 'Escape') changeNavigationMode('normal');
        return;
      }

      const within = (selector: string) => !!(e.target as Element | null)?.closest?.(selector);
      if (e.key === 'Escape') {
        if (homeViewSetting) setHomeViewSetting(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (remoteModalVisible) handleRemoteModalClose();
        else if (blindModalVisible) handleBlindModalClose();
        else if (displayModalVisible) handleDisplayModalClose();
        else handleModalClose();
      } else if (e.key === ' ' && !settingsOpen && !modalVisible && !remoteModalVisible && !blindModalVisible && !displayModalVisible) {
        // The space bar presses a focused control. While the home view is being set it confirms:
        // the focus is then still on the button that closed the settings.
        if (within(homeViewSetting ? '.home-view-overlay' : 'button, a, summary, [role=button], [role=dialog]')) return;
        e.preventDefault();
        if (homeViewSetting) saveHomeView();
        else resetView();
      } else if (within('[role=dialog]')) {
        return;
      } else if (e.key === 'd') {
        setDebugOpen(v => !v);
      } else if (e.key === 's') {
        setSettingsOpen(v => !v);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [handleModalClose, handleRemoteModalClose, handleBlindModalClose, handleDisplayModalClose, settingsOpen, modalVisible, remoteModalVisible, blindModalVisible, displayModalVisible, resetView, navigate, homeViewSetting, saveHomeView, changeNavigationMode, calendarOpen, shoppingOpen, homeWarningsOpen, kaloOpen]);

  // 3-finger touch to reset view (mobile)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handler = (e: TouchEvent) => {
      if (e.touches.length === 3) {
        e.preventDefault();
        if (homeViewSetting) saveHomeView();
        else resetView();
      }
    };
    canvas.addEventListener('touchstart', handler, { passive: false });
    return () => canvas.removeEventListener('touchstart', handler);
  }, [resetView, homeViewSetting, saveHomeView]);

  // Apply camera controls based on device type
  useEffect(() => {
    const camera = sceneCtxRef.current?.camera;
    const scene = sceneCtxRef.current?.scene;
    if (!camera || !scene) return;
    const isMobile = window.matchMedia('(pointer: coarse)').matches;
    const flags = isMobile ? camControls.mobile : camControls.desktop;
    // User sensitivity (percent): Babylon's "precision"/"sensibility" values are
    // inverse (higher = slower), wheelDeltaPercentage is proportional.
    const factor = (percent: number) => Math.max(0.1, percent / 100);
    const rotate = factor(cameraSensitivity.rotate), tilt = factor(cameraSensitivity.tilt);
    const zoom = factor(cameraSensitivity.zoom), pan = factor(cameraSensitivity.pan);

    // Zoom: wheelDeltaPercentage keeps mouse and trackpad zoom smooth across distances.
    camera.wheelPrecision = flags.zoom ? CAMERA_CONTROL_SENSITIVITY.wheelPrecision / zoom : 99999;
    camera.wheelDeltaPercentage = flags.zoom ? CAMERA_CONTROL_SENSITIVITY.wheelDeltaPercentage * zoom : 0;
    camera.pinchPrecision = flags.zoom ? CAMERA_CONTROL_SENSITIVITY.pinchPrecision / zoom : 99999;

    // Rotate (horizontal drag) and tilt (vertical drag): higher = less sensitive, huge = disabled
    camera.angularSensibilityX = flags.rotate ? CAMERA_CONTROL_SENSITIVITY.angularSensibilityX / rotate : 99999;
    camera.angularSensibilityY = flags.rotate ? CAMERA_CONTROL_SENSITIVITY.angularSensibilityY / tilt : 99999;
    camera.inertia = CAMERA_CONTROL_SENSITIVITY.inertia;

    // Pan: scale sensibility with radius so panning stays consistent at any zoom level
    camera.panningInertia = CAMERA_CONTROL_SENSITIVITY.panningInertia;
    const BASE_PAN = CAMERA_CONTROL_SENSITIVITY.panningSensibility / pan;
    const refRadius = computeIdealRadius();
    if (!flags.pan) {
      camera.panningSensibility = 0;
    } else {
      camera.panningSensibility = BASE_PAN * (refRadius / camera.radius);
    }

    // Keep panning sensibility in sync as the user zooms in/out
    const observer = scene.onBeforeRenderObservable.add(() => {
      if (!flags.pan) return;
      camera.panningSensibility = BASE_PAN * (refRadius / camera.radius);
    });

    return () => {
      scene.onBeforeRenderObservable.remove(observer);
    };
  }, [camControls.desktop, camControls.mobile, cameraSensitivity, sceneReady, computeIdealRadius]);

  // Resize Babylon engine when the canvas changes size (window, rotation)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => {
      sceneCtxRef.current?.engine.resize();
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);


  return (
    <div className="dashboard-wrapper">
      <div className="dashboard">
        <canvas ref={canvasRef} tabIndex={0} aria-label={t('dashboard.plan')} onPointerLeave={leaveQuick} onWheel={closeQuick} />
        {graphicsLost
          // Reloading only the model would build a new engine on the same lost canvas.
          ? <ModelLoadOverlay phase="graphics" onRetry={() => window.location.reload()} />
          : modelStatus === 'failed'
          ? <ModelLoadOverlay phase="failed" onRetry={handleReloadModel} onSettings={() => setSettingsOpen(true)} />
          : !sceneReady && <ModelLoadOverlay phase={modelProgress.phase} percent={modelProgress.percent} />}
        {!matchingOpen && sceneReady && sceneCtxRef.current && configRef.current && <MarkerCategoryScope value="light"><LightClusterMarkers scene={sceneCtxRef.current.scene} config={configRef.current} meshes={meshMapRef.current} states={lastStatesRef.current} onOpen={showQuick} onLeave={leaveQuick} onAssign={id=>{closeQuick();setMatchingCategory(configRef.current?.model?.floorplan?.objects.find(o=>o.id===id)?.domain==='light'?'light':'other');setMatchingObjectId(id);setMatchingOpen(true);}}/></MarkerCategoryScope>}


        {matchingOpen && sceneReady && sceneCtxRef.current && configRef.current && <Suspense fallback={null}><VisualMatchingGuide scene={sceneCtxRef.current.scene} initialConfig={configRef.current} objectId={matchingObjectId} objectIds={matchingObjectIds} category={matchingCategory}
          onSave={next => { updateConfig(next); matchingChanged.current = true; }}
          onClose={() => { setMatchingOpen(false); setMatchingObjectIds(undefined); if (matchingChanged.current) { matchingChanged.current = false; handleReloadModel(); } }} /></Suspense>}

        {homeWarningsOpen && <HomeWarnings states={lastStatesRef.current} connection={haStatus} onClose={closeHomeWarnings} />}
        <HUD
          onHomeStatus={() => setHomeWarningsOpen(true)}
          homeStatus={haStatus === 'connected' ? homeStatus : haStatus === 'connecting' ? 'unknown' : 'warning'}
          onSettings={() => setSettingsOpen(true)}
          // The board connects only once its model is there. Until then, or without one, the page brings its own connection.
          onShopping={dayDemoController ? undefined : () => sceneReady ? setShoppingOpen(true) : navigate('/shopping')}
          onCalendar={dayDemoController ? undefined : () => setCalendarOpen(true)}
          latitude={(configRef.current?.location.latitude ?? SYSTEM_LOCATION.latitude)}
          longitude={(configRef.current?.location.longitude ?? SYSTEM_LOCATION.longitude)}
          northOffset={northOffset}
          sunLight={sceneCtxRef.current?.sunLight ?? null}
          hemiLight={sceneCtxRef.current?.hemiLight ?? null}
          sunLiveMode={sunLiveMode}
          sliderValue={sliderValue}
          scrubberTime={scrubberTime}
          onSunLiveModeChange={setSunLiveMode}
          onSliderValueChange={setSliderValue}
          onScrubberTimeChange={setScrubberTime}
          cloudCoverFactor={cloudCoverFactor}
          currentWeather={currentWeather}
          viewControls={
            <div className="dashboard-render-toggle">
              {/* Always the same four buttons: textures, energy view, navigation mode, recentre. */}
              <button
                className={`dashboard-icon-btn dashboard-texture-btn${showTextures ? ' active' : ''}`}
                // Without textures the plan always shows the energy view (no bare sketch state).
                onClick={() => { if (showTextures) changeEnergyView(true); handleShowTexturesChange(!showTextures); }}
                aria-label={`${t('settings.textures')} ${showTextures ? t('common.on') : t('common.off')}`}
                aria-pressed={showTextures}
                title={`${t('settings.textures')} ${showTextures ? t('common.on') : t('common.off')}`}
              >
                <ImageIcon size={18} strokeWidth={1.7} aria-hidden="true" />
              </button>
              <button
                className={`dashboard-icon-btn${!showTextures && energyView ? ' active' : ''}`}
                disabled={!!dayDemoController}
                onClick={() => {
                  // The energy view lives on the sketch model: it switches over, and closing it returns to the textures.
                  if (showTextures || !energyView) { changeEnergyView(true); if (showTextures) handleShowTexturesChange(false); } else handleShowTexturesChange(true);
                }}
                aria-pressed={!showTextures && energyView}
                aria-label={!showTextures && energyView ? t('energy.hide') : t('energy.show')}
                title={!showTextures && energyView ? t('energy.hide') : t('energy.show')}
              >
                <Zap size={18} strokeWidth={1.7} aria-hidden="true" />
              </button>
              <button
                className="dashboard-icon-btn"
                onClick={() => setKaloOpen(true)}
                aria-label={t('kalo.open')}
                title={t('kalo.open')}
              >
                <Flame size={18} strokeWidth={1.7} aria-hidden="true" />
              </button>
              <button
                className={`dashboard-icon-btn${navigationMode !== 'normal' ? ' active' : ''}`}
                disabled={!sceneReady || homeViewSetting || !!dayDemoController}
                onClick={() => { if (!dayDemoRef.current) changeNavigationMode(nextNavigationMode(navigationMode)); }}
                aria-label={t('dashboard.navMode', { mode: t(`dashboard.nav.${navigationMode}`), next: t(`dashboard.nav.${nextNavigationMode(navigationMode)}`) })}
                title={t('dashboard.navMode', { mode: t(`dashboard.nav.${navigationMode}`), next: t(`dashboard.nav.${nextNavigationMode(navigationMode)}`) })}
              >
                {navigationMode === 'normal' ? <Orbit size={18} strokeWidth={1.7} aria-hidden="true" /> : navigationMode === 'walk' ? <Footprints size={18} strokeWidth={1.7} aria-hidden="true" /> : <Move3d size={18} strokeWidth={1.7} aria-hidden="true" />}
              </button>
              <button
                className="dashboard-icon-btn"
                onClick={resetView}
                aria-label={t('common.recenter')}
                title={t('common.recenter')}
              >
                <Crosshair size={18} strokeWidth={1.7} aria-hidden="true" />
              </button>
            </div>
          }
          markerFilters={sceneReady && !(dayDemoController ? demoEnergyMode : !showTextures && energyView) && (
            <div className="dashboard-marker-filter" role="group" aria-label={t('markers.filter')}>
              {([['light', Lightbulb], ['blind', Blinds], ['climate', Fan], ['door', DoorOpen], ['device', WashingMachine], ['media', Tv]] as const).map(([category, Icon]) => {
                const shown = dayDemoController ? (demoCategories ?? MARKER_CATEGORIES).includes(category) : !hiddenCategories.includes(category);
                return (
                  <button key={category} type="button" data-category={category} className={`dashboard-icon-btn${shown ? ' active' : ''}`}
                    aria-pressed={shown} aria-label={t(`markers.category.${category}`)} title={t(`markers.category.${category}`)} onClick={() => dayDemoController ? toggleDemoCategory(category) : toggleCategory(category)}>
                    <Icon size={17} strokeWidth={1.7} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}
        />
        <CommandNotice connectionLost={connectionLost} authError={haStatus === 'auth_error'} />

        {calendarOpen && <Suspense fallback={null}><BoardCover context={sceneCtxRef} /><CalendarView onClose={() => setCalendarOpen(false)} /></Suspense>}
        {shoppingOpen && <Suspense fallback={null}><BoardCover context={sceneCtxRef} /><ShoppingPage onClose={closeShopping} /></Suspense>}
        {kaloOpen && <Suspense fallback={null}><KaloPanel onClose={() => setKaloOpen(false)} /></Suspense>}

        {dayDemoController && <div className={`day-demo-veil${demoVeil ? ' on' : ''}`} aria-hidden />}
        {dayDemoController && (
          <DayDemoOverlay
            controller={dayDemoController}
            latitude={configRef.current?.location.latitude ?? SYSTEM_LOCATION.latitude}
            longitude={configRef.current?.location.longitude ?? SYSTEM_LOCATION.longitude}
            onExit={exitDayDemo}
          />
        )}

        {navigationMode !== 'normal' && !dayDemoController && <div className="walkthrough-controls" aria-label={t('dashboard.walkBar')}>
          <span><strong>{t(`dashboard.nav.${navigationMode}`)}</strong> · {window.matchMedia('(any-pointer: fine)').matches
            ? t(`dashboard.navMouse.${navigationMode}`)
            : t(`dashboard.navTouch.${navigationMode}`)}</span>
          <div className="walkthrough-buttons">
            {([['KeyA', '←', 'common.left'], ['KeyW', '↑', 'dashboard.navKey.forward'], ['KeyS', '↓', 'dashboard.navKey.back'], ['KeyD', '→', 'common.right'], ...(navigationMode === 'fly' ? [['KeyQ', '−', 'dashboard.navKey.down'], ['KeyE', '+', 'dashboard.navKey.up']] : [])]).map(([key, icon, label]) => <button key={key} aria-label={t(label)}
              onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); canvasRef.current?.focus({ preventScroll: true }); walkthroughRef.current?.keys.add(key); }}
              onPointerUp={() => walkthroughRef.current?.keys.delete(key)} onPointerCancel={() => walkthroughRef.current?.keys.delete(key)} onLostPointerCapture={() => walkthroughRef.current?.keys.delete(key)}>{icon}</button>)}
            <button onClick={() => changeNavigationMode('normal')} aria-label={t('dashboard.walkBarClose')}>×</button>
          </div>
        </div>}

        {/* Developer render panel (key D): mounted only while open. */}
        {debugOpen && <Suspense fallback={null}><DebugPanel
          open
          onClose={() => setDebugOpen(false)}
          sceneCtxRef={sceneCtxRef}
          meshMapRef={meshMapRef}
          shadowCastersRef={shadowCastersRef}
          onRebuildLights={handleRebuildLights}
          weatherRef={weatherRef}
          onCloudCoverFactorChange={(ccf) => {
            cloudCoverFactorRef.current = ccf;
            setCloudCoverFactor(ccf);
          }}
          currentWeather={currentWeather}
        /></Suspense>}

        {quickLight && quickMembers.length > 1 && <LightClusterControls key={quickMembers.map(l=>l.entityId).join('|')}
          label={lightClusterName(quickMembers[0], configRef.current?.lightGroups, t)}
          syncLocked={quickMembers.some(l=>isHueSyncLocked(l.entityId,lastStatesRef.current))}
          syncControls={quickMembers.some(l=>isHueSyncMember(l.entityId)) && <HueSyncControls states={lastStatesRef.current} connected={haStatus === 'connected'} getConnection={()=>haRef.current} getStates={()=>lastStatesRef.current} onContinue={closeQuick}/>}
          members={quickMembers.map(l=>({entityId:l.entityId,label:l.label,state:lastStatesRef.current[l.entityId]??null}))}
          connected={haStatus === 'connected'} anchor={quickLight} onEdit={editQuickMapping}
          onClose={closeQuick} onEnter={cancelQuickTimer} onLeave={leaveQuick}
          onPin={() => setQuickLight(q => q ? { ...q, pinned: true } : q)} onMore={openModal}
          onCommand={async (entityId,service,data) => {
            if(isHueSyncLocked(entityId,lastStatesRef.current)) return;
            const ha=haRef.current; if(!ha?.isConnected) throw new Error('Not connected');
            await ha.callService(entityId.split('.')[0],service,entityId,data);
          }}/>}
        {quickLight && quickMembers.length <= 1 && <LightQuickControls key={quickLight.entityId}
          label={configRef.current?.lights.find(l => l.entityId === quickLight.entityId)?.label || quickLight.entityId}
          syncLocked={isHueSyncLocked(quickLight.entityId,lastStatesRef.current)}
          syncControls={isHueSyncMember(quickLight.entityId) && <HueSyncControls states={lastStatesRef.current} connected={haStatus === 'connected'} getConnection={()=>haRef.current} getStates={()=>lastStatesRef.current} onContinue={closeQuick}/>}
          state={modalState} connected={haStatus === 'connected'} anchor={quickLight} onEdit={editQuickMapping}
          onClose={closeQuick} onEnter={cancelQuickTimer} onLeave={leaveQuick}
          onPin={() => setQuickLight(q => q ? { ...q, pinned: true } : q)}
          onMore={() => openModal(quickLight.entityId)}
          onCommand={async (service, data) => {
            if(isHueSyncLocked(quickLight.entityId,lastStatesRef.current)) return;
            const ha = haRef.current;
            if (!ha?.isConnected) throw new Error('Not connected');
            await ha.callService(quickLight.entityId.split('.')[0], service, quickLight.entityId, data);
          }} />}

        <LightModal
          visible={modalVisible && !isHueSyncLocked(modalEntityId ?? '',lastStatesRef.current)}
          entityId={modalEntityId}
          label={modalLabel}
          state={modalState}
          onClose={handleModalClose}
          onToggle={handleToggle}
          onBrightness={handleBrightness}
          onColorTemp={handleColorTemp}
          onColor={handleColor}
          onWhiteChannel={handleWhiteChannel}
          onEffect={handleEffect}
          onActivateScene={handleActivateScene}
          sceneOptions={lightSceneOptions}
          doubleTapEntityId={modalDoubleTapEntityId}
          doubleTapState={modalDoubleTapState}
        />

        <RemoteModal
          visible={remoteModalVisible}
          label={remoteModalLabel}
          toggleEntityId={remoteModalEntityId}
          state={remoteModalState}
          buttons={remoteModalButtons}
          onClose={handleRemoteModalClose}
          onToggle={handleToggle}
          onPressButton={handleRemoteButtonPress}
        />

        {sceneReady && sceneCtxRef.current && configRef.current && <DoorStatus scene={sceneCtxRef.current.scene} config={configRef.current} states={lastStatesRef.current} connected={haStatus==='connected'} />}
        {sceneReady && sceneCtxRef.current && configRef.current && <VacuumTracker scene={sceneCtxRef.current.scene} config={configRef.current} states={lastStatesRef.current} connected={haStatus==='connected'} requestRender={sceneCtxRef.current.requestRender} />}
        {(dayDemoController ? !!demoEnergyMode : !showTextures && energyView && haSeen) && sceneReady && sceneCtxRef.current && configRef.current && <Suspense fallback={null}><EnergyFlowView scene={sceneCtxRef.current.scene} config={configRef.current} connection={haRef.current} states={energyStates} displays={energyDisplays} lampPoint={energyLampPoint} mode={dayDemoController ? demoEnergyMode ?? undefined : undefined} onClose={() => { if (!dayDemoController) handleShowTexturesChange(true); }} /></Suspense>}
        {!matchingOpen && sceneReady && sceneCtxRef.current && configRef.current && <MarkerCategoryScope value="door"><DoorMarkers scene={sceneCtxRef.current.scene} config={configRef.current} states={lastStatesRef.current} connected={haStatus==='connected'} onAssign={id=>{closeQuick();setMatchingCategory('other');setMatchingObjectId(id);setMatchingObjectIds(undefined);setMatchingOpen(true);}} /></MarkerCategoryScope>}
        {sceneReady && sceneCtxRef.current && configRef.current && <ITVisuals scene={sceneCtxRef.current.scene} config={configRef.current} states={lastStatesRef.current} connected={haStatus==='connected'}/>}
        {!matchingOpen && sceneReady && sceneCtxRef.current && <MarkerCategoryScope value="media"><TVDialControl scene={sceneCtxRef.current.scene} states={lastStatesRef.current} connected={haStatus==='connected'}/></MarkerCategoryScope>}
        {!matchingOpen && sceneReady && sceneCtxRef.current && configRef.current && <MarkerCategoryScope value="device"><ITMarkers scene={sceneCtxRef.current.scene} config={configRef.current} states={lastStatesRef.current} connected={haStatus==='connected'} open={itOpen} onOpen={setITOpen} onSave={(id,it)=>{const next=structuredClone(configRef.current!);const object=next.model?.floorplan?.objects.find(o=>o.id===id);if(object){object.it=it;updateConfig(next);handleReloadModel();}}}/></MarkerCategoryScope>}
        {!matchingOpen && sceneReady && sceneCtxRef.current && configRef.current && <MarkerCategoryScope value="device"><CoffeeMarkers scene={sceneCtxRef.current.scene} config={configRef.current} states={lastStatesRef.current} connected={haStatus==='connected'} open={coffeeOpen} onOpen={setCoffeeOpen} onAssign={id=>{setCoffeeOpen(null);closeQuick();setMatchingCategory('other');setMatchingObjectId(id);setMatchingObjectIds(undefined);setMatchingOpen(true);}}/></MarkerCategoryScope>}
        {!matchingOpen && sceneReady && sceneCtxRef.current && configRef.current && <MarkerCategoryScope value="device"><VacuumMarkers scene={sceneCtxRef.current.scene} config={configRef.current} states={lastStatesRef.current} connected={haStatus==='connected'} open={vacuumOpen} onOpen={setVacuumOpen}/></MarkerCategoryScope>}
        {!matchingOpen && sceneReady && sceneCtxRef.current && configRef.current && <MarkerCategoryScope value="media"><EchoMarkers scene={sceneCtxRef.current.scene} config={configRef.current} states={lastStatesRef.current} connected={haStatus==='connected'} open={echoOpen} onOpen={setEchoOpen} onAssign={id=>{setEchoOpen(null);closeQuick();setMatchingCategory('other');setMatchingObjectId(id);setMatchingObjectIds(undefined);setMatchingOpen(true);}}/></MarkerCategoryScope>}
        {!matchingOpen && sceneReady && sceneCtxRef.current && configRef.current && <BatteryWarningMarkers scene={sceneCtxRef.current.scene} config={configRef.current} states={lastStatesRef.current} connected={haStatus==='connected'}/>}
        {!matchingOpen && sceneReady && sceneCtxRef.current && configRef.current && <WaterLeakMarkers scene={sceneCtxRef.current.scene} config={configRef.current} states={lastStatesRef.current} connected={haStatus==='connected'}/>}
        {!matchingOpen && sceneReady && sceneCtxRef.current && configRef.current && <MarkerCategoryScope value="climate"><FanMarkers scene={sceneCtxRef.current.scene} config={configRef.current} states={lastStatesRef.current} connected={haStatus==='connected'} open={fanOpen} onOpen={setFanOpen} onAssign={id=>{setFanOpen(null);closeQuick();setMatchingCategory('other');setMatchingObjectId(id);setMatchingObjectIds(undefined);setMatchingOpen(true);}}/></MarkerCategoryScope>}
        {!matchingOpen && sceneReady && sceneCtxRef.current && configRef.current && <MarkerCategoryScope value="device"><ApplianceMarkers scene={sceneCtxRef.current.scene} config={configRef.current} states={lastStatesRef.current} connected={haStatus==='connected'} onAssign={id=>{closeQuick();setMatchingCategory('other');setMatchingObjectId(id);setMatchingOpen(true);}}/></MarkerCategoryScope>}
        {!matchingOpen && sceneReady && sceneCtxRef.current && <MarkerCategoryScope value="blind"><BlindMarkers scene={sceneCtxRef.current.scene} meshes={blindMeshMapRef.current} config={configRef.current!} states={lastStatesRef.current} onAssign={id=>{handleBlindModalClose();closeQuick();setMatchingCategory('other');setMatchingObjectId(id);setMatchingOpen(true);}} onOpen={openBlindModal}/></MarkerCategoryScope>}
        <BlindModal
          anchor={blindAnchor} connected={haStatus === 'connected'} config={configRef.current!} states={lastStatesRef.current}
          visible={blindModalVisible}
          entityId={blindModalEntityId}
          label={blindModalLabel}
          state={blindModalState}
          onClose={handleBlindModalClose}
          onOpenCover={handleBlindOpen}
          onCloseCover={handleBlindClose}
          onStopCover={handleBlindStop}
          onSetPosition={handleBlindSetPosition}
        />

        <DisplayModal
          display={displayModalConfig}
          states={displayModalStates}
          visible={displayModalVisible}
          onClose={handleDisplayModalClose}
          onSetTemperature={(entityId, temperature) => runCommand(haRef.current, 'climate', 'set_temperature', entityId, { temperature })}
          onSetHvacMode={(entityId, mode) => runCommand(haRef.current, 'climate', 'set_hvac_mode', entityId, { hvac_mode: mode })}
          onMediaTurnOn={handleMediaTurnOn}
          onMediaTurnOff={handleMediaTurnOff}
          onMediaPlayPause={handleMediaPlayPause}
          onMediaStop={handleMediaStop}
          onMediaSetVolume={handleMediaSetVolume}
          onMediaSelectSource={handleMediaSelectSource}
          onToggle={handleToggle}
        />

        {/* Mounted on first open and kept, so its state behaves as before. */}
        {(settingsMounted || settingsOpen) && (
          <Suspense fallback={null}>
            <SettingsModal
              open={settingsOpen}
              onClose={() => setSettingsOpen(false)}
              sliderValue={sliderValue}
              scrubberTime={scrubberTime}
              sunLiveMode={sunLiveMode}
              onSliderChange={handleSliderChange}
              onLiveClick={handleLiveClick}
              northOffset={northOffset}
              onNorthOffsetChange={handleNorthOffsetChange}
              edgeWidth={edgeWidth}
              onEdgeWidthChange={handleEdgeWidthChange}
              edgeMode={edgeMode}
              onEdgeModeChange={handleEdgeModeChange}
              groundGrid={groundGrid}
              onGroundGridChange={handleGroundGridChange}
              weatherEnabled={weatherEnabled}
              parkMinBrightness={parkMinBrightness}
              cameraSensitivity={cameraSensitivity}
              onCameraSensitivityChange={handleCameraSensitivityChange}
              onParkMinBrightnessChange={handleParkMinBrightnessChange}
              wildlifeEnabled={wildlifeEnabled}
              onWildlifeEnabledChange={handleWildlifeEnabledChange}
              onWeatherEnabledChange={handleWeatherEnabledChange}
              perspective={perspective}
              onPerspectiveChange={handlePerspectiveChange}
              sunShadowRes={sunShadowRes}
              onSunShadowResChange={handleSunShadowResChange}
              pointShadowRes={pointShadowRes}
              onPointShadowResChange={handlePointShadowResChange}
              showTextures={showTextures}
              sketchColor={sketchColor}
              onSketchColorChange={handleSketchColorChange}
              sketchSpecular={sketchSpecular}
              onSketchSpecularChange={handleSketchSpecularChange}
              onChangeHomeView={() => { changeNavigationMode('normal'); setHomeViewSetting(true); }}
              haSettings={getSetting('connection').haSettings}
              onHASettingsSave={(settings) => {
                updateSettings('connection', { haSettings: settings });
                setHaSettingsVersion(v => v + 1);
              }}
              haStatus={haStatus}
              modelStatus={modelStatus}
              modelStatusColor={modelStatusColor}
              onStartVisualMatching={(category='light') => { closeQuick(); setSettingsOpen(false); setMatchingCategory(category); setMatchingObjectId(undefined); setMatchingOpen(true); }}
              onReloadModel={handleReloadModel}
              onStartTour={() => { setSettingsOpen(false); setShowTour(true); }}
              onStartDayDemo={() => { setSettingsOpen(false); closeQuick(); setDayDemo(true); }}
              onOpenEditor={() => navigate('/editor')}
              onExitSimulation={simulationMode ? () => { setSimulationMode(false); navigate('/onboarding'); } : undefined}
            />
          </Suspense>
        )}

        {homeViewSetting && (
          <div className="home-view-overlay">
            <div className="home-view-overlay-box">
              <p>{t('dashboard.positionHomeView')}</p>
              <p
                className="home-view-overlay-hint"
                dangerouslySetInnerHTML={{ __html: t('dashboard.validateHomeView') }}
              />
              <button className="home-view-overlay-cancel" onClick={() => setHomeViewSetting(false)}>
                {t('common.cancel')}
              </button>
            </div>
          </div>
        )}

        {showTour && sceneReady && (
          <Suspense fallback={null}>
            <GuidedTour
              steps={dashboardTourSteps}
              onComplete={() => setShowTour(false)}
            />
          </Suspense>
        )}

      </div>
    </div>
  );
}

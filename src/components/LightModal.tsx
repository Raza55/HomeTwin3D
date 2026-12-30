import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Lightbulb } from 'lucide-react';
import ModalHeader from './ModalHeader';
import ColorWheel from './ColorWheel';
import { miredToKelvin } from '../utils/color';
import { whiteChannelLevel } from '../utils/lightWhiteChannel';
import type { HAState, LightSceneOption } from '../types';
import { useTranslation } from '../contexts/LanguageContext';
import { useCommittedSlider, type CommittedSlider } from './useCommittedSlider';
import { useModalDialog } from './useModalDialog';
import './LightModal.css';

interface Props {
  visible: boolean;
  entityId: string | null;
  label: string;
  state: HAState | null;
  onClose: () => void;
  /** Device commands resolve when HA accepted them and reject on failure (the dialog rolls back). */
  onToggle: (entityId: string) => Promise<void>;
  onBrightness: (entityId: string, brightness: number) => Promise<void>;
  onColorTemp: (entityId: string, colorTempKelvin: number) => Promise<void>;
  /** Without a brightness: the lamp keeps its level, and one that is off comes on with its last level. */
  onColor: (entityId: string, hue: number, saturation: number) => Promise<void>;
  onWhiteChannel: (entityId: string, white: number) => Promise<void>;
  onEffect: (entityId: string, effect: string) => Promise<void>;
  onActivateScene: (entityId: string) => void;
  sceneOptions: LightSceneOption[];
  doubleTapEntityId?: string;
  doubleTapState?: HAState | null;
}

const DEFAULT_MIN_KELVIN = 2000;
const DEFAULT_MAX_KELVIN = 6500;
const COLOR_MODES = new Set(['hs', 'rgb', 'rgbw', 'rgbww', 'xy']);
const WHITE_CHANNEL_MODES = new Set(['white', 'rgbw', 'rgbww']);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

const isReachable = (state?: HAState | null) => !!state && state.state !== 'unavailable' && state.state !== 'unknown';

function rgbToHueSat([r, g, b]: [number, number, number]): { h: number; s: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d + 6) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }
  const s = max === 0 ? 0 : (d / max) * 100;
  return { h: Math.round(h), s: Math.round(s) };
}

function supportedModes(state: HAState | null): string[] {
  const modes = state?.attributes.supported_color_modes;
  return Array.isArray(modes)
    ? modes.filter((m): m is string => typeof m === 'string').map((m) => m.toLowerCase())
    : [];
}

function modeSet(modes: string[]): Set<string> {
  return new Set(modes);
}

function hasAnyMode(modes: Set<string>, candidates: Set<string>): boolean {
  for (const candidate of candidates) {
    if (modes.has(candidate)) return true;
  }
  return false;
}

/** Range input events that end an edit: pointer up or cancel, key up, blur, touch end. */
function commitProps(slider: CommittedSlider<number>) {
  const commit = () => slider.onCommit();
  return { onPointerUp: commit, onPointerCancel: commit, onKeyUp: commit, onBlur: commit, onTouchEnd: commit };
}

const resolved = () => Promise.resolve();

function supportsBrightnessFromModes(modes: string[]): boolean {
  // Home Assistant color modes except onoff/unknown imply a controllable level.
  return modes.some((mode) => mode !== 'onoff' && mode !== 'unknown');
}

function deriveLightSupport(state: HAState | null, modes: string[], effectCount: number) {
  const modesByName = modeSet(modes);
  if (modes.length > 0) {
    return {
      brightness: supportsBrightnessFromModes(modes),
      colorTemp: modesByName.has('color_temp'),
      color: hasAnyMode(modesByName, COLOR_MODES),
      whiteChannel: hasAnyMode(modesByName, WHITE_CHANNEL_MODES),
      effects: effectCount > 0,
    };
  }

  const attrs = state?.attributes;
  const colorMode = typeof attrs?.color_mode === 'string' ? attrs.color_mode.toLowerCase() : '';

  // Fallback for older/limited integrations that do not expose supported_color_modes:
  // only show controls that are evidenced by actual HA attributes.
  return {
    brightness: isReachable(state) && typeof attrs?.brightness === 'number',
    colorTemp: !!(attrs?.color_temp || attrs?.color_temp_kelvin || colorMode === 'color_temp'),
    color: !!(attrs?.rgb_color || attrs?.hs_color || attrs?.xy_color || COLOR_MODES.has(colorMode)),
    whiteChannel: typeof attrs?.white_value === 'number' || WHITE_CHANNEL_MODES.has(colorMode),
    effects: effectCount > 0,
  };
}

export default function LightModal({
  visible,
  entityId,
  label,
  state,
  onClose,
  onToggle,
  onBrightness,
  onColorTemp,
  onColor,
  onWhiteChannel,
  onEffect,
  onActivateScene,
  sceneOptions,
  doubleTapEntityId,
  doubleTapState,
}: Props) {
  const t = useTranslation();
  // Last values reported by HA; the sliders below show a local draft while editing.
  const [brightness, setBrightness] = useState(255);
  const [colorTempKelvin, setColorTempKelvin] = useState(3000);
  const [whiteValue, setWhiteValue] = useState(0);
  const [hue, setHue] = useState(0);
  const [saturation, setSaturation] = useState(100);
  const [effect, setEffect] = useState('');
  const [isOn, setIsOn] = useState(false);
  const [dtIsOn, setDtIsOn] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  useModalDialog(cardRef, visible, onClose);

  const modes = useMemo(() => supportedModes(state), [state]);
  const effectList = useMemo(() => {
    const list = state?.attributes.effect_list;
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : [];
  }, [state]);

  const minKelvin = clamp(toNumber(state?.attributes.min_color_temp_kelvin) ?? DEFAULT_MIN_KELVIN, 1000, 10000);
  const maxKelvin = clamp(toNumber(state?.attributes.max_color_temp_kelvin) ?? DEFAULT_MAX_KELVIN, minKelvin, 12000);

  // The dialog is shared: a lamp that does not report a value must not show the last lamp's.
  useEffect(() => { setColorTempKelvin(3000); setWhiteValue(0); setHue(0); setSaturation(100); setEffect(''); }, [entityId]);

  // Sync state when modal opens or state changes
  useEffect(() => {
    setIsOn(state?.state === 'on');
    if (!state) return;
    const a = state.attributes;
    // Home Assistant reports null while the lamp is off. The slider then stands at its low
    // end: at the other one a tap for full brightness would change nothing and send nothing.
    const level = toNumber(a.brightness), mired = toNumber(a.color_temp);
    setBrightness(clamp(level ?? 1, 1, 255));
    const kelvin = toNumber(a.color_temp_kelvin) ?? (mired ? miredToKelvin(mired) : null);
    if (kelvin) {
      setColorTempKelvin(clamp(kelvin, minKelvin, maxKelvin));
    }
    if (a.hs_color) {
      setHue(Math.round(a.hs_color[0]));
      setSaturation(Math.round(a.hs_color[1]));
    } else if (a.rgb_color) {
      const next = rgbToHueSat(a.rgb_color);
      setHue(next.h);
      setSaturation(next.s);
    }
    const whiteLevel = whiteChannelLevel(a);
    if (whiteLevel !== null) setWhiteValue(whiteLevel);
    if (typeof a.effect === 'string') setEffect(a.effect);
  }, [state, entityId, minKelvin, maxKelvin]);

  useEffect(() => {
    setDtIsOn(doubleTapState?.state === 'on');
  }, [doubleTapState]);

  useEffect(() => { setActionFailed(false); }, [entityId]);

  // Throttled while dragging, final value on release, HA echo ignored meanwhile.
  const bright = useCommittedSlider(brightness, (v) => entityId ? onBrightness(entityId, v) : resolved(), undefined, entityId);
  const kelvin = useCommittedSlider(colorTempKelvin, (v) => entityId ? onColorTemp(entityId, v) : resolved(), undefined, entityId);
  const white = useCommittedSlider(whiteValue, (v) => entityId ? onWhiteChannel(entityId, v) : resolved(), undefined, entityId);
  const hueSlider: CommittedSlider<number> = useCommittedSlider(hue, (h: number): Promise<void> => entityId
    ? onColor(entityId, h, satSlider.value) : resolved(), undefined, entityId);
  const satSlider: CommittedSlider<number> = useCommittedSlider(saturation, (s: number): Promise<void> => entityId
    ? onColor(entityId, hueSlider.value, s) : resolved(), undefined, entityId);

  const handleDoubleTapToggle = useCallback(() => {
    if (!doubleTapEntityId) return;
    const previous = dtIsOn;
    setDtIsOn(!previous);
    setActionFailed(false);
    onToggle(doubleTapEntityId).catch(() => { setDtIsOn(previous); setActionFailed(true); });
  }, [doubleTapEntityId, dtIsOn, onToggle]);

  const handleToggle = useCallback(() => {
    if (!entityId) return;
    const previous = isOn;
    setIsOn(!previous);
    setActionFailed(false);
    onToggle(entityId).catch(() => { setIsOn(previous); setActionFailed(true); });
  }, [entityId, isOn, onToggle]);

  const handleEffect = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const next = e.target.value;
      const previous = effect;
      setEffect(next);
      if (!entityId || !next) return;
      setActionFailed(false);
      onEffect(entityId, next).catch(() => { setEffect(previous); setActionFailed(true); });
    },
    [entityId, effect, onEffect],
  );

  const commandFailed = actionFailed || [bright, kelvin, white, hueSlider, satSlider].some((slider) => slider.error);

  const handleScene = useCallback(
    (sceneId: string) => {
      onActivateScene(sceneId);
    },
    [onActivateScene],
  );

  const support = deriveLightSupport(state, modes, effectList.length);
  const showBrightness = support.brightness;
  const showTemp = support.colorTemp;
  const showColor = support.color;
  const showWhite = support.whiteChannel;
  const showEffects = support.effects;

  const reachable = isReachable(state);
  // Not while a value is being changed: a disabled slider loses the pointer, and the state may only flicker.
  const editing = bright.value !== brightness || kelvin.value !== colorTempKelvin || white.value !== whiteValue
    || hueSlider.value !== hue || satSlider.value !== saturation;
  const locked = !reachable && !editing;
  // No number while none is reported; a drag still shows its value.
  const level = toNumber(state?.attributes.brightness) === null && bright.value === brightness ? null : Math.round(bright.value / 2.55);
  const status = !reachable ? t('modal.unavailable') : !isOn ? t('common.off')
    : showBrightness ? `${t('common.on')} · ${level === null ? '–' : `${level} %`}` : t('common.on');

  return (
    <div
      className={`modal-backdrop${visible ? ' visible' : ''}`}
      aria-hidden={!visible}
      {...{ inert: visible ? undefined : '' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={cardRef} className="light-modal modal-card" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        <ModalHeader
          icon={<Lightbulb size={18} strokeWidth={1.7} />}
          active={isOn}
          title={label}
          subtitle={status}
          hint={entityId ?? undefined}
          onClose={onClose}
        />

        <div className="modal-body">
          {commandFailed && <p className="modal-error" role="alert">{t('modal.commandFailed')}</p>}

          {/* Toggle */}
          <div className="modal-row">
            <span className="modal-label" id="light-modal-power">{t('modal.power')}</span>
            <button type="button" className="toggle-switch" role="switch" aria-checked={isOn} aria-labelledby="light-modal-power" disabled={!reachable} onClick={handleToggle}>
              <span className="toggle-track" />
              <span className="toggle-thumb" />
            </button>
          </div>

          {/* Double-tap entity toggle */}
          {doubleTapEntityId && (
            <div className="modal-row">
              <span className="modal-label" id="light-modal-double-tap">{doubleTapEntityId.split('.')[1]?.replace(/_/g, ' ') || doubleTapEntityId}</span>
              <button type="button" className="toggle-switch" role="switch" aria-checked={dtIsOn} aria-labelledby="light-modal-double-tap" disabled={!isReachable(doubleTapState)} onClick={handleDoubleTapToggle}>
                <span className="toggle-track" />
                <span className="toggle-thumb" />
              </button>
            </div>
          )}

          {/* Brightness */}
          {showBrightness && (
            <div className="modal-slider-wrap">
              <div className="slider-header">
                <span className="modal-label">{t('modal.brightness')}</span>
                <span className="slider-value">
                  {level === null ? '–' : `${level}%`}
                </span>
              </div>
              <input
                type="range"
                className="modal-slider brightness"
                aria-label={t('modal.brightness')}
                min={1}
                max={255}
                value={bright.value}
                disabled={locked}
                onChange={(e) => bright.onChange(parseInt(e.target.value))}
                {...commitProps(bright)}
              />
            </div>
          )}

          {/* Color temp */}
          {showTemp && (
            <div className="modal-slider-wrap">
              <div className="slider-header">
                <span className="modal-label">{t('modal.temperature')}</span>
                <span className="slider-value">
                  {kelvin.value}K
                </span>
              </div>
              <input
                type="range"
                className="modal-slider warmcold"
                aria-label={t('modal.temperature')}
                min={minKelvin}
                max={maxKelvin}
                value={kelvin.value}
                disabled={locked}
                onChange={(e) => kelvin.onChange(parseInt(e.target.value))}
                {...commitProps(kelvin)}
              />
            </div>
          )}

          {/* Hue ring */}
          {showColor && (
            <div className="color-section">
              <span className="modal-label">{t('modal.color')}</span>
              <div className="hue-ring-wrap">
                <ColorWheel hue={hueSlider.value} disabled={locked} onInput={hueSlider.onChange} onChange={(h) => hueSlider.onCommit(h)} />
              </div>
              <div className="modal-slider-wrap">
                <div className="slider-header">
                  <span className="modal-label">{t('modal.saturation')}</span>
                  <span className="slider-value">{satSlider.value}%</span>
                </div>
                <input
                  type="range"
                  className="modal-slider saturation"
                  aria-label={t('modal.saturation')}
                  min={0}
                  max={100}
                  value={satSlider.value}
                  disabled={locked}
                  onChange={(e) => satSlider.onChange(parseInt(e.target.value))}
                  {...commitProps(satSlider)}
                />
              </div>
              <div className="modal-slider-wrap">
                <div className="slider-header">
                  <span className="modal-label">{t('modal.whiteTone')}</span>
                  <span className="slider-value">{kelvin.value}K</span>
                </div>
                <input
                  type="range"
                  className="modal-slider warmcold"
                  aria-label={t('modal.whiteTone')}
                  min={minKelvin}
                  max={maxKelvin}
                  value={kelvin.value}
                  disabled={locked}
                  onChange={(e) => kelvin.onChange(parseInt(e.target.value))}
                  {...commitProps(kelvin)}
                />
              </div>
            </div>
          )}

          {/* White channel */}
          {showWhite && (
            <div className="modal-slider-wrap">
              <span className="modal-label">{t('modal.whiteChannel')}</span>
              <div className="slider-header">
                <span className="modal-label" style={{ opacity: 0 }}>
                  &zwnj;
                </span>
                <span className="slider-value">
                  {Math.round((white.value / 255) * 100)}%
                </span>
              </div>
              <input
                type="range"
                className="modal-slider white"
                aria-label={t('modal.whiteChannel')}
                min={0}
                max={255}
                value={white.value}
                disabled={locked}
                onChange={(e) => white.onChange(parseInt(e.target.value))}
                {...commitProps(white)}
              />
            </div>
          )}

          {showEffects && (
            <div className="modal-slider-wrap">
              <span className="modal-label">{t('modal.effect')}</span>
              <select className="modal-select" aria-label={t('modal.effect')} value={effect} disabled={locked} onChange={handleEffect}>
                <option value="">{t('common.none')}</option>
                {effectList.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </div>
          )}

          {sceneOptions.length > 0 && (
            <div className="scene-section">
              <span className="modal-label">{t('modal.scenes')}</span>
              <div className="scene-chip-grid">
                {sceneOptions.map((scene) => (
                  <button
                    key={scene.entityId}
                    className="scene-chip"
                    type="button"
                    title={`${t('modal.activateScene')}: ${scene.entityId}`}
                    onClick={() => handleScene(scene.entityId)}
                  >
                    {scene.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { useState, useCallback, useRef } from 'react';
import { Tv } from 'lucide-react';
import { useTranslation } from '../contexts/LanguageContext';
import ModalHeader from './ModalHeader';
import { useModalDialog } from './useModalDialog';
import type { RemoteButton, HAState } from '../types';
import './RemoteModal.css';

interface Props {
  visible: boolean;
  label: string;
  toggleEntityId: string | null;
  state: HAState | null;
  buttons: RemoteButton[];
  onClose: () => void;
  /** May return a promise; a failure is reported by the board notice. */
  onToggle: (entityId: string) => void | Promise<unknown>;
  onPressButton: (entityId: string) => void;
}

/** Helper: find a button by matching the end of its entityId */
function btn(buttons: RemoteButton[], suffix: string): RemoteButton | undefined {
  return buttons.find((b) => b.entityId.endsWith(suffix));
}

/** Scene grid layout — 4 columns, matching the physical iDual remote */
const SCENE_GRID: string[] = [
  '_candle', '_bulb',        '_sun',        '_cold',
  '_dream',  '_sleep',       '_read',       '_meditate',
  '_wake',   '_colorcycle',  '_colorbubles','_sunset',
  /* row 4 col 1 missing */
  '',        '_sea',         '_fire',       '_love',
];

/** Color wheel positions: suffix → CSS color for the dot */
const CW_COLORS: { suffix: string; color: string; angle: number }[] = [
  { suffix: '_cwred',    color: '#ef4444', angle: 0 },
  { suffix: '_cwyellow', color: '#eab308', angle: 90 },
  { suffix: '_cwgreen',  color: '#22c55e', angle: 180 },
  { suffix: '_cwviolet', color: '#8b5cf6', angle: 270 },
];

/** Emoji icons for each suffix */
const ICONS: Record<string, string> = {
  '_candle':      '🕯️',
  '_bulb':        '💡',
  '_sun':         '☀️',
  '_cold':        '❄️',
  '_dream':       '🌙',
  '_sleep':       '😴',
  '_read':        '📖',
  '_meditate':    '🧘',
  '_wake':        '🌅',
  '_colorcycle':  '🔴',
  '_colorbubles': '🫧',
  '_sunset':      '🌴',
  '_sea':         '🌊',
  '_fire':        '🔥',
  '_love':        '💕',
};

export default function RemoteModal({
  visible,
  label,
  toggleEntityId,
  state,
  buttons,
  onClose,
  onToggle,
  onPressButton,
}: Props) {
  const t = useTranslation();
  const isOn = state?.state === 'on';
  const [lastPressed, setLastPressed] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  useModalDialog(cardRef, visible, onClose);

  const handlePress = useCallback(
    (entityId: string) => {
      onPressButton(entityId);
      setLastPressed(entityId);
      setTimeout(() => setLastPressed(null), 300);
    },
    [onPressButton],
  );

  const handlePower = useCallback(
    (on: boolean) => {
      if (!toggleEntityId) return;
      const ha = on ? btn(buttons, '_on') : btn(buttons, '_off');
      // Press the IR ON/OFF button
      if (ha) onPressButton(ha.entityId);
      // Also set the switch state so HA tracks it
      const domain = toggleEntityId.split('.')[0];
      // We call toggle only if the current state doesn't match desired
      const currentlyOn = state?.state === 'on';
      if (currentlyOn !== on) void Promise.resolve(onToggle(toggleEntityId)).catch(() => {});
    },
    [toggleEntityId, buttons, state, onPressButton, onToggle],
  );

  const brightDown = btn(buttons, '_lightdown');
  const brightUp = btn(buttons, '_lightup');
  const rgbBtn = btn(buttons, '_rgb');
  const rgbwBtn = btn(buttons, '_rgbw');

  return (
    <div
      className={`modal-backdrop${visible ? ' visible' : ''}`}
      aria-hidden={!visible}
      {...{ inert: visible ? undefined : '' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={cardRef} className="remote-modal modal-card" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        <ModalHeader
          icon={<Tv size={18} strokeWidth={1.7} />}
          active={isOn}
          title={label}
          subtitle={state ? (isOn ? t('common.on') : t('common.off')) : undefined}
          hint={toggleEntityId ?? undefined}
          onClose={onClose}
        />

        <div className="remote-body">
          {/* ── Power row ── */}
          <div className="remote-power-row">
            <button
              className={`remote-power-btn on${isOn ? ' active' : ''}${lastPressed === btn(buttons, '_on')?.entityId ? ' pressed' : ''}`}
              onClick={() => handlePower(true)}
              aria-label={t('modal.turnOn')}
              title={t('modal.turnOn')}
            >
              <span className="power-icon" aria-hidden="true">I</span>
            </button>
            <button
              className={`remote-power-btn off${!isOn ? ' active' : ''}${lastPressed === btn(buttons, '_off')?.entityId ? ' pressed' : ''}`}
              onClick={() => handlePower(false)}
              aria-label={t('modal.turnOff')}
              title={t('modal.turnOff')}
            >
              <span className="power-icon" aria-hidden="true">O</span>
            </button>
          </div>

          {/* ── Brightness row ── */}
          <div className="remote-brightness-row">
            {brightDown && (
              <button
                className={`remote-bright-btn${lastPressed === brightDown.entityId ? ' pressed' : ''}`}
                onClick={() => handlePress(brightDown.entityId)}
                aria-label={t('modal.brightnessDown')}
                title={t('modal.brightnessDown')}
              >
                <span className="bright-icon dim" aria-hidden="true">✦</span>
              </button>
            )}
            <div className="bright-gradient" />
            {brightUp && (
              <button
                className={`remote-bright-btn${lastPressed === brightUp.entityId ? ' pressed' : ''}`}
                onClick={() => handlePress(brightUp.entityId)}
                aria-label={t('modal.brightnessUp')}
                title={t('modal.brightnessUp')}
              >
                <span className="bright-icon" aria-hidden="true">✦</span>
              </button>
            )}
          </div>

          {/* ── 4×4 Scene grid ── */}
          <div className="remote-scene-grid">
            {SCENE_GRID.map((suffix, i) => {
              if (!suffix) return <div key={i} className="remote-scene-btn empty" />;
              const b = btn(buttons, suffix);
              if (!b) return <div key={i} className="remote-scene-btn empty" />;
              const icon = ICONS[suffix] ?? '';
              return (
                <button
                  key={b.entityId}
                  className={`remote-scene-btn${lastPressed === b.entityId ? ' pressed' : ''}`}
                  onClick={() => handlePress(b.entityId)}
                  title={b.label}
                >
                  <span className="scene-icon">{icon}</span>
                  <span className="scene-label">{b.label}</span>
                </button>
              );
            })}
          </div>

          {/* ── Color wheel ── */}
          <div className="remote-wheel-section">
            <div className="remote-wheel">
              <div className="wheel-ring" />
              {CW_COLORS.map(({ suffix, color, angle }) => {
                const b = btn(buttons, suffix);
                if (!b) return null;
                const rad = (angle - 90) * (Math.PI / 180);
                const r = 42; // % from center
                const x = 50 + r * Math.cos(rad);
                const y = 50 + r * Math.sin(rad);
                return (
                  <button
                    key={b.entityId}
                    className={`wheel-dot${lastPressed === b.entityId ? ' pressed' : ''}`}
                    style={{
                      background: color,
                      left: `${x}%`,
                      top: `${y}%`,
                    }}
                    onClick={() => handlePress(b.entityId)}
                    title={b.label}
                    aria-label={b.label}
                  />
                );
              })}
            </div>
            <div className="remote-mode-row">
              {rgbBtn && (
                <button
                  className={`remote-mode-btn${lastPressed === rgbBtn.entityId ? ' pressed' : ''}`}
                  onClick={() => handlePress(rgbBtn.entityId)}
                >
                  <span className="mode-dots">
                    <span style={{ background: '#ef4444' }} />
                    <span style={{ background: '#22c55e' }} />
                    <span style={{ background: '#3b82f6' }} />
                  </span>
                  RGB
                </button>
              )}
              {rgbwBtn && (
                <button
                  className={`remote-mode-btn${lastPressed === rgbwBtn.entityId ? ' pressed' : ''}`}
                  onClick={() => handlePress(rgbwBtn.entityId)}
                >
                  <span className="mode-dots">
                    <span style={{ background: '#ef4444' }} />
                    <span style={{ background: '#22c55e' }} />
                    <span style={{ background: '#3b82f6' }} />
                    <span style={{ background: '#ffffff', border: '1px solid #666' }} />
                  </span>
                  RGBW
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

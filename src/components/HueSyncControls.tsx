import { useRef, useState } from 'react';
import type { HAState } from '../types';
import type { HALike } from '../services/haWebSocket';
import { commandErrorText } from '../services/commandError';
import { useTranslation } from '../contexts/LanguageContext';
import { HUE_SYNC_AREA, HUE_SYNC_AREA_NAME, HUE_SYNC_MEMBERS, HUE_SYNC_SWITCH, hueSyncScenes } from '../services/hueSync';
import { activateHueSyncScene, commandHueSyncLights, HUE_SYNC_PRESETS, hueSyncZoneActive, hueSyncZoneBlocked, setHueSync } from '../services/hueSyncControls';

interface Props {
  states: Record<string, HAState>; connected: boolean;
  getConnection: () => HALike | null; getStates: () => Record<string, HAState>;
  onContinue: () => void;
}
export default function HueSyncControls({ states, connected, getConnection, getStates, onContinue }: Props) {
  const t = useTranslation();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [color, setColor] = useState('#ffb45f');
  const pending = useRef(false);
  const active = hueSyncZoneActive(states), blocked = hueSyncZoneBlocked(states);
  const reachable = HUE_SYNC_MEMBERS.filter(id => states[id] && !['unknown', 'unavailable'].includes(states[id].state)).length;
  const canSync = connected && ['on', 'off'].includes(states[HUE_SYNC_SWITCH]?.state ?? '') && states[HUE_SYNC_AREA]?.state === HUE_SYNC_AREA_NAME;
  const disabled = !connected || blocked || !reachable || busy;
  const run = async (action: (ha: HALike) => Promise<void>) => {
    if (pending.current) return;
    const ha = getConnection();
    if (!ha?.isConnected) { setError(t('popup.sync.error.haOffline')); return; }
    pending.current = true; setBusy(true); setError('');
    try { await action(ha); } catch (e) { setError(commandErrorText(e, t)); }
    finally { pending.current = false; setBusy(false); }
  };
  const command = (service: 'turn_on' | 'turn_off', data?: Record<string, unknown>) => void run(ha => commandHueSyncLights(ha, getStates, service, t, data));
  const scenes = hueSyncScenes(states);
  return <section className="hue-sync-controls" aria-label={t('popup.sync.title')}>
    <strong>{t('popup.sync.allLamps')}</strong>
    <p>{active ? t('popup.sync.active') : t('popup.sync.inactive')}</p>
    <div className="hue-sync-actions">
      <button disabled={!canSync || busy} onClick={() => void run(ha => setHueSync(ha, getStates, !active, t))}>{active ? t('popup.sync.stop') : t('popup.sync.start')}</button>
      {active && <button disabled={busy} onClick={onContinue}>{t('popup.sync.keepRunning')}</button>}
    </div>
    {!active && <>
      {blocked && <p>{t('popup.sync.blocked')}</p>}
      {!canSync && !blocked && <p>{t('popup.sync.chooseZone')}</p>}
      <div className="hue-sync-actions"><button disabled={disabled} onClick={() => command('turn_on')}>{t('popup.sync.allOn')}</button><button disabled={disabled} onClick={() => command('turn_off')}>{t('popup.sync.allOff')}</button></div>
      <span className="hue-sync-caption">{t('popup.sync.presets')}</span>
      <div className="hue-sync-presets">{HUE_SYNC_PRESETS.map(p => <button key={p.name} disabled={disabled} onClick={() => command('turn_on', { rgb_color: [...p.color], brightness: p.brightness })}>{t(`popup.sync.preset.${p.name}`)}</button>)}</div>
      <div className="light-quick-colors" aria-label={t('popup.sync.colour')}>
        {[['warm', '#ffb45f'], ['red', '#ff5050'], ['green', '#63de9a'], ['blue', '#709eff'], ['violet', '#c58aff']].map(([name, hex]) => <button key={hex} title={t(`popup.colour.${name}`)} aria-label={t('popup.sync.colourNamed', { name: t(`popup.colour.${name}`) })} style={{ background: hex }} disabled={disabled} onClick={() => { setColor(hex); command('turn_on', { rgb_color: [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) }); }} />)}
        <input type="color" aria-label={t('popup.sync.customColour')} value={color} disabled={disabled} onChange={e => { const hex = e.target.value; setColor(hex); command('turn_on', { rgb_color: [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) }); }} />
      </div>
      {!!scenes.length && <label className="hue-sync-scenes">{t('popup.sync.scenes')}<select aria-label={t('popup.sync.sceneLabel')} value="" disabled={disabled} onChange={e => { const id = e.target.value; if (id) void run(ha => activateHueSyncScene(ha, getStates, id, t)); }}><option value="">{t('popup.sync.chooseScene')}</option>{scenes.map(s => <option key={s.entity_id} value={s.entity_id}>{s.attributes.friendly_name ?? s.entity_id}</option>)}</select></label>}
      {reachable < HUE_SYNC_MEMBERS.length && <p>{t('popup.sync.reachable', { count: reachable, total: HUE_SYNC_MEMBERS.length })}</p>}
    </>}
    {busy && <p role="status">{t('popup.sync.applying')}</p>}
    {error && <p className="light-quick-error" role="alert">{error}</p>}
  </section>;
}

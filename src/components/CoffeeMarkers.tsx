import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Coffee, Pencil, X } from 'lucide-react';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { AppConfig, HAState } from '../types';
import { floorplanId } from '../babylon/FloorplanBindings';
import { setMarkerStyle, markerCenterToRef } from '../babylon/MarkerProjection';
import { useLatest, useMapMarkers, useMarkerPlacement } from './useMapMarkers';
import { coffeeState, coffeeProgram, COFFEE_CUP_WARMER_KEY } from '../services/coffeeState';
import { getActiveHAConnection, sendActiveCommand } from '../services/haWebSocket';
import { commandErrorText } from '../services/commandError';
import { useTranslation } from '../contexts/LanguageContext';
import './CoffeeMarkers.css';
import { useConfiguredEntityStates } from '../services/entityStateSignal';

export default function CoffeeMarkers({ scene, config, states, connected, open, onOpen, onAssign, onCommand }: {
  scene: Scene; config: AppConfig; states: Record<string, HAState>; connected: boolean;
  open: string | null; onOpen: (id: string | null) => void; onAssign: (id: string) => void;
  onCommand?: (domain: string, service: string, entityId: string, data?: Record<string, unknown>) => Promise<unknown>;
}) {
  useConfiguredEntityStates(config, o => Boolean(o.coffee));
  const t = useTranslation();
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const panel = useRef<HTMLElement>(null), pending = useRef(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [selected, setSelected] = useState(''), [now, setNow] = useState(Date.now());
  const objects = config.model?.floorplan?.objects.filter(o => o.coffee) ?? [];
  const current = objects.find(o => o.id === open);
  const value = current ? coffeeState(current, states, connected, t, now) : null;
  const anyRunning = objects.some(o => coffeeState(o, states, connected, t, now).running);
  const [warmerNote, setWarmerNote] = useState('');
  useEffect(() => { setError(''); setSelected(''); setWarmerNote(''); }, [open]);
  useEffect(() => {
    setNow(Date.now());
    if (!anyRunning) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [anyRunning]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node) && !Object.values(refs.current).some(el => el?.contains(event.target as Node))) onOpen(null);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onOpen(null); };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [onOpen]);
  const latest = useLatest({ states, connected });
  const markers = useMapMarkers(scene, () => objects.map(o => {
    const fallback = new Vector3(o.position.x, o.position.y, o.position.z).scale(config.model?.scale ?? 1);
    const meshes = scene.meshes.filter(m => floorplanId(m) === o.id && m.getTotalVertices() > 0);
    return {
      id: o.id, element: () => refs.current[o.id], occlude: false, display: 'flex',
      // Long press: power on / off, never while a program runs.
      primaryAction: o.entityId ? () => {
        const value = coffeeState(o, latest.current.states, latest.current.connected, t), ha = getActiveHAConnection();
        if (!value.canPower || value.inProgress || !ha?.isConnected) return false;
        void sendActiveCommand('switch', value.on ? 'turn_off' : 'turn_on', o.entityId);
        return true;
      } : undefined,
      stack: { group: 'coffee', width: 140, height: 72 },
      anchor: (out: Vector3) => markerCenterToRef(meshes, fallback, out),
    };
  }), [config]);
  useMarkerPlacement(scene, markers, open, ({ x, y }) => {
    const element = panel.current; if (!element) return;
    setMarkerStyle(element, 'left', `${Math.max(8, Math.min(window.innerWidth - element.offsetWidth - 8, x + 90))}px`);
    setMarkerStyle(element, 'top', `${Math.max(8, Math.min(window.innerHeight - element.offsetHeight - 8, y - 60))}px`);
  });

  const send = async (action: 'on' | 'off' | 'start' | 'stop' | 'warmerOn' | 'warmerOff') => {
    const ha = getActiveHAConnection();
    if (!current || !value || pending.current || (!onCommand && !ha?.isConnected)) return;
    const c = current.coffee!, warmer = action === 'warmerOn' || action === 'warmerOff' ? value.cupWarmer : null;
    if ((action === 'on' || action === 'off') && (!value.canPower || value.inProgress)) return;
    if (action === 'start' && (!value.canStart || !value.options.includes(selected))) return;
    if (action === 'stop' && !value.canStop) return;
    if ((action === 'warmerOn' || action === 'warmerOff') && !warmer?.canToggle) return;
    const domain = action === 'start' ? 'select' : action === 'stop' ? 'button' : 'switch';
    const service = action === 'start' ? 'select_option' : action === 'stop' ? 'press' : action === 'on' || action === 'warmerOn' ? 'turn_on' : 'turn_off';
    const entityId = action === 'start' ? c.activeProgramEntityId : action === 'stop' ? c.stopEntityId : warmer ? warmer.entityId : current.entityId;
    const data = action === 'start' ? { option: selected } : undefined;
    pending.current = true; setBusy(true); setError('');
    try {
      if (warmer && warmer.on === null) {
        // HA ignores services on the unavailable switch: set the Home Connect setting on the device directly.
        const setting = { key: COFFEE_CUP_WARMER_KEY, value: action === 'warmerOn' };
        if (onCommand) await onCommand('home_connect', 'change_setting', entityId, setting);
        else {
          const entry = await ha!.request({ type: 'config/entity_registry/get', entity_id: entityId }) as { device_id?: string } | undefined;
          if (!entry?.device_id) throw new Error(t('popup.coffee.cupWarmerMissing'));
          await ha!.request({ type: 'call_service', domain: 'home_connect', service: 'change_setting', service_data: { device_id: entry.device_id, ...setting } });
        }
        setWarmerNote(t(setting.value ? 'popup.coffee.cupWarmerOn' : 'popup.coffee.cupWarmerOff'));
      } else if (onCommand) await onCommand(domain, service, entityId, data);
      else await ha!.callService(domain, service, entityId, data);
    } catch (e) { setError(commandErrorText(e, t)); }
    finally { pending.current = false; setBusy(false); }
  };
  return <>{objects.map(o => {
    const state = coffeeState(o, states, connected, t, now);
    const time = state.remaining ? t(state.remainingEstimated ? 'popup.coffee.leftAbout' : 'popup.coffee.left', { time: state.remaining })
      : state.progress !== null ? t('popup.percent', { value: Math.round(state.progress) }) : state.running ? t('popup.coffee.starting') : '';
    return <button key={o.id} ref={el => { refs.current[o.id] = el; }}
      className={`coffee-marker ${state.running ? 'is-running' : ''} ${state.inProgress && !state.running ? 'needs-attention' : ''} ${state.alerts.length ? 'needs-service' : ''}`}
      title={[o.label, state.label, ...state.alerts].join(' · ')} aria-label={`${t('popup.control', { name: o.label })}${state.alerts.length ? ` · ${state.alerts.join(', ')}` : ''}`} aria-expanded={open === o.id} aria-haspopup="dialog"
      onClick={() => o.entityId ? onOpen(open === o.id ? null : o.id) : onAssign(o.id)}>
      <Coffee size={20}/>{!o.entityId && <span>+</span>}
      {state.alerts.length > 0 && <span className="coffee-alert-badge" aria-hidden="true">!</span>}
      {state.inProgress ? <span className="coffee-caption">{state.program || state.label}{time && <small>{time}</small>}</span>
        : state.alerts.length > 0 && <span className="coffee-caption coffee-caption-alert">{state.alerts.join(' · ')}</span>}
    </button>;
  })}{current && value && <section ref={panel} className="coffee-popup" role="dialog" aria-label={t('popup.control', { name: current.label })}>
    <header><Coffee size={20}/><strong>{current.label}</strong><button aria-label={t('popup.coffee.assign')} onClick={() => { onOpen(null); onAssign(current.id); }}><Pencil size={16}/></button><button aria-label={t('popup.coffee.close')} onClick={() => onOpen(null)}><X size={18}/></button></header>
    <small>Siemens TI9558X1DE · {current.room}</small>
    <p className={value.running ? 'coffee-running' : ''} role="status">{value.label}</p>
    {value.alerts.length > 0 && <ul className="coffee-alerts" role="alert">{value.alerts.map(alert => <li key={alert}><AlertTriangle size={15}/>{alert}</li>)}</ul>}
    {value.inProgress && <dl><dt>{t('popup.coffee.program')}</dt><dd>{value.program || t('popup.coffee.notReported')}</dd>
      <dt>{t('popup.timeLeft')}</dt><dd>{value.remaining ? value.remainingEstimated ? t('popup.coffee.about', { time: value.remaining }) : value.remaining : value.running ? t('popup.coffee.calculating') : t('popup.coffee.notReported')}</dd>
      {value.elapsed && <><dt>{t('popup.coffee.runningFor')}</dt><dd>{value.elapsed}</dd></>}
    </dl>}
    {value.progress !== null && <label className="coffee-progress">{t('popup.coffee.progress', { value: Math.round(value.progress) })}<progress max={100} value={value.progress}/></label>}
    <div className="coffee-actions"><button disabled={busy || !value.canPower || value.inProgress || value.on} onClick={() => void send('on')}>{t('modal.turnOn')}</button><button disabled={busy || !value.canPower || value.inProgress || !value.on} onClick={() => void send('off')}>{t('modal.turnOff')}</button></div>
    {value.cupWarmer && (value.cupWarmer.on !== null
      ? <label className="coffee-warmer">{t('popup.coffee.cupWarmer')}<input type="checkbox" role="switch" aria-label={t('popup.coffee.cupWarmer')} checked={value.cupWarmer.on}
        disabled={busy || !value.cupWarmer.canToggle} onChange={() => void send(value.cupWarmer!.on ? 'warmerOff' : 'warmerOn')}/></label>
      : <div className="coffee-warmer"><span>{t('popup.coffee.cupWarmer')}</span><div className="coffee-warmer-buttons">
        <button disabled={busy || !value.cupWarmer.canToggle} onClick={() => void send('warmerOn')}>{t('popup.on')}</button>
        <button disabled={busy || !value.cupWarmer.canToggle} onClick={() => void send('warmerOff')}>{t('common.off')}</button></div>
        <small>{warmerNote || t('popup.coffee.cupWarmerUnknown')}</small></div>)}
    {!value.inProgress && <><label className="coffee-program">{t('popup.coffee.drinkLabel')}<select aria-label={t('popup.coffee.programLabel')} value={value.options.includes(selected) ? selected : ''} disabled={busy || !value.available || !value.options.length} onChange={e => setSelected(e.target.value)}>
      <option value="">{t('popup.chooseProgram')}</option>{value.options.map(option => <option key={option} value={option}>{coffeeProgram(option, t)}</option>)}
    </select></label><button className="coffee-start" disabled={busy || !value.canStart || !value.options.includes(selected)} onClick={() => void send('start')}>{t('popup.coffee.start')}</button>
    {value.startHint && <p className="coffee-hint">{value.startHint}</p>}</>}
    {value.inProgress && <button className="coffee-stop" disabled={busy || !value.canStop} onClick={() => void send('stop')}>{t('popup.coffee.stop')}</button>}
    {busy && <p role="status">{t('popup.sending')}</p>}{error && <p role="alert">{error}</p>}
  </section>}</>;
}

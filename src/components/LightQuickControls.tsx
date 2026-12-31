import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Power, X, SlidersHorizontal, Pencil, LockKeyhole } from 'lucide-react';
import type { HAState } from '../types';
import { useTranslation } from '../contexts/LanguageContext';
import './LightQuickControls.css';

interface Props {
  label: string; state: HAState | null; connected: boolean;
  anchor: { x: number; y: number; pinned: boolean };
  onClose: () => void; onPin: () => void; onEnter: () => void; onLeave: () => void; onMore: () => void;
  onCommand: (service: string, data?: Record<string, unknown>) => Promise<void>;
  onEdit?: () => void;
  children?: ReactNode;
  syncLocked?: boolean;
  syncControls?: ReactNode;
  hideColors?: boolean;
  hideTemperature?: boolean;
}

export default function LightQuickControls({ label, state, connected, anchor, onClose, onPin, onEnter, onLeave, onMore, onCommand, onEdit, children, hideColors, hideTemperature, syncLocked = false, syncControls }: Props) {
  const t = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const [position,setPosition] = useState({left:anchor.x+16,top:anchor.y+16});
  const [level,setLevel] = useState(100), [kelvin,setKelvin] = useState(3000);
  const [color,setColor] = useState('#ffbb66'), [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const editing = useRef(false);
  const pending = useRef(false);
  // A touch screen has no Escape key.
  const [mouse] = useState(() => matchMedia('(any-pointer: fine)').matches);
  const a = state?.attributes;
  const modes = a?.supported_color_modes ?? (a?.color_mode ? [a.color_mode] : []);
  const dim = modes.length ? modes.some(m=>!['onoff','unknown'].includes(m)) : typeof a?.brightness === 'number';
  const rgb = modes.some(m=>['rgb','rgbw','rgbww','hs','xy'].includes(m)) || (!modes.length && !!a?.rgb_color);
  const temp = modes.includes('color_temp') || (!modes.length && !!a?.color_temp_kelvin);
  const available = connected && !!state && !['unavailable','unknown'].includes(state.state);
  const min = a?.min_color_temp_kelvin ?? 2000, max = a?.max_color_temp_kelvin ?? 6500;
  useEffect(()=>{
    if(editing.current) return;
    // A lamp that is off reports no level. At 100 % a tap for full brightness would change nothing and send nothing.
    setLevel(state?.state==='off' ? 0 : Math.round((a?.brightness ?? 255)/255*100));
    setKelvin(a?.color_temp_kelvin ?? 3000);
    if(a?.rgb_color) setColor('#'+a.rgb_color.map(c=>Math.round(c).toString(16).padStart(2,'0')).join(''));
  },[state]);
  useLayoutEffect(()=>{
    const place=()=>{
      const box=root.current?.getBoundingClientRect(); if(!box) return;
      const left=anchor.x+box.width+24>window.innerWidth ? anchor.x-box.width-16 : anchor.x+16;
      setPosition({left:Math.max(8,Math.min(left,window.innerWidth-box.width-8)),top:Math.max(8,Math.min(anchor.y-28,window.innerHeight-box.height-8))});
    };
    place(); const observer=new ResizeObserver(place); if(root.current) observer.observe(root.current);
    window.addEventListener('resize',place);
    return ()=>{observer.disconnect();window.removeEventListener('resize',place);};
  },[anchor.x,anchor.y]);
  useEffect(()=>{
    const down=(e:PointerEvent)=>{if(root.current && !root.current.contains(e.target as Node)) onClose();};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape') {e.stopPropagation();onClose();}};
    document.addEventListener('pointerdown',down); document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('pointerdown',down);document.removeEventListener('keydown',key);};
  },[onClose]);
  useEffect(()=>{if(anchor.pinned && !root.current?.contains(document.activeElement)) root.current?.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true});},[anchor.pinned]);
  const send=async(service:string,data?:Record<string,unknown>)=>{
    if(syncLocked || !available || pending.current) return; pending.current=true;editing.current=false;setBusy(true);setError('');
    try {await onCommand(service,data);} catch {setError(t('modal.commandFailed'));}
    finally {pending.current=false;setBusy(false);editing.current=false;}
  };
  const commitLevel=()=>{if(editing.current) void send(level===0?'turn_off':'turn_on',level===0?undefined:{brightness:Math.round(level/100*255)});};
  const commitTemp=()=>{if(editing.current) void send('turn_on',{color_temp_kelvin:kelvin});};
  const setRgb=(value:string)=>{setColor(value);void send('turn_on',{rgb_color:[1,3,5].map(i=>parseInt(value.slice(i,i+2),16))});};
  return <div ref={root} className="light-quick" style={position} role="dialog" aria-label={t('popup.lamp.title',{name:label})} onPointerEnter={onEnter} onPointerLeave={onLeave} onPointerDown={e=>{e.stopPropagation();onPin();}} onWheel={e=>e.stopPropagation()}>
    <header><div><strong title={label}>{label}</strong><small>{!connected?t('popup.notConnected'):!available?t('modal.unavailable'):syncLocked?t('popup.lamp.onSync'):state?.state==='on'?dim?t('popup.onLevel',{level}):t('popup.lamp.onPlain'):t('common.off')}</small></div>
      {onEdit && <button className="light-quick-icon" aria-label={t('popup.lamp.edit')} title={t('popup.editAssignment')} onClick={onEdit}><Pencil size={15}/></button>}
      <button className="light-quick-icon" data-action="close" aria-label={t('popup.lamp.close')} onClick={onClose}><X size={16}/></button></header>
    {syncControls}
    {syncLocked ? <p className="light-quick-sync" role="status"><LockKeyhole size={16}/><span>{t('popup.lamp.syncLocked')}</span></p> : <>
    <button className={`light-quick-power ${state?.state==='on'?'is-on':''}`} disabled={!available||busy} aria-label={state?.state==='on'?t('popup.lamp.turnOff'):t('popup.lamp.turnOn')} onClick={()=>void send(state?.state==='on'?'turn_off':'turn_on')}><Power size={16}/>{state?.state==='on'?t('modal.turnOff'):t('modal.turnOn')}</button>
    {children}
    {dim && <label className="light-quick-slider"><span>{t('modal.brightness')} <output>{t('popup.percent',{value:level})}</output></span><input data-action="brightness" aria-label={t('modal.brightness')} type="range" min="0" max="100" value={level} disabled={!available||busy} onChange={e=>{editing.current=true;setLevel(Number(e.target.value));}} onPointerUp={commitLevel} onKeyUp={commitLevel} onBlur={commitLevel}/></label>}
    {temp && !hideTemperature && <label className="light-quick-slider"><span>{t('popup.lamp.whiteTemperature')} <output>{kelvin} K</output></span><input className="light-quick-temp" aria-label={t('popup.lamp.whiteTemperature')} type="range" min={min} max={max} step="50" value={kelvin} disabled={!available||busy} onChange={e=>{editing.current=true;setKelvin(Number(e.target.value));}} onPointerUp={commitTemp} onKeyUp={commitTemp} onBlur={commitTemp}/></label>}
    {rgb && !hideColors && <div className="light-quick-colors" aria-label={t('popup.lamp.colour')}>{[['warm','#ffbb66'],['red','#ff5050'],['green','#63de9a'],['blue','#709eff'],['violet','#c58aff']].map(([name,hex])=><button key={hex} data-swatch={name} aria-label={t('popup.lamp.colourNamed',{name:t(`popup.colour.${name}`)})} title={t(`popup.colour.${name}`)} disabled={!available||busy} style={{background:hex}} onClick={()=>setRgb(hex)}/>)}<input aria-label={t('popup.lamp.customColour')} title={t('popup.lamp.customColour')} type="color" value={color} disabled={!available||busy} onChange={e=>setRgb(e.target.value)}/></div>}
    </>}
    {error && <p className="light-quick-error" role="alert">{error}</p>}
    <footer><span>{busy?t('popup.lamp.sending'):!anchor.pinned?t('popup.lamp.clickToPin'):mouse?t('popup.lamp.escToClose'):t('popup.lamp.tapOutside')}</span><button disabled={syncLocked} aria-label={t('popup.lamp.moreOptions')} onClick={onMore}><SlidersHorizontal size={14}/>{t('popup.lamp.more')}</button></footer>
  </div>;
}

import { setMarkerStyle } from '../babylon/MarkerProjection';
import { useMapMarkers, useMarkerPlacement } from './useMapMarkers';
import {useEffect,useRef,useState} from 'react';
import {WashingMachine,Pencil,X} from 'lucide-react';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type {AppConfig,HAState} from '../types';
import {applianceRunning,applianceRemaining} from '../babylon/ApplianceAnimation';
import {floorplanId} from '../babylon/FloorplanBindings';
import { useTranslation } from '../contexts/LanguageContext';
import './ApplianceMarkers.css';
import { useConfiguredEntityStates } from '../services/entityStateSignal';
import { sendActiveCommand } from '../services/haWebSocket';
import ApplianceControls from './ApplianceControls';

export function applianceDetail(state?:HAState):string {
 if(!state||['unknown','unavailable'].includes(state.state))return '';
 const unit=String(state.attributes.unit_of_measurement??'');
 return `${state.state.replace(/_/g,' ')}${unit?' '+unit:''}`;
}
export default function ApplianceMarkers({scene,config,states,connected,onAssign}:{scene:Scene;config:AppConfig;states:Record<string,HAState>;connected:boolean;onAssign:(id:string)=>void}){
  useConfiguredEntityStates(config, object => !!object.appliance);
 const t=useTranslation();
 const refs=useRef<Record<string,HTMLButtonElement|null>>({});
 const popup=useRef<HTMLElement|null>(null);
 const [open,setOpen]=useState<string|null>(null);
 const objects=config.model?.floorplan?.objects.filter(o=>o.appliance)??[];
 useEffect(()=>{
  const outside=(e:PointerEvent)=>{if(!popup.current?.contains(e.target as Node)&&!Object.values(refs.current).some(el=>el?.contains(e.target as Node)))setOpen(null);};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(null);};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[]);
 // Washer and dryer remain accessible through walls and furniture.
 const markers=useMapMarkers(scene,()=>objects.map(o=>{
  const mesh=scene.meshes.find(m=>floorplanId(m)===o.id&&m.getTotalVertices()>0);
  const fallback=new Vector3(o.position.x,o.position.y,o.position.z).scale(config.model?.scale??1);
  return {id:o.id,element:()=>refs.current[o.id],display:'flex',stack:{group:'appliance',width:32,height:32},
   anchor:(out:Vector3)=>out.copyFrom(mesh?.getBoundingInfo().boundingBox.centerWorld??fallback)};
 }),[config]);
 useMarkerPlacement(scene,markers,open,({x,y})=>{
  const panel=popup.current;if(!panel)return;
  setMarkerStyle(panel,'left',`${Math.max(8,Math.min(window.innerWidth-panel.offsetWidth-8,x+24))}px`);
  setMarkerStyle(panel,'top',`${Math.max(8,Math.min(window.innerHeight-panel.offsetHeight-8,y-panel.offsetHeight/2))}px`);
 });
 return <>{objects.map(o=>{
  const a=o.appliance!,running=connected&&applianceRunning(a,states[o.entityId]);
  const rest=connected?applianceRemaining(states[a.remainingEntityId??'']):'';
  const remainingLabel=running&&rest?`${t('popup.timeLeft')}: ${rest}`:'';
  const program=connected?applianceDetail(states[a.programEntityId??'']):'';
  const ready=connected&&states[o.entityId]?.state==='off';
  // Kept by HA until the door opens or the machine is switched off; the popup can acknowledge a helper.
  const finished=connected&&!running&&!!a.finishedEntityId&&states[a.finishedEntityId]?.state==='on';
  const status=t(!o.entityId?'popup.unassigned':!connected?'popup.notConnected':running?'popup.running':finished?'popup.appliance.unload':ready?'popup.appliance.readyOrOff':'popup.appliance.noSignal');
  return <div key={o.id}>
   <button className={`appliance-marker ${running?'is-running':finished?'is-finished':ready?'is-ready':'is-unknown'} ${open===o.id?'is-open':''}`} ref={el=>{refs.current[o.id]=el;}} onClick={()=>setOpen(open===o.id?null:o.id)} aria-label={`${t('popup.appliance.show',{name:o.label})}${remainingLabel?` · ${remainingLabel}`:''}`} aria-expanded={open===o.id} aria-haspopup="dialog" title={`${o.label} · ${status}${remainingLabel?` · ${remainingLabel}`:''}`}>
    <WashingMachine size={18}/>{!o.entityId&&<span className="appliance-plus">+</span>}{finished&&<span className="appliance-finished-label">{t('popup.finished')}</span>}
    {remainingLabel&&<span className="appliance-remaining-label">{rest}</span>}
   </button>
   {open===o.id&&<section className="appliance-popup" ref={popup} role="dialog" aria-label={o.label}>
    <header><WashingMachine size={18}/><strong>{o.label}</strong><button aria-label={t('popup.editAssignment')} title={t('popup.editAssignment')} onClick={()=>{setOpen(null);onAssign(o.id);}}><Pencil size={15}/></button><button aria-label={t('popup.appliance.close')} onClick={()=>setOpen(null)}><X size={17}/></button></header>
    <div className={`appliance-status ${running?'is-running':finished?'is-finished':''}`}><span/>{status}</div>
    <dl><dt>{t('popup.room')}</dt><dd>{o.room||'–'}</dd>
     {a.remainingEntityId&&<><dt>{t('popup.timeLeft')}</dt><dd>{rest||t('modal.unavailable')}</dd></>}
     {a.programEntityId&&<><dt>{t('popup.appliance.washProgram')}</dt><dd>{program||t('modal.unavailable')}</dd></>}
    </dl>
    {a.kind === 'washer' && <ApplianceControls key={o.id} appliance={a} entityId={o.entityId} states={states} connected={connected} running={running} />}
    {finished&&a.finishedEntityId!.startsWith('input_boolean.')&&<button className="appliance-assign" onClick={()=>{void sendActiveCommand('input_boolean','turn_off',a.finishedEntityId!);setOpen(null);}}>{t('popup.appliance.unloaded')}</button>}
    {!o.entityId&&<button className="appliance-assign" onClick={()=>{setOpen(null);onAssign(o.id);}}>{t('popup.appliance.assignSensor')}</button>}
    <details><summary>{t('popup.appliance.entities')}</summary><p>{o.entityId||t('popup.notAssigned')}</p>{a.remainingEntityId&&<p>{a.remainingEntityId}</p>}{a.programEntityId&&<p>{a.programEntityId}</p>}{a.finishedEntityId&&<p>{a.finishedEntityId}</p>}</details>
   </section>}
  </div>;
 })}</>;
}

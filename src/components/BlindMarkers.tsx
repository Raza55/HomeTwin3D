import { markerCenterToRef } from '../babylon/MarkerProjection';
import { useLatest, useMapMarkers } from './useMapMarkers';
import { getActiveHAConnection, sendActiveCommand } from '../services/haWebSocket';
import { coverLongPressService } from '../services/coverLongPress';
import {useRef} from 'react';
import {Blinds} from 'lucide-react';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type {BlindMeshMap} from '../babylon/BlindMeshFactory';
import type {AppConfig,HAState} from '../types';
import {floorplanId} from '../babylon/FloorplanBindings';
import { useTranslation } from '../contexts/LanguageContext';
import './LightClusterControls.css';
import './BlindQuickControls.css';
import { useEntityStatesVersion } from '../services/entityStateSignal';
export default function BlindMarkers({scene,meshes,config,states,onAssign,onOpen}:{scene:Scene;meshes:BlindMeshMap;config:AppConfig;states:Record<string,HAState>;onAssign:(id:string)=>void;onOpen:(id:string,x?:number,y?:number)=>void}){
  useEntityStatesVersion(Object.keys(meshes));
 const t=useTranslation();
 const buttons=useRef<Record<string,HTMLButtonElement|null>>({});
 const free=(config.model?.floorplan?.objects??[]).filter(o=>o.domain==='cover'&&!o.entityId);
 const latestStates=useLatest(states);
 // Long press: stop a moving blind, open a closed one, otherwise close.
 const toggleBlind=(id:string)=>{
  const ha=getActiveHAConnection(),service=coverLongPressService(latestStates.current[id]);
  if(!ha?.isConnected||!service)return false;
  void sendActiveCommand('cover',service,id);
  return true;
 };
 useMapMarkers(scene,()=>[
  ...Object.entries(meshes).map(([id,entry])=>({id,element:()=>buttons.current[id],occlude:true,display:'grid',primaryAction:()=>toggleBlind(id),anchor:(out:Vector3)=>out.copyFrom(entry.frame.getAbsolutePosition())})),
  ...free.map(o=>{
   const parts=scene.meshes.filter(m=>floorplanId(m)===o.id&&m.getTotalVertices()>0),fallback=new Vector3(o.position.x,o.position.y,o.position.z).scale(config.model?.scale??1);
   return {id:o.id,element:()=>buttons.current[o.id],occlude:true,display:'grid',anchor:(out:Vector3)=>markerCenterToRef(parts,fallback,out)};
  }),
 ],[meshes,config]);
 return <>{Object.entries(meshes).map(([id,e])=>{const label=states[id]?.attributes.friendly_name||e.config.label;return <button key={id} ref={el=>{buttons.current[id]=el;}} className="cluster-map-marker blind-map-marker" aria-label={t('popup.blind.markerControl',{name:label})} title={t('popup.blind.marker',{name:label})} onClick={ev=>{ev.stopPropagation();const r=ev.currentTarget.getBoundingClientRect();onOpen(e.config.id,r.left+r.width/2,r.top+r.height/2);}}><Blinds size={18}/><span className="blind-marker-caption">{label}</span></button>;})}{free.map(o=><button key={o.id} ref={el=>{buttons.current[o.id]=el;}} className="cluster-map-marker blind-map-marker blind-marker-unassigned" aria-label={t('popup.blind.markerAssign',{name:o.label})} title={t('popup.blind.markerUnassigned',{name:o.label})} onClick={()=>onAssign(o.id)}><Blinds size={18}/><span className="blind-marker-plus" aria-hidden="true">+</span><span className="blind-marker-caption">{t('popup.blind.captionAssign',{name:o.label})}</span></button>)}</>;
}

// v112 living room, Christmas: applies xmas-v112.py (.qa/xmas-v112.json) to the optimized v111 GLB.
// The bean bag is batched furniture: only triangles entirely inside its old bounds move, and no moved
// vertex may be shared with a triangle outside them (as in living-v103.mjs). The fir, its decoration
// and the three string lights come from .qa/xmas-v112-part.glb; each string's bulbs are one node with
// ha_id and get a manifest entry (light, no entity: it is assigned in the app).
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Matrix,Quaternion,Vector3} from '@babylonjs/core';
import {readGlb,writeGlb,accessorBytes,optimizeGlb} from './optimize-glb.mjs';
const [input='../blender/Wohnung_v111_3Dash_Schreibtisch.glb',output='../blender/Wohnung_v112_3Dash_Weihnachten.glb']=process.argv.slice(2);
assert(input.endsWith('Wohnung_v111_3Dash_Schreibtisch.glb'),'v111 GLB expected');
const spec=JSON.parse(fs.readFileSync('.qa/xmas-v112.json','utf8'));
const base=readGlb(fs.readFileSync(input)),part=readGlb(fs.readFileSync('.qa/xmas-v112-part.glb'));
const d=base.json,p=part.json,bin=base.bin,scene=d.scenes[d.scene??0];
const parents=new Map();d.nodes.forEach((n,i)=>(n.children??[]).forEach(c=>parents.set(c,i)));
const local=i=>{const n=d.nodes[i];return n.matrix?Matrix.FromArray(n.matrix):Matrix.Compose(Vector3.FromArray(n.scale??[1,1,1]),Quaternion.FromArray(n.rotation??[0,0,0,1]),Vector3.FromArray(n.translation??[0,0,0]));};
const world=i=>parents.has(i)?local(i).multiply(world(parents.get(i))):local(i);
const g=([x,y,z])=>new Vector3(x,z,-y);
const chunks=[bin];let length=bin.length;
function append(data,target){const pad=(4-length%4)%4;if(pad){chunks.push(Buffer.alloc(pad));length+=pad;}const view=d.bufferViews.push({buffer:0,byteOffset:length,byteLength:data.length,target})-1;chunks.push(data);length+=data.length;return view;}
const meshUsers=new Map();d.nodes.forEach(n=>n.mesh!==undefined&&meshUsers.set(n.mesh,(meshUsers.get(n.mesh)??0)+1));
const positionUsers=new Map();d.meshes.forEach(m=>m.primitives.forEach(q=>positionUsers.set(q.attributes.POSITION,(positionUsers.get(q.attributes.POSITION)??0)+1)));
const report=[];
for(const group of spec.groups){
 const a=g(group.lo),b=g(group.hi),EPS=.002;
 const lo=Vector3.Minimize(a,b).subtractFromFloats(EPS,EPS,EPS),hi=Vector3.Maximize(a,b).addInPlaceFromFloats(EPS,EPS,EPS);
 const delta=g(group.delta);let moved=0;const nodes=[];
 for(let ni=0;ni<d.nodes.length;ni++){
  const n=d.nodes[ni],x=n.extras??{};
  if(n.mesh===undefined||x.ha_id||x.ha_door||x.ha_room_door||x.ha_appliance)continue;
  const m=world(ni),inv=m.clone().invert(),localDelta=Vector3.TransformNormal(delta,inv).asArray();
  const mesh=d.meshes[n.mesh];let changed=false;
  const primitives=mesh.primitives.map(q=>{
   if(q.indices===undefined||(q.mode??4)!==4)return q;
   const acc=d.accessors[q.attributes.POSITION];
   // Quick reject by the transformed accessor box.
   const c=[];for(const X of [acc.min[0],acc.max[0]])for(const Y of [acc.min[1],acc.max[1]])for(const Z of [acc.min[2],acc.max[2]])c.push(Vector3.TransformCoordinates(new Vector3(X,Y,Z),m));
   const cl=c.reduce((s,v)=>Vector3.Minimize(s,v)),ch=c.reduce((s,v)=>Vector3.Maximize(s,v));
   if(ch.x<lo.x||cl.x>hi.x||ch.y<lo.y||cl.y>hi.y||ch.z<lo.z||cl.z>hi.z)return q;
   const pos=accessorBytes(d,bin,q.attributes.POSITION),idx=accessorBytes(d,bin,q.indices);
   const read=i=>idx.width===2?idx.data.readUInt16LE(i*2):idx.width===4?idx.data.readUInt32LE(i*4):idx.data[i];
   const inside=new Uint8Array(pos.accessor.count);
   for(let i=0;i<inside.length;i++){const v=Vector3.TransformCoordinates(new Vector3(pos.data.readFloatLE(i*12),pos.data.readFloatLE(i*12+4),pos.data.readFloatLE(i*12+8)),m);inside[i]=v.x>=lo.x&&v.x<=hi.x&&v.y>=lo.y&&v.y<=hi.y&&v.z>=lo.z&&v.z<=hi.z?1:0;}
   const move=new Uint8Array(inside.length),outside=new Uint8Array(inside.length);
   for(let t=0;t<idx.accessor.count;t+=3){const k=[read(t),read(t+1),read(t+2)];if(k.every(i=>inside[i]))k.forEach(i=>move[i]=1);else k.forEach(i=>outside[i]=1);}
   let count=0;for(let i=0;i<move.length;i++)if(move[i]){assert(!outside[i],`${group.prefix}: shared vertex in ${n.name}`);count++;}
   if(!count)return q;
   assert.equal(positionUsers.get(q.attributes.POSITION),1,`${n.name}: POSITION accessor shared`);
   const out=Buffer.from(pos.data.subarray(0,pos.accessor.count*12)),mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];
   for(let i=0;i<pos.accessor.count;i++)for(let k=0;k<3;k++){if(move[i])out.writeFloatLE(out.readFloatLE(i*12+k*4)+localDelta[k],i*12+k*4);const v=out.readFloatLE(i*12+k*4);mn[k]=Math.min(mn[k],v);mx[k]=Math.max(mx[k],v);}
   const {byteStride,...rest}=pos.accessor;
   moved+=count;changed=true;
   return {...q,attributes:{...q.attributes,POSITION:d.accessors.push({...rest,bufferView:append(out,34962),byteOffset:0,min:mn,max:mx})-1}};
  });
  if(!changed)continue;
  if(meshUsers.get(n.mesh)>1)n.mesh=d.meshes.push({...structuredClone(mesh),primitives})-1;else mesh.primitives=primitives;
  nodes.push(n.name);
 }
 assert(moved>0,group.prefix+': nothing moved');
 report.push({group:group.prefix,vertices:moved,nodes});
}
// Append the new objects: buffer behind ours, materials merged by name.
assert(!p.textures?.length&&!p.animations?.length&&!p.skins?.length);
{const pad=(4-length%4)%4;if(pad){chunks.push(Buffer.alloc(pad));length+=pad;}}
const offset=length,mats=p.materials.map(m=>{let i=d.materials.findIndex(x=>x.name===m.name);if(i<0)i=d.materials.push(m)-1;return i;});
for(const e of p.extensionsUsed??[])if(!(d.extensionsUsed??=[]).includes(e))d.extensionsUsed.push(e);
const vo=d.bufferViews.length,ao=d.accessors.length,mo=d.meshes.length;
d.bufferViews.push(...p.bufferViews.map(v=>({...v,buffer:0,byteOffset:offset+(v.byteOffset??0)})));
d.accessors.push(...p.accessors.map(a=>({...a,bufferView:a.bufferView+vo})));
d.meshes.push(...p.meshes.map(m=>({...m,primitives:m.primitives.map(q=>({...q,indices:q.indices+ao,material:mats[q.material],attributes:Object.fromEntries(Object.entries(q.attributes).map(([k,v])=>[k,v+ao]))}))})));
const added=[],haNodes=new Map();
for(const n of p.nodes){
 assert(!n.children?.length);
 const name=n.name.replace(/\.\d+$/,''),light=spec.lights.find(l=>l.name===name);
 const node={...n,mesh:n.mesh+mo};
 if(light){assert.equal(n.extras?.ha_id,light.id,name+': ha_id');node.extras={ha_id:light.id};haNodes.set(light.id,name);}else delete node.extras;
 scene.nodes.push(d.nodes.push(node)-1);added.push(name);
}
assert.deepEqual([...added].sort(),spec.new.map(o=>o.name).sort());
assert.equal(haNodes.size,spec.lights.length,'one node per string light');
chunks.push(part.bin);length+=part.bin.length;d.buffers[0].byteLength=length;
// Manifest: one light per string, positions and emitters in app coordinates (from the Blender script).
const manifest=JSON.parse(scene.extras['3dash_manifest']);
for(const l of spec.lights){
 assert(!manifest.objects.some(o=>o.id===l.id),l.name+': id already used');
 manifest.objects.push({id:l.id,label:l.label,domain:'light',entityId:'',room:l.room,position:l.position,size:l.size,rotationY:0,lightType:l.lightType,emitters:l.emitters});
}
manifest.source='Wohnung_v112_3Dash_Weihnachten.blend';scene.extras['3dash_manifest']=JSON.stringify(manifest);
const bytes=optimizeGlb(writeGlb(d,Buffer.concat(chunks))).bytes;
fs.writeFileSync(output,bytes,{flag:'wx'});fs.writeFileSync('.qa/xmas-v112.glb',bytes);
console.log(JSON.stringify({report,added,addedTriangles:spec.new.reduce((s,o)=>s+o.triangles,0),lights:spec.lights.map(l=>`${l.label}:${l.bulbs}`),objects:manifest.objects.length,bytes:bytes.length}));

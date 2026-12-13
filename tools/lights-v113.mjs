// v113 living room: applies lights-v113.py (.qa/lights-v113.json) to the optimized v112 GLB.
// The bean bag moves as in xmas-v112.mjs (only triangles entirely inside its old bounds, no shared
// vertices). Every bulb of the three string lights grows about its own centre, and the LED material
// gets its dark base colour. No nodes are added, the manifest only gets the new source name.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Matrix,Quaternion,Vector3} from '@babylonjs/core';
import {readGlb,writeGlb,accessorBytes,optimizeGlb} from './optimize-glb.mjs';
const [input='../blender/Wohnung_v112_3Dash_Weihnachten.glb',output='../blender/Wohnung_v113_3Dash_Lichterketten.glb']=process.argv.slice(2);
assert(input.endsWith('Wohnung_v112_3Dash_Weihnachten.glb'),'v112 GLB expected');
const spec=JSON.parse(fs.readFileSync('.qa/lights-v113.json','utf8'));
const base=readGlb(fs.readFileSync(input));
const d=base.json,bin=base.bin,scene=d.scenes[d.scene??0];
const parents=new Map();d.nodes.forEach((n,i)=>(n.children??[]).forEach(c=>parents.set(c,i)));
const local=i=>{const n=d.nodes[i];return n.matrix?Matrix.FromArray(n.matrix):Matrix.Compose(Vector3.FromArray(n.scale??[1,1,1]),Quaternion.FromArray(n.rotation??[0,0,0,1]),Vector3.FromArray(n.translation??[0,0,0]));};
const world=i=>parents.has(i)?local(i).multiply(world(parents.get(i))):local(i);
const g=([x,y,z])=>new Vector3(x,z,-y);
const chunks=[bin];let length=bin.length;
function append(data,target){const pad=(4-length%4)%4;if(pad){chunks.push(Buffer.alloc(pad));length+=pad;}const view=d.bufferViews.push({buffer:0,byteOffset:length,byteLength:data.length,target})-1;chunks.push(data);length+=data.length;return view;}
const meshUsers=new Map();d.nodes.forEach(n=>n.mesh!==undefined&&meshUsers.set(n.mesh,(meshUsers.get(n.mesh)??0)+1));
const positionUsers=new Map();d.meshes.forEach(m=>m.primitives.forEach(q=>positionUsers.set(q.attributes.POSITION,(positionUsers.get(q.attributes.POSITION)??0)+1)));
const reader=idx=>i=>idx.width===2?idx.data.readUInt16LE(i*2):idx.width===4?idx.data.readUInt32LE(i*4):idx.data[i];
function replacePositions(q,pos,out){
 const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<pos.accessor.count;i++)for(let k=0;k<3;k++){const v=out.readFloatLE(i*12+k*4);mn[k]=Math.min(mn[k],v);mx[k]=Math.max(mx[k],v);}
 const {byteStride,...rest}=pos.accessor;
 return {...q,attributes:{...q.attributes,POSITION:d.accessors.push({...rest,bufferView:append(out,34962),byteOffset:0,min:mn,max:mx})-1}};
}
const report=[];
// 1. Bean bag.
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
   const c=[];for(const X of [acc.min[0],acc.max[0]])for(const Y of [acc.min[1],acc.max[1]])for(const Z of [acc.min[2],acc.max[2]])c.push(Vector3.TransformCoordinates(new Vector3(X,Y,Z),m));
   const cl=c.reduce((s,v)=>Vector3.Minimize(s,v)),ch=c.reduce((s,v)=>Vector3.Maximize(s,v));
   if(ch.x<lo.x||cl.x>hi.x||ch.y<lo.y||cl.y>hi.y||ch.z<lo.z||cl.z>hi.z)return q;
   const pos=accessorBytes(d,bin,q.attributes.POSITION),idx=accessorBytes(d,bin,q.indices),read=reader(idx);
   const inside=new Uint8Array(pos.accessor.count);
   for(let i=0;i<inside.length;i++){const v=Vector3.TransformCoordinates(new Vector3(pos.data.readFloatLE(i*12),pos.data.readFloatLE(i*12+4),pos.data.readFloatLE(i*12+8)),m);inside[i]=v.x>=lo.x&&v.x<=hi.x&&v.y>=lo.y&&v.y<=hi.y&&v.z>=lo.z&&v.z<=hi.z?1:0;}
   const move=new Uint8Array(inside.length),outside=new Uint8Array(inside.length);
   for(let t=0;t<idx.accessor.count;t+=3){const k=[read(t),read(t+1),read(t+2)];if(k.every(i=>inside[i]))k.forEach(i=>move[i]=1);else k.forEach(i=>outside[i]=1);}
   let count=0;for(let i=0;i<move.length;i++)if(move[i]){assert(!outside[i],`${group.prefix}: shared vertex in ${n.name}`);count++;}
   if(!count)return q;
   assert.equal(positionUsers.get(q.attributes.POSITION),1,`${n.name}: POSITION accessor shared`);
   const out=Buffer.from(pos.data.subarray(0,pos.accessor.count*12));
   for(let i=0;i<pos.accessor.count;i++)if(move[i])for(let k=0;k<3;k++)out.writeFloatLE(out.readFloatLE(i*12+k*4)+localDelta[k],i*12+k*4);
   moved+=count;changed=true;
   return replacePositions(q,pos,out);
  });
  if(!changed)continue;
  if(meshUsers.get(n.mesh)>1)n.mesh=d.meshes.push({...structuredClone(mesh),primitives})-1;else mesh.primitives=primitives;
  nodes.push(n.name);
 }
 assert(moved>0,group.prefix+': nothing moved');
 report.push({group:group.prefix,vertices:moved,nodes});
}
// 2. Bulbs: connected components (by index and by equal position) scale about their centre.
for(const item of spec.lights){
 const n=d.nodes.find(x=>x.extras?.ha_id===item.id);assert(n?.mesh!==undefined,item.name+': node');
 assert.equal(meshUsers.get(n.mesh),1,item.name+': mesh shared');
 const mesh=d.meshes[n.mesh];let bulbs=0;
 mesh.primitives=mesh.primitives.map(q=>{
  const pos=accessorBytes(d,bin,q.attributes.POSITION),idx=accessorBytes(d,bin,q.indices),read=reader(idx),count=pos.accessor.count;
  assert.equal(positionUsers.get(q.attributes.POSITION),1,item.name+': POSITION accessor shared');
  const parent=Int32Array.from({length:count},(_,i)=>i);
  const find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
  const join=(a,b)=>{a=find(a);b=find(b);if(a!==b)parent[b]=a;};
  for(let t=0;t<idx.accessor.count;t+=3){join(read(t),read(t+1));join(read(t),read(t+2));}
  const at=new Map();
  for(let i=0;i<count;i++){const key=[0,4,8].map(o=>Math.round(pos.data.readFloatLE(i*12+o)*1e5)).join(',');if(at.has(key))join(at.get(key),i);else at.set(key,i);}
  const sum=new Map();
  for(let i=0;i<count;i++){const r=find(i),s=sum.get(r)??sum.set(r,[0,0,0,0]).get(r);for(let k=0;k<3;k++)s[k]+=pos.data.readFloatLE(i*12+k*4);s[3]++;}
  bulbs+=sum.size;
  const out=Buffer.from(pos.data.subarray(0,count*12));
  for(let i=0;i<count;i++){const s=sum.get(find(i));for(let k=0;k<3;k++){const c=s[k]/s[3];out.writeFloatLE(c+(pos.data.readFloatLE(i*12+k*4)-c)*spec.scale,i*12+k*4);}}
  return replacePositions(q,pos,out);
 });
 assert.equal(bulbs,item.bulbs,item.name+': bulb count');
 report.push({string:item.name,bulbs});
}
const led=d.materials.find(m=>m.name==='Lichterkette_LED');assert(led,'LED material');
(led.pbrMetallicRoughness??={}).baseColorFactor=[...spec.led,1];
const manifest=JSON.parse(scene.extras['3dash_manifest']);
manifest.source='Wohnung_v113_3Dash_Lichterketten.blend';scene.extras['3dash_manifest']=JSON.stringify(manifest);
d.buffers[0].byteLength=length;
const bytes=optimizeGlb(writeGlb(d,Buffer.concat(chunks))).bytes;
fs.writeFileSync(output,bytes,{flag:'wx'});fs.writeFileSync('.qa/lights-v113.glb',bytes);
console.log(JSON.stringify({report,objects:manifest.objects.length,bytes:bytes.length}));

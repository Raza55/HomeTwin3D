// v115 living room, Christmas: applies arch-v115.py (.qa/arch-v115.json) to the optimized v114 GLB.
// The candle arch comes from .qa/arch-v115-part.glb: its flames are one node with ha_id and
// get a manifest entry (light, no entity: it is assigned in the app), wood and candles are static.
// To remove it again, drop the two nodes and the manifest entry.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {readGlb,writeGlb,optimizeGlb} from './optimize-glb.mjs';
const [input='../blender/Wohnung_v114_3Dash_Balkonkette.glb',output='../blender/Wohnung_v115_3Dash_Lichterbogen.glb']=process.argv.slice(2);
assert(input.endsWith('Wohnung_v114_3Dash_Balkonkette.glb'),'v114 GLB expected');
const spec=JSON.parse(fs.readFileSync('.qa/arch-v115.json','utf8'));
const base=readGlb(fs.readFileSync(input)),part=readGlb(fs.readFileSync('.qa/arch-v115-part.glb'));
const d=base.json,p=part.json,scene=d.scenes[d.scene??0];
assert(!p.textures?.length&&!p.animations?.length&&!p.skins?.length);
const chunks=[base.bin];let length=base.bin.length;
{const pad=(4-length%4)%4;if(pad){chunks.push(Buffer.alloc(pad));length+=pad;}}
// Buffer behind ours, materials merged by name (the LED material already exists).
const offset=length,mats=p.materials.map(m=>{let i=d.materials.findIndex(x=>x.name===m.name);if(i<0)i=d.materials.push(m)-1;return i;});
for(const e of p.extensionsUsed??[])if(!(d.extensionsUsed??=[]).includes(e))d.extensionsUsed.push(e);
const vo=d.bufferViews.length,ao=d.accessors.length,mo=d.meshes.length;
d.bufferViews.push(...p.bufferViews.map(v=>({...v,buffer:0,byteOffset:offset+(v.byteOffset??0)})));
d.accessors.push(...p.accessors.map(a=>({...a,bufferView:a.bufferView+vo})));
d.meshes.push(...p.meshes.map(m=>({...m,primitives:m.primitives.map(q=>({...q,indices:q.indices+ao,material:mats[q.material],attributes:Object.fromEntries(Object.entries(q.attributes).map(([k,v])=>[k,v+ao]))}))})));
const added=[];let bound=0;
for(const n of p.nodes){
 assert(!n.children?.length);
 const name=n.name.replace(/\.\d+$/,''),item=spec.lights.find(l=>l.name===name);
 assert(!d.nodes.some(x=>x.name===name),name+': node exists');
 const node={...n,name,mesh:n.mesh+mo};
 if(item){assert.equal(n.extras?.ha_id,item.id,name+': ha_id');node.extras={ha_id:item.id};bound++;}else delete node.extras;
 scene.nodes.push(d.nodes.push(node)-1);added.push(name);
}
assert.deepEqual([...added].sort(),spec.new.map(o=>o.name).sort());
assert.equal(bound,spec.lights.length,'one node per light');
chunks.push(part.bin);length+=part.bin.length;d.buffers[0].byteLength=length;
const manifest=JSON.parse(scene.extras['3dash_manifest']);
for(const l of spec.lights){
 assert(!manifest.objects.some(o=>o.id===l.id),l.name+': id already used');
 manifest.objects.push({id:l.id,label:l.label,domain:'light',entityId:'',room:l.room,position:l.position,size:l.size,rotationY:0,lightType:l.lightType,emitters:l.emitters});
}
manifest.source='Wohnung_v115_3Dash_Lichterbogen.blend';scene.extras['3dash_manifest']=JSON.stringify(manifest);
const bytes=optimizeGlb(writeGlb(d,Buffer.concat(chunks))).bytes;
fs.writeFileSync(output,bytes,{flag:'wx'});fs.writeFileSync('.qa/arch-v115.glb',bytes);
console.log(JSON.stringify({added,addedTriangles:spec.new.reduce((s,o)=>s+o.triangles,0),candles:spec.lights.map(l=>l.candles),objects:manifest.objects.length,bytes:bytes.length}));

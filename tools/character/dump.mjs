import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';import {MeshoptDecoder,MeshoptEncoder} from 'meshoptimizer';import fs from 'fs';
await MeshoptDecoder.ready;const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
for(const [f,o] of [[process.argv[2],'orig'],[process.argv[3],'opt']]){const d=await io.read(f);const out={};
for(const n of d.getRoot().listNodes()){const m=n.getMesh();if(!m)continue;const p=m.listPrimitives()[0];const g=a=>{const x=p.getAttribute(a);if(!x)return null;const r=[];const e=[];for(let i=0;i<x.getCount();i++){x.getElement(i,e);r.push(...e.map(v=>+v.toFixed(7)))}return r};
out[m.getName()]={pos:g('POSITION'),uv:g('TEXCOORD_0'),idx:[...p.getIndices().getArray()],node:n.getName(),t:n.getTranslation(),s:n.getScale(),norm:p.getAttribute('POSITION').getNormalized(),ct:p.getAttribute('POSITION').getComponentType(),j:g('JOINTS_0'),w:g('WEIGHTS_0')};}
const bones=Object.fromEntries(d.getRoot().listNodes().map(n=>[n.getName(),n.getWorldTranslation()]));
fs.writeFileSync(process.argv[4]+'/'+o+'.json',JSON.stringify({meshes:out,bones,joints:d.getRoot().listSkins()[0].listJoints().map(j=>j.getName())}));}

/** Export the exact production prototype buffers before AO, so geometry cannot drift from baked visibility. */
import {writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {runtime} from '../world-v4/mesh-runtime.mjs';
process.env.RESCUE_BAKE_SOURCE='1';
const h=runtime(),view=new h.WorldV4View(h.scene),output=resolve(process.argv[2]||'../world-v42-evidence/environment-ao-source.json');
const {referenceGeometryHash,REFERENCE_AO_PROTOTYPES}=h.load('chunks:///_source/world/v42/ReferenceEnvironmentAO.ts');
const node=view.factory.referenceProp(view.root,'tree','AOPrototypeInspection');node.active=false;
const prototypes={};for(const id of REFERENCE_AO_PROTOTYPES){const shape=view.factory.propGeometry.get(id);if(!shape)throw Error('Missing environment prototype '+id);const d=shape.data;prototypes[id]={hash:referenceGeometryHash(d),vertices:d.positions.length/3,positions:d.positions,normals:d.normals,indices:d.indices};}
mkdirSync(resolve(output,'..'),{recursive:true});writeFileSync(output,JSON.stringify({version:1,scope:'bake-source; unoccluded buffers, not production scene evidence',source:'actual WorldV4Models prototype buffers, pre-AO',prototypes}));
console.log(JSON.stringify({output,prototypes:Object.fromEntries(Object.entries(prototypes).map(([key,value])=>[key,{hash:value.hash,vertices:value.vertices}]))}));view.destroy();

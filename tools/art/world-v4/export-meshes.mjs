/** Export actual Cocos V4 generated geometry for offline asset QA. This is NOT a Cocos renderer. */
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import { createContext, Script } from 'node:vm';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { compileModule,moduleId } from '../../preview/compiler.mjs';
import {referenceBoundary} from './reference-boundary.mjs';
import {runtime} from './mesh-runtime.mjs';

const mode=process.argv[3]||'full',campOnly=mode==='camp',pagesOnly=mode==='pages';
const viewport={width:Number(process.env.WORLD_RENDER_WIDTH||750),height:Number(process.env.WORLD_RENDER_HEIGHT||1625)};
let inspectionScope='art comparison: base L1 vehicle plus unlocked residents; controlled visual state, not a new-player save';
const sourceFiles=['assets/scripts/world/v4/WorldV4Models.ts','assets/scripts/world/v4/WorldV4Geometry.ts','assets/scripts/world/v4/WorldV4View.ts','assets/scripts/world/v4/WorldV4Navigation.ts','assets/scripts/world/v42/ReferenceSurface.ts','assets/scripts/world/v42/ReferenceHeroes.ts','assets/scripts/world/v42/ReferenceShowcases.ts','assets/scripts/world/v42/ReferenceInterior.ts','assets/scripts/world/v42/ReferenceEnvironmentAO.ts','assets/resources/world-v42/heroes.json','assets/resources/world-v42/environment-ao.json','assets/resources/world-v42/surface-atlas.jpg','assets/resources/world-v42/grass-ground.jpg'];
const sourceIdentity=Object.fromEntries(sourceFiles.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]));
const output=resolve(process.argv[2]||'../world-v42-evidence');mkdirSync(output,{recursive:true});
const h=runtime(),view=new h.WorldV4View(h.scene);
const baseProgress={storyCompleted:24,pets:{rabbit:true,monkey:true,penguin:true},companions:[],levels:{winch:1,tyres:1,cabin:1,rabbit_home:1,monkey_home:1,penguin_home:1},flags:['forest-log-cleared','forest-bridge-fixed','canopy-cable-fixed','cove-bridge-fixed','canopy-rock-cleared'],decorations:[]};
view.setProgress(baseProgress);
view.update(.1);
if(!campOnly&&!pagesOnly){
const stage=new h.cc.Node('OfflineAssetInspectionStage');h.scene.addChild(stage);stage.setPosition(200,0,0);stage.active=!campOnly;
const {WorldV4Geometry}=h.load('chunks:///_source/world/v4/WorldV4Geometry.ts');
view.factory.mesh(stage,'AssetInspectionGround',new WorldV4Geometry().box(0,-.15,0,65,.2,65,'#adbf8b'));
const bus=view.factory.vehicle(stage);bus.node.setPosition(0,0,-1);bus.node.setRotationFromEuler(0,-25,0);bus.modules.rack.active=true;bus.modules.tools.active=true;
const ranger=view.factory.ranger(stage);ranger.node.setPosition(2.7,0,2.1);ranger.node.setScale(1.3,1.3,1.3);
for(const [i,type]of ['rabbit','monkey','penguin'].entries()){const pet=view.factory.animal(stage,type,'AssetInspection_'+type);pet.node.setPosition(-2.9+i*1.7,0,3.3);pet.node.setScale(1.4,1.4,1.4);pet.node.setRotationFromEuler(0,12,0);}
}

function snapshot(file,cameras){
 const nodes=[],meshes=[],meshIds=new Map();
 function add(node,parent=-1,active=true){if(!node.isValid)return;const id=nodes.length,mat=node.components.find(c=>c instanceof h.cc.MeshRenderer);let meshId=-1;if(mat?.mesh&&active&&node.active){if(!meshIds.has(mat.mesh)){meshIds.set(mat.mesh,meshes.length);const data=mat.mesh.geometry;meshes.push({positions:data.positions.map(x=>Math.round(x*1e5)/1e5),normals:data.normals.map(x=>Math.round(x*1e5)/1e5),uvs:data.uvs?.map(x=>Math.round(x*1e5)/1e5),colors:data.colors.map(x=>Math.round(x*1e4)/1e4),indices:data.indices,transparent:mat.material?.info?.technique===1,surface:mat.material?.props?.colorScale||{x:.86,y:.12,z:0}});}meshId=meshIds.get(mat.mesh);}
  const visible=active&&node.active;nodes.push({name:node.name,parent,mesh:meshId,position:node.position,rotation:node.eulerAngles,scale:node.scale||{x:1,y:1,z:1},visible});for(const child of node.children)add(child,id,visible);}
 add(h.scene);
 const bounds=meshes.map(m=>{const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<m.positions.length;i+=3)for(let j=0;j<3;j++){min[j]=Math.min(min[j],m.positions[i+j]);max[j]=Math.max(max[j],m.positions[i+j]);}return{min,max};});
 const transform=(p,index)=>{let q=[...p];for(let k=index;k>=0;k=nodes[k].parent){const n=nodes[k],s=n.scale,e=n.rotation;q=[q[0]*s.x,q[1]*s.y,q[2]*s.z];const x=e.x*Math.PI/360,y=e.y*Math.PI/360,z=e.z*Math.PI/360,sx=Math.sin(x),cx=Math.cos(x),sy=Math.sin(y),cy=Math.cos(y),sz=Math.sin(z),cz=Math.cos(z),rx=sx*cy*cz+cx*sy*sz,ry=cx*sy*cz+sx*cy*sz,rz=cx*cy*sz-sx*sy*cz,rw=cx*cy*cz-sx*sy*sz,tx=2*(ry*q[2]-rz*q[1]),ty=2*(rz*q[0]-rx*q[2]),tz=2*(rx*q[1]-ry*q[0]);q=[q[0]+rw*tx+ry*tz-rz*ty+n.position.x,q[1]+rw*ty+rz*tx-rx*tz+n.position.y,q[2]+rw*tz+rx*ty-ry*tx+n.position.z];}return q;};
 for(const camera of cameras){const c=camera.position,t=camera.target,f=[t.x-c.x,t.y-c.y,t.z-c.z],fl=Math.hypot(...f);for(let i=0;i<3;i++)f[i]/=fl;const r=[-f[2],0,f[0]],rl=Math.hypot(...r);for(let i=0;i<3;i++)r[i]/=rl;const u=[-r[2]*f[1],r[2]*f[0]-r[0]*f[2],r[0]*f[1]],tanY=Math.tan(camera.fov*Math.PI/360),tanX=tanY*viewport.width/viewport.height;let triangles=0,vertices=0,count=0,chunkMeshes=0;
  nodes.forEach((n,index)=>{if(!n.visible||n.mesh<0)return;const b=bounds[n.mesh],corners=[];for(const x of [b.min[0],b.max[0]])for(const y of [b.min[1],b.max[1]])for(const z of [b.min[2],b.max[2]]){const w=transform([x,y,z],index),d=[w[0]-c.x,w[1]-c.y,w[2]-c.z];corners.push({x:d[0]*r[0]+d[1]*r[1]+d[2]*r[2],y:d[0]*u[0]+d[1]*u[1]+d[2]*u[2],z:d[0]*f[0]+d[1]*f[1]+d[2]*f[2]});}if(corners.every(p=>p.z<.1)||corners.every(p=>p.z>220)||corners.every(p=>p.x< -p.z*tanX)||corners.every(p=>p.x>p.z*tanX)||corners.every(p=>p.y< -p.z*tanY)||corners.every(p=>p.y>p.z*tanY))return;count++;triangles+=meshes[n.mesh].indices.length/3;vertices+=meshes[n.mesh].positions.length/3;if(/Terrain|CanopyLOD|VegetationContact/.test(n.name))chunkMeshes++;});
  camera.bboxFrustumEstimate={meshDraws:count,chunkDraws:chunkMeshes,triangles,vertices,note:'Conservative actual mesh AABB/frustum estimate; shared foliage instances may batch; not measured GPU draw calls or FPS'};
 }
 const metadata={scope:'offline actual runtime-generated mesh evidence; not Cocos screenshot',engine:'Cocos Creator 3.8.8',source:'WorldV4Models/Geometry/View',viewport,sourceIdentity,inspectionScope,inspectionProgress:view.progress,inspectionSpatial:view.getSpatial(),presentation:{panel:view.presentation==='world'?'camp':view.presentation,selection:view.showcaseSelection},stats:view.meshStats,lighting:h.load(moduleId('world/v42/ReferenceSurface.ts')).REFERENCE_LIGHTING,atlas:resolve('assets/resources/world-v42/surface-atlas.jpg'),grass:resolve('assets/resources/world-v42/grass-ground.jpg'),cameras};
 writeFileSync(output+'/'+file,JSON.stringify({...metadata,nodes,meshes}));writeFileSync(output+'/'+file.replace('.json','.state.json'),JSON.stringify(metadata,null,2));
 console.log(JSON.stringify({file,nodes:nodes.length,meshes:meshes.length,stats:view.meshStats}));
 return {file,nodes:nodes.length,meshes:meshes.length,stats:view.meshStats,cameras};
}
const camera=(name,focus,zoom=1,yaw=.34)=>{const d=34.4*zoom,p=35*Math.PI/180;return{name,position:{x:focus.x+Math.sin(yaw)*Math.cos(p)*d,y:.85+Math.sin(p)*d,z:focus.z+Math.cos(yaw)*Math.cos(p)*d},target:{x:focus.x,y:.85,z:focus.z},fov:46};};
const actualCamera=name=>({name,position:{...view.cameraNode.position},target:{...view.cameraNode.lookTarget},fov:view.camera.fov});
const inventory=[];
for(let i=0;i<65;i++)view.update(.1);
inventory.push(snapshot('actual-v42-meshes.json',(campOnly||pagesOnly)?[actualCamera('01_camp_reference_actual_mesh')]:[actualCamera('01_camp_reference_actual_mesh'),camera('02_vehicle_animals_actual_mesh',{x:200,z:0},.8,-.68)]));
if(!campOnly){
if(!pagesOnly){
h.compile('world/v4/WorldV4Core.ts');const core=h.load(moduleId('world/v4/WorldV4Core.ts')),initial=core.createV4State(Date.UTC(2026,10,21,8));view.setProgress({storyCompleted:initial.story.completed,pets:initial.pets,companions:initial.companions,levels:initial.levels,flags:initial.flags,projects:initial.projects,decorations:initial.decorations,rope:initial.rope});const initialObjective=core.getV4Objective(initial);view.setObjective(initialObjective?.step||null);inspectionScope='actual new-player createV4State, no unlocked residents or upgrade modules';view.update(.1);inventory.push(snapshot('actual-v42-meshes-new-player.json',[actualCamera('01a_camp_new_player_actual_mesh')]));view.setObjective(null);
}
const upgraded={...baseProgress,levels:{winch:4,tyres:4,cabin:4,rabbit_home:4,monkey_home:4,penguin_home:4},flags:[...baseProgress.flags,'basic-cooling']};view.setProgress(upgraded);inspectionScope='controlled unlocked L4 inspection state; modules visibly upgraded';view.update(.1);if(!pagesOnly)inventory.push(snapshot('actual-v42-meshes-upgraded.json',[actualCamera('01b_camp_upgraded_actual_mesh')]));
for(const [panel,selection,name]of [['garage','winch','07_garage_actual_mesh'],['pets','monkey','08_pets_actual_mesh']]){view.setPresentation(panel,selection);view.update(.1);inventory.push(snapshot('actual-v42-meshes-'+panel+'.json',[actualCamera(name)]));}view.setPresentation('settings');inventory.push(snapshot('actual-v42-meshes-settings.json',[actualCamera('06_settings_actual_mesh')]));view.setPresentation('world');
if(!pagesOnly)for(const [region,name,zoom]of [['forest','03_forest_actual_mesh',1.35],['cove','04_cove_actual_mesh',1.35],['canopy','05_canopy_actual_mesh',1.35]]){
 view.focusRegion(region);view.zoomCamera(zoom-1.35);for(let i=0;i<65;i++)view.update(.1);inventory.push(snapshot('actual-v42-meshes-'+region+'.json',[actualCamera(name)]));
}
}
writeFileSync(output+'/mesh-inventory.json',JSON.stringify({scope:'actual generated mesh buffers/hierarchy; matching runtime shader equation + production atlas Blender evidence, NOT Cocos screenshots',snapshots:inventory},null,2));
view.destroy();

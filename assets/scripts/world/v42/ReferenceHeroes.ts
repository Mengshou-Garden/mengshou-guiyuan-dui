import type {Node} from 'cc';

/** Original production meshes, exported from tools/art/world-v42/heroes. */
export interface ReferenceMeshData {
 positions:number[];normals:number[];uvs:number[];colors:number[];indices:number[];
}
export interface ReferenceHeroHost {
 group(parent:Node,name:string):Node;
 meshData(parent:Node,name:string,data:ReferenceMeshData,materialFamily:string):Node;
}
export interface ReferenceAnimatedModel {
 node:Node;body:Node;limbs:Node[];ears:Node[];
 animate(time:number,moving:boolean,celebrate?:boolean):void;
}
export interface ReferenceNpcModel extends ReferenceAnimatedModel { setActivity(activity:string):void }
export interface ReferenceVehicleModel {
 node:Node;wheels:Node[];frontWheels:Node[];door:Node;modules:Record<string,Node>;
 animate(distance:number,steering:number,doorOpen:number):void;
}
export interface PackedReferenceMesh {
 bone:string;family:string;vertices:number;indices:number;center:number[];extent:number[];rawBytes:number;data:string;
}
export interface PackedReferenceHero {
 bones:{id:string;parent:string|null;position:number[]}[];
 meshes:PackedReferenceMesh[];
}
export interface PackedReferenceLibrary {
 version:2;codec:'delta-planes-lz128';coordinateSystem:string;
 heroes:Record<string,PackedReferenceHero>;
}
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const table=(()=>{const result=new Int16Array(128);result.fill(-1);for(let i=0;i<alphabet.length;i++)result[alphabet.charCodeAt(i)]=i;return result;})();

/** No atob, Node Buffer, fetch, eval or browser decompression dependency. */
function decodeBase64(value:string):Uint8Array {
 if(value.length%4!==0)throw new Error('英雄模型数据编码长度错误');
 const padding=value.endsWith('==')?2:value.endsWith('=')?1:0;
 const result=new Uint8Array(value.length/4*3-padding);let out=0;
 for(let i=0;i<value.length;i+=4){
  const vals=[0,0,0,0];
  for(let j=0;j<4;j++){const c=value.charCodeAt(i+j);if(c===61){if(i+4!==value.length||j<2)throw new Error('英雄模型编码尾部错误');vals[j]=0;}else {if(c>=128||table[c]<0)throw new Error('英雄模型含无效编码');vals[j]=table[c];}}
  const n=(vals[0]<<18)|(vals[1]<<12)|(vals[2]<<6)|vals[3];
  if(out<result.length)result[out++]=(n>>>16)&255;if(out<result.length)result[out++]=(n>>>8)&255;if(out<result.length)result[out++]=n&255;
 }
 return result;
}
function unpackLz(input:Uint8Array,expected:number):Uint8Array {
 if(!Number.isInteger(expected)||expected<=0||expected>16*1024*1024)throw new Error('英雄模型解压尺寸错误');
 const output=new Uint8Array(expected);let src=0,dst=0;
 while(src<input.length){
  const token=input[src++];
  if(token<128){const length=token+1;if(src+length>input.length||dst+length>expected)throw new Error('英雄模型字面流损坏');output.set(input.subarray(src,src+length),dst);src+=length;dst+=length;}
  else {const length=token-128+3;if(src+2>input.length||dst+length>expected)throw new Error('英雄模型引用流损坏');const distance=input[src]|(input[src+1]<<8);src+=2;if(distance<1||distance>dst)throw new Error('英雄模型回溯范围错误');for(let j=0;j<length;j++){output[dst]=output[dst-distance];dst++;}}
 }
 if(dst!==expected)throw new Error('英雄模型解压长度不匹配');return output;
}
function restoreChannels(raw:Uint8Array,start:number,count:number,channels:number,width:1|2,signed:boolean):number[] {
 const output=new Array<number>(count*channels),mask=width===1?255:65535,sign=width===1?128:32768,modulus=mask+1;
 for(let channel=0;channel<channels;channel++){
  const base=start+channel*width*count;let previous=0;
  for(let i=0;i<count;i++){
   const delta=raw[base+i]|(width===2?raw[base+count+i]<<8:0);previous=(previous+delta)&mask;
   output[i*channels+channel]=signed&&previous>=sign?previous-modulus:previous;
  }
 }
 return output;
}

/** Exported separately so packed data can be tested without a running Cocos scene. */
export function decodeReferenceMesh(mesh:PackedReferenceMesh):ReferenceMeshData {
 const n=mesh.vertices,ix=mesh.indices;
 if(!Number.isInteger(n)||n<=0||n>65535||!Number.isInteger(ix)||ix<=0||ix%3!==0||ix>2000000)throw new Error('英雄模型顶点或三角形数量错误');
 if(mesh.center.length!==3||mesh.extent.length!==3||mesh.center.some(v=>!Number.isFinite(v))||mesh.extent.some(v=>!Number.isFinite(v)||v<=0))throw new Error('英雄模型量化范围错误');
 if(mesh.rawBytes!==n*17+ix*2)throw new Error('英雄模型数据长度与顶点不一致');
 const raw=unpackLz(decodeBase64(mesh.data),mesh.rawBytes);
 const positions=restoreChannels(raw,0,n,3,2,true);
 const normals=restoreChannels(raw,n*6,n,3,1,true);
 const uvs=restoreChannels(raw,n*9,n,2,2,true);
 const colors=restoreChannels(raw,n*13,n,4,1,false);
 const indices=restoreChannels(raw,n*17,ix,1,2,false);
 for(let i=0;i<n;i++)for(let axis=0;axis<3;axis++){const offset=i*3+axis;positions[offset]=mesh.center[axis]+positions[offset]/32767*mesh.extent[axis];normals[offset]/=127;}
 for(let i=0;i<uvs.length;i++)uvs[i]/=32767;for(let i=0;i<colors.length;i++)colors[i]/=255;
 if(indices.some(index=>index>=n))throw new Error('英雄模型三角形越界');
 return{positions,normals,uvs,colors,indices};
}
export function isReferenceHeroLibrary(value:unknown):value is PackedReferenceLibrary {
 if(!value||typeof value!=='object')return false;const data=value as PackedReferenceLibrary;
 if(data.version!==2||data.codec!=='delta-planes-lz128'||data.coordinateSystem!=='cocos-y-up-positive-z-front'||!data.heroes)return false;
 for(const key of Object.keys(data.heroes)){
  const hero=data.heroes[key];if(!hero||!Array.isArray(hero.bones)||!Array.isArray(hero.meshes)||hero.bones.length===0||hero.meshes.length===0)return false;
  const seen=new Set<string>();for(const bone of hero.bones){if(!bone||typeof bone.id!=='string'||seen.has(bone.id)||bone.parent!==null&&!seen.has(bone.parent)||!Array.isArray(bone.position)||bone.position.length!==3||bone.position.some(v=>!Number.isFinite(v)))return false;seen.add(bone.id);}
  for(const mesh of hero.meshes)if(!mesh||!seen.has(mesh.bone)||typeof mesh.family!=='string'||typeof mesh.data!=='string'||!Array.isArray(mesh.center)||!Array.isArray(mesh.extent))return false;
 }
 return ['rabbit','monkey','penguin','ranger','bus'].every(id=>!!data.heroes[id]);
}

/** The host retains ownership of all created meshes/materials and scene disposal. */
export class ReferenceHeroes {
 private readonly host:ReferenceHeroHost;
 private readonly data:PackedReferenceLibrary;
 private readonly decoded=new Map<PackedReferenceMesh,ReferenceMeshData>();
 constructor(host:ReferenceHeroHost,library:unknown){
  this.host=host;if(!isReferenceHeroLibrary(library))throw new Error('高质量角色资源尚未载入，无法创建3D伙伴');this.data=library;
 }
 private instantiate(parent:Node,heroId:string,name:string):{node:Node;bones:Record<string,Node>}{
  const hero=this.data.heroes[heroId];if(!hero)throw new Error('缺少角色模型 '+heroId);
  const node=this.host.group(parent,name),bones:Record<string,Node>={};
  for(const definition of hero.bones){const bone=this.host.group(definition.parent?bones[definition.parent]:node,definition.id);bone.setPosition(definition.position[0],definition.position[1],definition.position[2]);bones[definition.id]=bone;}
  for(let i=0;i<hero.meshes.length;i++){const mesh=hero.meshes[i];let geometry=this.decoded.get(mesh);if(!geometry){geometry=decodeReferenceMesh(mesh);this.decoded.set(mesh,geometry);}this.host.meshData(bones[mesh.bone],`${heroId}_${mesh.bone}_${mesh.family}_${i}`,geometry,mesh.family);}
  return{node,bones};
 }
 animal(parent:Node,species:'rabbit'|'monkey'|'penguin',name:string=species):ReferenceAnimatedModel {
  const {node,bones}=this.instantiate(parent,species,name),body=bones.body;
  const limbs=[bones.legL,bones.armL,bones.legR,bones.armR],ears=[bones.earL,bones.earR].filter((value):value is Node=>!!value);
  return{node,body,limbs,ears,animate:(t,moving,celebrate=false)=>{
   const rate=species==='penguin'?7.4:8.6;
   body.setPosition(0,moving?Math.abs(Math.sin(t*rate))*.045:Math.sin(t*2)*.009,0);
   body.setRotationFromEuler(0,0,species==='penguin'&&moving?Math.sin(t*rate)*5:0);
   for(let i=0;i<limbs.length;i++){
    const arm=i%2===1,side=i<2?-1:1,phase=t*rate+(i<2?0:Math.PI);
    const angle=moving?Math.sin(phase)*(arm?18:24):celebrate&&arm?-48+Math.sin(t*7)*10:0;
    limbs[i].setRotationFromEuler(angle,0,celebrate&&arm?side*32:0);
   }
   if(bones.head)bones.head.setRotationFromEuler(Math.sin(t*1.7)*1.8,Math.sin(t*.75)*2.5,celebrate?Math.sin(t*3)*3:0);
   ears.forEach((ear,i)=>ear.setRotationFromEuler(Math.sin(t*2.3+i)*2,0,Math.sin(t*1.9+i)*2.4));
   if(bones.tail)bones.tail.setRotationFromEuler(0,Math.sin(t*1.8)*5,0);
  }};
 }
 ranger(parent:Node):ReferenceAnimatedModel {
  const {node,bones}=this.instantiate(parent,'ranger','StrawHatRanger'),body=bones.body,limbs=[bones.legL,bones.armL,bones.legR,bones.armR];
  return{node,body,limbs,ears:[],animate:(t,moving,celebrate=false)=>{
   body.setPosition(0,moving?Math.abs(Math.sin(t*8))*.026:Math.sin(t*1.9)*.006,0);
   for(let i=0;i<limbs.length;i++){const arm=i%2===1;limbs[i].setRotationFromEuler(moving?Math.sin(t*8+(i<2?0:Math.PI))*(arm?20:27):celebrate&&arm?-85:0,0,celebrate&&arm?(i<2?-18:18):0);}
   bones.head.setRotationFromEuler(Math.sin(t*1.7)*1.2,Math.sin(t*.6)*1.5,0);
  }};
 }
 /** Six modeled identities share the same rigid articulation contract, not a painted ranger. */
 npc(parent:Node,id:string):ReferenceNpcModel {
  const {node,bones}=this.instantiate(parent,'npc-'+id,'LifeNPC_'+id),body=bones.body;
  const limbs=[bones.legL,bones.armL,bones.legR,bones.armR];let activity='welcome';
  return{node,body,limbs,ears:[],setActivity:(next)=>{activity=next;},animate:(t,moving,celebrate=false)=>{
   const cycle=t*7.3,crouch=!moving&&['water-check','track-check','farm-work','water-plot'].includes(activity);
   body.setPosition(0,crouch?-.24:moving?Math.abs(Math.sin(cycle))*.024:Math.sin(t*1.9)*.006,0);
   body.setRotationFromEuler(crouch?19:0,0,0);
   bones.head.setRotationFromEuler(crouch?14:Math.sin(t*1.4)*1.2,Math.sin(t*.7)*3,0);
   for(const side of ['L','R']){
    const phase=cycle+(side==='L'?0:Math.PI),leg=bones['leg'+side],shin=bones['shin'+side],arm=bones['arm'+side],fore=bones['forearm'+side];
    leg.setRotationFromEuler(moving?Math.sin(phase)*23:crouch?-36:0,0,0);shin.setRotationFromEuler(moving?Math.max(0,-Math.sin(phase))*22:crouch?58:0,0,0);
    let shoulder=moving?-Math.sin(phase)*18:0,elbow=0,out=0;
    if(moving&&activity==='push-cart'){shoulder=-64;elbow=-18;}if(moving&&activity==='carry-planks'){shoulder=-48;elbow=-35;}
    if(!moving){
     if(['measure','debt-board','care-chart','cabinet-view','carry-planks'].includes(activity)){shoulder=-48;elbow=-35;}
     if(activity==='stock-shelf'){shoulder=side==='R'?-62+Math.sin(t*2)*18:-45;elbow=side==='R'?-23:-37;}
     if(activity==='push-cart'){shoulder=-64;elbow=-18;}
     if(activity==='hammer'&&side==='R'){shoulder=-55+Math.sin(t*5.5)*20;elbow=-35+Math.sin(t*5.5)*13;}
     if(['bell-touch','rail-check'].includes(activity)&&side==='R'){shoulder=activity==='bell-touch'?-96:-52;elbow=-18;}
     if(['ripe-wave','welcome'].includes(activity)&&side==='R'){shoulder=-70;elbow=-45;out=20+Math.sin(t*3)*12;}
     if(crouch){shoulder=-45+Math.sin(t*2)*8;elbow=-30;}
     if(activity==='fence-work'){shoulder=-44+Math.sin(t*2.1)*11;elbow=-22;}
     if(celebrate){shoulder=-105;out=side==='L'?-24:24;}
    }
    arm.setRotationFromEuler(shoulder,0,out);fore.setRotationFromEuler(elbow,0,0);
   }
   if(bones.tool)bones.tool.active=id==='liang'&&activity==='hammer';
  }};
 }
 vehicle(parent:Node):ReferenceVehicleModel {
  const {node,bones}=this.instantiate(parent,'bus','TwoAxleRescueMinibus'),wheels:Node[]=[],frontWheels:Node[]=[],modules:Record<string,Node>={};
  for(const side of [-1,1])for(const axle of [-1,1]){wheels.push(bones[`wheel_${side}_${axle}`]);if(axle===1)frontWheels.push(bones[`steer_${side}_${axle}`]);}
  for(const id of ['rack','cooler','tools','winchGuard','tyres','careKit','ramp']){modules[id]=bones[id];modules[id].active=false;}
  let spin=0;const door=bones.door;
  return{node,wheels,frontWheels,door,modules,animate:(distance,steering,open)=>{
   spin=(spin-distance/.538*180/Math.PI)%360;wheels.forEach(wheel=>wheel.setRotationFromEuler(spin,0,0));frontWheels.forEach(wheel=>wheel.setRotationFromEuler(0,clamp(steering,-1,1)*26,0));
   door.setRotationFromEuler(0,-clamp(open,0,1)*82,0);modules.ramp.active=open>.65;
  }};
 }
}

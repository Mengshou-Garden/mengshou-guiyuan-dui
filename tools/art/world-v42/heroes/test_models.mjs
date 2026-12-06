import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {ReferenceHeroes,decodeReferenceMesh,isReferenceHeroLibrary} from '../../../../assets/scripts/world/v42/ReferenceHeroes.ts';
const library=JSON.parse(fs.readFileSync(new URL('../../../../assets/resources/world-v42/heroes.json',import.meta.url)));
class FakeNode {
 constructor(name,parent=null){this.name=name;this.parent=parent;this.children=[];this.position=[0,0,0];this.rotation=[0,0,0];this.active=true;if(parent)parent.children.push(this);}
 setPosition(x,y,z){this.position=[x,y,z];}
 setRotationFromEuler(x,y,z){this.rotation=[x,y,z];}
}
function context(){const calls=[];const host={group:(parent,name)=>new FakeNode(name,parent),meshData:(parent,name,data,family)=>{const node=new FakeNode(name,parent);calls.push({node,data,family});return node;}};return{host,calls};}
function worldPosition(node){const p=[...node.position];for(let n=node.parent;n;n=n.parent)for(let k=0;k<3;k++)p[k]+=n.position[k];return p;}

test('every production mesh decodes finite complete geometry, unit normals and valid atlas ranges',()=>{
 assert.ok(isReferenceHeroLibrary(library));let triangles=0;
 for(const [name,hero] of Object.entries(library.heroes))for(const packed of hero.meshes){
  const d=decodeReferenceMesh(packed);assert.equal(d.positions.length,packed.vertices*3);assert.equal(d.normals.length,d.positions.length);assert.equal(d.uvs.length,packed.vertices*2);assert.equal(d.colors.length,packed.vertices*4);assert.equal(d.indices.length,packed.indices);
  assert.ok(d.positions.every(Number.isFinite));assert.ok(d.indices.every(v=>v>=0&&v<packed.vertices));assert.ok(d.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  for(let i=0;i<packed.vertices;i++){const n=Math.hypot(...d.normals.slice(i*3,i*3+3));assert.ok(n>.97&&n<1.03,`${name} ${packed.bone} nonunit normal ${n}`);const u=d.uvs[i*2],v=d.uvs[i*2+1];assert.ok(u===-1&&v===-1||u>=.0124&&u<=.9876&&v>=.0124&&v<=.9876);}
  if(name==='bus'&&packed.bone.startsWith('wheel_')&&packed.family==='rubber'){
   let checked=0;for(let i=0;i<packed.vertices;i++){const x=d.positions[i*3],y=d.positions[i*3+1],z=d.positions[i*3+2],radius=Math.hypot(y,z);if(Math.abs(x)<.008&&radius>.52){const outward=(d.normals[i*3+1]*y+d.normals[i*3+2]*z)/radius;assert.ok(outward>.8,'outer tyre normals must face outward for Cocos backface culling');checked++;}}
   assert.ok(checked>20,'outer tyre surface inspected');
  }
  triangles+=packed.indices/3;
 }
 assert.ok(triangles>80000,'all sculptural parts retained');assert.ok(fs.statSync(new URL('../../../../assets/resources/world-v42/heroes.json',import.meta.url)).size<1200000);
});

test('invalid versions, rig ancestry and damaged binary cannot silently create a partial model',()=>{
 assert.equal(isReferenceHeroLibrary({...library,version:1}),false);
 const bad=structuredClone(library);bad.heroes.rabbit.bones[1].parent='absent';assert.equal(isReferenceHeroLibrary(bad),false);
 const first=library.heroes.rabbit.meshes[0];assert.throws(()=>decodeReferenceMesh({...first,rawBytes:1}));assert.throws(()=>decodeReferenceMesh({...first,data:'AAAA'}));assert.throws(()=>decodeReferenceMesh({...first,data:'????'}));
});

test('all three companions construct independent arm/leg joints and keep root position under animation',()=>{
 const {host,calls}=context(),factory=new ReferenceHeroes(host,library),scene=new FakeNode('scene');
 for(const species of ['rabbit','monkey','penguin']){
  const model=factory.animal(scene,species);model.node.setPosition(8,0,-32);assert.equal(model.limbs.length,4);assert.equal(model.ears.length,species==='penguin'?0:2);
  const binds=model.limbs.map(j=>[...j.position]);model.animate(3.7,true);assert.deepEqual(model.node.position,[8,0,-32]);assert.ok(model.limbs.some(j=>j.rotation[0]!==0));
  model.animate(4.1,false,true);assert.ok(model.limbs[1].rotation[0]<0);assert.deepEqual(model.limbs.map(j=>j.position),binds);
 }
 assert.ok(calls.length>35);
});

test('ranger articulation keeps the hat on the head and backpack on the torso',()=>{
 const {host}=context(),factory=new ReferenceHeroes(host,library),model=factory.ranger(new FakeNode('scene'));
 const head=model.body.children.find(n=>n.name==='head'),hat=head.children.find(n=>n.name==='hat'),pack=model.body.children.find(n=>n.name==='backpack');assert.ok(hat&&pack);assert.ok(worldPosition(hat)[1]>1.8);assert.ok(worldPosition(pack)[2]<0);
 model.animate(1,true);assert.equal(model.limbs.length,4);assert.notEqual(model.limbs[0].rotation[0],model.limbs[2].rotation[0]);model.animate(2,false,true);assert.equal(model.limbs[1].rotation[0],-85);
});

test('bus has exactly two axles, four independent spinning wheels, a hinged door and separate upgrades',()=>{
 const {host,calls}=context(),factory=new ReferenceHeroes(host,library),model=factory.vehicle(new FakeNode('scene'));
 assert.equal(model.wheels.length,4);assert.equal(model.frontWheels.length,2);assert.equal(new Set(model.wheels.map(w=>worldPosition(w)[2])).size,2);
 assert.deepEqual(Object.keys(model.modules).sort(),['careKit','cooler','rack','ramp','tools','tyres','winchGuard'].sort());assert.ok(Object.values(model.modules).every(n=>!n.active));
 const doorBind=[...model.door.position];model.animate(1,.5,1);assert.equal(model.door.rotation[1],-82);assert.ok(model.wheels.every(w=>w.rotation[0]<0));assert.ok(model.frontWheels.every(w=>w.rotation[1]===13));assert.ok(model.modules.ramp.active);assert.deepEqual(model.door.position,doorBind);
 model.animate(0,0,0);assert.ok(Math.abs(model.door.rotation[1])<1e-9);assert.equal(model.modules.ramp.active,false);assert.ok(calls.some(c=>c.family==='glass'));
});

import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {registerHooks} from 'node:module';
const scripts=new URL('../../../../assets/scripts/',import.meta.url).href;
const hook=registerHooks({resolve(specifier,context,next){return next(context.parentURL?.startsWith(scripts)&&specifier.startsWith('.')&&!/\.[a-z]+$/.test(specifier)?specifier+'.ts':specifier,context);}});
const {ReferenceHeroes}=await import('../../../../assets/scripts/world/v42/ReferenceHeroes.ts');
const {createReferenceShowcase}=await import('../../../../assets/scripts/world/v42/ReferenceShowcases.ts');
hook.deregister();
const library=JSON.parse(fs.readFileSync(new URL('../../../../assets/resources/world-v42/heroes.json',import.meta.url)));
class Node{constructor(name,parent){this.name=name;this.parent=parent;this.children=[];this.position=[0,0,0];this.rotation=[0,0,0];this.scale=[1,1,1];this.active=true;if(parent)parent.children.push(this);}setPosition(...v){this.position=v;}setRotationFromEuler(...v){this.rotation=v;}setScale(...v){this.scale=v;}}
function factory(){const models=[],props=[],meshes=[];const host={group:(p,n)=>new Node(n,p),meshData(p,n,d,f){const node=new Node(n,p);node.geometry=d;meshes.push(node);return node;},mesh(p,n,g,transparent,family){return this.meshData(p,n,g.data,family);},referenceProp(p,kind,name){const node=new Node(name||kind,p);props.push({node,kind});return node;}};const heroes=new ReferenceHeroes(host,library);for(const name of ['animal','ranger','vehicle'])host[name]=(...args)=>{const model=heroes[name](...args);models.push(model);return model;};return{host,models,props,meshes};}
function transform(p,node){let out=[...p];for(let n=node;n;n=n.parent){let[x,y,z]=out.map((v,k)=>v*n.scale[k]);const[rx,ry,rz]=n.rotation.map(v=>v*Math.PI/180);[y,z]=[y*Math.cos(rx)-z*Math.sin(rx),y*Math.sin(rx)+z*Math.cos(rx)];[x,z]=[x*Math.cos(ry)+z*Math.sin(ry),-x*Math.sin(ry)+z*Math.cos(ry)];[x,y]=[x*Math.cos(rz)-y*Math.sin(rz),x*Math.sin(rz)+y*Math.cos(rz)];out=[x+n.position[0],y+n.position[1],z+n.position[2]];}return out;}
const sub=(a,b)=>a.map((v,k)=>v-b[k]),dot=(a,b)=>a.reduce((n,v,k)=>n+v*b[k],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>a.map(v=>v/Math.hypot(...a));
function projected(model,stage){const cam=Object.values(stage.camera),look=Object.values(stage.look),forward=unit(sub(look,cam)),right=unit(cross(forward,[0,1,0])),up=cross(right,forward),f=1/Math.tan(stage.fov/2*Math.PI/180),all=[];function visit(n){if(!n.active)return;if(n.geometry)for(let i=0;i<n.geometry.positions.length;i+=3){const q=sub(transform(n.geometry.positions.slice(i,i+3),n),cam),d=dot(q,forward);all.push([.5+dot(q,right)/d*f/(390/844)/2,.5-dot(q,up)/d*f/2]);}for(const child of n.children)visit(child);}visit(model);return{min:[0,1].map(k=>Math.min(...all.map(p=>p[k]))),max:[0,1].map(k=>Math.max(...all.map(p=>p[k])))};}

test('garage creates a lazy isolated real-model stage and only applies levels to its preview bus',()=>{
 const f=factory(),scene=new Node('scene'),worldBus=f.host.vehicle(scene);worldBus.node.setPosition(10,0,35);const stage=createReferenceShowcase(f.host,scene,'garage');assert.equal(stage.node.active,false);assert.equal(stage.camera.x,513.75);assert.equal(stage.fov,40);assert.ok(f.props.some(p=>p.kind==='garage'));
 stage.apply({winch:3,tyres:2,cabin:8},'cabin');stage.node.active=true;stage.animate(7);const preview=f.models.find(m=>m.wheels&&m!==worldBus);assert.ok(preview.modules.cooler.active);assert.ok(preview.modules.tools.active);assert.ok(preview.modules.ramp.active);assert.equal(worldBus.modules.cooler.active,false);assert.deepEqual(worldBus.node.position,[10,0,35]);
 // Use the actual decoded production vertices, rather than a guessed bounding box.
 const box=projected(preview.node,stage);if(process.env.HERO_FRAME_AUDIT)console.log('FRAME',preview.node.name,box);assert.ok(box.min[0]>.08&&box.max[0]<.92,JSON.stringify(box));assert.ok(box.min[1]>.309&&box.max[1]<.562,JSON.stringify(box));const keeper=f.models.find(m=>m.node.name==='StrawHatRanger'),keeperBox=projected(keeper.node,stage);assert.ok(keeperBox.min[0]>.08&&keeperBox.max[0]<.92&&keeperBox.max[1]<.562,JSON.stringify(keeperBox));stage.animate(4.62);const keeperWave=projected(keeper.node,stage);assert.ok(keeperWave.min[0]>.08&&keeperWave.max[0]<.92&&keeperWave.max[1]<.562,JSON.stringify(keeperWave));
});

test('pet selection places the chosen true 3D companion on the center stump without altering world pets',()=>{
 const f=factory(),scene=new Node('scene'),world=f.host.animal(scene,'rabbit','world-rabbit');world.node.setPosition(-9,0,31);const stage=createReferenceShowcase(f.host,scene,'pets');assert.equal(stage.node.active,false);assert.deepEqual(f.props.filter(p=>p.kind!=='tree').map(p=>p.kind).sort(),['cottage','pool','treehouse']);
 for(const selected of ['rabbit','monkey','penguin']){stage.apply({},selected);const preview=f.models.find(m=>m.node.name==='Showcase_'+selected);assert.deepEqual(preview.node.position,[0,.42,.7]);assert.deepEqual(world.node.position,[-9,0,31]);const box=projected(preview.node,stage);if(process.env.HERO_FRAME_AUDIT)console.log('FRAME',preview.node.name,box);assert.ok(box.min[0]>.15&&box.max[0]<.85,JSON.stringify(box));assert.ok(box.min[1]>.18&&box.max[1]<.501,JSON.stringify(box));}
 stage.node.active=true;stage.animate(2);assert.ok(f.models.some(m=>m.node.name==='Showcase_penguin'));
});

test('portrait aspect adjustment preserves the look point and moves camera outward for taller phones',()=>{
 const f=factory(),stage=createReferenceShowcase(f.host,new Node('scene'),'garage'),look={...stage.look},initial={...stage.camera};stage.resize(390/844);assert.deepEqual(stage.camera,initial);stage.resize(9/21);assert.ok(stage.camera.z>initial.z);assert.deepEqual(stage.look,look);stage.resize(Number.NaN);assert.deepEqual(stage.camera,initial);
 for(const mesh of f.meshes){const d=mesh.geometry;assert.equal(d.positions.length,d.normals.length);assert.equal(d.uvs.length,d.positions.length/3*2);assert.equal(d.colors.length,d.positions.length/3*4);assert.ok(d.positions.every(Number.isFinite));assert.ok(d.indices.every(i=>i<d.positions.length/3));}
});

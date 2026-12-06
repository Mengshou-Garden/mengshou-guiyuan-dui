import fs from 'node:fs';
import {ReferenceHeroes} from '../../../../assets/scripts/world/v42/ReferenceHeroes.ts';
class FakeNode{constructor(name,parent){this.name=name;this.parent=parent;this.children=[];this.position=[0,0,0];this.rotation=[0,0,0];this.active=true;if(parent)parent.children.push(this);}setPosition(x,y,z){this.position=[x,y,z];}setRotationFromEuler(x,y,z){this.rotation=[x,y,z];}}
const host={group:(p,n)=>new FakeNode(n,p),meshData(p,n,d,f){const node=new FakeNode(n,p);node.geometry=d;return node;}};
const lib=JSON.parse(fs.readFileSync(new URL('../../../../assets/resources/world-v42/heroes.json',import.meta.url)));
const current=new ReferenceHeroes(host,lib);
const previous=JSON.parse(fs.readFileSync(new URL('output/bounds-v41-baseline.json',import.meta.url)));
function transform(p,node){let out=[...p];for(let n=node;n;n=n.parent){const [rx,ry,rz]=n.rotation.map(x=>x*Math.PI/180);let [x,y,z]=out;[y,z]=[y*Math.cos(rx)-z*Math.sin(rx),y*Math.sin(rx)+z*Math.cos(rx)];[x,z]=[x*Math.cos(ry)+z*Math.sin(ry),-x*Math.sin(ry)+z*Math.cos(ry)];[x,y]=[x*Math.cos(rz)-y*Math.sin(rz),x*Math.sin(rz)+y*Math.cos(rz)];out=[x+n.position[0],y+n.position[1],z+n.position[2]];}return out;}
function bounds(root,includeHidden=false){const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];function visit(n){if(!includeHidden&&!n.active)return;if(n.geometry&&!/shadow|GroundContact/i.test(n.name)){for(let i=0;i<n.geometry.positions.length;i+=3){const p=transform(n.geometry.positions.slice(i,i+3),n);for(let k=0;k<3;k++){min[k]=Math.min(min[k],p[k]);max[k]=Math.max(max[k],p[k]);}}}for(const child of n.children)visit(child);}visit(root);return{min:min.map(v=>+v.toFixed(5)),max:max.map(v=>+v.toFixed(5)),size:max.map((v,k)=>+(v-min[k]).toFixed(5))};}
const report={coordinateSystem:'X right, Y up, Z front; model root, no world scale; excludes soft shadows',models:{},busModules:{},busDoorOpen:null};
for(const id of ['rabbit','monkey','penguin','ranger','bus']){
 const scene=new FakeNode('scene'),make=f=>id==='ranger'?f.ranger(scene):id==='bus'?f.vehicle(scene):f.animal(scene,id);
 const a=make(current),now=bounds(a.node),before=previous.models[id];
 report.models[id]={current:now,previous:before,sizeRatio:now.size.map((v,k)=>+(v/before.size[k]).toFixed(4))};
 if(id==='bus'){for(const [name,node]of Object.entries(a.modules))report.busModules[name]=bounds(node,true);a.animate(0,0,1);report.busDoorOpen=bounds(a.node);}
}
fs.writeFileSync(new URL('output/bounds.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));

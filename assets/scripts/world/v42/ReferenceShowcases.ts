import type {Node} from 'cc';
import {WorldV4Geometry} from '../v4/WorldV4Geometry';
import type {ReferenceAnimatedModel,ReferenceVehicleModel} from './ReferenceHeroes';

export type ReferenceShowcaseKind='garage'|'pets';
export type ReferenceShowcaseProp='garage'|'treehouse'|'pool'|'cottage'|'tree';
export interface ReferenceShowcaseFactory {
 group(parent:Node,name:string):Node;
 mesh(parent:Node,name:string,geometry:WorldV4Geometry,transparent?:boolean,family?:string):Node;
 referenceProp(parent:Node,kind:ReferenceShowcaseProp,name?:string):Node;
 animal(parent:Node,species:'rabbit'|'monkey'|'penguin',name?:string):ReferenceAnimatedModel;
 ranger(parent:Node):ReferenceAnimatedModel;
 vehicle(parent:Node):ReferenceVehicleModel;
}
export interface ReferenceShowcase {
 readonly node:Node;
 readonly camera:{x:number;y:number;z:number};
 readonly look:{x:number;y:number;z:number};
 readonly fov:number;
 animate(time:number):void;
 apply(levels:Record<string,number>,selected:string):void;
 resize(aspect:number):void;
}
const palette={wood:'#b58d54',bark:'#83623e',cream:'#e9d4a8',green:'#477044',grass:'#91a75c',stone:'#b3b8a0',gold:'#dbb665',leaf:'#638746'};
const hash=(i:number,j:number)=>{const v=Math.sin(i*173.83+j*91.17)*41157.538;return v-Math.floor(v);};
const set=(node:Node,x:number,y:number,z:number,scale=1,yaw=0)=>{node.setPosition(x,y,z);node.setScale(scale,scale,scale);node.setRotationFromEuler(0,yaw,0);return node;};
function fern(g:WorldV4Geometry,x:number,y:number,z:number,size:number,seed:number):void {
 for(let i=0;i<7;i++)g.surface(15).leaf(x,y,z,size*(.65+hash(i,seed)*.35),size*.34,palette.leaf,i*.94+seed,.20+hash(seed,i)*.45);
}
function flower(g:WorldV4Geometry,x:number,y:number,z:number,seed:number):void {
 g.surface(-1).pipe({x,y,z},{x,y:y+.28,z},.012,'#527244',5);
 for(let i=0;i<6;i++){const a=i*Math.PI/3;g.disc(x+Math.cos(a)*.075,y+.29,z+Math.sin(a)*.075,.066,.05,'#fff2d0',a,8);}
 g.sphere(x,y+.30,z,.041,.024,.041,'#e0ae43',0,8,5);
}
function lantern(g:WorldV4Geometry,x:number,y:number,z:number,s=1):void {
 g.surface(-1).box(x,y,z,.25*s,.36*s,.23*s,'#f5d681',0,.045*s).box(x,y+.23*s,z,.34*s,.09*s,.30*s,'#665036',0,.03*s).box(x,y-.23*s,z,.32*s,.07*s,.29*s,'#665036',0,.03*s);
 for(const side of [-1,1])for(const depth of [-1,1])g.pipe({x:x+side*.13*s,y:y-.18*s,z:z+depth*.12*s},{x:x+side*.13*s,y:y+.18*s,z:z+depth*.12*s},.018*s,'#80613b',6);
 g.curve([{x:x-.09*s,y:y+.28*s,z},{x:x-.09*s,y:y+.40*s,z},{x:x+.09*s,y:y+.40*s,z},{x:x+.09*s,y:y+.28*s,z}],.018*s,'#80613b',6);
}
function commonGarden(factory:ReferenceShowcaseFactory,node:Node,kind:ReferenceShowcaseKind):void {
 const ground=new WorldV4Geometry();
 // A continuous garden extends behind the portrait frustum instead of exposing
 // the back edge of a finite presentation platform above the companions.
 factory.mesh(node,kind+'_LivingGrassGround',new WorldV4Geometry().surface(-1).box(0,-.18,-100,180,.30,240,palette.grass,0,.1),false,'terrain');
 // Actual broad 3D ground and a layered stone forecourt, not an image behind the actors.
 if(kind==='garage'){
  ground.surface(5).box(0,-.015,2.5,16,.12,17,'#c5b38c',0,.12);
  for(let z=-5;z<11;z+=.88)for(let x=-7.5;x<8;x+=1.16){const i=Math.round((z+5)*5+x*7);ground.surface(5).box(x+(Math.round(z/.88)%2? .48:0),.055+hash(i,4)*.012,z,1.07,.045,.78,i%3?'#c7b28a':'#b9a782',0,.06);}
 }else{
  ground.worldSurface(0).disc(0,-.015,1,7.4,7.0,'#c3b183',0,48).worldSurface(0).disc(0,.005,1,5.8,5.1,'#d4bd8c',0,48);
  for(let i=0;i<25;i++){const a=i*.81,r=3.1+hash(i,2)*2.2;ground.surface(5).sphere(Math.sin(a)*r,.07,1+Math.cos(a)*r,.16+hash(i,1)*.12,.08,.12+hash(i,8)*.10,'#b9b69b',a,10,7);}
 }
 const garden=new WorldV4Geometry();
 for(let i=0;i<70;i++){
  const angle=i*2.399,r=kind==='garage'?6.6+hash(i,9)*4:4.0+hash(i,9)*3.2,x=Math.cos(angle)*r,z=Math.sin(angle)*r-1;
  if(kind==='garage'&&z>-1&&Math.abs(x)<7.2)continue;
  fern(garden,x,.04,z,.42+hash(i,11)*.35,i);if(i%2===0)flower(garden,x+.22,.05,z+.14,i);
 }
 factory.mesh(node,kind+'_GroundAndCourtyard',ground);factory.mesh(node,kind+'_GardenFlowersAndFerns',garden);
 const trees=kind==='garage'?[[-8,-8,1.4],[7,-9,1.45],[-10,-1,1.35],[10,-3,1.6],[-3,-15,1.8],[5,-17,1.7]]:[[-10,-8,1.3],[6,-12,1.35],[-18,-27,1.55],[-11,-29,1.45],[-4,-30,1.5],[3,-28,1.45]];
 for(let i=0;i<trees.length;i++){const [x,z,scale]=trees[i];set(factory.referenceProp(node,'tree',`${kind}_FramingTree_${i}`),x,0,z,scale,i*52);}
}
function toolBench(factory:ReferenceShowcaseFactory,node:Node):void {
 const g=new WorldV4Geometry().surface(1);
 g.box(3.7,1.03,2.6,2.15,.17,.95,palette.wood,0,.055);
 for(const x of [2.78,4.62])for(const z of [2.25,2.95])g.box(x,.50,z,.12,1.0,.12,palette.bark,0,.018);
 g.surface(-1).box(3.45,1.145,2.6,.83,.055,.79,'#d5c79c',0,.015);
 g.box(3.12,1.38,2.56,.63,.39,.44,'#4a6e49',0,.055).box(3.12,1.59,2.56,.69,.08,.49,'#6c8b58',0,.025).box(3.12,1.40,2.803,.10,.12,.018,'#d2ad61',0,.008);
 g.curve([{x:2.98,y:1.66,z:2.56},{x:2.98,y:1.76,z:2.56},{x:3.26,y:1.76,z:2.56},{x:3.26,y:1.66,z:2.56}],.025,'#a5b092',8);
 g.cylinder(3.90,1.32,2.62,.14,.115,.38,'#d4c5a0',16);
 for(let i=0;i<4;i++){const x=3.81+i*.06;g.pipe({x,y:1.33,z:2.62},{x:x+(i-1.5)*.035,y:1.81+i*.035,z:2.62},.023,i%2?'#a9b3a4':'#b58a49',8);}
 lantern(g,4.39,1.47,2.62,.85);factory.mesh(node,'GarageForegroundToolsWorkbench',g);
}
function garageStage(factory:ReferenceShowcaseFactory,node:Node):{animate:(t:number)=>void;apply:(levels:Record<string,number>,selected:string)=>void}{
 commonGarden(factory,node,'garage');set(factory.referenceProp(node,'garage','ShowcaseRescueGarage'),0,0,-3.1,1.05);
 toolBench(factory,node);
 const vehicle=factory.vehicle(node);set(vehicle.node,-.5,0,1);
 const keeper=factory.ranger(node);set(keeper.node,3.5,0,1.0,1,24);
 const highlights:Record<string,Node>={};
 const winch=new WorldV4Geometry().surface(-1).curve([{x:-.66,y:.42,z:3.43},{x:-.66,y:1.02,z:3.43},{x:.66,y:1.02,z:3.43},{x:.66,y:.42,z:3.43}],.018,'#c7e6a1',8);
 highlights.winch=factory.mesh(vehicle.node,'SelectedWinchSoftOutline',winch,false,'light');
 const tyre=new WorldV4Geometry().surface(-1);const tyreRing=[];for(let i=0;i<=48;i++){const a=i/48*Math.PI*2;tyreRing.push({x:1.56,y:.55+Math.sin(a)*.575,z:1.7+Math.cos(a)*.575});}tyre.curve(tyreRing,.014,'#c7e6a1',6);
 highlights.tyres=factory.mesh(vehicle.node,'SelectedTyreSoftOutline',tyre,false,'light');
 const cabin=new WorldV4Geometry().surface(-1).curve([{x:1.51,y:1.07,z:-1.72},{x:1.51,y:2.34,z:-1.72},{x:1.51,y:2.34,z:-.63},{x:1.51,y:1.07,z:-.63}],.018,'#c7e6a1',8);
 highlights.cabin=factory.mesh(vehicle.node,'SelectedCabinToolPosition',cabin,false,'light');
 return{
  animate(t){vehicle.animate(0,0,.94);keeper.animate(t,false,Math.sin(t*.34)>.98);},
  apply(levels,selected){
   const winchLevel=levels.winch||1,cabinLevel=levels.cabin||1;
   vehicle.modules.winchGuard.active=winchLevel>=2;vehicle.modules.tools.active=winchLevel>=3;vehicle.modules.tyres.active=(levels.tyres||1)>=2;
   vehicle.modules.careKit.active=cabinLevel>=2;vehicle.modules.rack.active=cabinLevel>=4;vehicle.modules.cooler.active=cabinLevel>=7;
   const active=selected==='tyres'||selected==='cabin'?selected:'winch';for(const [id,shape]of Object.entries(highlights))shape.active=id===active;
  },
 };
}
function creekAndBridge(factory:ReferenceShowcaseFactory,node:Node):void {
 const g=new WorldV4Geometry();
 for(let i=0;i<12;i++){const z=-2.5-i*.73,x=2.0+Math.sin(i*.45)*.64;g.surface(6).disc(x,-.005,z,1.14,.7,'#9abeb0',0,24);for(const side of [-1,1])g.surface(5).sphere(x+side*(1.0+hash(i,side)*.14),.1,z,.34+hash(i,4)*.25,.16+hash(i,8)*.2,.4,'#a9b29b',i,12,8);}
 for(let i=0;i<9;i++){const x=-.05+i*.31,y=.22+Math.sin(i/8*Math.PI)*.19;g.surface(1).box(x,y,-6.7,.28,.11,1.52,palette.wood,0,.025);}
 for(const z of [-7.35,-6.05]){for(const x of [0,1.2,2.4])g.surface(1).pipe({x,y:.13,z},{x,y:1.08+Math.sin(x/2.4*Math.PI)*.18,z},.06,palette.bark,8);g.curve([{x:0,y:.94,z},{x:.6,y:1.13,z},{x:1.2,y:1.22,z},{x:1.8,y:1.13,z},{x:2.4,y:.94,z}],.055,palette.wood,8);}
 factory.mesh(node,'CompanionsCreekAndCurvedBridge',g);
}
function petsStage(factory:ReferenceShowcaseFactory,node:Node):{animate:(t:number)=>void;apply:(levels:Record<string,number>,selected:string)=>void}{
 commonGarden(factory,node,'pets');creekAndBridge(factory,node);
 set(factory.referenceProp(node,'treehouse','CompanionsMonkeyTreehouse'),-4.8,0,-6.6,.73,-7);
 set(factory.referenceProp(node,'pool','CompanionsCoolingPool'),4.65,0,-4.4,.53,-12);
 set(factory.referenceProp(node,'cottage','CompanionsRabbitCottage'),-6.3,0,-.7,.45,12);
 const stump=new WorldV4Geometry().surface(4).cylinder(0,.20,.7,1.08,.98,.40,palette.bark,40).surface(1).disc(0,.412,.7,1.055,1.02,'#d5bb7f',0,48);
 for(const radius of [.24,.45,.69,.88])stump.surface(-1).ring(0,.416,.7,radius,.009,'#b29361',40);
 for(let i=0;i<11;i++){const a=i*Math.PI*2/11;fern(stump,Math.sin(a)*1.04,.01,.7+Math.cos(a)*1.02,.28,i);}
 const sideRock=new WorldV4Geometry().surface(5).sphere(2.3,.19,-.3,1.05,.34,.86,'#b5bba4',.3,22,14);
 factory.mesh(node,'CompanionsLivingWoodDisplayStump',stump);factory.mesh(node,'CompanionsPenguinFlatRock',sideRock);
 const ringNode=factory.group(node,'SelectedCompanionWarmRing');set(ringNode,0,0,.7);
 factory.mesh(ringNode,'WarmSelectionRing',new WorldV4Geometry().surface(-1).ring(0,.025,0,1.27,.023,'#f2d37c',56),false,'light');
 const species=['rabbit','monkey','penguin'] as const,animals={} as Record<typeof species[number],ReferenceAnimatedModel>;
 for(const id of species)animals[id]=factory.animal(node,id,'Showcase_'+id);
 const carrots=new WorldV4Geometry().surface(1).cylinder(-2.95,.20,.5,.31,.26,.40,'#b99d66',20);
 for(let i=0;i<5;i++){const x=-3.1+i*.075;carrots.surface(-1).sphere(x,.48,.51,.045,.18,.045,'#dc9c38',i*.3,12,8);fern(carrots,x,.62,.51,.21,i);}
 lantern(carrots,-3.45,.46,.25,.9);factory.mesh(node,'CompanionRabbitCarrotsAndLantern',carrots);
 let selected:'rabbit'|'monkey'|'penguin'='monkey';
 const focusScale={rabbit:1.10,monkey:1.35,penguin:1.65},sideScale={rabbit:.70,monkey:.80,penguin:1.0};
 return{
  animate(t){for(let i=0;i<species.length;i++){const id=species[i];animals[id].animate(t+i*.9,false,id===selected&&Math.sin(t*.42)>.985);}const breath=1+Math.sin(t*1.65)*.012;ringNode.setScale(breath,1,breath);},
  apply(_levels,value){
   selected=value==='rabbit'||value==='penguin'?value:'monkey';const remaining=species.filter(id=>id!==selected);
   set(animals[selected].node,0,.42,.7,focusScale[selected],16);
   set(animals[remaining[0]].node,-2.3,.025,-.1,sideScale[remaining[0]],20);
   set(animals[remaining[1]].node,2.3,.46,-.3,sideScale[remaining[1]],6);
  },
 };
}

/** Call once per page on first entry; the stage starts inactive and never owns world gameplay state. */
export function createReferenceShowcase(factory:ReferenceShowcaseFactory,parent:Node,kind:ReferenceShowcaseKind):ReferenceShowcase {
 const origin=kind==='garage'?500:700,node=factory.group(parent,'ReferenceShowcase_'+kind);node.setPosition(origin,0,0);node.active=false;
 const scene=kind==='garage'?garageStage(factory,node):petsStage(factory,node);
 const baseCamera=kind==='garage'?{x:origin+13.75,y:9.265,z:23.55}:{x:origin+4.7,y:5.7,z:17.0};
 const look=kind==='garage'?{x:origin,y:.465,z:1}:{x:origin,y:.15,z:.2};
 const camera={...baseCamera},fov=kind==='garage'?40:38;
 scene.apply({},kind==='garage'?'winch':'monkey');
 return{
  node,camera,look,fov,
  animate(t){if(node.active&&Number.isFinite(t))scene.animate(t);},
  apply(levels,selected){scene.apply(levels,selected);},
  resize(aspect){const multiplier=Math.max(1,(390/844)/Math.max(.35,Number.isFinite(aspect)?aspect:390/844));camera.x=look.x+(baseCamera.x-look.x)*multiplier;camera.y=look.y+(baseCamera.y-look.y)*multiplier;camera.z=look.z+(baseCamera.z-look.z)*multiplier;},
 };
}

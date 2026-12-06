import type {Node} from 'cc';
import type {WorldV4ModelFactory,V4AnimatedModel} from '../v4/WorldV4Models';
import {WorldV4Geometry} from '../v4/WorldV4Geometry';

export const PUZZLE_VISITOR_SPECIES=['rabbit','monkey','penguin','fox','otter','giraffe','elephant'] as const;
export type PuzzleVisitorSpecies=typeof PUZZLE_VISITOR_SPECIES[number];
export function isPuzzleVisitorSpecies(species:string):species is PuzzleVisitorSpecies{return (PUZZLE_VISITOR_SPECIES as readonly string[]).includes(species);}

/** Original volumetric companions for a short, presentation-only visit.
 * The existing three species keep their authored models. The other four have
 * separate anatomical meshes and rigid moving parts, never portrait planes. */
export function createPuzzleVisitor(factory:WorldV4ModelFactory,parent:Node,species:PuzzleVisitorSpecies):V4AnimatedModel{
 if(species==='rabbit'||species==='monkey'||species==='penguin')return factory.animal(parent,species,'PuzzleVisitor_'+species);
 const node=factory.group(parent,'PuzzleVisitor_'+species),body=factory.group(node,'VisitorBody'),head=factory.group(body,'VisitorHead'),limbs:Node[]=[],ears:Node[]=[];
 const mesh=(p:Node,name:string,g:WorldV4Geometry)=>factory.mesh(p,name,g),g=new WorldV4Geometry(),face=new WorldV4Geometry();
 let headY=1,tail:Node|undefined,trunk:Node|undefined;
 const eye=(x:number,y:number,z:number)=>{face.sphere(x,y,z,.045,.062,.035,'#293B32',0,10,7).sphere(x-.009,y+.019,z+.027,.012,.016,.009,'#FFFBE8',0,8,5);};
 const leg=(x:number,y:number,z:number,width:number,height:number,depth:number,color:string)=>{const n=factory.group(body,'VisitorLeg_'+limbs.length);n.setPosition(x,y,z);mesh(n,'Foot',new WorldV4Geometry().sphere(0,-height*.36,0,width,height*.64,depth,color,0,12,8));limbs.push(n);};
 if(species==='fox'){
  headY=1.12;g.sphere(0,.68,0,.34,.38,.61,'#C67B3C').sphere(0,.72,.30,.27,.30,.32,'#F3DFC2');
  head.setPosition(0,headY,.47);face.sphere(0,0,0,.34,.30,.31,'#D99047').sphere(0,-.10,.18,.25,.18,.26,'#FAE9CA').pipe({x:0,y:-.10,z:.28},{x:0,y:-.12,z:.49},.16,'#F1E1C4',12,.045).sphere(0,-.11,.50,.065,.052,.045,'#28342F');
  for(const x of [-.23,.23]){face.cylinder(x,.32,-.01,.16,.015,.43,'#B66530',10).cylinder(x,.32,.033,.09,.012,.28,'#F6D9B7',9);eye(x*.62,.03,.26);}
  for(const x of [-.24,.24])for(const z of [-.33,.34])leg(x,.37,z,.11,.37,.13,'#805035');
  tail=factory.group(body,'BushyFoxTail');tail.setPosition(0,.72,-.49);mesh(tail,'FoxTailVolume',new WorldV4Geometry().pipe({x:0,y:0,z:0},{x:.16,y:.18,z:-.61},.19,'#C77A3A',12,.25).pipe({x:.16,y:.18,z:-.61},{x:.19,y:.28,z:-.97},.25,'#F1DFC0',12,.025));
 }else if(species==='otter'){
  headY=1.25;g.sphere(0,.64,0,.35,.60,.30,'#816043').sphere(0,.70,.24,.26,.44,.10,'#D5BA87');head.setPosition(0,headY,.03);
  face.sphere(0,0,0,.33,.29,.29,'#8D6949').sphere(0,-.10,.21,.27,.15,.13,'#E3CDA2').sphere(0,-.04,.34,.07,.046,.035,'#3F3930');
  for(const sign of [-1,1]){face.sphere(sign*.30,.13,-.04,.10,.115,.07,'#816043');eye(sign*.13,.035,.26);for(let i=0;i<3;i++)face.pipe({x:sign*.13,y:-.10,z:.29},{x:sign*.43,y:-.05-i*.055,z:.30},.008,'#ECE0BC',5);leg(sign*.19,.17,.08,.15,.15,.23,'#715138');const arm=factory.group(body,'OtterArm_'+sign);arm.setPosition(sign*.33,.84,.1);mesh(arm,'Paw',new WorldV4Geometry().sphere(0,-.19,.10,.095,.23,.11,'#715138'));limbs.push(arm);}
  tail=factory.group(body,'OtterTaperedTail');tail.setPosition(0,.20,-.21);mesh(tail,'TailVolume',new WorldV4Geometry().pipe({x:0,y:0,z:0},{x:.1,y:-.08,z:-.90},.18,'#7A593E',12,.025));
 }else if(species==='giraffe'){
  headY=2.72;g.sphere(0,1.15,0,.40,.47,.66,'#D9AD56').pipe({x:0,y:1.25,z:.36},{x:0,y:2.66,z:.57},.21,'#DBAF5B',12,.16);
  for(let i=0;i<8;i++){const y=1.35+i*.17;g.sphere(i%2?.10:-.10,y,.55+(y-1.35)*.15,.075,.065,.025,'#916339',0,9,6);}
  for(const x of [-.33,.33])for(const z of [-.34,.36]){leg(x,.91,z,.095,.78,.11,'#D0A055');g.sphere(x*1.16,1.23,z,.055,.13,.15,'#94673B',0,9,6);}
  head.setPosition(0,headY,.60);face.sphere(0,0,.08,.24,.25,.37,'#D7AB58').sphere(0,-.08,.35,.22,.16,.20,'#E4C686');
  for(const sign of [-1,1]){face.pipe({x:sign*.12,y:.18,z:0},{x:sign*.13,y:.47,z:-.01},.043,'#A77E41',8).sphere(sign*.13,.48,-.01,.075,.065,.07,'#785638',0,10,6).sphere(sign*.32,.16,-.06,.15,.075,.10,'#D8AC58');eye(sign*.20,.04,.22);}
  tail=factory.group(body,'GiraffeTail');tail.setPosition(0,1.25,-.56);mesh(tail,'TailVolume',new WorldV4Geometry().pipe({x:0,y:0,z:0},{x:0,y:-.53,z:-.13},.025,'#B68946',8).sphere(0,-.55,-.13,.07,.12,.065,'#755334',0,10,7));
 }else{
  headY=1.54;g.sphere(0,1.02,-.12,.64,.67,.91,'#929D9C');for(const x of [-.43,.43])for(const z of [-.63,.43])leg(x,.55,z,.22,.50,.24,'#7F8E8D');head.setPosition(0,headY,.64);face.sphere(0,0,0,.49,.48,.45,'#9EAAA6');
  for(const sign of [-1,1]){const ear=factory.group(head,'ElephantEar_'+sign);ear.setPosition(sign*.46,.04,-.08);mesh(ear,'WideEarVolume',new WorldV4Geometry().sphere(sign*.17,-.02,0,.35,.48,.115,'#8E9C99',0,16,11).sphere(sign*.18,-.02,.09,.23,.33,.045,'#BAC0B2'));ears.push(ear);eye(sign*.29,.04,.38);face.pipe({x:sign*.24,y:-.24,z:.32},{x:sign*.27,y:-.30,z:.62},.06,'#F3E4BB',10,.014);}
  trunk=factory.group(head,'ArticulatedElephantTrunk');trunk.setPosition(0,-.10,.38);mesh(trunk,'CurvedTrunkVolume',new WorldV4Geometry().pipe({x:0,y:0,z:0},{x:0,y:-.53,z:.18},.17,'#8D9D99',14,.12).pipe({x:0,y:-.53,z:.18},{x:0,y:-.76,z:.48},.12,'#8D9D99',14,.08).sphere(0,-.76,.48,.085,.07,.08,'#81918E'));
  tail=factory.group(body,'ElephantTail');tail.setPosition(0,1.13,-.96);mesh(tail,'TailVolume',new WorldV4Geometry().pipe({x:0,y:0,z:0},{x:0,y:-.55,z:-.07},.035,'#879590',8).sphere(0,-.56,-.07,.065,.10,.045,'#606F68',0,8,6));
 }
 mesh(body,'SpeciesBody_'+species,g);mesh(head,'SpeciesFace_'+species,face);
 const radius=species==='elephant'?.85:species==='giraffe'?.6:.47;
 factory.mesh(node,'VisitorGroundContact',new WorldV4Geometry().shadow(0,.018,0,radius,radius*.72,.32),true);
 return{node,body,limbs,ears,animate(time,_moving,celebrate=true){const wave=Math.sin(time*2.6);body.setPosition(0,Math.sin(time*2)*.018,0);head.setRotationFromEuler(celebrate?wave*4:0,wave*8,0);tail?.setRotationFromEuler(0,wave*13,0);trunk?.setRotationFromEuler(wave*9,0,wave*8);ears.forEach((ear,i)=>ear.setRotationFromEuler(0,wave*(i?-9:9),0));if(species==='otter')limbs.slice(2).forEach((arm,i)=>arm.setRotationFromEuler(-28+wave*12,0,i?12:-12));}};
}

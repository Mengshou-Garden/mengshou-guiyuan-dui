import {Camera,Color,Layers,Node,Texture2D,Vec3,geometry,view as ccView} from 'cc';
import {WORLD_V4_TARGETS,WORLD_V4_DECOR_SLOTS,getV4Target,type WorldV4Target} from './WorldV4Content';
import {WorldV4ModelFactory,type V4AnimatedModel,type V4VehicleModel,type V4WorldModels} from './WorldV4Models';
import {WorldV4Geometry} from './WorldV4Geometry';
import {WorldV4Navigation,V4_REGION_CENTERS,V4_WORLD_BOUNDS,v4Height,v4Distance,v4RegionAt,V4_SMALL_BRIDGES,V4_LIFE_BRIDGE,v4LogEnds,type V4NavPoint} from './WorldV4Navigation';
import {createReferenceInterior,type ReferenceInterior} from '../v42/ReferenceInterior';
import {createReferenceShowcase,type ReferenceShowcase} from '../v42/ReferenceShowcases';
import {LifeScenery,type LifeSceneryState} from '../life/LifeScenery';
import {resolveLifeTarget,getResolvedLifeTargets} from '../life/LifeServicePoints';
import type {LifeRelocation} from '../life/LifeCore';
import type {LifeHarvestTargetId} from '../life/LifeWorldFeedback';
import {createPuzzleVisitor,isPuzzleVisitorSpecies,type PuzzleVisitorSpecies} from '../life/LifePuzzleVisitors';
import {WorldV4Quality,type WorldV4QualityMode} from './WorldV4Quality';
import {createLifeDiaryPhotoStage,type LifeDiaryMemory,type LifeDiaryPhotoStage} from '../life/LifeDiaryPhotoStage';
export interface V4CameraPose { yaw:number; pitch:number; zoom:number; locked:boolean }

export interface V4PlacedDecoration {slotId:string;decorationId:string;rotation:number}
export interface V4VisualState {
 storyCompleted:number;pets:readonly string[]|Record<string,boolean>;companions:readonly string[];
 levels:Record<string,number>;flags:readonly string[];life?:LifeSceneryState;
 projects?:readonly {trackId:string;status:string;toLevel?:number}[];
 decorations?:readonly V4PlacedDecoration[]|{placed:readonly V4PlacedDecoration[]};
 rope?:{state:string;targetId:string|null;fixedNear?:boolean;fixedFar?:boolean};
 cargo?:{normalPassengers:number;coldPassengers:number;packages:number}|null;cargoOrigins?:readonly string[];
}
export interface V4VisualObjective {targetId:string;verb?:string;radius?:number;companion?:string}
export interface WorldV4ViewCallbacks {onArrived?:(targetId:string)=>void;onRegionChanged?:(regionId:string)=>void}
export interface V4ViewInteractionContext {position:V4NavPoint;vehiclePosition:V4NavPoint;driving:boolean;grip:number;blocked:boolean;ropeState:'unattached'|'slack'|'pulling'|'loadlocked';ropeTargetId:string|null}
interface SavedUICamera {camera:Camera;priority:number;clearFlags:number;visibility:number}
interface PetActor {species:'rabbit'|'monkey'|'penguin';model:V4AnimatedModel;position:V4NavPoint;path:V4NavPoint[];pathTime:number;home:V4NavPoint;following:boolean;homeBlend:number}
interface WorldAction {verb:string;targetId:string;companion?:string;start:number;duration:number;resolve:()=>void}
const CARGO_CREAM='#e8d6a5';
function finitePoint(p:V4NavPoint):boolean{return Number.isFinite(p.x)&&Number.isFinite(p.z);}
function lerpAngle(a:number,b:number,t:number):number{let d=(b-a+540)%360-180;return a+d*t;}

/** Intersect the visible person's standing volume before falling back to a foot tap.
 * The six modeled silhouettes are at most 2.30 m tall and 1.38 m wide. This
 * small cylinder includes the face/torso from every orbit angle, unlike a
 * ground-only pick which projects a head tap several metres behind its feet. */
function npcRayDistance(ray:geometry.Ray,point:V4NavPoint,ground:number):number|null {
 const o=ray.o,d=ray.d,radius=.74,height=2.36,ox=o.x-point.x,oz=o.z-point.z;
 if(![o.x,o.y,o.z,d.x,d.y,d.z,ground].every(Number.isFinite))return null;
 const a=d.x*d.x+d.z*d.z,b=2*(ox*d.x+oz*d.z),c=ox*ox+oz*oz-radius*radius;
 let enter=0,leave=Infinity;
 if(a<1e-12){if(c>0)return null;}else{const disc=b*b-4*a*c;if(disc<0)return null;const root=Math.sqrt(disc);enter=Math.max(enter,(-b-root)/(2*a));leave=Math.min(leave,(-b+root)/(2*a));}
 if(Math.abs(d.y)<1e-12){if(o.y<ground||o.y>ground+height)return null;}else{const first=(ground-o.y)/d.y,last=(ground+height-o.y)/d.y;enter=Math.max(enter,Math.min(first,last));leave=Math.min(leave,Math.max(first,last));}
 return enter<=leave&&Number.isFinite(enter)&&Math.hypot(d.x,d.y,d.z)>1e-9?enter:null;
}

/** The V4 view never rewards or advances a mission. Core owns every game-state transition. */
export class WorldV4View {
 readonly root:Node;readonly navigation:WorldV4Navigation;
 private readonly factory:WorldV4ModelFactory;private world!:V4WorldModels;private lifeScenery!:LifeScenery;private cameraLocked=false;
 private cameraNode!:Node;private camera!:Camera;private readonly uiCameras:SavedUICamera[]=[];
 private ranger!:V4AnimatedModel;private bus!:V4VehicleModel;private pets:PetActor[]=[];
 private wild:Array<{target:WorldV4Target;model:V4AnimatedModel;offset:number}>=[];private readonly loadedWild=new Set<string>();
 private objectiveMarker!:Node;private destinationMarker!:Node;private objective:V4VisualObjective|null=null;
 private readonly ropeSegments:Node[]=[];private readonly cargoModels:Array<{species:'rabbit'|'monkey'|'penguin';model:V4AnimatedModel}>=[];private readonly packageModels:Node[]=[];
 private readonly decorations=new Map<string,{key:string;node:Node}>();
 private readonly quality=new WorldV4Quality();
 private puzzleVisitor:{species:PuzzleVisitorSpecies;model:V4AnimatedModel;point:V4NavPoint;started:number}|null=null;
 private diaryPhoto:LifeDiaryPhotoStage|null=null;
 private person:V4NavPoint={x:2.8,z:38};private vehicle:V4NavPoint={x:0,z:37};
 private drive=false;private path:V4NavPoint[]=[];private destinationId='';private lastBlocked=false;
 private progress:V4VisualState={storyCompleted:0,pets:[],companions:[],levels:{},flags:[]};
 private time=0;private vehicleHeading=-40;private rangerHeading=-10;private cameraYaw=-.10;private cameraZoom=30/34.4;private cameraDistance=30;private cameraPitch=25;private requestedPitch=25;private introductory=true;
 private cameraLook=new Vec3(0,.85,31.4);private focus:V4NavPoint|null={x:0,z:34.4};private currentRegion='camp';
 private presentation='world';private interior:ReferenceInterior|null=null;
 private readonly showcases=new Map<string,ReferenceShowcase>();private showcaseSelection='';
 private doorOpen=0;private action:WorldAction|null=null;private logAngle=0;private bridgeAngle=0;
 private disposed=false;private lastCull=-100;private lastDecorationKey='';private lastRopeState='unattached';
 private savedFramingApplied=false;
 constructor(scene:Node,private readonly callbacks:WorldV4ViewCallbacks={}){
  this.factory=new WorldV4ModelFactory();this.root=new Node('WorldV4_Connected3DWorld');this.navigation=new WorldV4Navigation(WORLD_V4_TARGETS);
  try{
   this.root.layer=Layers.Enum.DEFAULT;scene.addChild(this.root);
   for(const c of scene.getComponentsInChildren(Camera)){this.uiCameras.push({camera:c,priority:c.priority,clearFlags:c.clearFlags,visibility:c.visibility});c.priority+=20;c.clearFlags=Camera.ClearFlag.DEPTH_ONLY;c.visibility&=~Layers.Enum.DEFAULT;}
   this.cameraNode=this.factory.group(this.root,'WorldPerspectiveCamera');this.camera=this.cameraNode.addComponent(Camera);this.camera.projection=Camera.ProjectionType.PERSPECTIVE;this.camera.priority=-10;this.camera.visibility=Layers.Enum.DEFAULT;this.camera.clearFlags=Camera.ClearFlag.SOLID_COLOR;this.camera.clearColor=new Color(183,215,219,255);this.camera.fov=46;this.camera.near=.1;this.camera.far=220;
   this.world=this.factory.world(this.root,this.navigation);
   this.lifeScenery=new LifeScenery(this.factory,this.root,this.navigation);
   this.bus=this.factory.vehicle(this.root);this.bus.node.setPosition(this.vehicle.x,this.factory.groundHeight(this.vehicle.x,this.vehicle.z),this.vehicle.z);this.bus.node.setRotationFromEuler(0,this.vehicleHeading,0);
   this.ranger=this.factory.ranger(this.root);this.ranger.node.setPosition(this.person.x,this.factory.groundHeight(this.person.x,this.person.z),this.person.z);this.ranger.node.setRotationFromEuler(0,this.rangerHeading,0);
   for(const species of ['rabbit','monkey','penguin'] as const){const target=getV4Target(`camp-${species}-home`)!;const position={x:target.position.x+1.1,z:target.position.z+.8};const model=this.factory.animal(this.root,species,`Resident_${species}`);model.node.setScale(1.2,1.2,1.2);model.node.setPosition(position.x,this.factory.groundHeight(position.x,position.z),position.z);this.pets.push({species,model,position:{...position},path:[],pathTime:0,home:position,following:false,homeBlend:species==='rabbit'?0:1});}
   for(const target of WORLD_V4_TARGETS){if(target.kind!=='animal'||target.id.startsWith('life-'))continue;const species=target.companion||'rabbit',model=this.factory.animal(this.root,species,`RescueAnimal_${target.id}`);model.node.setPosition(target.position.x,this.factory.groundHeight(target.position.x,target.position.z),target.position.z);model.node.setScale(1.16,1.16,1.16);model.node.setRotationFromEuler(0,20+this.wild.length*45,0);this.wild.push({target,model,offset:this.wild.length*.7});}
   this.objectiveMarker=this.factory.mesh(this.root,'ObjectiveGroundRing',new WorldV4Geometry().ring(0,.04,0,1.2,.055,'#e6bd65',40).ring(0,.045,0,1.39,.022,'#f8e5ad',40));this.objectiveMarker.active=false;
   this.destinationMarker=this.factory.mesh(this.root,'DestinationGroundCircle',new WorldV4Geometry().ring(0,.04,0,.45,.027,'#e9e4b7',24));this.destinationMarker.active=false;
   for(let i=0;i<18;i++){const n=this.factory.mesh(this.world.rope,`RopeSegment_${i}`,new WorldV4Geometry().pipe({x:0,y:0,z:0},{x:0,y:0,z:1},.032,'#d7bd7c',7));this.ropeSegments.push(n);}this.world.rope.active=false;
   for(let i=0;i<3;i++){const n=this.factory.mesh(this.bus.node,`TransportedCargo_${i}`,new WorldV4Geometry().box(0,0,0,.6,.45,.65,'#bc995e',0,.04).box(0,.03,.34,.09,.45,.04,CARGO_CREAM));n.setPosition((i-1)*.65,3.35,-1.1);n.active=false;this.packageModels.push(n);}
   this.setProgress(this.progress);this.updateCamera(1,true);this.update(0);
  }catch(e){this.destroy();throw e;}
 }
 /** Restore one atomic core snapshot; never resets an active winch job to the camp. */
 restoreSpatial(snapshot:{player:V4NavPoint;vehicle:V4NavPoint;driving:boolean}):boolean {
  if(!snapshot||!snapshot.player||!snapshot.vehicle||!finitePoint(snapshot.player)||!finitePoint(snapshot.vehicle)||typeof snapshot.driving!=='boolean')return false;
  const b=V4_WORLD_BOUNDS,inBounds=(p:V4NavPoint)=>p.x>=b.minX&&p.x<=b.maxX&&p.z>=b.minZ&&p.z<=b.maxZ;if(!inBounds(snapshot.player)||!inBounds(snapshot.vehicle))return false;
  const car=this.navigation.nearestWalkable(snapshot.vehicle,{flags:this.navigationFlags(),driving:true},1.6),person=this.navigation.nearestWalkable(snapshot.player,{flags:this.navigationFlags(),driving:false},1.6);if(!car||!person)return false;
  // Spatial restoration must retain an already restored orbit/lock. The reset
  // button alone owns the default pitch/zoom, including on a resumed save.
  this.savedFramingApplied=true;this.vehicle=car;this.person=person;this.drive=snapshot.driving&&this.progress.rope?.state!=='loadlocked';if(this.drive)this.person={...car};this.path=[];this.destinationId='';this.lastBlocked=false;this.introductory=false;this.focus=null;this.destinationMarker.active=false;this.ranger.node.active=!this.drive;this.bus.node.setPosition(car.x,this.factory.groundHeight(car.x,car.z),car.z);this.ranger.node.setPosition(this.person.x,this.factory.groundHeight(this.person.x,this.person.z),this.person.z);this.updateCamera(0,true);this.update(0);return true;
 }
 /** Migration recovery is explicit and based on the same legal workpoints as core content. */
 recoverInteractionPlacement(targetId:string):boolean {
  const anchor=getV4Target(`${targetId}-anchor`)||getV4Target(targetId);if(!anchor)return false;const car=this.navigation.nearestWalkable(anchor.position,{flags:this.navigationFlags(),driving:true},3.2);if(!car)return false;
  const person=this.navigation.nearestWalkable({x:car.x+2,z:car.z},{flags:this.navigationFlags()},3.2);return !!person&&this.restoreSpatial({player:person,vehicle:car,driving:false});
 }
 get playerPosition():V4NavPoint{return this.drive?{...this.vehicle}:{...this.person};}
 get position():V4NavPoint{return this.playerPosition;}
 get vehiclePosition():V4NavPoint{return {...this.vehicle};}
 getSpatial():{player:V4NavPoint;vehicle:V4NavPoint;driving:boolean}{return{player:this.playerPosition,vehicle:this.vehiclePosition,driving:this.drive};}
 get driving():boolean{return this.drive;}
 get meshStats(){return {meshes:this.factory.meshCount,triangles:this.factory.triangles,vertices:this.factory.vertices,activeChunks:this.world?.chunks.filter(c=>c.node.active).length||0,totalChunks:this.world?.chunks.length||0,loadedChunks:this.world?.chunks.filter(c=>c.loaded).length||0,activeUpperBound:this.factory.activeStats(),buffers:this.factory.bufferStats(),liveDecorations:this.decorations.size,worldBounds:V4_WORLD_BOUNDS,life:this.lifeScenery?.stats,quality:this.getQualityState(),puzzleVisitor:this.puzzleVisitor?.species||null,diaryPhoto:this.diaryPhoto?.memory||null};}
 getQualityState(){return{mode:this.quality.mode,effective:this.quality.effective,averageFrameMs:this.quality.averageFrameMs};}
 setQuality(mode:WorldV4QualityMode):void{if(this.quality.set(mode)){this.lastCull=-100;this.applySceneryQuality();}}
 private applySceneryQuality():void{const detailed=this.quality.effective==='fine';for(const chunk of this.world?.chunks||[])for(const node of chunk.node.children)if(node.name==='NearTerrainPathsAndFlora'||node.name==='SoftVegetationContact')node.active=detailed;}
 /** Optional five-second visit. No player relocation, adoption, task reward or save write. */
 showPuzzleVisitor(species:string):boolean{
  if(this.disposed||this.presentation!=='world'||this.action||this.drive||this.puzzleVisitor||this.diaryPhoto||!isPuzzleVisitorSpecies(species))return false;
  const point={x:9.1,z:85.1},model=createPuzzleVisitor(this.factory,this.root,species);model.node.setPosition(point.x,this.factory.groundHeight(point.x,point.z),point.z);model.node.setRotationFromEuler(0,18,0);
  this.puzzleVisitor={species,model,point,started:this.time};this.path=[];this.destinationId='';this.destinationMarker.active=false;this.lastCull=-100;this.updateCamera(0,true);return true;
 }
 private endPuzzleVisitor():void{if(!this.puzzleVisitor)return;this.factory.release(this.puzzleVisitor.model.node);this.puzzleVisitor=null;this.lastCull=-100;this.updateCamera(0,true);}
 /** Returns an idempotent release, or null for a memory not earned by this save. */
 prepareLifeDiaryPhoto(memory:LifeDiaryMemory='home'):(()=>void)|null{
  if(this.disposed||this.presentation!=='world'||this.action||this.drive||this.puzzleVisitor)return null;
  this.endLifeDiaryPhoto();
  const stage=createLifeDiaryPhotoStage(this.factory,this.root,this.progress.life,memory,this.navigation.buildings);if(!stage)return null;
  this.diaryPhoto=stage;this.lifeScenery.setPhotoActorsHidden(true);this.ranger.node.active=false;this.objectiveMarker.active=false;this.destinationMarker.active=false;
  this.lastCull=-100;this.lifeScenery.update(this.time,stage.center);this.update(0);this.updateCamera(0,true);
  return()=>{if(this.diaryPhoto===stage)this.endLifeDiaryPhoto();};
 }
 private endLifeDiaryPhoto():void{if(!this.diaryPhoto)return;const stage=this.diaryPhoto;this.diaryPhoto=null;stage.destroy();this.lifeScenery?.setPhotoActorsHidden(false);this.ranger.node.active=!this.drive;this.destinationMarker.active=this.path.length>0;this.setObjective(this.objective);this.lastCull=-100;if(!this.disposed){this.lifeScenery?.update(this.time,this.visualCenter);this.updateCamera(0,true);}}
 private get visualCenter():V4NavPoint{return this.diaryPhoto?.center||this.puzzleVisitor?.point||this.lifeScenery?.placementPreviewPoint||this.focus||this.playerPosition;}
 setSurfaceAtlas(texture:Texture2D):void{this.factory.setSurfaceAtlas(texture);}
 /** Presentation-only room; entering Settings never changes saved travel or mission state. */
 setPresentation(panel:string,selection?:string):void{
  const next=['settings','garage','pets'].includes(panel)?panel:'world';if(this.disposed)return;
  if(next!=='world'){this.endPuzzleVisitor();this.endLifeDiaryPhoto();}
  if((next==='garage'||next==='pets')&&(!this.showcases.has(next))){this.showcases.set(next,createReferenceShowcase(this.factory,this.root,next));}
  const stage=this.showcases.get(next);if(stage){stage.apply(this.progress.levels,selection||'');const size=ccView?.getVisibleSize?.();stage.resize(size?size.width/size.height:390/844);}
  if(next===this.presentation&&selection===this.showcaseSelection)return;
  for(const [id,scene]of this.showcases)scene.node.active=id===next;
  if(next==='settings'){if(!this.interior)this.interior=createReferenceInterior(this.factory,this.root);this.interior.node.active=true;}
  else if(this.interior)this.interior.node.active=false;
  this.presentation=next;this.showcaseSelection=selection||'';this.updateCamera(0,true);
 }
 targets():readonly WorldV4Target[]{return WORLD_V4_TARGETS.map(t=>this.getTarget(t.id)!);}
 getTarget(id:string):WorldV4Target|undefined{const base=getV4Target(id);if(!base)return undefined;const life=resolveLifeTarget(this.progress.life,id);return life?{...base,label:life.label,position:life.position,region:life.region as WorldV4Target['region']}:base;}
 distanceToTarget(id:string):number{const t=this.getTarget(id);return t?v4Distance(this.playerPosition,t.position):Infinity;}
 getInteractionContext():V4ViewInteractionContext {
  const near=WORLD_V4_TARGETS.find(t=>t.surface==='mud'&&v4Distance(this.vehicle,t.position)<3.6),level=this.progress.levels.tyres||1;
  const rope=this.progress.rope||{state:'unattached',targetId:null};
  return {position:this.playerPosition,vehiclePosition:this.vehiclePosition,driving:this.drive,grip:near?.surface==='mud'?.65+Math.min(level-1,9)*.065:1.25+Math.min(level-1,9)*.07,blocked:this.lastBlocked,ropeState:rope.state as V4ViewInteractionContext['ropeState'],ropeTargetId:rope.targetId};
 }
 setProgress(progress:V4VisualState):void {
  this.progress=progress;this.lifeScenery?.apply(progress.life);if(this.objective)this.setObjective(this.objective);if(progress.cargoOrigins){this.loadedWild.clear();progress.cargoOrigins.forEach(id=>this.loadedWild.add(id));}else if(!progress.cargo||progress.cargo.normalPassengers+progress.cargo.coldPassengers===0)this.loadedWild.clear();const unlocked=(s:string)=>Array.isArray(progress.pets)?progress.pets.includes(s):!!(progress.pets as Record<string,boolean>)[s];
  for(const p of this.pets){p.following=progress.companions.includes(p.species)&&unlocked(p.species);p.model.node.active=unlocked(p.species);}
  const levels=progress.levels;
  for(const [id,nodes]of Object.entries(this.world.upgrades)){const track=id.includes('monkey')?'monkey_home':id.includes('penguin')?'penguin_home':id.includes('rabbit')?'rabbit_home':'cabin';const level=levels[track]||1;nodes.forEach((n,i)=>n.active=level>=[2,5,8][i]);}
  this.bus.modules.winchGuard.active=(levels.winch||1)>=2;this.bus.modules.tyres.active=(levels.tyres||1)>=2;this.bus.modules.careKit.active=(levels.cabin||1)>=2;this.bus.modules.rack.active=(levels.cabin||1)>=4;this.bus.modules.cooler.active=(levels.cabin||1)>=7||progress.flags.includes('basic-cooling');this.bus.modules.tools.active=(levels.winch||1)>=3;
  const cargo=progress.cargo;this.cargoModels.forEach(p=>p.model.node.active=false);const riders:Array<'rabbit'|'monkey'|'penguin'>=[];let normal=cargo?.normalPassengers||0,cold=cargo?.coldPassengers||0;
  for(const id of progress.cargoOrigins||[]){const species=getV4Target(id)?.companion||'rabbit',available=species==='penguin'?cold:normal,count=Math.min(2,available);for(let i=0;i<count;i++)riders.push(species);if(species==='penguin')cold-=count;else normal-=count;}while(normal-->0)riders.push('rabbit');while(cold-->0)riders.push('penguin');
  riders.slice(0,4).forEach((species,i)=>{let candidate=this.cargoModels.find(p=>p.species===species&&!p.model.node.active);if(!candidate){const model=this.factory.animal(this.bus.node,species,`VisiblePassenger_${species}_${this.cargoModels.length}`);candidate={species,model};this.cargoModels.push(candidate);}candidate.model.node.active=true;candidate.model.node.setPosition(i%2?-.67:.67,1.35,.5-Math.floor(i/2)*1.25);const s=i%2?.51:.58;candidate.model.node.setScale(s,s,s);candidate.model.node.setRotationFromEuler(0,i%2?-90:90,0);});this.packageModels.forEach((n,i)=>n.active=!!cargo&&i<cargo.packages);if(cargo?.packages)this.bus.modules.rack.active=true;
  for(const [id,node]of Object.entries(this.world.construction)){const track=id.includes('rabbit')?'rabbit_home':id.includes('monkey')?'monkey_home':id.includes('penguin')?'penguin_home':null;node.active=!!progress.projects?.some(p=>p.status==='running'&&(track?p.trackId===track:['winch','tyres','cabin'].includes(p.trackId)));}
  for(const bridge of V4_SMALL_BRIDGES){const fixed=progress.flags.includes(bridge.flag);this.world.smallBridges[bridge.id]?.forEach((n,i)=>n.setRotationFromEuler(fixed?0:i?14:-14,0,0));}
  this.world.rock.setPosition(progress.flags.includes('canopy-rock-cleared')?38:34,this.factory.groundHeight(34,-64),progress.flags.includes('canopy-rock-cleared')?-67:-64);for(const [id,node]of Object.entries(this.world.floatLinks))node.active=progress.flags.includes(`${id}-linked`);
  if(progress.rope?.state==='loadlocked'&&this.drive){this.path=[];this.destinationMarker.active=false;}
  const placed=Array.isArray(progress.decorations)?progress.decorations:progress.decorations?(progress.decorations as {placed:readonly V4PlacedDecoration[]}).placed:[];
  const key=JSON.stringify(placed);if(key!==this.lastDecorationKey){this.lastDecorationKey=key;const active=new Set<string>();for(const d of placed){active.add(d.slotId);const hash=`${d.decorationId}:${d.rotation}`;const previous=this.decorations.get(d.slotId);if(previous?.key===hash)continue;if(previous)this.factory.release(previous.node);const slot=WORLD_V4_DECOR_SLOTS.find(s=>s.id===d.slotId);if(!slot)continue;const node=this.factory.decoration(this.root,d.decorationId);node.setPosition(slot.position.x,this.factory.groundHeight(slot.position.x,slot.position.z),slot.position.z);node.setRotationFromEuler(0,d.rotation,0);this.decorations.set(d.slotId,{key:hash,node});}for(const [id,d]of this.decorations)if(!active.has(id)){this.factory.release(d.node);this.decorations.delete(id);}}
 }
 setObjective(objective:V4VisualObjective|null):void {this.objective=objective;const t=objective&&this.getTarget(objective.targetId);this.objectiveMarker.active=!!t;if(t)this.objectiveMarker.setPosition(t.position.x,this.factory.groundHeight(t.position.x,t.position.z)+.015,t.position.z);}
 pointFromScreen(x:number,y:number):V4NavPoint|null{
  if(this.disposed||this.presentation!=='world'||!Number.isFinite(x)||!Number.isFinite(y))return null;
  const ray=new geometry.Ray();this.camera.screenPointToRay(x,y,ray);const o=ray.o,d=ray.d;
  if(![o.x,o.y,o.z,d.x,d.y,d.z].every(Number.isFinite)||d.y>=-.00001)return null;
  let near=Math.max(0,(3.8-o.y)/d.y),far=Math.min(220,(-.5-o.y)/d.y);const bounds=V4_WORLD_BOUNDS;
  for(const [origin,direction,min,max]of [[o.x,d.x,bounds.minX,bounds.maxX],[o.z,d.z,bounds.minZ,bounds.maxZ]]){if(Math.abs(direction)<.00001){if(origin<min||origin>max)return null;}else{const a=(min-origin)/direction,b=(max-origin)/direction;near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));}}
  if(near>far)return null;const difference=(t:number)=>o.y+d.y*t-this.factory.groundHeight(o.x+d.x*t,o.z+d.z*t),step=.15/(Math.hypot(d.x,d.z)||1);let left=near,previous=difference(left);
  for(let right=Math.min(far,left+step);right<=far&&left<far;right=Math.min(far,right+step)){const next=difference(right);if(previous>=0&&next<=0){let a=left,b=right;for(let i=0;i<18;i++){const middle=(a+b)*.5;if(difference(middle)>0)a=middle;else b=middle;}const t=(a+b)*.5;return{x:o.x+d.x*t,z:o.z+d.z*t};}left=right;previous=next;}
  return null;
 }
 moveToPoint(x:number,z:number):boolean {
  if(this.disposed||!Number.isFinite(x)||!Number.isFinite(z))return false;
  if(this.drive&&this.progress.rope?.state==='loadlocked'){this.lastBlocked=true;return false;}
  const state={flags:this.navigationFlags(),driving:this.drive},end=this.navigation.nearestWalkable({x,z},state,3.2);if(!end){this.lastBlocked=true;return false;}
  const start=this.navigation.nearestWalkable(this.playerPosition,state,1.2);if(!start){this.lastBlocked=true;return false;}
  const path=this.navigation.path(start,end,state);if(!path){this.lastBlocked=true;return false;}
  this.endPuzzleVisitor();this.endLifeDiaryPhoto();this.path=path;this.destinationId='';if(this.introductory){this.introductory=false;this.cameraZoom=1;this.requestedPitch=35;}this.focus=null;this.lastBlocked=false;this.destinationMarker.active=true;this.destinationMarker.setPosition(end.x,this.factory.groundHeight(end.x,end.z)+.02,end.z);return true;
 }
 get guidedTarget():WorldV4Target|undefined {
  return this.path.length&&this.destinationId?this.getTarget(this.destinationId):undefined;
 }
 moveToTarget(id:string):boolean {
  const t=this.getTarget(id);if(!t)return false;const ok=this.moveToPoint(t.position.x,t.position.z);if(ok)this.destinationId=id;return ok;
 }
 setDriving(driving:boolean):boolean {
  if(this.disposed||this.drive===driving)return true;
  this.endLifeDiaryPhoto();
  if(driving){if(v4Distance(this.person,this.vehicle)>5.5||this.progress.rope?.state==='loadlocked'||!this.navigation.clearSegment(this.person,this.vehicle,{flags:this.navigationFlags()}))return false;this.drive=true;this.ranger.node.active=false;this.person={...this.vehicle};}
  else{const angle=this.vehicleHeading*Math.PI/180,candidates:V4NavPoint[]=[];for(const d of [2.0,2.5,3.0])for(const side of [1,-1])candidates.push({x:this.vehicle.x+Math.cos(angle)*d*side,z:this.vehicle.z-Math.sin(angle)*d*side});candidates.push({x:this.vehicle.x-Math.sin(angle)*3.5,z:this.vehicle.z-Math.cos(angle)*3.5});const exit=candidates.find(p=>this.navigation.walkable(p,{flags:this.navigationFlags()})&&this.navigation.clearSegment(this.vehicle,p,{flags:this.navigationFlags()}));if(!exit)return false;this.person=exit;this.drive=false;this.ranger.node.active=true;this.ranger.node.setPosition(exit.x,this.factory.groundHeight(exit.x,exit.z),exit.z);}
  this.path=[];this.destinationMarker.active=false;this.destinationId='';if(this.introductory){this.introductory=false;this.cameraZoom=1;this.requestedPitch=35;}this.focus=null;this.lastBlocked=false;return true;
 }
 private navigationFlags():readonly string[]{return this.progress.life?.buildings.bridge?.complete?[...this.progress.flags,V4_LIFE_BRIDGE.flag]:this.progress.flags;}
 get isCameraLocked():boolean{return this.cameraLocked;}
 previewLifeHouse(choice:'sheltered'|'near-care'|null):void{const before=this.lifeScenery?.placementPreviewPoint;this.lifeScenery?.previewHouse(choice);if(before||this.lifeScenery?.placementPreviewPoint){this.updateCamera(0,true);this.lastCull=-100;}}
 getLifeHarvestScreenTargets():Array<{id:LifeHarvestTargetId;label:string;x:number;y:number;world:{x:number;y:number;z:number}}>{if(this.disposed||this.presentation!=='world'||!this.lifeScenery||typeof this.camera.worldToScreen!=='function')return [];return this.lifeScenery.harvestTargets.filter(t=>v4Distance(this.playerPosition,t.world)<24).map(t=>{const p=this.camera.worldToScreen(new Vec3(t.world.x,t.world.y,t.world.z));return {...t,x:p.x,y:p.y};}).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));}
 pickLifeHarvestTarget(x:number,y:number):LifeHarvestTargetId|null{if(this.disposed||this.presentation!=='world')return null;const screen=this.getLifeHarvestScreenTargets().map(t=>({...t,d:Math.hypot(t.x-x,t.y-y)})).sort((a,b)=>a.d-b.d);if(screen[0]?.d<30)return screen[0].id;const p=this.pointFromScreen(x,y);if(!p)return null;const world=this.lifeScenery.harvestTargets.map(t=>({...t,d:v4Distance(p,t.world)})).filter(t=>v4Distance(this.playerPosition,t.world)<24).sort((a,b)=>a.d-b.d);return world[0]?.d<1.15?world[0].id:null;}
 getLifeNpcInteraction(npcId:string):{npcId:string;targetId:string;label:string;distance:number;position:V4NavPoint}|null{const a=this.lifeScenery.npcTargets.find(t=>t.npcId===npcId);return a?{npcId:a.npcId,targetId:a.targetId,label:a.label,position:{...a.position},distance:v4Distance(this.playerPosition,a.position)}:null;}
 pickLifeNpc(x:number,y:number):{npcId:string;targetId:string;label:string;distance:number;position:V4NavPoint}|null{
  if(this.disposed||this.presentation!=='world'||!Number.isFinite(x)||!Number.isFinite(y))return null;
  const targets=this.lifeScenery.npcTargets;if(!targets.length)return null;
  const ray=new geometry.Ray();this.camera.screenPointToRay(x,y,ray);
  if(!ray.o||!ray.d||![ray.o.x,ray.o.y,ray.o.z,ray.d.x,ray.d.y,ray.d.z].every(Number.isFinite))return null;
  const p=this.pointFromScreen(x,y),directionLength=ray.d.x*ray.d.x+ray.d.y*ray.d.y+ray.d.z*ray.d.z;
  if(directionLength<1e-12)return null;
  const groundLimit=p?((p.x-ray.o.x)*ray.d.x+(this.factory.groundHeight(p.x,p.z)-ray.o.y)*ray.d.y+(p.z-ray.o.z)*ray.d.z)/directionLength:Infinity;
  let picked:string|undefined,nearest=Infinity;
  for(const target of targets){const hit=npcRayDistance(ray,target.position,this.factory.groundHeight(target.position.x,target.position.z));if(hit!==null&&hit<=groundLimit+.05&&hit<nearest){picked=target.npcId;nearest=hit;}}
  if(picked)return this.getLifeNpcInteraction(picked);
  if(!p)return null;
  const foot=targets.map(t=>({...t,d:v4Distance(p,t.position)})).sort((a,b)=>a.d-b.d)[0];
  return foot&&foot.d<1.8?this.getLifeNpcInteraction(foot.npcId):null;
 }
 getCameraPose():V4CameraPose{return{yaw:this.cameraYaw*180/Math.PI,pitch:this.requestedPitch,zoom:this.cameraZoom,locked:this.cameraLocked};}
 setCameraPose(pose:Partial<V4CameraPose>):boolean{if(!pose||[pose.yaw,pose.pitch,pose.zoom].some(v=>v!==undefined&&!Number.isFinite(v)))return false;this.savedFramingApplied=true;if(pose.yaw!==undefined)this.cameraYaw=((pose.yaw%360)+360)%360*Math.PI/180;if(pose.pitch!==undefined)this.requestedPitch=Math.max(25,Math.min(65,pose.pitch));if(pose.zoom!==undefined)this.cameraZoom=Math.max(.64,Math.min(1.65,pose.zoom));if(pose.locked!==undefined)this.cameraLocked=!!pose.locked;this.introductory=false;this.focus=null;this.updateCamera(0,true);return true;}
 /** One-time close framing for a genuinely new park visit. Saved positions/orbits always take precedence. */
 frameFreshArrival():boolean{if(this.disposed||this.savedFramingApplied||this.progress.storyCompleted>0||!this.progress.life||this.progress.life.completedSteps.length>0)return false;this.savedFramingApplied=true;this.cameraYaw=-.10;this.cameraZoom=.72;this.requestedPitch=35;this.introductory=false;this.focus=null;this.updateCamera(0,true);return true;}
 setCameraLocked(locked:boolean):void{if(locked&&!this.cameraLocked){this.requestedPitch=this.cameraPitch;this.cameraZoom=this.cameraDistance/34.4;}this.cameraLocked=!!locked;this.introductory=false;this.focus=null;this.updateCamera(0,true);}
 orbitCamera(yawDegrees:number,pitchDegrees:number):void{if(this.cameraLocked||!Number.isFinite(yawDegrees)||!Number.isFinite(pitchDegrees))return;this.cameraYaw=((this.cameraYaw+yawDegrees*Math.PI/180)%(Math.PI*2)+Math.PI*2)%(Math.PI*2);this.requestedPitch=Math.max(25,Math.min(65,this.requestedPitch+pitchDegrees));this.introductory=false;this.focus=null;}
 rotateCamera(degrees:number):void{this.orbitCamera(degrees,0);}
 zoomCamera(delta:number):void{if(!this.cameraLocked&&Number.isFinite(delta)){this.cameraZoom=Math.max(.64,Math.min(1.65,this.cameraZoom+delta));this.introductory=false;this.focus=null;}}
 hasCameraOffset():boolean{const yaw=((this.cameraYaw+.10+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;return Math.abs(yaw)>.01||Math.abs(this.requestedPitch-35)>.5||Math.abs(this.cameraZoom-1)>.01;}
 resetCamera():void{this.cameraYaw=-.10;this.cameraZoom=1;this.requestedPitch=35;this.introductory=false;this.focus=null;this.updateCamera(0,true);}
 /** A targeted ground tap uses the same service coordinates as the reducer. */
 pickLifeTarget(x:number,y:number):{targetId:string;label:string;distance:number}|null{const p=this.pointFromScreen(x,y);if(!p)return null;let best:{targetId:string;label:string;distance:number;score:number}|null=null;for(const t of getResolvedLifeTargets(this.progress.life)){const score=v4Distance(p,t.position);if(score<=3.0&&(!best||score<best.score)){best={targetId:t.id,label:t.label,distance:v4Distance(this.playerPosition,t.position),score};}}return best?{targetId:best.targetId,label:best.label,distance:best.distance}:null;}
 /** Player-triggered shuttle/fast travel: animals and staff follow saved service facts. */
 applyLifeRelocation(relocation:LifeRelocation):boolean{if(this.disposed||this.drive||this.action||this.progress.rope?.state&&this.progress.rope.state!=='unattached'||!relocation?.position||!finitePoint(relocation.position))return false;const p=this.navigation.nearestWalkable(relocation.position,{flags:this.navigationFlags(),driving:false},3.2);if(!p)return false;this.person={...p};this.path=[];this.destinationId='';this.destinationMarker.active=false;this.lastBlocked=false;this.introductory=false;this.focus=null;this.ranger.node.setPosition(p.x,this.factory.groundHeight(p.x,p.z),p.z);this.lifeScenery?.update(this.time,p);this.updateCamera(0,true);return true;}
 focusRegion(id:string):boolean{const p=V4_REGION_CENTERS[id as keyof typeof V4_REGION_CENTERS];if(!p)return false;const visual:Record<string,V4NavPoint>={camp:{x:0,z:34.4},forest:{x:-31,z:-17},canopy:{x:31,z:-47},cove:{x:23,z:-91},beacon:{x:-12,z:-121}};this.focus={...(visual[id]||p)};this.introductory=false;if(!this.cameraLocked){this.cameraZoom=id==='camp'?30/34.4:1.24;this.requestedPitch=id==='camp'?25:35;}return true;}
 playAction(verb:string,params:{targetId?:string;duration?:number;companion?:string}={}):Promise<void>{
  if(this.disposed)return Promise.resolve();this.endLifeDiaryPhoto();if(this.action)this.action.resolve();const duration=Math.max(.1,Math.min(8,params.duration??(verb==='load'||verb==='unload'?2.2:verb==='pull'?2.4:1.4)));
  const targetId=params.targetId||this.objective?.targetId||'';this.path=[];this.destinationMarker.active=false;
  return new Promise(resolve=>{this.action={verb,targetId,companion:params.companion||getV4Target(targetId)?.companion,start:this.time,duration,resolve};});
 }
 private updateCamera(dt:number,immediate=false):void {
  if(this.diaryPhoto){const c=this.diaryPhoto.camera,l=this.diaryPhoto.look;this.camera.fov=48;this.cameraNode.setPosition(c.x,c.y,c.z);this.cameraNode.lookAt(new Vec3(l.x,l.y,l.z));return;}
  if(this.presentation==='settings'&&this.interior){const c=this.interior.camera,l=this.interior.look;this.camera.fov=46;this.cameraNode.setPosition(c.x,c.y,c.z);this.cameraNode.lookAt(new Vec3(l.x,l.y,l.z));this.interior.animate(this.time);return;}
  const stage=this.showcases.get(this.presentation);if(stage){const c=stage.camera,l=stage.look;this.camera.fov=stage.fov;this.cameraNode.setPosition(c.x,c.y,c.z);this.cameraNode.lookAt(new Vec3(l.x,l.y,l.z));stage.animate(this.time);return;}
  if(this.puzzleVisitor){const p=this.puzzleVisitor.point,y=this.factory.groundHeight(p.x,p.z),tall=this.puzzleVisitor.species==='giraffe';this.camera.fov=43;this.cameraNode.setPosition(p.x+3.3,y+(tall?3.5:2.7),p.z+5.3);this.cameraNode.lookAt(new Vec3(p.x,y+(tall?1.45:.8),p.z));return;}
  this.camera.fov=46;
  const placement=this.lifeScenery?.placementPreviewPoint,p=placement||this.focus||this.playerPosition;
  // Site inspection changes only the temporary look target. Saved orbit/zoom/lock and both actors remain untouched.
  const desired=new Vec3(p.x-(placement||this.focus?0:this.drive?0:1.8),this.factory.groundHeight(p.x,p.z)+(placement?1.55:.85),p.z+(placement?1:-(this.focus?3:2.0))),a=immediate?1:1-Math.exp(-dt*5);
  this.cameraLook.x+=(desired.x-this.cameraLook.x)*a;this.cameraLook.y+=(desired.y-this.cameraLook.y)*a;this.cameraLook.z+=(desired.z-this.cameraLook.z)*a;
  // Lock freezes the chosen orbit and zoom while the look target continues following the keeper.
  const wanted=34.4*this.cameraZoom;this.cameraDistance+=(wanted-this.cameraDistance)*(immediate?1:1-Math.exp(-dt*3));this.cameraPitch+=(this.requestedPitch-this.cameraPitch)*(immediate?1:1-Math.exp(-dt*3));const distance=this.cameraDistance,pitch=this.cameraPitch*Math.PI/180,h=Math.cos(pitch)*distance,height=Math.sin(pitch)*distance;
  this.cameraNode.setPosition(this.cameraLook.x+Math.sin(this.cameraYaw)*h,this.cameraLook.y+height,this.cameraLook.z+Math.cos(this.cameraYaw)*h);this.cameraNode.lookAt(this.cameraLook);
 }
 private updateRope():void{
  const rope=this.progress.rope,target=rope?.targetId&&getV4Target(rope.targetId);this.world.rope.active=!!target&&rope?.state!=='unattached';if(!target||!this.world.rope.active)return;
  const angle=this.vehicleHeading*Math.PI/180,a={x:this.vehicle.x+Math.sin(angle)*3.2,y:this.factory.groundHeight(this.vehicle.x,this.vehicle.z)+.65,z:this.vehicle.z+Math.cos(angle)*3.2};
  let b={x:target.position.x,y:this.factory.groundHeight(target.position.x,target.position.z)+.75,z:target.position.z};
  if(target.id==='forest-log'){const angle=this.logAngle*Math.PI/180;b={x:-30.6+Math.cos(angle)*3.7,y:this.factory.groundHeight(-27,-9)+.85,z:-9-Math.sin(angle)*3.7};}
  else if(target.kind==='cart'||target.kind==='supply')b.z-=1.1;
  const pulley=target.id==='cove-bridge'?{x:-1.35,y:this.factory.groundHeight(1,-76)+1,z:-72.15}:null;
  const taut=rope!.state==='pulling'||rope!.state==='loadlocked';
  for(let i=0;i<this.ropeSegments.length;i++){const t=i/this.ropeSegments.length,u=(i+1)/this.ropeSegments.length;const point=(f:number)=>{const aa=pulley&&f>=.5?pulley:a,bb=pulley&&f<.5?pulley:b,ff=pulley?(f<.5?f/.5:(f-.5)/.5):f;return{x:aa.x+(bb.x-aa.x)*ff,y:aa.y+(bb.y-aa.y)*ff-Math.sin(ff*Math.PI)*(taut?.04:.35),z:aa.z+(bb.z-aa.z)*ff};},p=point(t),q=point(u),dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z,len=Math.hypot(dx,dy,dz),n=this.ropeSegments[i];n.setPosition(p.x,p.y,p.z);n.setRotationFromEuler(-Math.atan2(dy,Math.hypot(dx,dz))*180/Math.PI,Math.atan2(dx,dz)*180/Math.PI,0);n.setScale(1,1,len);}
 }
 private alignContact(model:V4AnimatedModel|V4VehicleModel,yaw:number,grounded=true):void{
  const contact=model.groundContact;if(!contact)return;contact.node.active=grounded;if(!grounded)return;
  const p=model.node.position,scale=model.node.scale,ss=scale?.x||1,sy=scale?.y||1,a=yaw*Math.PI/180,c=Math.cos(a),sn=Math.sin(a),x=p.x+(c*contact.x+sn*contact.z)*ss,z=p.z+(-sn*contact.x+c*contact.z)*ss,at=this.factory.groundHeight(x,z),d=.45;
  const dx=(this.factory.groundHeight(x+c*d,z-sn*d)-this.factory.groundHeight(x-c*d,z+sn*d))/(2*d),dz=(this.factory.groundHeight(x+sn*d,z+c*d)-this.factory.groundHeight(x-sn*d,z-c*d))/(2*d);
  contact.node.setPosition(contact.x,(at-p.y+.018)/sy,contact.z);contact.node.setRotationFromEuler(-Math.atan(dz)*180/Math.PI,0,Math.atan(dx)*180/Math.PI);
 }
 update(dt:number):void {
  if(this.disposed)return;if(this.quality.sample(dt,this.presentation==='world'&&!this.diaryPhoto)){this.lastCull=-100;this.applySceneryQuality();}dt=Math.max(0,Math.min(.1,Number.isFinite(dt)?dt:0));this.time+=dt;
  this.diaryPhoto?.animate(this.time);
  if(this.puzzleVisitor){this.puzzleVisitor.model.animate(this.time-this.puzzleVisitor.started,false,true);if(this.time-this.puzzleVisitor.started>=5)this.endPuzzleVisitor();}
  let moved=0,steer=0;const active=this.drive?this.vehicle:this.person,speed=this.drive?6.8+(this.progress.levels.tyres||1)*.12:3.8;
  if(this.path.length&&!this.action&&!this.diaryPhoto){const next=this.path[0],d=v4Distance(active,next),step=Math.min(d,speed*dt),before=this.drive?this.vehicleHeading:this.rangerHeading;
   if(d>.0001){const desired=Math.atan2(next.x-active.x,next.z-active.z)*180/Math.PI,heading=lerpAngle(before,desired,Math.min(1,dt*(this.drive?6:12)));if(this.drive)this.vehicleHeading=heading;else this.rangerHeading=heading;steer=((desired-before+540)%360-180)/40;
    const p={x:active.x+(next.x-active.x)/d*step,z:active.z+(next.z-active.z)/d*step};if(this.navigation.walkable(p,{flags:this.navigationFlags(),driving:this.drive})){active.x=p.x;active.z=p.z;moved=step;this.lastBlocked=false;}else{this.path=[];this.lastBlocked=true;this.destinationMarker.active=false;}}
   if(d<.08||step===d){this.path.shift();if(!this.path.length){this.destinationMarker.active=false;const id=this.destinationId;this.destinationId='';if(id)this.callbacks.onArrived?.(id);}}
  }
  if(this.drive)this.person={...this.vehicle};
  this.bus.node.setPosition(this.vehicle.x,this.factory.groundHeight(this.vehicle.x,this.vehicle.z),this.vehicle.z);this.bus.node.setRotationFromEuler(0,this.vehicleHeading,0);
  this.ranger.node.setPosition(this.person.x,this.factory.groundHeight(this.person.x,this.person.z),this.person.z);this.ranger.node.setRotationFromEuler(0,this.rangerHeading,0);this.alignContact(this.bus,this.vehicleHeading);this.alignContact(this.ranger,this.rangerHeading,!this.drive);
  const action=this.action,age=action?this.time-action.start:0,t=action?Math.min(1,age/action.duration):0,boarding=!!action&&['load','unload','board','deliver'].includes(action.verb);
  this.doorOpen+=(Number(boarding)-this.doorOpen)*Math.min(1,dt*8);this.bus.animate(this.drive?moved:0,steer,this.doorOpen);this.ranger.animate(this.time,!this.drive&&moved>.001,!!action&&['repair','fix','secure','celebrate','interact'].includes(action.verb));
  const logDone=this.progress.flags.includes('forest-log-cleared'),logPull=action?.verb==='pull'&&/log/.test(action.targetId),logHeld=this.progress.rope?.targetId==='forest-log'&&this.progress.rope.state==='loadlocked',logDesired=logPull?t*t*(3-2*t)*76:logDone?83:logHeld?76:0;this.logAngle+=(logDesired-this.logAngle)*Math.min(1,dt*5);this.world.fallenLog.setRotationFromEuler(0,this.logAngle,0);
  for(const [id,flag]of [['camp-cart','garden-cart-secured'],['forest-cart','forest-cart-rescued']]){const prop=this.world.workProps[id];if(!prop)continue;const held=this.progress.rope?.targetId===id&&this.progress.rope.state==='loadlocked',pulling=action?.verb==='pull'&&this.progress.rope?.targetId===id,angle=pulling?60*(1-t*t*(3-2*t)):this.progress.flags.includes(flag)||held?0:60;prop.setRotationFromEuler(0,0,angle);} 
  const bridgeDone=this.progress.flags.includes('cove-bridge-fixed'),bridgeLoad=this.progress.rope?.targetId==='cove-bridge'&&['pulling','loadlocked'].includes(this.progress.rope.state),bridgePull=action?.verb==='pull'&&this.progress.rope?.targetId==='cove-bridge',bridgeDesired=bridgePull?15*(1-t*t*(3-2*t)):bridgeDone||bridgeLoad?0:15;this.bridgeAngle+=(bridgeDesired-this.bridgeAngle)*Math.min(1,dt*5);this.world.bridgeParts.forEach((n,i)=>n.setRotationFromEuler(i?this.bridgeAngle:-this.bridgeAngle,0,0));
  for(let i=0;i<this.pets.length;i++)this.updatePet(this.pets[i],i,dt,action);
  for(const wild of this.wild){const owned=Array.isArray(this.progress.pets)?this.progress.pets.includes(wild.target.companion!):!!(this.progress.pets as Record<string,boolean>)[wild.target.companion!];const first=['camp-rabbit','forest-monkey','cove-penguin'].includes(wild.target.id);wild.model.node.active=(!first||!owned)&&(!this.loadedWild.has(wild.target.id)||(boarding&&action?.verb==='load'&&action.targetId===wild.target.id))&&v4Distance(this.focus||this.playerPosition,wild.target.position)<55;
   if(!wild.model.node.active)continue;wild.model.animate(this.time+wild.offset,false,action?.targetId===wild.target.id);if(boarding&&action?.targetId===wild.target.id){const a=wild.target.position,ang=this.vehicleHeading*Math.PI/180,side={x:this.vehicle.x+Math.cos(ang)*1.7+Math.sin(ang)*1.3,z:this.vehicle.z-Math.sin(ang)*1.7+Math.cos(ang)*1.3},f=Math.min(1,t*1.6);wild.model.node.setPosition(a.x+(side.x-a.x)*f,this.factory.groundHeight(a.x,a.z)+Math.max(0,f-.6)*1.25,a.z+(side.z-a.z)*f);wild.model.animate(this.time+wild.offset,t<.65);this.alignContact(wild.model,wild.model.node.eulerAngles.y,f<.60);if(t>.86){wild.model.node.active=false;if(action.verb==='load')this.loadedWild.add(wild.target.id);}}else {wild.model.node.setPosition(wild.target.position.x,this.factory.groundHeight(wild.target.position.x,wild.target.position.z),wild.target.position.z);this.alignContact(wild.model,wild.model.node.eulerAngles.y);}
  }
  if(this.objectiveMarker.active)this.objectiveMarker.setScale(1+Math.sin(this.time*2.4)*.04,1,1+Math.sin(this.time*2.4)*.04);
  this.lifeScenery?.update(this.time,this.visualCenter);this.updateRope();this.updateCamera(dt);
  if(this.diaryPhoto){this.ranger.node.active=false;this.objectiveMarker.active=false;this.destinationMarker.active=false;}
  if(this.time-this.lastCull>.25){this.lastCull=this.time;const center=this.visualCenter,smooth=this.quality.effective==='smooth',range=(smooth?20:30)*this.cameraZoom;let loadBudget=2;
   const ordered=[...this.world.chunks].sort((a,b)=>v4Distance(a.center,center)-v4Distance(b.center,center));for(const chunk of ordered){const d=v4Distance(chunk.center,center);chunk.node.active=d<(smooth?95:150);if(d<range+chunk.radius*.4&&!chunk.loaded&&loadBudget>0){chunk.load();loadBudget--;}else if(d>range+chunk.radius+15&&chunk.loaded)chunk.unload();}
   for(const [id,node]of Object.entries(this.world.buildings)){const target=getV4Target(id);node.active=!target||v4Distance(center,target.position)<70;}
   for(const [id,node]of Object.entries(this.world.workProps)){const target=getV4Target(id);node.active=!target||v4Distance(center,target.position)<75;}
   this.applySceneryQuality();this.updateFoliageOcclusion();
  }
  const region=v4RegionAt(this.playerPosition);if(region!==this.currentRegion){this.currentRegion=region;this.callbacks.onRegionChanged?.(region);}
  if(action&&t>=1){this.action=null;action.resolve();}
 }
 /** Hide only foliage intersecting the player-to-camera sight line. Geometry,
  * colliders and distant tree LODs keep their original approved prototypes. */
 private updateFoliageOcclusion():void{
  const player=this.diaryPhoto||this.puzzleVisitor?this.visualCenter:this.playerPosition,camera=this.cameraNode.position,placement=this.lifeScenery?.placementPreviewPoint;
  const subjects=[{...player,height:1.1,radius:.65},...(placement?[{...placement,height:2.1,radius:2.8}]:[])];
  // Production tree buffers reach 3.91 m from the trunk and 6.56 m high. The former 2.45 m estimate left their outer leaves across faces/placement previews.
  const visible=(tree:Node)=>{const p=tree.position,scale=tree.scale?.y||1;tree.active=!subjects.some(subject=>{const dx=camera.x-subject.x,dz=camera.z-subject.z,length=dx*dx+dz*dz,t=length?((p.x-subject.x)*dx+(p.z-subject.z)*dz)/length:0,lateral=Math.hypot(p.x-subject.x-dx*t,p.z-subject.z-dz*t),eye=this.factory.groundHeight(subject.x,subject.z)+subject.height,rayY=eye+(camera.y-eye)*t;return t>-.08&&t<.9&&lateral<4.0*scale+subject.radius&&rayY<p.y+6.7*scale;});};
  for(const chunk of this.world.chunks){if(!chunk.node.active)continue;for(const node of chunk.node.children){if(node.name==='SharedNearFoliage')visible(node);else if(node.name==='DistantCanopyLOD')for(const tree of node.children)visible(tree);}}
 }
 private placeHomeResident(p:PetActor,index:number,transition:boolean):void{
  const b=this.navigation.buildings.find(b=>b.id===`camp-${p.species}-home`);if(!b)return;const base=v4Height(b.x,b.z),home={x:p.home.x,y:this.factory.groundHeight(p.home.x,p.home.z),z:p.home.z};
  const points=p.species==='monkey'?[home,{x:b.x,y:base+.10,z:b.z+4.05},{x:b.x,y:base+1.59,z:b.z+3.15},{x:b.x+2.10,y:base+1.61,z:b.z+2.55}]:[home,{x:b.x-.5,y:this.factory.groundHeight(b.x-.5,b.z+3.75),z:b.z+3.75},{x:b.x-2.425,y:base+.66,z:b.z+1.945}];
  const t=Math.max(0,Math.min(.999999,p.homeBlend))*(points.length-1),k=Math.floor(t),f=t-k,aa=points[k],bb=points[k+1];let y=aa.y+(bb.y-aa.y)*f;if(p.species==='penguin'&&transition)y+=Math.sin(f*Math.PI)*.12;
  p.model.node.setScale(1.2,1.2,1.2);p.model.node.setPosition(aa.x+(bb.x-aa.x)*f,y,aa.z+(bb.z-aa.z)*f);p.model.node.setRotationFromEuler(0,p.species==='monkey'?20+Math.sin(this.time*.4)*12:-20+Math.sin(this.time*.33)*9,0);p.model.animate(this.time+index,transition);
  const contact=p.model.groundContact;if(contact){contact.node.active=!transition;contact.node.setPosition(contact.x,.018,contact.z);contact.node.setRotationFromEuler(0,0,0);}
 }
 private updatePet(p:PetActor,index:number,dt:number,action:WorldAction|null):void{
  if(!p.model.node.active)return;let moving=false;const actor=this.playerPosition;
  if(p.species!=='rabbit'&&p.homeBlend>0&&p.following){p.homeBlend=Math.max(0,p.homeBlend-dt/1.7);this.placeHomeResident(p,index,true);if(p.homeBlend>0)return;}
  if(p.species!=='rabbit'&&!p.following&&v4Distance(p.position,p.home)<.20){p.homeBlend=Math.min(1,p.homeBlend+dt/1.7);this.placeHomeResident(p,index,p.homeBlend<1);return;}
  if(p.following&&!this.drive){p.pathTime-=dt;const angle=this.rangerHeading*Math.PI/180,spread=(index-1)*.95,goal={x:actor.x-Math.sin(angle)*1.6+Math.cos(angle)*spread,z:actor.z-Math.cos(angle)*1.6-Math.sin(angle)*spread};
   if(p.pathTime<=0&&v4Distance(p.position,goal)>1.05){p.pathTime=.8;const end=this.navigation.nearestWalkable(goal,{flags:this.navigationFlags()},2);p.path=end?this.navigation.path(p.position,end,{flags:this.navigationFlags()})||[]:[];}
   if(p.path.length){const q=p.path[0],d=v4Distance(p.position,q),s=Math.min(d,dt*4.2);if(d>.02){p.position.x+=(q.x-p.position.x)/d*s;p.position.z+=(q.z-p.position.z)/d*s;p.model.node.setRotationFromEuler(0,Math.atan2(q.x-p.position.x,q.z-p.position.z)*180/Math.PI,0);moving=true;}if(d<.1||s===d)p.path.shift();}
  }else if(p.following&&this.drive){const angle=this.vehicleHeading*Math.PI/180,x=this.vehicle.x+Math.sin(angle)*(-.8+index*.8),z=this.vehicle.z+Math.cos(angle)*(-.8+index*.8);p.position={x,z};p.model.node.setPosition(x,this.factory.groundHeight(x,z)+1.35,z);p.model.node.setScale(.6,.6,.6);p.model.node.setRotationFromEuler(0,this.vehicleHeading+90,0);p.model.animate(this.time+index,false);this.alignContact(p.model,this.vehicleHeading+90,false);return;}
  else {p.homeBlend=0;p.pathTime-=dt;if(v4Distance(p.position,p.home)>.18){if(p.pathTime<=0){p.path=this.navigation.path(p.position,p.home,{flags:this.navigationFlags()})||[];p.pathTime=1;}if(p.path.length){const q=p.path[0],distance=v4Distance(p.position,q),step=Math.min(distance,dt*4.2);if(distance>.001){const angle=Math.atan2(q.x-p.position.x,q.z-p.position.z)*180/Math.PI;p.position.x+=(q.x-p.position.x)/distance*step;p.position.z+=(q.z-p.position.z)/distance*step;p.model.node.setRotationFromEuler(0,angle,0);moving=true;}if(step===distance)p.path.shift();}}else p.model.node.setRotationFromEuler(0,25+Math.sin(this.time*.34+index)*30,0);}
  p.model.node.setScale(1.2,1.2,1.2);let yy=this.factory.groundHeight(p.position.x,p.position.z),pos={...p.position};
  if(action&&action?.companion===p.species){const t=Math.min(1,(this.time-action.start)/action.duration),target=getV4Target(action.targetId);if(target){const f=Math.sin(t*Math.PI);if(p.species==='monkey')yy+=f*3.1;else if(p.species==='penguin'&&target.region==='cove'){pos.x+=f*3.5;yy=-.06+Math.sin(this.time*8)*.045;}else if(p.species==='rabbit'){pos.x+=Math.sin(t*Math.PI)*1.4;yy+=Math.abs(Math.sin(t*Math.PI*3))*.25;}}}
  p.model.node.setPosition(pos.x,yy,pos.z);this.alignContact(p.model,p.model.node.eulerAngles.y,Math.abs(yy-this.factory.groundHeight(pos.x,pos.z))<.1);p.model.animate(this.time+index,moving,!!action&&action?.companion===p.species);
 }
 destroy():void{
  if(this.disposed)return;this.disposed=true;if(this.action){this.action.resolve();this.action=null;}
  this.endLifeDiaryPhoto();
  if(this.puzzleVisitor){this.factory.release(this.puzzleVisitor.model.node);this.puzzleVisitor=null;}
  this.lifeScenery?.destroy();
  try{this.root.removeFromParent();this.root.destroy();}catch{/* construction failure cleanup */}
  for(const s of this.uiCameras){s.camera.priority=s.priority;s.camera.clearFlags=s.clearFlags;s.camera.visibility=s.visibility;}
  this.factory.destroy();
 }
}

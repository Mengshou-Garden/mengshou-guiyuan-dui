/** One analytic terrain/collision definition shared by the V4 meshes and navigation. */
import { LIFE_PATHS, LIFE_REGIONS } from '../life/LifeLocations';
import { CAMP_CARE_POINTS } from '../life/LifeServicePoints';
export interface V4NavPoint {x:number;z:number}
export interface V4NavTarget {id:string;kind:string;position:V4NavPoint;region?:string}
export interface V4Obstacle extends V4NavPoint {radius?:number;halfX?:number;halfZ?:number;id?:string}
export interface V4NavigationState {flags:readonly string[];driving?:boolean}
export interface V4BuildingPlacement {id:string;kind:'cottage'|'treehouse'|'pool'|'garage'|'beacon';x:number;z:number;width:number;depth:number;scale?:number;yaw?:number}
/** Shared footprint/model scale for the compact reference-composed camp garage. */
export const V4_CAMP_GARAGE_SCALE=.83;
export const V4_NAV_RADII={walking:.3,driving:1.42} as const;
export const V4_WORLD_BOUNDS={minX:-140,maxX:140,minZ:-190,maxZ:110} as const;
export const V4_REGION_CENTERS:Record<string,V4NavPoint>={...LIFE_REGIONS.reduce((centers,region)=>{centers[region.id]=region.center;return centers;},{} as Record<string,V4NavPoint>),camp:{x:0,z:22},forest:{x:-32,z:-20},canopy:{x:32,z:-45},cove:{x:12,z:-88},beacon:{x:-12,z:-118}};
export const V4_MAIN_ROAD:readonly V4NavPoint[]=[{x:0,z:46},{x:0,z:37},{x:0,z:29},{x:0,z:19},{x:-10,z:6},{x:-32,z:-20},{x:-7,z:-35},{x:32,z:-45},{x:18,z:-65},{x:6,z:-75},{x:12,z:-88},{x:-6,z:-108},{x:-12,z:-118},{x:-12,z:-128}];
/** Preserve the approved garage and join the fixed town route around its north forecourt. */
export const V4_LIFE_ROADS:readonly (readonly V4NavPoint[])[]=LIFE_PATHS.map((points,index)=>index===0?[points[0],{x:0,z:32},{x:17,z:32},{x:20,z:27},...points.slice(1)]:points);
export const V4_STREAM_CROSSINGS=[5,16,23,-40,-69,-108] as const;
/** A real wetland channel; the eastern bank stays open before the bridge is built. */
export const V4_LIFE_CHANNEL={x:64,z:-83.5,halfX:8,halfZ:1.5} as const;
export const V4_LIFE_BRIDGE={x:64,z:-83.5,width:4.2,length:8,flag:'life-bridge-built'} as const;
export const V4_FALLEN_LOG={x:-27,z:-9,length:7.4,radius:.7};
export const V4_STORY_BRIDGE={x:1,z:-76,width:4.2,length:7.8};
export const V4_SMALL_BRIDGES=[{id:'forest-bridge',x:-23,z:-26,flag:'forest-bridge-fixed'},{id:'canopy-cable',x:17,z:-40,flag:'canopy-cable-fixed'}] as const;
export const V4_SCENIC_HILL={x:14,z:-8,radius:6.5,height:3.2,halfX:1.45,halfZ:1.35} as const;
export function v4LogEnds(cleared:boolean):{a:V4NavPoint;b:V4NavPoint}{const angle=(cleared?83:0)*Math.PI/180,a={x:V4_FALLEN_LOG.x-3.6,z:V4_FALLEN_LOG.z};return{a,b:{x:a.x+Math.cos(angle)*7.4,z:a.z-Math.sin(angle)*7.4}};}
export function v4Height(x:number,z:number):number {
 if(v4Water({x,z}))return -.28;
 const hill=V4_SCENIC_HILL,q=Math.max(0,1-((x-hill.x)**2+(z-hill.z)**2)/(hill.radius*hill.radius));
 return .14*Math.sin(x*.105)*Math.cos(z*.071)+.08*Math.sin(z*.17+x*.04)+hill.height*q*q;
}
export function v4RiverX(z:number):number{
 // The same smooth bend is used by water meshes and both movement radii. It
 // brings the reference's background stream into the camp without crossing
 // the central rescue route or silently moving only its visible surface.
 if(z>=0){const t=Math.min(1,z/28),smooth=t*t*(3-2*t);return 2+23*smooth;}
 if(z>-25){const t=(z+25)/25,smooth=t*t*(3-2*t);return (14+Math.sin(z*.055)*3)*(1-smooth)+2*smooth;}
 if(z<-60){const t=Math.min(1,(-z-60)/19);return (14+Math.sin(z*.055)*3)*(1-t)+35*t;}
 return 14+Math.sin(z*.055)*3;
}
export function v4Distance(a:V4NavPoint,b:V4NavPoint):number{return Math.hypot(a.x-b.x,a.z-b.z);}
export function v4SegmentDistance(p:V4NavPoint,a:V4NavPoint,b:V4NavPoint):number {
 const dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)));
 return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);
}
export function v4RoadDistance(p:V4NavPoint):number {let best=Infinity;for(const road of [V4_MAIN_ROAD,...V4_LIFE_ROADS])for(let i=1;i<road.length;i++)best=Math.min(best,v4SegmentDistance(p,road[i-1],road[i]));return best;}
export function v4Water(p:V4NavPoint):boolean {
 const cove=((p.x-36)/13)**2+((p.z+91.5)/14.5)**2<1;
 const stream=p.z>-79&&p.z<49&&Math.abs(p.x-v4RiverX(p.z))<1.65;
 const wetland=Math.abs(p.x-V4_LIFE_CHANNEL.x)<V4_LIFE_CHANNEL.halfX&&Math.abs(p.z-V4_LIFE_CHANNEL.z)<V4_LIFE_CHANNEL.halfZ;
 return cove||stream||wetland;
}
export function v4RegionAt(p:V4NavPoint):string {
 let best='camp',distance=Infinity;for(const [id,center]of Object.entries(V4_REGION_CENTERS)){const d=v4Distance(p,center);if(d<distance){distance=d;best=id;}}return best;
}
export function v4BuildingPlacements(targets:readonly V4NavTarget[]):V4BuildingPlacement[]{
 const result:V4BuildingPlacement[]=[];
 for(const t of targets){
  if(t.kind==='garage')result.push({id:t.id,kind:'garage',x:t.position.x,z:t.position.z-4.8,width:7.4*V4_CAMP_GARAGE_SCALE,depth:6.2*V4_CAMP_GARAGE_SCALE});
  else if(t.kind==='home'){
   const kind=t.id.includes('monkey')?'treehouse':t.id.includes('penguin')?'pool':'cottage';
   result.push({id:t.id,kind,x:t.position.x,z:t.position.z-(kind==='treehouse'?3.6:4.4),width:kind==='treehouse'?5.2:6.3,depth:5.8});
  }
 }
 // V5 shops and homes share their exact transformed prototype footprints with
 // LifeScenery. Entry positions stay outside these colliders throughout construction.
 const life:V4BuildingPlacement[]=[
  {id:'life-clinic',kind:'cottage',x:74,z:7.2,width:5.985,depth:5.51,scale:.95,yaw:0},
  {id:'life-pharmacy',kind:'cottage',x:81.8,z:29,width:4.93,depth:5.355,scale:.85,yaw:90},
  {id:'life-builder',kind:'garage',x:108,z:6,width:6.142,depth:5.146,scale:.83,yaw:0},
  {id:'life-market',kind:'garage',x:99.3,z:44,width:4.96,depth:5.92,scale:.8,yaw:-90},
  {id:'life-ward',kind:'cottage',x:-82,z:7,width:5.67,depth:5.22,scale:.9,yaw:0},
  {id:'life-warmhouse',kind:'cottage',x:-103.2,z:31,width:5.67,depth:5.67,scale:.9,yaw:90},
  {id:'life-orchard',kind:'treehouse',x:-100,z:-82,width:5.22,depth:4.68,scale:.9,yaw:90},
  {id:'life-pool',kind:'pool',x:110,z:-105,width:5.67,depth:5.22,scale:.9,yaw:0},
  {id:'life-staff',kind:'cottage',x:-23.5,z:69,width:4.35,depth:4.725,scale:.75,yaw:90},
  {id:'life-ledger',kind:'cottage',x:-12,z:94,width:5.355,depth:4.93,scale:.85,yaw:180},
 ];
 for(const building of life)if(targets.some(target=>target.id===building.id))result.push(building);
 return result;
}
function hash(a:number,b:number):number{const n=Math.sin(a*127.1+b*311.7)*43758.5453;return n-Math.floor(n);}
/** Deterministic tree spacing; all interaction points and connecting paths have a clear approach. */
export function v4TreePlacements(targets:readonly V4NavTarget[],buildings:readonly V4BuildingPlacement[]):Array<V4NavPoint&{scale:number;variant:number}>{
 const result:Array<V4NavPoint&{scale:number;variant:number}>=[];
 for(let iz=0;iz<25;iz++)for(let ix=0;ix<19;ix++){
  const p={x:-72+ix*8+hash(ix,iz)*5,z:-135+iz*8+hash(iz+9,ix+8)*5};
  if(v4Water(p)||v4Distance(p,V4_SCENIC_HILL)<3.4||v4RoadDistance(p)<5.0||targets.some(t=>v4Distance(p,t.position)<4.8)||buildings.some(b=>Math.abs(p.x-b.x)<b.width*.5+2.8&&Math.abs(p.z-b.z)<b.depth*.5+2.8))continue;
  result.push({...p,scale:.75+hash(ix+22,iz)*.65,variant:(ix+iz)%4});
 }
 // Keep the approved original forest pattern. The larger outer world uses a
 // lower density, while the same road/target/building exclusions keep it walkable.
 for(let iz=0;iz<25;iz++)for(let ix=0;ix<24;ix++){
  const p={x:-138+ix*12+hash(ix+70,iz)*5,z:-186+iz*12+hash(iz+90,ix+80)*5};
  if(p.x>=-72&&p.x<=77&&p.z>=-135&&p.z<=62)continue;
  if(p.x>V4_WORLD_BOUNDS.maxX-3||p.z>V4_WORLD_BOUNDS.maxZ-3||v4Water(p)||v4RoadDistance(p)<6.2||targets.some(t=>v4Distance(p,t.position)<6)||buildings.some(b=>Math.abs(p.x-b.x)<b.width*.5+3.5&&Math.abs(p.z-b.z)<b.depth*.5+3.5))continue;
  result.push({...p,scale:.72+hash(ix+42,iz)*.46,variant:(ix+iz)%4});
 }
 for(const p of [{x:-11.8,z:40},{x:12.2,z:38},{x:-13,z:19},{x:-5,z:6.5},{x:13.5,z:9}]){
  if(!v4Water(p)&&v4RoadDistance(p)>3.2&&!targets.some(t=>v4Distance(t.position,p)<3.5)
   &&!buildings.some(b=>Math.abs(p.x-b.x)<b.width*.5+2&&Math.abs(p.z-b.z)<b.depth*.5+2)
   &&!result.some(t=>v4Distance(t,p)<2.2))result.push({...p,scale:.92,variant:1});
 }
 // Orchard fruit trees are also real navigation obstacles, rendered by the
 // same streamed foliage layer as every other tree (no duplicate scene copies).
 if(targets.some(target=>target.id==='life-orchard'))for(const p of [{x:-106,z:-88},{x:-90,z:-90},{x:-105,z:-75}]){
  for(let i=result.length-1;i>=0;i--)if(v4Distance(result[i],p)<3)result.splice(i,1);
  result.push({...p,scale:.73,variant:0});
 }
 return result;
}

function intersectsRect(a:V4NavPoint,b:V4NavPoint,x:number,z:number,hx:number,hz:number):boolean {
 let low=0,high=1;for(const [av,bv,c,half]of [[a.x,b.x,x,hx],[a.z,b.z,z,hz]]){const d=bv-av,min=c-half+1e-7,max=c+half-1e-7;if(Math.abs(d)<1e-12){if(av<=min||av>=max)return false;}else{let t0=(min-av)/d,t1=(max-av)/d;if(t0>t1){const t=t0;t0=t1;t1=t;}low=Math.max(low,t0);high=Math.min(high,t1);if(low>=high)return false;}}return low<1&&high>0;
}
function segmentDistance(a:V4NavPoint,b:V4NavPoint,c:V4NavPoint,d:V4NavPoint):number {
 const ax=b.x-a.x,az=b.z-a.z,bx=d.x-c.x,bz=d.z-c.z,det=ax*bz-az*bx;
 if(Math.abs(det)>1e-10){const cx=c.x-a.x,cz=c.z-a.z,t=(cx*bz-cz*bx)/det,u=(cx*az-cz*ax)/det;if(t>=0&&t<=1&&u>=0&&u<=1)return 0;}
 return Math.min(v4SegmentDistance(a,c,d),v4SegmentDistance(b,c,d),v4SegmentDistance(c,a,b),v4SegmentDistance(d,a,b));
}

/** Continuous swept-bank check. Fixed distance samples can skip the tiny sliver
 * between a curved bank and a bridge entrance. On each smooth river section,
 * |river''(z)| < .18; this bound proves a segment clear or subdivides it. */
function streamSegmentClear(a:V4NavPoint,b:V4NavPoint,r:number):boolean {
 const width=1.65+r,gate=3.4-r,lo=Math.max(-79,Math.min(a.z,b.z)),hi=Math.min(49,Math.max(a.z,b.z));
 if(hi<lo)return true;
 if(Math.abs(a.z-b.z)<1e-10){
  if(a.z<=-79||a.z>=49||V4_STREAM_CROSSINGS.some(c=>Math.abs(a.z-c)<gate))return true;
  const river=v4RiverX(a.z);return Math.min(a.x,b.x)>=river+width||Math.max(a.x,b.x)<=river-width;
 }
 if(hi<=lo)return true;
 const cuts=[lo,hi,...[-60,-25,0,28].filter(z=>z>lo&&z<hi)];
 for(const c of V4_STREAM_CROSSINGS)for(const edge of [c-gate,c+gate])if(edge>lo&&edge<hi)cuts.push(edge);
 cuts.sort((x,y)=>x-y);
 const delta=(z:number)=>a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z)-v4RiverX(z);
 const safe=(left:number,right:number,fl:number,fr:number,depth:number):boolean=>{
  const minimum=Math.min(Math.abs(fl),Math.abs(fr));
  if(fl*fr<=0||minimum<width-1e-9)return false;
  if(minimum-.18*(right-left)*(right-left)/8>=width)return true;
  if(depth>=16||right-left<.001)return false;
  const mid=(left+right)/2,fm=delta(mid);
  return safe(left,mid,fl,fm,depth+1)&&safe(mid,right,fm,fr,depth+1);
 };
 for(let i=1;i<cuts.length;i++){
  const left=cuts[i-1],right=cuts[i],mid=(left+right)/2;
  if(right-left<1e-10||V4_STREAM_CROSSINGS.some(c=>Math.abs(mid-c)<gate))continue;
  if(!safe(left,right,delta(left),delta(right),0))return false;
 }
 return true;
}

export class WorldV4Navigation {
 readonly buildings:V4BuildingPlacement[];
 readonly trees:Array<V4NavPoint&{scale:number;variant:number}>;
 readonly obstacles:V4Obstacle[];
 private readonly buckets=new Map<string,V4Obstacle[]>();
 readonly targets:readonly V4NavTarget[];
 constructor(targets:readonly V4NavTarget[]){
  this.targets=targets;this.buildings=v4BuildingPlacements(targets);const serviceApproaches=Object.entries(CAMP_CARE_POINTS).map(([id,position])=>({id:'temporary-'+id,kind:'workpoint',position}));this.trees=v4TreePlacements([...targets,...serviceApproaches],this.buildings);
  this.obstacles=[{id:'camp-lookout',x:V4_SCENIC_HILL.x,z:V4_SCENIC_HILL.z,halfX:V4_SCENIC_HILL.halfX,halfZ:V4_SCENIC_HILL.halfZ},...this.trees.map(t=>({x:t.x,z:t.z,radius:.53*t.scale})),...this.buildings.map(b=>({id:b.id,x:b.x,z:b.z,halfX:b.width*.5,halfZ:b.depth*.5})),...targets.filter(t=>t.kind==='supply'||t.kind==='cart').map(t=>({id:t.id,x:t.position.x,z:t.position.z-1.1,radius:.65})),...targets.filter(t=>t.kind==='beacon').map(t=>({id:t.id,x:t.position.x,z:t.position.z-5,halfX:2.5,halfZ:2.35}))];
  for(const o of this.obstacles){const r=Math.max(o.radius||0,o.halfX||0,o.halfZ||0)+2;for(let x=Math.floor((o.x-r)/8);x<=Math.floor((o.x+r)/8);x++)for(let z=Math.floor((o.z-r)/8);z<=Math.floor((o.z+r)/8);z++){const k=`${x},${z}`;const a=this.buckets.get(k)||[];a.push(o);this.buckets.set(k,a);}}
 }
 walkable(p:V4NavPoint,state:V4NavigationState={flags:[]}):boolean {
  const {x,z}=p,b=V4_WORLD_BOUNDS,r=state.driving?V4_NAV_RADII.driving:V4_NAV_RADII.walking;
  if(!Number.isFinite(x)||!Number.isFinite(z)||x<b.minX+r||x>b.maxX-r||z<b.minZ+r||z>b.maxZ-r)return false;
  const cove=((x-36)/(13+r))**2+((z+91.5)/(14.5+r))**2<1;
  if(cove)return false;
  const channel=V4_LIFE_CHANNEL,wetlandBridge=state.flags.includes(V4_LIFE_BRIDGE.flag);
  if(Math.abs(x-channel.x)<channel.halfX+r&&Math.abs(z-channel.z)<channel.halfZ+r&&!(wetlandBridge&&Math.abs(x-channel.x)<V4_LIFE_BRIDGE.width*.5-r))return false;
  if(z>-79&&z<49&&Math.abs(x-v4RiverX(z))<1.65+r&&!V4_STREAM_CROSSINGS.some(c=>Math.abs(z-c)<3.4-r))return false;
  // Optional trunk route remains blocked until the permanent repair flag is present; the western bypass is always open.
  const cleared=state.flags.includes('forest-log-cleared'),log=v4LogEnds(cleared);
  if(v4SegmentDistance(p,log.a,log.b)<V4_FALLEN_LOG.radius+r)return false;
  for(const bridge of V4_SMALL_BRIDGES)if(!state.flags.includes(bridge.flag)&&Math.abs(x-bridge.x)<2.1+r&&Math.abs(z-bridge.z)<.65+r)return false;
  const rockCleared=state.flags.includes('canopy-rock-cleared');if(Math.hypot(x-(rockCleared?38:34),z+(rockCleared?67:64))<1.45+r)return false;
  // The damaged side bridge has a real gap; the main road west of it stays available.
  const repaired=state.flags.includes('cove-bridge-fixed');
  if(!repaired&&Math.abs(x-V4_STORY_BRIDGE.x)<V4_STORY_BRIDGE.width*.5+r&&Math.abs(z-V4_STORY_BRIDGE.z)<1.1+r)return false;
  for(const o of this.buckets.get(`${Math.floor(x/8)},${Math.floor(z/8)}`)||[]){
   if(o.radius!==undefined){if(Math.hypot(x-o.x,z-o.z)<o.radius+r)return false;}
   else if(Math.abs(x-o.x)<(o.halfX||0)+r&&Math.abs(z-o.z)<(o.halfZ||0)+r)return false;
  }
  return true;
 }
 clearSegment(a:V4NavPoint,b:V4NavPoint,state:V4NavigationState):boolean {
  if(!this.walkable(a,state)||!this.walkable(b,state))return false;const r=state.driving?V4_NAV_RADII.driving:V4_NAV_RADII.walking;
  // Exact swept tests prevent a smoothed diagonal clipping a building corner between samples.
  const checked=new Set<V4Obstacle>();for(let x=Math.floor(Math.min(a.x,b.x)/8);x<=Math.floor(Math.max(a.x,b.x)/8);x++)for(let z=Math.floor(Math.min(a.z,b.z)/8);z<=Math.floor(Math.max(a.z,b.z)/8);z++)for(const o of this.buckets.get(`${x},${z}`)||[]){if(checked.has(o))continue;checked.add(o);if(o.radius!==undefined){if(v4SegmentDistance(o,a,b)<o.radius+r-1e-7)return false;}else if(intersectsRect(a,b,o.x,o.z,(o.halfX||0)+r,(o.halfZ||0)+r))return false;}
  const log=v4LogEnds(state.flags.includes('forest-log-cleared'));if(segmentDistance(a,b,log.a,log.b)<V4_FALLEN_LOG.radius+r-1e-7)return false;
  for(const bridge of V4_SMALL_BRIDGES)if(!state.flags.includes(bridge.flag)&&intersectsRect(a,b,bridge.x,bridge.z,2.1+r,.65+r))return false;
  if(!state.flags.includes('cove-bridge-fixed')&&intersectsRect(a,b,1,-76,2.1+r,1.1+r))return false;
  const rock=state.flags.includes('canopy-rock-cleared')?{x:38,z:-67}:{x:34,z:-64};if(v4SegmentDistance(rock,a,b)<1.45+r-1e-7)return false;
  const channel=V4_LIFE_CHANNEL;
  if(state.flags.includes(V4_LIFE_BRIDGE.flag)){
   const inner=V4_LIFE_BRIDGE.width*.5,half=(channel.halfX-inner)*.5;
   for(const side of [-1,1])if(intersectsRect(a,b,channel.x+side*(inner+half),channel.z,half+r,channel.halfZ+r))return false;
  }else if(intersectsRect(a,b,channel.x,channel.z,channel.halfX+r,channel.halfZ+r))return false;
  const ea={x:(a.x-36)/(13+r),z:(a.z+91.5)/(14.5+r)},eb={x:(b.x-36)/(13+r),z:(b.z+91.5)/(14.5+r)};if(v4SegmentDistance({x:0,z:0},ea,eb)<1-1e-7)return false;
  return streamSegmentClear(a,b,r);
 }
 nearestWalkable(p:V4NavPoint,state:V4NavigationState,maxDistance=4):V4NavPoint|null{
  if(this.walkable(p,state))return {...p};for(let r=.4;r<=maxDistance;r+=.4)for(let i=0;i<20;i++){const a=i*Math.PI/10,q={x:p.x+Math.cos(a)*r,z:p.z+Math.sin(a)*r};if(this.walkable(q,state))return q;}return null;
 }
 /** Finite binary-heap A*. No teleporting across water or diagonal clipping through structures. */
 path(start:V4NavPoint,end:V4NavPoint,state:V4NavigationState):V4NavPoint[]|null {
  if(!this.walkable(start,state)||!this.walkable(end,state))return null;
  if(this.clearSegment(start,end,state))return [{...end}];
  const step=.8,b=V4_WORLD_BOUNDS,cols=Math.ceil((b.maxX-b.minX)/step)+1,rows=Math.ceil((b.maxZ-b.minZ)/step)+1;
  const cell=(p:V4NavPoint)=>({x:Math.max(0,Math.min(cols-1,Math.round((p.x-b.minX)/step))),z:Math.max(0,Math.min(rows-1,Math.round((p.z-b.minZ)/step)))});
  const pt=(k:number):V4NavPoint=>({x:b.minX+(k%cols)*step,z:b.minZ+Math.floor(k/cols)*step});
  const snapCell=(p:V4NavPoint)=>{const c=cell(p);let best=c,bestD=Infinity;for(let dz=-2;dz<=2;dz++)for(let dx=-2;dx<=2;dx++){const x=c.x+dx,z=c.z+dz;if(x<0||x>=cols||z<0||z>=rows)continue;const q=pt(z*cols+x),d=v4Distance(p,q);if(d<bestD&&this.walkable(q,state)&&this.clearSegment(p,q,state)){best={x,z};bestD=d;}}return best;};
  const ac=snapCell(start),bc=snapCell(end),ak=ac.z*cols+ac.x,bk=bc.z*cols+bc.x;
  const g=new Float64Array(cols*rows);g.fill(Infinity);g[ak]=0;
  const parent=new Int32Array(cols*rows);parent.fill(-1);const closed=new Uint8Array(cols*rows),valid=new Int8Array(cols*rows);
  const isValid=(x:number,z:number):boolean=>{if(x<0||x>=cols||z<0||z>=rows)return false;const k=z*cols+x;if(!valid[k])valid[k]=this.walkable(pt(k),state)?1:-1;return valid[k]===1;};
  // Snap only within a visible local segment, never through a boundary.
  if(!isValid(ac.x,ac.z)||!isValid(bc.x,bc.z)||!this.clearSegment(start,pt(ak),state)||!this.clearSegment(pt(bk),end,state))return null;
  const heap:Array<{k:number;f:number}>=[];
  const push=(k:number,f:number)=>{let i=heap.length;heap.push({k,f});while(i){const p=(i-1)>>1;if(heap[p].f<=f)break;heap[i]=heap[p];i=p;}heap[i]={k,f};};
  const pop=()=>{const top=heap[0],tail=heap.pop()!;if(heap.length){let i=0;while(i*2+1<heap.length){let c=i*2+1;if(c+1<heap.length&&heap[c+1].f<heap[c].f)c++;if(heap[c].f>=tail.f)break;heap[i]=heap[c];i=c;}heap[i]=tail;}return top.k;};
  push(ak,0);const dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  let visits=0;
  while(heap.length&&visits++<cols*rows){
   const k=pop();if(closed[k])continue;closed[k]=1;
   if(k===bk){const raw:V4NavPoint[]=[{...end}];let q=k;while(q!==ak&&q>=0){raw.push(pt(q));q=parent[q];}raw.push(pt(ak));raw.push({...start});raw.reverse();const out:V4NavPoint[]=[];let i=0;while(i<raw.length-1){let j=Math.min(raw.length-1,i+40);while(j>i+1&&!this.clearSegment(raw[i],raw[j],state))j--;out.push(raw[j]);i=j;}return out;}
   const x=k%cols,z=Math.floor(k/cols);
   for(const [dx,dz]of dirs){const nx=x+dx,nz=z+dz,nk=nz*cols+nx;if(!isValid(nx,nz)||closed[nk]||dx&&dz&&(!isValid(x+dx,z)||!isValid(x,z+dz)))continue;const next=g[k]+Math.hypot(dx,dz);if(next>=g[nk]||!this.clearSegment(pt(k),pt(nk),state))continue;g[nk]=next;parent[nk]=k;push(nk,next+Math.hypot(nx-bc.x,nz-bc.z));}
  }
  return null;
 }
}

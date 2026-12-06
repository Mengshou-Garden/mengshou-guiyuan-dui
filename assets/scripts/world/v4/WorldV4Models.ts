import {Layers,Mesh,MeshRenderer,Node,Texture2D,utils} from 'cc';
import {WorldV4Geometry, type WorldV4GeometryData} from './WorldV4Geometry';
import {WorldV4Navigation,V4_WORLD_BOUNDS,V4_MAIN_ROAD,V4_LIFE_ROADS,V4_LIFE_BRIDGE,V4_STREAM_CROSSINGS,V4_FALLEN_LOG,V4_STORY_BRIDGE,V4_SMALL_BRIDGES,V4_SCENIC_HILL,V4_CAMP_GARAGE_SCALE,v4Height,v4RiverX,v4Water,v4RoadDistance,type V4BuildingPlacement,type V4NavPoint,type V4NavTarget} from './WorldV4Navigation';
import {ReferenceSurface} from '../v42/ReferenceSurface';
import {getReferenceTexture,getReferenceHeroData,getReferenceEnvironmentAO} from '../v42/ReferenceAssets';
import {ReferenceHeroes} from '../v42/ReferenceHeroes';
import {isReferenceEnvironmentAO,applyReferenceEnvironmentAO,type ReferenceEnvironmentAOData} from '../v42/ReferenceEnvironmentAO';

export interface V4GroundContact {node:Node;x:number;z:number}
export interface V4AnimatedModel {groundContact?:V4GroundContact;node:Node;body:Node;limbs:Node[];ears:Node[];animate(time:number,moving:boolean,celebrate?:boolean):void}
export interface V4VehicleModel {groundContact?:V4GroundContact;node:Node;wheels:Node[];frontWheels:Node[];door:Node;modules:Record<string,Node>;animate(distance:number,steering:number,doorOpen:number):void}
export interface V4WorldChunk {node:Node;center:V4NavPoint;radius:number;loaded:boolean;load:()=>void;unload:()=>void;triangles:number}
export interface V4WorldModels {chunks:V4WorldChunk[];buildings:Record<string,Node>;upgrades:Record<string,Node[]>;fallenLog:Node;bridgeParts:Node[];rope:Node;workProps:Record<string,Node>;construction:Record<string,Node>;smallBridges:Record<string,Node[]>;rock:Node;floatLinks:Record<string,Node>}
const C={cream:'#f8e8b5',wall:'#e9d4a5',wood:'#a97943',timber:'#805b35',gold:'#dfb263',green:'#3d7150',roof:'#548368',glass:'#65999c',ink:'#253f38',grass:'#93b565'};
function h(a:number,b:number):number{const n=Math.sin(a*127.1+b*311.7)*43758.5453;return n-Math.floor(n);}
function clamp(x:number,a:number,b:number){return Math.min(b,Math.max(a,x));}
function pathClosest(p:V4NavPoint):V4NavPoint{let best=Infinity,out=V4_MAIN_ROAD[0];for(let i=1;i<V4_MAIN_ROAD.length;i++){const a=V4_MAIN_ROAD[i-1],b=V4_MAIN_ROAD[i],dx=b.x-a.x,dz=b.z-a.z,t=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz),0,1),q={x:a.x+dx*t,z:a.z+dz*t},d=Math.hypot(p.x-q.x,p.z-q.z);if(d<best){best=d;out=q;}}return out;}

/** Original mesh asset factory. Every animal, building and vehicle is volumetric and viewable from all sides. */
export class WorldV4ModelFactory {
 private readonly surfaces:ReferenceSurface;
 private readonly heroes:ReferenceHeroes;
 private readonly environmentAO:ReferenceEnvironmentAOData|null;private aoApplied=0;
 private readonly sharedMeshes=new WeakMap<WorldV4GeometryData,{mesh:Mesh;refs:number;triangles:number;vertices:number}>();
 private readonly meshRefs=new Map<Mesh,{mesh:Mesh;refs:number;triangles:number;vertices:number}>();
 private readonly propGeometry=new Map<string,WorldV4Geometry>();
 private surfaceHeight:(x:number,z:number)=>number=v4Height;
 private readonly meshes:Mesh[]=[];private readonly ownedMeshes=new Map<Node,Mesh>();private readonly ownedStats=new Map<Node,{triangles:number;vertices:number}>();private disposed=false;
 meshCount=0;triangles=0;vertices=0;
 constructor(){this.surfaces=new ReferenceSurface(getReferenceTexture('surface-atlas'),getReferenceTexture('grass-ground'));try{const ao=getReferenceEnvironmentAO();if(ao!==null&&!isReferenceEnvironmentAO(ao))throw new Error('Environment AO resource is invalid');this.environmentAO=ao;this.heroes=new ReferenceHeroes(this,getReferenceHeroData());}catch(error){this.surfaces.destroy();throw error;}}
 private prototype(id:string,build:()=>WorldV4Geometry):WorldV4Geometry{let shape=this.propGeometry.get(id);if(!shape){shape=build();if(this.environmentAO){applyReferenceEnvironmentAO(shape.data,this.environmentAO,id);this.aoApplied++;}this.propGeometry.set(id,shape);}return shape;}
 setSurfaceAtlas(texture:Texture2D):void{this.surfaces.setAtlas(texture);}
 groundHeight(x:number,z:number):number{return this.surfaceHeight(x,z);}
 group(parent:Node,name:string):Node{const n=new Node(name);try{n.layer=Layers.Enum.DEFAULT;parent.addChild(n);return n;}catch(e){n.destroy();throw e;}}
 mesh(parent:Node,name:string,shape:WorldV4Geometry,transparent=false,family='matte'):Node{return this.meshData(parent,name,shape.data,transparent&&family==='matte'?(name.includes('Glazing')?'glass':'shadow'):family,transparent);}
 meshData(parent:Node,name:string,d:WorldV4GeometryData,materialFamily='matte',transparent=false):Node{
  const node=this.group(parent,name);if(!d.indices.length)return node;
  if(d.positions.length/3>64000){
   let part:WorldV4GeometryData={positions:[],normals:[],uvs:[],colors:[],indices:[]},map=new Map<number,number>(),partIndex=0;
   const flush=()=>{if(part.indices.length)this.meshData(node,`${name}_batch_${partIndex++}`,part,materialFamily,transparent);part={positions:[],normals:[],uvs:[],colors:[],indices:[]};map=new Map();};
   for(let k=0;k<d.indices.length;k+=3){if(map.size>63990)flush();for(let j=0;j<3;j++){const original=d.indices[k+j];let index=map.get(original);if(index===undefined){index=map.size;map.set(original,index);part.positions.push(...d.positions.slice(original*3,original*3+3));part.normals.push(...d.normals.slice(original*3,original*3+3));part.colors.push(...d.colors.slice(original*4,original*4+4));part.uvs.push(...(d.uvs?.slice(original*2,original*2+2)||[-1,-1]));}part.indices.push(index);}}flush();return node;
  }
  const u=utils as unknown as {createMesh?:(g:WorldV4GeometryData,m:Mesh,o:{calculateBounds:boolean})=>Mesh;MeshUtils?:{createMesh:(g:WorldV4GeometryData,m:Mesh,o:{calculateBounds:boolean})=>Mesh}};
  const make=u.MeshUtils?.createMesh||u.createMesh;if(!make)throw new Error('Cocos真实3D网格模块不可用');
  let record=this.sharedMeshes.get(d);if(!record||!this.meshRefs.has(record.mesh)){
   const mesh=new Mesh();record={mesh,refs:0,triangles:d.indices.length/3,vertices:d.positions.length/3};this.meshes.push(mesh);this.meshRefs.set(mesh,record);this.sharedMeshes.set(d,record);record.refs++;this.ownedMeshes.set(node,mesh);make(d,mesh,{calculateBounds:true});
  }else{record.refs++;this.ownedMeshes.set(node,record.mesh);}
  const r=node.addComponent(MeshRenderer);r.mesh=record.mesh;r.setMaterial(this.surfaces.material(materialFamily,transparent),0);
  this.meshCount++;this.triangles+=d.indices.length/3;this.vertices+=d.positions.length/3;this.ownedStats.set(node,{triangles:d.indices.length/3,vertices:d.positions.length/3});return node;
 }
 private timber(g:WorldV4Geometry,a:{x:number;y:number;z:number},b:{x:number;y:number;z:number},r=.1){g.surface(1).pipe(a,b,r,C.timber,10).surface(-1);}
 private lantern(g:WorldV4Geometry,x:number,y:number,z:number,size=1){
  const s=size;g.surface(-2).box(x,y,z,.28*s,.4*s,.25*s,'#ffe7a1',0,.055*s).surface(-1).box(x,y+.25*s,z,.36*s,.10*s,.31*s,C.ink,0,.025*s).box(x,y-.25*s,z,.34*s,.08*s,.29*s,C.ink,0,.02*s);
  for(const dx of [-.14,.14])for(const dz of [-.125,.125])g.pipe({x:x+dx*s,y:y-.2*s,z:z+dz*s},{x:x+dx*s,y:y+.2*s,z:z+dz*s},.025*s,C.ink,6);
  g.curve([{x,y:y+.29*s,z},{x,y:y+.52*s,z},{x:x+.25*s,y:y+.52*s,z},{x:x+.25*s,y:y+.45*s,z}],.025*s,C.ink,6);
 }
 private flower(g:WorldV4Geometry,x:number,y:number,z:number,seed:number){
  const s=.85+h(seed,5)*.55;g.surface(-1).pipe({x,y,z},{x,y:y+.38*s,z},.018,'#456c38',5);
  g.surface(15).leaf(x,y+.1,z,.34,.19,'#5e8f45',seed,.4).leaf(x,y+.2,z,.29,.17,'#81ab50',seed+2,.5);
  const col=seed%5?'#fff7db':'#f5ca49';g.surface(-1);for(let i=0;i<6;i++){const a=i*Math.PI/3;g.disc(x+Math.cos(a)*.10*s,y+.39*s,z+Math.sin(a)*.10*s,.095*s,.067*s,col,a,9);}g.sphere(x,y+.405*s,z,.057*s,.025*s,.057*s,'#dcae32',0,8,4);
 }
 private fern(g:WorldV4Geometry,x:number,y:number,z:number,s:number,seed:number){g.surface(15);for(let i=0;i<7;i++){const a=i*.9+seed;g.leaf(x,y,z,s*(.65+h(i,seed)*.35),s*.39,i%2?'#8da853':'#4d813e',a,.16+h(i+1,seed)*.7);}g.surface(-1);}
 private grass(g:WorldV4Geometry,x:number,y:number,z:number,s:number,seed:number){g.surface(-1);for(let i=0;i<6;i++){const a=i*2.4+seed,dx=Math.sin(a),dz=Math.cos(a),height=s*(.55+h(i,seed)*.45),p={x:x-dz*.025,y,z:z+dx*.025},q={x:x+dz*.025,y,z:z-dx*.025},tip={x:x+dx*height*.34,y:y+height,z:z+dz*height*.34},color=i%3?'#608b3f':'#a0af55';g.triangle(p,q,tip,color).triangle(q,p,tip,color);}}
 private ivy(g:WorldV4Geometry,points:Array<{x:number;y:number;z:number}>,scale=.65){g.surface(-1).curve(points,.023,'#4c6b35',6);for(let k=1;k<points.length;k++){const a=points[k-1],b=points[k],n=Math.max(3,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/.22));for(let i=0;i<n;i++){const t=i/n,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t,z=a.z+(b.z-a.z)*t;g.surface(15).leaf(x,y,z,.46*scale,.45*scale,i%2?'#47713a':'#6b963e',i*2.4+k,.1+(i%3)*.25);}}g.surface(-1);}
 private treeTemplate(variant:number,detail=1):WorldV4Geometry{
  const g=new WorldV4Geometry(),s=variant===3?.92:1,segments=detail?10:7;
  g.surface(4).pipe({x:0,y:.05,z:0},{x:.12,y:2.3*s,z:-.04},.43,C.timber,segments,.34).pipe({x:.12,y:2.3*s,z:-.04},{x:-.15,y:4.55*s,z:.18},.34,C.timber,segments,.15);
  for(let i=0;i<(detail?5:3);i++){const a=i*2.39;g.pipe({x:Math.sin(a)*.2,y:.4,z:Math.cos(a)*.2},{x:Math.sin(a)*.74,y:.025,z:Math.cos(a)*.74},.2,C.timber,7,.045);}
  const clusters=variant===3?(detail?12:8):(detail?9:7);
  for(let j=0;j<clusters;j++){
   const angle=j*2.399+variant*.6,level=variant===3?j/clusters:j%3/3,radius=variant===3?2.0*(1-level)+.25:1.05+(j%3)*.38;
   const center={x:Math.sin(angle)*radius,y:(variant===3?2.4+level*4.3:4.05+(j%3)*.65)*s,z:Math.cos(angle)*radius};
   g.surface(4).pipe({x:.05,y:2.6+(j%4)*.32,z:0},{x:center.x,y:center.y-.2,z:center.z},detail?.12:.085,C.timber,7,.028);
   const leaves=detail?38:20;
   for(let i=0;i<leaves;i++){const a=i*2.399+j,b=i/leaves,spread=variant===3?.85:1.25,xx=center.x+Math.sin(a)*Math.sqrt(b)*spread,zz=center.z+Math.cos(a)*Math.sqrt(b)*spread,yy=center.y+Math.sin(i*1.37)*.56;
    const length=(detail?.64:.87)+h(i+j,variant)*.26;g.surface(15).occlusion(.72+h(i+j,variant)*.28).leaf(xx,yy,zz,length,length*.72,i%3?'#719644':'#a7b65a',a+.3,.08+h(i,j)*.7);
   }
  }
  return g.surface(-1).occlusion(1);
 }
 private fence(g:WorldV4Geometry,x:number,z:number,length:number,yaw=0){
  const count=Math.ceil(length/1.2);for(let i=0;i<=count;i++){const px=x+Math.cos(yaw)*i*length/count,pz=z-Math.sin(yaw)*i*length/count,y=v4Height(px,pz);g.surface(1).box(px,y+.55,pz,.18,1.1,.18,C.wood,yaw,.035).sphere(px,y+1.12,pz,.14,.08,.14,C.gold,0,8,5);}
  for(const yy of [.42,.84]){const a={x,y:v4Height(x,z)+yy,z},b={x:x+Math.cos(yaw)*length,y:v4Height(x+Math.cos(yaw)*length,z-Math.sin(yaw)*length)+yy,z:z-Math.sin(yaw)*length};this.timber(g,a,b,.075);}
 }
 private roof(g:WorldV4Geometry,x:number,y:number,z:number,w:number,d:number,height:number){
  g.surface(1).roof(x,y,z,w,height,d,C.timber);
  // Individual overlapping ceramic shingles and substantial curved eaves produce depth at every camera angle.
  const rows=6,cols=Math.max(5,Math.ceil(d/.58)),half=w*.5;
  for(const side of [-1,1])for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
   const t=(row+.5)/rows,xx=x+side*(half*(1-t)),yy=y+height*t+.08,zz=z-d*.5+(col+.5)*d/cols;
   const tile=new WorldV4Geometry().surface(3).box(0,0,0,half/rows+.08,.11,d/cols+.08,row%2?'#658d6a':'#587f62',0,.065);
   // Tilt each tile to the roof slope around Z using transformed vertices and normals.
   const angle=-side*Math.atan2(height,half),c=Math.cos(angle),s=Math.sin(angle);
   for(let i=0;i<tile.data.positions.length;i+=3){const ax=tile.data.positions[i],ay=tile.data.positions[i+1],nx=tile.data.normals[i],ny=tile.data.normals[i+1];tile.data.positions[i]=xx+ax*c-ay*s;tile.data.positions[i+1]=yy+ax*s+ay*c;tile.data.positions[i+2]+=zz;tile.data.normals[i]=nx*c-ny*s;tile.data.normals[i+1]=nx*s+ny*c;}g.append(tile);
  }
  g.surface(1);for(const side of [-1,1]){g.pipe({x:x+side*half,y:y+.03,z:z-d*.5-.05},{x:x+side*half,y:y+.03,z:z+d*.5+.05},.14,C.gold,10);}
  for(const end of [-1,1])g.curve([{x:x-half,y,z:z+end*d*.5},{x,y:y+height+.08,z:z+end*d*.5},{x:x+half,y,z:z+end*d*.5}],.13,C.wood,10);
  g.surface(3).pipe({x,y:y+height+.14,z:z-d*.5},{x,y:y+height+.14,z:z+d*.5},.17,'#76946a',10).surface(-1);
 }
 private curvedRoof(g:WorldV4Geometry,x:number,y:number,z:number,w:number,d:number,rise:number){
  const half=w/2,rows=8,cols=Math.ceil(d/.62),profile=(t:number)=>1-Math.pow(t,1.25)+.08*Math.sin(Math.PI*t);
  for(const side of [-1,1])for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){const t=(i+.5)/rows,xx=x+side*t*half,yy=y+profile(t)*rise,zz=z-d/2+(j+.5)*d/cols,slope=rise*(-1.25*Math.pow(t,.25)+.08*Math.PI*Math.cos(Math.PI*t))/half,ds=half/rows*Math.sqrt(1+slope*slope),angle=side*Math.atan(slope),tile=new WorldV4Geometry().surface(3).box(0,0,0,ds+.11,.14,d/cols+.065,i%2?'#809574':'#587d58',0,.055),c=Math.cos(angle),sn=Math.sin(angle);for(let k=0;k<tile.data.positions.length;k+=3){const px=tile.data.positions[k],py=tile.data.positions[k+1],nx=tile.data.normals[k],ny=tile.data.normals[k+1];tile.data.positions[k]=xx+px*c-py*sn;tile.data.positions[k+1]=yy+px*sn+py*c;tile.data.positions[k+2]+=zz;tile.data.normals[k]=nx*c-ny*sn;tile.data.normals[k+1]=nx*sn+ny*c;}g.append(tile);}
  for(const end of [-1,1]){const curve=[];for(let i=0;i<=24;i++){const xx=-half+i/24*w;curve.push({x:x+xx,y:y+profile(Math.abs(xx)/half)*rise-.08,z:z+end*(d/2+.03)});}g.surface(1).curve(curve,.15,C.wood,9);}
  g.surface(3).pipe({x,y:y+rise+.08,z:z-d/2},{x,y:y+rise+.08,z:z+d/2},.18,C.roof,10).surface(-1);
 }

 private window(g:WorldV4Geometry,x:number,y:number,z:number,w=.85,hh=1.1){
  const base=y-hh*.5,straight=hh*.65,rise=hh*.35;g.surface(1).archPanel(x,base-.08,z,w+.2,straight+.05,rise+.07,.16,C.wood,12).surface(-2).archPanel(x,base,z+.10,w,straight,rise,.055,'#ffe4a0',12).surface(1).archBand(x,base-.02,z+.14,w,straight,rise,.075,.08,C.timber,12);
  g.box(x,y,z+.17,.065,hh,.07,C.wood).box(x,y-.09,z+.17,w,.065,.07,C.wood).box(x,base-.15,z+.18,w+.25,.20,.39,C.wood,0,.04);
  for(let i=0;i<4;i++)this.flower(g,x-w*.35+i*w*.23,y-hh*.5-.07,z+.27,i+Math.round(x*5));
 }
 private cottageGeometry():WorldV4Geometry{
  const g=new WorldV4Geometry();
  g.surface(5).box(0,.15,0,6.15,.3,5.65,'#c2b58f',0,.10);
  g.surface(2).box(0,1.69,0,5.6,2.95,5.1,C.wall,0,.025);
  const gable=(x:number)=>3.17+2.02*(1-Math.pow(Math.abs(x)/2.8,1.25)+.08*Math.sin(Math.PI*Math.abs(x)/2.8));
  for(let i=0;i<20;i++){const a=-2.8+i*.28,b=a+.28;g.triangle({x:0,y:3.17,z:2.55},{x:b,y:gable(b),z:2.55},{x:a,y:gable(a),z:2.55},C.wall).triangle({x:0,y:3.17,z:-2.55},{x:a,y:gable(a),z:-2.55},{x:b,y:gable(b),z:-2.55},C.wall);}

  for(const x of [-2.68,2.68])for(const z of [-2.4,2.4])g.surface(1).box(x,1.76,z,.23,3.12,.24,C.wood,0,.045);
  g.surface(1).box(0,.42,2.62,5.65,.18,.16,C.timber,0,.025);for(const z of [-2.63,2.63]){const curve=[];for(let i=0;i<=20;i++){const x=-2.8+i*.28;curve.push({x,y:gable(x),z});}g.curve(curve,.13,C.wood,9);}
  g.surface(1).archPanel(.6,.24,2.73,1.58,1.67,.70,.17,'#98713e',16).archBand(.6,.24,2.83,1.58,1.67,.70,.10,.10,C.wood,16);
  for(let i=0;i<7;i++){const dx=(i-3)*.2,top=1.67+.7*Math.sqrt(Math.max(0,1-(dx/.79)**2));g.surface(1).box(.6+dx,.24+top*.5,2.88,.18,top-.04,.07,i%2?'#b1854a':'#a77940',0,.02);}
  g.surface(9).sphere(1.08,1.22,2.99,.075,.075,.06,C.gold,0,12,8).surface(-1).ring(.98,1.02,3.01,.11,.022,C.ink,14);
  g.surface(9).sphere(.60,1.89,2.97,.22,.24,.045,C.gold,0,14,9);g.surface(-1).sphere(.6,1.84,3.02,.10,.09,.035,C.green,0,12,8);for(const xx of [-.12,0,.12])g.sphere(.6+xx,2.02-Math.abs(xx)*.25,3.02,.045,.055,.025,C.green,0,8,5);
  this.window(g,-1.45,1.79,2.65,1.08,1.55);const rearWindow=new WorldV4Geometry();this.window(rearWindow,0,1.80,0,.95,1.45);g.append(rearWindow,{x:1.48,y:0,z:-2.66},Math.PI);this.window(g,-.35,3.87,2.65,1.12,1.25);
  for(const side of [-1,1]){const win=new WorldV4Geometry();this.window(win,0,1.86,0,1.2,1.55);g.append(win,{x:side*2.82,y:0,z:-.25},side*Math.PI/2);}
  this.curvedRoof(g,0,3.12,0,6.6,6.12,2.18);
  g.surface(2).box(-1.92,4.65,-1.55,.75,2.12,.83,'#d5c9aa',0,.07).surface(5).box(-1.92,5.76,-1.55,.95,.17,1.03,'#c0b496',0,.05).box(-1.92,5.86,-1.55,.63,.1,.72,'#6b6752',0,.02);
  for(let i=0;i<5;i++)g.surface(-1).box(-1.92,4+i*.35,-1.12,.74,.023,.015,'#aa9d82');
  this.lantern(g,1.82,2.43,2.98,1.15);
  g.surface(5).box(.6,.16,3.22,2.0,.28,.80,'#d7c8a2',0,.10).box(.6,.06,3.80,2.45,.13,.60,'#e2d1aa',0,.08);
  for(const xx of [-2.4,2.35]){g.surface(10).cylinder(xx,.34,3.13,.28,.38,.6,'#c28754',12);this.fern(g,xx,.64,3.13,.90,xx);}
  this.ivy(g,[{x:-3.1,y:3.2,z:2.7},{x:-2.7,y:3.75,z:2.8},{x:-2.15,y:4.4,z:2.8},{x:-1.8,y:4.5,z:2.8}],1);
  this.ivy(g,[{x:2.9,y:3.2,z:-.8},{x:3.05,y:2.85,z:.3},{x:2.9,y:2.45,z:1.3}],1.1);
  return g.surface(-1);
 }
 private garageGeometry():WorldV4Geometry{
  const g=new WorldV4Geometry();g.surface(5).box(0,.13,0,7.4,.25,6.2,'#c5b58e',0,.12);
  g.surface(2).box(-3.32,2.03,0,.48,3.8,5.8,C.wall,0,.09).box(3.32,2.03,0,.48,3.8,5.8,C.wall,0,.09).occlusion(.79).box(0,2.03,-2.68,6.2,3.8,.40,C.wall,0,.09).occlusion(1);
  g.archBand(0,.22,2.60,5.45,1.48,1.58,.47,.55,C.wall,22);
  g.triangle({x:-3.58,y:3.63,z:2.87},{x:3.58,y:3.63,z:2.87},{x:0,y:5.72,z:2.87},C.wall);
  g.surface(1).archBand(0,.20,2.96,5.45,1.48,1.58,.18,.25,C.wood,22);
  for(const x of [-3.38,3.38]){g.box(x,2.02,2.78,.34,3.9,.35,C.wood,0,.055).box(x,1.92,-2.64,.24,3.65,.23,C.wood,0,.035);this.timber(g,{x,y:3.3,z:2.94},{x:x*.68,y:3.87,z:2.94},.12);}
  g.surface(1).box(0,3.92,2.87,7.15,.28,.32,C.wood,0,.04).box(0,4.80,2.94,.24,1.85,.24,C.wood,0,.03);
  this.roof(g,0,3.98,0,8.05,6.75,2.0);
  g.occlusion(.84).surface(7).box(.3,.89,-2.17,3.45,1.42,.83,C.green,0,.07).surface(1).box(.3,1.65,-2.14,3.68,.18,1.0,C.wood,0,.03);
  for(let i=0;i<4;i++){g.surface(-1).box(-1.05+i*.90,.91,-1.70,.80,1.25,.07,'#436e4d',0,.035).surface(9).box(-1.05+i*.9,1.30,-1.65,.30,.045,.05,C.gold,0,.02);}
  g.surface(1).box(-2.38,1.72,-1.95,.16,3.0,1.05,C.wood).box(-1.55,1.72,-1.95,.16,3.0,1.05,C.wood);for(const yy of [.39,1.30,2.20,3.10])g.box(-1.96,yy,-1.95,1.02,.12,1.10,C.wood);
  for(let i=0;i<6;i++){const xx=-2.2+(i%2)*.48,yy=.65+Math.floor(i/2)*.91;g.surface(1).box(xx,yy,-1.95,.40,.42,.72,'#c9a16a',0,.035).surface(-1).box(xx,yy,-1.58,.30,.035,.02,'#735637');}
  g.surface(1).box(.45,2.60,-2.40,3.3,1.26,.13,C.wood,0,.03);
  for(let i=0;i<6;i++){const xx=-.80+i*.50;g.surface(-1).pipe({x:xx,y:2.30,z:-2.28},{x:xx,y:2.98,z:-2.28},.045,C.ink,7);g.ring(xx,3.02,-2.28,.095,.025,C.ink,12);}
  g.occlusion(1);for(let i=0;i<16;i++)g.surface(1).box(-2.95+i*.393,.275,-.06,.38,.055,5.30,C.wood,0,.01);g.surface(7).box(-2.30,.85,.45,.86,1.08,1.9,C.green,0,.06).surface(1).box(-2.30,1.45,.45,1.04,.14,2.1,C.wood,0,.025);for(let i=0;i<4;i++)g.surface(9).box(-1.84,.56+i*.21,.45,.04,.045,.50,C.gold,0,.015);g.surface(1).box(2.45,.53,.8,.80,1.02,1.1,C.wood,0,.04);for(const x of [-3.52,3.52])this.lantern(g,x,2.69,3.11,1.26);
  // Readable work objects at the open front, rather than only cupboards at the back.
  g.surface(-1).box(-2.30,1.72,.88,.70,.42,.50,'#e6d5a8',0,.055).box(-2.30,1.96,.88,.76,.08,.56,'#497651',0,.025).box(-2.30,1.73,1.14,.11,.14,.025,C.gold,0,.01);
  g.curve([{x:-2.48,y:2.02,z:.88},{x:-2.48,y:2.16,z:.88},{x:-2.12,y:2.16,z:.88},{x:-2.12,y:2.02,z:.88}],.027,C.ink,8);
  g.surface(9).cylinder(-2.30,1.63,-.12,.16,.13,.31,C.gold,12);for(let i=0;i<3;i++)g.surface(-1).pipe({x:-2.37+i*.07,y:1.67,z:-.12},{x:-2.4+i*.10,y:2.12+i*.05,z:-.12},.027,i%2?'#9aab9b':C.timber,7);
  g.surface(9).pipe({x:2.44,y:1.08,z:.8},{x:2.44,y:1.65,z:.8},.055,C.gold,8).ring(2.44,1.72,.8,.14,.045,C.gold,14);
  for(let i=0;i<3;i++)g.surface(1).box(3.10,.32+i*.62,2.42,.8,.58,.78,'#bf955d',i*.05,.035);
  g.surface(1).box(0,4.70,3.445,1.18,1.10,.17,C.wood,0,.13).surface(2).box(0,4.70,3.54,.98,.92,.08,C.cream,0,.10).surface(-1).sphere(0,4.58,3.61,.23,.21,.055,C.green,0,14,9);
  for(const [x,y]of [[-.31,4.88],[-.11,5.03],[.14,5.02],[.33,4.87]])g.sphere(x,y,3.61,.10,.13,.04,C.green,0,10,7);
  this.ivy(g,[{x:-3.95,y:4.05,z:2.80},{x:-3.3,y:4.42,z:3.20},{x:-2.5,y:4.82,z:3.25},{x:-1.6,y:5.28,z:3.25}],1.1);
  this.ivy(g,[{x:3.8,y:4.10,z:-1.5},{x:3.7,y:4.05,z:.3},{x:3.7,y:3.8,z:1.45},{x:3.6,y:3.30,z:2.4}],.95);
  for(const x of [-3.78,3.87]){g.surface(10).cylinder(x,.29,2.1,.30,.38,.55,'#c68b56',12);this.fern(g,x,.57,2.1,.72,x);}
  return g.surface(-1);
 }
 private treehouseGeometry():WorldV4Geometry{
  const g=new WorldV4Geometry();g.surface(4).pipe({x:-.45,y:0,z:-.5},{x:-.2,y:2.7,z:-.45},.94,C.timber,14,.70).pipe({x:-.2,y:2.7,z:-.45},{x:-.48,y:6.5,z:-.7},.70,C.timber,14,.42).pipe({x:-.48,y:6.5,z:-.7},{x:.1,y:9.3,z:-1.3},.42,C.timber,12,.14);
  for(let i=0;i<7;i++){const a=i*2.399;g.pipe({x:Math.sin(a)*.40-.4,y:.65,z:Math.cos(a)*.4-.5},{x:Math.sin(a)*1.35-.4,y:.025,z:Math.cos(a)*1.25-.5},.33,C.timber,9,.055);}
  for(const side of [-1,1])g.surface(4).curve([{x:-.30,y:2.2,z:-.50},{x:side*1.2,y:4.9,z:-1.2},{x:side*2.6,y:7.3,z:-1.55}],.31,C.wood,10);
  // A wraparound deck of individual wood boards, supported by actual diagonal beams.
  for(let i=0;i<13;i++){const xx=-2.82+i*.47,halfDepth=Math.sqrt(Math.max(0,3.05*3.05-xx*xx));g.surface(1).box(xx,2.82,0,.45,.22,halfDepth*2,C.wood,0,.035);}
  for(const side of [-1,1])g.surface(1).pipe({x:-.2,y:1.55,z:-.4},{x:side*2.5,y:2.70,z:1.25},.14,C.wood,10);
  g.surface(1).box(0,4.21,-.55,3.55,2.62,3.13,C.wood,0,.06);
  for(let i=0;i<12;i++)g.box(-1.62+i*.295,4.21,1.06,.265,2.56,.09,i%2?'#b58a50':'#a77b42',0,.02);
  for(const x of [-1.78,1.78])g.box(x,4.15,1.12,.18,2.74,.20,C.timber,0,.03);
  g.archPanel(.65,2.94,1.18,1.03,1.30,.58,.13,C.timber,14);this.window(g,-.87,4.18,1.13,.90,1.28);this.lantern(g,1.45,4.47,1.38,1.04);
  this.curvedRoof(g,0,5.53,-.55,4.65,4.15,1.56);
  for(let i=0;i<17;i++){const a=i/16*Math.PI*1.75-Math.PI*.37;if(a>.92&&a<1.43)continue;const x=Math.cos(a)*2.89,z=Math.sin(a)*2.89;g.surface(1).pipe({x,y:2.93,z},{x,y:3.88,z},.082,C.wood,9);}
  for(const range of [[-.37*Math.PI,.92],[1.43,1.38*Math.PI]]){const rail=[];for(let i=0;i<=20;i++){const a=range[0]+(range[1]-range[0])*i/20;rail.push({x:Math.cos(a)*2.89,y:3.88,z:Math.sin(a)*2.89});}g.surface(1).curve(rail,.095,C.wood,9);}
  for(const x of [-.51,.51])g.surface(1).pipe({x,y:.10,z:4.05},{x,y:2.97,z:2.42},.10,C.wood,10);for(let i=0;i<9;i++)g.surface(1).pipe({x:-.53,y:.28+i*.31,z:3.94-i*.177},{x:.53,y:.28+i*.31,z:3.94-i*.177},.085,C.gold,9);
  // A lower welcome perch remains inside the shared treehouse collision footprint.
  // The real ladder meets this platform before continuing to the upper balcony.
  for(let i=0;i<7;i++)g.surface(1).box(.75+i*.28,1.55,2.58,.26,.12,.60,C.wood,0,.025);
  for(const xx of [.67,2.32]){g.surface(1).pipe({x:xx,y:.05,z:2.62},{x:xx,y:1.52,z:2.62},.075,C.wood,8);g.pipe({x:xx,y:1.62,z:2.30},{x:xx,y:2.14,z:2.30},.045,C.gold,7);}
  g.surface(1).pipe({x:.67,y:2.14,z:2.30},{x:2.32,y:2.14,z:2.30},.05,C.gold,8).box(.65,1.55,2.98,.36,.10,.64,C.wood,.3,.02);
  // Telescope and brass collars make the balcony a recognisable destination.
  g.surface(9).pipe({x:1.95,y:3.5,z:1.35},{x:2.45,y:3.84,z:.7},.12,C.gold,12).surface(-1).pipe({x:2.43,y:3.83,z:.72},{x:2.64,y:3.98,z:.44},.14,C.ink,12);
  for(let j=0;j<13;j++){const a=j*2.399,cx=Math.sin(a)*(1.2+(j%3)*.9),cz=Math.cos(a)*(1.2+(j%3)*.9)-.9,cy=7.3+(j%4)*.65;g.surface(4).pipe({x:-.3,y:6.8,z:-.8},{x:cx,y:cy,z:cz},.15,C.timber,8,.035);for(let i=0;i<36;i++){const angle=i*2.399+j,r=Math.sqrt(i/36)*1.50;g.surface(15).occlusion(.74+h(i,j)*.26).leaf(cx+Math.sin(angle)*r,cy+Math.sin(i*1.5)*.52,cz+Math.cos(angle)*r,.68+h(i,j)*.28,.53,i%2?'#81a24e':'#a6b958',angle,.12+h(j,i)*.65);}}
  g.occlusion(1);this.ivy(g,[{x:-2.55,y:3.05,z:1.45},{x:-2.38,y:2.4,z:1.7},{x:-2.1,y:1.8,z:1.75}],1.2);
  return g.surface(-1);
 }
 private poolGeometry():WorldV4Geometry{
  const g=new WorldV4Geometry();g.surface(5).disc(0,.015,0,3.75,3.05,'#b4b7a1');g.surface(-1).disc(0,.035,0,3.37,2.72,'#267d85').surface(6).disc(0,.09,0,3.16,2.50,'#70beb9',0,40);
  for(let i=0;i<24;i++){const a=i*Math.PI/12;g.surface(5).sphere(Math.cos(a)*3.43,.20,Math.sin(a)*2.75,.43+h(i,5)*.18,.32+h(i,2)*.16,.39+h(i,8)*.16,['#c0c3aa','#d6cdb3','#afb7a1'][i%3],a,12,8);}
  g.surface(5).sphere(.1,.29,.3,.83,.31,.70,'#a8b5aa',0,14,9).sphere(1.15,.75,-2.2,1.05,.92,.72,'#bac0a9',.2,14,9).sphere(2.05,.49,-1.9,.74,.62,.67,'#a4b4a1',-.3,12,8);
  // Waterfall is curved translucent-colour ribbons with a real splash footprint.
  for(let i=0;i<7;i++){const xx=.82+i*.10;g.surface(6).curve([{x:xx,y:1.38,z:-2.07},{x:xx-.02,y:1.05,z:-1.82},{x:xx-.04,y:.50,z:-1.73},{x:xx-.1,y:.10,z:-1.42}],.052,i%2?'#b5e5dc':'#6cc7ce',7);}
  for(let i=0;i<3;i++)g.surface(-1).ring(1.10,.104,-1.29,.35+i*.19,.015,'#d5f5e5',24);
  const canopy=new WorldV4Geometry();for(const [x,z]of [[-2.5,-1.8],[2.5,-1.8],[-2.5,1.35],[2.5,1.35]])g.surface(1).pipe({x,y:.15,z},{x,y:3.74,z},.09,C.wood,10).surface(9).sphere(x,3.83,z,.12,.16,.12,C.gold,0,10,6);
  for(let j=0;j<8;j++)for(let i=0;i<10;i++){const x0=-2.55+i*.51,x1=x0+.51,z0=-1.85+j*.40,z1=z0+.40,at=(x:number,z:number)=>({x,y:3.62+.52*(1-(x/2.55)**2)-.21*Math.sin((z+1.85)/3.2*Math.PI),z});canopy.surface(-1).triangle(at(x0,z0),at(x0,z1),at(x1,z0),'#4b947a').triangle(at(x1,z0),at(x0,z1),at(x1,z1),'#4b947a').triangle(at(x0,z0),at(x1,z0),at(x0,z1),'#4b947a').triangle(at(x1,z0),at(x1,z1),at(x0,z1),'#4b947a');}g.append(canopy);
  g.surface(-1).sphere(0,3.97,-.15,.27,.025,.23,C.cream,0,12,7);for(const [x,z]of [[-.32,-.47],[-.12,-.65],[.15,-.65],[.35,-.46]])g.sphere(x,3.98,z,.10,.02,.12,C.cream,0,10,6);
  for(let i=0;i<12;i++){const a=i/11*Math.PI;this.fern(g,Math.cos(a)*3.9,.04,Math.sin(a)*2.95,.5+h(i,2)*.4,i);if(i%2===0)this.flower(g,Math.cos(a)*3.75,.06,Math.sin(a)*3.2,i);}
  for(const x of [-2.9,2.9]){g.surface(1).box(x,.52,2.0,.18,1.05,.18,C.wood,0,.035);g.surface(-1).ring(x,.56,2.12,.33,.075,'#f3d6a1',24);}
  return g.surface(-1);
 }
 private beaconGeometry():WorldV4Geometry{
  const g=new WorldV4Geometry();g.box(0,.25,0,5,.5,4.7,'#bab89a',0,.15);
  for(const x of [-1.5,1.5])for(const z of [-1.4,1.4])g.pipe({x,y:.3,z},{x:x*.5,y:9,z:z*.5},.18,C.wood,10,.12);
  for(const y of [2.8,5.4,8]){g.box(0,y,0,3.2-(y*.14),.22,3.1-(y*.13),C.timber,0,.04);for(const side of [-1,1])g.pipe({x:side*1.35,y:y-2.2,z:1.3},{x:-side*1.05,y,z:1.05},.1,C.wood,8);}
  g.cylinder(0,9,0,1.1,1.1,1.4,C.cream,12);g.cylinder(0,9.4,0,.95,.95,.65,'#ffe7a5',12);g.cylinder(0,10.1,0,1.5,0,1.0,C.roof,12);
  g.box(0,1.7,1.25,2.7,2.8,2.5,C.wall,0,.1);this.roof(g,0,3.1,1.25,3.3,3.2,1.1);this.window(g,-.65,1.9,2.55,.6,.9);
  g.pipe({x:1.3,y:8.1,z:0},{x:1.3,y:11.4,z:0},.04,C.timber,8).triangle({x:1.3,y:11.4,z:0},{x:2.7,y:11,z:.1},{x:1.3,y:10.7,z:0},C.green);
  return g;
 }
 referenceProp(parent:Node,kind:'garage'|'treehouse'|'pool'|'cottage'|'tree',name?:string):Node{
  const shape=this.prototype(kind,()=>kind==='garage'?this.garageGeometry():kind==='treehouse'?this.treehouseGeometry():kind==='pool'?this.poolGeometry():kind==='tree'?this.treeTemplate(1):this.cottageGeometry());
  return this.mesh(parent,name||`ReferenceProp_${kind}`,shape,false,kind==='tree'?'leaves':'matte');
 }
 world(parent:Node,nav:WorldV4Navigation):V4WorldModels {
  const chunks:V4WorldChunk[]=[],buildings:Record<string,Node>={},upgrades:Record<string,Node[]>={},workProps:Record<string,Node>={},construction:Record<string,Node>={},smallBridges:Record<string,Node[]>={},floatLinks:Record<string,Node>={};
  const templates=[0,1,2,3].map(v=>this.prototype(`near-tree-${v}`,()=>this.treeTemplate(v)));
  const lowTree=this.prototype('far-tree',()=>this.treeTemplate(0,0));
  const roads:Array<{a:V4NavPoint;b:V4NavPoint;width:number}>=[];
  const curvedRoad=(points:readonly V4NavPoint[],width:number)=>{
   let previous=points[0];for(let i=0;i<points.length-1;i++){const p0=points[Math.max(0,i-1)],p1=points[i],p2=points[i+1],p3=points[Math.min(points.length-1,i+2)],steps=Math.max(4,Math.ceil(Math.hypot(p2.x-p1.x,p2.z-p1.z)/2));for(let j=1;j<=steps;j++){const t=j/steps,t2=t*t,t3=t2*t,at=(k:'x'|'z')=>.5*((2*p1[k])+(-p0[k]+p2[k])*t+(2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t2+(-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t3),next={x:at('x'),z:at('z')};roads.push({a:previous,b:next,width});previous=next;}}
  };
  curvedRoad(V4_MAIN_ROAD,4.8);
  for(const points of V4_LIFE_ROADS)curvedRoad(points,3.8);
  // Each home approach is derived from the shared interaction coordinates.
  // The compact staggered camp must not retain the old scattered-house paths.
  for(const target of nav.targets.filter(t=>t.region==='camp'&&(t.kind==='home'||t.kind==='garage'))){const end=target.position,start=pathClosest(end);curvedRoad([start,{x:(start.x+end.x)*.55,z:(start.z+end.z)*.5+.5},end],target.kind==='garage'?3.7:1.7);}
  for(const points of [
   [{x:-32,z:-20},{x:-42,z:-17},{x:-43,z:-28},{x:-36,z:-37},{x:-23,z:-27},{x:-32,z:-20}],
   [{x:32,z:-45},{x:42,z:-43},{x:46,z:-54},{x:34,z:-61},{x:20,z:-54},{x:32,z:-45}],
   [{x:12,z:-88},{x:18,z:-93},{x:18,z:-103},{x:6,z:-101},{x:0,z:-87},{x:12,z:-88}],
   [{x:-12,z:-118},{x:-24,z:-116},{x:-23,z:-109},{x:-12,z:-118}],
  ])curvedRoad(points,2.5);
  const roadDistance=(p:V4NavPoint)=>{let best=Infinity;for(const r of roads){const dx=r.b.x-r.a.x,dz=r.b.z-r.a.z,t=clamp(((p.x-r.a.x)*dx+(p.z-r.a.z)*dz)/(dx*dx+dz*dz||1),0,1);best=Math.min(best,Math.hypot(p.x-r.a.x-dx*t,p.z-r.a.z-dz*t)-r.width*.5);}return best;};
  const terrainH=(px:number,pz:number)=>{const outer=Math.max(0,Math.abs(px)-(V4_WORLD_BOUNDS.maxX-6),V4_WORLD_BOUNDS.minZ+6-pz,pz-(V4_WORLD_BOUNDS.maxZ-6));return v4Height(px,pz)+outer*.16+Math.sin(px*.17)*Math.sin(pz*.11)*outer*.045;};
  const roadCells=new Map<string,typeof roads>();for(const road of roads){const margin=road.width*.5+.2;for(let x=Math.floor((Math.min(road.a.x,road.b.x)-margin)/8);x<=Math.floor((Math.max(road.a.x,road.b.x)+margin)/8);x++)for(let z=Math.floor((Math.min(road.a.z,road.b.z)-margin)/8);z<=Math.floor((Math.max(road.a.z,road.b.z)+margin)/8);z++){const key=x+','+z,list=roadCells.get(key)||[];list.push(road);roadCells.set(key,list);}}
  // Actors, shadows and picking use the same raised dirt and bridge surfaces that are rendered.
  this.surfaceHeight=(px,pz)=>{
   if(Math.abs(px-V4_LIFE_BRIDGE.x)<V4_LIFE_BRIDGE.width*.5&&Math.abs(pz-V4_LIFE_BRIDGE.z)<V4_LIFE_BRIDGE.length*.5)return .25;
   for(const z of V4_STREAM_CROSSINGS)if(z>=-79&&Math.abs(pz-z)<2.9&&Math.abs(px-v4RiverX(z))<3.45)return .25;
   if(Math.abs(px-V4_STORY_BRIDGE.x)<2.1&&Math.abs(pz-V4_STORY_BRIDGE.z)<3.8)return v4Height(V4_STORY_BRIDGE.x,V4_STORY_BRIDGE.z)+.275;
   for(const b of V4_SMALL_BRIDGES)if(Math.abs(px-b.x)<1.9&&Math.abs(pz-b.z)<2.78)return v4Height(b.x,b.z)+.21;
   if(v4Water({x:px,z:pz}))return -.045;
   let value=terrainH(px,pz);for(const r of roadCells.get(Math.floor(px/8)+','+Math.floor(pz/8))||[]){const dx=r.b.x-r.a.x,dz=r.b.z-r.a.z,t=clamp(((px-r.a.x)*dx+(pz-r.a.z)*dz)/(dx*dx+dz*dz||1),0,1),distance=Math.hypot(px-r.a.x-dx*t,pz-r.a.z-dz*t);for(let band=0;band<3;band++)if(distance<r.width*.5*[1,.93,.82][band])value=Math.max(value,Math.max(-.015,terrainH(px,pz))+.027+band*.008);}
   const xx=(px-1)/7.2,zz=(pz-36)/6.7,r=Math.hypot(xx,zz)/(1+.04*Math.sin(Math.atan2(zz,xx)*3));for(let band=0;band<3;band++)if(r<1-band*.065)value=Math.max(value,terrainH(px,pz)+.065+band*.006);return value;
  };
  const grassColor=(px:number,pz:number)=>{const r=h(Math.floor(px*.3),Math.floor(pz*.3));return pz<-75?(r<.3?'#91aa6e':'#839f60'):r<.25?'#8fa953':r>.8?'#a4b66a':'#90a85d';};
  this.mesh(parent,'LowCostContinuousTerrain',new WorldV4Geometry().terrain(-160,-210,320,340,8,(x,z)=>terrainH(x,z)-.04,grassColor),false,'terrain');
  const alphaTriangle=(g:WorldV4Geometry,a:{x:number;y:number;z:number},b:{x:number;y:number;z:number},c:{x:number;y:number;z:number},color:string,alpha:number[])=>{const first=g.data.colors.length;g.triangle(a,b,c,color);for(let j=0;j<3;j++)g.data.colors[first+j*4+3]=alpha[j];};
  const roadGeometry=(g:WorldV4Geometry,edge:WorldV4Geometry,a:V4NavPoint,b:V4NavPoint,width:number,x0:number,z0:number)=>{
   g.worldSurface(0);edge.worldSurface(0);
   const dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz),steps=Math.max(1,Math.ceil(l/.8)),nx=-dz/(l||1),nz=dx/(l||1),radius=width*.5;
   for(let i=0;i<steps;i++){const t=i/steps,u=(i+1)/steps,mx=a.x+dx*(t+u)*.5,mz=a.z+dz*(t+u)*.5;if(mx<x0||mx>=x0+20||mz<z0||mz>=z0+20)continue;if(v4Water({x:mx,z:mz})&&!V4_STREAM_CROSSINGS.some(c=>Math.abs(mz-c)<4))continue;
    const p=(v:number,side:number,scale:number)=>{const jitter=(Math.sin((a.x+dx*v)*3.6+(a.z+dz*v)*2.3)+Math.sin((a.z+dz*v)*5.1))*.07,x=a.x+dx*v+nx*(radius*scale+jitter)*side,z=a.z+dz*v+nz*(radius*scale+jitter)*side;return{x,y:Math.max(-.015,terrainH(x,z))+.043,z};};
    g.triangle(p(t,-1,.82),p(t,1,.82),p(u,-1,.82),'#dac79e').triangle(p(t,1,.82),p(u,1,.82),p(u,-1,.82),'#dac79e');
    for(const side of [-1,1]){const aa=p(t,side,.82),bb=p(t,side,1.06),cc=p(u,side,.82),dd=p(u,side,1.06);if(side===1){alphaTriangle(edge,aa,bb,cc,'#d2bf94',[1,0,1]);alphaTriangle(edge,bb,dd,cc,'#d2bf94',[0,0,1]);}else{alphaTriangle(edge,aa,cc,bb,'#d2bf94',[1,1,0]);alphaTriangle(edge,bb,cc,dd,'#d2bf94',[0,1,0]);}}
   }
   if(b.x>=x0&&b.x<x0+20&&b.z>=z0&&b.z<z0+20&&!v4Water(b)){const center={x:b.x,y:Math.max(-.015,terrainH(b.x,b.z))+.044,z:b.z};for(let k=0;k<20;k++){const at=(i:number,scale:number)=>{const angle=i*Math.PI/10,x=b.x+Math.cos(angle)*radius*scale,z=b.z+Math.sin(angle)*radius*scale;return{x,y:Math.max(-.015,terrainH(x,z))+.044,z};};g.triangle(center,at(k+1,.82),at(k,.82),'#dac79e');alphaTriangle(edge,at(k,.82),at(k+1,.82),at(k,1.06),'#d2bf94',[1,1,0]);alphaTriangle(edge,at(k,1.06),at(k+1,.82),at(k+1,1.06),'#d2bf94',[0,1,0]);}}g.surface(-1);edge.surface(-1);
  };
  for(let z=-210;z<130;z+=20)for(let x=-160;x<160;x+=20){
   const node=this.group(parent,`land_${x}_${z}`),localTrees=nav.trees.filter(t=>t.x>=x&&t.x<x+20&&t.z>=z&&t.z<z+20);
   const low=this.group(node,'DistantCanopyLOD'),highNodes:Node[]=[];
   for(const t of localTrees){const tree=this.mesh(low,'SharedDistantFoliage',lowTree,false,'leaves');tree.setPosition(t.x,terrainH(t.x,t.z),t.z);tree.setRotationFromEuler(0,h(t.x,t.z)*360,0);tree.setScale(t.scale,t.scale,t.scale);}
   const farTriangles=localTrees.length*lowTree.data.indices.length/3,chunk:V4WorldChunk={node,center:{x:x+10,z:z+10},radius:15,loaded:false,triangles:farTriangles,load:()=>{},unload:()=>{}};
   chunk.load=()=>{
    if(chunk.loaded)return;chunk.loaded=true;low.active=false;const geo=new WorldV4Geometry(),road=new WorldV4Geometry(),roadEdge=new WorldV4Geometry(),shadows=new WorldV4Geometry();
    highNodes.push(this.mesh(node,'LivingGrassTerrain',new WorldV4Geometry().terrain(x,z,20,20,2,terrainH,grassColor),false,'terrain'));for(const r of roads)roadGeometry(road,roadEdge,r.a,r.b,r.width,x,z);
    let treeTriangles=0;for(const tree of localTrees){const template=templates[tree.variant],n=this.mesh(node,'SharedNearFoliage',template,false,'leaves');n.setPosition(tree.x,terrainH(tree.x,tree.z),tree.z);n.setRotationFromEuler(0,h(tree.x,tree.z)*360,0);n.setScale(tree.scale,tree.scale,tree.scale);highNodes.push(n);treeTriangles+=template.data.indices.length/3;shadows.shadow(tree.x,v4Height(tree.x,tree.z)+.035,tree.z,.78*tree.scale,.66*tree.scale,.32).shadow(tree.x+3.25*tree.scale,v4Height(tree.x,tree.z)+.04,tree.z-2.71*tree.scale,2.80*tree.scale,2.45*tree.scale,.20,.2);}
    for(let i=0;i<(z>5&&z<50&&Math.abs(x)<30?95:45);i++){
     const px=x+h(i+x,z)*20,pz=z+h(i+z,x+2)*20,p={x:px,z:pz},rd=roadDistance(p);if(v4Water(p)||rd<.18||((px-1)/7.2)**2+((pz-36)/6.7)**2<1||nav.buildings.some(b=>Math.abs(px-b.x)<b.width*.5+.7&&Math.abs(pz-b.z)<b.depth*.5+.7))continue;
     const y=terrainH(px,pz);if(i%9===0&&rd>1.4){geo.surface(5).sphere(px,y+.10,pz,.3+h(i,4)*.3,.12,.35,'#bbbda0',i,9,5).surface(-1);shadows.shadow(px,y+.023,pz,.48,.4,.13);}
     else if(i%3===0||rd<1.3)this.flower(geo,px,y,pz,i+x);
     else this.fern(geo,px,y,pz,.45+h(i,10)*.45,i);
    }
    // Planted verge clusters give curved roads a continuous, living edge without blocking the carriageway.
    for(let i=0;i<150;i++){const px=x+h(i+x,71+z)*20,pz=z+h(i+z,89+x)*20,p={x:px,z:pz},rd=roadDistance(p);if(v4Water(p)||rd<-.10||((px-1)/7.2)**2+((pz-36)/6.7)**2<1||nav.buildings.some(b=>Math.abs(px-b.x)<b.width*.5+.3&&Math.abs(pz-b.z)<b.depth*.5+.3))continue;const yy=terrainH(px,pz);this.grass(geo,px,yy+.02,pz,.18+h(i,1)*.24,i);if(i%7===0){geo.surface(-1).disc(px,yy+.045,pz,.35+h(i,4)*.45,.28+h(i,2)*.32,i%2?'#849f50':'#a8b572',i,9);this.fern(geo,px+.1,yy,pz,.37,i);}}
    for(let i=0;i<roads.length;i+=4){const r=roads[i],dx=r.b.x-r.a.x,dz=r.b.z-r.a.z,l=Math.hypot(dx,dz)||1;for(const side of [-1,1]){const px=r.a.x-dz/l*(r.width*.5+.65)*side,pz=r.a.z+dx/l*(r.width*.5+.65)*side;if(px<x||px>=x+20||pz<z||pz>=z+20||v4Water({x:px,z:pz})||roadDistance({x:px,z:pz})<.45||((px-1)/7.2)**2+((pz-36)/6.7)**2<1||nav.buildings.some(b=>Math.abs(px-b.x)<b.width*.5+.4&&Math.abs(pz-b.z)<b.depth*.5+.4))continue;this.fern(geo,px,terrainH(px,pz),pz,.65,i);if(i%4===0&&roadDistance({x:px+.25,z:pz+.15})>.3)this.flower(geo,px+.25,terrainH(px,pz),pz+.15,i);}}
    for(let i=0;i<shadows.data.positions.length;i+=3)shadows.data.positions[i+1]=this.groundHeight(shadows.data.positions[i],shadows.data.positions[i+2])+.025;
    highNodes.push(this.mesh(node,'NearTerrainPathsAndFlora',geo));if(road.data.indices.length)highNodes.push(this.mesh(node,'ContinuousWarmDirtRoad',road));if(roadEdge.data.indices.length)highNodes.push(this.mesh(node,'SoftDirtVergeBlend',roadEdge,true,'ground'));if(shadows.data.indices.length)highNodes.push(this.mesh(node,'SoftVegetationContact',shadows,true));chunk.triangles=treeTriangles+(geo.data.indices.length+road.data.indices.length+roadEdge.data.indices.length+shadows.data.indices.length)/3;
   };
   chunk.unload=()=>{if(!chunk.loaded)return;for(const n of highNodes)this.release(n);highNodes.length=0;chunk.loaded=false;low.active=true;chunk.triangles=farTriangles;};
   if(Math.hypot(chunk.center.x,chunk.center.z-30)<32)chunk.load();chunks.push(chunk);
  }
  // The stream and cool cove have actual 3D banks, a lowered bed and a separate water surface.
  const water=new WorldV4Geometry().worldSurface(6),banks=new WorldV4Geometry(),ripples=new WorldV4Geometry();
  for(let z=-78;z<49;z+=1.5){const a={x:v4RiverX(z),z},b={x:v4RiverX(z+1.5),z:z+1.5};for(const edge of [-1,1]){banks.surface(5).sphere(a.x+edge*2.05,-.06,z,.42,.22,.5,z%3?'#abb69a':'#c4c8aa',z,10,6);if(Math.round(z)%7===0)this.fern(banks,a.x+edge*2.4,.02,z,.8,z);}
   water.triangle({x:a.x-1.65,y:-.045,z:a.z},{x:b.x-1.65,y:-.045,z:b.z},{x:a.x+1.65,y:-.045,z:a.z},'#76b9ad').triangle({x:a.x+1.65,y:-.045,z:a.z},{x:b.x-1.65,y:-.045,z:b.z},{x:b.x+1.65,y:-.045,z:b.z},'#78bdb3');
   if(Math.round(z)%4===0)ripples.box(a.x+Math.sin(z)*.6,-.031,z,.7,.014,.05,'#b6e1cd',.1);
  }
  water.disc(36,-.046,-91.5,13,14.5,'#71b1a7',0,64).disc(36,-.033,-91.5,10.8,11.6,'#78bbb4',0,64);
  for(let i=0;i<50;i++){const a=i*Math.PI*.04,x=36+Math.cos(a)*13.4,z=-91.5+Math.sin(a)*14.9;banks.surface(5).sphere(x,.02,z,.7,.34,.65,i%2?'#acb79b':'#c1c3a6',a,11,7);if(i%3===0)this.fern(banks,x+.3,.1,z,.85,i);}
  for(let i=0;i<35;i++){const x=26+h(i,3)*19,z=-102+h(i,8)*22;ripples.box(x,-.018,z,.8+h(i,2),.014,.035,'#b1d8c8',.15);}
  this.mesh(parent,'FlowingValleyWater',water,false,'water');this.mesh(parent,'RoundedRiverBanks',banks);this.mesh(parent,'WaterCausticHighlights',ripples);
  for(const z of V4_STREAM_CROSSINGS){if(z<-79)continue;const x=v4RiverX(z),g=new WorldV4Geometry().surface(1);for(let i=0;i<13;i++)g.box(x-3.2+i*.5,.15,z,.45,.2,5.8,i%2?'#b99055':'#c59b62',0,.04);for(const zz of [-2.7,2.7]){for(let i=0;i<5;i++)g.box(x-3+i*1.5,.65,z+zz,.17,1.25,.17,C.timber,0,.02);g.pipe({x:x-3.2,y:1.18,z:z+zz},{x:x+3.2,y:1.18,z:z+zz},.085,C.gold,8);}this.mesh(parent,`PermanentStreamBridge_${z}`,g);}
  for(const b of nav.buildings.filter(item=>!item.id.startsWith('life-'))){const node=this.group(parent,b.id),base=v4Height(b.x,b.z);node.setPosition(b.x,base,b.z);const prop=this.referenceProp(node,b.kind==='beacon'?'cottage':b.kind,`${b.kind}_timber_stone_tiles`);if(b.kind==='garage')prop.setScale(V4_CAMP_GARAGE_SCALE,V4_CAMP_GARAGE_SCALE,V4_CAMP_GARAGE_SCALE);const contact=new WorldV4Geometry().shadow(.4,.06,.35,b.width*.74,b.depth*.72,.44);for(let i=0;i<contact.data.positions.length;i+=3)contact.data.positions[i+1]=v4Height(b.x+contact.data.positions[i],b.z+contact.data.positions[i+2])-base+.10;this.mesh(node,'BuildingContact',contact,true);buildings[b.id]=node;
   const scaffold=new WorldV4Geometry();for(const side of [-1,1]){for(const zz of [-2.6,2.6])scaffold.pipe({x:side*(b.width*.5+.3),y:0,z:zz},{x:side*(b.width*.5+.3),y:3.2,z:zz},.07,'#b99058',8);for(const yy of [1.4,2.8])scaffold.box(side*(b.width*.5+.3),yy,0,.65,.12,5.5,'#cba66a',0,.025);}scaffold.box(-1.5,.3,3.3,.8,.6,.6,'#b5945d',0,.04).pipe({x:-1.7,y:.6,z:3.3},{x:-1.3,y:1.1,z:3.3},.04,C.ink,7);const c=this.mesh(node,'ActiveParallelConstruction',scaffold);c.active=false;construction[b.id]=c;
   const accents:Node[]=[];for(let level=0;level<3;level++){const g=new WorldV4Geometry();if(level===0){for(const side of [-1,1]){g.box(side*(b.width*.5+.3),.35,2.2,.6,.65,1.5,C.wood,0,.06);for(let i=0;i<4;i++)this.flower(g,side*(b.width*.5+.3),.68,1.7+i*.34,i);}}else if(level===1){for(const side of [-1,1]){g.pipe({x:side*(b.width*.5+.6),y:0,z:2.9},{x:side*(b.width*.5+.6),y:2.6,z:2.9},.08,C.wood,8);this.lantern(g,side*(b.width*.5+.6),2.35,2.9,1);}}else{g.box(-1.1,.55,3.5,1.6,.12,.5,C.wood,0,.03);for(const xx of [-1.7,-.5])g.box(xx,.28,3.5,.12,.5,.4,C.timber);for(let i=0;i<9;i++)this.flower(g,-2.8+i*.7,.1,3.8,i+9);}
    const a=this.mesh(node,`GrowthTier_${level+1}`,g);a.active=false;accents.push(a);}upgrades[b.id]=accents;
  }
  // A low, planted arrival forecourt keeps the bus and the ranger in the reference's foreground.
  const life=new WorldV4Geometry().worldSurface(0),arrivalEdge=new WorldV4Geometry().worldSurface(0),center={x:1,y:v4Height(1,36)+.077,z:36};
  for(let i=0;i<72;i++){const at=(k:number,scale:number)=>{const a=k*Math.PI/36,r=1+.04*Math.sin(a*3)+.012*Math.sin(a*13),x=1+Math.cos(a)*7.2*scale*r,z=36+Math.sin(a)*6.7*scale*r;return{x,y:v4Height(x,z)+.077,z};};life.triangle(center,at(i+1,.89),at(i,.89),'#dbc69c');alphaTriangle(arrivalEdge,at(i,.89),at(i+1,.89),at(i,1.03),'#d0bd91',[1,1,0]);alphaTriangle(arrivalEdge,at(i,1.03),at(i+1,.89),at(i+1,1.03),'#d0bd91',[0,1,0]);}
  this.mesh(parent,'FeatheredArrivalSoilVerge',arrivalEdge,true,'ground');
  for(let i=0;i<25;i++){const a=i*2.399,r=3.4+h(i,8)*3.7,x=1+Math.cos(a)*r,z=36+Math.sin(a)*r*.88;if(Math.hypot(x,z-37)<2.7)continue;const y=v4Height(x,z)+.095,stoneRadius=.24+h(i,32)*.46,corners=7,shape=[];for(let k=0;k<corners;k++){const t=k/corners*Math.PI*2,rr=stoneRadius*(.72+h(i*7+k,1)*.35);shape.push({x:x+Math.cos(t)*rr,y:y+h(k,i)*.018,z:z+Math.sin(t)*rr*.66});}life.surface(5);for(let k=0;k<corners;k++){const p=shape[k],q=shape[(k+1)%corners];life.triangle({x,y:y+.025,z},q,p,'#c8bca0',[[.5,.5],[(q.x-x)/(stoneRadius*2)+.5,(q.z-z)/(stoneRadius*2)+.5],[(p.x-x)/(stoneRadius*2)+.5,(p.z-z)/(stoneRadius*2)+.5]]).triangle(p,q,{x:q.x,y:y-.055,z:q.z},'#b1a68b').triangle(p,{x:q.x,y:y-.055,z:q.z},{x:p.x,y:y-.055,z:p.z},'#b1a68b');}if(i%2===0)this.grass(life,x+stoneRadius,y-.05,z,.27,i);}
  for(let i=0;i<65;i++){const a=i*Math.PI*2/65,r=1+.04*Math.sin(a*3),x=1+Math.cos(a)*7.15*r,z=36+Math.sin(a)*6.65*r,yy=v4Height(x,z);if(roadDistance({x,z})<-.25)continue;this.grass(life,x,yy+.13,z,.28+h(i,9)*.24,i);if(i%3===0)this.flower(life,x+.15,yy+.11,z+.15,i);}

  // Small vegetable beds live beside the cottage, rather than in an unrelated far corner.
  for(let iz=0;iz<3;iz++)for(let ix=0;ix<3;ix++){const x=-11.3+ix*.48,z=29-iz*.61,y=v4Height(x,z);life.surface(0).sphere(x,y+.06,z,.23,.08,.26,'#92703e',0,8,4).surface(-1).sphere(x,y+.14,z,.10,.15,.10,'#e2a04c',0,8,5);this.fern(life,x,y+.24,z,.35,ix+iz);}
  for(const x of [-11.9,-9.65]){life.surface(1).box(x,v4Height(x,28.4)+.16,28.4,.08,.23,2.40,C.wood,0,.025);}for(const z of [27.2,29.6])life.surface(1).box(-10.78,v4Height(-10.78,z)+.16,z,2.30,.23,.08,C.wood,0,.025);
  for(let i=0;i<65;i++){const a=i*2.399,x=Math.sin(a)*(8.8+h(i,5)*4.1),z=33+Math.cos(a)*(8.8+h(i,2)*5.0);if(v4Water({x,z})||roadDistance({x,z})<.7||nav.buildings.some(b=>Math.abs(x-b.x)<b.width/2+.7&&Math.abs(z-b.z)<b.depth/2+.7))continue;this.fern(life,x,v4Height(x,z),z,.68+h(i,8)*.5,i);if(i%2===0)this.flower(life,x+.26,v4Height(x,z),z+.14,i);}
  const board=nav.targets.find(t=>t.id==='camp-board')?.position||{x:10,z:35},bx=board.x,bz=board.z-.8,by=v4Height(bx,bz);
  life.surface(1).box(bx,by+2.1,bz,2.3,1.65,.22,C.wood,0,.12).surface(2).box(bx,by+2.12,bz+.15,1.95,1.35,.08,C.cream,0,.05);for(const x of [bx-.82,bx+.82])life.surface(1).box(x,by+1,bz+.05,.15,2,.15,C.timber);for(let i=0;i<3;i++)life.surface(-1).box(bx-.5+i*.51,by+2.2,bz+.23,.37,.62,.04,i%2?'#d4bf91':'#d7ccab',.08*(i-1),.025);this.lantern(life,bx+1.1,by+2.9,bz+.3,.85);
  // The entrance is open; short side ropes frame it without a roof cutting across the camera.
  for(const side of [-1,1])for(let i=0;i<3;i++){const x=side*(6.5+i*2.4),z=43.5,y=v4Height(x,z);life.surface(1).cylinder(x,y+.55,z,.14,.11,1.1,C.wood,10);if(i<2)life.surface(-1).curve([{x,y:y+.85,z},{x:x+side*1.2,y:y+.65,z},{x:x+side*2.4,y:v4Height(x+side*2.4,z)+.85,z}],.045,C.gold,8);}
  this.mesh(parent,'CampGardenAndWelcome',life);
  // A decorative lookout on the shared analytic hill; its footprint is in Navigation.
  const hill=V4_SCENIC_HILL,tower=new WorldV4Geometry().surface(1),ty=v4Height(hill.x,hill.z);
  for(const x of [-1.17,1.17])for(const z of [-1.08,1.08]){tower.pipe({x,y:0,z},{x:x*.79,y:4.9,z:z*.79},.13,C.wood,10,.09);tower.pipe({x,y:1,z},{x:-x*.8,y:3.8,z:z*.8},.075,C.wood,8);}
  tower.box(0,4.25,0,2.8,.20,2.6,C.wood,0,.04);for(const x of [-1.3,1.3])for(const z of [-1.2,1.2])tower.pipe({x,y:4.3,z},{x,y:5.40,z},.065,C.wood,8);
  for(const z of [-1.2,1.2])tower.pipe({x:-1.3,y:5.25,z},{x:1.3,y:5.25,z},.065,C.wood,8);for(const x of [-1.3,1.3])tower.pipe({x,y:5.25,z:-1.2},{x,y:5.25,z:1.2},.065,C.wood,8);
  this.curvedRoof(tower,0,5.75,0,3.0,2.8,.84);this.lantern(tower,0,5.1,0,1.4);const lookout=this.mesh(parent,'CampScenicLookout',tower);lookout.setPosition(hill.x,ty,hill.z);
  this.mesh(parent,'LookoutGroundContact',new WorldV4Geometry().shadow(hill.x+.22,ty+.025,hill.z+.28,2.0,1.65,.28),true);
  const logRoot=this.group(parent,'FallenLogPivot');logRoot.setPosition(V4_FALLEN_LOG.x-3.6,v4Height(V4_FALLEN_LOG.x,V4_FALLEN_LOG.z)+.1,V4_FALLEN_LOG.z);
  const log=new WorldV4Geometry().pipe({x:0,y:.62,z:0},{x:7.4,y:.62,z:0},.7,'#85603d',14,.6).pipe({x:-.015,y:.62,z:0},{x:-.03,y:.62,z:0},.59,'#d9b376',18,.59).pipe({x:7.42,y:.62,z:0},{x:7.44,y:.62,z:0},.52,'#d0a668',18,.52);
  for(let i=0;i<7;i++)log.pipe({x:.3,y:.62+Math.cos(i*.9)*.65,z:Math.sin(i*.9)*.65},{x:7,y:.62+Math.cos(i*.9)*.58,z:Math.sin(i*.9)*.58},.045,'#6c4b31',6);log.pipe({x:4.1,y:.8,z:0},{x:4.8,y:1.6,z:.7},.22,C.wood,8,.08);this.mesh(logRoot,'BarkedFallenTrunk',log);
  const bridgeRoot=this.group(parent,'ColdCoveRepairBridge');bridgeRoot.setPosition(1,v4Height(1,-76),-76);const bridgeParts:Node[]=[];
  for(let side=0;side<2;side++){const g=new WorldV4Geometry();for(let i=0;i<7;i++)g.box(0,.17,(side?1:-1)*(i*.5+.45),4.2,.21,.46,i%2?'#b98d53':'#c89a5f',0,.035);for(const x of [-2,2])g.pipe({x,y:.23,z:side?.5:-.5},{x,y:.23,z:side?3.8:-3.8},.16,C.timber,8);const n=this.mesh(bridgeRoot,side?'FarBridgeLeaf':'NearBridgeLeaf',g);bridgeParts.push(n);}
  const bridgeFrame=new WorldV4Geometry();for(const x of [-2.25,2.25])for(const z of [-4.1,4.1])bridgeFrame.box(x,.8,z,.25,1.6,.25,C.wood,0,.035);bridgeFrame.disc(0,-.04,0,3.5,1.1,'#6fb8ad',0,28);this.mesh(bridgeRoot,'BridgeAbutmentsAndSideChannel',bridgeFrame);
  const pulley=new WorldV4Geometry().pipe({x:-2.35,y:1.0,z:3.7},{x:-2.35,y:1.0,z:4.0},.22,C.ink,16).pipe({x:-2.35,y:1.0,z:4.01},{x:-2.35,y:1.0,z:4.04},.14,C.gold,16);this.mesh(bridgeRoot,'VisibleNearBankPulley',pulley);
  for(const bridge of V4_SMALL_BRIDGES){const group=this.group(parent,`RepairBridge_${bridge.id}`);group.setPosition(bridge.x,v4Height(bridge.x,bridge.z),bridge.z);const parts:Node[]=[];const supports=new WorldV4Geometry();for(const x of [-2,2])for(const z of [-3,3])supports.box(x,.7,z,.18,1.4,.18,C.wood,0,.035);supports.disc(0,-.025,0,2.8,.7,'#7ab0a4',0,24);this.mesh(group,'SidePostsAndSmallCreek',supports);for(const side of [-1,1]){const plank=new WorldV4Geometry();for(let i=0;i<5;i++)plank.box(0,.12,side*(.35+i*.54),3.8,.18,.5,'#bc945e',0,.025);const n=this.mesh(group,`BridgeLeaf_${side}`,plank);parts.push(n);}smallBridges[bridge.id]=parts;}
  const rock=this.mesh(parent,'CanopyRescueBoulder',new WorldV4Geometry().sphere(0,1.0,0,1.5,1.3,1.35,'#a4ad98',.3,16,11).sphere(.6,1.75,-.3,.6,.4,.65,'#bac0a5',.4,10,7));rock.setPosition(34,v4Height(34,-64),-64);
  const rope=this.group(parent,'MissionRopePresentation');
  for(const t of nav.targets){
   if(t.id.startsWith('life-')||['home','garage','animal','waypoint','tree','bridge','footprints','decor'].includes(t.kind))continue;const g=new WorldV4Geometry(),p=t.position;let yy=v4Height(p.x,p.z);
   if(t.kind==='supply'||t.kind==='cart'){
    g.box(0,.48,-1.1,1.2,.85,.9,'#bc9157',0,.06);for(const x of [-.45,.45])g.box(x,.48,-.62,.08,.85,.08,C.cream);g.box(0,.52,-.61,1.2,.08,.08,C.timber);if(t.kind==='cart'){for(const x of [-.7,.7])g.pipe({x:x-.09,y:.25,z:-1.1},{x:x+.09,y:.25,z:-1.1},.3,C.ink,12);g.pipe({x:-.48,y:.5,z:-.7},{x:-.48,y:.72,z:.6},.055,C.timber,8).pipe({x:.48,y:.5,z:-.7},{x:.48,y:.72,z:.6},.055,C.timber,8);}else if(t.id.includes('cooler'))g.box(0,.93,-1.1,1.3,.2,1,'#a3d4c6',0,.06);
   }else if(t.kind==='anchor'){g.cylinder(0,.1,-.9,.5,.4,.2,'#9ba99c',10).pipe({x:0,y:.15,z:-.9},{x:0,y:.48,z:-.9},.075,C.ink,8).ring(0,.48,-.9,.16,.045,C.gold,16);}
   else if(t.kind==='light'){g.pipe({x:0,y:0,z:-1},{x:0,y:3.5,z:-1},.1,C.wood,10);this.lantern(g,0,3.2,-.75,1.3);}
   else if(t.kind==='platform'){for(let i=0;i<7;i++)g.box(4,.1,-1.6+i*.48,3,.18,.44,'#b8955f',0,.03);for(const x of [2.7,5.3])g.pipe({x,y:-.25,z:-1.5},{x,y:.6,z:-1.5},.09,C.timber,8);g.ring(4,.23,0,.28,.035,C.gold,18).ring(4,.235,0,.18,.035,C.gold,18).curve([{x:4,y:.23,z:0},{x:3.6,y:.1,z:.4},{x:3.2,y:.01,z:.8}],.028,C.gold,7);
    const link=this.mesh(parent,`PermanentFloatConnection_${t.id}`,new WorldV4Geometry().curve([{x:p.x,y:yy+.3,z:p.z},{x:p.x+1.2,y:.1,z:p.z},{x:p.x+2.7,y:.03,z:p.z},{x:p.x+4,y:yy+.23,z:p.z}],.03,C.gold,7));link.active=false;floatLinks[t.id]=link;}
   else if(t.kind==='toy'){g.sphere(0,.22,-.8,.27,.18,.33,'#e4bf66',0,12,8).triangle({x:0,y:.3,z:-.8},{x:0,y:1,z:-.8},{x:.45,y:.45,z:-.8},C.cream);}
   else if(t.kind==='beacon'){g.append(this.beaconGeometry(),{x:0,y:0,z:-5});}
   else if(t.kind==='workpoint'&&!t.id.includes('board')){g.cylinder(0,.3,-1.1,.25,.21,.6,C.wood,9);g.box(0,.64,-1.1,.56,.13,.48,C.gold,0,.04);}
   const n=this.mesh(parent,`WorldTask_${t.id}`,g);n.setPosition(p.x,yy,p.z);workProps[t.id]=n;
  }
  return {chunks,buildings,upgrades,fallenLog:logRoot,bridgeParts,rope,workProps,construction,smallBridges,rock,floatLinks};
 }
 animal(parent:Node,species:'rabbit'|'monkey'|'penguin',name:string=species):V4AnimatedModel {
  const model=this.heroes.animal(parent,species,name);
  const contact=this.mesh(model.node,'AnimalSoftGroundContact',new WorldV4Geometry().shadow(0,0,0,.66,.50,.36),true);contact.setPosition(.10,.018,-.12);return Object.assign(model,{groundContact:{node:contact,x:.10,z:-.12}});
 }
 ranger(parent:Node):V4AnimatedModel {
  const model=this.heroes.ranger(parent),contact=this.mesh(model.node,'RangerSoftGroundContact',new WorldV4Geometry().shadow(0,0,0,.62,.48,.38),true);contact.setPosition(.16,.018,-.16);return Object.assign(model,{groundContact:{node:contact,x:.16,z:-.16}});
 }
 npc(parent:Node,id:string):V4AnimatedModel&{setActivity(activity:string):void}{
  const model=this.heroes.npc(parent,id),contact=this.mesh(model.node,'NpcSoftGroundContact',new WorldV4Geometry().shadow(0,0,0,.60,.46,.37),true);contact.setPosition(.14,.018,-.12);return Object.assign(model,{groundContact:{node:contact,x:.14,z:-.12}});
 }
 vehicle(parent:Node):V4VehicleModel {
  const model=this.heroes.vehicle(parent),g=new WorldV4Geometry().shadow(0,0,0,2.03,3.48,.50);for(const x of [-1.50,1.50])for(const z of [-1.72,1.72])g.shadow(x,.002,z,.27,.53,.30);const contact=this.mesh(model.node,'MinibusSoftGroundContact',g,true);contact.setPosition(.22,.018,-.04);return Object.assign(model,{groundContact:{node:contact,x:.22,z:-.04}});
 }
 decoration(parent:Node,id:string):Node {
  const g=new WorldV4Geometry(),kind=id.toLowerCase();
  if(/bench|seat/.test(kind)){g.box(0,.62,0,1.8,.15,.6,C.wood,0,.06).box(0,1.05,-.25,1.8,.6,.12,C.wood,0,.05);for(const x of [-.66,.66])g.box(x,.29,0,.14,.6,.55,C.timber,0,.02);}
  else if(/lamp|light/.test(kind)){g.pipe({x:0,y:0,z:0},{x:0,y:2.6,z:0},.1,C.wood,10);this.lantern(g,0,2.35,0,1.2);}
  else if(/flag|sign/.test(kind)){g.pipe({x:0,y:0,z:0},{x:0,y:2.7,z:0},.055,C.wood,8).triangle({x:0,y:2.7,z:0},{x:1,y:2.35,z:0},{x:0,y:2,z:0},C.green);}
  else if(/fountain|water|bath/.test(kind)){g.cylinder(0,.3,0,.65,.7,.55,'#b7bca2',18).disc(0,.59,0,.6,.6,'#81bcb6').sphere(0,.8,0,.17,.23,.17,C.gold,0,12,8);}
  else if(/arch/.test(kind)){for(const x of [-.9,.9])g.pipe({x,y:0,z:0},{x,y:2.4,z:0},.11,C.wood,10);g.curve([{x:-.9,y:2.4,z:0},{x:-.5,y:2.8,z:0},{x:0,y:2.94,z:0},{x:.5,y:2.8,z:0},{x:.9,y:2.4,z:0}],.12,C.gold,10);for(let i=0;i<8;i++)this.fern(g,-1+i*.28,2.5+Math.sin(i*.42)*.4,0,.45,i);}
  else if(/rock|stone/.test(kind)){g.sphere(0,.33,0,.8,.5,.65,'#b3baa4',.2,14,9);this.fern(g,.55,.15,0,.7,4);}
  else {g.box(0,.18,0,1.5,.3,1.2,C.wood,0,.06).box(0,.34,0,1.3,.08,1,'#786641',0,.03);for(let i=0;i<9;i++)this.flower(g,-.5+(i%3)*.5,.39,-.4+Math.floor(i/3)*.4,i);}
  const node=this.mesh(parent,`Decoration_${id}`,g);return node;
 }
 rope(parent:Node,a:{x:number;y:number;z:number},b:{x:number;y:number;z:number},taut:boolean):Node{
  const p=[];for(let i=0;i<=18;i++){const t=i/18;p.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t-Math.sin(t*Math.PI)*(taut?.055:.4),z:a.z+(b.z-a.z)*t});}return this.mesh(parent,'ContinuousPhysicalRope',new WorldV4Geometry().curve(p,.032,'#d6be83',8));
 }
 activeStats():{meshes:number;triangles:number;vertices:number}{let meshes=0,triangles=0,vertices=0;for(const [node,s]of this.ownedStats){let active=true;for(let n:Node|null=node;n;n=n.parent){if(!n.active){active=false;break;}}if(active){meshes++;triangles+=s.triangles;vertices+=s.vertices;}}return{meshes,triangles,vertices};}
 bufferStats(){let uniqueTriangles=0,uniqueVertices=0;for(const s of this.meshRefs.values()){uniqueTriangles+=s.triangles;uniqueVertices+=s.vertices;}return{uniqueMeshes:this.meshRefs.size,uniqueTriangles,uniqueVertices,estimatedGPUBytes:uniqueVertices*48+uniqueTriangles*6,environmentAOReady:!!this.environmentAO,aoPrototypes:this.aoApplied};}
 release(node:Node):void{for(const child of [...node.children])this.release(child);const mesh=this.ownedMeshes.get(node);if(mesh){this.ownedMeshes.delete(node);const st=this.ownedStats.get(node);if(st){this.meshCount--;this.triangles-=st.triangles;this.vertices-=st.vertices;this.ownedStats.delete(node);}const record=this.meshRefs.get(mesh);if(record&&--record.refs===0){this.meshRefs.delete(mesh);const i=this.meshes.indexOf(mesh);if(i>=0)this.meshes.splice(i,1);mesh.destroy();}}node.destroy();}
 destroy():void{if(this.disposed)return;this.disposed=true;for(const m of this.meshes){try{m.destroy();}catch{/* best effort after lost context */}}this.meshCount=0;this.triangles=0;this.vertices=0;this.meshes.length=0;this.meshRefs.clear();this.ownedMeshes.clear();this.ownedStats.clear();this.propGeometry.clear();this.surfaces.destroy();}
}

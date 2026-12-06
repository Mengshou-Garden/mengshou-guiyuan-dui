import {BlockInputEvents,Button,Graphics,Mask,Node,ScrollView,UITransform} from 'cc';
import {v4Color,v4Node,v4Text} from '../v4/WorldV4UIArt';
import {referenceLayout,referenceSlice,type ReferenceBoard,type ReferenceRect} from '../../ui/UIReferenceAtlas';
import {roundedReferencePolygon,type ReferenceAlphaShape} from '../../ui/ReferenceAlphaSpec';
import {viewportFor} from '../../ui/Responsive';

export const sr=(x:number,y:number,width:number,height:number):ReferenceRect=>({x,y,width,height});
const sameRect=(a:ReferenceRect,b:ReferenceRect)=>a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height;
export function storySubtract(area:ReferenceRect,cuts:readonly ReferenceRect[]):ReferenceRect[]{
 let regions=[area];for(const c of cuts){const next:ReferenceRect[]=[];for(const r of regions){
  const x=Math.max(c.x,r.x),y=Math.max(c.y,r.y),right=Math.min(c.x+c.width,r.x+r.width),bottom=Math.min(c.y+c.height,r.y+r.height);
  if(x>=right||y>=bottom){next.push(r);continue;}
  if(y>r.y)next.push(sr(r.x,r.y,r.width,y-r.y));if(bottom<r.y+r.height)next.push(sr(r.x,bottom,r.width,r.y+r.height-bottom));
  if(x>r.x)next.push(sr(r.x,y,x-r.x,bottom-y));if(right<r.x+r.width)next.push(sr(right,y,r.x+r.width-right,bottom-y));
 }regions=next;}return regions;
}
export function storyBind(n:Node,callback:()=>void,enabled=true):Node{
 const b=n.addComponent(Button);b.transition=Button.Transition.NONE;b.interactable=enabled;n.addComponent(BlockInputEvents);
 n.on(Button.EventType.CLICK,()=>{if(b.interactable)callback();});return n;
}
export interface StorySpace {parent:Node;dx:number;dy:number}
/** Coordinates remain in the approved board's original pixels. Scroll content
 * only adds a translation, so the first viewport retains the same composition. */
export class StorySurface {
 readonly page:Node;readonly scale:number;readonly space:StorySpace;
 private hasBackdrop=false;
 constructor(parent:Node,readonly board:ReferenceBoard,readonly width:number,readonly height:number,name:string,world=false){
  const v=viewportFor(parent),l=referenceLayout(v,width,height);this.scale=l.scale;
  let margin:Node|undefined;if(!world){margin=v4Node(parent,name+'Margin',0,0,v.width,v.height);const g=margin.addComponent(Graphics);g.fillColor=v4Color('#173C25');g.rect(v.left,v.bottom,v.width,v.height);g.fill();}
  this.page=v4Node(parent,name,l.x(width/2),l.y(height/2),width,height);this.page.setScale(l.scale,l.scale,1);this.space={parent:this.page,dx:0,dy:0};
  if(margin)this.page.once(Node.EventType.NODE_DESTROYED,()=>margin?.destroy());
  if(!world){const shield=v4Node(this.page,'PageShield',0,0,v.width/l.scale,v.height/l.scale);shield.addComponent(BlockInputEvents);}
 }
 pos(r:ReferenceRect,s:StorySpace=this.space){return{x:r.x+r.width/2-this.width/2+s.dx,y:this.height/2-r.y-r.height/2+s.dy};}
 node(name:string,r:ReferenceRect,s:StorySpace=this.space):Node{const p=this.pos(r,s);return v4Node(s.parent,name,p.x,p.y,r.width,r.height);}
 art(name:string,r:ReferenceRect,source=r,s:StorySpace=this.space,alpha?:ReferenceAlphaShape):Node{const p=this.pos(r,s);return referenceSlice(s.parent,this.board,source,p.x,p.y,r.width,r.height,{name,alpha,restoreCorners:this.hasBackdrop&&sameRect(r,source)});}
 artFrom(name:string,board:ReferenceBoard,r:ReferenceRect,source=r,s:StorySpace=this.space,alpha?:ReferenceAlphaShape):Node{const p=this.pos(r,s);return referenceSlice(s.parent,board,source,p.x,p.y,r.width,r.height,{name,alpha,restoreCorners:this.hasBackdrop&&sameRect(r,source)});}
 masked(name:string,r:ReferenceRect,radius:number,s:StorySpace=this.space,points?:readonly(readonly[number,number])[],edge=r,source=r,restoreCorners=true):Node{
  const n=this.node(name,r,s);
  // The PNG owns the soft edge. A native stencil here would cut its
  // antialiased pixels a second time. Map destination shapes back to the
  // original source so translated/reused cards keep exactly the same crop.
  const polygon=(points||roundedReferencePolygon(edge,radius)).map(([x,y])=>[source.x+(x-r.x)*source.width/r.width,source.y+(y-r.y)*source.height/r.height] as const);
  const rasterSize=Math.abs(r.width/source.width-r.height/source.height)>.0001?[r.width,r.height] as const:undefined;
  referenceSlice(n,this.board,source,0,0,r.width,r.height,{name:name+'Art',alpha:{polygon,rasterSize},restoreCorners:restoreCorners&&this.hasBackdrop&&sameRect(r,source)});return n;
 }
 clip(name:string,r:ReferenceRect,points:readonly(readonly[number,number])[],s:StorySpace=this.space):StorySpace{
  const n=this.node(name,r,s),mask=n.addComponent(Mask);mask.type=Mask.Type.GRAPHICS_STENCIL;const g=n.getComponent(Graphics)||n.addComponent(Graphics);g.clear();g.fillColor=v4Color('#FFFFFF');
  points.forEach(([x,y],i)=>{const px=x-r.x-r.width/2,py=r.y+r.height/2-y;if(i)g.lineTo(px,py);else g.moveTo(px,py);});g.close();g.fill();
  return{parent:n,dx:this.width/2-r.x-r.width/2,dy:r.y+r.height/2-this.height/2};
 }
 background(area:ReferenceRect,cuts:readonly ReferenceRect[],s:StorySpace=this.space,prefix='ReferenceBackdrop',alpha?:ReferenceAlphaShape):void{
  this.hasBackdrop=true;
  storySubtract(area,cuts).forEach((r,i)=>{const x=Math.max(area.x,r.x-.55),y=Math.max(area.y,r.y-.55),right=Math.min(area.x+area.width,r.x+r.width+.55),bottom=Math.min(area.y+area.height,r.y+r.height+.55);this.art(prefix+'-'+i,sr(x,y,right-x,bottom-y),undefined,s,alpha);});
 }
 text(name:string,value:string,r:ReferenceRect,size:number,s:StorySpace=this.space,color='#214E25',bold=true,align:0|1|2=1){const p=this.pos(r,s);return v4Text(s.parent,name,value,p.x,p.y,r.width,r.height,size,color,bold,align);}
 replace(name:string,value:string,r:ReferenceRect,blank:ReferenceRect,size:number,s:StorySpace=this.space,color='#214E25',bold=true,align:0|1|2=1){this.art(name+'Paper',r,blank,s);return this.text(name,value,r,size,s,color,bold,align);}
 button(name:string,r:ReferenceRect,run:()=>void,enabled=true,s:StorySpace=this.space,source=r,alpha:ReferenceAlphaShape={radius:Math.min(source.height/2,source.width/2,source.height>180?52:Infinity)}):Node{return storyBind(this.art(name,r,source,s,alpha),run,enabled);}
 touch(name:string,r:ReferenceRect,run:()=>void,enabled=true,s:StorySpace=this.space):Node{return storyBind(this.node(name,r,s),run,enabled);}
 scroll(r:ReferenceRect,height:number,name='PageScroll'):{space:StorySpace;view:Node;content:Node;controller:ScrollView}{
  const viewport=this.node(name,r),m=viewport.addComponent(Mask);m.type=Mask.Type.GRAPHICS_RECT;viewport.addComponent(BlockInputEvents);
  const sv=viewport.addComponent(ScrollView);sv.horizontal=false;sv.vertical=true;sv.elastic=false;sv.inertia=true;
  const content=v4Node(viewport,'ScrollableContent',0,r.height/2,r.width,height);content.getComponent(UITransform)!.setAnchorPoint(.5,1);sv.content=content;
  return{space:{parent:content,dx:this.width/2-r.x-r.width/2,dy:r.y-this.height/2},view:viewport,content,controller:sv};
 }
 nav(r:ReferenceRect,run:(panel:string)=>void):void{this.art('LifeNavigation',r,r,this.space,{radius:r.height/2});['life','care','homestead','inventory'].forEach((id,i)=>this.touch('Tab-'+id,sr(r.x+r.width*i/4,r.y,r.width/4,r.height),()=>run(id)));}
}

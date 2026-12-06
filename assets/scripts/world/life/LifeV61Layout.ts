import {BlockInputEvents,Button,Graphics,isValid,Mask,Node,Sprite,UITransform} from 'cc';
import {v4Button,v4Color,v4Icon,v4Node,v4Plate,v4Text} from '../v4/WorldV4UIArt';
import {BUILDING_ICON_INDEX,ITEM_ICON_INDEX,NPC_PORTRAIT_INDEX,preloadUIV61,uiV61Art,uiV61Frame,type V61Art} from '../../ui/UIV61Assets';

const LIFE_INK='#214E25';
/** Presentation-only choices. None of these values enters a save or changes a
 * gameplay fact. The stable HUD owner keeps tabs when its content is rebuilt. */
export interface LifePanelView {
    tasks:'main'|'side'|'today';partners:'animals'|'team'|'relations';
    inventory:'all'|'food'|'material'|'memory';animal:string;npc:string;
    shopItem:string;shopInfo:boolean;careRecord:boolean;journalTab:'memories'|'stories'|'chapters';journalJump:boolean;
    journalHistory?:boolean;journalExpanded?:string;
}
const views=new WeakMap<Node,LifePanelView>();
export function lifePanelView(owner:Node):LifePanelView {
    let state=views.get(owner);if(!state){state={tasks:'main',partners:'animals',inventory:'all',animal:'',npc:'',shopItem:'',shopInfo:false,careRecord:false,journalTab:'memories',journalJump:false};views.set(owner,state);}return state;
}

/** Aspect-preserving art. It is only scenery; controls and state are separate
 * native nodes. SpriteFrame crops stay inside the registered source frame. */
export function lifeScenery(parent:Node,name:string,x:number,y:number,w:number,h:number,anchorX=.5,anchorY=.5):Node {
    const n=v4Node(parent,'Scenery-'+name,x,y,w,h),s=n.addComponent(Sprite);s.sizeMode=Sprite.SizeMode.CUSTOM;s.trim=false;
    const apply=()=>{if(!isValid(n,true)||!n.parent)return;const source=uiV61Frame(name as V61Art);if(!source)return;
        const r=source.rect,aspect=w/h;let cw=1,ch=1;if(r.width/r.height>aspect)cw=aspect*r.height/r.width;else ch=r.width/(aspect*r.height);
        s.spriteFrame=uiV61Frame(name as V61Art,0,1,1,[(1-cw)*anchorX,(1-ch)*anchorY,cw,ch])||null;
    };apply();void preloadUIV61().then(apply).catch(()=>{});return n;
}
export function lifeArt(parent:Node,kind:'item'|'building'|'npc',id:string,x:number,y:number,size:number):Node {
    const index=(kind==='item'?ITEM_ICON_INDEX:kind==='building'?BUILDING_ICON_INDEX:NPC_PORTRAIT_INDEX)[id];
    if(index===undefined)return v4Icon(parent,'paw',x,y,size*.45);
    return uiV61Art(parent,kind==='item'?'item-icons':kind==='building'?'building-vignettes':'npc-portraits',x,y,size,size,index,kind==='item'?4:3,kind==='item'?3:2);
}
export function lifeOutline(parent:Node,w:number,h:number,selected=true,color='#5B9E16'):Node {
    const n=v4Node(parent,'SelectionBorder',0,0,w,h),g=n.addComponent(Graphics);g.strokeColor=v4Color(selected?color:'#E4C887');g.lineWidth=selected?3:1.3;
    g.roundRect(-w/2+2,-h/2+2,w-4,h-4,18);g.stroke();return n;
}
export function lifeCheck(parent:Node,name:string,x:number,y:number,done:boolean,size=24):Node {
    const n=v4Node(parent,name,x,y,size,size),g=n.addComponent(Graphics);g.fillColor=v4Color(done?'#4E8E10':'#FFF3CD');g.strokeColor=v4Color('#4B6F2A');g.lineWidth=1.5;g.circle(0,0,size/2-2);g.fill();g.stroke();
    if(done)v4Text(n,'Tick','✓',0,0,size-4,size-4,size*.66,'#FFFCE4',true,1);return n;
}
export function lifePill(parent:Node,name:string,value:string,x:number,y:number,w:number,h=25,selected=false):Node {
    const n=v4Plate(parent,name,x,y,w,h,selected?'green':'paper',h/2);v4Text(n,'Label',value,0,0,w-12,h-4,Math.min(16,h*.58),selected?'#FFFBE2':LIFE_INK,true,1);return n;
}
export function lifeRule(parent:Node,x:number,y:number,w:number):void {
    const n=v4Node(parent,'Divider',x,y,w,1),g=n.addComponent(Graphics);g.strokeColor=v4Color('#D6B772');g.lineWidth=.8;g.moveTo(-w/2,0);g.lineTo(w/2,0);g.stroke();
}
export function lifeTabs(parent:Node,id:string,tabs:readonly {id:string;label:string}[],selected:string,y:number,w:number,onSelect:(id:string)=>void):Node {
    const root=v4Node(parent,id,0,y,w,43),cw=w/tabs.length;
    tabs.forEach((tab,i)=>{const b=v4Button(root,id+'-'+tab.id,tab.label,-w/2+cw*(i+.5),0,cw-6,37,()=>onSelect(tab.id),{surface:tab.id===selected?'green':'paper',size:16});b.node.addComponent(BlockInputEvents);});return root;
}
export function lifeTap(node:Node,callback:()=>void):void {node.addComponent(Button);node.addComponent(BlockInputEvents);node.on(Button.EventType.CLICK,callback);}
export function lifeRoundedMask(node:Node,w:number,h:number,r=16):void {
    const mask=node.addComponent(Mask);mask.type=Mask.Type.GRAPHICS_STENCIL;
    // Creator 3.8.8 creates Graphics when a stencil mask is selected. A controlled
    // headless boundary does not, so obtain the same component explicitly there.
    const g=node.getComponent(Graphics)||node.addComponent(Graphics);g.clear();g.fillColor=v4Color('#FFFFFF');g.roundRect(-w/2,-h/2,w,h,r);g.fill();
}
export function lifePortraitWindow(parent:Node,id:string,x:number,y:number,w:number,h:number):Node {
    const n=v4Node(parent,'PortraitWindow-'+id,x,y,w,h);lifeRoundedMask(n,w,h,Math.min(16,w*.16));lifeScenery(n,'settings-scenery',0,0,w,h,.35,.14);lifeArt(n,'npc',id,0,-h*.02,Math.max(w,h)*1.08);return n;
}

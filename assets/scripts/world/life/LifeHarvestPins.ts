import { BlockInputEvents, Button, Graphics, Label, Mask, Node, UIOpacity } from 'cc';
import { referenceLayout, referenceSlice, type ReferenceRect } from '../../ui/UIReferenceAtlas';
import type { LifeState } from './LifeCore';
import type { LifeHarvestTargetId } from './LifeWorldFeedback';
import { HARVEST_REFERENCE_MASKS } from './LifeReferenceMasks';
import { v4Button, v4Color, v4Node, v4Text, type WorldV4NativeButton } from '../v4/WorldV4UIArt';

export interface LifeHarvestScreenTarget {
    id:LifeHarvestTargetId;label:string;x:number;y:number;
    world:{x:number;y:number;z:number};
}
export interface LifeHarvestPinBounds {left:number;right:number;bottom:number;top:number}
export interface LifeHarvestProjection {
    canvasWidth:number;canvasHeight:number;visibleWidth:number;visibleHeight:number;
    origin:{x:number;y:number};scale:{x:number;y:number};
}
export interface LifeHarvestPinPlacement {
    id:LifeHarvestTargetId;x:number;y:number;width:number;height:number;anchor:{x:number;y:number};connect?:boolean;
}
const TITLES:Record<LifeHarvestTargetId,string>={basket:'采收菜篮',bowl:'喂给米粒',supply:'换取零件',seedbed:'留种开新田'};
const DETAILS={bowl:'米粒的一餐',supply:'获得 4 零件',seedbed:'开放二号菜畦'};
const IDS:LifeHarvestTargetId[]=['basket','bowl','supply','seedbed'];
type Destination=Exclude<LifeHarvestTargetId,'basket'>;
const DESTINATIONS:Destination[]=['seedbed','bowl','supply'];
/** Original approved board pixels, including the paper pointers and count rings. */
export const LIFE_HARVEST_REFERENCE_RECTS:Record<Destination,ReferenceRect>={
    bowl:{x:22,y:691,width:231,height:134},
    supply:{x:616,y:699,width:221,height:131},
    seedbed:{x:276,y:582,width:257,height:75},
};
const BADGES={
    bowl:{rect:{x:193,y:692,width:60,height:60},patch:{x:208,y:707,width:4,height:32},cover:{x:213,y:707,width:21,height:32}},
    supply:{rect:{x:777,y:700,width:60,height:60},patch:{x:791,y:714,width:4,height:31},cover:{x:797,y:714,width:20,height:31}},
};
function reference(viewport:LifeHarvestPinBounds){
    return referenceLayout({...viewport,width:viewport.right-viewport.left,height:viewport.top-viewport.bottom,
        safeLeft:viewport.left,safeRight:viewport.right,safeTop:viewport.top,safeBottom:viewport.bottom},852,1846);
}
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));

/** Camera.worldToScreen uses canvas pixels, with its origin at the bottom left.
 * Native UI positions are visible-size units, then relative to the HUD's real
 * world position and scale. No fixed 360x640/pixel-ratio assumption is made. */
export function lifeHarvestAnchor(target:LifeHarvestScreenTarget,p:LifeHarvestProjection):{x:number;y:number}|null{
    if(![p.canvasWidth,p.canvasHeight,p.visibleWidth,p.visibleHeight,p.scale.x,p.scale.y].every(n=>Number.isFinite(n)&&n>0)
        ||![target.x,target.y,p.origin.x,p.origin.y].every(Number.isFinite))return null;
    return{x:(target.x*p.visibleWidth/p.canvasWidth-p.origin.x)/p.scale.x,
        y:(target.y*p.visibleHeight/p.canvasHeight-p.origin.y)/p.scale.y};
}

function overlaps(a:LifeHarvestPinPlacement,b:LifeHarvestPinPlacement,pad=7):boolean{
    return Math.abs(a.x-b.x)<(a.width+b.width)/2+pad&&Math.abs(a.y-b.y)<(a.height+b.height)/2+pad;
}

/** Labels may fan out for readability, but every label retains a connector to
 * its projected object. Offscreen objects are not invented at a screen edge. */
export function layoutLifeHarvestPins(targets:readonly LifeHarvestScreenTarget[],projection:LifeHarvestProjection,
    viewport:LifeHarvestPinBounds,bounds:LifeHarvestPinBounds,preferred:Partial<Record<Destination,{x:number;y:number}>>={}):LifeHarvestPinPlacement[]{
    const ref=reference(viewport),placed:LifeHarvestPinPlacement[]=[];
    for(const id of DESTINATIONS){
        const target=targets.find(t=>t.id===id);if(!target)continue;
        const anchor=lifeHarvestAnchor(target,projection);
        if(!anchor||anchor.x<viewport.left||anchor.x>viewport.right||anchor.y<viewport.bottom||anchor.y>viewport.top)continue;
        const source=LIFE_HARVEST_REFERENCE_RECTS[id],width=Math.max(44,source.width*ref.scale),height=Math.max(44,source.height*ref.scale);
        if(bounds.right-bounds.left<width||bounds.top-bounds.bottom<height)continue;
        const opening={x:ref.x(source.x+source.width/2),y:ref.y(source.y+source.height/2)},ideal=preferred[id]||opening;
        const xs=[ideal.x,ideal.x-width-9,ideal.x+width+9,bounds.left+width/2,bounds.right-width/2];
        const ys=[ideal.y,ideal.y-height-9,ideal.y+height+9,ideal.y-2*(height+9),ideal.y+2*(height+9),bounds.top-height/2,bounds.bottom+height/2];
        const candidates:LifeHarvestPinPlacement[]=[];
        for(const x of xs)for(const y of ys)candidates.push({id,anchor,width,height,
            x:clamp(x,bounds.left+width/2,bounds.right-width/2),y:clamp(y,bounds.bottom+height/2,bounds.top-height/2)});
        candidates.sort((a,b)=>(a.x-ideal.x)**2+(a.y-ideal.y)**2-((b.x-ideal.x)**2+(b.y-ideal.y)**2));
        const chosen=candidates.find(candidate=>!placed.some(prior=>overlaps(candidate,prior)));
        if(chosen){chosen.connect=Math.hypot(chosen.x-ideal.x,chosen.y-ideal.y)>.5||Math.hypot(ideal.x-opening.x,ideal.y-opening.y)>.5;placed.push(chosen);}
    }
    return placed;
}

interface Pin {native:WorldV4NativeButton;detail:Label;badge:Node;digitPatch:Node;count:Label;action:string}

/** Original reference slices in a persistent scene-label layer. The reference
 * positions establish the opening composition; later motion is the actual
 * camera-projection displacement from that opening frame. Every label retains
 * a connector to the current world anchor, even when overlap avoidance moves it. */
export class LifeHarvestPins {
    readonly root:Node;
    private readonly pins=new Map<Destination,Pin>();
    private readonly openingAnchors=new Map<Destination,{x:number;y:number}>();
    private basket?:{node:Node;button:Button;action:string};
    private links?:Graphics;
    private reset?:WorldV4NativeButton;
    private approach?:WorldV4NativeButton;
    private projectionKey='';
    private geometryKey='';
    private linkKey='';
    private disposed=false;
    private placements:LifeHarvestPinPlacement[]=[];

    constructor(parent:Node,private readonly invoke:(id:string)=>void){
        this.root=v4Node(parent,'LifeHarvestPins',0,0,360,640);this.root.active=false;
    }

    update(targets:readonly LifeHarvestScreenTarget[],life:LifeState,selectedBundle:0|1,
        projection:LifeHarvestProjection,viewport:LifeHarvestPinBounds,bounds:LifeHarvestPinBounds):void{
        if(this.disposed)return;
        const harvest=life.v61?.firstHarvest;
        if(!harvest||harvest.status==='legacy'){this.clear();return;}
        const ref=reference(viewport);
        const projectionKey=[projection.canvasWidth,projection.canvasHeight,projection.visibleWidth,projection.visibleHeight,
            projection.origin.x,projection.origin.y,projection.scale.x,projection.scale.y,viewport.left,viewport.right,viewport.top,viewport.bottom].join(',');
        if(projectionKey!==this.projectionKey){this.projectionKey=projectionKey;this.openingAnchors.clear();}
        const projected=targets.filter(t=>{const a=lifeHarvestAnchor(t,projection);return IDS.includes(t.id)&&a&&a.x>=viewport.left&&a.x<=viewport.right&&a.y>=viewport.bottom&&a.y<=viewport.top;});
        const preferred:Partial<Record<Destination,{x:number;y:number}>>={};
        for(const id of DESTINATIONS){
            const target=projected.find(t=>t.id===id);if(!target)continue;
            const anchor=lifeHarvestAnchor(target,projection)!;
            if(!this.openingAnchors.has(id))this.openingAnchors.set(id,{...anchor});
            const opening=this.openingAnchors.get(id)!,source=LIFE_HARVEST_REFERENCE_RECTS[id];
            preferred[id]={x:ref.x(source.x+source.width/2)+anchor.x-opening.x,y:ref.y(source.y+source.height/2)+anchor.y-opening.y};
        }
        let needsRecovery=new Set(projected.map(t=>t.id)).size<IDS.length;
        let available={...bounds,top:bounds.top-(needsRecovery?45:0)};
        let placements=layoutLifeHarvestPins(targets,projection,viewport,available,preferred);
        if(placements.length<projected.filter(t=>t.id!=='basket').length&&!needsRecovery){needsRecovery=true;available={...bounds,top:bounds.top-45};placements=layoutLifeHarvestPins(targets,projection,viewport,available,preferred);}
        if(bounds.right-bounds.left<210||bounds.top-bounds.bottom<105){this.clear();return;}
        this.root.active=true;this.ensureNodes(ref.scale);this.placements=placements;
        const canPick=harvest.status!=='confirmed'&&harvest.picked<2&&life.crops.status==='ready';
        const canPlace=harvest.status==='picked'&&harvest.picked===2;
        for(const [id,pin]of this.pins){
            const position=placements.find(p=>p.id===id);pin.native.node.active=!!position;
            if(!position)continue;
            pin.native.node.setPosition(position.x,position.y);
            const assignedCount=(harvest.status==='confirmed'?harvest.committed:harvest.pending).filter(value=>value===id).length;
            pin.native.button.interactable=canPlace;pin.native.opacity.opacity=canPlace?255:225;
            pin.detail.string=assignedCount?(harvest.status==='confirmed'?`已确认 ${assignedCount} 份`:`已选 ${assignedCount} 份`):harvest.picked<2?'先采收两份鲜菜':DETAILS[id];
            pin.count.string=String(assignedCount);pin.badge.active=id!=='seedbed'||assignedCount>0;
            // The original glyph is accurate only when the real record says 1.
            // Other counts replace that source digit, while preserving its ring.
            pin.digitPatch.active=pin.count.node.active=assignedCount!==1;
            pin.action='life:harvest-place:'+id;
        }
        const basket=projected.find(t=>t.id==='basket'),basketAnchor=basket&&lifeHarvestAnchor(basket,projection);
        this.basket!.node.active=!!basketAnchor;
        if(basketAnchor)this.basket!.node.setPosition(basketAnchor.x,basketAnchor.y);
        this.basket!.button.interactable=canPick||canPlace;
        this.basket!.action=harvest.picked<2?'life:harvest-pick':`life:harvest-bundle:${selectedBundle===0?1:0}`;
        this.reset!.node.active=this.approach!.node.active=needsRecovery;
        this.reset!.node.setPosition((bounds.left+bounds.right)/2-67,bounds.top-19);
        this.approach!.node.setPosition((bounds.left+bounds.right)/2+67,bounds.top-19);
        this.drawLinks(placements);
    }

    private ensureNodes(scale:number):void{
        const geometryKey=scale.toFixed(6);if(this.geometryKey===geometryKey&&this.links)return;
        this.clearNodes();this.geometryKey=geometryKey;
        this.links=v4Node(this.root,'HarvestPinConnectors',0,0,360,640).addComponent(Graphics);
        // The fourth reference object is the real basket, not a fourth paper
        // plaque. Only its transparent touch target follows its world projection.
        const basketNode=v4Node(this.root,'HarvestBasketPick',0,0,44,44),basketButton=basketNode.addComponent(Button);
        basketButton.transition=0;basketNode.addComponent(BlockInputEvents);this.basket={node:basketNode,button:basketButton,action:''};
        basketNode.on(Button.EventType.CLICK,()=>{
            if(!this.disposed&&this.root.active&&this.basket?.node.active&&this.basket.button.interactable)this.invoke(this.basket.action);
        });
        for(const id of DESTINATIONS){
            const source=LIFE_HARVEST_REFERENCE_RECTS[id],width=source.width*scale,height=source.height*scale;
            const node=v4Node(this.root,'HarvestPin-'+id,0,0,Math.max(44,width),Math.max(44,height));
            const button=node.addComponent(Button);button.transition=0;node.addComponent(BlockInputEvents);
            const opacity=node.addComponent(UIOpacity);
            const cutout=v4Node(node,'HarvestReferenceCutout',0,0,width,height);
            const polygon=HARVEST_REFERENCE_MASKS[id==='bowl'?'feed_label_with_counter':id==='supply'?'supply_label_with_counter':'seed_label'];
            referenceSlice(cutout,'reference-harvest',source,0,0,width,height,{name:'HarvestReferenceArt',alpha:{polygon}});
            // Static Chinese lettering is preserved from the approved source.
            // Semantic labels stay available for diagnostics without double text.
            const label=v4Text(node,'Label',TITLES[id],0,0,width,height,16);label.node.active=false;
            const detail=v4Text(node,'HarvestPinState','',0,0,width,height,14);detail.node.active=false;
            const badge=this.countBadge(node,id,source,scale);
            const native={node,button,label,opacity};this.pins.set(id,{native,detail,...badge,action:''});
            node.on(Button.EventType.CLICK,()=>{
                const pin=this.pins.get(id);if(!this.disposed&&this.root.active&&pin?.native.node.active&&pin.native.button.interactable)this.invoke(pin.action);
            });
        }
        this.reset=v4Button(this.root,'HarvestPinReset','回正视角',0,0,124,36,()=>{
            if(!this.disposed&&this.root.active&&this.reset?.node.active)this.invoke('camera.reset');
        },{surface:'paper',size:14});
        this.approach=v4Button(this.root,'HarvestPinApproach','走近菜畦',0,0,124,36,()=>{
            if(!this.disposed&&this.root.active&&this.approach?.node.active)this.invoke('life:guide:life-garden');
        },{surface:'paper',size:14});
        this.reset.node.addComponent(BlockInputEvents);this.approach.node.addComponent(BlockInputEvents);
    }

    /** This stencil only removes the original world around each paper shape;
     * paper, gold edging, lettering and count-ring pixels remain source art. */
    private maskReference(node:Node,id:Destination,source:ReferenceRect,scale:number):void{
        const mask=node.addComponent(Mask);mask.type=Mask.Type.GRAPHICS_STENCIL;
        const g=node.getComponent(Graphics)||node.addComponent(Graphics);g.clear();g.fillColor=v4Color('#FFFFFF');
        const x=(px:number)=>(px-source.x-source.width/2)*scale,y=(py:number)=>(source.y+source.height/2-py)*scale;
        const points=HARVEST_REFERENCE_MASKS[id==='bowl'?'feed_label_with_counter':id==='supply'?'supply_label_with_counter':'seed_label'];
        points.forEach(([px,py],index)=>index?g.lineTo(x(px),y(py)):g.moveTo(x(px),y(py)));g.close();g.fill();
    }

    private countBadge(parent:Node,id:Destination,source:ReferenceRect,scale:number):{badge:Node;digitPatch:Node;count:Label}{
        const data=id==='supply'?BADGES.supply:BADGES.bowl,r=data.rect;
        const cx=id==='seedbed'?source.x+source.width-9:r.x+r.width/2;
        const cy=id==='seedbed'?source.y+3:r.y+r.height/2;
        const badge=v4Node(parent,'HarvestAssignedBadge',(cx-source.x-source.width/2)*scale,(source.y+source.height/2-cy)*scale,r.width*scale,r.height*scale);
        // The PNG already owns the antialiased circular edge. A second
        // same-radius stencil clips its fractional coverage into hard steps;
        // the writable digit patch and label fit entirely inside this ring.
        referenceSlice(badge,'reference-harvest',r,0,0,r.width*scale,r.height*scale,{name:'HarvestOriginalCountRing',alpha:{radius:r.width/2}});
        // Extend a digit-free four-pixel column at the same source y values.
        // This erases the baked 1 without replacing the original gold ring or
        // its vertical green shading. The current ledger owns the visible digit.
        const cover=data.cover;
        const digitPatch=referenceSlice(badge,'reference-harvest',data.patch,(cover.x+cover.width/2-r.x-r.width/2)*scale,
            (r.y+r.height/2-cover.y-cover.height/2)*scale,cover.width*scale,cover.height*scale,{name:'HarvestCountDigitPatch'});
        const count=v4Text(badge,'HarvestAssignedCount','0',0,0,35*scale,42*scale,35*scale,'#FFF5DD',true,1);
        return{badge,digitPatch,count};
    }

    private drawLinks(placements:readonly LifeHarvestPinPlacement[]):void{
        const key=placements.map(p=>[p.id,p.x,p.y,p.anchor.x,p.anchor.y,p.connect].map(v=>typeof v==='number'?v.toFixed(2):v).join(',')).join(';');
        if(!this.links||key===this.linkKey)return;this.linkKey=key;this.links.clear();
        this.links.strokeColor=v4Color('#FFF4D5',220);this.links.lineWidth=1.5;
        for(const p of placements){
            if(!p.connect)continue;
            if(Math.abs(p.anchor.x-p.x)<p.width/2&&Math.abs(p.anchor.y-p.y)<p.height/2)continue;
            const end={x:clamp(p.anchor.x,p.x-p.width/2+8,p.x+p.width/2-8),y:p.anchor.y<p.y?p.y-p.height/2:p.y+p.height/2};
            this.links.moveTo(p.anchor.x,p.anchor.y);this.links.lineTo(end.x,end.y);this.links.stroke();
            this.links.fillColor=v4Color('#4E8B24');this.links.circle(p.anchor.x,p.anchor.y,2);this.links.fill();
        }
    }

    get diagnostics():readonly LifeHarvestPinPlacement[]{return this.placements;}
    clear():void{if(this.disposed)return;this.clearNodes();this.openingAnchors.clear();this.projectionKey='';this.root.active=false;}
    private clearNodes():void{
        for(const child of [...this.root.children]){child.removeFromParent();child.destroy();}
        this.pins.clear();this.basket=undefined;this.links=undefined;this.reset=undefined;this.approach=undefined;this.geometryKey='';this.linkKey='';this.placements=[];
    }
    destroy():void{if(this.disposed)return;this.clear();this.disposed=true;this.root.removeFromParent();this.root.destroy();}
}

import { BlockInputEvents, Button, Graphics, Mask, Node, Sprite, UITransform } from 'cc';
import type { Viewport } from './Responsive';
import { referenceLayout, referenceSlice, referencePageGate, type ReferenceBoard, type ReferenceRect } from './UIReferenceAtlas';
import { v4Color, v4Node, v4Text } from '../world/v4/WorldV4UIArt';
import { roundedReferencePolygon, type ReferenceAlphaShape } from './ReferenceAlphaSpec';

export const cr=(x:number,y:number,width:number,height:number):ReferenceRect=>({x,y,width,height});
export type CampaignAlpha=ReferenceAlphaShape;
/** One source-space contour is shared by every fragment of a paper panel.
 * Cropping a panel into pieces must not create fresh square outer corners. */
export const campaignRoundContour=roundedReferencePolygon;
/** Keep the source corner pixels at their own size when a row has more cars.
 * Only the straight middle of a paper card changes width. */
export function paperMapX(source:ReferenceRect,dest:ReferenceRect,x:number,edge=36):number{
    const fixed=Math.min(edge,source.width/3,dest.width/3),local=x-source.x;
    return dest.x+(local<fixed?local:local>source.width-fixed?dest.width-(source.width-local):fixed+(local-fixed)*(dest.width-fixed*2)/(source.width-fixed*2));
}
export function paperMapRect(source:ReferenceRect,dest:ReferenceRect,r:ReferenceRect,edge=36):ReferenceRect{
    const x=paperMapX(source,dest,r.x,edge),right=paperMapX(source,dest,r.x+r.width,edge);
    return cr(x,dest.y+(r.y-source.y)*dest.height/source.height,right-x,r.height*dest.height/source.height);
}
export function cutRemainder(area:ReferenceRect,holes:readonly ReferenceRect[]):ReferenceRect[]{
    let parts=[area];
    for(const h of holes)parts=parts.flatMap(p=>{const x=Math.max(p.x,h.x),y=Math.max(p.y,h.y),r=Math.min(p.x+p.width,h.x+h.width),b=Math.min(p.y+p.height,h.y+h.height);
        if(r<=x||b<=y)return[p];return[cr(p.x,p.y,p.width,y-p.y),cr(p.x,b,p.width,p.y+p.height-b),cr(p.x,y,x-p.x,b-y),cr(r,y,p.x+p.width-r,b-y)].filter(q=>q.width>0&&q.height>0);});
    return parts;
}
/** Coordinates remain original source pixels. Artwork, semantic value and
 * hit target belong to different nodes; state is never inferred from pixels. */
export class CampaignReferenceSurface {
    readonly root:Node;readonly scale:number;readonly board:ReferenceBoard;readonly width:number;readonly height:number;
    constructor(parent:Node,board:ReferenceBoard,width:number,height:number,v:Viewport,name='ReferenceCanvas'){
        this.board=board;this.width=width;this.height=height;
        const l=referenceLayout(v,width,height);this.scale=l.scale;
        this.root=v4Node(parent,name,l.left,l.top,width,height);this.root.getComponent(UITransform)!.setAnchorPoint(0,1);this.root.setScale(l.scale,l.scale,1);
        const gate=v4Node(this.root,'ReferenceLoadBoundary',width/2,-height/2,width,height);referencePageGate(gate,board,{local:true});
        void Promise.resolve().then(()=>{if(gate.isValid&&gate.parent)gate.setSiblingIndex(gate.parent.children.length-1);});
    }
    art(name:string,r:ReferenceRect,dest=r,parent=this.root,alpha?:CampaignAlpha,restoreCorners=false):Node {
        return referenceSlice(parent,this.board,r,dest.x+dest.width/2,-dest.y-dest.height/2,dest.width,dest.height,{name,alpha,restoreCorners});
    }
    paper(name:string,source:ReferenceRect,dest:ReferenceRect,parent=this.root,alpha?:CampaignAlpha,edge=36):Node{
        const holder=this.node(name,dest,parent),origin=v4Node(holder,'PaperOrigin',-dest.x-dest.width/2,dest.y+dest.height/2,this.width,this.height);
        const fixed=Math.min(edge,source.width/3,dest.width/3);
        referenceSlice(origin,this.board,source,dest.x+dest.width/2,-dest.y-dest.height/2,dest.width,dest.height,
            {name:'OriginalPaperSprite',alpha,insetLeft:fixed,insetRight:fixed,insetTop:0,insetBottom:0});
        return holder;
    }
    pieces(name:string,r:ReferenceRect,holes:readonly ReferenceRect[]=[],parent=this.root,alpha?:CampaignAlpha):void {
        let clipped=false;for(let n:Node|null=parent;n;n=n.parent)if(n.getComponent(Mask)){clipped=true;break;}
        const bleed=!alpha&&!clipped?Math.max(.6,1/this.scale):.6;
        cutRemainder(r,holes).forEach((p,i)=>{
            const x=Math.max(r.x,p.x-bleed),y=Math.max(r.y,p.y-bleed),right=Math.min(r.x+r.width,p.x+p.width+bleed),bottom=Math.min(r.y+r.height,p.y+p.height+bleed);
            this.art(name+'-'+i,cr(x,y,right-x,bottom-y),undefined,parent,alpha);
        });
    }
    text(name:string,value:string,r:ReferenceRect,size=40,color='#214E25',visible=true,parent=this.root,align:0|1|2=1){
        const t=v4Text(parent,name,value,r.x+r.width/2,-r.y-r.height/2,r.width,r.height,size,color,true,align);t.node.active=visible;t.lineHeight=size*1.12;
        t.enableOutline=true;t.outlineColor=v4Color('#FFF9E6');t.outlineWidth=Math.max(.75,size*.035);return t;
    }
    clear(name:string,r:ReferenceRect,sample:ReferenceRect,parent=this.root,alpha?:CampaignAlpha):void{this.art(name,sample,r,parent,alpha);}
    value(name:string,value:string,expected:string,r:ReferenceRect,sample:ReferenceRect,size=40,color='#214E25',parent=this.root):void{
        if(value!==expected)this.clear(name+'Clear',r,sample,parent);this.text(name,value,r,size,color,value!==expected,parent);
    }
    node(name:string,r:ReferenceRect,parent=this.root):Node{return v4Node(parent,name,r.x+r.width/2,-r.y-r.height/2,r.width,r.height);}
    /** The visible original rectangle is never enlarged. Neighbouring hit
     * targets therefore cannot steal a control's clicks on compact devices. */
    button(name:string,r:ReferenceRect,label:string,run:()=>void,enabled=true,draw=true,source=r,alpha:CampaignAlpha={radius:Math.min(source.width,source.height)*.48},restoreCorners=false):Node {
        const n=this.node(name,r),b=n.addComponent(Button);b.transition=0;b.interactable=enabled;n.addComponent(BlockInputEvents);
        if(draw){const art=referenceSlice(n,this.board,source,0,0,r.width,r.height,{name:'OriginalControl',alpha,restoreCorners});if(!enabled&&name!=='Undo'){const sp=art.getComponent(Sprite);if(sp)sp.color=v4Color('#AAB3A2');}}
        const semantic=v4Text(n,'Label',label,0,0,r.width,r.height,Math.min(46,r.height*.5),'#214E25',true,1);semantic.node.active=false;
        n.on(Button.EventType.CLICK,()=>{if(b.interactable&&n.isValid)run();});return n;
    }
    rounded(name:string,r:ReferenceRect,radius:number,paint:(node:Node)=>void):Node{
        const n=this.node(name,r),m=n.addComponent(Mask);m.type=Mask.Type.GRAPHICS_STENCIL;
        const g=n.getComponent(Graphics)||n.addComponent(Graphics);g.clear();g.fillColor=v4Color('#FFFFFF');g.roundRect(-r.width/2,-r.height/2,r.width,r.height,radius);g.fill();paint(n);return n;
    }
}

import {BlockInputEvents,Button,Color,Graphics,Label,Mask,Node,UITransform} from 'cc';
import {viewportFor} from './Responsive';
import {referenceLayout,referencePageGate,referenceSlice,type ReferenceBoard,type ReferenceRect} from './UIReferenceAtlas';
import {V61_ART_SIZES} from './UIV61Assets';
import {roundedReferencePolygon,type ReferenceAlphaShape} from './ReferenceAlphaSpec';

export const refRect=(x:number,y:number,width:number,height:number):ReferenceRect=>({x,y,width,height});
export function subtractReferenceRects(area:ReferenceRect,holes:readonly ReferenceRect[]):ReferenceRect[]{
    let pieces=[area];
    for(const hole of holes){const next:ReferenceRect[]=[];
        for(const r of pieces){const x=Math.max(r.x,hole.x),y=Math.max(r.y,hole.y),right=Math.min(r.x+r.width,hole.x+hole.width),bottom=Math.min(r.y+r.height,hole.y+hole.height);
            if(x>=right||y>=bottom){next.push(r);continue;}
            if(y>r.y)next.push(refRect(r.x,r.y,r.width,y-r.y));
            if(bottom<r.y+r.height)next.push(refRect(r.x,bottom,r.width,r.y+r.height-bottom));
            if(x>r.x)next.push(refRect(r.x,y,x-r.x,bottom-y));
            if(right<r.x+r.width)next.push(refRect(right,y,r.x+r.width-right,bottom-y));
        }pieces=next;
    }return pieces;
}

/** Pixel-addressed production elements, all measured from one approved board.
 * The root has no full screenshot sprite; background and controls are distinct. */
export class ReferenceUI {
    private hasBackdrop=false;
    readonly root:Node;
    readonly layout:ReturnType<typeof referenceLayout>;
    readonly width:number;readonly height:number;
    constructor(parent:Node,readonly board:ReferenceBoard,name:string){
        [this.width,this.height]=V61_ART_SIZES[board];this.layout=referenceLayout(viewportFor(parent),this.width,this.height);
        this.root=new Node(name);this.root.layer=parent.layer;parent.addChild(this.root);
        this.root.addComponent(UITransform).setContentSize(this.layout.width,this.layout.height);
    }
    node(name:string,r:ReferenceRect):Node{
        const n=new Node(name);n.layer=this.root.layer;this.root.addChild(n);
        n.setPosition(this.layout.x(r.x+r.width/2),this.layout.y(r.y+r.height/2),0);
        n.addComponent(UITransform).setContentSize(r.width*this.layout.scale,r.height*this.layout.scale);return n;
    }
    art(name:string,source:ReferenceRect,dest=source,alpha?:ReferenceAlphaShape):Node{
        const same=source.x===dest.x&&source.y===dest.y&&source.width===dest.width&&source.height===dest.height;
        return referenceSlice(this.root,this.board,source,this.layout.x(dest.x+dest.width/2),this.layout.y(dest.y+dest.height/2),dest.width*this.layout.scale,dest.height*this.layout.scale,{name,alpha,restoreCorners:this.hasBackdrop&&same});
    }
    masked(name:string,source:ReferenceRect,radius=0,dest=source,polygon?:readonly (readonly [number,number])[]):Node{
        const n=this.node(name,dest),s=this.layout.scale;
        const warped=Math.abs(source.width/source.height-dest.width/dest.height)>.001;
        const points=polygon?.length?polygon:roundedReferencePolygon(dest,radius).map(([x,y])=>[source.x+(x-dest.x)*source.width/dest.width,source.y+(y-dest.y)*source.height/dest.height] as const);
        const same=source.x===dest.x&&source.y===dest.y&&source.width===dest.width&&source.height===dest.height;
        referenceSlice(n,this.board,source,0,0,dest.width*s,dest.height*s,{name:name+'-Art',alpha:{polygon:points,...(warped?{rasterSize:[dest.width,dest.height] as const}:{})},restoreCorners:this.hasBackdrop&&same});return n;
    }
    background(holes:readonly ReferenceRect[],area=refRect(0,0,this.width,this.height),name='OriginalBackdrop'):void{
        this.hasBackdrop=true;
        const v=viewportFor(this.root),g=this.root.addComponent(Graphics);g.fillColor=new Color(29,59,38,255);g.rect(v.left,v.bottom,v.width,v.height);g.fill();
        this.pieces(area,holes,name);
    }
    pieces(area:ReferenceRect,holes:readonly ReferenceRect[],name='OriginalPieces',alpha?:ReferenceAlphaShape):void{
        subtractReferenceRects(area,holes).forEach((r,i)=>{
            // A full destination pixel of opaque backdrop overlap avoids
            // fractional coverage gaps at small viewports. The source and
            // destination move together, preserving the original pixel map.
            const overlap=alpha ? .45 : Math.max(.45,1/this.layout.scale);
            const x=Math.max(area.x,r.x-overlap),y=Math.max(area.y,r.y-overlap),right=Math.min(area.x+area.width,r.x+r.width+overlap),bottom=Math.min(area.y+area.height,r.y+r.height+overlap);
            this.art(name+'-'+i,refRect(x,y,right-x,bottom-y),undefined,alpha);
        });
    }
    text(name:string,value:string,r:ReferenceRect,size:number,color='#214E25',bold=true,align:0|1|2=1):Label{
        const label=this.node(name,r).addComponent(Label);label.string=value;label.fontFamily='"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
        label.fontSize=size*this.layout.scale;label.lineHeight=size*1.3*this.layout.scale;label.isBold=bold;label.color=new Color().fromHEX(color);
        label.horizontalAlign=align;label.verticalAlign=1;label.enableWrapText=true;label.overflow=Label.Overflow.SHRINK;return label;
    }
    paint(name:string,r:ReferenceRect,color='#FFF1CD',radius=0):Node{
        const n=this.node(name,r),g=n.addComponent(Graphics),s=this.layout.scale;g.fillColor=new Color().fromHEX(color);
        g.roundRect(-r.width*s/2,-r.height*s/2,r.width*s,r.height*s,radius*s);g.fill();return n;
    }
    textPatch(name:string,value:string,r:ReferenceRect,size:number,sample?:ReferenceRect,color='#214E25',bold=true,align:0|1|2=1):Label{
        if(sample)this.art(name+'-Blank',sample,r);else this.paint(name+'-Blank',r);
        return this.text(name,value,r,size,color,bold,align);
    }
    tap(n:Node,action:()=>void,enabled=true):Button{
        const button=n.addComponent(Button);button.transition=Button.Transition.NONE;button.interactable=enabled;n.addComponent(BlockInputEvents);
        n.on(Button.EventType.CLICK,()=>{if(button.interactable&&n.activeInHierarchy)action();});return button;
    }
    button(name:string,r:ReferenceRect,action:()=>void,options:{enabled?:boolean;source?:ReferenceRect;radius?:number;label?:string;size?:number;sample?:ReferenceRect;color?:string}={}):Node{
        const source=options.source||r,n=options.radius?this.masked(name,source,options.radius,r):this.art(name,source,r);this.tap(n,action,options.enabled!==false);
        if(options.label!==undefined)this.textPatch(name+'Label',options.label,refRect(r.x+r.width*.08,r.y+r.height*.13,r.width*.84,r.height*.72),options.size||r.height*.47,options.sample,options.color||'#FFF6DC');return n;
    }
    gate():void{referencePageGate(this.root,this.board);}
}

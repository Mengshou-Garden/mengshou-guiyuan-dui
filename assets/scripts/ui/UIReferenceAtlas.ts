import { Color, Graphics, isValid, Mask, Node, Rect, Size, Sprite, SpriteFrame, UITransform, Vec2 } from 'cc';
import { viewportFor, type Viewport } from './Responsive';
import { preloadUIV61Art, retainUIV61Art, uiV61ArtReady, uiV61Frame, V61_ART_SIZES, watchUIV61Art, type V61Art } from './UIV61Assets';
import { showReferencePageGate } from './ReferenceAssetGate';
import { preloadReferenceAlpha,referenceAlphaCapturing,referenceAlphaFrame,referenceAlphaHas,referenceAlphaReady,registerReferenceAlpha,retainReferenceAlpha,watchReferenceAlpha } from './ReferenceAlphaAssets';
import type {ReferenceAlphaShape} from './ReferenceAlphaSpec';
import {registerPageAsset} from './PageAssetReadiness';

export type ReferenceBoard = 'reference-r5-dialogue-zhou'|'reference-r5-inventory-empty'|'reference-r5-diary-empty'|'reference-r5-journal-history'|'campaign-reference-scenery'|'campaign-reference-actors'|'reference-pharmacy'|'reference-harvest'|'reference-chapters'|'reference-collection'
    |'reference-01'|'reference-02'|'reference-03'|'reference-04'|'reference-05'|'reference-06'|'reference-07'|'reference-08'|'reference-09'|'reference-11'|'reference-12'|'reference-13'|'reference-15'|'reference-16'|'reference-18'|'reference-19'|'reference-20'|'reference-21'|'reference-22'|'reference-23'|'reference-25'|'reference-26'|'reference-27'|'reference-28'|'reference-29'|'reference-30'|'reference-31'|'reference-32'|'reference-33'|'reference-34'|'reference-35'|'reference-36'|'reference-37'|'reference-38';
export interface ReferenceRect { x:number; y:number; width:number; height:number; }
export interface ReferenceSliceOptions {
    name?:string;
    insetLeft?:number; insetRight?:number; insetTop?:number; insetBottom?:number;
    alpha?:ReferenceAlphaShape;
    /** Restore the same-position 2D backdrop beneath this control. The backing
     * tile must stay opaque: complementary filtered alpha layers leak between
     * texels. Never use on world panels or repurposed/stretched source patches. */
    restoreCorners?:boolean;
}

/** Approved boards use top-left pixel coordinates. Keep their composition
 * uniform; do not redistribute gaps or squeeze it below a platform capsule. */
export function referenceLayout(v:Viewport,sourceW:number,sourceH:number) {
    const scale=Math.min(v.width/sourceW,v.height/sourceH);
    const width=sourceW*scale,height=sourceH*scale;
    const left=(v.left+v.right-width)/2,top=(v.top+v.bottom+height)/2;
    return {scale,left,top,width,height,x:(px:number)=>left+px*scale,y:(px:number)=>top-px*scale};
}

/** Every slice is read directly from the registered approved image. Dynamic
 * text and Button components remain separate. No whole-screen image controls
 * gameplay, inventory, progression or touch routing. */
export function referenceSlice(parent:Node,board:ReferenceBoard,r:ReferenceRect,cx:number,cy:number,
    width=r.width,height=r.height,options:ReferenceSliceOptions={}):Node {
    const source=V61_ART_SIZES[board];
    if(r.x<0||r.y<0||r.width<=0||r.height<=0||r.x+r.width>source[0]||r.y+r.height>source[1])
        throw Error('Reference slice outside '+board);
    const originalBackdrop=options.alpha&&options.restoreCorners&&!options.alpha.inverse&&!options.alpha.shadow;
    if(originalBackdrop)
        referenceSlice(parent,board,r,cx,cy,width,height,{name:(options.name||'Reference-'+board)+'-BackdropCorners'});
    const node=new Node(options.name||'Reference-'+board);node.layer=parent.layer;parent.addChild(node);node.setPosition(cx,cy,0);
    node.addComponent(UITransform).setContentSize(width,height);
    const shape=originalBackdrop?{...options.alpha,originalBackdrop:true}:options.alpha;
    const alpha=shape?registerReferenceAlpha(node,board,r,shape):undefined;
    const transparent=!!alpha&&referenceAlphaHas(alpha);
    let spriteNode=node;
    // Export discovery and any unregistered future shape still have the same
    // truthful silhouette. Shipped catalogue entries render real PNG alpha.
    if(alpha&&!transparent&&!referenceAlphaCapturing()){
        const mask=node.addComponent(Mask);mask.type=Mask.Type.GRAPHICS_STENCIL;
        mask.inverted=alpha.shape.inverse===true;
        const g=node.getComponent(Graphics)||node.addComponent(Graphics);g.clear();g.fillColor=new Color(255,255,255,255);
        if(alpha.shape.polygon?.length){alpha.shape.polygon.forEach(([x,y],i)=>{const px=(x-r.x-r.width/2)*width/r.width,py=-(y-r.y-r.height/2)*height/r.height;if(i)g.lineTo(px,py);else g.moveTo(px,py);});g.close();}
        else g.roundRect(-width/2,-height/2,width,height,(alpha.shape.radius||0)*Math.min(width/r.width,height/r.height));g.fill();
        spriteNode=new Node('AlphaArtwork');spriteNode.layer=node.layer;node.addChild(spriteNode);spriteNode.addComponent(UITransform).setContentSize(width,height);
    }
    const sprite=spriteNode.addComponent(Sprite);sprite.sizeMode=Sprite.SizeMode.CUSTOM;sprite.trim=false;
    let owned:SpriteFrame|undefined;
    const apply=()=>{
        if(!isValid(node,true)||!node.parent)return;
        const nx=r.x/source[0],ny=r.y/source[1];
        const frame=transparent?referenceAlphaFrame(alpha!):uiV61Frame(board,0,1,1,[nx,ny,Math.min(r.width/source[0],1-nx),Math.min(r.height/source[1],1-ny)]);
        if(!frame)return;
        const sliced=[options.insetLeft,options.insetRight,options.insetTop,options.insetBottom].some(n=>n!==undefined);
        if(!sliced){sprite.spriteFrame=frame;return;}
        if(owned)return;
        owned=new SpriteFrame();owned.texture=frame.texture;
        owned.rect=new Rect(frame.rect.x,frame.rect.y,frame.rect.width,frame.rect.height);
        owned.originalSize=new Size(frame.rect.width,frame.rect.height);owned.offset=new Vec2(0,0);owned.packable=false;
        owned.insetLeft=options.insetLeft||0;owned.insetRight=options.insetRight||0;
        owned.insetTop=options.insetTop||0;owned.insetBottom=options.insetBottom||0;
        sprite.type=Sprite.Type.SLICED;sprite.spriteFrame=owned;
    };
    const release=transparent?retainReferenceAlpha(board):retainUIV61Art(board),unwatch=transparent?watchReferenceAlpha(board,apply):watchUIV61Art(board,apply);
    node.once(Node.EventType.NODE_DESTROYED,()=>{unwatch();owned?.destroy();owned=undefined;release();});
    const ready=transparent?referenceAlphaReady(board):uiV61ArtReady(board);
    apply();
    const loading=ready?Promise.resolve():(transparent?preloadReferenceAlpha(board):preloadUIV61Art(board)).then(apply);
    registerPageAsset(node,loading,ready);
    return node;
}

/** Keep a partially downloaded page from exposing invisible interactive areas.
 * The error state retries only this board; it cannot change gameplay progress.
 * local:true confines the gate to a world-space control's own UI rectangle. */
export function referencePageGate(parent:Node,board:V61Art,options:{local?:boolean}={}):void{
    showReferencePageGate(parent,board,{...options,dependencies:{ready:()=>referenceAlphaReady(board),load:()=>preloadReferenceAlpha(board)}});
}

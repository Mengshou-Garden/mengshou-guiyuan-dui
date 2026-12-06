import { isValid, Node, UITransform, sys, view } from 'cc';

export interface Viewport {
    left: number; right: number; top: number; bottom: number;
    width: number; height: number;
    safeLeft: number; safeRight: number; safeTop: number; safeBottom: number;
}

type ViewportHost = {
    getMenuButtonBoundingClientRect?(): { bottom: number };
    getWindowInfo?(): { windowHeight: number };
};
declare const wx: ViewportHost | undefined;
declare const GameGlobal: { wx?: ViewportHost } | undefined;

let current: Viewport = { left:-180,right:180,top:320,bottom:-320,width:360,height:640,
    safeLeft:-180,safeRight:180,safeTop:320,safeBottom:-320 };
const listeners = new Set<() => void>();
let stage: Node | undefined;
const footerReservations=new WeakMap<Node,number>();

/** All measurements are in the local coordinates of the unwarped 360 x 640
 * gameplay stage. Backgrounds may fill the screen; interactive art stays square. */
export function viewport(): Viewport { return current; }

export function viewportFor(node: Node): Viewport {
    if(!stage?.isValid)return current;
    const origin=stage.worldPosition,scale=stage.worldScale;
    const at=node.worldPosition,size=node.worldScale;
    const x=(n:number)=>(origin.x+n*scale.x-at.x)/size.x;
    const y=(n:number)=>(origin.y+n*scale.y-at.y)/size.y;
    let reserved=0;
    for(let parent:Node|null=node;parent;parent=parent.parent)
        reserved=Math.max(reserved,footerReservations.get(parent)||0);
    const left=x(current.left),right=x(current.right),top=y(current.top),bottom=y(current.bottom);
    return {left,right,top,bottom,width:right-left,height:top-bottom,
        safeLeft:x(current.safeLeft),safeRight:x(current.safeRight),
        safeTop:y(current.safeTop),safeBottom:y(current.safeBottom+reserved)};
}

export function reserveFooter(node: Node, height: number): void {
    footerReservations.set(node,Math.max(0,height));
}

export function refreshViewport(): void {
    // Creator's array-only spread transform can compile [...Set] to concat(Set).
    // Keep an explicit array snapshot: listeners added by a redraw wait until the
    // next refresh, after their initial watchViewport update.
    for(const update of Array.from(listeners))update();
}

export function watchViewport(node: Node, update: () => void): void {
    const apply=()=>{
        if(!isValid(node,true))return;
        if(stage){
            if(!isValid(stage,true))return;
            let parent:Node|null=node;
            while(parent&&parent!==stage){
                if(!isValid(parent,true))return;
                parent=parent.parent;
            }
            // Creator defers destroy() until the end of a frame. A detached old
            // page can still report isValid while the next page is being drawn.
            if(parent!==stage)return;
        }
        update();
    };
    listeners.add(apply);
    node.once(Node.EventType.NODE_DESTROYED, () => listeners.delete(apply));
    apply();
}

export function fitViewport(layout: Node): void {
    stage=layout;
    const visible = view.getVisibleSize();
    const raw = sys.getSafeAreaRect(false);
    let safe = { x:raw.x,y:raw.y,width:raw.width,height:raw.height };
    // WeChat's capsule is an overlay, not part of safeArea. Read it only when the
    // host supplies it. getWindowInfo dimensions and menu bounds share CSS pixels.
    const host = (typeof wx !== 'undefined' ? wx : undefined)
        ?? (typeof GameGlobal !== 'undefined' ? GameGlobal?.wx : undefined)
        ?? (globalThis as { wx?: ViewportHost }).wx;
    try {
        const capsule = host?.getMenuButtonBoundingClientRect?.();
        const window = host?.getWindowInfo?.();
        if (capsule && window && window.windowHeight > 0 && Number.isFinite(capsule.bottom)
            && capsule.bottom > 0 && capsule.bottom < window.windowHeight / 3) {
            const top = visible.height - (capsule.bottom + 8) * visible.height / window.windowHeight;
            safe.height = Math.max(1, Math.min(safe.y + safe.height, top) - safe.y);
        }
    } catch { /* An unavailable platform API must not block a local game. */ }
    if (!(visible.width > 0 && visible.height > 0 && safe.width > 0 && safe.height > 0)) return;
    const scale = Math.min(1, safe.width / 360, safe.height / 640);
    const x = safe.x + (safe.width-visible.width)/2;
    const y = safe.y + (safe.height-visible.height)/2;
    layout.setScale(scale,scale,1);
    layout.setPosition(x,y,0);
    const left=(-visible.width/2-x)/scale, right=(visible.width/2-x)/scale;
    const bottom=(-visible.height/2-y)/scale, top=(visible.height/2-y)/scale;
    current = {left,right,top,bottom,width:right-left,height:top-bottom,
        safeLeft:(safe.x-visible.width/2-x)/scale,
        safeRight:(safe.x+safe.width-visible.width/2-x)/scale,
        safeBottom:(safe.y-visible.height/2-y)/scale,
        safeTop:(safe.y+safe.height-visible.height/2-y)/scale};
    refreshViewport();
}

export function anchorTop(node: Node): void {
    const {x,y,z}=node.position;
    watchViewport(node,()=>{const v=node.parent?viewportFor(node.parent):current;
        node.setPosition(x,y+Math.max(0,v.safeTop-320),z);});
}

export function anchorBottom(node: Node): void {
    const {x,y,z}=node.position;
    watchViewport(node,()=>{const v=node.parent?viewportFor(node.parent):current;
        node.setPosition(x,y-Math.max(0,-320-v.safeBottom),z);});
}

/** Resize an overlay without scaling its buttons or labels. */
export function fullScreenBounds(node: Node): void {
    watchViewport(node,()=>{
        const v=viewportFor(node);
        const transform=node.getComponent(UITransform)!;
        transform.setContentSize(v.width,v.height);
        transform.setAnchorPoint(-v.left/v.width,-v.bottom/v.height);
    });
}

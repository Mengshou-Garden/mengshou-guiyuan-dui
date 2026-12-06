import { BlockInputEvents, Button, Color, Graphics, isValid, Label, Node, UITransform } from 'cc';
import { viewportFor } from './Responsive';
import { preloadUIV61Art, uiV61ArtReady, warmUIV61Neighbors, type V61Art } from './UIV61Assets';

export const REFERENCE_NOTICE_DELAY_MS=400;

/** The page's input shield is transparent. Fast cache hits and downloads never
 * replace the current artwork with a full-screen loading message. A prolonged
 * request gets a small notice; only a real failure exposes a retry button. */
export interface ReferenceGateOptions {
    local?:boolean;
    dependencies?:{ready:()=>boolean;load:()=>Promise<void>};
}
export function showReferencePageGate(parent:Node,board:V61Art,options:ReferenceGateOptions={}):void{
    if(uiV61ArtReady(board)&&(!options.dependencies||options.dependencies.ready())){warmUIV61Neighbors(board);return;}
    if(parent.getChildByName('ReferenceAssetGate'))return;
    const v=viewportFor(parent),t=parent.getComponent(UITransform);
    const width=options.local?Math.max(1,t?.width||120):v.width,height=options.local?Math.max(1,t?.height||60):v.height;
    const cx=options.local?0:(v.left+v.right)/2,cy=options.local?0:(v.top+v.bottom)/2;
    const gate=new Node('ReferenceAssetGate');gate.layer=parent.layer;parent.addChild(gate);gate.setPosition(cx,cy,0);
    gate.addComponent(UITransform).setContentSize(width,height);gate.addComponent(BlockInputEvents);
    const notice=new Node('ReferenceLoadingNotice');notice.layer=gate.layer;gate.addChild(notice);notice.active=false;
    const fs=Math.max(9,Math.min(width*.043,options.local?height*.19:16));
    const noticeWidth=options.local?width*.92:Math.min(width*.82,320);
    const noticeHeight=options.local?height*.9:Math.min(height*.28,170);
    notice.addComponent(UITransform).setContentSize(noticeWidth,noticeHeight);
    const surface=notice.addComponent(Graphics);
    const textNode=new Node('Message');textNode.layer=notice.layer;notice.addChild(textNode);
    textNode.addComponent(UITransform).setContentSize(noticeWidth*.91,options.local?noticeHeight*.47:fs*4.2);
    const text=textNode.addComponent(Label);text.string='载入中';text.fontSize=fs;text.lineHeight=fs*1.4;text.isBold=true;
    text.color=new Color(43,74,36,255);text.horizontalAlign=1;text.verticalAlign=1;text.enableWrapText=true;text.overflow=Label.Overflow.SHRINK;
    const retryNode=new Node('RetryReferenceBoard');retryNode.layer=notice.layer;notice.addChild(retryNode);retryNode.active=false;
    const rw=noticeWidth*.72,rh=options.local?noticeHeight*.32:Math.max(36,fs*2.4);
    retryNode.setPosition(0,-noticeHeight*.28,0);retryNode.addComponent(UITransform).setContentSize(rw,rh);
    const plate=retryNode.addComponent(Graphics);plate.fillColor=new Color(79,120,29,255);plate.roundRect(-rw/2,-rh/2,rw,rh,rh/2);plate.fill();
    const button=retryNode.addComponent(Button);button.transition=Button.Transition.NONE;
    const copy=new Node('RetryLabel');copy.layer=retryNode.layer;retryNode.addChild(copy);copy.addComponent(UITransform).setContentSize(rw-12,rh-4);
    const label=copy.addComponent(Label);label.string='重新加载';label.fontSize=fs;label.lineHeight=fs*1.2;label.color=new Color(255,246,220,255);label.horizontalAlign=1;label.verticalAlign=1;label.overflow=Label.Overflow.SHRINK;
    let active=true,request=0,delay:ReturnType<typeof setTimeout>|undefined;
    const bringForward=()=>{if(isValid(gate,true)&&gate.parent)gate.setSiblingIndex(gate.parent.children.length-1);};
    const drawNotice=(failed:boolean)=>{
        surface.clear();surface.fillColor=new Color(255,246,220,248);
        const w=failed?noticeWidth:Math.min(noticeWidth,fs*7),h=failed?noticeHeight:Math.min(noticeHeight,fs*2.5);
        surface.roundRect(-w/2,-h/2,w,h,Math.min(18,h/2));surface.fill();
        textNode.setPosition(0,failed?noticeHeight*.15:0,0);
    };
    const alive=()=>active&&isValid(gate,true)&&!!gate.parent&&isValid(parent,true);
    const dispose=()=>{
        if(!active)return;active=false;request++;clearTimeout(delay);
        parent.off(Node.EventType.NODE_DESTROYED,dispose);
        gate.off(Node.EventType.NODE_DESTROYED,dispose);
        if(isValid(gate,true)){gate.removeFromParent();gate.destroy();}
    };
    const run=()=>{
        if(!alive())return;
        const serial=++request;clearTimeout(delay);retryNode.active=false;notice.active=false;text.string='载入中';drawNotice(false);bringForward();
        delay=setTimeout(()=>{if(alive()&&serial===request)notice.active=true;},REFERENCE_NOTICE_DELAY_MS);
        const load=async()=>{await Promise.all([preloadUIV61Art(board),options.dependencies?.load()]);};
        void load().then(()=>{
            if(!alive()||serial!==request)return;
            warmUIV61Neighbors(board);dispose();
        },()=>{
            if(!alive()||serial!==request)return;clearTimeout(delay);
            text.string=options.local?'界面读取失败':'界面素材暂未连上\n已有进度会保留';
            retryNode.active=true;notice.active=true;drawNotice(true);bringForward();
        });
    };
    parent.once(Node.EventType.NODE_DESTROYED,dispose);
    gate.once(Node.EventType.NODE_DESTROYED,dispose);
    retryNode.on(Button.EventType.CLICK,()=>{if(retryNode.active)run();});
    run();void Promise.resolve().then(bringForward);
}

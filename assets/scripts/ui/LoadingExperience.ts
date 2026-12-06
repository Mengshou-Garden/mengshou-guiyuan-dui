import {BlockInputEvents,Button,Color,Graphics,isValid,Label,Mask,Node,UITransform,view} from 'cc';
import {viewportFor,watchViewport} from './Responsive';
import {preloadUIV61Art,uiV61ArtReady,watchUIV61Art} from './UIV61Assets';
import {referenceSlice,type ReferenceBoard} from './UIReferenceAtlas';
import {ReferenceUI,refRect as rr} from './ReferenceUI';
import {ENTRY_REFERENCE_LAYOUT} from './EntryReferenceLayout';
import {roundedReferencePolygon} from './ReferenceAlphaSpec';
import {preloadReferenceAlpha,referenceAlphaReady,watchReferenceAlpha} from './ReferenceAlphaAssets';

export const LOADING_REFERENCE_PIXELS=Object.freeze({
    normal:ENTRY_REFERENCE_LAYOUT.loading,
    error:ENTRY_REFERENCE_LAYOUT.error,
});
export const LOADING_REFERENCE=Object.freeze({width:390,height:844,brand:{x:195,y:112,width:244,height:92.5},panel:{x:195,top:570.8,width:367.5,normalHeight:173.4,errorHeight:194.5},titleY:39,progressY:85,amountY:118,detailY:146,errorDetailY:79,preservedY:104,retryY:150});
export interface LoadingExperienceState {phase:string;label:string;ratio?:number;detail?:string;error?:string|boolean}
export interface LoadingExperienceActions {retry?:()=>void;cancel?:()=>void}

/** The supplied loader owns progress and retry. Original 02/27 geometry and
 * artwork remain separate components; no timer invents loading percentages. */
export class LoadingExperience {
    private readonly owner:Node;
    private readonly page:Node;
    private readonly actions:LoadingExperienceActions;
    private surface?:ReferenceUI;
    private board:ReferenceBoard='reference-02';
    private state:LoadingExperienceState={phase:'data',label:'正在准备你的动物园'};
    private alive=true;private acting=false;private unwatch?:()=>void;
    private title?:Label;private detail?:Label;private amount?:Label;private preserved?:Label;private fallback?:Label;
    private retryNode?:Node;private cancelNode?:Node;private progress?:Node;private progressMask?:Graphics;private paw?:Node;
    private fallbackPaper?:Node;private fallbackRetry?:Node;
    private amountOriginal?:Node;private detailOriginal?:Node;private detailBlank?:Node;private preservedOriginal?:Node;
    constructor(root:Node,actions:LoadingExperienceActions={}){
        this.owner=root;this.actions=actions;this.page=new Node('LoadingExperienceV61');this.page.layer=root.layer;root.addChild(this.page);
        this.page.addComponent(UITransform).setContentSize(360,640);this.page.addComponent(BlockInputEvents);
        root.once(Node.EventType.NODE_DESTROYED,this.onOwnerDestroyed,this);
        this.page.once(Node.EventType.NODE_DESTROYED,this.onPageDestroyed,this);
        watchViewport(this.page,this.layout);view.on('canvas-resize',this.layout,this);
    }
    update(state:LoadingExperienceState):void{
        if(!this.alive||!isValid(this.page,true))return;
        const before=this.failed();this.state={...state};this.acting=false;
        if(before!==this.failed())this.layout();else this.sync();
    }
    destroy():void{if(!this.alive)return;this.detach();if(isValid(this.page,true)){this.page.removeFromParent();this.page.destroy();}}
    private failed():boolean{return this.state.phase==='error'||!!this.state.error;}
    private readonly layout=():void=>{
        if(!this.alive||!isValid(this.page,true)||!this.page.parent)return;
        this.unwatch?.();if(this.surface){this.surface.root.active=false;this.surface.root.removeFromParent();this.surface.root.destroy();}this.board=this.failed()?'reference-27':'reference-02';
        const p=this.surface=new ReferenceUI(this.page,this.board,'LoadingReferenceBoard'),c=this.failed()?LOADING_REFERENCE_PIXELS.error:LOADING_REFERENCE_PIXELS.normal;
        const v=viewportFor(this.page),transform=this.page.getComponent(UITransform)!;transform.setContentSize(v.width,v.height);transform.setAnchorPoint(-v.left/v.width,-v.bottom/v.height);
        p.background([c.brand,c.panel]);p.art('LoadingBrand',c.brand,undefined,{polygon:c.brandOutline});
        // Native fallback text remains available even if the illustration itself
        // cannot download; retry/cancel never depend on optional art success.
        this.fallback=p.text('LoadingBrandFallback','萌兽归园队',c.brand,60,'#FFF6D8');
        this.fallbackPaper=p.paint('LoadingFallbackPaper',c.panel,'#FFF1CD',64);
        const paper=p.node('LoadingPaper',c.panel);paper.addComponent(BlockInputEvents);
        if(this.failed()){
            const e=LOADING_REFERENCE_PIXELS.error;
            p.pieces(e.panel,[e.title,e.detail,e.preserved,e.retry],'LoadingPaperArt',{polygon:roundedReferencePolygon(e.panel,80)});p.art('LoadingTitleArt',e.title);
            this.title=p.text('LoadingTitle','这段路暂时没连上',e.title,64);
            this.detailBlank=p.art('LoadingDetailBlank',rr(80,1490,660,9),e.detail);
            this.detailOriginal=p.art('LoadingDetailOriginal',e.detail);this.detail=p.text('LoadingDetail','',e.detail,36);
            this.preservedOriginal=p.art('LoadingPreservedOriginal',e.preserved);this.preserved=p.text('LoadingPreserved','已有进度会保留。',e.preserved,31,'#7B7446');
            this.fallbackRetry=p.paint('LoadingRetryFallback',e.retry,'#4D8B14',58);
            this.retryNode=p.button('LoadingRetry',e.retry,()=>this.act(this.actions.retry),{radius:59});
            const retryLabel=p.text('LoadingRetryLabel','重新加载',rr(e.retry.x+16,e.retry.y+13,e.retry.width-32,e.retry.height-26),57,'#FFF8E4');retryLabel.node.active=!uiV61ArtReady(this.board);
            this.progress=p.node('LoadingProgress',rr(77,1394,699,77));this.progress.active=false;
            this.amount=p.text('LoadingAmount','',rr(365,1475,140,56),46);this.amount.node.active=false;
            this.paw=undefined;this.progressMask=undefined;this.amountOriginal=undefined;
        }else{
            const n=LOADING_REFERENCE_PIXELS.normal;
            p.pieces(n.panel,[n.title,n.track,n.amount,n.detail],'LoadingPaperArt',{polygon:roundedReferencePolygon(n.panel,80)});p.art('LoadingTitleArt',n.title);
            this.title=p.text('LoadingTitle','正在准备你的动物园',n.title,62);
            // The frame, blank trough, live fill and paw are four independent
            // source pieces. Cropping the live fill never bakes in 72%.
            p.masked('LoadingTrackFrame',n.track,38.5);
            // Repair the original paw with a clean, empty column of the same
            // track. A complete source frame stays beneath the live interior,
            // so unknown totals cannot leave rectangular holes at its corners.
            p.art('LoadingTrackPawRepair',rr(630,1390,5,94),rr(515,1390,95,94));
            p.masked('LoadingEmptyTrack',rr(639,1414,88,39),27.5,rr(84,1406,686,55));
            this.progress=p.node('LoadingProgress',rr(88,1409,679,48));const mask=this.progress.addComponent(Mask);mask.type=Mask.Type.GRAPHICS_STENCIL;
            this.progressMask=this.progress.getComponent(Graphics)||this.progress.addComponent(Graphics);this.progressMask.clear();this.progressMask.fillColor=new Color(255,255,255,255);
            referenceSlice(this.progress,this.board,rr(164,1415,315,39),0,0,679*p.layout.scale,48*p.layout.scale,{name:'LoadingGreenFill'});
            // The live paw moves with progress. Its transparent corners must never carry the original 72% track/background along with it.
            this.paw=p.node('LoadingPaw',rr(521,1394,82,79));
            referenceSlice(this.paw,this.board,rr(521,1394,82,79),0,0,82*p.layout.scale,79*p.layout.scale,{name:'LoadingPaw-Art',restoreCorners:false,alpha:{polygon:[[524,1420],[530,1408],[543,1407],[552,1398],[563,1398],[575,1404],[579,1413],[591,1416],[599,1428],[597,1440],[589,1446],[586,1462],[573,1468],[557,1465],[542,1469],[529,1465],[524,1453],[528,1444],[523,1434]]}});
            p.art('LoadingAmountBlank',rr(365,1529,140,6),n.amount);this.amountOriginal=p.art('LoadingAmountOriginal',n.amount);this.amount=p.text('LoadingAmount','读取中',n.amount,46);
            this.detailBlank=p.art('LoadingDetailBlank',rr(222,1592,412,7),n.detail);this.detailOriginal=p.art('LoadingDetailOriginal',n.detail);this.detail=p.text('LoadingDetail','',n.detail,34);
            this.preserved=p.text('LoadingPreserved','已有进度会保留。',rr(298,1452,266,38),31);this.preserved.node.active=false;this.preservedOriginal=undefined;
            this.retryNode=p.node('LoadingRetry',rr(176,1517,504,118));this.retryNode.active=false;
            this.fallbackRetry=undefined;
        }
        const cancelRect=rr(280,1681,292,66);this.cancelNode=p.paint('LoadingCancel',cancelRect,'#FFF1CD',30);p.tap(this.cancelNode,()=>this.act(this.actions.cancel));
        p.text('LoadingCancelLabel','取消加载',rr(294,1688,264,49),30,'#695C37',false);this.cancelNode.active=!!this.actions.cancel;
        const cancelText=p.root.getChildByName('LoadingCancelLabel');if(cancelText)cancelText.active=!!this.actions.cancel;
        const unwatchBoard=watchUIV61Art(this.board,()=>this.sync()),unwatchAlpha=watchReferenceAlpha(this.board,()=>this.sync());
        this.unwatch=()=>{unwatchBoard();unwatchAlpha();};this.sync();
        void Promise.all([preloadUIV61Art(this.board),preloadReferenceAlpha(this.board)]).then(()=>this.sync(),()=>this.sync());
    };
    private sync():void{
        if(!this.alive||!this.surface||!isValid(this.page,true))return;
        const ready=uiV61ArtReady(this.board)&&referenceAlphaReady(this.board),failed=this.failed();if(this.fallback)this.fallback.node.active=!ready;if(this.title)this.title.node.active=!ready;
        if(this.fallbackPaper)this.fallbackPaper.active=!ready;if(this.fallbackRetry)this.fallbackRetry.active=!ready&&failed&&!!this.actions.retry;
        const known=typeof this.state.ratio==='number'&&Number.isFinite(this.state.ratio),ratio=known?Math.max(0,Math.min(1,this.state.ratio!)):0;
        if(this.amount){this.amount.string=known?Math.floor(ratio*100)+'%':'读取中';this.amount.node.active=!failed&&!(ready&&this.amount.string==='72%');}
        if(this.amountOriginal)this.amountOriginal.active=ready&&known&&Math.floor(ratio*100)===72;
        const message=typeof this.state.error==='string'&&this.state.error?this.state.error:failed?'资源加载未完成，请检查网络后重试。':this.state.detail||this.state.label||'正在读取园区资料';
        const original=failed?'资源加载未完成，请检查网络后重试。':'整理小屋与伙伴的行李';
        if(this.detail){this.detail.string=message;this.detail.node.active=!(ready&&message===original);}
        if(this.detailOriginal)this.detailOriginal.active=ready&&message===original;
        if(this.detailBlank)this.detailBlank.active=!ready||message!==original;
        if(this.preserved)this.preserved.node.active=failed&&!ready;if(this.preservedOriginal)this.preservedOriginal.active=failed&&ready;
        if(this.progressMask&&this.surface){const s=this.surface.layout.scale,w=679*s,h=48*s;this.progressMask.clear();
            if(known&&ratio>0){const fill=w*ratio;this.progressMask.roundRect(-w/2,-h/2,fill,h,Math.min(h/2,fill/2));this.progressMask.fill();}
            if(this.paw){this.paw.active=known;this.paw.setPosition(this.surface.layout.x(88+679*ratio),this.surface.layout.y(1433.5),0);}}
        if(this.retryNode){this.retryNode.active=failed&&!!this.actions.retry;const button=this.retryNode.getComponent(Button);if(button)button.interactable=!this.acting;}
        if(this.cancelNode){this.cancelNode.active=!!this.actions.cancel;this.cancelNode.getComponent(Button)!.interactable=!this.acting;}
        const retryLabel=this.surface.root.getChildByName('LoadingRetryLabel');if(retryLabel)retryLabel.active=failed&&!!this.actions.retry&&!ready;
    }
    private act(action:(()=>void)|undefined):void{
        if(!this.alive||this.acting||!action)return;this.acting=true;this.sync();void Promise.all([preloadUIV61Art(this.board),preloadReferenceAlpha(this.board)]).catch(()=>{});
        try{action();}catch(error){this.acting=false;this.update({phase:'error',label:'这段路暂时没连上',error:'暂时无法继续。请重试，已有进度会保留。'});console.error('加载页面操作失败',error);}
    }
    private readonly onOwnerDestroyed=():void=>this.destroy();
    private readonly onPageDestroyed=():void=>this.detach();
    private detach():void{if(!this.alive)return;this.alive=false;this.unwatch?.();this.unwatch=undefined;view.off('canvas-resize',this.layout,this);this.owner.off(Node.EventType.NODE_DESTROYED,this.onOwnerDestroyed,this);this.page.off(Node.EventType.NODE_DESTROYED,this.onPageDestroyed,this);}
}

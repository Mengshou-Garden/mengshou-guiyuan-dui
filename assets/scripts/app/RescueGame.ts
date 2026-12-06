import { puzzleReferenceInsets } from '../ui/CampaignReferenceLayout';
import { _decorator, BlockInputEvents, Button, Color, Component, Graphics, JsonAsset, Label, Node, resources, sys, UITransform, view } from 'cc';
import { fitViewport, fullScreenBounds } from '../ui/Responsive';
import type { Frame, Mission } from '../contracts/Presentation';
import type { Event, State, StepResult } from '../contracts/Rescue';
import { rescueRules } from '../gameplay/core/rules';
import { createRouteSearch, type RouteSearch, type HintResult } from '../gameplay/core/hint';
import type { CampaignEntry } from '../contracts/Campaign';
import { CAMPAIGN_ENTRIES } from '../gameplay/core/CampaignManifest';
import { campaignRepository } from '../gameplay/CampaignRepository';
import { preloadUIV61 } from '../ui/UIV61Assets';
import { LoadingExperience } from '../ui/LoadingExperience';
import { adActivity } from '../platform/AdActivity';
import { trackEvent } from '../platform/LocalAnalytics';
import { installShareMenu, shareGame } from '../platform/ShareAdapter';
import { captureGameShare } from '../platform/CaptureGameShare';
import { cosmeticItem } from '../gameplay/core/CosmeticShopCore';
import { completeMission, starsFor } from '../gameplay/core/progression';
import { RescueHUD } from '../ui/RescueHUD';
import { StationView } from '../actors/StationView';
import { ParkBook } from './ParkBook';
import { drawChallengeSettings } from '../ui/ChallengeSettings';
import { drawStartup } from './LockedHome';
import { drawModeHome } from './ModeHome';
import { caption, group, guardPageAssets } from '../ui/LockedUI';
import { ANIMAL, COST, type ParkSave, loadPark, storageNotice as parkStorageNotice, storePark, unlocked, wallet } from './ParkSave';
import { createRewardVideo, getWeChatAdRuntime, isWeChatAdRuntime, recordAdReward } from '../platform/RewardVideo';
import { createInterstitialAd } from '../platform/InterstitialAd';
import { Soundscape } from './Soundscape';
import { WorldV4Game } from '../world/v4/WorldV4Game';
import { preloadReferenceAssets, referenceAssetsReady, releaseReferenceAssets } from '../world/v42/ReferenceAssets';
import { currentTask, recordPuzzleWin } from '../world/core/WorldCore';
import type { WorldState } from '../world/core/WorldCore';
import { WorldStorage } from '../world/core/WorldStorage';

const { ccclass } = _decorator;
type HomeMode = 'world' | 'challenges' | 'story' | 'settings';
type LoadingStage = 'engine' | 'data' | 'world' | 'challenges' | 'ready';
type ModeHost = { startMode?: HomeMode; showHome?(actions: {world():void;challenges():void;story():void;settings():void},notice?:string):void;
    loadingStage?(stage:LoadingStage,progress?:{done:number;total:number}):void;
    gameReady?():void; gameFailed?(message:string):void };
type LifecycleHost = {
    onHide?(listener:()=>void):void; offHide?(listener:()=>void):void;
    onShow?(listener:()=>void):void; offShow?(listener:()=>void):void;
};
function modeHost():ModeHost|undefined { return (globalThis as unknown as {__RESCUE_MODE_HOST__?:ModeHost}).__RESCUE_MODE_HOST__; }
type Rejection = Extract<StepResult, { ok: false }>['reason'];
const reasons:Record<Rejection,string> = {
    gate:'栏杆还未开放，先让标记车辆完成发车。',
    blocked:'通路被占，先调走挡路的车辆。', noStop:'车位已满，点站内车辆续装。',
    capacity:'余座不足，换一辆能坐下队首动物的车。', facility:'这辆车缺少队首动物需要的设施。',
    unavailable:'这辆车已离场，请选择场内车辆。', finished:'本次救援已经结束。',
};

function layer(parent:Node,name:string,w:number,h:number):Node {
    const child=new Node(name);child.layer=parent.layer;parent.addChild(child);
    child.addComponent(UITransform).setContentSize(w,h);
    return child;
}

@ccclass('RescueGame')
export class RescueGame extends Component {
    private missions:readonly CampaignEntry[]=CAMPAIGN_ENTRIES;
    private save!:ParkSave;
    private sound!:Soundscape;
    private readonly video=createRewardVideo();
    // 自愿的通关加成复用旧账本：每关最多2金币，不开启世界施工广告。
    private readonly bonusVideo=createRewardVideo(undefined,'completion_bonus');
    private readonly interstitial=createInterstitialAd();
    private completedSinceInterstitial=0;
    private lastAdFinishedAt=Date.now();
    private frame!:Frame;
    private layout!:Node;
    private stationRoot?:Node;
    private hudRoot?:Node;
    private station?:StationView;
    private hud?:RescueHUD;
    private park?:ParkBook;
    private settingsLayer?:Node;
    private prior:State[]=[];
    private route:string[]=[];
    private hintedStates=new WeakSet<State>();
    private loading?:LoadingExperience;
    private cancelCampaignStatus?:()=>void;
    private hintSearch?:RouteSearch;
    private hintSearchResolve?:(value:HintResult|undefined)=>void;
    private foreground=true;
    private removeShareMenu?:()=>void;
    private removeHostLifecycle?:()=>void;
    private readonly onHostHide=()=>{this.foreground=false;adActivity.setForeground(false);};
    private readonly onHostShow=()=>{this.foreground=true;adActivity.setForeground(true);};
    private revision=0;
    private bonusRevision=0;
    private bonusPending=false;
    private pageReady=false;
    private pageGate?:()=>void;
    private storageWarning?:Node;
    private storageLabel?:Label;
    private loadTimer?:ReturnType<typeof setTimeout>;
    private readonly cueTimers=new Set<ReturnType<typeof setTimeout>>();
    private world?:WorldV4Game;
    private worldState?:WorldState;
    private worldStorage?:WorldStorage;
    private worldPuzzleLevel?:number;
    private worldFailure?:Node;
    private home?:Node;
    private pendingVisitor?:string;
    private sharePending=false;

    start():void {
        this.layout=layer(this.node,'RescueLayout',360,640);
        this.fitScreen();
        view.on('canvas-resize',this.fitScreen,this);
        this.bindHostLifecycle();
        void this.video.preload?.();
        void this.interstitial.preload();
        this.load();
    }

    /** Use the same native host as ads, including GameGlobal/lexical wx.
     * Bind before asynchronous startup so a hide during asset loading is kept.
     */
    private bindHostLifecycle():void {
        this.removeHostLifecycle?.();this.removeHostLifecycle=undefined;
        const host=getWeChatAdRuntime().platform as LifecycleHost|undefined;
        if(!host)return;
        host.onHide?.(this.onHostHide);host.onShow?.(this.onHostShow);
        this.removeHostLifecycle=()=>{
            host.offHide?.(this.onHostHide);host.offShow?.(this.onHostShow);
        };
    }

    private load():void {
        const revision=++this.revision;
        this.loading?.destroy();
        this.loading=new LoadingExperience(this.layout,{retry:()=>this.load()});
        this.loading.update({phase:'data',label:'正在打开归园手册'});
        modeHost()?.loadingStage?.('data');
        void preloadUIV61((done,total)=>{
            if(this.isValid&&revision===this.revision)this.loading?.update({phase:'data',label:'正在准备园区界面',ratio:done/total,detail:done+' / '+total});
        }).then(()=>{
            if(!this.isValid||revision!==this.revision)return;
            this.save=loadPark(this.missions);
            this.sound?.destroy();this.sound=new Soundscape(this.node,this.save.progress.soundOn,this.save.musicOn);
            this.worldStorage=new WorldStorage(sys.localStorage);this.worldState=this.worldStorage.load().state;
            this.removeShareMenu=installShareMenu();
            trackEvent('app_session',{phase:'start'});
            adActivity.setTutorialComplete(this.missions.slice(0,5).every(m=>this.save.progress.best[m.id]!==undefined));
            const mode=modeHost()?.startMode;
            if(mode==='world'||mode==='challenges'||mode==='story'||mode==='settings')this.chooseHomeMode(mode);
            else this.openHome();
        }).catch(error=>{
            if(!this.isValid||revision!==this.revision)return;
            console.error('界面资料读取失败',error);trackEvent('client_error',{phase:'startup',reason:'ui-assets'});
            this.loading?.update({phase:'error',label:'归园资料暂未准备好',error:'网络没有连接好。检查网络后重试，原有存档会保留。'});
            modeHost()?.gameReady?.();
        });
    }

    private closeLayer(node:Node|undefined):void {
        if(node?.isValid){node.removeFromParent();node.destroy();}
    }

    private fitScreen():void {
        fitViewport(this.layout);
        // A captured modal belongs to its original viewport; close it on resize
        // without touching the saved move or the running mission.
        if(this.settingsLayer){this.closeLayer(this.settingsLayer);this.settingsLayer=undefined;}
    }

    private persist():boolean {
        const saved=storePark(this.save);
        this.renderStorageNotice();
        return saved;
    }

    private renderStorageNotice():void {
        if(!this.hud)return;
        const notice=parkStorageNotice(this.save);
        if(!notice){
            this.closeLayer(this.storageWarning);this.storageWarning=undefined;this.storageLabel=undefined;
            return;
        }
        if(!this.storageWarning?.isValid){
            this.storageWarning=group(this.layout,'StorageWarning');
            const background=this.storageWarning.addComponent(Graphics);
            background.fillColor=new Color(255,240,205,247);
            background.roundRect(-164,178,328,43,5);background.fill();
            this.storageLabel=caption(this.storageWarning,'StorageNotice',notice,58,297,964,128,38,
                {color:'#743B21',bold:true});
            this.storageLabel.enableWrapText=true;
        }
        this.storageLabel!.string=notice;
    }

    private cancelBonus():void {this.bonusRevision++;this.bonusPending=false;this.bonusVideo.cancel();}

    private canClaimBonus(index:number):boolean {
        const mission=this.missions[index];
        return !!mission&&adActivity.getSnapshot().tutorialComplete&&this.bonusVideo.available&&!parkStorageNotice(this.save)
            &&this.save.progress.best[mission.id]!==undefined&&!this.save.bonusClaims.includes(mission.id);
    }

    /** 结算页与园区补领奖入口共用同一账本，避免两处重复领取。 */
    private async claimMissionBonus(index:number):Promise<string> {
        if(!Number.isInteger(index)||!this.missions[index])return '本关加成暂时不可用。';
        const id=this.missions[index].id;
        if(this.save.progress.best[id]===undefined)return '完成这一关后可领取额外金币。';
        if(this.save.bonusClaims.includes(id))return '本关额外金币已领取。';
        if(!this.canClaimBonus(index))return parkStorageNotice(this.save)||'视频暂时不可用，可继续游玩。';
        if(this.bonusPending)return '视频正在准备，请稍候。';
        this.bonusPending=true;
        const revision=this.revision,claim=++this.bonusRevision;
        let result:'completed'|'cancelled'|'unavailable'='unavailable';
        try {result=await this.bonusVideo.watch();}
        catch(error){console.warn('通关奖励视频暂时不可用',error);}
        finally {
            this.lastAdFinishedAt=Date.now();
            if(claim===this.bonusRevision)this.bonusPending=false;
        }
        if(!this.isValid||revision!==this.revision||claim!==this.bonusRevision)return '已取消本次视频，可继续游玩。';
        if(result==='cancelled')return '完整观看视频后可领取额外2金币，也可以直接继续下一关。';
        if(result!=='completed')return '视频暂时不可用，可继续游玩。';
        if(this.save.bonusClaims.includes(id))return '本关额外金币已领取。';
        this.save.bonusClaims.push(id);
        const saved=this.persist();recordAdReward('completion_bonus');this.sound.cue('success');
        return saved?'第 '+(index+1)+' 关额外2金币已领取。'
            :'额外2金币已加入本次进度，存档暂未写入，请勿关闭游戏。';
    }

    private async claimCompletionBonus():Promise<void> {
        const f=this.frame;
        if(!this.pageReady||this.settingsLayer||f.busy||f.adPending||f.state.status!=='won')return;
        if(!this.canClaimBonus(f.index)){
            this.frame={...f,message:parkStorageNotice(this.save)||(this.save.bonusClaims.includes(f.mission.level.id)
                ?'本关额外金币已领取。':'奖励视频暂时不可用，可以继续下一关。')};
            this.render();return;
        }
        const revision=this.revision;
        this.frame={...f,adPending:true,adPlacement:'completion_bonus',message:'完整观看视频后可领取额外2金币。'};
        this.hud?.render(this.frame);
        const message=await this.claimMissionBonus(f.index);
        if(!this.isValid||revision!==this.revision||this.frame.state!==f.state)return;
        this.frame={...this.frame,adPending:false,adPlacement:undefined,coins:wallet(this.save),message};
        this.render();
    }

    private clear():void {
        this.pageReady=false;this.pageGate?.();this.pageGate=undefined;
        this.loading?.destroy();this.loading=undefined;
        this.cancelCampaignStatus?.();this.cancelCampaignStatus=undefined;campaignRepository.cancelPending();
        this.hintSearch?.cancel();this.hintSearch=undefined;this.hintSearchResolve?.(undefined);this.hintSearchResolve=undefined;
        clearTimeout(this.loadTimer);this.loadTimer=undefined;
        for(const timer of this.cueTimers)clearTimeout(timer);
        this.cueTimers.clear();
        this.cancelBonus();
        this.video.cancel();this.interstitial.cancel();
        this.hintedStates=new WeakSet<State>();
        this.closeLayer(this.settingsLayer);this.settingsLayer=undefined;
        this.closeLayer(this.storageWarning);this.storageWarning=undefined;this.storageLabel=undefined;
        this.revision++; this.park?.destroy();this.park=undefined;
        this.world?.destroy();this.world=undefined;
        this.closeLayer(this.home);this.home=undefined;
        this.closeLayer(this.worldFailure);this.worldFailure=undefined;
        this.station?.destroy();this.station=undefined;
        this.hud?.destroy();this.hud=undefined;
        for(const n of [this.stationRoot,this.hudRoot]) if(n?.isValid){ n.removeFromParent();n.destroy(); }
        this.stationRoot=this.hudRoot=undefined;
    }

    /** The app opens on an explicit choice; no progress or story gate selects for the player. */
    private openHome(notice?:string):void {
        this.clear();this.worldPuzzleLevel=undefined;
        const page=this.home=group(this.layout,'ModeHome');
        const actions={world:()=>this.chooseHomeMode('world'),challenges:()=>this.chooseHomeMode('challenges'),
            story:()=>this.chooseHomeMode('story'),settings:()=>this.chooseHomeMode('settings')};
        const host=modeHost();
        // The web launcher already owns this visible menu and its artwork.
        // Native builds draw the same chooser without a second hidden asset load.
        if(host?.showHome){host.showHome(actions,parkStorageNotice(this.save)||notice);return;}
        drawModeHome(page,{completed:this.missions.filter(m=>this.save.progress.best[m.id]!==undefined).length,
            total:this.missions.length,notice:parkStorageNotice(this.save)||notice},actions);
        this.pageGate=guardPageAssets(page,()=>this.openHome(),{onReady:()=>{modeHost()?.loadingStage?.('ready');modeHost()?.gameReady?.();}});
    }

    private chooseHomeMode(mode:HomeMode):void {
        if(mode!=='world'&&mode!=='challenges'&&mode!=='story'&&mode!=='settings')return;
        this.sound.unlock();this.sound.cue('select');trackEvent('mode_enter',{mode,phase:'enter'});
        if(mode==='challenges')this.openPark('map');
        else this.openWorld(mode==='story'?'life':mode==='settings'?'settings':undefined);
    }

    /** Web and native menu actions share the same save guard. */
    private returnToModeHome():boolean {
        if(this.world){this.world.card('home.open');return !this.world;}
        if(!this.persist()){this.park?.refreshStorageNotice();return false;}
        this.openHome();return true;
    }

    private openPark(page:'home'|'map'='home'):void {
        this.worldPuzzleLevel=undefined;
        this.clear();
        modeHost()?.loadingStage?.('challenges');
        const revision=this.revision;
        let entrySettled=false;
        this.park=new ParkBook(this.layout,this.missions,this.save,{
            pageReady:()=>{
                if(entrySettled||!this.isValid||this.revision!==revision)return;
                entrySettled=true;
                modeHost()?.loadingStage?.('ready');
                modeHost()?.gameReady?.();
            },
            pageFailed:()=>{
                if(entrySettled||!this.isValid||this.revision!==revision)return;
                entrySettled=true;
                modeHost()?.gameFailed?.('关卡画面暂时没有准备好，请重新加载。');
            },
            play:i=>{this.sound.unlock();this.sound.cue('select');this.enter(i,true);},
            upgrade:i=>{
                const rank=this.save.gardens[i];
                if(rank>=0&&rank<COST.length&&wallet(this.save)>=COST[rank]){
                    this.save.gardens[i]++;this.persist();this.sound.cue('success');
                }
            },
            sound:()=>this.toggleSound(),
            music:()=>this.toggleMusic(),
            tap:()=>{this.sound.unlock();this.sound.cue('select');},
            cancelBonus:()=>this.cancelBonus(),
            storageNotice:()=>parkStorageNotice(this.save),
            world:()=>this.openWorld(),
            home:()=>this.returnToModeHome(),
            bonusLevel:()=>this.isValid&&revision===this.revision?this.missions.findIndex((_,index)=>this.canClaimBonus(index)):-1,
            bonus:async index=>{
                if(!this.isValid||revision!==this.revision)return '已离开本页面，可继续游玩。';
                return this.claimMissionBonus(index);
            },
        });
        if(page==='map')this.park.showChallenges();
        if(this.missions.some((_,index)=>this.canClaimBonus(index)))void this.bonusVideo.preload?.();
    }

    /** Reference meshes load only after choosing 3D; challenges do not depend on them. */
    private openWorld(initialPanel?:'life'|'settings'):void {
        // Retry a just-finished transport save before committing its world reward.
        // Park must be durable first because it also unlocks the next transport.
        const returning=this.worldPuzzleLevel;
        if(returning!==undefined&&this.persist())this.completeWorldRescue(returning);
        this.clear();this.worldPuzzleLevel=undefined;
        modeHost()?.loadingStage?.('world');
        if(!referenceAssetsReady()){
            const revision=this.revision;
            this.loading=new LoadingExperience(this.layout,{retry:()=>this.openWorld(initialPanel),cancel:()=>this.openHome()});
            this.loading.update({phase:'world',label:'正在准备你的动物园'});
            void preloadReferenceAssets((done,total)=>{
                if(this.isValid&&this.revision===revision){this.loading?.update({phase:'world',label:'正在准备园区与伙伴',ratio:done/total,detail:done+' / '+total});modeHost()?.loadingStage?.('world',{done,total});}
            }).then(()=>{if(this.isValid&&this.revision===revision)this.openWorld(initialPanel);})
            .catch(error=>{if(this.isValid&&this.revision===revision){
                console.error('3D美术加载失败',error);trackEvent('client_error',{phase:'world-load',reason:'assets'});
                this.loading?.update({phase:'error',label:'园区还没有准备好',error:'网络暂时中断。可以重试，已完成的任务不会重置。'});
                modeHost()?.gameReady?.();
            }});return;
        }
        if(!this.worldStorage){this.worldStorage=new WorldStorage(sys.localStorage);this.worldState=this.worldStorage.load().state;}
        try {
            this.world=new WorldV4Game(this.node.scene!,this.layout,{
                challenges:()=>this.openPark('map'),
                home:()=>this.openHome(),
                tap:()=>{this.sound.unlock();this.sound.cue('select');},success:()=>this.sound.cue('success'),
                sound:()=>this.toggleSound(),music:()=>this.toggleMusic(),
                soundOn:()=>this.save.progress.soundOn,musicOn:()=>this.save.musicOn,
                externalNotice:()=>parkStorageNotice(this.save),
                challengeCompleted:()=>Object.keys(this.save.progress.best).length,
                challengeDiaryFrame:()=>{
                    const item=cosmeticItem(this.save.cosmetics?.equippedByCategory.frame);
                    return item?{id:item.id,title:item.title,bodyColor:item.bodyColor,accentColor:item.accentColor,effect:item.effect}:undefined;
                },
            });
            // The homepage shortcuts enter the same live, saved game panels.
            // Opening a manual never performs its displayed task or advances it.
            if(initialPanel)this.world.openPanel(initialPanel);
            if(this.pendingVisitor){const species=this.pendingVisitor;this.pendingVisitor=undefined;this.world.view3d.showPuzzleVisitor(species);}
            modeHost()?.loadingStage?.('ready');
            modeHost()?.gameReady?.();
        }catch(error){
            console.error('3D家园启动失败',error);
            modeHost()?.gameFailed?.('动物园暂时未能启动，请重新加载。');
            const panel=this.worldFailure=layer(this.layout,'WorldStartupFailure',340,260);
            const g=panel.addComponent(Graphics);g.fillColor=new Color(255,246,223,255);g.roundRect(-170,-130,340,260,15);g.fill();
            const label=layer(panel,'ErrorText',300,160).addComponent(Label);
            label.string='3D家园暂时未能启动\n你可以先进入救援挑战，\n稍后再来探索家园。';label.fontSize=18;label.lineHeight=30;
            label.color=new Color(36,69,56,255);label.enableWrapText=true;
            const back=layer(panel,'OpenLegacyChallenges',270,45);back.setPosition(0,-88,0);
            const bg=back.addComponent(Graphics);bg.fillColor=new Color(56,106,76,255);bg.roundRect(-135,-22.5,270,45,9);bg.fill();
            back.addComponent(Button);const title=layer(back,'Title',260,40).addComponent(Label);
            title.string='进入救援挑战';title.fontSize=18;title.color=new Color(255,246,223,255);
            back.on(Button.EventType.CLICK,()=>this.openPark());
        }
    }

    private startWorldPuzzle(levelNumber:number):void {
        const index=levelNumber-1,mission=this.missions[index];
        if(!mission||!this.worldState||currentTask(this.worldState)?.levelNumber!==levelNumber)return;
        // An already solved legacy challenge satisfies its world transport task;
        // this preserves old progress and never pays the legacy first-clear again.
        if(this.save.progress.best[mission.id]!==undefined){
            if(this.persist()&&this.completeWorldRescue(levelNumber)){
                this.sound.cue('success');this.openWorld();
            }
            return;
        }
        this.worldPuzzleLevel=levelNumber;this.enter(index,true);
    }

    /** Called only after the corresponding legacy save has succeeded. */
    private completeWorldRescue(levelNumber:number):boolean {
        const mission=this.missions[levelNumber-1];
        if(!mission||!this.worldState||!this.worldStorage||
            this.save.progress.best[mission.id]===undefined)return false;
        const result=recordPuzzleWin(this.worldState,levelNumber);
        if(!result.ok)return false;
        this.worldState=result.state;this.worldStorage.save(result.state);
        return true;
    }

    update(dt:number):void {
        this.world?.update(dt);
        adActivity.tick(dt,{foreground:this.foreground,interactive:!!(this.world?.interactive||(this.pageReady&&!this.settingsLayer&&!this.frame?.busy&&!this.frame?.adPending&&this.frame?.state.status==='playing'))});
        if(this.world?.onboardingComplete)adActivity.setTutorialComplete(true);
        if(this.hintSearch){const result=this.hintSearch.advance(64);if(result){this.hintSearch=undefined;const resolve=this.hintSearchResolve;this.hintSearchResolve=undefined;resolve?.(result);}}
    }

    private toggleSound():void {
        this.save.progress={...this.save.progress,soundOn:!this.save.progress.soundOn};
        this.sound.soundOn=this.save.progress.soundOn;this.sound.unlock();this.sound.cue('select');this.persist();
        if(this.hud){this.frame={...this.frame,soundOn:this.sound.soundOn};this.hud.render(this.frame);}
    }

    private toggleMusic():void {
        this.save.musicOn=!this.save.musicOn;
        this.sound.musicOn=this.save.musicOn;this.sound.unlock();this.persist();
    }

    private openSettings():void {
        if(!this.pageReady || !this.hud || this.frame.busy || this.frame.adPending || this.settingsLayer)return;
        this.sound.unlock();this.sound.cue('select');
        const overlay=this.settingsLayer=group(this.layout,'RescueSettings');
        fullScreenBounds(overlay);
        overlay.addComponent(BlockInputEvents);
        drawChallengeSettings(overlay,{
            soundOn:()=>this.save.progress.soundOn,musicOn:()=>this.save.musicOn,
            saveReady:()=>!parkStorageNotice(this.save),sound:()=>this.toggleSound(),music:()=>this.toggleMusic(),
            close:()=>{this.closeLayer(overlay);this.settingsLayer=undefined;},
            chapters:()=>{this.closeLayer(overlay);this.settingsLayer=undefined;this.openPark('map');},
        });
    }

    private async shareChallenge():Promise<void>{
        if(this.sharePending||!this.hud||!this.pageReady||this.settingsLayer||this.frame.busy||this.frame.adPending||adActivity.getSnapshot().fullscreen||this.frame.state.status!=='won')return;
        const revision=this.revision,index=this.frame.index,state=this.frame.state;
        const current=()=>this.isValid&&revision===this.revision&&this.frame?.index===index&&this.frame.state===state&&!!this.hud&&this.pageReady&&!this.settingsLayer&&!this.frame.busy&&!this.frame.adPending&&!adActivity.getSnapshot().fullscreen;
        this.sharePending=true;
        try{
            const capture=await captureGameShare({mode:'challenge',level:index+1,isCurrent:current});
            if(!current())return;
            const result=await shareGame({mode:'challenge',level:index+1,capture});
            if(!current()||result==='cancelled')return;
            const message=result==='opened'?'已打开分享，请选择发送对象。':result==='downloaded'?'本关成绩图片已下载。':result==='unavailable'?'当前环境暂不支持生成分享图片。':'图片暂时未能生成，请稍后重试。';
            this.frame={...this.frame,message};this.hud?.render(this.frame);
        }finally{this.sharePending=false;}
    }

    private enter(index:number,resume=false):void {void this.loadMission(index,resume);}
    private async loadMission(index:number,resume=false):Promise<void> {
        if(!Number.isInteger(index)||index<0||!this.missions[index]||index>unlocked(this.missions,this.save))return;
        this.clear();const revision=this.revision,entry=this.missions[index];
        this.loading=new LoadingExperience(this.layout,{retry:()=>this.enter(index,resume),cancel:()=>this.openPark('map')});
        this.loading.update({phase:'bundle',label:'正在准备第 '+(index+1)+' 关'});
        this.cancelCampaignStatus=campaignRepository.subscribe(status=>{
            if(this.isValid&&revision===this.revision&&status.phase!=='cancelled')this.loading?.update({phase:status.phase,label:status.message||'正在准备转运站',ratio:status.ratio,detail:status.total?status.completed+' / '+status.total:undefined});
        });
        let mission:Mission;
        try{mission=await campaignRepository.load(index);}catch(error){
            if(!this.isValid||revision!==this.revision)return;
            console.error('章节加载失败',error);trackEvent('client_error',{phase:'chapter-load',levelIndex:index+1,reason:'asset'});
            this.loading?.update({phase:'error',label:'这一章暂未下载完成',error:'请检查网络后重试，其他关卡与成绩会保留。'});return;
        }
        if(!this.isValid||revision!==this.revision)return;
        this.cancelCampaignStatus?.();this.cancelCampaignStatus=undefined;this.loading?.destroy();this.loading=undefined;
        const level=mission.level;let state=rescueRules.initial(level);const bestSteps=entry.optimalSteps;
        this.prior=[];this.route=[];
        if(resume&&this.save.run?.mission===level.id){
            for(const id of this.save.run.route){
                const result=rescueRules.step(level,state,{type:'selectVehicle',vehicle:id});
                if(result.ok===false){this.route=[];this.prior=[];state=rescueRules.initial(level);break;}
                this.prior.push(state);this.route.push(id);state=result.state;
            }
        }
        const best=this.save.progress.best[level.id];
        this.frame={mission,state,index,total:this.missions.length,moves:this.route.length,busy:false,
            hintRequiresAd:this.save.freeHintUsed===true,hintUnlocked:false,adPending:false,message:'',bestSteps,
            stars:best===undefined?0:starsFor(best,bestSteps),coins:wallet(this.save),
            canUndo:this.route.length>0&&state.status!=='won',soundOn:this.sound.soundOn,returnToWorld:this.worldPuzzleLevel===index+1};
        this.attachPresentation();this.saveRun();this.render();
        trackEvent('level_result',{phase:'start',levelId:level.id,levelIndex:index+1});
        void this.video.preload?.();void this.interstitial.preload();
        if(index+1<this.missions.length)void campaignRepository.prefetch(index+1).catch(error=>{
            console.warn('下一章暂未预载，进入时可以重试',error);
            trackEvent('client_error',{phase:'chapter-prefetch',levelIndex:index+2,reason:'asset'});
        });
    }

    /** Rebuild views from the committed snapshot without replaying or saving a move. */
    private retryPresentation():void {
        if(!this.isValid||!this.hud)return;
        const cancelledSearch=!!this.hintSearch;
        this.hintSearch?.cancel();this.hintSearch=undefined;
        this.hintSearchResolve?.(undefined);this.hintSearchResolve=undefined;
        this.pageReady=false;this.pageGate?.();this.pageGate=undefined;
        this.video.cancel();this.interstitial.cancel();
        this.cancelBonus();
        if(this.frame.adPending)this.frame={...this.frame,adPending:false,adPlacement:undefined};
        if(cancelledSearch)this.frame={...this.frame,busy:false,message:'已保留当前局面，可以重新请求提示。'};
        this.revision++;
        this.attachPresentation();this.render();
    }

    private attachPresentation():void {
        this.station?.destroy();this.station=undefined;
        this.hud?.destroy();this.hud=undefined;
        this.closeLayer(this.stationRoot);this.closeLayer(this.hudRoot);
        this.closeLayer(this.storageWarning);this.storageWarning=undefined;this.storageLabel=undefined;
        this.stationRoot=layer(this.layout,'Station',360,640);
        this.hudRoot=layer(this.layout,'HUD',360,640);
        const index=this.frame.index;
        this.hud=new RescueHUD(this.hudRoot,{
            select:id=>{void this.select(id);},restart:()=>{if(this.pageReady&&!this.frame.busy&&!this.frame.adPending)this.enter(index);},
            next:()=>{void this.nextMission();},
            menu:()=>{if(this.pageReady&&!this.frame.busy&&!this.frame.adPending){this.sound.cue('select');if(this.worldPuzzleLevel!==undefined)this.openWorld();else this.openPark();}},
            settings:()=>this.openSettings(),mute:()=>{if(!this.frame.adPending)this.toggleSound();},undo:()=>this.undo(),hint:()=>{void this.hint();},
            bonus:()=>{void this.claimCompletionBonus();},
            share:()=>{void this.shareChallenge();},
            visitor:()=>{
                if(!this.pageReady||this.settingsLayer||this.frame.busy||this.frame.adPending||this.frame.state.status!=='won')return;
                this.pendingVisitor=this.frame.visitorSpecies;this.sound.cue('select');this.openWorld();
            },
        },collapsed=>{if(this.station&&this.frame){this.station.setReferenceBoard?.(this.frame.index,collapsed);this.station.render(this.frame);}});
        this.attachStation();
    }

    private attachStation():void {
        this.station?.destroy();
        const root=this.stationRoot!;
        for(const n of [...root.children]){n.removeFromParent();n.destroy();}
        this.station=new StationView(layer(root,'StationDrawing',360,640),id=>{void this.select(id);});
        this.station.setViewport(puzzleReferenceInsets(this.frame?.index<20));
        this.station.setReferenceBoard?.(this.frame.index,this.hud?.tutorialCollapsed||false);
        const slots=this.save.cosmetics?.equippedByCategory;
        const palette={vehicle:cosmeticItem(slots?.vehicle),platform:cosmeticItem(slots?.platform),cheer:cosmeticItem(slots?.cheer),frame:cosmeticItem(slots?.frame)};
        this.station.setCosmetics(palette);this.hud?.setCosmetics(palette);
    }

    private render():void {
        if(this.frame){
            const bonusAvailable=this.frame.state.status==='won'&&this.canClaimBonus(this.frame.index);
            const bonusClaimed=this.save.bonusClaims.includes(this.frame.mission.level.id);
            const hintUnlocked=this.hintedStates.has(this.frame.state);
            const hintRequiresAd=this.save.freeHintUsed===true&&!hintUnlocked;
            if(this.frame.bonusAvailable!==bonusAvailable||this.frame.bonusClaimed!==bonusClaimed
                ||this.frame.hintRequiresAd!==hintRequiresAd||this.frame.hintUnlocked!==hintUnlocked)
                this.frame={...this.frame,bonusAvailable,bonusClaimed,hintRequiresAd,hintUnlocked};
        }
        this.station?.render(this.frame);this.hud?.render(this.frame);this.renderStorageNotice();
        if(!this.hud)return;
        this.pageReady=false;
        const revision=this.revision;
        this.pageGate=guardPageAssets(this.layout,()=>this.retryPresentation(),{
            onReady:()=>{if(this.isValid&&revision===this.revision)this.pageReady=true;},
            exitLabel:this.worldPuzzleLevel!==undefined?'返回家园':'返回首页',
            onExit:()=>{
                if(!this.isValid||revision!==this.revision||!this.hud)return false;
                // Artwork failure may block the usual menu. Keep the committed
                // route durable before leaving, and never enable partial UI.
                if(!this.persist())return false;
                if(this.worldPuzzleLevel!==undefined)this.openWorld();else this.openHome();
                return true;
            },
        });
    }
    private saveRun():boolean {
        this.save.run=this.frame.state.status==='won'?null:{mission:this.frame.mission.level.id,route:[...this.route]};
        return this.persist();
    }

    /** 仅在通关后的“下一关”点击处尝试插屏；无广告时直接继续。 */
    private async nextMission():Promise<void> {
        const f=this.frame;
        if(!this.pageReady||this.settingsLayer||f.busy||f.adPending||f.state.status!=='won')return;
        const revision=this.revision;
        const eligible=this.worldPuzzleLevel===undefined&&this.interstitial.available
            &&adActivity.canShowInterstitial()
            &&!parkStorageNotice(this.save);
        if(eligible){
            this.frame={...f,adPending:true,adPlacement:'between_levels'};this.hud?.render(this.frame);
            this.completedSinceInterstitial=0;this.lastAdFinishedAt=Date.now();
            try{await this.interstitial.show();}catch(error){console.warn('插屏暂时不可用，继续下一关',error);}
            finally{this.lastAdFinishedAt=Date.now();}
            if(!this.isValid||revision!==this.revision)return;
            this.frame={...this.frame,adPending:false,adPlacement:undefined};
        }
        if(this.worldPuzzleLevel!==undefined)this.openWorld();
        else if(f.index+1<this.missions.length)this.enter(f.index+1);else this.openPark();
    }

    private async hint():Promise<void> {
        const f=this.frame;
        if(!this.pageReady||this.settingsLayer||f.busy||f.adPending||this.hintSearch||f.state.status==='won'||f.hintVehicle)return;
        const revision=this.revision;
        trackEvent('hint_request',{levelId:f.mission.level.id,phase:'search'});
        // Solve before offering an ad: a budget limit or unsolvable board never consumes a video.
        this.frame={...f,busy:true,message:'正在查看当前调度…'};this.hud?.render(this.frame);
        const result=await new Promise<HintResult|undefined>(resolve=>{
            this.hintSearchResolve=resolve;this.hintSearch=createRouteSearch(f.mission.level,f.state,{maxNodes:2000,contentHash:this.missions[f.index]?.contentHash});
        });
        if(!this.isValid||revision!==this.revision||this.frame.state!==f.state||!result)return;
        this.frame={...this.frame,busy:false};
        if(result.status!=='solved'||!result.route.length){
            const message=result.status==='budget-exceeded'?'建议撤回一步，回到安全局面。':result.status==='unsolvable'?'当前顺序无法完成，可以免费撤回再试。':'当前提示暂时不可用，请重试或免费撤回。';
            this.frame={...this.frame,message};this.render();return;
        }
        let rewarded=false;
        const alreadyUnlocked=this.hintedStates.has(f.state);
        if(!alreadyUnlocked&&this.save.freeHintUsed===true){
            this.frame={...this.frame,adPending:true,adPlacement:'hint',rejection:undefined,message:'完整观看可获得这一步提示；也可以直接返回继续思考。'};this.hud?.render(this.frame);
            let result:'completed'|'cancelled'|'unavailable'='unavailable';
            try{result=await this.video.watch();}catch(error){console.warn('提示广告暂时不可用',error);}
            if(!this.isValid||revision!==this.revision||this.frame.state!==f.state)return;
            this.frame={...this.frame,adPending:false,adPlacement:undefined};
            if(result!=='completed'){
                const message=result==='cancelled'?'看完广告才能获取新提示，也可免费撤回。'
                    :isWeChatAdRuntime()?'广告暂不可用，请稍后重试或免费撤回。'
                    :'无法播放微信广告，可继续思考或免费撤回。';
                this.frame={...this.frame,message};this.render();return;
            }
            rewarded=true;
        }else if(!alreadyUnlocked){
            // One free new hint belongs to the save, not a level/session/device
            // type. Commit it before revealing so retry/reload cannot renew it.
            const previous=this.save.freeHintUsed;
            this.save.freeHintUsed=true;
            if(!this.persist()){
                if(previous===undefined)delete this.save.freeHintUsed;else this.save.freeHintUsed=previous;
                this.frame={...this.frame,message:'存档未确认，请留在当前页稍后重试。'};
                this.render();return;
            }
        }
        this.hintedStates.add(f.state);const vehicle=result.route[0].vehicle,n=f.mission.level.vehicles.findIndex(v=>v.id===vehicle)+1;
        this.frame={...this.frame,hintVehicle:vehicle,rejection:undefined,message:'试试 '+n+' 号车，从队首先接。'};
        this.sound.cue('hint');this.render();if(rewarded)recordAdReward('hint');
    }

    private undo():void {
        const f=this.frame;
        if(!this.pageReady||this.settingsLayer||f.busy||f.adPending||f.state.status==='won'||!this.prior.length)return;
        const state=this.prior.pop()!;this.route.pop();
        this.frame={...f,state,hintVehicle:undefined,rejection:undefined,activeVehicle:undefined,reward:undefined,moves:this.route.length,canUndo:!!this.prior.length,message:'已撤回上一次调度。'};
        this.sound.cue('undo');this.saveRun();trackEvent('undo',{mode:'challenge',levelId:f.mission.level.id});this.render();
    }

    private playCues(events:readonly Event[],rev:number):void {
        this.sound.cue('select');
        const scheduled: Array<['door'|'board'|'depart'|'arrive',number]>=[['door',65],['board',145]];
        if(events.some(e=>e.type==='departed'))scheduled.push(['depart',330],['arrive',640]);
        for(const [cue,delay] of scheduled){
            const timer=setTimeout(()=>{
                this.cueTimers.delete(timer);
                if(this.isValid&&rev===this.revision)this.sound.cue(cue);
            },delay);
            this.cueTimers.add(timer);
        }
    }

    private async select(id:string):Promise<void> {
        const f=this.frame;
        if(!this.pageReady||!this.hud||this.settingsLayer||f.busy||f.adPending||f.state.status!=='playing')return;
        this.sound.unlock();trackEvent('meaningful_action',{mode:'challenge',action:'select-vehicle',levelId:f.mission.level.id});
        const result=rescueRules.step(f.mission.level,f.state,{type:'selectVehicle',vehicle:id});
        if(result.ok===false){
            let message=reasons[result.reason];
            if(result.reason==='gate'){
                const waiting=Array.from(new Set(result.gates.flatMap(gate=>Array.from(gate.requiresDeparted))))
                    .filter(vehicle=>f.state.vehicles.some(car=>car.id===vehicle&&car.node!==null))
                    .map(vehicle=>f.mission.level.vehicles.findIndex(car=>car.id===vehicle)+1).filter(n=>n>0).sort((a,b)=>a-b);
                if(waiting.length)message='先让'+waiting.join('、')+'号车'+(waiting.length>1?'全部':'')+'出站，打开这条通道。';
            }
            if(result.reason==='facility'){
                const animal=f.mission.level.animals.find(a=>a.id===f.state.queue[0]);
                const names:Record<string,string>={cold:'冷藏车',tall:'高顶车',water:'水槽车'};
                if(animal)message='队首动物需要'+animal.requiredFacilities.map(x=>names[x]||x).join('、')+'。';
            }
            if(result.reason==='capacity'){
                const head=f.mission.level.animals.find(a=>a.id===f.state.queue[0]);
                if(head)message='余座不足：队首'+(ANIMAL[head.species]||'动物')+'要 '+head.seats+' 座';
            }
            this.frame={...f,hintVehicle:undefined,rejection:{reason:result.reason,vehicle:id},message};
            this.sound.cue('reject');this.render();return;
        }
        this.prior.push(f.state);this.route.push(id);
        const state=result.state, rev=++this.revision, won=state.status==='won';
        const old=this.save.progress.coins;
        let visitorSpecies:string|undefined;
        if(won&&this.save.progress.best[f.mission.level.id]===undefined){const chapter=Math.floor(f.index/20);const previous=this.missions.slice(chapter*20,(chapter+1)*20).filter(m=>this.save.progress.best[m.id]!==undefined);visitorSpecies=f.mission.level.animals.map(a=>a.species).find(species=>!previous.some(m=>(m.collection[species]||0)>0));}
        if(won){
            this.save.progress=completeMission(this.save.progress,f.mission,this.route.length,f.bestSteps);
            if(this.worldPuzzleLevel===undefined)adActivity.recordIndependentWin(f.mission.level.id);
            adActivity.setTutorialComplete(this.missions.slice(0,5).every(m=>this.save.progress.best[m.id]!==undefined));
            trackEvent('level_result',{phase:'win',levelId:f.mission.level.id,levelIndex:f.index+1,count:this.route.length});
            if(this.canClaimBonus(f.index))void this.bonusVideo.preload?.();
        }
        const gained=this.save.progress.coins-old,arrivals=state.arrived.length-f.state.arrived.length;
        const message=won?(gained?'归园成功，获得 '+gained+' 枚建设金币。':'本关动物已全部入园。'):
            state.status==='stuck'?'余下车辆无法完成接送，可以撤回或重试。':
            arrivals?'已送达 '+arrivals+' 只动物。':'车还没坐满，稍后可以点它续装。';
        const next:Frame={...f,state,visitorSpecies,busy:true,activeVehicle:id,hintVehicle:undefined,rejection:undefined,reward:gained,moves:this.route.length,message,canUndo:!won,
            stars:won?starsFor(this.route.length,f.bestSteps):f.stars,coins:wallet(this.save)};
        this.frame=next;
        const saved=this.saveRun();
        if(saved&&won&&this.worldPuzzleLevel===f.index+1)this.completeWorldRescue(f.index+1);
        this.hud.render(next);this.playCues(result.events,rev);
        let expired=false,timer:ReturnType<typeof setTimeout>|undefined;
        try{
            await Promise.race([this.station!.play(f,next,result.events),new Promise<void>(resolve=>{
                timer=setTimeout(()=>{expired=true;resolve();},5000);
            })]);
        }catch(cause){expired=true;console.warn('按快照恢复车站',cause);}
        finally{
            clearTimeout(timer);
            if(this.isValid&&rev===this.revision){
                if(expired)this.attachStation();
                this.frame={...next,busy:false,activeVehicle:undefined,soundOn:this.sound.soundOn};this.render();
                if(won)this.sound.cue('success');
            }
        }
    }

    onDestroy():void {
        this.clear();this.sound?.destroy();this.video.destroy();this.bonusVideo.destroy();this.interstitial.destroy();
        this.removeShareMenu?.();this.removeHostLifecycle?.();this.removeHostLifecycle=undefined;
        releaseReferenceAssets();
        view.off('canvas-resize',this.fitScreen,this);
    }
}

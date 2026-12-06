import { Color, Graphics, Node } from 'cc';
import type { Mission } from '../contracts/Presentation';
import type { CampaignEntry } from '../contracts/Campaign';
import type { CosmeticCategory } from '../gameplay/core/CosmeticShopCore';
import { caption, group, guardPageAssets } from '../ui/LockedUI';
import { anchorBottom, refreshViewport, reserveFooter } from '../ui/Responsive';
import { ANIMAL, collection, COST, HABITATS, unlocked, wallet, equipParkCosmetic, purchaseAndEquipParkCosmetic, type ParkSave, type ParkCatalog } from './ParkSave';
import { drawCampaignPage, type CampaignView } from './CampaignPages';
import { drawHome } from './LockedHome';
import { CHAPTER_SIZE, normalizeChapter } from './Chapters';
import { drawMap } from './LockedMap';
import { drawHabitat, drawHabitats, type HabitatContext } from './LockedHabitat';
import { drawAudioSettings, drawGuide } from './LockedBook';

type Page = 'home'|'map'|'garden'|'guide'|'settings'|'habitat'|'chapters'|'collection'|'shop';
interface Actions {
    play(index:number):void;
    upgrade(index:number):void;
    sound():void;
    music():void;
    tap():void;
    bonusLevel():number;
    bonus(index:number):Promise<string>;
    cancelBonus():void;
    storageNotice():string;
    world?():void;
    home?():boolean|void;
    pageReady?():void;
    pageFailed?():void;
}

export class ParkBook {
    private surface?:Node;
    private content?:Node;
    private page:Page='home';
    private chapter:number;
    private habitat=0;
    private notice='';
    private bonusBusy=false;
    private claimRevision=0;
    private alive=true;
    private storageWarning?:Node;
    private readonly counts:Record<string,number>;
    private readonly nativeCampaign:boolean;
    private readonly campaignView:CampaignView={page:'chapters',chapter:0,collectionTab:'animals',category:'vehicle',selected:'forest-postman',ownedOnly:false,scroll:{},notice:''};

    constructor(private root:Node,private missions:ParkCatalog,private save:ParkSave,private actions:Actions) {
        this.counts=collection(missions,save);
        this.chapter=normalizeChapter(Math.floor(unlocked(missions,save)/CHAPTER_SIZE),missions.length);
        this.nativeCampaign=missions.length>0&&!('level' in missions[0]);
        this.campaignView.chapter=this.chapter;
        if(this.nativeCampaign)this.page='chapters';
        this.draw();
    }

    private navigate(page:Page):boolean|void {
        if(!this.alive)return false;
        if(page==='home'&&this.actions.home)return this.actions.home();
        if(this.page==='garden' && page!=='garden')this.cancelClaim();
        this.actions.tap();this.page=page;this.notice='';this.draw();
    }

    showChallenges():void {this.navigate(this.nativeCampaign?'chapters':'map');}
    refreshStorageNotice():void {this.drawStorageNotice();}

    private habitatContext():HabitatContext {
        return {
            save:this.save,counts:this.counts,notice:this.actions.storageNotice()||this.notice,bonusBusy:this.bonusBusy,bonusIndex:this.actions.bonusLevel(),
            home:()=>this.navigate('home'),list:()=>this.navigate('garden'),
            visit:i=>{this.habitat=i;this.navigate('habitat');},
            upgrade:i=>this.upgrade(i),bonus:i=>{void this.claim(i);},tap:()=>this.actions.tap(),
        };
    }

    private draw():void {
        if(!this.alive)return;
        this.disposePage();
        const surface=this.surface=group(this.root,'ParkBook');
        const p=this.content=group(surface,'ParkPage');
        const back=()=>this.navigate('home');
        if(this.nativeCampaign&&['home','chapters','map','collection','guide','shop'].includes(this.page)){
            this.campaignView.page=this.page==='home'?'chapters':this.page==='guide'?'collection':this.page as CampaignView['page'];
            this.campaignView.chapter=this.chapter;
            const signal=(run:()=>void)=>{void Promise.resolve().then(()=>{if(this.alive&&this.content===p&&p.isValid)run();});};
            drawCampaignPage(p,this.missions as readonly CampaignEntry[],this.save,this.campaignView,{
                update:patch=>{
                    if(!this.alive||this.content!==p)return;
                    this.actions.tap();Object.assign(this.campaignView,patch);this.chapter=this.campaignView.chapter;
                    this.page=this.campaignView.page;this.draw();
                },
                home:back,play:index=>this.actions.play(index),
                purchase:id=>this.purchaseCosmetic(id),equip:(id,category)=>this.equipCosmetic(id,category),
                ready:()=>signal(()=>this.actions.pageReady?.()),failed:()=>signal(()=>this.actions.pageFailed?.()),
            });
            this.drawStorageNotice();return;
        }
        // Mission[] remains a compatibility entry for legacy callers and fixtures.
        // Production 500-level pages above consume only CampaignEntry metadata.
        const legacy=this.missions as readonly Mission[];
        switch(this.page) {
        case 'home': {
            const current=unlocked(this.missions,this.save);
            const active=this.save.run ? legacy.findIndex(m=>m.level.id===this.save.run!.mission) : -1;
            const index=active>=0 && active<=current ? active : current;
            const done=legacy.filter(m=>this.save.progress.best[m.level.id]!==undefined).length;
            drawHome(p,{done,total:this.missions.length,target:index+1,title:this.missions[index].title,resume:active>=0||done>0,worldEntry:!!this.actions.world},{
                play:()=>this.actions.home?this.actions.home():this.actions.world?this.actions.world():this.actions.play(index),map:()=>this.navigate('map'),garden:()=>this.navigate('garden'),
                guide:()=>this.navigate('guide'),settings:()=>this.navigate('settings'),
            });break;
        }
        case 'map':
            drawMap(p,legacy,this.save,this.chapter,i=>{this.actions.tap();this.chapter=i;this.draw();},i=>this.actions.play(i),back);
            break;
        case 'garden':drawHabitats(p,this.habitatContext());break;
        case 'habitat':drawHabitat(p,this.habitat,this.habitatContext());break;
        case 'guide':drawGuide(p,this.counts,back);break;
        case 'settings':
            drawAudioSettings(p,{soundOn:()=>this.save.progress.soundOn,musicOn:()=>this.save.musicOn,
                sound:()=>{this.actions.sound();this.drawStorageNotice();},music:()=>{this.actions.music();this.drawStorageNotice();},back});break;
        }
        this.drawStorageNotice();
        // Cached artwork can settle synchronously during construction. Defer the
        // signal so a direct showChallenges() can replace the initial home first.
        const currentPage=(run:()=>void)=>{void Promise.resolve().then(()=>{
            if(this.alive&&this.content===p&&p.isValid)run();
        });};
        guardPageAssets(p,()=>this.draw(),{
            onReady:()=>currentPage(()=>this.actions.pageReady?.()),
            onFailure:()=>currentPage(()=>this.actions.pageFailed?.()),
            exitLabel:'返回首页',
            onExit:this.actions.home?()=>this.alive&&this.content===p?this.navigate('home'):false:undefined,
        });
    }

    private drawStorageNotice():void {
        if(this.storageWarning?.isValid){this.storageWarning.removeFromParent();this.storageWarning.destroy();}
        this.storageWarning=undefined;
        const notice=this.actions.storageNotice(),p=this.surface;
        if(!p?.isValid)return;
        // 警示使用独立的 36 逻辑像素区域，不遮住首页、章节或建设按钮。
        // 正常保存时不改变锁稿布局；异常时只等比缩放内容，不压扁画面。
        const scale=this.nativeCampaign?1:notice?604/640:1;
        if(this.content)reserveFooter(this.content,notice?36:0);
        this.content?.setScale(scale,scale,1);
        this.content?.setPosition(0,!this.nativeCampaign&&notice?18:0,0);
        refreshViewport();
        if(!notice)return;
        const panel=this.storageWarning=group(p,'StorageWarning');
        anchorBottom(panel);
        const g=panel.addComponent(Graphics);
        g.fillColor=new Color().fromHEX('#FFF3D9');
        g.roundRect(-174,-318,348,34,4);g.fill();
        const label=caption(panel,'StorageNotice',notice,42,1814,996,96,38,{color:'#7B321F',bold:true});
        label.enableWrapText=true;
    }

    private cancelClaim():void {
        this.claimRevision++;
        if(this.bonusBusy)this.actions.cancelBonus();
        this.bonusBusy=false;
    }

    private purchaseCosmetic(id:string):void {
        if(!this.alive||this.page!=='shop')return;
        this.actions.tap();
        const result=purchaseAndEquipParkCosmetic(this.save,id);
        this.campaignView.notice=this.actions.storageNotice()||(result.ok?'兑换成功，已使用':
            result.reason==='insufficient-coins'?'金币不足，通关或提升星级可获得':
            result.reason==='not-unlocked'?'继续完成关卡，即可兑换这款外观':
            result.reason==='already-owned'?'已拥有这款外观，可直接使用':'这款外观暂时无法兑换');
        this.draw();
    }

    private equipCosmetic(id:string|null,category:CosmeticCategory):void {
        if(!this.alive||this.page!=='shop')return;
        this.actions.tap();const result=equipParkCosmetic(this.save,id,category);
        this.campaignView.notice=this.actions.storageNotice()||(result.ok?(id?'已使用这款外观':'已恢复默认外观'):'先兑换这款外观，再选择使用');
        this.draw();
    }

    private upgrade(i:number):void {
        if(i!==this.habitat || this.page!=='habitat')return;
        const habitat=HABITATS[i],rank=this.save.gardens[i];
        if(rank>=COST.length)return;
        if(!habitat.species.some(id=>this.counts[id]>0))this.notice='先接一只这里的动物回家。';
        else if(wallet(this.save)<COST[rank])this.notice='金币不足，通关或提升星级可获得金币。';
        else {
            this.actions.upgrade(i);
            const species:readonly (typeof HABITATS)[number]['species'][number][]=habitat.species;
            const resident=species.find(id=>this.counts[id]>0);
            this.notice=this.actions.storageNotice() || (rank===0 && i===0 && resident ? '饮水点建成了，'+ANIMAL[resident]+'可以来喝水了' : habitat.works[rank]+'建成了！');
        }
        this.draw();
    }

    private async claim(i:number):Promise<void> {
        if(!this.alive || this.page!=='garden' || this.bonusBusy || i<0 || i!==this.actions.bonusLevel())return;
        const revision=++this.claimRevision;
        this.bonusBusy=true;this.draw();
        try {
            const notice=await this.actions.bonus(i);
            if(this.alive && revision===this.claimRevision)this.notice=this.actions.storageNotice()||notice;
        } catch {
            if(this.alive && revision===this.claimRevision)this.notice=this.actions.storageNotice()||'视频暂时不可用，可继续游玩。';
        } finally {
            if(this.alive && revision===this.claimRevision){
                this.bonusBusy=false;if(this.surface?.isValid && this.page==='garden')this.draw();
            }
        }
    }

    private disposePage():void {
        if(this.surface?.isValid){this.surface.removeFromParent();this.surface.destroy();}
        this.surface=undefined;
        this.content=undefined;
        this.storageWarning=undefined;
    }

    destroy():void {
        if(!this.alive)return;
        this.alive=false;this.cancelClaim();this.disposePage();
    }
}

import { EventTouch, Node, UITransform } from 'cc';
import { fullScreenBounds } from '../ui/Responsive';
import { createWorldRewardController } from '../platform/WorldRewards';
import type { WorldRewardController } from '../platform/WorldRewards';
import { WorldHUD } from './WorldHUD';
import type { WorldCard, WorldPanel } from './WorldHUD';
import { WorldView } from './view/WorldView';
import { WORLD_TARGETS } from './view/WorldNavigation';
import { acceptContract, build, canClaimAdBonus, cancelContract, claimAdBonus, currentTask,
    getContracts, getPendingAdBonuses, interact, isChapterComplete, petTitle, setCompanion,
    targetTitle, upgrade, WORLD_BUILDINGS, WORLD_CONTRACTS, WORLD_MODULES, WORLD_PETS, WORLD_TASKS } from './core/WorldCore';
import type { PetId, WorldResult, WorldState } from './core/WorldCore';
import type { WorldStorage } from './core/WorldStorage';

export interface WorldGameActions {
    changed(state:WorldState):void;
    puzzle(levelNumber:number):void;
    challenges():void;
    tap():void;
    success():void;
    sound():void;
    music():void;
    soundOn():boolean;
    musicOn():boolean;
    externalNotice?():string;
}

function dayKey():string {
    const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}

/** Joins the pure world model, real 3D scene, canvas controls, and optional ads. */
export class WorldGame {
    state:WorldState;
    readonly view3d:WorldView;
    readonly hud:WorldHUD;
    readonly inputRoot:Node;
    private readonly owner:Node;
    private panel:WorldPanel='none';
    private notice='';
    private noticeUntil=0;
    private clock=0;
    private elapsed=0;
    private alive=true;
    private revision=0;
    private touchStart?:{x:number;y:number};
    private touchLast?:{x:number;y:number};
    private dragged=false;
    private pendingPanel:WorldPanel='none';
    private readonly ads:WorldRewardController;

    constructor(scene:Node,parent:Node,state:WorldState,private readonly storage:WorldStorage,private readonly actions:WorldGameActions){
        this.state=state;
        this.ads=createWorldRewardController({isEligible:id=>canClaimAdBonus(this.state,id)});
        const owner=this.owner=new Node('WorldSession');owner.layer=parent.layer;
        let createdView:WorldView|undefined,createdHud:WorldHUD|undefined;
        try {
        parent.addChild(owner);owner.addComponent(UITransform).setContentSize(360,640);
        this.view3d=createdView=new WorldView(scene,{onArrived:()=>{
            if(!this.alive)return;
            if(this.pendingPanel!=='none'){
                const p=this.pendingPanel;this.pendingPanel='none';this.openPanel(p);
            }else this.refreshAction();
        }});
        this.inputRoot=new Node('WorldTouchSurface');this.inputRoot.layer=owner.layer;
        owner.addChild(this.inputRoot);this.inputRoot.addComponent(UITransform).setContentSize(360,640);fullScreenBounds(this.inputRoot);
        this.inputRoot.on(Node.EventType.TOUCH_START,this.onTouchStart,this);
        this.inputRoot.on(Node.EventType.TOUCH_MOVE,this.onTouchMove,this);
        this.inputRoot.on(Node.EventType.TOUCH_END,this.onTouchEnd,this);
        this.inputRoot.on(Node.EventType.TOUCH_CANCEL,this.onTouchCancel,this);
        this.hud=createdHud=new WorldHUD(owner,{
            primary:()=>this.primary(),guide:()=>this.guide(),panel:p=>this.openPanel(p),
            card:id=>this.card(id),challenges:()=>{this.cancelAds();this.actions.challenges();},
            sound:()=>{this.actions.sound();this.render();},music:()=>{this.actions.music();this.render();},
            camera:()=>{this.view3d.resetCamera();this.tell('视角已回正。');},tap:()=>this.actions.tap(),
        });
        this.synchronize();
        this.tell(this.storageNotice() || (currentTask(state)?.description || '伙伴们都已安家，领取一项巡护委托，继续建设营地。'));
        }catch(error){
            this.alive=false;this.ads.destroy();
            createdHud?.destroy();createdView?.destroy();
            if(owner.isValid){owner.removeFromParent();owner.destroy();}
            throw error;
        }
    }

    private onTouchStart(event:EventTouch):void {
        if(this.panel!=='none'||!this.alive||this.ads.busy)return;
        const p=event.getLocation();this.touchStart={x:p.x,y:p.y};this.touchLast={x:p.x,y:p.y};this.dragged=false;
    }
    private onTouchMove(event:EventTouch):void {
        if(!this.touchStart||this.panel!=='none')return;
        const p=event.getLocation(),dx=p.x-this.touchStart.x,dy=p.y-this.touchStart.y;
        if(Math.hypot(dx,dy)>10)this.dragged=true;
        if(this.dragged&&this.touchLast)this.view3d.rotateCamera((p.x-this.touchLast.x)*.22);
        this.touchLast={x:p.x,y:p.y};
    }
    private onTouchEnd(event:EventTouch):void {
        if(this.touchStart&&!this.dragged&&this.panel==='none'&&!this.ads.busy){
            const p=event.getLocation(),point=this.view3d.pointFromScreen(p.x,p.y);
            if(point){
                this.pendingPanel='none';
                if(!this.view3d.moveToPoint(point.x,point.z))this.tell('这里暂时无法到达，可以沿小路前进。');
            }
        }
        this.onTouchCancel();
    }
    private onTouchCancel():void {this.touchStart=undefined;this.touchLast=undefined;this.dragged=false;}

    update(dt:number):void {
        if(!this.alive)return;
        const step=Math.min(.1,Math.max(0,dt));this.clock+=step;
        if(this.panel==='none'&&!this.ads.busy)this.view3d.update(step);
        this.elapsed+=step;
        if(this.elapsed>=.2){this.elapsed=0;this.refreshAction();}
    }

    private objective():string {
        const task=currentTask(this.state);if(task)return task.targetId;
        const active=this.state.contracts.active;
        if(active){const definition=WORLD_CONTRACTS.find(c=>c.id===active.id);return definition?.steps[active.step]||'board';}
        return 'board';
    }
    private near(id:string):boolean {
        const target=this.view3d.getTarget(id);return !!target&&this.view3d.distanceToTarget(id)<=Math.max(1.8,target.radius+.5);
    }
    private currentInteractTarget():string|null {
        const goal=this.objective();if(this.near(goal))return goal;
        const choices=WORLD_TARGETS.filter(t=>this.near(t.id)).sort((a,b)=>this.view3d.distanceToTarget(a.id)-this.view3d.distanceToTarget(b.id));
        return choices[0]?.id||null;
    }
    private actionText():string {
        const target=this.currentInteractTarget(),task=currentTask(this.state);
        if(target){
            if(task?.targetId===target){
                if(task.kind==='build'){
                    const definition=WORLD_BUILDINGS.find(b=>b.id===task.buildingId)!;
                    return '建造'+definition.title+' · '+definition.costs[0].coins+'金币';
                }
                if(task.kind==='upgrade')return '打开车库 · 安装新装备';
                if(task.kind==='puzzle')return '安排救援 · 接它回家';
                return '与'+targetTitle(target)+'互动';
            }
            const home=WORLD_BUILDINGS.find(b=>b.id===target);
            if(home&&isChapterComplete(this.state)&&!this.state.contracts.active){
                const cost=home.costs[this.state.buildings[home.id]];
                return cost?'升级'+home.title+' · '+cost.coins+'金币 / '+cost.parts+'零件':home.title+' · 已建成最高等级';
            }
            return '与'+targetTitle(target)+'互动';
        }
        return '前往'+targetTitle(this.objective())+' · '+Math.ceil(this.view3d.distanceToTarget(this.objective()))+'米';
    }
    private refreshAction():void {
        this.hud.updateAction(this.actionText());
        const notice=this.storageNotice()||(this.clock<this.noticeUntil?this.notice:'');
        this.hud.updateNotice(notice || ('同行伙伴 · '+(this.state.companion?petTitle(this.state.companion):'暂未结伴')+'    点击地面移动'));
    }
    private tell(message:string):void {this.notice=message;this.noticeUntil=this.clock+7;this.render();}
    private storageNotice():string {return this.actions.externalNotice?.()||this.storage.notice();}

    private apply(result:WorldResult):void {
        if(!this.alive)return;
        this.state=result.state;
        if(result.ok){
            this.storage.save(this.state);this.actions.changed(this.state);
            if(result.completedTaskId||result.completedContractId)this.actions.success();
        }
        this.synchronize();this.tell(this.storageNotice()||result.message);
        if(result.puzzleLevel){
            this.cancelAds();this.actions.puzzle(result.puzzleLevel);
        }
    }
    private synchronize():void {
        this.view3d.setProgress({
            rescuedPets:WORLD_PETS.filter(p=>this.state.pets[p.id]).map(p=>p.id),
            companion:this.state.companion,
            vehicleModules:WORLD_MODULES.filter(m=>this.state.modules[m.id]>0).map(m=>m.id),
            builtHomes:WORLD_BUILDINGS.filter(b=>this.state.buildings[b.id]>0).map(b=>b.id),
            homeLevels:{...this.state.buildings},
            treeCleared:this.state.completedTasks.includes('clear-fallen-tree'),bridgeRepaired:this.state.buildings.bridge>0,
        });
        this.view3d.setObjectiveTarget(this.objective());
    }
    primary():void {
        if(this.panel!=='none'||this.ads.busy)return;
        const target=this.currentInteractTarget();if(!target){this.guide();return;}
        const task=currentTask(this.state);
        if(task?.targetId===target&&task.kind==='build'){
            if(task.requiredCompanion&&this.state.companion!==task.requiredCompanion){
                this.openPanel('pets');this.tell('这次需要'+petTitle(task.requiredCompanion)+'帮忙，先选择它同行。');return;
            }
            this.apply(build(this.state,task.buildingId!));return;
        }
        if(task?.targetId===target&&task.kind==='upgrade'){this.openPanel('garage');return;}
        if(target==='garage'&&task?.targetId!==target){this.openPanel('garage');return;}
        if(target==='board'&&!this.state.contracts.active){this.openPanel('contracts');return;}
        const home=WORLD_BUILDINGS.find(b=>b.id===target);
        if(home&&isChapterComplete(this.state)&&!this.state.contracts.active){this.apply(build(this.state,home.id));return;}
        this.apply(interact(this.state,target));
    }
    guide():void {
        this.openPanel('none');this.pendingPanel='none';
        if(!this.view3d.moveToTarget(this.objective()))this.tell('这条路线还未打开，先完成当前的车辆改装或修复任务。');
        else this.tell('正在前往'+targetTitle(this.objective())+'，到达后点击互动按钮。');
    }
    private openPanel(panel:WorldPanel):void {
        if(!this.alive)return;
        if(this.panel==='rewards'&&panel!=='rewards')this.cancelAds();
        this.onTouchCancel();this.panel=panel;this.render();
    }
    private card(id:string):void {
        if(this.ads.busy)return;
        if(this.panel==='garage'){
            if(!this.near('garage')){this.openPanel('none');this.pendingPanel='garage';
                this.view3d.moveToTarget('garage');this.tell('先到车库，把新装备装上救援车。');return;}
            const result=upgrade(this.state,id);if(result.ok)this.panel='none';this.apply(result);
        }else if(this.panel==='pets'){
            this.panel='none';this.apply(setCompanion(this.state,id as PetId));
        }else if(this.panel==='contracts'){
            if(id==='cancel-contract'){this.apply(cancelContract(this.state));return;}
            if(this.state.contracts.active){this.guide();return;}
            const result=acceptContract(this.state,id,dayKey());if(result.ok)this.panel='none';this.apply(result);
        }else if(this.panel==='rewards')void this.watchBonus(id);
    }
    private cancelAds():void {this.revision++;this.ads.cancel();}
    private async watchBonus(sourceId:string):Promise<void> {
        if(!this.alive||this.panel!=='rewards'||!this.ads.canWatch(sourceId))return;
        const revision=this.revision;
        this.tell('视频正在准备，完成后领取这份额外补给。');
        const result=await this.ads.watchBonus(sourceId);
        if(!this.alive||revision!==this.revision||this.panel!=='rewards')return;
        if(result.status==='completed')this.apply(claimAdBonus(this.state,result.sourceId));
        else this.tell(result.status==='cancelled'?'已关闭视频，原任务奖励仍然保留。':'视频暂时不可用，可以继续探索。');
    }
    private cards():WorldCard[] {
        if(this.panel==='garage')return WORLD_MODULES.map(m=>{
            const installed=this.state.modules[m.id]>0,known=this.state.blueprints.includes(m.id),task=currentTask(this.state);
            return {id:m.id,title:m.title,description:m.description,footnote:installed?'已安装':known?m.cost.coins+'金币  /  '+m.cost.parts+'零件':'完成主线获得图纸',
                action:installed?'已安装':known?'安装':'待解锁',enabled:!installed&&known&&task?.moduleId===m.id,
                selected:installed};
        });
        if(this.panel==='pets')return WORLD_PETS.map(p=>({id:p.id,title:p.title,description:p.ability,
            footnote:this.state.pets[p.id]?'已经接回家':'继续救援，与它相遇',action:this.state.companion===p.id?'同行中':this.state.pets[p.id]?'一起走':'待救援',
            enabled:this.state.pets[p.id]&&this.state.companion!==p.id,selected:this.state.companion===p.id}));
        if(this.panel==='rewards')return getPendingAdBonuses(this.state).slice(-3).reverse().map(b=>({
            id:b.id,title:b.title,description:'自愿观看视频，额外领取普通物资。',footnote:'+'+b.coins+'金币  +'+b.parts+'零件',action:this.ads.busy?'准备中':'看视频',
            enabled:this.ads.canWatch(b.id),
        }));
        if(this.panel==='contracts'){
            const active=this.state.contracts.active;
            if(active){const c=WORLD_CONTRACTS.find(c=>c.id===active.id)!;return [
                {id:c.id,title:c.title,description:'下一站：'+targetTitle(c.steps[active.step]),footnote:'同行需要'+petTitle(c.requiredCompanion)+' · '+active.step+'/'+c.steps.length,action:'去目标',enabled:true},
                {id:'cancel-contract',title:'调整巡护计划',description:'可以取消当前委托，重新选择路线。',footnote:'取消不会扣除金币或零件',action:'取消',enabled:true},
            ];}
            return getContracts(this.state).map(c=>({id:c.id,title:c.title,description:c.description,footnote:'+'+c.reward.coins+'金币 / +'+c.reward.parts+'零件',action:'接取',enabled:true}));
        }
        return [];
    }
    private render():void {
        if(!this.hud||!this.alive)return;
        const task=currentTask(this.state),active=this.state.contracts.active;
        const contract=active?WORLD_CONTRACTS.find(c=>c.id===active.id):undefined;
        const title=task?.title||contract?.title||'伙伴们都有家了';
        const description=task?.description||(contract&&active?'带上'+petTitle(contract.requiredCompanion)+'，前往'+targetTitle(contract.steps[active.step])+'。':'领取巡护委托、升级动物住处，或挑战更多运输关卡。');
        const descriptions:Record<string,string>={garage:'图纸来自救援任务。改装让你能处理新的道路与救援情况。',pets:'每位伙伴都有自己的本领，选择一位陪你探索。',
            contracts:isChapterComplete(this.state)?'每日最多6份巡护报酬。今天已完成 '+(this.state.contracts.dayKey===dayKey()?this.state.contracts.completedToday:0)+' 份。':'让三位伙伴都住进营地后，巡护委托会在这里开放。',
            rewards:'任务奖励已经发放，这里是可自行选择的额外补给。',settings:'随时调整音乐和音效。',none:''};
        this.hud.render({coins:this.state.coins,parts:this.state.parts,progress:task?'第一章 '+(this.state.completedTasks.length+1)+'/'+WORLD_TASKS.length:'第一章已完成',
            taskTitle:title,taskDescription:description,companion:this.state.companion?petTitle(this.state.companion):'暂未结伴',
            action:this.actionText(),notice:this.storageNotice()||(this.clock<this.noticeUntil?this.notice:''),panel:this.panel,cards:this.cards(),
            panelDescription:descriptions[this.panel],rewardsAvailable:this.ads.available&&getPendingAdBonuses(this.state).length>0,
            soundOn:this.actions.soundOn(),musicOn:this.actions.musicOn()});
    }
    destroy():void {
        if(!this.alive)return;this.alive=false;this.cancelAds();this.ads.destroy();
        this.hud.destroy();this.view3d.destroy();
        if(this.owner.isValid){this.owner.removeFromParent();this.owner.destroy();}
    }
}

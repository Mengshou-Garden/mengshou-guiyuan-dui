import { createLifeState, getLifeObjective, reduceLife, type LifeAction, type LifeState } from './LifeCore';
import { LIFE_CHAPTERS, LIFE_ITEMS, LIFE_BUILDINGS, LIFE_ANIMALS, LIFE_SIDE_QUESTS, LIFE_BUSINESS_EVENTS, type LifeCareKind } from './LifeContent';
import { getLifeTarget } from './LifeLocations';
import { getResolvedLifeTargets, resolveLifeTarget, getLifeLandmarks } from './LifeServicePoints';
import { getLifeNpcVisits, getLifeSceneFacts } from './LifeNpcState';
import { trackEvent } from '../../platform/LocalAnalytics';
import type { HarvestDestination } from './LifeV61State';
import type { V4State } from '../v4/WorldV4Core';
import type { WorldV4View } from '../v4/WorldV4View';
import type { WorldV4HUDFrame, WorldV4Panel, WorldV4Action } from '../v4/WorldV4HUD';

export interface LifeHost {
    state(): V4State;
    replace(state: V4State): void;
    view(): WorldV4View;
    panel(): WorldV4Panel;
    open(panel: WorldV4Panel): void;
    persist(): boolean;
    sync(): void;
    tell(message: string): void;
    animate(verb: string, targetId: string): void;
    success(): void;
}

const a = (id: string, label: string, enabled = true, tone: WorldV4Action['tone'] = 'primary'): WorldV4Action => ({ id, label, enabled, tone });
const LIFE_PANELS: WorldV4Panel[] = ['life', 'care', 'shop', 'homestead', 'business', 'journal', 'farm', 'inventory', 'dialogue', 'npcs', 'animal', 'placement', 'harvest'];
const HEALTH: Record<string, string> = { unknown: '待检查', sick: '需要照护', recovering: '康复观察', healthy: '健康' };
const GROWTH: Record<string, string> = { young: '幼年', growing: '成长中', grown: '已长大' };

export function lifeItemUseTarget(life:LifeState,id:string):string {
    if(id==='medicine'||id==='bedding')return 'life-ward';
    const animal=LIFE_ANIMALS.find(a=>a.foodItem===id);if(animal)return life.animals[animal.id].locationId;
    if(['seeds','vegetables'].includes(id))return 'life-garden';
    if(id==='water')return life.animals.penguin.rescued?'life-pool':'life-garden';
    if(id==='visitor-kit')return 'life-gate';
    const objective=getLifeObjective(life);if(objective?.step.operation.type==='build')return objective.step.targetId;
    return id==='filter'?'life-pool':'life-warmhouse';
}
export const LIFE_ACTIVITY_LABELS:Record<string,string>={welcome:'在园区门口迎接你', 'rail-check':'扶着栏杆查看木桥','bell-touch':'轻拨门廊的旧铃铛','cabinet-view':'看看纪念柜中的旧物','care-chart':'更新今天的照护记录','water-check':'在水岸蹲下巡诊','push-cart':'推着小车经过缓坡桥','carry-planks':'扛着木板经过直桥',measure:'比划地基与入口方向',hammer:'敲击验收已经完工的房屋','stock-shelf':'整理货架和新收的青菜','debt-board':'整理应急护理记账牌','track-check':'沿着足迹蹲下查看','fence-work':'在围栏边检查与清洁','farm-work':'到菜畦帮忙照料','water-plot':'给二号菜畦浇水','ripe-wave':'在田埂招手提醒采收'};

/** The native Cocos UI and the world both use the same immutable life rules.
 * Moving to a place never performs the interaction or spends a resource. */
export class LifeSession {
    private selectedShop = 'all';
    private selectedAnimal = 'rabbit';
    private selectedItem = 'medicine';
    private selectedNpc = 'zhou';
    private selectedBuilding = 'warmhouse';
    private previewChoice:'sheltered'|'near-care'='sheltered';
    private selectedBundle:0|1=0;
    private beddingSelected=false;
    private contextualTarget='';
    private selectedSide='';
    private sideChoice='';
    get selectedBedItem():boolean{return this.beddingSelected;}
    get currentBundle():0|1{return this.selectedBundle;}
    get tutorialComplete():boolean{return this.life.completedSteps.includes('life-15-feed');}
    get currentLife(){return this.life;}
    constructor(private readonly host: LifeHost) {}

    private get state() { return this.host.state(); }
    private get life() { return this.state.life || createLifeState(); }
    objective() { return getLifeObjective(this.life); }
    active(): boolean { return this.state.activity !== 'rescue'; }
    private near(targetId: string): boolean { return this.host.view().distanceToTarget(targetId) <= 4.2; }

    guide(targetId?: string): void {
        const id = targetId || this.objective()?.step.targetId;
        if (!id) { this.host.open('business'); return; }
        if (!resolveLifeTarget(this.life,id)) { this.host.tell('没有找到这个地点。请从地图重新选择。'); return; }
        this.host.open('none');
        const view = this.host.view();
        if (view.distanceToTarget(id) > 24 && !view.driving && this.state.rope.state === 'unattached') {
            const p = view.playerPosition, car = view.vehiclePosition;
            if (Math.hypot(p.x - car.x, p.z - car.z) <= 5) view.setDriving(true);
        }
        if (!view.moveToTarget(id)) this.host.tell('这条路暂时走不通，试着先下车，沿小路靠近。');
    }

    primary(): void {
        const o=this.objective();
        if(!o){this.host.open('business');return;}
        const v=this.life.v61;
        this.selectedSide='';this.sideChoice='';
        if(v?.firstHarvest.status==='picked'){if(!this.near('life-garden'))this.guide('life-garden');else this.host.open('harvest');return;}
        if(o.step.id==='life-09-observe'&&v?.tutorial.mode==='new'){
            if(v.tutorial.servicePhase==='camp'){this.perform({type:'tutorial',event:'shuttle'},'life-ward','interact',true);return;}
            if(v.tutorial.clearGround<2){this.perform({type:'tutorial',event:'clear-ground'},'life-warmhouse','repair',true);return;}
        }
        if(!this.near(o.step.targetId)){this.guide();return;}
        if(this.host.view().driving&&!this.host.view().setDriving(false)){this.host.tell('先停在开阔处再下车。');return;}
        if(o.step.id==='life-11-floor'){this.host.view().previewLifeHouse(this.previewChoice);this.host.open('placement');return;}
        if(o.step.operation.type==='harvest'&&v&&v.firstHarvest.status!=='legacy'&&v.firstHarvest.status!=='confirmed'){this.host.open('harvest');return;}
        if(o.step.id==='life-15-feed'){this.perform({type:'step',stepId:o.step.id},o.step.targetId,'feed',true);return;}
        this.host.open('dialogue');
    }

    /** Selected inventory is consumed only by a deliberate tap on the actual bed. */
    interactTarget(targetId:string):void{
        this.contextualTarget=targetId;
        const o=this.objective();
        if(this.beddingSelected&&targetId==='life-ward'){
            if(o?.step.id==='life-06-ward')this.perform({type:'step',stepId:o.step.id},targetId,'repair',true);return;
        }
        if(o?.step.targetId===targetId){this.primary();return;}
        const careSite=['life-clinic','life-ward','life-home','life-orchard','life-pool'].includes(targetId);
        const residents=careSite?LIFE_ANIMALS.filter(d=>this.life.animals[d.id].rescued&&this.life.animals[d.id].locationId===targetId):[];
        if(residents.length===1){this.selectedAnimal=residents[0].id;this.host.open('animal');return;}
        if(residents.length>1){if(!residents.some(d=>d.id===this.selectedAnimal))this.selectedAnimal=residents[0].id;this.host.open('care');return;}
        if(['life-pharmacy','life-builder','life-market'].includes(targetId)){this.selectedShop=targetId;this.host.open('shop');}
        else if(targetId==='life-garden'||targetId==='life-water')this.host.open('farm');
        else if(['life-ledger','life-gate','life-visitors','life-staff'].includes(targetId))this.host.open('business');
        else if(LIFE_BUILDINGS.some(b=>b.targetId===targetId))this.host.open('homestead');
        else this.host.open('care');
    }
    npc(npcId:string):void{this.selectedNpc=npcId;const visit=getLifeNpcVisits(this.life).find(v=>v.id===npcId),o=this.objective();
        if(visit&&o&&o.step.npc.includes(visit.name)&&this.near(o.step.targetId)){this.primary();return;}this.host.open('npcs');}
    placeHarvest(destination:HarvestDestination):void{
        if(this.perform({type:'first-harvest',kind:'place',bundle:this.selectedBundle,destination},'life-garden','inspect')){
            this.selectedBundle=this.selectedBundle===0?1:0;this.host.sync();
        }
    }
    discover():void{
        const result=reduceLife(this.life,{type:'discover'},{position:this.host.view().playerPosition,driving:this.host.view().driving},this.state);
        if(result.ok){this.host.replace({...this.state,life:result.life,coins:result.coins,parts:result.parts});this.host.persist();this.host.sync();}
    }
    private perform(input: LifeAction, targetId: string, verb = 'inspect', close = false): boolean {
        const presentationOnly=input.type==='tutorial'&&input.event==='skip-hints';
        if (!presentationOnly && input.type!=='travel' && !this.near(targetId)) { this.guide(targetId); return false; }
        const view = this.host.view();
        if (!presentationOnly && view.driving && !view.setDriving(false)) { this.host.tell('先把救援车停到安全位置，再下车操作。'); return false; }
        const state = this.state;
        const result = reduceLife(this.life, input, { position: view.playerPosition, driving: view.driving, travelBlocked:state.rope.state!=='unattached'||(state.mission?.cargo?.normalPassengers||0)>0||(state.mission?.cargo?.coldPassengers||0)>0 }, { coins: state.coins, parts: state.parts });
        if (!result.ok) { this.host.tell(result.message); return false; }
        this.host.replace({ ...state, life: result.life, coins: result.coins, parts: result.parts });
        if(result.relocation){
            this.host.sync();
            if(!view.applyLifeRelocation(result.relocation)){this.host.replace(state);this.host.sync();this.host.tell('这个接驳点暂时无法安全到达，资源与进度已保留。');return false;}
        }
        // Walking toward a bed is not a completed placement. Keep the selected
        // material through navigation and rejected attempts, clearing it only
        // once the authoritative construction state says the bed is ready.
        if(result.life.buildings.ward.complete)this.beddingSelected=false;
        const saved = this.host.persist();
        if(!presentationOnly)trackEvent('meaningful_action',{mode:'world',action:input.type,taskId:this.objective()?.step.id||'free'});
        if(input.type==='step')trackEvent('tutorial_step',{mode:'world',taskId:input.stepId,result:'completed'});
        if(input.type==='side'&&input.choice)trackEvent('story_choice',{mode:'world',taskId:input.questId,choice:input.choice});
        if (close) this.host.open('none');
        this.host.sync();
        this.host.tell(saved ? result.message : `${result.message} 本次还未保存，请重试保存。`);
        if(!presentationOnly&&!result.relocation&&input.type!=='first-harvest'&&input.type!=='discover')this.host.animate(verb,targetId);
        this.host.success();
        return true;
    }

    card(id: string): boolean {
        if (!id.startsWith('life:')) return false;
        const [, kind, key, option] = id.split(':');
        if(kind==='skip-hints'){this.perform({type:'tutorial',event:'skip-hints'},'life-arrival');return true;}
        if(kind==='animal'){if(LIFE_ANIMALS.some(a=>a.id===key)){this.selectedAnimal=key;this.host.open('animal');}return true;}
        if(kind==='item'){this.selectedItem=key;this.host.open('inventory');return true;}
        if(kind==='npc'){this.npc(key);return true;}
        if(kind==='npc-guide'){const npc=getLifeNpcVisits(this.life).find(n=>n.id===key);if(npc)this.guide(npc.targetId);return true;}
        if(kind==='inspect'){this.perform({type:'inspect',cue:key as any},'life-clinic');return true;}
        if(kind==='travel'){this.perform({type:'travel',landmarkId:key},'life-arrival','travel',true);return true;}
        if(kind==='walk'){const p=getLifeLandmarks(this.life).find(p=>p.id===key);if(p){this.host.open('none');this.host.view().moveToPoint(p.position.x,p.position.z);}return true;}
        if(kind==='shuttle'){this.perform({type:'tutorial',event:'shuttle'},'life-ward','travel',true);return true;}
        if(kind==='clear-ground'){this.perform({type:'tutorial',event:'clear-ground'},'life-warmhouse','repair',true);return true;}
        if(kind==='select-bedding'){this.beddingSelected=true;this.host.open('none');this.host.tell('垫料已选好，请点击高亮的临时床位。');return true;}
        if(kind==='house-preview'){this.previewChoice=key==='near-care'?'near-care':'sheltered';this.host.view().previewLifeHouse(this.previewChoice);this.host.open('placement');return true;}
        if(kind==='house-rotate'){this.previewChoice=this.previewChoice==='sheltered'?'near-care':'sheltered';this.host.view().previewLifeHouse(this.previewChoice);this.host.open('placement');return true;}
        if(kind==='house-confirm'){this.perform({type:'step',stepId:'life-11-floor',choice:this.previewChoice},'life-warmhouse','repair',true);return true;}
        if(kind==='house-cancel'){this.host.view().previewLifeHouse(null);this.host.open('none');return true;}
        if(kind==='harvest-bundle'){this.selectedBundle=key==='1'?1:0;this.host.open('harvest');return true;}
        if(kind==='harvest-pick'){this.perform({type:'first-harvest',kind:'pick'},'life-garden');return true;}
        if(kind==='harvest-place'){this.placeHarvest(key as HarvestDestination);return true;}
        if(kind==='harvest-undo'){this.perform({type:'first-harvest',kind:'undo'},'life-garden');return true;}
        if(kind==='harvest-confirm'){this.perform({type:'first-harvest',kind:'confirm'},'life-garden','celebrate',true);return true;}
        if(kind==='basic-feed'){const animal=this.life.animals[key as keyof typeof this.life.animals];if(animal)this.perform({type:'basic-feed',animalId:key},animal.locationId,'feed',true);return true;}
        if(kind==='expand-plot'){this.perform({type:'expand-plot'},'life-garden','repair');return true;}
        if(kind==='bridge-plan'){this.perform({type:'bridge-plan',choice:key as 'ramp'|'straight'},'life-bridge','inspect');return true;}
        if(kind==='use-item'){if(LIFE_ITEMS.some(i=>i.id===key))this.guide(lifeItemUseTarget(this.life,key));return true;}

        if (kind === 'guide') { this.guide(key); return true; }
        if (kind === 'primary') { this.primary(); return true; }
        if (kind === 'shop-tab') { this.selectedShop = key; this.host.open('shop'); return true; }
        if (kind === 'step') {
            const current = this.objective();
            if (current?.step.id !== key) { this.host.tell('这一步已经完成。请继续手册中的当前事项。'); return true; }
            this.perform({ type: 'step', stepId: key, ...(option ? { choice: option } : {}) }, current.step.targetId, current.step.verb, true);
            return true;
        }
        if (kind === 'buy') {
            const item = LIFE_ITEMS.find(x => x.id === key);
            if (item) this.perform({ type: 'buy', itemId: key, quantity: 1 }, item.targetId, 'inspect');
            return true;
        }
        if (kind === 'build') {
            const building = LIFE_BUILDINGS.find(x => x.id === key);
            if (building) this.perform({ type: 'build', buildingId: key }, building.targetId, 'repair');
            return true;
        }
        if (kind === 'care') {
            const definition = LIFE_ANIMALS.find(item => item.id === key);
            const animal = definition ? this.life.animals[definition.id] : undefined;
            const target = option === 'recheck' ? 'life-clinic' : ['treat', 'observe'].includes(option) ? 'life-ward' : animal?.locationId;
            if (animal && target) this.perform({ type: 'care', animalId: key, kind: option as LifeCareKind } as LifeAction,
                target, option === 'feed' ? 'load' : 'inspect');
            return true;
        }
        if (['plant', 'water', 'harvest'].includes(kind)) {
            const first=this.life.v61?.firstHarvest;
            if(kind==='harvest'&&first&&['unseen','picked'].includes(first.status)&&(this.life.crops.status==='ready'||first.status==='picked')){
                if(!this.near('life-garden')){this.guide('life-garden');return true;}
                const view=this.host.view();
                if(view.driving&&!view.setDriving(false)){this.host.tell('先停在开阔处再下车采收。');return true;}
                this.host.open('harvest');return true;
            }
            this.perform({ type: kind } as LifeAction, 'life-garden', kind === 'harvest' ? 'load' : 'repair'); return true;
        }
        if (kind === 'rest') { this.perform({ type: 'rest' }, 'life-ledger', 'inspect'); return true; }
        if (kind === 'refill') { this.perform({ type: 'refill' } as LifeAction, 'life-water', 'load'); return true; }
        if (kind === 'event') { this.perform({ type: 'event', choice: key } as LifeAction, 'life-visitors', 'inspect'); return true; }
        if (kind === 'credit') { this.perform({ type: 'aid', kind: 'credit' } as LifeAction, 'life-pharmacy', 'inspect'); return true; }
        if (kind === 'sell') { this.perform({ type: 'sell', itemId: 'vegetables', quantity: 1 }, 'life-ledger', 'unload'); return true; }
        if (kind === 'repay') { this.perform({ type: 'repay' }, 'life-ledger', 'inspect'); return true; }
        if (kind === 'policy') { this.perform({ type: 'policy', choice: key }, 'life-gate', 'inspect'); return true; }
        if (kind === 'supplies') { this.perform({ type: 'aid', kind: 'supplies' }, 'life-arrival', 'inspect'); return true; }
        if (kind === 'open') { this.perform({ type: 'open' }, 'life-gate', 'inspect'); return true; }
        if (kind === 'staff') { this.perform({ type: 'staff', role: key } as LifeAction, 'life-staff', 'inspect'); return true; }
        if (kind === 'aid') { this.perform({ type: 'aid', kind: 'grant' }, 'life-arrival', 'inspect'); return true; }
        if(kind==='side-preview'){this.sideChoice=key;this.host.open('dialogue');return true;}
        if(kind==='side-cancel'){this.selectedSide='';this.sideChoice='';this.host.open('journal');return true;}
        if (kind === 'side'||kind==='side-confirm') {
            const questId=kind==='side-confirm'?this.selectedSide:key,side=LIFE_SIDE_QUESTS.find(x=>x.id===questId);
            const index=this.life.sideQuests[questId]?.stepIndex||0,step=side?.steps[index];
            if(!step)return true;
            if(!this.near(step.targetId)){this.guide(step.targetId);return true;}
            if(step.choices?.length&&kind==='side'){
                this.selectedSide=questId;this.sideChoice=option||'';this.host.open('dialogue');return true;
            }
            const choice=kind==='side-confirm'?this.sideChoice:option;
            if(step.choices?.length&&!step.choices.some(c=>c.id===choice)){this.host.tell('先选择你希望留下的安排。');return true;}
            this.perform({type:'side',questId,...(choice?{choice}:{})} as LifeAction,step.targetId,step.verb||'inspect',true);
            if(kind==='side-confirm'){this.selectedSide='';this.sideChoice='';}return true;
        }
        if (kind === 'nearby') {
            const closest = getResolvedLifeTargets(this.life).map(t => ({ target: t, distance: this.host.view().distanceToTarget(t.id) })).sort((x, y) => x.distance - y.distance)[0];
            if (!closest || closest.distance > 7) { this.host.open('life'); return true; }
            this.interactTarget(closest.target.id);
            return true;
        }
        return true;
    }

    frame(base: WorldV4HUDFrame): WorldV4HUDFrame {
        const life = this.life, o = this.objective(), panel = base.panel;
        let f: WorldV4HUDFrame = { ...base, activity: this.active() ? 'life' : 'rescue', cameraLocked: this.state.cameraLocked !== false };
        if (this.active()) {
            const near = !!o && this.near(o.step.targetId);
            const closest = getResolvedLifeTargets(life).map(t => ({ target: t, distance: this.host.view().distanceToTarget(t.id) })).sort((x, y) => x.distance - y.distance)[0];
            f = { ...f, mode: 'home', progress: `园区第 ${life.day} 天`, taskTitle: o?.chapter.title || '这座园，由你照顾',
                taskDescription: o?.step.label || '照料伙伴、经营农场，接待下一批来客。',
                taskProgress: o ? `第 ${o.chapterIndex + 1} 章 · ${o.stepIndex + 1}/${o.chapter.steps.length}` : `主线完成 · 第 ${life.day} 天`,
                primary: a('life:primary', o ? near ? o.step.verb : `前往${resolveLifeTarget(life,o.step.targetId)?.label || '目标'}` : '经营我的园子'),
                secondary: a('life:nearby', closest?.distance <= 7 ? `互动 · ${closest.target.label}` : '打开园长手册', true, 'secondary') };
        }
        f.lifeView={life,selectedAnimal:this.selectedAnimal,selectedItem:this.selectedItem,selectedNpc:this.selectedNpc,selectedBuilding:this.selectedBuilding,
            previewChoice:this.previewChoice,selectedBundle:this.selectedBundle,beddingSelected:this.beddingSelected,visits:getLifeNpcVisits(life),landmarks:getLifeLandmarks(life),facts:getLifeSceneFacts(life)};
        if(this.active()&&o&&life.v61?.tutorial.mode==='new'&&!life.v61.tutorial.hintsSkipped&&!this.tutorialComplete){
            const prompts:Record<string,string>={
                'life-01-handbook':'点一下地面，就能走过去。先来接过这把钥匙。',
                'life-02-rabbit':'雨棚旁的小兔在等你，靠近后点下方按钮。',
                'life-03-diagnose':'看看三个观察标记，记住米粒怕冷、要干燥，也需要安静。',
                'life-04-buy-medicine':'凭处方取护理包，首日照护物资已经留好了预算。',
                'life-05-bedding':'取一包清洁垫料，米粒的小床要铺得干燥。',
                'life-06-ward':'先点选垫料，再点击高亮的小床，就能铺好了。',
                'life-07-settle':'床铺好了，把米粒安顿在安静的位置。',
                'life-08-treat':'核对名字，再按护理记录使用这次的护理包。',
                'life-09-observe':'一起清理小屋地基，照护观察会随行动推进。',
                'life-10-timber':'棚和桥各留四份木料，梁叔已替你算好用量。',
                'life-11-floor':'点选小屋朝向，可以旋转预览，确认后才会施工。',
                'life-12-roof':'再装好屋顶和通风窗，给米粒一个长期的家。',
                'life-13-recheck':'去地图点已发现的地标，可以直接到达巡诊点。',
                'life-14-home':'打开小门，让米粒自己看看你准备的新家。',
                'life-15-feed':'靠近米粒，点放好食盆，就完成第一顿喂食。',
            };
            f.tutorial={speaker:o.step.npc==='园长'?'周伯':o.step.npc,prompt:prompts[o.step.id]||o.step.description};
        }
        if(this.selectedSide){const quest=LIFE_SIDE_QUESTS.find(q=>q.id===this.selectedSide),step=quest?.steps[life.sideQuests[this.selectedSide]?.stepIndex||0];
            if(quest&&step)f.lifeView.storyChoice={questId:quest.id,title:step.label,speaker:step.npc,dialogue:step.dialogue,choices:step.choices||[],selectedChoice:this.sideChoice};}

        if(this.beddingSelected)f.primary=a('life:guide:life-ward','点击高亮床位铺上垫料');
        if(o?.step.id==='life-09-observe'&&life.v61?.tutorial.mode==='new'){
            if(life.v61.tutorial.servicePhase==='camp'){f.primary=a('life:shuttle','搭接驳车去育幼园');f.taskDescription='和米粒一起去准备新家';}
            else if(life.v61.tutorial.clearGround<2){f.primary=a('life:clear-ground','帮梁叔清理地基 '+life.v61.tutorial.clearGround+'/2');f.taskDescription='清理地基，也推进米粒的恢复观察';}
        }
        const guidedTarget=panel==='none'&&this.active()?this.host.view().guidedTarget:undefined;
        if(guidedTarget)f.primary=a('life:primary',`前往${guidedTarget.label}…`,false);
        if (!LIFE_PANELS.includes(panel) && panel!=='map') return f;
        f.panelActions = [a('panel:life', '园长手册', true, 'secondary'), a('panel:map', '世界地图', true, 'secondary')];
        if (panel === 'life') {
            f.panelTitle = o ? o.chapter.title : '我们的归园';
            f.panelDescription = o ? o.chapter.summary : '主线已完成，园子里的生活仍在继续。';
            f.cards = o ? [{ id: `life-current-${o.step.id}`, title: o.step.npc || '园长手册', icon: 'book',
                badge: `${o.stepIndex + 1}/${o.chapter.steps.length}`, description: o.step.dialogue, subtitle: o.step.label,
                footnote: o.step.description,
                actions: this.near(o.step.targetId) ? (o.step.choices?.length ? o.step.choices.map(c => a(`life:step:${o.step.id}:${c.id}`, c.label)) : [a(`life:step:${o.step.id}`, o.step.verb)]) : [a(`life:guide:${o.step.targetId}`, '沿路前往现场')] }] : [{ id: 'life-finished', title: '从一只雨中的小动物，到一座有生活的园', icon: 'paw', description: '照护记录、建成的房屋和修好的路都已经保留。你可以继续种田、接待游客，也可以回到救援线路。' }];
            f.cards.push({ id: 'life-functions', title: '今天想做什么', icon: 'camp', actions: [a('panel:care', '照顾动物'), a('panel:homestead', '建设园区'), a('panel:shop', '镇上采购'), a('panel:farm', '照料农场'), a('panel:business', '开园与员工'), a('panel:journal', '人物与支线'), a('panel:inventory', '查看背包'), a('activity:rescue', '继续救援', true, 'secondary')] });
        } else if (panel === 'shop') {
            f.panelTitle = '青禾小镇 · 买东西，也认识人';
            f.panelDescription = '买药要先取得病例处方。采购会真实扣款，物品留在背包中。';
            f.tabs = [a('life:shop-tab:all', '全部'), a('life:shop-tab:life-pharmacy', '药房'), a('life:shop-tab:life-builder', '建材'), a('life:shop-tab:life-market', '种子')];
            f.selectedTab = `life:shop-tab:${this.selectedShop}`;
            f.cards = LIFE_ITEMS.filter(item => item.price > 0 && (this.selectedShop === 'all' || item.targetId === this.selectedShop)).map(item => ({
                id: `shop-${item.id}`, title: item.name, icon: 'box', subtitle: `${item.price} 金币 · 背包 ${life.inventory[item.id] || 0}`,
                description: item.description, footnote: getLifeTarget(item.targetId)?.label,
                action: a(`life:buy:${item.id}`, this.near(item.targetId) ? '购买一份' : '去店里购买') }));
            f.panelActions = [a('life:credit', '向药房申请应急记账', true, 'secondary'), a('panel:inventory', '看看背包', true, 'secondary')];
        } else if (panel === 'care') {
            f.panelTitle = '每一只，都是你负责的家人';
            f.panelDescription = '查看身体、食物、环境和成长。离开游戏不会凭空生病。';
            f.cards = LIFE_ANIMALS.map(def => {
                const animal = life.animals[def.id];
                const rescued = !!animal?.rescued;
                return { id: `animal-${def.id}`, title: animal?.name || def.name, icon: def.species, badge: rescued ? HEALTH[animal.health] : '尚未相遇',
                    subtitle: `${GROWTH[animal?.stage] || '幼年'} · ${getLifeTarget(animal?.locationId || def.targetId)?.label || ''}`,
                    description: def.environment,
                    stats: rescued ? [{ label: '亲近', value: animal.trust }, { label: '饱食', value: animal.hunger }, { label: '清洁', value: animal.cleanliness }] : [],
                    footnote: rescued ? `舒适 ${animal.comfort} · 成长 ${animal.growth}${def.id === 'rabbit' && animal.health !== 'healthy' ? ' · 护理之后还需观察与复查' : ''}` : undefined,
                    actions: rescued ? [a(`life:guide:${animal.locationId}`, '去看它'), a(`life:care:${def.id}:feed`, '喂食'), a(`life:care:${def.id}:clean`, '清理住处'), a(`life:care:${def.id}:play`, '安抚陪伴'),
                        ...(def.id === 'rabbit' && animal.health === 'sick' ? [a('life:care:rabbit:treat', '按处方护理')] : []),
                        ...(def.id === 'rabbit' && animal.health === 'recovering' ? [a('life:care:rabbit:observe', '观察并记录'), a('life:care:rabbit:recheck', '找林医生复查')] : [])] : [a('life:primary', '继续相遇的故事')] };
            });
        } else if (panel === 'homestead') {
            f.panelTitle = '亲手把园子建起来'; f.panelDescription = '采购材料、到场施工。每个建设阶段都会保存，建筑会留在世界里。';
            f.cards = LIFE_BUILDINGS.map(def => {
                const built = life.buildings[def.id], stage = def.stages[built?.stage || 0];
                const materials = stage ? Object.entries(stage.materials || {}).map(([id, n]) => `${LIFE_ITEMS.find(x => x.id === id)?.name || id} ${n}`).join(' · ') : '';
                return { id: `build-${def.id}`, title: def.name, icon: 'hammer', badge: built?.complete ? '已建成' : `${built?.stage || 0}/${def.stages.length}`,
                    description: def.description, subtitle: stage ? `下一步：${stage.label}` : '已经成为园子的一部分',
                    footnote: stage ? `${materials}${materials ? ' · ' : ''}${stage.coins || 0}金币 / ${stage.parts || 0}零件` : '',
                    progress: (built?.stage || 0) / def.stages.length,
                    action: a(built?.complete ? `life:guide:${def.targetId}` : `life:build:${def.id}`, built?.complete ? '去看看' : this.near(def.targetId) ? '完成这步施工' : '去施工现场') };
            });
            f.panelActions = [a('panel:shop', '购买材料'), a('panel:construction', '原有升级工程', true, 'secondary')];
        } else if (panel === 'farm') {
            const crop = life.crops;
            f.panelTitle = '晨露农场 · 种给家人的食物';
            f.panelDescription = '播种、浇水、观察和收获。成长随园区生活推进。';
            const names: Record<string, string> = { empty: '等待播种', planted: '已经播种', watered: '已浇水', ready: '可以收获' };
            f.cards = [{ id: 'farm-bed', title: '晨露菜畦', icon: 'decor', badge: names[crop.status], description: '田里长出的食物可以留给动物。水和照料让这片土地慢慢有了颜色。',
                stats: [{ label: '成长', value: crop.growth }, { label: '收获次数', value: crop.harvests }],
                actions: [a('life:guide:life-garden', '去农场'), a('life:plant', '播种'), a('life:water', '浇水'), a('life:harvest', '收获')] }];
            f.panelActions = [a('life:guide:life-market', '去买种子'), a('life:refill', '到蓄水桶补水', true, 'secondary')];
        } else if (panel === 'business') {
            f.panelTitle = `园区第 ${life.day} 天`;
            f.panelDescription = '照顾好动物，再迎接客人。收入进入同一个园区钱包。';
            f.cards = [
                { id: 'life-business', title: '我们的动物园', icon: 'camp', badge: life.business.opened ? '已开园' : '筹备中',
                    description: '每天接待一批游客。园区设施、动物状态与经营选择，会影响回报。', stats: [{ label: '累计来客', value: life.business.visitors }, { label: '口碑', value: life.business.reputation }, { label: '累计收入', value: life.business.totalRevenue }],
                    actions: [a('life:open', life.business.lastOpenDay === life.day ? '今天已接待' : '接待今天的游客', life.business.lastOpenDay !== life.day), a('life:guide:life-gate', '前往游客入口', true, 'secondary')] },
                { id: 'life-staff', title: '小岚的岗位', icon: 'clipboard', description: '到巡护驿站和小岚商量分工。安排工作后，她会出现在对应区域。', actions: [a('life:staff:care', '照料饲喂'), a('life:staff:clean', '清洁住处'), a('life:staff:guide', '游客导览')] },
                { id: 'life-policy', title: '怎样接待下一批客人', icon: 'map', description: life.business.policy === 'quiet' ? '目前安排小规模安静观察，给动物留出休息空间。' : '目前由园长带队讲解，让游客沿指定路线参观。', actions: [a('life:policy:quiet', '安静观察'), a('life:policy:guided', '带队讲解')] },
                { id: 'life-trading', title: '经营小屋的账本', icon: 'coin', description: `自产叶菜 ${life.inventory.vegetables || 0} 份，每份可售4金币。药房待还 ${life.aid.debt} 金币。`, actions: [a('life:sell', '出售一份收成', (life.inventory.vegetables || 0) > 0), a('life:repay', '偿还药房记账', life.aid.debt > 0)] },
                { id: 'life-rest', title: '结束今天，迎接明天', icon: 'clock', description: '回经营小屋休息，推进一个园区日。作物和动物的成长会继续，未完成的剧情仍然保留。', action: a('life:rest', '回小屋休息') },
                { id: 'life-aid', title: '周伯留下的应急援助', icon: 'box', description: '资金紧张时，回园长手册旁查看可用的援助。当前建设缺材料，也可以申请一次对应物资。', actions: [a('life:aid', '领取应急补助', true, 'secondary'), a('life:supplies', '申请当前事项物资', true, 'secondary')] }
            ];
            const visitorEvent = LIFE_BUSINESS_EVENTS.find(event => event.id === life.business.lastEventId);
            if (visitorEvent && !life.business.resolvedEvents.includes(visitorEvent.id)) f.cards.unshift({
                id: 'life-visitor-event', title: visitorEvent.title, icon: 'book', description: visitorEvent.description,
                footnote: visitorEvent.choices.map(choice => `${choice.label}：${choice.description}`).join('\n'),
                actions: visitorEvent.choices.map(choice => a(`life:event:${choice.id}`, choice.label)),
            });
            else if (visitorEvent) f.cards.splice(1, 0, {
                id: 'life-visitor-afterword', title: visitorEvent.title, icon: 'book', badge: '后来',
                description: visitorEvent.afterword, action: a('panel:journal', '翻看园长记录', true, 'secondary'),
            });
        } else if (panel === 'inventory') {
            f.panelTitle = '园长背包'; f.panelDescription = '买过的物品、收获的食物，都在这里。';
            f.cards = LIFE_ITEMS.filter(x => (life.inventory[x.id] || 0) > 0).map(x => ({ id: `bag-${x.id}`, title: x.name, icon: 'box', badge: String(life.inventory[x.id]), description: x.description }));
            if (!f.cards.length) f.cards = [{ id: 'bag-empty', title: '背包里还有空位', description: '去青禾小镇认识掌柜，采购药包、建材和种子。', action: a('panel:shop', '看看商店') }];
        } else if (panel === 'journal') {
            f.panelTitle = '园子里，正在发生的故事'; f.panelDescription = '每个人都有自己的心愿。完成过的故事会留下记录。';
            f.cards = LIFE_SIDE_QUESTS.map(quest => {
                const saved = life.sideQuests[quest.id] as any;
                const index = typeof saved === 'number' ? saved : saved?.stepIndex || 0;
                const done = !!saved?.completed || index >= quest.steps.length;
                const step = quest.steps[index];
                const unlocked = life.flags.includes(quest.unlockFlag);
                return { id: `side-${quest.id}`, title: quest.title, icon: 'book', badge: done ? '已完成' : !unlocked ? '等待缘分' : `${index}/${quest.steps.length}`, description: step?.dialogue || quest.description,
                    subtitle: step?.label, footnote: !unlocked ? '先继续园长主线，等这里的人和事有了新的变化。' : step?.description,
                    actions: done || !unlocked ? [] : this.near(step?.targetId || '')
                        ? step?.choices?.length ? step.choices.map(choice => a(`life:side:${quest.id}:${choice.id}`, choice.label)) : [a(`life:side:${quest.id}`, step?.verb || '继续这段故事')]
                        : [a(`life:guide:${step?.targetId}`, '去故事发生的地方')] };
            });
            if (life.journal.length) f.cards.push({ id: 'life-recent-records', title: '最近的园长记录', icon: 'clipboard', description: life.journal.slice(-5).reverse().join('\n') });
            const rememberedEvents = life.business.resolvedEvents.slice(-3).reverse()
                .map(id => LIFE_BUSINESS_EVENTS.find(event => event.id === id)).filter(Boolean);
            f.cards.push(...rememberedEvents.map(event => ({ id: `visitor-memory-${event!.id}`,
                title: event!.title, icon: 'book' as const, badge: '留下的故事', description: event!.afterword })));
            f.cards.push(...LIFE_CHAPTERS.map((chapter, index) => ({ id: `chapter-${chapter.id}`, title: chapter.title, icon: 'clipboard', badge: index < life.chapterIndex ? '已完成' : index === life.chapterIndex ? '进行中' : '未发生', description: chapter.summary,
                footnote: chapter.steps.filter(step => !!life.choices[step.id]).map(step => `你的选择：${step.choices?.find(choice => choice.id === life.choices[step.id])?.label || ''}`).join(' · ') })));
        }
        return f;
    }
}

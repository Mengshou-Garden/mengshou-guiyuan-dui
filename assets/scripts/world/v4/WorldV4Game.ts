import { Director, director, EventTouch, Game, Node, UITransform, game, sys } from 'cc';
import { LifeSession } from '../life/LifeSession';
import { createLifeState } from '../life/LifeCore';
import { trackEvent } from '../../platform/LocalAnalytics';
import { LIFE_REGIONS } from '../life/LifeLocations';
import { lifeDiaryPhotoAvailable, type LifeDiaryMemory } from '../life/LifeDiaryPhotoStage';
import { captureGameShare, type GameShareCapture } from '../../platform/CaptureGameShare';
import { shareGame } from '../../platform/ShareAdapter';
import { adActivity } from '../../platform/AdActivity';
import { loadGameCapturePreview, type GameCapturePreview } from '../../ui/GameCapturePreview';
import { fullScreenBounds } from '../../ui/Responsive';
import { createRewardVideo, type RewardVideo } from '../../platform/RewardVideo';
import {
    advanceV4Time, getV4AdQuote, getV4Capabilities, getV4ContractCandidates,
    getV4Objective, getV4UpgradeQuote, reduceV4, formatV4Duration,
    type V4Action, type V4Context, type V4Event, type V4Pet, type V4Project,
    type V4Result, type V4State, type V4TrackId, type V4Objective,
} from './WorldV4Core';
import {
    WORLD_V4_DECORATIONS, WORLD_V4_DECOR_SLOTS, WORLD_V4_REGIONS,
    WORLD_V4_STORY, WORLD_V4_TRACKS, getV4Target, type V4Region,
} from './WorldV4Content';
import { WorldV4Storage } from './WorldV4Storage';
import { WorldV4View } from './WorldV4View';
import {
    WorldV4HUD, type WorldV4Action, type WorldV4Card, type WorldV4HUDFrame,
    type WorldV4Icon, type WorldV4Panel,
} from './WorldV4HUD';

export interface WorldV4GameActions {
    home?(): void;
    challenges(): void;
    tap(): void;
    success(): void;
    sound(): void;
    music(): void;
    soundOn(): boolean;
    musicOn(): boolean;
    externalNotice?(): string;
    challengeCompleted?(): number;
    challengeDiaryFrame?(): {id:string;title:string;bodyColor:string;accentColor:string;effect:string}|undefined;
}

type AdOptions = NonNullable<Parameters<typeof createRewardVideo>[0]>;
type RuntimeHost = {
    wx?: AdOptions['platform'];
    __MENGSHOU_WORLD_ADS_ENABLED__?: unknown;
    __MENGSHOU_WORLD_REWARD_VIDEO_ID__?: unknown;
};
declare const GameGlobal: RuntimeHost | undefined;
declare const wx: AdOptions['platform'] | undefined;

const PETS: V4Pet[] = ['rabbit', 'monkey', 'penguin'];
const PET_NAME: Record<V4Pet, string> = { rabbit: '棉棉', monkey: '栗栗', penguin: '团团' };
const PET_ROLE: Record<V4Pet, string> = {
    rabbit: '辨认脚印 · 进入狭窄小径', monkey: '攀爬高处 · 挂绳与接线', penguin: '浅水协作 · 浮绳与接驳',
};
const REGION_GATES: Record<V4Region, number> = { camp: 0, forest: 1, canopy: 8, cove: 16, beacon: 22, town: 0, nursery: 0, wetland: 0, orchard: 0, garden: 0 };
const TRACK_ICON: Record<V4TrackId, WorldV4Icon> = {
    winch: 'winch', tyres: 'tyres', cabin: 'cabin', rabbit_home: 'rabbit', monkey_home: 'monkey', penguin_home: 'penguin',
};
const TITLES: Record<WorldV4Panel, string> = {
    dialogue:'正在发生的故事',npcs:'园区伙伴',animal:'照护记录',placement:'暖芽照护棚',harvest:'第一畦鲜菜的去处',
    life: '园长生活', care: '动物照护', shop: '青禾小镇采购', homestead: '园区建设', business: '园区经营', journal: '故事手册', farm: '晨露农场', inventory: '园长背包',
    none: '', map: '我们的救援世界', contracts: '今天，去帮助谁？', garage: '让每次出发更从容',
    construction: '营地慢慢长大', project: '工程进度', pets: '带上你的好伙伴',
    decor: '布置属于你的营地', settings: '园区设置', settlement: '又有伙伴安心回家', challenge: '转运站挑战',
};
const action = (id: string, label: string, enabled = true, tone: WorldV4Action['tone'] = 'primary'): WorldV4Action => ({ id, label, enabled, tone });
const remaining = (p: V4Project) => Math.max(0, p.originalDurationMs - p.naturalElapsedMs - p.acceleratedMs - p.freeFinishedMs);
const duration = (ms: number): string => {
    const m = Math.ceil(Math.max(0, ms) / 60_000);
    if (!m) return '立即完成';
    if (m < 60) return `${m} 分钟`;
    return m % 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分` : `${m / 60} 小时`;
};
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Integrates immutable rules with spatial input. Animation never awards progress. */
export class WorldV4Game {
    state: V4State;
    readonly lifeSession: LifeSession;
    readonly view3d: WorldV4View;
    readonly hud: WorldV4HUD;
    readonly inputRoot: Node;
    readonly storage: WorldV4Storage;
    private readonly owner: Node;
    private readonly video: RewardVideo;
    private readonly adsEnabled: boolean;
    private panel: WorldV4Panel = 'none';
    private region: V4Region = 'camp';
    private selectedProject = '';
    private selectedGarageTrack: V4TrackId = 'winch';
    private selectedCompanion: V4Pet = 'rabbit';
    private alternativeKey = '';
    private alternativeTarget = '';

    private selectedDecor = 'flowers';
    private selectedSlot = 'decor-01';
    private notice = '';
    private noticeUntil = 0;
    private clock = 0;
    private second = 0;
    private statusTick = 0;
    private saveTick = 0;
    private alive = true;
    private busy = '';
    private pendingAd = '';
    private revision = 0;
    private lastSettlement: { title: string; coins: number; parts: number; description: string } | null = null;
    private touchStart?: { x: number; y: number };
    private touchLast?: { x: number; y: number };
    private readonly worldTouches = new Map<number, { x: number; y: number }>();
    private pinchDistance = 0;
    private dragged = false;
    private cameraGesture = false;
    private contextualTarget='';
    private contextualNpc='';
    private contextualLabel='';
    private foreground=true;
    private storageNoticeDismissed=false;
    private diaryMemory:LifeDiaryMemory='home';
    private diaryStatus:'locked'|'capturing'|'ready'|'failed'='locked';
    private diaryRevision=0;
    private diaryGeneration=0;
    private diaryRestore?:()=>void;
    private diaryWaitCancel?:()=>void;
    private diarySharePending=false;
    private diaryShareRestore?:()=>void;
    private diaryPhotos:Partial<Record<LifeDiaryMemory,{capture:GameShareCapture;preview:GameCapturePreview}>>={};
    get interactive():boolean{return this.alive&&this.foreground&&!this.busy&&this.panel==='none'&&this.hud?.assetsReady===true;}
    get onboardingComplete():boolean{return this.lifeSession.tutorialComplete;}

    constructor(scene: Node, parent: Node, private readonly actions: WorldV4GameActions) {
        const now = Date.now();
        this.storage = new WorldV4Storage(sys.localStorage);
        const loaded = this.storage.load(now);
        this.state = loaded.state;
        // Add the extension only to an earlier valid save. A malformed life
        // record is already protected by storage and is never overwritten.
        if (!this.state.life) this.state.life = createLifeState();
        if (!this.state.activity) this.state.activity = 'life';
        if (this.state.cameraLocked === undefined) this.state.cameraLocked = true;
        if (this.state.storyHints === undefined) this.state.storyHints = this.state.life.v61?.tutorial.mode === 'new';
        if (this.state.hudCollapsed === undefined) this.state.hudCollapsed = false;
        this.lifeSession = new LifeSession({
            state: () => this.state, replace: state => { this.state = state; },
            view: () => this.view3d, panel: () => this.panel,
            open: panel => this.openPanel(panel), persist: () => this.persist(),
            sync: () => this.synchronize(), tell: message => this.tell(message),
            animate: (verb, targetId) => this.playLifeAction(verb, targetId),
            success: () => this.actions.success(),
        });
        const host: RuntimeHost = typeof GameGlobal !== 'undefined' && GameGlobal ? GameGlobal : globalThis as RuntimeHost;
        this.adsEnabled = false; // V6.1 explicitly freezes construction-time advertising.
        this.video = createRewardVideo({
            platform: typeof wx !== 'undefined' ? wx : host.wx,
            adUnitId: this.adsEnabled && typeof host.__MENGSHOU_WORLD_REWARD_VIDEO_ID__ === 'string'
                ? host.__MENGSHOU_WORLD_REWARD_VIDEO_ID__ : '',
        });
        const owner = this.owner = new Node('WorldV4Session');
        owner.layer = parent.layer; parent.addChild(owner);
        owner.addComponent(UITransform).setContentSize(360, 640);
        let createdView: WorldV4View | undefined, createdHud: WorldV4HUD | undefined;
        try {
            this.view3d = createdView = new WorldV4View(scene, {
                onArrived: () => { if (this.alive) this.render(); },
                onRegionChanged: region => {
                    if (WORLD_V4_REGIONS.some(r => r.id === region)) this.region = region as V4Region;
                    if (this.alive && this.hud) this.render();
                },
            });
            this.inputRoot = new Node('WorldV4TouchSurface'); this.inputRoot.layer = owner.layer;
            owner.addChild(this.inputRoot); this.inputRoot.addComponent(UITransform).setContentSize(360, 640);
            fullScreenBounds(this.inputRoot);
            this.inputRoot.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
            this.inputRoot.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
            this.inputRoot.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
            this.inputRoot.on(Node.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
            this.hud = createdHud = new WorldV4HUD(owner, {
                action: id => this.card(id), panel: panel => this.openPanel(panel), tap: () => this.actions.tap(),
                exitAssets: () => this.leaveWorld('home.open', false),
            });
            game.on(Game.EVENT_HIDE, this.onHide, this);
            game.on(Game.EVENT_SHOW, this.onShow, this);
            if(this.state.cameraPose)this.view3d.setCameraPose(this.state.cameraPose);
            this.view3d.setCameraLocked?.(this.state.cameraLocked);
            this.view3d.setQuality?.(this.state.quality || 'auto');
            this.synchronize();
            const position = this.state.spatial;
            let recovered = false;
            if (position && !this.view3d.restoreSpatial(position)) {
                const current = this.objective();
                recovered = !!current && this.view3d.recoverInteractionPlacement(current.step.targetId);
            } else if (!position && (this.state.story.completed > 0 || (this.state.mission?.stepIndex || 0) > 0)) {
                const current = this.objective();
                recovered = !!current && this.view3d.recoverInteractionPlacement(current.step.targetId);
            }
            if (!position && !this.state.cameraPose && this.state.story.completed === 0 && (this.state.mission?.stepIndex || 0) === 0 && this.state.life?.completedSteps.length === 0)
                this.view3d.frameFreshArrival?.();
            this.persist();
            const recoveryNotice = this.storage.notice() || loaded.message || (recovered ? '已恢复到附近的安全工作点，可以继续上次救援。' : '');
            if (recoveryNotice) this.tell(recoveryNotice);
        } catch (error) {
            this.alive = false;
            game.off(Game.EVENT_HIDE, this.onHide, this); game.off(Game.EVENT_SHOW, this.onShow, this);
            this.video.destroy(); createdHud?.destroy(); createdView?.destroy();
            if (owner.isValid) { owner.removeFromParent(); owner.destroy(); }
            throw error;
        }
    }

    private onHide(): void { this.foreground=false;this.hud?.updateLifeHarvestTargets?.(null);this.cancelDiaryCapture();this.onTouchCancel();if(this.alive){this.advance();this.persist();} }
    private onShow(): void { this.foreground=true;if(this.alive){this.advance();this.render();} }
    private touchId(event: EventTouch): number { return event.getID?.() ?? 0; }
    /** Cocos getTouches() contains changed touches, not all fingers. Only
     * touches whose start reached this world surface may drive its camera;
     * a finger captured by a UI control is never recruited into a pinch. */
    private syncWorldTouches(event: EventTouch): number {
        const all = event.getAllTouches?.();
        for (const touch of all || event.getTouches?.() || []) {
            const id = touch.getID?.();
            if (id !== undefined && this.worldTouches.has(id)) {
                const p = touch.getLocation(); this.worldTouches.set(id, { x: p.x, y: p.y });
            }
        }
        return all ? all.length : this.worldTouches.size;
    }
    private worldPinchDistance(): number {
        const points = Array.from(this.worldTouches.values());
        return points.length >= 2 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0;
    }
    private onTouchStart(event: EventTouch): void {
        if (!['none','harvest','placement'].includes(this.panel) || this.busy || !this.alive || !this.foreground) return;
        const p = event.getLocation();
        this.worldTouches.set(this.touchId(event), { x: p.x, y: p.y });
        const allCount = this.syncWorldTouches(event);
        if (!this.touchStart) {
            this.touchStart = { x: p.x, y: p.y }; this.touchLast = { ...this.touchStart };
            this.dragged = false; this.cameraGesture = false; this.pinchDistance = 0;
        }
        if (this.worldTouches.size > 1 || allCount > 1) {
            // A second start cannot turn an existing drag/pinch back into a tap.
            this.dragged = true; this.cameraGesture = true;
            this.pinchDistance = this.worldPinchDistance();
        }
    }
    private onTouchMove(event: EventTouch): void {
        if (!this.touchStart || !['none','harvest','placement'].includes(this.panel) || this.busy) return;
        const id = this.touchId(event);
        if (!this.worldTouches.has(id)) return;
        const p = event.getLocation(); this.worldTouches.set(id, { x: p.x, y: p.y });
        const allCount = this.syncWorldTouches(event);
        if (this.worldTouches.size >= 2 || allCount >= 2) {
            const d = this.worldPinchDistance();
            if (d && this.pinchDistance && !this.state.cameraLocked) this.view3d.zoomCamera((this.pinchDistance - d) * .012);
            this.pinchDistance = d; this.dragged = true; this.cameraGesture = true; return;
        }
        // Keep the remaining finger swallowed until its own end/cancel. It
        // must not rotate abruptly or navigate after the other finger lifts.
        if (this.cameraGesture) { this.pinchDistance = 0; this.touchLast = { x: p.x, y: p.y }; return; }
        if (Math.hypot(p.x - this.touchStart.x, p.y - this.touchStart.y) > 9) this.dragged = true;
        if(this.dragged&&this.touchLast&&!this.state.cameraLocked)this.view3d.orbitCamera((p.x-this.touchLast.x)*.22,-(p.y-this.touchLast.y)*.16);
        this.touchLast = { x: p.x, y: p.y };
    }
    private onTouchEnd(event:EventTouch):void{
        const id = this.touchId(event);
        if (!this.worldTouches.has(id)) return;
        this.worldTouches.delete(id);
        const remaining = this.syncWorldTouches(event);
        if (this.worldTouches.size || remaining > 0) {
            this.dragged = true; this.cameraGesture = true; this.pinchDistance = 0;
            if (this.worldTouches.size) return;
        }
        if(this.touchStart&&!this.dragged&&!this.cameraGesture&&!this.busy){
            const p=event.getLocation();
            if(this.panel==='harvest'){
                const target=this.view3d.pickLifeHarvestTarget(p.x,p.y);
                if(target==='basket'){
                    if((this.state.life?.v61?.firstHarvest.picked||0)<2)this.lifeSession.card('life:harvest-pick');
                    else this.lifeSession.card('life:harvest-bundle:'+(this.lifeSession.currentBundle===0?1:0));
                }else if(target)this.lifeSession.placeHarvest(target);
                else{
                    const hit=this.view3d.pointFromScreen(p.x,p.y);
                    if(hit&&!this.view3d.moveToPoint(hit.x,hit.z))this.tell('这里暂时无法安全到达。沿小路换一侧靠近。');
                }
            }else if(this.panel==='none'){
                const npc=this.lifeSession.active()?this.view3d.pickLifeNpc(p.x,p.y):null;
                const target=this.lifeSession.active()?this.view3d.pickLifeTarget(p.x,p.y):null;
                if(npc){this.contextualNpc=npc.npcId;this.contextualTarget=npc.targetId;this.contextualLabel='与'+npc.label+'交谈';this.render();}
                else if(target){
                    if(this.lifeSession.selectedBedItem&&target.targetId==='life-ward')this.lifeSession.interactTarget(target.targetId);
                    else{this.contextualNpc='';this.contextualTarget=target.targetId;this.contextualLabel='互动 · '+target.label;this.render();}
                }else{
                    this.contextualTarget='';this.contextualNpc='';
                    const hit=this.view3d.pointFromScreen(p.x,p.y);
                    if(hit&&!this.view3d.moveToPoint(hit.x,hit.z))this.tell('这里暂时无法安全到达。沿小路换一侧靠近。');
                }
            }
        }
        if(this.dragged)this.persist();
        this.onTouchCancel();
    }
    private onTouchCancel(event?: EventTouch): void {
        if (event) {
            this.worldTouches.delete(this.touchId(event));
            if (this.worldTouches.size) {
                this.dragged = true; this.cameraGesture = true; this.pinchDistance = 0; return;
            }
        }
        this.worldTouches.clear();
        this.touchStart = undefined; this.touchLast = undefined; this.dragged = false; this.pinchDistance = 0; this.cameraGesture = false;
    }

    update(dt: number): void {
        if (!this.alive) return;
        const step = Math.min(.1, Math.max(0, dt)); this.clock += step;
        this.view3d.update(step);
        this.syncLifeHarvestTargets();
        this.hud.updateChrome?.(step);
        this.second += step; this.statusTick += step; this.saveTick += step;
        if(this.second>=1){this.second=0;this.advance();if(this.lifeSession.active())this.lifeSession.discover();this.hud.updateTimers(Date.now());}
        if (this.statusTick >= .3) { this.statusTick = 0; this.render(); }
        if (this.saveTick >= 15) { this.saveTick = 0; this.persist(); }
    }
    private context(): V4Context {
        const view = this.view3d as WorldV4View & { getInteractionContext?: () => Partial<V4Context> };
        return {
            position: this.view3d.playerPosition, vehiclePosition: this.view3d.vehiclePosition,
            driving: this.view3d.driving, ropeState: this.state.rope.state, ropeTargetId: this.state.rope.targetId,
            ...view.getInteractionContext?.(),
        };
    }
    private advance(): void {
        const result = advanceV4Time(this.state, Date.now());
        this.state = result.state;
        if (result.events.length) { this.events(result.events); this.persist(); this.synchronize(); }
    }
    private persist(): boolean {
        // Pose and mission/cargo share the same atomic save. A bearing winch
        // must never resume with its vehicle reset to the camp.
        if (this.view3d) {
            const result = reduceV4(this.state, { type: 'travel.save', snapshot: {
                player: this.view3d.playerPosition, vehicle: this.view3d.vehiclePosition, driving: this.view3d.driving,
            } }, this.context(), Date.now());
            if (result.ok) { this.state = result.state; this.events(result.events); }
        }
        if(this.view3d)this.state.cameraPose=this.view3d.getCameraPose();
        const saved=this.storage.save(this.state).ok;
        if(saved)this.storageNoticeDismissed=false;
        return saved;
    }
    private apply(input: V4Action): V4Result {
        const before = this.objective();
        const result = reduceV4(this.state, input, this.context(), Date.now());
        this.state = result.state;
        // A rejected user action may still have completed a timed project while
        // advancing the real clock. Keep those valid events saved and visible.
        if (result.ok || result.events.length) {
            this.persist();
            const win = result.ok && result.events.find(e => e.type === 'missionComplete');
            if (win) {
                const rewards = result.events.filter(e => e.type === 'reward');
                this.lastSettlement = {
                    title: before?.definition.title || '救援完成',
                    coins: rewards.reduce((n, e) => n + (e.coins || 0), 0),
                    parts: rewards.reduce((n, e) => n + (e.parts || 0), 0),
                    description: this.state.story.completed === 24
                        ? '星灯重新亮起了。新的巡护、伙伴心愿和家园装饰，等着我们继续。'
                        : '每一段重新连通的路，都让回家的旅程更安心。',
                };
                this.panel = 'settlement'; this.actions.success();
            }
            this.events(result.events); this.synchronize();
        }
        if (result.message) this.tell(result.message);
        return result;
    }
    private events(events: V4Event[]): void {
        const completion = events.find(e => e.type === 'upgradeCompleted');
        if (completion) { this.notice = completion.message; this.noticeUntil = this.clock + 8; this.actions.success(); }
    }
    private synchronize(): void {
        const current = getV4Objective(this.state);
        const completed = current ? current.definition.steps.slice(0, current.mission.stepIndex) : [];
        const lastUnload = completed.map(s => s.verb).lastIndexOf('unload');
        const cargoOrigins = completed.slice(lastUnload + 1)
            .filter(s => s.verb === 'load' && getV4Target(s.targetId)?.kind === 'animal').map(s => s.targetId);
        this.view3d.setProgress({
            storyCompleted: this.state.story.completed, pets: this.state.pets, companions: this.state.companions,
            levels: this.state.levels, flags: this.state.flags, projects: this.state.projects, life: this.state.life,
            decorations: this.state.decorations, rope: this.state.rope, cargo: this.state.mission?.cargo, cargoOrigins,
        });
        const o = this.objective(), lifeObjective = this.lifeSession.active() ? this.lifeSession.objective() : null;
        this.view3d.setObjective(this.lifeSession.active()
            ? lifeObjective ? { targetId: lifeObjective.step.targetId, verb: lifeObjective.step.verb, radius: 4.2 } : null
            : o ? { targetId: o.step.targetId, verb: o.step.verb, radius: o.step.radius, companion: o.step.companion } : null);
        this.render();
    }
    private objective(): V4Objective | null {
        const base = getV4Objective(this.state);
        if (!base || this.alternativeKey !== `${base.mission.instanceId}:${base.step.id}`) return base;
        const route = base.step.alternatives?.find(a => a.targetId === this.alternativeTarget);
        const target = route && getV4Target(route.targetId);
        return route && target ? { ...base, target, step: { ...base.step, ...route, driving: undefined, rope: undefined } } : base;
    }
    private tell(message: string): void { this.notice = message; this.noticeUntil = this.clock + 8; this.render(); }
    private storedNotice(): string { return this.storage.notice() || this.actions.externalNotice?.() || ''; }

    /** Save the current snapshot only; leaving cannot repeat a story step,
     * purchase or reward. Failed asset exits retain their own recovery view. */
    private leaveWorld(id: 'home.open' | 'challenges.open', showFailure = true): boolean {
        if (!this.alive) return false;
        const leave = id === 'home.open' ? this.actions.home : this.actions.challenges;
        if (!leave) return false;
        this.cancelAd();
        if (!this.persist()) {
            if (showFailure) this.tell(this.storage.notice() || '进度还没有保存，请重试后再切换玩法。');
            return false;
        }
        leave.call(this.actions); return true;
    }

    /** Navigation is real movement; arriving never completes a mission by itself. */
    guide(): void {
        if (this.busy) return;
        if (this.lifeSession.active()) { this.lifeSession.guide(); return; }
        const o = this.objective();
        if (!o) { this.openPanel('contracts'); return; }
        this.openPanel('none');
        const needsVehicle = ['attach', 'pull', 'load', 'unload'].includes(o.step.verb);
        const longJourney = this.view3d.distanceToTarget(o.step.targetId) > 14;
        if (!this.view3d.driving && this.state.rope.state !== 'loadlocked'
            && (needsVehicle || longJourney)
            && distance(this.view3d.vehiclePosition, o.target.position) > o.step.radius) {
            const bus = this.view3d.vehiclePosition;
            if (distance(this.view3d.playerPosition, bus) <= 5) this.view3d.setDriving(true);
            else {
                this.view3d.moveToPoint(bus.x, bus.z);
                this.tell('先回到救援车旁，再点击前往任务。沿途也可以自由走动。');
                return;
            }
        }
        if (!this.view3d.moveToTarget(o.step.targetId)) this.tell('前方需要绕行。点击地面选择一条安全小路。');
        else this.tell(`前往${o.target.label}。到达后再决定如何操作。`);
    }
    primary(): void {
        if (!this.alive || this.busy) return;
        if (this.lifeSession.active()) { this.lifeSession.primary(); return; }
        const o = this.objective();
        if (!o) { this.openPanel('contracts'); return; }
        if (this.view3d.distanceToTarget(o.step.targetId) > o.step.radius) { this.guide(); return; }
        if (this.view3d.driving && o.step.driving === false) {
            this.view3d.setDriving(false); this.tell('已经停稳下车，可以开始操作。'); return;
        }
        if (o.step.companion && !this.state.companions.includes(o.step.companion)) {
            this.openPanel('pets'); this.tell(`这一步需要${PET_NAME[o.step.companion]}同行。`); return;
        }
        if (o.step.verb === 'pull' && distance(this.view3d.vehiclePosition, o.target.position) > 2.4) {
            this.drive();
            this.tell('牵引需要救援车一起到场。先回车旁上车，再将车停在标记的坚实工作位。');
            return;
        }
        const result = this.apply({ type: 'mission', verb: o.step.verb, targetId: o.step.targetId });
        if (!result.ok) return;
        const revision = ++this.revision;
        this.busy = o.step.label; this.render();
        void this.view3d.playAction(o.step.verb, { targetId: o.step.targetId, companion: o.step.companion,
            duration: o.step.verb === 'pull' ? 1.8 : ['load', 'unload'].includes(o.step.verb) ? 1.65 : 1.2 })
            .catch(error => { console.warn('救援演出未完成', error); })
            .then(() => { if (this.alive && revision === this.revision) { this.busy = ''; this.render(); } });
    }
    private drive(): void {
        if (this.busy) return;
        if (this.view3d.driving) { this.view3d.setDriving(false); this.tell('下车了。点击工作点周围的地面靠近。'); return; }
        if (this.state.rope.state === 'loadlocked') { this.tell('绞盘正在承重。先固定好负载，车才能驶离。'); return; }
        const p = this.view3d.vehiclePosition;
        if (distance(this.view3d.playerPosition, p) > 5) {
            if (this.view3d.moveToPoint(p.x, p.z)) this.tell('先回到救援车旁，再点击驾驶。');
            return;
        }
        this.view3d.setDriving(true); this.tell('出发！点击道路选择目的地，拖动查看四周。');
    }
    openPanel(panel: WorldV4Panel): void {
        if (!this.alive) return;
        if(panel!==this.panel)this.cancelDiaryCapture();
        if (this.pendingAd && panel !== this.panel) this.cancelAd();
        const changedActivity = ['life','care','shop','homestead','business','journal','farm','inventory','dialogue','npcs','animal','placement','harvest'].includes(panel) && this.state.activity !== 'life';
        if (changedActivity) this.state.activity = 'life';
        this.panel = panel; this.onTouchCancel();
        if (changedActivity) { this.persist(); this.synchronize(); } else this.render();
        if(panel==='journal')this.openDiaryMemory(this.diaryMemory);
    }
    private cancelDiaryCapture():void{
        this.diaryGeneration++;this.diaryWaitCancel?.();this.diaryWaitCancel=undefined;this.diaryRestore?.();this.diaryRestore=undefined;
        this.diaryShareRestore?.();this.diaryShareRestore=undefined;
        if(this.hud?.root.isValid)this.hud.root.active=true;
        if(this.diaryStatus==='capturing')this.diaryStatus=this.diaryPhotos[this.diaryMemory]?'ready':'failed';
    }
    private openDiaryMemory(memory:LifeDiaryMemory,refresh=false):void{
        if(!this.alive||this.panel!=='journal')return;
        this.cancelDiaryCapture();this.diaryMemory=memory;
        if(!lifeDiaryPhotoAvailable(this.state.life,memory)){this.diaryStatus='locked';this.render();return;}
        if(this.diaryPhotos[memory]&&!refresh){this.diaryStatus='ready';this.render();return;}
        void this.takeDiaryPhoto(memory);
    }
    private async takeDiaryPhoto(memory:LifeDiaryMemory):Promise<void>{
        const generation=++this.diaryGeneration;
        const current=()=>this.alive&&this.foreground&&this.panel==='journal'&&this.diaryMemory===memory&&generation===this.diaryGeneration;
        this.diaryStatus='capturing';this.render();
        const restore=this.view3d.prepareLifeDiaryPhoto(memory);
        if(!restore){this.diaryStatus='failed';this.render();return;}
        this.diaryRestore=restore;this.hud.root.active=false;
        try{
            // One complete frame establishes the temporary actors and camera;
            // captureGameShare reads only after the following actual draw.
            await new Promise<void>(resolve=>{let ended=false;const finish=()=>{if(ended)return;ended=true;clearTimeout(timer);director.off(Director.EVENT_AFTER_DRAW,finish);if(this.diaryWaitCancel===finish)this.diaryWaitCancel=undefined;resolve();};const timer=setTimeout(finish,1500);this.diaryWaitCancel=finish;director.once(Director.EVENT_AFTER_DRAW,finish);});
            if(!current())return;
            const capture=await captureGameShare({mode:'world',isCurrent:current});
            if(!current())return;
            restore();this.diaryRestore=undefined;this.hud.root.active=true;
            const preview=await loadGameCapturePreview(capture,current);
            if(!current()){preview?.destroy();return;}
            if(!preview){this.diaryStatus='failed';this.tell('这次留影没有完成，园区进度没有改变。');return;}
            const old=this.diaryPhotos[memory];
            this.diaryPhotos[memory]={capture,preview};this.diaryStatus='ready';this.diaryRevision++;
            this.render();old?.preview.destroy();
        }catch(error){if(current()){this.diaryStatus='failed';console.warn('归园留影未完成',error);}}
        finally{restore();if(this.diaryRestore===restore)this.diaryRestore=undefined;
            if(current()){this.hud.root.active=true;if(this.diaryStatus==='capturing')this.diaryStatus='failed';this.render();}}
    }
    private async shareDiary():Promise<void>{
        const photo=this.diaryPhotos[this.diaryMemory];
        if(this.diarySharePending||!photo||this.diaryStatus!=='ready'||this.panel!=='journal'||adActivity.getSnapshot().fullscreen)return;
        const prepared=this.hud.prepareDiaryShare();
        if(!prepared){this.tell('纪念卡暂时无法生成，请稍后重试。');return;}
        this.diarySharePending=true;this.diaryShareRestore=prepared.restore;const generation=this.diaryGeneration;
        const current=()=>this.alive&&this.foreground&&this.panel==='journal'&&generation===this.diaryGeneration&&!adActivity.getSnapshot().fullscreen;
        try{
            const capture=await captureGameShare({mode:'world',region:prepared.region,isCurrent:current});
            prepared.restore();if(this.diaryShareRestore===prepared.restore)this.diaryShareRestore=undefined;
            if(!current())return;
            const result=await shareGame({mode:'world',capture});
            if(!current()||result==='cancelled')return;
            this.tell(result==='opened'?'已打开分享，请选择发送对象。':result==='downloaded'?'这张归园留影已下载。':'当前环境暂时无法分享图片，请稍后重试。');
        }finally{prepared.restore();if(this.diaryShareRestore===prepared.restore)this.diaryShareRestore=undefined;this.diarySharePending=false;}
    }
    /** Action IDs are shared by native Cocos buttons and the visible preview test panel. */
    card(id: string): void {
        if (!this.alive || (this.busy && !id.startsWith('settings.'))) return;
        if(id.startsWith('journal:memory:')){const memory=id.slice('journal:memory:'.length);if(memory==='home'||memory==='harvest'||memory==='bridge')this.openDiaryMemory(memory);return;}
        if(id==='journal:retry'){this.openDiaryMemory(this.diaryMemory,true);return;}
        if(id==='journal:share'){void this.shareDiary();return;}
        if (id === 'hud.toggle') {
            if (this.panel !== 'none' || this.storage.getStatus() !== 'ready') return;
            // A UI tap must not finish an older world gesture or pick a path.
            this.onTouchCancel();
            this.state.hudCollapsed = this.state.hudCollapsed !== true;
            this.persist(); this.render(); return;
        }
        if (id === 'activity:life' || id === 'activity:rescue') {
            this.state.activity = id === 'activity:life' ? 'life' : 'rescue';
            this.panel = 'none'; this.persist(); this.synchronize();
            this.tell(this.storage.notice() || (this.state.activity === 'life' ? '继续经营自己的园子，救援进度已经保留。' : '回到原救援线路，生活剧情和园区成果都已保留。')); return;
        }
        if (id === 'camera.lock') {
            this.state.cameraLocked = !this.state.cameraLocked;
            this.view3d.setCameraLocked?.(this.state.cameraLocked);
            this.persist(); this.render(); this.tell(this.state.cameraLocked ? '视角已固定，镜头跟随人物。' : '自由视角已开启，可以拖动旋转。'); return;
        }
        if(id==='context.perform'){const target=this.contextualTarget,npc=this.contextualNpc;if(!target)return;
            const actor=npc?this.view3d.getLifeNpcInteraction(npc):null;
            if(actor&&actor.distance>4.5){this.view3d.moveToPoint(actor.position.x,actor.position.z);this.tell('走近'+actor.label+'，再与对方交谈。');return;}
            if(!actor&&this.view3d.distanceToTarget(target)>4.5){this.lifeSession.guide(target);return;}
            this.contextualTarget='';this.contextualNpc='';if(npc)this.lifeSession.npc(npc);else this.lifeSession.interactTarget(target);this.render();return;}
        if(this.lifeSession.card(id)){this.contextualTarget='';this.contextualNpc='';return;}
        if (id === 'mission.perform') { this.primary(); return; }
        if (id === 'mission.guide') { this.guide(); return; }
        if (id === 'route.default') { this.alternativeKey = ''; this.alternativeTarget = ''; this.synchronize(); this.guide(); return; }
        if (id.startsWith('route:')) {
            const o = getV4Objective(this.state), targetId = id.slice(6);
            if (!o?.step.alternatives?.some(a => a.targetId === targetId)) return;
            this.alternativeKey = `${o.mission.instanceId}:${o.step.id}`; this.alternativeTarget = targetId;
            this.synchronize(); this.guide(); return;
        }
        if (id === 'vehicle.toggle') { this.drive(); return; }
        if (id === 'camera.reset') { this.view3d.resetCamera();this.persist();this.tell('视角已回正。'); return; }
        if (id === 'settings.sound') { this.actions.sound(); this.render(); return; }
        if (id === 'settings.music') { this.actions.music(); this.render(); return; }
        if (id === 'settings.storyHints') {
            this.state.storyHints = this.state.storyHints !== true;
            this.persist(); this.render(); return;
        }
        if (id.startsWith('settings.quality:')) {
            const quality=id.slice('settings.quality:'.length);
            if(quality==='auto'||quality==='smooth'||quality==='fine'){
                this.state.quality=quality;this.view3d.setQuality?.(quality);this.persist();this.render();
            }
            return;
        }
        if(id==='storage.stay'){this.storageNoticeDismissed=true;this.render();return;}
        if (id === 'storage.retry') { this.persist(); this.render(); return; }
        if (id === 'home.open' || id === 'challenges.open') {
            this.leaveWorld(id); return;
        }
        if (id === 'supply.collect') { this.apply({ type: 'supply.collect' }); return; }
        if (id === 'contracts.refresh') { this.apply({ type: 'contract.refresh' }); return; }
        if (id === 'contracts.cancel') { this.apply({ type: 'contract.cancel' }); this.openPanel('none'); return; }
        if (id === 'settlement.next') { this.openPanel('none'); return; }
        if (id.startsWith('panel:')) { this.openPanel(id.slice(6) as WorldV4Panel); return; }
        if (id.startsWith('region:')) {
            const r = WORLD_V4_REGIONS.find(r => r.id === id.slice(7));
            if (!r || (!this.lifeSession.active() && this.state.story.completed < REGION_GATES[r.id])) return;
            this.openPanel('none');
            if (!this.view3d.moveToPoint(r.entry.x, r.entry.z)) this.tell('这条路还需要修复，沿可见的便道试试。');
            else this.tell(`沿道路前往${r.name}。可以随时停下探索。`);
            return;
        }
        if (id.startsWith('accept:')) {
            const r = this.apply({ type: 'contract.accept', contractId: id.slice(7) });
            if (r.ok) this.openPanel('none'); return;
        }
        if (id.startsWith('upgrade:')) {
            const trackId = id.slice(8) as V4TrackId;
            if (WORLD_V4_TRACKS.some(t => t.id === trackId)) this.apply({ type: 'upgrade.start', trackId });
            return;
        }
        if (id.startsWith('project:')) { this.selectedProject = id.slice(8); this.openPanel('project'); return; }
        if (id.startsWith('inspect:vehicle:')) {
            const track = id.slice(16) as V4TrackId;
            if (['winch', 'tyres', 'cabin'].includes(track)) { this.selectedGarageTrack = track; this.render(); }
            return;
        }
        if (id.startsWith('inspect:pet:')) {
            const pet = id.slice(12) as V4Pet;
            if (PETS.includes(pet)) { this.selectedCompanion = pet; this.render(); }
            return;
        }
        for (const [prefix, type] of [['pause:', 'upgrade.pause'], ['resume:', 'upgrade.resume'], ['cancel:', 'upgrade.cancel'], ['finish:', 'upgrade.finish']] as const) {
            if (id.startsWith(prefix)) { this.apply({ type, projectId: id.slice(prefix.length) }); return; }
        }
        if (id.startsWith('watch:')) { void this.watchAd(id.slice(6)); return; }
        if (id.startsWith('voucher:')) { this.apply({ type: 'voucher.use', projectId: id.slice(8) }); return; }
        if (id.startsWith('pet:')) {
            const pet = id.slice(4) as V4Pet;
            if (!PETS.includes(pet) || !this.state.pets[pet]) return;
            const list = this.state.companions.includes(pet) ? this.state.companions.filter(p => p !== pet) : [...this.state.companions, pet];
            const max = this.state.story.completed >= 14 ? 2 : 1;
            this.apply({ type: 'companion.set', companions: list.length > max ? list.slice(-max) : list }); return;
        }
        if (id.startsWith('decor.select:')) { this.selectedDecor = id.slice(13); this.render(); return; }
        if (id.startsWith('decor.unlock:')) { this.apply({ type: 'decoration.unlock', decorationId: id.slice(13) }); return; }
        if (id.startsWith('slot:')) { this.selectedSlot = id.slice(5); this.render(); return; }
        if (id === 'decor.place') { this.apply({ type: 'decoration.place', decorationId: this.selectedDecor, slotId: this.selectedSlot }); return; }
        if (id === 'decor.rotate') { this.apply({ type: 'decoration.rotate', slotId: this.selectedSlot }); return; }
        if (id === 'decor.store') { this.apply({ type: 'decoration.store', slotId: this.selectedSlot }); return; }
    }

    private cancelAd(): void {
        const id = this.pendingAd; this.pendingAd = ''; this.video.cancel();
        if (id) { this.state = reduceV4(this.state, { type: 'ad.cancel', requestId: id }, this.context(), Date.now()).state; this.persist(); }
        this.busy = '';
    }
    private async watchAd(projectId: string): Promise<void> {
        if (!this.adsEnabled || !this.video.available || this.pendingAd || this.busy) return;
        const quote = getV4AdQuote(this.state, projectId, Date.now());
        if (!quote.ok) { this.tell(quote.reason); return; }
        const request = this.apply({ type: 'ad.request', projectId });
        if (!request.ok) return;
        const pending = this.state.ads.requests.find(r => r.projectId === projectId && r.status === 'pending');
        if (!pending) return;
        const id = this.pendingAd = pending.id;
        this.busy = '正在打开可选的奖励视频…'; this.render();
        const result = await this.video.watch().catch(() => 'unavailable' as const);
        if (!this.alive || this.pendingAd !== id) return;
        this.pendingAd = ''; this.busy = '';
        this.apply({ type: 'ad.settle', requestId: id, completed: result === 'completed' });
        if (result !== 'completed') this.tell('这次没有完成观看，工程会继续正常计时。');
    }

    private trackCards(category?: 'vehicle' | 'habitat'): WorldV4Card[] {
        return WORLD_V4_TRACKS.filter(t => !category || t.category === category).map(t => {
            const q = getV4UpgradeQuote(this.state, t.id, Date.now());
            const p = this.state.projects.find(p => p.trackId === t.id && (p.status === 'running' || p.status === 'paused'));
            const locked = this.state.story.completed < t.unlockStory;
            let stats: WorldV4Card['stats'];
            if (t.category === 'vehicle') {
                const current = getV4Capabilities(this.state);
                const next = getV4Capabilities({ ...this.state, levels: { ...this.state.levels,
                    [t.id]: Math.min(10, p?.toLevel || q.toLevel) } });
                const change = (before: number, after: number, suffix = '') =>
                    before === after ? before + suffix : before + ' → ' + after + suffix;
                stats = t.id === 'winch' ? [
                    { label: '牵引范围', value: change(current.winchRange, next.winchRange, ' 米') },
                    { label: '牵引力', value: change(Math.round(current.pullForce * 100), Math.round(next.pullForce * 100), '%') },
                ] : t.id === 'tyres' ? [
                    { label: '抓地力', value: change(Math.round(current.grip * 100), Math.round(next.grip * 100), '%') },
                ] : [
                    { label: '工具位', value: change(current.toolSlots, next.toolSlots) },
                    { label: '接送位', value: change(current.seats, next.seats) },
                ];
                if (this.state.levels[t.id] < 10) stats.push(
                    { label: p ? '已用金币' : '金币', value: p ? p.coinsPaid : q.coins },
                    { label: p ? '已用零件' : '零件', value: p ? p.partsPaid : q.parts },
                    { label: p ? '原工期' : '工期', value: duration(p ? p.originalDurationMs : q.durationMs) },
                );
            }
            return {
                id: t.id, title: t.name, icon: TRACK_ICON[t.id], badge: `Lv.${this.state.levels[t.id]}`,
                description: locked ? `完成第 ${t.unlockStory} 项救援后开放` : this.trackBenefit(t.id),
                subtitle: p ? `正在升级到 Lv.${p.toLevel}` : this.state.levels[t.id] >= 10 ? '已达到最高等级' : `下一等级 · ${q.coins} 金币 / ${q.parts} 零件`,
                footnote: p ? p.status === 'paused' ? '已暂停，可以在工程中继续' : '升级期间仍可使用' : q.ok ? duration(q.durationMs) : q.reason,
                timer: p && p.status === 'running' ? { id: p.id, endsAt: p.updatedAtMs + remaining(p), totalMs: p.originalDurationMs } : undefined,
                stats,
                action: p ? action(`project:${p.id}`, '查看工程') : action(`upgrade:${t.id}`, q.durationMs ? '开始升级' : '立即升级', q.ok),
            };
        });
    }
    private trackBenefit(id: V4TrackId): string {
        const cap = getV4Capabilities(this.state);
        if (id === 'winch') return `当前牵引范围 ${cap.winchRange} 米 · 升级让站位更从容`;
        if (id === 'tyres') return '更稳的抓地力，更顺畅的林间驾驶';
        if (id === 'cabin') return `${cap.seats} 个座位 · ${cap.toolSlots} 个工具位${cap.cooling ? ' · 已有温控' : ''}`;
        return '住区会逐渐变大，出现新的玩耍与休憩空间';
    }
    private projectCards(): WorldV4Card[] {
        const live = this.state.projects.filter(p => p.status === 'running' || p.status === 'paused')
            .sort((a, b) => Number(a.status === 'paused') - Number(b.status === 'paused'));
        return live.map(p => ({
            id: p.id, title: `${WORLD_V4_TRACKS.find(t => t.id === p.trackId)?.name} · Lv.${p.toLevel}`,
            icon: TRACK_ICON[p.trackId], badge: p.status === 'paused' ? '已暂停' : '施工中',
            description: p.status === 'paused' ? '当前工程暂停，恢复后继续计时。' : '离开游戏也会继续。原有装备仍然可用。',
            timer: p.status === 'running' ? { id: p.id, endsAt: p.updatedAtMs + remaining(p), totalMs: p.originalDurationMs } : undefined,
            subtitle: `剩余 ${duration(remaining(p))}`, action: action(`project:${p.id}`, '查看工程'),
        }));
    }
    private projectDetail(): WorldV4Card[] {
        const p = this.state.projects.find(p => p.id === this.selectedProject);
        if (!p) return [{ id: 'empty-project', title: '目前没有这项工程', description: '回营地工程查看正在进行的建设。', action: action('panel:construction', '返回工程') }];
        const left = remaining(p), live = p.status === 'running' || p.status === 'paused';
        const buttons: WorldV4Action[] = [];
        if (p.status === 'running' && left <= 60_000) buttons.push(action(`finish:${p.id}`, '免费完成'));
        if (p.status === 'running') buttons.push(action(`pause:${p.id}`, '暂停工程', true, 'secondary'));
        if (p.status === 'paused') buttons.push(action(`resume:${p.id}`, '继续工程'));
        if (live) buttons.push(action(`cancel:${p.id}`, '取消并全额返还材料', true, 'quiet'));
        const ad = getV4AdQuote(this.state, p.id, Date.now());
        // A disabled entitlement is absent, never a false reward or a dead advertising button.
        if (this.adsEnabled && this.video.available && ad.ok) buttons.unshift(action(`watch:${p.id}`, `看视频 · 减少 ${formatV4Duration(ad.quoteMs)}`));
        if (live && this.state.ads.voucherMs > 0) buttons.push(action(`voucher:${p.id}`, '使用补偿时间'));
        return [{
            id: p.id, title: `${WORLD_V4_TRACKS.find(t => t.id === p.trackId)?.name} → Lv.${p.toLevel}`,
            icon: TRACK_ICON[p.trackId], badge: p.status === 'completed' ? '已完成' : p.status === 'cancelled' ? '已取消' : p.status === 'paused' ? '已暂停' : '正在建设',
            description: live ? '可以继续救援，也可以同时建设另外两项。等待期间不会失去原有能力。' : '返回车库或营地，查看目前的成长。',
            stats: [{ label: '原工期', value: duration(p.originalDurationMs) }, { label: '剩余时间', value: duration(left) }],
            timer: p.status === 'running' ? { id: p.id, endsAt: p.updatedAtMs + left, totalMs: p.originalDurationMs, readyLabel: '工程完成' } : undefined,
            actions: buttons.length ? buttons : [action('panel:construction', '回到营地工程')],
        }];
    }
    private companionCards(): WorldV4Card[] {
        return PETS.map((pet, i) => ({
            id: pet, title: PET_NAME[pet], icon: pet, badge: this.state.companions.includes(pet) ? '同行中' : this.state.pets[pet] ? '在家休息' : '等待救援',
            description: PET_ROLE[pet], subtitle: this.state.pets[pet] ? '基础协作能力已经开放' : `完成第 ${[1, 2, 18][i]} 项救援，与它相遇`,
            selected: this.state.companions.includes(pet),
            action: action(`pet:${pet}`, this.state.companions.includes(pet) ? '留在家园' : '一起出发', this.state.pets[pet], 'secondary'),
        }));
    }
    private decorCards(): WorldV4Card[] {
        const owned = this.state.decorations.unlocked;
        const cards: WorldV4Card[] = WORLD_V4_DECORATIONS.map(d => ({
            id: d.id, title: d.name, icon: 'decor', selected: this.selectedDecor === d.id,
            subtitle: owned.includes(d.id) ? '已经收藏 · 可布置' : `${d.coins} 金币`,
            action: owned.includes(d.id) ? action(`decor.select:${d.id}`, this.selectedDecor === d.id ? '已选择' : '选择摆件', true, 'secondary')
                : action(`decor.unlock:${d.id}`, '收集摆件', this.state.coins >= d.coins),
        }));
        const selected = this.state.decorations.placed.find(p => p.slotId === this.selectedSlot);
        cards.unshift({
            id: 'place-selection', title: `布置 · ${WORLD_V4_DECOR_SLOTS.find(s => s.id === this.selectedSlot)?.name || ''}`,
            description: `当前摆件：${WORLD_V4_DECORATIONS.find(d => d.id === this.selectedDecor)?.name || '请选择'}。选择下方空地，放置后回到世界查看。`,
            actions: [action('decor.place', '放在这里', owned.includes(this.selectedDecor)), action('decor.rotate', '旋转', !!selected, 'secondary'), action('decor.store', '收回', !!selected, 'quiet')],
        });
        cards.push(...WORLD_V4_DECOR_SLOTS.map(s => {
            const p = this.state.decorations.placed.find(p => p.slotId === s.id);
            return { id: s.id, title: s.name, subtitle: p ? WORLD_V4_DECORATIONS.find(d => d.id === p.decorationId)?.name : '一块可以自由布置的空地',
                selected: this.selectedSlot === s.id, action: action(`slot:${s.id}`, this.selectedSlot === s.id ? '已选中' : '选择这里', true, 'quiet') };
        }));
        return cards;
    }
    private frame(): WorldV4HUDFrame {
        const o = this.objective(), near = !!o && this.view3d.distanceToTarget(o.step.targetId) <= o.step.radius;
        let primary = '领取新的救援委托';
        if (o) {
            primary = near ? this.view3d.driving && o.step.driving === false ? '停车下车' : o.step.label : `前往${o.target.label}`;
            if (near && o.step.companion && !this.state.companions.includes(o.step.companion)) primary = `带上${PET_NAME[o.step.companion]}`;
        }
        const f: WorldV4HUDFrame = {
            mode: this.region === 'camp' ? 'home' : 'explore', location: WORLD_V4_REGIONS.find(r => r.id === this.region)?.name || '归园营地',
            coins: this.state.coins, parts: this.state.parts, progress: `救援 ${this.state.story.completed} / 24`,
            taskTitle: o?.definition.title || '新的日常，新的心愿', taskDescription: o ? o.step.label + (o.step.alternatives?.length ? ' · 可选择清障或绕行' : '') : '去委托板看看，或把营地装扮成喜欢的样子。',
            taskProgress: o ? `${o.progress}  ·  ${Math.ceil(this.view3d.distanceToTarget(o.step.targetId))} 米` : '自由探索',
            primary: action('mission.perform', primary, !this.busy),
            secondary: o?.step.alternatives?.length ? action('panel:contracts', '选择清障或绕行', !this.busy, 'secondary')
                : action('vehicle.toggle', this.view3d.driving ? '停车下车' : distance(this.view3d.playerPosition, this.view3d.vehiclePosition) > 5 ? '返回救援车' : '驾驶救援车', !this.busy, 'secondary'),
            notice: this.storedNotice() || (this.clock < this.noticeUntil ? this.notice : this.state.rope.state === 'loadlocked' ? '绞盘正在承重 · 固定好负载后再开车' : ''),
            panel: this.panel, panelTitle: TITLES[this.panel], soundOn: this.actions.soundOn(), musicOn: this.actions.musicOn(),
            storyHints: this.state.storyHints === true, homeAvailable: typeof this.actions.home === 'function',
            cameraLocked:this.state.cameraLocked!==false,quality:this.state.quality||'auto',saveReady:this.storage.getStatus()==='ready',
            hudCollapsed:this.state.hudCollapsed===true,cameraOffset:this.view3d.hasCameraOffset(),
            contextAction:this.contextualTarget?{id:'context.perform',label:(this.contextualNpc?(this.view3d.getLifeNpcInteraction(this.contextualNpc)?.distance||0):this.view3d.distanceToTarget(this.contextualTarget))>4.5?'靠近后互动':this.contextualLabel}:undefined,
            companions: this.state.companions.map(p => ({ id: p, name: PET_NAME[p], icon: p, selected: true })),
            busy: this.busy || undefined,
            diary:this.panel==='journal'?{memory:this.diaryMemory,status:this.diaryStatus,revision:this.diaryRevision,
                photos:{home:this.diaryPhotos.home?.preview.frame,harvest:this.diaryPhotos.harvest?.preview.frame,bridge:this.diaryPhotos.bridge?.preview.frame},
                available:{home:lifeDiaryPhotoAvailable(this.state.life,'home'),harvest:lifeDiaryPhotoAvailable(this.state.life,'harvest'),bridge:lifeDiaryPhotoAvailable(this.state.life,'bridge')},
                frame:this.actions.challengeDiaryFrame?.()}:undefined,
        };
        if (this.storage.getStatus() !== 'ready'&&!this.storageNoticeDismissed) f.error = { message: this.storage.notice(), retry: action('storage.retry', '重试保存'),stay:action('storage.stay','继续留在游戏中',true,'quiet') };
        switch (this.panel) {
        case 'map':
            f.panelDescription = '十片相连区域。小镇采购、育幼、农场、湿地与游客谷，各有自己的生活。';
            f.mapNodes = WORLD_V4_REGIONS.map((r) => ({
                id: r.id, title: r.name, x: (r.center.x + 140) / 280, y: (110 - r.center.z) / 300,
                locked: !this.lifeSession.active() && this.state.story.completed < REGION_GATES[r.id], selected: this.region === r.id,
                badge: r.id === this.region ? '你在这里' : LIFE_REGIONS.some(v => v.id === r.id) ? '生活新区' : '救援与探索',
                action: action(`region:${r.id}`, '沿路前往', this.lifeSession.active() || this.state.story.completed >= REGION_GATES[r.id]),
            }));
            f.panelActions = [action('mission.guide', '前往当前任务'), action('camera.lock', this.state.cameraLocked ? '解锁视角' : '固定视角', true, 'quiet')]; break;
        case 'garage':
            f.selectedTab = this.selectedGarageTrack;
            f.panelDescription = '先快速成长，再慢慢打磨。升级中的装备仍能使用。';
            f.cards = this.trackCards('vehicle'); f.panelActions = [action('panel:construction', '查看全部工程', true, 'secondary')]; break;
        case 'construction':
            f.panelDescription = `免费并行工程 ${this.state.projects.filter(p => p.status === 'running').length} / 3 · 彼此不会减速`;
            f.cards = this.projectCards();
            if (this.state.supply.unlocked) f.cards.push({ id: 'supply', title: '今日补给', icon: 'box', description: '每 24 分钟补给 8 金币与 1 零件，最多保留 24 小时。', action: action('supply.collect', '领取已到补给') });
            f.cards.push(...this.trackCards('habitat'));
            f.panelActions = [action('panel:garage', '升级救援车', true, 'secondary'), action('panel:decor', '布置家园', true, 'secondary')]; break;
        case 'project': f.cards = this.projectDetail(); break;
        case 'pets':
            f.selectedTab = this.selectedCompanion;
            f.panelDescription = this.state.story.completed >= 14 ? '可以带两位伙伴同行。休息的伙伴会留在家园。' : '选择一位伙伴同行。第 14 项救援后可以两位一起出发。';
            f.cards = this.companionCards(); break;
        case 'contracts': {
            const candidates = getV4ContractCandidates(this.state);
            f.panelDescription = '主线没有升级等待门槛。委托带来额外材料，每天前三次还有补给奖励。';
            f.cards = candidates.map(c => ({ id: c.id, title: c.title, icon: 'book', description: c.description,
                subtitle: `${WORLD_V4_REGIONS.find(r => r.id === c.region)?.name} · ${c.steps.length} 步`,
                stats: [{ label: '金币', value: c.coins }, { label: '零件', value: c.parts }], action: action(`accept:${c.id}`, '接受委托') }));
            if (o) f.cards.unshift({ id: 'current-mission', title: o.definition.title, badge: this.state.mission?.kind === 'story' ? '主线' : '进行中',
                description: o.definition.description, subtitle: o.progress,
                actions: [action('route.default', o.step.alternatives?.length ? '使用绞盘清障' : '继续这次救援'),
                    ...(o.step.alternatives || []).map(a => action(`route:${a.targetId}`, a.label, true, 'secondary'))] });
            if (!f.cards.length) f.cards.push({ id: 'first-story', title: WORLD_V4_STORY[0].title, description: '先把园艺车旁的小兔送回家。', action: action('mission.guide', '出发救援') });
            f.panelActions = [action('contracts.refresh', '看看其他委托', true, 'secondary'), action('activity:life', '回到园长生活')];
            if (this.state.mission?.kind === 'contract') f.panelActions.push(action('contracts.cancel', '暂离委托，回到主线', true, 'quiet'));
            break;
        }
        case 'decor': f.panelDescription = '24 个家园布置位置。摆件可以旋转、收回，再重新安放。'; f.cards = this.decorCards(); break;
        case 'settlement':
            f.panelTitle = this.lastSettlement?.title || '救援完成'; f.panelDescription = this.lastSettlement?.description;
            f.cards = [{ id: 'reward', title: '这份心意，送给你', icon: 'paw',
                stats: [{ label: '金币', value: this.lastSettlement?.coins || 0 }, { label: '零件', value: this.lastSettlement?.parts || 0 }],
                description: this.state.story.completed === 1 ? '棉棉已经安家。第一轮升级可以立即完成，也可以带它去发现脚印。' : '伙伴已经安顿好，新的地方正在向你招手。' }];
            f.panelActions = [action('settlement.next', '继续探索'), action('panel:construction', '看看营地', true, 'secondary')]; break;
        case 'challenge':
            f.panelDescription = '在转运站练习车辆调度，已有挑战进度会保留。';
            f.cards = [{ id: 'legacy-120', title: '500 关运输挑战', icon: 'bus', subtitle: `已完成 ${this.actions.challengeCompleted?.() || 0} / 500`,
                description: '有限车位、动物习性与车辆容量，让每次调度都刚刚好。', action: action('challenges.open', '进入转运站') }]; break;
        case 'settings': break;
        }
        return this.lifeSession.frame(f);
    }
    private playLifeAction(verb: string, targetId: string): void {
        if (!this.alive) return;
        const revision = ++this.revision;
        this.busy = /[\u4e00-\u9fff]/.test(verb) ? `${verb}…` : ['build', 'repair'].includes(verb) ? '正在施工' : '正在照料';
        this.render();
        const animation = verb === 'repair' || /施工|建设|搭建|安装|固定|铺|封顶|清理|修/.test(verb) ? 'repair'
            : /合影|庆祝|celebrate/.test(verb) ? 'celebrate' : 'interact';
        void this.view3d.playAction(animation, { targetId, duration: 1.15 }).catch(error => {
            console.warn('生活动作演出中断', error);
        }).then(() => { if (this.alive && revision === this.revision) { this.busy = ''; this.render(); } });
    }
    private render(): void {
        if (!this.alive || !this.hud) return;
        if(this.panel!=='placement')this.view3d.previewLifeHouse(null);
        this.view3d.setPresentation?.(['dialogue','placement','harvest','animal','npcs','journal'].includes(this.panel)?'none':this.panel, this.panel === 'garage' ? this.selectedGarageTrack :
            this.panel === 'pets' ? this.selectedCompanion : '');
        this.hud.render(this.frame());
        this.syncLifeHarvestTargets();
    }

    /** Keep scene labels aligned after the view has applied this frame's camera
     * pose, without putting camera coordinates into the HUD rebuild signature. */
    private syncLifeHarvestTargets(): void {
        this.hud.updateLifeHarvestTargets?.(this.alive && this.foreground && !this.busy && this.panel === 'harvest'
            ? this.view3d.getLifeHarvestScreenTargets?.() || [] : null);
    }

    destroy(): void {
        if (!this.alive) return;
        this.cancelDiaryCapture();
        this.advance(); this.cancelAd(); this.persist();
        this.alive = false; this.revision++;
        game.off(Game.EVENT_HIDE, this.onHide, this); game.off(Game.EVENT_SHOW, this.onShow, this);
        this.video.destroy(); this.hud.destroy(); this.view3d.destroy();
        Object.values(this.diaryPhotos).forEach(photo=>photo?.preview.destroy());this.diaryPhotos={};
        if (this.owner.isValid) { this.owner.removeFromParent(); this.owner.destroy(); }
    }
}

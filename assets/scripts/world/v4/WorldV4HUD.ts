import { BlockInputEvents, Button, Graphics, Label, Mask, Node, ScrollView, Sprite, UIOpacity, UITransform, game, view, type SpriteFrame } from 'cc';
import { fullScreenBounds, viewportFor, watchViewport, type Viewport } from '../../ui/Responsive';
import { uiV61Art, uiV61Frame, NPC_PORTRAIT_INDEX } from '../../ui/UIV61Assets';
import { guardPageAssets } from '../../ui/LockedUI';
import type { LifeState } from '../life/LifeCore';
import type { LifeLandmark } from '../life/LifeServicePoints';
import type { getLifeNpcVisits, getLifeSceneFacts } from '../life/LifeNpcState';
import { buildLifeV61Panel } from '../life/LifeV61Panels';
import { LifeHarvestPins, type LifeHarvestScreenTarget } from '../life/LifeHarvestPins';
import {buildLifeReferenceChrome,buildLifeReferenceFold,buildLifeReferenceLocal,type LifeReferenceChromeBinding} from '../life/LifeReferenceChrome';
import {buildLifeReferenceSettings,buildLifeReferenceSaveError} from '../life/LifeReferenceSettings';
import {
    WORLD_V4_PALETTE as P, v4Button, v4Color, v4CompactNumber, v4Icon,
    v4Node, v4Plate, v4Portrait, v4Progress, v4ProjectIcon, v4Rule, v4ShortText, v4Text, v4TimeLabel,
    type WorldV4Icon, type WorldV4NativeButton,
} from './WorldV4UIArt';

export type { WorldV4Icon } from './WorldV4UIArt';

export type WorldV4Panel = 'none' | 'map' | 'contracts' | 'garage' | 'construction' |
    'project' | 'pets' | 'decor' | 'settings' | 'settlement' | 'challenge' |
    'life' | 'care' | 'shop' | 'homestead' | 'business' | 'journal' | 'farm' | 'inventory' | 'dialogue' | 'npcs' | 'animal' | 'placement' | 'harvest';

export interface WorldV4Action {
    id: string;
    label: string;
    enabled?: boolean;
    icon?: WorldV4Icon;
    tone?: 'primary' | 'secondary' | 'quiet' | 'danger';
}

export interface WorldV4Card {
    id: string;
    title: string;
    subtitle?: string;
    description?: string;
    footnote?: string;
    icon?: WorldV4Icon;
    badge?: string;
    selected?: boolean;
    disabled?: boolean;
    progress?: number;
    stats?: { label: string; value: string | number }[];
    action?: WorldV4Action;
    actions?: WorldV4Action[];
    timer?: { id: string; endsAt: number; totalMs: number; readyLabel?: string };
}

export interface WorldV4MapNode {
    id: string;
    title: string;
    /** Normalized x/y in the visible paper map; 0 = left/bottom, 1 = right/top. */
    x: number;
    y: number;
    locked?: boolean;
    selected?: boolean;
    badge?: string;
    action?: WorldV4Action;
}

export interface WorldV4HUDFrame {
    mode?: 'home' | 'explore';
    activity?: 'life' | 'rescue';
    cameraLocked?: boolean;
    cameraOffset?: boolean;
    contextAction?: WorldV4Action;
    tutorial?:{speaker:string;prompt:string};
    lifeView?: { life:LifeState;selectedAnimal:string;selectedItem:string;selectedNpc:string;selectedBuilding:string;
        storyChoice?:{questId:string;title:string;speaker:string;dialogue:string;choices:readonly {id:string;label:string;description:string}[];selectedChoice:string};
        previewChoice:'sheltered'|'near-care';selectedBundle:0|1;beddingSelected:boolean;
        visits:ReturnType<typeof getLifeNpcVisits>;landmarks:LifeLandmark[];facts:ReturnType<typeof getLifeSceneFacts> };
    /** Only a short task line appears in the world. Full scenes stay in the handbook. */
    storyHints?: boolean;
    /** All world chrome folds together; deliberate panels and errors stay reachable. */
    hudCollapsed?: boolean;
    homeAvailable?: boolean;
    location: string;
    coins: number;
    parts: number;
    progress?: string;
    taskTitle: string;
    taskDescription?: string;
    taskProgress?: string;
    primary?: WorldV4Action;
    secondary?: WorldV4Action;
    notice?: string;
    panel: WorldV4Panel;
    panelTitle?: string;
    panelDescription?: string;
    cards?: WorldV4Card[];
    tabs?: WorldV4Action[];
    selectedTab?: string;
    panelActions?: WorldV4Action[];
    mapNodes?: WorldV4MapNode[];
    companions?: { id: string; name: string; icon?: WorldV4Icon; selected?: boolean }[];
    soundOn?: boolean;
    musicOn?: boolean;
    quality?: 'auto' | 'smooth' | 'fine';
    saveReady?: boolean;
    diary?: {
        memory:'home'|'harvest'|'bridge';status:'locked'|'capturing'|'ready'|'failed';revision:number;
        photos:Partial<Record<'home'|'harvest'|'bridge',SpriteFrame>>;
        available:Record<'home'|'harvest'|'bridge',boolean>;
        frame?:{id:string;title:string;bodyColor:string;accentColor:string;effect:string};
    };
    busy?: string;
    error?: { message: string; retry: WorldV4Action; stay?: WorldV4Action };
}

export interface WorldV4HUDActions {
    action(id: string): void;
    panel(panel: WorldV4Panel): void;
    tap?(): void;
    /** Save-protected exit for unavailable artwork, without replaying actions. */
    exitAssets?(): boolean;
}

interface TextBinding { label: Label; read: () => string; }
interface ButtonBinding { native: WorldV4NativeButton; read: () => WorldV4Action | undefined; }
interface TimerBinding {
    label: Label;
    read: () => WorldV4Card['timer'];
    progress: (value: number) => void;
}
interface ProgressBinding { read: () => number; draw: (value: number) => void; }

/** Preserve the controller's action semantics in a narrow portrait plaque.
 * The task card keeps the complete step; a readable two-line CTA is preferable
 * to forcing five or more Chinese glyphs across the brass border. */
export function worldV4PrimaryCaption(value: string): string {
    const text = v4ShortText(value, 10), points = Array.from(text);
    if (points.length <= 4) return text;
    const shortVerb = /^(前往|返回|查看|带上)/.test(text) && points.length <= 7;
    const at = shortVerb ? 2 : Math.ceil(points.length / 2);
    return points.slice(0, at).join('') + '\n' + points.slice(at).join('');
}

export interface WorldV4UILayout {
    width: number; center: number; top: number; bottom: number; height: number;
    headerY: number; dockY: number; primaryY: number; taskY: number;
}

/** Safe areas affect controls only. No background or solid strip is added here. */
export function worldV4UILayout(v: Viewport): WorldV4UILayout {
    const width = Math.max(250, Math.min(384, v.safeRight - v.safeLeft - 20));
    const top = v.safeTop - 8, bottom = v.safeBottom + 8;
    return {
        width, center: (v.safeLeft + v.safeRight) / 2, top, bottom,
        height: top - bottom, headerY: top - 18,
        dockY: bottom + 34, primaryY: bottom + 134, taskY: top - 78,
    };
}

const PANEL_NAMES: Record<WorldV4Panel, string> = {
    none: '归园营地', map: '世界地图', contracts: '救援委托', garage: '归园车库',
    construction: '营地工程', project: '工程详情', pets: '同行伙伴', decor: '布置家园',
    settings: '园区设置', settlement: '救援完成', challenge: '转运挑战',
    life: '园长手册', care: '动物照护', shop: '小镇商店', homestead: '建设家园',
    business: '我的动物园', journal: '归园日记', farm: '晨露农场', inventory: '背包',
    dialogue:'正在发生的故事',npcs:'园区伙伴',animal:'照护记录',placement:'暖芽照护棚',harvest:'第一畦鲜菜的去处',
};

const PANEL_ICONS: Record<WorldV4Panel, WorldV4Icon> = {
    none: 'camp', map: 'map', contracts: 'book', garage: 'bus', construction: 'hammer',
    project: 'tools', pets: 'paw', decor: 'decor', settings: 'sound', settlement: 'paw', challenge: 'bus',
    life: 'book', care: 'paw', shop: 'box', homestead: 'hammer', business: 'camp',
    journal: 'clipboard', farm: 'decor', inventory: 'box',
    dialogue:'book',npcs:'paw',animal:'paw',placement:'hammer',harvest:'leaf',
};

/**
 * Presentation only. All effects are action IDs interpreted by the controller.
 * render() reconciles values in place when the structure is unchanged. One-second
 * timer updates do not recreate a card, a button, a scroll view or the HUD root.
 */
export class WorldV4HUD {
    readonly root: Node;
    private frame?: WorldV4HUDFrame;
    private tree?: Node;
    private signature = '';
    private labels: TextBinding[] = [];
    private buttons: ButtonBinding[] = [];
    private timers: TimerBinding[] = [];
    private progresses: ProgressBinding[] = [];
    private settingSwitches: { kind: 'soundOn' | 'musicOn' | 'storyHints'; label: Label; knob: Node; track: Graphics; width: number; height: number }[] = [];
    private noticeNode?: Node;
    private disposed = false;
    private pageAssetsReady = false;
    private now = Date.now();
    private generation = 0;
    private scrollExtent = 0;
    private worldChrome?: Node;
    private chromeOpacity?: UIOpacity;
    private foldHandle?: Node;
    private chromeInputs: (Button | BlockInputEvents)[] = [];
    private chromeInputEnabled?: boolean;
    private foldAmount = 0;
    private foldTarget = 0;
    private foldInitialized = false;
    private foldMotion?: { from: number; to: number; elapsed: number };
    private foldDistance = 0;
    private readonly harvestPins: LifeHarvestPins;
    private harvestTargets: readonly LifeHarvestScreenTarget[] | null = null;
    private harvestInstructions?: Node;
    private harvestConfirm?: Node;
    private referenceChrome:LifeReferenceChromeBinding[]=[];
    private dismissedContext='';
    get assetsReady(): boolean { return !this.disposed && this.pageAssetsReady; }

    constructor(parent: Node, private readonly actions: WorldV4HUDActions) {
        this.root = v4Node(parent, 'WorldV4HUD', 0, 0, 360, 640);
        // This persistent layer sits below the rebuilt Interface. Its connectors
        // can never cover the page heading or the confirmation card.
        this.harvestPins = new LifeHarvestPins(this.root, id => {
            if (this.disposed || this.frame?.panel !== 'harvest' || this.frame.busy || this.frame.error) return;
            this.actions.tap?.(); this.actions.action(id);
        });
        watchViewport(this.root, () => {
            if (this.frame && !this.disposed) {
                this.signature = '';
                this.render(this.frame);
            }
        });
    }

    render(frame: WorldV4HUDFrame): void {
        if (this.disposed) return;
        const previous = this.frame;
        if(this.dismissedContext&&this.dismissedContext!==frame.contextAction?.id)this.dismissedContext='';
        this.frame = frame;
        const signature = this.structure(frame);
        if (signature !== this.signature || !this.tree?.isValid) {
            this.signature = signature;
            this.build();
        }
        this.sync();
        const uninterruptedWorld = previous?.panel === 'none' && !previous.busy && !previous.error
            && frame.panel === 'none' && !frame.busy && !frame.error;
        this.syncChrome(!!uninterruptedWorld);
        this.updateTimers(this.now);
        this.syncLifeHarvestTargets();
    }

    /** Actual camera projections only. null suspends the layer; an empty list
     * leaves a recovery action when the farm is outside the visible scene. */
    updateLifeHarvestTargets(targets: readonly LifeHarvestScreenTarget[] | null): void {
        if (this.disposed) return;
        this.harvestTargets = targets;
        this.syncLifeHarvestTargets();
    }

    private syncLifeHarvestTargets(): void {
        const frame = this.frame, canvas = game.canvas, visible = view.getVisibleSize();
        if (frame?.panel !== 'harvest' || !frame.lifeView || frame.busy || frame.error) {
            this.harvestTargets = null; this.harvestPins.clear(); return;
        }
        if (this.harvestTargets === null || !canvas?.width || !canvas.height || !visible.width || !visible.height) {
            this.harvestPins.clear(); return;
        }
        const viewport = viewportFor(this.root), layout = worldV4UILayout(viewport);
        const origin = this.root.worldPosition, scale = this.root.worldScale;
        const instructionsBottom = this.lifeHarvestEdge(this.harvestInstructions, false) ?? layout.top - 109;
        const feedbackBottom = this.noticeNode?.active ? this.lifeHarvestEdge(this.noticeNode, false) : undefined;
        this.harvestPins.update(this.harvestTargets, frame.lifeView.life, frame.lifeView.selectedBundle, {
            canvasWidth: canvas.width, canvasHeight: canvas.height,
            visibleWidth: visible.width, visibleHeight: visible.height,
            origin, scale,
        }, viewport, {
            left: viewport.safeLeft + 4, right: viewport.safeRight - 4,
            top: Math.min(instructionsBottom - 9, feedbackBottom === undefined ? Infinity : feedbackBottom - 8),
            bottom: (this.lifeHarvestEdge(this.harvestConfirm, true) ?? layout.bottom + 180) + 12,
        });
    }

    private lifeHarvestEdge(node: Node | undefined, top: boolean): number | undefined {
        const transform = node?.isValid ? node.getComponent(UITransform) : null;
        if (!node || !transform) return undefined;
        const anchor = transform.anchorPoint?.y ?? .5;
        return (node.worldPosition.y - this.root.worldPosition.y
            + transform.height * node.worldScale.y * (top ? 1 - anchor : -anchor)) / this.root.worldScale.y;
    }

    /** A short visual transition follows frame time, independently of 1s task timers. */
    updateChrome(dt: number): void {
        if (this.disposed || !this.foldMotion || !this.worldChrome?.isValid) return;
        if (!Number.isFinite(dt) || dt <= 0) return;
        this.foldMotion.elapsed += Math.min(.1, dt);
        const t = Math.min(1, this.foldMotion.elapsed / .20), eased = 1 - Math.pow(1 - t, 3);
        this.foldAmount = this.foldMotion.from + (this.foldMotion.to - this.foldMotion.from) * eased;
        if (t === 1) { this.foldAmount = this.foldMotion.to; this.foldMotion = undefined; }
        this.applyChromePose();
    }

    private syncChrome(animate: boolean): void {
        const available = this.frame?.panel === 'none' && !this.frame.busy && !this.frame.error;
        const target = available && this.frame?.hudCollapsed === true ? 1 : 0;
        if (this.foldHandle) this.foldHandle.active = !!available
            && !(this.frame?.activity==='life'&&this.frame.tutorial&&this.frame.hudCollapsed!==true);
        if (!this.foldInitialized || !animate) {
            this.foldAmount = target; this.foldTarget = target; this.foldMotion = undefined;
            this.foldInitialized = true;
        } else if (target !== this.foldTarget) {
            this.foldTarget = target;
            this.foldMotion = { from: this.foldAmount, to: target, elapsed: 0 };
        }
        this.applyChromePose();
    }

    private applyChromePose(): void {
        if (!this.worldChrome?.isValid || !this.chromeOpacity) return;
        // active=false removes all hidden UI hit areas, not just the pixels.
        this.worldChrome.active = this.foldAmount < 1;
        this.worldChrome.setPosition(this.foldDistance * this.foldAmount, 0, 0);
        this.chromeOpacity.opacity = Math.round(255 * (1 - this.foldAmount));
        const enabled = this.foldTarget === 0 && this.foldAmount === 0;
        if (enabled !== this.chromeInputEnabled) {
            this.chromeInputEnabled = enabled;
            for (const input of this.chromeInputs) input.enabled = enabled;
        }
    }

    /** Controller may call every frame. Labels only change at second boundaries. */
    updateTimers(nowMs: number): void {
        if (this.disposed) return;
        if (Number.isFinite(nowMs)) this.now = nowMs;
        for (const binding of this.timers) {
            const timer = binding.read();
            if (!timer) continue;
            const remaining = Math.max(0, timer.endsAt - this.now);
            const title = remaining > 0 ? v4TimeLabel(remaining) : (timer.readyLabel || '已完成');
            if (binding.label.string !== title) binding.label.string = title;
            binding.progress(timer.totalMs > 0 ? 1 - remaining / timer.totalMs : 1);
        }
    }

    updateAction(action: WorldV4Action | undefined): void {
        if (this.frame) this.render({ ...this.frame, primary: action });
    }

    updateNotice(notice: string): void {
        if (!this.frame || this.disposed) return;
        this.frame.notice = notice;
        this.sync();
    }

    get modalOpen(): boolean { return !!this.frame && (this.frame.panel !== 'none' || !!this.frame.busy || !!this.frame.error); }

    /** Capture exactly the already-rendered diary card, including its equipped
     * frame. Temporarily expose it in the clipped scroll view, then restore the
     * player's prior scroll position. Coordinates are real canvas pixels. */
    prepareDiaryShare():{region:{x:number;y:number;width:number;height:number};restore():void}|null{
        if(this.disposed||this.frame?.panel!=='journal'||this.frame.diary?.status!=='ready')return null;
        const find=(node:Node,name:string):Node|undefined=>{if(node.name===name)return node;for(const child of node.children){const match=find(child,name);if(match)return match;}return undefined;};
        const card=find(this.root,'DiaryMemoryCard'),scroll=find(this.root,'PageScroll'),content=find(this.root,'ScrollableContent');
        const canvas=game.canvas,visible=view.getVisibleSize();
        if(!card||!scroll||!content||!canvas||!canvas.width||!canvas.height||!visible.width||!visible.height)return null;
        const old={...content.position};scroll.getComponent(ScrollView)?.stopAutoScroll();
        content.setPosition(0,scroll.getComponent(UITransform)!.height/2,old.z);
        const blocker=v4Node(this.root,'DiaryCaptureInputShield',0,0,360,640);fullScreenBounds(blocker);blocker.addComponent(BlockInputEvents);
        let released=false;
        const restore=()=>{if(released)return;released=true;if(content.isValid)content.setPosition(old.x,old.y,old.z);if(blocker.isValid){blocker.removeFromParent();blocker.destroy();}};
        const transform=card.getComponent(UITransform)!,pos=card.worldPosition,scale=card.worldScale,anchor=transform.anchorPoint||{x:.5,y:.5};
        const left=pos.x-transform.width*anchor.x*scale.x,top=pos.y+transform.height*(1-anchor.y)*scale.y;
        const px=canvas.width/visible.width,py=canvas.height/visible.height;
        const region={x:Math.floor(left*px),y:Math.floor(canvas.height-top*py),width:Math.ceil(transform.width*scale.x*px),height:Math.ceil(transform.height*scale.y*py)};
        if(!Object.values(region).every(Number.isFinite)||region.x<0||region.y<0||region.width<=0||region.height<=0||region.x+region.width>canvas.width||region.y+region.height>canvas.height){restore();return null;}
        return{region,restore};
    }

    /** Diagnostics are for real renderer tests; this does not claim phone QA. */
    get diagnostics(): { generation: number; timerCount: number; scrollExtent: number; panel: WorldV4Panel } {
        return { generation: this.generation, timerCount: this.timers.length, scrollExtent: this.scrollExtent, panel: this.frame?.panel || 'none' };
    }

    destroy(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.pageAssetsReady = false;
        this.foldMotion = undefined; this.chromeInputs = []; this.worldChrome = undefined;
        this.chromeOpacity = undefined; this.foldHandle = undefined;
        this.harvestTargets = null; this.harvestPins.destroy();
        this.labels = []; this.buttons = []; this.timers = []; this.progresses = []; this.settingSwitches = [];
        this.root.destroy();
    }

    private structure(frame: WorldV4HUDFrame): string {
        const action = (a?: WorldV4Action) => a ? [a.id, a.icon || '', a.tone || 'primary'] : null;
        return JSON.stringify({
            mode: frame.mode || 'home', activity: frame.activity || 'rescue', panel: frame.panel,
            storyHints: frame.panel === 'none' && frame.storyHints === true, homeAvailable: !!frame.homeAvailable,
            taskDescription: !!frame.taskDescription, taskProgress: !!frame.taskProgress,
            primary: action(frame.primary), secondary: action(frame.secondary),
            context: action(frame.contextAction), contextFold:!!frame.contextAction&&!!frame.hudCollapsed, cameraOffset:!!frame.cameraOffset,
            lifePage:frame.panel!=='none'?frame.lifeView:undefined,
            tutorial:frame.panel==='none'&&frame.tutorial?frame.tutorial.speaker:undefined,
            lifeCameraLocked:frame.activity==='life'?frame.cameraLocked:undefined,
            settingsState:frame.panel==='settings'?[frame.cameraLocked,frame.quality,frame.saveReady,frame.soundOn,frame.musicOn,frame.storyHints]:undefined,
            diaryState:frame.panel==='journal'&&frame.diary?[frame.diary.memory,frame.diary.status,frame.diary.revision,frame.diary.available,frame.diary.frame?.id]:undefined,
            sectionHeading: !['settings', 'construction'].includes(frame.panel)
                && !!frame.panelTitle?.trim() && frame.panelTitle.trim() !== PANEL_NAMES[frame.panel],
            panelDescription: !!frame.panelDescription,
            cards: (frame.cards || []).map(c => [c.id, c.icon || '', !!c.subtitle, !!c.description,
                !!c.footnote, !!c.badge, !!c.selected, !!c.disabled, c.progress !== undefined,
                this.lifeTextHeight(c.subtitle, 13), this.lifeTextHeight(c.description, 14), this.lifeTextHeight(c.footnote, 12),
                c.stats?.length || 0, !!c.timer, action(c.action), (c.actions || []).map(action)]),
            tabs: (frame.tabs || []).map(action), selectedTab: frame.selectedTab || '',
            panelActions: (frame.panelActions || []).map(action),
            nodes: (frame.mapNodes || []).map(n => [n.id, n.x, n.y, n.locked, n.selected, action(n.action), !!n.badge]),
            companions: (frame.companions || []).slice(0, 2).map(c => [c.id, c.icon, c.selected]),
            busy: !!frame.busy, error: frame.error ? [frame.error.retry,frame.error.stay,frame.error.message] : null,
            localDismissed:this.dismissedContext,
        });
    }

    private build(): void {
        this.pageAssetsReady = false;
        if (!this.frame) return;
        this.tree?.destroy();
        this.labels = []; this.buttons = []; this.timers = []; this.progresses = []; this.settingSwitches = [];
        this.noticeNode = undefined;
        this.referenceChrome=[];
        this.harvestInstructions = undefined; this.harvestConfirm = undefined;
        this.worldChrome = undefined; this.chromeOpacity = undefined; this.foldHandle = undefined;
        this.chromeInputs = []; this.chromeInputEnabled = undefined;
        this.scrollExtent = 0;
        this.tree = v4Node(this.root, 'Interface', 0, 0, 360, 640);
        this.generation++;
        const viewport = viewportFor(this.root), layout = worldV4UILayout(viewport);
        if (this.frame.panel === 'none') {
            const chrome = this.worldChrome = v4Node(this.tree, 'WorldChrome', 0, 0, 360, 640);
            this.chromeOpacity = chrome.addComponent(UIOpacity);
            this.foldDistance = layout.center + layout.width / 2 - viewport.left + 56;
            if(this.frame.activity==='life')this.referenceChrome.push(buildLifeReferenceChrome(chrome,()=>this.frame,this.actions));
            else{this.buildHeader(chrome, layout);this.buildStoryTools(chrome, layout);this.buildWorldControls(chrome, layout);}
            const collect = (node: Node): void => {
                const button = node.getComponent(Button), blocker = node.getComponent(BlockInputEvents);
                if (button) this.chromeInputs.push(button);
                if (blocker) this.chromeInputs.push(blocker);
                for (const child of node.children) collect(child);
            };
            collect(chrome);
            if(this.frame.activity==='life'){
                const fold=buildLifeReferenceFold(this.tree,()=>this.frame,this.actions);this.foldHandle=fold.node;this.referenceChrome.push(fold);
                if(this.frame.contextAction&&this.frame.hudCollapsed&&this.dismissedContext!==this.frame.contextAction.id)
                    this.referenceChrome.push(buildLifeReferenceLocal(this.tree,()=>this.frame,this.actions,()=>{
                        this.dismissedContext=this.frame?.contextAction?.id||'';this.signature='';if(this.frame)this.render(this.frame);
                    }));
            }else{
                this.buildFoldHandle(this.tree, viewport);
                if(this.frame.contextAction&&this.frame.hudCollapsed)this.actionButton(this.tree,'LocalInteraction',()=>this.frame?.contextAction,
                    layout.center,layout.bottom+40,layout.width-20,52,17);
            }
        } else {
            const nativeLife=buildLifeReferenceSettings(this.tree,this.frame,this.actions)||buildLifeV61Panel(this.tree,this.frame,layout,this.actions);
            if (this.frame.panel === 'harvest') {
                const find = (node: Node, name: string): Node | undefined => {
                    if (node.name === name) return node;
                    for (const child of node.children) { const found = find(child, name); if (found) return found; }
                    return undefined;
                };
                this.harvestInstructions = find(this.tree, 'HarvestInstructions');
                this.harvestConfirm = find(this.tree, 'HarvestConfirm');
            }
            if(!nativeLife)this.buildPanel(this.tree, layout);
            // Visible header controls remain reachable above the modal shield.
            // Their own input blockers keep taps from reaching the 3D world.
            if (!nativeLife&&this.frame.panel !== 'settings' && this.frame.panel !== 'pets') this.buildHeader(this.tree, layout);
            if(nativeLife){
                const panel=this.frame.panel;
                // Dialogue feedback belongs over the illustration, above its choices.
                const noticeY = panel === 'harvest'
                    ? (this.lifeHarvestEdge(this.harvestInstructions, false) ?? layout.top - 109) - 28
                    : panel === 'dialogue' ? layout.top - 112 : layout.bottom + 102;
                this.noticeNode=v4Plate(this.tree,'LifeFeedback',layout.center,noticeY,layout.width-12,48,'dark',18);
                this.label(this.noticeNode,'Feedback',()=>this.frame?.notice||'',0,0,layout.width-36,40,13,P.cream,false,1);
            }
        }
        if (this.frame.busy || this.frame.error) this.buildStatus(this.tree, layout);
        const active = this.tree;
        guardPageAssets(active, () => {
            if (this.disposed || this.tree !== active || !this.frame) return;
            this.signature = ''; this.render(this.frame);
        }, {
            exitLabel: '返回首页',
            onReady: () => {
                if (!this.disposed && this.tree === active && active.isValid) this.pageAssetsReady = true;
            },
            onExit: this.actions.exitAssets ? () => {
                if (this.disposed || this.tree !== active) return false;
                return this.actions.exitAssets!();
            } : undefined,
        });
    }

    private buildFoldHandle(parent: Node, viewport: Viewport): void {
        const button = this.actionButton(parent, 'HudFoldToggle', () => ({
            id: 'hud.toggle', label: '',tone:'quiet',
        }), viewport.safeRight - 22, viewport.safeBottom+(viewport.safeTop-viewport.safeBottom)*.58, 44, 58, 12.5);
        this.foldHandle = button.node;
        v4Plate(button.node,'FoldGrip',9,0,24,54,'green',11);
        const mark = v4Node(button.node, 'FoldDirection', 9, 0, 17, 15);
        const icon = mark.addComponent(Graphics);
        const redraw = (): void => {
            icon.clear(); icon.lineWidth = 2.5; icon.strokeColor = v4Color(P.brassLight);
            const direction = this.frame?.hudCollapsed === true ? -1 : 1;
            icon.moveTo(-3 * direction, 5); icon.lineTo(3 * direction, 0); icon.lineTo(-3 * direction, -5); icon.stroke();
        };
        this.progresses.push({ read: () => this.frame?.hudCollapsed === true ? 1 : 0, draw: redraw });
        redraw();
    }

    private bind(label: Label, read: () => string): Label {
        this.labels.push({ label, read });
        return label;
    }

    private label(parent: Node, name: string, read: () => string, x: number, y: number,
        width: number, height: number, size = 14, color: string = P.ink, bold = false, align: 0 | 1 | 2 = 0): Label {
        return this.bind(v4Text(parent, name, read(), x, y, width, height, size, color, bold, align), read);
    }

    private click(fn: () => void): void {
        if (this.disposed) return;
        this.actions.tap?.();
        fn();
    }

    private actionButton(parent: Node, name: string, read: () => WorldV4Action | undefined,
        x: number, y: number, width: number, height: number, size = 15): WorldV4NativeButton {
        const action = read();
        const surface = action?.tone === 'secondary' ? 'paper' : action?.tone === 'quiet' ? 'quiet' : 'green';
        const native = v4Button(parent, name, action?.label || '', x, y, width, height, () => {
            const current = read();
            if (current && current.enabled !== false) this.click(() => this.actions.action(current.id));
        }, { surface, icon: action?.icon, enabled: action?.enabled, size });
        native.node.addComponent(BlockInputEvents);
        this.buttons.push({ native, read });
        return native;
    }

    private panelButton(parent: Node, name: string, panel: WorldV4Panel, label: string, icon: WorldV4Icon,
        x: number, y: number, width: number, height: number, surface: 'green' | 'paper' | 'quiet' = 'paper', iconOnly = false): Node {
        const button = v4Button(parent, name, label, x, y, width, height,
            () => this.click(() => this.actions.panel(panel)), { surface, icon, iconOnly, size: 13 });
        button.node.addComponent(BlockInputEvents);
        return button.node;
    }

    private buildHeader(parent: Node, l: WorldV4UILayout): void {
        const w = l.width;
        if(this.frame?.activity==='life'&&this.frame.panel==='none'){
            const tutorial=!!this.frame.tutorial;
            const header=v4Node(parent,'Header',l.center,l.headerY,w,38);
            const nameW=tutorial?Math.min(140,w*.42):w*.35;
            if(!tutorial)v4Plate(header,'UnifiedResources',0,0,w,38,'paper',19).addComponent(BlockInputEvents);
            const left=-w/2;
            this.panelButton(header,'Location','map','', 'location',left+nameW/2,0,nameW,36,tutorial?'paper':'quiet');
            this.label(header,'LocationName',()=>this.frame?.location||'归园营地',left+nameW/2+12,0,nameW-40,28,14.5,P.ink,true,1);
            if(tutorial)return;
            const coinW=w*.24,partW=w*.23,gearW=w-nameW-coinW-partW;
            let cursor=left+nameW;
            const divider=(at:number)=>{const g=v4Node(header,'ResourceDivider',at,0,1,22).addComponent(Graphics);g.lineWidth=.7;g.strokeColor=v4Color(P.brass,140);g.moveTo(0,-10);g.lineTo(0,10);g.stroke();};
            divider(cursor);
            const coin=v4Node(header,'Coins',cursor+coinW/2,0,coinW,32);
            v4Icon(coin,'coin',-coinW/2+17,0,27);
            this.label(coin,'Value',()=>v4CompactNumber(this.frame?.coins||0),10,0,coinW-34,28,17,P.ink,true,1);
            cursor+=coinW;divider(cursor);
            const parts=v4Node(header,'Parts',cursor+partW/2,0,partW,32);
            v4Icon(parts,'parts',-partW/2+17,0,27);
            this.label(parts,'Value',()=>v4CompactNumber(this.frame?.parts||0),10,0,partW-34,28,17,P.ink,true,1);
            cursor+=partW;divider(cursor);
            this.panelButton(header,'Settings','settings','','settings',cursor+gearW/2,0,gearW,38,'quiet',true);
            return;
        }
        const construction = this.frame?.panel === 'construction';
        const garage = this.frame?.panel === 'garage';
        const header = v4Node(parent, 'Header', l.center, construction || garage ? l.top - 63 : l.headerY, w, 36);
        const left = -w / 2;
        const nameW = w * .33, coinW = w * .205, partW = w * .19, gearW = 44;
        if (!construction && !garage) {
            this.panelButton(header, 'Location', 'map', '', 'paw', left + nameW / 2, 0, nameW, 34, 'paper');
            this.label(header, 'LocationName', () => this.frame?.location || '归园营地', left + nameW / 2 + 13, 0,
                nameW - 39, 26, 15, P.ink, true, 1);
        }
        let x = construction ? -(coinW + partW + 9) / 2 : garage ? left + 3 : w / 2 - gearW - 17 - partW - coinW;
        const coin = v4Plate(header, 'Coins', x + coinW / 2, 0, coinW, 28, 'green', 14);
        coin.addComponent(BlockInputEvents);
        v4Icon(coin, 'coin', -coinW / 2 + 13, 0, 22);
        this.label(coin, 'Value', () => v4CompactNumber(this.frame?.coins || 0), 9, 0, coinW - 29, 24, 15, P.cream, true, 1);
        x += coinW + 9;
        const parts = v4Plate(header, 'Parts', x + partW / 2, 0, partW, 28, 'green', 14);
        parts.addComponent(BlockInputEvents);
        v4Icon(parts, 'parts', -partW / 2 + 13, 0, 21, '#DCE1D2');
        this.label(parts, 'Value', () => v4CompactNumber(this.frame?.parts || 0), 9, 0, partW - 29, 24, 15, P.cream, true, 1);
        if (!construction && !garage) this.panelButton(header, 'Settings', 'settings', '', 'settings', w / 2 - gearW / 2, 0, gearW, gearW, 'green', true);
    }

    private buildWorldControls(parent: Node, l: WorldV4UILayout): void {
        if (this.frame?.activity === 'life') { this.buildLifeWorldControls(parent, l); return; }
        const isHome = this.frame?.mode !== 'explore';
        const w = l.width, x = l.center, left = x - w / 2;
        if (this.frame?.storyHints === true) {
            const hasStep = !!this.frame?.taskDescription;
            const taskWidth = Math.min(206, w * .56), taskHeight = hasStep ? 65 : isHome ? 52 : 55;
            const task = v4Plate(parent, 'CurrentTask', left + taskWidth / 2, l.top - 86 - taskHeight / 2, taskWidth, taskHeight, 'paper', 13);
            const taskButton = task.addComponent(Button);
            taskButton.transition = 0;
            task.addComponent(BlockInputEvents);
            task.on(Button.EventType.CLICK, () => this.click(() => this.actions.panel('contracts')));
            v4Icon(task, isHome ? 'clipboard' : 'flag', -taskWidth / 2 + 18, 1, 21, '#775A2D');
            this.label(task, 'TaskKicker', () => this.frame?.taskProgress || this.frame?.progress || '今日委托',
                7, hasStep ? 20 : 13, taskWidth - 58, hasStep ? 15 : 17, 10.5, '#795C32', true);
            this.label(task, 'TaskTitle', () => this.frame?.taskTitle || '去看看森林里的朋友',
                7, hasStep ? 2 : -6, taskWidth - 58, hasStep ? 22 : 27, 13.5, P.ink, true);
            if (hasStep) {
                const step = this.label(task, 'CurrentStep', () => v4ShortText(this.frame?.taskDescription || '', (taskWidth - 58) / 10.7),
                    7, -19, taskWidth - 58, 16, 10.5, P.green);
                step.enableWrapText = false;
            }
            v4Icon(task, 'arrow', taskWidth / 2 - 13, 0, 14, P.ink);
            // A physical brass clip anchors the notebook card to the world.
            const clip = v4Node(task, 'NotebookClip', -taskWidth / 2 + 17, taskHeight / 2 + 1, 10, 14).addComponent(Graphics);
            clip.strokeColor = v4Color(P.brass); clip.lineWidth = 3;
            clip.moveTo(-2, -5); clip.lineTo(-2, 4); clip.lineTo(2, 5); clip.lineTo(3, 0); clip.stroke();
        }

        const companionList = (this.frame?.companions || []).slice(0, 2);
        companionList.forEach((companion, index) => {
            const cy = l.top - 66 - index * 48;
            const chip = this.panelButton(parent, `Companion-${companion.id}`, 'pets', '', companion.icon || 'paw',
                x + w / 2 - 19, cy, 38, 38, companion.selected ? 'green' : 'paper', true);
            if (companion.selected) {
                const dot = v4Node(chip, 'Following', 12, -12, 8, 8).addComponent(Graphics);
                dot.fillColor = v4Color(P.brassLight); dot.circle(0, 0, 4); dot.fill();
            }
        });

        if (isHome) {
            const dock = v4Plate(parent, 'CampDock', x, l.dockY, w, 68, 'paper', 28);
            dock.addComponent(BlockInputEvents);
            const items: { label: string; icon: WorldV4Icon; panel: WorldV4Panel }[] = [
                { label: '营地', icon: 'camp', panel: 'none' }, { label: '车库', icon: 'bus', panel: 'garage' },
                { label: '伙伴', icon: 'paw', panel: 'pets' }, { label: '布置', icon: 'decor', panel: 'decor' },
            ];
            const cell = (w - 14) / 4;
            items.forEach((item, index) => {
                const cx = -w / 2 + 7 + cell * (index + .5);
                const tab = v4Plate(dock, `Dock-${item.panel}`, cx, 0, cell - 9, 55, index === 0 ? 'green' : 'quiet', 23);
                const button = tab.addComponent(Button); button.transition = 0;
                tab.on(Button.EventType.CLICK, () => this.click(() => this.actions.panel(item.panel)));
                const color = index === 0 ? P.cream : P.ink;
                v4Icon(tab, item.icon, 0, 10, 27, color);
                v4Text(tab, 'Label', item.label, 0, -13, cell - 12, 22, 14.5, color, true, 1);
                if (index > 0 && index < 3) {
                    const divider = v4Node(dock, `DockDivider-${index}`, cx + cell / 2, 0, 1, 23).addComponent(Graphics);
                    divider.lineWidth = .7; divider.strokeColor = v4Color('#C2A777', 140);
                    divider.moveTo(0, -11); divider.lineTo(0, 11); divider.stroke();
                }
            });
            const engineering = this.panelButton(parent, 'ConstructionShortcut', 'construction', '营地工程', 'hammer',
                left + 65, l.bottom + 91, 130, 29, 'paper');
            engineering.name = 'ConstructionShortcut';
        } else {
            this.actionButton(parent, 'ReturnToCamp', () => ({ id: 'region:camp', label: '营地', icon: 'camp', tone: 'secondary' }),
                left + 35, l.bottom + 24, 70, 38, 12);
            this.panelButton(parent, 'ExploreMap', 'map', '地图', 'map', left + 35, l.bottom + 70, 70, 38, 'paper');
        }
        if (this.frame?.primary) {
            const h = isHome ? 100 : 55, pw = isHome ? 78 : 160;
            const px = x + w / 2 - pw / 2;
            const py = isHome ? l.primaryY : l.bottom + 30;
            const primary = this.actionButton(parent, 'PrimaryAction', () => {
                const a = this.frame?.primary;
                return a && isHome ? { ...a, label: worldV4PrimaryCaption(a.label), icon: undefined } : a;
            }, px, py, pw, h, isHome ? 16.5 : 16);
            if (isHome) {
                v4Icon(primary.node, this.frame.primary.icon || 'compass', 0, 18, 56, P.brassLight);
                primary.label.fontSize = 15;
                primary.label.lineHeight = 18.5;
                primary.label.node.setPosition(0, -25, 0);
                primary.label.node.getComponent(UITransform)!.setContentSize(pw - 15, 39);
            }
        }
        if (this.frame?.secondary) {
            const py = isHome ? l.bottom + 132 : l.bottom + 81;
            this.actionButton(parent, 'SecondaryAction', () => this.frame?.secondary,
                isHome ? left + 76 : x + w / 2 - 59, py, isHome ? 152 : 118, 32, 12.5);
        }
        // The notice is always allocated; changing or clearing it never rebuilds a walking HUD.
        const noticeWidth = isHome ? w - 96 : w - 12;
        this.noticeNode = v4Plate(parent, 'WorldNotice', isHome ? left + noticeWidth / 2 : x,
            isHome ? l.bottom + 175 : l.bottom + 131, noticeWidth, 35, 'dark', 12);
        this.noticeNode.addComponent(BlockInputEvents);
        this.label(this.noticeNode, 'Message', () => this.frame?.notice || '', 0, 0, noticeWidth - 20, 27, 11.5, P.cream, false, 1);
    }

    /** Small, permanent controls make the hidden task recoverable without
     * obstructing the world or requiring a reload. */
    private buildStoryTools(parent: Node, l: WorldV4UILayout): void {
        if(this.frame?.activity==='life')return;
        const left = l.center - l.width / 2, y = l.top - 61;
        if (this.frame?.homeAvailable) this.actionButton(parent, 'ModeHome',
            () => ({ id: 'home.open', label: '首页', icon: 'camp', tone: 'secondary' }),
            left + 34, y, 68, 32, 13);
        this.actionButton(parent, 'StoryHintToggle', () => ({ id: 'settings.storyHints',
            label: this.frame?.storyHints === true ? '隐藏提示' : '显示提示', tone: 'secondary' }),
            left + (this.frame?.homeAvailable ? 128 : 52), y, 104, 32, 13);
    }

    /** Story is opened deliberately. The optional in-world hint is one line,
     * leaving scene dialogue and chapter summaries inside the handbook. */
    private buildLifeWorldControls(parent: Node, l: WorldV4UILayout): void {
        const w=l.width,x=l.center,tutorial=!!this.frame?.tutorial;
        if(this.frame?.storyHints===true||tutorial){
            const height=tutorial?52:38;
            const task=v4Plate(parent,'CurrentTask',x,l.top-(tutorial?81:71),w,height,'paper',18);
            task.addComponent(BlockInputEvents);
            const button=task.addComponent(Button);button.transition=0;
            task.on(Button.EventType.CLICK,()=>this.click(()=>this.actions.panel('life')));
            v4Icon(task,'paw',-w/2+23,0,27);
            const step = this.label(task,'CurrentStep',()=>tutorial
                ? this.frame?.taskDescription||this.frame?.taskTitle||''
                : v4ShortText(this.frame?.taskDescription||this.frame?.taskTitle||'',(w-88)/14.5),
                2,tutorial?7:0,w-88,tutorial?26:28,14.5,P.ink,true);
            step.enableWrapText = tutorial;
            if(tutorial)this.label(task,'CurrentProgress',()=>this.frame?.taskProgress||'',2,-15,w-88,17,10.5,P.muted);
            else this.actionButton(task,'TaskCollapse',()=>({id:'settings.storyHints',label:'',tone:'quiet',icon:'arrow'}),w/2-22,0,40,38,12);
        }else{
            this.actionButton(parent,'StoryHintToggle',()=>({id:'settings.storyHints',label:'',icon:'book',tone:'secondary'}),
                x-w/2+24,l.top-70,48,38,12);
        }
        if(tutorial){
            // Reference 03: a small portrait and speech card, leaving the world
            // visible. Skipping this layer never completes a quest or consumes items.
            const speaker=this.frame?.tutorial?.speaker||'周伯';
            const portrait=v4Plate(parent,'TutorialSpeaker',x-w/2+43,l.bottom+151,80,91,'paper',18);
            uiV61Art(portrait,'npc-portraits',0,10,70,70,NPC_PORTRAIT_INDEX[speaker]??0,3,2);
            this.label(portrait,'Name',()=>this.frame?.tutorial?.speaker||'周伯',0,-30,68,21,12,P.ink,true,1);
            const bubble=v4Plate(parent,'TutorialSpeech',x+43,l.bottom+161,w-97,69,'paper',18);
            this.label(bubble,'Prompt',()=>this.frame?.tutorial?.prompt||'',0,0,w-124,57,13.5,P.ink,false,1);
            this.actionButton(parent,'SkipTutorialHints',()=>({id:'life:skip-hints',label:'跳过引导',tone:'secondary'}),
                x+w/2-48,l.bottom+97,94,34,12.5);
            this.actionButton(parent,'PrimaryAction',()=>this.frame?.contextAction||this.frame?.primary,
                x,l.bottom+33,Math.min(w-26,244),50,16);
            this.noticeNode=v4Plate(parent,'WorldNotice',x,l.bottom+237,w-16,45,'dark',16);
            this.noticeNode.addComponent(BlockInputEvents);
            this.label(this.noticeNode,'Message',()=>this.frame?.notice||'',0,0,w-42,37,12,P.cream,false,1);
            return;
        }
        const dock=v4Plate(parent,'LifeDock',x,l.dockY,w,68,'paper',23);
        dock.addComponent(BlockInputEvents);
        const items:{label:string;icon:WorldV4Icon;panel:WorldV4Panel}[]=[
            {label:'园务',icon:'book',panel:'life'},{label:'伙伴',icon:'paw',panel:'care'},
            {label:'建造',icon:'hammer',panel:'homestead'},{label:'背包',icon:'box',panel:'inventory'},
        ];
        const cell=(w-14)/4;
        items.forEach((item,index)=>{
            const cx=-w/2+7+cell*(index+.5);
            const tab=v4Plate(dock,`Dock-${item.panel}`,cx,0,cell-6,57,'quiet',18);
            const button=tab.addComponent(Button);button.transition=0;
            tab.on(Button.EventType.CLICK,()=>this.click(()=>this.actions.panel(item.panel)));
            v4Icon(tab,item.icon,0,10,32);
            v4Text(tab,'Label',item.label,0,-17,cell-9,23,14.5,P.ink,true,1);
            if(index<3){const g=v4Node(dock,`DockDivider-${index}`,cx+cell/2,0,1,35).addComponent(Graphics);
                g.lineWidth=.7;g.strokeColor=v4Color(P.brass,120);g.moveTo(0,-17);g.lineTo(0,17);g.stroke();}
        });
        this.actionButton(parent,'PrimaryAction',()=>this.frame?.contextAction||this.frame?.primary,
            x,l.bottom+108,Math.min(w-24,Math.max(218,w*.66)),48,15);
        const camera=this.actionButton(parent,'CameraLock',()=>({id:'camera.lock',
            label:this.frame?.cameraLocked===false?'自由中':'已锁定',tone:'secondary'}),
            x+w/2-30,l.top-138,58,54,11.5);
        camera.label.node.setPosition(0,-14,0);
        camera.label.node.getComponent(UITransform)!.setContentSize(50,19);
        v4Icon(camera.node,this.frame?.cameraLocked===false?'rotate':'lock',0,10,27);
        if(this.frame?.cameraOffset){
            const reset=this.actionButton(parent,'CameraReset',()=>({id:'camera.reset',label:'回正',tone:'secondary'}),
                x+w/2-30,l.top-201,58,54,11.5);
            reset.label.node.setPosition(0,-14,0);
            reset.label.node.getComponent(UITransform)!.setContentSize(50,19);
            v4Icon(reset.node,'reset',0,10,27);
        }
        this.noticeNode=v4Plate(parent,'WorldNotice',x,l.bottom+171,w-12,43,'dark',15);
        this.noticeNode.addComponent(BlockInputEvents);
        this.label(this.noticeNode,'Message',()=>this.frame?.notice||'',0,0,w-38,35,12,P.cream,false,1);
    }

    private panelHeight(l: WorldV4UILayout): number {
        const panel = this.frame?.panel;
        const preferred = this.isLifePanel() ? 530 : panel === 'settings' ? 246 : panel === 'construction' ? 372 :
            panel === 'settlement' ? 414 : panel === 'project' ? 392 : panel === 'map' ? 490 :
                panel === 'challenge' ? 330 : 448;
        return Math.max(220, Math.min(preferred, l.height - 110));
    }

    private buildPanel(parent: Node, l: WorldV4UILayout): void {
        const frame = this.frame!;
        const overlay = v4Node(parent, 'ModalInputShield', 0, 0, 360, 640);
        fullScreenBounds(overlay);
        overlay.addComponent(BlockInputEvents);
        if (frame.panel === 'settings') { this.buildSettingsPanel(overlay, l); return; }
        if (frame.panel === 'construction') { this.buildConstructionPanel(overlay, l); return; }
        if (frame.panel === 'garage') { this.buildGaragePanel(overlay, l); return; }
        if (frame.panel === 'pets') { this.buildPetsPanel(overlay, l); return; }
        // The upper 3D scene stays visible and continuous. Only the notebook is opaque.
        const back = this.panelButton(overlay, 'ClosePanel', 'none', '返回', 'back',
            l.center - l.width / 2 + 41, l.top - 72, 82, 33, 'paper');
        back.name = 'ClosePanel';
        const title = v4Plate(overlay, 'PanelTitle', l.center + 40, l.top - 72, Math.min(213, l.width - 96), 37, 'green', 19);
        this.label(title, 'Title', () => PANEL_NAMES[this.frame?.panel || 'none'],
            0, 0, Math.min(193, l.width - 116), 29, 17, P.cream, true, 1);

        const height = this.panelHeight(l), w = l.width;
        const sheet = v4Plate(overlay, 'JournalSheet', l.center, l.bottom + height / 2, w, height, 'paper', 25);
        // Small corner stitch details refer to a field notebook, rather than a generic dialog.
        const stitch = v4Node(sheet, 'Binding', -w / 2 + 13, height / 2 - 13, 6, 6).addComponent(Graphics);
        stitch.fillColor = v4Color(P.brass); stitch.circle(0, 0, 2.1); stitch.fill();
        const stitchR = v4Node(sheet, 'BindingRight', w / 2 - 13, height / 2 - 13, 6, 6).addComponent(Graphics);
        stitchR.fillColor = v4Color(P.brass); stitchR.circle(0, 0, 2.1); stitchR.fill();
        const hasHeading = !!frame.panelTitle?.trim() && frame.panelTitle.trim() !== PANEL_NAMES[frame.panel];
        let top = height / 2 - 20;
        if (hasHeading) {
            const headerY = height / 2 - 28;
            v4Icon(sheet, PANEL_ICONS[frame.panel], -w / 2 + 31, headerY, 24);
            this.label(sheet, 'SectionTitle', () => this.frame?.panelTitle || '',
                18, headerY, w - 96, 26, 19, P.ink, true);
            top -= 34;
        }
        if (frame.panelDescription) {
            const descriptionHeight = this.isLifePanel() ? 48 : 33;
            this.label(sheet, 'SectionDescription', () => this.frame?.panelDescription || '', 0, top - descriptionHeight / 2,
                w - 38, descriptionHeight, this.isLifePanel() ? 13 : 11.5, P.muted, false, 0);
            top -= descriptionHeight + 6;
        }
        if (frame.tabs?.length) top = this.buildTabs(sheet, top, w, frame.tabs);
        const actions = frame.panelActions || [];
        const footerRows = actions.length ? Math.ceil(actions.length / 2) : 0;
        const footerHeight = footerRows ? footerRows * 45 + 13 : 12;
        const feedbackHeight = this.isLifePanel() ? 48 : 0;
        const bottom = -height / 2 + footerHeight + feedbackHeight;
        this.buildPanelFooter(sheet, w, -height / 2, actions);
        if (feedbackHeight) {
            this.noticeNode = v4Plate(sheet, 'PanelNotice', 0, -height / 2 + footerHeight + feedbackHeight / 2,
                w - 30, 42, 'dark', 12);
            this.noticeNode.addComponent(BlockInputEvents);
            this.label(this.noticeNode, 'Message', () => this.frame?.notice || '', 0, 0, w - 52, 36, 11.5, P.cream, false, 1);
        }
        const visibleHeight = Math.max(90, top - bottom);
        const content = this.scroll(sheet, w - 22, visibleHeight, (top + bottom) / 2);
        let cursor = 0;
        if (frame.panel === 'map' && frame.mapNodes?.length) {
            const expanded = frame.mapNodes.length > 5;
            const mapHeight = expanded ? 310 : Math.max(270, Math.min(440, frame.mapNodes.length * 76 + 60));
            this.buildMap(content, w - 36, mapHeight, cursor - mapHeight / 2);
            cursor -= mapHeight + 12;
            if (expanded) {
                frame.mapNodes.forEach((node, index) => {
                    this.actionButton(content, `RegionEntry-${node.id}`, () => {
                        const current = this.frame?.mapNodes?.[index];
                        return current?.action ? { ...current.action, label: `${index + 1}. ${current.title}${current.selected ? ' · 所在地' : ''}`,
                            enabled: !current.locked && current.action.enabled !== false, tone: current.selected ? 'primary' : 'secondary' } : undefined;
                    }, 0, cursor - 22, w - 42, 42, 14);
                    cursor -= 49;
                });
            }
        }
        if (frame.cards?.length) {
            frame.cards.forEach((_card, index) => {
                const cardHeight = this.cardHeight(frame.cards![index]);
                this.buildCard(content, index, w - 38, cursor - cardHeight / 2, cardHeight);
                cursor -= cardHeight + 10;
            });
        } else if (frame.panel !== 'map' || !frame.mapNodes?.length) {
            this.buildEmpty(content, w - 38, frame.panel);
            cursor -= 123;
        }
        if (frame.panel === 'map') {
            this.panelButton(content, 'SortingChallengeEntry', 'challenge', '转运挑战 · 500 关', 'bus',
                0, cursor - 23, w - 42, 43, 'paper');
            cursor -= 58;
        }
        const contentHeight = Math.max(visibleHeight, -cursor + 2);
        content.getComponent(UITransform)!.setContentSize(w - 26, contentHeight);
        this.scrollExtent = Math.max(0, contentHeight - visibleHeight);
        if (this.scrollExtent > 0) {
            const cue = v4Node(sheet, 'ScrollCue', w / 2 - 9, (top + bottom) / 2, 3, visibleHeight - 12).addComponent(Graphics);
            cue.fillColor = v4Color(P.sand, 190);
            cue.roundRect(-1.2, -(visibleHeight - 12) / 2, 2.4, visibleHeight - 12, 1.2); cue.fill();
        }
    }

    /** Inspection changes only the viewed vehicle part. The chosen card retains
     * the controller's original upgrade/project action and exact quoted values. */
    private buildGaragePanel(overlay: Node, l: WorldV4UILayout): void {
        const width = l.width, left = l.center - width / 2, titleY = l.top - 22;
        this.panelButton(overlay, 'ClosePanel', 'none', '营地', 'back', left + 35, titleY, 70, 33, 'paper');
        const title = v4Plate(overlay, 'PanelTitle', left + 163, titleY, 165, 39, 'paper', 16);
        v4Icon(title, 'paw', -60, 0, 23, P.ink);
        v4Text(title, 'Title', '救援车库', 14, 0, 123, 30, 21, P.ink, true, 1);

        const tracks = ['winch', 'tyres', 'cabin'];
        const labels: Record<string, string> = { winch: '绞盘', tyres: '轮胎', cabin: '车厢' };
        const selected = () => this.frame?.cards?.find(c => c.id === this.frame?.selectedTab)
            || this.frame?.cards?.find(c => tracks.includes(c.id));
        const tabs = v4Plate(overlay, 'GarageTabs', l.center, l.top - 103, width, 43, 'paper', 20);
        const cell = (width - 10) / 3;
        tracks.forEach((id, index) => {
            const x = -width / 2 + 5 + cell * (index + .5);
            this.actionButton(tabs, `InspectVehicle-${id}`, () => ({
                id: `inspect:vehicle:${id}`, label: labels[id], icon: id,
                enabled: !!this.frame?.cards?.some(c => c.id === id),
                tone: selected()?.id === id ? 'primary' : 'quiet',
            }), x, 0, cell - 2, 36, 17);
            if (index < 2 && selected()?.id !== id && selected()?.id !== tracks[index + 1]) {
                const g = v4Node(tabs, `TabDivider-${id}`, x + cell / 2, 0, 1, 18).addComponent(Graphics);
                g.strokeColor = v4Color('#C7AA77'); g.lineWidth = .7;
                g.moveTo(0, -9); g.lineTo(0, 9); g.stroke();
            }
        });
        const preview = v4Plate(overlay, 'GaragePreviewLabel', l.center, l.top - 146, 112, 25, 'paper', 12);
        v4Text(preview, 'Label', '装备预览', 0, 0, 99, 23, 14, P.ink, true, 1);

        const height = Math.max(252, Math.min(284, l.height * .405));
        const sheet = v4Plate(overlay, 'JournalSheet', l.center, l.bottom + height / 2, width, height, 'paper', 24);
        const initial = selected();
        if (!initial) { this.buildEmpty(sheet, width - 24, 'garage'); return; }
        const read = () => selected();
        const card = v4Node(sheet, `SelectedVehicle-${initial.id}`, 0, 0, width, height);
        const top = height / 2;
        v4Icon(card, initial.icon || initial.id, -width / 2 + 39, top - 29, 28, P.ink);
        this.label(card, 'VehicleTitle', () => `${read()?.title || ''}${read()?.badge ? '  ' + read()!.badge : ''}`,
            17, top - 29, width - 105, 32, 21, P.ink, true, 1);
        const clip = v4Node(card, 'NotebookClip', -width / 2 + 35, top + 1, 13, 17).addComponent(Graphics);
        clip.lineWidth = 2.4; clip.strokeColor = v4Color(P.brass);
        clip.moveTo(-4, -7); clip.lineTo(-4, 4); clip.lineTo(2, 7); clip.lineTo(5, 4); clip.lineTo(5, -6); clip.stroke();

        // The three cost capsules are factual values from trackCards; running
        // projects explicitly say 已用/原工期 instead of asking for a second fee.
        const isCost = (s: { label: string }) => /金币|零件|工期/.test(s.label);
        const costs = initial.stats?.filter(isCost) || [];
        const stats = initial.stats?.filter(s => !isCost(s)) || [];
        if (costs.length) {
            const columns = costs.length, gap = 7, cellWidth = (width - 42 - gap * (columns - 1)) / columns;
            costs.forEach((cost, index) => {
                const x = -width / 2 + 21 + cellWidth / 2 + index * (cellWidth + gap);
                const capsule = v4Plate(card, `VehicleCost-${index}`, x, -top + 98, cellWidth, 37, 'paper', 17);
                const icon: WorldV4Icon = /金币/.test(cost.label) ? 'coin' : /零件/.test(cost.label) ? 'parts' : 'clock';
                v4Icon(capsule, icon, -cellWidth / 2 + 17, -2, 21, P.ink);
                this.label(capsule, 'CostLabel', () => read()?.stats?.filter(isCost)[index]?.label || '',
                    10, 10, cellWidth - 34, 12, 8.5, '#7B6641', false, 1);
                this.label(capsule, 'CostValue', () => String(read()?.stats?.filter(isCost)[index]?.value ?? ''),
                    10, -5, cellWidth - 33, 21, 14.5, P.ink, true, 1);
            });
        }
        const bodyTop = top - 52, bodyBottom = -top + (costs.length ? 122 : 78);
        const visibleHeight = Math.max(62, bodyTop - bodyBottom);
        const content = this.scroll(card, width - 36, visibleHeight, (bodyTop + bodyBottom) / 2);
        const innerWidth = width - 48;
        let cursor = 0;
        if (initial.timer) {
            const timer = v4Text(content, 'Timer', '', innerWidth / 2 - 47, -13, 92, 24, 17, P.ink, true, 2);
            const draw = v4Progress(content, 'TimerProgress', -51, -13, Math.max(75, innerWidth - 126), 10);
            this.timers.push({ label: timer, read: () => read()?.timer, progress: draw });
            cursor -= 31;
        }
        stats.forEach((_stat, index) => {
            const band = v4Node(content, `VehicleCapability-${index}`, 0, cursor - 13, innerWidth, 25);
            if (index === 0) {
                const fill = band.addComponent(Graphics); fill.fillColor = v4Color('#C8D39B', 128);
                fill.roundRect(-innerWidth / 2, -12, innerWidth, 24, 7); fill.fill();
            }
            this.label(band, 'CapabilityName', () => read()?.stats?.filter(s => !isCost(s))[index]?.label || '',
                -innerWidth / 2 + 57, 0, 92, 23, 14.5, P.ink, true);
            this.label(band, 'CapabilityValue', () => String(read()?.stats?.filter(s => !isCost(s))[index]?.value ?? ''),
                innerWidth / 2 - 76, 0, 137, 23, 17, P.ink, true, 2);
            cursor -= 29;
        });
        if (initial.description) {
            this.label(content, 'VehicleBenefit', () => read()?.description || '', 0, cursor - 16,
                innerWidth - 8, 31, 12.5, P.ink, false, 0);
            cursor -= 35;
        }
        // Preserve meaningful non-cost state (paused, capped or unavailable).
        if (initial.subtitle && (!costs.length || initial.action?.id.startsWith('project:'))) {
            this.label(content, 'VehicleState', () => read()?.subtitle || '', 0, cursor - 12,
                innerWidth - 8, 24, 12.5, P.green, true);
            cursor -= 27;
        }
        if (initial.footnote) {
            this.label(content, 'VehicleFootnote', () => {
                const c = read(), duration = c?.stats?.find(s => /工期/.test(s.label))?.value;
                return c?.footnote === String(duration ?? '') ? '' : c?.footnote || '';
            }, 0, cursor - 12,
                innerWidth - 8, 24, 11.5, P.muted);
            cursor -= 28;
        }
        content.getComponent(UITransform)!.setContentSize(width - 36, Math.max(visibleHeight, -cursor));
        this.scrollExtent = Math.max(0, -cursor - visibleHeight);
        const action = this.actionButton(card, `CardAction-${initial.id}-0`, () => {
            const c = read(), a = c?.action;
            return a ? { ...a, enabled: c?.disabled ? false : a.enabled } : undefined;
        }, 0, -top + 53, Math.min(248, width - 74), 45, 20);
        action.node.active = !!initial.action;
        (this.frame?.panelActions || []).forEach((_a, index) => {
            const count = this.frame?.panelActions?.length || 1, cellWidth = (width - 38) / count;
            this.actionButton(card, `PanelAction-${index}`, () => {
                const a = this.frame?.panelActions?.[index]; return a ? { ...a, tone: 'quiet' } : undefined;
            }, -width / 2 + 19 + cellWidth * (index + .5), -top + 17, cellWidth - 4, 26, 11.5);
        });
    }

    /** Three portrait inspection cards and one companion detail sheet leave the
     * real close-up habitat unobstructed. Inspection never toggles following. */
    private buildPetsPanel(overlay: Node, l: WorldV4UILayout): void {
        const width = l.width, left = l.center - width / 2, titleY = l.top - 22;
        this.panelButton(overlay, 'ClosePanel', 'none', '营地', 'back', left + 33, titleY, 66, 32, 'paper');
        const title = v4Plate(overlay, 'PanelTitle', l.center - 2, titleY, 147, 39, 'paper', 17);
        v4Icon(title, 'paw', -51, 0, 21, P.ink);
        v4Text(title, 'Title', '我的伙伴', 11, 0, 112, 30, 20, P.ink, true, 1);
        const count = v4Plate(overlay, 'FollowingCount', left + width - 38, titleY, 76, 30, 'green', 15);
        this.label(count, 'Value', () => `同行 ${(this.frame?.cards || []).filter(c => c.selected).length}`,
            0, 0, 63, 24, 14, P.cream, true, 1);
        const petIds = ['rabbit', 'monkey', 'penguin'];
        const species: Record<string, string> = { rabbit: '兔子', monkey: '猴子', penguin: '企鹅' };
        const selected = () => this.frame?.cards?.find(c => c.id === this.frame?.selectedTab)
            || this.frame?.cards?.find(c => petIds.includes(c.id));
        const height = Math.max(208, Math.min(236, l.height * .33));
        const sheet = v4Plate(overlay, 'JournalSheet', l.center, l.bottom + height / 2, width, height, 'paper', 23);
        const cardHeight = Math.max(76, Math.min(88, l.height * .12));
        const rowWidth = width - 34, cell = (rowWidth - 18) / 3;
        const choices = v4Node(overlay, 'PetChoices', l.center, l.bottom + height + 11 + cardHeight / 2, rowWidth, cardHeight);
        petIds.forEach((id, index) => {
            const current = this.frame?.cards?.find(c => c.id === id), inspected = selected()?.id === id;
            const x = -rowWidth / 2 + cell / 2 + index * (cell + 9);
            const tile = v4Plate(choices, `InspectPet-${id}`, x, 0, cell, cardHeight, inspected ? 'green' : 'paper', 20);
            if (inspected) v4Plate(tile, 'PortraitPaperInset', 0, 0, cell - 12, cardHeight - 12, 'paper', 15);
            const button = tile.addComponent(Button); button.transition = 0; button.interactable = !!current;
            tile.addComponent(BlockInputEvents);
            tile.on(Button.EventType.CLICK, () => {
                if (this.frame?.cards?.some(c => c.id === id)) this.click(() => this.actions.action(`inspect:pet:${id}`));
            });
            v4Portrait(tile, id, 0, 10, Math.min(64, cardHeight - 24));
            v4Text(tile, 'Species', species[id], 0, -cardHeight / 2 + 16, cell - 15, 21, 16.5, P.ink, true, 1);
            if (current?.selected) {
                const check = v4Node(tile, 'FollowingCheck', cell / 2 - 8, cardHeight / 2 - 7, 23, 23).addComponent(Graphics);
                check.fillColor = v4Color('#CBA65C'); check.circle(0, -1, 12); check.fill();
                check.fillColor = v4Color('#FFF1CB'); check.circle(0, 0, 11); check.fill();
                check.fillColor = v4Color('#4D813C'); check.circle(0, 0, 9.5); check.fill();
                v4Icon(check.node, 'check', 0, 0, 14, P.cream);
            }
        });
        const initial = selected();
        if (!initial) { this.buildEmpty(sheet, width - 24, 'pets'); return; }
        const read = () => selected(), top = height / 2;
        const card = v4Node(sheet, `SelectedPet-${initial.id}`, 0, 0, width, height);
        v4Portrait(card, initial.id, -width / 2 + 39, top - 29, 45);
        this.label(card, 'PetTitle', () => read()?.title || '', -width / 2 + 137, top - 29,
            143, 34, 23, P.ink, true);
        this.label(card, 'PetState', () => read()?.badge || '', width / 2 - 48, top - 29,
            77, 25, 12, P.green, true, 2);
        v4Rule(card, 0, top - 52, width - 38, '#C5A46A');
        const bodyTop = top - 58, bodyBottom = -top + 94, visibleHeight = bodyTop - bodyBottom;
        const content = this.scroll(card, width - 34, visibleHeight, (bodyTop + bodyBottom) / 2);
        const roleIcon: WorldV4Icon = initial.id === 'rabbit' ? 'leaf' : initial.id === 'monkey' ? 'winch' : 'water';
        v4Icon(content, roleIcon, -width / 2 + 43, -15, 25, P.green);
        this.label(content, 'CompanionSkill', () => read()?.description || '', 13, -15,
            width - 93, 31, 16.5, P.ink, true);
        this.label(content, 'CompanionAvailability', () => read()?.action?.enabled === false
            ? read()?.subtitle || '' : this.frame?.panelDescription || read()?.subtitle || '',
        0, -48, width - 56, 30, 11.5, '#76603A');
        const contentHeight = Math.max(visibleHeight, 66);
        content.getComponent(UITransform)!.setContentSize(width - 34, contentHeight);
        this.scrollExtent = Math.max(0, contentHeight - visibleHeight);
        v4Rule(card, 0, -top + 88, width - 38, '#C5A46A');
        const following = (this.frame?.cards || []).filter(c => c.selected).slice(0, 2);
        const current = v4Plate(card, 'CurrentCompanions', -width / 2 + 69, -top + 66, 100, 29, 'paper', 14);
        v4Text(current, 'Label', '当前同行', 0, 0, 87, 25, 14.5, P.ink, true, 1);
        following.forEach((pet, index) => v4Portrait(card, pet.id, -width / 2 + 154 + index * 49, -top + 66, 41));
        if (!following.length) v4Text(card, 'NoCompanions', '暂未选择', 54, -top + 66, width - 190, 25, 12.5, P.muted);
        const main = this.actionButton(card, `CardAction-${initial.id}-0`, () => {
            const c = read(), a = c?.action;
            return a ? { ...a, tone: 'primary', enabled: c?.disabled ? false : a.enabled } : undefined;
        }, 0, -top + 28, Math.min(258, width - 64), 43, 20);
        main.node.active = !!initial.action;
    }

    /** Screen 23: one paper settings card, explicit camera/quality choices and
     * a save status tied to verified local writes. No cloud-save claim. */
    private buildSettingsPanel(overlay: Node, l: WorldV4UILayout): void {
        const v=viewportFor(this.root),cover=Math.max(v.width/768,v.height/1664);
        const sx=Math.min(440,v.safeRight-v.safeLeft)/390,sy=v.height/844,scale=Math.min(sx,sy),width=382*sx;
        const y=(reference:number)=>v.top-reference*sy;
        uiV61Art(overlay,'settings-scenery',(v.left+v.right)/2,(v.top+v.bottom)/2,768*cover,1664*cover);
        const backHeight=44,backY=Math.min(v.safeTop-backHeight/2,y(43));
        this.panelButton(overlay,'ClosePanel','none','','back',l.center-156*sx,backY,44,backHeight,'paper',true);
        const titleHeight=76*scale,titleY=Math.min(v.safeTop-titleHeight/2,y(63));
        // A native cream outline keeps the cut-out lettering independent of art.
        for(const [i,offset] of [[-3,-3],[0,-4],[3,-3],[-4,0],[4,0],[-3,3],[0,4],[3,3]].entries())
            v4Text(overlay,'SettingsTitleOutline-'+i,'设置',l.center+offset[0]*scale,titleY+offset[1]*scale,170*sx,titleHeight,56*scale,'#FFF7D8',true,1);
        v4Text(overlay,'SettingsTitle','设置',l.center,titleY,170*sx,titleHeight,56*scale,'#144B16',true,1);
        const green=(parent:Node,w:number,h:number,corner:number):Node=>{
            const skin=v4Node(parent,'SettingsGreenEnamel',0,0,w,h),source=uiV61Frame('reference-controls',1,3,2,[26/512,186/512,457/512,169/512]);
            if(!source)return skin;
            const frame=source.clone();frame.packable=false;frame.insetLeft=frame.insetRight=frame.rect.width*.22;frame.insetTop=frame.insetBottom=frame.rect.height*.47;
            const factor=Math.min(1,corner/Math.max(1,frame.insetTop),w/Math.max(1,frame.insetLeft+frame.insetRight+2),h/Math.max(1,frame.insetTop+frame.insetBottom+2));
            skin.setScale(factor,factor,1);skin.getComponent(UITransform)!.setContentSize(w/factor,h/factor);
            const sprite=skin.addComponent(Sprite);sprite.sizeMode=Sprite.SizeMode.CUSTOM;sprite.type=Sprite.Type.SLICED;sprite.trim=false;sprite.spriteFrame=frame;
            skin.once(Node.EventType.NODE_DESTROYED,()=>frame.destroy());skin.setSiblingIndex(0);return skin;
        };
        const height=329*sy,sheet=v4Plate(overlay,'JournalSheet',l.center,y(197)-height/2,width,height,'paper',28*scale);
        this.buildSettings(sheet,width,height/2,green);
        const status=v4Plate(overlay,'LocalSaveStatus',l.center,y(592),width,108*sy,'paper',28*scale);
        uiV61Art(status,'save-status-icons',-124*sx,-2*sy,84*scale,84*scale,this.frame?.saveReady===false?1:0,2,1);
        const divider=v4Node(status,'SaveDivider',-69*sx,0,1,78*sy).addComponent(Graphics);
        divider.strokeColor=v4Color('#D3AE61');divider.lineWidth=1.1*scale;divider.moveTo(0,-39*sy);divider.lineTo(0,39*sy);divider.stroke();
        this.label(status,'SaveState',()=>this.frame?.saveReady===false?'当前进度尚未保存':'本机进度已保存',54*sx,20*sy,230*sx,38*sy,28*scale,P.ink,true,1);
        const scope=v4Node(status,'SaveScopeBadge',54*sx,-23*sy,224*sx,30*sy),g=scope.addComponent(Graphics);
        g.fillColor=v4Color('#D7E49A');g.roundRect(-112*sx,-15*sy,224*sx,30*sy,15*sy);g.fill();
        this.label(scope,'SaveScope',()=>this.frame?.saveReady===false?'请保留游戏并重试保存':'3D 园区与闯关分别记录',0,0,216*sx,28*sy,18*scale,P.ink,true,1);
        const continueH=Math.max(44,60*sy),continueY=Math.max(v.safeBottom+continueH/2+6,y(695));
        const resume=this.actionButton(overlay,'ContinueGame',()=>({id:'panel:none',label:'继续游戏',tone:'quiet'}),l.center,continueY,348*sx,continueH,32*scale);
        green(resume.node,348*sx,60*sy,28*scale);resume.label.color=v4Color(P.cream);
        if(this.frame?.homeAvailable){
            const homeH=Math.max(44,54*sy),homeY=Math.max(v.safeBottom+homeH/2+6,y(765));
            const home=this.actionButton(overlay,'SettingsModeHome',()=>({id:'home.open',label:'玩法首页',tone:'quiet'}),l.center,homeY,302*sx,homeH,32*scale),art=home.node.addComponent(Graphics);
            art.fillColor=v4Color('#FFF3D4');art.strokeColor=v4Color('#265D23');art.lineWidth=2*scale;
            art.roundRect(-151*sx,-26*sy,302*sx,52*sy,26*sy);art.fill();art.stroke();
        }
    }

    /** Three live construction rows use the approved thumbnail / progress /
     * large countdown composition. Supplementary upgrades stay in the same
     * clipped native ScrollView, so no frame data or actions are discarded. */
    private buildConstructionPanel(overlay: Node, l: WorldV4UILayout): void {
        const titleY = l.top - 22;
        this.panelButton(overlay, 'ClosePanel', 'none', '营地', 'back', l.center - 63, titleY, 67, 32, 'paper');
        const title = v4Plate(overlay, 'PanelTitle', l.center + 47, titleY, 139, 35, 'green', 18);
        v4Text(title, 'Title', '营地工程', 0, 0, 125, 29, 19, P.cream, true, 1);
        const height = Math.max(304, Math.min(320, l.height * .43)), width = l.width;
        const sheet = v4Plate(overlay, 'JournalSheet', l.center, l.bottom + height / 2, width, height, 'paper', 23);
        const tab = v4Plate(sheet, 'ConstructionCount', -width / 2 + 77, height / 2 - 9, 146, 36, 'paper', 18);
        v4Icon(tab, 'hammer', -49, 0, 24, P.ink);
        this.label(tab, 'SectionTitle', () => `工程 ${Math.min(3, (this.frame?.cards || []).filter(c => !!c.timer).length)} / 3`,
            10, 0, 103, 27, 18.5, P.ink, true, 1);
        v4Text(sheet, 'SectionDescription', '三个工程同步进行', width / 4 + 7, height / 2 - 12,
            width / 2 - 24, 24, 12.5, P.ink, true, 1);
        const top = height / 2 - 43, bottom = -height / 2 + 85;
        const visibleHeight = top - bottom;
        const content = this.scroll(sheet, width - 16, visibleHeight, (top + bottom) / 2);
        let cursor = 0;
        if (this.frame?.cards?.length) {
            this.frame.cards.forEach((_card, index) => {
                const cardHeight = this.cardHeight(this.frame!.cards![index]);
                this.buildCard(content, index, width - 26, cursor - cardHeight / 2, cardHeight);
                // The initial three running rows form one clean composition.
                // The following utility/upgrade row must not show a 2px arc at
                // the viewport edge, but remains fully reachable by scrolling.
                const afterThree = index === 2 && this.frame!.cards!.slice(0, 3).every(card => this.isCompactProject(card));
                cursor -= cardHeight + (afterThree ? 23 : 8);
            });
        } else {
            this.buildEmpty(content, width - 32, 'construction');
            cursor -= 123;
        }
        const actions = this.frame?.panelActions || [];
        if (actions.length) {
            const columns = Math.min(2, actions.length), cell = (width - 36) / columns;
            actions.forEach((_action, index) => {
                this.actionButton(content, `PanelAction-${index}`, () => this.frame?.panelActions?.[index],
                    -width / 2 + 18 + cell * (index % columns + .5), cursor - 17 - Math.floor(index / columns) * 39,
                    cell - 6, 31, 12);
            });
            cursor -= Math.ceil(actions.length / columns) * 39 + 8;
        }
        const contentHeight = Math.max(visibleHeight, -cursor + 2);
        content.getComponent(UITransform)!.setContentSize(width - 20, contentHeight);
        this.scrollExtent = Math.max(0, contentHeight - visibleHeight);
        const bottomY = -height / 2;
        const noteY = bottomY + 73;
        v4Text(sheet, 'ContinueNote', '升级期间仍可出发', 0, noteY, 150, 21, 13.5, P.ink, true, 1);
        const ruleWidth = Math.max(20, (width - 186) / 2);
        v4Rule(sheet, -width / 2 + 22 + ruleWidth / 2, noteY, ruleWidth, '#BD9F67');
        v4Rule(sheet, width / 2 - 22 - ruleWidth / 2, noteY, ruleWidth, '#BD9F67');
        const continueButton = this.actionButton(sheet, 'ContinueRescue', () => ({
            id: 'mission.guide', label: '继续救援', enabled: !this.frame?.busy,
        }), 0, bottomY + 35, Math.min(230, width - 70), 49, 21);
        v4Icon(continueButton.node, 'compass', -77, 0, 48);
        continueButton.label.node.setPosition(13, 0, 0);
        continueButton.label.node.getComponent(UITransform)!.setContentSize(158, 36);
    }

    private buildTabs(parent: Node, top: number, width: number, tabs: WorldV4Action[]): number {
        const columns = Math.min(tabs.length, 3), rows = Math.ceil(tabs.length / columns);
        const cell = (width - 34) / columns;
        tabs.forEach((_tab, index) => {
            const x = -width / 2 + 17 + cell * (index % columns + .5);
            const y = top - 17 - Math.floor(index / columns) * 37;
            this.actionButton(parent, `Tab-${index}`, () => {
                const current = this.frame?.tabs?.[index];
                return current ? { ...current, tone: current.id === this.frame?.selectedTab ? 'primary' : 'secondary' } : undefined;
            }, x, y, cell - 6, 31, 12);
        });
        return top - rows * 37 - 5;
    }

    private buildPanelFooter(parent: Node, width: number, bottom: number, actions: WorldV4Action[]): void {
        if (!actions.length) return;
        const rows = Math.ceil(actions.length / 2);
        actions.forEach((_action, index) => {
            const row = Math.floor(index / 2), rowItems = Math.min(2, actions.length - row * 2);
            const cell = (width - 32) / rowItems;
            const x = -width / 2 + 16 + cell * (index % 2 + .5);
            const y = bottom + 16 + 20 + (rows - row - 1) * 45;
            this.actionButton(parent, `PanelAction-${index}`, () => this.frame?.panelActions?.[index], x, y, cell - 8, 39, rowItems === 1 ? 16 : 13);
        });
    }

    private scroll(parent: Node, width: number, height: number, y: number): Node {
        const host = v4Node(parent, 'CardScroll', 0, y, width, height);
        const scroll = host.addComponent(ScrollView);
        scroll.horizontal = false;
        scroll.vertical = true;
        scroll.inertia = true;
        scroll.elastic = true;
        scroll.brake = .75;
        scroll.cancelInnerEvents = true;
        const mask = v4Node(host, 'Viewport', 0, 0, width, height);
        mask.addComponent(Mask).type = 0; // Cocos 3.8 GRAPHICS_RECT.
        const content = v4Node(mask, 'Content', 0, height / 2, width, height);
        content.getComponent(UITransform)!.setAnchorPoint(.5, 1);
        scroll.content = content;
        return content;
    }

    private isLifePanel(): boolean {
        return ['life', 'care', 'shop', 'homestead', 'business', 'journal', 'farm', 'inventory'].includes(this.frame?.panel || '');
    }

    private lifeTextHeight(value: string | undefined, size: number): number {
        if (!this.isLifePanel() || !value) return 0;
        const width = worldV4UILayout(viewportFor(this.root)).width - 66;
        const capacity = Math.max(10, Math.floor(width / size));
        const lines = value.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(
            Array.from(line).reduce((n, c) => n + (/^[\x20-\x7e]$/.test(c) ? .6 : 1), 0) / capacity)), 0);
        return lines * (size + 6) + 5;
    }

    private cardHeight(card: WorldV4Card): number {
        if (this.isCompactProject(card)) return 50;
        let height = 62;
        if (card.subtitle) height += this.lifeTextHeight(card.subtitle, 13) || 19;
        if (card.description) height += this.lifeTextHeight(card.description, 14) || 38;
        if (card.stats?.length) height += Math.ceil(card.stats.length / 3) * 35 + 2;
        if (card.timer) height += 37;
        else if (card.progress !== undefined) height += 15;
        if (card.footnote) height += this.lifeTextHeight(card.footnote, 12) || 25;
        const actionCount = (card.action ? 1 : 0) + (card.actions?.length || 0);
        if (actionCount) height += Math.ceil(actionCount / 2) * (this.isLifePanel() ? 46 : 40);
        return height;
    }

    private buildCard(parent: Node, index: number, width: number, y: number, height: number): void {
        const read = () => this.frame?.cards?.[index];
        const card = read()!;
        if (this.isCompactProject(card)) {
            this.buildCompactProject(parent, index, width, y, height);
            return;
        }
        const node = v4Plate(parent, `Card-${card.id}`, 0, y, width, height, 'paper', 17);
        const top = height / 2;
        if (card.selected) {
            const g = v4Node(node, 'SelectedRim', 0, 0, width, height).addComponent(Graphics);
            g.lineWidth = 1.5; g.strokeColor = v4Color(P.green);
            g.roundRect(-width / 2 + 2, -height / 2 + 2, width - 4, height - 4, 15); g.stroke();
        }
        const emblem = v4Plate(node, 'Emblem', -width / 2 + 29, top - 30, 40, 40, card.selected ? 'green' : 'quiet', 13);
        v4Icon(emblem, card.disabled ? 'lock' : card.icon || PANEL_ICONS[this.frame!.panel], 0, 0, 26, card.selected ? P.cream : P.ink);
        const rightInset = card.badge ? 58 : 16;
        const titleWidth = width - 65 - rightInset;
        this.label(node, 'CardTitle', () => read()?.title || '', -width / 2 + 59 + titleWidth / 2,
            top - 24, titleWidth, 31, 14.5, P.ink, true);
        if (card.badge) {
            const badge = v4Plate(node, 'Badge', width / 2 - 35, top - 25, 51, 23, card.selected ? 'green' : 'quiet', 11);
            this.label(badge, 'BadgeText', () => read()?.badge || '', 0, 0, 44, 19, 9.5, card.selected ? P.cream : P.muted, true, 1);
        }
        let cursor = top - 54;
        if (card.subtitle) {
            const h = this.lifeTextHeight(card.subtitle, 13);
            this.label(node, 'Subtitle', () => read()?.subtitle || '', h ? 0 : 9, h ? cursor - h / 2 + 3 : cursor + 5,
                width - 28, h || 23, h ? 13 : 11.5, P.green, true);
            cursor -= h || 19;
        }
        if (card.description) {
            const h = this.lifeTextHeight(card.description, 14);
            this.label(node, 'Description', () => read()?.description || '', 0, h ? cursor - h / 2 + 3 : cursor - 11,
                width - 28, h || 37, h ? 14 : 11.5, P.ink);
            cursor -= h || 38;
        }
        if (card.stats?.length) {
            const columns = Math.min(3, card.stats.length), cell = (width - 30) / columns;
            card.stats.forEach((_stat, statIndex) => {
                const sx = -width / 2 + 15 + cell * (statIndex % columns + .5);
                const sy = cursor - 12 - Math.floor(statIndex / columns) * 35;
                this.label(node, `StatLabel-${statIndex}`, () => String(read()?.stats?.[statIndex]?.label || ''), sx, sy + 5, cell - 7, 16, 9, P.muted, false, 1);
                this.label(node, `StatValue-${statIndex}`, () => String(read()?.stats?.[statIndex]?.value ?? ''), sx, sy - 11, cell - 7, 21, 13, P.ink, true, 1);
            });
            cursor -= Math.ceil(card.stats.length / columns) * 35 + 2;
        }
        if (card.timer) {
            v4Icon(node, 'clock', -width / 2 + 23, cursor - 11, 15, P.muted);
            const timer = v4Text(node, 'Timer', '', width / 2 - 58, cursor - 10, 89, 23, 14.5, P.ink, true, 2);
            const draw = v4Progress(node, 'TimerProgress', -49, cursor - 11, Math.max(62, width - 168), 9);
            this.timers.push({ label: timer, read: () => read()?.timer, progress: draw });
            cursor -= 37;
        } else if (card.progress !== undefined) {
            const draw = v4Progress(node, 'Progress', 0, cursor - 3, width - 32, 7);
            this.progresses.push({ read: () => read()?.progress || 0, draw });
            cursor -= 15;
        }
        if (card.footnote) {
            const h = this.lifeTextHeight(card.footnote, 12);
            this.label(node, 'Footnote', () => read()?.footnote || '', 0, h ? cursor - h / 2 + 3 : cursor - 7,
                width - 28, h || 25, h ? 12 : 10, P.muted);
            cursor -= h || 25;
        }
        const actions = [...(card.action ? [card.action] : []), ...(card.actions || [])];
        actions.forEach((_action, actionIndex) => {
            const row = Math.floor(actionIndex / 2), count = Math.min(2, actions.length - row * 2);
            const cell = (width - 22) / count;
            const x = -width / 2 + 11 + cell * (actionIndex % 2 + .5);
            const readAction = () => {
                const c = read();
                const a = [...(c?.action ? [c.action] : []), ...(c?.actions || [])][actionIndex];
                return a ? { ...a, enabled: c?.disabled ? false : a.enabled } : undefined;
            };
            const life = this.isLifePanel();
            this.actionButton(node, `CardAction-${card.id}-${actionIndex}`, readAction, x, cursor - (life ? 19 : 16) - row * (life ? 46 : 40),
                cell - 7, life ? 39 : 33, life ? 13 : count === 1 ? 13.5 : 11.5);
        });
        if (card.disabled) node.addComponent(UIOpacity).opacity = 180;
    }

    private isCompactProject(card: WorldV4Card): boolean {
        return this.frame?.panel === 'construction' && !!card.timer && !!card.action
            && !card.actions?.length && !card.stats?.length && !card.selected;
    }

    /** Three simultaneous projects stay readable together. Details belong to the
     * actual project action; this whole row is that same live action, not a label. */
    private buildCompactProject(parent: Node, index: number, width: number, y: number, height: number): void {
        const read = () => this.frame?.cards?.[index], card = read()!;
        const node = v4Node(parent, `Card-${card.id}`, 0, y, width, height);
        const row = this.actionButton(node, `CardAction-${card.id}-0`, () => {
            const c = read(), a = c?.action;
            return a ? { ...a, icon: undefined, tone: 'secondary', enabled: c?.disabled ? false : a.enabled } : undefined;
        }, 0, 0, width, height);
        row.label.node.active = false;
        const emblem = v4Plate(row.node, 'ProjectEmblem', -width / 2 + 29, 0, 45, 43, 'quiet', 12);
        v4ProjectIcon(emblem, card.icon || 'hammer', 0, 0, 44);
        const detailWidth = Math.max(84, width - 169), detailX = -width / 2 + 57 + detailWidth / 2;
        this.label(row.node, 'CardTitle', () => read()?.title || '', detailX, 6, detailWidth, 22, 13.6, P.ink, true);
        const draw = v4Progress(row.node, 'TimerProgress', detailX, -11, detailWidth - 2, 10);
        const timer = v4Text(row.node, 'Timer', '', width / 2 - 63, 0, 84, 26, 16, P.ink, true, 1);
        this.timers.push({ label: timer, read: () => read()?.timer, progress: draw });
        const divider = v4Node(row.node, 'TimerDivider', width / 2 - 109, 0, 1, 26).addComponent(Graphics);
        divider.lineWidth = .75; divider.strokeColor = v4Color('#B59762', 180);
        divider.moveTo(0, -12); divider.lineTo(0, 12); divider.stroke();
        v4Icon(row.node, 'arrow', width / 2 - 14, 0, 15, '#66582F');
    }

    private buildMap(parent: Node, width: number, height: number, y: number): void {
        const map = v4Plate(parent, 'RegionMap', 0, y, width, height, 'quiet', 18);
        const art = v4Node(map, 'TopographicLines', 0, 0, width, height).addComponent(Graphics);
        // Stylized contour lines are native paths, so the map is genuinely interactive.
        art.lineWidth = 1.2;
        for (let ring = 0; ring < 5; ring++) {
            art.strokeColor = v4Color(P.sage, 95 - ring * 11);
            const rx = width * (.18 + ring * .055), ry = height * (.16 + ring * .07);
            art.ellipse(-width * .15, height * .12, rx, ry); art.stroke();
        }
        art.lineWidth = 8; art.strokeColor = v4Color('#A6C6BE', 160);
        art.moveTo(-width / 2, -height * .2); art.bezierCurveTo(-width * .1, height * .05, width * .1, -height * .3, width / 2, height * .08); art.stroke();
        const nodes = this.frame?.mapNodes || [];
        const expanded = nodes.length > 5;
        const point = (n: WorldV4MapNode) => ({
            x: (Math.max(0, Math.min(1, n.x)) - .5) * (width - 110),
            y: (Math.max(0, Math.min(1, n.y)) - .5) * (height - 100),
        });
        art.lineWidth = 2.5; art.strokeColor = v4Color(P.brass, 150);
        const edges = expanded ? [['camp', 'forest'], ['forest', 'canopy'], ['canopy', 'cove'], ['cove', 'beacon'],
            ['camp', 'town'], ['camp', 'nursery'], ['camp', 'garden'], ['forest', 'orchard'], ['cove', 'wetland']] :
            nodes.slice(1).map((n, i) => [nodes[i].id, n.id]);
        edges.forEach(([start, end]) => {
            const from = nodes.find(n => n.id === start), to = nodes.find(n => n.id === end);
            if (!from || !to) return;
            const a = point(from), b = point(to); art.moveTo(a.x, a.y); art.lineTo(b.x, b.y); art.stroke();
        });
        nodes.forEach((n, index) => {
            const p = point(n);
            const diameter = expanded ? n.selected ? 34 : 28 : n.selected ? 49 : 42;
            const marker = v4Plate(map, `Region-${n.id}`, p.x, p.y, diameter, diameter,
                n.selected ? 'green' : 'paper', 21);
            if (expanded) v4Text(marker, 'Number', String(index + 1), 0, 0, diameter - 4, diameter - 4, 14,
                n.selected ? P.cream : P.ink, true, 1);
            else v4Icon(marker, n.locked ? 'lock' : index === 0 ? 'camp' : 'flag', 0, 0, 24, n.selected ? P.cream : P.ink);
            if (n.action) {
                const button = marker.addComponent(Button); button.transition = 0; button.interactable = !n.locked && n.action.enabled !== false;
                marker.on(Button.EventType.CLICK, () => {
                    const current = this.frame?.mapNodes?.[index];
                    if (current?.action && !current.locked && current.action.enabled !== false)
                        this.click(() => this.actions.action(current.action!.id));
                });
            }
            if (!expanded) this.label(map, `RegionName-${n.id}`, () => this.frame?.mapNodes?.[index]?.title || '',
                p.x, p.y - 36, 96, 25, 10.5, P.ink, true, 1);
            if (n.badge && !expanded) this.label(map, `RegionBadge-${n.id}`, () => this.frame?.mapNodes?.[index]?.badge || '',
                p.x, p.y + 35, 97, 20, 9, P.muted, false, 1);
        });
    }

    private buildSettings(parent: Node, width: number, top: number, green:(parent:Node,width:number,height:number,corner:number)=>Node): void {
        const sx=width/382,sy=top*2/329,scale=Math.min(sx,sy);
        const rows: { key: 'soundOn' | 'musicOn' | 'storyHints'; title: string; icon: WorldV4Icon; action: string }[] = [
            { key: 'musicOn', title: '音乐', icon: 'music', action: 'settings.music' },
            { key: 'soundOn', title: '音效', icon: 'sound', action: 'settings.sound' },
            { key: 'storyHints', title: '剧情提示', icon: 'book', action: 'settings.storyHints' },
        ];
        const rowOffsets=[42*sy];for(const gap of [57,59,61,65])rowOffsets.push(rowOffsets[rowOffsets.length-1]+Math.max(45,gap*sy));
        rows.forEach((row, index) => {
            const y=top-rowOffsets[index];
            if(index)v4Rule(parent,0,top-(rowOffsets[index]+rowOffsets[index-1])/2,width-40*sx,'#D3B578');
            v4Text(parent,`SettingName-${row.key}`,row.title,-width/2+104*sx,y,140*sx,44*scale,30*scale,P.ink,true);
            const trackWidth=74*sx,trackHeight=34*sy;
            const sw=v4Node(parent,`Setting-${row.key}`,width/2-67*sx,y,trackWidth,Math.max(44,trackHeight));sw.addComponent(BlockInputEvents);
            const button = sw.addComponent(Button); button.transition = 0;
            sw.on(Button.EventType.CLICK, () => this.click(() => this.actions.action(row.action)));
            const track=v4Node(sw,'ToggleTrack',0,0,trackWidth,trackHeight).addComponent(Graphics);
            const label=v4Text(sw,'State','',0,0,27,27,17,P.cream,true,1);label.node.active=false;
            const radius=(trackHeight-4*scale)/2,knob=v4Node(sw,'Knob',0,0,radius*2,radius*2),g=knob.addComponent(Graphics);
            g.fillColor=v4Color('#67552A',110);g.circle(0,-1.5*scale,radius+.8*scale);g.fill();
            g.fillColor=v4Color('#F3E4BF');g.circle(0,0,radius);g.fill();
            g.fillColor=v4Color('#FFF7DC');g.circle(0,.8*scale,radius-1.3*scale);g.fill();
            g.lineWidth=.8*scale;g.strokeColor=v4Color('#FFFFFF',210);g.arc(0,.6*scale,radius-1.6*scale,.1,3,false);g.stroke();
            this.settingSwitches.push({kind:row.key,label,knob,track,width:trackWidth,height:trackHeight});
        });
        const cameraY=top-rowOffsets[3],qualityY=top-rowOffsets[4];
        for(const i of [3,4])v4Rule(parent,0,top-(rowOffsets[i]+rowOffsets[i-1])/2,width-40*sx,'#D3B578');
        v4Text(parent,'CameraModeLabel','镜头模式',-width/2+91*sx,cameraY,118*sx,44*scale,26*scale,P.ink,true);
        const groupX=width/2-123*sx,cameraWidth=206*sx,qualityWidth=214*sx,visualHeight=40*sy,hitHeight=Math.max(44,visualHeight);
        const segmented=(name:string,w:number,y:number,count:number)=>{
            const group=v4Plate(parent,name,groupX,y,w,visualHeight,'paper',19*scale),line=group.addComponent(Graphics);
            line.strokeColor=v4Color('#DDC17D');line.lineWidth=.8*scale;
            for(let i=1;i<count;i++){const x=-w/2+w*i/count;line.moveTo(x,-visualHeight/2+3*scale);line.lineTo(x,visualHeight/2-3*scale);line.stroke();}
        };
        segmented('CameraSegments',cameraWidth,cameraY,2);
        const cameraOptions=[{label:'已锁定',locked:true},{label:'自由中',locked:false}];
        cameraOptions.forEach((option,index)=>{
            const selected=(this.frame?.cameraLocked!==false)===option.locked;
            const button=this.actionButton(parent,'CameraMode-'+index,()=>({id:selected?'panel:settings':'camera.lock',label:option.label,tone:'quiet'}),groupX+(index-.5)*cameraWidth/2,cameraY,cameraWidth/2-sx,hitHeight,22*scale);
            if(selected)green(button.node,cameraWidth/2-sx,visualHeight,18*scale);button.label.color=v4Color(selected?P.cream:P.ink);
        });
        v4Text(parent,'QualityLabel','画面质量',-width/2+91*sx,qualityY,118*sx,44*scale,26*scale,P.ink,true);
        segmented('QualitySegments',qualityWidth,qualityY,3);
        const qualityOptions=[['auto','自动'],['smooth','流畅'],['fine','精美']] as const;
        qualityOptions.forEach(([mode,label],index)=>{
            const selected=(this.frame?.quality||'auto')===mode,button=this.actionButton(parent,'Quality-'+mode,()=>({id:'settings.quality:'+mode,label,tone:'quiet'}),groupX+(index-1)*qualityWidth/3,qualityY,qualityWidth/3-sx,hitHeight,22*scale);
            if(selected)green(button.node,qualityWidth/3-sx,visualHeight,18*scale);button.label.color=v4Color(selected?P.cream:P.ink);
        });
    }

    private buildEmpty(parent: Node, width: number, panel: WorldV4Panel): void {
        const title = panel === 'construction' ? '三个工位，随时准备开工' : panel === 'pets' ? '下一位伙伴正在路上' :
            panel === 'decor' ? '把营地布置成你喜欢的样子' : '新的旅程，从这里出发';
        v4Icon(parent, PANEL_ICONS[panel], 0, -34, 36, P.green);
        v4Text(parent, 'EmptyTitle', title, 0, -79, width - 26, 40, 14, P.ink, true, 1);
    }

    private buildStatus(parent: Node, l: WorldV4UILayout): void {
        if(this.frame&&buildLifeReferenceSaveError(parent,this.frame,this.actions))return;
        const shield = v4Node(parent, 'StatusInputShield', 0, 0, 360, 640);
        fullScreenBounds(shield); shield.addComponent(BlockInputEvents);
        if (!this.frame?.error) {
            // A committed rescue animation must remain visible. "Busy" blocks
            // double input, but it never replaces the actual 3D performance.
            const strip = v4Plate(shield, 'BusyProgress', l.center, l.bottom + 33, l.width - 16, 49, 'green', 18);
            v4Icon(strip, 'clock', -(l.width - 16) / 2 + 27, 0, 23, P.cream);
            this.label(strip, 'BusyMessage', () => this.frame?.busy || '正在准备', 13, 0, l.width - 83, 35, 13, P.cream, true, 1);
            if (this.frame?.panel !== 'none') this.panelButton(shield, 'BusyClose', 'none', '收起', 'back',
                l.center - l.width / 2 + 41, l.top - 72, 82, 33, 'paper');
            return;
        }
        const v = viewportFor(this.root), shade = shield.addComponent(Graphics);
        shade.fillColor = v4Color('#142D20', 135); shade.rect(v.left, v.bottom, v.width, v.height); shade.fill();
        const card=v4Plate(shield,'StatusCard',l.center,(l.top+l.bottom)/2,l.width-16,344,'paper',30);
        uiV61Art(card,'save-status-icons',0,109,106,106,1,2,1);
        v4Text(card,'StatusTitle','当前进度还未保存',0,50,l.width-40,49,27,P.ink,true,1);
        v4Rule(card,0,17,l.width-100,'#D3B578');
        this.label(card,'StatusMessage',()=>this.frame?.error?.message||'本次进度暂留在游戏中，请重试保存。',0,-28,l.width-58,66,16,P.ink,false,1);
        this.actionButton(card,'RetryAction',()=>this.frame?.error?.retry,0,-91,l.width-66,50,23);
        if(this.frame?.error?.stay){
            this.actionButton(card,'StayInGame',()=>({...this.frame!.error!.stay!,tone:'quiet'}),0,-143,l.width-70,42,16);
            v4Rule(card,0,-157,176,'#75613C');
        }
    }

    private sync(): void {
        for(const binding of this.referenceChrome)binding.sync();
        for (const binding of this.labels) {
            const next = binding.read();
            if (binding.label.string !== next) binding.label.string = next;
        }
        for (const binding of this.buttons) {
            const action = binding.read();
            const enabled = !!action && action.enabled !== false;
            if (binding.native.label.string !== (action?.label || '')) binding.native.label.string = action?.label || '';
            binding.native.button.interactable = enabled;
            binding.native.opacity.opacity = enabled ? 255 : 135;
        }
        for (const progress of this.progresses) progress.draw(progress.read());
        for (const setting of this.settingSwitches) {
            const on = setting.kind === 'storyHints' ? this.frame?.storyHints === true : this.frame?.[setting.kind] !== false;
            setting.label.string = on ? '开' : '关';
            const g=setting.track,w=setting.width,h=setting.height;g.clear();
            g.fillColor=v4Color(on?'#65AC00':'#CDBC98');g.strokeColor=v4Color(on?'#518A13':'#B7A684');g.lineWidth=.8;
            g.roundRect(-w/2,-h/2,w,h,h/2);g.fill();g.stroke();
            setting.knob.setPosition(on?(w-h)/2:-(w-h)/2,0,0);
        }
        if (this.noticeNode) this.noticeNode.active = !!this.frame?.notice;
    }
}

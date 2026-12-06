import { isLifeState, canSpendLifeReserved, type LifeState } from '../life/LifeCore';
import {
    WORLD_V4_STORY, WORLD_V4_CONTRACTS, WORLD_V4_TRACKS, WORLD_V4_TIERS,
    WORLD_V4_DECORATIONS, WORLD_V4_DECOR_SLOTS, getV4Target,
    type V4Region, type V4Pet, type V4TrackId, type V4Point, type V4Step, type V4MissionDefinition,
} from './WorldV4Content';

export type { V4Region, V4Pet, V4TrackId, V4Point, V4Step, V4MissionDefinition } from './WorldV4Content';
export const WORLD_V4_RULES_VERSION = '4.1.0';
export const V4_MINUTE_MS = 60_000;
export const V4_CONSTRUCTION_SLOTS = 3;
export type V4RopeState = 'unattached' | 'slack' | 'pulling' | 'loadlocked';
export interface V4Capabilities {
    winchRange: number; pullForce: number; grip: number; seats: number; toolSlots: number;
    cooling: boolean; sideDoor: boolean; ramp: boolean; dualPassengerTypes: boolean;
    levels: Record<V4TrackId, number>;
}
export interface V4Mission {
    kind: 'story' | 'contract'; definitionId: string; instanceId: string; stepIndex: number;
    startedAtMs: number; capabilities: V4Capabilities;
    cargo: { normalPassengers: number; coldPassengers: number; packages: number };
}
export interface V4Project {
    id: string; trackId: V4TrackId; fromLevel: number; toLevel: number;
    status: 'running' | 'paused' | 'completed' | 'cancelled';
    startedAtMs: number; updatedAtMs: number; originalDurationMs: number;
    naturalElapsedMs: number; acceleratedMs: number; freeFinishedMs: number;
    coinsPaid: number; partsPaid: number; rulesVersion: string;
}
export interface V4AdRequest {
    id: string; projectId: string; trackId: V4TrackId; toLevel: number;
    quoteMs: number; requestedAtMs: number; dayKey: string; rulesVersion: string;
    status: 'pending' | 'completed' | 'cancelled' | 'failed';
    appliedMs: number; voucherMs: number;
}
export interface V4SpatialSnapshot { player: V4Point; vehicle: V4Point; driving: boolean }
export interface V4State {
    version: 4; rulesVersion: string; createdAtMs: number; lastNowMs: number;
    /** Optional for earlier V4 saves; new writes capture positions atomically with gameplay state. */
    spatial?: V4SpatialSnapshot | null;
    coins: number; parts: number;
    /** Additive V5 life campaign. Absence identifies an untouched earlier save. */
    life?: LifeState;
    activity?: 'life' | 'rescue';
    cameraLocked?: boolean;
    cameraPose?: { yaw: number; pitch: number; zoom: number; locked: boolean };
    quality?: 'auto' | 'smooth' | 'fine';
    /** V5.1 presentation preference. Older saves default to an unobstructed world. */
    storyHints?: boolean;
    /** V5.3 presentation preference. Older saves keep their familiar expanded controls. */
    hudCollapsed?: boolean;
    story: { completed: number; suspended: V4Mission | null };
    mission: V4Mission | null;
    levels: Record<V4TrackId, number>;
    pets: Record<V4Pet, boolean>; companions: V4Pet[];
    flags: string[];
    rope: { state: V4RopeState; targetId: string | null; fixedNear: boolean; fixedFar: boolean };
    projects: V4Project[]; projectSerial: number;
    contracts: { serial: number; refreshSerial: number; completed: number; recent: string[] };
    rewards: { dayKey: string; completedToday: number; storyCoins: number; storyParts: number };
    supply: { unlocked: boolean; accruedMs: number; updatedAtMs: number };
    ads: { requests: V4AdRequest[]; serial: number; lifetimeMs: Record<string, number>; successes: Record<string, number>; voucherMs: number };
    decorations: { unlocked: string[]; placed: Array<{ slotId: string; decorationId: string; rotation: number }> };
    homeEvents: string[];
    migration: { source: 'new' | 'v3'; notes: string[]; legacyCompletedTasks: string[]; importedAtMs: number | null };
}
export interface V4Context {
    position: V4Point; vehiclePosition?: V4Point; driving?: boolean;
    ropeState?: V4RopeState; ropeTargetId?: string | null; grip?: number; blocked?: boolean;
}
export interface V4Event {
    type: 'stepComplete' | 'missionComplete' | 'reward' | 'upgradeStarted' | 'upgradeCompleted' | 'upgradePaused' | 'upgradeCancelled' | 'adSettled' | 'supplyCollected' | 'notice';
    message: string; id?: string; coins?: number; parts?: number; trackId?: V4TrackId; level?: number;
}
export interface V4Result { state: V4State; ok: boolean; message: string; events: V4Event[] }
export interface V4Objective {
    mission: V4Mission; definition: V4MissionDefinition; step: V4Step;
    target: NonNullable<ReturnType<typeof getV4Target>>; progress: string;
}
export interface V4UpgradeQuote {
    ok: boolean; reason: string; trackId: V4TrackId; fromLevel: number; toLevel: number;
    coins: number; parts: number; durationMs: number; levelCap: number; runningCount: number;
}
export interface V4AdQuote { ok: boolean; reason: string; projectId: string; quoteMs: number; remainingMs: number; dailyRemaining: number; lifetimeRemainingMs: number }
export type V4Action =
    | { type: 'travel.save'; snapshot: V4SpatialSnapshot }
    | { type: 'mission'; verb: string; targetId: string }
    | { type: 'upgrade.start'; trackId: V4TrackId }
    | { type: 'upgrade.pause' | 'upgrade.resume' | 'upgrade.cancel' | 'upgrade.finish'; projectId: string }
    | { type: 'ad.request'; projectId: string }
    | { type: 'ad.settle'; requestId: string; completed: boolean }
    | { type: 'ad.cancel'; requestId: string }
    | { type: 'voucher.use'; projectId: string; amountMs?: number }
    | { type: 'companion.set'; companions: V4Pet[] }
    | { type: 'contract.accept'; contractId: string }
    | { type: 'contract.cancel' | 'contract.refresh' | 'supply.collect' }
    | { type: 'decoration.unlock'; decorationId: string }
    | { type: 'decoration.place'; decorationId: string; slotId: string; rotation?: number }
    | { type: 'decoration.rotate'; slotId: string; rotation?: number }
    | { type: 'decoration.store'; slotId: string };

const PETS: V4Pet[] = ['rabbit', 'monkey', 'penguin'];
const TRACK_IDS = WORLD_V4_TRACKS.map(t => t.id);
const DAY_MS = 86_400_000;
const SUPPLY_INTERVAL_MS = 24 * V4_MINUTE_MS;
const finiteInt = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const record = (v: unknown): v is Record<string, any> => v !== null && typeof v === 'object' && !Array.isArray(v);
const validPoint = (v: unknown): v is V4Point => record(v) && typeof v.x === 'number' && Number.isFinite(v.x) && typeof v.z === 'number' && Number.isFinite(v.z);
const clock = (now: number): number => Number.isFinite(now) ? Math.max(0, Math.min(253_402_271_999_999, Math.floor(now))) : 0;
const has = (state: V4State, flag: string): boolean => state.flags.includes(flag);
function addFlag(state: V4State, flag: string): void { if (!has(state, flag)) state.flags.push(flag); }
function activeProject(state: V4State, trackId: V4TrackId): V4Project | undefined { return state.projects.find(p => p.trackId === trackId && (p.status === 'running' || p.status === 'paused')); }
function pendingAd(state: V4State): V4AdRequest | undefined { return state.ads.requests.find(r => r.status === 'pending'); }
const allowanceKey = (trackId: V4TrackId, toLevel: number): string => `${trackId}:${toLevel}`;
export function getV4DayKey(nowMs: number): string { return new Date(clock(nowMs) + 8 * 60 * V4_MINUTE_MS).toISOString().slice(0, 10); }
export function formatV4Duration(ms: number): string {
    if (!Number.isFinite(ms) || ms <= 0) return '0秒';
    const total = Math.floor(ms / 1000); if (total === 0) return '不足1秒';
    const hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60, seconds = total % 60;
    return `${hours ? `${hours}小时` : ''}${minutes ? `${minutes}分` : ''}${seconds ? `${seconds}秒` : ''}`;
}

export function cloneV4State(state: V4State): V4State { return JSON.parse(JSON.stringify(state)) as V4State; }
export function getV4LevelCap(state: V4State): number { return state.story.completed >= 24 ? 10 : state.story.completed >= 16 ? 8 : state.story.completed >= 8 ? 6 : state.story.completed >= 1 ? 4 : 1; }
export function getV4CompanionCapacity(state: V4State): number { return state.story.completed >= 14 ? 2 : 1; }
export function getV4ProjectRemaining(project: V4Project): number { return Math.max(0, project.originalDurationMs - project.naturalElapsedMs - project.acceleratedMs - project.freeFinishedMs); }
export function getV4Capabilities(state: V4State): V4Capabilities {
    const w = state.levels.winch - 1, t = state.levels.tyres - 1, c = state.levels.cabin - 1;
    return {
        winchRange: [8, 8.5, 9, 10, 10.5, 11, 12, 12.5, 13, 14][w],
        pullForce: [1, 1.03, 1.06, 1.10, 1.13, 1.16, 1.20, 1.23, 1.26, 1.30][w],
        grip: [1, 1.03, 1.06, 1.10, 1.14, 1.18, 1.23, 1.28, 1.33, 1.38][t],
        seats: [2, 2, 2, 3, 3, 3, 4, 4, 4, 4][c],
        toolSlots: [0, 1, 1, 1, 2, 2, 2, 3, 3, 3][c],
        cooling: has(state, 'basic-cooling'), sideDoor: c >= 2, ramp: c >= 5, dualPassengerTypes: c >= 8,
        levels: { ...state.levels },
    };
}
function makeMission(state: V4State, definition: V4MissionDefinition, kind: V4Mission['kind'], nowMs: number, serial = 0): V4Mission {
    return { kind, definitionId: definition.id, instanceId: kind === 'story' ? `story:${definition.id}` : `contract:${serial}:${definition.id}`, stepIndex: 0, startedAtMs: nowMs, capabilities: getV4Capabilities(state), cargo: { normalPassengers: 0, coldPassengers: 0, packages: 0 } };
}
export function createV4State(nowMs: number = Date.now()): V4State {
    const now = clock(nowMs);
    const state: V4State = {
        version: 4, rulesVersion: WORLD_V4_RULES_VERSION, createdAtMs: now, lastNowMs: now, spatial: null, coins: 180, parts: 30,
        story: { completed: 0, suspended: null }, mission: null,
        levels: { winch: 1, tyres: 1, cabin: 1, rabbit_home: 1, monkey_home: 1, penguin_home: 1 },
        pets: { rabbit: false, monkey: false, penguin: false }, companions: [], flags: [],
        rope: { state: 'unattached', targetId: null, fixedNear: false, fixedFar: false },
        projects: [], projectSerial: 0, contracts: { serial: 0, refreshSerial: 0, completed: 0, recent: [] },
        rewards: { dayKey: getV4DayKey(now), completedToday: 0, storyCoins: 0, storyParts: 0 },
        supply: { unlocked: false, accruedMs: 0, updatedAtMs: now },
        ads: { requests: [], serial: 0, lifetimeMs: {}, successes: {}, voucherMs: 0 },
        decorations: { unlocked: [], placed: [] }, homeEvents: [],
        migration: { source: 'new', notes: [], legacyCompletedTasks: [], importedAtMs: null },
    };
    state.mission = makeMission(state, WORLD_V4_STORY[0], 'story', now);
    return state;
}
function missionDefinition(mission: V4Mission | null): V4MissionDefinition | undefined {
    if (!mission) return undefined;
    return (mission.kind === 'story' ? WORLD_V4_STORY : WORLD_V4_CONTRACTS).find(m => m.id === mission.definitionId);
}
export function getV4Objective(state: V4State): V4Objective | null {
    const mission = state.mission; const definition = missionDefinition(mission);
    if (!mission || !definition) return null;
    const step = definition.steps[mission.stepIndex]; if (!step) return null;
    const target = getV4Target(step.targetId); if (!target) return null;
    return { mission, definition, step, target, progress: `${mission.stepIndex + 1}/${definition.steps.length}` };
}
function finishProject(state: V4State, project: V4Project, events: V4Event[]): void {
    if (project.status === 'completed' || project.status === 'cancelled') return;
    project.status = 'completed';
    state.levels[project.trackId] = Math.max(state.levels[project.trackId], project.toLevel);
    if (project.trackId.endsWith('_home') && (project.toLevel === 4 || project.toLevel === 7)) {
        const eventId = `${project.trackId}:${project.toLevel}`;
        if (!state.homeEvents.includes(eventId)) state.homeEvents.push(eventId);
    }
    events.push({ type: 'upgradeCompleted', id: project.id, trackId: project.trackId, level: project.toLevel, message: `${WORLD_V4_TRACKS.find(t => t.id === project.trackId)!.name}已升至 Lv.${project.toLevel}` });
}
function tickMutable(state: V4State, nowMs: number, events: V4Event[]): void {
    const now = Math.max(state.lastNowMs, clock(nowMs));
    for (const project of state.projects) {
        if (project.status !== 'running') continue;
        const elapsed = Math.max(0, now - project.updatedAtMs);
        project.naturalElapsedMs = Math.min(project.originalDurationMs - project.acceleratedMs - project.freeFinishedMs, project.naturalElapsedMs + elapsed);
        project.updatedAtMs = now;
        if (getV4ProjectRemaining(project) === 0) finishProject(state, project, events);
    }
    if (state.supply.unlocked) state.supply.accruedMs = Math.min(DAY_MS, state.supply.accruedMs + Math.max(0, now - state.supply.updatedAtMs));
    state.supply.updatedAtMs = now;
    state.lastNowMs = now;
    const today = getV4DayKey(now);
    if (state.rewards.dayKey !== today) { state.rewards.dayKey = today; state.rewards.completedToday = 0; }
}
export function advanceV4Time(input: V4State, nowMs: number): V4Result {
    const state = cloneV4State(input); const events: V4Event[] = [];
    tickMutable(state, nowMs, events);
    return { state, ok: true, message: '', events };
}
function trackUnlocked(state: V4State, id: V4TrackId): boolean {
    const track = WORLD_V4_TRACKS.find(t => t.id === id);
    if (!track) return false;
    if (state.story.completed >= track.unlockStory) return true;
    if (state.migration.source !== 'v3') return false;
    if (id.endsWith('_home')) return state.pets[id.replace('_home', '') as V4Pet];
    return has(state, `basic-${id}`);
}
function upgradeQuoteAt(state: V4State, trackId: V4TrackId): V4UpgradeQuote {
    const fromLevel = state.levels[trackId] || 1, toLevel = fromLevel + 1;
    const tier = WORLD_V4_TIERS.find(t => t.toLevel === toLevel);
    const runningCount = state.projects.filter(p => p.status === 'running').length;
    const q: V4UpgradeQuote = { ok: false, reason: '', trackId, fromLevel, toLevel, coins: tier?.coins || 0, parts: tier?.parts || 0, durationMs: tier?.durationMs || 0, levelCap: getV4LevelCap(state), runningCount };
    if (!TRACK_IDS.includes(trackId)) q.reason = '没有找到这项成长。';
    else if (!trackUnlocked(state, trackId)) q.reason = '先完成对应救援，基础功能会免费开放。';
    else if (!tier) q.reason = '已经达到 Lv.10。';
    else if (activeProject(state, trackId)) q.reason = '这条成长线已有施工项目，可继续、暂停或取消。';
    else if (toLevel > q.levelCap) q.reason = `继续主线后开放下一阶段；当前上限 Lv.${q.levelCap}。`;
    else if (state.coins < q.coins || state.parts < q.parts) q.reason = '材料不足，救援任务和营地补给都能补充。';
    else if (q.durationMs > 0 && runningCount >= V4_CONSTRUCTION_SLOTS) q.reason = '三个免费施工位已满；可以暂停一个项目腾出位置。';
    else { q.ok = true; q.reason = q.durationMs === 0 ? '立即升级，不占施工位。' : '可施工；救援期间也会继续计时。'; }
    return q;
}
export function getV4UpgradeQuote(input: V4State, trackId: V4TrackId, nowMs: number = input.lastNowMs): V4UpgradeQuote { return upgradeQuoteAt(advanceV4Time(input, nowMs).state, trackId); }
function adQuoteAt(state: V4State, projectId: string): V4AdQuote {
    const project = state.projects.find(p => p.id === projectId);
    const dayKey = getV4DayKey(state.lastNowMs), successful = state.ads.successes[dayKey] || 0;
    const reserved = state.ads.requests.filter(r => r.status === 'pending' && r.dayKey === dayKey).length;
    const remaining = project ? getV4ProjectRemaining(project) : 0;
    const allowance = project ? Math.max(0, Math.floor(project.originalDurationMs * 0.5) - (state.ads.lifetimeMs[allowanceKey(project.trackId, project.toLevel)] || 0)) : 0;
    const quote = project ? Math.floor(Math.min(project.originalDurationMs * 0.25, 6 * 60 * V4_MINUTE_MS, remaining, allowance)) : 0;
    const q: V4AdQuote = { ok: false, reason: '', projectId, quoteMs: quote, remainingMs: remaining, dailyRemaining: Math.max(0, 8 - successful - reserved), lifetimeRemainingMs: allowance };
    if (!project || project.status !== 'running') q.reason = '请选择正在施工的项目。';
    else if (state.story.completed < 8) q.reason = '第一章不开放施工广告。';
    else if (pendingAd(state)) q.reason = '已有一个视频请求正在处理。';
    else if (project.originalDurationMs < 60 * V4_MINUTE_MS) q.reason = '短工程自然完成，不提供广告。';
    else if (remaining <= V4_MINUTE_MS) q.reason = '最后一分钟可以免费完成。';
    else if (allowance < V4_MINUTE_MS) q.reason = '这个目标等级已达到累计加速额度。';
    else if (quote < V4_MINUTE_MS) q.reason = '可兑现减时不足一分钟。';
    else if (q.dailyRemaining <= 0) q.reason = '今天的八次成功观看额度已用完。';
    else { q.ok = true; q.reason = `完整观看可减少${formatV4Duration(quote)}。`; }
    return q;
}
/** This is a mathematical quote only. UI must additionally require a real, enabled provider/ad unit. */
export function getV4AdQuote(input: V4State, projectId: string, nowMs: number = input.lastNowMs): V4AdQuote { return adQuoteAt(advanceV4Time(input, nowMs).state, projectId); }
function eligibleContracts(state: V4State, region?: V4Region): V4MissionDefinition[] {
    return WORLD_V4_CONTRACTS.filter(d => (!region || d.region === region) && state.story.completed >= (d.unlockStory || 0) && (d.requiredPets || []).every(p => state.pets[p]));
}
export function getV4ContractCandidates(state: V4State, region?: V4Region): V4MissionDefinition[] {
    const eligible = eligibleContracts(state, region);
    const fresh = eligible.filter(d => !state.contracts.recent.slice(-5).includes(d.id));
    const choices = fresh.length >= Math.min(3, eligible.length) ? fresh : eligible;
    if (!choices.length) return [];
    const offset = (state.contracts.refreshSerial * 7 + state.contracts.completed * 3) % choices.length;
    return [...choices.slice(offset), ...choices.slice(0, offset)].slice(0, 3);
}
function awardMission(state: V4State, definition: V4MissionDefinition, mission: V4Mission, events: V4Event[]): void {
    let coins = definition.coins, parts = definition.parts;
    if (mission.kind === 'story') {
        const number = definition.number!;
        coins += 60; parts += 8;
        if (number % 8 === 0) { coins += 200; parts += 24; }
        state.rewards.storyCoins += coins; state.rewards.storyParts += parts;
        state.story.completed = number;
        if (number === 1) state.pets.rabbit = true;
        if (number === 2) state.pets.monkey = true;
        if (number === 18) state.pets.penguin = true;
        if (number === 3 && !state.supply.unlocked) { state.supply.unlocked = true; state.supply.updatedAtMs = state.lastNowMs; state.supply.accruedMs = 0; }
        if (!state.companions.length) state.companions = PETS.filter(p => state.pets[p]).slice(0, 1);
    } else {
        state.contracts.completed += 1;
        state.contracts.recent = [...state.contracts.recent, definition.id].slice(-5);
    }
    if (state.rewards.completedToday < 3) { coins += 40; parts += 6; }
    state.rewards.completedToday += 1;
    state.coins += coins; state.parts += parts;
    state.rope = { state: 'unattached', targetId: null, fixedNear: false, fixedFar: false };
    events.push({ type: 'missionComplete', id: mission.instanceId, message: `${definition.title}，救援完成！`, coins, parts });
    events.push({ type: 'reward', id: mission.instanceId, message: `获得 ${coins} 金币、${parts} 零件`, coins, parts });
    if (mission.kind === 'contract') {
        state.mission = state.story.suspended;
        state.story.suspended = null;
    } else {
        state.mission = state.story.completed < WORLD_V4_STORY.length ? makeMission(state, WORLD_V4_STORY[state.story.completed], 'story', state.lastNowMs) : null;
    }
}
function distance(a: V4Point, b: V4Point): number { return Math.hypot(a.x - b.x, a.z - b.z); }
function executeMission(state: V4State, action: Extract<V4Action, { type: 'mission' }>, context: V4Context, events: V4Event[]): string | null {
    const objective = getV4Objective(state);
    if (!objective) return '当前没有待执行的救援步骤。';
    const { step, definition, mission } = objective;
    const alternate = step.alternatives?.find(a => a.targetId === action.targetId && a.verb === action.verb);
    if (!alternate && (action.targetId !== step.targetId || action.verb !== step.verb)) return '先完成任务卡中当前这一步。';
    if (!validPoint(context?.position)) return '没有收到有效的世界位置，请重新靠近工作点。';
    const target = getV4Target(action.targetId)!;
    if (!target || distance(context.position, target.position) > step.radius) return '再靠近一些，抵达指定工作点。';
    if (step.driving === false && context.driving) return '先停车，再进行安全操作。';
    if (state.rope.state === 'loadlocked' && context.driving) return '绞盘正在承重，先固定负载才能开车。';
    if (step.companion && (!state.pets[step.companion] || !state.companions.includes(step.companion))) return `这一步需要${step.companion === 'rabbit' ? '兔子' : step.companion === 'monkey' ? '猴子' : '企鹅'}伙伴同行；可以在安全停车时切换。`;
    if (step.requiresFlags?.some(f => !has(state, f))) return '前置工作还没有完成，请检查任务提示。';
    if (step.cooling && !has(state, 'basic-cooling')) return '先在车库接好任务提供的基础温控设备。';
    if (step.rope && state.rope.state !== step.rope) return step.rope === 'loadlocked' ? '先让绞盘稳定承重。' : step.rope === 'slack' ? '先挂好绳索，再开到工作位。' : '先安全收好当前绳索。';
    if (context.ropeState && context.ropeState !== state.rope.state) return '绞盘表现与规则状态正在同步，请稍后重试。';
    if (action.verb === 'attach') {
        const vehicle = context.vehiclePosition || context.position;
        if (!validPoint(vehicle) || distance(vehicle, target.position) > mission.capabilities.winchRange) return '车辆离负载太远，先把车开近再挂绳。';
        if (context.blocked) return '绳索路径被遮挡，请换一个接近方向。';
        state.rope = { state: 'slack', targetId: step.ropeTargetId || action.targetId, fixedNear: false, fixedFar: false };
    }
    if (action.verb === 'pull') {
        const vehicle = context.vehiclePosition || context.position;
        const loadTarget = getV4Target(step.ropeTargetId || state.rope.targetId || '');
        if (!validPoint(vehicle) || !loadTarget || state.rope.targetId !== loadTarget.id) return '请确认绳索连接的是本次负载。';
        if (distance(vehicle, target.position) > step.radius) return '把车辆停到指定硬地工作位，人走过去不能代替车辆牵引。';
        const range = mission.capabilities.winchRange;
        const loadDistance = distance(vehicle, loadTarget.position);
        if (loadDistance > range || loadDistance < 2.0) return `调整停车距离，让绳长处于 2–${range} 米内。`;
        if (context.blocked) return '绳索被场景阻挡，调整角度后再拉。';
        const grip = context.grip === undefined ? mission.capabilities.grip : Math.min(context.grip, mission.capabilities.grip);
        if (!Number.isFinite(grip) || grip < (step.minGrip || 1) || target.surface !== 'hard') return '这里抓地不稳，换到可见的硬地工作位。';
        const desired = { x: target.position.x - loadTarget.position.x, z: target.position.z - loadTarget.position.z };
        const actual = { x: vehicle.x - loadTarget.position.x, z: vehicle.z - loadTarget.position.z };
        const alignment = (desired.x * actual.x + desired.z * actual.z) / (Math.hypot(desired.x, desired.z) * loadDistance);
        if (alignment < 0.75) return '牵引方向偏离安全锚点，请调整车辆角度。';
        state.rope.state = 'loadlocked';
    }
    if (action.verb === 'fix-near') state.rope.fixedNear = true;
    if (action.verb === 'fix-far' || step.effects?.includes('cove-pin-far')) state.rope.fixedFar = true;
    if (action.verb === 'secure') {
        if (state.rope.targetId === 'cove-bridge' && (!state.rope.fixedNear || !state.rope.fixedFar)) return '两岸固定销都锁好后，才能解除承重。';
        state.rope = { state: 'unattached', targetId: null, fixedNear: false, fixedFar: false };
    }
    if (action.verb === 'load' || action.verb === 'unload') {
        const vehicle = context.vehiclePosition || context.position;
        if (!validPoint(vehicle) || distance(vehicle, target.position) > step.radius + 1) return '请把车辆开到接送工作位，再装卸乘客或物资。';
        if (state.rope.state !== 'unattached') return '先解除绞盘承重并收绳，再进行接送。';
        if (action.verb === 'unload') mission.cargo = { normalPassengers: 0, coldPassengers: 0, packages: 0 };
        else if (target.kind === 'animal') {
            const count = 2; // One family group is two passenger seats; companions are separate.
            const cold = step.cooling === true;
            if (mission.cargo.normalPassengers + mission.cargo.coldPassengers + count > mission.capabilities.seats) return '座位不够，先把车上的乘客送到安全接待点。';
            if (!mission.capabilities.dualPassengerTypes && (cold ? mission.cargo.normalPassengers : mission.cargo.coldPassengers) > 0) return '基础车厢分批接送普通和温控乘客；请先送达车上的一组。';
            if (cold) mission.cargo.coldPassengers += count; else mission.cargo.normalPassengers += count;
        } else {
            // Required rescue equipment travels on the free borrowed rack; no paid tool-slot gate.
            if (mission.cargo.packages >= 2 + mission.capabilities.toolSlots) return '货架已满，先把现有物资送到指定交接点。';
            mission.cargo.packages += 1;
        }
    }
    for (const flag of alternate?.effects || step.effects || []) addFlag(state, flag);
    if (has(state, 'basic-cooling')) mission.capabilities.cooling = true;
    mission.stepIndex = alternate?.nextStepId ? definition.steps.findIndex(s => s.id === alternate.nextStepId) : mission.stepIndex + 1;
    events.push({ type: 'stepComplete', id: step.id, message: alternate?.label || step.label });
    if (mission.stepIndex >= definition.steps.length) awardMission(state, definition, mission, events);
    return null;
}

export function reduceV4(input: V4State, action: V4Action, context: V4Context = { position: { x: 0, z: 22 } }, nowMs: number = input.lastNowMs): V4Result {
    const { state, events } = advanceV4Time(input, nowMs);
    const fail = (message: string): V4Result => ({ state, ok: false, message, events });
    const done = (message: string): V4Result => ({ state, ok: true, message, events });
    if (!action || typeof action.type !== 'string') return fail('没有收到有效操作。');
    if (action.type === 'travel.save') {
        if (!isV4SpatialSnapshot(action.snapshot)) return fail('当前位置无法安全保存，请停在地图内的有效工作点。');
        if (state.rope.state === 'loadlocked' && action.snapshot.driving) return fail('绞盘承重时必须停车，不能保存为驾驶状态。');
        state.spatial = { player: { ...action.snapshot.player }, vehicle: { ...action.snapshot.vehicle }, driving: action.snapshot.driving };
        return done('当前位置已记录。');
    }
    if (action.type === 'mission') {
        // Commit trusted physical context with the rule transition, so a newly locked rope
        // never briefly carries an obsolete driving snapshot into persistence.
        const snapshot = { player: context.position, vehicle: context.vehiclePosition, driving: context.driving === true };
        const error = executeMission(state, action, context, events);
        if (!error && isV4SpatialSnapshot(snapshot)) state.spatial = { player: { ...snapshot.player }, vehicle: { ...snapshot.vehicle }, driving: snapshot.driving };
        return error ? fail(error) : done(events.find(e => e.type === 'missionComplete')?.message || '这一步已完成。');
    }
    if (action.type === 'companion.set') {
        if (context.driving) return fail('先停车，再调整同行伙伴。');
        if (!Array.isArray(action.companions) || action.companions.length > getV4CompanionCapacity(state) || new Set(action.companions).size !== action.companions.length || action.companions.some(p => !PETS.includes(p) || !state.pets[p])) return fail(`当前可带 ${getV4CompanionCapacity(state)} 位已救援的伙伴。`);
        state.companions = [...action.companions];
        return done('同行伙伴已更新。');
    }
    if (action.type === 'upgrade.start') {
        const q = upgradeQuoteAt(state, action.trackId);
        if (!q.ok) return fail(q.reason);
        const reserve = canSpendLifeReserved(state.life, state, { coins:q.coins, parts:q.parts });
        if (reserve) return fail(reserve);
        state.coins -= q.coins; state.parts -= q.parts;
        const project: V4Project = { id: `project-${++state.projectSerial}`, trackId: action.trackId, fromLevel: q.fromLevel, toLevel: q.toLevel, status: 'running', startedAtMs: state.lastNowMs, updatedAtMs: state.lastNowMs, originalDurationMs: q.durationMs, naturalElapsedMs: 0, acceleratedMs: 0, freeFinishedMs: 0, coinsPaid: q.coins, partsPaid: q.parts, rulesVersion: WORLD_V4_RULES_VERSION };
        state.projects.push(project);
        events.push({ type: 'upgradeStarted', id: project.id, trackId: project.trackId, level: project.toLevel, message: q.durationMs ? '项目已开工，离线也会继续施工。' : '项目已立即完成。' });
        if (q.durationMs === 0) finishProject(state, project, events);
        return done(q.durationMs ? '施工已开始，可以继续救援。' : '升级完成。');
    }
    if (action.type === 'upgrade.pause' || action.type === 'upgrade.resume' || action.type === 'upgrade.cancel' || action.type === 'upgrade.finish') {
        const project = state.projects.find(p => p.id === action.projectId);
        if (!project || project.status === 'completed' || project.status === 'cancelled') return fail('这个项目已经结束。');
        if (pendingAd(state)?.projectId === project.id) return fail('视频结果尚未处理，暂时不能修改这个项目。');
        if (action.type === 'upgrade.pause') {
            if (project.status !== 'running') return fail('项目已经暂停。');
            project.status = 'paused'; project.updatedAtMs = state.lastNowMs;
            events.push({ type: 'upgradePaused', id: project.id, message: '已暂停并释放施工位，保留已用时间。' });
            return done('项目已暂停。');
        }
        if (action.type === 'upgrade.resume') {
            if (project.status !== 'paused') return fail('项目正在施工。');
            if (state.projects.filter(p => p.status === 'running').length >= 3) return fail('三个免费施工位已满。');
            project.status = 'running'; project.updatedAtMs = state.lastNowMs;
            return done('项目继续施工。');
        }
        if (action.type === 'upgrade.cancel') {
            project.status = 'cancelled'; project.updatedAtMs = state.lastNowMs;
            state.coins += project.coinsPaid; state.parts += project.partsPaid;
            events.push({ type: 'upgradeCancelled', id: project.id, coins: project.coinsPaid, parts: project.partsPaid, message: '已退回全部材料，已消耗的时间与广告额度不会恢复。' });
            return done('已取消并全额退回材料。');
        }
        const remaining = getV4ProjectRemaining(project);
        if (remaining > V4_MINUTE_MS) return fail('剩余一分钟以内可以免费完成。');
        project.freeFinishedMs += remaining;
        finishProject(state, project, events);
        return done('最后一分钟已免费完成。');
    }
    if (action.type === 'ad.request') {
        const q = adQuoteAt(state, action.projectId); if (!q.ok) return fail(q.reason);
        const project = state.projects.find(p => p.id === action.projectId)!;
        const request: V4AdRequest = { id: `video-${++state.ads.serial}`, projectId: project.id, trackId: project.trackId, toLevel: project.toLevel, quoteMs: q.quoteMs, requestedAtMs: state.lastNowMs, dayKey: getV4DayKey(state.lastNowMs), rulesVersion: WORLD_V4_RULES_VERSION, status: 'pending', appliedMs: 0, voucherMs: 0 };
        state.ads.requests.push(request);
        return done(`已锁定 ${formatV4Duration(q.quoteMs)} 报价，等待有效完整观看结果。`);
    }
    if (action.type === 'ad.cancel' || action.type === 'ad.settle') {
        const request = state.ads.requests.find(r => r.id === action.requestId);
        if (!request || request.status !== 'pending') return fail('这个视频请求已经处理或已失效，不会重复发奖。');
        if (action.type === 'ad.cancel' || action.completed !== true) {
            request.status = action.type === 'ad.cancel' ? 'cancelled' : 'failed';
            return done('未发放广告奖励，施工与成功观看额度不受影响。');
        }
        const project = state.projects.find(p => p.id === request.projectId);
        if (!project || project.status === 'paused' || project.status === 'cancelled' || project.trackId !== request.trackId || project.toLevel !== request.toLevel || request.rulesVersion !== project.rulesVersion) {
            request.status = 'failed'; return fail('视频目标已经失效，未生成奖励或补发。');
        }
        const key = allowanceKey(request.trackId, request.toLevel);
        const available = Math.max(0, Math.floor(project.originalDurationMs * 0.5) - (state.ads.lifetimeMs[key] || 0));
        if (available < request.quoteMs) { request.status = 'failed'; return fail('锁定的累计额度不一致，未生成重复奖励。'); }
        const actual = project.status === 'running' ? Math.min(request.quoteMs, getV4ProjectRemaining(project)) : 0;
        const voucher = request.quoteMs - actual;
        project.acceleratedMs += actual;
        state.ads.lifetimeMs[key] = (state.ads.lifetimeMs[key] || 0) + request.quoteMs;
        state.ads.voucherMs += voucher;
        state.ads.successes[request.dayKey] = (state.ads.successes[request.dayKey] || 0) + 1;
        request.status = 'completed'; request.appliedMs = actual; request.voucherMs = voucher;
        if (project.status === 'running' && getV4ProjectRemaining(project) === 0) finishProject(state, project, events);
        const message = voucher > 0 ? `工程已兑现可用减时，另有 ${formatV4Duration(voucher)} 保存在加速余额中。` : `已减少 ${formatV4Duration(actual)} 施工时间。`;
        events.push({ type: 'adSettled', id: request.id, message });
        return done(message);
    }
    if (action.type === 'voucher.use') {
        const project = state.projects.find(p => p.id === action.projectId);
        if (!project || project.status !== 'running' || project.originalDurationMs < 60 * V4_MINUTE_MS) return fail('加速余额只用于原工期至少一小时的在建项目。');
        if (pendingAd(state)?.projectId === project.id) return fail('先等待这个项目的视频请求处理完成。');
        const remaining = getV4ProjectRemaining(project);
        if (remaining <= V4_MINUTE_MS) return fail('最后一分钟直接免费完成，不消耗加速余额。');
        const key = allowanceKey(project.trackId, project.toLevel);
        const available = Math.max(0, Math.floor(project.originalDurationMs * 0.5) - (state.ads.lifetimeMs[key] || 0));
        const requested = action.amountMs === undefined ? state.ads.voucherMs : action.amountMs;
        if (!finiteInt(requested, 1)) return fail('请输入有效的加速时间。');
        const actual = Math.min(requested, state.ads.voucherMs, available, remaining);
        if (actual <= 0) return fail('没有可用余额，或目标项目已达到累计加速上限。');
        state.ads.voucherMs -= actual; state.ads.lifetimeMs[key] = (state.ads.lifetimeMs[key] || 0) + actual;
        project.acceleratedMs += actual;
        if (getV4ProjectRemaining(project) === 0) finishProject(state, project, events);
        return done(`已使用 ${formatV4Duration(actual)} 加速余额。`);
    }
    if (action.type === 'contract.refresh') { state.contracts.refreshSerial += 1; return done('救援委托已免费刷新。'); }
    if (action.type === 'contract.accept') {
        if (state.mission?.kind === 'contract') return fail('先完成或取消当前委托。');
        if (state.rope.state !== 'unattached') return fail('先安全固定当前负载、收好绳索。');
        const definition = eligibleContracts(state).find(d => d.id === action.contractId);
        if (!definition) return fail('这份委托的区域或基础伙伴还没有开放。');
        state.story.suspended = state.mission;
        state.contracts.serial += 1;
        state.mission = makeMission(state, definition, 'contract', state.lastNowMs, state.contracts.serial);
        return done('已接取委托，主线进度保留。');
    }
    if (action.type === 'contract.cancel') {
        if (state.mission?.kind !== 'contract') return fail('当前没有进行中的委托。');
        if (state.rope.state !== 'unattached') return fail('先把当前负载固定安全，再退出委托。');
        state.mission = state.story.suspended; state.story.suspended = null;
        return done('委托已取消，没有扣除材料。');
    }
    if (action.type === 'supply.collect') {
        if (!state.supply.unlocked) return fail('完成风铃小桥后，营地补给开始运转。');
        const count = Math.floor(state.supply.accruedMs / SUPPLY_INTERVAL_MS);
        if (!count) return fail('补给还在路上，每24分钟到一份。');
        state.supply.accruedMs -= count * SUPPLY_INTERVAL_MS;
        state.coins += count * 8; state.parts += count;
        events.push({ type: 'supplyCollected', coins: count * 8, parts: count, message: `收到 ${count * 8} 金币、${count} 零件，未满周期的时间已保留。` });
        return done('营地补给已收下。');
    }
    if (action.type === 'decoration.unlock') {
        const item = WORLD_V4_DECORATIONS.find(d => d.id === action.decorationId);
        if (!item) return fail('没有找到这种装饰。');
        if (state.decorations.unlocked.includes(item.id)) return fail('这种装饰已经解锁，摆放与搬动免费。');
        if (state.coins < item.coins) return fail('金币不足，可先做救援委托。');
        const reserve = canSpendLifeReserved(state.life, state, { coins:item.coins });
        if (reserve) return fail(reserve);
        state.coins -= item.coins; state.decorations.unlocked.push(item.id);
        return done(`${item.name}已解锁，可免费摆放。`);
    }
    if (action.type === 'decoration.place') {
        if (!state.decorations.unlocked.includes(action.decorationId)) return fail('先解锁这种装饰。');
        if (!WORLD_V4_DECOR_SLOTS.some(s => s.id === action.slotId)) return fail('请选择允许建设的装饰位。');
        if (state.decorations.placed.some(d => d.slotId === action.slotId)) return fail('这里已有装饰，可以先收纳。');
        const rotation = action.rotation ?? 0;
        if (!finiteInt(rotation) || rotation % 90 !== 0) return fail('装饰按90度旋转。');
        state.decorations.placed.push({ slotId: action.slotId, decorationId: action.decorationId, rotation: rotation % 360 });
        return done('装饰已摆好。');
    }
    if (action.type === 'decoration.rotate' || action.type === 'decoration.store') {
        const index = state.decorations.placed.findIndex(d => d.slotId === action.slotId);
        if (index < 0) return fail('这里还没有装饰。');
        if (action.type === 'decoration.store') { state.decorations.placed.splice(index, 1); return done('装饰已收纳，重新摆放免费。'); }
        const rotation = action.rotation ?? (state.decorations.placed[index].rotation + 90);
        if (!finiteInt(rotation) || rotation % 90 !== 0) return fail('装饰按90度旋转。');
        state.decorations.placed[index].rotation = rotation % 360;
        return done('装饰已转向。');
    }
    return fail('暂不支持这个操作。');
}

export interface V4LegacyWorld {
    coins: number; parts: number; completedTasks: string[];
    pets: Record<V4Pet, boolean>; modules: { winch: number; tires: number; cooler: number };
    buildings: Record<string, number>; companion: V4Pet | null; blueprints?: string[];
}
/** Storage validates the complete original V3 structure before calling this explicit conservative migration. */
export function migrateV3ToV4(legacy: V4LegacyWorld, nowMs: number): V4State {
    const state = createV4State(nowMs);
    state.coins = legacy.coins; state.parts = legacy.parts;
    state.pets = { rabbit: legacy.pets.rabbit, monkey: legacy.pets.monkey, penguin: legacy.pets.penguin };
    state.companions = legacy.companion && state.pets[legacy.companion] ? [legacy.companion] : PETS.filter(p => state.pets[p]).slice(0, 1);
    if (legacy.modules.winch) addFlag(state, 'basic-winch');
    if (legacy.modules.tires) addFlag(state, 'basic-tyres');
    if (legacy.modules.cooler) addFlag(state, 'basic-cooling');
    if (legacy.completedTasks.includes('meet-rabbit')) addFlag(state, 'basic-cabin');
    for (const pet of PETS) if (legacy.pets[pet] || legacy.buildings[`${pet}-home`]) addFlag(state, `${pet}-home-ready`);
    if (legacy.completedTasks.includes('clear-fallen-tree')) addFlag(state, 'forest-log-cleared');
    if (legacy.completedTasks.includes('repair-bridge')) addFlag(state, 'cove-bridge-fixed');
    if (legacy.completedTasks.includes('reach-outpost')) addFlag(state, 'canopy-station-lit');
    for (const blueprint of legacy.blueprints || []) addFlag(state, `legacy-blueprint-${blueprint}`);
    state.migration = { source: 'v3', importedAtMs: state.lastNowMs, legacyCompletedTasks: [...legacy.completedTasks], notes: [
        '已原值保留旧世界金币、零件、已救伙伴及对应免费基础功能。',
        '旧升级与新六条十级成长并非同一数值体系，新成长从一级开始；没有折算或抹除旧存档。',
        '24件多步救援为新任务，从第一件开始；旧世界完成记录保留在迁移报告中。',
        '旧120关挑战原档与旧世界原档保持原文，V4进度写入独立键；未重复发放新档180金币。',
        `旧建设等级记录：兔屋${legacy.buildings['rabbit-home'] || 0}、猴屋${legacy.buildings['monkey-home'] || 0}、企鹅屋${legacy.buildings['penguin-home'] || 0}、桥${legacy.buildings.bridge || 0}。`,
    ] };
    state.mission = makeMission(state, WORLD_V4_STORY[0], 'story', state.lastNowMs);
    return state;
}

export function isV4SpatialSnapshot(value: unknown): value is V4SpatialSnapshot {
    if (!record(value) || !validPoint(value.player) || !validPoint(value.vehicle) || typeof value.driving !== 'boolean') return false;
    for (const p of [value.player, value.vehicle]) if (p.x < -140 || p.x > 140 || p.z < -190 || p.z > 110) return false;
    if (value.driving && distance(value.player, value.vehicle) > 0.25) return false;
    return true;
}
/** Legacy V4 had no atomic position. Rewind only the current rope substep, never story rewards/resources. */
export function recoverV4MissingSpatial(input: V4State): V4State {
    const state = cloneV4State(input);
    if (state.spatial !== undefined && state.spatial !== null || state.rope.state === 'unattached') return state;
    const definition = missionDefinition(state.mission);
    if (state.mission && definition) {
        let checkpoint = 0;
        for (let i = 0; i < state.mission.stepIndex; i++) if (definition.steps[i].verb === 'attach') checkpoint = i;
        state.mission.stepIndex = checkpoint;
    }
    if (state.rope.targetId === 'cove-bridge') state.flags = state.flags.filter(f => f !== 'cove-pin-near' && f !== 'cove-pin-far');
    state.rope = { state: 'unattached', targetId: null, fixedNear: false, fixedFar: false };
    state.spatial = null;
    return state;
}

function validStringList(value: unknown, max = 20_000): value is string[] {
    return Array.isArray(value) && value.length <= max && value.every(v => typeof v === 'string' && v.length > 0 && v.length <= 240) && new Set(value).size === value.length;
}
function validCapabilities(value: unknown): value is V4Capabilities {
    if (!record(value) || !record(value.levels) || !TRACK_IDS.every(id => finiteInt(value.levels[id], 1, 10))) return false;
    if (!['cooling', 'sideDoor', 'ramp', 'dualPassengerTypes'].every(k => typeof value[k] === 'boolean')) return false;
    const fake = { levels: value.levels, flags: value.cooling ? ['basic-cooling'] : [] } as V4State;
    const expected = getV4Capabilities(fake);
    return ['winchRange', 'pullForce', 'grip', 'seats', 'toolSlots', 'sideDoor', 'ramp', 'dualPassengerTypes'].every(k => value[k] === expected[k as keyof V4Capabilities]);
}
/** Strict versioned validation guards saves; this is local consistency checking, not server anti-cheat. */
export function isV4State(value: unknown): value is V4State {
    try {
        if (!record(value) || value.version !== 4 || value.rulesVersion !== WORLD_V4_RULES_VERSION) return false;
        // Reject cycles/non-serializable user additions before any cloning or storage can lose them silently.
        const json = JSON.stringify(value); if (typeof json !== 'string') return false;
        if (value.life !== undefined && !isLifeState(value.life)) return false;
        if (value.activity !== undefined && !['life', 'rescue'].includes(value.activity)) return false;
        if (value.cameraLocked !== undefined && typeof value.cameraLocked !== 'boolean') return false;
        if (value.quality !== undefined && !['auto','smooth','fine'].includes(value.quality)) return false;
        if (value.cameraPose !== undefined && (!value.cameraPose || typeof value.cameraPose !== 'object'
            || ![value.cameraPose.yaw,value.cameraPose.pitch,value.cameraPose.zoom].every(Number.isFinite)
            || typeof value.cameraPose.locked !== 'boolean' || value.cameraPose.pitch < 20 || value.cameraPose.pitch > 75
            || value.cameraPose.zoom <= 0 || value.cameraPose.zoom > 4)) return false;
        if (value.storyHints !== undefined && typeof value.storyHints !== 'boolean') return false;
        if (value.hudCollapsed !== undefined && typeof value.hudCollapsed !== 'boolean') return false;
        if (value.spatial !== undefined && value.spatial !== null && !isV4SpatialSnapshot(value.spatial)) return false;
        if (value.rope?.state === 'loadlocked' && value.spatial?.driving === true) return false;
        if (!finiteInt(value.createdAtMs, 0, 253_402_271_999_999) || !finiteInt(value.lastNowMs, value.createdAtMs, 253_402_271_999_999) || !finiteInt(value.coins) || !finiteInt(value.parts)) return false;
        if (!record(value.story) || !finiteInt(value.story.completed, 0, 24)) return false;
        if (!record(value.levels) || !TRACK_IDS.every(id => finiteInt(value.levels[id], 1, getV4LevelCap(value as V4State)))) return false;
        if (!record(value.pets) || !PETS.every(p => typeof value.pets[p] === 'boolean') || !validStringList(value.companions, 2) || value.companions.length > getV4CompanionCapacity(value as V4State) || value.companions.some(p => !PETS.includes(p as V4Pet) || !value.pets[p])) return false;
        if (!validStringList(value.flags) || !record(value.rope) || !['unattached', 'slack', 'pulling', 'loadlocked'].includes(value.rope.state) || typeof value.rope.fixedNear !== 'boolean' || typeof value.rope.fixedFar !== 'boolean') return false;
        if (value.rope.state === 'unattached') { if (value.rope.targetId !== null || value.rope.fixedNear || value.rope.fixedFar) return false; }
        else if (typeof value.rope.targetId !== 'string' || !getV4Target(value.rope.targetId)) return false;
        if (!record(value.migration) || !['new', 'v3'].includes(value.migration.source) || !validStringList(value.migration.notes, 100) || !validStringList(value.migration.legacyCompletedTasks, 100)) return false;
        if (value.migration.source === 'new' && (value.migration.importedAtMs !== null || value.migration.legacyCompletedTasks.length)) return false;
        if (value.migration.source === 'v3' && !finiteInt(value.migration.importedAtMs, value.createdAtMs, value.lastNowMs)) return false;
        if (value.story.completed >= 1 && !value.pets.rabbit || value.story.completed >= 2 && !value.pets.monkey || value.story.completed >= 18 && !value.pets.penguin) return false;
        if (value.migration.source === 'new' && (value.pets.rabbit !== (value.story.completed >= 1) || value.pets.monkey !== (value.story.completed >= 2) || value.pets.penguin !== (value.story.completed >= 18))) return false;
        const validMission = (m: unknown): m is V4Mission => {
            if (!record(m) || !['story', 'contract'].includes(m.kind) || typeof m.definitionId !== 'string' || typeof m.instanceId !== 'string' || !finiteInt(m.startedAtMs, value.createdAtMs, value.lastNowMs) || !validCapabilities(m.capabilities)) return false;
            const definition = missionDefinition(m as V4Mission); if (!definition || !finiteInt(m.stepIndex, 0, definition.steps.length - 1)) return false;
            if (!record(m.cargo) || !finiteInt(m.cargo.normalPassengers, 0, m.capabilities.seats) || !finiteInt(m.cargo.coldPassengers, 0, m.capabilities.seats) || !finiteInt(m.cargo.packages, 0, 2 + m.capabilities.toolSlots) || m.cargo.normalPassengers + m.cargo.coldPassengers > m.capabilities.seats) return false;
            if (m.cargo.coldPassengers && !m.capabilities.cooling || m.cargo.coldPassengers && m.cargo.normalPassengers && !m.capabilities.dualPassengerTypes) return false;
            if (!TRACK_IDS.every(id => m.capabilities.levels[id] <= value.levels[id])) return false;
            if (m.kind === 'story') return definition.number === value.story.completed + 1 && m.instanceId === `story:${definition.id}`;
            return m.instanceId.startsWith('contract:') && value.story.completed >= (definition.unlockStory || 0) && (definition.requiredPets || []).every(p => value.pets[p]);
        };
        if (value.mission !== null && !validMission(value.mission)) return false;
        if (value.story.suspended !== null && (!validMission(value.story.suspended) || value.story.suspended.kind !== 'story')) return false;
        if (value.mission?.kind === 'contract') {
            if (value.story.completed < 24 && value.story.suspended === null) return false;
        } else if (value.story.suspended !== null || (value.story.completed < 24 && value.mission?.kind !== 'story') || (value.story.completed === 24 && value.mission !== null)) return false;
        if (!finiteInt(value.projectSerial) || !Array.isArray(value.projects) || value.projects.length > 100_000 || new Set(value.projects.map((p: any) => p?.id)).size !== value.projects.length) return false;
        const activeTracks = new Set<string>(); let running = 0;
        for (const p of value.projects) {
            if (!record(p) || !/^project-[1-9]\d*$/.test(p.id) || Number(p.id.slice(8)) > value.projectSerial || !TRACK_IDS.includes(p.trackId) || !finiteInt(p.fromLevel, 1, 9) || p.toLevel !== p.fromLevel + 1 || !['running', 'paused', 'completed', 'cancelled'].includes(p.status) || p.rulesVersion !== WORLD_V4_RULES_VERSION) return false;
            const tier = WORLD_V4_TIERS.find(t => t.toLevel === p.toLevel)!;
            if (p.coinsPaid !== tier.coins || p.partsPaid !== tier.parts || p.originalDurationMs !== tier.durationMs) return false;
            if (!finiteInt(p.startedAtMs, value.createdAtMs, value.lastNowMs) || !finiteInt(p.updatedAtMs, p.startedAtMs, value.lastNowMs) || !finiteInt(p.naturalElapsedMs, 0, p.originalDurationMs) || !finiteInt(p.acceleratedMs, 0, Math.floor(p.originalDurationMs * 0.5)) || !finiteInt(p.freeFinishedMs, 0, V4_MINUTE_MS)) return false;
            if (p.naturalElapsedMs + p.acceleratedMs + p.freeFinishedMs > p.originalDurationMs) return false;
            if (p.status === 'completed' && (getV4ProjectRemaining(p as V4Project) !== 0 || value.levels[p.trackId] < p.toLevel)) return false;
            if (p.status === 'running' || p.status === 'paused') {
                if (activeTracks.has(p.trackId) || value.levels[p.trackId] !== p.fromLevel || getV4ProjectRemaining(p as V4Project) <= 0) return false;
                activeTracks.add(p.trackId); if (p.status === 'running') running++;
            }
        }
        if (running > V4_CONSTRUCTION_SLOTS) return false;
        if (!record(value.contracts) || !finiteInt(value.contracts.serial) || !finiteInt(value.contracts.refreshSerial) || !finiteInt(value.contracts.completed, 0, value.contracts.serial) || !Array.isArray(value.contracts.recent) || value.contracts.recent.length > 5 || value.contracts.recent.some((id: any) => typeof id !== 'string' || !WORLD_V4_CONTRACTS.some(d => d.id === id))) return false;
        if (!record(value.rewards) || value.rewards.dayKey !== getV4DayKey(value.lastNowMs) || !finiteInt(value.rewards.completedToday) || !finiteInt(value.rewards.storyCoins) || !finiteInt(value.rewards.storyParts)) return false;
        const earned = WORLD_V4_STORY.slice(0, value.story.completed).reduce((sum, d) => ({ coins: sum.coins + d.coins + 60 + (d.number! % 8 === 0 ? 200 : 0), parts: sum.parts + d.parts + 8 + (d.number! % 8 === 0 ? 24 : 0) }), { coins: 0, parts: 0 });
        if (value.rewards.storyCoins !== earned.coins || value.rewards.storyParts !== earned.parts) return false;
        if (!record(value.supply) || typeof value.supply.unlocked !== 'boolean' || value.supply.unlocked !== (value.story.completed >= 3) || !finiteInt(value.supply.accruedMs, 0, DAY_MS) || !finiteInt(value.supply.updatedAtMs, value.createdAtMs, value.lastNowMs) || (!value.supply.unlocked && value.supply.accruedMs !== 0)) return false;
        if (!record(value.ads) || !Array.isArray(value.ads.requests) || value.ads.requests.length > 100_000 || !finiteInt(value.ads.serial) || !finiteInt(value.ads.voucherMs) || !record(value.ads.lifetimeMs) || !record(value.ads.successes)) return false;
        let pendingCount = 0; const successCounts: Record<string, number> = {}; const requestIds = new Set<string>();
        for (const r of value.ads.requests) {
            if (!record(r) || !/^video-[1-9]\d*$/.test(r.id) || Number(r.id.slice(6)) > value.ads.serial || requestIds.has(r.id) || !['pending', 'completed', 'cancelled', 'failed'].includes(r.status) || r.rulesVersion !== WORLD_V4_RULES_VERSION || !finiteInt(r.requestedAtMs, value.createdAtMs, value.lastNowMs) || r.dayKey !== getV4DayKey(r.requestedAtMs)) return false;
            requestIds.add(r.id);
            const p = value.projects.find((p: V4Project) => p.id === r.projectId);
            if (!p || r.trackId !== p.trackId || r.toLevel !== p.toLevel || !finiteInt(r.quoteMs, V4_MINUTE_MS, Math.min(p.originalDurationMs * 0.25, 6 * 60 * V4_MINUTE_MS)) || !finiteInt(r.appliedMs, 0, r.quoteMs) || !finiteInt(r.voucherMs, 0, r.quoteMs)) return false;
            if (r.status === 'pending') { pendingCount++; if (p.status !== 'running' && p.status !== 'completed') return false; }
            if (r.status === 'completed') { if (r.appliedMs + r.voucherMs !== r.quoteMs) return false; successCounts[r.dayKey] = (successCounts[r.dayKey] || 0) + 1; }
            else if (r.appliedMs || r.voucherMs) return false;
        }
        if (pendingCount > 1) return false;
        for (const [day, count] of Object.entries(value.ads.successes)) if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !finiteInt(count, 1, 8) || successCounts[day] !== count) return false;
        if (Object.keys(successCounts).length !== Object.keys(value.ads.successes).length) return false;
        const chargedByTarget: Record<string, number> = {};
        const adAppliedByProject: Record<string, number> = {};
        let voucherGranted = 0, voucherSpent = 0;
        for (const r of value.ads.requests) {
            if (r.status === 'pending' && (successCounts[r.dayKey] || 0) >= 8) return false;
            if (r.status !== 'completed') continue;
            const key = allowanceKey(r.trackId, r.toLevel);
            chargedByTarget[key] = (chargedByTarget[key] || 0) + r.quoteMs;
            adAppliedByProject[r.projectId] = (adAppliedByProject[r.projectId] || 0) + r.appliedMs;
            voucherGranted += r.voucherMs;
        }
        for (const p of value.projects) {
            const fromVoucher = p.acceleratedMs - (adAppliedByProject[p.id] || 0);
            if (fromVoucher < 0) return false;
            if (fromVoucher > 0) {
                const key = allowanceKey(p.trackId, p.toLevel);
                chargedByTarget[key] = (chargedByTarget[key] || 0) + fromVoucher;
                voucherSpent += fromVoucher;
            }
        }
        if (value.ads.voucherMs !== voucherGranted - voucherSpent) return false;
        for (const [key, used] of Object.entries(chargedByTarget)) if (value.ads.lifetimeMs[key] !== used) return false;

        for (const [key, used] of Object.entries(value.ads.lifetimeMs)) {
            const [id, level] = key.split(':'); const tier = WORLD_V4_TIERS.find(t => t.toLevel === Number(level));
            if (!TRACK_IDS.includes(id as V4TrackId) || !tier || !finiteInt(used, 0, Math.floor(tier.durationMs * 0.5)) || used !== (chargedByTarget[key] || 0)) return false;
        }
        if (!record(value.decorations) || !validStringList(value.decorations.unlocked, 12) || value.decorations.unlocked.some(id => !WORLD_V4_DECORATIONS.some(d => d.id === id)) || !Array.isArray(value.decorations.placed) || value.decorations.placed.length > 24) return false;
        const usedSlots = new Set<string>();
        for (const p of value.decorations.placed) {
            if (!record(p) || !value.decorations.unlocked.includes(p.decorationId) || !WORLD_V4_DECOR_SLOTS.some(s => s.id === p.slotId) || !finiteInt(p.rotation, 0, 270) || p.rotation % 90 !== 0 || usedSlots.has(p.slotId)) return false;
            usedSlots.add(p.slotId);
        }
        if (!validStringList(value.homeEvents, 6) || value.homeEvents.some(id => { const [track, level] = id.split(':'); return !['rabbit_home', 'monkey_home', 'penguin_home'].includes(track) || ![4, 7].includes(Number(level)) || value.levels[track] < Number(level); })) return false;
        return true;
    } catch { return false; }
}

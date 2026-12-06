/** 世界养成规则。没有引擎、网络、时钟或广告 SDK 依赖；每个操作返回独立的新快照。 */
export type ModuleId = 'winch' | 'tires' | 'cooler';
export type PetId = 'rabbit' | 'monkey' | 'penguin';
export type BuildingId = 'rabbit-home' | 'monkey-home' | 'penguin-home' | 'bridge';
export type WorldTargetId = 'rabbit' | 'supply' | 'rabbit-home' | 'garage' | 'fallen-tree'
    | 'monkey' | 'monkey-home' | 'penguin' | 'penguin-home' | 'bridge' | 'outpost' | 'board' | 'cache';
export interface WorldReward { coins: number; parts: number; }
export interface WorldTask {
    id: string;
    title: string;
    description: string;
    kind: 'interact' | 'puzzle' | 'upgrade' | 'build';
    targetId: WorldTargetId;
    reward: WorldReward;
    levelNumber?: number;
    moduleId?: ModuleId;
    buildingId?: BuildingId;
    requiredCompanion?: PetId;
}
export interface WorldModule {
    id: ModuleId;
    title: string;
    description: string;
    cost: WorldReward;
}
export interface WorldBuilding {
    id: BuildingId;
    title: string;
    description: string;
    costs: WorldReward[];
    petId?: PetId;
}
export interface WorldPet {
    id: PetId;
    title: string;
    ability: string;
}
export interface WorldContract {
    id: string;
    title: string;
    description: string;
    steps: WorldTargetId[];
    reward: WorldReward;
    requiredCompanion: PetId;
}
export interface ActiveWorldContract {
    id: string;
    instanceId: string;
    sequence: number;
    dayKey: string;
    step: number;
}
export interface WorldBonusSource extends WorldReward {
    id: string;
    kind: 'task' | 'contract';
    title: string;
    claimed: boolean;
}
export interface WorldState {
    version: 1;
    coins: number;
    parts: number;
    completedTasks: string[];
    modules: Record<ModuleId, number>;
    blueprints: ModuleId[];
    pets: Record<PetId, boolean>;
    companion: PetId | null;
    buildings: Record<BuildingId, number>;
    contracts: {
        active: ActiveWorldContract | null;
        serial: number;
        dayKey: string;
        completedToday: number;
        totalCompleted: number;
    };
    bonusSources: WorldBonusSource[];
}
export interface WorldResult {
    state: WorldState;
    ok: boolean;
    message: string;
    puzzleLevel?: number;
    bonusSourceId?: string;
    completedTaskId?: string;
    completedContractId?: string;
}

export const DAILY_CONTRACT_LIMIT = 6;
export const RETAINED_CONTRACT_BONUSES = 64;
export const MAX_WORLD_CURRENCY = 1000000000;

export const WORLD_PETS: readonly WorldPet[] = [
    { id: 'rabbit', title: '兔子', ability: '寻找草丛里的物资与脚印' },
    { id: 'monkey', title: '猴子', ability: '操作高处绳索，协助修桥' },
    { id: 'penguin', title: '企鹅', ability: '巡护水边，寻找湿地物资' },
];

export const WORLD_MODULES: readonly WorldModule[] = [
    { id: 'winch', title: '救援绞盘', description: '拖开溪谷倒木，打开林间道路。', cost: { coins: 25, parts: 6 } },
    { id: 'tires', title: '越野轮胎', description: '通过泥泞路段，把修桥材料送到溪谷。', cost: { coins: 30, parts: 6 } },
    { id: 'cooler', title: '温控车厢', description: '保持转运环境稳定，接企鹅回家。', cost: { coins: 40, parts: 8 } },
];

export const WORLD_BUILDINGS: readonly WorldBuilding[] = [
    { id: 'rabbit-home', title: '兔子小屋', description: '草地小屋 → 花园围栏 → 花间乐园。', petId: 'rabbit',
        costs: [{ coins: 20, parts: 4 }, { coins: 60, parts: 12 }, { coins: 120, parts: 25 }] },
    { id: 'monkey-home', title: '猴子树屋', description: '树下住处 → 绳索秋千 → 树冠平台。', petId: 'monkey',
        costs: [{ coins: 30, parts: 6 }, { coins: 70, parts: 14 }, { coins: 140, parts: 28 }] },
    { id: 'penguin-home', title: '企鹅池塘', description: '清凉水池 → 水边滑道 → 湿地乐园。', petId: 'penguin',
        costs: [{ coins: 40, parts: 8 }, { coins: 80, parts: 16 }, { coins: 160, parts: 32 }] },
    { id: 'bridge', title: '溪谷木桥', description: '修复通向前哨与湿地的桥。', costs: [{ coins: 35, parts: 8 }] },
];

export const WORLD_TASKS: readonly WorldTask[] = [
    { id: 'meet-rabbit', title: '草丛里的求助', description: '走近营地的小兔，看看它想告诉你什么。',
        kind: 'interact', targetId: 'rabbit', reward: { coins: 10, parts: 0 } },
    { id: 'collect-supplies', title: '准备第一次出发', description: '到物资箱领取修复营地的工具与材料。',
        kind: 'interact', targetId: 'supply', reward: { coins: 30, parts: 8 } },
    { id: 'rescue-rabbit', title: '把小兔接回家', description: '走近小兔，安排第一趟救援运输。',
        kind: 'puzzle', targetId: 'rabbit', levelNumber: 1, reward: { coins: 20, parts: 4 } },
    { id: 'build-rabbit-home', title: '第一间温暖小屋', description: '到兔子小屋的地基处，建好小兔的住处。',
        kind: 'build', targetId: 'rabbit-home', buildingId: 'rabbit-home', reward: { coins: 10, parts: 2 } },
    { id: 'find-winch-plan', title: '车库里的旧图纸', description: '查看车库，找到救援绞盘的改装图纸。',
        kind: 'interact', targetId: 'garage', reward: { coins: 20, parts: 4 } },
    { id: 'install-winch', title: '装上救援绞盘', description: '在车库安装绞盘，准备清理溪谷入口。',
        kind: 'upgrade', targetId: 'garage', moduleId: 'winch', reward: { coins: 10, parts: 2 } },
    { id: 'clear-fallen-tree', title: '重新打开林间路', description: '到溪谷入口，用救援绞盘拖开倒木。',
        kind: 'interact', targetId: 'fallen-tree', reward: { coins: 20, parts: 5 } },
    { id: 'rescue-monkey', title: '树梢上的新朋友', description: '找到猴子，安排第二趟救援运输。',
        kind: 'puzzle', targetId: 'monkey', levelNumber: 2, reward: { coins: 25, parts: 5 } },
    { id: 'build-monkey-home', title: '有秋千的家', description: '为猴子建好住处，获得越野轮胎图纸。',
        kind: 'build', targetId: 'monkey-home', buildingId: 'monkey-home', reward: { coins: 15, parts: 3 } },
    { id: 'install-tires', title: '驶向更远的溪谷', description: '到车库换上越野轮胎，把材料运往木桥。',
        kind: 'upgrade', targetId: 'garage', moduleId: 'tires', reward: { coins: 15, parts: 3 } },
    { id: 'repair-bridge', title: '一起修好木桥', description: '选择猴子同行，带它到木桥旁协助修复。',
        kind: 'build', targetId: 'bridge', buildingId: 'bridge', requiredCompanion: 'monkey', reward: { coins: 20, parts: 4 } },
    { id: 'reach-outpost', title: '前哨的求助信号', description: '走过修好的桥，到前哨取得温控车厢图纸。',
        kind: 'interact', targetId: 'outpost', reward: { coins: 25, parts: 6 } },
    { id: 'install-cooler', title: '适合企鹅的旅程', description: '回车库安装温控车厢，准备接企鹅回家。',
        kind: 'upgrade', targetId: 'garage', moduleId: 'cooler', reward: { coins: 15, parts: 3 } },
    { id: 'rescue-penguin', title: '溪边的企鹅伙伴', description: '找到企鹅，安排第三趟救援运输。',
        kind: 'puzzle', targetId: 'penguin', levelNumber: 3, reward: { coins: 30, parts: 6 } },
    { id: 'build-penguin-home', title: '重新亮起的救援站', description: '建好企鹅池塘，让三位伙伴都有家，开启巡护委托。',
        kind: 'build', targetId: 'penguin-home', buildingId: 'penguin-home', reward: { coins: 40, parts: 8 } },
];

export const WORLD_CONTRACTS: readonly WorldContract[] = [
    { id: 'trail-supplies', title: '林间物资巡护', description: '带兔子寻找储备箱，把物资送往前哨，再回委托板交付。',
        steps: ['cache', 'outpost', 'board'], requiredCompanion: 'rabbit', reward: { coins: 20, parts: 4 } },
    { id: 'forest-check', title: '林道安全检查', description: '带猴子检查林道和木桥，经过前哨登记，再回委托板交付。',
        steps: ['fallen-tree', 'bridge', 'outpost', 'board'], requiredCompanion: 'monkey', reward: { coins: 24, parts: 5 } },
    { id: 'river-care', title: '湿地照护委托', description: '带企鹅检查池塘、领取物资、巡查溪边，再回委托板交付。',
        steps: ['penguin-home', 'supply', 'penguin', 'board'], requiredCompanion: 'penguin', reward: { coins: 24, parts: 5 } },
];

const targetTitles: Record<WorldTargetId, string> = {
    rabbit: '小兔', supply: '物资箱', 'rabbit-home': '兔子小屋', garage: '车库', 'fallen-tree': '林道倒木',
    monkey: '猴子', 'monkey-home': '猴子树屋', penguin: '企鹅', 'penguin-home': '企鹅池塘',
    bridge: '溪谷木桥', outpost: '前哨', board: '委托板', cache: '林间储备箱',
};

function record(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function integer(value: unknown, max = MAX_WORLD_CURRENCY): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max;
}

export function createWorldState(): WorldState {
    return {
        version: 1, coins: 0, parts: 0, completedTasks: [],
        modules: { winch: 0, tires: 0, cooler: 0 }, blueprints: [],
        pets: { rabbit: false, monkey: false, penguin: false }, companion: null,
        buildings: { 'rabbit-home': 0, 'monkey-home': 0, 'penguin-home': 0, bridge: 0 },
        contracts: { active: null, serial: 0, dayKey: '', completedToday: 0, totalCompleted: 0 },
        bonusSources: [],
    };
}

export function cloneWorldState(state: WorldState): WorldState {
    return {
        ...state, completedTasks: [...state.completedTasks], modules: { ...state.modules },
        blueprints: [...state.blueprints], pets: { ...state.pets }, buildings: { ...state.buildings },
        contracts: { ...state.contracts, active: state.contracts.active ? { ...state.contracts.active } : null },
        bonusSources: state.bonusSources.map(source => ({ ...source })),
    };
}

export function currentTask(state: WorldState): WorldTask | null {
    const task = WORLD_TASKS[state.completedTasks.length];
    return task ? { ...task, reward: { ...task.reward } } : null;
}

export function isChapterComplete(state: WorldState): boolean {
    return state.completedTasks.length === WORLD_TASKS.length;
}

export function targetTitle(targetId: string): string {
    return Object.prototype.hasOwnProperty.call(targetTitles, targetId) ? targetTitles[targetId as WorldTargetId] : '目标';
}

export function petTitle(petId: PetId): string {
    return WORLD_PETS.find(pet => pet.id === petId)?.title || '伙伴';
}

function response(state: WorldState, ok: boolean, message: string): WorldResult {
    return { state: cloneWorldState(state), ok, message };
}

function credit(state: WorldState, reward: WorldReward): void {
    state.coins = Math.min(MAX_WORLD_CURRENCY, state.coins + reward.coins);
    state.parts = Math.min(MAX_WORLD_CURRENCY, state.parts + reward.parts);
}

function bonusReward(reward: WorldReward): WorldReward {
    return { coins: Math.floor(reward.coins / 2), parts: Math.floor(reward.parts / 2) };
}

function addBonus(state: WorldState, id: string, kind: 'task' | 'contract', title: string, reward: WorldReward): void {
    if (state.bonusSources.some(source => source.id === id)) return;
    state.bonusSources.push({ id, kind, title, ...bonusReward(reward), claimed: false });
    // 普通任务奖励已经独立入账。仅保留最近64次委托的可选额外奖励，避免本地存档无限增长。
    let contractSources = state.bonusSources.filter(source => source.kind === 'contract').length;
    state.bonusSources = state.bonusSources.filter(source => {
        if (source.kind === 'contract' && contractSources > RETAINED_CONTRACT_BONUSES) {
            contractSources--; return false;
        }
        return true;
    });
}

function finishTask(state: WorldState, task: WorldTask): WorldResult {
    state.completedTasks.push(task.id);
    credit(state, task.reward);
    if (task.id === 'find-winch-plan') state.blueprints.push('winch');
    if (task.id === 'build-monkey-home') state.blueprints.push('tires');
    if (task.id === 'reach-outpost') state.blueprints.push('cooler');
    const bonusSourceId = 'task:' + task.id;
    addBonus(state, bonusSourceId, 'task', task.title, task.reward);
    const next = currentTask(state);
    const suffix = next ? '下一步：' + next.description : '第一章完成！去委托板领取巡护任务，也可以继续布置伙伴的家。';
    return { state, ok: true, message: task.title + '完成，获得' + task.reward.coins + '金币、' + task.reward.parts + '零件。' + suffix,
        bonusSourceId, completedTaskId: task.id };
}

function fundsMessage(state: WorldState, cost: WorldReward): string | null {
    return state.coins < cost.coins || state.parts < cost.parts
        ? '需要' + cost.coins + '金币、' + cost.parts + '零件；完成当前救援或巡护委托可获得材料。' : null;
}

function advanceContract(state: WorldState, targetId: WorldTargetId): WorldResult | null {
    const active = state.contracts.active;
    if (!active) return null;
    const definition = WORLD_CONTRACTS.find(contract => contract.id === active.id);
    if (!definition || definition.steps[active.step] !== targetId) return null;
    if (state.companion !== definition.requiredCompanion)
        return response(state, false, '这项委托需要' + petTitle(definition.requiredCompanion) + '同行，请先在伙伴面板选择它。');
    const next = cloneWorldState(state);
    const nextActive = next.contracts.active!;
    nextActive.step++;
    if (nextActive.step < definition.steps.length)
        return { state: next, ok: true, message: '已完成这里的巡护。接下来前往' + targetTitle(definition.steps[nextActive.step]) + '。' };
    next.contracts.completedToday++;
    next.contracts.totalCompleted++;
    next.contracts.active = null;
    credit(next, definition.reward);
    addBonus(next, active.instanceId, 'contract', definition.title, definition.reward);
    return { state: next, ok: true, message: definition.title + '已交付，获得' + definition.reward.coins + '金币、' + definition.reward.parts
        + '零件。今日已完成' + next.contracts.completedToday + '/' + DAILY_CONTRACT_LIMIT + '份巡护委托。',
        bonusSourceId: active.instanceId, completedContractId: definition.id };
}

export function interact(state: WorldState, targetId: string): WorldResult {
    if (!Object.prototype.hasOwnProperty.call(targetTitles, targetId)) return response(state, false, '这里暂时没有可以互动的目标。');
    const target = targetId as WorldTargetId;
    const contractResult = advanceContract(state, target);
    if (contractResult) return contractResult;
    const task = currentTask(state);
    if (task && task.targetId === target) {
        if (task.kind === 'puzzle') {
            const result = response(state, true, '救援已准备好，进入第' + task.levelNumber + '关安排运输。');
            result.puzzleLevel = task.levelNumber;
            return result;
        }
        if (task.kind === 'build') return response(state, true, task.description + '点击建造按钮确认材料。');
        if (task.kind === 'upgrade') return response(state, true, task.description + '点击安装按钮确认材料。');
        if (task.id === 'clear-fallen-tree' && state.modules.winch < 1) return response(state, false, '先到车库安装救援绞盘。');
        if (task.id === 'reach-outpost' && state.buildings.bridge < 1) return response(state, false, '先修好溪谷木桥。');
        return finishTask(cloneWorldState(state), task);
    }
    if (target === 'board') {
        if (state.contracts.active) {
            const active = state.contracts.active;
            const definition = WORLD_CONTRACTS.find(contract => contract.id === active.id)!;
            return response(state, false, '委托还没有完成，请先前往' + targetTitle(definition.steps[active.step]) + '。');
        }
        return response(state, true, task ? '完成伙伴们的第一轮救援后，这里会开放巡护委托。当前目标：' + task.title
            : '选择一项巡护委托，带上对应伙伴出发；每天最多完成' + DAILY_CONTRACT_LIMIT + '份有奖励的委托。');
    }
    if ((target === 'rabbit' || target === 'monkey' || target === 'penguin') && state.pets[target])
        return response(state, true, petTitle(target) + '开心地靠近你。可以在伙伴面板选择它同行。');
    if (target === 'garage') return response(state, true, '这里能查看救援车的改装。图纸来自主线任务，材料来自救援和巡护。');
    if (target === 'supply' || target === 'cache') return response(state, true, '物资已登记。接受对应巡护委托后，可以来这里领取本次任务的物资。');
    return response(state, true, task ? '当前目标：' + task.description : '营地正在慢慢热闹起来，去看看伙伴或领取一项巡护委托吧。');
}

export function recordPuzzleWin(state: WorldState, levelNumber: number): WorldResult {
    const task = currentTask(state);
    if (!Number.isSafeInteger(levelNumber) || !task || task.kind !== 'puzzle' || task.levelNumber !== levelNumber)
        return response(state, false, '这次通关没有待结算的世界任务；原关卡成绩仍由救援挑战单独保存。');
    const petId = task.targetId as PetId;
    const next = cloneWorldState(state);
    next.pets[petId] = true;
    if (next.companion === null) next.companion = petId;
    return finishTask(next, task);
}

export function upgrade(state: WorldState, moduleId: string): WorldResult {
    const definition = WORLD_MODULES.find(module => module.id === moduleId);
    if (!definition) return response(state, false, '没有找到这项车辆改装。');
    if (state.modules[definition.id] >= 1) return response(state, false, definition.title + '已经安装。');
    if (!state.blueprints.includes(definition.id)) return response(state, false, '还没有' + definition.title + '图纸，请继续完成救援任务。');
    const task = currentTask(state);
    if (!task || task.kind !== 'upgrade' || task.moduleId !== definition.id) return response(state, false, '先完成当前救援目标，再进行这项改装。');
    const missing = fundsMessage(state, definition.cost);
    if (missing) return response(state, false, missing);
    const next = cloneWorldState(state);
    next.coins -= definition.cost.coins;
    next.parts -= definition.cost.parts;
    next.modules[definition.id] = 1;
    return finishTask(next, task);
}

export function build(state: WorldState, buildingId: string): WorldResult {
    const definition = WORLD_BUILDINGS.find(building => building.id === buildingId);
    if (!definition) return response(state, false, '没有找到这个建设地点。');
    const rank = state.buildings[definition.id];
    if (rank >= definition.costs.length) return response(state, false, definition.title + '已经完成全部建设。');
    const task = currentTask(state);
    if (rank === 0 && (!task || task.kind !== 'build' || task.buildingId !== definition.id))
        return response(state, false, '先完成当前救援任务，再建设这里。');
    if (rank > 0 && !isChapterComplete(state)) return response(state, false, '先让三位伙伴都有住处，之后可以继续装饰和升级。');
    if (definition.petId && !state.pets[definition.petId]) return response(state, false, '先把' + petTitle(definition.petId) + '接回营地。');
    if (definition.id === 'bridge') {
        if (state.modules.tires < 1) return response(state, false, '需要先安装越野轮胎，才能把修桥材料运到这里。');
        if (state.companion !== 'monkey') return response(state, false, '修桥需要猴子帮忙操作绳索，请先选择猴子同行。');
    }
    const cost = definition.costs[rank];
    const missing = fundsMessage(state, cost);
    if (missing) return response(state, false, missing);
    const next = cloneWorldState(state);
    next.coins -= cost.coins;
    next.parts -= cost.parts;
    next.buildings[definition.id]++;
    if (rank === 0 && task) return finishTask(next, task);
    return { state: next, ok: true, message: definition.title + '已升级到' + next.buildings[definition.id] + '级，伙伴的家又丰富了一些。' };
}

export function setCompanion(state: WorldState, petId: PetId | null): WorldResult {
    if (petId !== null && (!WORLD_PETS.some(pet => pet.id === petId) || !state.pets[petId]))
        return response(state, false, '先完成这位伙伴的救援，才能带它同行。');
    const next = cloneWorldState(state);
    next.companion = petId;
    return { state: next, ok: true, message: petId === null ? '伙伴先留在营地休息。' : petTitle(petId) + '准备好和你一起出发了。' };
}

export function getContracts(state: WorldState): WorldContract[] {
    return isChapterComplete(state) ? WORLD_CONTRACTS.map(contract => ({ ...contract, steps: [...contract.steps], reward: { ...contract.reward } })) : [];
}

export function isWorldDayKey(value: unknown): value is string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const timestamp = Date.parse(value + 'T00:00:00.000Z');
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

export function acceptContract(state: WorldState, contractId: string, dayKey: string): WorldResult {
    if (!isChapterComplete(state)) return response(state, false, '先完成第一章，让三位伙伴都住进营地。');
    const definition = WORLD_CONTRACTS.find(contract => contract.id === contractId);
    if (!definition) return response(state, false, '没有找到这项巡护委托。');
    if (state.contracts.active) return response(state, false, '先完成或取消手上的巡护委托。');
    if (!isWorldDayKey(dayKey)) return response(state, false, '当前日期无法识别，请检查设备日期后重试。');
    if (state.contracts.dayKey && dayKey < state.contracts.dayKey)
        return response(state, false, '设备日期早于上次记录，今日委托额度暂不重置。');
    if (state.contracts.dayKey === dayKey && state.contracts.completedToday >= DAILY_CONTRACT_LIMIT)
        return response(state, false, '今天的' + DAILY_CONTRACT_LIMIT + '份巡护奖励已领完，明天再来；现在仍可探索、照顾伙伴和挑战关卡。');
    if (state.contracts.serial >= MAX_WORLD_CURRENCY) return response(state, false, '委托记录需要升级，请先保留当前存档。');
    const next = cloneWorldState(state);
    if (next.contracts.dayKey !== dayKey) {
        next.contracts.dayKey = dayKey;
        next.contracts.completedToday = 0;
    }
    next.contracts.serial++;
    next.contracts.active = { id: definition.id, sequence: next.contracts.serial,
        instanceId: 'contract:' + next.contracts.serial + ':' + definition.id, dayKey, step: 0 };
    return { state: next, ok: true, message: '已领取' + definition.title + '。带上' + petTitle(definition.requiredCompanion)
        + '，先前往' + targetTitle(definition.steps[0]) + '。' };
}

export function cancelContract(state: WorldState): WorldResult {
    if (!state.contracts.active) return response(state, false, '当前没有进行中的巡护委托。');
    const next = cloneWorldState(state);
    next.contracts.active = null;
    return { state: next, ok: true, message: '已取消本次委托，没有扣除材料，也没有发放奖励。' };
}

export function getPendingAdBonuses(state: WorldState): WorldBonusSource[] {
    return state.bonusSources.filter(source => !source.claimed).map(source => ({ ...source }));
}

export function canClaimAdBonus(state: WorldState, sourceId: string): boolean {
    return state.bonusSources.some(source => source.id === sourceId && !source.claimed);
}

/** 只处理合法来源的幂等奖励账本。调用方必须先确认真实激励视频完整播放。 */
export function claimAdBonus(state: WorldState, sourceId: string): WorldResult {
    if (!canClaimAdBonus(state, sourceId)) return response(state, false, '这份额外奖励已领取，或当前没有对应的待领奖励。');
    const next = cloneWorldState(state);
    const source = next.bonusSources.find(item => item.id === sourceId)!;
    source.claimed = true;
    credit(next, source);
    return { state: next, ok: true, message: '额外获得' + source.coins + '金币、' + source.parts + '零件。', bonusSourceId: source.id };
}

/** 存档校验失败时由 WorldStorage 保护原文，不做清档或猜测迁移。 */
export function isWorldState(value: unknown): value is WorldState {
    if (!record(value) || value.version !== 1 || !integer(value.coins) || !integer(value.parts)
        || !Array.isArray(value.completedTasks) || value.completedTasks.length > WORLD_TASKS.length
        || !record(value.modules) || !record(value.pets) || !record(value.buildings)
        || !Array.isArray(value.blueprints) || !record(value.contracts) || !Array.isArray(value.bonusSources)) return false;
    const completed = value.completedTasks;
    if (!completed.every((id, i) => id === WORLD_TASKS[i].id)) return false;
    const done = (id: string) => completed.includes(id);
    const expectedBlueprints = [done('find-winch-plan') ? 'winch' : '', done('build-monkey-home') ? 'tires' : '', done('reach-outpost') ? 'cooler' : ''].filter(Boolean);
    if (value.blueprints.length !== expectedBlueprints.length || !value.blueprints.every((id, i) => id === expectedBlueprints[i])) return false;
    for (const module of WORLD_MODULES) {
        const expected = done('install-' + module.id) ? 1 : 0;
        if (value.modules[module.id] !== expected) return false;
    }
    for (const pet of WORLD_PETS) if (value.pets[pet.id] !== done('rescue-' + pet.id)) return false;
    if (value.companion !== null && (typeof value.companion !== 'string' || !WORLD_PETS.some(pet => pet.id === value.companion)
        || value.pets[value.companion] !== true)) return false;
    const chapterComplete = completed.length === WORLD_TASKS.length;
    for (const building of WORLD_BUILDINGS) {
        const level = value.buildings[building.id];
        const completedBuilding = building.id === 'bridge' ? done('repair-bridge') : done('build-' + building.id);
        if (!integer(level, building.costs.length) || (completedBuilding ? level < 1 : level !== 0) || (!chapterComplete && level > 1)) return false;
    }
    const contracts = value.contracts;
    if (!integer(contracts.serial) || !integer(contracts.totalCompleted) || contracts.totalCompleted > contracts.serial
        || !integer(contracts.completedToday, DAILY_CONTRACT_LIMIT) || contracts.completedToday > contracts.totalCompleted
        || typeof contracts.dayKey !== 'string' || (contracts.dayKey !== '' && !isWorldDayKey(contracts.dayKey))) return false;
    if (!chapterComplete && (contracts.serial !== 0 || contracts.totalCompleted !== 0 || contracts.completedToday !== 0
        || contracts.dayKey !== '' || contracts.active !== null)) return false;
    if (contracts.serial === 0 && (contracts.dayKey !== '' || contracts.active !== null)) return false;
    if (contracts.serial > 0 && !isWorldDayKey(contracts.dayKey)) return false;
    if (contracts.active !== null) {
        const active = contracts.active;
        if (!record(active)) return false;
        const definition = WORLD_CONTRACTS.find(contract => contract.id === active.id);
        if (!definition || !integer(active.sequence) || active.sequence < 1 || active.sequence !== contracts.serial
            || !integer(active.step, definition.steps.length - 1) || active.dayKey !== contracts.dayKey
            || active.instanceId !== 'contract:' + active.sequence + ':' + definition.id || contracts.completedToday >= DAILY_CONTRACT_LIMIT) return false;
    }
    if (value.bonusSources.length > WORLD_TASKS.length + RETAINED_CONTRACT_BONUSES) return false;
    const ids = new Set<string>();
    let contractCount = 0;
    for (const source of value.bonusSources) {
        if (!record(source) || typeof source.id !== 'string' || ids.has(source.id) || typeof source.title !== 'string'
            || typeof source.claimed !== 'boolean' || !integer(source.coins) || !integer(source.parts)) return false;
        ids.add(source.id);
        let reward: WorldReward;
        let title: string;
        if (source.kind === 'task') {
            const task = WORLD_TASKS.find(item => 'task:' + item.id === source.id);
            if (!task || !done(task.id)) return false;
            reward = bonusReward(task.reward); title = task.title;
        } else if (source.kind === 'contract') {
            const match = /^contract:([1-9]\d*):([a-z-]+)$/.exec(source.id);
            if (!match || !integer(Number(match[1])) || Number(match[1]) > contracts.serial) return false;
            const contract = WORLD_CONTRACTS.find(item => item.id === match[2]);
            if (!contract || (record(contracts.active) && contracts.active.instanceId === source.id)) return false;
            reward = bonusReward(contract.reward); title = contract.title; contractCount++;
        } else return false;
        if (source.coins !== reward.coins || source.parts !== reward.parts || source.title !== title) return false;
    }
    if (contractCount > contracts.totalCompleted || contractCount > RETAINED_CONTRACT_BONUSES) return false;
    if (completed.some(id => !ids.has('task:' + id))) return false;
    return true;
}

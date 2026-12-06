import {
    LIFE_CHAPTERS, LIFE_ITEMS, LIFE_BUILDINGS, LIFE_ANIMALS, LIFE_SIDE_QUESTS, LIFE_BUSINESS_EVENTS,
    type LifeAnimalId, type LifeCareKind, type LifeChapter, type LifeStep, type LifeOperation,
} from './LifeContent';
import { getLifeTarget } from './LifeLocations';
import { resolveLifeTarget, getLifeLandmarks } from './LifeServicePoints';
import { createLifeV61State, isLifeV61State, type LifeV61State, type LifeCue, type HarvestDestination } from './LifeV61State';
export type { LifeV61State, LifeCue, HarvestDestination } from './LifeV61State';

export type { LifeAnimalId, LifeCareKind } from './LifeContent';
export const LIFE_INTERACTION_RADIUS = 4.2;
export interface LifeAnimalState {
    name: string; rescued: boolean; health: 'unknown' | 'sick' | 'recovering' | 'healthy';
    stage: 'young' | 'growing' | 'grown'; growth: number; trust: number;
    /** Higher means fed / comfortable. The historical property name is retained for HUD compatibility. */
    hunger: number; cleanliness: number; comfort: number; locationId: string;
    lastCare: Record<LifeCareKind, number>; careCounts: Record<LifeCareKind, number>; treatmentStage: number;
}
export interface LifeBuildingState { stage: number; complete: boolean; placement: string }
export interface LifeState {
    version: 1 | 2; v61?: LifeV61State; day: number; chapterIndex: number; stepIndex: number; completedSteps: string[];
    inventory: Record<string, number>; purchases: Record<string, number>;
    animals: Record<LifeAnimalId, LifeAnimalState>; buildings: Record<string, LifeBuildingState>;
    flags: string[]; prescriptions: LifeAnimalId[]; choices: Record<string, string>;
    sideQuests: Record<string, { stepIndex: number; completed: boolean }>;
    crops: { status: 'empty' | 'planted' | 'watered' | 'ready'; growth: number; plantedDay: number; lastWateredDay: number; harvests: number };
    staff: { hired: boolean; role: 'care' | 'clean' | 'guide'; lastServiceDay: number };
    business: { opened: boolean; openDays: number; lastOpenDay: number; visitors: number; reputation: number; lastEventId: string; resolvedEvents: string[]; policy: 'quiet' | 'guided'; totalRevenue: number };
    aid: { creditUsed: boolean; grantUsed: boolean; debt: number; assistedSteps: string[] };
    lastRefillDay: number; journal: string[];
}
export interface LifeContext { position: { x: number; z: number }; driving?: boolean; travelBlocked?: boolean }
export interface LifeRelocation { position: { x: number; z: number }; landmarkId: string; kind: 'shuttle' | 'travel' }
export interface LifeWallet { coins: number; parts: number }
export interface LifeResult extends LifeWallet { life: LifeState; ok: boolean; message: string; events: string[]; relocation?: LifeRelocation }
export interface LifeObjective { chapter: LifeChapter; step: LifeStep; chapterIndex: number; stepIndex: number }
export type LifeAction =
    | { type: 'step'; stepId: string; choice?: string }
    | { type: 'inspect'; cue: LifeCue }
    | { type: 'tutorial'; event: 'shuttle' | 'clear-ground' | 'preview-house' | 'skip-hints' | 'travel-help' }
    | { type: 'travel'; landmarkId: string }
    | { type: 'discover' }
    | { type: 'first-harvest'; kind: 'pick' | 'place' | 'undo' | 'confirm'; bundle?: 0 | 1; destination?: HarvestDestination }
    | { type: 'basic-feed'; animalId: string }
    | { type: 'expand-plot' }
    | { type: 'bridge-plan'; choice: 'ramp' | 'straight' }
    | { type: 'buy'; itemId: string; quantity?: number }
    | { type: 'care'; animalId: string; kind: string }
    | { type: 'build'; buildingId: string; choice?: string }
    | { type: 'plant' | 'water' | 'harvest' | 'refill' | 'rest' | 'open' }
    | { type: 'staff'; role: string }
    | { type: 'policy' | 'event'; choice?: string }
    | { type: 'side'; questId: string; choice?: string }
    | { type: 'aid'; kind?: 'credit' | 'grant' | 'supplies' }
    | { type: 'repay'; amount?: number }
    | { type: 'sell'; itemId: string; quantity?: number };

const ANIMAL_IDS: LifeAnimalId[] = ['rabbit', 'monkey', 'penguin'];
const CARE_KINDS: LifeCareKind[] = ['feed', 'clean', 'play', 'treat', 'observe', 'recheck'];
const ITEM_IDS = LIFE_ITEMS.map(item => item.id);
const BUILDING_IDS = LIFE_BUILDINGS.map(building => building.id);
const ALL_STEPS = LIFE_CHAPTERS.reduce((steps, chapter) => steps.concat(chapter.steps), [] as LifeStep[]);
const SIDE_STEPS = LIFE_SIDE_QUESTS.reduce((steps, quest) => steps.concat(quest.steps), [] as LifeStep[]);
const EVENT_IDS = LIFE_BUSINESS_EVENTS.map(event => event.id);
const MAX_AMOUNT = 1_000_000_000;
const int = (v: unknown, min = 0, max = MAX_AMOUNT): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const record = (v: unknown): v is Record<string, any> => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key);
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const bounded = (value: number): number => Math.max(0, Math.min(100, Math.round(value)));
const has = (life: LifeState, flag: string): boolean => life.flags.includes(flag);
function flag(life: LifeState, key: string): void { if (!has(life, key)) life.flags.push(key); }
function note(life: LifeState, message: string): void { life.journal.push(`第${life.day}天 · ${message}`); if (life.journal.length > 160) life.journal.splice(0, life.journal.length - 160); }
function grow(animal: LifeAnimalState, amount: number): void {
    animal.growth = bounded(animal.growth + amount);
    animal.stage = animal.growth >= 70 ? 'grown' : animal.growth >= 30 ? 'growing' : 'young';
}
function counters(): Record<LifeCareKind, number> { return { feed: 0, clean: 0, play: 0, treat: 0, observe: 0, recheck: 0 }; }

/** A new chapter is independent of the original rescue progress and has no separate currency/store. */
export function createLifeState(options: { legacy?: boolean } = {}): LifeState {
    const inventory: Record<string, number> = {}, purchases: Record<string, number> = {};
    for (const id of ITEM_IDS) { inventory[id] = 0; purchases[id] = 0; }
    const animals = {} as Record<LifeAnimalId, LifeAnimalState>;
    for (const definition of LIFE_ANIMALS) animals[definition.id] = {
        name: definition.name, rescued: false, health: 'unknown', stage: 'young', growth: 0, trust: 0,
        hunger: 35, cleanliness: 55, comfort: 35, locationId: definition.targetId,
        lastCare: counters(), careCounts: counters(), treatmentStage: 0,
    };
    const buildings: Record<string, LifeBuildingState> = {};
    for (const definition of LIFE_BUILDINGS) buildings[definition.id] = { stage: 0, complete: false, placement: definition.targetId };
    const sideQuests: LifeState['sideQuests'] = {};
    for (const definition of LIFE_SIDE_QUESTS) sideQuests[definition.id] = { stepIndex: 0, completed: false };
    const state: LifeState = {
        version: options.legacy ? 1 : 2, day: 1, chapterIndex: 0, stepIndex: 0, completedSteps: [], inventory, purchases, animals, buildings,
        flags: [], prescriptions: [], choices: {}, sideQuests,
        crops: { status: 'empty', growth: 0, plantedDay: 0, lastWateredDay: 0, harvests: 0 },
        staff: { hired: false, role: 'care', lastServiceDay: 0 },
        business: { opened: false, openDays: 0, lastOpenDay: 0, visitors: 0, reputation: 0, lastEventId: '', resolvedEvents: [], policy: 'quiet', totalRevenue: 0 },
        aid: { creditUsed: false, grantUsed: false, debt: 0, assistedSteps: [] }, lastRefillDay: 0, journal: [],
    };
    if (!options.legacy) state.v61 = createLifeV61State();
    return state;
}

export function getLifeObjective(life: LifeState): LifeObjective | null {
    if (!life || !int(life.chapterIndex, 0, LIFE_CHAPTERS.length) || life.chapterIndex === LIFE_CHAPTERS.length) return null;
    const chapter = LIFE_CHAPTERS[life.chapterIndex], step = chapter?.steps[life.stepIndex];
    if (!step) return null;
    const shown = copy(step);
    if (life.v61?.tutorial.servicePhase === 'camp') {
        if(step.id==='life-02-rabbit'){shown.description='把米粒抱到雨棚旁的临时巡诊点。';shown.dialogue='米粒，先去旁边的雨棚请林医生看看。';shown.outcome='米粒到了营地巡诊点，林医生接过了它的护理篮。';}
        if(step.id==='life-05-bedding'){shown.description='在首日配送点取一包清洁垫料，铺好临时护理床位。';}
        if(step.id==='life-06-ward'){shown.outcome='临时巡诊点腾出了第一张干净小床。小岚一起帮了忙。';}
    }
    if (life.v61 && step.id === 'life-34-harvest' && life.v61.firstHarvest.status !== 'legacy') {
        shown.label = '第一畦鲜菜的去处'; shown.verb = '采收并分配两份菜';
        shown.description = '亲手收起两份带根菜株，分到餐碗、供货筐或育苗床位中的两处；确认前可撤回。';
        shown.dialogue = '两份收成，先看看三个地方各需要什么。带根的这份，也能移到新田里。';
        shown.outcome = '两份带根收成已收好，下一步由你安排去处。';
    }
    if (life.v61 && step.id === 'life-35-own-food' && life.v61.firstHarvest.status === 'confirmed' && !life.v61.firstHarvest.committed.includes('bowl')) {
        shown.label = '给米粒准备今天的食物'; shown.verb = '准备基础干草';
        shown.description = '鲜菜已按你的计划供货和移栽，基础干草仍免费提供。以后还可以请米粒尝鲜。';
        shown.dialogue = '今天的鲜菜各有去处，它的饭仍有保障。下一茬，我们再一起尝。';
        shown.outcome = '米粒吃上了今天的食物。鲜菜尝鲜的纪念，留给下一次真实喂菜。';
    }
    if (shown.operation.type === 'care' && !['treat','observe','recheck'].includes(shown.operation.kind)) shown.targetId = life.animals[shown.operation.animalId].locationId;
    return { chapter: copy(chapter), step: shown, chapterIndex: life.chapterIndex, stepIndex: life.stepIndex };
}

const KNOWN_FLAGS = new Set<string>([
    ...[...ALL_STEPS, ...SIDE_STEPS].reduce((keys, step) => keys.concat(step.operation.type === 'flag' ? [step.operation.flag] : []), [] as string[]),
    ...ANIMAL_IDS.reduce((keys, id) => keys.concat([`${id}-rescued`, `${id}-healthy`]), [] as string[]),
    ...BUILDING_IDS.map(id => `${id}-complete`),
    'rabbit-treated', 'rabbit-observed', 'homegrown-fed', 'staff-hired', 'visitor-policy', 'first-opening', 'ledger-reviewed', 'life-complete',
]);
function uniqueStrings(value: unknown, allowed: Set<string>, max: number): value is string[] {
    return Array.isArray(value) && value.length <= max && new Set(value).size === value.length && value.every(v => typeof v === 'string' && allowed.has(v));
}
function keyedNumbers(value: unknown, keys: string[], max: number): boolean {
    return record(value) && Object.keys(value).length === keys.length && keys.every(key => own(value, key) && int(value[key], 0, max));
}
/** Strict validation protects an existing V4 save; invalid additions must never be silently reset. */
export function isLifeState(value: unknown): value is LifeState {
    if (!record(value) || ![1, 2].includes(value.version) || !int(value.day, 1, 36500) || !int(value.chapterIndex, 0, LIFE_CHAPTERS.length) || !int(value.stepIndex, 0, 3)) return false;
    if (value.version === 2 && !isLifeV61State(value.v61, value.day)) return false;
    if (value.version === 1 && value.v61 !== undefined) return false;
    if (value.chapterIndex === LIFE_CHAPTERS.length ? value.stepIndex !== 0 : value.stepIndex >= LIFE_CHAPTERS[value.chapterIndex].steps.length) return false;
    const count = LIFE_CHAPTERS.slice(0, value.chapterIndex).reduce((sum, chapter) => sum + chapter.steps.length, 0) + value.stepIndex;
    if (!Array.isArray(value.completedSteps) || value.completedSteps.length !== count || value.completedSteps.some((id: unknown, index: number) => id !== ALL_STEPS[index].id)) return false;
    if (!keyedNumbers(value.inventory, ITEM_IDS, 99999) || !keyedNumbers(value.purchases, ITEM_IDS, 999999)) return false;
    if (!record(value.animals) || Object.keys(value.animals).length !== ANIMAL_IDS.length) return false;
    for (const id of ANIMAL_IDS) {
        const animal = value.animals[id];
        if (!record(animal) || typeof animal.name !== 'string' || animal.name.length < 1 || animal.name.length > 24 || typeof animal.rescued !== 'boolean') return false;
        if (!['unknown', 'sick', 'recovering', 'healthy'].includes(animal.health) || !['young', 'growing', 'grown'].includes(animal.stage)) return false;
        if (!['growth', 'trust', 'hunger', 'cleanliness', 'comfort'].every(key => int(animal[key], 0, 100)) || !int(animal.treatmentStage, 0, 3)) return false;
        if (animal.stage !== (animal.growth >= 70 ? 'grown' : animal.growth >= 30 ? 'growing' : 'young')) return false;
        if (!getLifeTarget(animal.locationId) || !keyedNumbers(animal.lastCare, CARE_KINDS, value.day) || !keyedNumbers(animal.careCounts, CARE_KINDS, 999999)) return false;
        if (!animal.rescued && (animal.health !== 'unknown' || animal.treatmentStage !== 0)) return false;
        if (animal.rescued && (animal.health === 'unknown' || (id !== 'rabbit' && animal.health !== 'healthy'))) return false;
        if (CARE_KINDS.some(kind => (animal.careCounts[kind] === 0) !== (animal.lastCare[kind] === 0))) return false;
        if (id === 'rabbit' && animal.rescued && ((animal.health === 'sick' && animal.treatmentStage !== 0) || (animal.health === 'recovering' && ![1, 2].includes(animal.treatmentStage)) || (animal.health === 'healthy' && animal.treatmentStage !== 3))) return false;
    }
    if (!record(value.buildings) || Object.keys(value.buildings).length !== BUILDING_IDS.length) return false;
    for (const definition of LIFE_BUILDINGS) {
        const building = value.buildings[definition.id];
        if (!record(building) || !int(building.stage, 0, definition.stages.length) || building.complete !== (building.stage === definition.stages.length)) return false;
        if (![definition.targetId, 'sheltered', 'near-care'].includes(building.placement)) return false;
    }
    if (!uniqueStrings(value.flags, KNOWN_FLAGS, KNOWN_FLAGS.size) || !uniqueStrings(value.prescriptions, new Set(ANIMAL_IDS), 3)) return false;
    if (!record(value.choices) || Object.entries(value.choices).some(([id, choice]) => {
        const step = [...ALL_STEPS, ...SIDE_STEPS].find(item => item.id === id);
        return !step?.choices || !step.choices.some(option => option.id === choice);
    })) return false;
    if (!record(value.sideQuests) || Object.keys(value.sideQuests).length !== LIFE_SIDE_QUESTS.length) return false;
    for (const definition of LIFE_SIDE_QUESTS) {
        const quest = value.sideQuests[definition.id];
        if (!record(quest) || !int(quest.stepIndex, 0, definition.steps.length) || quest.completed !== (quest.stepIndex === definition.steps.length)) return false;
    }
    const crops = value.crops;
    if (!record(crops) || !['empty', 'planted', 'watered', 'ready'].includes(crops.status) || !int(crops.growth, 0, 100) || !int(crops.plantedDay, 0, value.day) || !int(crops.lastWateredDay, 0, value.day) || !int(crops.harvests, 0, 999999)) return false;
    if ((crops.status === 'ready' && crops.growth !== 100) || (['empty', 'planted'].includes(crops.status) && crops.growth !== 0) || (crops.status === 'watered' && crops.growth >= 100)) return false;
    if (!record(value.staff) || typeof value.staff.hired !== 'boolean' || !['care', 'clean', 'guide'].includes(value.staff.role) || !int(value.staff.lastServiceDay, 0, value.day)) return false;
    const business = value.business;
    if (!record(business) || typeof business.opened !== 'boolean' || !int(business.openDays, 0, value.day) || !int(business.lastOpenDay, 0, value.day) || business.opened !== (business.openDays > 0) || (business.openDays === 0) !== (business.lastOpenDay === 0)) return false;
    if (!int(business.visitors) || !int(business.reputation, 0, 100) || !int(business.totalRevenue) || !['quiet', 'guided'].includes(business.policy) || !['', ...EVENT_IDS].includes(business.lastEventId) || !uniqueStrings(business.resolvedEvents, new Set(EVENT_IDS), EVENT_IDS.length)) return false;
    if (!record(value.aid) || typeof value.aid.creditUsed !== 'boolean' || typeof value.aid.grantUsed !== 'boolean' || !int(value.aid.debt, 0, 24) || (!value.aid.creditUsed && value.aid.debt !== 0) || !uniqueStrings(value.aid.assistedSteps, new Set(ALL_STEPS.map(step => step.id)), ALL_STEPS.length)) return false;
    if (!int(value.lastRefillDay, 0, value.day) || !Array.isArray(value.journal) || value.journal.length > 160 || value.journal.some((line: unknown) => typeof line !== 'string' || line.length > 500)) return false;
    if(value.version===2){
        const v=value.v61 as LifeV61State,t=v.tutorial,f=v.firstHarvest;
        if(t.mode==='new'){
            if(value.completedSteps.includes('life-03-diagnose')&&t.inspected.length!==3)return false;
            if(t.clearGround>0&&t.servicePhase==='camp')return false;
            if(value.completedSteps.includes('life-09-observe')&&t.clearGround!==2)return false;
            if(value.completedSteps.includes('life-15-feed')&&(!t.diaryClaimed||t.servicePhase!=='town'))return false;
        }
        if(f.status==='picked'&&(f.picked===1?crops.status!=='ready':crops.status!=='empty'||crops.harvests<1))return false;
        if(f.status==='confirmed'&&(crops.harvests<1||f.committed.includes('seedbed')&&!v.secondPlot))return false;
        if(v.basicMealCompleted&&(f.status!=='confirmed'||f.committed.includes('bowl')||value.animals.rabbit.careCounts.feed<2))return false;
    }
    // A structurally valid but half-written checkpoint is still unsafe: completed outcomes must remain present.
    for (const step of ALL_STEPS.slice(0, count)) {
        const op = step.operation;
        if (step.choices?.length && !own(value.choices, step.id)) return false;
        if (op.type === 'move') {
            if (!value.animals[op.animalId].rescued || !value.buildings[op.buildingId].complete) return false;
        } else if (op.type === 'rest') {
            if (value.day < 2) return false;
        } else if (!stepSatisfied(value as LifeState, step)) return false;
    }
    for (const definition of LIFE_SIDE_QUESTS) for (const step of definition.steps.slice(0, value.sideQuests[definition.id].stepIndex)) {
        if (!stepSatisfied(value as LifeState, step) || (step.choices?.length && !own(value.choices, step.id))) return false;
    }
    return true;
}

interface Transaction { life: LifeState; wallet: LifeWallet; context: LifeContext; events: string[]; relocation?: LifeRelocation }
function near(tx: Transaction, targetId: string): string | null {
    const target = resolveLifeTarget(tx.life, targetId);
    if (!target) return '这个地点不存在，请从地图重新选择。';
    if (tx.context.driving) return '先停好车、下车，再和这里的人或物互动。';
    const point = tx.context.position;
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.z) || Math.hypot(point.x - target.position.x, point.z - target.position.z) > LIFE_INTERACTION_RADIUS)
        return `请先走到${target.label}附近，再完成这件事。`;
    return null;
}
function needFlags(life: LifeState, flags: string[] = []): string | null {
    if (flags.every(key => has(life, key))) return null;
    return '相关前置事项还没有完成，请先查看园长手册中的当前剧情。';
}
function charge(tx: Transaction, coins: number, parts = 0, materials: Record<string, number> = {}): string | null {
    if (tx.wallet.coins < coins) return `还差${coins - tx.wallet.coins}金币。可先经营、出售收成，或回园长手册领取应急援助。`;
    if (tx.wallet.parts < parts) return `还差${parts - tx.wallet.parts}零件。请查看园长手册旁的应急援助。`;
    for (const [id, quantity] of Object.entries(materials)) if ((tx.life.inventory[id] || 0) < quantity)
        return `还缺${LIFE_ITEMS.find(item => item.id === id)?.name || id} ${quantity - (tx.life.inventory[id] || 0)}份，请到对应店铺采购。`;
    tx.wallet.coins -= coins; tx.wallet.parts -= parts;
    for (const [id, quantity] of Object.entries(materials)) tx.life.inventory[id] -= quantity;
    return null;
}
function addInventory(life: LifeState, additions: Record<string, number>): void {
    for (const [id, quantity] of Object.entries(additions)) life.inventory[id] += quantity;
}
function tickCrops(life: LifeState, actions = 1): void {
    if (life.crops.status !== 'watered') return;
    life.crops.growth = bounded(life.crops.growth + actions * 34);
    if (life.crops.growth === 100) life.crops.status = 'ready';
}
function buy(tx: Transaction, itemId: string, quantity: number): string | null {
    const item = LIFE_ITEMS.find(entry => entry.id === itemId);
    if (!item) return '店里没有这件物品。';
    if (item.id === 'vegetables') return '晨露叶菜是你亲自种出的收获物，请到菜畦播种、浇水和采收。';
    const distance = near(tx, item.targetId); if (distance) return distance;
    if (!has(tx.life, 'charter')) return '先到园长手册接过钥匙，再使用园区采购账目。';
    if (!int(quantity, 1, 20)) return '一次采购数量必须是1至20份的整数。';
    if (item.requiresPrescription && !tx.life.prescriptions.includes(item.requiresPrescription)) return '需要先请林医生检查并开具本次处方，不能直接购买护理药包。';
    if (item.requiresPrescription && (tx.life.animals[item.requiresPrescription].treatmentStage > 0 || tx.life.inventory[item.id] > 0)) return '这次疗程的护理包已经领到或使用，请按记录观察、复查，不必重复购买。';
    if (item.requiresPrescription && quantity !== 1) return '本次处方只需要一份护理包。';
    if (tx.life.inventory[item.id] + quantity > 99999 || tx.life.purchases[item.id] + quantity > 999999) return '库存记录已满，请先使用现有物资。';
    if (tx.life.v61 && !tx.life.completedSteps.includes('life-15-feed')) {
        const needed = ({medicine:1,bedding:1,timber:8} as Record<string,number>)[itemId] || 0;
        const essential = Math.min(quantity, Math.max(0, needed - tx.life.purchases[itemId]));
        if (essential < quantity) { const budgetLife=copy(tx.life);budgetLife.purchases[itemId]+=essential; const guard=canSpendLifeReserved(budgetLife,{coins:tx.wallet.coins-essential*item.price,parts:tx.wallet.parts},{coins:(quantity-essential)*item.price}); if(guard)return guard; }
    }
    const cost = charge(tx, item.price * quantity); if (cost) return cost;
    tx.life.inventory[item.id] += quantity; tx.life.purchases[item.id] += quantity;
    tx.events.push(`购买${item.name}×${quantity}，支付${item.price * quantity}金币。`);
    return null;
}
function build(tx: Transaction, buildingId: string, desiredStage?: number, choice?: string): string | null {
    const definition = LIFE_BUILDINGS.find(entry => entry.id === buildingId);
    if (!definition) return '没有找到这项建设。';
    const distance = near(tx, definition.targetId); if (distance) return distance;
    if (!has(tx.life, definition.unlockFlag)) return '这项建设还未解锁，请先完成相关剧情勘察。';
    const state = tx.life.buildings[buildingId];
    if (state.complete) return '这项建设已经完成，不会再次扣除费用和材料。';
    if (desiredStage !== undefined && desiredStage !== state.stage + 1) return '请按顺序完成前一阶段施工。';
    if (choice && !['sheltered', 'near-care'].includes(choice)) return '这个布置选项不存在。';
    if (buildingId === 'warmhouse' && tx.life.v61?.tutorial.mode === 'new' && tx.life.v61.tutorial.clearGround < 2) return '先清理两处地基，再确定小屋朝向。';
    if (buildingId === 'bridge' && tx.life.v61 && tx.life.v61.bridgeType === 'unset') tx.life.v61.bridgeType='straight';
    const stage = definition.stages[state.stage], cost = charge(tx, stage.coins, stage.parts, stage.materials); if (cost) return cost;
    state.stage++;
    if (buildingId === 'warmhouse' && state.stage === 1) state.placement = choice || 'sheltered';
    state.complete = state.stage === definition.stages.length;
    tx.events.push(`${definition.name}：${stage.label}已完成，施工进度已保存。`);
    if (state.complete) {
        flag(tx.life, `${buildingId}-complete`);
        if (buildingId === 'treehouse' && tx.life.animals.monkey.rescued) {
            const animal = tx.life.animals.monkey; animal.locationId = 'life-orchard'; animal.comfort = bounded(animal.comfort + 35); grow(animal, 15);
            tx.events.push('栗子从临时草坪迁入自己的树屋。');
        }
        if (buildingId === 'quiet-path') tx.life.animals.rabbit.comfort = bounded(tx.life.animals.rabbit.comfort + 20);
    }
    return null;
}
function care(tx: Transaction, animalId: string, rawKind: string, milestone?: LifeStep, basic = false): string | null {
    const definition = LIFE_ANIMALS.find(entry => entry.id === animalId);
    if (!definition) return '没有找到这位动物伙伴。';
    if (basic && animalId !== 'rabbit') return '基础干草只适合米粒，请为其他伙伴准备各自的食物。';
    const kind = (rawKind === 'comfort' ? 'play' : rawKind) as LifeCareKind;
    if (!CARE_KINDS.includes(kind)) return '请选择喂食、清洁、陪伴，或病例中的护理、观察、复查。';
    const animal = tx.life.animals[definition.id];
    if (!animal.rescued) return `你还没有遇见${animal.name}，请先继续它的相遇剧情。`;
    const targetId = kind === 'recheck' ? 'life-clinic' : ['treat', 'observe'].includes(kind) ? 'life-ward' : animal.locationId;
    const distance = near(tx, targetId); if (distance) return distance;
    const op = milestone?.operation.type === 'care' ? milestone.operation : null;
    const storyCare = !!op && op.animalId === animalId && op.kind === kind && !stepSatisfied(tx.life, milestone!);
    if (kind === 'treat') {
        if (definition.id !== 'rabbit' || !tx.life.prescriptions.includes('rabbit')) return '目前没有这位动物的有效处方，请先和林医生沟通。';
        if (!tx.life.buildings.ward.complete || animal.locationId !== 'life-ward') return '先整理隔离床位，并把米粒安置进去再护理。';
        if (animal.treatmentStage > 0) return '这次护理已经完成，下一步是观察与复查，不会再次用药。';
        const cost = charge(tx, 0, 0, { medicine: 1 }); if (cost) return cost;
        animal.health = 'recovering'; animal.treatmentStage = 1; animal.comfort = bounded(animal.comfort + 15); flag(tx.life, 'rabbit-treated');
    } else if (kind === 'observe') {
        if (tx.life.v61?.tutorial.mode === 'new' && tx.life.v61.tutorial.clearGround < 2) return '先和梁叔清理两处地基，再回来记录米粒的变化；无需等倒计时。';
        if (definition.id !== 'rabbit' || animal.health !== 'recovering' || animal.treatmentStage !== 1) return '先完成本次处方护理；已有观察记录无需重复填写。';
        if (animal.locationId !== 'life-ward') return '请先把米粒安置到隔离床位。';
        animal.treatmentStage = 2; animal.trust = bounded(animal.trust + 5); flag(tx.life, 'rabbit-observed');
    } else if (kind === 'recheck') {
        if (definition.id !== 'rabbit' || animal.treatmentStage !== 2) return '需要先完成护理和观察记录，才能请林医生复查。';
        if (!tx.life.buildings.warmhouse.complete) return '先修好干燥的照护棚，复查后米粒才有合适的长期环境。';
        animal.health = 'healthy'; animal.treatmentStage = 3; animal.hunger = Math.max(animal.hunger, 45); animal.trust = bounded(animal.trust + 10); grow(animal, 15); flag(tx.life, 'rabbit-healthy');
    } else {
        if (animal.health !== 'healthy') return '它现在需要先按病例完成护理和复查，日常活动等恢复后再开始。';
        if (animal.lastCare[kind] === tx.life.day && !storyCare) return `今天已经完成${animal.name}的这项照护，换一种活动，或主动休息到新的游戏日。`;
        if (kind === 'feed') {
            const fallback = !!tx.life.v61 && milestone?.id === 'life-35-own-food' && tx.life.v61.firstHarvest.status === 'confirmed' && !tx.life.v61.firstHarvest.committed.includes('bowl');
            const free = (basic || fallback) && definition.id === 'rabbit';
            const food = free ? 'basic-hay' : op?.itemId || (definition.id === 'rabbit' && tx.life.inventory.vegetables > 0 ? 'vegetables' : definition.foodItem);
            if (!free && food !== definition.foodItem && !(definition.id === 'rabbit' && food === 'vegetables')) return '这种食物不适合它，请使用对应的专用饲料。';
            if (!free) { const cost = charge(tx, 0, 0, { [food]: 1 }); if (cost) return cost; }
            if (free && tx.life.v61) { tx.life.v61.freeHayLastDay = tx.life.day; if (fallback) tx.life.v61.basicMealCompleted = true; }
            animal.hunger = bounded(animal.hunger + 35); animal.trust = bounded(animal.trust + 7); grow(animal, 10);
            if (food === 'vegetables') flag(tx.life, 'homegrown-fed');
            tx.events.push(`${animal.name}吃下了一份${free ? '免费基础干草' : LIFE_ITEMS.find(item => item.id === food)?.name}。`);
        } else if (kind === 'clean') {
            if (!tx.life.buildings[definition.buildingId].complete) return '请先完成它的长期住处，再进行日常环境维护。';
            const cost = charge(tx, 0, 0, { water: 1 }); if (cost) return cost;
            animal.cleanliness = bounded(animal.cleanliness + 35); animal.comfort = bounded(animal.comfort + 12); grow(animal, 8);
        } else {
            if (!tx.life.buildings[definition.buildingId].complete) return '先为它建好适合的活动环境，再开展这项陪伴互动。';
            animal.trust = bounded(animal.trust + 10); animal.comfort = bounded(animal.comfort + 10); grow(animal, 15);
        }
    }
    animal.lastCare[kind] = tx.life.day; animal.careCounts[kind]++;
    tx.events.push(`${animal.name}的${{ feed: '喂养', clean: '清洁', play: '陪伴', treat: '处方护理', observe: '观察', recheck: '复查' }[kind]}记录已保存。`);
    return null;
}

function farm(tx: Transaction, action: 'plant' | 'water' | 'harvest'): string | null {
    const distance = near(tx, 'life-garden'); if (distance) return distance;
    if (!has(tx.life, 'charter')) return '先接过园长钥匙，再照料农场。';
    const crops = tx.life.crops;
    if (tx.life.v61?.firstHarvest.status === 'picked') return '先确认菜篮中这两份带根收成，再开始下一轮种植。';
    if (action === 'plant') {
        if (crops.status !== 'empty') return '这块菜畦已经种下作物，请先照料并收获这一茬。';
        const cost = charge(tx, 0, 0, { seeds: 1 }); if (cost) return cost;
        crops.status = 'planted'; crops.growth = 0; crops.plantedDay = tx.life.day;
        tx.events.push('已消耗一份种子。菜畦播种完成，下一步浇水。');
    } else if (action === 'water') {
        if (crops.status === 'empty') return '先在菜畦播种，再浇水。';
        if (crops.status !== 'planted') return '这一茬已浇好水。去建设、照护或休息，作物会随实际行动继续成长。';
        const cost = charge(tx, 0, 0, { water: 1 }); if (cost) return cost;
        crops.status = 'watered'; crops.growth = 0; crops.lastWateredDay = tx.life.day;
        tx.events.push('菜畦已浇水，完成三次有效生活行动即可成熟。');
    } else {
        if (crops.status !== 'ready') return crops.status === 'watered' ? '叶菜还没成熟。完成建设、照护或主动休息，再回来采收。' : '现在没有成熟作物可收获，请先播种并浇水。';
        if (tx.life.v61 && ['unseen','picked'].includes(tx.life.v61.firstHarvest.status)) return '请点选两株带根的菜，再把菜篮分到两处目标，确认这次分配。';
        const vegetables = tx.life.v61?.secondPlot ? 4 : 3;
        addInventory(tx.life, { vegetables, seeds: 1 }); crops.status = 'empty'; crops.growth = 0; crops.harvests++;
        tx.events.push(`采收晨露叶菜${vegetables}份，留下种子1份，可以继续种下一茬。`);
    }
    return null;
}
function assignStaff(tx: Transaction, role: string): string | null {
    const distance = near(tx, 'life-staff'); if (distance) return distance;
    const canonical = ({ feeding: 'care', cleaning: 'clean', patrol: 'guide' } as Record<string, string>)[role] || role;
    if (!['care', 'clean', 'guide'].includes(canonical)) return '请选择动物照护、环境清洁或游客导览岗位。';
    if (!ANIMAL_IDS.every(id => tx.life.animals[id].rescued)) return '先安置三位住客，再和小岚商量园区的长期分工。';
    if (tx.life.staff.hired && tx.life.staff.role === canonical) return '小岚已经在这个岗位，不需要重复安排或支付。';
    if (!tx.life.staff.hired) { const cost = charge(tx, 8); if (cost) return cost; }
    tx.life.staff.hired = true; tx.life.staff.role = canonical as LifeState['staff']['role']; flag(tx.life, 'staff-hired');
    tx.events.push(`小岚负责${{ care: '动物照护', clean: '环境清洁', guide: '游客导览' }[tx.life.staff.role]}，岗位已保存。`);
    return null;
}
function setPolicy(tx: Transaction, choice?: string): string | null {
    const distance = near(tx, 'life-gate'); if (distance) return distance;
    if (!tx.life.buildings['visitor-gate'].complete) return '先把游客入口与导览设施建好。';
    if (!choice || !['quiet', 'guided'].includes(choice)) return '请选择安静游园或分组导览。';
    if (has(tx.life, 'visitor-policy') && tx.life.business.policy === choice) return '园区已经采用这种接待方式。';
    tx.life.business.policy = choice as 'quiet' | 'guided'; flag(tx.life, 'visitor-policy');
    tx.events.push(choice === 'quiet' ? '园区采用安静游园，接待规模更小。' : '园区采用分组导览，接待收入较高，需留意动物状态。');
    return null;
}
function open(tx: Transaction): string | null {
    const distance = near(tx, 'life-gate'); if (distance) return distance;
    const life = tx.life, business = life.business;
    if (!life.buildings['visitor-gate'].complete || !life.staff.hired || !has(life, 'visitor-policy')) return '先完成游客入口、安排小岚岗位，并选择接待方式。';
    if (business.lastOpenDay === life.day) return '这个游戏日已经接待过游客，收入已结算。到经营小屋主动休息后再迎接下一天。';
    for (const definition of LIFE_ANIMALS) {
        const animal = life.animals[definition.id];
        if (!animal.rescued || animal.health !== 'healthy' || !life.buildings[definition.buildingId].complete) return `先为${animal.name}完成恢复和合适的长期住处，再开放园区。`;
        if (animal.hunger < 18) return `${animal.name}饿了，先给它喂食再接待游客。`;
        if (animal.cleanliness < 18) return `${animal.name}的住处需要清洁，先去照顾它。`;
        if (animal.comfort < 15) return `${animal.name}需要安静和陪伴，请先去看看它。`;
    }
    // Events are finite stories, not a mandatory repeated paywall before each day of income.
    const event = LIFE_BUSINESS_EVENTS.find(item => !business.resolvedEvents.includes(item.id));
    const visitors = (business.policy === 'quiet' ? 6 : 8) + (life.staff.role === 'guide' ? 2 : 0) + Math.min(3, Math.floor(business.reputation / 25));
    const revenue = visitors * 6 - 6;
    tx.wallet.coins += revenue; business.totalRevenue += revenue; business.visitors += visitors; business.openDays++;
    business.lastOpenDay = life.day; business.opened = true; business.reputation = bounded(business.reputation + 3);
    business.lastEventId = event?.id || ''; flag(life, 'first-opening');
    for (const id of ANIMAL_IDS) {
        const animal = life.animals[id]; animal.hunger = bounded(animal.hunger - 6); animal.cleanliness = bounded(animal.cleanliness - 4);
        animal.comfort = bounded(animal.comfort - (life.buildings['quiet-path'].complete || business.policy === 'quiet' ? 2 : 6));
    }
    tx.events.push(`第${life.day}天接待${visitors}位游客，门票扣除6金币值班成本后收入${revenue}金币。`);
    if (event) tx.events.push(`${event.title}：可到游客等候区处理。`);
    return null;
}
function resolveEvent(tx: Transaction, choice?: string): string | null {
    const distance = near(tx, 'life-visitors'); if (distance) return distance;
    const business = tx.life.business, event = LIFE_BUSINESS_EVENTS.find(item => item.id === business.lastEventId);
    if (!event || business.resolvedEvents.includes(event.id)) return '当前来访事项已经处理，没有可重复领取的事件奖励。';
    const selected = event.choices.find(option => option.id === choice);
    if (!selected) return '请选择你想怎样处理这件来访小事。';
    business.resolvedEvents.push(event.id); business.reputation = bounded(business.reputation + selected.reputation);
    for (const id of ANIMAL_IDS) if (tx.life.animals[id].rescued && (!selected.animalId || selected.animalId === id)) {
        const animal = tx.life.animals[id]; animal.comfort = bounded(animal.comfort + selected.comfort);
        animal.trust = bounded(animal.trust + selected.trust);
    }
    tx.events.push(selected.outcome);
    note(tx.life, `「${event.title}」${selected.label}：${selected.outcome}`);
    return null;
}
function rest(tx: Transaction): string | null {
    if (tx.life.v61?.firstHarvest.status === 'picked') return '先确认菜篮分配，再结束今天。';
    if (tx.life.v61?.firstHarvest.status === 'confirmed' && tx.life.animals.rabbit.locationId === 'life-garden') tx.life.animals.rabbit.locationId = tx.life.v61.firstHarvest.returnLocation;
    const atHouse = near(tx, 'life-ledger'), atHome = near(tx, 'life-arrival');
    if (atHouse && atHome) return atHouse;
    if (!has(tx.life, 'charter')) return '先接过园长钥匙，再安排园区生活。';
    if (tx.life.day >= 36500) return '园区日历已经到达保存上限，本次不推进日期。';
    const life = tx.life; life.day++;
    for (const definition of LIFE_ANIMALS) {
        const animal = life.animals[definition.id]; if (!animal.rescued) continue;
        animal.hunger = Math.max(8, animal.hunger - 10); animal.cleanliness = Math.max(8, animal.cleanliness - 6);
        animal.comfort = Math.max(12, animal.comfort - (life.buildings[definition.buildingId].complete ? 2 : 5));
        // Deliberately no health deterioration, death, medication consumption or real-clock calculation.
        if (life.staff.hired && life.staff.role === 'care' && animal.health === 'healthy' && animal.hunger < 70) {
            const food = definition.id === 'rabbit' && life.inventory.vegetables > 0 ? 'vegetables' : definition.foodItem;
            if (life.inventory[food] > 0) {
                life.inventory[food]--; animal.hunger = bounded(animal.hunger + 30); animal.trust = bounded(animal.trust + 3); grow(animal, 6);
                tx.events.push(`小岚消耗一份库存食物，照顾了${animal.name}。`);
            }
        }
    }
    if (life.staff.hired && life.staff.role === 'clean' && life.inventory.water > 0) {
        life.inventory.water--; for (const id of ANIMAL_IDS) if (life.animals[id].rescued) life.animals[id].cleanliness = bounded(life.animals[id].cleanliness + 15);
        tx.events.push('小岚消耗一份清水，维护了园区清洁。');
    }
    if (life.staff.hired) life.staff.lastServiceDay = life.day;
    tickCrops(life, 2); tx.events.push(`休息结束，现在是园区第${life.day}天。剧情、施工和照护记录全部保留。`);
    return null;
}

function stepSatisfied(life: LifeState, step: LifeStep): boolean {
    const op = step.operation;
    switch (op.type) {
        case 'flag': return has(life, op.flag);
        case 'rescue': return life.animals[op.animalId].rescued;
        case 'diagnose': return life.prescriptions.includes(op.animalId);
        case 'buy': return life.purchases[op.itemId] >= op.minimumTotal;
        case 'build': return life.buildings[op.buildingId].stage >= op.stage;
        case 'care': {
            const animal = life.animals[op.animalId];
            if (op.kind === 'treat') return animal.treatmentStage >= 1;
            if (op.kind === 'observe') return animal.treatmentStage >= 2;
            if (op.kind === 'recheck') return animal.treatmentStage >= 3;
            if (op.itemId === 'vegetables' && !has(life, 'homegrown-fed') && !life.v61?.basicMealCompleted) return false;
            return animal.careCounts[op.kind] >= (op.minimumCount || 1);
        }
        case 'move': return life.animals[op.animalId].locationId === op.destination && life.buildings[op.buildingId].complete;
        case 'plant': return life.crops.status !== 'empty' || life.crops.harvests > 0;
        case 'water': return life.crops.lastWateredDay > 0;
        case 'harvest': return life.crops.harvests > 0;
        case 'staff': return life.staff.hired;
        case 'policy': return has(life, 'visitor-policy');
        case 'open': return life.business.openDays >= op.minimumDays;
        case 'event': return life.business.resolvedEvents.includes(EVENT_IDS[0]);
        case 'rest': return life.business.lastOpenDay > 0 && life.day > life.business.lastOpenDay;
        case 'ledger': return has(life, 'ledger-reviewed');
        case 'celebrate': return has(life, 'life-complete');
    }
}

function executeStep(tx: Transaction, step: LifeStep, choice?: string): string | null {
    const distance = near(tx, step.targetId); if (distance) return distance;
    if (step.choices?.length && choice !== undefined && !step.choices.some(item => item.id === choice)) return '这个剧情选项不存在，请选择页面上提供的选项。';
    if (!step.choices?.length && choice !== undefined) return '这一步没有额外选项，请按当前提示操作。';
    const selected = choice || step.choices?.[0]?.id;
    if (step.choices?.length && selected) tx.life.choices[step.id] = selected;
    if (stepSatisfied(tx.life, step)) {
        if (step.operation.type === 'staff' && selected && tx.life.staff.role !== selected) return assignStaff(tx, selected);
        if (step.operation.type === 'policy' && selected && tx.life.business.policy !== selected) return setPolicy(tx, selected);
        if (step.operation.type === 'build' && step.operation.buildingId === 'warmhouse' && step.operation.stage === 1 && selected)
            tx.life.buildings.warmhouse.placement = selected;
        tx.events.push('你已经提前完成了这件事，手册记录已核对，不会重复收费或消耗物品。'); return null;
    }
    const op = step.operation;
    switch (op.type) {
        case 'flag': {
            const needed = needFlags(tx.life, op.needs); if (needed) return needed;
            flag(tx.life, op.flag); if (op.inventory) addInventory(tx.life, op.inventory);
            tx.wallet.coins += op.coins || 0; tx.wallet.parts += op.parts || 0;
            return null;
        }
        case 'rescue': {
            const needed = needFlags(tx.life, op.needs); if (needed) return needed;
            const animal = tx.life.animals[op.animalId]; animal.rescued = true; animal.health = op.animalId === 'rabbit' ? 'sick' : 'healthy';
            animal.locationId = op.destination; animal.trust = 10; animal.comfort = 45; animal.hunger = op.animalId === 'penguin' ? 50 : 35;
            flag(tx.life, `${op.animalId}-rescued`); if (animal.health === 'healthy') flag(tx.life, `${op.animalId}-healthy`);
            return null;
        }
        case 'diagnose':
            if (tx.life.v61?.tutorial.mode === 'new' && tx.life.v61.tutorial.inspected.length !== 3) return '先点选怕冷、缺干垫、怕吵三处观察线索，再请林医生检查。';
            if (!tx.life.animals[op.animalId].rescued) return '先把需要检查的动物带回，再建立病例。';
            if (op.animalId !== 'rabbit') return '这位伙伴当前没有需要药物护理的病例。';
            tx.life.prescriptions.push(op.animalId); return null;
        case 'buy': return buy(tx, op.itemId, Math.max(1, op.minimumTotal - tx.life.purchases[op.itemId]));
        case 'build': return build(tx, op.buildingId, op.stage, selected);
        case 'care': return care(tx, op.animalId, op.kind, step);
        case 'move': {
            const animal = tx.life.animals[op.animalId];
            if (!animal.rescued) return '先完成这位伙伴的救援。';
            if (!tx.life.buildings[op.buildingId].complete) return '目的地还没建好，请先完成它的住处。';
            if (op.destination !== 'life-ward' && animal.health !== 'healthy') return '先完成护理和复查，再搬入长期活动区。';
            const definition = LIFE_ANIMALS.find(item => item.id === op.animalId)!;
            if (op.destination !== 'life-ward' && definition.buildingId !== op.buildingId) return '这处环境不适合它，请使用它自己的住处。';
            animal.locationId = op.destination; animal.comfort = bounded(animal.comfort + 25); animal.trust = bounded(animal.trust + 5); grow(animal, 10);
            return null;
        }
        case 'plant': case 'water': case 'harvest': return farm(tx, op.type);
        case 'staff': return assignStaff(tx, selected || op.role);
        case 'policy': return setPolicy(tx, selected);
        case 'open': return open(tx);
        case 'event': return resolveEvent(tx, selected);
        case 'rest': return rest(tx);
        case 'ledger':
            if (selected === 'repay' && tx.life.aid.debt > 0 && tx.wallet.coins >= tx.life.aid.debt) {
                tx.wallet.coins -= tx.life.aid.debt; tx.events.push(`已偿还唐掌柜${tx.life.aid.debt}金币记账。`); tx.life.aid.debt = 0;
            } else if (tx.life.aid.debt > 0) tx.events.push(`保留药房记账${tx.life.aid.debt}金币，日后可在经营小屋偿还。`);
            flag(tx.life, 'ledger-reviewed'); return null;
        case 'celebrate':
            if (!ANIMAL_IDS.every(id => tx.life.animals[id].rescued && tx.life.animals[id].health === 'healthy') || tx.life.business.openDays < 2) return '先安置好三位住客并完成两次开园，再请周伯来看看。';
            flag(tx.life, 'life-complete'); for (const id of ANIMAL_IDS) { grow(tx.life.animals[id], 12); tx.life.animals[id].trust = bounded(tx.life.animals[id].trust + 10); }
            return null;
    }
}
function completeCurrent(tx: Transaction): void {
    const objective = getLifeObjective(tx.life); if (!objective) return;
    const life = tx.life;
    life.completedSteps.push(objective.step.id); life.stepIndex++;
    tx.events.push(objective.step.outcome); note(life, objective.step.outcome);
    if (life.stepIndex === objective.chapter.steps.length) {
        life.chapterIndex++; life.stepIndex = 0;
        tx.wallet.coins += objective.chapter.reward.coins; tx.wallet.parts += objective.chapter.reward.parts;
        tx.events.push(`${objective.chapter.title}完成，获得${objective.chapter.reward.coins}金币和${objective.chapter.reward.parts}零件园区补给。`);
    }
}
function sameOperation(action: LifeAction, step: LifeStep): boolean {
    const op = step.operation;
    if (action.type === 'buy' && op.type === 'buy') return action.itemId === op.itemId;
    if (action.type === 'build' && op.type === 'build') return action.buildingId === op.buildingId;
    if (action.type === 'care' && op.type === 'care') return action.animalId === op.animalId && (action.kind === 'comfort' ? 'play' : action.kind) === op.kind;
    if (action.type === 'aid' && op.type === 'buy') return true;
    return action.type === op.type;
}

function aid(tx: Transaction, kind?: 'credit' | 'grant' | 'supplies'): string | null {
    const life = tx.life;
    if (!has(life, 'charter')) return '请先接过园长手册，领取周伯留下的起步物资。';
    const selected = kind || (life.aid.grantUsed ? 'supplies' : 'grant');
    if (selected === 'credit') {
        const distance = near(tx, 'life-pharmacy'); if (distance) return distance;
        if (life.aid.creditUsed) return '唐掌柜的紧急处方记账已经使用过一次；已有药包和债务都保留在账本里。';
        if (!life.prescriptions.includes('rabbit')) return '先让林医生开具处方，掌柜才能为这次护理记账。';
        if (life.animals.rabbit.treatmentStage > 0 || life.inventory.medicine > 0) return '本次药包已经领取或使用，无需再记账。';
        if (tx.wallet.coins >= 24) return '园区目前足够支付本次24金币护理包，请按正常采购结算。';
        life.aid.creditUsed = true; life.aid.debt = 24; life.inventory.medicine++; life.purchases.medicine++;
        tx.events.push('唐掌柜先交付一份护理包，24金币债务记入账本；没有扣成负数。'); return null;
    }
    const distance = near(tx, 'life-arrival'); if (distance) return distance;
    if (selected === 'grant') {
        if (life.aid.grantUsed) return '周伯的应急现金补助已经领取，不能重复发放。';
        if (tx.wallet.coins >= 100 && tx.wallet.parts >= 12) return '现有资金和零件充足，先使用园区库存；应急补助留给真正短缺时。';
        life.aid.grantUsed = true; tx.wallet.coins += 120; tx.wallet.parts += 12;
        tx.events.push('领取一次应急补助：120金币、12零件。此项不需要观看广告。'); return null;
    }
    // Last-resort, current-checkpoint-only in-kind relief: cannot be repeated for the same objective.
    const objective = getLifeObjective(life);
    if (!objective) return '主线已经完成，园区可通过开园和种植继续经营。';
    if (life.aid.assistedSteps.includes(objective.step.id)) return '这一步的应急物资已经领取，请使用现有物资完成当前事项。';
    const op = objective.step.operation, required: Record<string, number> = {};
    let coins = 0, parts = 0;
    if (op.type === 'build') {
        const definition = LIFE_BUILDINGS.find(entry => entry.id === op.buildingId)!, stage = definition.stages[life.buildings[op.buildingId].stage];
        if (!stage) return '这项建设已经完成，无需补助。';
        Object.assign(required, stage.materials); coins = Math.max(0, stage.coins - tx.wallet.coins); parts = Math.max(0, stage.parts - tx.wallet.parts);
    } else if (op.type === 'buy') {
        const item = LIFE_ITEMS.find(entry => entry.id === op.itemId)!;
        if (item.requiresPrescription && !life.prescriptions.includes(item.requiresPrescription)) return '护理物资仍需要林医生的处方。';
        const quantity = Math.max(0, op.minimumTotal - life.purchases[op.itemId]);
        // Purchase assistance supplies the precise shortfall in cash; the actual shop transaction remains necessary.
        coins = Math.max(0, item.price * quantity - tx.wallet.coins);
    } else if (op.type === 'care') {
        if (op.kind === 'treat') required.medicine = 1;
        else if (op.kind === 'clean') required.water = 1;
        else if (op.kind === 'feed') required[op.itemId || LIFE_ANIMALS.find(entry => entry.id === op.animalId)!.foodItem] = 1;
    } else if (op.type === 'plant') required.seeds = 1;
    else if (op.type === 'water') required.water = 1;
    else if (op.type === 'staff') coins = Math.max(0, 8 - tx.wallet.coins);
    const missing: Record<string, number> = {};
    for (const [id, quantity] of Object.entries(required)) if (life.inventory[id] < quantity) missing[id] = quantity - life.inventory[id];
    if (!coins && !parts && !Object.keys(missing).length) return '当前事项没有缺少必需物资，请按手册提示到现场继续。';
    if (missing.medicine && !life.prescriptions.includes('rabbit')) return '请先取得林医生的处方。';
    life.aid.assistedSteps.push(objective.step.id); tx.wallet.coins += coins; tx.wallet.parts += parts; addInventory(life, missing);
    tx.events.push('当前事项的短缺物资已经补齐，只补这一阶段，不改变其他钱包或旧救援进度。');
    return null;
}

/** Immutable transactional reducer. On every rejected action the original wallet/state are returned unchanged. */
export function reduceLife(life: LifeState, action: LifeAction, context: LifeContext, wallet: LifeWallet): LifeResult {
    const safeWallet = record(wallet) && int(wallet.coins) && int(wallet.parts);
    const reject = (message: string): LifeResult => ({ life: isLifeState(life) ? copy(life) : life, coins: wallet?.coins, parts: wallet?.parts, ok: false, message, events: [] });
    if (!isLifeState(life)) return reject('生活存档不完整或版本不受支持，已保护原记录，请先恢复有效存档。');
    if (!safeWallet) return reject('园区钱包数据无效，已停止这次操作并保护原记录。');
    if (!record(action) || typeof action.type !== 'string') return reject('没有识别到有效的生活操作。');
    if (!record(context) || !record(context.position) || !Number.isFinite(context.position.x) || !Number.isFinite(context.position.z) || (context.driving !== undefined && typeof context.driving !== 'boolean')) return reject('没有取得有效的现场位置，请先回到世界场景。');
    const tx: Transaction = { life: copy(life), wallet: { coins: wallet.coins, parts: wallet.parts }, context, events: [] };
    let error: string | null = null, completed = false, productive = false;
    const objective = getLifeObjective(tx.life);
    if (['inspect','tutorial','travel','discover','first-harvest','expand-plot','bridge-plan'].includes(action.type)) { error = v61Action(tx, action); productive = action.type === 'first-harvest' && action.kind === 'confirm' || action.type === 'tutorial' && action.event === 'clear-ground'; }
    else if (action.type === 'basic-feed') { error = care(tx, action.animalId, 'feed', objective?.step, true); productive = true; }
    else if (action.type === 'step') {
        if (!objective || objective.step.id !== action.stepId) return reject(life.completedSteps.includes(action.stepId) ? '这一步已经完成，不会重复扣款、扣物品或发奖。' : '请按园长手册完成当前事项，不能跳过前面的过程。');
        error = executeStep(tx, objective.step, action.choice);
        if (!error) { completeCurrent(tx); completed = true; productive = true; }
    } else if (action.type === 'buy') error = buy(tx, action.itemId, action.quantity ?? 1);
    else if (action.type === 'build') { error = build(tx, action.buildingId, undefined, action.choice); productive = true; }
    else if (action.type === 'care') { error = care(tx, action.animalId, action.kind, objective && sameOperation(action, objective.step) ? objective.step : undefined); productive = true; }
    else if (action.type === 'plant' || action.type === 'water' || action.type === 'harvest') { error = farm(tx, action.type); productive = action.type === 'harvest'; }
    else if (action.type === 'staff') error = assignStaff(tx, action.role);
    else if (action.type === 'policy') error = setPolicy(tx, action.choice);
    else if (action.type === 'open') { error = open(tx); productive = true; }
    else if (action.type === 'event') { error = resolveEvent(tx, action.choice); productive = true; }
    else if (action.type === 'rest') error = rest(tx);
    else if (action.type === 'aid') error = aid(tx, action.kind);
    else if (action.type === 'refill') {
        error = near(tx, 'life-water');
        if (!error && !has(tx.life, 'charter')) error = '请先接过园长钥匙。';
        if (!error && tx.life.lastRefillDay === tx.life.day) error = '今天已经从蓄水桶领取过清水，需要更多可到种子铺购买。';
        if (!error) { tx.life.inventory.water += 3; tx.life.lastRefillDay = tx.life.day; tx.events.push('从农场蓄水桶补充清水3份，今日免费补水已记账。'); }
    } else if (action.type === 'repay') {
        error = near(tx, 'life-ledger');
        const amount = action.amount ?? tx.life.aid.debt;
        if (!error && (!int(amount, 1, 24) || amount > tx.life.aid.debt)) error = '请输入不超过现有药房债务的正整数金额。';
        if (!error) error = charge(tx, amount);
        if (!error) { tx.life.aid.debt -= amount; tx.events.push(`已偿还药房${amount}金币，剩余债务${tx.life.aid.debt}金币。`); }
    } else if (action.type === 'sell') {
        error = near(tx, 'life-ledger'); const quantity = action.quantity ?? 1;
        if (!error && (action.itemId !== 'vegetables' || !int(quantity, 1, 20))) error = '经营小屋只收购自产叶菜，一次1至20份。';
        if (!error) error = charge(tx, 0, 0, { vegetables: quantity });
        if (!error) { tx.wallet.coins += quantity * 4; tx.events.push(`出售自产叶菜${quantity}份，收入${quantity * 4}金币。`); }
    } else if (action.type === 'side') {
        const definition = LIFE_SIDE_QUESTS.find(quest => quest.id === action.questId);
        if (!definition) error = '没有找到这段支线故事。';
        else if (!has(tx.life, definition.unlockFlag)) error = '这段故事还没有发生，请先继续相关动物与园区的主线。';
        else {
            const saved = tx.life.sideQuests[definition.id];
            if (saved.completed) error = '这段故事已经完成，纪念与奖励都已保留，不会再次结算。';
            else {
                const step = definition.steps[saved.stepIndex]; error = executeStep(tx, step, action.choice);
                if (!error) {
                    saved.stepIndex++; saved.completed = saved.stepIndex === definition.steps.length;
                    note(tx.life, step.outcome); tx.events.push(step.outcome); productive = true;
                    if (saved.completed) { tx.wallet.coins += definition.reward.coins; tx.wallet.parts += definition.reward.parts; tx.events.push(`「${definition.title}」完成，获得${definition.reward.coins}金币和${definition.reward.parts}零件。`); }
                }
            }
        }
    } else error = '这种生活操作尚未开放，请使用页面上的有效按钮。';
    if (error) return reject(error);
    const matches = objective && (sameOperation(action, objective.step) || action.type === 'basic-feed' && objective.step.operation.type === 'care' && objective.step.operation.kind === 'feed' || action.type === 'first-harvest' && (objective.step.operation.type === 'harvest' || action.kind === 'confirm' && objective.step.id === 'life-35-own-food'));
    if (!completed && objective && matches && stepSatisfied(tx.life, objective.step)) {
        if (objective.step.choices?.length) {
            const explicit = 'choice' in action ? action.choice : action.type === 'staff' ? tx.life.staff.role : undefined;
            const choice = objective.step.choices.find(entry => entry.id === explicit)?.id || objective.step.choices[0].id;
            tx.life.choices[objective.step.id] = choice;
        }
        completeCurrent(tx); completed = true; productive = true;
    }
    if (tx.life.v61) {
        const t = tx.life.v61.tutorial;
        if (tx.life.completedSteps.includes('life-15-feed')) { t.diaryClaimed = true; t.servicePhase = 'town'; }
        const place = getLifeLandmarks(tx.life).find(p => !p.id.startsWith('life-') && Math.hypot(tx.context.position.x-p.position.x,tx.context.position.z-p.position.z)<28);
        if (place && !tx.life.v61.discovered.includes(place.id)) tx.life.v61.discovered.push(place.id);
    }
    const operation = action.type === 'step' ? objective?.step.operation.type : action.type;
    if (productive && operation !== 'water' && operation !== 'rest') tickCrops(tx.life);
    if (!int(tx.wallet.coins) || !int(tx.wallet.parts) || !isLifeState(tx.life)) return reject('本次操作没有通过存档一致性检查，原进度和钱包已保留。');
    const message = tx.events.length ? tx.events.join(' ') : '这件事已经完成，状态已保存。';
    return { life: tx.life, coins: tx.wallet.coins, parts: tx.wallet.parts, ok: true, message, events: tx.events, ...(tx.relocation ? {relocation:tx.relocation} : {}) };
}

/** Pure migration. Never mutates, resets, grants, or erases an old reward ledger. */
export function migrateLifeV1ToV2(value: unknown): LifeState | null {
    if (!isLifeState(value)) return null;
    if (value.version === 2) return copy(value);
    const next = copy(value); next.version = 2;
    next.v61 = createLifeV61State(true, next.crops.harvests > 0, next.completedSteps.includes('life-15-feed'));
    for (const stepId of next.completedSteps) { const step=ALL_STEPS.find(s=>s.id===stepId), region=step&&getLifeTarget(step.targetId)?.region; if(region&& !next.v61.discovered.includes(region)) next.v61.discovered.push(region); }
    return isLifeState(next) ? next : null;
}

export interface LifeReservedBudget { coins: number; parts: number; materials: Record<string,number>; protected: boolean }
export function getReservedLifeBudget(life: LifeState | undefined): LifeReservedBudget {
    if (!life || life.completedSteps.includes('life-15-feed')) return {coins:0,parts:0,materials:{},protected:false};
    let coins=0,parts=0; const materials:Record<string,number>={};
    for(const id of ['ward','warmhouse']) { const definition=LIFE_BUILDINGS.find(b=>b.id===id)!; for(const stage of definition.stages.slice(life.buildings[id].stage)){coins+=stage.coins;parts+=stage.parts;for(const [item,n]of Object.entries(stage.materials))materials[item]=(materials[item]||0)+n;} }
    for(const [id,desired]of [['medicine',1],['bedding',1],['timber',8]] as Array<[string,number]>) coins+=Math.max(0,desired-life.purchases[id])*LIFE_ITEMS.find(i=>i.id===id)!.price;
    if(life.animals.rabbit.treatmentStage===0)materials.medicine=1;
    if(life.animals.rabbit.careCounts.feed===0)materials['rabbit-feed']=1;
    return {coins,parts,materials,protected:true};
}
export function canSpendLifeReserved(life:LifeState|undefined,wallet:LifeWallet,cost:{coins?:number;parts?:number;materials?:Record<string,number>}):string|null {
    const reserve=getReservedLifeBudget(life);if(!reserve.protected)return null;
    if(wallet.coins-(cost.coins||0)<reserve.coins||wallet.parts-(cost.parts||0)<reserve.parts)return '先为米粒保留护理、床位和小屋的必需物资，安顿后再安排这项消费。';
    for(const [id,n]of Object.entries(cost.materials||{}))if((life?.inventory[id]||0)-n<(reserve.materials[id]||0))return '这份材料已留给米粒的护理与新家。';
    return null;
}

function v61Action(tx:Transaction,action:LifeAction):string|null {
    const life=tx.life, v=life.v61;if(!v)return '请先迁移到新版园区存档再使用这个功能。';
    const t=v.tutorial, f=v.firstHarvest;
    if(action.type==='discover'){
        const found=getLifeLandmarks(life).find(p=>!p.id.startsWith('life-')&&!p.discovered&&Math.hypot(p.position.x-tx.context.position.x,p.position.z-tx.context.position.z)<28);
        if(!found)return '这里没有新的可发现地标。';v.discovered.push(found.id);tx.events.push(`已发现${found.label}，地图已记录。`);return null;
    }
    if(action.type==='inspect'){
        const e=near(tx,'life-clinic');if(e)return e;
        if(!life.animals.rabbit.rescued||life.animals.rabbit.treatmentStage>0)return '先带米粒到巡诊点完成初次检查。';
        if(!['cold','dry','quiet'].includes(action.cue))return '请选择场景中真实可见的观察点。';
        if(t.inspected.includes(action.cue))return '这个线索已经记下了，再看看另外两处。';
        t.inspected.push(action.cue);tx.events.push(`已观察：${{cold:'米粒怕冷',dry:'床位缺干垫',quiet:'周围太吵'}[action.cue]}。`);return null;
    }
    if(action.type==='tutorial'){
        if(action.event==='skip-hints'){t.hintsSkipped=true;tx.events.push('操作提示已收起，当前事项和物资仍保留。');return null;}
        if(action.event==='travel-help'){t.travelTaught=true;tx.events.push('地图只允许直达已经发现且可安全到达的地标。');return null;}
        if(action.event==='shuttle'){
            if(t.servicePhase!=='camp'||life.animals.rabbit.treatmentStage!==1)return '完成本次护理后，可主动搭接驳车去育幼园。';
            const e=near(tx,'life-ward');if(e)return e;
            if(tx.context.travelBlocked||tx.context.driving)return '先完成当前拖拽或载荷操作，再搭接驳车。';
            t.servicePhase='nursery';if(!v.discovered.includes('nursery'))v.discovered.push('nursery');
            tx.relocation={position:{x:-79,z:18},landmarkId:'nursery',kind:'shuttle'};
            tx.events.push('你和米粒的护理篮、林医生一起抵达育幼园；营地仍可返回。');return null;
        }
        if(action.event==='clear-ground'||action.event==='preview-house'){
            if(t.servicePhase!=='nursery'||life.animals.rabbit.treatmentStage<1)return '先和林医生一起到育幼园，再帮梁叔准备地基。';
            const e=near(tx,'life-warmhouse');if(e)return e;
            if(action.event==='clear-ground'){if(t.clearGround>=2)return '两处地基已经清理好，不会重复计数。';t.clearGround++;tx.events.push(`已清理地基 ${t.clearGround}/2。米粒正在安静恢复，不需要等倒计时。`);}
            else{t.housePreview=true;tx.events.push('两种入口方向都可预览；正式确认施工前不扣物资。');}return null;
        }
        return '没有找到这项引导动作。';
    }
    if(action.type==='travel'){
        const p=getLifeLandmarks(life).find(p=>p.id===action.landmarkId);if(!p?.available)return p?.reason||'没有找到已发现的地标。';
        if(tx.context.travelBlocked||tx.context.driving)return '先停好车并结束载荷或拖拽操作，再使用接驳。';
        if(f.status==='picked')return '先确认菜篮分配，或留在当前场景继续调整。';
        if(f.status==='confirmed'&&life.animals.rabbit.locationId==='life-garden')life.animals.rabbit.locationId=f.returnLocation;
        t.travelTaught=true;tx.relocation={position:{...p.position},landmarkId:p.id,kind:'travel'};tx.events.push(`已前往${p.label}。`);return null;
    }
    if(action.type==='bridge-plan'){
        const e=near(tx,'life-bridge');if(e)return e;if(life.buildings.bridge.stage>0)return '桥的施工方案已确定，不能中途免费重做。';
        if(!['ramp','straight'].includes(action.choice))return '请选择缓坡或直桥。';v.bridgeType=action.choice;tx.events.push(action.choice==='ramp'?'已选择缓坡方案，梁叔可推车运输。':'已选择直桥方案，梁叔将扛料验收。');return null;
    }
    if(action.type==='expand-plot'){
        const e=near(tx,'life-garden');if(e)return e;if(v.secondPlot)return '二号田已经开放。';if(!['confirmed','legacy'].includes(f.status))return '先完成第一畦收成的安排。';
        const cost=charge(tx,8,1,{timber:1});if(cost)return cost;v.secondPlot=true;tx.events.push('用普通材料补开二号田，后续每轮多收一份。');return null;
    }
    if(action.type!=='first-harvest')return '这个新版动作尚未开放。';
    const distance=near(tx,'life-garden');if(distance)return distance;
    if(f.status==='legacy'||f.status==='confirmed')return '这次首收已经完成，纪念与奖励都已记录。';
    if(action.kind==='pick'){
        if(life.crops.status!=='ready'||f.picked>=2)return '这一畦还不能继续采收；请按菜篮当前数量分配。';
        if(!life.animals.rabbit.rescued||life.animals.rabbit.health!=='healthy')return '先安顿好米粒，再请它来看第一畦收成。';
        f.status='picked';f.picked++;life.animals.rabbit.locationId='life-garden';
        if(f.picked===2){life.crops.status='empty';life.crops.growth=0;life.crops.harvests++;}
        tx.events.push(`带根菜株已放入菜篮 ${f.picked}/2；第三株抽苔苗保留观察，不额外发种子。`);return null;
    }
    if(f.status!=='picked'||f.picked!==2)return '先亲手采收两株带根的菜。';
    if(action.kind==='undo'){
        if(action.bundle===undefined)f.pending=[null,null];else if(action.bundle===0||action.bundle===1)f.pending[action.bundle]=null;else return '菜篮只有两份收成。';
        tx.events.push('分配已撤回，菜株和物资没有消耗。');return null;
    }
    if(action.kind==='place'){
        if(action.bundle!==0&&action.bundle!==1)return '请点选菜篮中的一份。';
        if(!action.destination||!['bowl','supply','seedbed'].includes(action.destination))return '请点选餐碗、供货筐或育苗床位。';
        if(f.pending.some((p,i)=>i!==action.bundle&&p===action.destination))return '这个目标本次只需要一份，请选择另一个去处。';
        f.pending[action.bundle]=action.destination;tx.events.push('已预览这份收成的去处，确认前可免费调整。');return null;
    }
    if(action.kind!=='confirm'||f.pending.some(p=>!p)||new Set(f.pending).size!==2)return '请把两份收成安排到两个不同去处。';
    const allocation=f.pending as HarvestDestination[];
    if(allocation.includes('bowl')){
        const a=life.animals.rabbit;if(a.health!=='healthy')return '米粒当前不能尝鲜，请先完成照护。';
        a.hunger=bounded(a.hunger+35);a.trust=bounded(a.trust+7);grow(a,10);a.careCounts.feed++;a.lastCare.feed=life.day;flag(life,'homegrown-fed');
        tx.events.push('米粒咔嚓吃下鲜菜，餐垫留下叶菜贴纸和一点绿叶残痕。');
    }
    if(allocation.includes('supply')){tx.wallet.parts+=4;tx.events.push('供货筐装好一份鲜菜，订单完成，园区收到4零件。');}
    if(allocation.includes('seedbed')){v.secondPlot=true;tx.events.push('带根菜株移入二号床位，二号田开放，后续每轮多收一份。');}
    f.committed=[...allocation];f.pending=[null,null];f.rewardClaimed=true;f.status='confirmed';
    note(life,'第一畦鲜菜已按你的选择分配；其余纪念和二号田仍可在后续取得。');return null;
}

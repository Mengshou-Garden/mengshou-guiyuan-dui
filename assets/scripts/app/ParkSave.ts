import { sys } from 'cc';
import type { Mission } from '../contracts/Presentation';
import type { CampaignEntry } from '../contracts/Campaign';
import { freshProgress, readProgress, type Progress, type ProgressCatalog } from '../gameplay/core/progression';
import { buyCosmetic, equipCosmetic, cosmeticSpend, normalizeCosmetics,
    type CosmeticCategory, type CosmeticState, type CosmeticResult } from '../gameplay/core/CosmeticShopCore';
import { compatibleStoragePort } from '../platform/StoragePort';

export const PARK_SAVE_SLOT = 'mengshou.park.v2';
export const PARK_LEGACY_SLOT = 'mengshou.park.v1';
export const HABITATS = [
    { id:'meadow', title:'草地花园', species:['rabbit','fox'], works:['饮水点','林荫长椅','花间小径'] },
    { id:'wood', title:'树冠森林', species:['monkey'], works:['木栈道','攀爬藤架','树屋平台'] },
    { id:'coast', title:'冰湾海岸', species:['penguin','otter'], works:['浅水池','冰面滑道','海岸观景台'] },
    { id:'savanna', title:'高草原', species:['giraffe','elephant'], works:['草料台','林间水塘','草原瞭望台'] },
] as const;
export const ANIMAL: Record<string,string> = {
    rabbit:'兔子', fox:'狐狸', monkey:'猴子', penguin:'企鹅', otter:'水獭', giraffe:'长颈鹿', elephant:'大象',
};
export const COST = [2, 4, 7];
export type ParkCatalog = ProgressCatalog;
export interface ParkSave {
    progress: Progress;
    musicOn: boolean;
    bonusClaims: string[];
    gardens: number[];
    run: { mission: string; route: string[] } | null;
    /** 全游戏首次免费提示是否已领取；旧档缺省仍有一次，换关和重试不重置。 */
    freeHintUsed?: boolean;
    /** 旧档无该字段仍有效；首次购买或装备后写入，四类外观分别装备。 */
    cosmetics?: CosmeticState;
}

type StorageState = 'ready' | 'write-failed' | 'read-failed' | 'unsupported' | 'corrupt' | 'conflict';
interface StorageContext {
    status: StorageState;
    catalog: ParkCatalog;
    readCompleted: boolean;
    expectedV2: string | null;
    legacySource: string | null;
    attemptedV2?: string;
    migration: 'none' | 'pending' | 'verified';
}
// 读写期上下文只存在会话内，不把原档原文、失败状态或临时标记写回玩家存档。
const contexts = new WeakMap<ParkSave, StorageContext>();
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const itemId = (item: Mission | CampaignEntry): string => 'level' in item ? item.level.id : item.id;
const vehicleIds = (item: Mission | CampaignEntry): readonly string[] => 'level' in item ? item.level.vehicles.map(v => v.id) : item.vehicleIds;

function parseSave(text: string, version: 1 | 2): { data?: Record<string, unknown>; state: StorageState } {
    let data: unknown;
    try { data = JSON.parse(text); } catch { return { state:'corrupt' }; }
    if (!record(data)) return { state:'corrupt' };
    if (typeof data.version === 'number' && Number.isInteger(data.version) && data.version > version) return { state:'unsupported' };
    if (data.version !== version || !record(data.progress)) return { state:'corrupt' };
    if (typeof data.progress.version === 'number' && Number.isInteger(data.progress.version) && data.progress.version > 1) return { state:'unsupported' };
    if (data.progress.version !== 1 || !record(data.progress.best)) return { state:'corrupt' };
    return { data, state:'ready' };
}

function freshPark(): ParkSave {
    return { progress:freshProgress(), musicOn:true, bonusClaims:[], gardens:[0,0,0,0], run:null };
}
function decode(data: Record<string, unknown>, catalog: ParkCatalog, target: ParkSave): void {
    target.progress = readProgress(JSON.stringify(data.progress), catalog);
    target.musicOn = data.musicOn !== false;
    // 缺字段兼容旧档；异常字段不能重新产生免费次数，也不影响原有进度。
    if (Object.prototype.hasOwnProperty.call(data, 'freeHintUsed'))
        target.freeHintUsed = typeof data.freeHintUsed === 'boolean' ? data.freeHintUsed : true;
    const byId = new Map(catalog.map(item => [itemId(item), item] as const));
    if (Array.isArray(data.bonusClaims)) {
        const claims = new Set<string>();
        for (const id of data.bonusClaims) if (typeof id === 'string' && byId.has(id)
            && Object.prototype.hasOwnProperty.call(target.progress.best, id)) claims.add(id);
        // 保留有效旧领取顺序及其ID，不因500关分包下载情况重新过滤。
        target.bonusClaims = [...claims];
    }
    let funds = target.progress.coins + 2 * target.bonusClaims.length;
    if (Array.isArray(data.gardens)) {
        const gardens = data.gardens;
        target.gardens = HABITATS.map((_, i) => {
            const requested = gardens[i]; let rank = 0;
            while (Number.isInteger(requested) && rank < (requested as number) && rank < COST.length && funds >= COST[rank]) funds -= COST[rank++];
            return rank;
        });
    }
    if (data.version === 2 && data.cosmetics !== undefined) target.cosmetics = normalizeCosmetics(data.cosmetics, funds);
    const run = data.run;
    if (record(run) && typeof run.mission === 'string' && byId.has(run.mission) && Array.isArray(run.route)
        && run.route.length <= 200 && run.route.every(id => typeof id === 'string')) {
        const ids = new Set(vehicleIds(byId.get(run.mission)!));
        if (run.route.every(id => ids.has(id as string))) target.run = { mission:run.mission, route:[...run.route] as string[] };
    }
}

/** 非空时告知玩家进度尚未安全保存；未知、损坏与冲突原文一律保留。 */
export function storageNotice(save: ParkSave): string {
    const context = contexts.get(save);
    switch (context?.status) {
    case 'write-failed': return context.migration === 'pending'
        ? '旧档已保留；新存档尚未保存，请勿关闭，后续操作会重试。'
        : '本次进度尚未保存，请勿关闭；下次操作会重试。';
    case 'read-failed': return '暂时无法读取存档，本次进度尚未保存，请勿关闭。';
    case 'unsupported': return '存档版本较新，已保留原档；本次进度不会覆盖。';
    case 'corrupt': return '原存档无法读取，已保留原档；本次进度暂未保存。';
    case 'conflict': return '已找到原有存档并保留；本次进度尚未保存，请勿关闭。';
    default: return '';
    }
}
export function parkMigrationState(save: ParkSave): 'none' | 'pending' | 'verified' {
    return contexts.get(save)?.migration ?? 'none';
}

/** 完整轻量目录即可初始化。兼容旧Mission[]参数，生产环境须传完整500目录。 */
export function loadPark(catalog: ParkCatalog): ParkSave {
    const save = freshPark();
    const context: StorageContext = { status:'ready', catalog:[...catalog], readCompleted:false,
        expectedV2:null, legacySource:null, migration:'none' };
    contexts.set(save, context);
    const storage = compatibleStoragePort(sys.localStorage);
    let current: string | null, legacy: string | null = null;
    try {
        current = storage.getItem(PARK_SAVE_SLOT);
        if (current === null) legacy = storage.getItem(PARK_LEGACY_SLOT);
    } catch { context.status = 'read-failed'; return save; }
    context.readCompleted = true; context.expectedV2 = current; context.legacySource = legacy;
    const text = current ?? legacy; if (text === null) return save;
    const parsed = parseSave(text, current !== null ? 2 : 1);
    context.status = parsed.state; if (!parsed.data) return save;
    try { decode(parsed.data, context.catalog, save); }
    catch { context.status = 'corrupt'; return save; }
    if (current === null) {
        context.migration = 'pending';
        // 迁移只创建独立v2槽；成功必须有写后读回逐字校验。v1从不修改或删除。
        storePark(save);
    }
    return save;
}

export function storePark(save: ParkSave): boolean {
    let context = contexts.get(save);
    if (!context) {
        context = { status:'read-failed', catalog:[], readCompleted:false, expectedV2:null, legacySource:null, migration:'none' };
        contexts.set(save, context);
    }
    if (context.status === 'unsupported' || context.status === 'corrupt' || context.status === 'conflict') return false;
    const storage = compatibleStoragePort(sys.localStorage);
    let current: string | null;
    try {
        current = storage.getItem(PARK_SAVE_SLOT);
        if (!context.readCompleted) {
            const legacy = current === null ? storage.getItem(PARK_LEGACY_SLOT) : null;
            if (current !== null || legacy !== null) {
                const parsed = parseSave((current ?? legacy)!, current !== null ? 2 : 1);
                context.status = parsed.state === 'ready' ? 'conflict' : parsed.state;
                return false;
            }
            context.readCompleted = true; context.expectedV2 = null; context.legacySource = null;
        }
        if (current !== context.expectedV2) {
            // 上次setItem已成功但读回短暂失败时，只承认自己那次精确写入的原文。
            if (context.attemptedV2 !== undefined && current === context.attemptedV2) context.expectedV2 = current;
            else { context.status = 'conflict'; return false; }
        }
        if (context.expectedV2 === null && context.legacySource !== null && storage.getItem(PARK_LEGACY_SLOT) !== context.legacySource) {
            context.status = 'conflict'; return false;
        }
    } catch { context.status = context.readCompleted ? 'write-failed' : 'read-failed'; return false; }
    try {
        const text = JSON.stringify({ ...save, version:2 });
        context.attemptedV2 = text;
        storage.setItem(PARK_SAVE_SLOT, text);
        const readback = storage.getItem(PARK_SAVE_SLOT);
        if (readback !== text) {
            context.status = readback === context.expectedV2 ? 'write-failed' : 'conflict';
            return false;
        }
        if (parseSave(readback, 2).state !== 'ready') { context.status = 'corrupt'; return false; }
        context.expectedV2 = readback; context.attemptedV2 = undefined; context.status = 'ready';
        if (context.migration === 'pending') context.migration = 'verified';
        return true;
    } catch { context.status = 'write-failed'; return false; }
}

export function gardenSpend(save: ParkSave): number {
    return HABITATS.reduce((sum, _, i) => {
        const rank = save.gardens[i];
        return sum + (Number.isInteger(rank) && rank > 0 ? COST.slice(0, Math.min(COST.length, rank)).reduce((a, b) => a + b, 0) : 0);
    }, 0);
}
export function wallet(save: ParkSave): number {
    const base = Number.isSafeInteger(save.progress.coins) && save.progress.coins >= 0 ? save.progress.coins : 0;
    const claims = new Set(save.bonusClaims.filter(id => Object.prototype.hasOwnProperty.call(save.progress.best, id)));
    return Math.max(0, base + 2 * claims.size - gardenSpend(save) - cosmeticSpend(save.cosmetics));
}
export function unlocked(catalog: ParkCatalog, save: ParkSave): number {
    const first = catalog.findIndex(item => !Object.prototype.hasOwnProperty.call(save.progress.best, itemId(item)));
    return first < 0 ? catalog.length - 1 : first;
}
export function collection(catalog: ParkCatalog, save: ParkSave): Record<string, number> {
    const counts: Record<string, number> = Object.create(null);
    for (const item of catalog) {
        if (!Object.prototype.hasOwnProperty.call(save.progress.best, itemId(item))) continue;
        if ('level' in item) {
            const rescued = new Set(item.level.goals);
            for (const animal of item.level.animals) if (rescued.has(animal.id)) counts[animal.species] = (counts[animal.species] || 0) + 1;
        } else for (const [species, amount] of Object.entries(item.collection)) counts[species] = (counts[species] || 0) + amount;
    }
    return counts;
}

export type ParkCosmeticResult = { readonly ok:true; readonly saved:boolean }
    | Extract<CosmeticResult, { ok:false }>;
export function purchaseParkCosmetic(save: ParkSave, id: string): ParkCosmeticResult {
    const result = buyCosmetic(save.cosmetics, wallet(save), id, Object.keys(save.progress.best).length);
    if (result.ok === false) return result;
    save.cosmetics = result.state;
    return { ok:true, saved:storePark(save) };
}
export function equipParkCosmetic(save: ParkSave, id: string | null, category: CosmeticCategory = 'vehicle'): ParkCosmeticResult {
    const result = equipCosmetic(save.cosmetics, id, category);
    if (result.ok === false) return result;
    save.cosmetics = result.state;
    return { ok:true, saved:storePark(save) };
}
/** 商店“兑换并使用”一次提交账本和装备槽；写失败仍保留会话状态并显示存档警示。 */
export function purchaseAndEquipParkCosmetic(save: ParkSave, id: string): ParkCosmeticResult {
    const bought = buyCosmetic(save.cosmetics, wallet(save), id, Object.keys(save.progress.best).length);
    if (bought.ok === false) return bought;
    const equipped = equipCosmetic(bought.state, id);
    if (equipped.ok === false) return equipped;
    save.cosmetics = equipped.state;
    return { ok:true, saved:storePark(save) };
}

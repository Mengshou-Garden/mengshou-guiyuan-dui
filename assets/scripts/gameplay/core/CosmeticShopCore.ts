/** 固定价外观；只影响表现，不改变容量、设施、关卡判定或3D园区金币。 */
export type CosmeticCategory = 'vehicle' | 'platform' | 'cheer' | 'frame';
export interface CosmeticItem {
    readonly id: string;
    readonly title: string;
    readonly category: CosmeticCategory;
    readonly price: number;
    /** 已完成关卡数要求。仅锁外观，不锁主线/闯关。 */
    readonly unlockAt: number;
    readonly bodyColor: string;
    readonly accentColor: string;
    readonly effect: string;
    readonly description: string;
}
export interface CosmeticState {
    owned: string[];
    /** V6.1早期调用兼容：始终镜像equippedByCategory.vehicle。 */
    equipped: string | null;
    equippedByCategory: Record<CosmeticCategory, string | null>;
}
export const COSMETIC_CATEGORIES: readonly CosmeticCategory[] = Object.freeze(['vehicle', 'platform', 'cheer', 'frame']);
export const COSMETIC_ITEMS: readonly CosmeticItem[] = Object.freeze([
    { id:'forest-postman',title:'森林邮差涂装',category:'vehicle',price:40,unlockAt:0,bodyColor:'#6A9153',accentColor:'#F5D693',effect:'postman',description:'四类基础车辆换上森林绿与暖金配色，容量和设施保持原样。' },
    { id:'mint-sprout',title:'薄荷新芽涂装',category:'vehicle',price:60,unlockAt:20,bodyColor:'#62AF95',accentColor:'#E2F1CB',effect:'sprout',description:'普通、冷藏、高顶和涉水车共用清新的薄荷主题。' },
    { id:'sunflower',title:'向日葵涂装',category:'vehicle',price:80,unlockAt:40,bodyColor:'#E6B443',accentColor:'#5C8247',effect:'sunflower',description:'温暖黄色与绿叶配色，给每类运输车添一抹阳光。' },
    { id:'river-breeze',title:'河湾微风涂装',category:'vehicle',price:100,unlockAt:60,bodyColor:'#4F9DA9',accentColor:'#DFF4E5',effect:'river',description:'清透蓝绿车身，四类车辆的设施标记继续清晰显示。' },
    { id:'peach-cloud',title:'桃色云朵涂装',category:'vehicle',price:120,unlockAt:100,bodyColor:'#D98E82',accentColor:'#FFF0DA',effect:'cloud',description:'桃粉与奶油色的旅行配色，不改变任何规则数值。' },
    { id:'pine-night',title:'松林夜行涂装',category:'vehicle',price:160,unlockAt:140,bodyColor:'#496B78',accentColor:'#E7CB7A',effect:'night',description:'深青车身配暖色细节，让归家班车更有辨识度。' },
    { id:'autumn-harvest',title:'秋收礼车涂装',category:'vehicle',price:200,unlockAt:180,bodyColor:'#B56F49',accentColor:'#F4D792',effect:'harvest',description:'谷仓与麦穗色的庆丰收主题，适用于四类基础车身。' },
    { id:'snow-valley',title:'雪谷来信涂装',category:'vehicle',price:240,unlockAt:240,bodyColor:'#8EAEC4',accentColor:'#F6EBDD',effect:'snow',description:'柔和冰蓝与米白配色，原有车种仍由设施图标识别。' },
    { id:'starlight-platform',title:'星光站台主题',category:'platform',price:280,unlockAt:300,bodyColor:'#69649A',accentColor:'#F5DB8F',effect:'starlight',description:'为闯关站台换上星光配色，道路、停靠位和闸门位置不变。' },
    { id:'orchard-platform',title:'果园站台主题',category:'platform',price:320,unlockAt:360,bodyColor:'#77964C',accentColor:'#E6B96B',effect:'orchard',description:'清爽果园配色装点站台，不遮挡路线与车辆信息。' },
    { id:'park-anniversary-cheer',title:'周年庆欢呼',category:'cheer',price:360,unlockAt:420,bodyColor:'#E2B44A',accentColor:'#93B969',effect:'petals',description:'通关时播放庆典彩叶欢呼；可随时切回默认表现。' },
    { id:'homecoming-frame',title:'归园纪念相框',category:'frame',price:440,unlockAt:480,bodyColor:'#B87A39',accentColor:'#F6DDA2',effect:'leaf-frame',description:'为通关纪念卡加上叶纹相框，与其他三类外观分别装备。' },
].map(item => Object.freeze(item as CosmeticItem)));
const itemsById = new Map(COSMETIC_ITEMS.map(item => [item.id, item] as const));
export const COSMETIC_PRICE_POOL = COSMETIC_ITEMS.reduce((sum, item) => sum + item.price, 0);
export function cosmeticItem(id: string | null | undefined): CosmeticItem | undefined { return id ? itemsById.get(id) : undefined; }
export function freshCosmetics(): CosmeticState {
    return { owned: [], equipped: null, equippedByCategory: { vehicle:null, platform:null, cheer:null, frame:null } };
}
function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
function usableFunds(value: number): number { return Number.isSafeInteger(value) && value >= 0 ? value : 0; }

export function cosmeticSpend(state: CosmeticState | undefined): number {
    if (!state || !Array.isArray(state.owned)) return 0;
    return [...new Set(state.owned)].reduce((sum, id) => sum + (itemsById.get(id)?.price ?? 0), 0);
}

/** 读取时去重、剔除未知商品，并用同一可用本金约束支出；不发任何奖励。 */
export function normalizeCosmetics(raw: unknown, fundsAfterGardens: number): CosmeticState {
    const result = freshCosmetics();
    if (!record(raw) || !Array.isArray(raw.owned)) return result;
    let funds = usableFunds(fundsAfterGardens);
    for (const id of raw.owned) {
        if (typeof id !== 'string' || result.owned.includes(id)) continue;
        const item = itemsById.get(id); if (!item || item.price > funds) continue;
        result.owned.push(id); funds -= item.price;
    }
    const slots = record(raw.equippedByCategory) ? raw.equippedByCategory : {};
    for (const category of COSMETIC_CATEGORIES) {
        const id = slots[category] ?? (category === 'vehicle' ? raw.equipped : null);
        if (typeof id === 'string' && result.owned.includes(id) && itemsById.get(id)?.category === category)
            result.equippedByCategory[category] = id;
    }
    result.equipped = result.equippedByCategory.vehicle;
    return result;
}

export type CosmeticResult =
    | { readonly ok: true; readonly state: CosmeticState; readonly price: number }
    | { readonly ok: false; readonly reason: 'unknown-item' | 'not-unlocked' | 'insufficient-coins' | 'already-owned' | 'not-owned' | 'invalid-wallet' };

export function buyCosmetic(state: CosmeticState | undefined, available: number, id: string, cleared: number): CosmeticResult {
    const item = itemsById.get(id);
    if (!item) return { ok:false, reason:'unknown-item' };
    if (!Number.isSafeInteger(available) || available < 0) return { ok:false, reason:'invalid-wallet' };
    const current = state ?? freshCosmetics();
    if (current.owned.includes(id)) return { ok:false, reason:'already-owned' };
    if (!Number.isSafeInteger(cleared) || cleared < item.unlockAt) return { ok:false, reason:'not-unlocked' };
    if (available < item.price) return { ok:false, reason:'insufficient-coins' };
    return { ok:true, price:item.price, state:{ owned:[...current.owned, id], equipped:current.equipped,
        equippedByCategory:{ ...current.equippedByCategory } } };
}

export function equipCosmetic(state: CosmeticState | undefined, id: string | null, category: CosmeticCategory = 'vehicle'): CosmeticResult {
    const current = state ?? freshCosmetics();
    if (!COSMETIC_CATEGORIES.includes(category)) return { ok:false, reason:'unknown-item' };
    const item = cosmeticItem(id);
    if (id !== null && (!item || !current.owned.includes(id))) return { ok:false, reason:'not-owned' };
    const slot = item?.category ?? category;
    const equippedByCategory = { ...current.equippedByCategory, [slot]:id };
    return { ok:true, price:0, state:{ owned:[...current.owned], equipped:equippedByCategory.vehicle, equippedByCategory } };
}

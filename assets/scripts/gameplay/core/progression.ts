import type { Mission } from '../../contracts/Presentation';
import type { CampaignEntry } from '../../contracts/Campaign';
import { campaignEntry } from './CampaignManifest';
import { contentHash } from './contentHash';
import { rescueRules } from './rules';

export interface Progress {
    version: 1;
    best: Record<string, number>;
    coins: number;
    soundOn: boolean;
}

export type ProgressCatalog = readonly (Mission | CampaignEntry)[];
export interface ProgressMetadata { readonly id: string; readonly optimalSteps: number; readonly maxMoves: number }

export function freshProgress(): Progress {
    return { version: 1, best: Object.create(null), coins: 0, soundOn: true };
}
function positiveSteps(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
export function starsFor(moves: number, optimal: number): number {
    if (!positiveSteps(moves) || !positiveSteps(optimal) || moves < optimal) return 0;
    return Math.max(1, 3 - (moves - optimal));
}

/** 正式目录直接读取构建期最短步数；旧 Mission[] 只做内容认证，绝不启动 BFS。 */
export function progressMetadata(item: Mission | CampaignEntry): ProgressMetadata | undefined {
    if (!item || typeof item !== 'object') return undefined;
    if ('level' in item) {
        const level = item.level;
        if (!level || typeof level.id !== 'string') return undefined;
        const entry = campaignEntry(level.id);
        if (entry) return contentHash(JSON.stringify(level)) === entry.contentHash ? entry : undefined;
        // 非正式、单步测试夹具的安全过渡：仅接受一次真实操作通关的严格见证。
        // 不做递归或 BFS；复杂临时关卡必须由调用方预解，且不能混入正式奖励账本。
        try {
            const initial = rescueRules.initial(level);
            if (initial.status !== 'playing') return undefined;
            for (const vehicle of level.vehicles) {
                const result = rescueRules.step(level, initial, { type: 'selectVehicle', vehicle: vehicle.id });
                if (result.ok && result.state.status === 'won') return { id: level.id, optimalSteps: 1, maxMoves: level.queue.length };
            }
        } catch { return undefined; }
        return undefined;
    }
    const entry = campaignEntry(item.id);
    if (!entry || item.index !== entry.index || item.contentHash !== entry.contentHash ||
        item.ruleVersion !== entry.ruleVersion || item.optimalSteps !== entry.optimalSteps || item.maxMoves !== entry.maxMoves) return undefined;
    return entry;
}

export function completeMission(progress: Progress, mission: Mission | CampaignEntry, moves: number, suppliedOptimal?: number): Progress {
    const meta = progressMetadata(mission);
    if (!meta || (suppliedOptimal !== undefined && suppliedOptimal !== meta.optimalSteps)) return progress;
    const stars = starsFor(moves, meta.optimalSteps);
    if (!stars || moves > meta.maxMoves) return progress;
    const previous = progress.best[meta.id];
    const previousStars = starsFor(previous, meta.optimalSteps);
    if (previousStars && previous <= moves) return progress;
    const best: Record<string, number> = Object.assign(Object.create(null), progress.best);
    best[meta.id] = moves;
    return { ...progress, best, coins: progress.coins + stars - previousStars };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function readProgress(raw: string | null, catalog: ProgressCatalog): Progress {
    const progress = freshProgress();
    if (!raw) return progress;
    let data: unknown;
    try { data = JSON.parse(raw); } catch { return progress; }
    if (!isRecord(data) || data.version !== 1) return progress;
    if (typeof data.soundOn === 'boolean') progress.soundOn = data.soundOn;
    if (!isRecord(data.best)) return progress;
    let earned = 0;
    const used = new Set<string>();
    for (const item of catalog) {
        const meta = progressMetadata(item);
        if (!meta || used.has(meta.id)) continue;
        used.add(meta.id);
        if (!Object.prototype.hasOwnProperty.call(data.best, meta.id)) continue;
        const moves = data.best[meta.id];
        if (!positiveSteps(moves) || moves > meta.maxMoves) continue;
        const stars = starsFor(moves, meta.optimalSteps); if (!stars) continue;
        progress.best[meta.id] = moves; earned += stars;
    }
    // 每颗星奖励一枚。余额可低于累计所得；读取只校验，不重复发奖。
    progress.coins = typeof data.coins === 'number' && Number.isSafeInteger(data.coins)
        ? Math.max(0, Math.min(data.coins, earned)) : earned;
    return progress;
}

import type { Event, LevelDefinition, State } from './Rescue';

/** 关卡表现数据。坐标自转运站区域左上角起算，范围 0 到 1。 */
export interface Mission {
    readonly title: string;
    readonly brief: string;
    readonly positions: Readonly<Record<string, readonly [number, number]>>;
    readonly level: LevelDefinition;
}

export interface Frame {
    /** World rescue mission uses the same fixed puzzle and returns to its home. */
    readonly returnToWorld?: boolean;
    readonly visitorSpecies?: string;
    readonly mission: Mission;
    readonly state: State;
    readonly index: number;
    readonly total: number;
    readonly moves: number;
    /** 当前关最优步数；stars 为本关已获得星数，coins 为园区可用金币。 */
    readonly bestSteps: number;
    readonly stars: number;
    readonly coins: number;
    readonly soundOn: boolean;
    readonly canUndo: boolean;
    readonly busy: boolean;
    /** 全存档首次提示免费；其后未取得的新提示必须完整观看激励视频，网页也不豁免。 */
    readonly hintRequiresAd?: boolean;
    /** 当前局面已取得的提示可直接重看，不重新消耗免费次数或视频。 */
    readonly hintUnlocked?: boolean;
    /** 全屏广告请求期间冻结棋盘及导航，结束后恢复当前快照。 */
    readonly adPending?: boolean;
    readonly adPlacement?: 'hint' | 'completion_bonus' | 'between_levels';
    /** 通关额外2金币沿用同关一次的旧奖励账本。 */
    readonly bonusAvailable?: boolean;
    readonly bonusClaimed?: boolean;
    readonly message: string;
    readonly hintVehicle?: string;
    readonly activeVehicle?: string;
    readonly rejection?: { readonly reason: string; readonly vehicle: string };
    readonly reward?: number;
}

export interface Controls {
    select(id: string): void;
    restart(): void;
    next(): void;
    hint(): void;
    bonus?(): void;
    undo(): void;
    menu(): void;
    mute(): void;
    settings(): void;
    share?(): void;
    visitor?(): void;
}

export type TransitEvents = readonly Event[];

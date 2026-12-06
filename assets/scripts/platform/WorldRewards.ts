import { createRewardVideo } from './RewardVideo';
import type { RewardVideo } from './RewardVideo';

type VideoOptions = NonNullable<Parameters<typeof createRewardVideo>[0]>;

interface WorldAdHost {
    wx?: VideoOptions['platform'];
    __MENGSHOU_WORLD_ADS_ENABLED__?: unknown;
    __MENGSHOU_WORLD_REWARD_VIDEO_ID__?: unknown;
    __MENGSHOU_REWARD_VIDEO_ID__?: unknown;
}

declare const wx: VideoOptions['platform'] | undefined;
declare const GameGlobal: WorldAdHost | undefined;

export interface WorldRewardOptions {
    /** 生产默认读取本机发布配置；只有严格 true 才启用。 */
    enabled?: boolean;
    /** 在开始与完成时各检查一次来源是否已完成且尚未领奖。默认拒绝。 */
    isEligible?: (sourceId: string) => boolean;
    /** 依赖注入用于受控测试；生产不提供，始终使用真实平台适配器。 */
    video?: RewardVideo;
}

export type WorldRewardReason = 'disabled' | 'destroyed' | 'unavailable' | 'invalid-source'
    | 'ineligible' | 'busy' | 'already-completed' | 'cancelled' | 'failed';

export type WorldRewardResult = {
    status: 'completed';
    sourceId: string;
    /** 只用于一次调用的关联记录，不是服务端防作弊凭据。 */
    token: string;
} | {
    status: 'cancelled' | 'unavailable';
    sourceId: string;
    reason: WorldRewardReason;
};

export interface WorldRewardController {
    readonly available: boolean;
    readonly busy: boolean;
    canWatch(sourceId: string): boolean;
    watchBonus(sourceId: string): Promise<WorldRewardResult>;
    /** 离页、切入关卡、关闭结算面板时调用；迟到的结果不会通过。 */
    cancel(): void;
    destroy(): void;
}

let nextController = 0;

function readRuntime(): { enabled: boolean; videoOptions: VideoOptions } {
    const host: WorldAdHost = typeof GameGlobal !== 'undefined' && GameGlobal
        ? GameGlobal : typeof globalThis !== 'undefined' ? globalThis as WorldAdHost : {};
    // 一旦显式设置了世界广告位，错误值也不能静默回退到另一广告位。
    const configured = host.__MENGSHOU_WORLD_REWARD_VIDEO_ID__ !== undefined
        ? host.__MENGSHOU_WORLD_REWARD_VIDEO_ID__ : host.__MENGSHOU_REWARD_VIDEO_ID__;
    return {
        enabled: host.__MENGSHOU_WORLD_ADS_ENABLED__ === true,
        videoOptions: {
            platform: typeof wx !== 'undefined' ? wx : host.wx,
            adUnitId: typeof configured === 'string' ? configured : '',
        },
    };
}

function validSource(sourceId: unknown): sourceId is string {
    return typeof sourceId === 'string' && sourceId.length <= 160
        && /^(?:task:[a-z0-9][a-z0-9_-]*|contract:[1-9][0-9]*:[a-z0-9][a-z0-9_-]*)$/i.test(sourceId);
}

export function createWorldRewardController(options: WorldRewardOptions = {}): WorldRewardController {
    const runtime = readRuntime();
    const enabled = options.enabled === undefined ? runtime.enabled : options.enabled === true;
    const video = options.video || createRewardVideo(runtime.videoOptions);
    const instance = ++nextController;
    const completed = new Set<string>();
    let revision = 0;
    let pending = false;
    let destroyed = false;

    function eligible(sourceId: string): boolean {
        if (!options.isEligible) return false;
        try { return options.isEligible(sourceId) === true; }
        catch { return false; }
    }

    function rejection(sourceId: string): WorldRewardReason | undefined {
        if (destroyed) return 'destroyed';
        if (!enabled) return 'disabled';
        if (!validSource(sourceId)) return 'invalid-source';
        if (!video.available) return 'unavailable';
        if (pending) return 'busy';
        if (completed.has(sourceId)) return 'already-completed';
        if (!eligible(sourceId)) return 'ineligible';
        return undefined;
    }

    function cancel(): void {
        revision++;
        pending = false;
        try { video.cancel(); } catch { /* 本地取消状态优先于平台清理异常。 */ }
    }

    return {
        get available(): boolean { return enabled && !destroyed && video.available; },
        get busy(): boolean { return pending; },
        canWatch(sourceId: string): boolean { return rejection(sourceId) === undefined; },
        async watchBonus(sourceId: string): Promise<WorldRewardResult> {
            const reason = rejection(sourceId);
            if (reason) return { status: 'unavailable', sourceId, reason };
            const request = ++revision;
            pending = true;
            let result: 'completed' | 'cancelled' | 'unavailable';
            try { result = await video.watch(); }
            catch {
                if (request !== revision || destroyed)
                    return { status: 'cancelled', sourceId, reason: 'cancelled' };
                pending = false;
                return { status: 'unavailable', sourceId, reason: 'failed' };
            }
            if (request !== revision || destroyed)
                return { status: 'cancelled', sourceId, reason: 'cancelled' };
            pending = false;
            if (result === 'cancelled') return { status: 'cancelled', sourceId, reason: 'cancelled' };
            if (result !== 'completed') return { status: 'unavailable', sourceId, reason: 'unavailable' };
            // 完整观看仍须属于当前页面/请求，且来源在当前存档中仍然合法。
            if (!eligible(sourceId)) return { status: 'unavailable', sourceId, reason: 'ineligible' };
            if (completed.has(sourceId))
                return { status: 'unavailable', sourceId, reason: 'already-completed' };
            completed.add(sourceId);
            return { status: 'completed', sourceId, token: 'world-ad:' + instance + ':' + request };
        },
        cancel,
        destroy(): void {
            if (destroyed) return;
            destroyed = true;
            cancel();
            try { video.destroy(); } catch { /* 已失效的控制器不再接受任何播放。 */ }
        },
    };
}

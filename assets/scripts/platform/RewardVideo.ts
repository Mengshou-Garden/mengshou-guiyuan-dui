import { adActivity } from './AdActivity';
import type { AdActivity } from './AdActivity';
import { trackEvent } from './LocalAnalytics';

export type RewardVideoResult = 'completed' | 'cancelled' | 'unavailable';
export type RewardAdPlacement = 'hint' | 'completion_bonus';
export type AdPlacement = RewardAdPlacement | 'between_levels';
export type AdMetricEvent = 'request' | 'shown' | 'completed' | 'cancelled' | 'unavailable' | 'rewardGranted';
export type AdMetricCounts = Record<AdMetricEvent, number>;
export interface AdMetricsDay { date: string; placements: Record<AdPlacement, AdMetricCounts> }
export interface AdMetricsSnapshot {
    version: 1;
    timezone: 'Asia/Shanghai';
    retentionDays: 7;
    days: AdMetricsDay[];
    totals: Record<AdPlacement, AdMetricCounts>;
    storageStatus: 'available' | 'unavailable' | 'invalid';
}

export interface RewardVideo {
    readonly available: boolean;
    /** 只预备广告实例和素材，绝不自动弹出。旧测试替身可以不实现。 */
    preload?(): Promise<boolean>;
    watch(): Promise<RewardVideoResult>;
    cancel(): void;
    destroy(): void;
}

type CloseEvent = { isEnded?: boolean } | undefined;
type CloseListener = (event?: { isEnded?: boolean }) => void;
type ErrorListener = (error: unknown) => void;

export interface NativeFullscreenAd {
    load?(): Promise<unknown>;
    show(): Promise<unknown>;
    onClose(listener: CloseListener): void;
    offClose(listener: CloseListener): void;
    onError(listener: ErrorListener): void;
    offError(listener: ErrorListener): void;
    destroy?(): void;
}
export interface WeChatAds {
    createRewardedVideoAd?(options: { adUnitId: string; multiton?: boolean }): NativeFullscreenAd;
    createInterstitialAd?(options: { adUnitId: string }): NativeFullscreenAd;
    getAppBaseInfo?(): { SDKVersion?: string };
    getSystemInfoSync?(): { SDKVersion?: string };
    getStorageSync?(key: string): unknown;
    setStorageSync?(key: string, value: unknown): void;
}
export type AdDetail = 'no-platform' | 'no-unit' | 'busy' | 'no-fill' | 'failed' | 'open-timeout'
    | 'closed-early' | 'cancelled' | 'destroyed' | 'policy' | 'diagnostic';

interface Options {
    platform?: WeChatAds;
    adUnitId?: string;
    onDetail?: (detail: AdDetail) => void;
    openTimeoutMs?: number;
    /** Dependency injection for isolated adapter tests; production uses the application policy. */
    activity?: AdActivity;
}
interface GameHost {
    wx?: WeChatAds;
    __MENGSHOU_REWARD_VIDEO_ID__?: string;
    __MENGSHOU_INTERSTITIAL_AD_ID__?: string;
}
declare const wx: WeChatAds | undefined;
declare const GameGlobal: GameHost | undefined;

/** 本地构建可通过 GameGlobal 注入自己的广告位。 */
const REWARD_ID = '';
const INTERSTITIAL_ID = '';
/** 独立于关卡/世界存档；仅保存北京时间近7天匿名计数，不联网。 */
export const AD_METRICS_STORAGE_KEY = 'mengshou.ads.metrics.v1';
const METRIC_PLACEMENTS: readonly AdPlacement[] = ['hint', 'completion_bonus', 'between_levels'];
const METRIC_EVENTS: readonly AdMetricEvent[] = ['request', 'shown', 'completed', 'cancelled', 'unavailable', 'rewardGranted'];
const DAY_MS = 86400000;
interface MetricsStore { version: 1; timezone: 'Asia/Shanghai'; days: AdMetricsDay[] }
// 奖励由业务层真正应用后才记录。内存凭证消费一次，不向存档写入请求ID。
const pendingRewardMetrics: Partial<Record<RewardAdPlacement, { platform?: WeChatAds; owner?: object }>> = {};

function blankCounts(): AdMetricCounts {
    return { request: 0, shown: 0, completed: 0, cancelled: 0, unavailable: 0, rewardGranted: 0 };
}
function blankPlacements(): Record<AdPlacement, AdMetricCounts> {
    return { hint: blankCounts(), completion_bonus: blankCounts(), between_levels: blankCounts() };
}
function blankMetrics(): MetricsStore { return { version: 1, timezone: 'Asia/Shanghai', days: [] }; }
function metricDay(): number { return Math.floor((Date.now() + 8 * 3600000) / DAY_MS); }
function metricDate(day: number): string { return new Date(day * DAY_MS).toISOString().slice(0, 10); }
function plainMetricObject(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readMetrics(platform: WeChatAds | undefined, today: number): {
    store: MetricsStore; storageStatus: AdMetricsSnapshot['storageStatus']; pruned: boolean;
} {
    const empty = blankMetrics();
    if (typeof platform?.getStorageSync !== 'function' || typeof platform.setStorageSync !== 'function')
        return { store: empty, storageStatus: 'unavailable', pruned: false };
    let raw: unknown;
    try { raw = platform.getStorageSync(AD_METRICS_STORAGE_KEY); }
    catch { return { store: empty, storageStatus: 'unavailable', pruned: false }; }
    if (raw === '' || raw === undefined || raw === null)
        return { store: empty, storageStatus: 'available', pruned: false };
    try {
        if (typeof raw === 'string') {
            if (raw.length > 65536) throw Error('oversize metrics');
            raw = JSON.parse(raw);
        }
        if (!plainMetricObject(raw) || raw.version !== 1 || raw.timezone !== 'Asia/Shanghai'
            || !Array.isArray(raw.days) || raw.days.length > 32) throw Error('unknown metrics');
        const seen = new Set<string>(); let pruned = false;
        for (const item of raw.days) {
            if (!plainMetricObject(item) || typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date))
                throw Error('invalid metric day');
            const day = Date.parse(item.date + 'T00:00:00Z') / DAY_MS;
            if (!Number.isInteger(day) || metricDate(day) !== item.date || seen.has(item.date)) throw Error('duplicate or invalid metric day');
            seen.add(item.date);
            if (day < today - 6 || day > today) { pruned = true; continue; }
            if (!plainMetricObject(item.placements)) throw Error('invalid metric placements');
            const placements = blankPlacements();
            for (const placement of METRIC_PLACEMENTS) {
                const values = item.placements[placement];
                if (!plainMetricObject(values)) throw Error('invalid metric counts');
                for (const event of METRIC_EVENTS) {
                    const count = values[event];
                    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) throw Error('invalid metric number');
                    placements[placement][event] = count;
                }
            }
            empty.days.push({ date: item.date, placements });
        }
        empty.days.sort((a, b) => a.date.localeCompare(b.date));
        return { store: empty, storageStatus: 'available', pruned };
    } catch {
        // 损坏或未来版本的统计不覆盖原文，更不触碰任何玩家进度键。
        return { store: blankMetrics(), storageStatus: 'invalid', pruned: false };
    }
}
function writeMetric(platform: WeChatAds | undefined, placement: AdPlacement, event: AdMetricEvent): void {
    try {
        const today = metricDay(), current = readMetrics(platform, today);
        if (current.storageStatus !== 'available') return;
        const date = metricDate(today);
        let day = current.store.days.find(item => item.date === date);
        if (!day) { day = { date, placements: blankPlacements() }; current.store.days.push(day); }
        const counts = day.placements[placement];
        counts[event] = Math.min(Number.MAX_SAFE_INTEGER, counts[event] + 1);
        platform!.setStorageSync!(AD_METRICS_STORAGE_KEY, current.store);
    } catch { /* 统计读取、序列化、容量或写入异常绝不影响广告结果和游戏。 */ }
}

/** 返回匿名计数快照；有效记录过期时裁剪到北京时间今天及前6天。 */
export function getAdMetricsSnapshot(): AdMetricsSnapshot {
    const totals = blankPlacements();
    try {
        const platform = getWeChatAdRuntime().platform, current = readMetrics(platform, metricDay());
        if (current.pruned) {
            try { platform!.setStorageSync!(AD_METRICS_STORAGE_KEY, current.store); }
            catch { current.storageStatus = 'unavailable'; }
        }
        for (const day of current.store.days) for (const placement of METRIC_PLACEMENTS) for (const event of METRIC_EVENTS)
            totals[placement][event] = Math.min(Number.MAX_SAFE_INTEGER, totals[placement][event] + day.placements[placement][event]);
        return { version: 1, timezone: 'Asia/Shanghai', retentionDays: 7,
            days: current.store.days, totals, storageStatus: current.storageStatus };
    } catch {
        return { version: 1, timezone: 'Asia/Shanghai', retentionDays: 7, days: [], totals, storageStatus: 'unavailable' };
    }
}

/** 在提示或原2金币奖励已经成功应用后调用；该函数自身不发奖励。 */
export function recordAdReward(placement: RewardAdPlacement): void {
    if (placement !== 'hint' && placement !== 'completion_bonus') return;
    const receipt = pendingRewardMetrics[placement];
    if (!receipt) return;
    delete pendingRewardMetrics[placement];
    writeMetric(receipt.platform, placement, 'rewardGranted');
    trackEvent('ad_result', { placement, phase: 'reward-granted' });
}

export function getWeChatAdRuntime(): { platform?: WeChatAds; rewardId: string; interstitialId: string } {
    const host: GameHost = typeof GameGlobal !== 'undefined' && GameGlobal
        ? GameGlobal : typeof globalThis !== 'undefined' ? globalThis as GameHost : {};
    return {
        platform: typeof wx !== 'undefined' ? wx : host.wx,
        rewardId: typeof host.__MENGSHOU_REWARD_VIDEO_ID__ === 'string' ? host.__MENGSHOU_REWARD_VIDEO_ID__ : REWARD_ID,
        interstitialId: typeof host.__MENGSHOU_INTERSTITIAL_AD_ID__ === 'string' ? host.__MENGSHOU_INTERSTITIAL_AD_ID__ : INTERSTITIAL_ID,
    };
}
/** 平台能力缺失仍属于微信环境，不能因此绕过看广告提示。 */
export function isWeChatAdRuntime(): boolean { return !!getWeChatAdRuntime().platform; }

function quietly(action: () => void): void { try { action(); } catch { /* Observers never control game results. */ } }
export type AdDiagnosticMode = 'off' | 'reward-preload' | 'interstitial-preload' | 'both-preload' | 'full';
type Kind = 'rewarded' | 'interstitial';
export interface AdDiagnosticRow { at: number; instance: number; kind: Kind; operation: string; detail?: string }
export interface AdDiagnosticsSnapshot {
    mode: AdDiagnosticMode; scope: 'local-lifecycle'; nativeCreated: number; nativeDestroyed: number;
    liveNative: number; subscriptions: number; pageLeases: number; fullscreenBusy: boolean;
    cleanupErrors: number; timeline: AdDiagnosticRow[];
}
let diagnosticMode: AdDiagnosticMode = 'full';
let nextInstance = 0, nativeCreated = 0, nativeDestroyed = 0, cleanupErrors = 0;
const timeline: AdDiagnosticRow[] = [];
let fullscreenOwner: object | undefined;
let pool = new WeakMap<WeChatAds, Map<string, Slot>>();
const slots = new Set<Slot>(), leases = new Set<{ cancel(): void; destroy(): void }>();
const retiredNative = new WeakSet<NativeFullscreenAd>();
interface Slot {
    id: number; kind: Kind; platform: WeChatAds; unit: string; create(): NativeFullscreenAd;
    native?: NativeFullscreenAd; configured: boolean; loaded: boolean; generation: number;
    loading?: Promise<boolean>; abortLoad?: () => void; lastError?: unknown;
    listeners: Set<() => void>;
}
function log(slot: Slot, operation: string, detail?: string): void {
    timeline.push({ at: Date.now(), instance: slot.id, kind: slot.kind, operation, ...(detail ? { detail } : {}) });
    if (timeline.length > 400) timeline.splice(0, timeline.length - 400);
}
function modeAllows(kind: Kind, show: boolean): boolean {
    if (diagnosticMode === 'full') return true;
    if (show || diagnosticMode === 'off') return false;
    return diagnosticMode === 'both-preload' || diagnosticMode === (kind === 'rewarded' ? 'reward-preload' : 'interstitial-preload');
}
function classify(slot: Slot, error: unknown): AdDetail {
    const code = (error as { errCode?: number } | null)?.errCode;
    if (code === 1002 || code === 1008) { slot.configured = false; return 'no-unit'; }
    return code === 1004 ? 'no-fill' : 'failed';
}
function subscribe(slot: Slot, event: 'Close' | 'Error', callback: CloseListener | ErrorListener): () => void {
    const native = slot.native!;
    let attached = false;
    const detach = () => {
        if (!attached) return;
        attached = false; slot.listeners.delete(detach);
        try {
            if (event === 'Close') native.offClose(callback as CloseListener);
            else native.offError(callback as ErrorListener);
        } catch { cleanupErrors++; log(slot, 'cleanup-error', 'off' + event); }
    };
    if (event === 'Close') native.onClose(callback as CloseListener);
    else native.onError(callback as ErrorListener);
    attached = true; slot.listeners.add(detach);
    return detach;
}
function retire(slot: Slot, reason: string): void {
    slot.generation++; slot.abortLoad?.(); slot.abortLoad = undefined; slot.loading = undefined;
    for (const detach of Array.from(slot.listeners)) detach();
    const native = slot.native; slot.native = undefined; slot.loaded = false;
    if (!native) return;
    retiredNative.add(native);
    try { native.destroy?.(); } catch { cleanupErrors++; log(slot, 'cleanup-error', 'destroy'); }
    nativeDestroyed++; log(slot, 'destroy', reason);
}
function nativeFor(slot: Slot): NativeFullscreenAd | undefined {
    if (slot.native) return slot.native;
    if (!slot.configured) return undefined;
    try {
        const native = slot.create();
        if (!native || typeof native.show !== 'function' || retiredNative.has(native)) return undefined;
        if (Array.from(slots).some(other => other !== slot && other.native === native)) return undefined;
        slot.native = native; slot.generation++; slot.lastError = undefined;
        nativeCreated++; log(slot, 'create'); return native;
    } catch (error) { slot.lastError = error; log(slot, 'create-failed'); return undefined; }
}
function ensureLoaded(slot: Slot, timeout: number): Promise<boolean> {
    if (slot.loading) return slot.loading;
    if (slot.loaded && slot.native) return Promise.resolve(true);
    const native = nativeFor(slot);
    if (!native) return Promise.resolve(false);
    const generation = slot.generation;
    let settled = false, detach = () => {}, timer: ReturnType<typeof setTimeout> | undefined;
    let resolve: (ready: boolean) => void = () => {};
    const promise = new Promise<boolean>(done => { resolve = done; });
    slot.loading = promise;
    function finish(ok: boolean): void {
        if (settled) return;
        settled = true; clearTimeout(timer); detach();
        if (slot.loading === promise) { slot.loading = undefined; slot.abortLoad = undefined; }
        if (generation === slot.generation) slot.loaded = ok;
        resolve(ok && generation === slot.generation);
    }
    slot.abortLoad = () => finish(false);
    timer = setTimeout(() => { slot.lastError = { timeout: true }; log(slot, 'load-timeout'); finish(false); }, timeout);
    try {
        detach = subscribe(slot, 'Error', error => {
            if (settled || generation !== slot.generation) return;
            slot.lastError = error; log(slot, 'load-error', classify(slot, error)); finish(false);
        });
        log(slot, 'load');
        Promise.resolve(native.load?.()).then(() => {
            if (!settled) { log(slot, 'loaded'); finish(true); }
        }, error => {
            if (!settled) { slot.lastError = error; log(slot, 'load-error', classify(slot, error)); finish(false); }
        });
    } catch (error) { slot.lastError = error; classify(slot, error); finish(false); }
    return promise;
}
function getSlot(options: FullscreenOptions<string>): Slot {
    const platform = options.platform!, kind = options.placement === 'between_levels' ? 'interstitial' : 'rewarded';
    let entries = pool.get(platform);
    if (!entries) { entries = new Map(); pool.set(platform, entries); }
    const key = kind + ':' + options.adUnitId.trim();
    let slot = entries.get(key);
    if (!slot) {
        slot = { id: ++nextInstance, kind, platform, unit: options.adUnitId.trim(), create: options.create,
            configured: true, loaded: false, generation: 0, listeners: new Set() };
        entries.set(key, slot); slots.add(slot);
    }
    return slot;
}
export function getAdDiagnosticsSnapshot(): AdDiagnosticsSnapshot {
    return { mode: diagnosticMode, scope: 'local-lifecycle', nativeCreated, nativeDestroyed,
        liveNative: Array.from(slots).filter(slot => !!slot.native).length,
        subscriptions: Array.from(slots).reduce((sum, slot) => sum + slot.listeners.size, 0),
        pageLeases: leases.size, fullscreenBusy: !!fullscreenOwner, cleanupErrors,
        timeline: timeline.map(row => ({ ...row })) };
}
/** Five diagnostic groups; never automatically invokes show or simulates exposure. */
export function setAdDiagnosticMode(mode: AdDiagnosticMode): void {
    if (!['off', 'reward-preload', 'interstitial-preload', 'both-preload', 'full'].includes(mode)) return;
    for (const lease of Array.from(leases)) lease.cancel();
    for (const slot of slots) retire(slot, 'diagnostic-mode');
    diagnosticMode = mode;
}
/** Application shutdown only. Page changes release leases, not healthy native instances. */
export function disposeApplicationAds(): void {
    for (const lease of Array.from(leases)) lease.destroy();
    for (const slot of slots) retire(slot, 'application-shutdown');
    slots.clear(); pool = new WeakMap(); fullscreenOwner = undefined;
}
interface FullscreenOptions<Result extends string> {
    supported: boolean; adUnitId: string; placement: AdPlacement; platform?: WeChatAds;
    create(): NativeFullscreenAd; closeResult(event: CloseEvent): Result;
    unavailable: Result; cancelled: Result; onDetail?: (detail: AdDetail) => void;
    openTimeoutMs?: number; activity?: AdActivity;
}

/** An application pool owns at most one healthy native instance per kind/unit.
 * A page owns a cancellable lease. Per-request listeners capture their epoch, so
 * captured stale callbacks cannot grant the next request a reward. */
export function createFullscreenController<Result extends string>(options: FullscreenOptions<Result>) {
    const kind: Kind = options.placement === 'between_levels' ? 'interstitial' : 'rewarded';
    const activity = options.activity || adActivity;
    const configured = /^adunit-[a-z0-9_-]+$/i.test(options.adUnitId.trim());
    const timeout = Math.max(1, options.openTimeoutMs ?? 15000);
    const leaseIdentity = {};
    let destroyed = false, slot: Slot | undefined;
    let abort: ((detail: 'cancelled' | 'destroyed') => void) | undefined;
    function report(detail: AdDetail): void { if (options.onDetail) quietly(() => options.onDetail!(detail)); }
    function available(): boolean {
        return !destroyed && options.supported && !!options.platform && configured && (slot?.configured ?? true) && modeAllows(kind, false);
    }
    async function preload(): Promise<boolean> {
        if (!available() || abort) return false;
        slot = slot || getSlot(options);
        const result = await ensureLoaded(slot, timeout);
        if (!result && (slot.lastError as { timeout?: boolean } | undefined)?.timeout) retire(slot, 'preload-timeout');
        return result && !destroyed && available();
    }
    function open(): Promise<Result> {
        writeMetric(options.platform, options.placement, 'request');
        trackEvent('ad_result', { placement: options.placement, phase: 'request' });
        const detail: AdDetail | undefined = destroyed ? 'destroyed' : !options.supported || !options.platform ? 'no-platform'
            : !configured || slot && !slot.configured ? 'no-unit' : !modeAllows(kind, true) ? 'diagnostic'
                : fullscreenOwner ? 'busy' : undefined;
        if (detail) {
            report(detail); writeMetric(options.platform, options.placement, 'unavailable');
            trackEvent('ad_result', { placement: options.placement, result: 'unavailable', reason: detail });
            return Promise.resolve(options.unavailable);
        }
        if (!activity.beginFullscreen(kind)) {
            report('policy'); writeMetric(options.platform, options.placement, 'unavailable');
            trackEvent('ad_result', { placement: options.placement, result: 'unavailable', reason: 'policy' });
            return Promise.resolve(options.unavailable);
        }
        if (options.placement !== 'between_levels') delete pendingRewardMetrics[options.placement];
        fullscreenOwner = leaseIdentity;
        slot = slot || getSlot(options);
        const current = slot;
        return new Promise<Result>(resolve => {
            let settled = false, shown = false;
            let stage: 'loading' | 'opening' | 'visible' | 'retry-loading' = 'loading';
            let openingError: unknown;
            const detachers: Array<() => void> = [];
            let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => finish(options.unavailable, 'open-timeout', true), timeout);
            function markShown(): void {
                if (shown || settled) return;
                shown = true; activity.markFullscreenShown(kind);
                log(current, 'shown'); writeMetric(options.platform, options.placement, 'shown');
                trackEvent('ad_result', { placement: options.placement, phase: 'shown' });
            }
            function finish(result: Result, reason?: AdDetail, discard = false): void {
                if (settled) return;
                settled = true; clearTimeout(timer);
                for (const detach of detachers) detach();
                if (discard) retire(current, reason || 'interrupted');
                current.loaded = false; abort = undefined;
                if (fullscreenOwner === leaseIdentity) fullscreenOwner = undefined;
                activity.endFullscreen();
                const event = result === options.unavailable ? 'unavailable' : result === options.cancelled ? 'cancelled' : 'completed';
                if (event === 'completed' && options.placement !== 'between_levels')
                    pendingRewardMetrics[options.placement] = { platform: options.platform, owner: leaseIdentity };
                writeMetric(options.platform, options.placement, event);
                trackEvent('ad_result', { placement: options.placement, result: event, ...(reason ? { reason } : {}) });
                log(current, event, reason);
                if (reason) report(reason);
                resolve(result);
            }
            abort = reason => finish(options.cancelled, reason, true);
            const native = nativeFor(current), generation = current.generation;
            if (!native) { finish(options.unavailable, classify(current, current.lastError)); return; }
            try {
                detachers.push(subscribe(current, 'Close', event => {
                    if (settled || generation !== current.generation || (stage !== 'opening' && stage !== 'visible')) return;
                    markShown();
                    const result = options.closeResult(event);
                    finish(result, result === options.cancelled ? 'closed-early' : undefined);
                }));
            } catch (error) { finish(options.unavailable, classify(current, error), true); return; }
            void (async () => {
                try {
                    const ready = await ensureLoaded(current, timeout);
                    if (settled) return;
                    if (!ready) {
                        const reason = (current.lastError as { timeout?: boolean } | undefined)?.timeout ? 'open-timeout' : classify(current, current.lastError);
                        finish(options.unavailable, reason, reason === 'open-timeout'); return;
                    }
                    detachers.push(subscribe(current, 'Error', error => {
                        if (settled || generation !== current.generation) return;
                        current.lastError = error;
                        const detail = classify(current, error); log(current, 'error', detail);
                        if (stage === 'opening') openingError = error;
                        else finish(options.unavailable, detail, true);
                    }));
                    async function showOnce(): Promise<void> {
                        // The app may have hidden while the initial/retry load
                        // was pending. Retire only this not-yet-open attempt;
                        // a hide caused by an already opening/visible native ad
                        // must still be allowed to deliver its normal close.
                        if (activity.isForeground?.() === false) {
                            finish(options.cancelled, 'cancelled', true); return;
                        }
                        openingError = undefined; stage = 'opening'; log(current, 'show');
                        await native.show();
                        if (openingError !== undefined) throw openingError;
                    }
                    try { await showOnce(); }
                    catch (error) {
                        if (settled) return;
                        if (!current.configured || !native.load) throw error;
                        stage = 'retry-loading'; current.loaded = false;
                        if (!await ensureLoaded(current, timeout)) throw current.lastError || error;
                        if (settled) return;
                        await showOnce();
                    }
                    if (settled) return;
                    markShown(); stage = 'visible'; clearTimeout(timer);
                    // Bound a missing native close callback without inventing a completed view.
                    timer = setTimeout(() => finish(options.unavailable, 'open-timeout', true), 180000);
                } catch (error) { if (!settled) finish(options.unavailable, classify(current, error), true); }
            })();
        });
    }
    const controller = {
        get available() { return available(); }, preload, open,
        cancel(): void { abort?.('cancelled'); },
        destroy(): void {
            if (destroyed) return;
            destroyed = true; abort?.('destroyed'); leases.delete(controller);
            if (options.placement !== 'between_levels' && pendingRewardMetrics[options.placement]?.owner === leaseIdentity)
                delete pendingRewardMetrics[options.placement];
        },
    };
    leases.add(controller);
    return controller;
}

function supportsOwnedRewardedInstance(platform: WeChatAds | undefined): boolean {
    // Official minigame typings place both multiton and destroy at SDK 2.8.0.
    // Prefer the current system API; old clients may expose only the fallback.
    for (const getter of [platform?.getAppBaseInfo, platform?.getSystemInfoSync]) {
        if (typeof getter !== 'function') continue;
        try {
            const version = getter.call(platform)?.SDKVersion;
            const parts = typeof version === 'string' ? /^(\d+)\.(\d+)(?:\.\d+)?(?:$|[-+])/.exec(version) : null;
            if (parts) return Number(parts[1]) > 2 || Number(parts[1]) === 2 && Number(parts[2]) >= 8;
        } catch { /* Missing system information never fabricates a version. */ }
    }
    // An unversioned host must still honor the explicit multiton request below.
    // If it returns a retired singleton, nativeFor refuses it without a reward.
    return true;
}

export function createRewardVideo(options?: Options, placement: RewardAdPlacement = 'hint'): RewardVideo {
    if (!options) {
        const runtime = getWeChatAdRuntime();
        options = { platform: runtime.platform, adUnitId: runtime.rewardId };
    }
    const { platform, adUnitId = '', onDetail, openTimeoutMs, activity } = options;
    const controller = createFullscreenController<RewardVideoResult>({
        supported: typeof platform?.createRewardedVideoAd === 'function' && supportsOwnedRewardedInstance(platform),
        adUnitId, onDetail, openTimeoutMs, activity,
        // Our application pool reuses one healthy owned instance. After a real
        // cancellation/error retires it, request a fresh identity instead of
        // asking the SDK for its default global singleton again.
        placement, platform, create: () => platform!.createRewardedVideoAd!({ adUnitId: adUnitId.trim(), multiton: true }),
        closeResult: event => event?.isEnded === true ? 'completed' : 'cancelled',
        unavailable: 'unavailable', cancelled: 'cancelled',
    });
    return { get available() { return controller.available; }, preload: controller.preload,
        watch: controller.open, cancel: controller.cancel, destroy: controller.destroy };
}

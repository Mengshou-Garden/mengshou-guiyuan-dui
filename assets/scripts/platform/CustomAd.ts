import { adActivity } from './AdActivity';

/** Optional ad unit for a locally configured build.
 * No native instance is constructed until BOTH explicit gates are true. */
export const CUSTOM_AD_CONFIG = Object.freeze({
    enabled: false,
    templateReviewed: false,
    adUnitId: '',
});
export interface CustomAdSlotBounds { left: number; top: number; width: number; height: number; viewportWidth: number; viewportHeight: number }
export type CustomAdResult = 'opened' | 'disabled' | 'unavailable' | 'cancelled' | 'failed';
type NativeCustomAd = {
    show(): Promise<unknown>; destroy(): void;
    onError(listener: (error: unknown) => void): void; offError(listener: (error: unknown) => void): void;
    onResize?(listener: (size: { width: number; height: number }) => void): void;
    offResize?(listener: (size: { width: number; height: number }) => void): void;
    onClose?(listener: () => void): void; offClose?(listener: () => void): void;
};
type CustomAdPlatform = { createCustomAd?(options: { adUnitId: string; style: { left: number; top: number; width: number } }): NativeCustomAd };
declare const wx: CustomAdPlatform | undefined;
declare const GameGlobal: { wx?: CustomAdPlatform } | undefined;
function platform(): CustomAdPlatform | undefined {
    return typeof wx !== 'undefined' ? wx : typeof GameGlobal !== 'undefined' ? GameGlobal.wx : undefined;
}
function valid(bounds: CustomAdSlotBounds): boolean {
    return Object.values(bounds).every(Number.isFinite) && bounds.left >= 0 && bounds.top >= 0
        && bounds.width >= 1 && bounds.height >= 1 && bounds.viewportWidth > 0 && bounds.viewportHeight > 0
        && bounds.left + bounds.width <= bounds.viewportWidth && bounds.top + bounds.height <= bounds.viewportHeight;
}
type Lease = { native: NativeCustomAd; settled: boolean; destroyed: boolean; bounds: CustomAdSlotBounds;
    error(error: unknown): void; resize(size: { width: number; height: number }): void; close(): void;
    timer: ReturnType<typeof setTimeout>; releaseActivity?: () => void; resolve(result: CustomAdResult): void };

/** Reserved adapter only; no UI, no auto refresh, no fake impression/click or
 * income events. Page owner must hide/destroy before leaving its approved slot. */
export function createCustomAdSlot(options: { enabled?: boolean; templateReviewed?: boolean; adUnitId?: string } = {}) {
    const enabled = options.enabled ?? CUSTOM_AD_CONFIG.enabled;
    const reviewed = options.templateReviewed ?? CUSTOM_AD_CONFIG.templateReviewed;
    const adUnitId = options.adUnitId ?? CUSTOM_AD_CONFIG.adUnitId;
    let lease: Lease | undefined, disposed = false;
    let pending: Promise<CustomAdResult> | undefined;
    const counts = { created: 0, showRequests: 0, showResolved: 0, destroyed: 0, errors: 0 };
    const settle = (item: Lease, result: CustomAdResult) => {
        if (item.settled) return;
        item.settled = true; clearTimeout(item.timer); item.resolve(result);
    };
    const retire = (item: Lease, result: CustomAdResult) => {
        settle(item, result);
        if (item.destroyed) return;
        item.destroyed = true; if (lease === item) { lease = undefined; pending = undefined; }
        item.releaseActivity?.(); item.releaseActivity = undefined;
        try { item.native.offError(item.error); } catch {}
        try { item.native.offResize?.(item.resize); } catch {}
        try { item.native.offClose?.(item.close); } catch {}
        try { item.native.destroy(); counts.destroyed++; } catch { counts.errors++; }
    };
    return {
        get enabled() { return enabled && reviewed && !disposed; },
        show(bounds: CustomAdSlotBounds): Promise<CustomAdResult> {
            if (!enabled || !reviewed || disposed) return Promise.resolve('disabled');
            if (!valid(bounds) || !/^adunit-[a-f0-9]{16}$/.test(adUnitId) || adActivity.getSnapshot().fullscreen)
                return Promise.resolve('unavailable');
            if (pending) return pending;
            const host = platform(); if (!host?.createCustomAd) return Promise.resolve('unavailable');
            let native: NativeCustomAd;
            try { native = host.createCustomAd({ adUnitId, style: { left: bounds.left, top: bounds.top, width: bounds.width } }); counts.created++; }
            catch { counts.errors++; return Promise.resolve('failed'); }
            let resolve!: (result: CustomAdResult) => void;
            const result = new Promise<CustomAdResult>(done => { resolve = done; });
            const item: Lease = { native, bounds: { ...bounds }, destroyed: false, settled: false, resolve,
                error() { if (lease === item && !item.destroyed) { counts.errors++; retire(item, 'failed'); } },
                resize(size) {
                    if (lease !== item || item.destroyed) return;
                    if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0
                        || size.width > item.bounds.width || size.height > item.bounds.height) retire(item, 'unavailable');
                },
                close() { if (lease === item && !item.destroyed) retire(item, 'cancelled'); },
                timer: setTimeout(() => retire(item, 'failed'), 8000),
            };
            lease = item; pending = result;
            const releaseActivity = adActivity.observeFullscreen(active => { if (active) retire(item, 'cancelled'); });
            if (item.destroyed) releaseActivity(); else item.releaseActivity = releaseActivity;
            try {
                if (item.destroyed) return result;
                native.onError(item.error);
                if (item.destroyed) return result;
                native.onResize?.(item.resize);
                if (item.destroyed) return result;
                native.onClose?.(item.close);
                if (item.destroyed) return result;
                counts.showRequests++;
                Promise.resolve(native.show()).then(() => {
                    if (lease !== item || item.destroyed) return;
                    if (adActivity.getSnapshot().fullscreen) { retire(item, 'cancelled'); return; }
                    counts.showResolved++; settle(item, 'opened');
                }, item.error);
            } catch (error) { item.error(error); }
            return result;
        },
        /** Destroy instead of assuming every template supports hide(). */
        hide(): void { if (lease) retire(lease, 'cancelled'); },
        destroy(): void { if (disposed) return; disposed = true; if (lease) retire(lease, 'cancelled'); },
        diagnostics() { return { enabled, templateReviewed: reviewed, active: !!lease, disposed, ...counts,
            revenueRecorded: false, impressionClaimed: false }; },
    };
}

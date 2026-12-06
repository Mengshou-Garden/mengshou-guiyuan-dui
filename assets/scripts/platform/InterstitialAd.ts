import { createFullscreenController, getWeChatAdRuntime } from './RewardVideo';
import type { AdActivity } from './AdActivity';
import type { AdDetail, WeChatAds } from './RewardVideo';

export type InterstitialAdResult = 'closed' | 'unavailable' | 'cancelled';
export interface InterstitialAd {
    readonly available: boolean;
    preload(): Promise<boolean>;
    show(): Promise<InterstitialAdResult>;
    cancel(): void;
    destroy(): void;
}
interface Options {
    platform?: WeChatAds;
    adUnitId?: string;
    onDetail?: (detail: AdDetail) => void;
    openTimeoutMs?: number;
    activity?: AdActivity;
}

/** 仅由关卡间的用户动作调用 show；加载首页、3D行走与关卡进行中不得调用。 */
export function createInterstitialAd(options?: Options): InterstitialAd {
    if (!options) {
        const runtime = getWeChatAdRuntime();
        options = { platform: runtime.platform, adUnitId: runtime.interstitialId };
    }
    const { platform, adUnitId = '', onDetail, openTimeoutMs, activity } = options;
    const controller = createFullscreenController<InterstitialAdResult>({
        supported: typeof platform?.createInterstitialAd === 'function', adUnitId, onDetail, openTimeoutMs, activity,
        placement: 'between_levels', platform,
        create: () => platform!.createInterstitialAd!({ adUnitId: adUnitId.trim() }),
        closeResult: () => 'closed', unavailable: 'unavailable', cancelled: 'cancelled',
    });
    return { get available() { return controller.available; }, preload: controller.preload,
        show: controller.open, cancel: controller.cancel, destroy: controller.destroy };
}

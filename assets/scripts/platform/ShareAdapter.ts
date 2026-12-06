import { trackEvent } from './LocalAnalytics';
import type { GameShareCapture } from './CaptureGameShare';
export interface GameShareOptions { mode: 'world' | 'challenge'; level?: number; capture?: GameShareCapture }
export type GameShareResult = 'opened' | 'downloaded' | 'cancelled' | 'unavailable' | 'failed';
type ShareCard = { title: string; imageUrl: string; query: string };
interface SharingPlatform {
    shareAppMessage?(options: ShareCard): void;
    showShareMenu?(options: { withShareTicket: boolean }): void;
    onShareAppMessage?(listener: () => ShareCard): void;
    offShareAppMessage?(listener: () => ShareCard): void;
}
declare const wx: SharingPlatform | undefined;
declare const GameGlobal: { wx?: SharingPlatform } | undefined;
function platform(): SharingPlatform | undefined {
    if (typeof wx !== 'undefined') return wx;
    return typeof GameGlobal !== 'undefined' ? GameGlobal.wx : undefined;
}
function card(options: GameShareOptions): ShareCard {
    const mode = options.mode === 'challenge' ? 'challenge' : 'world';
    const level = Number.isInteger(options.level) && options.level! >= 1 && options.level! <= 500 ? options.level : undefined;
    return {
        title: mode === 'world' ? '来萌兽归园队，经营自己的动物园' : level ? '萌兽归园队 · 一起挑战第' + level + '关' : '萌兽归园队 · 一起接萌兽回家',
        imageUrl: options.capture?.status === 'captured' && options.capture.mode === mode
            && options.capture.imageUrl ? options.capture.imageUrl : 'brand-art.jpg',
        query: 'source=share&mode=' + mode + (level ? '&level=' + level : ''),
    };
}
/** Call only from the player's share button. Opening the share sheet grants nothing. */
export async function shareGame(options: GameShareOptions): Promise<GameShareResult> {
    try {
        if (options.capture && options.capture.status !== 'captured')
            return options.capture.status === 'cancelled' ? 'cancelled' : options.capture.status;
        if (options.capture?.status === 'captured' && (options.capture.mode !== options.mode
            || (options.mode === 'challenge' && options.capture.level !== options.level))) return 'cancelled';
        const p = platform(), data = card(options);
        if (typeof p?.shareAppMessage === 'function') {
            if (options.capture && !options.capture.imageUrl) return 'unavailable';
            p.shareAppMessage(data);
            trackEvent('meaningful_action', { mode: options.mode, action: 'share-open', result: 'opened' });
            return 'opened';
        }
        const browser = globalThis as unknown as { navigator?: { share?(data: { title: string; text: string; url?: string; files?: File[] }): Promise<void>; canShare?(data: { files: File[] }): boolean }; location?: { href: string } };
        const capture = options.capture?.status === 'captured' ? options.capture : undefined;
        if (capture?.blob) {
            const name = 'mengshou-' + (options.mode === 'challenge' ? 'level-' + (options.level || '') : 'diary') + '.png';
            const file = typeof File === 'function' ? new File([capture.blob], name, { type: capture.blob.type }) : undefined;
            if (file && browser.navigator?.share && browser.navigator.canShare?.({ files: [file] })) {
                await browser.navigator.share({ title: '萌兽归园队', text: data.title, files: [file] });
                trackEvent('meaningful_action', { mode: options.mode, action: 'share-open', result: 'opened' });
                return 'opened';
            }
            if (typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
                const url = URL.createObjectURL(capture.blob), link = document.createElement('a');
                try { link.href = url; link.download = name; link.style.display = 'none'; document.body.appendChild(link); link.click(); }
                finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
                trackEvent('meaningful_action', { mode: options.mode, action: 'share-download', result: 'downloaded' });
                return 'downloaded';
            }
            return 'unavailable';
        }
        if (typeof browser.navigator?.share !== 'function') return 'unavailable';
        // Do not propagate test-session parameters, page tokens or a private fragment.
        await browser.navigator.share({ title: '萌兽归园队', text: data.title,
            ...(browser.location ? { url: browser.location.href.split(/[?#]/)[0] } : {}) });
        trackEvent('meaningful_action', { mode: options.mode, action: 'share-open', result: 'opened' });
        return 'opened';
    } catch (error) {
        return (error as { name?: string } | undefined)?.name === 'AbortError' ? 'cancelled' : 'failed';
    }
}
type MenuEntry = { platform: SharingPlatform; listener: () => ShareCard; leases: number; options: GameShareOptions };
let menu: MenuEntry | undefined;
export function installShareMenu(options: GameShareOptions = { mode: 'world' }): () => void {
    const p = platform();
    if (!p?.onShareAppMessage || !p.offShareAppMessage || !p.showShareMenu) return () => {};
    if (!menu || menu.platform !== p) {
        if (menu) { try { menu.platform.offShareAppMessage!(menu.listener); } catch { /* Best-effort old host cleanup. */ } }
        const record: MenuEntry = { platform: p, leases: 0, options, listener: () => card(record.options) };
        try { p.onShareAppMessage(record.listener); p.showShareMenu({ withShareTicket: false }); menu = record; }
        catch { try { p.offShareAppMessage(record.listener); } catch {} return () => {}; }
    }
    const record = menu; record.leases++; record.options = options;
    let released = false;
    return () => {
        if (released) return;
        released = true; record.leases--;
        if (record.leases || menu !== record) return;
        try { p.offShareAppMessage!(record.listener); } catch { /* Idempotent lease release. */ }
        menu = undefined;
    };
}

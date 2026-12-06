import { assetManager, ImageAsset, Rect, resources, Size, SpriteFrame, Texture2D, Vec2 } from 'cc';

/** Four decorative slices of the approved, text-free home artwork. All live
 * names, descriptions and controls belong to ModeHome rather than this atlas. */
export const MENU_HOME_REGIONS = {
    hero: [0, 0, 916, 742],
    world: [0, 742, 916, 387],
    challenge: [0, 1129, 916, 390],
    bottom: [0, 1519, 916, 198],
} as const;
export type MenuHomeRegion = keyof typeof MENU_HOME_REGIONS;
export interface MenuHomeAtlas { frame(region: MenuHomeRegion): SpriteFrame }
export interface MenuHomeArtLease { ready: Promise<MenuHomeAtlas>; release(): void }

type RawHomeArt = { version: number; basePath: string; revision?: string };
type Entry = {
    ready: Promise<MenuHomeAtlas>; users: number; cancelled: boolean;
    image?: ImageAsset; texture?: Texture2D; frames: Map<MenuHomeRegion, SpriteFrame>;
};
let shared: Entry | undefined;

function rawConfiguration(): RawHomeArt | undefined {
    const raw = (globalThis as unknown as { __RESCUE_HOME_ART__?: RawHomeArt }).__RESCUE_HOME_ART__;
    if (!raw) return undefined;
    if (raw.version !== 1 || typeof raw.basePath !== 'string' || !raw.basePath
        || /[\\\u0000]/.test(raw.basePath) || raw.basePath.includes('..')
        || (raw.revision !== undefined && !/^[a-f0-9]{64}$/.test(raw.revision)))
        throw new Error('首页美术资源入口无效');
    return raw;
}

function loadImage(): Promise<ImageAsset> {
    return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true; reject(new Error('首页画面读取超时，请重试'));
        }, 15000);
        const finish = (error: unknown, image?: ImageAsset): void => {
            if (settled) return;
            settled = true; clearTimeout(timer);
            if (error || !image) reject(error || new Error('首页画面为空'));
            else resolve(image);
        };
        try {
            const raw = rawConfiguration();
            if (raw) {
                let path = raw.basePath.replace(/\/$/, '') + '/home-v52.png';
                if (raw.revision && /^https?:\/\//.test(path)) path += '?v=' + raw.revision;
                assetManager.loadRemote<ImageAsset>(path, { ext: '.png' }, finish);
            } else resources.load('home-v52/home-v52', ImageAsset, finish);
        } catch (error) { finish(error); }
    });
}

function dispose(entry: Entry): void {
    for (const frame of entry.frames.values()) frame.destroy();
    entry.frames.clear();
    entry.texture?.destroy(); entry.texture = undefined;
    entry.image?.decRef(); entry.image = undefined;
}

function createEntry(): Entry {
    const entry: Entry = { users: 0, cancelled: false, frames: new Map(), ready: Promise.resolve(undefined as never) };
    entry.ready = loadImage().then(image => {
        image.addRef(); entry.image = image;
        if (entry.cancelled) throw new Error('首页画面读取已取消');
        if (image.width !== 916 || image.height !== 1717) throw new Error('首页画面尺寸与设计不符');
        const texture = entry.texture = new Texture2D(); texture.image = image;
        for (const [name, area] of Object.entries(MENU_HOME_REGIONS)) {
            const frame = new SpriteFrame(); frame.texture = texture;
            frame.rect = new Rect(area[0], area[1], area[2], area[3]);
            frame.originalSize = new Size(area[2], area[3]); frame.offset = new Vec2(0, 0);
            frame.packable = false; entry.frames.set(name as MenuHomeRegion, frame);
        }
        return { frame(region: MenuHomeRegion): SpriteFrame {
            const frame = entry.frames.get(region);
            if (!frame || entry.cancelled) throw new Error('首页画面已经释放');
            return frame;
        } };
    }).catch(error => {
        dispose(entry);
        if (shared === entry) shared = undefined;
        throw error;
    });
    // A page may leave while the engine still owns the image request. A rejected
    // detached lease stays handled, and its own observer still receives failure.
    void entry.ready.catch(() => {});
    return entry;
}

/** Lightweight, separately leased menu art; the 3D model bundle is never loaded. */
export function acquireMenuHomeArt(): MenuHomeArtLease {
    const entry = shared || (shared = createEntry());
    entry.users++;
    let released = false;
    return { ready: entry.ready, release(): void {
        if (released) return;
        released = true; entry.users--;
        if (entry.users) return;
        entry.cancelled = true;
        if (shared === entry) shared = undefined;
        dispose(entry);
    } };
}

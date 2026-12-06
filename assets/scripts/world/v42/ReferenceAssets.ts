import { assetManager, ImageAsset, JsonAsset, Rect, resources, Size, SpriteFrame, Texture2D } from 'cc';
import { isReferenceHeroLibrary } from './ReferenceHeroes';
import { isReferenceEnvironmentAO, type ReferenceEnvironmentAOData } from './ReferenceEnvironmentAO';

/** Artwork accepted for the V4.2 rebuild. Source builds load the Creator resources
 * bundle; explicitly identified derived previews load the same bytes as raw art.
 * No visual placeholder may silently replace a failed production asset. */
export const REFERENCE_ART_VERSION = 1;
export const REFERENCE_SPRITES = [
    'paper-panel', 'paper-pill', 'green-pill', 'green-primary', 'compass',
    'thumbnail-winch', 'thumbnail-rabbit-house', 'thumbnail-penguin-pool',
    'portrait-rabbit', 'portrait-monkey', 'portrait-penguin',
] as const;

type RawArt = { version: number; basePath: string; subpackage?: string; revision?: string };
type MiniPlatform = { loadSubpackage?: (options: {
    name: string; success: () => void; fail: (error: unknown) => void;
}) => unknown };
type Environment = { __RESCUE_REFERENCE_ART__?: RawArt; wx?: MiniPlatform };
type ArtImage = { image: ImageAsset; texture: Texture2D; frame?: SpriteFrame };
const images = new Map<string, ArtImage>();
let heroData: unknown;
let environmentAO: ReferenceEnvironmentAOData | null = null;
let loaded = false;
let loading: Promise<void> | undefined;
let generation = 0;

export function getReferenceTexture(name = 'surface-atlas'): Texture2D | null {
    return images.get(name)?.texture || null;
}
export function getReferenceSprite(name: string): SpriteFrame | null {
    return images.get(name)?.frame || null;
}
export function getReferenceHeroData(): unknown { return heroData; }
export function getReferenceEnvironmentAO(): ReferenceEnvironmentAOData | null { return environmentAO; }
export function referenceAssetsReady(): boolean { return loaded; }

function rawConfiguration(): RawArt | undefined {
    const raw = (globalThis as unknown as Environment).__RESCUE_REFERENCE_ART__;
    if (!raw) return undefined;
    if (raw.version !== REFERENCE_ART_VERSION || typeof raw.basePath !== 'string'
        || !raw.basePath || /[\\\u0000]/.test(raw.basePath) || raw.basePath.includes('..'))
        throw new Error('3D美术资源入口无效');
    if (raw.subpackage && raw.subpackage !== 'worldart') throw new Error('未知美术分包');
    if (raw.revision && !/^[a-f0-9]{64}$/.test(raw.revision)) throw new Error('美术资源版本无效');
    return raw;
}

function timed<T>(label: string, begin: (complete: (error: unknown, value?: T) => void) => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true; reject(new Error(label + '加载超时，请重试'));
        }, 30000);
        const complete = (error: unknown, value?: T): void => {
            if (settled) return;
            settled = true; clearTimeout(timer);
            if (error || value === undefined) reject(error || new Error(label + '内容为空'));
            else resolve(value);
        };
        try { begin(complete); } catch (error) { complete(error); }
    });
}

async function readySubpackage(raw: RawArt | undefined): Promise<void> {
    if (!raw?.subpackage) return;
    const platform = (globalThis as unknown as Environment).wx;
    if (!platform?.loadSubpackage) throw new Error('当前环境不能加载3D美术分包');
    await timed<boolean>('美术分包', complete => platform.loadSubpackage!({
        name: raw.subpackage!, success: () => complete(null, true), fail: error => complete(error),
    }));
}

function resourcePath(file: string): string { return 'world-v42/' + file.replace(/\.[^.]+$/, ''); }
function rawPath(raw: RawArt, file: string): string {
    const path = raw.basePath.replace(/\/$/, '') + '/' + file;
    return raw.revision && /^https?:\/\//.test(path) ? path + '?v=' + raw.revision : path;
}

async function loadImage(file: string, raw: RawArt | undefined): Promise<ImageAsset> {
    return timed<ImageAsset>(file, complete => {
        if (raw) assetManager.loadRemote<ImageAsset>(rawPath(raw, file),
            { ext: file.endsWith('.jpg') ? '.jpg' : '.png' }, (error, image) => complete(error, image));
        else resources.load(resourcePath(file), ImageAsset, (error, image) => complete(error, image));
    });
}

async function loadHeroes(raw: RawArt | undefined): Promise<unknown> {
    const asset = await timed<JsonAsset>('角色模型', complete => {
        if (raw) assetManager.loadRemote<JsonAsset>(rawPath(raw, 'heroes.json'),
            { ext: '.json' }, (error, value) => complete(error, value));
        else resources.load('world-v42/heroes', JsonAsset, (error, value) => complete(error, value));
    });
    const data: unknown = asset.json;
    if (!isReferenceHeroLibrary(data)) throw new Error('角色模型格式不正确');
    return data;
}

async function loadEnvironmentAO(raw: RawArt | undefined): Promise<ReferenceEnvironmentAOData> {
    const asset = await timed<JsonAsset>('环境光照', complete => {
        if (raw) assetManager.loadRemote<JsonAsset>(rawPath(raw, 'environment-ao.json'),
            { ext: '.json' }, (error, value) => complete(error, value));
        else resources.load('world-v42/environment-ao', JsonAsset, (error, value) => complete(error, value));
    });
    const data: unknown = asset.json;
    if (!isReferenceEnvironmentAO(data)) throw new Error('环境光照资源格式不正确');
    return data;
}

function dispose(records: Map<string, ArtImage>): void {
    for (const record of records.values()) {
        record.frame?.destroy(); record.texture.destroy(); record.image.decRef();
    }
    records.clear();
}

/** Bounded loading, transactional cache activation, and retry after failure. */
export function preloadReferenceAssets(onProgress?: (done: number, total: number) => void): Promise<void> {
    if (loaded) return Promise.resolve();
    if (loading) return loading;
    const revision = generation;
    loading = (async () => {
        const raw = rawConfiguration();
        await readySubpackage(raw);
        const stage = new Map<string, ArtImage>();
        let next = 0, done = 0;
        let nextHeroes: unknown;
        let nextEnvironmentAO: ReferenceEnvironmentAOData | null = null;
        const failures: unknown[] = [];
        const files = ['surface-atlas.jpg', 'grass-ground.jpg', ...REFERENCE_SPRITES.map(name => 'ui/' + name + '.png'), 'heroes.json', 'environment-ao.json'];
        const worker = async (): Promise<void> => {
            while (next < files.length && !failures.length && revision === generation) {
                const file = files[next++];
                try {
                    if (file === 'heroes.json') nextHeroes = await loadHeroes(raw);
                    else if (file === 'environment-ao.json') nextEnvironmentAO = await loadEnvironmentAO(raw);
                    else {
                        const source = await loadImage(file, raw);
                        if (!(source.width > 0 && source.height > 0)) throw new Error(file + '尺寸无效');
                        const name = file.replace(/^ui\//, '').replace(/\.[^.]+$/, '');
                        const texture = new Texture2D();
                        const item: ArtImage = { image: source, texture };
                        source.addRef();
                        stage.set(name, item);
                        texture.image = source;
                        if (file.startsWith('ui/')) {
                            const frame = new SpriteFrame(); item.frame = frame;
                            frame.texture = texture;
                            frame.rect = new Rect(0, 0, source.width, source.height);
                            frame.originalSize = new Size(source.width, source.height);
                        }
                    }
                    done++; onProgress?.(done, files.length);
                } catch (error) { failures.push(error); }
            }
        };
        await Promise.all([worker(), worker(), worker()]);
        if (failures.length || revision !== generation) {
            dispose(stage);
            throw failures[0] || new Error('3D美术加载已取消');
        }
        for (const [name, record] of stage) images.set(name, record);
        heroData = nextHeroes; environmentAO = nextEnvironmentAO; loaded = true;
    })();
    const pending = loading;
    void pending.catch(() => { if (loading === pending) loading = undefined; });
    return pending;
}

/** Only the application owner releases this cache, after the 3D view/HUD. */
export function releaseReferenceAssets(): void {
    generation++; loaded = false; loading = undefined; heroData = undefined; environmentAO = null; dispose(images);
}

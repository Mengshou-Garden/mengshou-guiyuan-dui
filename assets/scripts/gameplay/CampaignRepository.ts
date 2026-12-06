import { assetManager, JsonAsset } from 'cc';
import type { CampaignEntry, CampaignGroup } from '../contracts/Campaign';
import type { Mission } from '../contracts/Presentation';
import { CAMPAIGN_ENTRIES, CAMPAIGN_GROUPS, CAMPAIGN_CONTENT_HASH } from './core/CampaignManifest';
import { contentHash } from './core/contentHash';

export type CampaignLoadPhase = 'idle' | 'bundle' | 'data' | 'verify' | 'ready' | 'error' | 'cancelled';
export interface CampaignLoadProgress {
    index: number; group: string; phase: CampaignLoadPhase; message: string;
    /** Only supplied when the loader actually reports measurable work. */
    completed?: number; total?: number; ratio?: number;
}
export type CampaignGroupLoader = (group: CampaignGroup, progress: (phase: 'bundle' | 'data', completed?: number, total?: number) => void)
    => Promise<{ data: unknown; release?(): void }>;
export class CampaignLoadError extends Error {
    readonly code: 'invalid-index' | 'download' | 'invalid-content' | 'timeout' | 'cancelled';
    constructor(code: CampaignLoadError['code'], message: string) { super(message); this.name = 'CampaignLoadError'; this.code = code; }
}
type RawCampaign = { version: number; basePath: string; contentHash: string };
declare const GameGlobal: { __MENGSHOU_CAMPAIGN__?: RawCampaign } | undefined;
function rawConfiguration(): RawCampaign | undefined {
    const h = typeof GameGlobal !== 'undefined' ? GameGlobal : globalThis as { __MENGSHOU_CAMPAIGN__?: RawCampaign };
    const raw = h.__MENGSHOU_CAMPAIGN__;
    if (!raw) return undefined;
    if (raw.version !== 1 || typeof raw.basePath !== 'string' || !/^https?:\/\//.test(raw.basePath)
        || /[\\\u0000]/.test(raw.basePath) || raw.basePath.includes('..') || raw.contentHash !== CAMPAIGN_CONTENT_HASH)
        throw new CampaignLoadError('invalid-content', '关卡资源入口不匹配，请重新打开游戏');
    return raw;
}
function leasedJson(asset: JsonAsset): { data: unknown; release(): void } {
    // Dynamic loads need a held reference. Releasing an entire bundle path can
    // evict a newer retry of the same asset when an older request finishes late.
    asset.addRef();
    let released = false;
    return { data: asset.json, release() { if (!released) { released = true; asset.decRef(); } } };
}
function builtInLoader(group: CampaignGroup, progress: (phase: 'bundle' | 'data', completed?: number, total?: number) => void): Promise<{ data: unknown; release?(): void }> {
    const raw = rawConfiguration();
    if (raw) {
        progress('data');
        return new Promise((resolve, reject) => assetManager.loadRemote(
            raw.basePath.replace(/\/$/, '') + '/' + group.id + '/missions.json?v=' + group.contentHash,
            { ext: '.json' }, (error: Error | null, data: unknown) => error ? reject(error)
                : resolve(data instanceof JsonAsset ? leasedJson(data) : { data })));
    }
    progress('bundle');
    return new Promise((resolve, reject) => {
        assetManager.loadBundle(group.id, (error, bundle) => {
            if (error || !bundle) { reject(error || Error('missing bundle')); return; }
            progress('data');
            bundle.load(group.assetKey, JsonAsset, (finished: number, total: number) => progress('data', finished, total), (cause, asset) => {
                if (cause || !asset) { reject(cause || Error('missing missions')); return; }
                resolve(leasedJson(asset));
            });
        });
    });
}
function freeze<T>(value: T): T {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const item of Object.values(value as Record<string, unknown>)) freeze(item);
    }
    return value;
}
function releaseSafely(release?: () => void): void { try { release?.(); } catch { /* Cache cleanup cannot fail a new request. */ } }
const MESSAGES: Record<CampaignLoadPhase, string> = {
    idle: '准备出发', bundle: '正在下载这一组关卡', data: '正在读取关卡', verify: '正在检查关卡内容',
    ready: '准备好了', error: '关卡暂时没有加载成功，请重试', cancelled: '已取消加载，进度已保留',
};

/** No storage writes: a missing or failed pack can never erase existing scores. */
export class CampaignRepository {
    private cache = new Map<string, { missions: readonly Mission[]; release?: () => void }>();
    private pending = new Map<string, Promise<readonly Mission[]>>();
    private progressSubscribers = new Map<string, Set<(phase: 'bundle' | 'data' | 'verify', completed?: number, total?: number) => void>>();
    private listeners = new Set<(progress: CampaignLoadProgress) => void>();
    private activeCalls = new Set<() => void>();
    private serial = 0;
    private state: CampaignLoadProgress = { index: -1, group: '', phase: 'idle', message: MESSAGES.idle };
    private loader: CampaignGroupLoader;
    private entries: readonly CampaignEntry[];
    private groups: readonly CampaignGroup[];
    private timeoutMs: number;
    constructor(options: { loader?: CampaignGroupLoader; entries?: readonly CampaignEntry[]; groups?: readonly CampaignGroup[]; timeoutMs?: number } = {}) {
        this.loader = options.loader || builtInLoader; this.entries = options.entries || CAMPAIGN_ENTRIES;
        this.groups = options.groups || CAMPAIGN_GROUPS; this.timeoutMs = options.timeoutMs ?? 25000;
    }
    subscribe(listener: (progress: CampaignLoadProgress) => void): () => void {
        this.listeners.add(listener); try { listener({ ...this.state }); } catch { /* Subscriber isolation. */ }
        let disposed = false;
        return () => { if (disposed) return; disposed = true; this.listeners.delete(listener); };
    }
    getProgress(): CampaignLoadProgress { return { ...this.state }; }
    private publish(index: number, group: string, phase: CampaignLoadPhase, completed?: number, total?: number): void {
        const measured = Number.isFinite(completed) && Number.isFinite(total) && total! > 0 && completed! >= 0;
        this.state = { index, group, phase, message: MESSAGES[phase],
            ...(measured ? { completed, total, ratio: Math.min(1, completed! / total!) } : {}) };
        for (const listener of this.listeners) { try { listener({ ...this.state }); } catch { /* A view cannot break loading. */ } }
    }
    private entry(index: number): CampaignEntry {
        if (!Number.isInteger(index) || index < 0 || index >= this.entries.length || this.entries[index].index !== index)
            throw new CampaignLoadError('invalid-index', '关卡编号无效');
        return this.entries[index];
    }
    peek(index: number): Mission | undefined {
        const entry = this.entry(index), group = this.groups.find(item => item.id === entry.group);
        return group ? this.cache.get(group.id)?.missions[index - group.start] : undefined;
    }
    private groupData(group: CampaignGroup, progress: (phase: 'bundle' | 'data' | 'verify', completed?: number, total?: number) => void): Promise<readonly Mission[]> {
        const cached = this.cache.get(group.id);
        if (cached) { this.cache.delete(group.id); this.cache.set(group.id, cached); return Promise.resolve(cached.missions); }
        const pending = this.pending.get(group.id);
        if (pending) { this.progressSubscribers.get(group.id)?.add(progress); return pending; }
        const subscribers = new Set([progress]); this.progressSubscribers.set(group.id, subscribers);
        const notify = (phase: 'bundle' | 'data' | 'verify', completed?: number, total?: number) => {
            for (const subscriber of subscribers) subscriber(phase, completed, total);
        };
        const load = new Promise<readonly Mission[]>((resolve, reject) => {
            let settled = false;
            const timer = setTimeout(() => { settled = true; reject(new CampaignLoadError('timeout', '关卡下载超时，请检查网络后重试')); }, this.timeoutMs);
            Promise.resolve().then(() => this.loader(group, (phase, completed, total) => { if (!settled) notify(phase, completed, total); })).then(payload => {
                if (settled) { releaseSafely(payload.release); return; }
                settled = true; clearTimeout(timer);
                try {
                    notify('verify');
                    const data = payload.data instanceof JsonAsset ? payload.data.json : payload.data;
                    if (!Array.isArray(data) || data.length !== group.count || group.end - group.start !== group.count
                        || contentHash(JSON.stringify(data)) !== group.contentHash) throw Error('group-hash');
                    for (let offset = 0; offset < data.length; offset++) {
                        const mission = data[offset] as Mission, expected = this.entries[group.start + offset];
                        if (!expected || expected.group !== group.id || mission?.level?.id !== expected.id
                            || mission.title !== expected.title || mission.brief !== expected.brief
                            || mission.level.ruleVersion !== expected.ruleVersion
                            || contentHash(JSON.stringify(mission.level)) !== expected.contentHash
                            || JSON.stringify(mission.level.vehicles.map(vehicle => vehicle.id)) !== JSON.stringify(expected.vehicleIds)) throw Error('entry-hash');
                    }
                    const missions = freeze(data as Mission[]);
                    this.cache.set(group.id, { missions, release: payload.release });
                    while (this.cache.size > 2) {
                        const oldest = this.cache.keys().next().value!;
                        releaseSafely(this.cache.get(oldest)?.release); this.cache.delete(oldest);
                    }
                    resolve(missions);
                } catch { releaseSafely(payload.release); reject(new CampaignLoadError('invalid-content', '关卡内容校验未通过，请重试；已有进度会保留')); }
            }, error => {
                if (settled) return;
                settled = true; clearTimeout(timer);
                reject(error instanceof CampaignLoadError ? error : new CampaignLoadError('download', '这一组关卡尚未下载，请检查网络后重试'));
            });
        });
        this.pending.set(group.id, load);
        const clean = () => { if (this.pending.get(group.id) === load) { this.pending.delete(group.id); this.progressSubscribers.delete(group.id); } };
        void load.then(clean, clean);
        return load;
    }
    async load(index: number): Promise<Mission> {
        const entry = this.entry(index), group = this.groups.find(item => item.id === entry.group);
        if (!group || index < group.start || index >= group.end) throw new CampaignLoadError('invalid-content', '关卡目录不完整');
        const serial = ++this.serial;
        this.publish(index, group.id, this.cache.has(group.id) ? 'ready' : 'bundle');
        return new Promise<Mission>((resolve, reject) => {
            let done = false;
            const cancel = () => { if (done) return; done = true; this.activeCalls.delete(cancel); reject(new CampaignLoadError('cancelled', MESSAGES.cancelled)); };
            this.activeCalls.add(cancel);
            this.groupData(group, (phase, completed, total) => { if (!done && serial === this.serial) this.publish(index, group.id, phase, completed, total); }).then(missions => {
                if (done) return;
                done = true; this.activeCalls.delete(cancel);
                if (serial === this.serial) this.publish(index, group.id, 'ready', 1, 1);
                resolve(missions[index - group.start]);
            }, error => {
                if (done) return;
                done = true; this.activeCalls.delete(cancel);
                if (serial === this.serial) this.publish(index, group.id, 'error');
                reject(error);
            });
        });
    }
    async prefetch(index: number): Promise<void> {
        const entry = this.entry(index), group = this.groups.find(item => item.id === entry.group);
        if (!group) throw new CampaignLoadError('invalid-content', '关卡目录不完整');
        await this.groupData(group, () => {});
    }
    cancelPending(): void {
        this.serial++;
        for (const cancel of Array.from(this.activeCalls)) cancel();
        this.publish(this.state.index, this.state.group, 'cancelled');
    }
    getDiagnostics(): { cachedGroups: string[]; pendingGroups: string[]; subscribers: number; activeCalls: number } {
        return { cachedGroups: Array.from(this.cache.keys()), pendingGroups: Array.from(this.pending.keys()), subscribers: this.listeners.size, activeCalls: this.activeCalls.size };
    }
}
export const campaignRepository = new CampaignRepository();

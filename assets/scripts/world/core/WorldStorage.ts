import { createWorldState, cloneWorldState, isWorldState, type WorldState } from './WorldCore';
import { compatibleStoragePort } from '../../platform/StoragePort';

export const WORLD_STORAGE_KEY = 'mengshou.world.v1';
export type WorldStorageStatus = 'ready' | 'write-failed' | 'read-failed' | 'unsupported' | 'corrupt' | 'conflict' | 'invalid-state';
export interface WorldStoragePort {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}
export interface WorldLoadResult {
    state: WorldState;
    status: WorldStorageStatus;
    message: string;
}
export interface WorldWriteResult {
    ok: boolean;
    status: WorldStorageStatus;
    message: string;
}

function parseWorld(text: string): { state?: WorldState; status: WorldStorageStatus } {
    let value: unknown;
    try { value = JSON.parse(text); } catch { return { status: 'corrupt' }; }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const version = (value as Record<string, unknown>).version;
        if (typeof version === 'number' && Number.isSafeInteger(version) && version !== 1)
            return { status: 'unsupported' };
    }
    return isWorldState(value) ? { state: cloneWorldState(value), status: 'ready' } : { status: 'corrupt' };
}

/** 注入 localStorage 兼容端口。只接触独立世界键，不读写 mengshou.park.v1。 */
export class WorldStorage {
    private io: WorldStoragePort;
    private storageStatus: WorldStorageStatus = 'ready';
    private baseline: string | null = null;
    private loaded = false;
    private readWasUncertain = false;

    constructor(storage: WorldStoragePort) { this.io = compatibleStoragePort(storage); }

    get status(): WorldStorageStatus { return this.storageStatus; }

    notice(): string {
        switch (this.storageStatus) {
        case 'write-failed': return '本次世界进度尚未保存，请勿关闭；下次操作会重试。';
        case 'read-failed': return '暂时无法读取世界存档，本次进度尚未保存，请勿关闭。';
        case 'unsupported': return '世界存档版本暂不支持，已保留原档；本次进度不会覆盖。';
        case 'corrupt': return '原世界存档无法读取，已保留原档；本次进度暂未保存。';
        case 'conflict': return '检测到另一份世界存档，已保留原档；本次进度尚未保存，请勿关闭。';
        case 'invalid-state': return '世界进度校验未通过，原存档已保留；请勿关闭游戏。';
        default: return '';
        }
    }

    load(): WorldLoadResult {
        this.loaded = true;
        let text: string | null;
        try { text = this.io.getItem(WORLD_STORAGE_KEY); }
        catch {
            this.storageStatus = 'read-failed'; this.readWasUncertain = true;
            return { state: createWorldState(), status: this.storageStatus, message: this.notice() };
        }
        this.readWasUncertain = false;
        this.baseline = text;
        if (text === null) {
            this.storageStatus = 'ready';
            return { state: createWorldState(), status: this.storageStatus, message: '' };
        }
        const parsed = parseWorld(text);
        this.storageStatus = parsed.status;
        return { state: parsed.state || createWorldState(), status: this.storageStatus, message: this.notice() };
    }

    save(state: WorldState): WorldWriteResult {
        if (this.storageStatus === 'unsupported' || this.storageStatus === 'corrupt' || this.storageStatus === 'conflict')
            return { ok: false, status: this.storageStatus, message: this.notice() };
        if (!isWorldState(state)) {
            this.storageStatus = 'invalid-state';
            return { ok: false, status: this.storageStatus, message: this.notice() };
        }
        let existing: string | null;
        try { existing = this.io.getItem(WORLD_STORAGE_KEY); }
        catch {
            this.storageStatus = 'read-failed';
            if (!this.loaded) this.readWasUncertain = true;
            return { ok: false, status: this.storageStatus, message: this.notice() };
        }
        // 首次读取失败后的临时进度，不能覆盖后来重新发现的任何原存档。
        if (this.readWasUncertain || !this.loaded) {
            if (existing !== null) {
                const parsed = parseWorld(existing);
                this.storageStatus = parsed.status === 'ready' ? 'conflict' : parsed.status;
                return { ok: false, status: this.storageStatus, message: this.notice() };
            }
            this.baseline = null; this.loaded = true; this.readWasUncertain = false;
        }
        // 防止另一个页面/实例在本会话读取后写入的存档被静默覆盖。
        if (existing !== this.baseline) {
            this.storageStatus = 'conflict';
            return { ok: false, status: this.storageStatus, message: this.notice() };
        }
        let serialized: string;
        try { serialized = JSON.stringify(state); }
        catch {
            this.storageStatus = 'invalid-state';
            return { ok: false, status: this.storageStatus, message: this.notice() };
        }
        try { this.io.setItem(WORLD_STORAGE_KEY, serialized); }
        catch {
            this.storageStatus = 'write-failed';
            return { ok: false, status: this.storageStatus, message: this.notice() };
        }
        this.baseline = serialized;
        this.storageStatus = 'ready';
        return { ok: true, status: this.storageStatus, message: '' };
    }
}

export const CORE_EVENTS = ['app_session', 'mode_enter', 'tutorial_step', 'meaningful_action', 'task_stall',
    'story_choice', 'level_result', 'undo', 'hint_request', 'ad_result', 'save_result', 'client_error'] as const;
export type CoreEvent = typeof CORE_EVENTS[number];
export type AnalyticsFields = Partial<Record<'mode' | 'phase' | 'action' | 'taskId' | 'levelId' | 'levelIndex'
    | 'choice' | 'result' | 'reason' | 'durationMs' | 'count' | 'placement' | 'step' | 'variant', string | number | boolean>>;
export interface AnalyticsEvent { event: CoreEvent; at: number; session: string; fields: AnalyticsFields }
export interface AnalyticsSnapshot {
    version: 1; build: '6.1'; remoteEnabled: false; scope: 'local-anonymous-events';
    storageStatus: 'available' | 'memory-only' | 'invalid'; events: AnalyticsEvent[];
}
export const ANALYTICS_STORAGE_KEY = 'mengshou.analytics.local.v1';
const KEYS = new Set(['mode', 'phase', 'action', 'taskId', 'levelId', 'levelIndex', 'choice', 'result', 'reason',
    'durationMs', 'count', 'placement', 'step', 'variant']);
const LIMIT = 1000, KEEP_MS = 7 * 86400000;
type StoragePort = { getStorageSync?(key: string): unknown; setStorageSync?(key: string, value: unknown): void };
type BrowserStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };
type Host = { wx?: StoragePort; GameGlobal?: { wx?: StoragePort }; localStorage?: BrowserStorage;
    __MENGSHOU_PREVIEW_STORAGE__?: BrowserStorage };
declare const wx: StoragePort | undefined;
const host = (): Host => typeof globalThis === 'undefined' ? {} : globalThis as Host;
const session = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
let memory: AnalyticsEvent[] | undefined;
let storageStatus: AnalyticsSnapshot['storageStatus'] = 'memory-only';

function cleanFields(input: AnalyticsFields): AnalyticsFields {
    const out: AnalyticsFields = {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
    for (const [key, value] of Object.entries(input)) {
        if (!KEYS.has(key)) continue;
        if (typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e12)
            (out as Record<string, unknown>)[key] = value;
        // Identifiers only: no free text, URLs, contact data, stack or complete save.
        else if (typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,96}$/.test(value))
            (out as Record<string, unknown>)[key] = value;
    }
    return out;
}
function storage(): { read(): unknown; write(value: unknown): void } | undefined {
    const h = host(), platform = typeof wx !== 'undefined' ? wx : h.wx || h.GameGlobal?.wx;
    if (h.__MENGSHOU_PREVIEW_STORAGE__) return {
        read: () => h.__MENGSHOU_PREVIEW_STORAGE__!.getItem(ANALYTICS_STORAGE_KEY),
        write: value => h.__MENGSHOU_PREVIEW_STORAGE__!.setItem(ANALYTICS_STORAGE_KEY, JSON.stringify(value)),
    };
    if (typeof platform?.getStorageSync === 'function' && typeof platform.setStorageSync === 'function')
        return { read: () => platform.getStorageSync!(ANALYTICS_STORAGE_KEY), write: value => platform.setStorageSync!(ANALYTICS_STORAGE_KEY, value) };
    if (h.localStorage) return { read: () => h.localStorage!.getItem(ANALYTICS_STORAGE_KEY),
        write: value => h.localStorage!.setItem(ANALYTICS_STORAGE_KEY, JSON.stringify(value)) };
    return undefined;
}
function records(): AnalyticsEvent[] {
    if (memory) return memory;
    memory = [];
    try {
        const port = storage();
        if (!port) return memory;
        let raw = port.read(); storageStatus = 'available';
        if (raw === '' || raw === undefined || raw === null) return memory;
        if (typeof raw === 'string') { if (raw.length > 512000) throw Error('size'); raw = JSON.parse(raw); }
        const data = raw as { version?: number; events?: AnalyticsEvent[] };
        if (!data || data.version !== 1 || !Array.isArray(data.events) || data.events.length > LIMIT) throw Error('schema');
        for (const row of data.events) {
            if (!row || !CORE_EVENTS.includes(row.event) || !Number.isSafeInteger(row.at)
                || typeof row.session !== 'string' || !/^[a-z0-9-]{1,48}$/.test(row.session)) throw Error('row');
            memory.push({ event: row.event, at: row.at, session: row.session, fields: cleanFields(row.fields) });
        }
    } catch { memory = []; storageStatus = 'invalid'; }
    return memory;
}
export function trackEvent(event: CoreEvent, fields: AnalyticsFields = {}): void {
    if (!CORE_EVENTS.includes(event)) return;
    try {
        const now = Date.now(), list = records();
        list.push({ event, at: now, session, fields: cleanFields(fields) });
        memory = list.filter(row => row.at >= now - KEEP_MS && row.at <= now).slice(-LIMIT);
        // Unknown-version/corrupt stored records are preserved rather than overwritten.
        if (storageStatus !== 'invalid') {
            const port = storage();
            if (port) { port.write({ version: 1, events: memory }); storageStatus = 'available'; }
        }
    } catch { storageStatus = 'memory-only'; }
}
export function getAnalyticsSnapshot(): AnalyticsSnapshot {
    const now = Date.now(), data = records();
    return { version: 1, build: '6.1', remoteEnabled: false, scope: 'local-anonymous-events', storageStatus,
        events: data.filter(row => row.at >= now - KEEP_MS && row.at <= now)
            .map(row => ({ ...row, fields: { ...row.fields } })) };
}
export function exportAnalyticsText(): string { return JSON.stringify(getAnalyticsSnapshot(), null, 2); }

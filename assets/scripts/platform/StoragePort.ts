/** Small localStorage boundary shared by the three save formats. */
export interface GameStoragePort {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}
type WeChatStorage = {
    getStorageSync(key: string): unknown;
    getStorageInfoSync(): { keys: unknown };
};
type StorageHost = { wx?: WeChatStorage };
declare const wx: WeChatStorage | undefined;
declare const GameGlobal: StorageHost | undefined;

function wechatStorage(): WeChatStorage | undefined {
    const host = typeof GameGlobal !== 'undefined' && GameGlobal ? GameGlobal : globalThis as StorageHost;
    const platform = typeof wx !== 'undefined' ? wx : host.wx;
    return platform && typeof platform.getStorageSync === 'function'
        && typeof platform.getStorageInfoSync === 'function' ? platform : undefined;
}

/**
 * Creator's WeChat adapter returns wx.getStorageSync directly. An absent key
 * therefore produces '', unlike browser localStorage's null. Only normalize
 * that value after the key inventory proves absence; a stored empty/corrupt
 * value must remain protected by the save validators. Inventory failures are
 * read failures, never permission to replace a player's save.
 */
export function compatibleStoragePort(storage: GameStoragePort): GameStoragePort {
    return {
        getItem(key: string): string | null {
            const value = storage.getItem(key);
            if (value !== '') return value;
            const platform = wechatStorage();
            if (!platform) return value;
            const keys = platform.getStorageInfoSync().keys;
            if (!Array.isArray(keys) || !keys.every(item => typeof item === 'string'))
                throw new Error('Storage key inventory is unavailable');
            return keys.includes(key) ? value : null;
        },
        setItem(key: string, value: string): void { storage.setItem(key, value); },
    };
}

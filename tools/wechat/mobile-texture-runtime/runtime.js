'use strict';

const createDecoder = require('./webp-decoder.js');
const textureExtension = '.mwebp';
const wasmPath = 'mengshou-textures/webp_dec.wasm';
let decoder;

function loadDecoder() {
    if (decoder) return decoder;
    const promise = new Promise((resolve, reject) => {
        const platform = globalThis.CCWebAssembly || globalThis.WXWebAssembly;
        if (!platform || typeof platform.instantiate !== 'function') {
            reject(new Error('微信小游戏环境无法初始化界面图片解码器'));
            return;
        }
        createDecoder({
            locateFile: () => wasmPath,
            instantiateWasm(imports, receive) {
                Promise.resolve().then(() => platform.instantiate(wasmPath, imports)).then(result => {
                    receive(result.instance || result, result.module);
                }).catch(reject);
                return {};
            },
        }).then(resolve, reject);
    });
    decoder = promise;
    promise.catch(() => { if (decoder === promise) decoder = undefined; });
    return promise;
}

function install(cc) {
    const formats = cc.macro.SUPPORT_TEXTURE_FORMATS;
    const rgba = cc.gfx.Format.RGBA8;
    if (formats.includes(textureExtension)) return;
    if (!Number.isInteger(rgba)) throw new Error('Cocos RGBA8 图片接口无效');
    cc.assetManager.downloader.register(textureExtension, (url, options, done) => {
        // This format is private to the local subpackages and never uses a remote URL.
        if (!/^subpackages\/[A-Za-z0-9_-]+\/native\/[a-f0-9]{2}\/[a-f0-9-]{36}\.mwebp$/.test(url)) {
            done(new Error('界面图片路径不是本地分包资源'));
            return;
        }
        // Store the encoded WebP as a supported WeChat binary resource.
        const packagePath = url.slice(0, -textureExtension.length) + '.webp.bin';
        globalThis.fsUtils.readArrayBuffer(packagePath, done);
    });
    cc.assetManager.parser.register(textureExtension, (data, options, done) => {
        loadDecoder().then(api => {
            const decoded = api.decode(new Uint8Array(data));
            if (!decoded || decoded.width < 1 || decoded.height < 1
                || decoded.data.length !== decoded.width * decoded.height * 4) {
                throw new Error('分包图片解码失败');
            }
            // The decoder's heap can be reused by the next image. Cocos owns this copy.
            return {
                width: decoded.width, height: decoded.height, _data: Uint8Array.from(decoded.data),
                _compressed: false, format: rgba, mipmapLevelDataSize: [],
            };
        }).then(value => done(null, value), error => done(error));
    });
    formats.push(textureExtension);
}

module.exports = { install };

'use strict';

// Exercise the shipped boot hook and real WebAssembly decoder with a local
// file-system boundary. This is not a WeChat client or GPU renderer.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { inspectExport, MAIN_BUDGET, FINAL_BUDGET } = require('./prepare-export.cjs');

const EXT = '.mwebp';
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

async function check(build, project) {
    const raw = inspectExport(build);
    assert.ok(raw.totalBytes <= FINAL_BUDGET && raw.main.bytes <= MAIN_BUDGET, '包体超出本工程预算');
    const cache = readJson(path.join(project, 'tools/wechat/mobile-texture-cache/manifest.json'));
    assert.equal(cache.kind, 'wechat-local-webp-textures');
    const downloads = new Map(), parsers = new Map();
    const engine = {
        macro: { SUPPORT_TEXTURE_FORMATS: ['.jpg', '.png'] },
        gfx: { Format: { RGBA8: 35 } },
        assetManager: {
            downloader: { register: (ext, handler) => downloads.set(ext, handler) },
            parser: { register: (ext, handler) => parsers.set(ext, handler) },
        },
    };
    let wasmStarts = 0;
    globalThis.CCWebAssembly = {
        instantiate(file, imports) {
            assert.equal(file, 'mengshou-textures/webp_dec.wasm');
            wasmStarts++;
            return WebAssembly.instantiate(fs.readFileSync(path.join(build, file)), imports);
        },
    };
    globalThis.fsUtils = {
        readArrayBuffer(file, callback) {
            fs.readFile(path.join(build, file), (error, bytes) => {
                callback(error, bytes?.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
            });
        },
    };
    let engineAdapterInstalled = false;
    await new Promise((resolve, reject) => {
        const firstScreen = { start: async () => {}, setProgress: async () => {}, end: async () => {} };
        const timer = setTimeout(() => reject(new Error('导出启动脚本没有调用 application.start')), 5000);
        class Application {
            init(cc) {
                assert.equal(cc, engine);
                assert.ok(engineAdapterInstalled, '解码器与引擎适配器执行顺序错误');
                assert.ok(downloads.has(EXT) && parsers.has(EXT) && cc.macro.SUPPORT_TEXTURE_FORMATS.includes(EXT));
            }
            start() { clearTimeout(timer); resolve(); }
        }
        vm.runInNewContext(fs.readFileSync(path.join(build, 'game.js'), 'utf8'), {
            wx: { getSystemInfoSync: () => ({ platform: 'android', screenWidth: 360, screenHeight: 800 }) },
            canvas: { width: 360, height: 800 }, window: { devicePixelRatio: 1 },
            GameGlobal: { requestAnimationFrame: callback => callback() },
            System: { warmup() {}, import: async name => name === 'cc' ? engine : { Application } },
            console: { error: error => { clearTimeout(timer); reject(error); } },
            require(name) {
                if (name === './first-screen') return firstScreen;
                if (name === './engine-adapter') { engineAdapterInstalled = true; return {}; }
                if (name === './mengshou-textures/runtime.js') {
                    assert.ok(engineAdapterInstalled);
                    return require(path.join(build, 'mengshou-textures/runtime.js'));
                }
                if (name === 'src/import-map.js') return { default: {} };
                assert.ok(['./web-adapter', 'src/polyfills.bundle.js', 'src/system.bundle.js'].includes(name),
                    '启动文件有未登记的依赖：' + name);
                return {};
            },
        }, { filename: path.join(build, 'game.js'), timeout: 3000 });
    });

    const call = (handler, arg) => new Promise((resolve, reject) => {
        handler(arg, {}, (error, result) => error ? reject(error) : resolve(result));
    });
    const download = downloads.get(EXT), decode = parsers.get(EXT);
    await assert.rejects(call(download, 'https://example.invalid/image.mwebp'), /本地分包/);
    const dispatched = raw.files.filter(file => file.path.endsWith('.webp.bin'));
    assert.equal(dispatched.length, cache.entries.length);
    const allFiles = new Map(raw.files.map(file => [file.path, file]));
    let alphaCount = 0;
    for (const item of cache.entries) {
        const root = 'subpackages/' + item.bundle;
        const stem = item.uuid.slice(0, 2) + '/' + item.uuid;
        const native = root + '/native/' + stem + EXT;
        const imported = readJson(path.join(build, root, 'import', stem + '.json'));
        assert.equal(imported[3][0], 'cc.ImageAsset');
        assert.equal(imported[5][0].fmt, EXT);
        assert.ok(!allFiles.has(native), '逻辑图片扩展名不得进入微信包');
        assert.equal(allFiles.get(root + '/native/' + stem + '.webp.bin')?.sha256, item.sha256, item.source);
        assert.ok(!allFiles.has(root + '/native/' + stem + item.extension));
        const image = await call(decode, await call(download, native));
        assert.equal(image.width, item.width, item.source);
        assert.equal(image.height, item.height, item.source);
        assert.equal(image.format, engine.gfx.Format.RGBA8);
        assert.equal(image._compressed, false);
        const alpha = Buffer.allocUnsafe(image.width * image.height);
        for (let i = 0; i < alpha.length; i++) alpha[i] = image._data[4 * i + 3];
        assert.equal(hash(alpha), item.alphaSha256, item.source);
        if (item.hasAlpha) alphaCount++;
    }
    assert.equal(wasmStarts, 1, '解码器必须复用');
    return {
        kind: 'creator-export-mobile-textures-check', result: 'passed',
        scope: '实际导出启动脚本、分包读取和真实 WASM 解码，微信平台文件接口为受控边界。',
        textures: cache.entries.length, alphaCount, alphaSamplesVerified: cache.entries.reduce((n, e) => n + e.width * e.height, 0),
        wasmStarts, mainBytes: raw.main.bytes, totalBytes: raw.totalBytes,
    };
}

if (require.main === module) {
    const [build, project, report] = process.argv.slice(2);
    if (!build || !project) {
        console.error('用法：node tools/wechat/check-mobile-textures.cjs <微信导出目录> <工程目录> [报告.json]');
        process.exitCode = 2;
    } else {
        check(path.resolve(build), path.resolve(project)).then(result => {
            if (report) fs.writeFileSync(report, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
            console.log(JSON.stringify(result));
        }).catch(error => { console.error(error); process.exitCode = 1; });
    }
}

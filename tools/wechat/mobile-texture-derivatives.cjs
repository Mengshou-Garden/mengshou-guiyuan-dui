'use strict';

const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { decodeUuid } = require('./jpeg-derivatives.cjs');

const EXT = '.mwebp';
const RUNTIME = 'mengshou-textures';
const RUNTIME_FILES = ['runtime.js', 'webp-decoder.js', 'webp_dec.wasm', 'LICENSE.txt', 'LICENSE-libwebp.txt'];
const BOOTSTRAP = "        require('./mengshou-textures/runtime.js').install(cc);";
const ENGINE_ADAPTER = /^[ \t]*require\(['"]\.\/engine-adapter(?:\.js)?['"]\);[ \t]*$/m;
const SHA = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const SHORT_UUID = /^(?:[a-f0-9]{2}|[a-f0-9]{5})[A-Za-z0-9+/]{20}$/;
const IMAGE_FORMATS = { '.png': '0', '.jpg': '1', '.jpeg': '2' };
const ensure = (condition, message) => { if (!condition) throw new Error('[萌兽微信图片压缩] ' + message); };
const sha = data => createHash('sha256').update(data).digest('hex');
const json = data => JSON.parse(data.toString('utf8').replace(/^\uFEFF/, ''));

function read(file) {
    ensure(fs.existsSync(file) && fs.lstatSync(file).isFile(), '所需文件缺失：' + path.basename(file));
    return fs.readFileSync(file);
}

function webpSize(buffer) {
    ensure(buffer.length >= 30 && buffer.toString('ascii', 0, 4) === 'RIFF'
        && buffer.toString('ascii', 8, 12) === 'WEBP'
        && buffer.readUInt32LE(4) + 8 === buffer.length, 'WebP 派生图片头无效。');
    const chunk = buffer.toString('ascii', 12, 16), length = buffer.readUInt32LE(16);
    ensure(20 + length <= buffer.length, 'WebP 派生图片块截断。');
    if (chunk === 'VP8X' && length === 10) {
        ensure((buffer[20] & 2) === 0, '不支持动画派生图片。');
        return { width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3), alpha: Boolean(buffer[20] & 16) };
    }
    ensure(chunk === 'VP8 ' && length >= 10 && buffer.readUIntLE(23, 3) === 0x2a019d,
        '派生图片不是已知的 WebP 静态格式。');
    return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff, alpha: false };
}

function verifyEntry(entry) {
    ensure(entry && /^[A-Za-z0-9_-]+$/.test(entry.bundle) && UUID.test(entry.uuid)
        && typeof entry.source === 'string' && entry.source.startsWith('assets/')
        && entry.source.split('/').every(part => part && part !== '.' && part !== '..' && !/[\\:]/.test(part))
        && IMAGE_FORMATS[entry.extension] && path.extname(entry.source) === entry.extension
        && entry.file === entry.uuid + '.webp'
        && [entry.sourceSha256, entry.exportSha256, entry.sha256, entry.alphaSha256].every(value => SHA.test(value))
        && [entry.bytes, entry.exportBytes, entry.width, entry.height].every(value => Number.isSafeInteger(value) && value > 0)
        && entry.width * entry.height <= 16 * 1024 * 1024 && entry.bytes < entry.exportBytes
        && typeof entry.hasAlpha === 'boolean' && Number.isFinite(entry.visibleMeanError),
    '派生缓存条目不完整或无效。');
}

function installRuntime(projectDir, buildDir) {
    const file = path.join(buildDir, 'game.js');
    const original = read(file).toString('utf8');
    const source = path.join(projectDir, 'tools', 'wechat', 'mobile-texture-runtime');
    const destination = path.join(buildDir, RUNTIME);
    const runtime = RUNTIME_FILES.map(name => ({ name, buffer: read(path.join(source, name)) }));
    const loaded = original.includes(BOOTSTRAP), existingRuntime = fs.existsSync(destination);
    if (existingRuntime) {
        ensure(fs.lstatSync(destination).isDirectory() && fs.readdirSync(destination).length === runtime.length
            && runtime.every(entry => read(path.join(destination, entry.name)).equals(entry.buffer)),
            '已处理输出的解码器与工程当前版本不符，请重新执行 Creator 构建。');
    }
    if (!loaded) {
        const eol = original.includes('\r\n') ? '\r\n' : '\n';
        const updated = original.replace(ENGINE_ADAPTER, adapter => adapter + eol + BOOTSTRAP);
        ensure(updated !== original, '找不到 Creator 3.8.8 微信引擎适配器入口，请检查本次构建的 game.js。');
        fs.writeFileSync(file, updated);
    }
    if (!existingRuntime) {
        fs.mkdirSync(destination);
        for (const entry of runtime) fs.writeFileSync(path.join(destination, entry.name), entry.buffer, { flag: 'wx' });
    }
    return runtime.map(entry => RUNTIME + '/' + entry.name);
}

function applyMobileTextures({ projectDir, buildDir }) {
    const cache = path.join(projectDir, 'tools', 'wechat', 'mobile-texture-cache');
    const file = path.join(cache, 'manifest.json');
    const result = { enabled: false, checked: 0, alreadyApplied: 0, bytesSaved: 0, changes: [], runtime: [] };
    if (!fs.existsSync(file)) return result;
    const manifestBytes = read(file), manifest = json(manifestBytes);
    ensure(manifest.kind === 'wechat-local-webp-textures' && manifest.version === 1
        && Array.isArray(manifest.entries) && manifest.entries.length, '派生缓存清单无效。');
    const configurations = new Map(), seen = new Set();
    const pending = manifest.entries.map(entry => {
        verifyEntry(entry);
        const { bundle, uuid, width, height } = entry;
        ensure(!seen.has(uuid), '派生缓存 UUID 重复：' + uuid);
        seen.add(uuid);
        const source = path.join(projectDir, entry.source);
        ensure(sha(read(source)) === entry.sourceSha256 && json(read(source + '.meta')).uuid === uuid,
            '图片原件已更新，请重新生成发布派生：' + entry.source);
        const payload = read(path.join(cache, entry.file)), size = webpSize(payload);
        ensure(payload.length === entry.bytes && sha(payload) === entry.sha256
            && size.width === width && size.height === height && size.alpha === entry.hasAlpha,
        '派生图片校验失败：' + entry.file);
        const prefix = 'subpackages/' + bundle;
        if (!configurations.has(bundle)) {
            const config = json(read(path.join(buildDir, prefix, 'config.json')));
            ensure(config.name === bundle && Array.isArray(config.uuids)
                && !(config.versions?.native || []).length && !(config.versions?.import || []).length,
            '资源包结构或版本化方式不受支持：' + bundle);
            // Cocos also stores symbolic built-in IDs in the UUID table.
            const decodable = config.uuids.filter(value => typeof value === 'string' && value.split('@', 1)
                .some(id => UUID.test(id) || SHORT_UUID.test(id)));
            configurations.set(bundle, new Set(decodable.map(decodeUuid)));
        }
        ensure(configurations.get(bundle).has(uuid), '导出资源包缺少图片 UUID：' + entry.source);
        const directory = uuid.slice(0, 2) + '/' + uuid;
        const importPath = prefix + '/import/' + directory + '.json';
        const stem = prefix + '/native/' + directory;
        const from = stem + entry.extension, to = stem + '.webp.bin';
        const before = read(path.join(buildDir, importPath)), envelope = json(before), image = envelope[5]?.[0];
        ensure(envelope[3]?.length === 1 && envelope[3][0] === 'cc.ImageAsset' && envelope[5]?.length === 2
            && image && envelope[5][1] === -1 && (image.w === 0 || image.w === width) && (image.h === 0 || image.h === height),
        'Creator ImageAsset 序列化格式有变化：' + importPath);
        if (image.fmt === EXT) {
            ensure(!fs.existsSync(path.join(buildDir, from)) && read(path.join(buildDir, to)).equals(payload),
                '已准备的派生图片校验失败：' + to);
            return { alreadyApplied: true };
        }
        ensure(image.fmt === IMAGE_FORMATS[entry.extension] && !fs.existsSync(path.join(buildDir, to)),
            '原生图片格式与登记导出不符：' + from);
        const original = read(path.join(buildDir, from));
        ensure(sha(original) === entry.exportSha256 || sha(original) === entry.sourceSha256,
            'Creator 导出的图片与当前批准派生来源不符：' + from);
        image.fmt = EXT;
        const after = Buffer.from(JSON.stringify(envelope) + (before.at(-1) === 10 ? '\n' : ''));
        return { entry, payload, from, to, importPath, after, bytesSaved: original.length - payload.length + before.length - after.length };
    });
    result.runtime = installRuntime(projectDir, buildDir);
    for (const job of pending) {
        if (job.alreadyApplied) continue;
        const { entry, payload, from, to, importPath, after, bytesSaved } = job;
        fs.writeFileSync(path.join(buildDir, to), payload, { flag: 'wx' });
        fs.writeFileSync(path.join(buildDir, importPath), after);
        fs.unlinkSync(path.join(buildDir, from));
        result.changes.push({
            source: entry.source, from, to, importPath, bytesSaved, width: entry.width, height: entry.height,
            beforeSha256: entry.exportSha256, afterSha256: entry.sha256, alphaSha256: entry.alphaSha256,
            hasAlpha: entry.hasAlpha, quality: entry.quality, visibleMeanError: entry.visibleMeanError,
        });
        result.bytesSaved += bytesSaved;
    }
    return {
        ...result, enabled: true, checked: pending.length, alreadyApplied: pending.length - result.changes.length,
        manifestSha256: sha(manifestBytes), preservesAlphaAndDimensions: true, colorEncodingIsLossy: true,
    };
}

module.exports = { applyMobileTextures };

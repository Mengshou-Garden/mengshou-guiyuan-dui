'use strict';

// Four explicitly registered opaque images only. Source PNGs and Creator UUIDs
// remain unchanged. The editor hook needs Node built-ins, never a local encoder.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getPngContentKey } = require('./png-lossless.cjs');

const SPECS = Object.freeze([
    { source: 'assets/uimap/ground-4.png', bundle: 'uimap', asset: 'ground-4', uuid: '33d08689-fb57-4041-bbec-970b231e5944', width: 941, height: 1672 },
    { source: 'assets/uimap/ground-5.png', bundle: 'uimap', asset: 'ground-5', uuid: 'b3b25d54-dc4e-4d36-b111-868b243b44b8', width: 941, height: 1672 },
    { source: 'assets/uimap/ground-6.png', bundle: 'uimap', asset: 'ground-6', uuid: '0bc9de82-ad17-4217-878c-4818af3a436b', width: 941, height: 1672 },
    { source: 'assets/resources/home-v52/home-v52.png', bundle: 'resources', asset: 'home-v52/home-v52', uuid: 'cb49443d-2ef0-4d30-a5a1-95b24e4f5bff', width: 916, height: 1717 },
]);
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const ensure = (value, message) => { if (!value) throw new Error('[萌兽 JPEG 派生] ' + message); };
const json = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

function regular(file) {
    ensure(fs.existsSync(file) && fs.lstatSync(file).isFile() && !fs.lstatSync(file).isSymbolicLink(), '文件缺失或不是普通文件：' + path.basename(file));
    return fs.readFileSync(file);
}

function opaquePngKey(bytes, spec) {
    const key = getPngContentKey(bytes); // validates every chunk CRC and scanline
    ensure(bytes.readUInt32BE(16) === spec.width && bytes.readUInt32BE(20) === spec.height
        && bytes[24] === 8 && bytes[25] === 2 && bytes[28] === 0, '只支持登记尺寸的 8-bit RGB 非交错 PNG：' + spec.source);
    for (let offset = 8; offset < bytes.length; offset += bytes.readUInt32BE(offset) + 12)
        ensure(bytes.toString('ascii', offset + 4, offset + 8) !== 'tRNS', '透明图片不能转 JPEG：' + spec.source);
    return key;
}

function jpegDimensions(bytes, expectedSampling = '4:4:4') {
    ensure(['4:4:4', '4:2:0'].includes(expectedSampling), '未登记的 JPEG 色度采样');
    ensure(bytes.length > 4 && bytes.readUInt16BE(0) === 0xffd8 && bytes.readUInt16BE(bytes.length - 2) === 0xffd9, 'JPEG 文件签名无效');
    let offset = 2, result;
    while (offset < bytes.length - 2) {
        ensure(bytes[offset++] === 255, 'JPEG 段标记无效');
        while (bytes[offset] === 255) offset++;
        const marker = bytes[offset++];
        if (marker === 0xda) break; // registered file hash covers the entropy data
        ensure(offset + 2 <= bytes.length, 'JPEG 段截断');
        const length = bytes.readUInt16BE(offset);
        ensure(length >= 2 && offset + length <= bytes.length, 'JPEG 段长度无效');
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
            ensure(marker === 0xc0 && !result && length === 17, '只允许单帧 baseline RGB JPEG');
            ensure(bytes[offset + 2] === 8 && bytes[offset + 7] === 3, 'JPEG 通道或精度不符');
            const sampling = expectedSampling === '4:2:0' ? [0x22, 0x11, 0x11] : [0x11, 0x11, 0x11];
            ensure([bytes[offset + 9], bytes[offset + 12], bytes[offset + 15]].every((value, index) => value === sampling[index]), 'JPEG 必须保持 ' + expectedSampling + ' 色度采样');
            result = { width: bytes.readUInt16BE(offset + 5), height: bytes.readUInt16BE(offset + 3) };
        }
        offset += length;
    }
    ensure(result, 'JPEG 缺少图像尺寸');
    return result;
}

function decodeUuid(value) {
    ensure(typeof value === 'string', 'UUID 类型无效');
    const pieces = value.split('@'), base = pieces[0], suffix = pieces.length > 1 ? '@' + pieces[1] : '';
    if (/^[a-f\d-]{36}$/i.test(base)) return base + suffix;
    ensure([22, 23].includes(base.length), 'UUID 编码长度未知');
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const prefix = base.length === 22 ? 2 : 5;
    let hex = base.slice(0, prefix);
    for (let i = prefix; i < base.length; i += 2) {
        const a = alphabet.indexOf(base[i]), b = alphabet.indexOf(base[i + 1]);
        ensure(a >= 0 && b >= 0, 'UUID 编码无效');
        hex += ((a << 6) | b).toString(16).padStart(3, '0');
    }
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-') + suffix;
}

function validateBinding(root, spec) {
    const prefix = 'subpackages/' + spec.bundle, config = json(path.join(root, prefix, 'config.json'));
    ensure(config.name === spec.bundle && Array.isArray(config.uuids) && Array.isArray(config.types), '资源包清单结构不符');
    ensure(!(config.versions?.native || []).length && !(config.versions?.import || []).length
        && !Object.keys(config.extensionMap || {}).length, '不猜测带版本或扩展映射的原生资源路径');
    for (const [asset, type, uuid] of [[spec.asset, 'cc.ImageAsset', spec.uuid],
        [spec.asset + '/texture', 'cc.Texture2D', spec.uuid + '@6c48a'],
        [spec.asset + '/spriteFrame', 'cc.SpriteFrame', spec.uuid + '@f9941']]) {
        const matches = Object.entries(config.paths || {}).filter(([, value]) => value[0] === asset && config.types[value[1]] === type);
        ensure(matches.length === 1 && decodeUuid(config.uuids[Number(matches[0][0])]) === uuid, '图片或子资源的路径/UUID 绑定变化：' + asset);
    }
    const frameFile = path.join(root, prefix, 'import', spec.uuid.slice(0, 2), spec.uuid + '@f9941.json');
    const frame = json(frameFile);
    ensure(frame[3]?.[0] === 'cc.SpriteFrame' && frame[5]?.[0]?.rect?.width === spec.width
        && frame[5][0].rect.height === spec.height && frame[5][0].rect.x === 0 && frame[5][0].rect.y === 0
        && frame[5][0].originalSize?.width === spec.width && frame[5][0].originalSize.height === spec.height,
    '精灵帧尺寸或裁切变化：' + spec.asset);
    return prefix;
}

/** Validate all four changes before touching a staged export. Callers must use
 * their own transaction directory; this never mutates the source images. */
function applyJpegDerivatives({ projectDir, buildDir }) {
    const cache = path.join(projectDir, 'tools/wechat/jpeg-cache'), manifestPath = path.join(cache, 'manifest.json');
    if (!fs.existsSync(manifestPath)) return { enabled: false, reason: 'no-registered-cache', checked: 0, changed: 0, bytesSaved: 0, changes: [] };
    const manifestBytes = regular(manifestPath), manifest = JSON.parse(manifestBytes);
    ensure(manifest.kind === 'registered-rgb-jpeg-derivatives' && manifest.version === 1 && manifest.entries
        && Object.keys(manifest.entries).sort().join(',') === SPECS.map(spec => spec.uuid).sort().join(','), '编码缓存清单必须恰好包含登记的四张图');
    ensure(manifest.encoding?.quality === 92 && manifest.encoding?.subsampling === '4:4:4' && manifest.encoding?.progressive === false, '编码设置与审核基线不符');
    const pending = [];
    for (const spec of SPECS) {
        const entry = manifest.entries[spec.uuid], source = regular(path.join(projectDir, spec.source));
        const sourceKey = opaquePngKey(source, spec), meta = json(path.join(projectDir, spec.source + '.meta'));
        ensure(entry.source === spec.source && entry.sourceSha256 === hash(source) && entry.sourceContentKey === sourceKey,
            '原稿或元数据已更新，需要重新生成并审查 JPEG 缓存：' + spec.source);
        ensure(meta.uuid === spec.uuid && meta.subMetas?.['6c48a']?.uuid === spec.uuid + '@6c48a'
            && meta.subMetas?.f9941?.uuid === spec.uuid + '@f9941', '源码图片 UUID 不符：' + spec.source);
        ensure(entry.file === spec.uuid + '.jpg', '缓存文件名不符');
        const encoded = regular(path.join(cache, entry.file)), dimensions = jpegDimensions(encoded);
        ensure(hash(encoded) === entry.sha256 && encoded.length === entry.bytes, 'JPEG 缓存损坏：' + entry.file);
        ensure(dimensions.width === spec.width && dimensions.height === spec.height, 'JPEG 尺寸发生变化');
        const prefix = validateBinding(buildDir, spec), stem = prefix + '/native/' + spec.uuid.slice(0, 2) + '/' + spec.uuid;
        const importPath = prefix + '/import/' + spec.uuid.slice(0, 2) + '/' + spec.uuid + '.json';
        const beforeImport = regular(path.join(buildDir, importPath)), envelope = JSON.parse(beforeImport);
        ensure(envelope[3]?.length === 1 && envelope[3][0] === 'cc.ImageAsset' && envelope[5]?.length === 2
            && typeof envelope[5][0] === 'object' && typeof envelope[5][0].fmt === 'string'
            && envelope[5][1] === -1, '未知的 ImageAsset 序列化格式：' + importPath);
        const pngPath = stem + '.png', jpgPath = stem + '.jpg';
        const hasPng = fs.existsSync(path.join(buildDir, pngPath)), hasJpg = fs.existsSync(path.join(buildDir, jpgPath));
        ensure(hasPng !== hasJpg, '原生图片必须恰好存在一份 PNG 或已登记 JPEG：' + spec.asset);
        if (hasJpg) {
            ensure(envelope[5][0].fmt === '1' && regular(path.join(buildDir, jpgPath)).equals(encoded), '已派生 JPEG 或其加载格式与缓存不符');
            pending.push({ spec, unchanged: true, jpgPath, importPath });
            continue;
        }
        const original = regular(path.join(buildDir, pngPath));
        ensure(envelope[5][0].fmt === '0' && opaquePngKey(original, spec) === sourceKey,
            '导出 PNG 与登记原稿不一致：' + spec.asset);
        ensure(encoded.length < original.length, 'JPEG 未减小本资源体积');
        envelope[5][0].fmt = '1';
        const afterImport = Buffer.from(JSON.stringify(envelope) + (beforeImport.at(-1) === 10 ? '\n' : ''), 'utf8');
        pending.push({ spec, original, encoded, pngPath, jpgPath, importPath, beforeImport, afterImport });
    }
    const changes = [];
    for (const item of pending) {
        if (item.unchanged) continue;
        fs.writeFileSync(path.join(buildDir, item.jpgPath), item.encoded, { flag: 'wx' });
        fs.writeFileSync(path.join(buildDir, item.importPath), item.afterImport);
        fs.unlinkSync(path.join(buildDir, item.pngPath));
        changes.push({ source: item.spec.source, uuid: item.spec.uuid, from: item.pngPath, to: item.jpgPath,
            importPath: item.importPath, beforeBytes: item.original.length, afterBytes: item.encoded.length,
            beforeSha256: hash(item.original), afterSha256: hash(item.encoded), beforeImportSha256: hash(item.beforeImport),
            afterImportSha256: hash(item.afterImport), width: item.spec.width, height: item.spec.height,
            bytesSaved: item.original.length - item.encoded.length + item.beforeImport.length - item.afterImport.length });
    }
    return { enabled: true, kind: manifest.kind, manifestSha256: hash(manifestBytes), encoding: manifest.encoding,
        checked: pending.length, changed: changes.length, alreadyApplied: pending.filter(item => item.unchanged).length,
        bytesSaved: changes.reduce((total, item) => total + item.bytesSaved, 0), sourcePngsUnchanged: true,
        visualLossless: false, changes };
}

module.exports = { SPECS, applyJpegDerivatives, jpegDimensions, opaquePngKey, decodeUuid };

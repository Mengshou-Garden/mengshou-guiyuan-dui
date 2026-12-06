'use strict';

// Runs inside Creator's Node host and from the maintenance CLI. No external
// executables or packages are required. Work in a sibling staging directory;
// failed validation never activates a partly rewritten export.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { optimizePng, verifyPngEquivalent, getPngContentKey } = require('./png-lossless.cjs');
const { applyJpegDerivatives } = require('./jpeg-derivatives.cjs');
const { applyMobileTextures } = require('./mobile-texture-derivatives.cjs');
const { verifyBrandCache } = require('./brand-assets.cjs');

// V6.1 Stage A: reserve space before adding content. These are project gates,
// not a claim that the platform's published limits changed.
const MAIN_BUDGET = 3.5 * 1024 * 1024;
const LOCAL_BUDGET = 24 * 1024 * 1024;
const FINAL_BUDGET = 28 * 1024 * 1024;
const PLATFORM_TOTAL_UPPER = 30 * 1024 * 1024;
const BASELINE_BUNDLES = Object.freeze(['resources', 'main', 'uihud', 'uibook', 'uihabitat', 'uihome', 'uimap', 'uistation']);
const REQUIRED_BUNDLES = Object.freeze([...BASELINE_BUNDLES,
    'levels001', 'levels101', 'levels201', 'levels301', 'levels401', 'uiv61', 'uialpha']);
const BRAND_FILES = ['first-screen.js', 'brand-art.jpg', 'brand-title.png', 'brand-ui.png'];
const SCENE = 'db://assets/scenes/Rescue.scene';
const hash = buffer => crypto.createHash('sha256').update(buffer).digest('hex');
const ensure = (condition, message) => { if (!condition) throw new Error('[萌兽微信自动分包] ' + message); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const json = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const validName = name => typeof name === 'string' && /^[A-Za-z0-9_-]+$/.test(name);

function inventory(root, relative = '') {
    return fs.readdirSync(path.join(root, relative), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
        const name = relative ? relative + '/' + entry.name : entry.name;
        ensure(!entry.isSymbolicLink(), '构建输出不支持符号链接：' + name);
        if (entry.isDirectory()) return inventory(root, name);
        ensure(entry.isFile(), '构建输出包含非普通文件：' + name);
        const buffer = fs.readFileSync(path.join(root, name));
        return [{ path: name, bytes: buffer.length, sha256: hash(buffer) }];
    });
}

function copyTree(from, to) {
    fs.mkdirSync(to, { recursive: true });
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
        ensure(!entry.isSymbolicLink(), '不复制符号链接：' + entry.name);
        const source = path.join(from, entry.name), target = path.join(to, entry.name);
        if (entry.isDirectory()) copyTree(source, target);
        else { ensure(entry.isFile(), '不复制非普通文件：' + entry.name); fs.copyFileSync(source, target); }
    }
}

function readConfiguration(root, requiredBundles = BASELINE_BUNDLES) {
    for (const name of ['game.js', 'game.json', 'project.config.json', 'src/settings.json']) {
        ensure(fs.existsSync(path.join(root, name)), '缺少本次微信构建文件：' + name);
    }
    const game = json(path.join(root, 'game.json'));
    const settings = json(path.join(root, 'src/settings.json'));
    const project = json(path.join(root, 'project.config.json'));
    ensure(object(game) && object(settings) && object(project), '构建配置必须是 JSON 对象。');
    ensure(project.compileType === 'game', '输出不是微信小游戏工程。');
    ensure(typeof project.projectname === 'string' && project.projectname.trim(), '输出缺少项目名称。');
    ensure(game.deviceOrientation === 'portrait', '当前项目应使用竖屏构建。');
    ensure(settings.CocosEngine === '3.8.8' && settings.engine && settings.engine.platform === 'wechatgame',
        '请使用本工程锁定的 Creator 3.8.8 微信小游戏构建。');
    ensure(settings.launch && settings.launch.launchScene === SCENE, '启动场景不是 Rescue.scene，停止处理。');
    const assets = settings.assets;
    ensure(object(assets) && Array.isArray(assets.projectBundles) && assets.projectBundles.every(validName), '资源包列表无效。');
    ensure(new Set(assets.projectBundles).size === assets.projectBundles.length, '资源包名称重复。');
    for (const name of ['internal', ...requiredBundles]) ensure(assets.projectBundles.includes(name), '缺少游戏资源包：' + name);
    ensure(!assets.server && !(assets.remoteBundles || []).length, '此交付使用本地分包；请关闭远程资源包和资源服务器。');
    ensure(!game.subPackages, '请使用 Creator 的 subpackages 声明，不能混用 subPackages。');
    const packs = game.subpackages || [];
    ensure(Array.isArray(packs) && Array.isArray(assets.subpackages || []), '分包列表无效。');
    ensure(new Set(packs.map(pack => pack.name)).size === packs.length, '分包名称重复。');
    for (const pack of packs) {
        ensure(object(pack) && validName(pack.name) && assets.projectBundles.includes(pack.name), '分包没有对应资源包。');
        ensure(typeof pack.root === 'string' && pack.root.replace(/\/$/, '') === 'subpackages/' + pack.name,
            '分包目录与 Creator 微信适配器不匹配：' + pack.name);
        ensure(!pack.independent, '当前项目不使用独立分包：' + pack.name);
    }
    ensure(JSON.stringify(packs.map(p => p.name).sort()) === JSON.stringify([...(assets.subpackages || [])].sort()),
        'game.json 与 settings.json 的分包列表不一致；请重新构建到干净的新目录。');
    const preloads = (assets.preloadBundles || []).map(entry => entry.bundle);
    ensure(preloads.includes('resources') && preloads.includes('main'), '启动预加载必须包含 resources 与 main。');
    // Current production export disables MD5 Cache. Reject an unfamiliar layout
    // explicitly instead of guessing versioned entry filenames and shipping it.
    ensure(!Object.values(assets.bundleVers || {}).some(Boolean), '本分包流程要求关闭“MD5 Cache / MD5 缓存”；请关闭后重新构建。');
    return { game, settings, project, packs };
}

// The structural inspector also reads the immutable eight-bundle Stage A
// baseline used by the explicitly labelled derivative tools. It never approves
// a Creator build. Every preparation path below must require all V6.1 bundles.
function inspectExport(root, requiredBundles = BASELINE_BUNDLES) {
    const config = readConfiguration(root, requiredBundles);
    const files = inventory(root), byPath = new Map(files.map(file => [file.path, file]));
    const packs = config.packs.map(pack => ({ name: pack.name, root: pack.root.replace(/\/$/, '') + '/', bytes: 0, files: 0 }));
    const main = { bytes: 0, files: 0 };
    for (const file of files) {
        const pack = packs.find(entry => file.path.startsWith(entry.root)) || main;
        pack.bytes += file.bytes; pack.files++;
    }
    for (const name of config.settings.assets.projectBundles) {
        const pack = packs.find(entry => entry.name === name);
        const prefix = pack ? pack.root.slice(0, -1) : 'assets/' + name;
        const manifestPath = prefix + '/config.json';
        ensure(byPath.has(manifestPath), '缺少资源清单：' + manifestPath);
        const manifest = json(path.join(root, manifestPath));
        ensure(manifest.name === name, '资源清单名称不符：' + name);
        ensure(byPath.has(prefix + (pack ? '/game.js' : '/index.js')), '缺少资源包脚本入口：' + name);
        if (pack) ensure(!fs.existsSync(path.join(root, 'assets', name)), '资源同时留在主包与分包：' + name);
        if (name === 'main') ensure(Object.prototype.hasOwnProperty.call(manifest.scenes || {}, SCENE), 'main 中没有启动场景。');
    }
    return { config, files, main, subpackages: packs, totalBytes: files.reduce((sum, file) => sum + file.bytes, 0) };
}

function compressionCache(project) {
    const root = path.join(project, 'tools', 'wechat', 'png-cache');
    const manifestPath = path.join(root, 'manifest.json');
    if (!fs.existsSync(manifestPath)) return { root, entries: {} };
    const manifest = json(manifestPath);
    ensure(manifest.kind === 'verified-lossless-png-cache' && manifest.version === 1 && object(manifest.entries), '无损压缩缓存清单无效。');
    for (const [key, entry] of Object.entries(manifest.entries)) {
        ensure(/^[a-f0-9]{64}$/.test(key) && entry.file === key + '.png' && /^[a-f0-9]{64}$/.test(entry.sha256)
            && Number.isSafeInteger(entry.bytes) && entry.bytes > 0, '无损压缩缓存条目无效。');
    }
    return { root, entries: manifest.entries };
}

function restoreCampaignOrder(project, root) {
    const manifest = path.join(project, 'levels/runtime-packs/manifest.json');
    if (!fs.existsSync(manifest)) return [];
    const changed = [];
    for (const group of json(manifest).groups) {
        ensure(/^levels[0-9]{3}$/.test(group.id), '关卡分包名称无效');
        const source = path.join(project, 'assets', group.id, 'missions.json');
        const missions = json(source), uuid = json(source + '.meta').uuid;
        ensure(/^[a-f0-9-]{36}$/.test(uuid) && hash(JSON.stringify(missions)) === group.contentHash,
            '关卡原件与运行时摘要不符：' + group.id);
        const relative = 'subpackages/' + group.id + '/import/' + uuid.slice(0, 2) + '/' + uuid + '.json';
        const file = path.join(root, relative), envelope = json(file);
        const record = envelope[5]?.[0];
        ensure(record?.[1] === 'missions' && require('util').isDeepStrictEqual(record[2], missions),
            '导出数据与关卡原件不一致：' + group.id);
        if (hash(JSON.stringify(record[2])) === group.contentHash) continue;
        // Creator can reorder object keys. The game's existing digests include their order.
        record[2] = missions;
        fs.writeFileSync(file, JSON.stringify(envelope));
        changed.push(relative);
    }
    return changed;
}

async function prepareExport({ buildDir, projectDir, reportPath, maxTotal = FINAL_BUDGET } = {}) {
    ensure(Number.isSafeInteger(maxTotal) && maxTotal > 0 && maxTotal <= PLATFORM_TOTAL_UPPER, '本地总包目标超出已知平台上界。');
    ensure(typeof buildDir === 'string' && path.isAbsolute(buildDir), '必须传入本次构建的绝对输出路径。');
    ensure(typeof projectDir === 'string' && path.isAbsolute(projectDir), '必须传入完整工程的绝对路径。');
    const root = path.resolve(buildDir), project = path.resolve(projectDir);
    ensure(root !== path.parse(root).root && root !== project && !project.startsWith(root + path.sep), '输出目录不能是工程本身或其父目录。');
    ensure(fs.statSync(root).isDirectory() && !fs.lstatSync(root).isSymbolicLink(), '输出必须为普通目录。');
    const sourceIdentity = json(path.join(project, 'package.json'));
    ensure(sourceIdentity.name === 'mengshou-guiyuan-dui' && sourceIdentity.creator.version === '3.8.8', '完整工程身份不匹配。');
    const destinationReport = path.resolve(reportPath || path.join(path.dirname(root), path.basename(root) + '-package-report.json'));
    ensure(destinationReport !== root && !destinationReport.startsWith(root + path.sep), '校验报告必须位于微信导出目录之外。');
    let previousReportHash = null;
    if (fs.existsSync(destinationReport)) {
        ensure(fs.lstatSync(destinationReport).isFile(), '报告位置已被占用，不会覆盖未知文件或目录。');
        let previous;
        try { previous = json(destinationReport); } catch (_) { /* reject below */ }
        ensure(previous && previous.kind === 'wechat-export-postprocess', '报告位置已有其他文件，不会覆盖：' + path.basename(destinationReport));
        previousReportHash = hash(fs.readFileSync(destinationReport));
    }
    const before = inspectExport(root, REQUIRED_BUNDLES);
    const cache = compressionCache(project);
    const projectBytes = fs.readFileSync(path.join(root, 'project.config.json'));
    const brandDir = path.join(project, 'build-templates', 'wechatgame');
    for (const name of BRAND_FILES) ensure(fs.statSync(path.join(brandDir, name)).isFile(), '工程缺少品牌首屏模板：' + name);
    const brandCache = verifyBrandCache(project);
    const workspace = fs.mkdtempSync(path.join(path.dirname(root), '.mengshou-wx-'));
    const staged = path.join(workspace, 'prepared'), backup = path.join(workspace, 'original');
    const temporaryReport = destinationReport + '.' + crypto.randomBytes(8).toString('hex') + '.tmp';
    let activated = false, originalMoved = false, preserveBackup = false;
    try {
        copyTree(root, staged);
        const { game, settings, packs } = readConfiguration(staged, REQUIRED_BUNDLES);
        // Creator can export internal alongside main as an existing subpackage.
        // Retain that declaration; dropping it makes the unchanged internal
        // directory appear missing during the staged export inspection. An
        // internal bundle already in the main package stays there.
        const existingSubpackages = new Set(packs.map(pack => pack.name));
        const targetNames = settings.assets.projectBundles.filter(name => name !== 'internal' || existingSubpackages.has(name));
        const moved = [];
        for (const name of targetNames) {
            if (packs.some(pack => pack.name === name)) continue;
            const from = path.join(staged, 'assets', name), to = path.join(staged, 'subpackages', name);
            ensure(!fs.existsSync(to), '发现未声明的分包目录，不会覆盖：' + name);
            ensure(fs.statSync(path.join(from, 'index.js')).isFile(), '缺少可移动的脚本：' + name);
            fs.mkdirSync(path.dirname(to), { recursive: true });
            fs.renameSync(from, to);
            fs.renameSync(path.join(to, 'index.js'), path.join(to, 'game.js'));
            moved.push(name);
        }
        game.subpackages = targetNames.map(name => {
            const previous = packs.find(pack => pack.name === name);
            return { ...(previous || {}), name, root: 'subpackages/' + name + '/' };
        });
        settings.assets.subpackages = [...targetNames];
        fs.writeFileSync(path.join(staged, 'game.json'), JSON.stringify(game, null, 4) + '\n');
        fs.writeFileSync(path.join(staged, 'src/settings.json'), JSON.stringify(settings, null, 4) + '\n');
        for (const name of BRAND_FILES) fs.copyFileSync(path.join(brandDir, name), path.join(staged, name));
        const campaignOrder = restoreCampaignOrder(project, staged);
        const mobileTextures = applyMobileTextures({ projectDir: project, buildDir: staged });
        const png = { checked: 0, changed: 0, bytesSaved: 0, cacheHits: 0, changes: [] };
        for (const file of inventory(staged)) {
            if (!file.path.includes('/native/') || !file.path.toLowerCase().endsWith('.png')) continue;
            const absolute = path.join(staged, file.path);
            const input = fs.readFileSync(absolute), cached = cache.entries[getPngContentKey(input)];
            let result;
            if (cached) {
                const candidate = fs.readFileSync(path.join(cache.root, cached.file));
                ensure(candidate.length === cached.bytes && hash(candidate) === cached.sha256, '无损压缩缓存损坏，请恢复完整源码包。');
                const { verification } = verifyPngEquivalent(input, candidate);
                png.cacheHits++;
                const chosen = candidate.length < input.length ? candidate : input;
                result = { buffer: chosen, bytesSaved: input.length - chosen.length, verification };
            } else {
                result = optimizePng(input);
            }
            png.checked++;
            if (result.bytesSaved > 0) {
                fs.writeFileSync(absolute, result.buffer); png.changed++; png.bytesSaved += result.bytesSaved;
                png.changes.push({ path: file.path, beforeBytes: file.bytes, afterBytes: result.buffer.length, verification: result.verification });
            }
            // Allow the extension host to process events between large images.
            await new Promise(resolve => setImmediate(resolve));
        }
        const jpeg = mobileTextures.enabled
            ? { enabled: false, reason: 'covered-by-mobile-textures', changes: [] }
            : applyJpegDerivatives({ projectDir: project, buildDir: staged });
        const after = inspectExport(staged, REQUIRED_BUNDLES);
        ensure(fs.readFileSync(path.join(staged, 'project.config.json')).equals(projectBytes), '项目身份配置被改变，停止替换。');
        const afterMap = new Map(after.files.map(file => [file.path, file]));
        const imageChanges = [...jpeg.changes, ...mobileTextures.changes];
        const changes = new Set(['game.json', 'src/settings.json', ...BRAND_FILES, ...png.changes.map(file => file.path),
            ...imageChanges.flatMap(file => [file.to, file.importPath]), ...mobileTextures.runtime, ...campaignOrder]);
        if (mobileTextures.enabled) changes.add('game.js');
        const renamedImages = new Map(imageChanges.map(file => [file.from, file.to]));
        for (const file of before.files) {
            const name = moved.find(bundle => file.path.startsWith('assets/' + bundle + '/'));
            let destination = name ? file.path.replace('assets/' + name + '/', 'subpackages/' + name + '/') : file.path;
            if (name && destination === 'subpackages/' + name + '/index.js') destination = 'subpackages/' + name + '/game.js';
            destination = renamedImages.get(destination) || destination;
            ensure(afterMap.has(destination), '处理后文件丢失：' + file.path);
            if (!changes.has(destination)) ensure(afterMap.get(destination).sha256 === file.sha256, '非目标文件发生改变：' + file.path);
        }
        ensure(after.main.bytes <= MAIN_BUDGET,
            '主包仍为 ' + after.main.bytes + ' 字节，超过本项目的 ' + MAIN_BUDGET + ' 字节安全预算；本次未替换原输出，请查看是否启用调试/Source Map 或新增主包资源。');
        ensure(after.totalBytes <= maxTotal,
            '本地包合计 ' + after.totalBytes + ' 字节，超过当前明确设置的 ' + maxTotal
            + ' 字节预算；本次未替换原输出。最大分包：' + [...after.subpackages].sort((a, b) => b.bytes - a.bytes)
                .slice(0, 4).map(pack => pack.name + '=' + pack.bytes + ' 字节').join('，'));
        const report = {
            version: '6.1', result: 'passed', kind: 'wechat-export-postprocess', engineVersion: after.config.settings.CocosEngine,
            scope: '实际微信导出的分包、图片派生、文件身份及预算检查。微信工具上传与手机验收需独立记录。',
            creatorInvoked: false, wechatInvoked: false, deviceTested: false,
            before: { main: before.main, totalBytes: before.totalBytes, subpackageCount: before.subpackages.length },
            after: { main: after.main, totalBytes: after.totalBytes, subpackages: after.subpackages },
            budget: { mainBytes: MAIN_BUDGET, localBytes: maxTotal, stageABaselineTargetBytes: LOCAL_BUDGET,
                mainHeadroom: MAIN_BUDGET - after.main.bytes, localHeadroom: maxTotal - after.totalBytes,
                knownPlatformTotalUpperBytes: PLATFORM_TOTAL_UPPER, platformHeadroom: PLATFORM_TOTAL_UPPER - after.totalBytes,
                documentedLimitSource: 'user-supplied-official-minigame-subpackage-guide-2026-11-29',
                documentedMainBytes: 4 * 1024 * 1024, ordinarySubpackageLimitApplied: false,
                actualAccountQuotaVerified: false, platformUploadVerified: false },
            movedBundles: moved, png, jpeg, mobileTextures, campaignOrder, projectConfigurationUnchanged: true,
            brandedFiles: BRAND_FILES.map(name => afterMap.get(name)), brandCache,
            files: after.files,
        };
        // Prepare the report on its destination volume; rename cannot truncate
        // an existing report when an I/O error occurs.
        fs.mkdirSync(path.dirname(destinationReport), { recursive: true });
        fs.writeFileSync(temporaryReport, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
        // If another tool wrote to the export while compression ran, do not
        // discard that change. The original tree is the concurrency boundary.
        ensure(JSON.stringify(inventory(root)) === JSON.stringify(before.files), '处理期间构建目录被其他程序修改；原目录保留，请关闭占用后重新构建。');
        ensure(previousReportHash === (fs.existsSync(destinationReport)
            ? (fs.lstatSync(destinationReport).isFile() ? hash(fs.readFileSync(destinationReport)) : 'occupied')
            : null), '处理期间报告位置被修改，停止替换。');
        fs.renameSync(root, backup); originalMoved = true;
        try {
            fs.renameSync(staged, root); activated = true;
            fs.renameSync(temporaryReport, destinationReport);
        } catch (error) {
            // Preserve both copies if rollback itself encounters a file lock.
            try {
                if (activated) fs.renameSync(root, staged);
                fs.renameSync(backup, root); originalMoved = false; activated = false;
            } catch (rollbackError) {
                preserveBackup = true;
                error.message += '\n回滚受阻，原输出保留在 ' + backup + '；请关闭占用文件的程序后恢复。' + rollbackError.message;
            }
            throw error;
        }
        console.info('[萌兽微信自动分包] 主包 ' + after.main.bytes + ' 字节；' + after.subpackages.length
            + ' 个分包；本地合计 ' + after.totalBytes + ' 字节。');
        return report;
    } finally {
        if (fs.existsSync(temporaryReport)) fs.unlinkSync(temporaryReport);
        if (!preserveBackup && (!originalMoved || activated)) fs.rmSync(workspace, { recursive: true, force: true });
    }
}

module.exports = { restoreCampaignOrder, prepareExport, inspectExport, MAIN_BUDGET, LOCAL_BUDGET, FINAL_BUDGET, PLATFORM_TOTAL_UPPER };

if (require.main === module) {
    const args = process.argv.slice(2), options = {};
    for (let i = 0; i < args.length; i++) {
        const key = { '--build': 'buildDir', '--project': 'projectDir', '--report': 'reportPath', '--max-total': 'maxTotal' }[args[i]];
        if (!key || !args[i + 1]) { console.error('用法：node tools/wechat/prepare-export.cjs --build <微信输出> [--project <game工程>] [--report <报告>] [--max-total <字节，默认29360128>]'); process.exitCode = 2; break; }
        options[key] = key === 'maxTotal' ? Number(args[++i]) : path.resolve(args[++i]);
    }
    if (!process.exitCode) {
        options.projectDir = options.projectDir || path.resolve(__dirname, '../..');
        prepareExport(options).catch(error => { console.error(error.stack || error); process.exitCode = 1; });
    }
}

import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { Script, createContext } from 'node:vm';
import { assertProjectEngine, sourceFingerprint } from '../build-state.mjs';
import { compileProject, compressedUuid, moduleId } from '../preview/compiler.mjs';
import { updateV61Resources, verifyV61ResourceOutput } from './v61-resources.mjs';

// A restricted derivative of the user's real Creator 3.8.8 WeChat export.
// No Creator executable, WeChat client, upload API, or device is invoked here.
// Only allowlisted business/brand files and (in V6.1 mode) registered resource
// derivatives may change. The original engine and adapter stay byte-identical.
const require = createRequire(import.meta.url);
const { inspectExport, MAIN_BUDGET, LOCAL_BUDGET } = require('./prepare-export.cjs');
const { verifyBrandCache } = require('./brand-assets.cjs');
export const UPDATE_KIND = 'wechat-existing-export-business-update';
export const V61_UPDATE_KIND = 'wechat-existing-export-v61-derived';
export const BUSINESS_BUNDLE = 'subpackages/main/game.js';
export const BRAND_FILES = Object.freeze(['first-screen.js', 'brand-art.jpg', 'brand-title.png', 'brand-ui.png']);
export const BUDGET = Object.freeze({ mainBytes: MAIN_BUDGET, totalBytes: LOCAL_BUDGET });
const VERSION = '5.3.6';
const ENTRY = 'virtual:///prerequisite-imports/main';
const SCENE = 'db://assets/scenes/Rescue.scene';
const PACKS = ['main', 'resources', 'uibook', 'uihabitat', 'uihome', 'uihud', 'uimap', 'uistation'];
const HERE = dirname(fileURLToPath(import.meta.url));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const same = (a, b, why) => assert.ok(isDeepStrictEqual(a, b), why);
const fingerprint = files => ({ sha256: digest(JSON.stringify(files)), fileCount: files.length });
const TARGETS = Object.freeze({ chrome: '61', safari: '11.1' });

function canonical(path) {
    let parent = resolve(path); const missing = [];
    while (!fs.existsSync(parent)) { missing.unshift(basename(parent)); parent = dirname(parent); }
    return join(fs.realpathSync(parent), ...missing);
}
function independent(path, inputs) {
    const destination = canonical(path);
    for (const input of inputs.map(canonical))
        assert.ok(destination !== input && !destination.startsWith(input + sep) && !input.startsWith(destination + sep),
            '输出和报告必须独立于工程与原始导出：' + path);
}
function regularDirectory(path) {
    const stat = fs.lstatSync(path);
    assert.ok(stat.isDirectory() && !stat.isSymbolicLink(), '输入必须为普通目录：' + path);
}
function copyTree(from, to) {
    fs.mkdirSync(to, { recursive: true });
    for (const item of fs.readdirSync(from, { withFileTypes: true })) {
        assert.ok(!item.isSymbolicLink(), '不复制符号链接：' + item.name);
        if (item.isDirectory()) copyTree(join(from, item.name), join(to, item.name));
        else { assert.ok(item.isFile(), '不复制非普通文件：' + item.name); fs.copyFileSync(join(from, item.name), join(to, item.name)); }
    }
}

/** Use the pinned dev dependency; an external installation may be supplied by
 * --terser / MENGSHOU_TERSER_MODULE. The tool never installs packages itself. */
export function loadToolchain(project, terserModule) {
    const localRequire = createRequire(join(resolve(project), 'package.json'));
    let entry;
    try { entry = localRequire.resolve(terserModule || process.env.MENGSHOU_TERSER_MODULE || 'terser'); }
    catch { throw Error('缺少锁定的 terser 5.44.1。请先在源码工程运行 npm ci --ignore-scripts，或用 --terser 指向已有安装。'); }
    let packageDir = dirname(entry);
    while (!fs.existsSync(join(packageDir, 'package.json')) || json(join(packageDir, 'package.json')).name !== 'terser') {
        assert.notEqual(packageDir, dirname(packageDir), '无法识别 Terser 安装'); packageDir = dirname(packageDir);
    }
    const metadata = json(join(packageDir, 'package.json'));
    assert.equal(metadata.name, 'terser'); assert.equal(metadata.version, '5.44.1', 'Terser 必须锁定为 5.44.1');
    const lockBytes = fs.readFileSync(join(project, 'package-lock.json')), lock = JSON.parse(lockBytes);
    assert.equal(json(join(project, 'package.json')).devDependencies?.terser, '5.44.1', '工程必须声明固定 Terser 版本');
    assert.equal(lock.packages?.['node_modules/terser']?.version, metadata.version, '锁文件中的 Terser 版本不一致');
    const dependencyRoot = dirname(dirname(packageDir));
    const dependencies = [];
    for (const [path, item] of Object.entries(lock.packages).filter(([path]) => path.startsWith('node_modules/'))) {
        assert.match(item.integrity || '', /^sha512-[A-Za-z\d+/]+=*$/, '依赖缺少 npm integrity：' + path);
        const installed = json(join(dependencyRoot, path, 'package.json'));
        assert.equal(installed.version, item.version, '实际依赖与 lock 版本不同：' + path);
        dependencies.push({ package: path.slice('node_modules/'.length), version: item.version, integrity: item.integrity, license: item.license });
    }
    const packageRequire = createRequire(entry), parserPath = packageRequire.resolve('acorn');
    const { parse } = packageRequire('acorn');
    const licenseFile = join(packageDir, 'LICENSE');
    assert.ok(fs.existsSync(licenseFile), 'Terser 许可证文件缺失');
    const babel = packageRequire('@babel/core'), preset = packageRequire('@babel/preset-env');
    const transpilerDependencies = ['@babel/core', '@babel/preset-env'].map(name => {
        const manifestFile = packageRequire.resolve(name + '/package.json'), manifest = json(manifestFile);
        assert.equal(manifest.version, '7.28.5', 'Babel 直接依赖必须锁定为 7.28.5');
        assert.equal(json(join(project, 'package.json')).devDependencies?.[name], manifest.version);
        return { name, version: manifest.version, license: manifest.license,
            entrySha256: digest(fs.readFileSync(packageRequire.resolve(name))),
            licenseSha256: digest(fs.readFileSync(join(dirname(manifestFile), 'LICENSE'))) };
    });
    return {
        minify: packageRequire(entry).minify,
        parse: (code, options = {}) => parse(code, { ecmaVersion: 'latest', sourceType: 'script', ...options }),
        transpile: async code => {
            const result = await babel.transformAsync(code, { babelrc: false, configFile: false, sourceType: 'script',
                filename: BUSINESS_BUNDLE, sourceMaps: false, comments: true, compact: false,
                presets: [[preset.default || preset, { targets: TARGETS,
                    modules: false, bugfixes: true, loose: false, useBuiltIns: false,
                    include: ['transform-object-rest-spread', 'transform-async-generator-functions'] }]] });
            assert.ok(result?.code, 'Babel 未生成代码'); return result.code;
        },
        identity: { name: metadata.name, version: metadata.version, license: metadata.license,
            lockSha256: digest(lockBytes), entrySha256: digest(fs.readFileSync(entry)),
            licenseSha256: digest(fs.readFileSync(licenseFile)), parserSha256: digest(fs.readFileSync(parserPath)),
            installedVersionsMatchLock: true, dependencies, transpilerDependencies },
    };
}

/** Execute System.register calls only, never a game or engine factory. */
export function captureModules(code, filename = BUSINESS_BUNDLE, anonymous = false) {
    const modules = new Map();
    const context = createContext({ System: { register(id, dependencies, factory) {
        if (Array.isArray(id) && anonymous) { factory = dependencies; dependencies = id; id = filename; }
        assert.equal(typeof id, 'string', '匿名业务模块不受支持');
        assert.ok(Array.isArray(dependencies) && dependencies.every(value => typeof value === 'string'));
        assert.equal(typeof factory, 'function'); assert.ok(!modules.has(id), '重复 System 模块：' + id);
        modules.set(id, { id, dependencies: Array.from(dependencies), factory });
    } } }, { codeGeneration: { strings: false, wasm: false } });
    new Script(code, { filename }).runInContext(context, { timeout: 5000 });
    return modules;
}
export function auditBusinessGraph(code, expectedPaths) {
    const modules = captureModules(code), visiting = new Set(), visited = new Set();
    function visit(id) {
        if (id === 'cc' || visited.has(id)) return;
        assert.ok(!visiting.has(id), '业务依赖出现循环：' + id);
        const module = modules.get(id); assert.ok(module, '业务依赖未解析：' + id);
        visiting.add(id);
        for (const request of module.dependencies) visit(request.startsWith('.') ? new URL(request, id).href : request);
        visiting.delete(id); visited.add(id);
    }
    visit(ENTRY);
    assert.equal(visited.size, modules.size, '存在无法从 main 入口到达的业务模块');
    if (expectedPaths) same([...modules.keys()].sort(), [...expectedPaths.map(moduleId), ENTRY].sort(), '编译模块清单与源码不符');
    return { entry: ENTRY, registrations: modules.size, reachable: visited.size,
        modules: [...modules.values()].map(({ id, dependencies }) => ({ id, dependencies })).sort((a, b) => a.id.localeCompare(b.id)) };
}

export function auditES2017Syntax(code, parse) {
    // es6:false in the user's project.config.json is retained. Do not rely on
    // the developer tool to downlevel modern source-preview JavaScript.
    parse(code, { ecmaVersion: 2017 });
    return { parserEcmaVersion: 2017, classFields: false, optionalChaining: false, nullishCoalescing: false,
        asyncGenerators: false, targets: TARGETS, builtInPolyfillsInjected: false };
}

function walk(node, visit) {
    if (!node || typeof node !== 'object') return;
    if (node.type) visit(node);
    for (const [key, value] of Object.entries(node)) {
        if (key === 'start' || key === 'end') continue;
        if (Array.isArray(value)) value.forEach(item => walk(item, visit));
        else if (value && typeof value === 'object') walk(value, visit);
    }
}
const propertyName = property => property?.type === 'Identifier' ? property.name : property?.type === 'Literal' ? property.value : undefined;
function factoryAst(record, parse) { return parse('(' + record.factory.toString() + ');').body[0].expression; }
function exportDeclarations(factory) {
    const name = factory.params[0]?.name, names = new Set();
    assert.ok(name, '无法识别引擎导出回调');
    // Rollup's exported callback may occur in a nested execute function, but
    // identifiers shadowed by a nested function's parameters are not exports.
    function scan(node, shadowed = false) {
        if (!node || typeof node !== 'object') return;
        if (node !== factory && /^(?:Function|ArrowFunction)/.test(node.type || ''))
            shadowed ||= node.params?.some(param => param.type === 'Identifier' && param.name === name)
                || node.id?.name === name;
        if (!shadowed && node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === name) {
            const value = node.arguments[0];
            if (value?.type === 'Literal' && typeof value.value === 'string') names.add(value.value);
            if (value?.type === 'ObjectExpression') for (const property of value.properties) {
                assert.equal(property.type, 'Property', '未知的引擎对象导出');
                const key = propertyName(property.key); if (typeof key === 'string') names.add(key);
            }
        }
        for (const [key, value] of Object.entries(node)) {
            if (key === 'start' || key === 'end') continue;
            if (Array.isArray(value)) value.forEach(item => scan(item, shadowed));
            else if (value && typeof value === 'object') scan(value, shadowed);
        }
    }
    scan(factory); return names;
}

/** Inspect the actual minified cc facade and its actual Rollup chunk exports;
 * no fake engine export list, renderer startup, or regex minifier is used. */
export function auditEngineExports(root, requiredNames, parse) {
    const facadePath = 'cocos-js/cc.js', facadeCode = fs.readFileSync(join(root, facadePath), 'utf8');
    const records = captureModules(facadeCode, facadePath, true);
    assert.equal(records.size, 1, 'cc.js 应为一个真实引擎 System 模块');
    const facade = [...records.values()][0], factory = factoryAst(facade, parse), exportName = factory.params[0]?.name;
    const returned = factory.body.body.find(node => node.type === 'ReturnStatement')?.argument;
    assert.equal(returned?.type, 'ObjectExpression', '未知 cc.js facade 结构');
    const setters = returned.properties.find(property => propertyName(property.key) === 'setters')?.value;
    assert.equal(setters?.type, 'ArrayExpression'); assert.equal(setters.elements.length, facade.dependencies.length);
    const exported = new Map(), chunks = [];
    facade.dependencies.forEach((request, index) => {
        assert.ok(request.startsWith('./') && !request.includes('..'), 'cc facade 引擎依赖必须为本地块');
        const path = 'cocos-js/' + request.slice(2), code = fs.readFileSync(join(root, path), 'utf8');
        const dependency = [...captureModules(code, path, true).values()]; assert.equal(dependency.length, 1);
        const names = exportDeclarations(factoryAst(dependency[0], parse));
        assert.ok(names.size > 0, '引擎块没有可识别的导出声明');
        const setter = setters.elements[index], parameter = setter.params[0]?.name;
        walk(setter.body, node => {
            if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier' || node.callee.name !== exportName) return;
            const object = node.arguments[0]; assert.equal(object?.type, 'ObjectExpression', '未知引擎重导出形式');
            for (const property of object.properties) {
                const name = propertyName(property.key), member = property.value;
                assert.equal(member?.type, 'MemberExpression'); assert.equal(member.object.name, parameter);
                const original = propertyName(member.property);
                assert.ok(names.has(original), 'cc facade 指向不存在的实际引擎导出：' + name + ' -> ' + original);
                exported.set(name, { path, export: original });
            }
        });
        chunks.push({ path, sha256: digest(code), exportDeclarations: names.size });
    });
    for (const name of requiredNames) assert.ok(exported.has(name), '业务代码导入了当前真实引擎没有的导出：' + name);
    return { facade: facadePath, facadeSha256: digest(facadeCode), facadeExportCount: exported.size, chunks,
        required: [...requiredNames].sort().map(name => ({ name, ...exported.get(name) })), engineFactoriesExecuted: false };
}

function decodeUuid(value) {
    if (/^[\da-f-]{36}$/i.test(value)) return value;
    assert.ok([22, 23].includes(value.length), '未知的资源 UUID 编码');
    const prefix = value.length === 22 ? 2 : 5, alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let hex = value.slice(0, prefix);
    for (let i = prefix; i < value.length; i += 2) {
        const a = alphabet.indexOf(value[i]), b = alphabet.indexOf(value[i + 1]); assert.ok(a >= 0 && b >= 0);
        hex += ((a << 6) | b).toString(16).padStart(3, '0');
    }
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
function auditSerializedBindings(project, base, compiled) {
    const rescue = compiled.modules.find(module => module.path === 'app/RescueGame.ts');
    assert.ok(rescue?.decorated && rescue.uuid, '缺少唯一 RescueGame 组件');
    assert.equal(compiled.modules.filter(module => module.decorated).length, 1);
    const componentUuid = compressedUuid(rescue.uuid), manifest = json(join(base, 'subpackages/main/config.json'));
    const sceneUuid = json(join(project, 'assets/scenes/Rescue.scene.meta')).uuid;
    assert.equal(decodeUuid(manifest.uuids[manifest.scenes[SCENE]]), sceneUuid, '原导出场景 UUID 与当前源码不符');
    const scenePath = 'subpackages/main/import/' + sceneUuid.slice(0, 2) + '/' + sceneUuid + '.json';
    const sceneBytes = fs.readFileSync(join(base, scenePath)), scene = JSON.parse(sceneBytes);
    assert.ok(Array.isArray(scene[3]) && scene[3].some(type => type[0] === componentUuid), '序列化场景没有绑定当前组件 UUID');
    const sourceScene = json(join(project, 'assets/scenes/Rescue.scene'));
    assert.ok(Array.isArray(sourceScene) && sourceScene.some(value => value.__type__ === componentUuid), '源码场景组件身份错误');
    assert.ok(fs.readFileSync(join(base, BUSINESS_BUNDLE), 'utf8').includes(componentUuid), '原业务 bundle 的组件 UUID 不符');
    const missions = json(join(project, 'assets/resources/missions.json'));
    assert.equal(missions.length, 120, '必须保留原有 120 关');
    const missionUuid = json(join(project, 'assets/resources/missions.json.meta')).uuid;
    const missionPath = 'subpackages/resources/import/' + missionUuid.slice(0, 2) + '/' + missionUuid + '.json';
    const envelope = json(join(base, missionPath));
    assert.equal(envelope[5]?.[0]?.[1], 'missions', '未知的 missions 序列化格式');
    same(envelope[5][0][2], missions, '当前源码关卡与原始序列化资源不同，不能只更新业务代码');
    return { componentUuid, componentSourceUuid: rescue.uuid, sceneUuid, scenePath, sceneSha256: digest(sceneBytes),
        missionPath, missionCount: missions.length, serializedAssetsRebuilt: false };
}

function loader(code) {
    const modules = captureModules(code), loaded = new Map();
    loaded.set('cc', { cclegacy: { _RF: { push() {}, pop() {} } } });
    function load(id) {
        if (loaded.has(id)) return loaded.get(id);
        const module = modules.get(id); assert.ok(module, '运行审计缺少模块：' + id);
        const value = {}, instance = module.factory((key, item) => typeof key === 'string' ? value[key] = item : Object.assign(value, key), { id });
        module.dependencies.forEach((dependency, i) => instance.setters[i]?.(load(dependency)));
        instance.execute(); loaded.set(id, value); return value;
    }
    return { load };
}

/** Replay real pure game modules before and after minification. Rendering and
 * platform boundaries are explicitly excluded; this is not a WeChat test. */
export function auditRuleExecution(code, missions) {
    const runtime = loader(code), { rescueRules } = runtime.load(moduleId('gameplay/core/rules.ts'));
    const { findRoute } = runtime.load(moduleId('gameplay/core/hint.ts'));
    const { freshProgress, completeMission } = runtime.load(moduleId('gameplay/core/progression.ts'));
    const records = []; let progress = freshProgress(), steps = 0;
    for (const mission of missions) {
        let state = rescueRules.initial(mission.level);
        const commands = findRoute(mission.level, state); assert.ok(Array.isArray(commands), '关卡没有可行解法：' + mission.level.id);
        for (const command of commands) {
            const result = rescueRules.step(mission.level, state, command); assert.equal(result.ok, true);
            state = result.state;
        }
        assert.equal(state.status, 'won'); steps += commands.length;
        progress = completeMission(progress, mission, commands.length, commands.length);
        records.push({ level: mission.level.id, commands, state });
    }
    return { missions: records.length, steps, replaySha256: digest(JSON.stringify(records)), progressSha256: digest(JSON.stringify(progress)),
        usesActualBusinessModules: true, ccBoundaryStubbed: true, wechatRuntimeTested: false };
}

export function auditCampaignExecution(code, missions, proofs) {
    assert.equal(missions.length, 500); assert.equal(proofs.length, 500);
    const runtime = loader(code), { rescueRules } = runtime.load(moduleId('gameplay/core/rules.ts'));
    const { CAMPAIGN_ENTRIES, CAMPAIGN_CONTENT_HASH } = runtime.load(moduleId('gameplay/core/CampaignManifest.ts'));
    assert.equal(CAMPAIGN_ENTRIES.length, 500);
    const records = []; let steps = 0;
    missions.forEach((mission, index) => {
        const proof = proofs[index], entry = CAMPAIGN_ENTRIES[index];
        assert.equal(proof.number, index + 1); assert.equal(proof.id, mission.level.id);
        assert.equal(entry.index, index); assert.equal(entry.id, mission.level.id);
        assert.equal(digest(JSON.stringify(mission.level)), entry.contentHash);
        assert.equal(proof.contentHash, entry.contentHash);
        assert.ok(Array.isArray(proof.solution)); assert.equal(proof.solution.length, proof.shortestSteps);
        let state = rescueRules.initial(mission.level);
        for (const command of proof.solution) {
            const result = rescueRules.step(mission.level, state, command);
            assert.equal(result.ok, true, '编译后规则拒绝已验证解法：' + proof.number); state = result.state;
        }
        assert.equal(state.status, 'won', '编译后关卡未完成：' + proof.number);
        assert.equal(digest(JSON.stringify(state)), digest(JSON.stringify(proof.finalState)), '编译后的最终状态不同：' + proof.number);
        steps += proof.solution.length; records.push({ index, id: entry.id, contentHash: entry.contentHash,
            steps: proof.solution.length, finalStateSha256: digest(JSON.stringify(state)) });
    });
    return { missions: 500, steps, campaignContentHash: CAMPAIGN_CONTENT_HASH, replaySha256: digest(JSON.stringify(records)),
        usesActualBusinessModules: true, proofSource: 'levels/solutions-500.json', proofsInRuntime: false,
        ccBoundaryStubbed: true, wechatRuntimeTested: false };
}

export function auditBudget(inspection, maxTotal = BUDGET.totalBytes) {
    assert.ok(Number.isSafeInteger(maxTotal) && maxTotal > 0 && maxTotal <= 30 * 1024 * 1024, '总包目标不能超过已知平台上界');
    assert.ok(inspection.main.bytes <= BUDGET.mainBytes, '主包超过安全预算：' + inspection.main.bytes + ' > ' + BUDGET.mainBytes);
    assert.ok(inspection.totalBytes <= maxTotal, '本地总包超过当前项目预算：' + inspection.totalBytes + ' > ' + maxTotal);
    // WeChat MINIGAMES have a main-package limit; do not incorrectly impose
    // the ordinary mini-program per-subpackage 4 MiB rule on this game.
    return { ...BUDGET, totalBytes: maxTotal, mainHeadroom: BUDGET.mainBytes - inspection.main.bytes,
        totalHeadroom: maxTotal - inspection.totalBytes, knownPlatformTotalUpperBytes: 30 * 1024 * 1024,
        platformHeadroom: 30 * 1024 * 1024 - inspection.totalBytes,
        documentedLimitSource: 'user-supplied-official-minigame-subpackage-guide-2026-11-29',
        documentedMainBytes: 4 * 1024 * 1024,
        actualAccountQuotaVerified: false, perSubpackageLimitApplied: false };
}

function pipelineIdentity(project, v61 = false) {
    const paths = ['tools/wechat/update-business-export.mjs', 'tools/wechat/prepare-export.cjs', 'tools/wechat/png-lossless.cjs',
        'tools/preview/compiler.mjs', 'tools/build-state.mjs', 'package-lock.json'];
    if (v61) paths.push('tools/preview/v61-assets.mjs', 'tools/wechat/v61-resources.mjs', 'tools/wechat/update-v61-export.mjs',
        'tools/world/reference-art.mjs', 'levels/runtime-packs/manifest.json', 'levels/solutions-500.json', 'art/v61-ui-sources/asset-manifest.json',
        'tools/wechat/brand-assets.cjs', 'tools/wechat/build-brand-cache.py', 'tools/wechat/brand-cache.json');
    return paths.map(path => ({ path, sha256: digest(fs.readFileSync(join(project, path))) }));
}

export async function updateBusinessExport({ projectDir, baseDir, outputDir, reportPath, terserModule, v61 = false, maxTotal } = {}) {
    const project = resolve(projectDir || join(HERE, '../..'));
    assert.ok(baseDir && outputDir, '必须明确传入原始微信导出与独立输出目录');
    const base = resolve(baseDir), output = resolve(outputDir);
    const reportFile = resolve(reportPath || join(dirname(output), basename(output) + '-business-update-report.json'));
    regularDirectory(project); regularDirectory(base); independent(output, [project, base]); independent(reportFile, [project, base, output]);
    assertProjectEngine(project); assert.equal(json(join(project, 'package.json')).name, 'mengshou-guiyuan-dui');
    const before = inspectExport(base);
    const kind = v61 ? V61_UPDATE_KIND : UPDATE_KIND;
    same(before.subpackages.map(item => item.name).sort(), PACKS, '原导出必须为已核实的八分包布局');
    let previous = null;
    if (fs.existsSync(output) || fs.existsSync(reportFile)) {
        assert.ok(fs.existsSync(output) && fs.existsSync(reportFile), '输出或报告已有未知内容，不覆盖');
        regularDirectory(output); assert.ok(fs.lstatSync(reportFile).isFile() && !fs.lstatSync(reportFile).isSymbolicLink());
        previous = fs.readFileSync(reportFile); const previousReport = JSON.parse(previous);
        assert.equal(previousReport.kind, kind, '已有报告不是本工具产物，不覆盖');
        same(inspectExport(output).files, previousReport.outputFiles, '已有输出已被其他程序修改，不覆盖');
    }
    const source = sourceFingerprint(project), pipeline = pipelineIdentity(project, v61), toolchain = loadToolchain(project, terserModule);
    const brandCache = verifyBrandCache(project, v61);
    const compiled = compileProject(project), paths = compiled.modules.map(module => module.path);
    const bindings = auditSerializedBindings(project, base, compiled);
    const graph = auditBusinessGraph(compiled.code, paths);
    const required = new Set(['cclegacy']);
    for (const module of compiled.modules) for (const item of module.imports)
        if (item.dependency === 'cc') item.entries.forEach(binding => required.add(binding.imported));
    const engine = auditEngineExports(base, required, toolchain.parse);
    const missions = json(join(project, 'assets/resources/missions.json'));
    const ruleExecution = auditRuleExecution(compiled.code, missions);
    const campaignManifest = v61 ? json(join(project, 'levels/runtime-packs/manifest.json')) : null;
    const allMissions = campaignManifest ? campaignManifest.groups.flatMap(group => json(join(project, 'assets', group.id, 'missions.json'))) : null;
    const proofs = v61 ? json(join(project, 'levels/solutions-500.json')) : null;
    const campaignExecution = v61 ? auditCampaignExecution(compiled.code, allMissions, proofs) : null;
    const transpiled = await toolchain.transpile(compiled.code);
    auditES2017Syntax(transpiled, toolchain.parse);
    same(auditBusinessGraph(transpiled, paths), graph, 'Babel 转译后 System.register 入口或依赖图改变');
    same(auditRuleExecution(transpiled, missions), ruleExecution, 'Babel 转译后真实规则执行不一致');
    if (v61) same(auditCampaignExecution(transpiled, allMissions, proofs), campaignExecution, 'Babel 转译后 500 关解法执行不一致');
    // Rename local bindings only. No property mangling, constant folding,
    // dead-code deletion or engine processing. Keep observable function/class names.
    const minifierOptions = { compress: false, mangle: { toplevel: false, keep_fnames: true, keep_classnames: true },
        format: { comments: /@license|@preserve/ } };
    const minified = await toolchain.minify(transpiled, minifierOptions);
    assert.ok(minified.code); const code = minified.code + '\n'; new Script(code, { filename: BUSINESS_BUNDLE });
    const syntax = auditES2017Syntax(code, toolchain.parse);
    same(auditBusinessGraph(code, paths), graph, '压缩前后 System.register 入口或依赖图改变');
    same(auditRuleExecution(code, missions), ruleExecution, '压缩前后真实规则执行不一致');
    if (v61) same(auditCampaignExecution(code, allMissions, proofs), campaignExecution, '压缩后的 500 关解法执行不一致');
    assert.ok(code.includes(bindings.componentUuid), '压缩后组件注册 UUID 丢失');
    fs.mkdirSync(dirname(output), { recursive: true }); fs.mkdirSync(dirname(reportFile), { recursive: true });
    const temporary = fs.mkdtempSync(join(dirname(output), '.business-update-'));
    const stage = join(temporary, 'wechatgame'), backup = join(temporary, 'previous');
    const pendingReport = reportFile + '.' + randomUUID() + '.tmp';
    let activated = false, movedPrevious = false, preserveBackup = false;
    try {
        copyTree(base, stage);
        fs.writeFileSync(join(stage, BUSINESS_BUNDLE), code);
        for (const path of BRAND_FILES) fs.copyFileSync(join(project, 'build-templates/wechatgame', path), join(stage, path));
        const resources = v61 ? updateV61Resources(project, stage) : null;
        const resourceChecks = resources ? verifyV61ResourceOutput(project, stage, resources) : null;
        const after = inspectExport(stage), allowed = new Set([BUSINESS_BUNDLE, ...BRAND_FILES, ...(resources?.paths || [])]);
        if (v61) assert.ok(after.files.every(file => !/(?:^|\/)(?:solutions[^/]*|legacy-120\.json|asset-manifest\.json|.*\.(?:blend|glb|psd))$/i.test(file.path)),
            '开发解法、美术源文件或工具清单不能进入运行包');
        const beforeMap = new Map(before.files.map(file => [file.path, file])), afterMap = new Map(after.files.map(file => [file.path, file]));
        const changes = [];
        for (const file of before.files) assert.ok(afterMap.has(file.path), '原始文件丢失：' + file.path);
        for (const file of after.files) {
            const original = beforeMap.get(file.path);
            if (original?.sha256 === file.sha256) continue;
            assert.ok(allowed.has(file.path), '非目标文件发生改变：' + file.path);
            changes.push({ path: file.path, action: original ? 'modified' : 'added', beforeBytes: original?.bytes ?? 0,
                afterBytes: file.bytes, beforeSha256: original?.sha256 ?? null, afterSha256: file.sha256 });
        }
        const budget = auditBudget(after, maxTotal ?? (v61 ? 28 * 1024 * 1024 : BUDGET.totalBytes)), parsedScripts = [];
        for (const file of after.files.filter(file => file.path.endsWith('.js'))) {
            new Script(fs.readFileSync(join(stage, file.path), 'utf8'), { filename: file.path }); parsedScripts.push(file.path);
        }
        if (!v61) same(after.config, before.config, 'AppID、入口配置或分包声明发生改变');
        else {
            same(after.config.project, before.config.project, '微信项目身份配置改变');
            const normalized = JSON.parse(JSON.stringify(after.config));
            normalized.packs = normalized.packs.filter(item => !resources.bundles.includes(item.name));
            normalized.game.subpackages = normalized.game.subpackages.filter(item => !resources.bundles.includes(item.name));
            for (const key of ['projectBundles', 'subpackages'])
                normalized.settings.assets[key] = normalized.settings.assets[key].filter(name => !resources.bundles.includes(name));
            same(normalized, before.config, '新增登记资源包之外的引擎或项目配置发生改变');
        }
        same(sourceFingerprint(project), source, '处理期间源码已变化，未激活输出');
        same(pipelineIdentity(project, v61), pipeline, '处理期间构建工具或依赖锁发生改变');
        same(inspectExport(base).files, before.files, '处理期间原导出已变化，未激活输出');
        if (previous) {
            same(fs.readFileSync(reportFile), previous, '处理期间已有报告被其他程序改变');
            same(inspectExport(output).files, JSON.parse(previous).outputFiles, '处理期间已有输出被其他程序改变');
        } else assert.ok(!fs.existsSync(output) && !fs.existsSync(reportFile), '输出位置在处理期间已被占用');
        const report = {
            kind, version: v61 ? '6.1' : VERSION, result: 'passed-local-audit', generatedAt: new Date().toISOString(), engineVersion: '3.8.8',
            scope: v61 ? '基于已核实 Stage A 的 Creator 3.8.8 微信导出，编译当前 TypeScript 并派生 5 个已登记 JSON 数据包、当前清单登记的 UI 图集、11 角色资源；不是新 Creator 导出，不是微信运行或真机验收。' : '基于既有真实 Creator 3.8.8 微信八分包导出，仅替换当前 TypeScript 业务 bundle 和品牌首屏模板；不是新 Creator GUI 导出，不是微信运行或真机验收。',
            creatorInvoked: false, creatorGuiExportPerformed: false, wechatInvoked: false, wechatUploadVerified: false, deviceTested: false,
            source, pipeline, base: fingerprint(before.files), output: fingerprint(after.files),
            compile: { method: 'compileProject → Babel preset-env → Terser', modules: compiled.modules.length,
                beforeTranspileBytes: Buffer.byteLength(compiled.code), beforeMinifyBytes: Buffer.byteLength(transpiled), afterMinifyBytes: Buffer.byteLength(code),
                compiledSha256: digest(compiled.code), transpiledSha256: digest(transpiled), shippedSha256: digest(code),
                transpiler: { packages: toolchain.identity.transpilerDependencies, targets: TARGETS, modules: false,
                    bugfixes: true, loose: false, useBuiltIns: false, babelrc: false, configFile: false, compact: false,
                    include: ['transform-object-rest-spread', 'transform-async-generator-functions'] },
                minifier: { ...toolchain.identity, options: { compress: false, mangle: minifierOptions.mangle, propertyMangle: false,
                    comments: '@license|@preserve' } } },
            modules: compiled.modules.map(module => ({ path: 'assets/scripts/' + module.path,
                sourceSha256: digest(fs.readFileSync(join(project, 'assets/scripts', module.path))),
                metaSha256: module.uuid ? digest(fs.readFileSync(join(project, 'assets/scripts', module.path + '.meta'))) : null,
                compiledSha256: digest(module.code), exports: module.exports, uuid: module.uuid ?? null })),
            checks: { systemRegistrationGraphUnchangedByTranspiler: true, systemRegistrationGraphUnchangedByMinifier: true,
                graph, engine, bindings, ruleExecution, campaignExecution, syntax, resourceChecks, brandCache,
                javascriptParseCount: parsedScripts.length, parsedScripts, projectConfigurationUnchanged: true,
                serializedAssetsByteIdentical: !v61, engineAndAdaptersByteIdentical: true, eightSubpackageLayoutUnchanged: !v61 },
            resources,
            before: { main: before.main, totalBytes: before.totalBytes, subpackages: before.subpackages },
            after: { main: after.main, totalBytes: after.totalBytes, subpackages: after.subpackages },
            budget, changes, unchangedFiles: after.files.length - changes.length, outputFiles: after.files,
        };
        fs.writeFileSync(pendingReport, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
        if (previous) { fs.renameSync(output, backup); movedPrevious = true; }
        try {
            fs.renameSync(stage, output); activated = true;
            fs.renameSync(pendingReport, reportFile);
        } catch (error) {
            try {
                if (activated) { fs.renameSync(output, stage); activated = false; }
                if (movedPrevious) { fs.renameSync(backup, output); movedPrevious = false; }
            } catch (rollbackError) { preserveBackup = true; error.message += '\n回滚受阻；原副本保留在 ' + backup + '：' + rollbackError.message; }
            throw error;
        }
        return report;
    } finally {
        if (fs.existsSync(pendingReport)) fs.unlinkSync(pendingReport);
        if (!preserveBackup) fs.rmSync(temporary, { recursive: true, force: true });
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try {
        const { values } = parseArgs({ options: { project: { type: 'string' }, base: { type: 'string' },
            out: { type: 'string' }, report: { type: 'string' }, terser: { type: 'string' }, help: { type: 'boolean' } } });
        if (values.help) console.log('node tools/wechat/update-business-export.mjs --base <既有微信八分包目录> --out <独立新目录> [--project <game>] [--report <外部报告.json>] [--terser <固定5.44.1安装>]');
        else {
            const report = await updateBusinessExport({ projectDir: values.project, baseDir: values.base, outputDir: values.out,
                reportPath: values.report, terserModule: values.terser });
            console.log(JSON.stringify({ kind: report.kind, result: report.result, source: report.source,
                after: report.after, budget: report.budget, changes: report.changes,
                creatorInvoked: false, wechatInvoked: false }, null, 2));
        }
    } catch (error) { console.error(error.stack || error); process.exitCode = 1; }
}

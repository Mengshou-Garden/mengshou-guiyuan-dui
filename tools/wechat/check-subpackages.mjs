import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// Runs the export's real engine adapter and its real WeChat fsUtils module.
// Only wx filesystem/download APIs and the engine's public registration surface
// are controlled here. This is not a WeChat client or a rendering/device test.
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const json = path => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));

function localPath(root, path) {
    assert.equal(typeof path, 'string');
    assert.ok(!isAbsolute(path) && !path.includes('\\'), 'Unexpected absolute asset path');
    const absolute = resolve(root, path), delta = relative(root, absolute);
    assert.ok(delta && delta !== '..' && !delta.startsWith('..' + sep) && !isAbsolute(delta), 'Asset path escapes export');
    return absolute;
}

function captureBrowserify(code, context) {
    // Capture the actual functions, not a handwritten copy of the adapter.
    // The user's Creator 3.8.8 export has a standard Browserify bootstrap.
    const boundary = code.indexOf('}({');
    assert.ok(code.startsWith('!function ') && boundary > 0 && boundary < 1000,
        'Unsupported web-adapter bootstrap; inspect the actual export before changing this checker');
    vm.runInContext('globalThis.__capturedModules=(function(modules){return modules;})('
        + code.slice(boundary + 2), context, { filename: 'web-adapter.registration-only.js', timeout: 3000 });
    return context.__capturedModules;
}

function enginePreloader(root) {
    // Capture this export's actual minified Game method. Fail closed if a future
    // engine changes its shape; never substitute a handwritten implementation.
    const candidates = readdirSync(join(root, 'cocos-js')).filter(name => name.endsWith('.js')).flatMap(name => {
        const bytes = readFileSync(join(root, 'cocos-js', name)), code = bytes.toString('utf8');
        return [...code.matchAll(/\._loadProjectBundles=(function\(\)\{[\s\S]*?\}),[\w$]+\.run=function/g)]
            .map(match => ({ path: 'cocos-js/' + name, bytes, method: match[1] }));
    });
    assert.equal(candidates.length, 1, 'Expected exactly one actual engine _loadProjectBundles method');
    const { path, bytes, method } = candidates[0];
    const query = method.match(/([\w$]+)\(["']assets["'],["']preloadBundles["']\)/)?.[1];
    const manager = method.match(/([\w$]+)\.loadBundle\(/)?.[1];
    assert.ok(query && manager && query !== manager, 'Unsupported engine preload method dependencies');
    return { path, engineSha256: sha256(bytes), methodSha256: sha256(Buffer.from(method)),
        run(settings, loadBundle) {
            const queries = [];
            const context = vm.createContext({
                [query](category, key) { queries.push([category, key]); return settings[category]?.[key]; },
                [manager]: { loadBundle }, Promise,
            }, { codeGeneration: { strings: false, wasm: false } });
            const pending = vm.runInContext('(' + method + ')()', context,
                { filename: path + ':actual-_loadProjectBundles', timeout: 3000 });
            assert.deepEqual(queries, [['assets', 'preloadBundles']]);
            return pending;
        },
    };
}

function harness(root, settings, packs) {
    const downloaders = {}, parsers = {}, records = new Map(), evaluated = new Set();
    let registeringEntry, anonymousHelperWrapper;
    const loaded = new Set(), loads = [], reads = [], entryExecutions = [], progress = [];
    const flags = { failLoadOnce: null, badConfigOnce: null };
    const userFiles = new Map();
    const warnings = [];
    const projectFile = path => localPath(root, path);
    const failure = error => ({ errMsg: error.message });
    const fs = {
        readFile({ filePath, encoding, success, fail }) {
            reads.push(filePath);
            queueMicrotask(() => {
                try {
                    let data = readFileSync(projectFile(filePath));
                    if (filePath === flags.badConfigOnce) { flags.badConfigOnce = null; data = Buffer.from('{bad-json'); }
                    success({ data: encoding ? data.toString(encoding) : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) });
                } catch (error) { fail(failure(error)); }
            });
        },
        readFileSync(path, encoding) {
            assert.ok(path.startsWith('wxfile://usr/'), 'Unexpected synchronous package read');
            if (!userFiles.has(path)) throw Error('ENOENT controlled cache');
            return userFiles.get(path);
        },
        mkdirSync(path) { assert.ok(path.startsWith('wxfile://usr/')); },
        writeFileSync(path, data) { assert.ok(path.startsWith('wxfile://usr/')); userFiles.set(path, data); },
        rmdirSync(path) { assert.ok(path.startsWith('wxfile://usr/')); },
        access({ path, success, fail }) {
            try { readFileSync(projectFile(path)); success(); } catch (error) { fail(failure(error)); }
        },
    };
    class Cache {
        constructor(data = {}) { this._map = { ...data }; }
        has(key) { return Object.hasOwn(this._map, key); }
        get(key) { return this._map[key]; }
        add(key, value) { this._map[key] = value; }
        remove(key) { const value = this._map[key]; delete this._map[key]; return value; }
    }
    const cc = {
        internal: {}, AssetManager: { Cache },
        path: { basename },
        settings: { querySettings(category, key) { return settings[category]?.[key]; } },
        sys: { platform: 'WECHAT_GAME', Platform: { WECHAT_GAME: 'WECHAT_GAME', TAOBAO_MINI_GAME: 'TAOBAO_MINI_GAME',
            TAOBAO_CREATIVE_APP: 'TAOBAO_CREATIVE_APP', ALIPAY_MINI_GAME: 'ALIPAY_MINI_GAME' }, OS: { ANDROID: 'Android' } },
        assetManager: {
            downloader: { bundleVers: settings.assets.bundleVers || {}, remoteBundles: [], register(values) { Object.assign(downloaders, values); } },
            parser: { register(values) { Object.assign(parsers, values); } },
            presets: { scene: {} }, transformPipeline: { append() {} }, init() {},
        },
    };
    const context = vm.createContext({ cc, console: { warn(...args) { warnings.push(args.join(' ')); }, error(...args) { warnings.push(args.join(' ')); }, log() {} },
        window: {}, __globalAdapter: {}, Error,
        System: { register(id, dependencies, factory) {
            if (Array.isArray(id)) {
                assert.equal(registeringEntry, 'src/chunks/bundle.js', 'Unexpected anonymous System module');
                assert.equal(id.length, 0, 'Helper wrapper gained dependencies');
                assert.equal(anonymousHelperWrapper, undefined, 'Duplicate anonymous helper wrapper');
                assert.equal(typeof dependencies, 'function');
                anonymousHelperWrapper = dependencies;
                return;
            }
            assert.equal(typeof id, 'string');
            assert.ok(!records.has(id), 'Duplicate subpackage System module: ' + id);
            records.set(id, { dependencies, factory, exports: {}, entry: registeringEntry });
        } },
        require(path) { throw Error('Subpackage adapter unexpectedly used require: ' + path); },
    }, { codeGeneration: { strings: false, wasm: false } });
    context.wx = {
        env: { USER_DATA_PATH: 'wxfile://usr' }, getFileSystemManager() { return fs; },
        loadSubpackage({ name, success, fail }) {
            loads.push(name);
            let update;
            queueMicrotask(() => {
                if (flags.failLoadOnce === name) { flags.failLoadOnce = null; fail({ errMsg: 'controlled subpackage download failure' }); return; }
                const pack = packs.find(pack => pack.name === name);
                if (!pack) { fail({ errMsg: 'subpackage is not declared' }); return; }
                try {
                    if (!loaded.has(name)) {
                        const path = pack.root.replace(/\/$/, '') + '/game.js';
                        registeringEntry = path;
                        try { vm.runInContext(readFileSync(projectFile(path), 'utf8'), context, { filename: path, timeout: 3000 }); }
                        finally { registeringEntry = undefined; }
                        entryExecutions.push(path); loaded.add(name);
                    }
                    update?.({ progress: 100, totalBytesWritten: 1, totalBytesExpectedToWrite: 1 });
                    success();
                } catch (error) { fail(failure(error)); }
            });
            return { onProgressUpdate(callback) { update = callback; } };
        },
    };
    const webCode = readFileSync(join(root, 'web-adapter.js'), 'utf8');
    const modules = captureBrowserify(webCode, context);
    const candidates = Object.values(modules).filter(([factory]) => {
        const text = factory.toString();
        return text.includes("'loadSubpackage'") && text.includes("'getUserDataPath'") && text.includes("'readJsonSync'");
    });
    assert.equal(candidates.length, 1, 'Could not identify exactly one fsUtils module');
    const [factory, dependencies] = candidates[0];
    assert.equal(Object.keys(dependencies).length, 0, 'fsUtils gained dependencies; update the harness explicitly');
    const module = { exports: {} };
    factory(() => { throw Error('Unexpected fsUtils dependency'); }, module, module.exports);
    assert.equal(context.window.fsUtils, module.exports);
    vm.runInContext(readFileSync(join(root, 'engine-adapter.js'), 'utf8'), context,
        { filename: 'engine-adapter.js', timeout: 3000 });
    cc.assetManager.init({});
    assert.equal(typeof downloaders.bundle, 'function');

    function evaluate(id) {
        const record = records.get(id);
        assert.ok(record, 'Missing prerequisite module: ' + id);
        if (evaluated.has(id)) return record.exports;
        evaluated.add(id);
        const declaration = record.factory((key, value) => {
            if (typeof key === 'object') Object.assign(record.exports, key); else record.exports[key] = value;
        }, { id });
        record.dependencies.forEach((dependency, i) => declaration.setters?.[i]?.(evaluate(dependency)));
        declaration.execute?.();
        return record.exports;
    }
    function registeredGraph(id) {
        // main imports real engine classes and all game components. Check its
        // registration/dependency closure without pretending to execute gameplay.
        const helperPath = 'src/chunks/bundle.js';
        assert.ok(settings.scripting?.scriptPackages?.includes('project://' + helperPath),
            'Actual settings must preload the exported helper script package');
        if (!anonymousHelperWrapper) {
            registeringEntry = helperPath;
            try {
                vm.runInContext(readFileSync(join(root, helperPath), 'utf8'), context,
                    { filename: helperPath, timeout: 3000 });
                assert.equal(typeof anonymousHelperWrapper, 'function', 'Missing actual helper package wrapper');
                const declaration = anonymousHelperWrapper(() => {}, { id: 'project://' + helperPath });
                assert.equal(declaration.setters?.length ?? 0, 0);
                assert.equal(typeof declaration.execute, 'function');
                // The real anonymous wrapper registers its named helper module;
                // the helper and business module factories remain unexecuted.
                declaration.execute();
            } finally { registeringEntry = undefined; }
        }
        const imported = { exports: {} };
        vm.runInNewContext(readFileSync(join(root, 'src/import-map.js'), 'utf8'),
            { exports: imported.exports }, { filename: 'src/import-map.js', timeout: 3000 });
        const imports = imported.exports.default?.imports;
        assert.ok(imports && typeof imports.cc === 'string', 'Actual import map must map cc');
        const engine = resolve(root, 'src', imports.cc), delta = relative(root, engine);
        assert.ok(delta && delta !== '..' && !delta.startsWith('..' + sep) && !isAbsolute(delta), 'cc import escapes export');
        assert.ok(readFileSync(engine).length, 'cc import has no actual exported script');
        const visited = new Set(), external = new Set();
        function visit(moduleId) {
            if (moduleId === 'cc') { external.add(moduleId); return; }
            if (visited.has(moduleId)) return;
            const record = records.get(moduleId);
            assert.ok(record, 'Unresolved registered main dependency: ' + moduleId);
            visited.add(moduleId);
            for (const dependency of record.dependencies) {
                visit(dependency.startsWith('.') ? new URL(dependency, moduleId).href : dependency);
            }
        }
        visit(id);
        assert.ok(visited.size > 1, 'Main prerequisite does not reference its game modules');
        const entry = records.get(id).entry;
        assert.equal(entry, 'subpackages/main/game.js');
        const mainRecords = [...records.values()].filter(record => record.entry === entry);
        const mainVisited = [...visited].filter(key => records.get(key).entry === entry);
        assert.equal(mainVisited.length, mainRecords.length, 'Main entry contains modules outside the checked prerequisite closure');
        assert.ok([...visited].every(key => [entry, helperPath].includes(records.get(key).entry)), 'Main graph crosses an unchecked bundle');
        return { modulesRegistered: mainRecords.length, modulesInDependencyGraph: visited.size, external: [...external],
            helperScript: helperPath, helperScriptSha256: sha256(readFileSync(join(root, helperPath))) };
    }
    function load(name, options = {}) {
        return new Promise(resolveResult => {
            let count = 0;
            downloaders.bundle(name, { ...options, onFileProgress(value) { progress.push({ name, value }); } }, (error, value) => {
                count++;
                resolveResult({ error: error?.message || null, value, callbackCount: () => count });
            });
        });
    }
    return { load, evaluate, registeredGraph, flags, loads, reads, entryExecutions, progress, warnings, loaded, evaluated };
}

export async function checkSubpackages(directory) {
    const root = resolve(directory), game = json(join(root, 'game.json')), settings = json(join(root, 'src/settings.json'));
    assert.ok(!(game.subpackages && game.subPackages), 'Conflicting subpackage keys');
    const packs = game.subpackages || game.subPackages || [];
    assert.ok(packs.length, 'No subpackages were declared');
    assert.equal(new Set(packs.map(pack => pack.name)).size, packs.length, 'Duplicate subpackage names');
    assert.deepEqual(packs.map(pack => pack.name).sort(), [...(settings.assets.subpackages || [])].sort());
    for (const pack of packs) {
        assert.equal(pack.root.replace(/\/$/, ''), 'subpackages/' + pack.name, 'Root differs from the actual adapter lookup');
        assert.equal(settings.assets.bundleVers?.[pack.name], undefined, 'Versioned config lookup needs an explicit checker update');
        assert.equal(json(join(root, pack.root, 'config.json')).name, pack.name);
        readFileSync(join(root, pack.root, 'game.js'));
    }
    const checks = [{ name: 'WeChat and engine declarations match real entry/config files', passed: true }];
    for (const pack of packs) {
        const h = harness(root, settings, packs), result = await h.load(pack.name);
        assert.equal(result.error, null);
        assert.equal(result.callbackCount(), 1);
        assert.equal(result.value.name, pack.name);
        assert.equal(result.value.base, 'subpackages/' + pack.name + '/');
        assert.deepEqual(h.loads, [pack.name]);
        assert.deepEqual(h.reads, ['subpackages/' + pack.name + '/config.json']);
        assert.deepEqual(h.entryExecutions, ['subpackages/' + pack.name + '/game.js']);
        assert.equal(h.progress.length, 1);
        if (pack.name === 'main') {
            const graph = h.registeredGraph('virtual:///prerequisite-imports/main');
            checks.push({ name: 'Actual adapter, fsUtils and main entry registration/dependency closure', passed: true,
                ...graph, gameModuleExecution: false });
        } else {
            h.evaluate('virtual:///prerequisite-imports/' + pack.name);
            checks.push({ name: 'Actual adapter, fsUtils and entry: ' + pack.name, passed: true, modulesExecuted: h.evaluated.size });
        }
    }
    let preloadEvidence;
    if (packs.some(pack => pack.name === 'main')) {
        const preloadNames = settings.assets.preloadBundles?.map(entry => entry.bundle);
        assert.ok(preloadNames?.includes('resources') && preloadNames.includes('main'),
            'resources and main must remain actual engine preload bundles');
        assert.ok(preloadNames.every(name => packs.some(pack => pack.name === name)),
            'Preload adapter test requires declared local subpackages');
        const actual = enginePreloader(root);
        preloadEvidence = { path: actual.path, engineSha256: actual.engineSha256, methodSha256: actual.methodSha256 };
        {
            const h = harness(root, settings, packs), calls = [], outcomes = [];
            await actual.run(settings, (name, options, callback) => {
                calls.push(name);
                h.load(name, options).then(result => {
                    outcomes.push(result);
                    callback(result.error ? new Error(result.error) : null);
                });
            });
            assert.deepEqual(calls, preloadNames);
            assert.deepEqual(h.loads, preloadNames);
            assert.equal(outcomes.length, preloadNames.length, 'Engine preload resolved before all callbacks');
            assert.ok(outcomes.every(result => result.error === null));
            h.registeredGraph('virtual:///prerequisite-imports/main');
            checks.push({ name: 'Actual engine preload method awaits resources and main through actual adapter', passed: true,
                bundles: preloadNames, reads: h.reads });
        }
        {
            const h = harness(root, settings, packs);
            h.flags.failLoadOnce = 'main';
            await assert.rejects(actual.run(settings, (name, options, callback) => {
                h.load(name, options).then(result => callback(result.error ? new Error(result.error) : null));
            }), /controlled subpackage download failure/);
            assert.ok(!h.entryExecutions.includes('subpackages/main/game.js'));
            checks.push({ name: 'Actual engine preload rejects failed main subpackage download', passed: true });
        }
    }
    {
        const h = harness(root, settings, packs), results = await Promise.all(packs.map(pack => h.load(pack.name)));
        results.forEach((result, i) => {
            assert.equal(result.error, null); assert.equal(result.callbackCount(), 1);
            assert.equal(result.value.name, packs[i].name);
            assert.equal(result.value.base, 'subpackages/' + packs[i].name + '/');
        });
        checks.push({ name: 'Concurrent loads retain each bundle name and base', passed: true });
    }
    {
        const h = harness(root, settings, packs), name = packs[0].name;
        h.flags.failLoadOnce = name;
        const failed = await h.load(name);
        assert.match(failed.error, /controlled subpackage download failure/);
        assert.equal(failed.callbackCount(), 1); assert.equal(h.reads.length, 0); assert.equal(h.entryExecutions.length, 0);
        const retry = await h.load(name);
        assert.equal(retry.error, null); assert.equal(retry.value.name, name); assert.equal(retry.callbackCount(), 1);
        checks.push({ name: 'Download failure propagates without reading assets; retry succeeds', passed: true });
    }
    {
        const h = harness(root, settings, packs), name = packs[0].name;
        h.flags.badConfigOnce = 'subpackages/' + name + '/config.json';
        const failed = await h.load(name);
        assert.ok(failed.error); assert.equal(failed.callbackCount(), 1);
        const retry = await h.load(name);
        assert.equal(retry.error, null); assert.equal(retry.value.name, name);
        assert.equal(h.entryExecutions.length, 1, 'Platform cached entry should not register duplicate modules');
        checks.push({ name: 'Malformed config fails; retry reads a valid config without duplicate entry', passed: true });
    }
    return { result: 'passed', checker: 'actual-export-adapter-controlled-wx',
        scope: 'Real engine-adapter.js, web-adapter fsUtils, and (when main is a subpackage) the actual exported engine preload method; controlled wx/filesystem/public cc interfaces. main game modules are checked for registration/dependency closure, not executed as gameplay. Not a WeChat client, GPU or phone test.',
        engineVersion: settings.CocosEngine, subpackages: packs.map(pack => pack.name),
        ...(preloadEvidence ? { actualEnginePreload: preloadEvidence } : {}),
        engineAdapterSha256: sha256(readFileSync(join(root, 'engine-adapter.js'))),
        webAdapterSha256: sha256(readFileSync(join(root, 'web-adapter.js'))),
        passed: checks.length, failed: 0, checks };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [directory, option, reportPath] = process.argv.slice(2);
    assert.ok(directory && (!option || option === '--report'), 'Usage: node check-subpackages.mjs <wechatgame> [--report report.json]');
    try {
        const report = await checkSubpackages(directory);
        const output = JSON.stringify(report, null, 2) + '\n';
        if (reportPath) { mkdirSync(dirname(resolve(reportPath)), { recursive: true }); writeFileSync(reportPath, output); }
        console.log(output.trimEnd());
    } catch (error) { console.error(error.stack || error); process.exitCode = 1; }
}

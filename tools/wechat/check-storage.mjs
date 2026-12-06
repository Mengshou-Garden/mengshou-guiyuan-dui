import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

let bundle, adapter, helpers, reportPath, original = false;
for (let i = 2; i < process.argv.length; i++) {
    const key = process.argv[i];
    if (key === '--bundle') bundle = resolve(process.argv[++i]);
    else if (key === '--adapter') adapter = resolve(process.argv[++i]);
    else if (key === '--helpers') helpers = resolve(process.argv[++i]);
    else if (key === '--report') reportPath = resolve(process.argv[++i]);
    else if (key === '--expect-original') original = true;
    else throw Error('Usage: --bundle assets/main/index.js --adapter web-adapter.js --helpers src/chunks/bundle.js [--report report.json] [--expect-original]');
}
assert.ok(bundle && adapter && helpers);
const mainText = readFileSync(bundle, 'utf8'), adapterText = readFileSync(adapter, 'utf8'), helpersText = readFileSync(helpers, 'utf8');
const sha = value => createHash('sha256').update(value).digest('hex');
const NOW = Date.UTC(2026, 10, 22);
const KEYS = { v4: 'mengshou.world.v4', v3: 'mengshou.world.v1', park: 'mengshou.park.v1' };

function runtime(initial = {}) {
    const map = new Map(Object.entries(initial)), writes = [];
    const faults = { valueRead: false, inventory: false, write: false, badInventory: false };
    const wx = {
        getStorageSync(key) { if (faults.valueRead) throw Error('value read failed'); return map.has(key) ? map.get(key) : ''; },
        getStorageInfoSync() { if (faults.inventory) throw Error('inventory failed'); return { keys: faults.badInventory ? null : Array.from(map.keys()) }; },
        setStorageSync(key, value) { if (faults.write) throw Error('quota exceeded'); map.set(key, value); writes.push(key); },
        removeStorageSync() { throw Error('unexpected remove'); }, clearStorageSync() { throw Error('unexpected clear'); },
    };
    const registrations = new Map(), instances = new Map();
    const context = vm.createContext({ wx, System: { register(name, dependencies, declare) {
        if (typeof name !== 'string') { assert.equal(name.length, 0); dependencies(() => {}, {}).execute(); return; }
        assert.ok(!registrations.has(name), 'duplicate module'); registrations.set(name, { dependencies, declare });
    } } });
    // Extract the unchanged Browserify localStorage module wrapper from the user's
    // real adapter, then execute it with only the wx API calls as test boundaries.
    const match = adapterText.match(/0x1c:\[(function\(a,b,c\)\{[\s\S]*?\}),\{\}\],0x1d:\[/);
    assert.ok(match, 'The actual adapter localStorage module signature changed');
    const adapterFactory = vm.runInContext('(' + match[1] + ')', context, { timeout: 3000 });
    const adapterExports = {};
    adapterFactory(undefined, { exports: adapterExports }, adapterExports);
    const io = adapterExports.default;
    vm.runInContext(helpersText, context, { filename: 'src/chunks/bundle.js', timeout: 3000 });
    vm.runInContext(mainText, context, { filename: 'assets/main/index.js', timeout: 3000 });
    const cc = { cclegacy: { _RF: { push() {}, pop() {} } }, sys: { localStorage: io } };
    function load(id) {
        if (id === 'cc') return cc;
        if (instances.has(id)) return instances.get(id);
        const definition = registrations.get(id); assert.ok(definition, 'Missing actual module: ' + id);
        const result = {}; instances.set(id, result);
        const declaration = definition.declare((name, value) => typeof name === 'object'
            ? Object.assign(result, name) : (result[name] = value));
        definition.dependencies.forEach((name, i) => declaration.setters[i](load(name.startsWith('.') ? new URL(name, id).href : name)));
        declaration.execute(); return result;
    }
    return { io, map, writes, faults,
        v4: load('chunks:///_virtual/WorldV4Storage.ts'), core: load('chunks:///_virtual/WorldV4Core.ts'),
        v3: load('chunks:///_virtual/WorldStorage.ts'), old: load('chunks:///_virtual/WorldCore.ts'),
        park: load('chunks:///_virtual/ParkSave.ts'),
    };
}
const checks = original ? [
    ['original adapter plus actual V4 module reproduces first-launch corrupt notice', () => {
        const h = runtime(), manager = new h.v4.WorldV4Storage(h.io), result = manager.load(NOW);
        assert.equal(h.io.getItem(KEYS.v4), ''); assert.equal(h.map.has(KEYS.v4), false);
        assert.equal(result.status, 'corrupt'); assert.match(result.message, /存档校验未通过/);
        assert.equal(manager.save(result.state).ok, false); assert.equal(h.writes.length, 0);
    }],
    ['original actual ParkSave incorrectly treats a stored-empty slot as a new save', () => {
        const h = runtime({ [KEYS.park]: '' }), state = h.park.loadPark([]);
        assert.equal(h.park.storageNotice(state), ''); assert.equal(h.park.storePark(state), true);
        assert.notEqual(h.map.get(KEYS.park), '');
    }],
] : [
    ['actual adapter distinguishes absent from genuinely stored empty keys', () => {
        const h = runtime({ empty: '', damaged: '{bad' });
        assert.equal(h.io.getItem('missing'), null); assert.equal(h.io.getItem('empty'), '');
        assert.equal(h.io.getItem('damaged'), '{bad'); assert.equal(h.writes.length, 0);
    }],
    ['actual V4 compiled module first-launch saves and reloads its own state', () => {
        const h = runtime(), manager = new h.v4.WorldV4Storage(h.io), result = manager.load(NOW);
        assert.equal(result.status, 'ready'); assert.equal(result.message, '');
        result.state.cameraLocked = false; result.state.hudCollapsed = true;
        assert.equal(manager.save(result.state).ok, true);
        const restored = new h.v4.WorldV4Storage(h.io).load(NOW);
        assert.equal(restored.status, 'ready'); assert.equal(restored.state.coins, result.state.coins);
        assert.equal(restored.state.cameraLocked, false); assert.equal(restored.state.hudCollapsed, true);
    }],
    ['actual original-world module supports first-launch save and reload', () => {
        const h = runtime(), manager = new h.v3.WorldStorage(h.io), result = manager.load();
        assert.equal(result.status, 'ready'); assert.equal(manager.save(result.state).ok, true);
        assert.equal(new h.v3.WorldStorage(h.io).load().status, 'ready');
    }],
    ['actual ParkSave module supports first-launch save and reload', () => {
        const h = runtime(), state = h.park.loadPark([]); state.musicOn = false;
        assert.equal(h.park.storageNotice(state), ''); assert.equal(h.park.storePark(state), true);
        const restored = h.park.loadPark([]); assert.equal(restored.musicOn, false);
        assert.equal(h.park.storageNotice(restored), '');
    }],
    ['actual V4 and original-world modules preserve genuinely stored-empty slots', () => {
        const h = runtime({ [KEYS.v4]: '', [KEYS.v3]: '' });
        for (const manager of [new h.v4.WorldV4Storage(h.io), new h.v3.WorldStorage(h.io)]) {
            const result = manager.load(NOW); assert.equal(result.status, 'corrupt');
            assert.equal(manager.save(result.state).ok, false);
        }
        assert.equal(h.writes.length, 0); assert.equal(h.map.get(KEYS.v4), ''); assert.equal(h.map.get(KEYS.v3), '');
    }],
    ['actual ParkSave module preserves stored-empty slots on load and direct write', () => {
        const h = runtime({ [KEYS.park]: '' }), state = h.park.loadPark([]);
        assert.match(h.park.storageNotice(state), /原存档无法读取/); assert.equal(h.park.storePark(state), false);
        assert.equal(h.park.storePark({ ...state }), false); assert.equal(h.map.get(KEYS.park), '');
        assert.equal(h.writes.length, 0);
    }],
    ['actual V4 preserves malformed and future saves without writes', () => {
        for (const raw of ['{bad', 'null', '{"version":5}']) {
            const h = runtime({ [KEYS.v4]: raw }), manager = new h.v4.WorldV4Storage(h.io), result = manager.load(NOW);
            assert.ok(['corrupt', 'unsupported'].includes(result.status)); assert.equal(manager.save(result.state).ok, false);
            assert.equal(h.map.get(KEYS.v4), raw); assert.equal(h.writes.length, 0);
        }
    }],
    ['actual legacy-world and ParkSave malformed values remain protected', () => {
        const h = runtime({ [KEYS.v3]: '{broken', [KEYS.park]: '{broken' });
        const manager = new h.v3.WorldStorage(h.io), result = manager.load();
        assert.equal(result.status, 'corrupt'); assert.equal(manager.save(result.state).ok, false);
        const park = h.park.loadPark([]); assert.equal(h.park.storePark(park), false);
        assert.equal(h.map.get(KEYS.v3), '{broken'); assert.equal(h.map.get(KEYS.park), '{broken');
        assert.equal(h.writes.length, 0);
    }],
    ['actual V3 migration retains original bytes and creates absent backup keys', () => {
        const h = runtime(), old = h.old.createWorldState(); old.coins = 321; old.parts = 45;
        const raw = JSON.stringify(old, null, 2), parkRaw = '{"original":"玩家旧档"}';
        h.map.set(KEYS.v3, raw); h.map.set(KEYS.park, parkRaw);
        const manager = new h.v4.WorldV4Storage(h.io), result = manager.load(NOW);
        assert.equal(result.status, 'ready'); assert.equal(result.migrated, true); assert.equal(result.state.coins, 321);
        assert.equal(manager.save(result.state).ok, true);
        assert.equal(h.map.get(KEYS.v3), raw); assert.equal(h.map.get(KEYS.park), parkRaw);
        assert.equal(h.map.get(h.v4.WORLD_V4_BACKUP_V3_KEY), raw);
        assert.equal(h.map.get(h.v4.WORLD_V4_BACKUP_PARK_KEY), parkRaw);
        assert.ok(!h.writes.includes(KEYS.v3) && !h.writes.includes(KEYS.park));
    }],
    ['actual V4 does not erase empty legacy data to bypass migration', () => {
        const h = runtime({ [KEYS.v3]: '' }), manager = new h.v4.WorldV4Storage(h.io), result = manager.load(NOW);
        assert.equal(result.status, 'migration-blocked'); assert.equal(manager.save(result.state).ok, false);
        assert.equal(h.map.get(KEYS.v3), ''); assert.equal(h.writes.length, 0);
    }],
    ['actual adapter inventory failure blocks all three persistence entry points', () => {
        const h = runtime(); h.faults.inventory = true;
        for (const manager of [new h.v4.WorldV4Storage(h.io), new h.v3.WorldStorage(h.io)]) {
            const result = manager.load(NOW); assert.equal(result.status, 'read-failed');
            assert.equal(manager.save(result.state).ok, false);
        }
        const state = h.park.loadPark([]); assert.match(h.park.storageNotice(state), /暂时无法读取/);
        assert.equal(h.park.storePark(state), false); assert.equal(h.writes.length, 0);
    }],
    ['actual adapter malformed inventory fails closed, including ParkSave recovery', () => {
        const h = runtime({ [KEYS.park]: '' }); h.faults.badInventory = true;
        const state = h.park.loadPark([]); assert.match(h.park.storageNotice(state), /暂时无法读取/);
        assert.equal(h.park.storePark(state), false); h.faults.badInventory = false;
        assert.equal(h.park.storePark(state), false); assert.match(h.park.storageNotice(state), /原存档无法读取/);
        assert.equal(h.map.get(KEYS.park), ''); assert.equal(h.writes.length, 0);
    }],
    ['actual V4 protects a save discovered after an uncertain first read', () => {
        const h = runtime(); h.faults.inventory = true;
        const manager = new h.v4.WorldV4Storage(h.io), result = manager.load(NOW);
        assert.equal(result.status, 'read-failed'); h.faults.inventory = false;
        const raw = JSON.stringify(h.core.createV4State(NOW)); h.map.set(KEYS.v4, raw);
        assert.equal(manager.save(result.state).status, 'conflict'); assert.equal(h.map.get(KEYS.v4), raw);
        assert.equal(h.writes.length, 0);
    }],
    ['actual V4 quota error can retry without losing current state', () => {
        const h = runtime(), manager = new h.v4.WorldV4Storage(h.io), result = manager.load(NOW);
        h.faults.write = true; assert.equal(manager.save(result.state).status, 'write-failed');
        h.faults.write = false; assert.equal(manager.save(result.state).ok, true);
        assert.equal(new h.v4.WorldV4Storage(h.io).load(NOW).status, 'ready');
    }],
    ['actual V4 stale session cannot overwrite newer data', () => {
        const h = runtime(), first = new h.v4.WorldV4Storage(h.io), a = first.load(NOW);
        assert.equal(first.save(a.state).ok, true);
        const second = new h.v4.WorldV4Storage(h.io), b = second.load(NOW);
        a.state.cameraLocked = false; assert.equal(first.save(a.state).ok, true); const raw = h.map.get(KEYS.v4);
        assert.equal(second.save(b.state).status, 'conflict'); assert.equal(h.map.get(KEYS.v4), raw);
    }],
];
const report = { kind: 'actual-creator-wechat-storage-regression', originalReproduction: original,
    scope: '实际用户 Creator 导出业务模块与 web-adapter 存储模块；wx API 使用受控边界，非微信开发者工具或手机验收。',
    bundleSha256: sha(mainText), adapterSha256: sha(adapterText), helpersSha256: sha(helpersText), passed: 0, failed: 0, checks: [] };
for (const [name, run] of checks) {
    try { run(); report.passed++; report.checks.push({ name, passed: true }); console.log('PASS ' + name); }
    catch (error) { report.failed++; report.checks.push({ name, passed: false, error: { name: error.name, message: error.message, stack: error.stack } }); console.error('FAIL ' + name + ': ' + error.message); }
}
console.log(JSON.stringify({ passed: report.passed, failed: report.failed }));
if (reportPath) { mkdirSync(dirname(reportPath), { recursive: true }); writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n'); }
if (report.failed) process.exitCode = 1;

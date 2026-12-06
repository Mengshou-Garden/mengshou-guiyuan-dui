import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
const core = new URL('../../assets/scripts/gameplay/core/', import.meta.url).href;
const hook = registerHooks({ resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(core) && specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) return next(specifier + '.ts', context);
    return next(specifier, context);
} });
const { rescueRules } = await import(core + 'rules.ts');
const { contentHash } = await import(core + 'contentHash.ts');
const { searchRoute, createRouteSearch, findRoute, clearHintCache, hintCacheSize } = await import(core + 'hint.ts');
hook.deregister();
const missions = JSON.parse(readFileSync(new URL('../../levels/legacy-120.json', import.meta.url), 'utf8'));
function replay(level, initial, route) {
    let state = initial;
    for (const command of route) { const result = rescueRules.step(level, state, command); assert.equal(result.ok, true); state = result.state; }
    return state;
}

test('运行时 SHA-256 与标准算法一致：空文本、中文、代理对、坏代理及长消息', () => {
    for (const value of ['', 'abc', '萌兽归园队🦒🐧', '\ud800X\udc00', 'abc'.repeat(1000), JSON.stringify(missions[119].level)]) {
        assert.equal(contentHash(value), createHash('sha256').update(value).digest('hex'));
    }
});

test('2000预算包含初态，预算用完返回 unknown 类型，不得当无解或可领广告提示', () => {
    const level = missions[119].level, state = rescueRules.initial(level);
    for (const maxNodes of [1, 2, 3]) {
        const result = searchRoute(level, state, { maxNodes, useCache: false });
        assert.equal(result.status, 'budget-exceeded'); assert.equal(result.visited, maxNodes);
        assert.equal(result.route, undefined);
    }
    const solved = searchRoute(level, state, { useCache: false });
    assert.equal(solved.status, 'solved'); assert.ok(solved.visited <= 2000);
    assert.equal(replay(level, state, solved.route).status, 'won');
});

test('每帧推进与同步搜索的最短提示完全相同，结束后反复读取幂等', () => {
    const level = missions[119].level, state = rescueRules.initial(level);
    const sync = searchRoute(level, state, { useCache: false });
    const task = createRouteSearch(level, state, { useCache: false });
    let result = task.result, slices = 0;
    while (!result) { result = task.advance(1); slices++; assert.ok(slices <= 2000); }
    assert.ok(slices > 1); assert.deepEqual(result, sync); assert.equal(task.advance(1), result);
    assert.equal(task.result, result);
});

test('默认预算在真实超过2000状态的大分支题停止，保留 unknown 而不误判无解', () => {
    const vehicles = Array.from({ length: 20 }, (_, i) => ({ id: 'v' + i, capacity: 1, facilities: [], start: 's' + i }));
    const animals = vehicles.map((_, i) => ({ id: 'r' + i, species: 'rabbit', seats: 1, requiredFacilities: [] }));
    const level = { id: 'budget-proof', ruleVersion: 'p0.1', animals, vehicles,
        queue: animals.map(a => a.id), goals: animals.map(a => a.id),
        nodes: [...vehicles.map(v => v.start), 'stop', 'exit'], stops: ['stop'], exit: 'exit',
        roads: [...vehicles.map(v => ({ from: v.start, to: 'stop' })), { from: 'stop', to: 'exit' }] };
    const state = rescueRules.initial(level);
    const result = searchRoute(level, state, { useCache: false });
    assert.equal(result.status, 'budget-exceeded'); assert.equal(result.visited, 2000);
    // 一条显式20步见证证明本题可解，预算返回不能解释成无解。
    assert.equal(replay(level, state, vehicles.map(v => ({ type: 'selectVehicle', vehicle: v.id }))).status, 'won');
});

test('LRU只缓存已证明结果；同ID内容更新与规则版本更新不能命中旧解', () => {
    clearHintCache();
    const level = structuredClone(missions[2].level), state = rescueRules.initial(level);
    const first = searchRoute(level, state); assert.equal(first.status, 'solved'); assert.equal(hintCacheSize(), 1);
    const same = searchRoute(level, state, { maxNodes: 1 });
    assert.equal(same.status, 'solved'); assert.equal(same.cached, true); assert.equal(same.visited, 0);
    const changed = structuredClone(level); changed.animals[0].requiredFacilities = ['unavailable'];
    const changedResult = searchRoute(changed, rescueRules.initial(changed));
    assert.equal(changedResult.status, 'unsolvable'); assert.equal(changedResult.cached, undefined);
    const version = structuredClone(level); version.ruleVersion = 'p0.2';
    const versionResult = searchRoute(version, rescueRules.initial(version));
    assert.equal(versionResult.status, 'solved'); assert.equal(versionResult.cached, undefined);
    const mismatched = searchRoute(changed, rescueRules.initial(changed), { contentHash: contentHash(JSON.stringify(level)) });
    assert.equal(mismatched.status, 'invalid'); assert.equal(mismatched.route, undefined);
    clearHintCache();
    searchRoute(missions[119].level, rescueRules.initial(missions[119].level), { maxNodes: 1 });
    assert.equal(hintCacheSize(), 0);
});

test('LRU最多128条，结果与命令不可由调用者改坏，最老访问记录淘汰', () => {
    clearHintCache();
    const make = n => ({ ...missions[0].level, id: 'cache-' + n });
    for (let i = 0; i < 129; i++) { const level = make(i); const result = searchRoute(level, rescueRules.initial(level)); assert.equal(result.status, 'solved'); }
    assert.equal(hintCacheSize(), 128);
    const oldest = make(0), recent = make(128);
    assert.equal(searchRoute(recent, rescueRules.initial(recent)).cached, true);
    const result = searchRoute(oldest, rescueRules.initial(oldest)); assert.equal(result.cached, undefined);
    assert.throws(() => result.route.push({ type: 'selectVehicle', vehicle: 'broken' }));
    assert.throws(() => { result.route[0].vehicle = 'broken'; });
    assert.equal(hintCacheSize(), 128);
});

test('终局空提示不误作有步骤提示，畸形快照/取消任务不给可用路线', () => {
    const level = missions[119].level, state = rescueRules.initial(level);
    const solved = searchRoute(level, state, { useCache: false });
    const won = replay(level, state, solved.route);
    assert.deepEqual(searchRoute(level, won, { useCache: false }).route, []);
    for (const invalidState of [null, { ...state, queue: ['unknown'] }, { ...state, vehicles: [] }, { ...state, arrived: ['unknown'] }, { ...state, status: 'stuck' }]) {
        assert.equal(searchRoute(level, invalidState).status, 'invalid');
    }
    const task = createRouteSearch(level, state, { useCache: false }); task.cancel();
    assert.equal(task.result.status, 'invalid'); assert.equal(task.advance().route, undefined);
});

test('旧120全量预算2000内可解且不改变离线最短路', () => {
    for (const { level } of missions) {
        const state = rescueRules.initial(level), result = searchRoute(level, state, { useCache: false });
        assert.equal(result.status, 'solved', level.id); assert.ok(result.visited <= 2000);
        assert.equal(result.route.length, findRoute(level, state).length, level.id);
        assert.equal(replay(level, state, result.route).status, 'won');
    }
});

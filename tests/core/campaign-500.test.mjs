import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { validateCampaign, verifyCampaign, campaignTopologyKey } from '../../tools/solver/quality-500.mjs';
import { LEGACY_CONTENT_HASH, LEGACY_RAW_HASH } from '../../tools/solver/campaign-500-config.mjs';
const core = new URL('../../assets/scripts/gameplay/core/', import.meta.url).href;
const hook = registerHooks({ resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(core) && specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) return next(specifier + '.ts', context);
    return next(specifier, context);
} });
const { rescueRules } = await import(core + 'rules.ts');
const { searchRoute } = await import(core + 'hint.ts');
const { readProgress, freshProgress, completeMission, progressMetadata } = await import(core + 'progression.ts');
const { CAMPAIGN_ENTRIES, CAMPAIGN_GROUPS, CAMPAIGN_CONTENT_HASH } = await import(core + 'CampaignManifest.ts');
hook.deregister();
const file = path => new URL('../../' + path, import.meta.url);
const hash = text => createHash('sha256').update(text).digest('hex');
const missions = JSON.parse(readFileSync(file('levels/campaign-500.json'), 'utf8'));
const reports = JSON.parse(readFileSync(file('levels/solutions-500.json'), 'utf8'));

test('500正式关卡与5×100分包无缺漏，旧120原始字节/对象字段/车辆顺序冻结', () => {
    const legacyRaw = readFileSync(file('levels/legacy-120.json'), 'utf8');
    assert.equal(hash(legacyRaw), LEGACY_RAW_HASH); assert.equal(hash(JSON.stringify(missions.slice(0, 120))), LEGACY_CONTENT_HASH);
    assert.deepEqual(missions.slice(0, 120), JSON.parse(legacyRaw));
    assert.equal(missions.length, 500); assert.equal(CAMPAIGN_ENTRIES.length, 500); assert.equal(CAMPAIGN_GROUPS.length, 5);
    assert.equal(CAMPAIGN_CONTENT_HASH, hash(JSON.stringify(missions)));
    for (const [i, group] of CAMPAIGN_GROUPS.entries()) {
        assert.equal(group.start, i * 100); assert.equal(group.end, (i + 1) * 100); assert.equal(group.count, 100);
        const raw = readFileSync(file(`levels/runtime-packs/${group.id}/missions.json`), 'utf8');
        assert.equal(hash(raw), group.contentHash); assert.deepEqual(JSON.parse(raw), missions.slice(group.start, group.end));
        assert.ok(!raw.includes('shortestSteps') && !raw.includes('solution'), '运行时数据包不能包含解法');
    }
    for (const [i, entry] of CAMPAIGN_ENTRIES.entries()) {
        const { level } = missions[i];
        assert.equal(entry.index, i); assert.equal(entry.id, level.id); assert.equal(entry.chapter, Math.floor(i / 20) + 1);
        assert.equal(entry.group, CAMPAIGN_GROUPS[Math.floor(i / 100)].id); assert.equal(entry.assetKey, 'missions');
        assert.equal(entry.contentHash, hash(JSON.stringify(level))); assert.equal(entry.optimalSteps, reports[i].shortestSteps);
        assert.equal(entry.maxMoves, level.queue.length); assert.deepEqual(entry.vehicleIds, level.vehicles.map(v => v.id));
        const bySpecies = {}; const byId = new Map(level.animals.map(a => [a.id, a]));
        for (const id of level.goals) { const species = byId.get(id).species; bySpecies[species] = (bySpecies[species] ?? 0) + 1; }
        assert.deepEqual({ ...entry.collection }, bySpecies);
    }
});

test('500装载同构/决策树/选择树、双设施实际承载及闸门逐个反事实作用全部通过', () => {
    const keys = validateCampaign(missions);
    assert.equal(new Set(keys.map(key => key.loading)).size, 500);
    const chapters = verifyCampaign(missions, reports, rescueRules);
    assert.equal(chapters.length, 25); assert.ok(chapters.every(chapter => chapter.levels === 20));
    assert.equal(new Set(reports.map(report => report.decisionShape)).size, 500);
    // 第一、二关原教学中的一个既有同构例外保持；新增380项严格不重复。
    assert.equal(new Set(reports.map(report => report.choiceShape)).size, 499);
});

test('500关全量可达状态独立最短距离与2000节点提示核对，逐条提示回放到胜局', t => {
    const totals = { levels: 500, states: 0, solvable: 0, activeUnsolvable: 0, stuck: 0, shortestSteps: 0, maxHintNodes: 0 };
    for (const [index, { level }] of missions.entries()) {
        const distances = new Map(), visiting = new Set();
        function visit(state) {
            const key = JSON.stringify(state); if (distances.has(key)) return distances.get(key);
            assert.ok(!visiting.has(key), level.id + ' 成功操作出现环'); visiting.add(key);
            let distance = state.status === 'won' ? 0 : Infinity, legal = 0;
            for (const car of level.vehicles) {
                const result = rescueRules.step(level, state, { type: 'selectVehicle', vehicle: car.id });
                if (!result.ok) continue;
                legal++; assert.ok(result.state.queue.length < state.queue.length);
                distance = Math.min(distance, 1 + visit(result.state));
            }
            assert.equal(legal > 0, state.status === 'playing', level.id);
            const result = searchRoute(level, state, { useCache: false, contentHash: CAMPAIGN_ENTRIES[index].contentHash });
            assert.equal(JSON.stringify(state), key, level.id + ' 求解不能修改棋盘');
            assert.ok(result.visited <= 2000); totals.maxHintNodes = Math.max(totals.maxHintNodes, result.visited);
            if (Number.isFinite(distance)) {
                assert.equal(result.status, 'solved', level.id); assert.equal(result.route.length, distance, level.id);
                let replay = state;
                for (const command of result.route) { const step = rescueRules.step(level, replay, command); assert.equal(step.ok, true); replay = step.state; }
                assert.equal(replay.status, 'won'); totals.solvable++;
            } else {
                assert.equal(result.status, 'unsolvable', level.id);
                if (state.status === 'playing') totals.activeUnsolvable++; else totals.stuck++;
            }
            visiting.delete(key); distances.set(key, distance); totals.states++; return distance;
        }
        const shortest = visit(rescueRules.initial(level));
        assert.equal(shortest, CAMPAIGN_ENTRIES[index].optimalSteps); totals.shortestSteps += shortest;
    }
    assert.equal(totals.states, reports.reduce((sum, report) => sum + report.reachableStates, 0));
    assert.equal(totals.shortestSteps, reports.reduce((sum, report) => sum + report.shortestSteps, 0));
    t.diagnostic(JSON.stringify(totals));
});

test('仅500轻量索引恢复旧/新成绩；不下载关卡、不调用initial或BFS、不重复发币', () => {
    const best = Object.fromEntries(CAMPAIGN_ENTRIES.map(entry => [entry.id, entry.optimalSteps]));
    const original = rescueRules.initial;
    rescueRules.initial = () => { throw new Error('目录读档不允许启动规则/搜索'); };
    try {
        const p = readProgress(JSON.stringify({ version: 1, best, coins: 99999, soundOn: false }), CAMPAIGN_ENTRIES);
        assert.equal(Object.keys(p.best).length, 500); assert.equal(p.coins, 1500); assert.equal(p.soundOn, false);
        const spent = { ...p, coins: 1400 };
        assert.deepEqual(readProgress(JSON.stringify(spent), CAMPAIGN_ENTRIES), spent);
        assert.equal(completeMission(spent, CAMPAIGN_ENTRIES[499], CAMPAIGN_ENTRIES[499].optimalSteps), spent);
        // 完整目录校验旧 Mission[] 兼容入口同样不运行规则初始化。
        assert.equal(Object.keys(readProgress(JSON.stringify(p), missions).best).length, 500);
    } finally { rescueRules.initial = original; }
});

test('旧120成绩加入500目录保持原币；伪造optimal/hash/索引与超短成绩拒绝', () => {
    let old = freshProgress();
    for (const entry of CAMPAIGN_ENTRIES.slice(0, 120)) old = completeMission(old, entry, entry.optimalSteps);
    assert.equal(old.coins, 360); assert.deepEqual(readProgress(JSON.stringify(old), CAMPAIGN_ENTRIES), old);
    const entry = CAMPAIGN_ENTRIES[120];
    for (const fake of [{ ...entry, optimalSteps: 1 }, { ...entry, contentHash: '0'.repeat(64) }, { ...entry, index: 0 }]) {
        assert.equal(progressMetadata(fake), undefined); assert.equal(completeMission(old, fake, fake.optimalSteps), old);
    }
    assert.equal(completeMission(old, entry, entry.optimalSteps - 1), old);
    assert.equal(completeMission(old, entry, entry.optimalSteps, entry.optimalSteps + 1), old);
    const changed = structuredClone(missions[120]); changed.level.vehicles[0].capacity++;
    assert.equal(progressMetadata(changed), undefined);
    const p = completeMission(old, entry, entry.optimalSteps); assert.equal(p.coins, 363);
    assert.equal(completeMission(p, entry, entry.optimalSteps), p);
});

test('带闸门拓扑摘要忽略名字和声明顺序，但识别前置关系变化', () => {
    const source = missions.find(m => m.level.roadGates?.length).level, copy = structuredClone(source);
    const names = new Map(copy.vehicles.map(v => [v.id, 'car-' + v.id]));
    for (const v of copy.vehicles) { v.id = names.get(v.id); v.start = 'node-' + v.start; }
    copy.vehicles.reverse(); copy.nodes = copy.nodes.map(id => 'node-' + id).reverse();
    copy.stops = copy.stops.map(id => 'node-' + id).reverse(); copy.exit = 'node-' + copy.exit;
    copy.roads = copy.roads.map(e => ({ from: 'node-' + e.from, to: 'node-' + e.to })).reverse();
    copy.roadGates = copy.roadGates.map(g => ({ from: 'node-' + g.from, to: 'node-' + g.to, requiresDeparted: g.requiresDeparted.map(id => names.get(id)) }));
    if (copy.stopGates) copy.stopGates = copy.stopGates.map(g => ({ stop: 'node-' + g.stop, requiresDeparted: g.requiresDeparted.map(id => names.get(id)) }));
    assert.equal(campaignTopologyKey(copy), campaignTopologyKey(source));
    copy.roadGates = [];
    assert.notEqual(campaignTopologyKey(copy), campaignTopologyKey(source));
});

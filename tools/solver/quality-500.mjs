import assert from 'node:assert/strict';
import { digest } from './explore.mjs';
import { loadingKey, topologyKey, validateMap } from './quality.mjs';
import { LEGACY_CONTENT_HASH, SPECIES, CHAPTERS, difficultyFor } from './campaign-500-config.mjs';

const permutations = values => values.length ? values.flatMap((value, i) =>
    permutations(values.filter((_, j) => j !== i)).map(rest => [value, ...rest])) : [[]];

/** p0.2 的有向拓扑必须包括闸门位置与前置车关系；仍忽略车辆/节点名字。 */
export function campaignTopologyKey(level) {
    if (!(level.roadGates?.length || level.stopGates?.length)) return topologyKey(level);
    const starts = level.vehicles.map(v => v.start), fixed = new Set([...starts, ...level.stops, level.exit]);
    const junctions = level.nodes.filter(id => !fixed.has(id)), keys = [];
    for (const cars of permutations(level.vehicles)) for (const stops of permutations(level.stops)) for (const middle of permutations(junctions)) {
        const order = [...cars.map(v => v.start), ...stops, ...middle, level.exit];
        const at = id => order.indexOf(id), carAt = id => cars.findIndex(v => v.id === id);
        keys.push(JSON.stringify([cars.length, stops.length, middle.length,
            level.roads.map(e => [at(e.from), at(e.to)]).sort(),
            (level.roadGates ?? []).map(g => [at(g.from), at(g.to), g.requiresDeparted.map(carAt).sort()]).sort(),
            (level.stopGates ?? []).map(g => [at(g.stop), g.requiresDeparted.map(carAt).sort()]).sort()]));
    }
    return digest(keys.sort()[0]);
}

export function validateCampaign(missions) {
    assert.equal(missions.length, 500, 'V6.1 必须恰有500个已实现关卡');
    assert.equal(digest(JSON.stringify(missions.slice(0, 120))), LEGACY_CONTENT_HASH, '旧120原字段/顺序必须完整冻结');
    assert.equal(new Set(missions.map(m => m.title)).size, 500, '关卡名称重复');
    const loads = new Set();
    return missions.map((mission, index) => {
        const n = index + 1, { level } = mission;
        assert.equal(level.id, 'p0-' + String(n).padStart(2, '0'));
        assert.equal(level.ruleVersion, n < 161 ? 'p0.1' : 'p0.2');
        assert.ok(mission.title.trim() && mission.brief.trim() && mission.brief.length <= 32);
        assert.ok(level.vehicles.length >= 1 && level.vehicles.length <= 4);
        assert.ok(level.queue.length <= 15 && level.vehicles.every(v => v.capacity <= 7));
        validateMap(mission);
        const animals = level.animals.map(a => a.id).sort();
        assert.deepEqual([...level.queue].sort(), animals); assert.deepEqual([...level.goals].sort(), animals);
        for (const animal of level.animals) assert.deepEqual([animal.seats, animal.requiredFacilities], SPECIES[animal.species], level.id);
        for (const vehicle of level.vehicles) {
            assert.ok(vehicle.facilities.length <= (n < 161 ? 1 : 2));
            assert.equal(new Set(vehicle.facilities).size, vehicle.facilities.length);
            assert.ok(vehicle.facilities.every(f => ['cold', 'water', 'tall'].includes(f)));
        }
        if (n >= 161) assert.ok(level.vehicles.some(v => v.facilities.length === 2), level.id + ' 未使用双设施车');
        const gateCount = (level.roadGates?.length ?? 0) + (level.stopGates?.length ?? 0);
        if (n < 261) assert.equal(gateCount, 0);
        else assert.ok(gateCount >= 1 && gateCount <= 2, level.id + ' 闸门数不符');
        const loading = loadingKey(level); assert.ok(!loads.has(loading), level.id + ' 装载条件同构/换皮'); loads.add(loading);
        return { loading, topology: campaignTopologyKey(level), staticRoadTopology: topologyKey(level), contentHash: digest(JSON.stringify(level)) };
    });
}

export function validateDualUse(rules, level, route) {
    const animals = new Map(level.animals.map(a => [a.id, a]));
    const used = new Map(level.vehicles.map(v => [v.id, new Set()]));
    let state = rules.initial(level);
    for (const command of route) {
        const result = rules.step(level, state, command); assert.equal(result.ok, true);
        for (const event of result.events) if (event.type === 'boarded')
            for (const facility of animals.get(event.animal).requiredFacilities) used.get(event.vehicle).add(facility);
        state = result.state;
    }
    for (const car of level.vehicles) if (car.facilities.length === 2)
        assert.ok(car.facilities.every(f => used.get(car.id).has(f)), level.id + ' 双设施只有外观没有用途');
}

// 不要求存在胜局的完整决策树摘要，用于逐个移除闸门的反事实检验。
// 闭锁车位可能把一个错误调度直接变成 stuck；此时 step 返回 finished，
// 不能只靠 reason:'gate' 的样例判断该闸门有无实际作用。
export function decisionShapeOf(rules, level) {
    const seen = new Map();
    function walk(state) {
        const key = JSON.stringify(state); if (seen.has(key)) return seen.get(key);
        const children = [];
        for (const car of level.vehicles) {
            const result = rules.step(level, state, { type: 'selectVehicle', vehicle: car.id });
            if (result.ok) children.push(walk(result.state));
        }
        const shape = children.length ? digest(children.sort().join('/')) : state.status;
        seen.set(key, shape); return shape;
    }
    return walk(rules.initial(level));
}

export function gatesChangeDecisions(rules, level, shape) {
    for (const field of ['roadGates', 'stopGates']) {
        for (let i = 0; i < (level[field]?.length ?? 0); i++) {
            const withoutOne = { ...level, [field]: level[field].filter((_, j) => j !== i) };
            if (decisionShapeOf(rules, withoutOne) === shape) return false;
        }
    }
    return true;
}

export function verifyCampaign(missions, reports, rules) {
    assert.equal(reports.length, 500);
    const decision = new Set(), choice = new Set();
    for (const [index, report] of reports.entries()) {
        const n = index + 1, { level } = missions[index];
        assert.ok(!decision.has(report.decisionShape), level.id + ' 完整决策树重复'); decision.add(report.decisionShape);
        if (index >= 5) assert.ok(!choice.has(report.choiceShape), level.id + ' 去除强制步骤后选择树重复'); choice.add(report.choiceShape);
        assert.equal(report.finalState.status, 'won'); assert.deepEqual(report.finalState.queue, []);
        assert.ok(report.finalState.vehicles.every(v => v.node === null && !v.passengers.length));
        if (n > 120) {
            const target = difficultyFor(n);
            assert.ok(report.shortestSteps >= target.min && report.shortestSteps <= target.max, level.id + ' 关卡节奏不符');
            assert.ok(report.riskyForks >= target.risky && report.stuckStates > 0, level.id + ' 缺少真实选择');
            assert.ok(report.reachableStates <= 1000, level.id + ' 状态规模过大');
        }
        if (n >= 161) validateDualUse(rules, level, report.solution);
        if (n >= 261) assert.ok(gatesChangeDecisions(rules, level, report.decisionShape), level.id + ' 含无实际决策作用的装饰闸门');
    }
    assert.ok(missions[160].level.vehicles.some(v => v.facilities.includes('cold') && v.facilities.includes('tall')));
    assert.ok([...(missions[300].level.roadGates ?? []), ...(missions[300].level.stopGates ?? [])].some(g => g.requiresDeparted.length === 2));
    assert.equal(new Set(missions[499].level.animals.map(a => a.species)).size, 7);
    const chapters = CHAPTERS.map((title, i) => {
        const block = reports.slice(i * 20, i * 20 + 20);
        const topologyCount = new Set(block.map(r => r.topology)).size;
        assert.ok(topologyCount >= 8, title + ' 道路结构不足8种');
        for (let j = 0; j < 20; j += 5)
            assert.ok(new Set(block.slice(j, j + 5).map(r => r.topology)).size >= 3, title + ' 相邻五关站形过于集中');
        return { chapter: i + 1, title, first: i * 20 + 1, last: i * 20 + 20, levels: block.length,
            shortestMin: Math.min(...block.map(r => r.shortestSteps)), shortestMax: Math.max(...block.map(r => r.shortestSteps)),
            shortestMean: block.reduce((sum, r) => sum + r.shortestSteps, 0) / 20,
            reachableTotal: block.reduce((sum, r) => sum + r.reachableStates, 0),
            reachableMax: Math.max(...block.map(r => r.reachableStates)),
            riskyForks: block.reduce((sum, r) => sum + r.riskyForks, 0), topologyCount,
            staticRoadTopologyCount: new Set(block.map(r => r.staticRoadTopology)).size,
            note: '程序决策结构统计，不代表人类试玩难度、时长或留存' };
    });
    return chapters;
}

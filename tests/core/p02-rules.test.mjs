import assert from 'node:assert/strict';
import test from 'node:test';
import { rescueRules, getClosedGates } from '../../assets/scripts/gameplay/core/rules.ts';

const select = (level, state, vehicle) => rescueRules.step(level, state, { type: 'selectVehicle', vehicle });
function fixture() {
    return {
        id: 'gate-example', ruleVersion: 'p0.2',
        animals: ['rabbit1', 'rabbit2'].map(id => ({ id, species: 'rabbit', seats: 1, requiredFacilities: [] })),
        queue: ['rabbit1', 'rabbit2'], goals: ['rabbit1', 'rabbit2'],
        vehicles: [{ id: 'A', capacity: 1, facilities: [], start: 'a' }, { id: 'B', capacity: 1, facilities: [], start: 'b' }],
        nodes: ['a', 'b', 's1', 's2', 'exit'], stops: ['s1', 's2'], exit: 'exit',
        roads: [{ from: 'a', to: 's1' }, { from: 's1', to: 'exit' }, { from: 'b', to: 's2' }, { from: 's2', to: 'exit' }],
        roadGates: [{ from: 'b', to: 's2', requiresDeparted: ['A'] }],
    };
}
function move(level, state, vehicle) { const r = select(level, state, vehicle); assert.equal(r.ok, true); return r; }

for (const kind of ['road', 'stop']) test(`p0.2 ${kind} 前置实际出站开放，旧快照撤回自动复闭`, () => {
    const level = fixture();
    if (kind === 'stop') { delete level.roadGates; level.stopGates = [{ stop: 's2', requiresDeparted: ['A'] }]; }
    const initial = rescueRules.initial(level), before = JSON.stringify(initial);
    const refused = select(level, initial, 'B');
    assert.equal(refused.ok, false); assert.equal(refused.reason, 'gate');
    assert.equal(refused.gates.length, 1); assert.equal(refused.gates[0].kind, kind);
    assert.deepEqual(refused.gates[0].requiresDeparted, ['A']);
    assert.equal(JSON.stringify(initial), before);
    assert.equal(getClosedGates(level, initial).length, 1);
    const first = move(level, initial, 'A');
    assert.ok(first.events.some(e => e.type === 'departed' && e.vehicle === 'A'));
    assert.equal(getClosedGates(level, first.state).length, 0);
    assert.equal(move(level, first.state, 'B').state.status, 'won');
    assert.equal(getClosedGates(level, initial).length, 1);
    assert.equal(select(level, initial, 'B').reason, 'gate');
});

test('p0.2 部分上车没有出站，不解锁；最后一次续装出站才解锁', () => {
    const level = fixture();
    level.animals = [
        { id: 'r1', species: 'rabbit', seats: 1, requiredFacilities: [] },
        { id: 'p1', species: 'penguin', seats: 1, requiredFacilities: ['cold'] },
        { id: 'r2', species: 'rabbit', seats: 1, requiredFacilities: [] },
        { id: 'r3', species: 'rabbit', seats: 1, requiredFacilities: [] },
    ];
    level.queue = level.animals.map(a => a.id); level.goals = [...level.queue];
    level.vehicles[0].capacity = 2;
    level.vehicles.push({ id: 'C', capacity: 1, facilities: ['cold'], start: 'c' });
    level.nodes.push('c', 's3'); level.stops.push('s3');
    level.roads.push({ from: 'c', to: 's3' }, { from: 's3', to: 'exit' });
    let state = move(level, rescueRules.initial(level), 'A').state;
    assert.deepEqual(state.vehicles[0].passengers, ['r1']); assert.equal(getClosedGates(level, state).length, 1);
    // 此时 B 即使开放也不满足队首冷藏，不谎称唯一原因是闸门。
    assert.notEqual(select(level, state, 'B').reason, 'gate');
    state = move(level, state, 'C').state;
    assert.equal(select(level, state, 'B').reason, 'gate');
    state = move(level, state, 'A').state;
    assert.equal(state.vehicles[0].node, null); assert.equal(getClosedGates(level, state).length, 0);
    assert.equal(move(level, state, 'B').state.status, 'won');
});

test('p0.2 出口闭锁时满车整次调度拒绝，绝不先扣队列再等待出站', () => {
    const level = fixture(); level.roadGates[0] = { from: 's2', to: 'exit', requiresDeparted: ['A'] };
    const state = rescueRules.initial(level), snapshot = JSON.stringify(state);
    assert.equal(select(level, state, 'B').reason, 'gate');
    assert.equal(JSON.stringify(state), snapshot);
    assert.equal(move(level, move(level, state, 'A').state, 'B').state.status, 'won');
});

test('p0.2 前置为两辆车时采用 AND；不是任意一辆通过即开', () => {
    const level = fixture();
    level.animals.push({ id: 'rabbit3', species: 'rabbit', seats: 1, requiredFacilities: [] });
    level.queue.push('rabbit3'); level.goals.push('rabbit3');
    level.vehicles.push({ id: 'C', capacity: 1, facilities: [], start: 'c' });
    level.nodes.push('c', 's3'); level.stops.push('s3');
    level.roads.push({ from: 'c', to: 's3' }, { from: 's3', to: 'exit' });
    level.roadGates[0].requiresDeparted = ['A', 'C'];
    let state = move(level, rescueRules.initial(level), 'A').state;
    assert.equal(getClosedGates(level, state).length, 1);
    assert.equal(select(level, state, 'B').reason, 'gate');
    state = move(level, state, 'C').state;
    assert.equal(getClosedGates(level, state).length, 0);
    assert.equal(move(level, state, 'B').state.status, 'won');
});

test('p0.2 冷藏+高顶三座同时容纳企鹅一座及长颈鹿两座，无新增点击动作', () => {
    const level = fixture(); delete level.roadGates;
    level.animals = [
        { id: 'p', species: 'penguin', seats: 1, requiredFacilities: ['cold'] },
        { id: 'g', species: 'giraffe', seats: 2, requiredFacilities: ['tall'] },
    ];
    level.queue = ['p', 'g']; level.goals = ['p', 'g'];
    level.vehicles[0].capacity = 3; level.vehicles[0].facilities = ['cold', 'tall'];
    const result = move(level, rescueRules.initial(level), 'A');
    assert.deepEqual(result.state.arrived, ['p', 'g']); assert.equal(result.state.status, 'won');
    assert.equal(result.events.filter(e => e.type === 'departed').length, 1);
});

test('p0.2 闭锁停靠位不可当作普通路点穿行，备用无闸门路径仍可用', () => {
    const level = fixture(); delete level.roadGates;
    level.stopGates = [{ stop: 's2', requiresDeparted: ['A'] }];
    level.roads = [{ from: 'a', to: 's1' }, { from: 's1', to: 'exit' },
        { from: 'b', to: 's2' }, { from: 's2', to: 's1' }, { from: 's2', to: 'exit' }];
    assert.equal(select(level, rescueRules.initial(level), 'B').reason, 'gate');
    level.roads.push({ from: 'b', to: 's1' });
    assert.equal(select(level, rescueRules.initial(level), 'B').ok, true);
});

test('p0.2 自身出站前置产生死局，不能选择时自行开闸', () => {
    const level = fixture(); level.roadGates[0].requiresDeparted = ['B'];
    const initial = rescueRules.initial(level);
    assert.equal(select(level, initial, 'B').reason, 'gate');
    assert.equal(move(level, initial, 'A').state.status, 'stuck');
});

for (const [name, mutate] of [
    ['p0.1 带闸门', l => { l.ruleVersion = 'p0.1'; }],
    ['未知边', l => { l.roadGates[0].to = 'a'; }],
    ['反向边', l => { l.roadGates[0] = { from: 's2', to: 'b', requiresDeparted: ['A'] }; }],
    ['空前置', l => { l.roadGates[0].requiresDeparted = []; }],
    ['重复前置', l => { l.roadGates[0].requiresDeparted = ['A', 'A']; }],
    ['未知前置', l => { l.roadGates[0].requiresDeparted = ['missing']; }],
    ['重复闸门', l => { l.roadGates.push({ ...l.roadGates[0] }); }],
    ['非停车位', l => { l.stopGates = [{ stop: 'a', requiresDeparted: ['A'] }]; }],
    ['重复停车位', l => { l.stopGates = [{ stop: 's2', requiresDeparted: ['A'] }, { stop: 's2', requiresDeparted: ['A'] }]; }],
]) test('p0.2 配置拒绝：' + name, () => {
    const level = fixture(); mutate(level); assert.throws(() => rescueRules.initial(level), /关卡配置错误/);
});

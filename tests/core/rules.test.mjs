import test from 'node:test';
import assert from 'node:assert/strict';
import { rescueRules } from '../../assets/scripts/gameplay/core/rules.ts';

function animal(id, seats = 1, ...requiredFacilities) {
    return { id, species: 'rabbit', seats, requiredFacilities };
}

function car(id, capacity = 1, ...facilities) {
    return { id, capacity, facilities, start: 'start-' + id };
}

function road(from, to) {
    return { from, to };
}

function level(animals = [animal('x')], vehicles = [car('A')], stops = ['left']) {
    const queue = animals.map(a => a.id);
    return {
        id: 'fixture', ruleVersion: 'p0.1', animals, vehicles, queue, goals: [...queue],
        exit: 'exit', stops, nodes: [...vehicles.map(v => v.start), ...stops, 'exit'],
        roads: [...vehicles.flatMap(v => stops.map(stop => road(v.start, stop))),
            ...stops.map(stop => road(stop, 'exit'))],
    };
}

function replayLevel() {
    return level(
        [animal('甲', 1, 'dry'), animal('乙', 1, 'water'), animal('丙', 1, 'dry'), animal('丁', 2, 'water')],
        [car('A', 2, 'dry'), car('B', 3, 'water'), car('C', 1, 'water')], ['left', 'right'],
    );
}

function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    for (const child of Object.values(value)) freeze(child);
    return Object.freeze(value);
}

function select(config, state, vehicle) {
    return rescueRules.step(freeze(config), freeze(state), { type: 'selectVehicle', vehicle });
}

function accept(config, state, vehicle) {
    const result = select(config, state, vehicle);
    assert.equal(result.ok, true, JSON.stringify(result));
    return result;
}

function reject(config, state, vehicle, reason) {
    assert.deepEqual(select(config, state, vehicle), { ok: false, reason });
}

test('回放 A 与 B8：续装、全部停靠位占满、重复拒绝、事件与最终快照', () => {
    const config = freeze(replayLevel());
    const initial = rescueRules.initial(config);
    const parked = (vehicle, stop) => ({ type: 'parked', vehicle, stop });
    const boarded = (vehicle, animal) => ({ type: 'boarded', vehicle, animal });
    const departed = vehicle => ({ type: 'departed', vehicle });
    const arrived = (vehicle, animal) => ({ type: 'arrived', vehicle, animal });

    reject(config, initial, 'unknown', 'unavailable');
    const first = accept(config, initial, 'A');
    assert.deepEqual(first.events, [parked('A','left'), boarded('A','甲')]);
    assert.deepEqual(first.state.vehicles[0], { id:'A', node:'left', passengers:['甲'] });
    const second = accept(config, first.state, 'B');
    assert.deepEqual(second.events, [parked('B','right'), boarded('B','乙')]);
    assert.deepEqual(second.state.queue, ['丙','丁']);
    assert.equal(second.state.status, 'playing');
    reject(config, second.state, 'C', 'noStop');
    const third = accept(config, second.state, 'A');
    assert.deepEqual(third.events, [boarded('A','丙'), departed('A'), arrived('A','甲'), arrived('A','丙')]);
    reject(config, third.state, 'C', 'capacity');
    reject(config, third.state, 'A', 'unavailable');
    reject(config, third.state, 'A', 'unavailable');
    const last = accept(config, third.state, 'B');
    assert.deepEqual(last.events, [boarded('B','丁'), departed('B'), arrived('B','乙'), arrived('B','丁')]);
    assert.deepEqual(last.state, {
        queue: [], vehicles: [
            { id:'A', node:null, passengers:[] }, { id:'B', node:null, passengers:[] },
            { id:'C', node:'start-C', passengers:[] },
        ], arrived:['甲','丙','乙','丁'], status:'won',
    });
    assert.deepEqual(rescueRules.initial(config), initial);
});

test('B1：按占座计数，恰满，容量优先，已上车后遇超额则保留前缀', () => {
    const exact = level([animal('big', 2)], [car('A', 2)]);
    assert.equal(accept(exact, rescueRules.initial(exact), 'A').state.status, 'won');
    const tooBig = level([animal('big', 3, 'cold')], [car('A', 2), car('B', 3, 'cold')]);
    reject(tooBig, rescueRules.initial(tooBig), 'A', 'capacity');
    const prefix = level([animal('x'), animal('y', 2)], [car('A', 2)]);
    const next = accept(prefix, rescueRules.initial(prefix), 'A').state;
    assert.deepEqual(next.queue, ['y']);
    assert.deepEqual(next.vehicles[0].passengers, ['x']);
    assert.equal(next.status, 'stuck');
});

test('B2：必须满足队首的全部设施，无需求的第二只不能越过队首', () => {
    const config = level([animal('x', 1, 'water', 'cold'), animal('y')],
        [car('A', 2, 'water'), car('B', 2, 'cold', 'water')]);
    const state = rescueRules.initial(config);
    reject(config, state, 'A', 'facility');
    assert.deepEqual(accept(config, state, 'B').state.arrived, ['x', 'y']);
});

test('B3：有向道路、占位、环与进站禁经出口，前车离开后可行', () => {
    const config = level([animal('x'), animal('y')], [car('A'), car('B')]);
    config.roads = [
        road('start-A','start-B'), road('start-B','left'), road('left','start-A'),
        road('start-A','exit'), road('exit','left'), road('left','exit'),
    ];
    const state = rescueRules.initial(config);
    reject(config, state, 'A', 'blocked');
    const next = accept(config, state, 'B').state;
    assert.equal(accept(config, next, 'A').state.status, 'won');
});

function exitGate(alternate) {
    const config = level([animal('x'), animal('y')], [car('A'), car('B')],
        alternate ? ['left', 'right'] : ['left']);
    config.roads = [
        road('start-A','left'), road('start-B','left'), road('left','start-B'), road('start-B','exit'),
    ];
    if (alternate) config.roads.push(road('start-A','right'), road('right','exit'));
    return config;
}

test('B4：满车路堵则原子拒绝，离站时可以经过自己的原起点', () => {
    const config = exitGate(false);
    const state = rescueRules.initial(config);
    reject(config, state, 'A', 'blocked');
    const next = accept(config, state, 'B').state;
    assert.equal(accept(config, next, 'A').state.status, 'won');
});

test('B4：第一停靠位无法离场时选择第二可行位', () => {
    const config = exitGate(true);
    assert.deepEqual(accept(config, rescueRules.initial(config), 'A').events[0],
        { type:'parked', vehicle:'A', stop:'right' });
});

test('B4：已停靠车辆续装恰满也要检查出口，半满进站可以成功', () => {
    const config = level([animal('x', 1, 'a'), animal('y', 1, 'b'), animal('z', 1, 'a')],
        [car('A', 2, 'a'), car('B', 1, 'b'), car('gate', 1, 'a')], ['left', 'right']);
    config.roads = [
        road('start-A','left'), road('left','start-gate'), road('start-gate','exit'),
        road('start-gate','right'), road('start-B','right'), road('right','exit'),
    ];
    const first = accept(config, rescueRules.initial(config), 'A').state;
    const next = accept(config, first, 'B').state;
    reject(config, next, 'A', 'blocked');
    assert.deepEqual(next.vehicles[0].passengers, ['x']);
    const afterGate = accept(config, next, 'gate').state;
    assert.equal(afterGate.status, 'stuck');
});

test('B5：末只在车内与已经入园的终局不同，终局优先拒绝', () => {
    for (const [capacity, status] of [[2, 'stuck'], [1, 'won']]) {
        const config = level([animal('x')], [car('A', capacity)]);
        const state = accept(config, rescueRules.initial(config), 'A').state;
        assert.deepEqual(state.queue, []);
        assert.equal(state.status, status);
        reject(config, state, 'unknown', 'finished');
    }
});

test('B6：双位全满且已停靠车都不能续装，立即死锁', () => {
    const config = replayLevel();
    config.animals[2].requiredFacilities = ['cold'];
    config.vehicles[2].facilities = ['cold'];
    const first = accept(config, rescueRules.initial(config), 'A').state;
    const second = accept(config, first, 'B').state;
    assert.equal(second.status, 'stuck');
    assert.deepEqual(second.queue, ['丙','丁']);
});

test('B7：初态已死锁；目标子集全部入园即可通关', () => {
    const impossible = level([animal('x', 1, 'cold')]);
    const stuck = rescueRules.initial(impossible);
    assert.equal(stuck.status, 'stuck');
    reject(impossible, stuck, 'A', 'finished');
    const config = level([animal('x'), animal('y')]);
    config.goals = ['x'];
    const next = accept(config, rescueRules.initial(config), 'A').state;
    assert.equal(next.status, 'won');
    assert.deepEqual(next.queue, ['y']);
});

test('B9：所选车独占本步。道路和车辆顺序不影响选择，停靠优先级取声明顺序', () => {
    const config = level([animal('x')], [car('A'), car('B')], ['left','right']);
    const permuted = structuredClone(config);
    permuted.vehicles.reverse();
    permuted.roads.reverse();
    const reordered = structuredClone(config);
    reordered.stops.reverse();
    const run = (c, v) => accept(c, rescueRules.initial(c), v);
    const normal = run(config, 'A');
    assert.deepEqual(run(config, 'A'), normal);
    assert.equal(run(config, 'B').events[0].vehicle, 'B');
    const alternate = run(permuted, 'A');
    assert.deepEqual(alternate.events, normal.events);
    assert.deepEqual({ ...alternate.state, vehicles:[...alternate.state.vehicles].reverse() }, normal.state);
    assert.equal(run(reordered, 'A').events[0].stop, 'right');
});

test('从公开纯函数遍历回放 A：每个状态动物守恒、成功步缩短队列，能找到胜局', () => {
    const config = replayLevel();
    const initial = rescueRules.initial(config);
    const pending = [initial], visited = new Set();
    let won = false;
    for (let i = 0; i < pending.length; i++) {
        const state = pending[i], key = JSON.stringify(state);
        if (visited.has(key)) continue;
        visited.add(key);
        const animals = [...state.queue, ...state.arrived, ...state.vehicles.flatMap(v => v.passengers)];
        assert.deepEqual(animals.sort(), [...config.queue].sort());
        const moves = config.vehicles.map(v => select(config, state, v.id)).filter(result => result.ok);
        if (state.status === 'won') won = true;
        assert.equal(moves.length > 0, state.status === 'playing');
        for (const move of moves) {
            assert.ok(move.state.queue.length < state.queue.length);
            pending.push(move.state);
        }
    }
    assert.ok(won);
});

const invalidCases = [
    ['版本', c => { c.ruleVersion = 'p0.3'; }], ['关卡 ID', c => { c.id = ''; }],
    ['节点重复', c => c.nodes.push('exit')], ['出口引用', c => { c.exit = 'missing'; }],
    ['停靠点为空', c => { c.stops = []; }], ['停靠点重复', c => c.stops.push('left')],
    ['停靠点引用', c => c.stops.push('missing')], ['出口与停靠点重叠', c => c.stops.push('exit')],
    ['动物重复', c => c.animals.push(c.animals[0])], ['动物 ID 类型', c => { c.animals[0].id = 7; }],
    ['物种', c => { delete c.animals[0].species; }], ['座位为零', c => { c.animals[0].seats = 0; }],
    ['座位非安全整数', c => { c.animals[0].seats = 2 ** 53; }],
    ['动物设施字段', c => { c.animals[0].requiredFacilities = 'cold'; }],
    ['队列缺失动物', c => c.queue.pop()], ['队列未知动物', c => { c.queue[0] = 'missing'; }],
    ['队列重复', c => c.queue.push('x')], ['目标为空', c => { c.goals = []; }],
    ['目标重复', c => c.goals.push('x')], ['目标引用', c => c.goals.push('missing')],
    ['车辆重复', c => c.vehicles.push(c.vehicles[0])],
    ['容量负数', c => { c.vehicles[0].capacity = -1; }],
    ['容量非整数', c => { c.vehicles[0].capacity = 1.5; }],
    ['车辆设施 ID', c => c.vehicles[0].facilities.push('')],
    ['同起点', c => c.vehicles.push({ ...car('B'), start:'start-A' })],
    ['起点为停靠点', c => { c.vehicles[0].start = 'left'; }],
    ['起点为出口', c => { c.vehicles[0].start = 'exit'; }],
    ['起点引用', c => { c.vehicles[0].start = 'unknown'; }],
    ['道路端点', c => c.roads.push(road('left','missing'))],
    ['停靠点无离场路', c => { c.roads = [road('start-A','left')]; }],
    ['起点无进站路', c => { c.roads = [road('left','exit')]; }],
    ['进站必须借道出口', c => {
        c.roads = [road('start-A','exit'), road('exit','left'), road('left','exit')];
    }],
];
for (const [name, change] of invalidCases) {
    test('初态拒绝无效关卡：' + name, () => {
        const config = level();
        change(config);
        assert.throws(() => rescueRules.initial(config), /关卡配置错误/);
    });
}

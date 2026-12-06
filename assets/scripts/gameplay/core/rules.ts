import type { ClosedGate, Event, Id, LevelDefinition, RescueRules, State, StepResult } from '../../contracts/Rescue';

type Graph = Map<Id, Id[]>;
type VehicleState = State['vehicles'][number];
type Rejection = Extract<StepResult, { ok: false }>;
type Move = Rejection | {
    ok: true;
    stop: Id;
    count: number;
    full: boolean;
};

function requireField(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error('关卡配置错误：' + message);
}

function isId(value: unknown): value is Id {
    return typeof value === 'string' && value.trim().length > 0;
}

function checkIds(values: readonly Id[], field: string, unique = true): Set<Id> {
    requireField(Array.isArray(values), field + ' 应为数组');
    for (const value of values) requireField(isId(value), field + ' 包含无效 ID');
    const ids = new Set(values);
    requireField(!unique || values.length === ids.size, field + ' 包含重复 ID');
    return ids;
}

function indexLevel(level: LevelDefinition) {
    const forward: Graph = new Map();
    const reverse: Graph = new Map();
    for (const node of level.nodes) {
        forward.set(node, []);
        reverse.set(node, []);
    }
    for (const { from, to } of level.roads) {
        forward.get(from)!.push(to);
        reverse.get(to)!.push(from);
    }
    return {
        level, forward, reverse,
        animals: new Map(level.animals.map(animal => [animal.id, animal] as const)),
        vehicles: new Map(level.vehicles.map(vehicle => [vehicle.id, vehicle] as const)),
    };
}

type Index = ReturnType<typeof indexLevel>;

// 反向查找时，从出口出发即可一次得到所有能离场的候选点。
function reachable(graph: Graph, start: Id, occupied: ReadonlySet<Id>, excluded?: Id): Set<Id> {
    const seen = new Set([start]);
    const pending = [start];
    for (let i = 0; i < pending.length; i++) {
        for (const next of graph.get(pending[i])!) {
            if (next === excluded || occupied.has(next) || seen.has(next)) continue;
            seen.add(next);
            pending.push(next);
        }
    }
    return seen;
}

function validateLevel(level: LevelDefinition): Index {
    requireField(level && (level.ruleVersion === 'p0.1' || level.ruleVersion === 'p0.2'),
        'ruleVersion 必须为 p0.1 或 p0.2');
    requireField(isId(level.id), 'id 缺失');
    const nodes = checkIds(level.nodes, 'nodes');
    const stops = checkIds(level.stops, 'stops');
    requireField(nodes.has(level.exit), 'exit 必须引用节点');
    requireField(stops.size > 0 && !stops.has(level.exit), 'stops 须非空且与出口分开');
    for (const stop of stops) requireField(nodes.has(stop), '未知停靠点 ' + stop);

    requireField(Array.isArray(level.animals), 'animals 应为数组');
    for (const animal of level.animals) {
        requireField(animal && isId(animal.species), '动物缺少 species');
        requireField(Number.isSafeInteger(animal.seats) && animal.seats > 0, '无效 seats：' + animal.id);
        checkIds(animal.requiredFacilities, 'requiredFacilities', false);
    }
    const animals = checkIds(level.animals.map(a => a.id), 'animals.id');
    const queued = checkIds(level.queue, 'queue');
    requireField(queued.size === animals.size, '队列必须恰好包含全部动物');
    for (const id of queued) requireField(animals.has(id), 'queue 引用了未知动物 ' + id);
    const goals = checkIds(level.goals, 'goals');
    requireField(goals.size > 0, 'goals 不能为空');
    for (const id of goals) requireField(animals.has(id), 'goals 引用了未知动物 ' + id);

    requireField(Array.isArray(level.vehicles), 'vehicles 应为数组');
    for (const vehicle of level.vehicles) {
        requireField(vehicle && Number.isSafeInteger(vehicle.capacity) && vehicle.capacity > 0,
            '车辆 capacity 必须是正安全整数');
        requireField(nodes.has(vehicle.start) && !stops.has(vehicle.start) && vehicle.start !== level.exit,
            '无效车辆起点：' + vehicle.id);
        checkIds(vehicle.facilities, 'facilities', false);
    }
    const vehicles = checkIds(level.vehicles.map(v => v.id), 'vehicles.id');
    const starts = checkIds(level.vehicles.map(v => v.start), 'vehicles.start');
    requireField(Array.isArray(level.roads), 'roads 应为数组');
    for (const road of level.roads) {
        requireField(road && nodes.has(road.from) && nodes.has(road.to), '道路端点必须引用节点');
    }
    if (level.ruleVersion === 'p0.1') {
        requireField(level.roadGates === undefined && level.stopGates === undefined,
            'p0.1 不接受闸门字段');
    } else {
        requireField(level.roadGates === undefined || Array.isArray(level.roadGates), 'roadGates 应为数组');
        requireField(level.stopGates === undefined || Array.isArray(level.stopGates), 'stopGates 应为数组');
        const checkPrerequisites = (value: readonly Id[]) => {
            const ids = checkIds(value, 'requiresDeparted');
            requireField(ids.size >= 1 && ids.size <= 2, '闸门须指定一至两辆前置车');
            for (const id of ids) requireField(vehicles.has(id), '闸门引用未知车辆 ' + id);
        };
        const roadKeys = new Set<string>();
        for (const gate of level.roadGates ?? []) {
            requireField(gate && level.roads.some(road => road.from === gate.from && road.to === gate.to),
                '路口闸门必须引用已有有向道路');
            const key = JSON.stringify([gate.from, gate.to]);
            requireField(!roadKeys.has(key), '同一有向道路不可重复定义闸门');
            roadKeys.add(key);
            checkPrerequisites(gate.requiresDeparted);
        }
        const stopKeys = new Set<Id>();
        for (const gate of level.stopGates ?? []) {
            requireField(gate && stops.has(gate.stop), '停靠位闸门必须引用已有停靠位');
            requireField(!stopKeys.has(gate.stop), '同一停靠位不可重复定义闸门');
            stopKeys.add(gate.stop);
            checkPrerequisites(gate.requiresDeparted);
        }
    }
    const index = indexLevel(level);
    const empty = new Set<Id>();
    const exits = reachable(index.reverse, level.exit, empty);
    for (const stop of stops) requireField(exits.has(stop), '停靠点无法离场：' + stop);
    for (const start of starts) {
        const accessible = reachable(index.forward, start, empty, level.exit);
        requireField(level.stops.some(stop => accessible.has(stop)), '起点无法进站：' + start);
    }
    return index;
}

// step 与死局检查共享这次试算。到确认停靠点与出口之前不发布任何事件或快照。
function planMoveOnGraph(index: Index, state: State, car: VehicleState): Move {
    if (car.node === null || state.queue.length === 0) return { ok: false, reason: 'unavailable' };
    const { level } = index;
    const occupied = new Set<Id>();
    for (const other of state.vehicles) {
        if (other.id !== car.id && other.node !== null) occupied.add(other.node);
    }
    let candidates = [car.node];
    if (level.stops.indexOf(car.node) < 0) {
        const free = level.stops.filter(stop => !occupied.has(stop));
        if (!free.length) return { ok: false, reason: 'noStop' };
        const accessible = reachable(index.forward, car.node, occupied, level.exit);
        candidates = free.filter(stop => accessible.has(stop));
        if (!candidates.length) return { ok: false, reason: 'blocked' };
    }

    const vehicle = index.vehicles.get(car.id)!;
    let remaining = vehicle.capacity;
    for (const id of car.passengers) remaining -= index.animals.get(id)!.seats;
    let count = 0;
    for (const id of state.queue) {
        const animal = index.animals.get(id)!;
        if (animal.seats > remaining) {
            if (!count) return { ok: false, reason: 'capacity' };
            break;
        }
        if (!animal.requiredFacilities.every(f => vehicle.facilities.indexOf(f) >= 0)) {
            if (!count) return { ok: false, reason: 'facility' };
            break;
        }
        count++;
        remaining -= animal.seats;
        if (!remaining) break;
    }

    if (!remaining) {
        const exits = reachable(index.reverse, level.exit, occupied);
        candidates = candidates.filter(stop => exits.has(stop));
        if (!candidates.length) return { ok: false, reason: 'blocked' };
    }
    return { ok: true, stop: candidates[0], count, full: remaining === 0 };
}

/** 闸门状态仅由逻辑快照派生。动画、点击和存档均不得另外维护布尔开关。 */
export function getClosedGates(level: LevelDefinition, state: State): readonly ClosedGate[] {
    if (level.ruleVersion !== 'p0.2') return [];
    const departed = new Set(state.vehicles.filter(car => car.node === null).map(car => car.id));
    const closed: ClosedGate[] = [];
    for (const gate of level.roadGates ?? []) {
        if (!gate.requiresDeparted.every(id => departed.has(id))) closed.push({ kind: 'road', ...gate });
    }
    for (const gate of level.stopGates ?? []) {
        if (!gate.requiresDeparted.every(id => departed.has(id))) closed.push({ kind: 'stop', ...gate });
    }
    return closed;
}

function gatedIndex(index: Index, gates: readonly ClosedGate[]): Index {
    const lockedStops = new Set<Id>();
    const lockedRoads = new Set<string>();
    for (const gate of gates) {
        if (gate.kind === 'stop') lockedStops.add(gate.stop);
        else lockedRoads.add(JSON.stringify([gate.from, gate.to]));
    }
    const forward: Graph = new Map(index.level.nodes.map(id => [id, []]));
    const reverse: Graph = new Map(index.level.nodes.map(id => [id, []]));
    for (const { from, to } of index.level.roads) {
        // 闭锁停靠位不可停靠，也不可当作穿行节点。
        if (lockedStops.has(from) || lockedStops.has(to) || lockedRoads.has(JSON.stringify([from, to]))) continue;
        forward.get(from)!.push(to);
        reverse.get(to)!.push(from);
    }
    return { ...index, forward, reverse };
}

function nodePath(graph: Graph, start: Id, end: Id, occupied: ReadonlySet<Id>, excluded?: Id): Id[] {
    const pending = [start];
    const parent = new Map<Id, Id | null>([[start, null]]);
    for (let i = 0; i < pending.length && !parent.has(end); i++) {
        for (const next of graph.get(pending[i])!) {
            if (next === excluded || occupied.has(next) || parent.has(next)) continue;
            parent.set(next, pending[i]);
            pending.push(next);
        }
    }
    if (!parent.has(end)) return [];
    const path: Id[] = [];
    for (let node: Id | null = end; node !== null; node = parent.get(node)!) path.push(node);
    return path.reverse();
}

function planMove(index: Index, state: State, car: VehicleState): Move {
    const closed = getClosedGates(index.level, state);
    if (!closed.length) return planMoveOnGraph(index, state, car);
    const result = planMoveOnGraph(gatedIndex(index, closed), state, car);
    if (result.ok) return result;
    // 容量、设施和占位仍按旧规则判断；只有开闸后确能调度才提示前置车辆。
    const open = planMoveOnGraph(index, state, car);
    if (!open.ok || car.node === null) return result;
    const occupied = new Set(state.vehicles.filter(v => v.id !== car.id && v.node !== null).map(v => v.node!));
    const paths = [nodePath(index.forward, car.node, open.stop, occupied, index.level.exit)];
    if (open.full) paths.push(nodePath(index.forward, open.stop, index.level.exit, occupied));
    const gates = closed.filter(gate => paths.some(path => gate.kind === 'stop'
        ? path.includes(gate.stop)
        : path.some((node, i) => node === gate.from && path[i + 1] === gate.to)));
    return gates.length ? { ok: false, reason: 'gate', gates } : result;
}

function settle(index: Index, state: State): State {
    if (index.level.goals.every(goal => state.arrived.indexOf(goal) >= 0)) return { ...state, status: 'won' };
    if (state.vehicles.some(car => planMove(index, state, car).ok)) return state;
    return { ...state, status: 'stuck' };
}

export const rescueRules: RescueRules = {
    initial(level) {
        const index = validateLevel(level);
        return settle(index, {
            queue: [...level.queue],
            vehicles: level.vehicles.map(v => ({ id: v.id, node: v.start, passengers: [] })),
            arrived: [],
            status: 'playing',
        });
    },

    step(level, state, command) {
        if (state.status !== 'playing') return { ok: false, reason: 'finished' };
        const car = state.vehicles.find(v => v.id === command.vehicle);
        if (!car) return { ok: false, reason: 'unavailable' };
        const index = indexLevel(level);
        const move = planMove(index, state, car);
        if (move.ok === false) return move;

        const boarded = state.queue.slice(0, move.count);
        const passengers = [...car.passengers, ...boarded];
        const events: Event[] = [];
        if (car.node !== move.stop) events.push({ type: 'parked', vehicle: car.id, stop: move.stop });
        for (const animal of boarded) events.push({ type: 'boarded', vehicle: car.id, animal });
        if (move.full) {
            events.push({ type: 'departed', vehicle: car.id });
            for (const animal of passengers) events.push({ type: 'arrived', vehicle: car.id, animal });
        }
        const updated: VehicleState = {
            id: car.id,
            node: move.full ? null : move.stop,
            passengers: move.full ? [] : passengers,
        };
        const next = settle(index, {
            queue: state.queue.slice(move.count),
            vehicles: state.vehicles.map(v => v.id === car.id ? updated : v),
            arrived: move.full ? [...state.arrived, ...passengers] : state.arrived,
            status: 'playing',
        });
        return { ok: true, state: next, events };
    },
};

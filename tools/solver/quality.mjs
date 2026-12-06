import assert from 'node:assert/strict';
import { digest } from './explore.mjs';

export const chapters = ['转运站', '极地与湿地', '森林与草原', '山谷接力', '百兽调度', '归园庆典'];
const passengers = {
    rabbit: [1], fox: [1], monkey: [2], elephant: [3],
    penguin: [1, 'cold'], otter: [1, 'water'], giraffe: [2, 'tall'],
};
const baseDigest = '610459f9772c69b0d67547c0e8263aa12a7f394f710a741d7a4da488e88c3c04';

function permutations(items) {
    if (!items.length) return [[]];
    return items.flatMap((item, i) => permutations(items.filter((_, j) => j !== i)).map(tail => [item, ...tail]));
}

function gcd(a, b) {
    return b ? gcd(b, a % b) : a;
}

// 即使换掉设施名、车辆编号、动物皮肤、道路或把所有座位同比放大，也识别相同装载题。
export function loadingKey(level) {
    const animals = new Map(level.animals.map(a => [a.id, a]));
    const unit = [...level.animals.map(a => a.seats), ...level.vehicles.map(v => v.capacity)].reduce(gcd);
    const encodings = permutations(level.vehicles).map(cars => {
        const queue = level.queue.map(id => {
            const { seats, requiredFacilities } = animals.get(id);
            const usable = cars.map(v => Number(requiredFacilities.every(f => v.facilities.includes(f))));
            return [seats / unit, usable.join('')];
        });
        return JSON.stringify([cars.map(v => v.capacity / unit), queue]);
    });
    return digest(encodings.sort()[0]);
}

// 统计几何画法以外的站形。每类位置可任意改名，边保留方向，停靠先后也忽略。
export function topologyKey(level) {
    const starts = level.vehicles.map(v => v.start);
    const fixed = new Set([...starts, ...level.stops, level.exit]);
    const junctions = level.nodes.filter(id => !fixed.has(id));
    const keys = [];
    for (const cars of permutations(starts)) {
        for (const stops of permutations(level.stops)) {
            for (const middle of permutations(junctions)) {
                const order = [...cars, ...stops, ...middle, level.exit];
                const edges = level.roads.map(e => [order.indexOf(e.from), order.indexOf(e.to)]);
                keys.push(JSON.stringify([cars.length, stops.length, middle.length, edges.sort()]));
            }
        }
    }
    return digest(keys.sort()[0]);
}

function side(a, b, p) {
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
}

export function validateMap({ positions, level }) {
    assert.deepEqual(Object.keys(positions).sort(), [...level.nodes].sort(), level.id);
    const points = new Map();
    for (const [id, xy] of Object.entries(positions)) {
        assert.equal(xy.length, 2);
        assert.ok(xy.every(n => Number.isFinite(n) && n >= 0 && n <= 1));
        // 使用 P0 场地实际分配给道路的 264 × 143 区域。
        const [x, y] = [264 * xy[0], 143 * xy[1]];
        for (const [px, py] of points.values()) {
            assert.ok(Math.hypot(x - px, y - py) >= 28, level.id + ' 节点过近');
        }
        points.set(id, [x, y]);
    }
    for (const [i, edge] of level.roads.entries()) {
        const a = points.get(edge.from), b = points.get(edge.to);
        assert.ok(a && b && edge.from !== edge.to);
        const dx = b[0] - a[0], dy = b[1] - a[1];
        for (const [id, p] of points) {
            if (id === edge.from || id === edge.to) continue;
            const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
            assert.ok(Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) >= 18, level.id + ' 道路过于贴近其他节点');
        }
        for (const other of level.roads.slice(0, i)) {
            const c = points.get(other.from), d = points.get(other.to);
            assert.ok(side(a, b, c) * side(a, b, d) >= 0 || side(c, d, a) * side(c, d, b) >= 0,
                level.id + ' 道路在节点外交叉');
        }
    }
}

export function validatePack(missions) {
    assert.equal(missions.length, 120, '发行包须恰好包含 120 关');
    assert.equal(digest(JSON.stringify(missions.slice(0, 5))), baseDigest, '前五关与已验收资源不同');
    assert.equal(new Set(missions.map(m => m.title)).size, missions.length);
    const loads = new Set();
    const keys = missions.map((mission, i) => {
        const { title, brief, level } = mission;
        assert.equal(level.id, 'p0-' + String(i + 1).padStart(2, '0'));
        assert.equal(level.ruleVersion, 'p0.1');
        assert.ok(title.trim() && brief.trim() && brief.length <= 32);
        assert.ok(level.vehicles.length > 0 && level.vehicles.length <= 4);
        validateMap(mission);
        const ids = level.animals.map(a => a.id).sort();
        assert.deepEqual([...level.queue].sort(), ids);
        assert.deepEqual([...level.goals].sort(), ids);
        for (const animal of level.animals) {
            assert.deepEqual([animal.seats, ...animal.requiredFacilities], passengers[animal.species], level.id);
        }
        for (const car of level.vehicles) {
            assert.ok(car.facilities.length <= 1 && car.facilities.every(f => ['cold', 'tall', 'water'].includes(f)));
        }
        const loading = loadingKey(level);
        assert.ok(!loads.has(loading), level.id + ' 与前关装载条件同构');
        loads.add(loading);
        if (i >= 60) {
            assert.ok(level.queue.length <= 15, level.id + ' 超出已支持的队列显示上限');
            assert.ok(level.vehicles.every(v => v.capacity <= 7), level.id + ' 超出已支持的容量显示范围');
        }
        return { loading, topology: topologyKey(level) };
    });
    assert.equal(digest(JSON.stringify(missions.slice(0, 60))),
        '9e1cab7caad9eff9847e24c0481eaa37b9fd60d2a1b6e1301dfe44ac39abd6b0',
        '原 60 关须保持兼容，不得通过改旧关为新增关腾出指纹');
    return keys;
}

export function verifyProgression(missions, reports) {
    const seen = new Set();
    assert.equal(reports.length, missions.length);
    assert.equal(new Set(reports.map(r => r.decisionShape)).size, missions.length, '存在相同决策树');
    for (const [i, r] of reports.entries()) {
        if (i >= 5) {
            assert.ok(!seen.has(r.choiceShape), r.id + ' 删除必走步骤后，与已有选择树重合');
            assert.ok(r.riskyForks > 0 && r.stuckStates > 0, r.id + ' 缺少可辨别的走错分支');
        }
        seen.add(r.choiceShape);
        assert.equal(r.finalState.status, 'won');
        assert.deepEqual(r.finalState.queue, []);
        assert.ok(r.finalState.vehicles.every(v => v.node === null && v.passengers.length === 0));
    }
    for (const [i, chapter] of chapters.entries()) {
        const block = reports.slice(i * 20, i * 20 + 20);
        assert.ok(new Set(block.map(r => r.topology)).size >= 8, chapter + ' 站形覆盖不足');
        const mean = block.reduce((n, r) => n + r.shortestSteps, 0) / block.length;
        assert.ok(mean >= [4, 5, 6, 6, 6.5, 7][i], chapter + ' 最短解均值低于章目标');
        assert.ok(block.at(-1).shortestSteps >= [6, 7, 9, 8, 9, 10][i], chapter + ' 章末步数不足');
        for (let j = 0;j < 20;j += 5) {
            const batch = block.slice(j, j + 5);
            assert.ok(new Set(batch.map(r => r.topology)).size >= 3, '相邻五关站形过于集中');
            assert.ok(batch.some(r => r.riskyForks >= 2), '每批需有可走错的分支');
        }
    }
    const introductions = [['penguin', 3, '冷藏'], ['fox', 6, '一座'], ['otter', 21, '水源'],
    ['giraffe', 41, '高顶'], ['elephant', 43, '三座']];
    for (const [species, n, phrase] of introductions) {
        const first = missions.findIndex(m => m.level.animals.some(a => a.species === species));
        assert.equal(first, n - 1);
        assert.ok(missions[first].brief.includes(phrase));
    }
    assert.equal(new Set(missions.at(-1).level.animals.map(a => a.species)).size, 7);
}

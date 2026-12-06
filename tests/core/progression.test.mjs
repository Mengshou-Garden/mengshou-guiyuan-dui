import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Creator 运行时按无扩展名解析本地脚本。仅为 Node 22 的测试导入相同源文件。
const core = new URL('../../assets/scripts/gameplay/core/', import.meta.url).href;
const hook = registerHooks({
    resolve(specifier, context, next) {
        if (context.parentURL?.startsWith(core) && specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) {
            return next(specifier + '.ts', context);
        }
        return next(specifier, context);
    },
});
const { freshProgress, readProgress, completeMission, starsFor } = await import(core + 'progression.ts');
const { findRoute } = await import(core + 'hint.ts');
const { rescueRules } = await import(core + 'rules.ts');
hook.deregister();

function fixture(id = 'rescue') {
    const animals = Array.from({ length: 6 }, (_, i) => ({
        id: 'rabbit' + i, species: 'rabbit', seats: 1, requiredFacilities: [],
    }));
    const vehicles = [1, 1, 1, 1, 2, 3, 6].map((capacity, i) => ({
        id: 'V' + i, capacity, facilities: [], start: 'start' + i,
    }));
    const queue = animals.map(a => a.id);
    return { level: {
        id, ruleVersion: 'p0.1', animals, vehicles, queue, goals: [...queue], stops: ['stop'], exit: 'exit',
        nodes: [...vehicles.map(v => v.start), 'stop', 'exit'],
        roads: [...vehicles.map(v => ({ from: v.start, to: 'stop' })), { from: 'stop', to: 'exit' }],
    } };
}

function play(level, state, commands) {
    for (const command of commands) {
        const result = rescueRules.step(level, state, command);
        assert.equal(result.ok, true);
        state = result.state;
    }
    return state;
}

test('计星边界与无效步数', () => {
    assert.deepEqual([4, 5, 6, 7].map(n => starsFor(n, 4)), [3, 2, 1, 1]);
    for (const n of [0, -1, 1.5, NaN, Infinity, 2 ** 53]) {
        assert.equal(starsFor(n, 1), 0);
        assert.equal(starsFor(2, n), 0);
    }
    assert.equal(starsFor(2, 3), 0);
});

test('首过、同星改进、升星补差、重复过关与第二关分别结算', () => {
    const first = fixture(), second = fixture('second');
    let p = freshProgress();
    for (const [moves, best, coins] of [[5,5,1], [4,4,1], [2,2,2], [3,2,2], [2,2,2], [1,1,3]]) {
        Object.freeze(p.best);
        Object.freeze(p);
        p = completeMission(p, first, moves, 1);
        assert.equal(p.best.rescue, best);
        assert.equal(p.coins, coins);
    }
    p = completeMission(p, second, 1, 1);
    assert.equal(p.coins, 6);
    p.soundOn = false;
    const loaded = readProgress(JSON.stringify(p), [second, first]);
    assert.deepEqual(loaded, p);
    assert.deepEqual(completeMission(loaded, first, 1, 1), p);
});

test('损坏存档、错误版本与非法成绩不会解锁关卡或发币', () => {
    const mission = fixture();
    for (const raw of [null, '', '{', '[]', 'null', 'false', '{"version":2}']) {
        assert.deepEqual(readProgress(raw, [mission]), freshProgress());
    }
    for (const n of [0, -2, 0.5, 7, 2 ** 53, '1', null]) {
        const data = { version: 1, best: { rescue:n, removed:1 }, coins:999, soundOn:false };
        assert.deepEqual(readProgress(JSON.stringify(data), [mission]), { ...freshProgress(), soundOn:false });
        assert.deepEqual(completeMission(freshProgress(), mission, n, 1), freshProgress());
    }
    const belowMinimum = fixture();
    belowMinimum.level.vehicles.pop();
    const raw = JSON.stringify({ version:1, best:{ rescue:1 }, coins:3, soundOn:'yes' });
    assert.deepEqual(readProgress(raw, [belowMinimum]), freshProgress());
    assert.deepEqual(completeMission(freshProgress(), mission, 1, 2), freshProgress());
});

test('按现有关卡 ID 恢复最好成绩，余额限于合法已获星数，保留合法低余额', () => {
    const mission = fixture('__proto__');
    for (const [coins, expected] of [[999,3], [-3,0], [1,1], ['broken',3], [null,3]]) {
        const raw = JSON.stringify({ version:1, best:{ ['__proto__']:1, missing:2 }, coins, soundOn:false });
        const p = readProgress(raw, [mission]);
        assert.deepEqual(Object.keys(p.best), ['__proto__']);
        assert.equal(p.best.__proto__, 1);
        assert.equal(p.coins, expected);
        assert.equal(p.soundOn, false);
        assert.equal(completeMission(p, mission, 1, 1).coins, expected);
    }
    assert.deepEqual(Object.keys(freshProgress().best), []);
});

test('最短路适用于初态、中途、胜利和仍可操作的无解状态', () => {
    const { level } = fixture();
    const initial = rescueRules.initial(level);
    const before = JSON.stringify(initial);
    const route = findRoute(level, initial);
    assert.equal(route.length, 1);
    assert.deepEqual(findRoute(level, initial), route);
    assert.equal(JSON.stringify(initial), before);
    const won = play(level, initial, route);
    assert.deepEqual(findRoute(level, won), []);
    const mid = play(level, initial, [{ type:'selectVehicle', vehicle:'V0' }]);
    const rest = findRoute(level, mid);
    assert.equal(rest.length, 2);
    assert.equal(play(level, mid, rest).status, 'won');

    const impossible = fixture().level;
    impossible.animals[5].requiredFacilities = ['cold'];
    const start = rescueRules.initial(impossible);
    assert.equal(start.status, 'playing');
    assert.equal(findRoute(impossible, start), null);
    const stuck = play(impossible, start, [{ type:'selectVehicle', vehicle:'V6' }]);
    assert.equal(stuck.status, 'stuck');
    assert.equal(findRoute(impossible, stuck), null);
});

test('非目标可留在未满车内，目标子集入园仍能获胜', () => {
    const level = fixture().level;
    level.vehicles = level.vehicles.slice(0, 2);
    level.vehicles[0].capacity = 8;
    level.vehicles[1].facilities = ['cold'];
    level.animals[1].requiredFacilities = ['cold'];
    level.goals = [level.animals[1].id];
    level.stops.push('other');
    level.nodes.push('other');
    level.roads.push({ from:'start1', to:'other' }, { from:'other', to:'exit' });
    const start = rescueRules.initial(level);
    const route = findRoute(level, start);
    assert.equal(route.length, 2);
    const won = play(level, start, route);
    assert.equal(won.status, 'won');
    assert.deepEqual(won.vehicles[0].passengers, [level.queue[0]]);
});

test('用独立的逐分支穷举核对中途最短距离与无解判断', () => {
    const level = fixture().level;
    level.vehicles = level.vehicles.slice(2);
    const memo = new Map();
    function walk(state) {
        const key = JSON.stringify(state);
        if (memo.has(key)) return memo.get(key);
        let distance = state.status === 'won' ? 0 : Infinity;
        if (state.status === 'playing') {
            for (const { id } of level.vehicles) {
                const result = rescueRules.step(level, state, { type:'selectVehicle', vehicle:id });
                if (result.ok) distance = Math.min(distance, 1 + walk(result.state));
            }
        }
        const actual = findRoute(level, state);
        assert.equal(actual?.length ?? Infinity, distance);
        if (actual) assert.equal(play(level, state, actual).status, 'won');
        memo.set(key, distance);
        return distance;
    }
    assert.equal(walk(rescueRules.initial(level)), 1);
    assert.ok(memo.size > 10);
});

test('逐关回放当前任务包，并从最短解的每个中途点再次求解', () => {
    const missions = JSON.parse(readFileSync(new URL('../../assets/resources/missions.json', import.meta.url), 'utf8'));
    for (const { level } of missions) {
        let state = rescueRules.initial(level);
        const solution = findRoute(level, state);
        assert.ok(solution, level.id);
        for (const [i, command] of solution.entries()) {
            const hint = findRoute(level, state);
            assert.equal(hint.length, solution.length - i, level.id);
            assert.equal(play(level, state, hint).status, 'won');
            state = play(level, state, [command]);
        }
        assert.equal(state.status, 'won', level.id);
    }
});

test('完整任务包的独立记录可往返保存，升级栖息地后的余额不会被重复通关补回', () => {
    const missions = Array.from({ length: 60 }, (_, i) => fixture('campaign-' + i));
    let progress = freshProgress();
    for (const mission of missions) progress = completeMission(progress, mission, 1, 1);
    assert.equal(Object.keys(progress.best).length, 60);
    assert.equal(progress.coins, 180);
    progress.coins -= 17;
    const loaded = readProgress(JSON.stringify(progress), missions);
    assert.deepEqual(loaded, progress);
    assert.equal(completeMission(loaded, missions[59], 1, 1).coins, 163);
});

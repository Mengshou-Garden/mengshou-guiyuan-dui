import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Creator 使用无扩展名导入；Node 测试加载同一份规则与提示源码。
const core = new URL('../../assets/scripts/gameplay/core/', import.meta.url).href;
const hook = registerHooks({
    resolve(specifier, context, next) {
        if (context.parentURL?.startsWith(core) && specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) {
            return next(specifier + '.ts', context);
        }
        return next(specifier, context);
    },
});
let rescueRules;
let findRoute;
try {
    ({ rescueRules } = await import(core + 'rules.ts'));
    ({ findRoute } = await import(core + 'hint.ts'));
} finally {
    hook.deregister();
}

const missions = JSON.parse(readFileSync(
    new URL('../../assets/resources/missions.json', import.meta.url), 'utf8',
));

test('关卡包全部可达状态：独立最短距离、提示回放与无解判断一致', t => {
    assert.ok(Array.isArray(missions) && missions.length > 0, '关卡包不能为空');
    const totals = {
        levels: missions.length, states: 0, solvable: 0,
        activeUnsolvable: 0, stuck: 0, levelsWithStuck: 0, optimalSteps: 0,
    };

    for (const { level } of missions) {
        const distances = new Map();
        const visiting = new Set();
        let hasStuck = false;

        // 使用完整状态保留动物入园顺序；不复用 hint 的状态归并、
        // canDeliver 剪枝、BFS 队列或求解器生成的 solutions.json。
        // 成功操作都会缩短队列，因此可独立从所有子分支回推最短距离。
        function visit(state) {
            const key = JSON.stringify(state);
            if (distances.has(key)) return distances.get(key);
            assert.ok(!visiting.has(key), level.id + ' 出现成功操作环');
            visiting.add(key);

            let distance = state.status === 'won' ? 0 : Infinity;
            let legalMoves = 0;
            for (const { id } of level.vehicles) {
                const result = rescueRules.step(level, state, {
                    type: 'selectVehicle', vehicle: id,
                });
                if (!result.ok) continue;
                legalMoves++;
                assert.ok(result.state.queue.length < state.queue.length,
                    level.id + ' 成功操作必须推进队列');
                distance = Math.min(distance, 1 + visit(result.state));
            }
            assert.equal(legalMoves > 0, state.status === 'playing',
                level.id + ' 状态标记与可执行动作不一致');

            const route = findRoute(level, state);
            assert.equal(JSON.stringify(state), key, level.id + ' 求解修改了输入状态');
            assert.ok(route === null || Array.isArray(route), level.id + ' 提示返回值非法');
            assert.equal(route?.length ?? Infinity, distance,
                level.id + ' 提示长度或无解判断不一致：' + key);

            if (route !== null) {
                let replay = state;
                for (const command of route) {
                    const result = rescueRules.step(level, replay, command);
                    assert.ok(result.ok, level.id + ' 提示含非法操作：' + JSON.stringify(command));
                    replay = result.state;
                }
                assert.equal(replay.status, 'won', level.id + ' 提示未回放至胜利');
                assert.ok(level.goals.every(id => replay.arrived.includes(id)),
                    level.id + ' 提示结束仍有目标未入园');
                totals.solvable++;
            } else if (state.status === 'playing') {
                totals.activeUnsolvable++;
            } else {
                assert.equal(state.status, 'stuck', level.id + ' 无解终局状态非法');
                totals.stuck++;
                hasStuck = true;
            }

            visiting.delete(key);
            distances.set(key, distance);
            totals.states++;
            return distance;
        }

        const shortest = visit(rescueRules.initial(level));
        assert.ok(Number.isFinite(shortest), level.id + ' 初态无解');
        totals.optimalSteps += shortest;
        if (hasStuck) totals.levelsWithStuck++;
    }

    // 数量用于报告覆盖，不固化为断言；批准修改关卡后仍检查全部实际状态。
    t.diagnostic(JSON.stringify(totals));
});

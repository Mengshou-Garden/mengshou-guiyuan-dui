import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export function digest(text) {
    return createHash('sha256').update(text).digest('hex');
}

function command(vehicle) {
    return { type: 'selectVehicle', vehicle };
}

function replay(rules, level, route) {
    let state = rules.initial(level);
    for (const action of route) {
        const result = rules.step(level, state, action);
        assert.ok(result.ok, level.id + ' 回放失败 ' + JSON.stringify(action));
        state = result.state;
    }
    return state;
}

export function survey(rules, level) {
    const initial = rules.initial(level);
    const pending = [{ state: initial, route: [], children: [] }];
    const seen = new Map([[JSON.stringify(initial), 0]]);
    const rejectionExamples = {};
    let winner;
    let deadlock = null;
    let branchStates = 0;
    let successfulEdges = 0;
    let wonStates = 0;
    let stuckStates = 0;

    for (let i = 0;i < pending.length;i++) {
        const entry = pending[i];
        const { state, children, route } = entry;
        if (state.status === 'won') {
            wonStates++;
            winner ??= entry;
        } else if (state.status === 'stuck') {
            stuckStates++;
            deadlock ??= { route, state };
        }
        const before = JSON.stringify(state);
        for (const { id } of level.vehicles) {
            const action = command(id);
            const result = rules.step(level, state, action);
            assert.equal(JSON.stringify(state), before, '核心修改了输入快照');
            if (!result.ok) {
                rejectionExamples[result.reason] ??= result.reason === 'gate'
                    ? { route, rejected: action, gates: result.gates }
                    : { route, rejected: action };
                continue;
            }
            assert.ok(result.state.queue.length < state.queue.length, '成功点车须推进队列');
            successfulEdges++;
            const key = JSON.stringify(result.state);
            if (!seen.has(key)) {
                seen.set(key, pending.length);
                pending.push({ state: result.state, route: [...route, action], children: [] });
            }
            children.push(pending[seen.get(key)]);
        }
        assert.equal(children.length > 0, state.status === 'playing');
        if (children.length > 1) branchStates++;
    }
    assert.ok(winner, level.id + ' 无解');
    const finalState = replay(rules, level, winner.route);
    assert.deepEqual(finalState, winner.state);
    assert.deepEqual([...finalState.arrived].sort(), [...level.goals].sort());
    for (const [reason, sample] of Object.entries(rejectionExamples)) {
        const state = replay(rules, level, sample.route);
        assert.deepEqual(rules.step(level, state, sample.rejected), reason === 'gate'
            ? { ok: false, reason, gates: sample.gates }
            : { ok: false, reason });
    }
    if (deadlock) assert.deepEqual(replay(rules, level, deadlock.route), deadlock.state);

    // 子状态的队列一定更短。自底向上比较整棵成功操作树，忽略车名、物种、
    // 道路画法、拒绝原因和每步上车数量；同一状态的多个可点选项保留重数。
    let riskyForks = 0;
    for (const node of [...pending].sort((a, b) => a.state.queue.length - b.state.queue.length)) {
        const { children } = node;
        node.canWin = node.state.status === 'won' || children.some(child => child.canWin);
        if (node.canWin && children.some(child => !child.canWin)) riskyForks++;
        node.shape = children.length
            ? digest(children.map(child => child.shape).sort().join('/'))
            : node.state.status;
        const choices = children.map(child => child.choiceShape).sort();
        node.choiceShape = choices.length > 1 ? digest(choices.join('/')) : choices[0] ?? node.state.status;
    }
    return {
        id: level.id, ruleVersion: level.ruleVersion,
        shortestSteps: winner.route.length, solution: winner.route, finalState,
        reachableStates: seen.size, branchStates, successfulEdges, riskyForks,
        wonStates, stuckStates, decisionShape: pending[0].shape, choiceShape: pending[0].choiceShape, deadlock, rejectionExamples,
    };
}

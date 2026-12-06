import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

const scripts = new URL('../../assets/scripts/', import.meta.url).href;
const hook = registerHooks({
    resolve(specifier, context, next) {
        if (context.parentURL?.startsWith(scripts) && specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier))
            return next(specifier + '.ts', context);
        return next(specifier, context);
    },
});
const { freshProgress, readProgress, completeMission } = await import('../../assets/scripts/gameplay/core/progression.ts');
const { findRoute } = await import('../../assets/scripts/gameplay/core/hint.ts');
const { rescueRules } = await import('../../assets/scripts/gameplay/core/rules.ts');
hook.deregister();

const missions = JSON.parse(readFileSync(new URL('../../assets/resources/missions.json', import.meta.url), 'utf8'));

function solve(mission) {
    const { level } = mission;
    let state = rescueRules.initial(level);
    const route = findRoute(level, state);
    assert.ok(route?.length, level.id + ' must have a nonempty solution');
    for (const command of route) {
        const result = rescueRules.step(level, state, command);
        assert.equal(result.ok, true, level.id);
        state = result.state;
    }
    assert.equal(state.status, 'won', level.id);
    return route.length;
}

test('120 关真实解法连续结算，共 360 星金币且重复通关不再发奖', () => {
    assert.equal(missions.length, 120);
    let progress = freshProgress();
    for (const [index, mission] of missions.entries()) {
        const optimal = solve(mission);
        Object.freeze(progress.best);
        Object.freeze(progress);
        progress = completeMission(progress, mission, optimal, optimal);
        assert.equal(Object.keys(progress.best).length, index + 1);
        assert.equal(progress.coins, (index + 1) * 3, mission.level.id);
        assert.equal(completeMission(progress, mission, optimal, optimal), progress,
            mission.level.id + ' repeated result must not produce a reward');
    }
    assert.equal(progress.coins, 360);
    assert.deepEqual(readProgress(JSON.stringify(progress), missions), progress);
});

test('旧 60 关成绩加入 120 关包后保持原样，新章节按 ID 独立累计', () => {
    assert.equal(missions.length, 120);
    let oldProgress = freshProgress();
    for (const mission of missions.slice(0, 60)) {
        const optimal = solve(mission);
        oldProgress = completeMission(oldProgress, mission, optimal, optimal);
    }
    oldProgress.soundOn = false;
    const original = JSON.stringify(oldProgress);
    let upgraded = readProgress(original, missions);
    assert.deepEqual(upgraded, oldProgress);
    for (const mission of missions.slice(60)) assert.equal(upgraded.best[mission.level.id], undefined);

    for (const mission of missions.slice(60)) {
        const optimal = solve(mission);
        upgraded = completeMission(upgraded, mission, optimal, optimal);
    }
    assert.equal(JSON.stringify(oldProgress), original, 'expansion must not mutate the old progress object');
    for (const mission of missions.slice(0, 60))
        assert.equal(upgraded.best[mission.level.id], oldProgress.best[mission.level.id]);
    assert.equal(upgraded.coins, 360);
    assert.equal(upgraded.soundOn, false);
});

test('120 关存档不接受不存在的第 121 关或超过可获得总额的金币', () => {
    assert.equal(missions.length, 120);
    const best = Object.fromEntries(missions.map(mission => [mission.level.id, solve(mission)]));
    best['p0-121'] = 1;
    best['removed-mission'] = 1;
    const recovered = readProgress(JSON.stringify({ version: 1, best, coins: 99999, soundOn: true }), missions);
    assert.equal(Object.keys(recovered.best).length, 120);
    assert.equal(recovered.best['p0-121'], undefined);
    assert.equal(recovered.best['removed-mission'], undefined);
    assert.equal(recovered.coins, 360);

    const final = missions[119];
    const optimal = solve(final);
    const unchanged = completeMission(recovered, final, optimal - 1, optimal);
    assert.equal(unchanged, recovered, 'a score shorter than the real solution cannot add reward');
});

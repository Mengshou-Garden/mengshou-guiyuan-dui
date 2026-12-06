import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const missions = JSON.parse(readFileSync(new URL('../../assets/resources/missions.json', import.meta.url), 'utf8'));
const reports = JSON.parse(readFileSync(new URL('../../levels/solutions.json', import.meta.url), 'utf8'));

test('120 关发行包保留前 60 关完整配置，旧关 ID 与成绩标准不变', () => {
    assert.equal(missions.length, 120);
    const digest = createHash('sha256').update(JSON.stringify(missions.slice(0, 60))).digest('hex');
    assert.equal(digest, '9e1cab7caad9eff9847e24c0481eaa37b9fd60d2a1b6e1301dfe44ac39abd6b0');
    assert.deepEqual(missions.map(m => m.level.id), Array.from({ length: 120 }, (_, i) => 'p0-' + String(i + 1).padStart(2, '0')));
    assert.equal(new Set(missions.map(m => m.title)).size, 120);
    assert.equal(reports.length, 120);
    assert.deepEqual(reports.map(r => r.id), missions.map(m => m.level.id));
});

test('新增关卡使用现有画面和动物设施边界，车辆座位与全部目标守恒', () => {
    const species = new Set(['rabbit', 'fox', 'monkey', 'elephant', 'penguin', 'otter', 'giraffe']);
    for (const { level, brief } of missions.slice(60)) {
        assert.ok(level.queue.length <= 15, level.id);
        assert.equal(level.vehicles.length, 4, level.id);
        assert.ok(level.vehicles.every(v => v.capacity >= 1 && v.capacity <= 7 && v.facilities.length <= 1), level.id);
        assert.ok(level.animals.every(a => species.has(a.species)), level.id);
        assert.equal(level.vehicles.reduce((sum, v) => sum + v.capacity, 0), level.animals.reduce((sum, a) => sum + a.seats, 0), level.id);
        assert.deepEqual([...level.goals].sort(), [...level.queue].sort(), level.id);
        assert.ok(brief.length <= 32, level.id);
    }
    assert.equal(new Set(missions.at(-1).level.animals.map(a => a.species)).size, 7);
});

test('新增章节以缓坡和章末挑战形成节奏，提示搜索保持有限状态规模', () => {
    const chapters = ['山谷接力', '百兽调度', '归园庆典'];
    for (let chapter = 0; chapter < 3; chapter++) {
        const block = reports.slice(60 + chapter * 20, 80 + chapter * 20);
        assert.equal(block.length, 20);
        assert.ok(block.every(r => r.chapter === chapters[chapter]));
        assert.ok(block.every(r => r.reachableStates <= 300));
        assert.ok(block.every(r => r.riskyForks > 0 && r.stuckStates > 0));
        assert.ok(block.at(-1).shortestSteps >= [8, 9, 10][chapter]);
        for (let at = 0; at < 20; at += 5) {
            assert.equal(block[at].difficulty, '节奏缓坡');
            assert.ok(block[at].shortestSteps <= [6, 7, 8][chapter]);
        }
    }
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { rescueRules } from '../../assets/scripts/gameplay/core/rules.ts';
import { survey } from './explore.mjs';
import { loadingKey, topologyKey, validatePack, verifyProgression } from './quality.mjs';

const missions = JSON.parse(readFileSync(new URL('../../assets/resources/missions.json', import.meta.url)));
const final = missions.at(-1).level;

test('改名、等比扩座、调换车辆声明顺序，仍能识别相同装载与决策', () => {
    const copy = structuredClone(final);
    copy.vehicles.reverse();
    for (const v of copy.vehicles) {
        v.id = 'renamed-' + v.id;
        v.capacity *= 2;
        v.facilities = v.facilities.map(f => 'new-' + f);
    }
    for (const a of copy.animals) {
        a.species = 'other';
        a.seats *= 2;
        a.requiredFacilities = a.requiredFacilities.map(f => 'new-' + f);
    }
    assert.equal(loadingKey(copy), loadingKey(final));
    assert.equal(survey(rescueRules, copy).decisionShape, survey(rescueRules, final).decisionShape);
});

test('站形比较容许节点改名与顺序变化，能区分增加的通路', () => {
    const copy = structuredClone(final);
    copy.nodes = copy.nodes.reverse().map(n => 'n-' + n);
    copy.stops = copy.stops.reverse().map(n => 'n-' + n);
    copy.exit = 'n-' + copy.exit;
    for (const v of copy.vehicles) v.start = 'n-' + v.start;
    copy.roads = copy.roads.reverse().map(e => ({ from: 'n-' + e.from, to: 'n-' + e.to }));
    assert.equal(topologyKey(copy), topologyKey(final));
    copy.roads.push({ from: copy.vehicles[0].start, to: copy.stops[0] });
    assert.notEqual(topologyKey(copy), topologyKey(final));
});

test('给同一谜题增加一个必走的教学动作，仍能查出重复', () => {
    const source = missions[2].level;
    const copy = structuredClone(source);
    copy.nodes.push('probe-start', 'probe-stop');
    copy.stops.push('probe-stop');
    copy.roads.push({ from: 'probe-start', to: 'probe-stop' }, { from: 'probe-stop', to: copy.exit });
    copy.vehicles.push({ id: 'probe-car', start: 'probe-start', capacity: 1, facilities: ['water'] });
    copy.animals.push({ id: 'probe', species: 'otter', seats: 1, requiredFacilities: ['water'] });
    copy.goals.push('probe');
    copy.queue.unshift('probe');
    const before = survey(rescueRules, source);
    const after = survey(rescueRules, copy);
    assert.equal(after.shortestSteps, before.shortestSteps + 1);
    assert.notEqual(after.decisionShape, before.decisionShape);
    assert.equal(after.choiceShape, before.choiceShape);
});

test('拦住运行包中的换皮关和选择树重复', () => {
    const copy = structuredClone(missions);
    const replacement = structuredClone(copy[58]);
    replacement.level.id = copy[59].level.id;
    replacement.title = copy[59].title;
    copy[59] = replacement;
    assert.throws(() => validatePack(copy), /装载条件同构/);
    const reports = JSON.parse(readFileSync(new URL('../../levels/solutions.json', import.meta.url)));
    reports[59].choiceShape = reports[58].choiceShape;
    assert.throws(() => verifyProgression(missions, reports), /选择树重合/);
});

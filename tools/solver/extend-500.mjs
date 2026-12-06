import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { rescueRules } from '../../assets/scripts/gameplay/core/rules.ts';
import { loadingKey, topologyKey } from './quality.mjs';
import { gatesChangeDecisions, campaignTopologyKey } from './quality-500.mjs';
import { digest, survey } from './explore.mjs';
import { LEGACY_CONTENT_HASH, LEGACY_RAW_HASH, GENERATOR_SEED, SPECIES, SPECIES_NAMES, FACILITY_NAMES, titleFor, difficultyFor } from './campaign-500-config.mjs';

const hook = registerHooks({ resolve(specifier, context, next) {
    if (context.parentURL?.includes('/gameplay/core/') && specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) return next(specifier + '.ts', context);
    return next(specifier, context);
} });
const { findRoute } = await import('../../assets/scripts/gameplay/core/hint.ts');
hook.deregister();
const root = new URL('../../', import.meta.url);
const legacyRaw = readFileSync(new URL('levels/legacy-120.json', root), 'utf8');
assert.equal(digest(legacyRaw), LEGACY_RAW_HASH, '原120关原始字节变化');
const legacy = JSON.parse(legacyRaw);
assert.equal(digest(JSON.stringify(legacy)), LEGACY_CONTENT_HASH, '原120关逐字段变化');
const checkpointFile = new URL('levels/generation-500-checkpoint.json', root);
const destination = new URL('levels/campaign-500.json', root);
let seed = GENERATOR_SEED;
function random() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; }
const integer = n => Math.floor(random() * n);
const pick = values => values[integer(values.length)];
function shuffled(values) { const copy = [...values]; for (let i = copy.length - 1; i > 0; i--) { const j = integer(i + 1); [copy[i], copy[j]] = [copy[j], copy[i]]; } return copy; }
const templates = [7, 11, 5, 14, 8, 13, 10, 18, 15].map(n => legacy[n - 1]);
let output = [...legacy], selection = [];
if (process.argv.includes('--resume') && existsSync(checkpointFile)) {
    const checkpoint = JSON.parse(readFileSync(checkpointFile, 'utf8'));
    assert.equal(checkpoint.generator, 'V6.1-500-v1');
    assert.equal(digest(JSON.stringify(checkpoint.missions.slice(0, 120))), LEGACY_CONTENT_HASH);
    seed = checkpoint.seed; output = checkpoint.missions; selection = checkpoint.selection;
}
const seenLoading = new Set(output.map(m => loadingKey(m.level)));
const reports = output.map(m => survey(rescueRules, m.level));
const seenDecision = new Set(reports.map(r => r.decisionShape));
const seenChoice = new Set(reports.map(r => r.choiceShape));

function carFacilities(serial) {
    if (serial < 161) return shuffled(pick([
        [[], ['cold'], ['water'], ['tall']], [[], ['cold'], ['cold'], ['tall']],
        [[], ['water'], ['water'], ['tall']], [['cold'], ['cold'], ['water'], ['tall']],
    ]));
    const chapter = Math.floor((serial - 1) / 20);
    const pair = chapter === 8 ? ['cold', 'tall'] : chapter === 9 ? ['cold', 'water']
        : chapter === 10 ? ['water', 'tall'] : pick([['cold', 'tall'], ['cold', 'water'], ['water', 'tall']]);
    const other = ['cold', 'water', 'tall'].find(f => !pair.includes(f));
    if (serial >= 221 && serial % 4 === 0 && !(serial >= 400 && (serial % 20 === 0 || serial % 3 === 1))) {
        return shuffled([[], pair, [other, pick(pair)], [pick(pair)]]);
    }
    return shuffled([[], pair, [pick(pair)], [other]]);
}

function candidate(serial, template, constructive = false) {
    const m = structuredClone(template), level = m.level;
    level.id = 'p0-' + String(serial).padStart(2, '0');
    level.ruleVersion = serial < 161 ? 'p0.1' : 'p0.2';
    const types = carFacilities(serial);
    const kinds = Object.keys(SPECIES).filter(k => SPECIES[k][1].every(f => types.some(t => t.includes(f))));
    const length = 9 + integer(7);
    let queue = serial === 500 ? shuffled([...Object.keys(SPECIES), ...Array.from({ length: 8 }, () => pick(kinds))])
        : Array.from({ length }, () => pick(kinds));
    let planned;
    if (constructive && types.filter(t => t.length === 2).length === 1) {
        // 后期长题先构造“两个互不兼容专车交替续装 + 普通/单设施接力”的真实载荷，
        // 再用引擎求最短路。它不是把旧解复制后加必走前缀；装载/选择树仍全局去重。
        const dual = types.findIndex(t => t.length === 2), plain = types.findIndex(t => !t.length);
        const waterline = types.findIndex(t => t.length === 1 && !types[dual].includes(t[0]));
        const single = types.findIndex((t, i) => t.length === 1 && i !== waterline);
        const special = facility => Object.keys(SPECIES).find(k => SPECIES[k][1][0] === facility);
        const dualKinds = shuffled(types[dual]).map(special), otherKind = special(types[waterline][0]);
        const dualCount = 3 + integer(2);
        const d = [dualKinds[0], dualKinds[1], pick(dualKinds)];
        if (dualCount === 4) d.push(pick(dualKinds));
        const first = [], order = integer(2);
        for (let i = 0; i < 3; i++) {
            if (!order) first.push([dual, d[i]], [waterline, otherKind]);
            else first.push([waterline, otherKind], [dual, d[i]]);
        }
        if (dualCount === 4) first.push([dual, d[3]]);
        const ordinary = pick([['monkey', 'elephant', 'fox', 'rabbit'], ['fox', 'elephant', 'monkey', 'rabbit'], ['rabbit', 'elephant', 'monkey', 'fox']]);
        planned = [...first, [plain, ordinary[0]], [single, special(types[single][0])],
            [plain, ordinary[1]], [single, special(types[single][0])], [plain, ordinary[2]], [plain, ordinary[3]]];
        queue = planned.map(([, kind]) => kind);
    }
    if (new Set(queue).size < 4 || new Set(queue.flatMap(k => SPECIES[k][1])).size < 2) return null;
    const allocation = [0, 0, 0, 0];
    for (const [i, kind] of queue.entries()) {
        const [seats, needs] = SPECIES[kind];
        const possible = types.map((f, i) => needs.every(n => f.includes(n)) && allocation[i] + seats <= 7 ? i : -1).filter(i => i >= 0);
        if (!possible.length) return null;
        const target = planned ? planned[i][0] : pick(possible);
        if (!possible.includes(target)) return null;
        allocation[target] += seats;
    }
    if (allocation.some(n => n < 1)) return null;
    const counts = {};
    level.animals = queue.map(kind => ({ id: kind + (counts[kind] = (counts[kind] ?? 0) + 1), species: kind, seats: SPECIES[kind][0], requiredFacilities: [...SPECIES[kind][1]] }));
    level.queue = level.animals.map(a => a.id); level.goals = [...level.queue];
    level.vehicles = level.vehicles.map((v, i) => ({ ...v, capacity: allocation[i], facilities: [...types[i]] }));
    m.title = titleFor(serial);
    return m;
}

function dualUsed(level, route) {
    const needs = new Map(level.vehicles.map(v => [v.id, new Set()]));
    const animals = new Map(level.animals.map(a => [a.id, a]));
    let state = rescueRules.initial(level);
    for (const command of route) {
        const result = rescueRules.step(level, state, command); if (!result.ok) return false;
        for (const e of result.events) if (e.type === 'boarded') for (const f of animals.get(e.animal).requiredFacilities) needs.get(e.vehicle).add(f);
        state = result.state;
    }
    return level.vehicles.every(v => v.facilities.length < 2 || v.facilities.every(f => needs.get(v.id).has(f)));
}

function addGates(level, route, serial) {
    const departures = new Map(), firstSelections = new Map(), firstStopUse = new Map();
    let state = rescueRules.initial(level);
    for (const [i, command] of route.entries()) {
        firstSelections.set(command.vehicle, firstSelections.get(command.vehicle) ?? i);
        const result = rescueRules.step(level, state, command); if (!result.ok) return false;
        for (const event of result.events) {
            if (event.type === 'departed') departures.set(event.vehicle, i);
            if (event.type === 'parked') firstStopUse.set(event.stop, firstStopUse.get(event.stop) ?? i);
        }
        state = result.state;
    }
    const requireTwo = serial === 301 || (serial >= 301 && serial % 3 === 1);
    // 双前置与双闸门交替加深；四车棋盘不把两种限制总是堆在同一题。
    const count = serial >= 361 && serial % 4 === 0 && !requireTwo ? 2 : 1;
    const roadOptions = [];
    for (const road of level.roads) {
        const target = level.vehicles.find(v => v.start === road.from);
        if (!target) continue;
        const before = serial === 261
            ? [...departures].filter(([id, i]) => id !== target.id && i < firstSelections.get(target.id)).map(([id]) => id)
            : level.vehicles.filter(v => v.id !== target.id).map(v => v.id);
        if (before.length >= (requireTwo ? 2 : 1)) roadOptions.push({ road, before });
    }
    function canDepartWithoutStop(car, closed) {
        const reaches = (start, end, excludeExit = false) => {
            const pending = [start], seen = new Set(pending);
            for (let i = 0; i < pending.length; i++) for (const edge of level.roads) {
                if (edge.from !== pending[i] || edge.from === closed || edge.to === closed || seen.has(edge.to)
                    || (excludeExit && edge.to === level.exit)) continue;
                pending.push(edge.to); seen.add(edge.to);
            }
            return seen.has(end);
        };
        return level.stops.some(stop => stop !== closed && reaches(car.start, stop, true) && reaches(stop, level.exit));
    }
    const stopOptions = level.stops.map(stop => ({ stop, before: (serial === 261 ? [...departures]
        .filter(([, i]) => i < (firstStopUse.get(stop) ?? route.length)).map(([id]) => id) : level.vehicles.map(v => v.id))
        .filter(id => canDepartWithoutStop(level.vehicles.find(v => v.id === id), stop)) }))
        .filter(option => option.before.length >= (requireTwo ? 2 : 1));
    let available = shuffled([...roadOptions.map(option => ({ ...option, kind: 'road' })), ...stopOptions.map(option => ({ ...option, kind: 'stop' }))]);
    // 261 简单有向路口；其后每五关安排停靠位示范，避免闸门全落在同一交互上。
    if (serial === 261) available = available.filter(option => option.kind === 'road');
    else if (serial % 5 === 2 && stopOptions.length >= count) available = available.filter(option => option.kind === 'stop');
    if (available.length < count) return false;
    for (const option of available.slice(0, count)) {
        const requiresDeparted = shuffled(option.before).slice(0, requireTwo ? 2 : 1).sort();
        if (option.kind === 'road') (level.roadGates ??= []).push({ ...option.road, requiresDeparted });
        else (level.stopGates ??= []).push({ stop: option.stop, requiresDeparted });
    }
    return true;
}

function briefFor(m, serial) {
    const { level } = m, count = level.queue.length;
    if (serial === 161) return `送${count}只入园。双设施车可同时照顾企鹅和长颈鹿。`;
    if (serial === 261) return `送${count}只入园。标记车辆满载出站，才会打开路口。`;
    if (serial === 301) return `送${count}只入园。两辆前置车都出站，闸门才开放。`;
    const tail = level.animals.at(-1), dual = level.vehicles.find(v => v.facilities.length === 2);
    const briefs = [
        '先看队首，再比较各车余座。','半满车占住车位，安排好续装。',
        `${SPECIES_NAMES[tail.species]}排在队尾，给它留够座位。`,
        dual ? `${dual.facilities.map(f => FACILITY_NAMES[f]).join('和')}共用座位，先算总数。` : '专用车要留给后面的来客。',
        '先看路口，再安排进站顺序。','半满车可以再点，记得回头续装。',
        '能装队首，也要接上后面的动物。','每辆车满载后自动出发。',
        level.stopGates ? '先送前置车辆，再用新停靠位。' : level.roadGates ? '真正出站才开闸，点击不会提前开放。' : '有序接送，别让最后一组落单。',
        '卡住时免费撤回，换个顺序试试。',
    ];
    return `送${count}只入园。` + briefs[(serial - 121) % briefs.length];
}

for (let serial = output.length + 1; serial <= 500; serial++) {
    const within = (serial - 1) % 20, chapter = Math.floor((serial - 1) / 20), target = difficultyFor(serial);
    const template = within === 19 ? legacy[59] : templates[(within + chapter * 3) % templates.length];
    let chosen, result, attempts = 0;
    const rejected = {};
    const skip = name => { rejected[name] = (rejected[name] ?? 0) + 1; };
    while (attempts++ < 400000) {
        // 某些旧串行站形与停靠闸门组合必然闭锁；扩大图形候选而不放宽质量门禁。
        const variant = serial >= 261 && attempts > 8000
            ? templates[(within + chapter * 3 + Math.floor(attempts / 8000)) % templates.length] : template;
        const m = candidate(serial, variant, serial >= 400 && attempts % 3 === 0); if (!m) { skip('allocation'); continue; }
        let route = findRoute(m.level, rescueRules.initial(m.level));
        if (!route || route.length < target.min || route.length > target.max) { skip('base-route'); continue; }
        if (serial >= 161 && !dualUsed(m.level, route)) { skip('dual-use'); continue; }
        if (serial >= 261) {
            if (!addGates(m.level, route, serial)) { skip('gate-options'); continue; }
            route = findRoute(m.level, rescueRules.initial(m.level));
            if (!route || route.length < target.min || route.length > target.max || !dualUsed(m.level, route)) { skip('gated-route'); continue; }
        }
        const loading = loadingKey(m.level); if (seenLoading.has(loading)) { skip('loading-duplicate'); continue; }
        const report = survey(rescueRules, m.level);
        if (report.riskyForks < target.risky || !report.stuckStates || report.reachableStates > 1000) { skip('risk-or-size'); continue; }
        if (serial >= 261 && !gatesChangeDecisions(rescueRules, m.level, report.decisionShape)) { skip('gate-no-effect'); continue; }
        if (seenDecision.has(report.decisionShape) || seenChoice.has(report.choiceShape)) { skip('decision-duplicate'); continue; }
        m.brief = briefFor(m, serial); assert.ok(m.brief.length <= 32);
        chosen = m; result = { ...report, loading, topology: campaignTopologyKey(m.level) }; break;
    }
    assert.ok(chosen, `第${serial}关没有符合全部条件的候选；保留检查，不填重复关 ${JSON.stringify(rejected)}`);
    output.push(chosen); reports.push(result);
    seenLoading.add(result.loading); seenDecision.add(result.decisionShape); seenChoice.add(result.choiceShape);
    selection.push({ number: serial, attempts, kind: target.kind, shortestSteps: result.shortestSteps,
        states: result.reachableStates, riskyForks: result.riskyForks, loading: result.loading,
        decisionShape: result.decisionShape, choiceShape: result.choiceShape, ruleVersion: chosen.level.ruleVersion });
    // 中间检查点只用于继续构建，不进入运行包，也不冒充已完成500关。
    if (process.argv.includes('--write')) writeFileSync(checkpointFile, JSON.stringify({ generator: 'V6.1-500-v1', seed, missions: output, selection }));
    console.log(JSON.stringify(selection.at(-1)));
}
assert.equal(output.length, 500);
assert.equal(digest(JSON.stringify(output.slice(0, 120))), LEGACY_CONTENT_HASH);
if (process.argv.includes('--write')) {
    writeFileSync(destination, JSON.stringify(output, null, 2) + '\n');
    writeFileSync(new URL('levels/generation-500-report.json', root), JSON.stringify({ generator: 'V6.1-500-v1', seed: GENERATOR_SEED,
        levels: 500, added: 380, legacyContentHash: LEGACY_CONTENT_HASH, campaignHash: digest(JSON.stringify(output)), selection }, null, 2) + '\n');
}
console.log(JSON.stringify({ status: 'generated-and-solved', count: output.length, campaignHash: digest(JSON.stringify(output)),
    states: reports.reduce((n, r) => n + r.reachableStates, 0), shortestSteps: reports.reduce((n, r) => n + r.shortestSteps, 0) }));

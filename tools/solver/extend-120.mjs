import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { rescueRules } from '../../assets/scripts/gameplay/core/rules.ts';
import { loadingKey, topologyKey } from './quality.mjs';
import { digest, survey } from './explore.mjs';

const hook = registerHooks({ resolve(specifier, context, next) {
    if (context.parentURL?.includes('/gameplay/core/') && specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier))
        return next(specifier + '.ts', context);
    return next(specifier, context);
} });
const { findRoute } = await import('../../assets/scripts/gameplay/core/hint.ts');
hook.deregister();

// 固定种子 + 全部真实规则求解，重复执行得到相同扩展。不得改写已发行前 60 关。
const root = new URL('../../', import.meta.url);
const destination = new URL('assets/resources/missions.json', root);
const base = JSON.parse(readFileSync(destination, 'utf8')).slice(0, 60);
assert.equal(digest(JSON.stringify(base)), '9e1cab7caad9eff9847e24c0481eaa37b9fd60d2a1b6e1301dfe44ac39abd6b0');
let seed = 0x12026061;
function random() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; }
function integer(n) { return Math.floor(random() * n); }
function pick(a) { return a[integer(a.length)]; }
function shuffled(a) { const copy = [...a]; for (let i = copy.length - 1; i > 0; i--) { const j = integer(i + 1); [copy[i], copy[j]] = [copy[j], copy[i]]; } return copy; }
const species = {
    rabbit: [1, []], fox: [1, []], monkey: [2, []], elephant: [3, []],
    penguin: [1, ['cold']], otter: [1, ['water']], giraffe: [2, ['tall']],
};
const names = { rabbit: '兔子', fox: '狐狸', monkey: '猴子', elephant: '大象', penguin: '企鹅', otter: '水獭', giraffe: '长颈鹿' };
const facilities = { cold: '冷藏', water: '水源', tall: '高顶' };
const titles = [
    '山谷的新委托','竹影接力站','岔路边的约定','松果小站','谷口的远行客',
    '吊桥前的队伍','溪岸双车道','山风里的空座','回声转运点','午后的山谷来信',
    '石桥边等一等','半车同行','树荫下的选择','山麓接力赛','向日葵停靠点',
    '夕照里的回程','山谷巡回巴士','星光下的调度','最后一段坡路','山谷接力完成',
    '百兽调度上岗','三个方向的来客','岸边的高个子','冷藏车的预留座','四车联络站',
    '大脚印和小脚印','栈桥边的等待','蓄水车先别走','树冠与冰湾','周末接送高峰',
    '狭路分流计划','站台里的默契','长队里的短选择','先送哪一组','隔站再相逢',
    '最后几个空座','远方来客齐聚','百兽同行之夜','总调度的考验','百兽调度完成',
    '归园庆典筹备','花环下的车站','七彩路线图','庆典前的接力','草地宾客到站',
    '双车位的舞步','冰湾代表来了','高草原的请柬','林间晚会巴士','第一排空座',
    '灯笼下的岔路','庆典专线','归园倒数时刻','满载一车心愿','三方接力邀请',
    '大家都在等你','庆典前最后准备','一路送到家','归园庆典前夜','百兽归园大庆典',
];

const seenLoading = new Set(base.map(m => loadingKey(m.level)));
const oldReports = base.map(m => survey(rescueRules, m.level));
const seenDecision = new Set(oldReports.map(r => r.decisionShape));
const seenChoice = new Set(oldReports.map(r => r.choiceShape));
// 这些站形来自旧包，经几何检查；新增决策由新的配车、队列与站形组合产生。
const templates = [7, 11, 5, 14, 8, 13, 10, 18, 15].map(n => base[n - 1]);
const output = [...base];
const selection = [];

function candidate(template, chapter, serial) {
    const m = structuredClone(template);
    const level = m.level;
    level.id = 'p0-' + String(serial).padStart(2, '0');
    const types = chapter === 0
        ? pick([['', '', 'cold', 'cold'], ['', '', 'water', 'tall'], ['', 'cold', 'water', 'tall'], ['', 'water', 'water', 'tall'], ['', 'cold', 'cold', 'tall']])
        : pick([['', 'cold', 'water', 'tall'], ['', 'cold', 'water', 'tall'], ['tall', 'cold', 'water', 'tall'], ['cold', 'cold', 'water', 'tall']]);
    const carTypes = shuffled(types);
    const kinds = Object.keys(species).filter(k => species[k][1].every(f => carTypes.includes(f)));
    const length = 8 + integer(8);
    const queue = serial === 120 ? shuffled([...Object.keys(species), ...Array.from({ length: 8 }, () => pick(kinds))])
        : Array.from({ length }, () => pick(kinds));
    if (new Set(queue).size < (chapter === 0 ? 4 : 5)) return null;
    if (new Set(queue.flatMap(k => species[k][1])).size < chapter + 1) return null;
    const allocation = [0, 0, 0, 0];
    for (const kind of queue) {
        const [seats, needs] = species[kind];
        const possible = carTypes.map((f, i) => needs.every(n => n === f) && allocation[i] + seats <= 7 ? i : -1).filter(i => i >= 0);
        if (!possible.length) return null;
        allocation[pick(possible)] += seats;
    }
    if (allocation.some(n => n < 1)) return null;
    const counts = {};
    level.animals = queue.map(kind => ({ id: kind + (counts[kind] = (counts[kind] ?? 0) + 1), species: kind, seats: species[kind][0], requiredFacilities: [...species[kind][1]] }));
    level.queue = level.animals.map(a => a.id);
    level.goals = [...level.queue];
    level.vehicles = level.vehicles.map((v, i) => ({ ...v, capacity: allocation[i], facilities: carTypes[i] ? [carTypes[i]] : [] }));
    return m;
}

function briefFor(m, index) {
    const a = m.level.animals;
    const head = a[0], tail = a.at(-1);
    const special = a.find(x => x.requiredFacilities.length);
    const hint = [
        '先看队首，再比较四辆车的余座。',
        '半满车会占住车位，安排好续装。',
        `${names[tail.species]}排在队尾，给它留够座位。`,
        `${names[special.species]}需要${facilities[special.requiredFacilities[0]]}，别让专车提前满。`,
        `队首${names[head.species]}占${head.seats}座，装完后谁接着上？`,
        '先看路口，再决定哪辆车先进站。',
        '半满车可以再点，别忘了回头续装。',
        '车能装下队首，也要接得上后面的动物。',
        '每辆车都要满载才能出发，先算好余座。',
        '最后一组也要送达，检查专车还能接谁。',
    ][index % 10];
    return `送${a.length}只入园。${hint}`;
}

for (let index = 0; index < 60; index++) {
    const chapter = Math.floor(index / 20), within = index % 20;
    const final = within === 19;
    const breathing = within % 5 === 0;
    const min = final ? [8, 9, 10][chapter] : breathing ? [5, 6, 6][chapter] : [6, 7, 7][chapter];
    const max = final ? 12 : breathing ? [6, 7, 8][chapter] : [8, 9, 10][chapter];
    const template = final ? base[59] : templates[(within + chapter * 3) % templates.length];
    let chosen, result, attempts = 0;
    while (attempts++ < 250000) {
        const m = candidate(template, chapter, index + 61);
        if (!m) continue;
        const initial = rescueRules.initial(m.level);
        const route = findRoute(m.level, initial);
        if (!route || route.length < min || route.length > max) continue;
        const loading = loadingKey(m.level);
        if (seenLoading.has(loading)) continue;
        const report = survey(rescueRules, m.level);
        if (report.riskyForks < (final ? 4 : breathing ? 1 : 2) || report.stuckStates === 0 || report.reachableStates > 300) continue;
        if (seenDecision.has(report.decisionShape) || seenChoice.has(report.choiceShape)) continue;
        chosen = m; result = { ...report, loading, topology: topologyKey(m.level) }; break;
    }
    assert.ok(chosen, `第 ${index + 61} 关未找到符合约束的关卡；不得放宽重复检查`);
    chosen.title = titles[index]; chosen.brief = briefFor(chosen, index);
    assert.ok(chosen.brief.length <= 32);
    output.push(chosen);
    seenLoading.add(result.loading); seenDecision.add(result.decisionShape); seenChoice.add(result.choiceShape);
    selection.push({ number: index + 61, attempts, shortestSteps: result.shortestSteps, states: result.reachableStates, riskyForks: result.riskyForks });
    console.log(JSON.stringify(selection.at(-1)));
}
assert.equal(output.length, 120);
if (process.argv.includes('--write')) writeFileSync(destination, JSON.stringify(output, null, 2) + '\n');
else console.log('只验证候选；加 --write 才更新运行时关卡。');
console.log(JSON.stringify({ seed: '0x12026061', added: selection.length, totalStates: selection.reduce((n, r) => n + r.states, 0), totalSteps: selection.reduce((n, r) => n + r.shortestSteps, 0), packDigest: digest(JSON.stringify(output)) }));

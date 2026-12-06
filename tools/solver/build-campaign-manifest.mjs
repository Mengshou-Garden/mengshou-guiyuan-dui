import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { digest, survey } from './explore.mjs';
import { rescueRules } from '../../assets/scripts/gameplay/core/rules.ts';
import { validateCampaign, verifyCampaign } from './quality-500.mjs';
import { CHAPTERS, LEGACY_RAW_HASH, LEGACY_CONTENT_HASH } from './campaign-500-config.mjs';

const root = new URL('../../', import.meta.url), write = process.argv.includes('--write');
const missions = JSON.parse(readFileSync(new URL('levels/campaign-500.json', root), 'utf8'));
const keys = validateCampaign(missions);
const reports = missions.map((mission, i) => ({ number: i + 1, title: mission.title, chapter: Math.floor(i / 20) + 1,
    ...keys[i], ...survey(rescueRules, mission.level) }));
const chapters = verifyCampaign(missions, reports, rescueRules);
const species = ['rabbit', 'fox', 'monkey', 'elephant', 'penguin', 'otter', 'giraffe'];
const carOrders = [...new Set(missions.map(m => JSON.stringify(m.level.vehicles.map(v => v.id))))].map(s => JSON.parse(s));
const groups = [];
for (let start = 0; start < 500; start += 100) {
    const id = 'levels' + String(start + 1).padStart(3, '0'), content = JSON.stringify(missions.slice(start, start + 100));
    const group = { id, start, end: start + 100, count: 100, assetKey: 'missions', contentHash: digest(content) };
    groups.push(group);
    if (write) {
        const dir = new URL('levels/runtime-packs/' + id + '/', root); mkdirSync(dir, { recursive: true });
        writeFileSync(new URL('missions.json', dir), content);
    }
}
const rows = missions.map((m, i) => {
    const collection = Object.fromEntries(species.map(kind => [kind, 0]));
    const animals = new Map(m.level.animals.map(a => [a.id, a]));
    for (const id of m.level.goals) collection[animals.get(id).species]++;
    return [m.title, m.brief, keys[i].contentHash, reports[i].shortestSteps, m.level.queue.length,
        carOrders.findIndex(order => JSON.stringify(order) === JSON.stringify(m.level.vehicles.map(v => v.id))), species.map(kind => collection[kind])];
});
const campaignHash = digest(JSON.stringify(missions));
const source = `// 由 tools/solver/build-campaign-manifest.mjs 从500份真实回放生成。禁止手改。\n`
    + `import type { CampaignEntry, CampaignGroup } from '../../contracts/Campaign';\n`
    + `export type { CampaignEntry, CampaignGroup } from '../../contracts/Campaign';\n`
    + `export const CAMPAIGN_CONTENT_HASH = '${campaignHash}';\n`
    + `export const CAMPAIGN_LEGACY_HASH = '${LEGACY_CONTENT_HASH}';\n`
    + `export const CAMPAIGN_GROUPS: readonly CampaignGroup[] = Object.freeze(${JSON.stringify(groups)}.map(group => Object.freeze({ ...group, assetKey: 'missions' as const })));\n`
    + `export const CAMPAIGN_CHAPTERS = Object.freeze(${JSON.stringify(CHAPTERS)});\n`
    + `const species = ${JSON.stringify(species)};\n`
    + `const carOrders: readonly (readonly string[])[] = Object.freeze(${JSON.stringify(carOrders)}.map(ids => Object.freeze(ids)));\n`
    + `const rows: readonly (readonly [string, string, string, number, number, number, readonly number[]])[] = [\n`
    + rows.map(row => JSON.stringify(row)).join(',\n') + '\n];\n'
    + `export const CAMPAIGN_ENTRIES: readonly CampaignEntry[] = Object.freeze(rows.map((row, index) => {\n`
    + `    const collection: Record<string, number> = Object.create(null);\n`
    + `    row[6].forEach((count, i) => { if (count) collection[species[i]] = count; });\n`
    + `    return Object.freeze({ index, id: 'p0-' + String(index + 1).padStart(2, '0'), title: row[0], brief: row[1],\n`
    + `        chapter: Math.floor(index / 20) + 1, group: CAMPAIGN_GROUPS[Math.floor(index / 100)].id, assetKey: 'missions' as const,\n`
    + `        ruleVersion: index < 160 ? 'p0.1' as const : 'p0.2' as const, contentHash: row[2], optimalSteps: row[3], maxMoves: row[4],\n`
    + `        vehicleIds: carOrders[row[5]], collection: Object.freeze(collection) });\n`
    + `}));\n`
    + `const byId = new Map(CAMPAIGN_ENTRIES.map(entry => [entry.id, entry] as const));\n`
    + `export function campaignEntry(id: string): CampaignEntry | undefined { return byId.get(id); }\n`;
const manifestPath = new URL('assets/scripts/gameplay/core/CampaignManifest.ts', root);
const report = { version: 'V6.1', levels: 500, legacy: { rawHash: LEGACY_RAW_HASH, contentHash: LEGACY_CONTENT_HASH, frozen: 120 }, campaignHash,
    groupBytes: groups.map(g => ({ id: g.id, bytes: Buffer.byteLength(JSON.stringify(missions.slice(g.start, g.end))) })),
    manifestSourceBytes: Buffer.byteLength(source),
    totals: { shortestSteps: reports.reduce((n, r) => n + r.shortestSteps, 0), reachableStates: reports.reduce((n, r) => n + r.reachableStates, 0),
        riskyForks: reports.reduce((n, r) => n + r.riskyForks, 0), loadingFingerprints: new Set(reports.map(r => r.loading)).size,
        decisionFingerprints: new Set(reports.map(r => r.decisionShape)).size, choiceFingerprints: new Set(reports.map(r => r.choiceShape)).size },
    mechanics: {
        dualFacilityLevels: missions.filter(m => m.level.vehicles.some(v => v.facilities.length === 2)).length,
        roadGateLevels: missions.filter(m => m.level.roadGates?.length).length,
        stopGateLevels: missions.filter(m => m.level.stopGates?.length).length,
        multipleGateLevels: missions.filter(m => (m.level.roadGates?.length ?? 0) + (m.level.stopGates?.length ?? 0) > 1).length,
        twoPrerequisiteLevels: missions.filter(m => [...(m.level.roadGates ?? []), ...(m.level.stopGates ?? [])].some(g => g.requiresDeparted.length === 2)).length,
    },
    chapters, realDeviceTested: false, unaidedPlayerTested: false,
    scope: '真实规则全状态穷举、初态最短解与回放、装载/决策/选择去重；不等同人工好玩度或微信真机验收' };
if (write) {
    writeFileSync(manifestPath, source);
    writeFileSync(new URL('levels/solutions-500.json', root), JSON.stringify(reports, null, 2) + '\n');
    writeFileSync(new URL('levels/quality-500-report.json', root), JSON.stringify(report, null, 2) + '\n');
    writeFileSync(new URL('levels/campaign-groups.json', root), JSON.stringify(groups, null, 2) + '\n');
    writeFileSync(new URL('levels/runtime-packs/manifest.json', root), JSON.stringify({ version: 1, contentHash: campaignHash, groups }, null, 2) + '\n');
    const lines = ['# 萌兽归园队 V6.1：500关实际关卡清单', '',
        '本表由当前规则引擎逐关穷举与真实回放生成。前120关原始数据冻结；121–160沿用p0.1，161开始双设施，261开始出站闸门，301介绍两辆前置车同时满足。', '',
        '最短步数是成功调度次数，不是时间限制。无效点击不扣步，免费撤回不花币。节点数、险岔数描述程序结构，不能代替真人无指导试玩。', '',
        '## 交付边界', '',
        '500关均有合法最短解及全量可达状态报告；装载同构、完整决策树、删除强制步骤后的选择树均检查。首五关保留旧教学结构（其中一对既有折叠选择树相同），新增380关没有重复。', '',
        '正式包只有轻量目录与每100关一个数据组；本文件和 solutions-500.json 属于开发验证资料，不进入游戏运行包。旧关索引、vehicleId和声明顺序完全保持。', '',
        '双设施共用车辆座位。路口/停靠位仅在所有指定车辆真正出站后开放；停靠位闭锁时也不能穿行；满载但出口受阻时整次调度拒绝，不产生扣步或半完成状态。', '',
        '本轮程序验证不等于 Creator 新导出、微信真机或人工好玩度验收。', ''];
    for (const chapter of chapters) {
        lines.push(`## ${chapter.chapter}. ${chapter.title}`, '',
            `第${chapter.first}–${chapter.last}关；平均最短${chapter.shortestMean.toFixed(2)}步，最大可达状态${chapter.reachableMax}。`, '',
            '|关|名称|最短步|一条最短解|状态数|险岔|规则|', '|---:|---|---:|---|---:|---:|---|');
        for (const r of reports.slice(chapter.first - 1, chapter.last)) lines.push(`|${r.number}|${r.title}|${r.shortestSteps}|${r.solution.map(c => c.vehicle).join(' → ')}|${r.reachableStates}|${r.riskyForks}|${r.ruleVersion}|`);
        lines.push('');
    }
    lines.push('## 复验', '', '```bash', 'node --experimental-strip-types tools/solver/build-campaign-manifest.mjs',
        'node --experimental-strip-types --test tests/core/campaign-500.test.mjs tests/core/p02-rules.test.mjs tests/core/hint-budget.test.mjs', '```', '');
    writeFileSync(new URL('levels/LEVEL-500清单.md', root), lines.join('\n'));
} else {
    assert.equal(readFileSync(manifestPath, 'utf8'), source, '目录与真实关卡不符');
    assert.deepEqual(JSON.parse(readFileSync(new URL('levels/solutions-500.json', root))), reports);
    assert.deepEqual(JSON.parse(readFileSync(new URL('levels/quality-500-report.json', root))), report);
    for (const group of groups) assert.equal(readFileSync(new URL(`levels/runtime-packs/${group.id}/missions.json`, root), 'utf8'), JSON.stringify(missions.slice(group.start, group.end)));
}
console.log(JSON.stringify(report, null, 2));

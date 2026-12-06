import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { survey } from './explore.mjs';
import { chapters, validatePack, verifyProgression } from './quality.mjs';

const root = new URL('../../', import.meta.url);
const missions = JSON.parse(readFileSync(new URL('assets/resources/missions.json', root), 'utf8'));
const { values } = parseArgs({
    options: {
        data: { type: 'boolean' }, rules: { type: 'string' }, write: { type: 'boolean' },
    }
});
const keys = validatePack(missions);
const labels = ['满载教学', '座位判断', '预留冷藏车', '双车位续装', '窄路综合'];

function difficulty(report, i) {
    if (i >= 60 && (i + 1) % 20 === 0) return '章末挑战';
    if (i >= 60 && i % 5 === 0) return '节奏缓坡';
    if (i < labels.length) return labels[i];
    if ([5, 20, 40, 42].includes(i)) return '物种教学';
    if (report.shortestSteps >= 8 || report.riskyForks >= 6) return '进阶';
    if (report.shortestSteps >= 6 || report.riskyForks >= 4) return '综合';
    return '巩固';
}

function checklist(reports) {
    const lines = ['# LEVEL-120 关卡清单', '',
        '本清单由求解器从运行时资源重建。点车顺序是从初态回放到全员入园的一条最短解。',
        '分支是有两辆或更多车可成功装载的局面。险岔是既有通关后续又有必败选项的局面。死锁数按不同终局快照计。', ''];
    for (const chapter of chapters) {
        const group = reports.filter(r => r.chapter === chapter);
        const mean = group.reduce((n, r) => n + r.shortestSteps, 0) / group.length;
        lines.push('## ' + chapter, '', '本章有 ' + new Set(group.map(r => r.topology)).size
            + ' 种站形。平均最短 ' + mean.toFixed(2) + ' 步。', '',
            '|关卡|任务|难度|最短步数|一条最短解|可达状态|分支|险岔|死锁|',
            '|---:|---|---|---:|---|---:|---:|---:|---:|');
        for (const r of group) {
            const route = r.solution.map(c => c.vehicle).join(' → ');
            lines.push('|' + [r.number, r.title, r.difficulty, r.shortestSteps, route, r.reachableStates,
            r.branchStates, r.riskyForks, r.stuckStates].join('|') + '|');
        }
        lines.push('');
    }
    lines.push('## 复验与集成', '',
        '运行资源是一个按出场顺序排列的 Mission 数组。原 60 关逐字段保持不变，每连续二十关构成一章，共六章。全部动物均为通关目标。', '',
        '每关主目标是全部动物入园，可选目标是以最短成功调度次数取得三星。没有强制行动上限；最短解得三星，多一步得两星，再多得一星，失败操作不算成功调度。表中最短步数同时是三星行动预算。', '',
        '兔和狐各占一座，猴占两座，象占三座。企鹅需一座冷藏，水獭需一座水源，长颈鹿需两座高顶。每辆车至多带一种专用设施。三种设施的首次教学分别见第 3、21、41 关。', '',
        '从项目根目录运行以下两条命令，即可比对一百二十份回放与本清单，并检查去重反例。调整关卡后，可给第一条命令加 `--write` 重建两份报告。', '',
        '```powershell', 'node --experimental-strip-types tools/solver/solve.mjs',
        'node --experimental-strip-types --test tools/solver/quality.test.mjs tests/core/rules.test.mjs', '```', '',
        '每关保存配车与队列指纹、站形指纹、最短解、终局快照、死锁路线和各类拒绝样例。先检查换名、换肤和同比扩座后的装载等价，再比较所有合法点车展开的胜负树。第 6–120 关另将只有一个选择的步骤全部折叠，再与前关逐一比对。', '',
        '每五关至少含三种站形，且至少一关含两处可选错的分支状态。新增三章的最短解均值至少为 6、6.5、7 步，章末至少为 8、9、10 步；每五关的开头安排较短缓坡。程序难度只描述操作和决策结构，不代表人类主观难度或好玩程度，仍需真实玩家无指导试玩。', '',
        '第 120 关全员入园后显示最终完成；旧第 60 关仍保留历史关名，但不再作为全游戏终点。新增关采用既有七物种、四车种及不超过十五只动物的画面范围；不借新增机制或放宽去重标准凑关数。', '',
        '[逐关机器回放](solutions.json)', '',
        '## 新增内容复现', '',
        '运行 `node --experimental-strip-types tools/solver/extend-120.mjs` 可在内存中重做固定种子筛选；加 `--write` 才会写入关卡。随后执行 `node --experimental-strip-types tools/solver/solve.mjs --write` 重建报告。生产器只读前 60 关作为冻结基线，筛选仍用真实规则与相同去重标准；不会读取旧 solutions 来伪造新结果。', '');
    return lines.join('\n');
}

if (values.data) {
    assert.ok(!values.write && !values.rules, '--data 仅检查静态配置');
    console.log('120 关静态检查通过，已核对座位、设施、路网坐标及装载去重结果。');
} else {
    const source = values.rules ? pathToFileURL(resolve(values.rules)) : new URL('assets/scripts/gameplay/core/rules.ts', root);
    const { rescueRules } = await import(source.href);
    const reports = missions.map(({ level, title }, i) => {
        const result = survey(rescueRules, level);
        return {
            number: i + 1, chapter: chapters[Math.floor(i / 20)], title, difficulty: difficulty(result, i),
            ...keys[i], ...result
        };
    });
    verifyProgression(missions, reports);
    const reportFile = new URL('levels/solutions.json', root);
    const listFile = new URL('levels/LEVEL-120清单.md', root);
    const list = checklist(reports);
    if (values.write) {
        writeFileSync(reportFile, JSON.stringify(reports, null, 2) + '\n');
        writeFileSync(listFile, list);
    } else {
        assert.deepEqual(reports, JSON.parse(readFileSync(reportFile, 'utf8')), '机器报告与当前回放不同');
        assert.equal(list, readFileSync(listFile, 'utf8').replaceAll('\r\n', '\n'), '关卡清单与当前回放不同');
    }
    console.log(list);
}

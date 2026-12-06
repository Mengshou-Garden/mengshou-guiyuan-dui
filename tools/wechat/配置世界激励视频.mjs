import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

const begin = '/* MENGSHOU_WORLD_REWARD_BEGIN */';
const end = '/* MENGSHOU_WORLD_REWARD_END */';
const validId = /^adunit-[a-z0-9_-]+$/i;
const help = [
    '配置世界养成的可选激励视频（默认关闭，不需要现在填写）',
    'node tools/wechat/配置世界激励视频.mjs --build <微信导出目录> --enable --id-file <项目外私有文本文件>',
    'node tools/wechat/配置世界激励视频.mjs --build <微信导出目录> --disable',
    'node tools/wechat/配置世界激励视频.mjs --build <微信导出目录> --clear',
    '上述命令可添加 --dry-run，仅检查和报告是否需要修改。',
    '--id-file 只含广告位ID；也可使用环境变量 MENGSHOU_WORLD_REWARD_VIDEO_ID。',
    '--disable 明确关闭世界入口；--clear 只移除本工具配置块并恢复原入口。',
    '每次Creator重新导出后，配置需重新应用。工具不修改引擎、原120关广告配置或源码。',
].join('\n');

function configurationLine(enabled, id = '') {
    const content = enabled
        ? 'g.__MENGSHOU_WORLD_ADS_ENABLED__=true;g.__MENGSHOU_WORLD_REWARD_VIDEO_ID__=' + JSON.stringify(id) + ';'
        : 'g.__MENGSHOU_WORLD_ADS_ENABLED__=false;delete g.__MENGSHOU_WORLD_REWARD_VIDEO_ID__;';
    return ';(function(g){if(g){' + content + '}})(typeof GameGlobal!=="undefined"?GameGlobal:typeof globalThis!=="undefined"?globalThis:null);';
}

function removeOwnedBlock(source) {
    const start = source.indexOf(begin), stop = source.indexOf(end);
    if (start < 0 && stop < 0) return source;
    if (start < 0 || stop <= start || source.lastIndexOf(begin) !== start || source.lastIndexOf(end) !== stop)
        throw Error('世界广告配置标记不完整，请使用干净导出包。');
    const newline = /^(\r\n|\n)/.exec(source.slice(stop + end.length))?.[0];
    const block = source.slice(start, stop).split(/\r?\n/);
    const previousId = /__MENGSHOU_WORLD_REWARD_VIDEO_ID__="(adunit-[a-z0-9_-]+)";/i.exec(block[1] || '')?.[1];
    const known = block[1] === configurationLine(false)
        || (!!previousId && block[1] === configurationLine(true, previousId));
    if (!newline || block.length !== 3 || block[2] || !known)
        throw Error('世界广告配置块已被改动，工具不会覆盖未知内容。');
    return source.slice(0, start) + source.slice(stop + end.length + newline.length);
}

export function updateWorldRewardEntry(source, mode, id = '') {
    if (!['enable', 'disable', 'clear'].includes(mode)) throw Error('配置模式无效。');
    if (mode === 'enable' && !validId.test(id)) throw Error('请提供有效的激励视频广告位ID。');
    const clean = removeOwnedBlock(source);
    if (mode === 'clear') return clean;
    // 只在原入口指令序言之后插入本工具标记块，其余字节不变。
    const directives = /(?:\s|\/\/[^\r\n]*(?:\r\n?|\n|$)|\/\*[\s\S]*?\*\/)*(?:"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*')[ \t]*(?:;|(?=\r?\n|$))/y;
    let offset = clean.startsWith('\uFEFF') ? 1 : 0;
    directives.lastIndex = offset;
    while (directives.exec(clean)) offset = directives.lastIndex;
    const nl = clean.includes('\r\n') ? '\r\n' : '\n';
    const owned = [begin, configurationLine(mode === 'enable', id), end, ''].join(nl);
    return clean.slice(0, offset) + owned + clean.slice(offset);
}

function ensurePrivateTarget(dir) {
    let parent = dir;
    while (!existsSync(join(parent, '.git'))) {
        const next = dirname(parent);
        if (next === parent) return;
        parent = next;
    }
    const ignored = spawnSync('git', ['-C', dir, 'check-ignore', '-q', '--', 'game.js']);
    if (ignored.status !== 0) throw Error('配置只能写入项目外或已被Git忽略且未跟踪的微信导出入口。');
}

function readBuild(directory) {
    const dir = realpathSync(directory);
    if (!lstatSync(dir).isDirectory()) throw Error('请选择微信小游戏导出目录。');
    for (const name of ['game.js', 'game.json', 'project.config.json']) {
        const file = join(dir, name);
        if (!existsSync(file) || !lstatSync(file).isFile() || lstatSync(file).isSymbolicLink())
            throw Error('请选择包含game.js、game.json和project.config.json的微信小游戏导出目录。');
    }
    const parse = file => JSON.parse(readFileSync(join(dir, file), 'utf8').replace(/^\uFEFF/, ''));
    const game = parse('game.json');
    if (!game || typeof game !== 'object' || Array.isArray(game) || parse('project.config.json').compileType !== 'game')
        throw Error('该目录不是有效的微信小游戏导出包。');
    return { dir, entry: join(dir, 'game.js') };
}

export function configureWorldReward(args = process.argv.slice(2), env = process.env) {
    const { values } = parseArgs({ args, options: {
        build: { type: 'string' }, 'id-file': { type: 'string' }, enable: { type: 'boolean' },
        disable: { type: 'boolean' }, clear: { type: 'boolean' }, 'dry-run': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
    } });
    if (values.help) return { message: help, changed: false, dryRun: true };
    const modes = ['enable', 'disable', 'clear'].filter(mode => values[mode]);
    if (!values.build || modes.length !== 1 || (values['id-file'] && !values.enable)) throw Error(help);
    const mode = modes[0];
    const { dir, entry } = readBuild(values.build);
    const id = mode === 'enable'
        ? (values['id-file'] ? readFileSync(values['id-file'], 'utf8') : env.MENGSHOU_WORLD_REWARD_VIDEO_ID || '').trim() : '';
    const source = readFileSync(entry, 'utf8');
    const updated = updateWorldRewardEntry(source, mode, id);
    const changed = updated !== source;
    if (changed) ensurePrivateTarget(dir);
    if (changed && !values['dry-run']) {
        const temp = join(dir, '.world-reward-' + randomUUID() + '.tmp');
        try {
            writeFileSync(temp, updated, { flag: 'wx', mode: 0o600 });
            renameSync(temp, entry);
        } finally { rmSync(temp, { force: true }); }
    }
    const action = mode === 'enable' ? '启用世界激励视频' : mode === 'disable' ? '关闭世界激励视频' : '移除世界广告配置';
    return {
        changed, dryRun: !!values['dry-run'],
        message: values['dry-run'] ? '检查通过：' + (changed ? '将' : '无需重复') + action + '，未写入文件。'
            : (changed ? '已' : '配置已一致，无需重复') + action + '。',
    };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try { console.log(configureWorldReward().message); }
    catch (error) {
        console.error(error instanceof Error && !error.code ? error.message : '请核对导出目录及私有配置文件是否可读写。');
        process.exitCode = 1;
    }
}

import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const help = [
    'node tools/wechat/配置激励视频.mjs --build <微信小游戏导出目录> --id-file <本机私有文本文件>',
    'node tools/wechat/配置激励视频.mjs --build <微信小游戏导出目录> --clear',
    '--build 指向含 game.js、game.json 和 project.config.json 的微信小游戏导出目录。',
    '--id-file 为只含广告位 ID 的 UTF-8 文件，可放在项目外；也可改用环境变量 MENGSHOU_REWARD_VIDEO_ID。',
    '--clear 移除本工具写入的配置并恢复原入口。每次重新导出后需要重新配置。',
].join('\n');
const begin = '/* MENGSHOU_REWARD_VIDEO_BEGIN */';
const end = '/* MENGSHOU_REWARD_VIDEO_END */';

function ensurePrivateTarget(dir) {
    let parent = dir;
    while (!existsSync(join(parent, '.git'))) {
        const next = dirname(parent);
        if (next === parent) return;
        parent = next;
    }
    const ignored = spawnSync('git', ['-C', dir, 'check-ignore', '-q', '--', 'game.js']);
    if (ignored.status !== 0) throw Error('私有配置只能写入项目外或已被 Git 忽略的导出入口。');
}

function configLine(id) {
    return ';(function(g){if(g)g.__MENGSHOU_REWARD_VIDEO_ID__=' + JSON.stringify(id)
        + ';})(typeof GameGlobal!=="undefined"?GameGlobal:typeof globalThis!=="undefined"?globalThis:null);';
}

function update(source, id) {
    const start = source.indexOf(begin);
    const stop = source.indexOf(end);
    if (start >= 0 || stop >= 0) {
        if (start < 0 || stop <= start || source.lastIndexOf(begin) !== start || source.lastIndexOf(end) !== stop) {
            throw Error('原入口的激励视频配置标记不完整，请从干净的导出入口重试。');
        }
        const newline = /^\r?\n/.exec(source.slice(stop + end.length));
        const block = source.slice(start, stop).split(/\r?\n/);
        const priorId = /__MENGSHOU_REWARD_VIDEO_ID__="(adunit-[a-z0-9_-]+)";/i.exec(block[1] || '')?.[1];
        if (!newline || block.length !== 3 || block[2] || !priorId || block[1] !== configLine(priorId)) {
            throw Error('原入口的配置块已被改动，请重新导出后配置。');
        }
        source = source.slice(0, start) + source.slice(stop + end.length + newline[0].length);
    }
    if (!id) return source;
    // 保留导出入口原有的 BOM 与 use strict 指令，然后在引擎启动前配置广告位。
    const directives = /(?:\s|\/\/[^\r\n]*(?:\r\n?|\n|$)|\/\*[\s\S]*?\*\/)*(?:"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*')[ \t]*(?:;|(?=\r?\n|$))/y;
    let offset = source.startsWith('\uFEFF') ? 1 : 0;
    directives.lastIndex = offset;
    while (directives.exec(source)) offset = directives.lastIndex;
    const nl = source.includes('\r\n') ? '\r\n' : '\n';
    return source.slice(0, offset) + [begin, configLine(id), end, ''].join(nl) + source.slice(offset);
}

function main() {
    const { values } = parseArgs({ options: {
        build: { type: 'string' }, 'id-file': { type: 'string' }, clear: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
    } });
    if (values.help) { console.log(help); return; }
    if (!values.build || (values.clear && values['id-file'])) throw Error(help);
    const dir = realpathSync(values.build);
    const entry = join(dir, 'game.js');
    if (!existsSync(join(dir, 'game.json')) || !lstatSync(entry).isFile()
        || JSON.parse(readFileSync(join(dir, 'project.config.json'), 'utf8').replace(/^\uFEFF/, '')).compileType !== 'game') {
        throw Error('--build 需要指向微信小游戏导出目录。');
    }
    let id = '';
    if (!values.clear) {
        ensurePrivateTarget(dir);
        id = (values['id-file'] ? readFileSync(values['id-file'], 'utf8') : process.env.MENGSHOU_REWARD_VIDEO_ID || '').trim();
        if (!/^adunit-[a-z0-9_-]+$/i.test(id)) throw Error('请提供有效的激励视频广告位 ID。');
    }
    const source = readFileSync(entry, 'utf8');
    const updated = update(source, id);
    if (updated !== source) {
        const temp = join(dir, '.reward-video-' + randomUUID() + '.tmp');
        try {
            writeFileSync(temp, updated, { flag: 'wx', mode: 0o600 });
            renameSync(temp, entry);
        } finally { rmSync(temp, { force: true }); }
    }
    console.log(values.clear ? '已关闭该导出包的激励视频配置。' : '已写入该导出包的本地激励视频配置。');
}

try { main(); }
catch (error) {
    console.error(error instanceof Error && !error.code ? error.message : '请核对导出目录和私有配置文件是否可读写。');
    process.exitCode = 1;
}

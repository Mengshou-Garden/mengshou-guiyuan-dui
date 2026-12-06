'use strict';

const path = require('path');

// Creator must mark the build as failed when the release checks reject it.
exports.throwError = true;
exports.title = '萌兽微信自动分包';

exports.onAfterBuild = async function onAfterBuild(options, result) {
    if (!options || options.platform !== 'wechatgame') return;

    // Never infer an output folder from cwd or the last successful build.
    if (!result || typeof result.dest !== 'string' || !path.isAbsolute(result.dest)) {
        throw new Error('[萌兽微信自动分包] Creator 未提供有效的构建输出目录 result.dest；未处理任何目录，请查看本次构建日志。');
    }

    const projectDir = path.resolve(__dirname, '../..');
    const { prepareExport } = require('../../tools/wechat/prepare-export.cjs');
    if (typeof prepareExport !== 'function') {
        throw new Error('[萌兽微信自动分包] 工程缺少 prepareExport 导出，请使用包含 tools/wechat/prepare-export.cjs 的完整源码包。');
    }

    // Await the real pipeline. In particular, do not swallow package-budget or
    // identity-protection failures, and do not spawn Python / an external Node.
    const report = await prepareExport({ buildDir: result.dest, projectDir });
    if (!report || typeof report !== 'object' || Array.isArray(report)) {
        throw new Error('[萌兽微信自动分包] 后处理未返回校验报告，本次构建不能标记为可上传。');
    }

    console.info('[萌兽微信自动分包] 本次输出的分包整理与校验已完成。请以构建目录对应的校验报告为准。');
    return report;
};

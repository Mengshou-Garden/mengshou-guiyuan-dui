import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { compressedUuid } from '../preview/compiler.mjs';
import { inspectV61Assets, UI_V61_NAMES } from '../preview/v61-assets.mjs';
import { inspectReferenceArt } from '../world/reference-art.mjs';

const json = file => JSON.parse(readFileSync(file, 'utf8'));
const sha = value => createHash('sha256').update(value).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));

/** Explicit derivative of observed Creator 3.8.8 resource formats. This is not
 * an invocation of Creator. Unknown formats are rejected before writing. */
export function updateV61Resources(project, output) {
    const registration = inspectV61Assets(project), reference = inspectReferenceArt(project);
    assert.equal(registration.campaign.length, 5); assert.equal(registration.ui.length, UI_V61_NAMES.length);
    assert.ok(registration.alpha.length, '透明 UI 资源包 uialpha 未登记，不能派生当前游戏');
    const missionUuid = json(join(project, 'assets/resources/missions.json.meta')).uuid;
    const originalMissionPath = 'subpackages/resources/import/' + missionUuid.slice(0, 2) + '/' + missionUuid + '.json';
    const missionTemplate = json(join(output, originalMissionPath));
    assert.deepEqual(missionTemplate.slice(0, 5), [1, 0, 0, [['cc.JsonAsset', ['_name', 'json'], 1]], [[0, 0, 1, 3]]]);
    assert.deepEqual(missionTemplate.slice(6), [0, 0, [], [], []]);
    assert.equal(missionTemplate[5]?.length, 1); assert.equal(missionTemplate[5][0][1], 'missions');
    assert.equal(missionTemplate[5][0][2].length, 120);
    const imageTemplatePath = 'subpackages/uihome/import/16/163aa478-470c-5ebb-abff-97bb761cf0f4.json';
    const imageTemplate = json(join(output, imageTemplatePath));
    assert.deepEqual(imageTemplate, [1, 0, 0, ['cc.ImageAsset'], 0, [{ fmt: '1', w: 0, h: 0 }, -1], [0], 0, [], [], []]);
    const configTemplate = json(join(output, 'subpackages/uihome/config.json'));
    assert.equal(configTemplate.name, 'uihome'); assert.deepEqual(configTemplate.deps, []);
    assert.deepEqual(configTemplate.versions, { import: [], native: [] });
    assert.deepEqual(configTemplate.extensionMap, {}); assert.equal(configTemplate.hasPreloadScript, true);
    const entryTemplate = readFileSync(join(output, 'subpackages/uihome/game.js'), 'utf8');
    assert.equal((entryTemplate.match(/uihome/g) || []).length, 3, '未知空资源 bundle 入口格式');
    const paths = new Set(), bundles = [];
    const write = (path, bytes) => {
        mkdirSync(dirname(join(output, path)), { recursive: true }); writeFileSync(join(output, path), bytes); paths.add(path);
    };
    function makeBundle(name, records, type) {
        assert.ok(!existsSync(join(output, 'subpackages', name)), '基包已经包含 V6.1 分包，需明确使用 Stage A 基线');
        const config = { ...clone(configTemplate), name, uuids: records.map(item => compressedUuid(item.uuid)),
            types: [type], paths: Object.fromEntries(records.map((item, index) => [index, [item.name || 'missions', 0, 1]])),
            scenes: {}, packs: {}, redirect: [], dependencyRelationships: {} };
        const prefix = 'subpackages/' + name;
        write(prefix + '/config.json', JSON.stringify(config));
        write(prefix + '/game.js', entryTemplate.replaceAll('uihome', name));
        bundles.push(name);
        for (const item of records) {
            const importPath = prefix + '/import/' + item.uuid.slice(0, 2) + '/' + item.uuid + '.json';
            if (type === 'cc.JsonAsset') {
                const envelope = clone(missionTemplate); envelope[5][0][2] = json(join(project, item.source));
                assert.equal(sha(JSON.stringify(envelope[5][0][2])), item.contentHash);
                write(importPath, JSON.stringify(envelope));
            } else {
                const envelope = clone(imageTemplate); envelope[5][0].fmt = item.ext === '.jpg' ? '1' : '0';
                write(importPath, JSON.stringify(envelope));
                const nativePath = prefix + '/native/' + item.uuid.slice(0, 2) + '/' + item.uuid + item.ext;
                mkdirSync(dirname(join(output, nativePath)), { recursive: true }); copyFileSync(join(project, item.source), join(output, nativePath)); paths.add(nativePath);
                assert.equal(sha(readFileSync(join(output, nativePath))), item.sha256);
            }
        }
    }
    for (const group of registration.campaign) makeBundle(group.id, [group], 'cc.JsonAsset');
    makeBundle('uiv61', registration.ui, 'cc.ImageAsset');
    makeBundle('uialpha', registration.alpha, 'cc.ImageAsset');
    const heroes = reference.files.find(item => item.path === 'heroes.json'); assert.ok(heroes);
    const heroUuid = json(join(project, heroes.source + '.meta')).uuid;
    const heroPath = 'subpackages/resources/import/' + heroUuid.slice(0, 2) + '/' + heroUuid + '.json';
    const heroEnvelope = json(join(output, heroPath));
    assert.deepEqual(heroEnvelope.slice(0, 5), missionTemplate.slice(0, 5));
    assert.deepEqual(heroEnvelope.slice(6), missionTemplate.slice(6));
    assert.equal(heroEnvelope[5]?.[0]?.[1], 'heroes');
    const beforeHeroSha = sha(JSON.stringify(heroEnvelope[5][0][2]));
    heroEnvelope[5][0][2] = json(join(project, heroes.source));
    write(heroPath, JSON.stringify(heroEnvelope));
    const game = json(join(output, 'game.json')), settings = json(join(output, 'src/settings.json'));
    for (const name of bundles) {
        assert.ok(!settings.assets.projectBundles.includes(name));
        settings.assets.projectBundles.push(name); settings.assets.subpackages.push(name);
        game.subpackages.push({ name, root: 'subpackages/' + name + '/' });
    }
    assert.ok(settings.assets.preloadBundles.every(item => !bundles.includes(item.bundle)), '新增关卡包必须按需加载');
    write('game.json', JSON.stringify(game, null, 4) + '\n');
    write('src/settings.json', JSON.stringify(settings, null, 4) + '\n');
    return { version: 1, method: 'validated-observed-Creator-3.8.8-resource-envelope-derivative', creatorInvoked: false,
        contentHash: registration.contentHash, bundles, paths: [...paths].sort(),
        campaign: registration.campaign, ui: registration.ui, alpha: registration.alpha,
        heroes: { source: heroes.source, sourceSha256: heroes.sha256, serializedPath: heroPath,
            beforePayloadSha256: beforeHeroSha, afterPayloadSha256: sha(JSON.stringify(heroEnvelope[5][0][2])),
            heroCount: Object.keys(heroEnvelope[5][0][2].heroes).length },
        templates: [originalMissionPath, imageTemplatePath, 'subpackages/uihome/config.json', 'subpackages/uihome/game.js'],
        solutionsInRuntime: false };
}

export function verifyV61ResourceOutput(project, output, report) {
    const source = inspectV61Assets(project);
    assert.equal(report.contentHash, source.contentHash);
    assert.ok(source.alpha.length, '透明 UI 资源包 uialpha 未登记，不能验证当前游戏');
    assert.deepEqual(report.alpha, source.alpha, '透明 UI 派生清单与当前素材不一致');
    for (const group of source.campaign) {
        const prefix = 'subpackages/' + group.id, config = json(join(output, prefix + '/config.json'));
        assert.deepEqual(config.paths, { 0: ['missions', 0, 1] }); assert.deepEqual(config.types, ['cc.JsonAsset']);
        assert.deepEqual(config.uuids, [compressedUuid(group.uuid)]);
        const envelope = json(join(output, prefix + '/import/' + group.uuid.slice(0, 2) + '/' + group.uuid + '.json'));
        assert.equal(sha(JSON.stringify(envelope[5][0][2])), group.contentHash);
    }
    const game = json(join(output, 'game.json')), settings = json(join(output, 'src/settings.json'));
    for (const [name, images] of [['uiv61', source.ui], ['uialpha', source.alpha]]) {
        const prefix = 'subpackages/' + name;
        const declared = game.subpackages?.filter(pack => pack.name === name);
        assert.equal(declared?.length, 1, '微信资源包声明缺失或重复：' + name);
        assert.equal(declared[0].root, prefix + '/', '微信资源包加载路径不符：' + name);
        assert.equal(settings.assets.projectBundles?.filter(bundle => bundle === name).length, 1, '引擎资源包声明缺失或重复：' + name);
        assert.equal(settings.assets.subpackages?.filter(bundle => bundle === name).length, 1, '引擎分包声明缺失或重复：' + name);
        const config = json(join(output, prefix + '/config.json'));
        assert.equal(config.name, name); assert.ok(existsSync(join(output, prefix + '/game.js')), '资源包脚本入口缺失：' + name);
        assert.deepEqual(config.types, ['cc.ImageAsset']); assert.equal(Object.keys(config.paths).length, images.length);
        images.forEach((item, index) => {
            assert.deepEqual(config.paths[index], [item.name, 0, 1]); assert.equal(config.uuids[index], compressedUuid(item.uuid));
            const envelope = json(join(output, prefix + '/import/' + item.uuid.slice(0, 2) + '/' + item.uuid + '.json'));
            assert.equal(envelope[5][0].fmt, item.ext === '.jpg' ? '1' : '0');
            assert.equal(sha(readFileSync(join(output, prefix + '/native/' + item.uuid.slice(0, 2) + '/' + item.uuid + item.ext))), item.sha256);
        });
    }
    return { groups: 5, missionCount: 500, imageCount: source.ui.length, alphaImageCount: source.alpha.length,
        contentHash: source.contentHash, actualSourceBytesVerified: true };
}

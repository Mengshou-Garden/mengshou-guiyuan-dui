import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { CAMPAIGN_PACKS, inspectV61Assets } from '../preview/v61-assets.mjs';

function uuid(name) {
    const hex = createHash('sha1').update('mengshou-v61:campaign:' + name).digest('hex').slice(0, 32).split('');
    hex[12] = '5'; hex[16] = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
    const value = hex.join(''); return [value.slice(0, 8), value.slice(8, 12), value.slice(12, 16), value.slice(16, 20), value.slice(20)].join('-');
}
export function syncCampaignAssets(project, check = false) {
    const manifest = JSON.parse(readFileSync(join(project, 'levels/runtime-packs/manifest.json'), 'utf8'));
    assert.equal(manifest.version, 1); assert.deepEqual(manifest.groups.map(group => group.id), CAMPAIGN_PACKS);
    const changes = [];
    for (const group of manifest.groups) {
        const folder = 'assets/' + group.id;
        if (existsSync(join(project, folder)))
            assert.ok(readdirSync(join(project, folder)).every(file => ['missions.json', 'missions.json.meta'].includes(file)), '未知文件位于关卡目录，拒绝覆盖');
        const payload = readFileSync(join(project, 'levels/runtime-packs', group.id, 'missions.json'));
        assert.equal(createHash('sha256').update(payload).digest('hex'), group.contentHash);
        assert.equal(JSON.parse(payload).length, 100);
        const folderMeta = { ver: '1.2.0', importer: 'directory', imported: true, uuid: uuid(group.id), files: [], subMetas: {},
            userData: { isBundle: true, bundleName: group.id, priority: 1, compressionType: {}, isRemoteBundle: {}, bundleConfigID: 'default' } };
        const assetMeta = { ver: '2.0.1', importer: 'json', imported: true, uuid: uuid(group.id + '/missions.json'), files: ['.json'], subMetas: {}, userData: {} };
        for (const [path, value] of [[folder + '.meta', JSON.stringify(folderMeta, null, 2) + '\n'],
            [folder + '/missions.json.meta', JSON.stringify(assetMeta, null, 2) + '\n'], [folder + '/missions.json', payload]]) {
            const target = join(project, path), bytes = Buffer.from(value);
            if (existsSync(target)) {
                const before = readFileSync(target);
                if (before.equals(bytes)) continue;
                // Existing UUIDs are ownership guards; never overwrite an unrelated asset.
                const guard = path.endsWith('.meta') ? target : target + '.meta';
                assert.equal(JSON.parse(readFileSync(guard, 'utf8')).uuid, path === folder + '.meta' ? folderMeta.uuid : assetMeta.uuid, '关卡目录不是本工具创建的资产');
            }
            assert.ok(!check, '关卡 AssetBundle 未同步：' + path);
            mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, bytes); changes.push(path);
        }
    }
    const registration = inspectV61Assets(project);
    return { changes, contentHash: registration.contentHash, groups: registration.campaign.map(item => ({ id: item.id, uuid: item.uuid, bytes: item.bytes, sha256: item.sha256 })) };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const { values } = parseArgs({ options: { project: { type: 'string' }, check: { type: 'boolean' } } });
    const project = resolve(values.project || join(dirname(fileURLToPath(import.meta.url)), '../..'));
    console.log(JSON.stringify(syncCampaignAssets(project, !!values.check), null, 2));
}

// Audit the real exported bytes and execute the actual engine ImageAsset
// deserializer with controlled device/format support. No renderer or wx client.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { sourceFingerprint } from '../build-state.mjs';

const require = createRequire(import.meta.url);
const { SPECS, jpegDimensions, opaquePngKey } = require('./jpeg-derivatives.cjs');
const { inspectExport, MAIN_BUDGET, LOCAL_BUDGET } = require('./prepare-export.cjs');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function realDeserializer(root) {
    const found = [];
    for (const name of fs.readdirSync(join(root, 'cocos-js')).filter(name => name.endsWith('.js'))) {
        const relative = 'cocos-js/' + name, bytes = fs.readFileSync(join(root, relative)), code = bytes.toString('utf8');
        for (const match of code.matchAll(/[\w$]+\._deserialize=(function\([^)]*\)\{[\s\S]*?\}),[\w$]+\.initDefault/g)) {
            const method = match[1];
            if (!method.includes('.fmt') || !method.includes('.extnames')) continue;
            const tables = [...code.matchAll(/[\w$]+\.extnames=(\[[^\]]+\])/g)]
                .map(row => JSON.parse(row[1])).filter(table => table[0] === '.png' && table[1] === '.jpg');
            assert.equal(tables.length, 1, 'Actual engine ImageAsset extension table must be unique');
            found.push({ relative, bytes, method, extensions: tables[0] });
        }
    }
    assert.equal(found.length, 1, 'Unknown engine layout; do not substitute a handwritten image loader');
    const item = found[0], method = item.method;
    const device = method.match(/([\w$]+)\.gfxDevice/)?.[1];
    const support = method.match(/([\w$]+)\.SUPPORT_TEXTURE_FORMATS/)?.[1];
    const imageType = method.match(/([\w$]+)\.extnames/)?.[1];
    const iterator = method.match(/,[\w$]+=([\w$]+)\([\w$]+\);!\(/)?.[1];
    const error = method.match(/:([\w$]+)\(3121\)/)?.[1];
    assert.ok(device && support && imageType && iterator && error, 'Actual deserializer dependencies changed');
    const context = vm.createContext({
        [device]: { gfxDevice: null }, [support]: { SUPPORT_TEXTURE_FORMATS: ['.png', '.jpg', '.jpeg'] },
        [imageType]: { extnames: item.extensions },
        [iterator](array) { const iterator = array[Symbol.iterator](); return () => iterator.next(); },
        [error](code) { throw Error('Actual engine image format error ' + code); },
    }, { codeGeneration: { strings: false, wasm: false } });
    vm.runInContext('globalThis.__imageDeserialize = (' + method + ')', context, { timeout: 3000 });
    return {
        evidence: { file: item.relative, engineSha256: sha(item.bytes), methodSha256: sha(method),
            extensionTable: item.extensions, actualMethodExecuted: true, deviceCapabilitiesControlled: true },
        resolve(data) {
            let extension;
            context.__receiver = { _format: 0, _setRawAsset(value) { extension = value; } };
            context.__data = data;
            vm.runInContext('__imageDeserialize.call(__receiver, __data)', context, { timeout: 3000 });
            return extension;
        },
    };
}

export function auditJpegCandidate({ projectDir, baseDir, buildDir, baseReportPath }) {
    const project = resolve(projectDir), base = resolve(baseDir), candidate = resolve(buildDir);
    const before = inspectExport(base), after = inspectExport(candidate), source = sourceFingerprint(project);
    const prior = json(baseReportPath);
    assert.equal(prior.kind, 'wechat-existing-export-business-update');
    assert.deepEqual(source, prior.source, 'Stage A must not carry unbuilt gameplay/UI changes');
    assert.deepEqual(before.files, prior.outputFiles, 'Baseline bytes differ from their existing export report');
    assert.ok(after.main.bytes <= MAIN_BUDGET && after.totalBytes <= LOCAL_BUDGET, 'Stage A package exceeds byte budget');
    const oldMap = new Map(before.files.map(item => [item.path, item]));
    const newMap = new Map(after.files.map(item => [item.path, item]));
    const changed = new Set(), added = new Set(), removed = new Set(), images = [];
    const loader = realDeserializer(candidate);
    const cache = json(join(project, 'tools/wechat/jpeg-cache/manifest.json'));
    for (const spec of SPECS) {
        const prefix = 'subpackages/' + spec.bundle, stem = spec.uuid.slice(0, 2) + '/' + spec.uuid;
        const from = prefix + '/native/' + stem + '.png', to = prefix + '/native/' + stem + '.jpg';
        const imported = prefix + '/import/' + stem + '.json';
        assert.ok(oldMap.has(from) && !newMap.has(from) && !oldMap.has(to) && newMap.has(to), 'Expected one native format replacement');
        const oldImport = json(join(base, imported)), newImport = json(join(candidate, imported));
        assert.equal(oldImport[5][0].fmt, '0'); assert.equal(newImport[5][0].fmt, '1');
        const reverted = structuredClone(newImport); reverted[5][0].fmt = '0';
        assert.deepEqual(reverted, oldImport, 'Only the ImageAsset native format may change');
        assert.equal(loader.resolve(oldImport[5][0]), '.png');
        assert.equal(loader.resolve(newImport[5][0]), '.jpg');
        const encoded = fs.readFileSync(join(candidate, to));
        assert.deepEqual(jpegDimensions(encoded), { width: spec.width, height: spec.height });
        assert.equal(sha(encoded), cache.entries[spec.uuid].sha256);
        assert.equal(opaquePngKey(fs.readFileSync(join(base, from)), spec), cache.entries[spec.uuid].sourceContentKey);
        removed.add(from); added.add(to); changed.add(imported);
        images.push({ source: spec.source, uuid: spec.uuid, from, to, importPath: imported,
            oldBytes: oldMap.get(from).bytes, newBytes: newMap.get(to).bytes,
            oldSha256: oldMap.get(from).sha256, newSha256: newMap.get(to).sha256,
            resolvedExtensionFromActualEngine: '.jpg', width: spec.width, height: spec.height });
    }
    for (const file of before.files) {
        if (removed.has(file.path)) continue;
        assert.ok(newMap.has(file.path), 'Unregistered removal: ' + file.path);
        if (!changed.has(file.path)) assert.deepEqual(newMap.get(file.path), file, 'Unregistered change: ' + file.path);
    }
    for (const file of after.files) assert.ok(oldMap.has(file.path) || added.has(file.path), 'Unregistered added file: ' + file.path);
    assert.equal(after.files.length, before.files.length);
    const missionUuid = json(join(project, 'assets/resources/missions.json.meta')).uuid;
    const missionPath = 'subpackages/resources/import/' + missionUuid.slice(0, 2) + '/' + missionUuid + '.json';
    const envelope = json(join(candidate, missionPath)), missions = json(join(project, 'assets/resources/missions.json'));
    assert.equal(missions.length, 120); assert.deepEqual(envelope[5][0][2], missions);
    return {
        kind: 'wechat-stage-a-image-encoding-derived-candidate', result: 'passed-local-byte-and-loader-audit',
        engineVersion: '3.8.8', source, sourceGameInputsUnchanged: true,
        creatorInvoked: false, wechatInvoked: false, deviceTested: false, gpuTested: false,
        scope: 'Four registered opaque images encoded as same-size JPEG; actual shipped engine ImageAsset deserialization executed with controlled capabilities. Every other file including game logic, engine, adapters, save logic and 120 missions is byte-identical to the verified V5.3.6 baseline. This is not a new Creator export or a WeChat/device test.',
        before: { main: before.main, totalBytes: before.totalBytes, files: before.files.length },
        after: { main: after.main, totalBytes: after.totalBytes, files: after.files.length, subpackages: after.subpackages },
        budget: { mainBytes: MAIN_BUDGET, totalBytes: LOCAL_BUDGET, mainHeadroom: MAIN_BUDGET - after.main.bytes,
            totalHeadroom: LOCAL_BUDGET - after.totalBytes, byteReduction: before.totalBytes - after.totalBytes },
        images, actualEngineImageLoader: loader.evidence,
        invariantFiles: before.files.length - removed.size - changed.size,
        businessSha256: newMap.get('subpackages/main/game.js').sha256,
        missionCount: missions.length, missionSha256: newMap.get(missionPath).sha256,
        files: after.files,
    };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [projectDir, baseDir, buildDir, baseReportPath, reportPath] = process.argv.slice(2);
    assert.ok(projectDir && baseDir && buildDir && baseReportPath && reportPath,
        'Usage: node audit-jpeg-candidate.mjs <project> <base> <candidate> <base-report> <report>');
    const report = auditJpegCandidate({ projectDir, baseDir, buildDir, baseReportPath });
    fs.mkdirSync(dirname(resolve(reportPath)), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ kind: report.kind, result: report.result, before: report.before, after: report.after,
        budget: report.budget, images: report.images.length, invariantFiles: report.invariantFiles,
        missionCount: report.missionCount, creatorInvoked: false, wechatInvoked: false, deviceTested: false }, null, 2));
}

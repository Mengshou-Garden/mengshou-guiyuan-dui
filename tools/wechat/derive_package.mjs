import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { compileProject, compressedUuid } from '../preview/compiler.mjs';
import { assertProjectEngine, sourceFingerprint } from '../build-state.mjs';

// A deliberately limited derivative of an existing, real Creator export.
// This does not invoke Creator, provide Creator-equivalent transpilation, or
// establish WeChat/device/rendering compatibility. No build receipt is written.
export const DERIVATION_RECORD = 'DERIVATION.json';
const MAIN = 'assets/main/index.js';
const PREFIX = 'assets/scripts/';
const ENGINE = '3.8.8';
const digest = value => createHash('sha256').update(value).digest('hex');
const read = file => readFileSync(file);
const json = file => JSON.parse(read(file).toString('utf8').replace(/^\uFEFF/, ''));
const hashPattern = /^[a-f0-9]{64}$/;
const order = (a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
// Git may store LF while the user's Windows working tree contains CRLF.
// Only this line-ending pair is normalized for TS change detection; hashes
// still identify the exact original bytes. No other whitespace is ignored.
const comparableTypeScript = bytes => bytes.toString('utf8').replaceAll('\r\n', '\n');

function relativeFile(value) {
    assert.equal(typeof value, 'string', 'Expected a relative file path');
    assert.ok(value && !isAbsolute(value) && !value.includes('\\')
        && value.split('/').every(p => p && p !== '.' && p !== '..'), 'Unsafe relative path');
    return value;
}

function inventory(root, exclude = new Set()) {
    const result = [];
    function walk(path = '') {
        const absolute = join(root, path), info = lstatSync(absolute);
        assert.ok(!info.isSymbolicLink(), 'Symlink inputs are not supported: ' + path);
        if (info.isDirectory()) for (const name of readdirSync(absolute).sort()) walk(path ? path + '/' + name : name);
        else {
            assert.ok(info.isFile(), 'Not a regular file: ' + path);
            if (!exclude.has(path)) {
                const bytes = read(absolute);
                result.push({ path, size: bytes.length, sha256: digest(bytes) });
            }
        }
    }
    walk();
    return result.sort(order);
}

function summary(records) { return { sha256: digest(JSON.stringify(records)), fileCount: records.length }; }
function git(project, args) { return execFileSync('git', args, { cwd: project, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }); }
function show(project, commit, path) { return git(project, ['show', commit + ':' + relativeFile(path)]); }
function virtualId(path) { return 'chunks:///_virtual/' + basename(path); }
function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    return value && typeof value === 'object'
        ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
}
function same(a, b, message) { assert.ok(JSON.stringify(canonical(a)) === JSON.stringify(canonical(b)), message); }

/** Register only: module factories and gameplay code are not executed. */
export function captureRegistrations(code, filename = MAIN) {
    const records = new Map();
    const context = vm.createContext({ System: { register(id, dependencies, factory) {
        assert.equal(typeof id, 'string', 'Anonymous business modules are unsupported');
        assert.ok(Array.isArray(dependencies) && dependencies.every(x => typeof x === 'string'));
        assert.equal(typeof factory, 'function');
        assert.ok(!records.has(id), 'Duplicate System module: ' + id);
        records.set(id, { id, dependencies: Array.from(dependencies), factory: factory.toString() });
    } } }, { codeGeneration: { strings: false, wasm: false } });
    vm.runInContext(code, context, { filename, timeout: 3000 });
    return records;
}

function statement(record) {
    return 'System.register(' + JSON.stringify(record.id) + ','
        + JSON.stringify(record.dependencies) + ',(' + record.factory + '));';
}

function resolveDependency(id, dependency) {
    return dependency.startsWith('.') ? new URL(dependency, id).href : dependency;
}

function assertReachable(records, added) {
    const visited = new Set(), externals = new Set(['cc', 'chunks:///_virtual/rollupPluginModLoBabelHelpers.js']);
    function visit(id) {
        if (externals.has(id) || visited.has(id)) return;
        const record = records.get(id);
        assert.ok(record, 'Unresolved System module: ' + id);
        visited.add(id);
        record.dependencies.forEach(dep => visit(resolveDependency(id, dep)));
    }
    visit('virtual:///prerequisite-imports/main');
    for (const id of added) assert.ok(visited.has(id), 'New module is not reachable from the original entry: ' + id);
    return { reachableModules: visited.size, externalModules: [...externals] };
}

function imageSize(bytes, path) {
    if (/\.png$/i.test(path)) {
        assert.ok(bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'Invalid PNG');
        return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
    }
    assert.ok(/\.jpe?g$/i.test(path) && bytes[0] === 0xff && bytes[1] === 0xd8, 'Only PNG/JPEG image overrides are supported');
    let p = 2;
    while (p < bytes.length) {
        assert.equal(bytes[p++], 0xff, 'Invalid JPEG marker');
        while (bytes[p] === 0xff) p++;
        const marker = bytes[p++];
        if (marker === 0xd9 || marker === 0xda) break;
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        assert.ok(p + 2 <= bytes.length, 'Truncated JPEG');
        const length = bytes.readUInt16BE(p);
        assert.ok(length >= 2 && p + length <= bytes.length, 'Truncated JPEG segment');
        if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
            assert.ok(length >= 8, 'Invalid JPEG frame');
            return [bytes.readUInt16BE(p + 5), bytes.readUInt16BE(p + 3)];
        }
        p += length;
    }
    throw Error('JPEG dimensions were not found');
}

function quad(width, height, objectBounds = false) {
    return {
        rawPosition: [-width / 2, -height / 2, 0, width / 2, -height / 2, 0, -width / 2, height / 2, 0, width / 2, height / 2, 0],
        indexes: [0, 1, 2, 2, 1, 3], uv: [0, height, width, height, 0, 0, width, 0], nuv: [0, 0, 1, 0, 0, 1, 1, 1],
        minPos: objectBounds ? { x: -width / 2, y: -height / 2, z: 0 } : [-width / 2, -height / 2, 0],
        maxPos: objectBounds ? { x: width / 2, y: height / 2, z: 0 } : [width / 2, height / 2, 0],
    };
}

function assertFullFrameMeta(meta, uuid, width, height) {
    assert.equal(meta.uuid, uuid, 'Source image UUID changed');
    const sprite = meta.subMetas?.f9941, texture = meta.subMetas?.['6c48a'];
    assert.equal(sprite?.uuid, uuid + '@f9941', 'Unexpected source SpriteFrame UUID');
    assert.equal(texture?.uuid, uuid + '@6c48a', 'Unexpected source texture UUID');
    const data = sprite.userData;
    assert.ok(data && data.trimType === 'none' && data.rotated === false && data.packable === false
        && data.atlasUuid === '' && data.meshType === 0, 'Only an unpacked, untrimmed full-image SpriteFrame is supported');
    for (const key of ['offsetX', 'offsetY', 'trimX', 'trimY', 'borderTop', 'borderBottom', 'borderLeft', 'borderRight'])
        assert.equal(data[key], 0, 'Source SpriteFrame has unsupported trimming/borders: ' + key);
    same([data.width, data.height, data.rawWidth, data.rawHeight], [width, height, width, height], 'Source .meta dimensions disagree with the image');
    same([data.pivotX, data.pivotY], [0.5, 0.5], 'Source SpriteFrame pivot is not centered');
    assert.equal(data.imageUuidOrDatabaseUri, uuid + '@6c48a', 'Source SpriteFrame texture identity changed');
    same(data.vertices, quad(width, height), 'Source .meta vertices disagree with full-image dimensions');
    return data;
}

function prepareFrameResize(project, base, specification, uuid, dimensions, newDimensions, meta) {
    const { target, expectedBaseSha256, width, height } = specification;
    same(Object.keys(specification).sort(), ['expectedBaseSha256', 'height', 'target', 'width'], 'Unexpected resizeSpriteFrame fields');
    relativeFile(target);
    assert.ok(hashPattern.test(expectedBaseSha256), 'Explicit original SpriteFrame SHA-256 is required');
    assert.ok(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0, 'Invalid requested SpriteFrame dimensions');
    same(newDimensions, [width, height], 'Source image dimensions do not match the explicit SpriteFrame resize');
    assert.ok(/^(?:assets|subpackages)\/[^/]+\/import\/[^/]+\/[^/]+\.json$/.test(target), 'Resize target must be an existing SpriteFrame import');
    assert.equal(basename(target), uuid + '@f9941.json', 'SpriteFrame target must retain the image UUID and known full-frame subasset');
    const originalBytes = read(join(base, target));
    assert.equal(digest(originalBytes), expectedBaseSha256, 'Original SpriteFrame hash does not match mapping');
    const envelope = JSON.parse(originalBytes);
    assert.ok(Array.isArray(envelope) && envelope[0] === 1 && Array.isArray(envelope[5]) && envelope[5].length === 1,
        'Unsupported serialized SpriteFrame envelope');
    same(envelope[3], ['cc.SpriteFrame'], 'Unexpected serialized asset type');
    const frame = envelope[5][0];
    assert.ok(frame && frame.rotated === false && frame.packable === false && frame.meshType === 0, 'Only an unpacked unrotated full-image SpriteFrame can be resized');
    same(frame.rect, { x: 0, y: 0, width: dimensions[0], height: dimensions[1] }, 'Original SpriteFrame must be the uncropped full image');
    same(frame.originalSize, { width: dimensions[0], height: dimensions[1] }, 'Original SpriteFrame size differs from native image');
    same(frame.offset, { x: 0, y: 0 }, 'Original SpriteFrame offset is unsupported');
    same(frame.capInsets, [0, 0, 0, 0], 'Sliced SpriteFrames are unsupported');
    same(frame.pivot, { x: 0.5, y: 0.5 }, 'Original SpriteFrame pivot must be centered');
    same(frame.vertices, quad(dimensions[0], dimensions[1], true), 'Original SpriteFrame is not the known full-image quad');
    assertFullFrameMeta(meta, uuid, width, height);
    assert.equal(frame.name, meta.subMetas.f9941.displayName, 'Source SpriteFrame name differs from the existing asset');
    frame.rect.width = width; frame.rect.height = height;
    frame.originalSize.width = width; frame.originalSize.height = height;
    // Index order and normalized UVs stay the same. Only geometry in pixel
    // units changes; the serialized envelope and texture references are kept.
    const next = quad(width, height, true);
    for (const key of ['rawPosition', 'uv', 'minPos', 'maxPos']) frame.vertices[key] = next[key];
    const bytes = Buffer.from(JSON.stringify(envelope) + '\n');
    return { target, beforeSha256: expectedBaseSha256, afterSha256: digest(bytes),
        beforeDimensions: dimensions, dimensions: [width, height],
        changedFields: ['rect.width', 'rect.height', 'originalSize.width', 'originalSize.height',
            'vertices.rawPosition', 'vertices.uv', 'vertices.minPos', 'vertices.maxPos'], bytes };
}

function prepareOverride(project, base, specification) {
    if (!specification) return null;
    assert.ok(!Array.isArray(specification) && typeof specification === 'object', 'Specify exactly one image mapping');
    const keys = ['expectedBaseSha256', 'expectedSourceSha256', 'source', 'target'];
    if (specification.resizeSpriteFrame) keys.push('resizeSpriteFrame');
    same(Object.keys(specification).sort(), keys.sort(), 'Unexpected image mapping fields');
    const { source, target, expectedBaseSha256, expectedSourceSha256 } = specification;
    relativeFile(source); relativeFile(target);
    assert.ok(source.startsWith('assets/') && !source.startsWith(PREFIX), 'Image source must be a project asset');
    assert.ok(/^(?:assets|subpackages)\/[^/]+\/native\/[^/]+\/[^/]+\.(?:png|jpe?g)$/i.test(target), 'Override target must be an existing native image');
    assert.ok(hashPattern.test(expectedBaseSha256) && hashPattern.test(expectedSourceSha256), 'Explicit old/new image SHA-256 values are required');
    assert.ok(!lstatSync(join(project, source)).isSymbolicLink() && !lstatSync(join(base, target)).isSymbolicLink());
    const before = read(join(base, target)), after = read(join(project, source));
    assert.equal(digest(before), expectedBaseSha256, 'Base image hash does not match mapping');
    assert.equal(digest(after), expectedSourceSha256, 'Source image hash does not match mapping');
    assert.equal(source.split('.').at(-1).toLowerCase(), target.split('.').at(-1).toLowerCase(), 'Image format must remain unchanged');
    const dimensions = imageSize(before, target);
    const newDimensions = imageSize(after, source);
    const meta = json(join(project, source + '.meta'));
    assert.equal(basename(target).replace(/\.(?:png|jpe?g)$/i, ''), meta.uuid, 'Explicit target does not match the source image UUID');
    let frameResize = null;
    if (specification.resizeSpriteFrame) {
        assert.equal(specification.resizeSpriteFrame.target.split('/import/')[0], target.split('/native/')[0], 'Image and SpriteFrame must remain in the same bundle');
        frameResize = prepareFrameResize(project, base, specification.resizeSpriteFrame, meta.uuid, dimensions, newDimensions, meta);
    } else same(newDimensions, dimensions, 'Image dimensions must remain unchanged');
    return { source, target, beforeSha256: expectedBaseSha256, afterSha256: expectedSourceSha256,
        beforeDimensions: dimensions, dimensions: newDimensions, sourceMetaSha256: digest(read(join(project, source + '.meta'))),
        frameResize, bytes: after };
}

function overrideRecord(override) {
    if (!override) return null;
    const { bytes, frameResize, ...record } = override;
    if (frameResize) { const { bytes: _frameBytes, ...frameRecord } = frameResize; record.resizeSpriteFrame = frameRecord; }
    return record;
}

function writeOverride(out, override) {
    writeFileSync(join(out, override.target), override.bytes);
    if (override.frameResize) writeFileSync(join(out, override.frameResize.target), override.frameResize.bytes);
}

/** Also usable on a source-preview copy of a Web export. Requires explicit
 * native/SpriteFrame paths; never discovers or guesses asset identifiers.
 * The caller owns the enclosing preview/output manifest and must refresh it.
 */
export function applyAssetOverrides({ project, base, out, assetOverride }) {
    project = realpathSync(resolve(project)); base = realpathSync(resolve(base)); out = realpathSync(resolve(out));
    assert.ok(!isWithin(out, base) && !isWithin(base, out), 'Asset override output must not overlap the original base');
    assert.ok(out !== project, 'Do not apply exported image overrides to the source project');
    assert.ok(assetOverride, 'An explicit single-image mapping is required');
    const override = prepareOverride(project, base, assetOverride);
    for (const patch of [override, override.frameResize].filter(Boolean)) {
        assert.ok(!lstatSync(join(out, patch.target)).isSymbolicLink(), 'Output asset symlinks are unsupported');
        assert.equal(digest(read(join(out, patch.target))), patch.beforeSha256, 'Output asset is not the declared original asset');
    }
    writeOverride(out, override);
    return overrideRecord(override);
}

function findMissions(value) {
    if (!Array.isArray(value)) return undefined;
    if (value[1] === 'missions' && Array.isArray(value[2])) return value[2];
    for (const child of value) { const result = findMissions(child); if (result !== undefined) return result; }
}

function verifyMissions(project, base, baseFiles, commit) {
    const path = 'assets/resources/missions.json', source = read(join(project, path));
    assert.ok(source.equals(show(project, commit, path)), 'This tool cannot change missions');
    const missions = JSON.parse(source), uuid = json(join(project, path + '.meta')).uuid;
    assert.equal(missions.length, 120, 'Expected the existing 120-mission project');
    const candidates = baseFiles.filter(x => x.path.includes('/import/') && x.path.endsWith('/' + uuid + '.json'));
    assert.equal(candidates.length, 1, 'Expected one existing mission envelope');
    same(findMissions(json(join(base, candidates[0].path))), missions, 'Base missions differ from the requested source baseline');
    return { count: 120, sourceSha256: digest(source), packagePath: candidates[0].path, packageSha256: candidates[0].sha256 };
}

function canonicalNewPath(path) {
    const absolute = resolve(path), missing = [];
    let existing = absolute;
    while (!existsSync(existing)) { missing.unshift(basename(existing)); existing = dirname(existing); }
    return join(realpathSync(existing), ...missing);
}

function isWithin(child, parent) {
    const rel = relative(parent, child);
    return !rel || (!rel.startsWith('..' + sep) && rel !== '..' && !isAbsolute(rel));
}

function assertSourceScope(project, commit, modules, override) {
    const tracked = git(project, ['diff', '--name-only', '-z', commit, '--', 'assets', 'settings']).toString().split('\0').filter(Boolean);
    const untracked = git(project, ['ls-files', '--others', '--exclude-standard', '-z', '--', 'assets']).toString().split('\0').filter(Boolean);
    const permitted = new Set(modules.flatMap(x => [PREFIX + x.path, PREFIX + x.path + '.meta']));
    if (override) permitted.add(override.source);
    if (override?.frameResize) permitted.add(override.source + '.meta');
    for (const path of new Set([...tracked, ...untracked])) {
        assert.ok(permitted.has(path), 'Change outside the limited derivative scope requires a Creator rebuild: ' + path);
    }
}

function assertResizeMetadataBaseline(project, commit, override) {
    if (!override?.frameResize) return;
    const metaPath = override.source + '.meta';
    const before = JSON.parse(show(project, commit, metaPath)), current = json(join(project, metaPath));
    assertFullFrameMeta(before, before.uuid, ...override.beforeDimensions);
    const data = before.subMetas.f9941.userData;
    [data.width, data.height] = override.dimensions;
    [data.rawWidth, data.rawHeight] = override.dimensions;
    const next = quad(...override.dimensions);
    for (const key of ['rawPosition', 'uv', 'minPos', 'maxPos']) data.vertices[key] = next[key];
    same(current, before, 'Image metadata may only change the explicitly resized full-frame dimensions and geometry');
}

function validateDifference(baseFiles, outputFiles, changedFiles) {
    const expected = new Set(changedFiles), current = new Map(outputFiles.map(x => [x.path, x]));
    assert.equal(current.size, baseFiles.length, 'The derivative must retain the base file inventory');
    for (const before of baseFiles) {
        const after = current.get(before.path);
        assert.ok(after, 'Missing retained file: ' + before.path);
        if (!expected.has(before.path)) same(after, before, 'Unexpected package change: ' + before.path);
    }
}

export function derivePackage({ project, base, out, baseline, assetOverride = null }) {
    assert.ok(project && base && out && baseline, 'Required: --project --base --out --baseline');
    project = realpathSync(resolve(project)); base = realpathSync(resolve(base)); out = canonicalNewPath(out);
    assert.ok(!existsSync(out), 'Output already exists; choose a new directory');
    for (const input of [project, base]) assert.ok(!isWithin(out, input) && !isWithin(input, out), 'Output must not overlap input directories');
    assert.ok(/^[a-f\d]{7,40}$/i.test(baseline), 'Use an explicit baseline commit hash');
    const commit = git(project, ['rev-parse', '--verify', baseline + '^{commit}']).toString().trim();
    assertProjectEngine(project);
    assert.equal(json(join(base, 'src/settings.json')).CocosEngine, ENGINE, 'Base is not Creator 3.8.8');
    const baseFiles = inventory(base);
    assert.ok(!baseFiles.some(x => x.path === DERIVATION_RECORD || x.path.endsWith('.rescue-build-receipt.json')), 'Use the reviewed original base, not a receipt-bearing derivative');
    const beforeSource = sourceFingerprint(project);
    const baselinePaths = git(project, ['ls-tree', '-r', '-z', '--name-only', commit, '--', 'assets/scripts']).toString().split('\0').filter(x => x.endsWith('.ts'));
    const originalText = read(join(base, MAIN)).toString('utf8'), original = captureRegistrations(originalText);
    const paths = inventory(join(project, PREFIX)).filter(x => x.path.endsWith('.ts')).map(x => x.path);
    assert.equal(new Set(paths.map(x => basename(x))).size, paths.length, 'Source module basenames must be unique');
    assert.equal(new Set(baselinePaths.map(x => basename(x))).size, baselinePaths.length, 'Baseline module basenames must be unique');
    const baselineIds = baselinePaths.map(virtualId).sort();
    same([...original.keys()].filter(x => x.endsWith('.ts')).sort(), baselineIds, 'Base module inventory does not match the caller-specified baseline');
    for (const path of baselinePaths) assert.ok(paths.includes(path.slice(PREFIX.length)), 'Module deletion is unsupported: ' + path);
    const { modules } = compileProject(project);
    const mapping = new Map(modules.map(m => ['chunks:///_source/' + m.path, virtualId(m.path)]));
    const changes = [], newStatements = [], usedUUIDs = new Set();
    let updated = originalText;
    for (const module of modules) {
        const path = PREFIX + module.path, id = virtualId(module.path), metaBytes = read(join(project, path + '.meta'));
        const uuid = JSON.parse(metaBytes).uuid;
        compressedUuid(uuid);
        assert.ok(!usedUUIDs.has(uuid), 'Duplicate source script UUID'); usedUUIDs.add(uuid);
        assert.equal(module.uuid, uuid, 'Compiler registration UUID mismatch');
        const exists = baselinePaths.includes(path), sourceBytes = read(join(project, path));
        let baselineBytes = null;
        if (exists) {
            baselineBytes = show(project, commit, path);
            same(JSON.parse(metaBytes), JSON.parse(show(project, commit, path + '.meta')), 'Existing script metadata changed: ' + path);
            assert.ok(original.get(id).factory.includes(JSON.stringify(compressedUuid(uuid))), 'Original export script UUID differs: ' + path);
            if (comparableTypeScript(sourceBytes) === comparableTypeScript(baselineBytes)) continue;
        }
        const captured = captureRegistrations(module.code, path);
        assert.equal(captured.size, 1);
        const next = [...captured.values()][0];
        next.id = id;
        next.dependencies = next.dependencies.map(dep => {
            if (dep === 'cc') return dep;
            assert.ok(mapping.has(dep), 'Unknown generated dependency: ' + dep);
            return mapping.get(dep);
        });
        const replacement = statement(next);
        let oldStatement = null;
        if (exists) {
            oldStatement = statement(original.get(id));
            assert.equal(updated.split(oldStatement).length, 2, 'Original module statement is not uniquely identifiable: ' + id);
            updated = updated.replace(oldStatement, replacement);
        } else newStatements.push(replacement);
        changes.push({ path, moduleId: id, kind: exists ? 'modified' : 'added',
            baselineSourceSha256: baselineBytes ? digest(baselineBytes) : null, sourceSha256: digest(sourceBytes),
            metaSha256: digest(metaBytes), registrationUuid: compressedUuid(uuid),
            beforeModuleSha256: oldStatement ? digest(oldStatement) : null, afterModuleSha256: digest(replacement) });
    }
    if (newStatements.length) updated += '\n' + newStatements.join('\n') + '\n';
    const override = prepareOverride(project, base, assetOverride);
    assertResizeMetadataBaseline(project, commit, override);
    assertSourceScope(project, commit, modules, override);
    assert.ok(changes.length || override, 'No permitted source changes were found');
    const finalRecords = captureRegistrations(updated);
    for (const [id, record] of original) if (!changes.some(x => x.moduleId === id))
        same(finalRecords.get(id), record, 'An unchanged module or entry was altered: ' + id);
    const graph = assertReachable(finalRecords, changes.filter(x => x.kind === 'added').map(x => x.moduleId));
    const missions = verifyMissions(project, base, baseFiles, commit);
    const permittedOutputChanges = changes.length ? [MAIN] : [];
    if (override) permittedOutputChanges.push(override.target);
    if (override?.frameResize) permittedOutputChanges.push(override.frameResize.target);
    same(sourceFingerprint(project), beforeSource, 'Source changed during preparation; retry from a stable snapshot');
    same(inventory(base), baseFiles, 'Base changed during preparation');
    mkdirSync(dirname(out), { recursive: true });
    cpSync(base, out, { recursive: true, force: false, errorOnExist: true });
    if (changes.length) writeFileSync(join(out, MAIN), updated);
    if (override) writeOverride(out, override);
    const outputFiles = inventory(out);
    validateDifference(baseFiles, outputFiles, permittedOutputChanges);
    same(sourceFingerprint(project), beforeSource, 'Source changed while deriving output; the output has no completion record');
    const toolFile = fileURLToPath(import.meta.url);
    const manifest = {
        version: 1, kind: 'wechat-derived-package', createdAt: new Date().toISOString(), engineVersion: ENGINE,
        creatorRebuildPerformed: false, wechatRuntimeTested: false, deviceTested: false,
        derivation: 'selective-business-module-recompile', baselineCommit: commit,
        baselineAssociation: 'caller-specified source commit; module identities and UUIDs checked, Creator code equivalence not inferred',
        source: beforeSource,
        sourceComparison: {
            typescript: 'CRLF-to-LF only for modification detection; no other whitespace or code is ignored',
            existingScriptMetadata: 'strict JSON semantic equality of all fields, including UUID',
            fingerprints: 'SHA-256 of original, unnormalized file bytes',
        },
        tool: { node: process.version, deriveSha256: digest(read(toolFile)), compilerSha256: digest(read(join(dirname(toolFile), '../preview/compiler.mjs'))) },
        compatibility: 'Node TypeScript transform; not the Creator/Babel target pipeline. WeChat and device compatibility require runtime validation.',
        base: summary(baseFiles), output: summary(outputFiles), permittedOutputChanges,
        preserved: { allOtherFilesByteIdentical: true, projectConfigSha256: digest(read(join(base, 'project.config.json'))), missions },
        modules: changes, graph,
        imageOverride: overrideRecord(override),
        files: outputFiles,
    };
    writeFileSync(join(out, DERIVATION_RECORD), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
    verifyDerivedPackage({ project, base, out });
    return manifest;
}

export function verifyDerivedPackage({ project, base, out }) {
    const manifest = json(join(out, DERIVATION_RECORD));
    assert.equal(manifest.kind, 'wechat-derived-package');
    assert.equal(manifest.version, 1);
    assert.equal(manifest.creatorRebuildPerformed, false);
    assert.equal(manifest.wechatRuntimeTested, false);
    assert.equal(manifest.deviceTested, false);
    const baseFiles = inventory(base), outputFiles = inventory(out, new Set([DERIVATION_RECORD]));
    same(summary(baseFiles), manifest.base, 'Base package fingerprint changed');
    same(summary(outputFiles), manifest.output, 'Output package fingerprint changed');
    same(outputFiles, manifest.files, 'Output file manifest mismatch');
    const expected = manifest.modules.length ? [MAIN] : [];
    if (manifest.imageOverride) expected.push(manifest.imageOverride.target);
    if (manifest.imageOverride?.resizeSpriteFrame) expected.push(manifest.imageOverride.resizeSpriteFrame.target);
    same(manifest.permittedOutputChanges, expected, 'Output change whitelist mismatch');
    validateDifference(baseFiles, outputFiles, expected);
    assert.equal(digest(read(join(out, 'project.config.json'))), manifest.preserved.projectConfigSha256, 'Account configuration changed');
    assert.equal(digest(read(join(out, manifest.preserved.missions.packagePath))), manifest.preserved.missions.packageSha256, 'Mission envelope changed');
    if (project) same(sourceFingerprint(project), manifest.source, 'Source fingerprint changed');
    const originals = captureRegistrations(read(join(base, MAIN)).toString('utf8'));
    const derived = captureRegistrations(read(join(out, MAIN)).toString('utf8'));
    for (const [id, value] of originals) if (!manifest.modules.some(x => x.moduleId === id))
        same(derived.get(id), value, 'An unchanged module or entry was altered: ' + id);
    for (const module of manifest.modules) {
        assert.ok(derived.has(module.moduleId), 'Derived module is absent');
        assert.equal(digest(statement(derived.get(module.moduleId))), module.afterModuleSha256, 'Derived module fingerprint changed');
    }
    assertReachable(derived, manifest.modules.filter(x => x.kind === 'added').map(x => x.moduleId));
    return { valid: true, files: outputFiles.length, changedModules: manifest.modules.length, creatorRebuildPerformed: false };
}

function parseArguments(argv) {
    const options = {};
    for (let i = 0; i < argv.length; i++) {
        const flag = argv[i];
        if (flag === '--verify') { options.verify = true; continue; }
        assert.ok(['--project', '--base', '--out', '--baseline', '--asset-override'].includes(flag), 'Unknown option: ' + flag);
        assert.ok(argv[i + 1] && !argv[i + 1].startsWith('--'), 'Missing value for ' + flag);
        const key = flag === '--asset-override' ? 'assetOverride' : flag.slice(2);
        assert.ok(!(key in options), 'Repeated option: ' + flag);
        options[key] = argv[++i];
    }
    if (options.assetOverride) options.assetOverride = json(resolve(options.assetOverride));
    return options;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        const options = parseArguments(process.argv.slice(2));
        if (options.verify) console.log(JSON.stringify(verifyDerivedPackage(options), null, 2));
        else {
            const manifest = derivePackage(options);
            console.log(JSON.stringify({ kind: manifest.kind, output: resolve(options.out), source: manifest.source.sha256,
                modifiedModules: manifest.modules.filter(x => x.kind === 'modified').length,
                addedModules: manifest.modules.filter(x => x.kind === 'added').length,
                imageOverride: Boolean(manifest.imageOverride), creatorRebuildPerformed: false }, null, 2));
        }
    } catch (error) {
        // Do not print git stderr, input configuration contents, or account IDs.
        console.error('Derivative package failed: ' + error.message.split('\n')[0]);
        process.exitCode = 1;
    }
}

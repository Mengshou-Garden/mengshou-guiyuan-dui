#!/usr/bin/env node
/**
 * Export actual production UI component slices for the 38 reference states
 * and the four R5 supplemental states (39–42). Original IDs stay unchanged.
 *
 * Run from any directory:
 *   node game/tools/art/v61-ui/export-reference-slices.mjs
 *   node game/tools/art/v61-ui/export-reference-slices.mjs --page 01,14 --out /tmp/ui-slices
 *   node game/tools/art/v61-ui/export-reference-slices.mjs --verify --out /tmp/ui-slices
 *
 * This is a reproducible material/layout export, not a GPU screenshot. Static
 * SpriteFrame regions are lossless crops of the original PNG where available.
 * Native text, buttons, masks and graphics remain separate instructions. The
 * real 3D world and real puzzle board are never replaced with a page picture.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { loadAuditSharp } from '../../world/audit-sharp.mjs';
import { fixture, flush, frame as rescueFrame, controls, find } from '../../../tests/ui/v61-native-fixture.mjs';
import * as base from '../../../tests/ui/cc-fixture.mjs';

const GAME = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const REPO = dirname(GAME);
process.chdir(GAME);
const args = process.argv.slice(2);
const alphaCapture = args.includes('--alpha-requests');
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const OUT = resolve(option('--out', resolve(REPO, 'evidence/v6.1-r5/ui-slices')));
const requestedPages = option('--page', '').split(',').filter(Boolean).map(id => String(Number(id)).padStart(2, '0'));
const size = option('--size', '390x844').match(/^(\d+)x(\d+)$/);
if (!size) throw Error('--size must be WIDTHxHEIGHT');
const screen = { width: Number(size[1]), height: Number(size[2]), safeTop: 47, safeBottom: 34, capsule: 87 };
if (screen.width < 320 || screen.height < 480) throw Error('UI export viewport is too small');
const sharp = loadAuditSharp();
const hash = value => createHash('sha256').update(value).digest('hex');
const portable = path => relative(REPO, path).split(sep).join('/');
const round = n => Math.round(n * 1e6) / 1e6;
const roundObject = value => Object.fromEntries(Object.entries(value).map(([key, n]) => [key, typeof n === 'number' ? round(n) : n]));
const escape = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const color = value => {
    const raw = value?.value;
    return { color: typeof raw === 'string' ? raw : `rgb(${raw?.[0] || 0},${raw?.[1] || 0},${raw?.[2] || 0})`, opacity: (value?.a ?? (Array.isArray(raw) ? raw[3] : undefined) ?? 255) / 255 };
};
const registered = JSON.parse(readFileSync(resolve(GAME, 'art/v61-ui-sources/asset-manifest.json'), 'utf8')).assets;
const sourceAssets = new Map();
const exportedSlices = new Map();
const priorManifest=existsSync(resolve(OUT,'manifest.json'))?JSON.parse(readFileSync(resolve(OUT,'manifest.json'),'utf8')):null;
const priorSlices=new Map((priorManifest?.generator==='export-reference-slices/v1'?priorManifest.slices:[]).map(item=>[item.id,item]));
const writtenFiles = new Set();
const referenceNames = new Set(Array.from({ length: 38 }, (_, i) => 'reference-' + String(i + 1).padStart(2, '0')));
for (const name of ['reference-pharmacy', 'reference-harvest', 'reference-chapters', 'reference-collection']) referenceNames.add(name);
const R5_BOARDS = { '39': 'reference-r5-dialogue-zhou', '40': 'reference-r5-inventory-empty', '41': 'reference-r5-diary-empty', '42': 'reference-r5-journal-history' };
for (const name of Object.values(R5_BOARDS)) referenceNames.add(name);
const pageBoard = id => ({ '10': 'reference-pharmacy', '14': 'reference-harvest', '17': 'reference-chapters', '24': 'reference-collection', ...R5_BOARDS }[id] || 'reference-' + id);
const boardIndex = JSON.parse(readFileSync(resolve(GAME, 'art/v61-reference/approved/reference-index-r4.json'), 'utf8'));
const titles = Object.fromEntries(boardIndex.referencePages.map(item => [item.asset.replace('reference-', ''), item.sourceFilename.replace(/^\d+_|\.png$/g, '')]));
Object.assign(titles, { '10': '药房采购', '14': '第一畦鲜菜分配', '17': '500关章节目录', '24': '挑战收藏' });
Object.assign(titles, { '39': '周伯交钥匙对话', '40': '空纪念物背包', '41': '未解锁的空日记', '42': '剧情历史与章节回顾' });

function writeOwned(path, value) {
    const target = resolve(OUT, path);
    if (!target.startsWith(OUT + sep)) throw Error('Invalid output path ' + path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, value);
    writtenFiles.add(path);
}
function json(path, value) { writeOwned(path, JSON.stringify(value, null, 2) + '\n'); }
function listScripts(folder) {
    return readdirSync(folder, { withFileTypes: true }).flatMap(item => item.isDirectory() ? listScripts(resolve(folder, item.name)) : item.name.endsWith('.ts') ? [resolve(folder, item.name)] : []);
}
function sourceFingerprint() {
    const paths = [...listScripts(resolve(GAME, 'assets/scripts')),
        resolve(GAME, 'levels/campaign-500.json'), resolve(GAME, 'levels/solutions-500.json'),
        resolve(GAME, 'art/v61-ui-sources/asset-manifest.json'),
        resolve(GAME, 'tests/ui/v61-native-fixture.mjs'), resolve(GAME, 'tests/ui/cc-fixture.mjs'), fileURLToPath(import.meta.url)];
    return paths.sort().map(path => ({ path: portable(path), sha256: hash(readFileSync(path)) }));
}

class Graphics extends base.Graphics {
    commands = []; path = ''; fresh = true; lineWidth = 1;
    clear() { this.commands = []; this.path = ''; this.fresh = true; }
    begin() { if (this.fresh) { this.path = ''; this.fresh = false; } }
    moveTo(x, y) { this.begin(); this.path += `M${x},${y} `; }
    lineTo(x, y) { this.begin(); this.path += `L${x},${y} `; }
    close() { this.path += 'Z '; }
    bezierCurveTo(a, b, c, d, e, f) { this.begin(); this.path += `C${a},${b} ${c},${d} ${e},${f} `; }
    roundRect(x, y, w, h, radius) {
        this.begin(); const r = Math.min(Math.max(radius, 0), w / 2, h / 2);
        this.path += `M${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x + r}Q${x},${y + h} ${x},${y + h - r}V${y + r}Q${x},${y} ${x + r},${y}Z `;
    }
    rect(x, y, w, h) { this.roundRect(x, y, w, h, 0); }
    ellipse(x, y, rx, ry) { this.begin(); this.path += `M${x - rx},${y}A${rx},${ry} 0 1 0 ${x + rx},${y}A${rx},${ry} 0 1 0 ${x - rx},${y}Z `; }
    circle(x, y, r) { this.ellipse(x, y, r, r); }
    arc(x, y, r, start, end, counter = false) {
        this.begin(); const span = counter ? -Math.abs(end - start) : end - start;
        for (let i = 0; i <= 32; i++) { const a = start + span * i / 32; this.path += `${i ? 'L' : 'M'}${x + Math.cos(a) * r},${y + Math.sin(a) * r} `; }
    }
    fill() { this.commands.push({ path: this.path, fill: color(this.fillColor) }); this.fresh = true; }
    stroke() { this.commands.push({ path: this.path, stroke: color(this.strokeColor), lineWidth: this.lineWidth }); this.fresh = true; }
}

async function sourceAsset(name, bundle = 'uiv61') {
    const id = bundle + '/' + name;
    if (sourceAssets.has(id)) return sourceAssets.get(id);
    const item = bundle === 'uiv61' ? registered.find(asset => asset.name === name) : undefined;
    const runtimePath = item?.path || ['.png', '.jpg'].map(ext => 'assets/' + bundle + '/' + name + ext).find(path => existsSync(resolve(GAME, path)));
    if (!runtimePath) throw Error('Missing production texture ' + id);
    const runtimeBytes = readFileSync(resolve(GAME, runtimePath));
    const runtimeMeta = item ? { width: item.size[0], height: item.size[1] } : await sharp(runtimeBytes).metadata();
    const originalPath = item?.sourcePath && existsSync(resolve(GAME, item.sourcePath)) ? item.sourcePath : runtimePath;
    const originalBytes = originalPath === runtimePath ? runtimeBytes : readFileSync(resolve(GAME, originalPath));
    const originalMeta = await sharp(originalBytes).metadata();
    const asset = { id, name, bundle, runtimePath: portable(resolve(GAME, runtimePath)), runtimeSize: [runtimeMeta.width, runtimeMeta.height], runtimeSHA256: hash(runtimeBytes),
        originalPath: portable(resolve(GAME, originalPath)), originalSize: [originalMeta.width, originalMeta.height], originalSHA256: hash(originalBytes), originalFormat: originalMeta.format,
        originalBytes, runtimeBytes };
    sourceAssets.set(id, asset);
    return asset;
}

function createHarness() {
    const h = fixture(screen), pending = [];
    h.cc.game.canvas = { width: screen.width, height: screen.height };
    h.cc.Graphics = Graphics;
    h.cc.tween = value => ({ to(_duration, update, options) { this.update = update; this.options = options; return this; }, start() { Object.assign(value, this.update); this.options?.onUpdate?.(); return this; }, stop() {} });
    h.cc.ScrollView = class extends base.ScrollView {
        scrollToOffset(offset) { super.scrollToOffset(offset); if (this.content) this.content.setPosition(this.content.position.x, this.node.getComponent(base.UITransform).height / 2 + offset.y, 0); }
    };
    h.cc.assetManager = {
        getBundle(bundle) {
            return { load(key, Type, done) {
                const job = sourceAsset(key.replace(/\/(image|spriteFrame)$/, ''), bundle).then(asset => {
                    const image = new base.ImageAsset(); [image.width, image.height] = asset.runtimeSize; image.auditAsset = asset;
                    if (Type === base.SpriteFrame) {
                        const texture = new base.Texture2D(); texture.image = image;
                        const frame = new base.SpriteFrame(); frame.texture = texture; frame.rect = new base.Rect(0, 0, image.width, image.height); frame.originalSize = new base.Size(image.width, image.height); done(null, frame);
                    } else done(null, image);
                }); pending.push(job); job.catch(error => done(error));
            } };
        }, loadBundle(name, done) { done(null, this.getBundle(name)); },
    };
    h.drain = async () => {
        for (let i = 0; i < 16; i++) { await Promise.all(pending.splice(0)); await flush(); if (!pending.length) return; }
        throw Error('UI resource callbacks did not settle');
    };
    return h;
}

function geometry(node, h) {
    const transform = node.getComponent(base.UITransform), [width, height] = transform?.contentSize || [0, 0];
    const anchor = transform?.anchorPoint || { x: .5, y: .5 }, p = node.worldPosition, s = node.worldScale;
    const tx = p.x / h.ratio, ty = (h.visible.height - p.y) / h.ratio, sx = s.x / h.ratio, sy = s.y / h.ratio;
    return { localSize: [width, height], localPosition: roundObject(node.position), localScale: roundObject(node.scale), anchor,
        origin: { x: round(tx), y: round(ty) }, scale: { x: round(sx), y: round(sy) },
        rect: roundObject({ x: tx - width * anchor.x * sx, y: ty - height * (1 - anchor.y) * sy, width: width * sx, height: height * sy }) };
}
function rectIntersection(a, b) {
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), right = Math.min(a.x + a.width, b.x + b.width), bottom = Math.min(a.y + a.height, b.y + b.height);
    return roundObject({ x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) });
}
async function exportCrop(asset, frame) {
    const r = frame.rect;
    if (referenceNames.has(asset.name) && Math.abs(r.x) < 1e-6 && Math.abs(r.y) < 1e-6 && Math.abs(r.width - asset.runtimeSize[0]) < 1e-6 && Math.abs(r.height - asset.runtimeSize[1]) < 1e-6)
        throw Error('Whole-page reference Sprite is forbidden: ' + asset.id);
    const scaleX = asset.originalSize[0] / asset.runtimeSize[0], scaleY = asset.originalSize[1] / asset.runtimeSize[1];
    const originalRect = { x: r.x * scaleX, y: r.y * scaleY, width: r.width * scaleX, height: r.height * scaleY };
    if (originalRect.x < -.001 || originalRect.y < -.001 || originalRect.x + originalRect.width > asset.originalSize[0] + .001 || originalRect.y + originalRect.height > asset.originalSize[1] + .001)
        throw Error('SpriteFrame extends beyond original pixels: ' + asset.id + ' ' + JSON.stringify(originalRect));
    const left = Math.max(0, Math.floor(originalRect.x)), top = Math.max(0, Math.floor(originalRect.y));
    const right = Math.min(asset.originalSize[0], Math.ceil(originalRect.x + originalRect.width)), bottom = Math.min(asset.originalSize[1], Math.ceil(originalRect.y + originalRect.height));
    const pixelCrop = { left, top, width: right - left, height: bottom - top };
    if (pixelCrop.width <= 0 || pixelCrop.height <= 0) throw Error('Empty SpriteFrame region ' + asset.id);
    const key = hash(JSON.stringify([asset.originalSHA256, pixelCrop]));
    let item = exportedSlices.get(key);
    if(!item){const prior=priorSlices.get(key.slice(0,20));if(prior&&prior.originalSHA256===asset.originalSHA256&&prior.sourceAsset===asset.id&&JSON.stringify(prior.pixelCrop)===JSON.stringify(pixelCrop)){
        const path=resolve(OUT,prior.path);if(path.startsWith(OUT+sep)&&existsSync(path)&&hash(readFileSync(path))===prior.sha256){item=prior;exportedSlices.set(key,item);writtenFiles.add(prior.path);}
    }}
    if (!item) {
        const png = await sharp(asset.originalBytes).extract(pixelCrop).ensureAlpha().png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
        const raw = await sharp(png).ensureAlpha().raw().toBuffer();
        const path = `slices/${asset.name}/${left}-${top}-${pixelCrop.width}-${pixelCrop.height}-${key.slice(0, 10)}.png`;
        writeOwned(path, png);
        item = { id: key.slice(0, 20), path, sourceAsset: asset.id, originalPath: asset.originalPath, originalSHA256: asset.originalSHA256, pixelCrop,
            sha256: hash(png), rawRgbaSHA256: hash(raw), bytes: png.length, width: pixelCrop.width, height: pixelCrop.height,
            encoding: 'Lossless PNG RGBA; exact integer original pixels, no resampling, palette conversion or inpainting' };
        exportedSlices.set(key, item);
    }
    return { sliceId: item.id, slicePath: item.path, runtimeSourceRect: roundObject(r), originalSourceRect: roundObject(originalRect), pixelCrop,
        contentRectWithinSlice: roundObject({ x: originalRect.x - left, y: originalRect.y - top, width: originalRect.width, height: originalRect.height }),
        runtimeToOriginalScale: { x: scaleX, y: scaleY } };
}

async function capturePage(h, root, id, stateName, sample, productionEntry) {
    if(alphaCapture)return{referenceId:id,title:titles[id],components:[],counts:{sprites:0,labels:0,buttons:0,masks:0}};
    const nodes = [], components = [], masks = [];
    async function visit(node, path, parent, inheritedMasks, opacity) {
        if (!node.activeInHierarchy || !node.isValid) return;
        const layout = geometry(node, h), ownOpacity = node.getComponent(base.UIOpacity)?.opacity ?? 255;
        const actualOpacity = opacity * ownOpacity / 255, mask = node.getComponent(base.Mask), graphics = node.getComponent(Graphics);
        const nodeId = 'n' + String(nodes.length).padStart(4, '0');
        const entry = { id: nodeId, name: node.name, path, parent, sibling: node.getSiblingIndex(), drawOrder: nodes.length, layout,
            opacity: round(actualOpacity), maskChain: [...inheritedMasks] };
        nodes.push(entry);
        const currentMasks = [...inheritedMasks];
        if (mask) {
            const maskId = 'm' + String(masks.length).padStart(3, '0');
            masks.push({ id: maskId, node: nodeId, path, type: mask.type, typeName: ['rectangle', 'ellipse', 'graphics-stencil', 'sprite-stencil'][mask.type],
                inverse: !!mask.inverted, layout, commands: graphics?.commands || [] });
            currentMasks.push(maskId); entry.maskChain = [...currentMasks];
        }
        const sprite = node.getComponent(base.Sprite), frame = sprite?.spriteFrame, asset = frame?.texture?.image?.auditAsset;
        const label = node.getComponent(base.Label), button = node.getComponent(base.Button), scroll = node.getComponent(base.ScrollView);
        const add = value => { components.push({ id: 'c' + String(components.length).padStart(4, '0'), node: nodeId, path, name: node.name, ...value }); };
        if (sprite) {
            if (!asset) throw Error('Unresolved Sprite pixels in ' + id + ': ' + path);
            const crop = await exportCrop(asset, frame);
            add({ type: 'Sprite', role: /backdrop|background|scenery|pieces|paper|blank|patch/i.test(node.name) ? 'static-decoration-or-patch' : 'independent-art', ...crop,
                alphaSource:h.use('ui/ReferenceAlphaAssets.ts').referenceAlphaForNode(node),
                asset: asset.id, spriteType: sprite.type === base.Sprite.Type.SLICED ? 'nine-slice' : 'simple',
                insets: { left: frame.insetLeft || 0, right: frame.insetRight || 0, top: frame.insetTop || 0, bottom: frame.insetBottom || 0 },
                tint: color(sprite.color), opacity: round(actualOpacity), layout, masks: currentMasks,
                reconstruction: 'Use contentRectWithinSlice, the production layout and mask chain. Preserve fractional crop edges; apply native nine-slice only when declared.' });
        }
        if (label) add({ type: 'Label', text: label.string || '', fontFamily: label.fontFamily || 'Noto Sans CJK SC', fontSize: label.fontSize, lineHeight: label.lineHeight,
            bold: !!label.isBold, horizontalAlign: label.horizontalAlign, verticalAlign: label.verticalAlign, wrap: !!label.enableWrapText, overflow: label.overflow,
            color: color(label.color), outline: label.enableOutline ? { color: color(label.outlineColor), width: label.outlineWidth } : null,
            shadow: label.enableShadow ? { color: color(label.shadowColor), offset: label.shadowOffset, blur: label.shadowBlur } : null,
            layout, masks: currentMasks, dynamic: true, reconstruction: 'Keep a native live Label; text is this rule-derived sample, not a baked replacement image.' });
        if (button || node.eventNames().some(event => String(event).startsWith('touch-'))) {
            let visibleRect = rectIntersection(layout.rect, { x: 0, y: 0, width: screen.width, height: screen.height });
            for (const maskId of currentMasks) visibleRect = rectIntersection(visibleRect, masks.find(item => item.id === maskId).layout.rect);
            const events = node.eventNames().filter(event => event !== base.Node.EventType.NODE_DESTROYED).map(event => ({ event: String(event), listenerCount: node.listenerCount(event), handlers: node.listeners(event).map(handler => ({ name: handler.name || 'anonymous', sourceSHA256: hash(String(handler)) })) }));
            add({ type: button ? 'Button' : 'TouchTarget', interactable: button?.interactable !== false, transition: button?.transition,
                hitRect: layout.rect, visibleBoundingRect: visibleRect, masks: currentMasks, events, layout,
                bindingScope: 'Actual production event listeners observed; captured handler identity only. Export does not execute purchases, rewards, navigation or player writes.' });
        }
        if (graphics?.commands.length) add({ type: mask ? 'MaskGraphics' : 'Graphics', commands: graphics.commands, layout, masks: currentMasks,
            coordinateSystem: 'Node-local Cartesian coordinates, positive Y upward; apply layout origin and scale for top-left viewport coordinates.' });
        if (scroll) add({ type: 'ScrollView', horizontal: !!scroll.horizontal, vertical: scroll.vertical !== false, offset: scroll.getScrollOffset(),
            contentNode: scroll.content?.name, layout, masks: currentMasks });
        for (let i = 0; i < node.children.length; i++) await visit(node.children[i], path + '/' + node.children[i].name + '[' + i + ']', nodeId, currentMasks, actualOpacity);
    }
    await visit(root, root.name + '[0]', null, [], 1);
    const board = registered.find(item => item.name === pageBoard(id));
    const result = { referenceId: id, title: titles[id], stateName, productionEntry, viewport: screen,
        coordinateSystem: 'Layout and hit rectangles: viewport CSS pixels, top-left origin. SpriteFrame source rectangles: original or runtime image top-left pixels as explicitly named.',
        reference: { asset: pageBoard(id), path: portable(resolve(GAME, board.sourcePath)), width: board.sourceSize[0], height: board.sourceSize[1], sha256: hash(readFileSync(resolve(GAME, board.sourcePath))) },
        sample, nodes, masks, components,
        counts: { nodes: nodes.length, sprites: components.filter(c => c.type === 'Sprite').length, labels: components.filter(c => c.type === 'Label').length,
            buttons: components.filter(c => c.type === 'Button' || c.type === 'TouchTarget').length, masks: masks.length },
        limitations: ['Component-boundary export, not a Cocos GPU/browser/device screenshot.', 'Text remains native, variable game data remains live.', 'Real 3D scene and board geometry are omitted from material crops.', 'Static rounded controls use baked RGBA8 PNG coverage. Native masks remain only for dynamic content and scroll clipping.'] };
    if (!result.counts.sprites) throw Error('No production art captured for reference ' + id);
    json('pages/' + id + '.json', result);
    console.log(`${id} ${titles[id]}: ${result.counts.sprites} slices, ${result.counts.labels} labels, ${result.counts.buttons} controls`);
    return result;
}

function lifeSamples(h) {
    const modules = { ...h.use('world/life/LifeCore.ts'), ...h.use('world/life/LifeSession.ts'), ...h.use('world/life/LifeLocations.ts'), ...h.use('world/life/LifeServicePoints.ts'), ...h.use('world/life/LifeDiaryPhotoStage.ts') };
    const action = (id, label, tone = 'primary') => ({ id, label, tone });
    const baseFrame = { mode: 'home', location: '归园营地', coins: 180, parts: 30, progress: '救援 0 / 24', taskTitle: '园艺车旁的小兔', taskDescription: '查看受困的园艺车', taskProgress: '1 / 7 · 14 米', primary: action('mission.perform', '前往园艺车'), secondary: action('vehicle.toggle', '驾驶救援车', 'secondary'), panel: 'none', soundOn: true, musicOn: true };
    let state = { life: modules.createLifeState(), coins: 180, parts: 30, activity: 'life', cameraLocked: false }, panel = 'none';
    const session = new modules.LifeSession({ state: () => state, view: () => ({ distanceToTarget: () => 0 }), panel: () => panel, open: value => panel = value });
    const samples = new Map();
    const sample = (id, name, kind) => {
        panel = kind;
        const value = session.frame({ ...baseFrame, homeAvailable: true, saveReady: true, storyHints: true, coins: state.coins, parts: state.parts, panel: kind,
            ...(kind === 'journal' ? { diary: { memory: 'home', status: 'failed', revision: 1, photos: {}, available: Object.fromEntries(['home', 'harvest', 'bridge'].map(memory => [memory, modules.lifeDiaryPhotoAvailable(state.life, memory)])) } } : {}) });
        samples.set(id, { name, frame: value });
    };
    const perform = (action, target) => {
        const result = modules.reduceLife(state.life, action, { position: modules.resolveLifeTarget(state.life, target).position }, state);
        if (!result.ok) throw Error('Could not prepare rule-derived life sample: ' + JSON.stringify(action) + ' ' + result.message);
        state = { ...state, life: result.life, coins: result.coins, parts: result.parts };
    };
    sample('03', 'newcomer', 'none'); sample('06', 'life-tasks', 'life');
    // R5 missing states follow the same real rule preparation used by the
    // production-life audit. Inventory and archive tabs are opened later by
    // their actual UI click handlers, never by changing inventory/story data.
    sample('39', 'zhou-key-dialogue', 'dialogue');
    sample('40', 'inventory-empty-memory-tab', 'inventory');
    sample('41', 'diary-empty-locked', 'journal');
    for (let guard = 0; guard < 60; guard++) {
        const objective = modules.getLifeObjective(state.life); if (!objective) break;
        const step = objective.step;
        if (step.id === 'life-03-diagnose') { sample('07', 'diagnosis', 'dialogue'); for (const cue of ['cold', 'dry', 'quiet']) perform({ type: 'inspect', cue }, 'life-clinic'); }
        if (step.id === 'life-04-buy-medicine') sample('10', 'pharmacy', 'shop');
        if (step.id === 'life-08-treat') { sample('09', 'care-record', 'animal'); sample('11', 'inventory', 'inventory'); }
        if (step.id === 'life-09-observe') {
            perform({ type: 'tutorial', event: 'shuttle' }, 'life-ward');
            for (let i = 0; i < 2; i++) perform({ type: 'tutorial', event: 'clear-ground' }, 'life-warmhouse');
            perform({ type: 'tutorial', event: 'preview-house' }, 'life-warmhouse');
        }
        if (step.id === 'life-11-floor') { sample('12', 'building', 'homestead'); sample('13', 'placement', 'placement'); }
        if (step.id === 'life-34-harvest') {
            perform({ type: 'first-harvest', kind: 'pick' }, 'life-garden'); perform({ type: 'first-harvest', kind: 'pick' }, 'life-garden');
            perform({ type: 'first-harvest', kind: 'place', bundle: 0, destination: 'bowl' }, 'life-garden');
            perform({ type: 'first-harvest', kind: 'place', bundle: 1, destination: 'supply' }, 'life-garden');
            sample('14', 'first-harvest', 'harvest');
            perform({ type: 'first-harvest', kind: 'place', bundle: 1, destination: 'seedbed' }, 'life-garden');
            perform({ type: 'first-harvest', kind: 'confirm' }, 'life-garden'); continue;
        }
        perform({ type: 'step', stepId: step.id, ...(step.choices ? { choice: step.choices[0].id } : {}) }, step.targetId);
        if (step.id === 'life-15-feed') {
            sample('04', 'world', 'none'); sample('08', 'companions', 'care'); sample('25', 'map', 'map'); sample('16', 'diary', 'journal'); sample('23', 'settings', 'settings');
            sample('42', 'history-chapters-after-first-care', 'journal');
            const world = samples.get('04').frame;
            samples.set('33', { name: 'camera-locked', frame: { ...world, cameraLocked: true } });
            samples.set('05', { name: 'folded', frame: { ...world, hudCollapsed: true } });
            samples.set('32', { name: 'folded-interaction', frame: { ...world, hudCollapsed: true, contextAction: action('life:nearby', '查看米粒') } });
            samples.set('28', { name: 'save-failure', frame: { ...world, saveReady: false, error: { message: '本次进度暂留在游戏中。\n请重试保存，先不要关闭游戏。', retry: action('storage.retry', '重试保存'), stay: action('storage.stay', '继续留在游戏中', 'secondary') } } });
        }
    }
    sample('15', 'visitors', 'business'); sample('26', 'npc', 'npcs');
    for (const id of ['life-orchard', 'life-monkey']) perform({ type: 'side', questId: 'lost-bell' }, id);
    session.card('life:side:lost-bell'); sample('34', 'bell-choice', 'dialogue');
    return samples;
}

async function captureLife(h, samples, id) {
    const sample = samples.get(id), page = h.page();
    const { WorldV4HUD } = h.use('world/v4/WorldV4HUD.ts');
    const hud = new WorldV4HUD(page, { action() {}, panel() {} });
    hud.render(sample.frame); await h.drain();
    const openedControl = { '40': 'InventoryTabs-memory', '42': 'JournalTabs-chapters' }[id];
    if (openedControl) {
        const control = find(page, openedControl);
        if (!control) throw Error('Missing production supplemental-state control ' + openedControl);
        control.emit(base.Button.EventType.CLICK); await h.drain();
    }
    if (sample.frame.panel === 'harvest') {
        const { referenceLayout } = h.use('ui/UIReferenceAtlas.ts');
        const r = referenceLayout(h.responsive.viewportFor(hud.root), 852, 1846), p = hud.root.worldPosition, s = hud.root.worldScale;
        hud.updateLifeHarvestTargets([['basket', 255, 1289], ['bowl', 192, 949], ['supply', 721, 950], ['seedbed', 442, 734]].map(([target, x, y]) => ({ id: target, label: target, x: (p.x + r.x(x) * s.x) / h.ratio, y: (p.y + r.y(y) * s.y) / h.ratio, world: { x: -94, y: .6, z: -60 } })));
    }
    await h.drain();
    const result = await capturePage(h, page, id, sample.name, { kind: 'rule-derived-life-fixture', frame: sample.frame,
        presentationActions: openedControl ? [{ event: 'click', node: openedControl, changesPlayerData: false }] : [],
        harvestProjection: id === '14' ? 'Declared UI coordinate fixture only; not camera/GPU evidence' : undefined }, 'game/assets/scripts/world/v4/WorldV4HUD.ts');
    hud.destroy(); page.destroy(); return result;
}

async function captureCampaign(h, id, missionIndex, variant='') {
    const page = h.page(); let hud, station, loading;
    const { CAMPAIGN_ENTRIES: catalog } = h.use('gameplay/core/CampaignManifest.ts');
    const { drawCampaignPage } = h.use('app/CampaignPages.ts'), { RescueHUD } = h.use('ui/RescueHUD.ts'), { StationView } = h.use('actors/StationView.ts');
    const { puzzleReferenceInsets } = h.use('ui/CampaignReferenceLayout.ts');
    let stateName = titles[id], sample = { kind: 'declared-campaign-ui-fixture' }, entry;
    if (id === '01') {
        h.use('app/ModeHome.ts').drawModeHome(page, { completed: 132, total: 500 }, { world() {}, challenges() {}, story() {}, settings() {} });
        sample = { ...sample, completed: 132, total: 500 }; entry = 'app/ModeHome.ts';
    } else if (id === '02' || id === '27') {
        const progress = id === '27' ? { phase: 'error', label: '这段路暂时没连上', error: true } : { phase: 'world', label: '整理小屋与伙伴的行李', ratio: .72 };
        loading = new (h.use('ui/LoadingExperience.ts').LoadingExperience)(page, { retry() {}, cancel() {} }); loading.update(progress);
        sample = { ...sample, progress }; entry = 'ui/LoadingExperience.ts';
    } else if (['17', '18', '24', '29'].includes(id)) {
        const save = { progress: { version: 1, best: Object.fromEntries(catalog.slice(0, id === '29' ? 60 : 3).map(item => [item.id, item.optimalSteps])), coins: 180, soundOn: true }, musicOn: true, bonusClaims: [], gardens: [0, 0, 0, 0], run: null };
        const state = { page: { '17': 'chapters', '18': 'map', '24': 'collection', '29': 'shop' }[id], chapter: variant==='locked-map'?1:0, collectionTab: 'animals', category: 'vehicle', selected: 'forest-postman', ownedOnly: false, scroll: {}, notice: '' };
        drawCampaignPage(page, catalog, save, state, { update() {}, home() {}, play() {}, purchase() {}, equip() {} });
        sample = { ...sample, save, state }; entry = 'app/CampaignPages.ts';
    } else {
        let f = { ...rescueFrame(missionIndex ?? (id === '30' ? 160 : id === '31' ? 260 : id === '19' ? 20 : id === '20' || id === '35' ? 16 : 2)), canUndo: false };
        if(variant==='level5-feedback'){
            const route=JSON.parse(readFileSync(resolve(GAME,'levels/solutions-500.json'),'utf8'))[4].solution;
            for(const move of route.slice(0,3)){const result=h.use('gameplay/core/rules.ts').rescueRules.step(f.mission.level,f.state,move);if(!result.ok)throw Error('Level 5 replay rejected');f={...f,state:result.state};}
            f={...f,moves:3,canUndo:true,message:'已送达 '+f.state.arrived.length+' 只动物。'};
        }
        if (id === '31') {
            const route = JSON.parse(readFileSync(resolve(GAME, 'levels/solutions-500.json'), 'utf8'))[260].solution;
            const moved = h.use('gameplay/core/rules.ts').rescueRules.step(f.mission.level, f.state, route[0]);
            if (!moved.ok) throw Error('Gate sample could not replay the real first move'); f = { ...f, state: moved.state, moves: 1, canUndo: true };
        }
        if (id === '21') f = { ...f, state: { ...f.state, status: 'stuck' }, canUndo: true };
        if (id === '22' || id === '35') f = { ...f, state: { ...f.state, status: 'won', arrived: [...f.mission.level.goals], queue: [], vehicles: f.state.vehicles.map(v => ({ ...v, node: null })) }, stars: 3, reward: 3, bonusAvailable: id === '35', visitorSpecies: id === '22' ? 'rabbit' : undefined, moves: 3 };
        station = new StationView(page); station.setViewport(puzzleReferenceInsets(f.index < 20)); station.setReferenceBoard(f.index, false); station.render(f);
        hud = new RescueHUD(page, controls([]), collapsed => { station.setReferenceBoard(f.index, collapsed); station.render(f); }); hud.render(f);
        if (id === '38') find(page, 'TutorialFold').emit('click');
        if (id === '20') find(page, 'Hint').emit('click');
        if (id === '36') h.use('ui/ChallengeSettings.ts').drawChallengeSettings(page, { soundOn: () => variant!=='settings-off', musicOn: () => variant!=='settings-off', saveReady: () => true, sound() {}, music() {}, close() {}, chapters() {} });
        sample = { ...sample, frame: f }; entry = id === '36' ? 'ui/ChallengeSettings.ts' : 'ui/RescueHUD.ts';
    }
    await h.drain();
    const result = await capturePage(h, page, id, stateName, sample, 'game/assets/scripts/' + entry);
    hud?.destroy(); station?.destroy(); loading?.destroy(); page.destroy(); return result;
}

function reviewHtml(pages, manifest) {
    const rows = pages.map(page => ({ referenceId: page.referenceId, title: page.title, reference: page.reference, counts: page.counts,
        components: page.components.map(c => ({ id: c.id, name: c.name, type: c.type, path: c.path, image: c.type === 'Sprite' ? c.slicePath : undefined,
            rect: c.layout?.rect, sourceRect: c.originalSourceRect, sliceId: c.sliceId, text: c.text, interactable: c.interactable, masks: c.masks })) }));
    const data = JSON.stringify(rows).replace(/</g, '\\u003c');
    return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>萌兽归园队 · 38屏与4种补充状态UI拆分</title><style>*{box-sizing:border-box}body{margin:0;background:#f2efdf;color:#214b2f;font:16px/1.55 system-ui,sans-serif}header{padding:24px;max-width:1200px;margin:auto}h1{margin:0;font-size:25px}p{max-width:1000px}nav{display:flex;gap:12px;position:sticky;top:0;padding:14px 24px;background:#fff9e8;z-index:4;border-block:1px solid #d9cead;flex-wrap:wrap}select,input{font:inherit;padding:8px;border:1px solid #baaf8b;border-radius:8px}main{padding:20px 24px;max-width:1400px;margin:auto}.stats{margin:0 0 16px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:16px}.card{border:1px solid #d5c8a6;background:#fffaf0;border-radius:10px;overflow:hidden;min-width:0}.art{height:190px;display:flex;align-items:center;justify-content:center;background:repeating-conic-gradient(#e8e8e8 0 25%,#fff 0 50%) 0/18px 18px}.art img{max-width:100%;max-height:100%;object-fit:contain}.info{padding:12px;font-size:14px;overflow-wrap:anywhere}.info b{font-size:15px}code{font-size:12px}.native{font-size:22px;padding:18px;white-space:pre-wrap}.empty{padding:24px;color:#685d42}a{color:#225f37}</style><header><h1>萌兽归园队 · 38屏与4种补充状态UI拆分</h1><p>从当前生产组件读取独立图片切片、原生文本、按钮热区和遮罩。静态控件使用真实透明PNG，背景块保留原图像素；精确裁切、布局、层级和交互绑定见每页JSON。真实3D世界及棋盘没有被整页图替换。</p><p>这是素材与组件导出，不是浏览器/GPU截图或1:1验收结论。共 ${manifest.counts.pages} 个状态、${manifest.counts.uniqueSlices} 个独立原图切片。</p></header><nav><label>页面 <select id="page"></select></label><label>组件 <select id="type"><option value="all">全部</option><option>Sprite</option><option>Label</option><option>Button</option><option>Graphics</option><option>MaskGraphics</option><option>ScrollView</option></select></label><input id="search" placeholder="按节点名称查找"><a href="manifest.json">总清单</a><a id="pagejson">本页坐标JSON</a></nav><main><p class="stats" id="stats"></p><div id="grid" class="grid"></div></main><script>const pages=${data};const page=document.getElementById('page'),type=document.getElementById('type'),search=document.getElementById('search'),grid=document.getElementById('grid');for(const p of pages){const o=document.createElement('option');o.value=p.referenceId;o.textContent=p.referenceId+' '+p.title;page.append(o)}function draw(){const p=pages.find(x=>x.referenceId===page.value);document.getElementById('pagejson').href='pages/'+p.referenceId+'.json';document.getElementById('stats').textContent='图片 '+p.counts.sprites+' · 原生文字 '+p.counts.labels+' · 控件 '+p.counts.buttons+' · 遮罩 '+p.counts.masks;grid.replaceChildren();for(const c of p.components){if(type.value!=='all'&&type.value!==c.type||search.value&&!c.name.toLowerCase().includes(search.value.toLowerCase()))continue;const card=document.createElement('article');card.className='card';const art=document.createElement('div');art.className='art';if(c.type==='Sprite'){const image=document.createElement('img');image.src=c.image;image.loading='lazy';art.append(image)}else{const label=document.createElement('div');label.className='native';label.textContent=c.type==='Label'?c.text:c.type;art.append(label)}const info=document.createElement('div');info.className='info';const name=document.createElement('b');name.textContent=c.name;info.append(name);for(const line of [c.type,c.rect?'布局 '+JSON.stringify(c.rect):'',c.sourceRect?'原图 '+JSON.stringify(c.sourceRect):'',c.masks?.length?'遮罩 '+c.masks.join(', '):'']){const row=document.createElement('div');row.textContent=line;info.append(row)}card.append(art,info);grid.append(card)}}page.onchange=type.onchange=search.oninput=draw;draw();</script></html>`;
}

async function verify() {
    if (existsSync(resolve(OUT, 'last-export-error.json'))) throw Error('Previous export did not complete; regenerate before verification');
    const manifest = JSON.parse(readFileSync(resolve(OUT, 'manifest.json'), 'utf8'));
    if (manifest.generator !== 'export-reference-slices/v1') throw Error('Not a supported UI slice export');
    const currentInputs = sourceFingerprint();
    if (hash(JSON.stringify(currentInputs)) !== manifest.sourceFingerprint) throw Error('Production source changed after export; regenerate the slices');
    let pixels = 0;
    for (const slice of manifest.slices) {
        const original = readFileSync(resolve(REPO, slice.originalPath));
        if (hash(original) !== slice.originalSHA256) throw Error('Original source changed ' + slice.originalPath);
        const png = readFileSync(resolve(OUT, slice.path));
        if (hash(png) !== slice.sha256) throw Error('Slice file changed ' + slice.path);
        const expected = await sharp(original).extract(slice.pixelCrop).ensureAlpha().raw().toBuffer();
        const actual = await sharp(png).ensureAlpha().raw().toBuffer();
        if (!expected.equals(actual) || hash(actual) !== slice.rawRgbaSHA256) throw Error('Pixel mismatch ' + slice.path);
        pixels += slice.width * slice.height;
    }
    for (const page of manifest.pages) {
        const document = JSON.parse(readFileSync(resolve(OUT, page.manifest), 'utf8'));
        if (document.referenceId !== page.referenceId || document.components.length !== page.componentCount) throw Error('Page manifest mismatch ' + page.referenceId);
        for (const component of document.components) if (component.type === 'Sprite' && !manifest.slices.some(slice => slice.id === component.sliceId)) throw Error('Unlisted image slice');
    }
    console.log(JSON.stringify({ verified: true, pages: manifest.pages.length, slices: manifest.slices.length, exactOriginalPixels: pixels, sourceFingerprint: manifest.sourceFingerprint }));
}

if (args.includes('--verify')) {
    await verify();
} else {
    mkdirSync(OUT, { recursive: true });
    const previous = existsSync(resolve(OUT, 'output-files.json')) ? JSON.parse(readFileSync(resolve(OUT, 'output-files.json'), 'utf8')) : null;
    if (previous && previous.generator !== 'export-reference-slices/v1') throw Error('Existing output directory has a different owner');
    try {
    const inputs = sourceFingerprint(), fingerprint = hash(JSON.stringify(inputs));
    const h = createHarness(); await h.ready(); await h.drain();
    const ui = h.use('ui/UIV61Assets.ts');
    const alpha = h.use('ui/ReferenceAlphaAssets.ts');alpha.captureReferenceAlpha(alphaCapture);
    const artNames=Object.keys(ui.V61_ART_SIZES).filter(name => referenceNames.has(name) || name === 'bell-porch-unselected');
    const artLeases=artNames.map(name=>ui.retainUIV61Art(name));
    await Promise.all(artNames.map(name => ui.preloadUIV61Art(name)));
    await h.drain();
    const life = lifeSamples(h), pages = [];
    const selected = Array.from({ length: 42 }, (_, index) => String(index + 1).padStart(2, '0')).filter(id => !requestedPages.length || requestedPages.includes(id));
    if (!selected.length || requestedPages.some(id => !titles[id])) throw Error('Unknown reference page requested');
    for (const id of selected) pages.push(await (life.has(id) ? captureLife(h, life, id) : captureCampaign(h, id)));
    const coverage=[];
    if(alphaCapture&&!requestedPages.length){
        // Four/five vehicle cards and later rule variants must not silently
        // fall back to hard stencil edges outside the showcase missions.
        for(let index=0;index<500;index++){
            const before=alpha.referenceAlphaRequests().length;
            await captureCampaign(h,index<20?'37':'19',index);
            if(index<20)await captureCampaign(h,'38',index);
            coverage.push({mission:index+1,newShapes:alpha.referenceAlphaRequests().length-before});
        }
        await captureCampaign(h,'38',4,'level5-feedback');
        await captureCampaign(h,'36',2,'settings-off');
        await captureCampaign(h,'18',undefined,'locked-map');
    }
    json('alpha-requests.json',{version:1,requests:alpha.referenceAlphaRequests(),campaignCoverage:coverage});
    h.canvas.destroy();
    for(const release of artLeases)release();
    if (hash(JSON.stringify(sourceFingerprint())) !== fingerprint) throw Error('Production files changed during export. Retry after UI edits settle.');
    const assets = [...sourceAssets.values()].map(({ originalBytes, runtimeBytes, ...metadata }) => metadata);
    const slices = [...exportedSlices.values()].sort((a, b) => a.path.localeCompare(b.path));
    const manifest = { generator: 'export-reference-slices/v1', referenceSet: 'V6.1 latest 38-state reference set plus four R5 supplemental states; original 01–38 IDs preserved', sourceFingerprint: fingerprint, sourceInputs: inputs,
        counts: { pages: pages.length, uniqueSlices: slices.length, components: pages.reduce((n, p) => n + p.components.length, 0), sprites: pages.reduce((n, p) => n + p.counts.sprites, 0), labels: pages.reduce((n, p) => n + p.counts.labels, 0), buttons: pages.reduce((n, p) => n + p.counts.buttons, 0), sliceBytes: slices.reduce((n, s) => n + s.bytes, 0) },
        viewport: screen, fullPageReferenceSprites: 0, worldPictureReplacement: false,
        pages: pages.map(page => ({ referenceId: page.referenceId, title: page.title, manifest: 'pages/' + page.referenceId + '.json', componentCount: page.components.length, counts: page.counts })), assets, slices,
        rules: ['No full-page reference sprite may pass the exporter.', 'Static UI uses original RGB pixels with explicit soft alpha silhouettes; unchanged backdrop pieces remain integer source crops. Fractional coordinates and nine-slice data are preserved separately.', 'Native labels, hit rectangles and masks are not flattened into imagery.', 'Rule-derived samples are controlled fixtures, not player saves or GPU/device screenshots.'] };
    json('manifest.json', manifest);
    writeOwned('index.html', reviewHtml(pages, manifest));
    writeOwned('README.txt', '萌兽归园队 · 最新38屏与4种补充状态 UI逐件拆分\n\n打开index.html查看各页独立图块。pages/01.json至42.json记录生产组件的原像素坐标、布局、层级、原生文字、按钮热区和遮罩。\n\n静态圆角、叶片等控件已按生产轮廓输出RGBA8连续透明PNG。alphaSource记录原图坐标和轮廓；contentRectWithinSlice记录图集小数边缘。未镂空的原图背景块仍保留矩形原像素。动态照片、滚动内容等保留maskChain，不能用截图替代实时内容。\n原生Label保持实时文本，Button保持真实事件绑定。没有把真实3D世界、可交互棋盘或动态数字烘焙成整页截图。\n\n生成：node game/tools/art/v61-ui/export-reference-slices.mjs\n验证：node game/tools/art/v61-ui/export-reference-slices.mjs --verify\n--out可指定导出目录，--page 01,14可限定状态，--size 390x844可指定采样视口。\n\n本目录是素材与组件导出，不是Cocos GPU、浏览器、微信或手机截图，也不声称已完成1:1视觉验收。\n');
    json('output-files.json', { generator: 'export-reference-slices/v1', files: [...writtenFiles, 'output-files.json'].sort() });
    // Only previously enumerated files owned by this exporter can be retired.
    for (const stale of previous?.files || []) if (!writtenFiles.has(stale)) {
        const path = resolve(OUT, stale); if (!path.startsWith(OUT + sep)) throw Error('Invalid prior output manifest');
        if (existsSync(path)) rmSync(path);
    }
    console.log(JSON.stringify({ out: OUT, ...manifest.counts, sourceFingerprint: fingerprint }));
    } catch (error) {
        // Retain exact ownership of partial output, so a later successful run
        // can retire only this exporter's stale files without a broad cleanup.
        json('last-export-error.json', { generator: 'export-reference-slices/v1', status: 'incomplete', message: String(error?.message || error),
            scope: 'These partial slices must not be presented as a completed reference export.' });
        json('output-files.json', { generator: 'export-reference-slices/v1', files: [...new Set([...(previous?.files || []), ...writtenFiles, 'output-files.json'])].sort() });
        throw error;
    }
}

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Asset preparation only: built-in GPT imagegen authors the artwork. This file
// resizes/compresses those exact images and slices their declared atlas cells.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const source = resolve(root, '../generated_images');
const output = join(root, 'assets/resources/world-v42');
const require = createRequire(import.meta.url);
let sharp;
try { sharp = require('sharp'); } catch { sharp = require(join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'sharp')); }
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = [];

function folder(path) {
    mkdirSync(path, { recursive: true });
    if (!existsSync(path + '.meta')) writeFileSync(path + '.meta', JSON.stringify({
        ver: '1.2.0', importer: 'directory', imported: true, uuid: randomUUID(), files: [], subMetas: {}, userData: {},
    }, null, 2) + '\n');
}

function metadata(file, width, height, alpha) {
    const old = existsSync(file + '.meta') ? JSON.parse(readFileSync(file + '.meta')) : null;
    const id = old?.uuid || randomUUID(), name = basename(file).replace(/\.[^.]+$/, '');
    const template = JSON.parse(readFileSync(join(root, 'assets/uihome/nav-guide.png.meta')));
    template.uuid = id; template.files = ['.json', alpha ? '.png' : '.jpg'];
    const texture = template.subMetas['6c48a'];
    texture.uuid = id + '@6c48a'; texture.displayName = name;
    texture.userData.imageUuidOrDatabaseUri = id;
    const frame = template.subMetas['f9941']; frame.uuid = id + '@f9941'; frame.displayName = name;
    Object.assign(frame.userData, { width, height, rawWidth: width, rawHeight: height,
        imageUuidOrDatabaseUri: id + '@6c48a', packable: false });
    delete frame.userData.vertices;
    Object.assign(template.userData, { hasAlpha: alpha, redirect: id + '@6c48a', type: alpha ? 'sprite-frame' : 'texture' });
    if (!alpha) delete template.subMetas['f9941'];
    writeFileSync(file + '.meta', JSON.stringify(template, null, 2) + '\n');
}

async function prepare(input, file, width, height, cell) {
    const bytes = readFileSync(join(source, input));
    let pipeline = sharp(bytes);
    if (cell) {
        const info = await pipeline.metadata();
        const left = Math.round(info.width * cell[0] / cell[1]);
        const right = Math.round(info.width * (cell[0] + 1) / cell[1]);
        pipeline = pipeline.extract({ left, top: 0, width: right - left, height: info.height });
    }
    const destination = join(output, file), alpha = file.endsWith('.png');
    pipeline = pipeline.resize(width, height, { fit: 'fill', kernel: 'lanczos3' });
    await (alpha ? pipeline.png({ palette: true, colours: 256, dither: 0.5, effort: 10 })
        : pipeline.removeAlpha().jpeg({ quality: 88, mozjpeg: true })).toFile(destination);
    metadata(destination, width, height, alpha);
    const saved = readFileSync(destination), info = await sharp(saved).metadata();
    manifest.push({ path: 'assets/resources/world-v42/' + file, width, height, alpha: !!info.hasAlpha,
        bytes: saved.length, sha256: hash(saved), source: input, sourceSha256: hash(bytes),
        authoring: 'OpenAI built-in imagegen, approved V4 art references', atlasCell: cell || null });
}

folder(output); folder(join(output, 'ui'));
await prepare('exec-381367ec-c7b0-4ab4-87b4-f776cf7a5ce0.png', 'surface-atlas.jpg', 1024, 1024);
await prepare('exec-fd880cd7-8f57-4498-8724-abe2ad63b2e2.png', 'grass-ground.jpg', 512, 512);
await prepare('exec-308708a3-b38e-431e-8d7f-303501c7bec2.png', 'ui/paper-panel.png', 768, 768);
await prepare('exec-6878d34b-f604-4c0e-8aba-891480ec95dc.png', 'ui/paper-pill.png', 768, 224);
await prepare('exec-93924a57-3d73-4592-8c81-a8d6128767c9.png', 'ui/green-pill.png', 768, 224);
await prepare('exec-d50f84dc-ac4f-4042-94fd-9880bd48988a.png', 'ui/green-primary.png', 384, 448);
await prepare('exec-ff28b4aa-a00c-440d-9678-9c18a751b6d9.png', 'ui/compass.png', 256, 256);
for (const [index, name] of ['winch', 'rabbit-house', 'penguin-pool'].entries())
    await prepare('exec-01d11795-b19b-4751-bcd2-233a40ae5efa.png', 'ui/thumbnail-' + name + '.png', 256, 256, [index, 3]);
for (const [index, name] of ['rabbit', 'monkey', 'penguin'].entries())
    await prepare('exec-dede62b3-1d38-485c-a0c8-06dde22c536f.png', 'ui/portrait-' + name + '.png', 256, 256, [index, 3]);
writeFileSync(join(root, 'tools/art/world-v42/reference-images.json'), JSON.stringify({
    schemaVersion: 1, source: 'Approved V4 visual references; V4.2 production derivatives', images: manifest,
    totalBytes: manifest.reduce((sum, item) => sum + item.bytes, 0),
}, null, 2) + '\n');
console.log(JSON.stringify({ assets: manifest.length, bytes: manifest.reduce((sum, item) => sum + item.bytes, 0), files: manifest.map(x => ({ path: x.path, bytes: x.bytes, alpha: x.alpha })) }, null, 2));

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// Execute the delivered CommonJS first-screen, not a copied implementation.
// wx, image decoding, Canvas2D, WebGL and time below are controlled boundaries.
// This verifies API/lifecycle/geometry commands, not pixels, shader correctness,
// WeChat compatibility, GPU rendering, or real-device startup performance.
const SCOPE = 'Actual first-screen.js in Node VM with controlled wx/Image/Canvas2D/WebGL/time. Not WeChat DevTools, a GPU renderer, or a phone test.';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const STAGES = [0, 0.2, 0.4, 0.6, 1];
const FRAME_MS = 16;

function packagePath(root, source) {
    assert.equal(typeof source, 'string', 'Image source must be a package path');
    assert.ok(!/^(?:[a-z]+:|\/)/i.test(source) && !source.includes('\\'), 'Loading artwork must be local to the package');
    const clean = decodeURIComponent(source.split(/[?#]/)[0]);
    assert.ok(!/(?:^|\/)(?:logo|slogan)\.png$/i.test(clean), 'Stock Cocos logo/slogan path was requested: ' + clean);
    const absolute = resolve(root, clean), delta = relative(root, absolute);
    assert.ok(delta && delta !== '..' && !delta.startsWith('..' + sep) && !isAbsolute(delta), 'Loading image escapes the package');
    return absolute;
}

function imageSize(bytes) {
    if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
        return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
        let at = 2;
        while (at + 4 <= bytes.length) {
            if (bytes[at++] !== 0xff) continue;
            while (bytes[at] === 0xff) at++;
            const marker = bytes[at++];
            if (marker === 0xd9 || marker === 0xda) break;
            if (marker === 0x01 || marker >= 0xd0 && marker <= 0xd7) continue;
            const length = bytes.readUInt16BE(at);
            assert.ok(length >= 2 && at + length <= bytes.length, 'Malformed JPEG segment');
            if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
                return { width: bytes.readUInt16BE(at + 5), height: bytes.readUInt16BE(at + 3) };
            }
            at += length;
        }
    }
    throw Error('Checker supports actual PNG/JPEG loading assets only');
}

function createHarness(root, code, options = {}) {
    const { width = 390, height = 844, dpr = 2, webgl2 = false, noWebgl = false,
        imageMode = 'success', no2d = false } = options;
    let clock = 0, nextHandle = 1, nextResource = 1;
    const timeouts = new Map(), frames = new Map(), violations = [];
    const imageRequests = [], imageFiles = new Map(), contexts = [], offscreens = [], texts = [], artworkRects = [];
    const resources = [], uploads = [], draws = [], logs = [], attributeLocations = new Map();
    let boundProgram = null, boundTexture = null, boundArrayBuffer = null, boundElementBuffer = null;
    const enabledAttributes = new Set(), pointers = new Map();
    function check(condition, message) {
        if (!condition) { violations.push(message); throw Error(message); }
    }
    function allocate(kind) {
        const result = { id: nextResource++, kind, deleted: false };
        resources.push(result); return result;
    }
    function live(resource, kind) {
        check(resource?.kind === kind && !resource.deleted, 'Invalid or deleted ' + kind + ' used');
        return resource;
    }
    function dispose(resource, kind) {
        if (resource == null) return;
        live(resource, kind); resource.deleted = true;
    }
    function timeout(callback, delay = 0, ...args) {
        const id = nextHandle++;
        timeouts.set(id, { due: clock + Math.max(0, Number(delay) || 0), callback: () => callback(...args) });
        return id;
    }
    function raf(callback) {
        const id = nextHandle++; frames.set(id, { due: clock + FRAME_MS, callback }); return id;
    }
    async function flushMicrotasks() { for (let n = 0; n < 12; n++) await Promise.resolve(); }
    async function step(until = Infinity) {
        await flushMicrotasks();
        const next = Math.min(...[...timeouts.values(), ...frames.values()].map(task => task.due));
        if (!Number.isFinite(next) || next > until) { if (Number.isFinite(until)) clock = until; return false; }
        clock = next;
        for (const [id, task] of [...timeouts]) if (task.due <= clock && timeouts.has(id)) {
            timeouts.delete(id); task.callback(); await flushMicrotasks();
        }
        for (const [id, task] of [...frames]) if (task.due <= clock && frames.has(id)) {
            frames.delete(id); task.callback(clock); await flushMicrotasks();
        }
        return true;
    }
    async function settle(promise, label, budget = 3200) {
        assert.equal(typeof promise?.then, 'function', label + ' must return a Promise/thenable');
        let state = 'pending', result;
        Promise.resolve(promise).then(value => { state = 'fulfilled'; result = value; }, error => { state = 'rejected'; result = error; });
        const until = clock + budget;
        for (let n = 0; n < 2000 && state === 'pending'; n++) {
            await flushMicrotasks();
            if (state !== 'pending') break;
            if (!await step(until)) break;
        }
        await flushMicrotasks();
        assert.notEqual(state, 'pending', label + ' did not settle within ' + budget + ' ms of controlled time');
        if (state === 'rejected') throw Error(label + ' rejected: ' + (result?.stack || result));
        return result;
    }
    async function advance(duration) {
        const until = clock + duration;
        for (let n = 0; n < 4000 && clock < until; n++) if (!await step(until)) break;
        await flushMicrotasks();
    }

    class ControlledImage {
        constructor() { this.width = 0; this.height = 0; this.onload = null; this.onerror = null; }
        set src(source) {
            this._src = source; imageRequests.push(source);
            const path = packagePath(root, source), bytes = readFileSync(path), size = imageSize(bytes);
            imageFiles.set(source, { path: relative(root, path), bytes: bytes.length, sha256: sha256(bytes), ...size });
            if (imageMode === 'hang') return;
            timeout(() => {
                if (imageMode === 'error') { this.onerror?.({ errMsg: 'controlled loading image error' }); return; }
                Object.assign(this, size); this.complete = true; this.onload?.({ target: this });
            }, imageMode === 'late' ? 6000 : 1);
        }
        get src() { return this._src; }
        addEventListener(type, callback) { this['on' + type] = callback; }
        removeEventListener(type, callback) { if (this['on' + type] === callback) this['on' + type] = null; }
    }

    function canvas2d(canvas) {
        const context = { canvas, font: '12px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', globalAlpha: 1 };
        const transformStack = [];
        const drawingMethods = ['clearRect', 'fillRect', 'strokeRect', 'beginPath', 'closePath', 'moveTo', 'lineTo',
            'quadraticCurveTo', 'bezierCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'fill', 'stroke', 'clip',
            'translate', 'scale', 'rotate', 'transform', 'setTransform', 'resetTransform', 'setLineDash', 'putImageData'];
        for (const method of drawingMethods) context[method] = (...args) => {
            for (const value of args) if (typeof value === 'number') check(Number.isFinite(value), 'Canvas2D received a non-finite coordinate');
        };
        context.save = () => transformStack.push({ font: context.font, textAlign: context.textAlign, textBaseline: context.textBaseline });
        context.restore = () => Object.assign(context, transformStack.pop() || {});
        context.measureText = text => {
            const size = Number(/([\d.]+)px/.exec(context.font)?.[1] || 12);
            const measured = [...String(text)].reduce((sum, char) => sum + (char.codePointAt(0) > 255 ? size : size * 0.56), 0);
            return { width: measured, actualBoundingBoxLeft: 0, actualBoundingBoxRight: measured,
                actualBoundingBoxAscent: size * 0.8, actualBoundingBoxDescent: size * 0.2 };
        };
        context.fillText = context.strokeText = (text, x, y, maxWidth) => {
            check(Number.isFinite(x) && Number.isFinite(y), 'Canvas2D text coordinates are not finite');
            check(!/cocos/i.test(String(text)), 'Visible loading text contains Cocos branding');
            const fontSize = Number(/([\d.]+)px/.exec(context.font)?.[1] || 12);
            const textWidth = Math.min(context.measureText(text).width, maxWidth || Infinity);
            const left = x - (context.textAlign === 'center' ? textWidth / 2 : ['right', 'end'].includes(context.textAlign) ? textWidth : 0);
            const top = y - (context.textBaseline === 'middle' ? fontSize / 2 : ['top', 'hanging'].includes(context.textBaseline) ? 0 : fontSize);
            check(left >= -0.01 && left + textWidth <= canvas.width + 0.01 && top >= -0.01 && top + fontSize <= canvas.height + 0.01,
                'Text exceeds the auxiliary canvas under controlled font metrics: ' + text);
            texts.push({ text: String(text), x, y, maxWidth, width: canvas.width, height: canvas.height, time: clock,
                controlledBounds: { left, top, right: left + textWidth, bottom: top + fontSize } });
        };
        context.drawImage = (image, ...args) => {
            check(image && image.width > 0 && image.height > 0, 'Canvas2D tried to draw an unloaded image');
            check([2, 4, 8].includes(args.length), 'Unexpected Canvas2D.drawImage signature');
            args.forEach(value => check(Number.isFinite(value), 'Canvas2D.drawImage coordinate is not finite'));
            if (args.length === 8) {
                const [x, y, w, h] = args;
                check(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= image.width + 0.01 && y + h <= image.height + 0.01,
                    'Hero atlas crop is outside the actual image');
            }
            const destination = args.length === 8 ? args.slice(4) : args.length === 4 ? args : [...args, image.width, image.height];
            const [x, y, w, h] = destination;
            check(x >= -0.01 && y >= -0.01 && w > 0 && h > 0 && x + w <= canvas.width + 0.01 && y + h <= canvas.height + 0.01,
                'Artwork destination rectangle exceeds the auxiliary canvas');
            artworkRects.push({ x, y, width: w, height: h, canvasWidth: canvas.width, canvasHeight: canvas.height });
        };
        context.createLinearGradient = context.createRadialGradient = () => ({ addColorStop(position) {
            check(Number.isFinite(position) && position >= 0 && position <= 1, 'Invalid Canvas2D gradient stop');
        } });
        context.createPattern = () => ({});
        context.getImageData = (_x, _y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
        return context;
    }
    function createOffscreen() {
        const canvas = { width: 1, height: 1, style: {}, _kind: 'offscreen-2d' };
        let context;
        canvas.getContext = type => {
            check(type === '2d', 'Auxiliary canvas should be used for 2D texture painting only');
            if (no2d) return null;
            return context ||= canvas2d(canvas);
        };
        offscreens.push(canvas); return canvas;
    }

    const gl = {
        ARRAY_BUFFER: 34962, ELEMENT_ARRAY_BUFFER: 34963, STATIC_DRAW: 35044, DYNAMIC_DRAW: 35048,
        VERTEX_SHADER: 35633, FRAGMENT_SHADER: 35632, COMPILE_STATUS: 35713, LINK_STATUS: 35714,
        TEXTURE_2D: 3553, TEXTURE0: 33984, TEXTURE1: 33985, RGBA: 6408, RGB: 6407,
        UNSIGNED_BYTE: 5121, UNSIGNED_SHORT: 5123, UNSIGNED_INT: 5125, FLOAT: 5126,
        LINEAR: 9729, NEAREST: 9728, CLAMP_TO_EDGE: 33071, TEXTURE_MIN_FILTER: 10241,
        TEXTURE_MAG_FILTER: 10240, TEXTURE_WRAP_S: 10242, TEXTURE_WRAP_T: 10243,
        UNPACK_FLIP_Y_WEBGL: 37440, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 37441,
        COLOR_BUFFER_BIT: 16384, DEPTH_BUFFER_BIT: 256, STENCIL_BUFFER_BIT: 1024,
        BLEND: 3042, DEPTH_TEST: 2929, CULL_FACE: 2884, SCISSOR_TEST: 3089,
        SRC_ALPHA: 770, ONE_MINUS_SRC_ALPHA: 771, ONE: 1, ZERO: 0,
        TRIANGLE_STRIP: 5, TRIANGLES: 4, MAX_TEXTURE_SIZE: 3379, NO_ERROR: 0,
        createShader(type) { return Object.assign(allocate('shader'), { type, source: '' }); },
        shaderSource(shader, source) { live(shader, 'shader').source = source; },
        compileShader(shader) { live(shader, 'shader').compiled = true; },
        getShaderParameter(shader) { return live(shader, 'shader').compiled === true; },
        getShaderInfoLog() { return ''; },
        deleteShader(shader) { dispose(shader, 'shader'); },
        createProgram() { return Object.assign(allocate('program'), { shaders: [], uniforms: {} }); },
        attachShader(program, shader) { live(program, 'program').shaders.push(live(shader, 'shader')); },
        linkProgram(program) { live(program, 'program').linked = true; },
        getProgramParameter(program) { return live(program, 'program').linked === true; },
        getProgramInfoLog() { return ''; },
        deleteProgram(program) { dispose(program, 'program'); },
        useProgram(program) { boundProgram = program ? live(program, 'program') : null; },
        getUniformLocation(program, name) { return { program: live(program, 'program'), name }; },
        uniform1f(location, value) { live(location.program, 'program').uniforms[location.name] = value; },
        uniform1i(location, value) { live(location.program, 'program').uniforms[location.name] = value; },
        uniform2f(location, a, b) { live(location.program, 'program').uniforms[location.name] = [a, b]; },
        uniform2fv(location, value) { live(location.program, 'program').uniforms[location.name] = [...value]; },
        uniform3fv(location, value) { live(location.program, 'program').uniforms[location.name] = [...value]; },
        uniform4fv(location, value) { live(location.program, 'program').uniforms[location.name] = [...value]; },
        uniform4f(location, ...value) { live(location.program, 'program').uniforms[location.name] = value; },
        createBuffer() { return allocate('buffer'); },
        deleteBuffer(buffer) { dispose(buffer, 'buffer'); },
        bindBuffer(target, buffer) {
            if (buffer) live(buffer, 'buffer');
            if (target === gl.ARRAY_BUFFER) boundArrayBuffer = buffer;
            else if (target === gl.ELEMENT_ARRAY_BUFFER) boundElementBuffer = buffer;
            else check(false, 'Unexpected buffer target');
        },
        bufferData(target, data) {
            const buffer = live(target === gl.ARRAY_BUFFER ? boundArrayBuffer : boundElementBuffer, 'buffer');
            buffer.data = typeof data === 'number' ? new Float32Array(data / 4) : new data.constructor(data);
        },
        bufferSubData(target, offset, data) {
            const buffer = live(target === gl.ARRAY_BUFFER ? boundArrayBuffer : boundElementBuffer, 'buffer');
            check(buffer.data, 'bufferSubData called before allocation'); buffer.data.set(data, offset / buffer.data.BYTES_PER_ELEMENT);
        },
        getAttribLocation(program, name) {
            const key = live(program, 'program').id + ':' + name;
            if (!attributeLocations.has(key)) attributeLocations.set(key, { id: attributeLocations.size, program, name });
            return attributeLocations.get(key).id;
        },
        enableVertexAttribArray(location) { enabledAttributes.add(location); },
        disableVertexAttribArray(location) { enabledAttributes.delete(location); },
        vertexAttribPointer(location, size, type, normalized, stride, offset) {
            pointers.set(location, { buffer: live(boundArrayBuffer, 'buffer'), size, type, normalized, stride, offset });
        },
        createTexture() { return Object.assign(allocate('texture'), { params: {} }); },
        deleteTexture(texture) { dispose(texture, 'texture'); },
        activeTexture() {},
        bindTexture(target, texture) {
            check(target === gl.TEXTURE_2D, 'Unexpected texture target'); boundTexture = texture ? live(texture, 'texture') : null;
        },
        texParameteri(target, property, value) {
            check(target === gl.TEXTURE_2D, 'Unexpected texture parameter target'); live(boundTexture, 'texture').params[property] = value;
        },
        texImage2D(...args) {
            const texture = live(boundTexture, 'texture');
            const source = args.length === 6 ? args[5] : null;
            const w = source ? source.width : args[3], h = source ? source.height : args[4];
            check(Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0, 'Texture upload has invalid dimensions');
            check(w <= 4096 && h <= 4096, 'Loading texture exceeds a conservative 4096-pixel dimension');
            texture.width = w; texture.height = h;
            uploads.push({ time: clock, texture: texture.id, width: w, height: h,
                source: source?._kind || source?.src || 'pixels', parameters: { ...texture.params } });
        },
        generateMipmap() { check(false, 'Loading textures should not depend on mipmaps'); },
        pixelStorei() {},
        enable() {}, disable() {}, blendFunc() {}, blendFuncSeparate() {},
        clearColor(...color) { color.forEach(channel => check(Number.isFinite(channel) && channel >= 0 && channel <= 1, 'Invalid clear color')); },
        clear() {},
        viewport(x, y, w, h) { check(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width * dpr && y + h <= height * dpr, 'Viewport exceeds main canvas'); },
        scissor() {}, flush() {}, finish() {},
        getParameter(parameter) { return parameter === gl.MAX_TEXTURE_SIZE ? 4096 : null; },
        getExtension() { return null; }, getError() { return 0; }, isContextLost() { return false; },
        drawArrays(mode, first, count) { captureDraw(mode, Array.from({ length: count }, (_, i) => first + i)); },
        drawElements(mode, count, _type, offset) {
            const data = live(boundElementBuffer, 'buffer').data;
            captureDraw(mode, [...data.slice(offset / data.BYTES_PER_ELEMENT, offset / data.BYTES_PER_ELEMENT + count)]);
        },
    };
    function captureDraw(mode, indices) {
        const program = live(boundProgram, 'program');
        check([gl.TRIANGLE_STRIP, gl.TRIANGLES].includes(mode), 'Unexpected loading draw mode');
        const attributes = [];
        for (const attribute of attributeLocations.values()) {
            if (attribute.program !== program || !enabledAttributes.has(attribute.id)) continue;
            const pointer = pointers.get(attribute.id);
            check(pointer && pointer.type === gl.FLOAT, 'Loading attribute needs a FLOAT pointer');
            const buffer = live(pointer.buffer, 'buffer'), data = buffer.data;
            check(data && data.BYTES_PER_ELEMENT === 4, 'Loading attribute needs a float buffer');
            const stride = pointer.stride ? pointer.stride / 4 : pointer.size, offset = pointer.offset / 4;
            const values = indices.map(index => Array.from({ length: pointer.size }, (_, component) => data[offset + index * stride + component]));
            values.flat().forEach(value => check(Number.isFinite(value), 'Non-finite loading vertex'));
            if (/pos(?:ition)?/i.test(attribute.name)) for (const position of values) {
                check(Math.abs(position[0]) <= 1.00001 && Math.abs(position[1]) <= 1.00001,
                    'Loading geometry exceeds clip-space bounds at ' + width + 'x' + height);
            }
            if (/(?:tex.*coord|uv)/i.test(attribute.name)) values.flat().forEach(value =>
                check(value >= -0.00001 && value <= 1.00001, 'Loading UV exceeds its atlas'));
            attributes.push({ name: attribute.name, values });
        }
        check(attributes.some(attribute => /pos(?:ition)?/i.test(attribute.name)), 'No observable loading position attribute');
        draws.push({ time: clock, program: program.id, uniforms: { ...program.uniforms }, attributes });
    }
    const mainCanvas = { width: width * dpr, height: height * dpr, style: {}, _kind: 'main' };
    mainCanvas.getContext = (type, settings) => {
        contexts.push({ canvas: 'main', type, options: settings && { ...settings } });
        check(type !== '2d', 'Main game canvas must never be switched to Canvas2D');
        if (noWebgl) return null;
        if (type === 'webgl2') return webgl2 ? gl : null;
        return type === 'webgl' || type === 'experimental-webgl' ? gl : null;
    };
    const wx = {
        createCanvas: createOffscreen, createImage: () => new ControlledImage(),
        getSystemInfoSync: () => ({ windowWidth: width, windowHeight: height, screenWidth: width, screenHeight: height, pixelRatio: dpr, platform: 'devtools' }),
        getWindowInfo: () => ({ windowWidth: width, windowHeight: height, screenWidth: width, screenHeight: height, pixelRatio: dpr }),
        getMenuButtonBoundingClientRect: () => ({ left: width - 100, right: width - 8, top: 24, bottom: 56, width: 92, height: 32 }),
    };
    class ControlledDate extends Date { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } }
    const context = vm.createContext({
        module: { exports: {} }, console: Object.fromEntries(['log', 'warn', 'error', 'info'].map(level => [level, (...args) => logs.push({ level, message: args.map(String).join(' ') })])),
        wx, canvas: mainCanvas, innerWidth: width, innerHeight: height, devicePixelRatio: dpr,
        Image: ControlledImage, Date: ControlledDate, performance: { now: () => clock },
        setTimeout: timeout, clearTimeout: id => timeouts.delete(id), requestAnimationFrame: raf, cancelAnimationFrame: id => frames.delete(id),
        document: { createElement(tag) { check(tag === 'canvas', 'Loading screen requested an unexpected DOM element'); return createOffscreen(); } },
    }, { codeGeneration: { strings: false, wasm: false } });
    context.window = context; context.GameGlobal = context; context.global = context;
    context.exports = context.module.exports;
    vm.runInContext(code, context, { filename: 'first-screen.js', timeout: 3000 });
    for (const name of ['start', 'setProgress', 'end']) assert.equal(typeof context.module.exports[name], 'function', 'Missing exported ' + name + '()');
    return { api: context.module.exports, settle, advance, imageRequests, imageFiles, contexts, offscreens, texts, artworkRects, resources,
        uploads, draws, logs, violations, frames, timeouts, gl, get clock() { return clock; },
        getProgress: () => draws.filter(draw => Object.hasOwn(draw.uniforms, 'u_CurrentProgress')).map(draw => draw.uniforms.u_CurrentProgress) };
}

async function exercise(root, code, scenario) {
    const h = createHarness(root, code, scenario), stages = [];
    const startTime = h.clock;
    await h.settle(h.api.start('default', 'default', scenario.requestWebgl2 ? 'true' : 'false'), 'start');
    const startDuration = h.clock - startTime;
    if (scenario.imageMode === 'hang' || scenario.imageMode === 'late') {
        assert.ok(startDuration >= 2400 && startDuration <= 2700, 'Hanging image should use the 2500 ms bounded fallback');
    }
    if (!scenario.noWebgl) {
        assert.ok(h.imageRequests.length > 0, 'No branded loading artwork was requested');
        assert.ok(h.offscreens.length > 0, 'No auxiliary Canvas2D texture was prepared');
        assert.ok(h.draws.length > 0, 'Loader never issued WebGL draw commands');
        assert.equal(h.getProgress().at(-1), 0, 'Initial draw must report actual progress 0');
        if (!scenario.no2d) {
            assert.ok(h.texts.some(item => item.text.includes('萌兽') || item.text.includes('归园')), 'Own game title did not reach Canvas2D');
        }
        if (scenario.requestWebgl2) {
            assert.equal(h.contexts[0].type, 'webgl2', 'WebGL2 was not attempted first');
            assert.equal(h.contexts.some(item => item.type === 'webgl'), !scenario.webgl2, 'Unexpected WebGL fallback branch');
        } else assert.equal(h.contexts[0].type, 'webgl', 'Default startup should use WebGL1');
    }
    stages.push({ value: 0, observed: scenario.noWebgl ? null : h.getProgress().at(-1) });
    for (const value of STAGES.slice(1, -1)) {
        await h.settle(h.api.setProgress(value), 'setProgress(' + value + ')');
        if (!scenario.noWebgl) assert.equal(h.getProgress().at(-1), value, 'Displayed progress does not match bootstrap value');
        const uploadsBefore = h.uploads.length;
        await h.advance(8 * FRAME_MS);
        assert.equal(h.uploads.length, uploadsBefore, 'Static loading texture was uploaded on animation frames without a stage change');
        if (!scenario.noWebgl) assert.equal(h.getProgress().at(-1), value, 'Progress advanced without a bootstrap update');
        stages.push({ value, observed: scenario.noWebgl ? null : h.getProgress().at(-1) });
    }
    await h.settle(h.api.end(), 'end');
    if (!scenario.noWebgl) assert.equal(h.getProgress().at(-1), 1, 'Final painted progress must reach 1 before releasing GL');
    stages.push({ value: 1, observed: scenario.noWebgl ? null : h.getProgress().at(-1) });
    assert.equal(h.frames.size, 0, 'end() left a loading RAF scheduled');
    assert.deepEqual(h.resources.filter(resource => !resource.deleted).map(resource => resource.kind + '#' + resource.id), [], 'end() leaked loading GL resources');
    const drawCount = h.draws.length, uploadCount = h.uploads.length, resourceCount = h.resources.length;
    await h.advance(scenario.imageMode === 'late' ? 7000 : 500);
    assert.equal(h.draws.length, drawCount, 'Loading drawing continued after end');
    assert.equal(h.uploads.length, uploadCount, 'Loading uploaded texture after end');
    assert.equal(h.resources.length, resourceCount, 'Late callback recreated GL resources after end');
    assert.equal(h.frames.size, 0, 'A late callback restarted the loading RAF');
    assert.equal(h.timeouts.size, 0, 'Loading left pending timers after end');
    assert.deepEqual(h.violations, [], 'Observed rendering API contract violations');
    for (const progress of h.getProgress()) assert.ok(STAGES.includes(progress), 'Synthetic/unrequested loading progress was drawn');
    for (const upload of h.uploads.filter(upload => upload.source === 'offscreen-2d')) {
        const texture = h.resources.find(resource => resource.id === upload.texture);
        assert.equal(texture.params[h.gl.TEXTURE_WRAP_S], h.gl.CLAMP_TO_EDGE, 'Canvas texture needs CLAMP_TO_EDGE horizontally');
        assert.equal(texture.params[h.gl.TEXTURE_WRAP_T], h.gl.CLAMP_TO_EDGE, 'Canvas texture needs CLAMP_TO_EDGE vertically');
        assert.ok([h.gl.LINEAR, h.gl.NEAREST].includes(texture.params[h.gl.TEXTURE_MIN_FILTER]), 'Canvas texture must not require mipmaps');
    }
    return { name: scenario.name, passed: true, controlledViewport: [scenario.width || 390, scenario.height || 844],
        controlledDpr: scenario.dpr || 2, startupVirtualMilliseconds: startDuration, stages,
        contexts: h.contexts.map(item => item.type), imageRequests: h.imageRequests,
        imageFiles: [...h.imageFiles.values()], offscreenCanvases: h.offscreens.length,
        offscreenSizes: h.offscreens.map(canvas => [canvas.width, canvas.height]),
        layoutEvidence: { clipSpacePositionsWithinBounds: h.draws.length ? true : null,
            heroSourceAndDestinationWithinBounds: h.artworkRects.length ? true : null,
            textBoundsWithControlledFontMetrics: h.texts.length ? true : null, actualFontRasterizationVerified: false,
            artworkRects: [...new Map(h.artworkRects.map(rect => [JSON.stringify(rect), rect])).values()] },
        drawCommands: h.draws.length, textureUploads: h.uploads.length,
        resourcesCreated: Object.fromEntries(['shader', 'program', 'buffer', 'texture'].map(kind => [kind, h.resources.filter(resource => resource.kind === kind).length])),
        resourcesRemaining: 0, pendingRaf: h.frames.size, pendingTimers: h.timeouts.size,
        logs: h.logs };
}

export async function checkBrandLoading(directory) {
    const input = resolve(directory), root = statSync(input).isDirectory() ? input : dirname(input);
    const entry = statSync(input).isDirectory() ? join(input, 'first-screen.js') : input;
    const bytes = readFileSync(entry), code = bytes.toString('utf8');
    const scenarios = [
        { name: 'Success, compact portrait 320x568, WebGL1', width: 320, height: 568 },
        { name: 'Success, tall portrait 390x844, WebGL1', width: 390, height: 844 },
        { name: 'Success, tablet 768x1024, WebGL1', width: 768, height: 1024 },
        { name: 'Success, landscape 844x390, WebGL1', width: 844, height: 390 },
        { name: 'WebGL2 requested and available', webgl2: true, requestWebgl2: true },
        { name: 'WebGL2 unavailable falls back to WebGL1', requestWebgl2: true },
        { name: 'Artwork load error falls back and continues', imageMode: 'error' },
        { name: 'Artwork callback hangs; 2500 ms fallback continues', imageMode: 'hang' },
        { name: 'Late artwork callback cannot restart ended loader', imageMode: 'late' },
        { name: 'WebGL unavailable does not deadlock bootstrap', noWebgl: true, requestWebgl2: true },
    ];
    const report = { result: 'pending', checker: 'actual-first-screen-controlled-platform', scope: SCOPE,
        input: entry, firstScreenSha256: sha256(bytes), stages: STAGES, passed: 0, failed: 0, checks: [] };
    for (const scenario of scenarios) {
        try { report.checks.push(await exercise(root, code, scenario)); report.passed++; }
        catch (error) {
            report.failed++; report.checks.push({ name: scenario.name, passed: false,
                error: { name: error.name, message: error.message, stack: error.stack?.split('\n').slice(0, 6) } });
        }
    }
    report.result = report.failed ? 'failed' : 'passed';
    return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2), usage = 'Usage: node check-brand-loading.mjs <wechatgame directory | first-screen.js> [--report report.json]';
    if (args.includes('--help') || args.includes('-h')) { console.log(usage); process.exit(0); }
    const [directory, option, reportPath] = args;
    assert.ok(directory && existsSync(directory) && (!option || option === '--report') && (!option || reportPath) && args.length <= 3, usage);
    const report = await checkBrandLoading(directory);
    if (reportPath) {
        mkdirSync(dirname(resolve(reportPath)), { recursive: true });
        writeFileSync(resolve(reportPath), JSON.stringify(report, null, 2) + '\n');
    }
    console.log(JSON.stringify(report, null, 2));
    if (report.failed) process.exitCode = 1;
}

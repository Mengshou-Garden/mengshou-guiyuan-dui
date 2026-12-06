/* 萌兽归园队 · 微信启动首屏 / Creator 3.8.8
 * Reuses the generated start / setProgress / end contract and main WebGL canvas.
 * The separate 2D canvas is a short-lived UI texture, never the game canvas.
 * V6.1 scenery and transparent title retain their own aspect ratios; engine attribution is retained.
 */
const VS_IMAGE = `
attribute vec4 a_Position;
attribute vec2 a_TexCoord;
varying vec2 v_TexCoord;
void main() { gl_Position = a_Position; v_TexCoord = a_TexCoord; }
`;
const FS_IMAGE = `
precision mediump float;
uniform sampler2D u_Sampler;
varying vec2 v_TexCoord;
void main() { gl_FragColor = texture2D(u_Sampler, v_TexCoord); }
`;
const VS_PROGRESS = `
attribute vec4 a_Position;
attribute vec2 a_Progress;
varying vec2 v_Progress;
void main() { gl_Position = a_Position; v_Progress = a_Progress; }
`;
const FS_PROGRESS = `
precision mediump float;
uniform float u_CurrentProgress;
uniform float u_BarAspect;
varying vec2 v_Progress;
void main() {
    vec2 p = vec2((v_Progress.x - 0.5) * u_BarAspect, v_Progress.y - 0.5);
    float edge = length(vec2(max(abs(p.x) - (u_BarAspect * 0.5 - 0.5), 0.0), p.y));
    if (edge > 0.5) discard;
    vec3 track = vec3(0.10, 0.24, 0.16);
    vec3 fill = mix(vec3(0.79, 0.86, 0.39), vec3(0.37, 0.61, 0.27), v_Progress.y);
    gl_FragColor = vec4(v_Progress.x <= u_CurrentProgress ? fill : track, 1.0);
}
`;

const options = {
    alpha: false, antialias: true, depth: true, stencil: true,
    premultipliedAlpha: false, preserveDrawingBuffer: false,
    powerPreference: 'default', failIfMajorPerformanceCaveat: false,
};
const BRAND_IMAGE = 'brand-art.jpg';
const BRAND_TITLE = 'brand-title.png';
const BRAND_UI = 'brand-ui.png';
const IMAGE_TIMEOUT_MS = 2500;
let gl = null;
let imageProgram = null;
let progressProgram = null;
let imageBuffer = null;
let progressBuffer = null;
let imageTexture = null;
let art = null;
let titleArt = null;
let uiArt = null;
let cancelImages = null;
let surface = null;
let context = null;
let layout = null;
let progress = 0;
let rafHandle = null;
let afterFrame = [];
let running = false;
let endPromise = null;
let textureReady = false;
let surfaceFailed = false;
let imageTimer = null;
let canvasWidth = 0;
let canvasHeight = 0;

function shader(type, source) {
    const result = gl.createShader(type);
    gl.shaderSource(result, source);
    gl.compileShader(result);
    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) {
        gl.deleteShader(result);
        throw new Error('归园启动画面 shader 编译失败');
    }
    return result;
}

function createProgram(vertexSource, fragmentSource) {
    let vertex = null;
    let fragment = null;
    let result = null;
    try {
        vertex = shader(gl.VERTEX_SHADER, vertexSource);
        fragment = shader(gl.FRAGMENT_SHADER, fragmentSource);
        result = gl.createProgram();
        gl.attachShader(result, vertex);
        gl.attachShader(result, fragment);
        gl.linkProgram(result);
        if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
            throw new Error('归园启动画面 shader 链接失败');
        }
        return result;
    } catch (error) {
        if (result) gl.deleteProgram(result);
        throw error;
    } finally {
        if (vertex) gl.deleteShader(vertex);
        if (fragment) gl.deleteShader(fragment);
    }
}

function roundedRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

function measureLayout() {
    const width = canvas.width, height = canvas.height;
    const scale = Math.min(1, 1600 / Math.max(width, height), 768 / Math.min(width, height));
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    const portrait = h >= w, sx = w / 390, sy = h / 844;
    let safeTop = 0, safeBottom = 0;
    try {
        const capsule = typeof wx !== 'undefined' && wx.getMenuButtonBoundingClientRect && wx.getMenuButtonBoundingClientRect();
        const info = typeof wx !== 'undefined' && wx.getWindowInfo && wx.getWindowInfo();
        if (info && info.windowHeight > 0) {
            const ratio = h / info.windowHeight;
            if (info.safeArea) {
                safeTop = Math.max(0, info.safeArea.top * ratio);
                safeBottom = Math.max(0, h - info.safeArea.bottom * ratio);
            }
            if (capsule && capsule.bottom > 0 && capsule.bottom < info.windowHeight / 3)
                safeTop = Math.max(safeTop, (capsule.bottom + 8) * ratio);
        }
    } catch (_) { /* Missing capsule measurements do not prevent startup. */ }
    const uiUnit = w / 360 * Math.min(1, (h - safeTop - safeBottom) / (640 * w / 360));
    const heroWidth = portrait ? 252 * sx : w * .34;
    const hero = { x: portrait ? (w - heroWidth) / 2 : w * .03,
        y: portrait ? Math.max(safeTop, 112 * sy - heroWidth * .375 / 2) : h * .12,
        w: heroWidth, h: heroWidth * .375 };
    const paper = portrait
        ? { x: 12 * sx, y: 574 * sy, w: 366 * sx, h: Math.max(168 * sy, 152 * sx) }
        : { x: w * .43, y: h * .28, w: w * .53, h: Math.min(h * .65, 220 * w / 844) };
    paper.y = Math.min(paper.y, h - safeBottom - 6 * uiUnit - paper.h);
    const center = paper.x + paper.w / 2, contentScale = paper.h / 168;
    const u = Math.min(paper.w / 366, contentScale);
    const bar = { x: paper.x + paper.w * 24 / 366, y: paper.y + 69 * contentScale,
        w: paper.w * 318 / 366, h: 26 * contentScale };
    return { w, h, u, hero, center, paper, bar, titleY: paper.y + 36 * contentScale,
        amountY: paper.y + 115 * contentScale, detailY: paper.y + 144 * contentScale };
}

// The exact same clean 3x2 atlas/crops are used by the native Cocos skins.
// Draw separate nine-sliced controls; no UI copy is painted into the asset.
function skin(ctx, kind, x, y, width, height, corner) {
    if (!uiArt || width <= 0 || height <= 0) return false;
    const sources = { paper: [0, 51, 76, 430, 390], green: [1, 26, 186, 457, 169], cream: [3, 40, 163, 457, 171] };
    const [cell, cx, cy, cw, ch] = sources[kind], cellW = uiArt.width / 3, cellH = uiArt.height / 2;
    const sourceX = cell % 3 * cellW + cx / 512 * cellW, sourceY = Math.floor(cell / 3) * cellH + cy / 512 * cellH;
    const sourceW = cw / 512 * cellW, sourceH = ch / 512 * cellH;
    const ix = kind === 'paper' ? .14 : .22, iy = kind === 'paper' ? .14 : .47;
    const scale = Math.min(1, corner / (sourceH * iy), width / (sourceW * ix * 2 + 2), height / (sourceH * iy * 2 + 2));
    const edgeX = sourceW * ix * scale, edgeY = sourceH * iy * scale;
    const sx = [sourceX, sourceX + sourceW * ix, sourceX + sourceW * (1 - ix), sourceX + sourceW];
    const sy = [sourceY, sourceY + sourceH * iy, sourceY + sourceH * (1 - iy), sourceY + sourceH];
    const dx = [x, x + edgeX, x + width - edgeX, x + width], dy = [y, y + edgeY, y + height - edgeY, y + height];
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
        if (dx[col + 1] <= dx[col] || dy[row + 1] <= dy[row]) continue;
        ctx.drawImage(uiArt, sx[col], sy[row], sx[col + 1] - sx[col], sy[row + 1] - sy[row],
            dx[col], dy[row], dx[col + 1] - dx[col], dy[row + 1] - dy[row]);
    }
    return true;
}

function paw(ctx, x, y, unit) {
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = '#E8AD23'; ctx.strokeStyle = '#FFF2B7'; ctx.lineWidth = 1.6 * unit;
    const pad = (px, py, rx, ry) => { ctx.beginPath(); ctx.ellipse(px * unit, py * unit, rx * unit, ry * unit, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); };
    pad(0, 3, 10, 8); pad(-10, -5, 3.8, 4.7); pad(-4, -11, 3.8, 4.9); pad(4, -11, 3.8, 4.9); pad(10, -5, 3.8, 4.7);
    ctx.restore();
}

function stageLabel() {
    if (progress >= 1) return '准备就绪';
    if (progress >= 0.6) return '正在初始化家园';
    if (progress >= 0.4) return '正在准备游戏';
    if (progress >= 0.2) return '正在开启归园之旅';
    return '正在启动游戏';
}

function paintBrand() {
    if (surfaceFailed) return false;
    try {
        if (!surface) {
            surface = typeof wx !== 'undefined' && typeof wx.createCanvas === 'function'
                ? wx.createCanvas() : document.createElement('canvas');
            if (surface === window.canvas) throw new Error('启动纹理不能使用主画布');
            context = surface.getContext('2d');
            if (!context) throw new Error('启动文字纹理不可用');
        }
        const { w, h, u, hero, center, paper, bar, titleY, amountY, detailY } = layout;
        surface.width = w; surface.height = h;
        const ctx = context;
        ctx.fillStyle = '#24452e'; ctx.fillRect(0, 0, w, h);
        if (art) {
            // Aspect-preserving cover: cropping changes with screen shape; no stretching.
            const ratio = Math.max(w / art.width, h / art.height);
            const sw = w / ratio, sh = h / ratio;
            ctx.drawImage(art, (art.width - sw) / 2, (art.height - sh) / 2, sw, sh, 0, 0, w, h);
        }
        if (titleArt) ctx.drawImage(titleArt, 0, 0, titleArt.width, titleArt.height, hero.x, hero.y, hero.w, hero.h);
        else {
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.font = 'bold ' + Math.round(34 * u) + 'px sans-serif'; ctx.fillStyle = '#fff1c9';
            ctx.fillText('萌兽归园队', hero.x + hero.w / 2, hero.y + hero.h / 2, hero.w);
        }
        if (!skin(ctx, 'paper', paper.x, paper.y, paper.w, paper.h, 29 * u)) {
            roundedRect(ctx, paper.x, paper.y, paper.w, paper.h, 23 * u);
            ctx.fillStyle = '#FFF3D4'; ctx.fill(); ctx.strokeStyle = '#DDB96C'; ctx.lineWidth = 2 * u; ctx.stroke();
        }
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = 'bold ' + Math.round(29 * u) + 'px "PingFang SC", "Microsoft YaHei", sans-serif'; ctx.fillStyle = '#214E25';
        ctx.fillText('正在准备你的动物园', center, titleY, paper.w - 22 * u);
        if (!skin(ctx, 'cream', bar.x, bar.y, bar.w, bar.h, 10 * u)) {
            roundedRect(ctx, bar.x, bar.y, bar.w, bar.h, 12 * u); ctx.fillStyle = '#E3D3A8'; ctx.fill();
        }
        if (progress > 0) {
            const fillWidth = Math.max(1, bar.w - 4 * u) * progress;
            if (!skin(ctx, 'green', bar.x + 2 * u, bar.y + 2 * u, fillWidth, bar.h - 4 * u, 9 * u)) {
                roundedRect(ctx, bar.x + 2 * u, bar.y + 2 * u, fillWidth, bar.h - 4 * u, 9 * u); ctx.fillStyle = '#6CA714'; ctx.fill();
            }
        }
        paw(ctx, bar.x + bar.w * progress, bar.y + bar.h / 2, u);
        ctx.font = 'bold ' + Math.round(24 * u) + 'px sans-serif'; ctx.fillStyle = '#315B25';
        ctx.fillText(Math.floor(progress * 100) + '%', center, amountY, paper.w - 42 * u);
        ctx.font = 'bold ' + Math.round(17 * u) + 'px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText(stageLabel(), center, detailY, paper.w - 28 * u);
        uploadTexture(surface); return true;
    } catch (error) {
        surfaceFailed = true; surface = null; context = null;
        console.warn('[归园启动] 文字纹理不可用，继续启动'); return false;
    }
}

function setQuad(buffer, left, top, right, bottom, uvBottom) {
    const vertices = new Float32Array([
        right, bottom, 1, uvBottom, right, top, 1, 0,
        left, bottom, 0, uvBottom, left, top, 0, 0,
    ]);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
}

function updateLayout() {
    canvasWidth = canvas.width;
    canvasHeight = canvas.height;
    layout = measureLayout();
    const { w, h, hero, bar } = layout;
    if (paintBrand()) {
        setQuad(imageBuffer, -1, 1, 1, -1, 1);
    } else if (titleArt) {
        uploadTexture(titleArt);
        setQuad(imageBuffer, hero.x / w * 2 - 1, 1 - hero.y / h * 2,
            (hero.x + hero.w) / w * 2 - 1, 1 - (hero.y + hero.h) / h * 2, 1);
    }
    setQuad(progressBuffer, bar.x / w * 2 - 1, 1 - bar.y / h * 2,
        (bar.x + bar.w) / w * 2 - 1, 1 - (bar.y + bar.h) / h * 2, 1);
}

function uploadTexture(source) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, imageTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    textureReady = true;
}

function loadBrandImages() {
    return new Promise(resolve => {
        const values = [null, null, null], images = [];
        let remaining = 3, settled = false;
        const finish = () => {
            if (settled) return;
            settled = true; clearTimeout(imageTimer); imageTimer = null; cancelImages = null;
            images.forEach(image => { image.onload = null; image.onerror = null; }); resolve(values);
        };
        cancelImages = finish; imageTimer = setTimeout(finish, IMAGE_TIMEOUT_MS);
        [BRAND_IMAGE, BRAND_TITLE, BRAND_UI].forEach((path, index) => {
            try {
                const image = new Image(); images.push(image); image.premultiplyAlpha = false;
                let completed = false;
                const complete = value => {
                    if (completed || settled) return;
                    completed = true; values[index] = value; remaining--; if (!remaining) finish();
                };
                image.onload = () => complete(image); image.onerror = () => complete(null); image.src = path;
            } catch { remaining--; if (!remaining) finish(); }
        });
    });
}

function bindQuad(program, buffer, secondAttribute) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const position = gl.getAttribLocation(program, 'a_Position');
    const second = gl.getAttribLocation(program, secondAttribute);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(second);
    gl.vertexAttribPointer(second, 2, gl.FLOAT, false, 16, 8);
}

function draw() {
    if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) updateLayout();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(22 / 255, 61 / 255, 44 / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // The native fallback bar is drawn first. A successful composed UI texture
    // covers it with the matching enamel track, actual fill and paw marker.
    gl.useProgram(progressProgram);
    gl.uniform1f(gl.getUniformLocation(progressProgram, 'u_CurrentProgress'), progress);
    gl.uniform1f(gl.getUniformLocation(progressProgram, 'u_BarAspect'), layout.bar.w / layout.bar.h);
    bindQuad(progressProgram, progressBuffer, 'a_Progress');
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (textureReady) {
        gl.useProgram(imageProgram);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, imageTexture);
        gl.uniform1i(gl.getUniformLocation(imageProgram, 'u_Sampler'), 0);
        bindQuad(imageProgram, imageBuffer, 'a_TexCoord');
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
}

function flushFrame() {
    const pending = afterFrame;
    afterFrame = [];
    pending.forEach((resolve) => resolve());
}

function tick() {
    rafHandle = requestAnimationFrame(() => {
        if (!running) return;
        try {
            draw();
        } catch (error) {
            console.warn('[归园启动] 画面不可用，继续启动');
            cleanup();
        }
        if (running) tick();
        flushFrame();
    });
}

function setProgress(value) {
    if (typeof value === 'number' && Number.isFinite(value)) {
        progress = Math.max(progress, Math.min(1, Math.max(0, value)));
    }
    if (!running) return Promise.resolve();
    // Only upload when the real startup phase changes, never on every frame.
    if (!surfaceFailed) paintBrand();
    return new Promise((resolve) => { afterFrame.push(resolve); });
}

function cleanup() {
    running = false;
    if (rafHandle !== null) cancelAnimationFrame(rafHandle);
    rafHandle = null;
    if (gl) {
        gl.useProgram(null);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        if (imageTexture) gl.deleteTexture(imageTexture);
        if (imageBuffer) gl.deleteBuffer(imageBuffer);
        if (progressBuffer) gl.deleteBuffer(progressBuffer);
        if (imageProgram) gl.deleteProgram(imageProgram);
        if (progressProgram) gl.deleteProgram(progressProgram);
    }
    imageTexture = imageBuffer = progressBuffer = imageProgram = progressProgram = null;
    textureReady = false;
    surface = context = art = titleArt = uiArt = null;
    if (cancelImages) cancelImages();
    flushFrame();
}

function end() {
    if (!endPromise) endPromise = setProgress(1).then(cleanup);
    return endPromise;
}

function start(alpha, antialias, useWebgl2) {
    options.alpha = alpha === 'true';
    options.antialias = antialias !== 'false';
    try {
        if (useWebgl2 === 'true') gl = window.canvas.getContext('webgl2', options);
        window.WebGL2RenderingContext = !!gl;
        if (!gl) gl = window.canvas.getContext('webgl', options);
        if (!gl) return Promise.resolve();
        imageProgram = createProgram(VS_IMAGE, FS_IMAGE);
        progressProgram = createProgram(VS_PROGRESS, FS_PROGRESS);
        imageBuffer = gl.createBuffer();
        progressBuffer = gl.createBuffer();
        imageTexture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, imageTexture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        updateLayout();
        running = true;
        tick();
    } catch (error) {
        console.warn('[归园启动] 首屏初始化失败，继续启动');
        cleanup();
        return Promise.resolve();
    }
    return loadBrandImages().then((loaded) => {
        if (!running) return;
        art = loaded[0]; titleArt = loaded[1]; uiArt = loaded[2];
        updateLayout();
        return setProgress(0);
    });
}

module.exports = { start, end, setProgress };

import { WorldV4Geometry, type XYZ } from '../v4/WorldV4Geometry';

const WOOD = '#c39151', TIMBER = '#875d35', CREAM = '#fff1cf', GREEN = '#609359';

/** Independent, original park meshes. No baked building prototype or navigation target is changed. */
function tiledRoof(g: WorldV4Geometry, width: number, depth: number, eave: number, rise: number): void {
    const half = width / 2, rows = 6, columns = 7;
    const profile = (t: number) => 1 - Math.pow(t, 1.25) + .08 * Math.sin(Math.PI * t);
    for (const side of [-1, 1]) for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
        const t = (row + .5) / rows, slope = rise * (-1.25 * Math.pow(t, .25) + .08 * Math.PI * Math.cos(Math.PI * t)) / half;
        const angle = side * Math.atan(slope), c = Math.cos(angle), s = Math.sin(angle);
        const tile = new WorldV4Geometry().surface(3).box(0, 0, 0, half / rows * Math.sqrt(1 + slope * slope) + .06, .105, depth / columns + .055, (row + column) % 3 ? GREEN : '#8bab69', 0, .045);
        for (let i = 0; i < tile.data.positions.length; i += 3) {
            const x = tile.data.positions[i], y = tile.data.positions[i + 1], nx = tile.data.normals[i], ny = tile.data.normals[i + 1];
            tile.data.positions[i] = side * t * half + x * c - y * s;
            tile.data.positions[i + 1] = eave + profile(t) * rise + x * s + y * c;
            tile.data.positions[i + 2] += -depth / 2 + (column + .5) * depth / columns;
            tile.data.normals[i] = nx * c - ny * s; tile.data.normals[i + 1] = nx * s + ny * c;
        }
        g.append(tile);
    }
    for (const z of [-depth / 2, depth / 2]) {
        const edge: XYZ[] = [];
        for (let i = 0; i <= 24; i++) { const x = -half + i / 24 * width; edge.push({ x, y: eave - .02 + profile(Math.abs(x) / half) * rise, z }); }
        g.surface(1).curve(edge, .09, WOOD, 10);
    }
    g.surface(3).pipe({ x: 0, y: eave + rise + .055, z: -depth / 2 }, { x: 0, y: eave + rise + .055, z: depth / 2 }, .115, '#75975d', 12);
}

function paw(g: WorldV4Geometry, x: number, y: number, z: number, size: number, color: string): void {
    g.surface(-1).sphere(x, y, z, size * .24, size * .21, size * .035, color, -.12, 12, 7);
    for (const [dx, dy] of [[-.28, .22], [-.11, .35], [.12, .34], [.29, .19]])
        g.sphere(x + dx * size, y + dy * size, z, size * .10, size * .12, size * .035, color, dx * .55, 10, 6);
}

/** Same 4.1 x 2.9 m shelter and standing ground as the existing rabbit rescue point. */
export function buildLifeRabbitShelter(): WorldV4Geometry {
    const g = new WorldV4Geometry().surface(1);
    for (const x of [-1.8, 1.8]) for (const z of [-1.2, 1.2]) {
        g.surface(5).box(x, .09, z, .36, .18, .36, '#d1c5a6', 0, .07);
        g.surface(1).pipe({ x, y: .14, z }, { x, y: 2.77, z }, .125, WOOD, 12, .105);
        g.box(x, 2.61, z, .32, .16, .32, WOOD, 0, .05);
        g.pipe({ x, y: 2.15, z }, { x: x - Math.sign(x) * .48, y: 2.65, z }, .075, TIMBER, 10);
    }
    for (const z of [-1.2, 1.2]) g.pipe({ x: -1.85, y: 2.72, z }, { x: 1.85, y: 2.72, z }, .10, WOOD, 12);
    for (const x of [-1.8, 1.8]) g.pipe({ x, y: 2.72, z: -1.2 }, { x, y: 2.72, z: 1.2 }, .09, TIMBER, 10);
    tiledRoof(g, 4.1, 2.9, 2.79, .93);
    g.surface(1).archPanel(0, 2.72, 1.485, .92, .38, .13, .10, WOOD, 14);
    g.surface(-1).archPanel(0, 2.76, 1.545, .78, .30, .10, .035, CREAM, 14);
    paw(g, 0, 2.95, 1.57, .52, '#8b6b35');
    // The rabbit still stands on its original terrain y. Straw is a shallow nest, not a raised platform.
    g.surface(-1).disc(0, .012, .56, 1.04, .65, '#cab581', 0, 36);
    for (let i = 0; i < 48; i++) {
        const a = i * 2.399, r = Math.sqrt((i + .5) / 48), x = Math.cos(a) * r * .91, z = .56 + Math.sin(a) * r * .54;
        g.pipe({ x: x - Math.cos(a + 1) * .15, y: .025 + (i % 3) * .007, z: z - Math.sin(a + 1) * .15 }, { x: x + Math.cos(a + 1) * .15, y: .029, z: z + Math.sin(a + 1) * .15 }, .009, i % 2 ? '#e6cf92' : '#bfa467', 5);
    }
    g.cylinder(-1.30, .16, 1.01, .23, .31, .24, '#d9b67a', 24).ring(-1.30, .29, 1.01, .29, .045, CREAM, 28);
    g.disc(-1.30, .285, 1.01, .255, .255, '#abd5c9', 0, 24);
    paw(g, -1.30, .14, 1.245, .26, '#fff5dc');
    return g.surface(-1);
}

function lantern(g: WorldV4Geometry, x: number, y: number, z: number): void {
    g.surface(-2).box(x, y, z, .27, .40, .25, '#ffe4a0', 0, .055);
    g.surface(-1).box(x, y + .25, z, .40, .11, .36, '#a87935', 0, .04).box(x, y - .25, z, .37, .09, .34, '#a87935', 0, .035);
    for (const dx of [-.14, .14]) for (const dz of [-.13, .13])
        g.pipe({ x: x + dx, y: y - .21, z: z + dz }, { x: x + dx, y: y + .21, z: z + dz }, .026, '#8e662e', 8);
    g.curve([{ x, y: y + .31, z }, { x, y: y + .53, z }, { x: x - .17, y: y + .66, z }, { x: x - .31, y: y + .65, z }], .031, TIMBER, 8);
}

/** The former gate's post centers (+/-3.8) and open middle remain unchanged. */
export function buildLifeWelcomeGate(ground: (x: number, z: number) => number): WorldV4Geometry {
    const g = new WorldV4Geometry();
    for (const x of [-3.8, 3.8]) {
        const base = ground(x, 79);
        for (let row = 0; row < 3; row++) g.surface(5).box(x, base + .18 + row * .31, 79, .74 - row * .025, .29, .74, row % 2 ? '#c8bea0' : '#dfceb0', 0, .065);
        g.surface(1).pipe({ x, y: base + .9, z: 79 }, { x, y: base + 3.82, z: 79 }, .18, WOOD, 14, .15);
        for (const y of [1.13, 3.52]) g.box(x, base + y, 79, .59, .16, .56, '#d7a65f', 0, .05);
        g.box(x, base + 3.84, 79, .51, .19, .49, WOOD, 0, .055);
        lantern(g, x + (x < 0 ? .38 : -.38), base + 2.30, 79.34);
    }
    const arch: XYZ[] = [], lower: XYZ[] = [];
    for (let i = 0; i <= 36; i++) {
        const x = -3.96 + i / 36 * 7.92, y = 3.15 + Math.sin(i / 36 * Math.PI) * 1.25;
        arch.push({ x, y, z: 79 }); lower.push({ x, y: y - .42, z: 79 });
    }
    g.surface(1).curve(arch, .16, WOOD, 12).curve(lower, .12, TIMBER, 10);
    for (let i = 2; i < 36; i += 3) g.pipe(arch[i], lower[i], .055, '#dcb275', 8);
    g.archPanel(0, 2.99, 79.19, 3.30, .60, .23, .18, WOOD, 24);
    g.surface(-1).archPanel(0, 3.06, 79.30, 3.09, .46, .20, .055, CREAM, 24);
    paw(g, 0, 3.34, 79.34, .67, GREEN);
    g.surface(1).sphere(0, 4.48, 79, .48, .42, .15, WOOD, 0, 24, 14);
    g.surface(-1).sphere(0, 4.48, 79.15, .36, .31, .04, '#e8b957', 0, 20, 12);
    paw(g, 0, 4.43, 79.20, .70, CREAM);
    return g.surface(-1);
}

/** Small soft plants sit outside the care paths; nothing is a billboard or a new blocking wall. */
export function buildLifeFlowerBorder(points: readonly { x: number; z: number }[], ground: (x: number, z: number) => number): WorldV4Geometry {
    const g = new WorldV4Geometry();
    for (const [index, p] of points.entries()) {
        const y = ground(p.x, p.z);
        g.surface(5).sphere(p.x + .14, y + .10, p.z + .07, .29, .15, .23, '#b5bda0', index, 14, 8);
        for (let j = 0; j < 5; j++) {
            const a = j * 2.399 + index, x = p.x + Math.cos(a) * .30, z = p.z + Math.sin(a) * .27, h = .20 + (j % 3) * .075;
            g.surface(-1).pipe({ x, y, z }, { x: x + .03, y: y + h, z }, .018, '#4d8244', 6);
            g.surface(15).leaf(x, y + .07, z, .30, .18, '#80ae56', a, .48).leaf(x, y + .10, z, .25, .16, '#4f8c48', a + 2.3, .45);
            for (let k = 0; k < 5; k++) {
                const angle = k * Math.PI * 2 / 5;
                g.surface(-1).sphere(x + .03 + Math.cos(angle) * .077, y + h, z + Math.sin(angle) * .077, .073, .027, .052, (index + j) % 4 ? '#fff5d7' : '#f6d365', angle, 8, 5);
            }
            g.sphere(x + .03, y + h + .018, z, .045, .025, .045, '#dbad39', 0, 8, 5);
        }
    }
    return g.surface(-1);
}

/** Full cottage stays the actual baked model; this separate outline marks its legal footprint/entrance. */
export function buildLifePlacementOutline(): WorldV4Geometry {
    const g = new WorldV4Geometry().surface(-2), c = '#a1da6e';
    const corners = [{ x: -3.18, y: .12, z: -3.02 }, { x: 3.18, y: .12, z: -3.02 }, { x: 3.18, y: .12, z: 4.18 }, { x: -3.18, y: .12, z: 4.18 }];
    for (let i = 0; i < corners.length; i++) g.pipe(corners[i], corners[(i + 1) % corners.length], .045, c, 8);
    for (const z of [-2.64, 2.64]) {
        const roof: XYZ[] = [];
        for (let i = 0; i <= 24; i++) { const x = -3.34 + i / 24 * 6.68, t = Math.abs(x) / 3.34; roof.push({ x, y: 3.15 + (1 - Math.pow(t, 1.25) + .08 * Math.sin(Math.PI * t)) * 2.18, z }); }
        g.curve(roof, .045, c, 8);
    }
    for (const x of [-2.84, 2.84]) for (const z of [-2.59, 2.59]) g.pipe({ x, y: .26, z }, { x, y: 3.12, z }, .035, c, 8);
    // The arrow faces the same +Z door as the production cottage and rotates with it.
    g.pipe({ x: .60, y: .19, z: 4.00 }, { x: .60, y: .19, z: 4.95 }, .065, c, 10);
    g.pipe({ x: .60, y: .19, z: 4.00 }, { x: .24, y: .19, z: 4.39 }, .065, c, 10);
    g.pipe({ x: .60, y: .19, z: 4.00 }, { x: .96, y: .19, z: 4.39 }, .065, c, 10);
    return g.surface(-1);
}

/** Both the preview and the completed cottage use this one saved-choice orientation. */
export function lifeHouseFacing(choice: string | undefined): number { return choice === 'sheltered' ? 0 : 90; }

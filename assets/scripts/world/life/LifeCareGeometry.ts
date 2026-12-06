import { WorldV4Geometry, type XYZ } from '../v4/WorldV4Geometry';

const WOOD = '#ba8c50', DARK_WOOD = '#886036', CREAM = '#f6e6c5', GREEN = '#5d8860';

/** Original care props. Existing care targets, actor heights and ground remain authoritative. */
export function buildLifeCareBed(): WorldV4Geometry {
    const g = new WorldV4Geometry();
    // The entire bed, including the inset step, stays inside its former 2.05 x 1.7 footprint.
    g.surface(5).box(0, .055, 0, 2.05, .11, 1.7, '#c4b79b', 0, .07);
    g.surface(1).box(0, .23, -.10, 1.89, .18, 1.39, WOOD, 0, .05);
    for (const x of [-.90, .90]) {
        g.box(x, .35, -.10, .15, .28, 1.38, WOOD, 0, .035);
        for (const z of [-.67, .56]) {
            g.box(x, .43, z, .22, .73, .22, WOOD, 0, .035);
            g.box(x, .808, z, .235, .055, .235, '#d5aa6c', 0, .018);
            for (const y of [.28, .60]) g.surface(-1).sphere(x, y, z + .117, .025, .025, .012, '#d7b36c', 0, 8, 5);
            g.surface(1);
        }
    }
    g.box(0, .41, -.69, 1.76, .29, .15, WOOD, 0, .035);
    g.box(0, .32, .57, 1.76, .23, .15, WOOD, 0, .035);
    g.box(0, .125, .735, .74, .14, .23, '#c69b60', 0, .028);
    g.box(0, .211, .685, .70, .065, .19, '#dcba81', 0, .018);
    // The mattress top remains y=.58, matching the existing ward animal placement.
    g.surface(-1).box(0, .465, -.10, 1.64, .23, 1.15, CREAM, 0, .105);
    const seam: XYZ[] = [];
    for (let i = 0; i <= 40; i++) {
        const a = i / 40 * Math.PI * 2;
        seam.push({ x: .77 * Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), .32), y: .565, z: -.10 + .525 * Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), .32) });
    }
    g.curve(seam, .012, '#d3b58b', 6);
    // Soft tufting is shallow real volume; it does not raise the animal above its saved bed surface.
    for (const x of [-.57, -.28, .28, .57]) for (const z of [-.47, -.10, .27])
        g.sphere(x, .576, z, .035, .004, .025, '#e2cda9', 0, 8, 4);
    g.sphere(0, .586, -.06, .14, .006, .11, '#bf8b5c', -.2, 14, 6);
    for (const [x, z, r] of [[-.16, -.25, .065], [-.055, -.31, .071], [.07, -.30, .07], [.17, -.22, .06]])
        g.sphere(x, .586, z, r, .006, r * .85, '#bf8b5c', 0, 10, 5);
    // Four leather tabs and inset brass fasteners keep the cushion visibly secured.
    for (const x of [-.70, .70]) for (const z of [-.49, .29]) {
        g.box(x, .565, z, .10, .025, .19, '#ba8b57', 0, .018);
        g.sphere(x, .582, z, .024, .006, .024, '#e1b966', 0, 8, 4);
    }
    return g;
}

/** Applied to the existing V4.2 ward cottage, so the building keeps its baked geometry/collider. */
export function buildLifeWardMedicalTrim(): WorldV4Geometry {
    const g = new WorldV4Geometry();
    g.surface(1).archPanel(1.20, 3.36, 2.76, .92, .46, .13, .13, WOOD, 12);
    g.surface(-1).archPanel(1.20, 3.41, 2.845, .80, .37, .11, .045, '#fff2d7', 12);
    g.box(1.20, 3.65, 2.878, .13, .35, .025, GREEN, 0, .02).box(1.20, 3.65, 2.886, .37, .13, .025, GREEN, 0, .02);
    // An open striped awning over the already modeled door; no new wall or ground footprint.
    for (let i = 0; i < 7; i++) {
        const x = -.43 + i * .345, color = i % 2 ? '#efe4bc' : '#7c9b66';
        g.box(x, 2.85, 3.02, .35, .095, .79, color, 0, .028);
        g.box(x, 2.73, 3.41, .35, .20, .065, color, 0, .055);
    }
    g.surface(1).pipe({ x: -.60, y: 2.64, z: 2.70 }, { x: -.60, y: 2.79, z: 3.35 }, .035, DARK_WOOD, 8);
    g.pipe({ x: 1.62, y: 2.64, z: 2.70 }, { x: 1.62, y: 2.79, z: 3.35 }, .035, DARK_WOOD, 8);
    return g.surface(-1);
}

/** A tiled, open consultation canopy, not an extra enclosed house or a new obstacle. */
export function buildLifeClinicCanopy(): WorldV4Geometry {
    const g = new WorldV4Geometry().surface(1);
    // Preserve the former canopy's four column centers and its open working area.
    for (const x of [-1.45, 1.45]) for (const z of [-.90, .90])
        g.box(x, 1.12, z, .09, 2.24, .09, WOOD, 0, .02);
    g.box(0, 2.27, 0, 3.3, .12, 2.2, DARK_WOOD, 0, .035);
    const half = 1.65, rows = 5, columns = 5, rise = .78;
    const profile = (t: number) => 1 - Math.pow(t, 1.25) + .08 * Math.sin(Math.PI * t);
    for (const side of [-1, 1]) for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
        const t = (row + .5) / rows, x = side * t * half, y = 2.31 + profile(t) * rise;
        const slope = rise * (-1.25 * Math.pow(t, .25) + .08 * Math.PI * Math.cos(Math.PI * t)) / half;
        const angle = side * Math.atan(slope), c = Math.cos(angle), s = Math.sin(angle);
        const tile = new WorldV4Geometry().surface(3).box(0, 0, 0, half / rows * Math.sqrt(1 + slope * slope) + .05, .095, .465, row % 2 ? '#7e9a70' : '#598362', 0, .04);
        for (let i = 0; i < tile.data.positions.length; i += 3) {
            const px = tile.data.positions[i], py = tile.data.positions[i + 1], nx = tile.data.normals[i], ny = tile.data.normals[i + 1];
            tile.data.positions[i] = x + px * c - py * s;
            tile.data.positions[i + 1] = y + px * s + py * c;
            tile.data.positions[i + 2] += -.88 + column * .44;
            tile.data.normals[i] = nx * c - ny * s; tile.data.normals[i + 1] = nx * s + ny * c;
        }
        g.append(tile);
    }
    g.surface(3).pipe({ x: 0, y: 3.13, z: -1.1 }, { x: 0, y: 3.13, z: 1.1 }, .095, GREEN, 10);
    for (const z of [-1.10, 1.10]) {
        const edge: XYZ[] = [];
        for (let i = 0; i <= 16; i++) { const x = -half + i / 16 * half * 2; edge.push({ x, y: 2.27 + profile(Math.abs(x) / half) * rise, z }); }
        g.surface(1).curve(edge, .055, WOOD, 8);
    }
    g.surface(1).archPanel(0, 2.39, 1.13, .92, .39, .11, .09, WOOD, 10);
    g.surface(-1).archPanel(0, 2.43, 1.185, .81, .31, .09, .035, CREAM, 10);
    g.box(0, 2.64, 1.213, .115, .31, .025, GREEN, 0, .015).box(0, 2.64, 1.22, .33, .115, .025, GREEN, 0, .015);
    return g;
}

/** Replaces the existing 1.3 x .8 record table without expanding its occupied floor area. */
export function buildLifeMedicalCart(): WorldV4Geometry {
    const g = new WorldV4Geometry();
    g.surface(1).box(0, .28, 0, 1.12, .10, .70, WOOD, 0, .035);
    g.surface(-1).box(0, .54, 0, 1.08, .47, .64, '#f1e3bf', 0, .045);
    g.surface(1).box(0, .80, 0, 1.20, .10, .75, WOOD, 0, .035);
    for (const x of [-.52, .52]) for (const z of [-.25, .25]) {
        g.surface(-1).pipe({ x: x - .055, y: .18, z }, { x: x + .055, y: .18, z }, .14, '#675844', 12);
        g.pipe({ x: x - .060, y: .18, z }, { x: x + .060, y: .18, z }, .075, '#d2b378', 12);
    }
    g.surface(-1).box(0, .56, .333, .12, .30, .022, GREEN, 0, .015).box(0, .56, .341, .34, .12, .022, GREEN, 0, .015);
    g.box(0, .853, 0, 1.08, .025, .63, '#dce2c7', 0, .025);
    for (const x of [-.49, .49]) {
        g.pipe({ x, y: .83, z: -.24 }, { x, y: 1.18, z: -.24 }, .022, '#aab7aa', 8);
        g.pipe({ x, y: .83, z: .24 }, { x, y: 1.18, z: .24 }, .022, '#aab7aa', 8);
    }
    g.box(0, 1.18, 0, 1.05, .045, .56, '#e9dfbd', 0, .018);
    g.pipe({ x: -.48, y: 1.22, z: -.26 }, { x: .48, y: 1.22, z: -.26 }, .018, '#aab7aa', 8);
    for (let i = 0; i < 3; i++) {
        const x = -.31 + i * .30;
        g.cylinder(x, 1.31, -.02, .073, .068, .21, i % 2 ? '#adc7b5' : '#e5dab9', 12);
        g.cylinder(x, 1.435, -.02, .078, .078, .045, '#a7b8a0', 12);
        g.box(x, 1.31, .052, .075, .075, .015, '#faf0d7', 0, .01);
    }
    g.box(.27, .965, .04, .30, .19, .26, '#faf0d7', 0, .025);
    g.box(.27, .968, .178, .15, .06, .016, '#86a88a', 0, .01);
    g.pipe({ x: -.60, y: .80, z: -.24 }, { x: -.60, y: 1.02, z: -.24 }, .025, WOOD, 8);
    g.pipe({ x: -.60, y: 1.02, z: -.24 }, { x: -.60, y: 1.02, z: .24 }, .025, WOOD, 8);
    // Rounded striped canvas makes the travelling care station readable from the path.
    // Its 1.3 x .8 floor footprint stays the same; only the rear supports extend upward.
    for (const x of [-.49, .49]) g.surface(1).pipe({ x, y: 1.18, z: -.24 }, { x, y: 1.85, z: -.24 }, .025, WOOD, 10);
    for (let i = 0; i < 7; i++) {
        const x = -.51 + i * .17, color = i % 2 ? '#fff0ca' : '#71935e';
        g.surface(-1).box(x, 1.86, -.005, .18, .065, .75, color, 0, .03);
        g.box(x, 1.785, .352, .18, .15, .055, color, 0, .027);
        g.sphere(x, 1.725, .352, .085, .037, .030, color, 0, 10, 6);
    }
    return g;
}

/** Flush stones over an existing walkable route; every vertex follows the runtime ground height. */
export function buildLifeCourtyardPaving(points: readonly { x: number; z: number }[], ground: (x: number, z: number) => number): WorldV4Geometry {
    const g = new WorldV4Geometry().surface(5);
    const placed: Array<{ x: number; z: number; segment: number }> = [];
    let seed = 0;
    for (let segment = 1; segment < points.length; segment++) {
        const a = points[segment - 1], b = points[segment], dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
        if (length < .01) continue;
        const nx = -dz / length, nz = dx / length, steps = Math.max(1, Math.floor(length / .70));
        for (let row = 0; row < steps; row++) for (let column = -2; column <= 2; column++) {
            const index = seed++, t = (row + .5) / steps, offset = column * .64 + Math.sin(index * 2.1) * .012;
            const x = a.x + dx * t + nx * offset, z = a.z + dz * t + nz * offset;
            // The existing route turns at the courtyard junction; never layer two stone grids there.
            if (placed.some(p => p.segment !== segment && Math.hypot(p.x - x, p.z - z) < .65)) continue;
            placed.push({ x, z, segment });
            const corners: XYZ[] = [];
            const outline = [[-.23,-.32],[.22,-.32],[.30,-.23],[.30,.23],[.22,.32],[-.22,.32],[-.30,.23],[-.30,-.22]];
            for (let k = 0; k < outline.length; k++) {
                const across = outline[k][0] + .012 * Math.sin(index * 2.6 + k), along = outline[k][1] + .015 * Math.sin(index * 1.7 + k * 2.1);
                const px = x + nx * across + dx / length * along, pz = z + nz * across + dz / length * along;
                corners.push({ x: px, y: ground(px, pz) + .009, z: pz });
            }
            const center = { x, y: ground(x, z) + .012, z }, color = index % 3 ? '#c9baa0' : '#dfccb0';
            for (let k = 0; k < corners.length; k++) g.triangle(center, corners[k], corners[(k + 1) % corners.length], color);
        }
    }
    return g.surface(-1);
}

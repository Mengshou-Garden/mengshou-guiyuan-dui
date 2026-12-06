import type { Node } from 'cc';
import { WorldV4Geometry } from '../v4/WorldV4Geometry';
import type { WorldV4ModelFactory } from '../v4/WorldV4Models';

type Point = { x: number; y: number; z: number };
type InteriorFactory = Pick<WorldV4ModelFactory, 'group' | 'mesh' | 'animal'>;
export interface ReferenceInterior {
    node: Node; look: Point; camera: Point; animate(time: number): void;
}

/** A real little room corresponding to the approved radio/settings illustration.
 * Its window looks into modeled trees/water; no screenshot is used as a wall.
 * It is presentation-only and cannot move or award the player's world state. */
export function createReferenceInterior(factory: InteriorFactory, parent: Node): ReferenceInterior {
    const node = factory.group(parent, 'ReferenceWindowRoom'); node.setPosition(300, 0, 0); node.active = false;
    const wood = new WorldV4Geometry().surface(1), cream = new WorldV4Geometry().surface(2);
    const brass = new WorldV4Geometry().surface(9), green = new WorldV4Geometry().surface(7);
    const detail = new WorldV4Geometry(), leaves = new WorldV4Geometry().surface(15);
    const warm = '#BD8A4E', dark = '#785632', ivory = '#F1DFC0', forest = '#335E3D', gold = '#CFA752';

    // Window and lower cabinet are actual joined timber with open glazing.
    // The photographic stage must remain a closed room throughout the portrait
    // camera frustum; drawer reveals may show timber, never the outdoor stream.
    wood.box(0, -.66, .13, 6.65, 4.42, 1.74, dark, 0, .045);
    wood.box(0, -2.92, 3.5, 10.2, .20, 12.0, warm, 0, .035);
    for (let i = 0; i < 12; i++) wood.box(-3.1 + i * .56, .85, -.75, .53, 1.7, .18, warm, 0, .025);
    wood.box(0, 1.76, .1, 6.8, .24, 2.7, warm, 0, .075).box(0, 1.59, 1.44, 6.85, .22, .2, warm, 0, .04);
    for (const x of [-3.15, 3.15]) wood.box(x, 4.05, -.90, .25, 5.0, .42, warm, 0, .035);
    wood.box(0, 6.48, -.92, 6.65, .35, .45, warm, 0, .04).box(0, 2.05, -.94, 6.6, .24, .48, warm, 0, .05);
    wood.box(0, 4.27, -.95, .14, 4.24, .28, warm, 0, .03).box(0, 4.36, -.95, 6.3, .14, .28, warm, 0, .025);
    cream.box(-3.7, 4.1, -.95, .85, 5.05, .34, ivory, 0, .05).box(3.7, 4.1, -.95, .85, 5.05, .34, ivory, 0, .05);
    cream.box(0, 8.70, -.98, 9.4, 4.12, .36, ivory, 0, .04);
    wood.box(0, 8.45, -.72, 9.4, .26, .30, warm, 0, .045);
    for (const x of [-3.15, 3.15]) wood.box(x, 8.6, -.72, .25, 4.3, .30, warm, 0, .035);
    for (let row = 0; row < 3; row++) for (let col = 0; col < 2; col++) {
        const x = -.95 + col * 1.9, y = .30 + row * .43;
        wood.box(x, y, 1.03, 1.76, .38, .16, warm, 0, .035);
        brass.pipe({ x: x - .17, y, z: 1.15 }, { x: x + .17, y, z: 1.15 }, .035, gold, 10);
    }

    // Soft pleated linen curtain: a continuous double-sided folded cloth mesh.
    const curtain = new WorldV4Geometry().surface(8);
    for (let row = 0; row < 18; row++) for (let col = 0; col < 18; col++) {
        const point = (u: number, v: number): Point => {
            const tie = Math.exp(-Math.pow((v - .38) / .21, 2));
            return { x: -2.95 + u * (1.18 - .50 * tie), y: 2.2 + v * 4.05,
                z: -.63 + Math.sin(u * Math.PI * 12) * .09 + Math.sin(v * Math.PI) * .08 };
        };
        const a = point(col / 18, row / 18), b = point((col + 1) / 18, row / 18);
        const c = point(col / 18, (row + 1) / 18), d = point((col + 1) / 18, (row + 1) / 18);
        curtain.triangle(a, b, c, ivory).triangle(b, d, c, ivory).triangle(c, b, a, ivory).triangle(c, d, b, ivory);
    }
    cream.box(-2.60, 3.65, -.42, .65, .27, .17, ivory, 0, .06);

    // Radio: curved enameled body, woven grille, separate controls and antenna.
    const radio = factory.group(node, 'ReferenceForestRadio'); radio.setPosition(-.88, 2.02, .23); radio.setRotationFromEuler(0, -7, 0);
    const shell = new WorldV4Geometry().surface(7).box(0, .58, 0, 2.25, 1.25, .72, forest, 0, .30);
    shell.box(0, .58, .40, 2.05, 1.10, .10, forest, 0, .26);
    factory.mesh(radio, 'RadioGreenEnamel', shell, false, 'enamel');
    const trim = new WorldV4Geometry().surface(9);
    const outline: Point[] = [];
    for (let corner = 0; corner < 4; corner++) for (let k = 0; k <= 8; k++) {
        const angle = (corner * 90 + k * 90 / 8) * Math.PI / 180;
        const cx = corner === 0 || corner === 3 ? .78 : -.78, cy = corner < 2 ? .85 : .31;
        outline.push({ x: cx + Math.cos(angle) * .20, y: cy + Math.sin(angle) * .20, z: .47 });
    }
    outline.push(outline[0]); trim.curve(outline, .045, gold, 8);
    trim.pipe({ x: -.65, y: 1.18, z: -.08 }, { x: -.65, y: 1.55, z: -.08 }, .055, gold, 10)
        .pipe({ x: .65, y: 1.18, z: -.08 }, { x: .65, y: 1.55, z: -.08 }, .055, gold, 10)
        .curve([{ x: -.65, y: 1.55, z: -.08 }, { x: -.44, y: 1.72, z: -.08 }, { x: .44, y: 1.72, z: -.08 }, { x: .65, y: 1.55, z: -.08 }], .06, gold, 10);
    for (const x of [-.79, .79]) trim.box(x, -.02, 0, .25, .16, .35, gold, 0, .06);
    trim.pipe({ x: -.72, y: 1.16, z: -.25 }, { x: .52, y: 2.07, z: -.25 }, .018, gold, 8).sphere(.52, 2.07, -.25, .04, .04, .04, gold, 0, 10, 7);
    factory.mesh(radio, 'RadioBrassTrimAndHandle', trim, false, 'metal');
    const grille = new WorldV4Geometry().surface(8).box(-.26, .65, .46, 1.32, .75, .06, '#BD9A63', 0, .13);
    factory.mesh(radio, 'RadioWovenGrille', grille, false, 'cloth');
    const weave = new WorldV4Geometry();
    for (let x = 0; x < 22; x++) weave.box(-.86 + x * .056, .65, .502, .018, .63, .012, '#765E40');
    for (let y = 0; y < 12; y++) weave.box(-.27, .35 + y * .054, .510, 1.24, .014, .013, '#D8BA83');
    factory.mesh(radio, 'RadioPhysicalWeave', weave, false, 'cloth');
    const controls = new WorldV4Geometry().surface(9);
    for (const p of [{ x: .70, y: .84, r: .19 }, { x: .70, y: .35, r: .15 }]) {
        controls.pipe({ x: p.x, y: p.y, z: .44 }, { x: p.x, y: p.y, z: .59 }, p.r, gold, 28);
        controls.surface(-1).pipe({ x: p.x, y: p.y + .02, z: .60 }, { x: p.x + .06, y: p.y + .10, z: .60 }, .013, '#5B492E', 6).surface(9);
    }
    factory.mesh(radio, 'RadioTuningControls', controls, false, 'metal');

    // Cozy room details are volume, including the reference lantern and cup.
    wood.curve([{ x: -3.25, y: 5.3, z: -.55 }, { x: -3.24, y: 5.70, z: -.40 }, { x: -2.96, y: 5.70, z: -.26 }], .045, dark, 9);
    const lamp = new WorldV4Geometry().surface(-2).sphere(-3.02, 5.05, -.23, .18, .32, .18, '#FFE3A0', 0, 18, 12);
    for (const y of [4.72, 5.39]) brass.cylinder(-3.02, y, -.23, .28, .24, .11, gold, 18);
    for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2, x = -3.02 + Math.sin(a) * .24, z = -.23 + Math.cos(a) * .24;
        brass.pipe({ x, y: 4.76, z }, { x, y: 5.36, z }, .022, gold, 7);
    }
    green.cylinder(2.16, 2.06, 1.0, .24, .28, .45, forest, 22);
    cream.ring(2.16, 2.29, 1.0, .27, .035, ivory, 28);
    detail.disc(2.16, 2.28, 1.0, .23, .23, '#65462A');
    green.curve([{ x: 2.37, y: 2.20, z: 1.0 }, { x: 2.63, y: 2.21, z: 1.0 }, { x: 2.65, y: 1.97, z: 1.0 }, { x: 2.37, y: 1.93, z: 1.0 }], .052, forest, 10);
    for (let i = 0; i < 3; i++) {
        detail.box(-2.66, 1.96 + i * .13, .68, .84, .10, .63, i === 1 ? '#CEB17B' : '#3D6246', .07, .025);
        cream.box(-2.66, 1.96 + i * .13, 1.0, .69, .065, .025, ivory, .07, .008);
    }
    cream.cylinder(-2.65, 2.46, .63, .23, .30, .46, ivory, 18);
    for (let i = 0; i < 14; i++) {
        const a = i * 2.4, y = 2.64 + (i % 4) * .12;
        leaves.leaf(-2.65, y, .63, .57, .32, '#789449', a, .45 + i % 3 * .2);
    }
    for (const x of [-3.4, 3.4]) for (let i = 0; i < 28; i++) {
        const y = 5.4 + Math.sin(i * .5) * .7, z = -.5 + Math.cos(i) * .38;
        leaves.leaf(x + Math.sin(i * 2.4) * .40, y, z, .55, .30, '#7F9E43', i * 2.4, .3);
    }

    // Window view: several depths of individually shaped branches/leaves and stream.
    const outside = new WorldV4Geometry(), stream = new WorldV4Geometry().surface(6);
    // The landscape stops behind the window wall; extending it into the room
    // would place grass/water in front of the low cabinet at the screen bottom.
    outside.surface(-1).box(0, -.02, -14, 36, .25, 26, '#6F9657');
    stream.box(1.4, .12, -14, 2.4, .06, 24, '#58ADB0');
    for (let t = 0; t < 22; t++) {
        const x = -14 + (t % 9) * 3.5, z = -5 - Math.floor(t / 9) * 7 - (t % 3), h = 4.6 + t % 4 * .85;
        outside.surface(4).pipe({ x, y: 0, z }, { x: x + .2, y: h, z }, .34, dark, 10, .13);
        for (let b = 0; b < 7; b++) {
            const a = b * 2.4 + t, end = { x: x + Math.sin(a) * 1.3, y: h - .2 + Math.cos(b) * .8, z: z + Math.cos(a) * 1.3 };
            outside.surface(4).pipe({ x, y: h * .55, z }, end, .11, dark, 8, .035);
            for (let k = 0; k < 10; k++) outside.surface(15).leaf(end.x + Math.sin(k * 2.4) * .85,
                end.y + Math.cos(k * .8) * .55, end.z + Math.cos(k * 2.4) * .65, 1.2, .65, '#719246', a + k, .22 + k % 3 * .22);
        }
    }
    for (let i = 0; i < 9; i++) outside.surface(5).sphere(i % 2 ? 3.2 : -.4, .17, -4 - i * 2.0, .65, .35, .48, '#B2B39B', i, 12, 7);
    factory.mesh(node, 'WindowForestDepth', outside, false, 'leaves'); factory.mesh(node, 'WindowStream', stream, false, 'water');
    factory.mesh(node, 'WarmCabinetWindowAndWorktop', wood, false, 'matte');
    factory.mesh(node, 'IvoryWindowRoomDetails', cream, false, 'matte');
    factory.mesh(node, 'LinenCurtain', curtain, false, 'cloth');
    factory.mesh(node, 'RoomBrassDetails', brass, false, 'metal');
    factory.mesh(node, 'RoomGreenEnamel', green, false, 'enamel');
    factory.mesh(node, 'RoomBooksTeaAndDetails', detail, false, 'matte');
    factory.mesh(node, 'RoomWindowIvy', leaves, false, 'leaves');
    factory.mesh(node, 'RoomLampWarmGlass', lamp, false, 'light');
    const rabbit = factory.animal(node, 'rabbit', 'WindowRoomRabbit'); rabbit.node.setPosition(1.1, 1.90, .18);
    rabbit.node.setScale(.78, .78, .78); rabbit.node.setRotationFromEuler(0, -12, 0);
    return { node, camera: { x: 300.12, y: 3.95, z: 10.7 }, look: { x: 300, y: 3.65, z: .0 },
        animate(time: number): void { if (node.active) rabbit.animate(time, false); } };
}

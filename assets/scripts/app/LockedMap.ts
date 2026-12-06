import { Color, Graphics, Sprite, type Node } from 'cc';
import type { Mission } from '../contracts/Presentation';
import { caption, group, hit, pic, scenePic } from '../ui/LockedUI';
import { anchorBottom, anchorTop } from '../ui/Responsive';
import { unlocked, type ParkSave } from './ParkSave';
import { CHAPTERS, chapterCount, chapterRange, normalizeChapter } from './Chapters';

type Point = readonly [number, number];

// 1080 × 1920 SVG 的站点中心。与章底图上的路线使用同一组坐标。
const routes: readonly (readonly Point[])[] = [
    [
        [177,595], [390,552], [619,592], [839,549], [903,772],
        [690,820], [471,763], [239,805], [161,1028], [388,1068],
        [617,1000], [836,1040], [905,1268], [683,1310], [452,1243],
        [248,1280], [179,1498], [398,1519], [634,1477], [864,1538],
    ],
    [
        [150,610], [361,575], [588,544], [822,605], [873,811],
        [678,770], [442,810], [234,839], [153,1069], [361,1028],
        [589,993], [819,1055], [890,1268], [687,1314], [473,1263],
        [261,1285], [159,1514], [382,1488], [604,1523], [834,1491],
    ],
    [
        [184,622], [416,592], [640,550], [860,577], [890,799],
        [669,832], [439,787], [215,816], [167,1035], [390,1082],
        [619,1026], [843,1060], [902,1286], [688,1245], [455,1302],
        [235,1265], [170,1496], [385,1543], [624,1500], [856,1521],
    ],
];

// 锁稿使用 Georgia 的比例数字。复用十个透明字形，避免移动系统替换默认衬线字体。
const digitAdvances = [45.59, 31.86, 40.70, 40.58, 42.25, 38.97, 42.12, 36.06, 43.98, 42.12];

function drawNumber(root: Node, number: number, cx: number, cy: number, size: number, ink: string): void {
    const digits = String(number).split('').map(Number);
    const scale = size / 65;
    const width = digits.reduce((sum, digit) => sum + digitAdvances[digit] * scale, 0);
    let left = cx - width / 2;
    digits.forEach((digit, i) => {
        const advance = digitAdvances[digit] * scale;
        const node = pic(root, 'MapNumber' + number + '-' + i, 'uimap', 'digit-' + digit,
            left + advance / 2 - 48 * scale, cy - 55 * scale, 96 * scale, 110 * scale);
        node.getComponent(Sprite)!.color = new Color().fromHEX(ink);
        left += advance;
    });
}

/** New chapter art is scenery only. The exact route is drawn from the same
 * coordinates as its controls, so generated artwork cannot misplace a level. */
function drawRoute(root: Node, points: readonly Point[]): void {
    const positions = points.map(([x, y]) => [x / 3 - 180, 320 - y / 3] as const);
    const stroke = (name: string, ink: string, width: number) => {
        const g = group(root, name).addComponent(Graphics);
        g.strokeColor = new Color().fromHEX(ink);
        g.lineWidth = width;
        g.moveTo(...positions[0]);
        for (let i = 0; i < positions.length - 1; i++) {
            const before = positions[Math.max(0, i - 1)], start = positions[i];
            const end = positions[i + 1], after = positions[Math.min(positions.length - 1, i + 2)];
            g.bezierCurveTo(start[0] + (end[0] - before[0]) / 6,
                start[1] + (end[1] - before[1]) / 6,
                end[0] - (after[0] - start[0]) / 6,
                end[1] - (after[1] - start[1]) / 6, end[0], end[1]);
        }
        g.stroke();
    };
    stroke('MapRouteRim', '#B69862', 12);
    stroke('MapRoute', '#FFF0BE', 8);
}

function drawNewHeader(root: Node, page: number, first: number, end: number): void {
    const chapter = CHAPTERS[page];
    pic(root, 'MapHeader', 'uihud', 'green', 42, 61, 720, 171);
    caption(root, 'MapChapterOrdinal', '救援路线 · ' + chapter.ordinal,
        88, 69, 628, 59, 34, { color: '#F4D99F', bold: true });
    caption(root, 'MapChapterTitle', chapter.title,
        88, 122, 628, 86, 66, { color: '#FFF3D0', bold: true });
    pic(root, 'MapRangePlate', 'uihud', 'amber', 112, 220, 612, 76);
    caption(root, 'MapRange', `第 ${first + 1}–${end} 关`,
        151, 225, 252, 60, 37, { color: '#513E24', bold: true });
    pic(root, 'MapHomePlate', 'uihud', 'green', 813, 86, 222, 100);
    caption(root, 'MapHomeCaption', '回园区', 826, 103, 195, 66, 40, { color: '#FFF3D0', bold: true });
    // A compact legend doubles as the chapter's play objective.
    pic(root, 'MapBriefPlate', 'uihud', 'green', 96, 332, 888, 89);
    caption(root, 'MapBrief', chapter.summary, 116, 345, 848, 61, 32,
        { color: '#FFF3D0', bold: true });
}

function drawChapterTabs(root: Node, missions: readonly Mission[], save: ParkSave, page: number,
    onChapter: (n: number) => void): void {
    const tabs = group(root, 'MapChapterTabs');
    const total = chapterCount(missions.length);
    for (let i = 0; i < total; i++) {
        const [first, end] = chapterRange(i, missions.length);
        const done = missions.slice(first, end).filter(m => save.progress.best[m.level.id] !== undefined).length;
        const selected = i === page;
        const x = 42 + (i % 3) * 334, y = 1641 + Math.floor(i / 3) * 137;
        pic(tabs, 'ChapterSkin' + i, 'uihud', selected ? 'green' : 'amber', x, y, 328, 132);
        caption(tabs, 'ChapterTitle' + i, CHAPTERS[i].title,
            x + 12, y + 12, 304, 61, 37, { color: selected ? '#FFF3D0' : '#513E24', bold: true });
        caption(tabs, 'ChapterProgress' + i, `${first + 1}–${end}关 · ${done}/${end - first}`,
            x + 9, y + 74, 310, 42, 28, { color: selected ? '#EFDBAB' : '#654A26', bold: true });
        hit(tabs, 'Chapter' + i, x, y, 328, 132, () => onChapter(i));
    }
    anchorBottom(tabs);
}

export function drawMap(
    root: Node,
    missions: readonly Mission[],
    save: ParkSave,
    chapter: number,
    onChapter: (n: number) => void,
    onPlay: (index: number) => void,
    onBack: () => void,
): void {
    const page = normalizeChapter(chapter, missions.length);
    const bundle = 'uimap';
    const [first, end] = chapterRange(page, missions.length);
    const levels = missions.slice(first, end);
    const points = routes[page % routes.length];
    const next = unlocked(missions, save);
    const count = levels.filter(m => save.progress.best[m.level.id] !== undefined).length;

    scenePic(root, 'MapTerrain', bundle, CHAPTERS[page].artKey, { topCut: 180, bottomCut: 1780 });
    if (page >= 3) drawRoute(root, points);
    const header = group(root, 'MapHeaderControls');
    if (page < 3) pic(header, 'MapHeader', bundle, 'header-' + (page + 1), 0, 32, 1080, 288);
    else drawNewHeader(header, page, first, end);
    caption(header, 'MapProgress', '已送达 ' + count + '/' + levels.length,
        402, 220, 292, 68, 34, { color: '#324f37', bold: true });
    hit(header, 'ReturnHome', 813, 86, 222, 100, onBack);
    anchorTop(header);

    levels.forEach((mission, slot) => {
        const index = first + slot;
        const number = index + 1;
        const [x, y] = points[slot];
        const locked = index > next;
        const done = save.progress.best[mission.level.id] !== undefined;
        const status = locked ? 'locked' : done ? 'done' : 'current';
        const current = status === 'current';
        const target = 'Level' + number;
        pic(root, locked ? target : 'Stamp' + number, bundle, 'stamp-' + status,
            x - 94, y - 80, 188, 188);
        const cx = current ? x : x - 1;
        // Three-digit numbers retain the same measured glyph run and seal centre.
        drawNumber(root, number, cx, y - 3, current ? 65 : 53,
            current ? '#513715' : locked ? '#534f41' : '#fff4c7');
        if (!locked) hit(root, target, x - 84, y - 66, 168, current ? 164 : 135, () => onPlay(index));
    });

    drawChapterTabs(root, missions, save, page, onChapter);
}

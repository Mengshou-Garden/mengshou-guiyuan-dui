import { Color, Graphics, isValid, Node, UITransform } from 'cc';
import { caption, group, hit, pic, scenePic } from '../ui/LockedUI';
import { anchorTop, anchorBottom } from '../ui/Responsive';

interface HomeData {
    done: number;
    total: number;
    target: number;
    title: string;
    resume: boolean;
    worldEntry?: boolean;
}

interface HomeActions {
    play(): void;
    map(): void;
    garden(): void;
    guide(): void;
    settings(): void;
}

const bundle = 'uihome';
const missionInk = '#293F30';
const progressInk = '#1D3D2B';

function art(parent: Node, key: string, x: number, y: number, w: number, h: number): Node {
    return pic(parent, key, bundle, key, x, y, w, h);
}

function scenery(parent: Node, name: string): Node {
    const page = group(parent, name);
    scenePic(page,'StationScenery',bundle,'station-illustration',{topCut:240,bottomCut:1500});
    const title=group(page,'HomeTitle');anchorTop(title);
    art(title, 'masthead', 76, 84, 854, 412);
    return page;
}

function statusText(parent: Node, name: string, text: string, x: number, w: number, size: number, color: string): void {
    const label = caption(parent, name, text, x, 1497, w, 72, size, { color, bold: true });
    label.fontFamily = 'Noto Sans SC, Microsoft YaHei, PingFang SC, sans-serif';
}

/** Draw the approved home composition for the current save and mission. */
export function drawHome(root: Node, data: HomeData, actions: HomeActions): void {
    const sceneryPage = scenery(root, 'LockedHome');
    const page=group(sceneryPage,'HomeControls');anchorBottom(page);
    const complete = data.total > 0 && data.done >= data.total;
    const returning = data.done > 0 || data.resume;

    // The illustrated bus and three foreground animals are active dispatch regions.
    hit(sceneryPage, 'bus', 51, 764, 637, 303, actions.play);
    hit(sceneryPage, 'rabbit', 79, 1070, 238, 390, actions.play);
    hit(sceneryPage, 'monkey', 320, 1091, 363, 369, actions.play);
    hit(sceneryPage, 'penguin', 687, 1103, 324, 357, actions.play);

    art(page, 'mission-paper', 76, 1459, 928, 153);
    const mission = complete ? data.total + '关救援完成' : '第' + data.target + '关 · ' + data.title;
    if (returning || complete) {
        const expanded = data.total >= 100;
        art(page, 'progress-badge', expanded ? 640 : 710, 1504, expanded ? 310 : 240, 58);
        statusText(page, 'Mission', mission, 141, expanded ? 486 : 556, expanded ? 38 : 41, missionInk);
        statusText(page, 'Progress', '已通关 ' + data.done + '/' + data.total,
            expanded ? 650 : 727, expanded ? 290 : 206, expanded ? 30 : 33, progressInk);
    } else {
        statusText(page, 'Mission', mission, 145, 790, 44, missionInk);
    }

    art(page, 'play-button', 76, 1553, 928, 216);
    const playLabel = complete ? 'play-complete' : returning ? 'play-resume' : 'play-first';
    if(data.worldEntry)caption(page,'WorldHomeLabel','回到我的家园',208,1604,664,112,64,{color:'#FFF5D9',bold:true});
    else art(page, playLabel, 254, 1604, 572, 112);
    hit(page, 'PlayMission', 112, 1590, 856, 132, actions.play);

    const navigation = [
        ['RouteMap', 'nav-map', actions.map],
        ['Habitats', 'nav-habitats', actions.garden],
        ['Guide', 'nav-guide', actions.guide],
        ['Settings', 'nav-settings', actions.settings],
    ] as const;
    navigation.forEach(([name, key, action], index) => {
        const x = 112 + index * 220;
        art(page, key, x - 36, 1710, 268, 195);
        hit(page, name, x, 1747, 196, 116, action);
    });
}

export interface StartupPresentation {
    /** Counts are supplied by the resource loader, never by a progress timer. */
    updateProgress(done: number, total: number): void;
}

/** One loading surface owns the heading, resource count and progress bar.
 * Keeping them in separate rows prevents the old 15-resource counter from
 * being drawn over the baked loading heading. A retry callback is supplied
 * only after the real mission request fails. */
export function drawStartup(root: Node, retry?: () => void,
    title = '正在打开萌兽归园队…'): StartupPresentation {
    const page = group(scenery(root, 'LockedStartup'),'StartupControls');anchorBottom(page);
    art(page, 'startup-panel', 42, 1483, 996, 400);
    if (retry) {
        art(page, 'error-heading', 297, 1547, 486, 110);
        art(page, 'retry-button', 188, 1638, 704, 209);
        hit(page, 'Retry', 226, 1678, 628, 122, retry);
        return { updateProgress() {} };
    }

    caption(page, 'StartupHeading', title, 116, 1540, 848, 88, 50,
        { color: '#FFF3D0', bold: true });
    const detail = caption(page, 'StartupResourceCount', '正在准备资源…', 126, 1638, 828, 50, 34,
        { color: '#F4D99A' });
    const track = new Node('StartupProgress');
    track.layer = page.layer;
    page.addChild(track);
    track.setPosition(0, 320 - 1745 / 3);
    track.addComponent(UITransform).setContentSize(700 / 3, 50 / 3);
    const graphics = track.addComponent(Graphics);
    const paintProgress = (fraction: number) => {
        graphics.clear();
        graphics.fillColor = new Color().fromHEX('#EBC77B');
        graphics.roundRect(-350 / 3, -25 / 3, 700 / 3, 50 / 3, 25 / 3);graphics.fill();
        graphics.fillColor = new Color().fromHEX('#342719');
        graphics.roundRect(-344 / 3, -19 / 3, 688 / 3, 38 / 3, 19 / 3);graphics.fill();
        const width = 676 / 3 * fraction;
        if (width > 0) {
            graphics.fillColor = new Color().fromHEX('#F0CF78');
            graphics.roundRect(-338 / 3, -13 / 3, width, 26 / 3, Math.min(13 / 3, width / 2));graphics.fill();
        }
    };
    paintProgress(0);
    return {
        updateProgress(done: number, total: number): void {
            if (!isValid(page, true) || !isValid(root, true) || !root.parent
                || !Number.isFinite(done) || !Number.isFinite(total) || total < 1) return;
            const count = Math.floor(total), loaded = Math.max(0, Math.min(count, Math.floor(done)));
            detail.string = loaded === count ? '资源已就绪 · ' + loaded + ' / ' + count
                : '正在载入资源 · ' + loaded + ' / ' + count;
            paintProgress(loaded / count);
        },
    };
}

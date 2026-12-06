import { Button, Color, Graphics, Node, tween, Tween, UITransform, Vec3 } from 'cc';
import type { Label } from 'cc';
import { caption, group, hit, pic, scenePic } from '../ui/LockedUI';
import { anchorBottom, anchorTop, viewportFor, watchViewport } from '../ui/Responsive';
import { placeWorks } from './HabitatWorks';
import { ANIMAL, COST, HABITATS, wallet } from './ParkSave';
import type { ParkSave } from './ParkSave';

export interface HabitatContext {
    save: ParkSave;
    counts: Record<string, number>;
    notice: string;
    bonusIndex: number;
    bonusBusy: boolean;
    home(): void;
    list(): void;
    visit(i: number): void;
    upgrade(i: number): void;
    bonus(i: number): void;
    tap(): void;
}

const bundle = 'uihabitat';
const ink = '#302719';
const cream = '#FFF1C8';
const forest = '#204734';

type Habitat = typeof HABITATS[number];
type Species = Habitat['species'][number];
type Slot = readonly [x: number, baseline: number, height: number, flip?: boolean];
type Box = readonly [x: number, y: number, w: number, h: number];

const portraits: Record<Species, readonly [number, number, number, number, number, number]> = {
    rabbit: [299,512,8,8,283,496], fox: [512,476,9,9,494,458],
    monkey: [512,453,9,9,494,435], penguin: [472,512,9,8,454,494],
    otter: [512,332,9,9,494,314], giraffe: [266,512,8,8,250,496],
    elephant: [512,469,10,9,494,452],
};

const reactions: Record<Species, string> = {
    rabbit: '兔子抖了抖长耳朵',
    fox: '小狐狸摇起了蓬松的尾巴',
    monkey: '小猴朝你挥了挥手',
    penguin: '企鹅伸开小鳍，摇摇摆摆地走过来',
    otter: '水獭仰起脑袋，向你打招呼',
    giraffe: '长颈鹿低下头来，好奇地看着你',
    elephant: '小象愉快地扬起了鼻子',
};

const thumbnails: Record<Habitat['id'], readonly Slot[]> = {
    meadow: [[171,242,93],[275,248,100]],
    wood: [[268,232,125]],
    coast: [[162,224,118],[259,235,130]],
    savanna: [[181,249,97],[278,254,86]],
};

function art(p: Node, key: string, ...box: Box): Node {
    return pic(p, key, bundle, key, ...box);
}

function header(root: Node, title: string, balance: number, back: string, go: () => void): void {
    const p = group(root, 'HabitatHeader');
    art(p, 'top', 29,39,1023,152);
    caption(p, 'Title', title, 275,61,520,86,60,{color:ink,bold:true});
    caption(p, 'Wallet', `${balance} 金币`, 891,81,113,50,29,{color:cream,bold:true});
    caption(p, 'BackLabel', back, 57,81,170,53,30,{color:cream,bold:true});
    hit(p, 'ReturnHome', 49,64,186,85,go);
    anchorTop(p);
}

function count(ctx: HabitatContext, species: Species): number {
    return Math.max(0, ctx.counts[species] || 0);
}

function stageAt(ctx: HabitatContext, i: number): number {
    return Math.max(0,Math.min(COST.length, ctx.save.gardens[i] || 0));
}

function totalFor(ctx: HabitatContext, habitat: Habitat): number {
    const species:readonly Species[]=habitat.species;
    return species.reduce<number>((n, kind) => n + count(ctx,kind),0);
}

function sceneKey(id: Habitat['id'], stage: number): string {
    if (id === 'meadow') return stage === 0 ? id : stage === 1 ? 'meadow-one' : 'meadow-two';
    if (id === 'savanna' && stage === 3) return 'savanna-three';
    return id;
}

function drawWorks(p: Node, i: number, stage: number, thumbY?: number): void {
    const id = HABITATS[i].id;
    const embedded = id === 'meadow' ? Math.min(stage,2)
        : id === 'savanna' && stage === 3 ? 3
        : id === 'wood' && thumbY !== undefined ? 1 : 0;
    if (stage <= embedded) return;

    const overlay = group(p, 'Facilities');
    if (thumbY === undefined) overlay.setPosition(0, (960 - 726)/3);
    else {
        overlay.setPosition((307 - 540)/3,(960 - thumbY - 121)/3);
        overlay.setScale(.39,.39,1);
    }
    placeWorks(overlay,i,stage,embedded);
}

function portrait(p: Node, name: string, species: Species, x: number, foot: number, h: number, flip = false): Node {
    const [sourceW, sourceH, insetX, insetY, width, height] = portraits[species];
    const scale = h / height;
    const left = flip ? sourceW - insetX - width : insetX;
    const look = pic(p,name,'resources',`art/${species}`,
        x - (width/2 + left)*scale, foot - (height + insetY)*scale, sourceW*scale, sourceH*scale);
    if (flip) look.setScale(-1,1,1);
    return look;
}

function portraitShadow(p: Node, species: Species, x: number, foot: number, h: number): void {
    const [, , , , width, height] = portraits[species];
    const shadowW = Math.max(25, h * width / height * .78);
    const shadowH = Math.max(13,h * .13);
    art(p,'shadow',x + 10 - shadowW/2,foot - shadowH*.62,shadowW,shadowH);
}

function drawDirectoryCard(p: Node, ctx: HabitatContext, habitat: Habitat, i: number): void {
    const y = 232 + i * 318;
    const stage = stageAt(ctx,i);
    const key = sceneKey(habitat.id,stage);
    const thumbnail = key === "wood" && stage === 0 ? "wood-empty" : key;
    art(p,`thumb-${thumbnail}`,65,y+14,483,266);
    drawWorks(p,i,stage,y+14);
    habitat.species.forEach((kind,j) => {
        if (!count(ctx,kind)) return;
        const [x,foot,h] = thumbnails[habitat.id][j];
        portraitShadow(p,kind,x+65,foot+y+14,h);
        portrait(p,`Preview-${kind}`,kind,x+65,foot+y+14,h);
    });
    caption(p,'HabitatName',habitat.title,583,y+28,421,74,51,{color:ink,bold:true,align:'left'});
    caption(p,'HabitatProgress',`${totalFor(ctx,habitat)} 只入园  ·  设施 ${stage}/3`,583,y+109,423,54,32,
        {color:forest,align:'left'});
    art(p,'visit',758,y+190,243,83);
    caption(p,'VisitLabel','探访 ›',758,y+198,241,55,37,{color:cream,bold:true});
    hit(p,`Habitat${i}`,51,y,978,294,() => ctx.visit(i));
}

function reward(p: Node, ctx: HabitatContext): void {
    const offered = ctx.bonusIndex >= 0;
    if (!offered && !ctx.notice) {
        art(p,'reward-default',118,1571,845,106);
        caption(p,'RewardHint','每颗新星获得 1 枚建设金币',130,1588,820,60,35,{color:forest,bold:true});
        return;
    }
    art(p,'reward',50,1554,981,291);
    const claimed = /领取.*2.*金币|已到账/.test(ctx.notice);
    const last = ctx.save.bonusClaims[ctx.save.bonusClaims.length-1];
    const lastNumber = Number(last?.match(/(?:^|-)0*(\d+)$/)?.[1]);
    const received = lastNumber > 0 ? `第 ${lastNumber} 关奖励已到账  ·  +2 金币` : '奖励已到账  ·  +2 金币';
    const title = ctx.bonusBusy ? '正在等待视频结果' : claimed ? received : ctx.notice
        || `第 ${ctx.bonusIndex + 1} 关通关奖励`;
    caption(p,'RewardNotice',title,90,1582,900,67,37,{color:forest,bold:true});
    if (!offered) return;

    art(p,ctx.bonusBusy ? 'bonus-muted' : 'bonus',132,1661,817,100);
    const value = ctx.bonusBusy ? '请稍候' : claimed
        ? `自愿看视频  ·  第 ${ctx.bonusIndex + 1} 关加领 2 金币`
        : '自愿看视频  ·  加领 2 金币';
    caption(p,'BonusLabel',value,143,1675,794,62,35,{color:cream,bold:true});
    caption(p,'BonusRule','每个已通关关卡可额外领取一次',115,1759,850,49,28,{color:'#5c432b'});
    const button = hit(p,'Bonus',132,1661,817,91,() => {
        if (!ctx.bonusBusy && ctx.bonusIndex >= 0) ctx.bonus(ctx.bonusIndex);
    });
    button.getComponent(Button)!.interactable = !ctx.bonusBusy;
}

export function drawHabitats(root: Node, ctx: HabitatContext): void {
    scenePic(root,'directory-ground',bundle,'directory-ground',{topCut:150,bottomCut:1650});
    art(root,'directory',29,204,1023,1329);
    HABITATS.forEach((habitat,i) => drawDirectoryCard(root,ctx,habitat,i));
    const rewards = group(root, 'HabitatReward');
    reward(rewards,ctx);
    anchorBottom(rewards);
    header(root,'我的栖息地',wallet(ctx.save),'‹ 回园区',() => ctx.home());
}

function residentsFor(ctx: HabitatContext, habitat: Habitat): Species[] {
    const species:readonly Species[]=habitat.species;
    const seen = species.filter(kind => count(ctx,kind) > 0);
    if (seen.length > 1) return seen;
    if (!seen.length) return [];
    return Array<Species>(Math.min(count(ctx,seen[0]),3)).fill(seen[0]);
}

function residentSlots(habitat: Habitat, residents: readonly Species[]): readonly Slot[] {
    if (habitat.id === 'meadow' && residents.length === 3) {
        return [[597,933,211],[711,1090,279,true],[345,1228,330]];
    }
    if (habitat.id === 'savanna' && residents.length === 2 && residents[0] !== residents[1]) {
        return [[342,1212,417,true],[734,1293,346]];
    }
    if (residents.length === 1) return [[504,1152,370]];
    if (residents.length === 2) return [[343,1223,333],[726,1087,282,true]];
    return [[547,951,222],[758,1110,292],[276,1230,337]];
}

function detailNotice(ctx: HabitatContext, i: number, total: number, stage: number): string {
    if (i === 0 && stage === 1 && ctx.notice.includes('建好了饮水点')) {
        const resident = HABITATS[0].species.find(kind => count(ctx,kind) > 0);
        if (resident) return '饮水点建成了，' + ANIMAL[resident] + '可以来喝水了';
    }
    if (ctx.notice) return ctx.notice;
    if (!total) return i === 1 ? '先接一只猴子回家' : '完成救援后，动物会住进这里';
    if (stage < COST.length && wallet(ctx.save) < COST[stage]) return '金币不足，通关或提升星级可获得金币';
    return '点点动物，看看它在做什么';
}

function information(p: Node, i: number, ctx: HabitatContext, stage: number): Label {
    const habitat = HABITATS[i];
    const total = totalFor(ctx,habitat);
    const low = stage < COST.length && wallet(ctx.save) < COST[stage];
    art(p,'info',28,1350,1025,540);
    caption(p,'ResidentCount',`${total} 只已入园`,81,1388,540,64,41,{color:ink,bold:true,align:'left'});
    caption(p,'FacilityStage',`设施 ${stage}/3`,649,1388,348,64,39,{color:forest,bold:true,align:'right'});
    habitat.species.forEach((kind,j) => {
        const [, , , , width, height] = portraits[kind];
        const h = Math.min(57,57 * height/width);
        const x = 98 + 302*j;
        const photoW = h*width/height;
        portrait(p,`ResidentIcon-${kind}`,kind,x+photoW/2,1485+h/2,h);
        caption(p,`SpeciesCount-${kind}`,`${ANIMAL[kind]} ${count(ctx,kind)} 只`,x+67,1455,225,58,31,
            {color:'#51452f',align:'left'});
    });

    habitat.works.forEach((work,j) => {
        const x = 77 + 309*j;
        const built = j < stage;
        art(p,built ? 'chip-done' : j === stage ? 'chip-next' : 'chip-wait',x,1548,297,123);
        caption(p,`FacilityName${j}`,work,x+7,1559,282,50,34,{color:ink,bold:true});
        caption(p,`FacilityCost${j}`,built ? '已建成' : `${COST[j]} 金币`,x+7,1609,282,48,29,
            {color:built ? forest : '#674c2d',bold:built});
    });

    const notice = caption(p,'HabitatNotice',detailNotice(ctx,i,total,stage),72,1683,936,57,32,
        {color:low && total ? '#753b20' : '#284b37',bold:true});
    if (stage === COST.length) {
        art(p,'complete',231,1759,619,75);
        caption(p,'AllBuilt','三处设施全部建成',232,1764,615,61,43,{color:forest,bold:true});
    } else {
        art(p,low || !total ? 'upgrade-muted' : 'upgrade',195,1755,691,89);
        caption(p,'UpgradeLabel',`建${habitat.works[stage]} · ${COST[stage]} 金币`,208,1765,664,61,40,
            {color:cream,bold:true});
        hit(p,`Upgrade${i}`,195,1755,691,80,() => {
            if (!total || low) {
                ctx.tap();
                notice.string = detailNotice({...ctx,notice:''},i,total,stage);
            } else ctx.upgrade(i);
        });
    }
    return notice;
}

function emphasis(p: Node, x: number, y: number, width: number): Graphics {
    const rays = group(p,'AnimalReaction').addComponent(Graphics);
    rays.lineWidth = 4.3;
    rays.strokeColor = new Color().fromHEX('#fff1a8');
    const centerX = (x - 540) / 3;
    const centerY = (960 - y) / 3;
    const span = Math.min(width,245) / 3;
    for (const [dx,dy,ex,ey] of [[-.876,0,-1.025,.085],[-.680,.276,-.786,.414],[.770,.324,.892,.452]]) {
        rays.moveTo(centerX + dx * span,centerY + dy * span);
        rays.lineTo(centerX + ex * span,centerY + ey * span);
        rays.stroke();
    }
    rays.node.active = false;
    return rays;
}

export function drawHabitat(root: Node, i: number, ctx: HabitatContext): void {
    const habitat = HABITATS[i];
    if (!habitat) return;

    const stage = stageAt(ctx,i);
    const world = group(root,'Landscape');
    const scene = `scene-${sceneKey(habitat.id,stage)}`;
    scenePic(world,scene,bundle,scene,{height:1334,topCut:300,bottomCut:1250});
    drawWorks(world,i,stage);
    const desk = art(root,'detail-ground',0,1334,1080,586);
    watchViewport(desk, () => {
        const screen = viewportFor(root);
        // Keep the landscape/desk boundary under the same moving fence as the
        // information panel. A fixed boundary exposed a brown strip on 21:9.
        const footerShift = Math.max(0, -320 - screen.safeBottom);
        const top = 320 - 1334 / 3 - footerShift;
        desk.setPosition((screen.left + screen.right) / 2, (top + screen.bottom) / 2, 0);
        desk.getComponent(UITransform)!.setContentSize(screen.width, Math.max(1, top - screen.bottom));
    });
    const residents = residentsFor(ctx,habitat);
    const slots = residentSlots(habitat,residents);
    let notice!: Label;
    residents.forEach((kind,j) => {
        const [x,foot,h,flip] = slots[j];
        portraitShadow(world,kind,x,foot,h);
        const image = portrait(world,`Animal-${kind}-${j}`,kind,x,foot,h,flip);
        const home = image.position.clone();
        const [, , , , naturalW, naturalH] = portraits[kind];
        const w = h*naturalW/naturalH;
        const rays = emphasis(world,x,foot-h + 32,w);
        const target = hit(world, kind, x-w/2-9,foot-h-8,w+18,h+16,() => {
            ctx.tap();
            notice.string = reactions[kind];
            Tween.stopAllByTarget(image);
            image.setPosition(home);
            rays.node.active = true;
            tween(image).to(.18,{position: new Vec3(home.x,home.y+35/3,home.z)},{easing:'sineOut'})
                .delay(.35).to(.25,{position:home},{easing:'sineIn'}).call(() => {
                    if (rays.node.isValid) rays.node.active = false;
                }).start();
        });
        target.once(Node.EventType.NODE_DESTROYED,() => Tween.stopAllByTarget(image));
    });
    const footer = group(root, 'HabitatInformation');
    art(footer,'fence',0,1300,1080,78);
    notice = information(footer,i,ctx,stage);
    anchorBottom(footer);
    header(root,habitat.title,wallet(ctx.save),'‹ 栖息地',() => ctx.list());
}

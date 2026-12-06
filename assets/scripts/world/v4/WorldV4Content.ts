/** V4.2 content owns concrete world coordinates. Pure data; no Cocos dependency. */
import { LIFE_REGIONS, LIFE_TARGETS } from '../life/LifeLocations';
export type V4Region = 'camp' | 'forest' | 'canopy' | 'cove' | 'beacon' | 'town' | 'nursery' | 'wetland' | 'orchard' | 'garden';
export type V4Pet = 'rabbit' | 'monkey' | 'penguin';
export type V4TrackId = 'winch' | 'tyres' | 'cabin' | 'rabbit_home' | 'monkey_home' | 'penguin_home';
export interface V4Point { x: number; z: number }
export type V4TargetKind = 'home' | 'garage' | 'animal' | 'tree' | 'bridge' | 'anchor' | 'supply' | 'platform' | 'beacon' | 'waypoint' | 'workpoint' | 'toy' | 'footprints' | 'light' | 'cart' | 'decor';
export interface WorldV4Target {
    id: string; label: string; region: V4Region; kind: V4TargetKind; position: V4Point;
    surface: 'hard' | 'mud' | 'shallow'; flag?: string; companion?: V4Pet;
}
export interface V4Step {
    id: string; label: string; verb: string; targetId: string; radius: number;
    companion?: V4Pet; requiresFlags?: string[]; effects?: string[];
    driving?: boolean; rope?: 'unattached' | 'slack' | 'pulling' | 'loadlocked';
    ropeTargetId?: string; minGrip?: number; cooling?: boolean;
    /** Physical alternative: both lead to the same checkpoint; no paid level prerequisite. */
    alternatives?: Array<{ targetId: string; label: string; verb: string; effects?: string[]; nextStepId?: string }>;
}
export interface V4MissionDefinition {
    id: string; title: string; description: string; region: V4Region; steps: V4Step[];
    coins: number; parts: number; designMinutes: number; number?: number;
    unlockStory?: number; requiredPets?: V4Pet[]; template?: string; variant?: number;
}
const target = (id: string, label: string, region: V4Region, kind: V4TargetKind, x: number, z: number, surface: WorldV4Target['surface'] = 'hard', extra: Partial<WorldV4Target> = {}): WorldV4Target => ({ id, label, region, kind, position: { x, z }, surface, ...extra });
export const WORLD_V4_REGIONS: Array<{ id: V4Region; name: string; center: V4Point; entry: V4Point }> = [
    { id: 'camp', name: '归园营地', center: { x: 0, z: 22 }, entry: { x: 0, z: 45 } },
    { id: 'forest', name: '风铃林地', center: { x: -32, z: -20 }, entry: { x: -20, z: -3 } },
    { id: 'canopy', name: '树冠溪谷', center: { x: 32, z: -45 }, entry: { x: 16, z: -35 } },
    { id: 'cove', name: '冷泉浅湾', center: { x: 12, z: -88 }, entry: { x: 0, z: -70 } },
    { id: 'beacon', name: '星灯山岗', center: { x: -12, z: -118 }, entry: { x: -10, z: -105 } },
    ...LIFE_REGIONS.map(region => ({ ...region, id: region.id as V4Region })),
];
export const WORLD_V4_TARGETS: WorldV4Target[] = [
    // Front-left cottage, back-left treehouse, front-right garage and back-right
    // pool follow the approved camp composition. Navigation derives colliders
    // from these same interaction coordinates, never independent visual copies.
    target('camp-garage', '救援车库', 'camp', 'garage', 5.5, 27.5),
    target('camp-rabbit-home', '兔子住区', 'camp', 'home', -5.5, 30, 'hard', { companion: 'rabbit' }),
    target('camp-monkey-home', '猴子树屋', 'camp', 'home', -5.5, 17.5, 'hard', { companion: 'monkey' }),
    target('camp-penguin-home', '企鹅浅池', 'camp', 'home', 5, 16, 'hard', { companion: 'penguin' }),
    target('camp-depot', '营地物资台', 'camp', 'supply', -11.5, 10),
    target('camp-board', '救援委托板', 'camp', 'workpoint', 10, 35),
    target('camp-supply-box', '补给箱', 'camp', 'supply', -12, 37),
    target('camp-cart', '翻倒的园艺车', 'camp', 'cart', -12, 2),
    target('camp-cart-anchor', '园艺车硬地锚点', 'camp', 'anchor', -15, 7),
    target('camp-rabbit', '等待救援的小兔', 'camp', 'animal', -16, -1, 'hard', { companion: 'rabbit' }),
    target('camp-loading', '营地装卸位', 'camp', 'waypoint', 0, 18),
    target('camp-photo', '合影花园', 'camp', 'decor', -11.5, 24),
    target('forest-entry', '林地入口', 'forest', 'waypoint', -20, -3),
    target('forest-log', '倒下的大树', 'forest', 'tree', -27, -9, 'hard', { flag: 'forest-log-cleared' }),
    target('forest-log-anchor', '倒木侧向硬地', 'forest', 'anchor', -32, -5),
    target('forest-detour', '倒木旁林间小路', 'forest', 'waypoint', -43, -4),
    target('forest-monkey', '倒木后的猴子', 'forest', 'animal', -36, -19, 'hard', { companion: 'monkey' }),
    target('forest-bridge', '风铃木桥', 'forest', 'bridge', -23, -26, 'hard', { flag: 'forest-bridge-fixed' }),
    target('forest-bridge-perch', '风铃桥高处挂钩', 'forest', 'workpoint', -29, -28, 'hard', { companion: 'monkey' }),
    target('forest-bridge-pin', '风铃桥固定销', 'forest', 'anchor', -21, -27),
    target('forest-cart', '泥地小推车', 'forest', 'cart', -42, -15, 'mud'),
    target('forest-cart-anchor', '泥地边的硬地', 'forest', 'anchor', -47, -12),
    target('forest-supplies', '遗落的补给箱', 'forest', 'supply', -33, -32),
    target('forest-supply-station', '林间补给点', 'forest', 'supply', -13, -25, 'hard', { flag: 'forest-supply-restored' }),
    target('forest-rabbit-family', '林间兔子一家', 'forest', 'animal', -42, -24, 'hard', { companion: 'rabbit' }),
    target('forest-monkey-family', '林间猴子一家', 'forest', 'animal', -36, -39, 'hard', { companion: 'monkey' }),
    target('forest-footprints', '藏在花后的脚印', 'forest', 'footprints', -44, -28, 'hard', { companion: 'rabbit' }),
    target('forest-kite', '树梢的小风筝', 'forest', 'toy', -41, -33),
    target('forest-kite-perch', '风筝树攀爬点', 'forest', 'workpoint', -38, -31, 'hard', { companion: 'monkey' }),
    target('forest-relay', '林地接力路标', 'forest', 'workpoint', -24, -37),
    target('forest-night-light', '风铃路灯', 'forest', 'light', -17, -17),
    target('canopy-entry', '树冠溪谷入口', 'canopy', 'waypoint', 16, -35),
    target('canopy-cable', '断开的索道架', 'canopy', 'bridge', 17, -40, 'hard', { flag: 'canopy-cable-fixed' }),
    target('canopy-cable-anchor', '索道架硬地锚点', 'canopy', 'anchor', 12, -37),
    target('canopy-narrow', '岩缝入口', 'canopy', 'footprints', 37, -31, 'hard', { companion: 'rabbit' }),
    target('canopy-bell', '岩缝中的铃铛', 'canopy', 'toy', 42, -32),
    target('canopy-high-crate', '高处物资箱', 'canopy', 'supply', 40, -48),
    target('canopy-high-perch', '高箱攀爬挂点', 'canopy', 'workpoint', 37, -45, 'hard', { companion: 'monkey' }),
    target('canopy-landing', '物资安全落点', 'canopy', 'anchor', 42, -43),
    target('canopy-depot', '溪谷临时货台', 'canopy', 'supply', 29, -42),
    target('canopy-fork', '溪谷岔路', 'canopy', 'waypoint', 20, -54),
    target('canopy-group-a', '北侧求助小队', 'canopy', 'animal', 26, -49, 'hard', { companion: 'rabbit' }),
    target('canopy-group-b', '南侧求助小队', 'canopy', 'animal', 48, -56, 'hard', { companion: 'monkey' }),
    target('canopy-holding', '安全临时等候点', 'canopy', 'waypoint', 38, -54),
    target('canopy-rock', '挡路的大石头', 'canopy', 'tree', 34, -64, 'hard', { flag: 'canopy-rock-cleared' }),
    target('canopy-rock-anchor', '大石旁侧向锚点', 'canopy', 'anchor', 29, -61),
    target('canopy-detour', '石头旁安全绕行', 'canopy', 'waypoint', 45, -66),
    target('canopy-station', '溪谷救援新站', 'canopy', 'workpoint', 22, -59, 'hard', { flag: 'canopy-station-lit' }),
    target('canopy-light', '新站第一盏灯', 'canopy', 'light', 26, -62),
    target('canopy-slope', '通往冷泉的缓坡', 'canopy', 'waypoint', 13, -70),
    target('canopy-slope-anchor', '缓坡坚实工作位', 'canopy', 'anchor', 7, -69),
    target('cove-entry', '冷泉湾入口', 'cove', 'waypoint', 0, -70),
    target('cove-cooler', '岸边的温控箱', 'cove', 'supply', 0, -85),
    target('cove-bridge', '冷泉断桥', 'cove', 'bridge', 1, -76, 'hard', { flag: 'cove-bridge-fixed' }),
    target('cove-bridge-anchor', '断桥承重锚点', 'cove', 'anchor', -5, -73),
    target('cove-bridge-near', '近岸固定销', 'cove', 'anchor', -2, -73),
    target('cove-bridge-far', '远岸固定销', 'cove', 'anchor', 3, -81),
    target('cove-detour', '冷泉桥边安全便道', 'cove', 'waypoint', -13, -81),
    target('cove-penguin', '桥另一头的企鹅', 'cove', 'animal', 9, -88, 'hard', { companion: 'penguin' }),
    target('cove-shore', '浅湾安全停车岸', 'cove', 'waypoint', 17, -89),
    target('cove-float-rope', '浅水浮绳工作点', 'cove', 'workpoint', 20, -97, 'hard', { companion: 'penguin' }),
    target('cove-platform-a', '一号浮台接驳岸', 'cove', 'platform', 20, -91, 'hard', { flag: 'cove-platform-a-linked' }),
    target('cove-platform-b', '二号浮台接驳岸', 'cove', 'platform', 20, -103, 'hard', { flag: 'cove-platform-b-linked' }),
    target('cove-shallow-sign', '浅水边界标记', 'cove', 'waypoint', 18, -100),
    target('cove-toy', '漂来的小船玩具', 'cove', 'toy', 20, -101),
    target('cove-rabbit-group', '岸边兔子乘客', 'cove', 'animal', 8, -99, 'hard', { companion: 'rabbit' }),
    target('cove-cold-group', '湾口企鹅乘客', 'cove', 'animal', 10, -94, 'hard', { companion: 'penguin' }),
    target('cove-depot', '冷泉湾接待站', 'cove', 'supply', 0, -98),
    target('cove-light', '湾口引路灯', 'cove', 'light', -4, -94),
    target('beacon-entry', '星灯山岗入口', 'beacon', 'waypoint', -10, -105),
    target('beacon-slope', '山岗回转坡道', 'beacon', 'waypoint', -23, -109),
    target('beacon-anchor', '山岗硬地锚点', 'beacon', 'anchor', -28, -112),
    target('beacon-supplies', '山岗维修物资', 'beacon', 'cart', -24, -116),
    target('beacon-narrow', '山岗脚印小径', 'beacon', 'footprints', -18, -113, 'hard', { companion: 'rabbit' }),
    target('beacon-perch', '信号塔攀爬工作位', 'beacon', 'workpoint', -15, -122, 'hard', { companion: 'monkey' }),
    target('beacon-power', '信号塔配电箱', 'beacon', 'workpoint', -8, -120),
    target('beacon-tower', '星灯信号塔', 'beacon', 'beacon', -12, -118, 'hard', { flag: 'beacon-restored' }),
    target('beacon-photo', '山岗纪念合影', 'beacon', 'decor', -10, -127),
    ...LIFE_TARGETS.map(item => ({ ...item, region: item.region as V4Region, kind: item.kind as V4TargetKind })),
];
export function getV4Target(id: string): WorldV4Target | undefined { return WORLD_V4_TARGETS.find(t => t.id === id); }
const s = (id: string, targetId: string, label: string, verb = 'inspect', more: Partial<V4Step> = {}): V4Step => ({ id, targetId, label, verb, radius: 4.2, driving: false, ...more });
const walk = (id: string, targetId: string, label: string): V4Step => s(id, targetId, label, 'arrive', { driving: undefined });
const buddy = (id: string, targetId: string, label: string, companion: V4Pet, more: Partial<V4Step> = {}): V4Step => s(id, targetId, label, 'companion', { companion, ...more });
const attach = (id: string, targetId: string, label: string): V4Step => s(id, targetId, label, 'attach', { rope: 'unattached', ropeTargetId: targetId });
const pull = (id: string, targetId: string, label: string, ropeTargetId: string): V4Step => s(id, targetId, label, 'pull', { radius: 2.4, rope: 'slack', ropeTargetId, minGrip: 1 });
const secure = (id: string, targetId: string, label: string, effects: string[] = []): V4Step => s(id, targetId, label, 'secure', { radius: 8, rope: 'loadlocked', effects });
const load = (id: string, targetId: string, label: string, cooling = false): V4Step => s(id, targetId, label, 'load', { cooling });
const unload = (id: string, targetId: string, label: string, effects: string[] = []): V4Step => s(id, targetId, label, 'unload', { effects });
const story = (number: number, title: string, region: V4Region, designMinutes: number, coins: number, parts: number, description: string, steps: V4Step[]): V4MissionDefinition => ({ id: `story-${String(number).padStart(2, '0')}`, number, title, region, designMinutes, coins, parts, description, steps });
export const WORLD_V4_STORY: V4MissionDefinition[] = [
    story(1, '翻倒的园艺车', 'camp', 5, 100, 12, '风暴过后，第一位小伙伴正在园艺车旁等你。先安全停靠，再把它送到新家。', [
        walk('approach', 'camp-cart', '沿营地道路找到翻倒的园艺车'),
        attach('hook', 'camp-cart', '停车，把绞盘挂上园艺车'),
        pull('pull', 'camp-cart-anchor', '驶向硬地工作位后拉正园艺车', 'camp-cart'),
        secure('secure', 'camp-cart', '放下支脚，确认园艺车不会再次翻倒', ['garden-cart-secured']),
        load('rabbit', 'camp-rabbit', '接小兔上车'),
        unload('home', 'camp-rabbit-home', '把小兔送到免费草窝', ['rabbit-home-ready', 'basic-winch', 'basic-tyres', 'basic-cabin']),
    ]),
    story(2, '倒木后的呼救', 'forest', 7, 140, 17, '道路被倒木拦住。可以侧向拉开，也能找旁路先救猴子。', [
        walk('entry', 'forest-entry', '进入风铃林地，寻找呼救声'),
        { ...attach('hook', 'forest-log', '停车，在倒木上挂绳'), alternatives: [{ targetId: 'forest-detour', label: '沿可见旁路先救猴子，暂时保留倒木', verb: 'arrive', effects: ['forest-detour-traversed'], nextStepId: 'monkey' }] },
        pull('pull', 'forest-log-anchor', '换到侧向硬地，缓慢移开倒木', 'forest-log'),
        secure('clear', 'forest-log', '固定倒木，开放林间通道', ['forest-log-cleared']),
        load('monkey', 'forest-monkey', '接上倒木后的小猴'),
        unload('home', 'camp-monkey-home', '送小猴回免费树屋', ['monkey-home-ready']),
    ]),
    story(3, '风铃小桥', 'forest', 4, 80, 10, '车和猴子各做一半：高处挂好绳，地面插好销。', [
        walk('bridge', 'forest-bridge', '检查风铃桥断开的连接'),
        buddy('perch', 'forest-bridge-perch', '请小猴爬上挂钩工作位', 'monkey', { effects: ['forest-high-hook'] }),
        s('pin', 'forest-bridge-pin', '在近岸插入桥板固定销', 'fix', { requiresFlags: ['forest-high-hook'], effects: ['forest-bridge-fixed'] }),
        walk('cross', 'forest-supply-station', '沿修好的桥驶向补给点'),
        s('restore', 'forest-supply-station', '登记营地补给路线', 'repair', { effects: ['supply-network'] }),
    ]),
    story(4, '泥印里的小推车', 'forest', 6, 120, 14, '泥地会打滑。先看脚印，再利用侧面的坚实地面。', [
        buddy('trail', 'forest-footprints', '让兔子辨认绕开泥坑的脚印', 'rabbit'),
        attach('hook', 'forest-cart', '在泥坑边给小推车挂上绳'),
        pull('pull', 'forest-cart-anchor', '从硬地侧拉小推车', 'forest-cart'),
        secure('fix', 'forest-cart', '放稳车轮并收好绳索', ['forest-cart-rescued']),
        load('cargo', 'forest-cart', '装好找回的工具'),
        unload('deliver', 'forest-supply-station', '把工具送到林间补给点', ['forest-branch-open']),
    ]),
    story(5, '一车两家', 'forest', 6, 120, 14, '车厢坐不下两家时，分两趟也能让每一位乘客安心回家。', [
        load('first', 'forest-rabbit-family', '先接兔子一家，留出安全座位'),
        unload('first-home', 'camp-rabbit-home', '先把兔子一家送回草窝'),
        load('second', 'forest-monkey-family', '返回林地接上猴子一家'),
        unload('second-home', 'camp-monkey-home', '把猴子一家送到树屋', ['family-interactions']),
    ]),
    story(6, '遗落的补给', 'forest', 7, 140, 17, '先带回补给再修近路，或沿已经开放的林间路线运送。', [
        walk('route', 'forest-detour', '找到林间安全旁路'),
        load('supplies', 'forest-supplies', '装上风暴中遗落的补给'),
        unload('deliver', 'forest-supply-station', '把补给交给林间工作站'),
        s('repair', 'forest-bridge-pin', '利用免费维修包加固运输近路', 'repair', { effects: ['forest-supply-restored'] }),
        s('register', 'camp-depot', '回营地登记补给运输线', 'inspect'),
    ]),
    story(7, '小猴的风筝', 'forest', 5, 100, 12, '猴子爬得高，救援车接得稳。一起取回风筝。', [
        s('look', 'forest-kite', '找到缠在树梢的风筝'),
        buddy('climb', 'forest-kite-perch', '让小猴爬到树梢松开绳结', 'monkey', { effects: ['kite-unhooked'] }),
        load('catch', 'forest-kite', '在地面安全接住风筝'),
        unload('gift', 'camp-monkey-home', '把风筝带回树屋', ['wish-monkey-kite']),
    ]),
    story(8, '林间接力', 'forest', 8, 160, 19, '兔子找路、猴子挂绳、车辆运输。需要时可在安全点切换伙伴。', [
        buddy('trail', 'forest-footprints', '让兔子找到接力小径', 'rabbit', { effects: ['forest-relay-trail'] }),
        walk('relay', 'forest-relay', '沿脚印驶到接力路标'),
        buddy('hook', 'forest-bridge-perch', '换上猴子，检查高处运输绳', 'monkey'),
        load('cargo', 'forest-supplies', '装上第一章最后一批补给'),
        unload('deliver', 'camp-depot', '完成林地接力，开放下一阶段成长', ['chapter-forest-complete']),
    ]),
    story(9, '断开的索道架', 'canopy', 7, 140, 17, '先承重，再锁定。不能让绞盘拉着架子就驶离。', [
        walk('entry', 'canopy-entry', '沿溪谷入口进入树冠区域'),
        attach('hook', 'canopy-cable', '挂上断开的索道架'),
        pull('raise', 'canopy-cable-anchor', '在硬地承重抬起索道架', 'canopy-cable'),
        s('pin', 'canopy-cable', '在承重时插入架体保险销', 'fix-near', { rope: 'loadlocked' }),
        secure('secure', 'canopy-cable', '锁好支架并卸下绳索', ['canopy-cable-fixed']),
        walk('depot', 'canopy-depot', '抵达溪谷临时货台'),
    ]),
    story(10, '夹缝里的铃铛', 'canopy', 5, 100, 12, '车辆过不去的小缝，需要兔子的帮助。', [
        buddy('trail', 'canopy-narrow', '请兔子辨认岩缝入口', 'rabbit'),
        buddy('fetch', 'canopy-bell', '让兔子从夹缝取回铃铛', 'rabbit', { effects: ['bell-found'] }),
        load('carry', 'canopy-narrow', '在出口接好兔子和铃铛'),
        unload('gift', 'camp-rabbit-home', '把铃铛挂在兔子家', ['wish-rabbit-bell']),
    ]),
    story(11, '高处的物资箱', 'canopy', 6, 120, 14, '高箱不能直接瞬移到车上。先挂好，再在下方接住。', [
        buddy('hook', 'canopy-high-perch', '请猴子爬高挂好物资绳', 'monkey', { effects: ['high-crate-hooked'] }),
        s('park', 'canopy-landing', '在落点旁安全停车', 'park', { requiresFlags: ['high-crate-hooked'] }),
        s('lower', 'canopy-high-crate', '缓慢把高箱降到落点', 'lower', { requiresFlags: ['high-crate-hooked'] }),
        load('load', 'canopy-landing', '装上已经落稳的物资箱'),
        unload('deliver', 'canopy-depot', '把高处物资送到溪谷货台', ['canopy-high-route']),
    ]),
    story(12, '岔路的求助', 'canopy', 6, 120, 14, '两个方向都有人等待，记住回程的共同路段。', [
        s('choose', 'canopy-fork', '查看两边的求助路标'),
        load('first', 'canopy-group-a', '先接近处北侧求助小队'),
        unload('shelter', 'canopy-holding', '把第一队送到安全等候点'),
        load('second', 'canopy-group-b', '沿岔路接南侧求助小队'),
        unload('deliver', 'canopy-station', '把第二队送到新站'),
        load('return', 'canopy-holding', '返回接第一队'),
        unload('finish', 'canopy-station', '两队都安全抵达', ['two-calls-complete']),
    ]),
    story(13, '一趟带不完', 'canopy', 6, 120, 14, '即使没有升级车厢，也能用临时货台完成分批运输。', [
        load('first', 'canopy-high-crate', '装第一批物资'),
        unload('first-store', 'canopy-depot', '把第一批放到安全货台'),
        load('second', 'forest-supplies', '取第二批补给'),
        unload('second-store', 'canopy-depot', '将第二批也送达货台'),
        s('check', 'canopy-depot', '核对两批物资，完成转运', 'inspect', { effects: ['batch-transport-ready'] }),
    ]),
    story(14, '绕过大石头', 'canopy', 6, 120, 14, '换侧向工作位，或走可见的外侧便道。两位伙伴将能同时出发。', [
        walk('detour', 'canopy-detour', '先走石头外侧安全便道'),
        { ...attach('hook', 'canopy-rock', '停稳后在大石头上挂绳'), alternatives: [{ targetId: 'canopy-detour', label: '沿外侧便道通过，暂时保留大石头', verb: 'arrive', effects: ['canopy-detour-traversed'], nextStepId: 'register' }] },
        pull('pull', 'canopy-rock-anchor', '从侧面硬地缓慢移开石头', 'canopy-rock'),
        secure('secure', 'canopy-rock', '固定石头，开放主路', ['canopy-rock-cleared']),
        s('register', 'canopy-station', '登记双伙伴协作席位', 'repair', { effects: ['two-companion-slots'] }),
    ]),
    story(15, '新站第一盏灯', 'canopy', 6, 120, 14, '兔子找出线缆，猴子把线路接到高处。', [
        buddy('cable', 'canopy-narrow', '让兔子找出备用线缆', 'rabbit', { effects: ['station-cable-found'] }),
        load('carry', 'canopy-depot', '装上灯具与免费安装工具'),
        buddy('climb', 'canopy-high-perch', '让猴子检查高处线路', 'monkey', { effects: ['station-wire-linked'] }),
        s('install', 'canopy-light', '安装新站第一盏灯', 'repair', { requiresFlags: ['station-cable-found', 'station-wire-linked'], effects: ['canopy-station-lit'] }),
        s('switch', 'canopy-station', '接通新站电源', 'activate'),
    ]),
    story(16, '通往冷泉的路', 'canopy', 8, 160, 19, '选择安全缓坡，分段运送物资，不需要等待轮胎升级。', [
        walk('slope', 'canopy-slope-anchor', '查看硬地缓坡路线'),
        load('cargo', 'canopy-depot', '装上冷泉路线的维修物资'),
        walk('turn', 'canopy-slope', '沿宽阔回转位通过缓坡'),
        unload('depot', 'cove-entry', '把第一批物资送到冷泉入口'),
        buddy('trail', 'canopy-narrow', '请兔子确认备用回程路线', 'rabbit'),
        s('sign', 'cove-entry', '安装冷泉引路牌，完成第二章', 'repair', { effects: ['chapter-canopy-complete'] }),
    ]),
    story(17, '岸边的温控箱', 'cove', 5, 100, 12, '温控设备是救援必需品，由任务免费提供。', [
        s('check', 'cove-cooler', '检查岸边完整的温控箱'),
        load('collect', 'cove-cooler', '把免费温控设备装车'),
        s('install', 'camp-garage', '在车库接好基础温控系统', 'repair', { effects: ['basic-cooling'] }),
        s('test', 'camp-loading', '停车测试温控座位', 'inspect', { cooling: true }),
    ]),
    story(18, '断桥另一头的企鹅', 'cove', 9, 180, 22, '承重期间固定两岸，永久锁好桥后才能过桥救企鹅。', [
        attach('hook', 'cove-bridge', '把绞盘挂上断桥承重端'),
        pull('raise', 'cove-bridge-anchor', '在硬地抬起桥板并保持承重', 'cove-bridge'),
        s('near', 'cove-bridge-near', '先插入近岸固定销', 'fix-near', { rope: 'loadlocked', effects: ['cove-pin-near'] }),
        buddy('far', 'cove-bridge-far', '让猴子沿安全便道完成远岸固定', 'monkey', { rope: 'loadlocked', requiresFlags: ['cove-pin-near'], effects: ['cove-pin-far'] }),
        secure('lock', 'cove-bridge', '检查两岸固定并永久锁桥', ['cove-bridge-fixed']),
        load('penguin', 'cove-penguin', '过桥接企鹅进入温控座位', true),
        unload('home', 'camp-penguin-home', '送企鹅到免费浅水家园', ['penguin-home-ready']),
    ]),
    story(19, '第一根浮绳', 'cove', 5, 100, 12, '企鹅只在安全浅水区工作，车辆留在岸上。', [
        s('park', 'cove-shore', '把救援车停在安全岸边', 'park'),
        s('boundary', 'cove-shallow-sign', '检查浅水区安全边界'),
        buddy('rope', 'cove-float-rope', '让企鹅把第一根浮绳送到岸边', 'penguin', { effects: ['cove-float-rope-ready'] }),
        s('secure', 'cove-platform-a', '系好浮绳并检查岸边锚点', 'repair', { effects: ['cove-platform-a-linked'] }),
    ]),
    story(20, '浮台接送', 'cove', 7, 140, 17, '先连近台再连远台，车辆始终停在岸边接送。', [
        buddy('first', 'cove-platform-a', '让企鹅检查一号浮台连接', 'penguin', { requiresFlags: ['cove-platform-a-linked'] }),
        buddy('second', 'cove-platform-b', '沿安全浮绳连接二号浮台', 'penguin', { effects: ['cove-platform-b-linked'] }),
        s('park', 'cove-shore', '返回岸边接驳停车位', 'park'),
        load('passengers', 'cove-cold-group', '接上到岸的企鹅乘客', true),
        unload('deliver', 'camp-penguin-home', '送企鹅乘客回家', ['cove-transport-line']),
    ]),
    story(21, '两种乘客', 'cove', 7, 140, 17, '普通与温控乘客分批接送，基础车厢也能完成。', [
        load('warm', 'cove-rabbit-group', '先接普通座位的兔子乘客'),
        unload('warm-home', 'camp-rabbit-home', '送兔子回家，腾出车厢'),
        s('configure', 'camp-garage', '切换车厢到基础温控座位', 'repair', { cooling: true }),
        load('cold', 'cove-cold-group', '返回浅湾接企鹅乘客', true),
        unload('cold-home', 'camp-penguin-home', '送企鹅回到浅池', ['mixed-passengers-complete']),
    ]),
    story(22, '漂远的小玩具', 'cove', 5, 100, 12, '看清水流方向，从下游的安全浅水点接回玩具。', [
        s('flow', 'cove-shallow-sign', '观察浅水流向与安全岸线'),
        buddy('fetch', 'cove-toy', '让企鹅从安全浅水边取回玩具船', 'penguin'),
        load('carry', 'cove-shore', '在岸边接好企鹅与玩具'),
        unload('gift', 'camp-penguin-home', '把小船放进企鹅浅池', ['wish-penguin-boat']),
    ]),
    story(23, '最后一段上山路', 'beacon', 9, 180, 22, '寻找山岗小径，搬开维修车，分段把设备送上山。', [
        walk('entry', 'beacon-entry', '沿冷泉湾西侧道路前往山岗'),
        buddy('trail', 'beacon-narrow', '请兔子确认山岗安全小径', 'rabbit'),
        attach('hook', 'beacon-supplies', '挂上受困的山岗维修车'),
        pull('pull', 'beacon-anchor', '在硬地把维修车拉回坡道', 'beacon-supplies'),
        secure('secure', 'beacon-supplies', '锁住维修车轮，解除承重'),
        load('cargo', 'beacon-supplies', '装上信号塔维修物资'),
        unload('deliver', 'beacon-power', '把维修物资送到山顶配电箱', ['beacon-supplies-ready']),
    ]),
    story(24, '信号重新亮起', 'beacon', 10, 200, 24, '三位伙伴一路留下的能力，最终汇成山岗上的第一束光。', [
        buddy('cable', 'beacon-narrow', '请兔子找到埋在花丛中的备用线', 'rabbit', { effects: ['beacon-cable-found'] }),
        buddy('upper', 'beacon-perch', '请猴子连接信号塔高处线路', 'monkey', { requiresFlags: ['beacon-cable-found'], effects: ['beacon-upper-linked'] }),
        s('power', 'beacon-power', '连接免费供电设备', 'repair', { requiresFlags: ['beacon-supplies-ready', 'beacon-upper-linked'], effects: ['beacon-powered'] }),
        s('light', 'beacon-tower', '点亮信号塔，重新连通救援地图', 'activate', { requiresFlags: ['beacon-powered'], effects: ['beacon-restored'] }),
        s('photo', 'beacon-photo', '与伙伴合影，留下第一轮救援纪念', 'celebrate', { effects: ['story-complete'] }),
    ]),
];

export const WORLD_V4_TRACKS: Array<{ id: V4TrackId; name: string; category: 'vehicle' | 'habitat'; unlockStory: number; targetId: string }> = [
    { id: 'winch', name: '绞盘', category: 'vehicle', unlockStory: 1, targetId: 'camp-garage' },
    { id: 'tyres', name: '轮胎', category: 'vehicle', unlockStory: 1, targetId: 'camp-garage' },
    { id: 'cabin', name: '车厢', category: 'vehicle', unlockStory: 1, targetId: 'camp-garage' },
    { id: 'rabbit_home', name: '兔子住区', category: 'habitat', unlockStory: 1, targetId: 'camp-rabbit-home' },
    { id: 'monkey_home', name: '猴子住区', category: 'habitat', unlockStory: 2, targetId: 'camp-monkey-home' },
    { id: 'penguin_home', name: '企鹅住区', category: 'habitat', unlockStory: 18, targetId: 'camp-penguin-home' },
];
export const WORLD_V4_TIERS = [
    { toLevel: 2, coins: 60, parts: 8, durationMs: 0 },
    { toLevel: 3, coins: 100, parts: 12, durationMs: 5 * 60_000 },
    { toLevel: 4, coins: 160, parts: 20, durationMs: 20 * 60_000 },
    { toLevel: 5, coins: 240, parts: 30, durationMs: 60 * 60_000 },
    { toLevel: 6, coins: 360, parts: 44, durationMs: 180 * 60_000 },
    { toLevel: 7, coins: 540, parts: 66, durationMs: 360 * 60_000 },
    { toLevel: 8, coins: 800, parts: 96, durationMs: 720 * 60_000 },
    { toLevel: 9, coins: 1200, parts: 144, durationMs: 1080 * 60_000 },
    { toLevel: 10, coins: 1800, parts: 216, durationMs: 1440 * 60_000 },
];
export const WORLD_V4_DECORATIONS = [
    { id: 'sign', name: '林间路牌', coins: 100 }, { id: 'flowers', name: '花盆', coins: 150 },
    { id: 'flags', name: '彩色小旗', coins: 200 }, { id: 'path', name: '石径', coins: 200 },
    { id: 'picnic', name: '野餐垫', coins: 250 }, { id: 'bench', name: '木椅', coins: 300 },
    { id: 'arch', name: '花拱', coins: 300 }, { id: 'windmill', name: '风车', coins: 350 },
    { id: 'fountain', name: '小喷泉', coins: 400 }, { id: 'lamp', name: '夜灯', coins: 450 },
    { id: 'photo', name: '合影台', coins: 500 }, { id: 'garden', name: '景观组合', coins: 600 },
];
export const WORLD_V4_DECOR_SLOTS: Array<{ id: string; name: string; position: V4Point }> = Array.from({ length: 24 }, (_, i) => ({
    id: `decor-${String(i + 1).padStart(2, '0')}`, name: `家园装饰位 ${i + 1}`,
    position: { x: [-27, -22, -17, -12, -7, -2, 3, 8][i % 8], z: [44, 49, 54][Math.floor(i / 8)] },
}));

interface ContractTemplate { id: string; title: string; region: V4Region; unlockStory: number; pets: V4Pet[]; names: string[]; build: (variant: number) => V4Step[] }
const templateDefinitions: ContractTemplate[] = [
    { id: 'fallen-log', title: '林间清障', region: 'forest', unlockStory: 2, pets: [], names: ['侧拉倒木', '硬地回拉', '先巡旁路', '溪谷落石'], build: v => {
        const extra = v === 2 ? [walk('detour', 'forest-detour', '先检查旁路，确认出口安全')] : v === 3 ? [load('tools', 'forest-supply-station', '在工作站领取免费固定工具')] : [walk('approach', v === 1 ? 'forest-cart-anchor' : 'forest-entry', '沿指定硬地路线靠近清障点')];
        const object = v === 1 ? 'forest-cart' : v === 3 ? 'canopy-rock' : 'forest-log'; const anchor = v === 1 ? 'forest-cart-anchor' : v === 3 ? 'canopy-rock-anchor' : 'forest-log-anchor';
        return [...extra, attach('attach', object, '给清障物挂好绳索'), pull('pull', anchor, '换到侧面硬地缓慢牵引', object), secure('secure', object, '放稳清障物后卸下绳索', [v === 1 ? 'forest-cart-rescued' : v === 3 ? 'canopy-rock-cleared' : 'forest-log-cleared']), s('report', v === 3 ? 'canopy-depot' : 'forest-supply-station', '回工作站登记恢复的道路', 'inspect')];
    } },
    { id: 'mud-rescue', title: '泥地拖援', region: 'forest', unlockStory: 4, pets: [], names: ['硬地工作位', '回程接驳', '先取工具', '两段运送'], build: v => [
        ...(v === 2 ? [load('tools', 'camp-depot', '先领取免费防滑垫')] : [walk('route', v === 1 ? 'forest-detour' : 'forest-entry', '查看安全拖援路线')]),
        attach('hook', 'forest-cart', '给泥地小车挂绳'), pull('pull', 'forest-cart-anchor', '驶到泥地边硬地后牵引', 'forest-cart'), secure('safe', 'forest-cart', '支稳车轮再解开绳'),
        load('cargo', 'forest-cart', '把小车上的补给装车'), unload('deliver', v === 3 ? 'canopy-holding' : v === 1 ? 'camp-depot' : 'forest-supply-station', '送到这次委托指定的接驳点'),
        ...(v === 3 ? [load('relay', 'canopy-holding', '在中继点重新安排货物'), unload('final', 'canopy-depot', '完成第二段交接')] : []),
    ] },
    { id: 'bridge-fix', title: '桥梁巡修', region: 'canopy', unlockStory: 9, pets: ['monkey'], names: ['高处先行', '近岸备料', '索道检查', '巡检旁路'], build: v => [
        ...(v === 1 ? [load('tools', 'forest-supply-station', '先领取近岸维修材料')] : v === 3 ? [walk('detour', 'canopy-detour', '先检查桥边旁路')] : []),
        buddy('upper', v === 2 ? 'canopy-high-perch' : 'forest-bridge-perch', '请猴子检查高处连接', 'monkey'),
        s('near', v === 2 ? 'canopy-cable-anchor' : 'forest-bridge-pin', '检查近岸固定点', 'repair'),
        s('body', v === 2 ? 'canopy-cable' : 'forest-bridge', '锁紧桥体安全销', 'repair'),
        walk('cross', v === 1 ? 'canopy-depot' : 'forest-supply-station', '试走本次修复路线'),
    ] },
    { id: 'high-crate', title: '树冠货运', region: 'canopy', unlockStory: 11, pets: ['monkey'], names: ['高挂低接', '树林接驳', '先找落点', '分段归仓'], build: v => [
        ...(v === 2 ? [s('site', 'canopy-landing', '先确认安全落点', 'park')] : []),
        buddy('hook', 'canopy-high-perch', '让猴子给高箱挂绳', 'monkey'),
        s('lower', 'canopy-high-crate', '把物资缓慢降到地面', 'lower'), load('load', 'canopy-landing', '在落点装车'),
        unload('deliver', v === 1 ? 'forest-supply-station' : v === 3 ? 'canopy-holding' : 'canopy-depot', '送到指定货台'),
        ...(v === 3 ? [load('relay', 'canopy-holding', '重新整理第二段货物'), unload('final', 'camp-depot', '把中继货物送到营地')] : []),
    ] },
    { id: 'narrow-route', title: '脚印寻路', region: 'canopy', unlockStory: 10, pets: ['rabbit'], names: ['树下小径', '岩缝出口', '双路标', '返程脚印'], build: v => [
        buddy('trail', v % 2 ? 'canopy-narrow' : 'forest-footprints', '让兔子辨认指定入口的脚印', 'rabbit'),
        walk('junction', v === 2 ? 'canopy-fork' : v === 3 ? 'forest-relay' : 'canopy-entry', '沿安全道路到新的接力点'),
        buddy('return', v % 2 ? 'forest-footprints' : 'canopy-narrow', '请兔子确认另一端的出口', 'rabbit'),
        s('sign', v === 1 ? 'canopy-bell' : v === 2 ? 'forest-relay' : v === 3 ? 'camp-board' : 'canopy-depot', '留下清楚的救援路标', 'repair'),
    ] },
    { id: 'batch-transport', title: '分批接送', region: 'canopy', unlockStory: 13, pets: [], names: ['先兔后猴', '先猴后兔', '货台中转', '安全等候'], build: v => {
        const a = v % 2 ? 'canopy-group-b' : 'canopy-group-a'; const b = v % 2 ? 'canopy-group-a' : 'canopy-group-b';
        const firstHome = v >= 2 ? 'canopy-holding' : v % 2 ? 'camp-monkey-home' : 'camp-rabbit-home';
        return [load('first', a, '接本次第一组乘客'), unload('first-arrive', firstHome, '把第一组送到指定安全点'), load('second', b, '返回接第二组乘客'), unload('second-arrive', 'canopy-station', '送第二组抵达新站'), ...(v >= 2 ? [load('return', 'canopy-holding', '回等候点接第一组'), unload('final', v === 2 ? 'canopy-station' : 'camp-loading', '让所有乘客最终到达')] : [])];
    } },
    { id: 'cooled', title: '温控接送', region: 'cove', unlockStory: 18, pets: [], names: ['湾口接送', '先普通后温控', '安全便道', '换装再出发'], build: v => [
        ...(v === 1 ? [load('normal', 'cove-rabbit-group', '先接普通乘客'), unload('normal-home', 'camp-rabbit-home', '先送普通乘客回家')] : v === 3 ? [s('test', 'camp-garage', '检查温控模块', 'repair', { cooling: true })] : []),
        walk('route', v === 2 ? 'cove-detour' : 'cove-shore', '沿指定安全接驳路线前进'),
        load('cold', v === 0 || v === 2 ? 'cove-penguin' : 'cove-cold-group', '请温控乘客上车', true),
        unload('home', v === 2 ? 'cove-depot' : 'camp-penguin-home', '把乘客送到温控接待点'),
    ] },
    { id: 'float-platform', title: '浅湾浮台', region: 'cove', unlockStory: 20, pets: ['penguin'], names: ['近台先行', '远岸巡线', '南岸接驳', '双台转运'], build: v => [
        s('park', v % 2 ? 'cove-depot' : 'cove-shore', '车辆留在岸上安全停车', 'park'),
        buddy('rope', 'cove-float-rope', '让企鹅送好浅水浮绳', 'penguin'),
        buddy('first', v % 2 ? 'cove-platform-b' : 'cove-platform-a', '检查第一座浮台接点', 'penguin'),
        buddy('second', v % 2 ? 'cove-platform-a' : 'cove-platform-b', '按委托次序检查另一座浮台', 'penguin'),
        s('secure', v >= 2 ? 'cove-platform-b' : 'cove-platform-a', '在岸边固定本次接驳终点', 'repair'),
        ...(v === 3 ? [load('cargo', 'cove-cold-group', '接上浮台送来的乘客', true), unload('finish', 'camp-penguin-home', '完成浮台后的陆路接送')] : []),
    ] },
    { id: 'two-calls', title: '岔路双呼叫', region: 'canopy', unlockStory: 12, pets: [], names: ['北线优先', '南线优先', '林湾接力', '跨区返程'], build: v => {
        const first = ['canopy-group-a', 'canopy-group-b', 'forest-rabbit-family', 'cove-rabbit-group'][v];
        const second = ['canopy-group-b', 'canopy-group-a', 'canopy-group-a', 'forest-monkey-family'][v];
        return [s('routes', 'canopy-fork', '查看两个呼叫的方向'), load('first', first, '先接第一处呼叫'), unload('first-deliver', v >= 2 ? 'camp-loading' : 'canopy-station', '先送第一队到安全点'), load('second', second, '再前往第二处呼叫'), unload('second-deliver', v === 3 ? 'camp-monkey-home' : 'canopy-station', '完成另一处救援')];
    } },
    { id: 'slope-supply', title: '坡道补给', region: 'beacon', unlockStory: 23, pets: [], names: ['缓坡运送', '山岗牵引', '分批上山', '湾口返程'], build: v => {
        const prefix = v === 1 ? [attach('attach', 'beacon-supplies', '先给山岗维修车挂绳'), pull('pull', 'beacon-anchor', '站在硬地拉回维修车', 'beacon-supplies'), secure('secure', 'beacon-supplies', '锁住车轮后解绳')] : [];
        return [...prefix, load('cargo', v === 3 ? 'beacon-supplies' : 'canopy-depot', '装上本次坡道补给'), walk('turn', v === 3 ? 'cove-entry' : 'beacon-slope', '沿安全回转路线行驶'), unload('deliver', v === 3 ? 'cove-depot' : 'beacon-power', '把补给交到指定工作点'), ...(v === 2 ? [load('second', 'canopy-depot', '回货台取第二批'), unload('final', 'beacon-power', '把第二批也送上山')] : [])];
    } },
    { id: 'lost-toy', title: '伙伴寻物', region: 'camp', unlockStory: 22, pets: ['rabbit', 'monkey', 'penguin'], names: ['铃铛回家', '树梢风筝', '浅湾小船', '伙伴接力'], build: v => {
        if (v === 0) return [buddy('trail', 'canopy-narrow', '兔子辨认岩缝脚印', 'rabbit'), buddy('find', 'canopy-bell', '兔子找回铃铛', 'rabbit'), load('load', 'canopy-narrow', '接上兔子和铃铛'), unload('home', 'camp-rabbit-home', '送回兔子小屋')];
        if (v === 1) return [s('spot', 'forest-kite', '找到树梢风筝'), buddy('climb', 'forest-kite-perch', '猴子松开高处绳结', 'monkey'), load('load', 'forest-kite', '在地面接住风筝'), unload('home', 'camp-monkey-home', '送回猴子树屋')];
        if (v === 2) return [s('flow', 'cove-shallow-sign', '观察安全水流'), buddy('find', 'cove-toy', '企鹅在浅水边找回小船', 'penguin'), load('load', 'cove-shore', '在岸边接上小船'), unload('home', 'camp-penguin-home', '送回企鹅浅池')];
        return [buddy('trail', 'forest-footprints', '兔子找到失物脚印', 'rabbit'), buddy('hook', 'canopy-high-perch', '猴子取下高处失物袋', 'monkey'), load('load', 'canopy-landing', '接住失物袋'), unload('home', 'camp-depot', '把大家的失物送回营地')];
    } },
    { id: 'night-patrol', title: '引路灯巡检', region: 'canopy', unlockStory: 24, pets: [], names: ['林地到溪谷', '溪谷到浅湾', '山岗返程', '三地接力'], build: v => {
        const routes = [['forest-night-light', 'canopy-light', 'canopy-station'], ['canopy-light', 'cove-light', 'cove-depot'], ['beacon-power', 'canopy-light', 'camp-board'], ['forest-night-light', 'cove-light', 'beacon-tower']][v];
        return [load('tools', 'camp-depot', '带上免费巡检工具'), ...routes.map((id, i) => s(`lamp-${i}`, id, `检查第${i + 1}处灯光和引路标记`, 'repair')), s('finish', v === 3 ? 'beacon-photo' : 'camp-board', '记录完整巡检路线', 'inspect')];
    } },
];
export const WORLD_V4_CONTRACTS: V4MissionDefinition[] = templateDefinitions.reduce<V4MissionDefinition[]>((all, t) => all.concat(t.names.map((name, variant) => ({
    id: `${t.id}-${variant + 1}`, title: `${t.title} · ${name}`, description: '按本次位置、路径与交接次序完成救援；可分批运输，没有体力或燃料消耗。',
    region: t.id === 'fallen-log' && variant === 3 ? 'canopy' : t.region, steps: t.build(variant), coins: 100, parts: 12, designMinutes: 5,
    unlockStory: t.id === 'fallen-log' && variant === 3 ? 14 : t.unlockStory, requiredPets: t.pets, template: t.id, variant: variant + 1,}))), []);

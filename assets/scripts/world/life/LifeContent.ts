/** V5 life content is data only: the existing three-dimensional world owns presentation. */
export type LifeAnimalId = 'rabbit' | 'monkey' | 'penguin';
export type LifeCareKind = 'feed' | 'clean' | 'play' | 'treat' | 'observe' | 'recheck';
export interface LifeChoice { id: string; label: string; description?: string }
export interface LifeItem {
    id: string; name: string; description: string; targetId: string; price: number;
    requiresPrescription?: LifeAnimalId;
}
export interface LifeBuildingStage { label: string; coins: number; parts: number; materials: Record<string, number> }
export interface LifeBuilding {
    id: string; name: string; description: string; targetId: string; unlockFlag: string;
    stages: LifeBuildingStage[];
}
export interface LifeAnimal {
    id: LifeAnimalId; species: LifeAnimalId; name: string; targetId: string; homeTargetId: string;
    foodItem: string; environment: string; buildingId: string;
}
export type LifeOperation =
    | { type: 'flag'; flag: string; needs?: string[]; inventory?: Record<string, number>; coins?: number; parts?: number }
    | { type: 'rescue'; animalId: LifeAnimalId; destination: string; needs?: string[] }
    | { type: 'diagnose'; animalId: LifeAnimalId }
    | { type: 'buy'; itemId: string; quantity: number; minimumTotal: number }
    | { type: 'build'; buildingId: string; stage: number }
    | { type: 'care'; animalId: LifeAnimalId; kind: LifeCareKind; itemId?: string; minimumCount?: number }
    | { type: 'move'; animalId: LifeAnimalId; destination: string; buildingId: string }
    | { type: 'plant' | 'water' | 'harvest' | 'rest' | 'ledger' | 'celebrate' }
    | { type: 'open'; minimumDays: number }
    | { type: 'staff'; role: 'care' | 'clean' | 'guide' }
    | { type: 'policy' | 'event' };
export interface LifeStep {
    id: string; targetId: string; label: string; verb: string; npc: string; dialogue: string;
    description: string; outcome: string; operation: LifeOperation; choices?: LifeChoice[];
}
export interface LifeChapter {
    id: string; title: string; summary: string; steps: LifeStep[];
    reward: { coins: number; parts: number };
}
export interface LifeSideQuest {
    id: string; title: string; description: string; unlockFlag: string; steps: LifeStep[];
    reward: { coins: number; parts: number };
}

export const LIFE_ITEMS: LifeItem[] = [
    { id: 'medicine', name: '米粒的处方护理包', description: '林医生开具的本次护理包；用于米粒的指定疗程，使用后还要观察和复查。', targetId: 'life-pharmacy', price: 24, requiresPrescription: 'rabbit' },
    { id: 'bedding', name: '清洁垫料包', description: '铺设独立床位，保持干燥；建设隔离床位时使用。', targetId: 'life-pharmacy', price: 10 },
    { id: 'timber', name: '防潮木料', description: '每批一份。照护棚、木桥、树屋和静养步道各自按施工阶段消耗。', targetId: 'life-builder', price: 4 },
    { id: 'fasteners', name: '桥台紧固件', description: '梁叔配好的支架和紧固件，用于固定湿地木桥的桥台。', targetId: 'life-builder', price: 12 },
    { id: 'filter', name: '康复池过滤芯', description: '装进净水座，和分水闸一起让康复浅池形成循环水。', targetId: 'life-builder', price: 18 },
    { id: 'visitor-kit', name: '导览与入口套件', description: '包含入口牌、软围栏和游园须知，开园前安装。', targetId: 'life-builder', price: 16 },
    { id: 'seeds', name: '叶菜种子', description: '在晨露菜畦播种，浇水后随实际照护与建设行动生长。', targetId: 'life-market', price: 5 },
    { id: 'rabbit-feed', name: '兔子专用饲料', description: '给米粒补充食物；成熟的园自产叶菜也能用于本游戏的喂养互动。', targetId: 'life-market', price: 5 },
    { id: 'monkey-feed', name: '猴子配方饲料', description: '栗子的专用食物，不和另外两位伙伴共用。', targetId: 'life-market', price: 6 },
    { id: 'penguin-feed', name: '企鹅专用饲料', description: '豆包的专用食物；先安顿在合适水岸，再进行日常照护。', targetId: 'life-market', price: 6 },
    { id: 'water', name: '清水补给', description: '用于菜畦浇水和清洁。农场蓄水桶每日可免费补充一次。', targetId: 'life-market', price: 2 },
    { id: 'vegetables', name: '晨露叶菜', description: '菜畦收获物。可给米粒喂食或在经营小屋出售；不在商店直接购买。', targetId: 'life-garden', price: 0 },
];

export const LIFE_BUILDINGS: LifeBuilding[] = [
    { id: 'ward', name: '安静隔离床位', description: '独立观察、清洁垫料与记录夹，米粒的第一间临时小屋。', targetId: 'life-ward', unlockFlag: 'charter', stages: [
        { label: '清理床位并铺好垫料', coins: 4, parts: 1, materials: { bedding: 1 } },
    ] },
    { id: 'warmhouse', name: '暖芽照护棚', description: '从地台到遮雨顶，给养育区留一处干燥、安静的地方。', targetId: 'life-warmhouse', unlockFlag: 'rabbit-treated', stages: [
        { label: '固定防潮地台', coins: 6, parts: 1, materials: { timber: 2 } },
        { label: '装好遮雨顶和通风窗', coins: 8, parts: 1, materials: { timber: 2 } },
    ] },
    { id: 'bridge', name: '湿地木桥', description: '先固定两岸桥台，再铺板验收，完成后连通湿地救援路。', targetId: 'life-bridge', unlockFlag: 'forest-surveyed', stages: [
        { label: '固定两岸桥台', coins: 6, parts: 2, materials: { timber: 2, fasteners: 1 } },
        { label: '铺桥板并完成承重检查', coins: 8, parts: 2, materials: { timber: 2 } },
    ] },
    { id: 'pool', name: '芦苇康复浅池', description: '浅岸、循环水与遮阴空间，豆包可以自己选择上岸和入水。', targetId: 'life-pool', unlockFlag: 'sluice-opened', stages: [
        { label: '铺设浅岸和净水底座', coins: 8, parts: 3, materials: {} },
        { label: '安装过滤芯并接通循环水', coins: 8, parts: 2, materials: { filter: 1 } },
    ] },
    { id: 'treehouse', name: '栗子的攀爬树屋', description: '低台、吊桥和躲藏处，让栗子有足够的攀爬与探索空间。', targetId: 'life-orchard', unlockFlag: 'monkey-rescued', stages: [
        { label: '固定低台与主支架', coins: 6, parts: 2, materials: { timber: 2 } },
        { label: '装好攀爬绳与遮阴屋', coins: 8, parts: 2, materials: { timber: 2 } },
    ] },
    { id: 'quiet-path', name: '静养步道', description: '把观察距离、树荫和安静入口留给动物，游客从另一侧观看。', targetId: 'life-quiet', unlockFlag: 'quiet-surveyed', stages: [
        { label: '划出缓冲带并固定软围栏', coins: 4, parts: 1, materials: { timber: 1 } },
        { label: '铺好静音步道并安装提示牌', coins: 6, parts: 1, materials: { timber: 1 } },
    ] },
    { id: 'visitor-gate', name: '归园游客入口', description: '有导览、有休息区的小规模入口，园长可以亲自安排当天接待。', targetId: 'life-gate', unlockFlag: 'staff-hired', stages: [
        { label: '安装入口、导览牌与软围栏', coins: 6, parts: 2, materials: { 'visitor-kit': 1 } },
    ] },
];

export const LIFE_ANIMALS: LifeAnimal[] = [
    { id: 'rabbit', species: 'rabbit', name: '米粒', targetId: 'life-rabbit', homeTargetId: 'life-home', foodItem: 'rabbit-feed', environment: '干燥垫料、遮雨棚和安静草坪；访客过近时需要退避空间。', buildingId: 'warmhouse' },
    { id: 'monkey', species: 'monkey', name: '栗子', targetId: 'life-monkey', homeTargetId: 'life-orchard', foodItem: 'monkey-feed', environment: '低台、攀爬结构和遮阴树屋；一起寻找藏食比一直站在平地更开心。', buildingId: 'treehouse' },
    { id: 'penguin', species: 'penguin', name: '豆包', targetId: 'life-penguin', homeTargetId: 'life-pool', foodItem: 'penguin-feed', environment: '带浅岸的清洁康复池、遮阴和水质维护；照护不需要把它关在普通草地圈舍。', buildingId: 'pool' },
];

const s = (id: string, targetId: string, label: string, verb: string, npc: string, dialogue: string, description: string, outcome: string, operation: LifeOperation, choices?: LifeChoice[]): LifeStep =>
    ({ id, targetId, label, verb, npc, dialogue, description, outcome, operation, ...(choices ? { choices } : {}) });
const c = (id: string, title: string, summary: string, steps: LifeStep[]): LifeChapter => ({ id, title, summary, steps, reward: { coins: 18, parts: 3 } });

/** 17 finite chapters / 51 different, causally connected checkpoints. */
export const LIFE_CHAPTERS: LifeChapter[] = [
    c('key', '01 · 新园长，先别关门', '钥匙还没捂热，门外就多了一位小住客。周伯来不及交代完的第一件事，由你接着做。', [
        s('life-01-handbook', 'life-arrival', '接过周伯的旧钥匙', '接过钥匙', '周伯', '钥匙有点卡，转半圈再抬一下。手册慢慢看——门外那只小兔，可等不了咱们把话说完。', '先领接园物资，再去雨棚下看看。', '周伯把钥匙和接园物资交给你：80金币、12零件、三种饲料与清水。', { type: 'flag', flag: 'charter', coins: 80, parts: 12, inventory: { 'rabbit-feed': 2, 'monkey-feed': 2, 'penguin-feed': 2, water: 3 } }),
        s('life-02-rabbit', 'life-rabbit', '带雨棚下的米粒看医生', '抱起米粒', '园长', '这么小，缩起来像一粒米。就叫你米粒吧？走，咱俩刚认识，先一起认认去诊所的路。', '把米粒带到青禾小镇的诊疗室。', '米粒到了林医生的诊疗室。接园第一天，你记住了第一个名字。', { type: 'rescue', animalId: 'rabbit', destination: 'life-clinic', needs: ['charter'] }),
        s('life-03-diagnose', 'life-clinic', '陪林医生检查米粒', '记下医嘱', '林医生', '你抱得比它还僵。先松口气，我来检查。药包按记录用，食欲和窝里的情况也得记，复查时我要看。', '取得本次处方，记住后续的护理和复查。', '米粒有了自己的病例与处方。药房认识药包，往后你要认识它每天的变化。', { type: 'diagnose', animalId: 'rabbit' }),
    ]),
    c('medicine', '02 · 这把钥匙，能记账', '唐掌柜认出了旧钥匙，却先问小兔叫什么。一本旧账里，多了属于你和米粒的第一页。', [
        s('life-04-buy-medicine', 'life-pharmacy', '去唐掌柜那里取护理包', '买好护理包', '唐掌柜', '周伯那把钥匙？看来真换园长了。小兔叫什么？米粒……好，名字记上，药包拿稳。手头紧就记账，别硬撑。', '凭处方买护理包；资金紧张时可向掌柜申请一次紧急记账。', '米粒的护理包放进背包。药房账上，多了一位有名字的小住客。', { type: 'buy', itemId: 'medicine', quantity: 1, minimumTotal: 1 }),
        s('life-05-bedding', 'life-pharmacy', '给米粒选干燥的垫料', '选好垫料', '唐掌柜', '别只盯着药包。它睡在哪儿？——我就知道你还没顾上。带包垫料，回去先给它铺张干净的床。', '买一包垫料，带回育幼园整理床位。', '垫料买好了。唐掌柜临出门还追问了一句：床铺好了吗？', { type: 'buy', itemId: 'bedding', quantity: 1, minimumTotal: 1 }),
        s('life-06-ward', 'life-ward', '和小岚一起腾出床位', '铺好小床', '小岚', '你是新园长？那咱们先别客套。这边我扫好了，你铺垫料，靠窗最安静的地方留给米粒。', '清理独立床位，铺好垫料。', '育幼园腾出了第一张小床。小岚没说要留下，却已经开始帮忙。', { type: 'build', buildingId: 'ward', stage: 1 }),
    ]),
    c('first-night', '03 · 你走了，它还等吗', '床铺好了，米粒却迟迟不肯吃。先别忙着打勾离开，这次照护还差一个让它安心的结尾。', [
        s('life-07-settle', 'life-ward', '让米粒住进整理好的床位', '安顿米粒', '园长', '窗边的位置给你。这里暂时小了点，等我把棚修好，再带你搬家。不是说着哄你的。', '把米粒从诊疗室安顿到隔离床位。', '米粒住进了窗边的小床。你答应过它，要准备一处长期的家。', { type: 'move', animalId: 'rabbit', destination: 'life-ward', buildingId: 'ward' }),
        s('life-08-treat', 'life-ward', '按记录完成这次护理', '使用护理包', '林医生', '先核对名字，再照记录做。它不肯马上精神起来，你也别着急加一次。照顾病号，耐心也算本事。', '使用本次护理包，然后进入观察阶段。', '本次护理完成，护理包已使用。接下来要看的，是米粒自己的变化。', { type: 'care', animalId: 'rabbit', kind: 'treat' }),
        s('life-09-observe', 'life-ward', '安静观察米粒的食盆', '坐一会，记下来', '园长', '我一站起来，你就不吃了？好，不走。你慢慢吃，我把今天这件小事记下来。', '观察食盆和活动情况，留好复查记录。', '观察记录里写下：米粒开始进食。手册上第一个让你舍不得合上的小进展。', { type: 'care', animalId: 'rabbit', kind: 'observe' }),
    ]),
    c('roof', '04 · 最矮的验收员', '梁叔负责看梁柱，米粒负责看你的脚步。照护棚朝哪边开门，第一次由你决定。', [
        s('life-10-timber', 'life-builder', '向梁叔买棚和桥的木料', '买八份木料', '梁叔', '新园长第一单就修屋顶？行，没把钱全花在大门脸上。八份木料，棚用四份，桥用四份，别一高兴全锯了。', '买齐八份木料，分别留给照护棚和湿地木桥。', '八份防潮木料入库：四份修棚，四份修桥。梁叔把用量交代得明明白白。', { type: 'buy', itemId: 'timber', quantity: 8, minimumTotal: 8 }),
        s('life-11-floor', 'life-warmhouse', '决定照护棚朝哪边开门', '定方向，搭地台', '梁叔', '朝草坪，安静；朝照护台，你来回方便。都能住，别问我哪个更像园长——这回听你的。', '选择朝向，再用两份木料固定地台。', '照护棚的朝向和地台已定。以后每次走过，都看得见自己的决定。', { type: 'build', buildingId: 'warmhouse', stage: 1 }, [
            { id: 'sheltered', label: '背风安静', description: '把棚朝向安静草坪。' }, { id: 'near-care', label: '靠近照护台', description: '把出入口朝向日常照护路线。' },
        ]),
        s('life-12-roof', 'life-warmhouse', '把答应米粒的屋顶装好', '装顶，开通风窗', '梁叔', '先试试窗能不能开，再看顶牢不牢。漂亮留到最后验，住得舒服得排第一。行，去请你那位小住客吧。', '完成棚顶和通风窗，准备长期住处。', '暖芽照护棚竣工。答应米粒的屋顶，已经不是一句空话。', { type: 'build', buildingId: 'warmhouse', stage: 2 }),
    ]),
    c('recovery', '05 · 出院证，和一顿饭', '病例终于合上了。那位躲在雨棚下的小住客，要搬进你亲手准备的家。', [
        s('life-13-recheck', 'life-clinic', '拿着观察记录请医生复查', '请医生复查', '林医生', '这条“站起来它就停嘴”，记得比我还细。恢复得不错，能搬家了。以后是它的园长，不用天天当它的病号家属。', '带齐护理和观察记录，确认米粒恢复。', '米粒的病例结案。它可以离开隔离床位，去住你准备的新家。', { type: 'care', animalId: 'rabbit', kind: 'recheck' }),
        s('life-14-home', 'life-home', '打开米粒新家的小门', '打开小门', '园长', '门开着，你自己进去看看。不喜欢也别客气——棚是我修的，日子可是你住。', '让米粒搬进有照护棚的活动草坪。', '米粒入住长期家园。你终于兑现了窗边小床旁的承诺。', { type: 'move', animalId: 'rabbit', destination: 'life-home', buildingId: 'warmhouse' }),
        s('life-15-feed', 'life-home', '准备米粒出院后的第一顿饭', '放好食盆', '小岚', '头几次它只认食盆，现在开始认人了。你走慢一点，让它自己靠近。放心，这回不用你签出院单。', '用米粒自己的食物喂养，继续积累信任和成长。', '米粒吃上了新家的第一顿饭。养育从病历之外，正式开始。', { type: 'care', animalId: 'rabbit', kind: 'feed' }),
    ]),
    c('forest', '06 · 空箱子旁的脚印', '旧巡护站出了点怪事：箱子是空的，脚印却在旁边绕圈。栗子和那枚失踪的铃铛，都与这里有关。', [
        s('life-16-scout', 'life-monkey', '查看旧站空箱旁的脚印', '蹲下来查脚印', '小岚', '空箱子怎么会有新脚印？还有周伯总念叨的铃铛。先别追，绕着倒木看看——栗子可能一直没走远。', '检查倒木与脚印，找出安全通路。', '你找到林地通路，也记下了旧站与铃铛的线索。湿地桥可以开始修了。', { type: 'flag', flag: 'forest-surveyed' }),
        s('life-17-monkey', 'life-monkey', '给栗子留一条绕开的路', '让开安全出口', '园长', '运输箱先放旁边，我不追你。看，这边能绕过去。你挑舒服的路，我跟着就是。', '引导栗子从安全通道脱困，回育幼园临时安顿。', '栗子来到育幼园。它需要的第一件事，是一条不被追赶的路。', { type: 'rescue', animalId: 'monkey', destination: 'life-home', needs: ['forest-surveyed'] }),
        s('life-18-monkey-feed', 'life-home', '给新来的栗子准备晚饭', '递上合适的食物', '林医生', '药包收起来，它这次用不上。先吃饭，再留点攀爬的地方。栗子和米粒，可不是换个名字的同一份病例。', '给栗子喂它自己的配方饲料。', '栗子吃过了饭。临时草坪能安顿它，长期住处还得另想办法。', { type: 'care', animalId: 'monkey', kind: 'feed' }),
    ]),
    c('bridge', '07 · 地图上的虚线', '旧地图把这里画成一条虚线。买齐配件、固定桥台，再把它变成每天都能走的路。', [
        s('life-19-fasteners', 'life-builder', '补上木桥缺的那套固定件', '买桥台配件', '梁叔', '想过河了？木板可不能自己飘成桥。把这套紧固件带上，我去扶桥台，你去把旧地图那条虚线变实。', '买好紧固件，带上预留的木料去湿地。', '紧固件备齐。旧地图上的那条虚线，就等你把它接起来。', { type: 'buy', itemId: 'fasteners', quantity: 1, minimumTotal: 1 }),
        s('life-20-bridge-base', 'life-bridge', '和梁叔固定两岸桥台', '对准横梁，固定', '梁叔', '别往水面看，看我手上这道线。横梁先稳住。对，就这么来——桥不是一口气修成的。', '先固定两岸支撑，用掉紧固件和两份木料。', '木桥有了两岸支撑。半成品留在河上，下一步再铺桥面。', { type: 'build', buildingId: 'bridge', stage: 1 }),
        s('life-21-bridge-deck', 'life-bridge', '铺上最后几块桥板', '铺板，检查通路', '小岚', '周伯以前到这里总说“等修好了”。今天咱们可以把那个“等”字划掉了。走，去看看水声从哪来。', '铺好桥板并检查通路，打开跨渠捷径。', '木桥通了。从前要绕的远路，现在成了园子里每天能走的路。', { type: 'build', buildingId: 'bridge', stage: 2 }),
    ]),
    c('wetland', '08 · 豆包不肯走', '围网打开了，豆包却还在犹豫。你得先看明白它缺的是哪一条退路，再替它准备水岸。', [
        s('life-22-penguin', 'life-penguin', '打开豆包旁边的围网出口', '打开出口，退半步', '小岚', '门开了，它怎么还不走？……我们站住出口了。退半步，别催。豆包，你先挑路。', '打开安全出口，给豆包留下退路。', '豆包脱离围网，建立了个体档案。你记住了：救它，也得给它选择。', { type: 'rescue', animalId: 'penguin', destination: 'life-penguin', needs: ['bridge-complete'] }),
        s('life-23-sluice', 'life-sluice', '把卡住的康复支渠疏通', '清杂物，开水闸', '梁叔', '豆包等着用水，咱们也不能一股脑全放。先把杂物清了，再开这道闸，水就能进浅池。', '疏通支渠，准备康复池的水源。', '水闸恢复，康复支渠接通。豆包的新家有了第一项条件。', { type: 'flag', flag: 'sluice-opened', needs: ['penguin-rescued'] }),
        s('life-24-pool-base', 'life-pool', '给康复池留出缓坡浅岸', '铺好浅岸', '林医生', '图纸先放低一点，想想豆包怎么走。它要能下水，也要能自己爬回来。出口，得比好看更早想。', '铺设浅岸和净水底座，留出自由上下水的路线。', '浅岸和净水底座完成。豆包的新家从一条能自己走的退路开始。', { type: 'build', buildingId: 'pool', stage: 1 }),
    ]),
    c('water-home', '09 · 新家，得它点头', '池子修好只是第一步。让豆包自己决定什么时候下水，你才知道这处新家是否合它心意。', [
        s('life-25-filter', 'life-builder', '向梁叔买康复池过滤芯', '买好过滤芯', '梁叔', '我猜你今天还得来。底座有了，芯装上才算一套。往后路过顺手看看水岸，别等开园才想起它。', '买一只过滤芯，带回浅池现场安装。', '过滤芯放进背包。让水干净地循环起来，还差最后一次施工。', { type: 'buy', itemId: 'filter', quantity: 1, minimumTotal: 1 }),
        s('life-26-filter-install', 'life-pool', '接好浅池的循环水', '装芯，检查水流', '园长', '总算接上了。豆包，先别给我面子，哪儿不舒服，你就用自己的办法告诉我。', '装入过滤芯，完成康复池施工。', '康复浅池完工。水岸已经准备好，下一步请真正的住客来验收。', { type: 'build', buildingId: 'pool', stage: 2 }),
        s('life-27-penguin-home', 'life-pool', '把新水岸交给豆包', '留出入口，等它来', '小岚', '我们费半天劲，它倒不急。也好，它终于有地方慢慢挑了。以后这片水岸归豆包，我们负责照顾。', '让豆包搬入适合它的康复浅池。', '豆包住进自己的水岸，舒适与信任增加。草坪、树屋和水池，各有各的主人。', { type: 'move', animalId: 'penguin', destination: 'life-pool', buildingId: 'pool' }),
    ]),
    c('farm', '10 · 第一茬，不许吹牛', '阿禾听说你要种菜，先递来一小包种子。说得再热闹，也得从亲手播种、浇水开始。', [
        s('life-28-seeds', 'life-market', '去阿禾的种子铺挑种子', '买第一包种子', '种子铺阿禾', '你说要养一园子的动物，先别吹种一大片。第一包给你，一小畦就行。收成拿回来，我一看就知道你浇没浇水。', '买一包叶菜种子，去晨露菜畦动手。', '阿禾递来第一包种子，还记下了验收第一茬的约定。', { type: 'buy', itemId: 'seeds', quantity: 1, minimumTotal: 1 }),
        s('life-29-plant', 'life-garden', '给米粒种下第一畦叶菜', '翻土，播种', '园长', '药是买的，棚是修的，这回饭也想自己种一点。米粒还不知道，它已经预订了第一份。', '把种子播进整理好的菜畦。', '第一畦播好了。米粒的下一顿饭，开始从这片土里长出来。', { type: 'plant' }),
        s('life-30-water', 'life-garden', '给刚播好的菜畦浇水', '慢慢浇透', '小岚', '你盯着它，它也不会不好意思地快点长。浇好水，咱们去修树屋，回来再看。', '用一份清水浇透菜畦，之后照护和建设会推动生长。', '菜畦已经浇水。再完成三次有效生活行动，就能回来收第一茬。', { type: 'water' }),
    ]),
    c('treehouse', '11 · 栗子的楼上邻居', '栗子在平地住得不踏实。树屋得有能爬的低台、能躲的阴影，还得留给它一点自己的秘密。', [
        s('life-31-more-timber', 'life-builder', '买齐栗子树屋的木料', '补六份木料', '梁叔', '这回轮到栗子了？四份搭树屋，两份留着修安静步道。你看，开始知道给后面的事留材料了。', '再补六份木料，提前买过的部分会核对记录。', '树屋与静养步道的木料备齐。栗子不用一直住在临时草坪了。', { type: 'buy', itemId: 'timber', quantity: 6, minimumTotal: 14 }),
        s('life-32-tree-base', 'life-orchard', '先搭栗子能自己上去的低台', '固定低台支架', '园长', '一上来搭到最高，我倒是省地方，栗子可怎么上去？先从低台来，一层一层把路接好。', '用两份木料固定第一层攀爬平台。', '栗子的低台建好了。它能自己选择往上探索，而不只在地上等投喂。', { type: 'build', buildingId: 'treehouse', stage: 1 }),
        s('life-33-tree-finish', 'life-orchard', '给树屋加上攀爬绳和阴影', '完成栗子的树屋', '小岚', '门别堵，让它自己挑位置。它要藏点小东西，就给它留个角落。对了，旧站那枚铃铛，你还记得吗？', '完成树屋，栗子会从临时草坪搬入长期住处。', '栗子搬进树屋，成长与舒适增加。旧铃铛的故事，也可以接着找了。', { type: 'build', buildingId: 'treehouse', stage: 2 }),
    ]),
    c('growing', '12 · 第一位食客，没付钱', '你种下的菜终于能摘了。米粒不懂夸人，栗子也不会写好评，但它们会用自己的方式回应。', [
        s('life-34-harvest', 'life-garden', '请阿禾看看第一茬叶菜', '摘下第一茬', '种子铺阿禾', '行，没白浇水。三份叶菜，下一轮种子也留好了。你第一次来时说得多热闹，今天这筐才算数。', '收三份叶菜，留一份种子给下一轮。', '第一茬收好了：三份叶菜、一份种子。阿禾的验收，过关。', { type: 'harvest' }),
        s('life-35-own-food', 'life-home', '让米粒尝尝你种的菜', '请第一位食客吃饭', '园长', '米粒，尝尝。种的时候我都想好怎么夸了，真端到你面前，倒只想问一句：还吃得惯吗？', '用一份自产叶菜喂米粒，留下新的成长记录。', '第一份自产叶菜被米粒吃掉了。这位食客没有付钱，你却很高兴。', { type: 'care', animalId: 'rabbit', kind: 'feed', itemId: 'vegetables', minimumCount: 2 }),
        s('life-36-play', 'life-orchard', '陪栗子找树屋里的藏食', '一起找藏食', '小岚', '你藏得也太明显了。别小看它，让它自己找。等哪天轮到它藏东西，你恐怕还没它找得快。', '在新树屋陪栗子探索，增加信任和成长。', '栗子熟悉了树屋。你们的相处，开始有吃饭以外的乐趣。', { type: 'care', animalId: 'monkey', kind: 'play' }),
    ]),
    c('team', '13 · 应聘的人先面试你', '小岚愿意留下，却先问你忙不过来时怎么办。把责任交给别人，也要把工作、物资和报酬说清。', [
        s('life-37-staff', 'life-staff', '和小岚商量留下来的工作', '认真分一次工', '小岚', '先说好，不能什么都一句“帮个忙”。照护、清洁、导览，你最缺哪一项？我负责了，你也得把物资备好。', '付8金币安排岗位；之后可以调整。', '小岚正式加入园区。今天起，有一个人和你一起对这里负责。', { type: 'staff', role: 'care' }, [
            { id: 'care', label: '照护动物', description: '新的一天按库存协助喂养。' }, { id: 'clean', label: '维护清洁', description: '新的一天协助保持圈舍清洁。' }, { id: 'guide', label: '接待游客', description: '当天开园增加导览收入。' },
        ]),
        s('life-38-gate-kit', 'life-builder', '为第一批来客准备入口', '买入口套件', '梁叔', '大牌子我也会做，可来客先得有路走、有地方歇。把软围栏和导览牌带上，门面慢慢讲究。', '买入口套件，准备游客路线。', '入口套件备齐。动物有了家，接下来要学着好好迎接客人。', { type: 'buy', itemId: 'visitor-kit', quantity: 1, minimumTotal: 1 }),
        s('life-39-gate', 'life-gate', '把游客谷的入口布置好', '装入口和导览牌', '园长', '牌子挂上了。写什么好？——先写“欢迎做客”。这样也提醒我，这里先是它们的家。', '安装入口套件，完成开园设施。', '归园游客入口建成。第一批来客，即将从这里认识你的园子。', { type: 'build', buildingId: 'visitor-gate', stage: 1 }),
    ]),
    c('visitors', '14 · 开门第一天，就被问住', '第一批游客来了。孩子问的问题不在导览词里，唐掌柜也想看看那位曾经的小病号。', [
        s('life-40-policy', 'life-gate', '决定第一天怎样迎客', '安排今天的路线', '小岚', '排队的人比我想的多。慢慢逛，动物轻松；分组讲，来客更明白，收入也多些。园长，今天怎么安排？', '在安静游园与分组导览间选择，接待规模和动物状态会不同。', '今天的游园方式已定。收入、来客和安静的空间，都需要你一起考虑。', { type: 'policy' }, [
            { id: 'quiet', label: '安静游园', description: '来客少一些，给动物更大的安静空间。' }, { id: 'guided', label: '分组导览', description: '收入较高，导览结束后要留意动物状态。' },
        ]),
        s('life-41-open', 'life-gate', '迎接第一批买票的客人', '开门迎客', '唐掌柜', '我买票，不赊账。先带我看看米粒吧——第一次来我店里时，你抱它的手可一直在抖。', '检查住客状态后开园，结算今天的门票与值班成本。', '第一批游客进园，账本有了第一笔营业收入。唐掌柜记得米粒最初的样子。', { type: 'open', minimumDays: 1 }),
        s('life-42-event', 'life-visitors', '回答孩子的第一个难题', '听听他的问题', '小朋友', '我买了票，它为什么还躲着？是不是……它不喜欢我？', '陪孩子安静等候，或请小岚教他读懂动物的行为。', '第一个来访难题解决了。孩子明白：买票是来做客，动物也有不见客的时候。', { type: 'event' }, [
            { id: 'quiet', label: '陪他安静等一会', description: '优先让米粒安心，口碑增长较慢。' }, { id: 'guided', label: '教他读懂小动作', description: '米粒的信任和导览口碑增加更多。' },
        ]),
    ]),
    c('quiet', '15 · 米粒没有给差评', '游客玩得很高兴，米粒却躲回了窝。它不会投诉，你得自己发现哪里需要改变。', [
        s('life-43-quiet-survey', 'life-quiet', '看看米粒为什么退回了窝', '沿退路量一量', '林医生', '游客没提意见，不代表米粒没意见。它只是退回去了。我们顺着这条路看看，哪儿离它太近。', '量出缓冲带，给米粒留一条安静的退路。', '静养步道的选线完成。米粒不会投诉，你仍然听懂了它的意思。', { type: 'flag', flag: 'quiet-surveyed', needs: ['first-opening'] }),
        s('life-44-quiet-base', 'life-quiet', '把游客路线往外让一点', '划出安静缓冲带', '梁叔', '这两步地让出来，拍照少近一点，米粒能自在一点。你定了？行，我就按这条线下桩。', '用一份木料固定软围栏，拉开观察距离。', '缓冲围栏立起来了。园区的一点空间，重新留给了动物。', { type: 'build', buildingId: 'quiet-path', stage: 1 }),
        s('life-45-quiet-finish', 'life-quiet', '完成不追着动物走的步道', '铺好安静路线', '园长', '牌子不用写得凶。“你可以看见它，也可以等它想见你。”——这样说，小朋友应该听得懂。', '铺完静养步道，减少以后营业造成的舒适度损耗。', '静养步道竣工。第一次开园暴露的问题，变成了园区里一条真正的新路。', { type: 'build', buildingId: 'quiet-path', stage: 2 }),
    ]),
    c('rain', '16 · 还没下雨，也有事做', '第一次开园结束，梁叔还惦记着排水沟。那些不起眼的检查，决定下一场雨来时你会不会手忙脚乱。', [
        s('life-46-drainage', 'life-sluice', '陪梁叔检查雨前排水', '检查那条不起眼的沟', '梁叔', '大家拍照都拍屋顶，谁拍排水沟？没事，我看。桥台、棚顶、出水口，一样样查完，下一场雨才踏实。', '检查棚、桥、水闸与排水出口，提前做好雨季准备。', '雨前检查完成。那些照片里不起眼的地方，也有人认真负责。', { type: 'flag', flag: 'rain-safe', needs: ['warmhouse-complete', 'bridge-complete', 'sluice-opened', 'quiet-path-complete'] }),
        s('life-47-clean-pool', 'life-pool', '把豆包水岸边的落叶清走', '整理水岸', '小岚', '今天大家都夸水池好看，豆包可不管这个。它明天照样得游、得上岸。落叶清掉，咱们再去收账本。', '用一份清水维护水岸，改善豆包的清洁和舒适。', '豆包的水岸整理干净。开园结束以后，照护仍然在继续。', { type: 'care', animalId: 'penguin', kind: 'clean' }),
        s('life-48-rest', 'life-ledger', '给今天画个句号', '合上账本，休息', '园长', '菜浇了，水岸清了，药柜也看过了。好，今天真能下班了。明天见，不用等我关灯才睡。', '主动休息到下一个园区日，未完成的事情会保留。', '新的一天开始。小岚按岗位协助照护，园区等着你继续安排。', { type: 'rest' }),
    ]),
    c('our-park', '17 · 钥匙不用还了', '周伯回来了，却没有先问账本。他想看看住进来的动物，也想看看你把这里过成了什么样。', [
        s('life-49-reopen', 'life-gate', '带着新安排再开一天门', '迎接今天的来客', '周伯', '我是不是走错门了？桥能走了，棚也好了。先别拿账本给我——我想看看住进来的那几位。', '第二天再次开园，接待新一批游客。', '第二次营业完成。周伯终于能亲自走进你修好的园区。', { type: 'open', minimumDays: 2 }),
        s('life-50-ledger', 'life-ledger', '和唐掌柜核对那页旧账', '商量怎么结这笔账', '唐掌柜', '你第一次来的时候，只顾着问药。现在会留饭钱、留修东西的钱了。记账可以慢慢结，别拿明天的照护赌面子。', '有余钱可还药房记账，也可先保留照护预算。', '药房账目核对完毕。债务和照护预算，按你的决定继续安排。', { type: 'ledger' }, [
            { id: 'repay', label: '有余钱就结清', description: '余额足够时偿还处方记账；不足则保留账目。' }, { id: 'reserve', label: '先保留照护预算', description: '债务保留，可日后在小屋偿还。' },
        ]),
        s('life-51-our-park', 'life-observation', '带周伯看完三位住客的新家', '请周伯看看这一切', '周伯', '我那本手册只写了开门关门，没写米粒认谁的脚步。后面的页，你自己写吧。钥匙？还我做什么，它们等的是你。', '和周伯回顾建成的家园，之后继续照护、种植、开园和人物支线。', '周伯没有收回钥匙。这座园里，留下了你养大的关系、修好的路和还会继续的日子。', { type: 'celebrate' }),
    ]),
];

export const LIFE_SIDE_QUESTS: LifeSideQuest[] = [
    { id: 'lost-bell', title: '栗子藏起来的铃铛', description: '栗子搬进新家，却还惦记着旧站。失踪的铃铛里，藏着一个它记了很久的声音。', unlockFlag: 'treehouse-complete', reward: { coins: 22, parts: 3 }, steps: [
        s('side-bell-1', 'life-orchard', '看看栗子总惦记着哪里', '顺着栗子的目光', '小岚', '树屋都有了，它怎么还盯着旧站？我猜它不是想回去住，是有件东西没拿回来。', '观察栗子，记下旧站的线索。', '栗子总惦记着旧站。那里似乎还留着它没带回家的东西。', { type: 'flag', flag: 'bell-observed' }),
        s('side-bell-2', 'life-monkey', '去旧站找那件没带走的东西', '查看旧木箱', '园长', '周伯的铃铛！以前收工会响那一声吧。你不是藏宝贝，你是把“有人要回来了”收在这儿了。', '在旧站木箱旁找到铃铛，记住它的来历。', '找到了旧铃铛。周伯曾用它报平安，栗子一直记得那个声音。', { type: 'flag', flag: 'bell-found', needs: ['bell-observed'] }),
        s('side-bell-3', 'life-orchard', '给旧铃铛找个新位置', '为铃铛安个家', '周伯', '挂门廊，我路过还能认出来；放柜里，也算栗子自己的宝贝。别一整天响，回来时知道有人就够了。', '挂门廊或放进纪念柜，陈设会按选择保留。', '旧铃铛有了新的归处。栗子的小秘密，也成了这个家的记忆。', { type: 'flag', flag: 'bell-placed', needs: ['bell-found'] }, [{ id: 'porch', label: '挂在门廊', description: '旧铃铛留在每天路过的地方。' }, { id: 'cabinet', label: '放进纪念柜', description: '收藏在栗子树屋旁，安静地留下旧记忆。' }]),
    ] },
    { id: 'old-cabinet', title: '掌柜不肯卖的旧柜', description: '不肯卖的旧柜，却愿意送给你。整理一张旧标签，才知道掌柜舍不得的究竟是什么。', unlockFlag: 'rabbit-healthy', reward: { coins: 18, parts: 5 }, steps: [
        s('side-cabinet-1', 'life-pharmacy', '问问掌柜那只不卖的旧柜', '谈谈这只旧柜', '唐掌柜', '别问价，这柜子不卖。你帮我把旧标签理好，它就送你。少一件是清仓，跟对了人，才叫搬家。', '答应整理旧柜，用劳动换回育幼园家具。', '唐掌柜答应送旧柜，条件是把旧记录和标签认真整理好。', { type: 'flag', flag: 'cabinet-agreed' }),
        s('side-cabinet-2', 'life-pharmacy', '整理柜子里那些旧标签', '整理旧标签', '唐掌柜', '这张写着“无主”……别扔，翻过来。现在写“米粒”。人记得一个名字，东西就不容易被随手搁下。', '按处方用品与日用品分开整理，完成约定。', '旧柜整理好了。一张旧标签翻过面，写上了米粒的名字。', { type: 'flag', flag: 'cabinet-sorted', needs: ['cabinet-agreed'] }),
        s('side-cabinet-3', 'life-kitchen', '把改好的旧柜安在照护台', '安放收纳柜', '梁叔', '边角磨圆，柜门也调好了。唐掌柜说别把旧划痕都磨掉——行，留着，谁问起你还能讲一段。', '安放改造后的收纳柜，保留药房旧物的来历。', '药房的旧柜到了育幼园。以后来帮忙的人，会从这件家具认识米粒的故事。', { type: 'flag', flag: 'cabinet-installed', needs: ['cabinet-sorted'] }),
    ] },
    { id: 'school-visit', title: '今天，园长也有考试', description: '“动物不想见客，算旷工吗？”孩子把你问住了。一起去水岸找答案，再收下一张不一样的地图。', unlockFlag: 'first-opening', reward: { coins: 26, parts: 2 }, steps: [
        s('side-school-1', 'life-visitors', '接受小小观察团的提问', '接受小园长面试', '小朋友', '如果动物今天不想见客，算不算旷工？还有，我们想画一位住客在地图上。园长，你选谁？', '回答孩子的问题，决定纪念地图画米粒还是豆包。', '小小观察团开始了。纪念地图的动物标记，由你选定。', { type: 'flag', flag: 'school-started' }, [{ id: 'rabbit', label: '画上米粒', description: '纪念地图留下米粒的标记。' }, { id: 'penguin', label: '画上豆包', description: '纪念地图留下豆包的标记。' }]),
        s('side-school-2', 'life-observation', '去水岸找问题的答案', '一起看豆包的选择', '林医生', '看，它想下水就下水，想休息能回来。不是每一分钟都得给人看。你们放学后，不也想自己选怎么玩吗？', '到观察台了解康复池的上下水路线。', '孩子找到了答案：这里先是动物的家，才是客人来看的地方。', { type: 'flag', flag: 'school-observed', needs: ['school-started', 'pool-complete'] }),
        s('side-school-3', 'life-ledger', '收下孩子重新画的园区地图', '把手绘地图挂好', '小朋友', '我把“笼子”改成“家”了。桥是你修的，菜是你种的，地图我画。现在我也帮上忙了，对吧？', '把手绘地图挂进经营小屋，保留选中的动物标记。', '经营小屋挂上了孩子画的地图。地图上没有“笼子”，只有一个个有名字的家。', { type: 'flag', flag: 'school-map', needs: ['school-observed'] }),
    ] },
];

/** Visitor scenes stay finite. Choice IDs preserve V5 saves; each scene has its own
 * specific response and real effects on reputation and the relevant residents.
 * Dialogue describes a conversation, not a new prop, weather system or cutscene. */
export interface LifeEventChoice extends LifeChoice {
    id: 'quiet' | 'guided'; reputation: number; comfort: number; trust: number;
    animalId?: LifeAnimalId; outcome: string;
}
export interface LifeBusinessEvent {
    id: string; title: string; description: string; targetId: string;
    choices: LifeEventChoice[]; afterword: string;
}
export const LIFE_BUSINESS_EVENTS: LifeBusinessEvent[] = [
    {
        id: 'curious-children', title: '买了票，米粒就得见我吗', targetId: 'life-visitors',
        description: '孩子盯着米粒的窝，小声问：“我买了票，它为什么还躲着？是不是不喜欢我？”你可以陪他等，也可以教他换一种看法。',
        choices: [
            { id: 'quiet', label: '陪他安静等一会', description: '米粒舒适 +8、信任 +2；口碑 +4。', animalId: 'rabbit', comfort: 8, trust: 2, reputation: 4,
                outcome: '你陪孩子安静地等。他最后说：“那我下次先问它想不想见客。”米粒多了一段不被催促的时间。' },
            { id: 'guided', label: '教他读懂小动作', description: '米粒舒适 +3、信任 +6；口碑 +7。', animalId: 'rabbit', comfort: 3, trust: 6, reputation: 7,
                outcome: '小岚教孩子观察耳朵、食盆和退回窝的路线。他收起了催促，开始认真地看。' },
        ],
        afterword: '孩子记住了第一条做客的规矩：动物也有不想见客的时候。',
    },
    {
        id: 'rain-route', title: '新桥前，慢一点也没关系', targetId: 'life-visitors',
        description: '一家人走到新桥前，长辈忽然停下来：“我腿脚慢，别耽误后面的人。”孩子却说，今天本来就是陪他来的。',
        choices: [
            { id: 'quiet', label: '留在岸边慢慢看', description: '三位住客舒适 +7、信任 +1；口碑 +4。', comfort: 7, trust: 1, reputation: 4,
                outcome: '你替一家人留出岸边的观察时间。今天少走一段路，孩子却说是陪爷爷看得最仔细的一次。' },
            { id: 'guided', label: '陪一家人认新路', description: '三位住客舒适 +2、信任 +4；口碑 +8。', comfort: 2, trust: 4, reputation: 8,
                outcome: '小岚讲清桥面与绕行路线，让一家人按自己的速度选择。长辈终于不再一直说“我太慢了”。' },
        ],
        afterword: '这家人记住了桥，也记住了没有被催着赶路的这一趟。',
    },
    {
        id: 'family-picnic', title: '野餐盒里的胡萝卜', targetId: 'life-visitors',
        description: '家长打开野餐盒：“我们特意给米粒带的，能喂吗？”孩子捏着胡萝卜等你点头。好意要接住，食盆也得由你负责。',
        choices: [
            { id: 'quiet', label: '把野餐留给一家人', description: '米粒舒适 +9、信任 +2；口碑 +3。', animalId: 'rabbit', comfort: 9, trust: 2, reputation: 3,
                outcome: '你谢过一家人的心意，说明米粒按园区安排进食。孩子把胡萝卜留给了自己的野餐，没有追到围栏边喂。' },
            { id: 'guided', label: '讲讲米粒的食谱', description: '米粒舒适 +3、信任 +5；口碑 +8。', animalId: 'rabbit', comfort: 3, trust: 5, reputation: 8,
                outcome: '你从米粒生病时的记录讲到今天的菜畦。家长把食物收好，孩子说下次想先来看看菜怎么长。' },
        ],
        afterword: '一家人把带来的食物留作野餐，把照顾米粒的决定交给了园区。',
    },
    {
        id: 'garden-notes', title: '这菜，有那么了不起吗', targetId: 'life-visitors',
        description: '回头客看完菜畦笑了：“我家楼下就有卖。”阿禾也笑：“买菜容易，第一次把它种出来，心情可不一样。”话头递到你这里了。',
        choices: [
            { id: 'quiet', label: '请他慢慢看看菜畦', description: '三位住客舒适 +6、信任 +2；口碑 +4。', comfort: 6, trust: 2, reputation: 4,
                outcome: '你没急着证明什么，只说这片菜给园里的动物吃。来客看了一会儿，开始问什么时候该浇水。' },
            { id: 'guided', label: '讲第一茬的小失误', description: '三位住客舒适 +1、信任 +4；口碑 +9。', comfort: 1, trust: 4, reputation: 9,
                outcome: '你把播种、浇水和等着收第一茬时的着急讲给他听。来客听笑了：原来园长也得从第一畦学起。' },
        ],
        afterword: '这位回头客没有再问菜值多少钱，倒开始认真问怎么照顾一小畦。',
    },
    {
        id: 'empty-photo', title: '照片里，少了一位主角', targetId: 'life-visitors',
        description: '游客举着相机等豆包：“我专门来看它，能让它待在水边吗？”可豆包有自己的上下岸节奏。你要怎么回答这份期待？',
        choices: [
            { id: 'quiet', label: '等豆包自己决定', description: '豆包舒适 +10、信任 +2；口碑 +3。', animalId: 'penguin', comfort: 10, trust: 2, reputation: 3,
                outcome: '你解释了豆包的休息空间。游客收起催促，说这张照片可以下次再等，今天先看水岸。' },
            { id: 'guided', label: '讲它回家的经过', description: '豆包舒适 +4、信任 +6；口碑 +7。', animalId: 'penguin', comfort: 4, trust: 6, reputation: 7,
                outcome: '你讲起围网、安全出口和修浅岸的经过。游客重新看这座池子，终于明白它为什么不只是一个拍照背景。' },
        ],
        afterword: '来客记住了豆包的名字，也记住了那条能让它自己上岸的缓坡。',
    },
    {
        id: 'tiny-inspector', title: '最矮的检票员', targetId: 'life-visitors',
        description: '孩子说自己已经来过两次，想当园长的帮手。家长笑着让他别添乱，他却很认真：“我可以提醒大家小声一点。”',
        choices: [
            { id: 'quiet', label: '请他先当安静榜样', description: '三位住客舒适 +8、信任 +2；口碑 +4。', comfort: 8, trust: 2, reputation: 4,
                outcome: '你请他先和家人一起示范安静观察。孩子认真压低声音，原来帮忙不一定要拿一串大钥匙。' },
            { id: 'guided', label: '请他问完三件事', description: '三位住客舒适 +2、信任 +5；口碑 +8。', comfort: 2, trust: 5, reputation: 8,
                outcome: '小岚给了他三个观察问题：吃什么、住哪里、想休息时去哪。孩子跟着家长去找答案，像接到了一份真正的工作。' },
        ],
        afterword: '这位小帮手发现，认真看懂动物，比替别人管得大声更有用。',
    },
    {
        id: 'reverse-audience', title: '到底是谁来看谁', targetId: 'life-visitors',
        description: '孩子问：“栗子在树屋上看我们，那我们是不是也是展览里的动物？”几位游客都笑了，小岚把这个问题留给你。',
        choices: [
            { id: 'quiet', label: '陪他换个角度想', description: '栗子舒适 +8、信任 +3；口碑 +4。', animalId: 'monkey', comfort: 8, trust: 3, reputation: 4,
                outcome: '你问孩子，如果栗子想安静一会，会希望客人怎么做。他想了想，先往后退了一点。' },
            { id: 'guided', label: '一起读懂树屋', description: '栗子舒适 +2、信任 +7；口碑 +7。', animalId: 'monkey', comfort: 2, trust: 7, reputation: 7,
                outcome: '小岚从低台、攀爬绳讲到遮阴处。游客开始留意栗子怎样使用它的家，不再只等它做一个可爱的动作。' },
        ],
        afterword: '“我们也被看着呢。”孩子离园前还记得这个问题。',
    },
    {
        id: 'old-ticket', title: '一张没用完的旧门票', targetId: 'life-visitors',
        description: '一位老客说，以前只走到断桥就回去了。“那时总说下次再来，竟然隔了这么久。”如今新桥和动物的家都在，他有点不知先看哪里。',
        choices: [
            { id: 'quiet', label: '让他按记忆慢慢逛', description: '三位住客舒适 +7、信任 +2；口碑 +5。', comfort: 7, trust: 2, reputation: 5,
                outcome: '你指清现在的路线，让老客按自己的记忆慢慢走。他说，有些地方变了，但终于不用再隔着水看。' },
            { id: 'guided', label: '说说大家修过什么', description: '三位住客舒适 +2、信任 +4；口碑 +9。', comfort: 2, trust: 4, reputation: 9,
                outcome: '你讲梁叔的桥、小岚的照护和阿禾的第一包种子。老客笑着说，这回认识的不只是动物园，还有一群把它照顾起来的人。' },
        ],
        afterword: '老客说起“下次”时，已经知道还想回来看看哪位住客。',
    },
    {
        id: 'quiet-birthday', title: '生日愿望，能小声许吗', targetId: 'life-visitors',
        description: '一家人想在园里给孩子唱生日歌。孩子先问：“米粒会不会吓一跳？那我小声许愿，它听得见吗？”热闹和体贴，可以一起安排。',
        choices: [
            { id: 'quiet', label: '留一段安静的祝福', description: '米粒舒适 +10、信任 +2；口碑 +4。', animalId: 'rabbit', comfort: 10, trust: 2, reputation: 4,
                outcome: '你请一家人在休息处轻声祝福。孩子说，今天的愿望里也有米粒的一份，不必让它听见才算数。' },
            { id: 'guided', label: '给愿望加个小任务', description: '米粒舒适 +4、信任 +6；口碑 +8。', animalId: 'rabbit', comfort: 4, trust: 6, reputation: 8,
                outcome: '小岚邀请一家人记住米粒今天的样子，下次再来看看成长。孩子的生日愿望，多了一件可以慢慢做到的事。' },
        ],
        afterword: '孩子把生日愿望和米粒的成长约在了下一次见面。',
    },
    {
        id: 'closing-time', title: '园长，下班以后呢', targetId: 'life-visitors',
        description: '临走的客人问：“游客走了，你是不是也能休息？”小岚看了看食盆、菜畦和账本，笑着等你回答。你已经很熟悉这个问题了。',
        choices: [
            { id: 'quiet', label: '先把安静还给住客', description: '三位住客舒适 +9、信任 +2；口碑 +4。', comfort: 9, trust: 2, reputation: 4,
                outcome: '你说关门后先让动物安静下来，再逐项收尾。客人点点头：原来门关上，这座园里的生活也没有停。' },
            { id: 'guided', label: '讲讲园长的下班表', description: '三位住客舒适 +3、信任 +6；口碑 +8。', comfort: 3, trust: 6, reputation: 8,
                outcome: '你和小岚把喂养、清洁、浇水和记账讲成了今天最后一段故事。客人说，下次看到整洁的园子，会记得是谁留下来做完这些。' },
        ],
        afterword: '十段来访故事都留下了各自的答案。客人会离开，你和住客的日子还在继续。',
    },
];

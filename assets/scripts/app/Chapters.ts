/** The campaign is data-driven; these labels never control unlock or rewards. */
export const CHAPTER_SIZE = 20;
export const CHAPTERS = [
    { id: 'lost-station', title: '迷路动物站', ordinal: '第一章', summary: '认清队首，安排第一班回家的车。', artKey: 'ground-1' },
    { id: 'ice-wetland', title: '极地与湿地', ordinal: '第二章', summary: '冷藏与水槽各就各位，给动物留好座位。', artKey: 'ground-2' },
    { id: 'forest-savanna', title: '森林与草原', ordinal: '第三章', summary: '照顾高个子和大块头，规划出站顺序。', artKey: 'ground-3' },
    { id: 'valley-relay', title: '山谷接力', ordinal: '第四章', summary: '把握容量与续装时机，让接力车队顺利出发。', artKey: 'ground-4' },
    { id: 'animal-dispatch', title: '百兽调度', ordinal: '第五章', summary: '协调三种设施与停靠位，先为后车让出通路。', artKey: 'ground-5' },
    { id: 'homecoming', title: '归园庆典', ordinal: '第六章', summary: '综合所有调度本领，接伙伴们回园参加庆典。', artKey: 'ground-6' },
    { id: 'clinic-relay', title: '诊所接力', ordinal: '第七章', summary: '先认清队首，再为接力班车留下合适的座位。', artKey: 'ground-1' },
    { id: 'wetland-home', title: '湿地安家', ordinal: '第八章', summary: '沿水岸安排班次，照顾不同伙伴的乘车需要。', artKey: 'ground-2' },
    { id: 'treetop-move', title: '树梢迁居', ordinal: '第九章', summary: '认识双设施车，同时照顾两种设施需要。', artKey: 'ground-3' },
    { id: 'after-rain', title: '雨后巡护', ordinal: '第十章', summary: '观察队列变化，为下一只动物留好余座。', artKey: 'ground-4' },
    { id: 'mountain-meet', title: '山路会车', ordinal: '第十一章', summary: '看清山路上的先后次序，避免互相挡道。', artKey: 'ground-5' },
    { id: 'river-supply', title: '河湾补给', ordinal: '第十二章', summary: '灵活使用双设施与停靠位，接送河湾伙伴。', artKey: 'ground-2' },
    { id: 'savanna-noon', title: '高草原午后', ordinal: '第十三章', summary: '把握大块头的占座数，让每班车顺利满载。', artKey: 'ground-3' },
    { id: 'linked-stations', title: '双站协作', ordinal: '第十四章', summary: '让先行车真正出站，打开后车的通道。', artKey: 'ground-4' },
    { id: 'ice-shift', title: '冰湾换班', ordinal: '第十五章', summary: '在闸门与冷藏班次之间安排清晰的顺序。', artKey: 'ground-2' },
    { id: 'lantern-home', title: '灯火归途', ordinal: '第十六章', summary: '看清闸门标记，等待所有先行车离站。', artKey: 'ground-6' },
    { id: 'windbell-camp', title: '风铃营地', ordinal: '第十七章', summary: '兼顾停靠位与余座，为营地班车让路。', artKey: 'ground-1' },
    { id: 'bamboo-shuttle', title: '竹影接驳', ordinal: '第十八章', summary: '沿竹林道路接力，安排几辆车协同出站。', artKey: 'ground-3' },
    { id: 'forest-clinic', title: '林间义诊', ordinal: '第十九章', summary: '保持队首优先，让每位伙伴坐上合适的车。', artKey: 'ground-1' },
    { id: 'harvest-market', title: '秋收集市', ordinal: '第二十章', summary: '集市车队更热闹，仔细规划每次装载。', artKey: 'ground-5' },
    { id: 'seedling-escort', title: '种苗护送', ordinal: '第二十一章', summary: '在长队列中寻找衔接点，规划连续班次。', artKey: 'ground-3' },
    { id: 'greenhouse', title: '温室筹备', ordinal: '第二十二章', summary: '先观察后调度，让双设施车发挥作用。', artKey: 'ground-4' },
    { id: 'park-concert', title: '归园音乐会', ordinal: '第二十三章', summary: '安排多车接力，把伙伴们送到归园庆会。', artKey: 'ground-6' },
    { id: 'director-trial', title: '园长挑战', ordinal: '第二十四章', summary: '综合容量、设施与闸门，完成园长的调度题。', artKey: 'ground-5' },
    { id: 'anniversary', title: '家园周年庆', ordinal: '第二十五章', summary: '用一路学会的本领，迎接最后一班归家车。', artKey: 'ground-6' },
] as const;

export function chapterCount(total: number): number {
    return Math.min(CHAPTERS.length, Math.max(0, Math.ceil(total / CHAPTER_SIZE)));
}

export function normalizeChapter(page: number, total: number): number {
    const last = Math.max(0, chapterCount(total) - 1);
    return Number.isInteger(page) ? Math.min(last, Math.max(0, page)) : 0;
}

export function chapterFor(index: number): typeof CHAPTERS[number] {
    return CHAPTERS[Math.min(CHAPTERS.length - 1, Math.max(0, Math.floor(index / CHAPTER_SIZE)))];
}

/** Half-open mission indexes, also valid for a partial last chapter. */
export function chapterRange(page: number, total: number): readonly [number, number] {
    const start = normalizeChapter(page, total) * CHAPTER_SIZE;
    return [start, Math.min(start + CHAPTER_SIZE, total)];
}

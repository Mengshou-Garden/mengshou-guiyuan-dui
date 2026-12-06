/** V6.1 主包轻量关卡目录；不含动物、道路或解法。索引恒为零基。 */
export interface CampaignEntry {
    readonly index: number;
    readonly id: string;
    readonly title: string;
    readonly brief: string;
    /** 章节为 1–25，每章 20 关；不要当作数组下标。 */
    readonly chapter: number;
    readonly group: string;
    readonly assetKey: 'missions';
    readonly ruleVersion: 'p0.1' | 'p0.2';
    /** SHA-256(JSON.stringify(mission.level))，用于认证缓存及旧数据。 */
    readonly contentHash: string;
    readonly optimalSteps: number;
    /** 成功调度每次必须消耗队首，故有效成绩不超过初始动物数。 */
    readonly maxMoves: number;
    /** 顺序就是旧关数组顺序，禁止按车辆 ID 或外观排序。 */
    readonly vehicleIds: readonly string[];
    /** 全部目标物种及数量；不用下载 5 个组也能恢复既有图鉴。 */
    readonly collection: Readonly<Record<string, number>>;
}

export interface CampaignGroup {
    readonly id: string;
    /** 零基半开区间，例如 [0, 100)。 */
    readonly start: number;
    readonly end: number;
    readonly count: number;
    readonly assetKey: 'missions';
    /** SHA-256(JSON.stringify(Mission[]))，与 minified missions.json 正文一致。 */
    readonly contentHash: string;
}

import { getLifeObjective, type LifeState } from './LifeCore';
import { resolveLifeTarget } from './LifeServicePoints';
import type { LifePoint } from './LifeLocations';

/** Read-only projection of the saved ledger. UI, actors and decorations share these facts. */
export interface LifeSceneFacts {
    houseFacing: 'unset' | 'sheltered' | 'near-care';
    bellPlacement: 'unset' | 'porch' | 'cabinet';
    bridgeType: 'unset' | 'ramp' | 'straight' | 'legacy-default';
    firstHarvest: readonly string[];
    visitorPolicy: 'quiet' | 'guided';
    delegatedRole: 'none' | 'care' | 'clean' | 'guide';
    rabbitRecovery: 'unknown' | 'sick' | 'recovering' | 'healthy';
    firstHomeFeed: boolean;
    bridgeComplete: boolean;
    poolAccess: boolean;
    secondPlot: boolean;
    creditState: 'unused' | 'owed' | 'repaid';
    firstOpening: boolean;
    tracksObserved: boolean;
    firstDiary: boolean;
}
export function getLifeSceneFacts(life: LifeState | undefined): LifeSceneFacts {
    const flags = life?.flags || [], harvest = life?.v61?.firstHarvest;
    return {
        houseFacing: life?.buildings.warmhouse?.stage ? (life.buildings.warmhouse.placement === 'near-care' ? 'near-care' : 'sheltered') : 'unset',
        bellPlacement: flags.includes('bell-placed') ? (life?.choices['side-bell-3'] === 'cabinet' ? 'cabinet' : 'porch') : 'unset',
        bridgeType: life?.v61?.bridgeType || (life?.buildings.bridge?.stage ? 'legacy-default' : 'unset'),
        firstHarvest: harvest?.status === 'confirmed' ? [...harvest.committed] : harvest?.status === 'legacy' || (life?.crops.harvests || 0) > 0 && !harvest ? ['legacy-recorded'] : [],
        visitorPolicy: life?.business.policy || 'quiet', delegatedRole: life?.staff.hired ? life.staff.role : 'none',
        rabbitRecovery: life?.animals.rabbit.health || 'unknown', firstHomeFeed: !!life?.completedSteps.includes('life-15-feed'),
        bridgeComplete: !!life?.buildings.bridge?.complete, poolAccess: !!life?.buildings.pool?.complete,
        secondPlot: !!life?.v61?.secondPlot, creditState: !life?.aid.creditUsed ? 'unused' : life.aid.debt > 0 ? 'owed' : 'repaid',
        firstOpening: flags.includes('first-opening'), tracksObserved: flags.includes('forest-surveyed') || flags.includes('bell-observed'),
        firstDiary: !!life?.v61?.tutorial.diaryClaimed || !!life?.completedSteps.includes('life-15-feed'),
    };
}
export type LifeNpcId = 'zhou' | 'lin' | 'liang' | 'tang' | 'lan' | 'he';
export type LifeNpcActivity = 'welcome' | 'rail-check' | 'bell-touch' | 'cabinet-view' | 'care-chart' | 'water-check' | 'measure' | 'hammer' | 'push-cart' | 'carry-planks' | 'stock-shelf' | 'debt-board' | 'track-check' | 'farm-work' | 'fence-work' | 'ripe-wave' | 'water-plot';
export interface LifeNpcVisit {
    id: LifeNpcId; name: string; role: string; targetId: string; position: LifePoint;
    activity: LifeNpcActivity; secondaryActivity: LifeNpcActivity; memory: string; required: boolean;
}
export const LIFE_NPC_IDENTITIES: ReadonlyArray<{id:LifeNpcId;name:string;role:string}> = [
    {id:'zhou',name:'周伯',role:'老园长'}, {id:'lin',name:'林医生',role:'兽医'},
    {id:'liang',name:'梁叔',role:'木匠'}, {id:'tang',name:'唐掌柜',role:'药房掌柜'},
    {id:'lan',name:'小岚',role:'巡护员'}, {id:'he',name:'阿禾',role:'农场员'},
];
/** Story-required services always override the daily routine. A rest never hides a quest NPC. */
export function getLifeNpcVisits(life: LifeState | undefined): LifeNpcVisit[] {
    const facts = getLifeSceneFacts(life), step = life && getLifeObjective(life)?.step, day = life?.day || 1;
    const phase = life?.v61?.tutorial.servicePhase || 'town';
    const requiredId:LifeNpcId|undefined = step?.npc.includes('周伯') ? 'zhou' : step?.npc.includes('林医生') ? 'lin' : step?.npc.includes('梁叔') ? 'liang' : step?.npc.includes('唐掌柜') ? 'tang' : step?.npc.includes('小岚') ? 'lan' : step?.npc.includes('阿禾') ? 'he' : undefined;
    const defs: Record<LifeNpcId,{target:string;activity:LifeNpcActivity;secondary:LifeNpcActivity;memory:string}> = {
        zhou:{target: facts.bellPlacement !== 'unset' && day % 2 === 0 ? 'life-orchard' : facts.bridgeComplete && day % 3 === 0 ? 'life-bridge' : 'life-arrival',activity:facts.bellPlacement==='porch'?'bell-touch':facts.bellPlacement==='cabinet'?'cabinet-view':facts.bridgeComplete?'rail-check':'welcome',secondary:facts.bridgeComplete?'rail-check':'welcome',memory:facts.bellPlacement==='porch'?'那声铃，已经在门廊安了家。':facts.bellPlacement==='cabinet'?'你把旧铃收进了栗子的纪念柜。':'门外的小住客，比手册更着急。'},
        lin:{target:phase!=='town'?'life-clinic':facts.poolAccess&&day%2===0?'life-pool':facts.rabbitRecovery==='healthy'&&day%3===0?'life-warmhouse':'life-clinic',activity:facts.poolAccess&&day%2===0?'water-check':'care-chart',secondary:'water-check',memory:facts.rabbitRecovery==='healthy'?'米粒的病例已结案；你记下的观察很有帮助。':'先看怕冷、缺干垫和噪声，再按病例照护。'},
        liang:{target:phase==='nursery'&&!facts.firstHomeFeed?'life-warmhouse':facts.bridgeComplete&&day%2===0?'life-bridge':'life-builder',activity:facts.bridgeComplete?(facts.bridgeType==='ramp'?'push-cart':'carry-planks'):'measure',secondary:'hammer',memory:facts.houseFacing==='near-care'?'你把门朝向照护台，来回更方便。':facts.houseFacing==='sheltered'?'你让门朝草坪，留了一处安静。':'先清地基，再试门的方向。'},
        tang:{target:'life-pharmacy',activity:'stock-shelf',secondary:'debt-board',memory:facts.creditState==='owed'?'米粒的应急护理先记账，账单一直留在这里。':facts.creditState==='repaid'?'护理欠款已经还清，牌子也收起来了。':'护理包按病例领，清洁垫料另有用途。'},
        lan:{target:phase==='camp'&&!facts.firstHomeFeed?'life-ward':life?.staff.hired?(life.staff.role==='guide'?'life-visitors':life.staff.role==='clean'?'life-quiet':day%2===0?'life-garden':'life-home'):facts.tracksObserved&&day%2===0?'life-monkey':'life-staff',activity:facts.tracksObserved?'track-check':life?.staff.role==='clean'?'fence-work':'farm-work',secondary:'fence-work',memory:facts.delegatedRole==='none'?'我先帮你看看住客和围栏。':`今天按你的安排，负责${{care:'照护',clean:'清洁',guide:'引导'}[facts.delegatedRole]}。`},
        he:{target:life?.crops.status==='ready'||facts.secondPlot||day%2===0?'life-garden':'life-market',activity:facts.secondPlot?'water-plot':'ripe-wave',secondary:'water-plot',memory:facts.firstHarvest.includes('seedbed')?'那份带根菜株已经在二号田扎下来了。':facts.firstHarvest.includes('supply')?'第一份供货已经换成了四个零件。':'两份带根收成，去哪里由你安排。'},
    };
    return LIFE_NPC_IDENTITIES.map(identity => {
        const d=defs[identity.id], required=requiredId===identity.id;
        // The main quest cannot depend on finding a roaming character; interaction uses this same resolver.
        const targetId=required&&step ? step.targetId : d.target, target=resolveLifeTarget(life,targetId)!;
        let activity=d.activity;
        if(identity.id==='zhou')activity=targetId==='life-orchard'?(facts.bellPlacement==='cabinet'?'cabinet-view':'bell-touch'):targetId==='life-bridge'?'rail-check':'welcome';
        if(identity.id==='lin')activity=targetId==='life-pool'&&facts.poolAccess?'water-check':'care-chart';
        if(identity.id==='liang')activity=targetId==='life-bridge'&&facts.bridgeComplete?(facts.bridgeType==='ramp'?'push-cart':'carry-planks'):'measure';
        if(identity.id==='he')activity=targetId==='life-garden'&&facts.secondPlot?'water-plot':'ripe-wave';
        const position=required?{x:target.position.x+1.2,z:target.position.z+1.1}:identity.id==='zhou'&&targetId==='life-orchard'?{x:-95.5,z:facts.bellPlacement==='cabinet'?-81.8:-84.5}:identity.id==='zhou'&&targetId==='life-bridge'?{x:66,z:-80}:identity.id==='lin'&&targetId==='life-warmhouse'?{x:-99,z:31}:identity.id==='lin'&&targetId==='life-pool'?{x:106.5,z:-103.25}:identity.id==='he'&&targetId==='life-garden'&&facts.secondPlot?{x:-87,z:-63}: {x:target.position.x+1.2,z:target.position.z+1.1};
        return {...identity,targetId,position,activity,secondaryActivity:d.secondary,memory:d.memory,required};
    });
}

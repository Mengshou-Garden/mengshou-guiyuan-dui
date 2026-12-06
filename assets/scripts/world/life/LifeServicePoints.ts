import { LIFE_TARGETS, LIFE_REGIONS, getLifeTarget, type LifeTarget, type LifePoint } from './LifeLocations';
import type { LifeV61State } from './LifeV61State';
export interface LifeServiceState { v61?: LifeV61State; buildings?: Record<string,{complete:boolean}> }

export type ResolvedLifeTarget = LifeTarget & { servicePointId?: string };
export interface LifeLandmark { id: string; label: string; position: LifePoint; discovered: boolean; available: boolean; reason: string }
export const CAMP_CARE_POINTS: Record<string, LifePoint> = { 'life-clinic': {x:-27,z:9}, 'life-pharmacy': {x:-24,z:18}, 'life-ward': {x:-31,z:14} };
const NURSERY_CARE_POINTS: Record<string, LifePoint> = { 'life-clinic': {x:-79,z:17}, 'life-builder': {x:-93,z:25} };
/** The reducer, map, renderer and navigation all resolve the same canonical target. */
export function resolveLifeTarget(life: LifeServiceState | undefined, id: string): ResolvedLifeTarget | undefined {
    const target = getLifeTarget(id); if (!target) return undefined;
    const phase = life?.v61?.tutorial.servicePhase;
    const position = phase === 'camp' ? CAMP_CARE_POINTS[id] : phase === 'nursery' ? NURSERY_CARE_POINTS[id] : undefined;
    if (!position) return { ...target, position: { ...target.position } };
    const label = id === 'life-clinic' ? (phase === 'camp' ? '营地巡诊点' : '育幼园巡诊点') : id === 'life-pharmacy' ? '首日配送点' : id === 'life-ward' ? '临时护理床位' : '梁叔的现场材料架';
    return { ...target, label, region: phase === 'camp' ? 'camp' : 'nursery', position: {...position}, servicePointId: `${phase}:${id}` };
}
export function getResolvedLifeTargets(life: LifeServiceState | undefined): ResolvedLifeTarget[] { return LIFE_TARGETS.map(t => resolveLifeTarget(life,t.id)!); }
export function getLifeLandmarks(life: LifeServiceState | undefined): LifeLandmark[] {
    const known = life?.v61?.discovered || ['camp'];
    const definitions = [ { id:'camp',name:'归园营地',entry:{x:-7,z:42}}, {id:'forest',name:'风铃林地',entry:{x:-20,z:-3}}, ...LIFE_REGIONS ];
    const values: LifeLandmark[] = definitions.map(d => { const discovered = known.includes(d.id), gate = d.id !== 'wetland' || !!life?.buildings?.bridge?.complete;
        return {id:d.id,label:d.name,position:{...d.entry},discovered,available:discovered&&gate,reason:!discovered?'先亲自发现这个地标。':!gate?'修好湿地木桥后可使用这处接驳点。':''}; });
    for (const id of ['life-clinic','life-pharmacy','life-builder']) { const t=resolveLifeTarget(life,id)!; const discovered=known.includes(t.region); values.push({id,label:t.label,position:{...t.position},discovered,available:discovered,reason:discovered?'':'先到访所在区域。'}); }
    return values;
}

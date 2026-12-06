/** Small authoritative additions; the original story, inventory and reward ledgers stay intact. */
export type LifeCue = 'cold' | 'dry' | 'quiet';
export type HarvestDestination = 'bowl' | 'supply' | 'seedbed';
export interface LifeV61State {
    tutorial: { mode: 'new' | 'legacy'; inspected: LifeCue[]; servicePhase: 'camp' | 'nursery' | 'town'; clearGround: number; housePreview: boolean; hintsSkipped: boolean; travelTaught: boolean; diaryClaimed: boolean };
    discovered: string[];
    firstHarvest: { status: 'unseen' | 'picked' | 'confirmed' | 'legacy'; picked: number; pending: Array<HarvestDestination | null>; committed: HarvestDestination[]; rewardClaimed: boolean; returnLocation: string };
    secondPlot: boolean;
    freeHayLastDay: number;
    basicMealCompleted: boolean;
    bridgeType: 'unset' | 'ramp' | 'straight' | 'legacy-default';
}
export const LIFE_LANDMARK_IDS = ['camp', 'nursery', 'town', 'forest', 'orchard', 'wetland', 'garden'] as const;
export function createLifeV61State(legacy = false, harvested = false, settled = false): LifeV61State {
    return { tutorial: { mode: legacy ? 'legacy' : 'new', inspected: [], servicePhase: legacy || settled ? 'town' : 'camp', clearGround: 0, housePreview: false, hintsSkipped: false, travelTaught: false, diaryClaimed: settled },
        discovered: ['camp', ...(settled ? ['nursery'] : [])],
        firstHarvest: { status: harvested ? 'legacy' : 'unseen', picked: 0, pending: [null, null], committed: [], rewardClaimed: false, returnLocation: 'life-home' },
        secondPlot: false, freeHayLastDay: 0, basicMealCompleted: false, bridgeType: legacy ? 'legacy-default' : 'unset' };
}
const obj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const integer = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= lo && v <= hi;
const unique = (values: unknown, allowed: readonly string[]): values is string[] => Array.isArray(values) && new Set(values).size === values.length && values.every(v => allowed.includes(v));
export function isLifeV61State(v: unknown, day: number): v is LifeV61State {
    if (!obj(v) || !obj(v.tutorial) || !obj(v.firstHarvest)) return false;
    const t = v.tutorial, f = v.firstHarvest;
    if (!['new', 'legacy'].includes(t.mode) || !['camp', 'nursery', 'town'].includes(t.servicePhase) || !unique(t.inspected, ['cold', 'dry', 'quiet']) || !integer(t.clearGround, 0, 2)) return false;
    if (!['housePreview', 'hintsSkipped', 'travelTaught', 'diaryClaimed'].every(k => typeof t[k] === 'boolean')) return false;
    if (!unique(v.discovered, LIFE_LANDMARK_IDS) || !v.discovered.includes('camp')) return false;
    if (!['unseen', 'picked', 'confirmed', 'legacy'].includes(f.status) || !integer(f.picked, 0, 2) || !Array.isArray(f.pending) || f.pending.length !== 2 || f.pending.some((d: unknown) => d !== null && !['bowl', 'supply', 'seedbed'].includes(d as string))) return false;
    const placed = f.pending.filter((d: unknown) => d !== null);
    if (new Set(placed).size !== placed.length || placed.length > f.picked || !unique(f.committed, ['bowl', 'supply', 'seedbed']) || typeof f.rewardClaimed !== 'boolean' || f.returnLocation !== 'life-home') return false;
    if (f.status === 'confirmed' && (f.picked !== 2 || f.committed.length !== 2 || !f.rewardClaimed || f.pending.some((d: unknown) => d !== null))) return false;
    if (f.status !== 'confirmed' && (f.committed.length !== 0 || f.rewardClaimed)) return false;
    if ((f.status === 'unseen' || f.status === 'legacy') && (f.picked !== 0 || placed.length !== 0)) return false;
    if (f.status === 'picked' && f.picked < 1) return false;
    return typeof v.secondPlot === 'boolean' && integer(v.freeHayLastDay, 0, day) && typeof v.basicMealCompleted === 'boolean' && ['unset', 'ramp', 'straight', 'legacy-default'].includes(v.bridgeType);
}

import type { Command, LevelDefinition, State } from '../../contracts/Rescue';
import { rescueRules } from './rules';
import { contentHash } from './contentHash';

export type HintResult =
    | { readonly status: 'solved'; readonly route: readonly Command[]; readonly visited: number; readonly cached?: boolean }
    | { readonly status: 'unsolvable'; readonly visited: number; readonly cached?: boolean }
    | { readonly status: 'budget-exceeded'; readonly visited: number }
    | { readonly status: 'invalid'; readonly reason: string; readonly visited: number };

export interface HintOptions {
    /** 默认 2000 个不同逻辑状态（包含初态）。预算耗尽不是无解证明。 */
    readonly maxNodes?: number;
    /** 可传目录摘要核对下载内容；有值但不符时拒绝求解/发放广告提示。 */
    readonly contentHash?: string;
    readonly useCache?: boolean;
}

export interface RouteSearch {
    /** 每帧调用一次；undefined 表示尚未完成。调用者负责真正让出帧。 */
    advance(maxExpansions?: number): HintResult | undefined;
    readonly result: HintResult | undefined;
    readonly visited: number;
    cancel(): void;
}

interface Path { command: Command; previous: Path | null }
interface Pending { state: State; path: Path | null }
const CACHE_LIMIT = 128;
const cache = new Map<string, HintResult>();

export function clearHintCache(): void { cache.clear(); }
export function hintCacheSize(): number { return cache.size; }

function route(path: Path | null): readonly Command[] {
    const result: Command[] = [];
    for (let link = path; link; link = link.previous) result.push(Object.freeze({ ...link.command }));
    return Object.freeze(result.reverse());
}

// 队列是初始后缀；入园先后不改变可选动作，闸门由车辆 node 派生。
function stateKey(state: State): string {
    return JSON.stringify([state.queue.length, state.vehicles.map(v => [v.id, v.node, v.passengers]), state.status]);
}

function validState(level: LevelDefinition, state: State): boolean {
    if (!state || !Array.isArray(state.queue) || !Array.isArray(state.vehicles) || !Array.isArray(state.arrived)) return false;
    if (!['playing', 'won', 'stuck'].includes(state.status) || state.vehicles.length !== level.vehicles.length) return false;
    const tail = level.queue.slice(level.queue.length - state.queue.length);
    if (state.queue.length > level.queue.length || tail.some((id, i) => state.queue[i] !== id)) return false;
    const animals = new Map(level.animals.map(animal => [animal.id, animal] as const));
    const all = [...state.queue, ...state.arrived];
    const occupied = new Set<string>();
    for (let i = 0; i < state.vehicles.length; i++) {
        const car = state.vehicles[i], spec = level.vehicles[i];
        if (!car || car.id !== spec.id || !Array.isArray(car.passengers)) return false;
        if (car.node !== null) {
            if ((car.node !== spec.start && !level.stops.includes(car.node)) || occupied.has(car.node)) return false;
            occupied.add(car.node);
        }
        if ((car.node === null || car.node === spec.start) && car.passengers.length) return false;
        let occupiedSeats = 0;
        for (const id of car.passengers) {
            const animal = animals.get(id);
            if (!animal || !animal.requiredFacilities.every(f => spec.facilities.includes(f))) return false;
            occupiedSeats += animal.seats;
        }
        if (occupiedSeats >= spec.capacity) return false;
        all.push(...car.passengers);
    }
    if (all.length !== level.animals.length || new Set(all).size !== all.length || all.some(id => !animals.has(id))) return false;
    const won = level.goals.every(id => state.arrived.includes(id));
    if (won !== (state.status === 'won')) return false;
    if (!won) {
        const active: State = { ...state, status: 'playing' };
        const canAct = level.vehicles.some(car => rescueRules.step(level, active, { type: 'selectVehicle', vehicle: car.id }).ok);
        if (canAct !== (state.status === 'playing')) return false;
    }
    return true;
}

/** 纯逻辑、可分帧运行的 BFS。只把已证明的解/无解放入有界 LRU。 */
export function createRouteSearch(level: LevelDefinition, state: State, options: HintOptions = {}): RouteSearch {
    let completed: HintResult | undefined;
    let count = 0;
    const maxNodes = options.maxNodes === undefined ? 2000 : options.maxNodes;
    let key = '';
    const useCache = options.useCache !== false;
    const pending: (Pending | undefined)[] = [];
    const seen = new Set<string>();
    let cursor = 0;
    let animals: Map<string, LevelDefinition['animals'][number]>;
    let vehicles: Map<string, LevelDefinition['vehicles'][number]>;
    let goals: Set<string>;

    const finish = (result: HintResult): HintResult => {
        completed = Object.freeze(result);
        if (useCache && key && (result.status === 'solved' || result.status === 'unsolvable')) {
            cache.delete(key);
            cache.set(key, completed);
            while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
        }
        pending.length = 0;
        seen.clear();
        return completed;
    };
    const invalid = (reason: string) => finish({ status: 'invalid', reason, visited: count });

    // 只排除容量/设施必败分支。忽略道路/闸门得到乐观上界，不会误杀可行解。
    function canDeliver(s: State): boolean {
        const waiting = s.queue.map(id => animals.get(id)!);
        const possible = new Set<string>();
        for (const car of s.vehicles) {
            if (car.node === null) continue;
            const vehicle = vehicles.get(car.id)!;
            const remaining = car.passengers.reduce((free, id) => free - animals.get(id)!.seats, vehicle.capacity);
            const compatible = waiting.filter(a => a.seats <= remaining &&
                a.requiredFacilities.every(f => vehicle.facilities.includes(f)));
            if (compatible.reduce((sum, a) => sum + a.seats, 0) < remaining) {
                if (car.passengers.some(id => goals.has(id))) return false;
                continue;
            }
            for (const a of compatible) possible.add(a.id);
        }
        return waiting.every(a => !goals.has(a.id) || possible.has(a.id));
    }

    try {
        if (!(maxNodes === Infinity || (Number.isSafeInteger(maxNodes) && maxNodes >= 1))) invalid('节点预算无效');
        else {
            rescueRules.initial(level);
            if (!validState(level, state)) invalid('棋盘快照无效');
            else {
                const hash = contentHash(JSON.stringify(level));
                if (options.contentHash !== undefined && options.contentHash !== hash) invalid('关卡内容摘要不符');
                else {
                    key = JSON.stringify([level.id, level.ruleVersion, hash, stateKey(state)]);
                    const old = useCache ? cache.get(key) : undefined;
                    if (old) {
                        cache.delete(key); cache.set(key, old);
                        completed = Object.freeze({ ...old, visited: 0, cached: true });
                    } else {
                        count = 1;
                        animals = new Map(level.animals.map(a => [a.id, a] as const));
                        vehicles = new Map(level.vehicles.map(v => [v.id, v] as const));
                        goals = new Set(level.goals);
                        if (state.status === 'won') finish({ status: 'solved', route: Object.freeze([]), visited: count });
                        else if (state.status === 'stuck' || !canDeliver(state)) finish({ status: 'unsolvable', visited: count });
                        else { pending.push({ state, path: null }); seen.add(stateKey(state)); }
                    }
                }
            }
        }
    } catch (error) { invalid(error instanceof Error ? error.message : '关卡配置无效'); }

    return {
        get result() { return completed; },
        get visited() { return count; },
        cancel() { if (!completed) invalid('搜索已取消'); },
        advance(maxExpansions = 64) {
            if (completed) return completed;
            if (!Number.isSafeInteger(maxExpansions) || maxExpansions < 1) return invalid('分帧预算无效');
            let expanded = 0;
            while (cursor < pending.length && expanded++ < maxExpansions) {
                const entry = pending[cursor++]!;
                for (const car of entry.state.vehicles) {
                    if (car.node === null) continue;
                    const command: Command = { type: 'selectVehicle', vehicle: car.id };
                    const step = rescueRules.step(level, entry.state, command);
                    if (!step.ok) continue;
                    const stateId = stateKey(step.state);
                    if (seen.has(stateId)) continue;
                    if (count >= maxNodes) return finish({ status: 'budget-exceeded', visited: count });
                    seen.add(stateId); count++;
                    const path: Path = { command, previous: entry.path };
                    if (step.state.status === 'won') return finish({ status: 'solved', route: route(path), visited: count });
                    if (step.state.status !== 'stuck' && canDeliver(step.state)) pending.push({ state: step.state, path });
                }
                pending[cursor - 1] = undefined;
            }
            if (cursor >= pending.length) return finish({ status: 'unsolvable', visited: count });
            return undefined;
        },
    };
}

/** 同步有界入口；UI 推荐 createRouteSearch 每帧 advance(64)。 */
export function searchRoute(level: LevelDefinition, state: State, options: HintOptions = {}): HintResult {
    const search = createRouteSearch(level, state, options);
    let result = search.result;
    while (!result) result = search.advance(64);
    return result;
}

/** 兼容离线求解/旧测试。无预算；生产 UI 禁止调用此入口。 */
export function findRoute(level: LevelDefinition, state: State): readonly Command[] | null {
    const result = searchRoute(level, state, { maxNodes: Infinity, useCache: false });
    return result.status === 'solved' ? result.route : null;
}

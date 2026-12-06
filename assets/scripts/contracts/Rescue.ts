/** 确定性运输规则。p0.1 冻结；p0.2 只增加由真实出站派生的闸门。 */
export type Id = string;

export interface RoadGate {
    readonly from: Id;
    readonly to: Id;
    /** 全部指定车辆 node===null 才开放，不保存独立开关状态。 */
    readonly requiresDeparted: readonly Id[];
}

export interface StopGate {
    readonly stop: Id;
    readonly requiresDeparted: readonly Id[];
}

export type ClosedGate =
    | { readonly kind: 'road'; readonly from: Id; readonly to: Id; readonly requiresDeparted: readonly Id[] }
    | { readonly kind: 'stop'; readonly stop: Id; readonly requiresDeparted: readonly Id[] };

export interface LevelDefinition {
    readonly id: Id;
    readonly ruleVersion: string;
    readonly animals: readonly {
        id: Id;
        species: string;
        seats: number;
        requiredFacilities: readonly string[];
    }[];
    readonly queue: readonly Id[];
    readonly vehicles: readonly {
        id: Id;
        capacity: number;
        facilities: readonly string[];
        start: Id;
    }[];
    readonly nodes: readonly Id[];
    readonly roads: readonly { from: Id; to: Id }[];
    readonly stops: readonly Id[];
    readonly exit: Id;
    readonly goals: readonly Id[];
    /** 仅 p0.2；引用已存在的有向边/停靠位。最多两个前置车，采用 AND。 */
    readonly roadGates?: readonly RoadGate[];
    readonly stopGates?: readonly StopGate[];
}

export interface State {
    readonly queue: readonly Id[];
    readonly vehicles: readonly {
        id: Id;
        node: Id | null;
        passengers: readonly Id[];
    }[];
    readonly arrived: readonly Id[];
    readonly status: 'playing' | 'won' | 'stuck';
}

export type Command = { readonly type: 'selectVehicle'; readonly vehicle: Id };
export type Event =
    | { readonly type: 'parked'; readonly vehicle: Id; readonly stop: Id }
    | { readonly type: 'boarded' | 'arrived'; readonly animal: Id; readonly vehicle: Id }
    | { readonly type: 'departed'; readonly vehicle: Id };

export type StepResult =
    | { readonly ok: true; readonly state: State; readonly events: readonly Event[] }
    | { readonly ok: false; readonly reason: 'blocked' | 'noStop' | 'capacity'
        | 'facility' | 'unavailable' | 'finished' }
    | { readonly ok: false; readonly reason: 'gate'; readonly gates: readonly ClosedGate[] };

export interface RescueRules {
    initial(level: LevelDefinition): State;
    step(level: LevelDefinition, state: State, command: Command): StepResult;
}

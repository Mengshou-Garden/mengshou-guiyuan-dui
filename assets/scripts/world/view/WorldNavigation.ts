export interface WorldPoint { x: number; z: number }
export interface WorldTarget extends WorldPoint { id: string; label: string; radius: number }
export interface WorldGateState { treeCleared: boolean; bridgeRepaired: boolean }
export interface WorldObstacle extends WorldPoint { radius?: number; halfX?: number; halfZ?: number }

/** The same world coordinates are used by meshes, navigation and interaction. */
export const WORLD_TARGETS: readonly WorldTarget[] = [
    { id: 'rabbit', label: '溪边的小兔', x: 8, z: 3, radius: 1.8 },
    { id: 'supply', label: '营地物资箱', x: -2, z: 3, radius: 1.5 },
    { id: 'rabbit-home', label: '兔子小屋', x: -9, z: 3, radius: 1.8 },
    { id: 'garage', label: '救援车工坊', x: -4.5, z: 9, radius: 2 },
    { id: 'board', label: '救援委托板', x: 4, z: 8, radius: 1.7 },
    { id: 'fallen-tree', label: '倒下的树干', x: 0, z: -2.7, radius: 1.8 },
    { id: 'monkey', label: '林间的小猴', x: -8, z: -9, radius: 1.8 },
    { id: 'monkey-home', label: '树冠乐园', x: -9, z: -14, radius: 1.8 },
    { id: 'cache', label: '伙伴发现的宝箱', x: 3, z: -9, radius: 1.5 },
    { id: 'penguin', label: '溪谷的企鹅', x: 9, z: -10, radius: 1.8 },
    { id: 'penguin-home', label: '清凉水池', x: 8, z: -15, radius: 1.8 },
    { id: 'bridge', label: '溪谷木桥', x: 0, z: -17, radius: 1.7 },
    { id: 'outpost', label: '远行观景台', x: 0, z: -24, radius: 2 },
];

export const WORLD_TREES: readonly WorldPoint[] = [
    {x:-15,z:12},{x:-14,z:5},{x:-15,z:-3},{x:-15,z:-10},{x:-14,z:-19},
    {x:15,z:12},{x:15,z:5},{x:15,z:-3},{x:15,z:-12},{x:14,z:-23},
    {x:-4,z:14},{x:5,z:13},{x:-12,z:-23},{x:7,z:-24},{x:-11,z:-6},
    {x:12,z:-6},{x:5,z:-5},{x:-6,z:-4},
];

export const WORLD_OBSTACLES: readonly WorldObstacle[] = [
    ...WORLD_TREES.map(p => ({...p, radius: 0.62})),
    {x:-9,z:9,halfX:2.7,halfZ:1.9},
    {x:-5.5,z:6.5,halfX:1.05,halfZ:1.9},
    {x:-9,z:0.4,halfX:1.9,halfZ:1.55},
    {x:-11.6,z:-14,halfX:1.65,halfZ:1.65},
    {x:11,z:-14.7,radius:2.1},
    {x:4,z:7.1,radius:0.35},
    {x:-2,z:2.25,halfX:0.5,halfZ:0.4},
    {x:3,z:-9.8,halfX:0.52,halfZ:0.4},
    {x:-10,z:-4,halfX:7.2,halfZ:0.32},{x:10,z:-4,halfX:7.2,halfZ:0.32},
    {x:-5,z:-25,radius:1.1},{x:9,z:0,radius:1.0},{x:-14,z:-16,radius:0.9},
];

const STEP = 0.5;
const RADIUS = 0.32;
const MIN_X = -17;
const MAX_X = 17;
const MIN_Z = -27;
const MAX_Z = 15;
const COLS = Math.round((MAX_X-MIN_X)/STEP)+1;
const ROWS = Math.round((MAX_Z-MIN_Z)/STEP)+1;

export function getWorldTarget(id: string): WorldTarget | undefined {
    return WORLD_TARGETS.find(target => target.id === id);
}

export function pointDistance(a: WorldPoint, b: WorldPoint): number {
    return Math.hypot(a.x-b.x,a.z-b.z);
}

export function worldWalkable(point: WorldPoint, gates: WorldGateState): boolean {
    const {x,z}=point;
    if (!Number.isFinite(x)||!Number.isFinite(z)||x<MIN_X||x>MAX_X||z<MIN_Z||z>MAX_Z) return false;
    // The woodland opens only after the visible fallen trunk is removed.
    if (!gates.treeCleared && z < -3.65) return false;
    // A real river occupies this strip. Only the repaired bridge provides a crossing.
    if (z < -18.05 && z > -20.45 && (!gates.bridgeRepaired || Math.abs(x)>1.1)) return false;
    for (const o of WORLD_OBSTACLES) {
        if (o.radius !== undefined) {
            if (Math.hypot(x-o.x,z-o.z)<o.radius+RADIUS) return false;
        } else if (Math.abs(x-o.x)<(o.halfX||0)+RADIUS && Math.abs(z-o.z)<(o.halfZ||0)+RADIUS) return false;
    }
    return true;
}

export function clearWorldSegment(a: WorldPoint,b: WorldPoint,gates: WorldGateState): boolean {
    const distance=pointDistance(a,b),count=Math.max(1,Math.ceil(distance/0.16));
    for(let i=0;i<=count;i++) {
        const t=i/count;
        if(!worldWalkable({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t},gates)) return false;
    }
    return true;
}

function cell(p: WorldPoint): {x:number;z:number} {
    return {x:Math.max(0,Math.min(COLS-1,Math.round((p.x-MIN_X)/STEP))),
        z:Math.max(0,Math.min(ROWS-1,Math.round((p.z-MIN_Z)/STEP)))};
}
function point(x:number,z:number):WorldPoint {return {x:MIN_X+x*STEP,z:MIN_Z+z*STEP};}
function key(x:number,z:number):number{return z*COLS+x;}

/** Bounded A* with diagonal corner checks, followed by collision-safe smoothing. */
export function findWorldPath(start: WorldPoint, end: WorldPoint, gates: WorldGateState): WorldPoint[] | null {
    if (!worldWalkable(start,gates) || !worldWalkable(end,gates)) return null;
    if(!gates.bridgeRepaired && (start.z < -20.45)!==(end.z < -20.45))return null;
    if(clearWorldSegment(start,end,gates)) return [{...end}];
    const a=cell(start),b=cell(end),startKey=key(a.x,a.z),endKey=key(b.x,b.z);
    const scores=new Map<number,number>([[startKey,0]]),parents=new Map<number,number>();
    const open=new Set<number>([startKey]),closed=new Set<number>();
    const valid=new Map<number,boolean>();
    const validCell=(x:number,z:number):boolean=>{
        if(x<0||x>=COLS||z<0||z>=ROWS)return false;
        const k=key(x,z);
        if(!valid.has(k))valid.set(k,worldWalkable(point(x,z),gates));
        return valid.get(k)!;
    };
    if(!validCell(a.x,a.z)||!validCell(b.x,b.z))return null;
    const directions=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    while(open.size) {
        let current=-1,best=Infinity;
        for(const k of open) {
            const x=k%COLS,z=Math.floor(k/COLS);
            const total=scores.get(k)!+Math.hypot(x-b.x,z-b.z);
            if(total<best){best=total;current=k;}
        }
        if(current===endKey) {
            const raw:WorldPoint[]=[{...end}];
            let k=current;
            while(k!==startKey){raw.unshift(point(k%COLS,Math.floor(k/COLS)));k=parents.get(k)!;}
            raw.unshift({...start});
            const smooth:WorldPoint[]=[];
            let i=0;
            while(i<raw.length-1){let j=raw.length-1;while(j>i+1&&!clearWorldSegment(raw[i],raw[j],gates))j--;smooth.push(raw[j]);i=j;}
            return smooth;
        }
        open.delete(current);closed.add(current);
        const x=current%COLS,z=Math.floor(current/COLS);
        for(const [dx,dz] of directions) {
            const nx=x+dx,nz=z+dz,k=key(nx,nz);
            if(closed.has(k)||!validCell(nx,nz))continue;
            if(dx&&dz&&(!validCell(x+dx,z)||!validCell(x,z+dz)))continue;
            if(!clearWorldSegment(point(x,z),point(nx,nz),gates))continue;
            const score=scores.get(current)!+Math.hypot(dx,dz);
            if(score<(scores.get(k)??Infinity)){scores.set(k,score);parents.set(k,current);open.add(k);}
        }
    }
    return null;
}

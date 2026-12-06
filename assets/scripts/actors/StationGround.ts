import { Color, Graphics, Node } from 'cc';
import type { Mission } from '../contracts/Presentation';
import type { LevelDefinition } from '../contracts/Rescue';
import { caption, scenePic } from '../ui/LockedUI';
import { art, ink, line, type Point } from './StationArt';

export interface Layout {
    twin:boolean;
    points: Map<string,Point>;
}

// Two parallel chains: rear -> front -> dedicated bay -> exit, with no cross road.
// Discover each chain by its directed edges; vehicle array order determines only its number.
export function layoutFor(mission:Mission):Layout {
    const l=mission.level;
    const points=new Map<string,Point>();
    for(const id of l.nodes){
        const [u,v]=mission.positions[id];
        points.set(id,[Math.round(125+830*u), Math.round(435+620*v)]);
    }
    if(l.vehicles.length!==4 || l.stops.length!==2 || l.roads.length!==6) return {twin:false,points};
    const starts=new Set(l.vehicles.map(v=>v.start));
    const chains=[...l.stops].sort((a,b)=>mission.positions[a][0]-mission.positions[b][0]).map(stop=>{
        const front=l.roads.find(edge=>edge.to===stop && starts.has(edge.from));
        const rear=front && l.roads.find(edge=>edge.to===front.from && starts.has(edge.from));
        return front && rear && l.roads.some(edge=>edge.from===stop&&edge.to===l.exit)
            ? [rear.from,front.from,stop] : [];
    });
    const used=new Set(chains.reduce((ids,chain)=>ids.concat(chain),[] as string[]));
    if(used.size!==6) return {twin:false,points};
    const anchors:Point[][]=[[[374,926],[426,677],[509,523]],[[793,919],[779,679],[687,523]]];
    chains.forEach((chain,side)=>chain.forEach((id,depth)=>points.set(id,anchors[side][depth])));
    points.set(l.exit,[607,454]);
    return {twin:true,points};
}

function guideLine(g:Graphics, a:Point,b:Point,spread:number,color:string):void {
    const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
    if(length<45)return;
    const ux=dx/length,uy=dy/length;
    for(const side of [-1,1]){
        const sx=a[0]-uy*spread*side,sy=a[1]+ux*spread*side;
        for(let at=25;at<length-19;at+=37){
            const end=Math.min(at+21,length-13);
            line(g,color,7,[sx+ux*at,sy+uy*at],[sx+ux*end,sy+uy*end]);
        }
    }
    if(length<58)return;
    const x=a[0]+dx*.48,y=a[1]+dy*.48;
    const tip:Point=[x+12*ux,y+12*uy];
    for(const side of [-1,1])line(g,'#F1DEAF',9,[x-19*ux+side*14*uy,y-19*uy-side*14*ux],tip);
}

export function paintGround(parent:Node,level:LevelDefinition,layout:Layout):void {
    const {points,twin}=layout;
    // The scene is a full page behind the separate control layers.
    scenePic(parent,'Courtyard','uistation',twin?'twin-yard':'forecourt',
        {height:1465,topCut:350,bottomCut:1250});
    if(twin)return; // Lane geometry is part of this reusable empty courtyard painting.
    const g=ink(parent,'Roads');
    for(const edge of level.roads)guideLine(g,points.get(edge.from)!,points.get(edge.to)!,level.vehicles.length<3?34:25,'#F9E9C4');
    for(const car of level.vehicles){
        const [x,y]=points.get(car.start)!;
        const w=level.vehicles.length===1?455:level.vehicles.length===2?180:145;
        g.lineWidth=7;g.strokeColor=new Color().fromHEX('#EBD5AA');g.roundRect(x-w/2,y-30,w,64,13);g.stroke();
    }
    level.stops.forEach((id,i)=>{
        const [x,y]=points.get(id)!;
        g.fillColor=new Color().fromHEX('#736656');g.roundRect(x-83,y-39,166,81,16);g.fill();
        g.lineWidth=8;g.strokeColor=new Color().fromHEX('#F4D695');g.roundRect(x-83,y-39,166,81,16);g.stroke();
        caption(parent,'Stop-'+id,level.stops.length===1?'停靠位':'停靠 '+(i+1),x-75,y-24,150,48,28,{bold:true,color:'#FFEBBF'});
    });
    const [x,y]=points.get(level.exit)!;
    art(parent,'ExitGate','exit',x-170,y-136,340,170);
}

export function paintTravelLane(parent:Node,layout:Layout,path:readonly string[]):void {
    const g=ink(parent,'ActiveLane');
    for(let i=1;i<path.length;i++)guideLine(g,layout.points.get(path[i-1])!,layout.points.get(path[i])!,25,'#F4C77B');
}

export function driveRoute(level: LevelDefinition, start:string, end:string, occupied:Set<string>):string[] {
    const pending=[start],parent=new Map<string,string|null>([[start,null]]);
    for(let i=0;i<pending.length;i++){
        const id=pending[i];
        if(id===end)break;
        for(const road of level.roads){
            if(road.from!==id || occupied.has(road.to) || parent.has(road.to) || (road.to===level.exit && end!==level.exit))continue;
            parent.set(road.to,id);pending.push(road.to);
        }
    }
    if(!parent.has(end))return [];
    const path:string[]=[];
    for(let id:string|null=end;id!==null;id=parent.get(id)!)path.push(id);
    return path.reverse();
}

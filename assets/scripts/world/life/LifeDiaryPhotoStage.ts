import type { Node } from 'cc';
import type { LifeState } from './LifeCore';
import type { V4AnimatedModel, WorldV4ModelFactory } from '../v4/WorldV4Models';
import { V4_LIFE_BRIDGE, type V4BuildingPlacement, type V4NavPoint } from '../v4/WorldV4Navigation';

export type LifeDiaryMemory = 'home' | 'harvest' | 'bridge';
interface PhotoPoint {x:number;y:number;z:number}
export interface LifeDiaryPhotoStage {
    memory:LifeDiaryMemory;node:Node;center:V4NavPoint;camera:PhotoPoint;look:PhotoPoint;
    animate(time:number):void;
    destroy():void;
}

/** Availability is projected from the real ledger. A photo never unlocks a memory. */
export function lifeDiaryPhotoAvailable(life:LifeState|undefined,memory:LifeDiaryMemory):boolean {
    if(!life)return false;
    if(memory==='home')return life.completedSteps.includes('life-15-feed')&&life.buildings.warmhouse.complete&&life.animals.rabbit.rescued;
    if(memory==='harvest')return life.crops.harvests>0&&(life.v61?.firstHarvest.status!=='picked');
    return memory==='bridge'&&life.buildings.bridge.complete;
}

/** A current commemorative pose in the actual unlocked environment, never a
 * claimed historical screenshot. Only temporary articulated display actors are
 * cloned; the keeper, animals, NPC duties and all progress remain untouched. */
export function createLifeDiaryPhotoStage(factory:WorldV4ModelFactory,parent:Node,life:LifeState|undefined,
    memory:LifeDiaryMemory,buildings:readonly V4BuildingPlacement[]):LifeDiaryPhotoStage|null {
    if(!lifeDiaryPhotoAvailable(life,memory)||!life)return null;
    const building=buildings.find(b=>b.id==='life-warmhouse');
    if(memory==='home'&&!building)return null;
    let origin:V4NavPoint,front:V4NavPoint,cameraDistance:number,actorDistance:number,lookDistance:number;
    if(memory==='home'){
        const yaw=(life.buildings.warmhouse.placement==='near-care'?180:90)*Math.PI/180;
        origin={x:building!.x,z:building!.z};front={x:Math.sin(yaw),z:Math.cos(yaw)};
        cameraDistance=17;actorDistance=5.35;lookDistance=2.75;
    }else if(memory==='harvest'){
        origin={x:-92.3,z:-61.4};front={x:0,z:1};cameraDistance=13.5;actorDistance=3.4;lookDistance=1.3;
    }else{
        origin={x:V4_LIFE_BRIDGE.x,z:V4_LIFE_BRIDGE.z};front={x:0,z:1};cameraDistance=18.5;actorDistance=5.9;lookDistance=2.5;
    }
    const right={x:front.z,z:-front.x},at=(forward:number,side:number)=>({x:origin.x+front.x*forward+right.x*side,z:origin.z+front.z*forward+right.z*side});
    const center=at(lookDistance,0),base=factory.groundHeight(origin.x,origin.z),cam=at(cameraDistance,-2.7);
    const camera={...cam,y:base+(memory==='bridge'?7.2:5.7)},look={...center,y:base+(memory==='home'?1.6:.85)};
    const node=factory.group(parent,'LifeDiaryPhoto_'+memory),actors:V4AnimatedModel[]=[];
    let destroyed=false;
    try{
        const place=(actor:V4AnimatedModel,forward:number,side:number,scale=1)=>{
            const p=at(forward,side);actor.node.setPosition(p.x,factory.groundHeight(p.x,p.z),p.z);
            actor.node.setRotationFromEuler(0,Math.atan2(camera.x-p.x,camera.z-p.z)*180/Math.PI,0);
            actor.node.setScale(scale,scale,scale);actors.push(actor);return actor;
        };
        const ranger=factory.ranger(node);ranger.node.name='DiaryKeeper';place(ranger,actorDistance,-.90);
        const npc=factory.npc(node,memory==='home'?'zhou':memory==='harvest'?'he':'liang');
        npc.node.name='DiaryCompanion_'+(memory==='home'?'zhou':memory==='harvest'?'he':'liang');npc.setActivity('welcome');place(npc,actorDistance,1.0);
        if(memory==='home'){
            const animal=life.animals.rabbit,scale=animal.stage==='grown'?1.16:animal.stage==='growing'?.98:.78;
            place(factory.animal(node,'rabbit','DiaryMillet'),actorDistance+.75,.05,scale);
        }
        const stage:LifeDiaryPhotoStage={memory,node,center,camera,look,animate(time){if(!destroyed)actors.forEach((actor,i)=>actor.animate(time+i*.4,false,false));},destroy(){if(destroyed)return;destroyed=true;factory.release(node);}};
        stage.animate(0);return stage;
    }catch(error){factory.release(node);throw error;}
}

import { Node } from 'cc';
import { WorldV4Geometry } from '../v4/WorldV4Geometry';
import { V4_LIFE_BRIDGE, v4Distance, type V4NavPoint, type WorldV4Navigation } from '../v4/WorldV4Navigation';
import type { WorldV4ModelFactory, V4AnimatedModel } from '../v4/WorldV4Models';
import type { LifeState } from './LifeCore';
import { getLifeNpcVisits, getLifeSceneFacts, type LifeNpcId, type LifeNpcActivity } from './LifeNpcState';

interface NpcActor { model: V4AnimatedModel & {setActivity(activity:string):void}; point:V4NavPoint; path:V4NavPoint[]; key:string; dutyKey:string; heading:number; activity:LifeNpcActivity; tools:Record<string,Node> }
/** One instance per identity, shared facts and actual ground navigation. No rewards live here. */
export class LifeNpcScenery {
    private readonly actors=new Map<LifeNpcId,NpcActor>();
    private life:LifeState|undefined;private time=0;private servicePhase='';private presentationHidden=false;
    constructor(private readonly factory:WorldV4ModelFactory,private readonly parent:Node,private readonly nav:WorldV4Navigation){}
    apply(life:LifeState|undefined):void {
        const phase=life?.v61?.tutorial.servicePhase||'town';
        // The explicitly chosen shuttle is a scene transition, so the doctor travels with the patient.
        if(this.servicePhase==='camp'&&phase==='nursery'){const doctor=this.actors.get('lin');if(doctor){this.factory.release(doctor.model.node);this.actors.delete('lin');}}
        this.servicePhase=phase;this.life=life;
    }
    // Use an explicit array snapshot for Creator's loose spread transform.
    get visibleTargets() {
        const visits = getLifeNpcVisits(this.life);
        return Array.from(this.actors).filter(([, actor]) => actor.model.node.active).map(([id, actor]) => {
            const visit = visits.find(item => item.id === id)!;
            return { npcId: id, targetId: visit.targetId, label: visit.name, position: { ...actor.point } };
        });
    }
    get stats() {
        return Array.from(this.actors, ([id, actor]) => ({
            id, x: actor.point.x, z: actor.point.z, visible: actor.model.node.active,
            activity: actor.activity, moving: actor.path.length > 0,
        }));
    }
    get staff(){const a=this.actors.get('lan');if(!a)return null;const role=this.life?.staff.role;return {x:a.point.x,z:a.point.z,visible:a.model.node.active,care:!!this.life?.staff.hired&&role==='care',clean:!!this.life?.staff.hired&&role==='clean',guide:!!this.life?.staff.hired&&role==='guide'};}
    setPresentationHidden(hidden:boolean):void{this.presentationHidden=hidden;if(hidden)for(const actor of this.actors.values())actor.model.node.active=false;}
    private prop(parent:Node,name:string,geometry:WorldV4Geometry):Node{return this.factory.mesh(parent,name,geometry);}
    private create(id:LifeNpcId,p:V4NavPoint):NpcActor {
        const model=this.factory.npc(this.parent,id),tools:Record<string,Node>={};
        const wood='#ad8552',cream='#efe1b8',metal='#6c7e70';
        tools.paper=this.prop(model.node,'NpcFieldNotes',new WorldV4Geometry().box(.18,1.20,.56,.48,.33,.045,cream,0,.025).box(.18,1.23,.589,.27,.035,.015,'#65875e'));
        tools.pack=this.prop(model.node,'NpcCarePackStock',new WorldV4Geometry().box(.26,1.12,.58,.31,.27,.23,'#d6d7b8',0,.035).box(.26,1.13,.71,.20,.09,.025,'#668b62',0,.012));
        tools.sample=this.prop(model.node,'NpcWaterSampleJar',new WorldV4Geometry().cylinder(.28,.78,.64,.10,.10,.22,'#a8c2b7',12).cylinder(.28,.91,.64,.12,.12,.04,cream,12));
        tools.rule=this.prop(model.node,'NpcMeasuringRule',new WorldV4Geometry().box(0,1.10,.57,.85,.055,.06,'#d9bd7d'));
        tools.plank=this.prop(model.node,'NpcCarriedTimber',new WorldV4Geometry().surface(1).box(0,1.12,.60,1.8,.14,.22,wood,0,.025));
        tools.can=this.prop(model.node,'NpcWateringCan',new WorldV4Geometry().cylinder(.4,.82,.56,.17,.19,.32,metal,12).pipe({x:.55,y:.84,z:.57},{x:.80,y:.7,z:.70},.04,metal,8).ring(.40,1.02,.56,.16,.024,'#bfaa71',16));
        tools.broom=this.prop(model.node,'NpcFieldBroom',new WorldV4Geometry().pipe({x:.4,y:1.1,z:.5},{x:.48,y:.17,z:.64},.025,wood,7).box(.48,.15,.64,.36,.25,.15,'#b9a45e',0,.035));
        const cart=new WorldV4Geometry().surface(1).box(0,.45,1.14,1.08,.15,.85,wood,0,.04).box(0,.68,1.54,1.08,.40,.08,wood).pipe({x:-.43,y:.55,z:.81},{x:-.32,y:1.12,z:.46},.045,wood,8).pipe({x:.43,y:.55,z:.81},{x:.32,y:1.12,z:.46},.045,wood,8);
        for(const x of [-.53,.53])for(const z of [.91,1.39])cart.sphere(x,.22,z,.12,.17,.16,'#5e5941',0,10,7);
        tools.cart=this.prop(model.node,'NpcWorkingHandcart',cart);
        for(const tool of Object.values(tools))tool.active=false;
        return {model,point:{...p},path:[],key:'',dutyKey:'',heading:0,activity:'welcome',tools};
    }
    update(time:number,center:V4NavPoint):void {
        const dt=Math.max(0,Math.min(.1,time-this.time));this.time=time;if(!this.life||this.presentationHidden)return;
        const flags=this.life.buildings.bridge.complete?[V4_LIFE_BRIDGE.flag]:[];
        for(const visit of getLifeNpcVisits(this.life)){
            const desired=this.nav.nearestWalkable(visit.position,{flags},3.2)||visit.position;
            const distance=v4Distance(center,desired);let actor=this.actors.get(visit.id);
            if(!actor&&distance<68){actor=this.create(visit.id,desired);this.actors.set(visit.id,actor);}
            if(!actor)continue;
            if(distance>102&&v4Distance(center,actor.point)>102){this.factory.release(actor.model.node);this.actors.delete(visit.id);continue;}
            actor.model.node.active=Math.min(distance,v4Distance(center,actor.point))<88;if(!actor.model.node.active)continue;
            // A discovered-landmark arrival must not leave a quest service walking from a distant old routine.
            // Reposition only while the old actor is outside the visible play area; never duplicate it.
            if(visit.required&&distance<18&&v4Distance(center,actor.point)>38){actor.point={...desired};actor.path=[];}
            const key=`${visit.targetId}:${desired.x}:${desired.z}`;
            if(actor.key!==key){
                const oldVisible=v4Distance(center,actor.point)<65;
                if(!oldVisible&&distance<65)actor.point={...desired};
                else actor.path=this.nav.path(actor.point,desired,{flags})||[];
                actor.key=key;
            }
            if(!actor.path.length&&['rail-check','push-cart','carry-planks'].includes(visit.activity)&&this.life.buildings.bridge.complete){
                const cycle=Math.floor(time/18),dutyKey=visit.targetId+':'+cycle;
                if(time%18<9&&actor.dutyKey!==dutyKey){const p={x:64,z:cycle%2===0?-87.3:-79.7};actor.path=this.nav.path(actor.point,p,{flags})||[];actor.dutyKey=dutyKey;}
            }
            let moving=false;
            if(actor.path.length){const p=actor.path[0],d=v4Distance(actor.point,p),amount=Math.min(d,dt*1.65);if(d>.001){const next={x:actor.point.x+(p.x-actor.point.x)*amount/d,z:actor.point.z+(p.z-actor.point.z)*amount/d};if(this.nav.walkable(next,{flags})){actor.heading=Math.atan2(p.x-actor.point.x,p.z-actor.point.z)*180/Math.PI;actor.point=next;moving=amount>0;}else actor.path=[];}if(d<.08||amount===d)actor.path.shift();}
            const facts=getLifeSceneFacts(this.life);let activity=visit.activity;
            if(!moving&&Math.floor(time/9)%2===1){
                if(visit.id==='liang'&&activity==='measure')activity='hammer';
                if(visit.id==='tang')activity=facts.creditState==='owed'?'debt-board':'stock-shelf';
                if(visit.id==='lan')activity=visit.targetId==='life-monkey'?'track-check':this.life.staff.role==='guide'?'welcome':'fence-work';
                if(visit.id==='he'&&visit.targetId==='life-garden')activity=facts.secondPlot?'water-plot':'ripe-wave';
            }
            actor.activity=activity;actor.model.setActivity(activity);
            actor.model.node.setPosition(actor.point.x,this.factory.groundHeight(actor.point.x,actor.point.z),actor.point.z);
            const facing=activity==='water-check'?Math.atan2(110-actor.point.x,-105-actor.point.z)*180/Math.PI:activity==='bell-touch'?180:visit.id==='lin'?15:visit.id==='tang'?-20:30;
            actor.model.node.setRotationFromEuler(0,moving?actor.heading:facing,0);
            actor.model.animate(time,moving,false);
            const shown=moving?(activity==='push-cart'?'cart':activity==='carry-planks'?'plank':''):({measure:'rule','care-chart':'paper','debt-board':'paper','stock-shelf':'pack','cabinet-view':'paper','carry-planks':'plank','push-cart':'cart','water-plot':'can','water-check':'sample','farm-work':'broom','fence-work':'broom'} as Record<string,string>)[activity]||'';
            for(const [id,tool]of Object.entries(actor.tools))tool.active=id===shown;
            if(actor.tools.can.active)actor.tools.can.setRotationFromEuler(0,0,Math.sin(time*2)*8);
            if(actor.tools.broom.active)actor.tools.broom.setRotationFromEuler(0,Math.sin(time*2)*10,0);
            if(actor.tools.pack.active)actor.tools.pack.setPosition(0,Math.sin(time*2)*.08,0);
        }
    }
    destroy():void{for(const a of this.actors.values())this.factory.release(a.model.node);this.actors.clear();}
}

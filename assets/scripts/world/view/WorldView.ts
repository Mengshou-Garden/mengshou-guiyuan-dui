import { Camera, Color, Layers, Node, Vec3, geometry } from 'cc';
import { WorldGeometry } from './WorldGeometry';
import { WorldModelFactory } from './WorldModels';
import type { AnimatedWorldModel, VehicleWorldModel } from './WorldModels';
import { WORLD_TARGETS, findWorldPath, getWorldTarget, pointDistance, worldWalkable, clearWorldSegment } from './WorldNavigation';
import type { WorldGateState, WorldPoint, WorldTarget } from './WorldNavigation';

export interface WorldVisualState {
    rescuedPets:readonly string[];
    companion:string|null;
    vehicleModules:readonly string[];
    builtHomes:readonly string[];
    treeCleared:boolean;
    bridgeRepaired:boolean;
    homeLevels?:Record<string,number>;
}
export interface WorldViewCallbacks {onArrived?:(targetId:string)=>void}

interface PetActor {
    kind:string;model:AnimatedWorldModel;position:WorldPoint;path:WorldPoint[];
    nextDecision:number;home:boolean;following:boolean;
}
interface SavedCamera {camera:Camera;priority:number;clearFlags:number;visibility:number}

/** A real perspective 3D scene. Task/reward state is owned entirely by WorldCore. */
export class WorldView {
    readonly root:Node;
    private readonly factory:WorldModelFactory;
    private readonly worldCamera:Camera;
    private readonly cameraNode:Node;
    private readonly savedCameras:SavedCamera[]=[];
    private readonly ranger:AnimatedWorldModel;
    private readonly bus:VehicleWorldModel;
    private readonly pets:PetActor[]=[];
    private readonly homes:Record<string,Node>;
    private readonly foundations:Record<string,Node>;
    private readonly homeDecor:Record<string,Node[]>={};
    private readonly fallenTree:Node;
    private readonly bridge:Node;
    private readonly objective:Node;
    private readonly objectiveArrow:Node;
    private readonly destination:Node;
    private readonly ray:geometry.Ray;
    private readonly cameraLook:Vec3;
    private readonly cameraPosition:Vec3;
    private gates:WorldGateState={treeCleared:false,bridgeRepaired:false};
    private progress:WorldVisualState={rescuedPets:[],companion:null,vehicleModules:[],builtHomes:[],treeCleared:false,bridgeRepaired:false};
    private position:WorldPoint={x:4,z:5.5};
    private path:WorldPoint[]=[];
    private arrivalTarget:string|null=null;
    private objectiveId:string|null=null;
    private focusPoint:WorldPoint|null=null;
    private time=0;
    private yaw=0.32;
    private zoom=1;
    private destroyed=false;
    private celebration=0;

    constructor(scene:Node,private readonly callbacks:WorldViewCallbacks={}) {
        this.factory=new WorldModelFactory();
        let createdRoot:Node|undefined;
        try {
        this.root=createdRoot=new Node('Mengshou3DWorld');this.root.layer=Layers.Enum.DEFAULT;scene.addChild(this.root);
        this.ray=new geometry.Ray();this.cameraLook=new Vec3(4,.4,3.3);this.cameraPosition=new Vec3();
        const cameras=scene.getComponentsInChildren(Camera);
        for(const camera of cameras){
            this.savedCameras.push({camera,priority:camera.priority,clearFlags:camera.clearFlags,visibility:camera.visibility});
            camera.priority=20+camera.priority;
            camera.clearFlags=Camera.ClearFlag.DEPTH_ONLY;
            camera.visibility=camera.visibility&~Layers.Enum.DEFAULT;
        }
        this.cameraNode=this.factory.group(this.root,'WorldCamera');
        this.worldCamera=this.cameraNode.addComponent(Camera);
        this.worldCamera.priority=-10;
        this.worldCamera.projection=Camera.ProjectionType.PERSPECTIVE;
        this.worldCamera.visibility=Layers.Enum.DEFAULT;
        this.worldCamera.clearFlags=Camera.ClearFlag.SOLID_COLOR;
        this.worldCamera.clearColor=new Color(184,220,212,255);
        this.worldCamera.fov=46;this.worldCamera.near=.1;this.worldCamera.far=180;

        this.factory.ground(this.root);
        const camp=this.factory.camp(this.root);
        this.homes=camp.homes;this.foundations=camp.foundations;this.fallenTree=camp.tree;this.bridge=camp.bridge;
        this.bus=this.factory.vehicle(this.root);this.bus.node.setPosition(-5.5,0,6.5);
        this.ranger=this.factory.ranger(this.root);this.ranger.node.setPosition(this.position.x,0,this.position.z);
        for(const kind of ['rabbit','monkey','penguin']){
            const target=getWorldTarget(kind)!,model=this.factory.animal(this.root,kind);
            model.node.setPosition(target.x,0,target.z);
            this.pets.push({kind,model,position:{x:target.x,z:target.z},path:[],nextDecision:1+this.pets.length,home:false,following:false});
        }
        this.buildHomeDecor();
        this.objective=this.factory.group(this.root,'ObjectiveMarker');
        this.factory.mesh(this.objective,'GoldObjectiveRing',new WorldGeometry().ring(0,.09,0,.82,.045,'#f6d68b',32));
        this.objectiveArrow=this.factory.mesh(this.objective,'ObjectiveBeacon',new WorldGeometry()
            .sphere(0,0,0,.18,.26,.18,'#f9db91',0,10,6)
            .cylinder(0,-.27,0,.025,.10,.25,'#fff0b8',8));
        this.objective.active=false;
        this.destination=this.factory.mesh(this.root,'WalkingDestination',new WorldGeometry().ring(0,.085,0,.24,.022,'#fff1bf',20));
        this.destination.active=false;
        this.setProgress(this.progress);
        this.updateCamera(1);
        }catch(cause){
            if(createdRoot)this.disposeRoot(createdRoot);
            this.restoreCameras();this.factory.destroy();throw cause;
        }
    }

    get playerPosition():WorldPoint{return {...this.position};}
    get camera():Camera{return this.worldCamera;}
    get moving():boolean{return this.path.length>0;}
    get meshStats():{meshes:number;triangles:number}{return {meshes:this.factory.meshCount,triangles:this.factory.triangles};}
    getTarget(id:string):WorldTarget|undefined{return getWorldTarget(id);}
    distanceToTarget(id:string):number {const target=getWorldTarget(id);return target?pointDistance(this.position,target):Infinity;}
    targets():readonly WorldTarget[]{return WORLD_TARGETS;}

    pointFromScreen(screenX:number,screenY:number):WorldPoint|null {
        if(this.destroyed||!Number.isFinite(screenX)||!Number.isFinite(screenY))return null;
        this.worldCamera.screenPointToRay(screenX,screenY,this.ray);
        if(Math.abs(this.ray.d.y)<1e-6)return null;
        const distance=(.075-this.ray.o.y)/this.ray.d.y;
        if(distance<=0||distance>180)return null;
        const point={x:this.ray.o.x+this.ray.d.x*distance,z:this.ray.o.z+this.ray.d.z*distance};
        return Number.isFinite(point.x)&&Number.isFinite(point.z)?point:null;
    }

    moveToPoint(x:number,z:number):boolean {
        if(this.destroyed)return false;
        const route=findWorldPath(this.position,{x,z},this.gates);
        if(!route)return false;
        this.path=route;this.arrivalTarget=null;this.focusPoint=null;
        this.destination.active=true;this.destination.setPosition(x,.02,z);return true;
    }
    moveToTarget(id:string):boolean {
        const target=getWorldTarget(id);
        if(!target||!this.moveToPoint(target.x,target.z))return false;
        this.arrivalTarget=id;return true;
    }
    stop():void {this.path=[];this.arrivalTarget=null;this.destination.active=false;}
    rotateCamera(deltaDegrees:number):void {
        if(Number.isFinite(deltaDegrees)){this.yaw+=deltaDegrees*Math.PI/180;this.focusPoint=null;}
    }
    zoomCamera(delta:number):void {if(Number.isFinite(delta))this.zoom=Math.max(.7,Math.min(1.4,this.zoom+delta));}
    resetCamera():void {this.yaw=.32;this.zoom=1;this.focusPoint=null;}
    focus(id:string):void {const target=getWorldTarget(id);if(target)this.focusPoint={x:target.x,z:target.z};}
    setObjectiveTarget(id:string|null):void {
        this.objectiveId=id;
        const target=id?getWorldTarget(id):undefined;
        this.objective.active=!!target;
        if(target)this.objective.setPosition(target.x,0,target.z);
    }
    celebrate():void {this.celebration=1.35;}

    setProgress(state:WorldVisualState):void {
        this.progress={...state,rescuedPets:[...state.rescuedPets],vehicleModules:[...state.vehicleModules],builtHomes:[...state.builtHomes]};
        this.gates={treeCleared:state.treeCleared,bridgeRepaired:state.bridgeRepaired};
        this.fallenTree.active=!state.treeCleared;this.bridge.active=state.bridgeRepaired;
        for(const id of Object.keys(this.homes)){
            const built=state.builtHomes.includes(id);
            this.homes[id].active=built;this.foundations[id].active=!built;
            const level=built?Math.max(1,state.homeLevels?.[id]||1):0;
            this.homeDecor[id].forEach((node,index)=>node.active=level>=index+2);
        }
        for(const id of Object.keys(this.bus.modules))this.bus.modules[id].active=state.vehicleModules.includes(id);
        const tireScale=state.vehicleModules.includes('tires')?1.15:1;
        for(const wheel of this.bus.wheels)wheel.setScale(1,tireScale,tireScale);
        for(const pet of this.pets){
            const rescued=state.rescuedPets.includes(pet.kind),following=rescued&&state.companion===pet.kind;
            if(rescued!==pet.home){
                const target=getWorldTarget(rescued?pet.kind+'-home':pet.kind)!;
                pet.position={x:target.x,z:target.z};pet.path=[];pet.home=rescued;
                pet.model.node.setPosition(pet.position.x,0,pet.position.z);
            }
            if(following!==pet.following){pet.following=following;pet.nextDecision=0;pet.path=[];}
        }
        if(!worldWalkable(this.position,this.gates)){
            // Progress only opens gates in normal play; this protects imported/backwards previews.
            this.position={x:4,z:5.5};this.ranger.node.setPosition(4,0,5.5);this.stop();
        }
    }

    update(delta:number):void {
        if(this.destroyed)return;
        const dt=Math.max(0,Math.min(Number.isFinite(delta)?delta:0,.1));
        this.time+=dt;this.celebration=Math.max(0,this.celebration-dt);
        const moving=this.advance(this.position,this.path,3.8*dt);
        if(moving){
            this.ranger.node.setPosition(this.position.x,this.walkHeight(this.position),this.position.z);
            if(this.path.length){const next=this.path[0];this.face(this.ranger.node,next.x-this.position.x,next.z-this.position.z,dt);}
        }
        this.ranger.animate(this.time,moving,this.celebration>0);
        if(!this.path.length&&this.destination.active){
            this.destination.active=false;
            const id=this.arrivalTarget;this.arrivalTarget=null;
            if(id&&this.distanceToTarget(id)<=getWorldTarget(id)!.radius)this.callbacks.onArrived?.(id);
        }
        for(const pet of this.pets)this.updatePet(pet,dt);
        if(this.objectiveId){this.objectiveArrow.setPosition(0,2.15+Math.sin(this.time*2.8)*.13,0);this.objectiveArrow.setRotationFromEuler(0,this.time*40,0);}
        this.updateCamera(dt);
    }

    private advance(position:WorldPoint,path:WorldPoint[],distance:number):boolean {
        let moved=false;
        while(distance>0&&path.length){
            const next=path[0],remaining=pointDistance(position,next);
            if(remaining<.025){position.x=next.x;position.z=next.z;path.shift();continue;}
            const step=Math.min(distance,remaining),ratio=step/remaining;
            const candidate={x:position.x+(next.x-position.x)*ratio,z:position.z+(next.z-position.z)*ratio};
            if(!clearWorldSegment(position,candidate,this.gates)){path.length=0;break;}
            position.x=candidate.x;position.z=candidate.z;distance-=step;moved=true;
            if(step>=remaining-.001)path.shift();
        }
        return moved;
    }
    private face(node:Node,dx:number,dz:number,dt:number):void {
        if(Math.abs(dx)+Math.abs(dz)<.005)return;
        const target=Math.atan2(dx,dz)*180/Math.PI,current=node.eulerAngles.y;
        const diff=((target-current+540)%360)-180;
        node.setRotationFromEuler(0,current+diff*Math.min(1,dt*12),0);
    }
    private updatePet(pet:PetActor,dt:number):void {
        if(this.time>=pet.nextDecision){
            pet.nextDecision=this.time+(pet.following ? 0.65 : 3.2);
            if(pet.following){
                if(pointDistance(pet.position,this.position)>1.55){
                    const last=this.position;
                    const route=findWorldPath(pet.position,last,this.gates);
                    pet.path=route||[];
                }else pet.path=[];
            }else if(pet.home){
                const home=getWorldTarget(pet.kind+'-home')!;
                const angle=this.time*.37+this.pets.indexOf(pet)*2;
                const candidate={x:home.x+Math.sin(angle)*.65,z:home.z+Math.cos(angle)*.6};
                pet.path=findWorldPath(pet.position,candidate,this.gates)||[];
            }
        }
        const old={...pet.position};
        if(pet.following&&pointDistance(pet.position,this.position)<1.15)pet.path=[];
        const moving=this.advance(pet.position,pet.path,(pet.following?4.2:.65)*dt);
        pet.model.node.setPosition(pet.position.x,this.walkHeight(pet.position),pet.position.z);
        if(moving)this.face(pet.model.node,pet.position.x-old.x,pet.position.z-old.z,dt);
        else if(pointDistance(pet.position,this.position)<3)this.face(pet.model.node,this.position.x-pet.position.x,this.position.z-pet.position.z,dt*.5);
        pet.model.animate(this.time+this.pets.indexOf(pet)*.8,moving,this.celebration>0&&pointDistance(pet.position,this.position)<4);
    }
    private updateCamera(dt:number):void {
        const focus=this.focusPoint||this.position;
        const speed=1-Math.exp(-Math.min(dt,1)*5);
        this.cameraLook.x+=(focus.x-this.cameraLook.x)*speed;
        this.cameraLook.z+=(focus.z-2.2-this.cameraLook.z)*speed;
        this.cameraLook.y=.5;
        this.cameraPosition.set(this.cameraLook.x+Math.sin(this.yaw)*19*this.zoom,22*this.zoom,this.cameraLook.z+Math.cos(this.yaw)*19*this.zoom);
        this.cameraNode.setPosition(this.cameraPosition);this.cameraNode.lookAt(this.cameraLook);
    }
    private walkHeight(point:WorldPoint):number {
        if(this.gates.bridgeRepaired&&Math.abs(point.x)<1.3&&point.z<-17.6&&point.z>-21.05)return .25;
        return .04;
    }
    private buildHomeDecor():void {
        for(const id of ['rabbit-home','monkey-home','penguin-home']){
            const target=getWorldTarget(id)!,x=target.x,z=target.z;
            const second=new WorldGeometry();
            for(const dx of [-1.1,1.1]){
                second.box(x+dx,.19,z+.7,.6,.38,.65,'#c3a674',0,.06)
                    .sphere(x+dx,.4,z+.7,.35,.2,.35,'#8ba861',0,8,5)
                    .sphere(x+dx,.59,z+.7,.18,.13,.18,'#f0c97f',0,8,5);
            }
            const third=new WorldGeometry();
            third.box(x,.18,z+1.25,1.3,.25,.75,'#d9be86',0,.06)
                .box(x,.34,z+1.25,1.4,.1,.82,'#f0ddab',0,.035)
                .sphere(x-.3,.48,z+1.2,.17,.16,.17,'#e5b365',0,8,5)
                .sphere(x+.25,.48,z+1.25,.17,.16,.17,'#c68f5b',0,8,5);
            this.homeDecor[id]=[this.factory.mesh(this.root,id+'-FlowerPlanters',second),this.factory.mesh(this.root,id+'-PicnicCorner',third)];
        }
    }

    destroy():void {
        if(this.destroyed)return;this.destroyed=true;
        this.disposeRoot(this.root);
        this.restoreCameras();this.factory.destroy();
    }
    private disposeRoot(root:Node):void {
        for(const action of [()=>{root.active=false;},()=>root.removeFromParent(),()=>root.destroy()]){
            try{action();}catch(cause){console.warn('3D 场景清理失败',cause);}
        }
    }
    private restoreCameras():void {
        for(const saved of this.savedCameras)if(saved.camera.isValid){
            for(const action of [()=>{saved.camera.priority=saved.priority;},()=>{saved.camera.clearFlags=saved.clearFlags;},()=>{saved.camera.visibility=saved.visibility;}]){
                try{action();}catch(cause){console.warn('界面相机恢复失败',cause);}
            }
        }
    }
}

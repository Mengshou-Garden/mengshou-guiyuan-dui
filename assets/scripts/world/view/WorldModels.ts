import { Color, Layers, Material, Mesh, MeshRenderer, Node, utils } from 'cc';
import { WorldGeometry } from './WorldGeometry';
import type { WorldGeometryData } from './WorldGeometry';
import { WORLD_TREES } from './WorldNavigation';

export interface AnimatedWorldModel {
    node:Node; body:Node; limbs:Node[]; ears:Node[];
    animate(time:number,moving:boolean,celebrating?:boolean):void;
}
export interface VehicleWorldModel {node:Node;modules:Record<string,Node>;wheels:Node[]}

export function supportsWorld3D():boolean {
    const u=utils as unknown as {createMesh?:unknown;MeshUtils?:{createMesh?:unknown}};
    return typeof MeshRenderer==='function'&&typeof Material==='function'&&typeof Mesh==='function'
        &&(typeof u?.createMesh==='function'||typeof u?.MeshUtils?.createMesh==='function');
}

/** All meshes share an opaque vertex-colour material. Static decorations are batched. */
export class WorldModelFactory {
    private readonly material:Material;
    private readonly meshes:Mesh[]=[];
    private disposed=false;
    triangles=0;
    meshCount=0;

    constructor() {
        if(!supportsWorld3D())throw new Error('当前运行库未包含 Cocos 3D 模块，请重新构建完整 3D 工程。');
        this.material=new Material();
        try{
            this.material.initialize({effectName:'builtin-unlit',defines:{USE_VERTEX_COLOR:true}});
            this.material.setProperty('mainColor',new Color(255,255,255,255));
        }catch(cause){
            try{this.material.destroy();}catch(cleanup){console.warn('3D 材质清理失败',cleanup);}
            throw cause;
        }
    }

    group(parent:Node,name:string):Node {
        const node=new Node(name);
        try{node.layer=Layers.Enum.DEFAULT;parent.addChild(node);return node;}
        catch(cause){try{node.destroy();}catch(cleanup){console.warn('3D 节点清理失败',cleanup);}throw cause;}
    }

    mesh(parent:Node,name:string,shape:WorldGeometry):Node {
        const node=this.group(parent,name),geometry=shape.data;
        if(!geometry.indices.length)return node;
        const u=utils as unknown as {createMesh?:(g:WorldGeometryData,m?:Mesh,o?:{calculateBounds:boolean})=>Mesh;
            MeshUtils?:{createMesh:(g:WorldGeometryData,m?:Mesh,o?:{calculateBounds:boolean})=>Mesh}};
        const make=u.MeshUtils?.createMesh||u.createMesh;
        if(!make)throw new Error('Cocos MeshUtils 不可用。');
        // Register ownership before either GPU initialisation or renderer attachment can throw.
        const mesh=new Mesh();this.meshes.push(mesh);
        make(geometry,mesh,{calculateBounds:true});
        const renderer=node.addComponent(MeshRenderer);renderer.mesh=mesh;renderer.setMaterial(this.material,0);
        this.meshCount++;this.triangles+=geometry.indices.length/3;
        return node;
    }

    ground(parent:Node):void {
        const terrain=new WorldGeometry();
        terrain.box(0,-1.65,-6,38,3,46,'#9b835f',0,2.8)
            .box(0,-0.21,-6,38.2,0.43,46.2,'#95bb69',0,0.2)
            .box(0,-0.05,-6,37.4,0.1,45.4,'#a7c977',0,0.04);
        // The river is a visible, non-walkable strip that matches navigation.
        terrain.box(0,0.018,-19.25,38,0.045,2.4,'#73bfc2')
            .box(0,0.045,-18.0,36,0.06,0.15,'#d9df9b')
            .box(0,0.045,-20.5,36,0.06,0.15,'#d9df9b');
        this.mesh(parent,'MeadowAndRiver',terrain);
        const ocean=new WorldGeometry().box(0,-2.08,-6,160,0.2,160,'#a6d9d7');
        for(let i=0;i<12;i++) ocean.box(-46+i*8,-1.95,20+Math.sin(i)*4,4,0.03,0.08,'#d1eddf',0.15);
        this.mesh(parent,'SurroundingWater',ocean);

        const path=new WorldGeometry();
        const road=(x1:number,z1:number,x2:number,z2:number,width=2.1):void=>{
            const dx=x2-x1,dz=z2-z1,length=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
            path.box((x1+x2)/2,0.045,(z1+z2)/2,width,0.045,length,'#d8c28f',yaw);
            path.cylinder(x1,0.045,z1,width/2,width/2,0.045,'#d8c28f',16)
                .cylinder(x2,0.045,z2,width/2,width/2,0.045,'#d8c28f',16);
        };
        road(0,12,0,-17);road(-9,3,8,3);road(-4.5,9,4,9);
        road(-8,-9,9,-9);road(-9,-14,8,-14);road(0,-21,0,-25);
        for(let i=0;i<20;i++) {
            const z=11-i*1.35;
            path.box(1.35,0.065,z,0.28,0.1,0.47,i%2?'#eee0b7':'#c4ad80',0.15*(i%3));
        }
        this.mesh(parent,'WindingCampPaths',path);

        const foliage=new WorldGeometry(),decor=new WorldGeometry();
        WORLD_TREES.forEach((p,index)=>{
            const scale=0.78+(index%4)*0.11;
            this.addTree(foliage,p.x,p.z,scale,index);
        });
        const flowerSpots=[[-12,7],[-11,5],[11,6],[12,3],[5,11],[-4,12],[-13,-12],[6,-12],[10,-5],[-5,-11],[5,-22],[-4,-23]];
        for(let i=0;i<flowerSpots.length;i++){
            const [x,z]=flowerSpots[i];
            for(let j=0;j<3;j++){
                const px=x+j*0.35,pz=z+(j%2)*0.35;
                decor.cylinder(px,0.14,pz,0.025,0.018,0.28,'#5b964e',5);
                decor.sphere(px,0.32,pz,0.14,0.09,0.14,i%3?'#fff0bd':'#edb0a0',0,6,4);
                decor.sphere(px,0.39,pz,0.055,0.035,0.055,'#e8b857',0,6,4);
            }
        }
        const rockSpots=[[-5,-25,1.1],[9,0,1],[-14,-16,.9],[16,-24,.65],[-16,0,.55]];
        for(const [x,z,s] of rockSpots){decor.sphere(x,s*.3,z,s,s*.53,s*.7,'#aab3a2',.3,10,6);decor.sphere(x-.2,s*.68,z,.3,.12,.28,'#c5cdb6',0,8,4);}
        // A few leaf clumps, not a grass sprite forest, retain phone readability.
        for(let i=0;i<28;i++){
            const x=(i%2?1:-1)*(11.8+(i%4)*1.1),z=11-Math.floor(i/2)*2.5;
            decor.sphere(x,.2,z,.6,.28,.5,i%3?'#7baa5c':'#c1d879',0,7,4);
        }
        this.mesh(parent,'RoundCanopyTrees',foliage);this.mesh(parent,'FlowersAndRiverStones',decor);
    }

    private addTree(g:WorldGeometry,x:number,z:number,s:number,i:number):void {
        g.cylinder(x,1.15*s,z,.25*s,.18*s,2.3*s,'#956a45',9)
            .pipe({x,y:1.3*s,z},{x:x+.65*s,y:2.1*s,z:z+.12*s},.12*s,'#956a45',7,.07*s)
            .sphere(x,2.8*s,z,1.45*s,1.2*s,1.35*s,i%3?'#5e9660':'#769d58',0,10,7)
            .sphere(x-.67*s,2.55*s,z+.4*s,1.05*s,.9*s,1*s,'#85ae68',0,9,6)
            .sphere(x+.58*s,3.05*s,z-.15*s,1*s,.9*s,1.02*s,'#99bc72',0,9,6);
    }

    camp(parent:Node):{homes:Record<string,Node>;foundations:Record<string,Node>;tree:Node;bridge:Node;brokenBridge:Node} {
        const building=new WorldGeometry();
        building.box(-9,.18,9,5.8,.36,4.4,'#b48a5c',0,.12)
            .box(-9,1.35,8.3,5.2,2.4,2.7,'#e9d0a0',0,.14)
            .roof(-9,2.55,8.3,6.2,1.4,4.2,'#4e8261')
            .box(-9,2.7,10.42,6.4,.22,.3,'#cea56d');
        for(const x of [-11.45,-6.55])building.box(x,1.35,10.5,.22,2.7,.22,'#a97845');
        building.box(-9,1.1,9.68,1.25,2.05,.08,'#5b795d',0,.06)
            .box(-10.65,1.5,9.7,.85,.95,.08,'#8dbbba',0,.04)
            .box(-7.35,1.5,9.7,.85,.95,.08,'#8dbbba',0,.04)
            .box(-9,2.25,10.59,2.7,.56,.15,'#faf0d0',0,.08)
            .sphere(-9,2.25,10.7,.19,.18,.045,'#61926a',0,8,6);
        for(let i=0;i<4;i++)building.sphere(-9+.26*Math.cos(i*.8+.3),2.25+.25*Math.sin(i*.8+.3),10.71,.065,.07,.04,'#61926a',0,6,4);
        // Porch furniture, lamp and a warm welcome bell.
        building.box(-11.0,.52,11.1,1.05,.3,.55,'#a57847',0,.05)
            .cylinder(-7.0,2.1,10.8,.17,.22,.28,'#f0cb76',8)
            .box(-7.0,2.34,10.8,.06,.25,.06,'#6a664a');
        this.mesh(parent,'RescueWorkshop',building);

        const landmarks=new WorldGeometry();
        // These rails match the navigation boundary, leaving only the fallen-tree opening.
        for(const side of [-1,1]){
            landmarks.box(side*10,.56,-4,14.3,.16,.16,'#bca277');
            for(let i=0;i<11;i++)landmarks.box(side*(3.1+i*1.4),.55,-4,.13,1.1,.13,'#b8a078');
        }
        landmarks.box(4,.9,7.1,.13,1.8,.13,'#947049').box(4,1.5,7.1,1.6,.95,.2,'#e8cea0',0,.08)
            .roof(4,2.0,7.1,1.9,.45,.55,'#5b8b62')
            .box(3.55,1.5,7.23,.42,.6,.035,'#fbf0cd',-.08)
            .box(4.18,1.52,7.23,.42,.58,.035,'#f6e5b8',.06)
            .box(-2,.38,2.25,.95,.7,.7,'#bd9664',0,.05)
            .box(-2,.38,2.62,.13,.74,.04,'#e9c997')
            .box(3,.4,-9.8,1,.75,.75,'#bd9664',0,.08)
            .box(3,.8,-9.8,1.05,.17,.8,'#dfbb7c',0,.06)
            .box(3,.42,-9.4,.19,.24,.03,'#f8dd91');
        landmarks.cylinder(0,.16,-24,2.1,2.1,.32,'#bea176',16)
            .cylinder(-1.1,1.0,-25.3,.1,.1,2,'#a8794a',8)
            .pipe({x:-1.1,y:2,z:-25.3},{x:.25,y:2,z:-25.3},.07,'#a8794a',8)
            .box(-.45,1.7,-25.3,1.15,.55,.08,'#eed59a',0,.03);
        this.mesh(parent,'MissionLandmarks',landmarks);

        const homes:Record<string,Node>={},foundations:Record<string,Node>={};
        const locations:[string,number,number][]=[['rabbit-home',-9,.4],['monkey-home',-11.6,-14],['penguin-home',11,-14.7]];
        for(const [id,x,z] of locations){
            const foundation=new WorldGeometry().box(x,.11,z,3.6,.2,3.2,'#c2ac78',0,.08);
            for(const px of [-1.6,1.6])for(const pz of [-1.35,1.35])foundation.box(x+px,.45,z+pz,.12,.8,.12,'#b28b58');
            foundation.box(x,.26,z+.6,.95,.3,.6,'#d9bd88',.12);
            foundations[id]=this.mesh(parent,id+'-Foundation',foundation);
        }
        const rabbit=new WorldGeometry();
        rabbit.box(-9,.12,.4,4.1,.22,3.6,'#dfce9e',0,.1)
            .box(-9,.8,.0,2.7,1.4,2.05,'#e5c99a',0,.16)
            .roof(-9,1.48,.0,3.3,.85,2.6,'#6e9b68')
            .box(-9,.65,1.05,.78,1.15,.04,'#896a49',0,.14)
            .sphere(-8.15,1.03,1.07,.26,.24,.035,'#a7cdd0',0,10,7)
            .box(-10.15,.35,1.65,.8,.5,.6,'#a3b96b',0,.06)
            .cylinder(-7.7,.24,1.5,.32,.36,.28,'#d8c69c',12);
        this.addFence(rabbit,-9,.4,4.3,3.8,'#e9d7ad');
        homes['rabbit-home']=this.mesh(parent,'RabbitCottage',rabbit);
        const monkey=new WorldGeometry();
        monkey.box(-11.6,.2,-14,3.5,.35,3.2,'#bd9665',0,.08);
        for(const x of [-12.85,-10.35])monkey.cylinder(x,1.4,-14.6,.16,.16,2.7,'#a27b4e',9);
        monkey.pipe({x:-12.85,y:2.65,z:-14.6},{x:-10.35,y:2.65,z:-14.6},.15,'#a27b4e',9)
            .pipe({x:-12.2,y:2.6,z:-14.6},{x:-12.2,y:.8,z:-14.6},.035,'#d3bd89',6)
            .pipe({x:-11.0,y:2.6,z:-14.6},{x:-11.0,y:.8,z:-14.6},.035,'#d3bd89',6)
            .box(-11.6,.77,-14.6,1.5,.17,.65,'#d8ad70',0,.06)
            .roof(-11.6,2.8,-14.6,3.1,.65,1.6,'#6d9b65')
            .box(-11.6,.42,-12.9,1.8,.25,.55,'#d9b77f',0,.07);
        homes['monkey-home']=this.mesh(parent,'MonkeyPlayGrove',monkey);
        const pool=new WorldGeometry();
        pool.cylinder(11,.14,-14.7,2.25,2.3,.28,'#e5d7b3',24)
            .cylinder(11,.3,-14.7,1.92,1.92,.045,'#80cbd0',24);
        for(let i=0;i<11;i++){const a=i/11*Math.PI*2;pool.sphere(11+2.08*Math.cos(a),.4,-14.7+2.08*Math.sin(a),.32,.27,.35,'#d8e2d7',0,8,5);}
        pool.box(12.2,.48,-16.2,1.5,.25,1.0,'#edf3db',.2,.1)
            .sphere(10.6,.36,-14.4,.5,.06,.3,'#b0e2de',0,12,4);
        homes['penguin-home']=this.mesh(parent,'PenguinSpringPool',pool);

        const fallen=new WorldGeometry().pipe({x:-2.5,y:.65,z:-4.1},{x:2.5,y:.65,z:-4.1},.65,'#987144',12,.48)
            .pipe({x:1.4,y:.7,z:-4.1},{x:2.1,y:1.35,z:-3.6},.18,'#987144',8,.08)
            .cylinder(-2.6,.72,-4.1,.25,.25,.25,'#c09b63',8);
        const tree=this.mesh(parent,'FallenTreeGate',fallen);
        const broken=new WorldGeometry();
        for(const z of [-17.9,-20.6])broken.box(0,.11,z,2.5,.2,.7,'#b58b5c',0,.05);
        for(const x of [-1.3,1.3])for(const z of [-17.7,-20.8])broken.box(x,.65,z,.16,1.3,.16,'#9e784e');
        const brokenBridge=this.mesh(parent,'BridgeFoundations',broken);
        const bridgeGeo=new WorldGeometry();
        for(let i=0;i<12;i++)bridgeGeo.box(0,.14,-17.8-i*.28,2.5,.22,.25,i%2?'#c4a071':'#d0ae7a',0,.035);
        for(const x of [-1.22,1.22]){
            bridgeGeo.pipe({x,y:.95,z:-17.7},{x,y:.95,z:-20.8},.055,'#d6c08f',8);
            for(const z of [-18.55,-19.9])bridgeGeo.box(x,.6,z,.14,1.2,.14,'#a98555');
        }
        const bridge=this.mesh(parent,'RestoredWoodenBridge',bridgeGeo);
        return {homes,foundations,tree,bridge,brokenBridge};
    }

    private addFence(g:WorldGeometry,x:number,z:number,w:number,d:number,color:string):void {
        for(const side of [-1,1])for(let j=0;j<4;j++)g.box(x+side*w/2,.45,z-d/2+j*d/3,.12,.9,.12,color);
        for(const side of [-1,1])g.box(x+side*w/2,.53,z,.1,.16,d,color);
        for(let i=0;i<5;i++)g.box(x-w/2+i*w/4,.45,z-d/2,.12,.9,.12,color);
        g.box(x,.53,z-d/2,w,.16,.1,color);
    }

    animal(parent:Node,kind:string):AnimatedWorldModel {
        const node=this.group(parent,'Pet-'+kind),body=this.group(node,'BreathingBody'),limbs:Node[]=[],ears:Node[]=[];
        const shape=new WorldGeometry();
        if(kind==='rabbit'){
            shape.sphere(0,.46,0,.4,.43,.32,'#faead0')
                .sphere(0,.98,.08,.43,.4,.35,'#fff0d9')
                .sphere(0,.92,.37,.23,.15,.085,'#fff8e6')
                .sphere(0,.96,.45,.065,.05,.04,'#d89b85')
                .sphere(-.26,.88,.36,.08,.045,.025,'#f3c4ae')
                .sphere(.26,.88,.36,.08,.045,.025,'#f3c4ae')
                .sphere(0,.43,-.36,.16,.17,.16,'#fff5de');
            for(const side of [-1,1]){
                const ear=this.group(body,'Ear'+side);ear.setPosition(side*.2,1.2,.03);
                this.mesh(ear,'SoftEar',new WorldGeometry().sphere(0,.37,0,.115,.43,.10,'#ffefd8')
                    .sphere(0,.38,.085,.061,.3,.022,'#efb49f',0,10,7));ears.push(ear);
                this.addFoot(node,limbs,side*.23,.11,.12,'#f6dfbd',.18,.11,.23);
            }
            this.addEyes(shape,.17,1.045,.397,.054);
        }else if(kind==='monkey'){
            shape.sphere(0,.47,0,.37,.43,.3,'#b27a48')
                .sphere(0,1.0,.03,.41,.39,.34,'#bd8752')
                .sphere(0,.96,.3,.32,.27,.1,'#efd5a7')
                .sphere(-.4,1.0,.03,.17,.2,.11,'#b88450')
                .sphere(.4,1.0,.03,.17,.2,.11,'#b88450')
                .sphere(-.41,1.0,.13,.1,.13,.035,'#e3b882')
                .sphere(.41,1.0,.13,.1,.13,.035,'#e3b882')
                .sphere(0,.88,.405,.075,.055,.03,'#9b6b48')
                .sphere(0,.48,.26,.24,.29,.07,'#e5bd88');
            let prior={x:0,y:.47,z:-.28};
            for(let i=1;i<=9;i++){
                const t=i/9,p={x:Math.sin(t*Math.PI)*.45,y:.4+t*.85,z:-.32-t*.6};
                shape.pipe(prior,p,.07,'#a86d40',7,.06);prior=p;
            }
            for(const side of [-1,1]){
                this.addFoot(node,limbs,side*.2,.11,.1,'#bd8a54',.16,.12,.22);
                const arm=this.group(body,'Arm'+side);arm.setPosition(side*.3,.75,0);
                this.mesh(arm,'ArmMesh',new WorldGeometry().sphere(side*.08,-.22,.02,.105,.32,.13,'#b47d48')
                    .sphere(side*.08,-.46,.06,.13,.12,.14,'#dfb785'));
                limbs.push(arm);
            }
            this.addEyes(shape,.14,1.055,.398,.055);
        }else{
            shape.sphere(0,.53,0,.4,.53,.33,'#3b5665')
                .sphere(0,1.0,.025,.34,.32,.3,'#3b5665')
                .sphere(0,.56,.275,.3,.42,.08,'#fcf1d6')
                .sphere(-.16,1.02,.28,.16,.18,.05,'#fff6df')
                .sphere(.16,1.02,.28,.16,.18,.05,'#fff6df')
                .sphere(0,.92,.35,.135,.08,.15,'#f3b657');
            for(const side of [-1,1]){
                this.addFoot(node,limbs,side*.19,.065,.14,'#e9a54b',.16,.065,.24);
                const wing=this.group(body,'Wing'+side);wing.setPosition(side*.3,.77,0);
                this.mesh(wing,'WingMesh',new WorldGeometry().sphere(side*.08,-.22,0,.105,.34,.14,'#324b5b'));
                ears.push(wing);
            }
            this.addEyes(shape,.14,1.055,.325,.048);
        }
        this.mesh(body,'CharacterMesh',shape);
        this.mesh(node,'ContactShadow',new WorldGeometry().sphere(0,.018,0,.43,.018,.34,'#78985d',0,14,4));
        return this.animated(node,body,limbs,ears,kind);
    }

    ranger(parent:Node):AnimatedWorldModel {
        const node=this.group(parent,'Ranger'),body=this.group(node,'RangerBody'),limbs:Node[]=[],ears:Node[]=[];
        const g=new WorldGeometry();
        g.box(0,.83,0,.57,.65,.36,'#547f66',0,.12)
            .sphere(0,1.42,.02,.35,.35,.3,'#efd1ac')
            .sphere(0,1.56,-.07,.355,.24,.28,'#75563d')
            .cylinder(0,1.7,.02,.42,.34,.11,'#dfc189',16)
            .cylinder(0,1.81,.0,.29,.27,.24,'#e8d2a0',14)
            .box(0,.92,-.27,.5,.54,.25,'#cf9d68',0,.1)
            .box(0,.6,.01,.59,.12,.39,'#a98455',0,.04)
            .sphere(0,1.35,.32,.055,.05,.055,'#dfb28b');
        this.addEyes(g,.13,1.45,.3,.039);
        this.mesh(body,'RangerClothesAndFace',g);
        for(const side of [-1,1]){
            const arm=this.group(body,'RangerArm'+side);arm.setPosition(side*.33,1.08,0);
            this.mesh(arm,'SleeveAndHand',new WorldGeometry().sphere(0,-.14,0,.115,.22,.13,'#6d9475')
                .sphere(0,-.37,.035,.09,.12,.09,'#efd1ac'));
            limbs.push(arm);
            const leg=this.group(node,'RangerLeg'+side);leg.setPosition(side*.17,.51,0);
            this.mesh(leg,'TrouserAndBoot',new WorldGeometry().box(0,-.18,0,.2,.36,.22,'#ccb583',0,.055)
                .box(0,-.42,.06,.25,.15,.35,'#79634c',0,.05));limbs.push(leg);
        }
        this.mesh(node,'RangerContactShadow',new WorldGeometry().sphere(0,.018,0,.4,.018,.35,'#78985d',0,14,4));
        return this.animated(node,body,limbs,ears,'ranger');
    }

    private addEyes(g:WorldGeometry,dx:number,y:number,z:number,size:number):void {
        for(const side of [-1,1])g.sphere(side*dx,y,z,size,size*1.15,size*.55,'#3f453a',0,10,7)
            .sphere(side*dx-.012,y+.019,z+size*.51,size*.32,size*.32,size*.18,'#fff9e9',0,6,4);
    }
    private addFoot(parent:Node,limbs:Node[],x:number,y:number,z:number,color:string,rx:number,ry:number,rz:number):void {
        const foot=this.group(parent,'Foot');foot.setPosition(x,y,z);
        this.mesh(foot,'FootMesh',new WorldGeometry().sphere(0,0,0,rx,ry,rz,color,0,10,6));limbs.push(foot);
    }
    private animated(node:Node,body:Node,limbs:Node[],ears:Node[],kind:string):AnimatedWorldModel {
        return {node,body,limbs,ears,animate:(time,moving,celebrating=false)=>{
            const walk=moving?Math.sin(time*(kind==='ranger'?11:13)):0;
            body.setPosition(0,(moving?Math.abs(walk)*.035:Math.sin(time*2.2)*.012)+(celebrating?Math.abs(Math.sin(time*7))*.18:0),0);
            limbs.forEach((limb,index)=>limb.setRotationFromEuler((index%2?1:-1)*walk*(kind==='ranger'?24:16),0,0));
            ears.forEach((ear,index)=>ear.setRotationFromEuler(0,0,(index%2?1:-1)*(5+Math.sin(time*2.3+index)*4+(moving?5:0))));
        }};
    }

    vehicle(parent:Node):VehicleWorldModel {
        const node=this.group(parent,'RescueBus'),wheels:Node[]=[],modules:Record<string,Node>={};
        const g=new WorldGeometry();
        g.box(0,.75,0,1.72,.85,3.25,'#547e5b',0,.2)
            .box(0,1.4,-.1,1.66,.64,2.95,'#e8d8ac',0,.18)
            .box(0,1.82,-.1,1.78,.21,3.1,'#f5e6c4',0,.09)
            .box(0,1.45,1.42,1.4,.49,.055,'#86b7b7',0,.045)
            .box(0,.73,1.64,1.72,.17,.2,'#dfcda4',0,.05)
            .box(0,.44,-1.64,1.72,.17,.16,'#dfcda4',0,.05)
            .box(0,1.04,1.63,.66,.14,.035,'#c5b281',0,.025);
        for(const side of [-1,1]){
            for(let i=0;i<4;i++)g.box(side*.84,1.44,-1.1+i*.63,.04,.44,.49,'#82aaa7',0,.025);
            g.sphere(side*.61,.99,1.64,.13,.13,.04,'#ffe2a0',0,10,6);
            for(const z of [-1,1]){
                const wheel=this.group(node,'Wheel');wheel.setPosition(side*.86,.39,z);
                this.mesh(wheel,'TireAndHub',new WorldGeometry()
                    .pipe({x:-.15,y:0,z:0},{x:.15,y:0,z:0},.38,'#4d5147',14)
                    .pipe({x:side*.15,y:0,z:0},{x:side*.17,y:0,z:0},.21,'#d9c597',12));
                wheels.push(wheel);
            }
        }
        g.box(.86,.88,.7,.035,1.11,.57,'#d4bf8d',0,.025)
            .box(.89,1.15,.7,.025,.5,.37,'#83aaa2',0,.015);
        this.mesh(node,'GreenCreamBus',g);
        const winch=new WorldGeometry().box(0,.61,1.88,.8,.25,.3,'#5a6258',0,.06)
            .pipe({x:-.3,y:.74,z:1.96},{x:.3,y:.74,z:1.96},.12,'#d2b47b',12)
            .ring(0,.59,2.09,.12,.025,'#e3d5b0',12);
        modules.winch=this.mesh(node,'WinchUpgrade',winch);
        const cooler=new WorldGeometry().box(0,2.1,-.48,1.34,.42,1.1,'#e4efdc',0,.13)
            .box(0,2.33,-.48,.93,.08,.7,'#8fc3c3',0,.035);
        for(let i=0;i<4;i++)cooler.box(-.4+i*.27,2.12,.09,.09,.22,.025,'#7eaaa5');
        modules.cooler=this.mesh(node,'TemperatureControlUpgrade',cooler);
        modules.tires=this.mesh(node,'RoofCargoUpgrade',new WorldGeometry()
            .box(0,1.98,.55,1.25,.13,.9,'#ac9468',0,.04)
            .box(-.2,2.2,.55,.5,.36,.65,'#d4b17d',0,.05)
            .box(.36,2.16,.55,.38,.29,.65,'#8ca879',0,.05));
        this.mesh(node,'BusContactShadow',new WorldGeometry().box(0,.016,0,2.0,.018,3.5,'#7b955d',0,.008));
        return {node,modules,wheels};
    }

    destroy():void {
        if(this.disposed)return;this.disposed=true;
        for(const mesh of this.meshes)if(mesh.isValid){
            try{mesh.destroy();}catch(cause){console.warn('3D 网格清理失败',cause);}
        }
        if(this.material.isValid){try{this.material.destroy();}catch(cause){console.warn('3D 材质清理失败',cause);}}
    }
}

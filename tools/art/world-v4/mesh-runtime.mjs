import {readFileSync} from 'node:fs';
import {createContext,Script} from 'node:vm';
import {compileModule,moduleId} from '../../preview/compiler.mjs';
import {referenceBoundary} from './reference-boundary.mjs';
export function runtime(fault={}) {
    const assets=[],nodes=[],registry=new Map(),values=new Map();
    let meshCreates=0,meshAttachments=0;
    class Vec3 {constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}set(x,y,z){this.x=x;this.y=y;this.z=z;return this;}}
    class Camera {
        static ClearFlag={SOLID_COLOR:7,DEPTH_ONLY:6};static ProjectionType={PERSPECTIVE:1};
        priority=3;clearFlags=7;visibility=(1<<30)|(1<<25);isValid=true;
    }
    class MeshRenderer {setMaterial(material){this.material=material;if(fault.materialAttachment)throw Error('material attachment failed');}}
    class Node {
        constructor(name=''){this.name=name;this.children=[];this.components=[];this.isValid=true;this.active=true;this.eulerAngles=new Vec3();this.position=new Vec3();nodes.push(this);}
        addChild(node){node.parent=this;this.children.push(node);if(fault.rootAttachment&&node.name==='WorldV4_Connected3DWorld')throw Error('root attachment failed');}
        addComponent(Type){
            if(Type===MeshRenderer&&++meshAttachments===fault.meshAttachmentAt)throw Error('mesh attachment failed');
            const component=new Type();component.node=this;this.components.push(component);return component;
        }
        getComponentsInChildren(Type){return [...this.components.filter(c=>c instanceof Type),...this.children.flatMap(n=>n.getComponentsInChildren(Type))];}
        setPosition(x,y,z){this.position=typeof x==='object'?new Vec3(x.x,x.y,x.z):new Vec3(x,y,z);}
        setRotationFromEuler(x,y,z){this.eulerAngles=new Vec3(x,y,z);}
        setScale(x,y,z){this.scale=typeof x==='object'?{x:x.x,y:x.y,z:x.z}:{x,y:y??x,z:z??x};}lookAt(target){this.lookTarget={x:target.x,y:target.y,z:target.z};}
        removeFromParent(){if(this.parent){this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=undefined;}}
        destroy(){this.isValid=false;for(const child of this.children)child.destroy();for(const component of this.components)component.isValid=false;}
    }
    class Asset {constructor(){this.isValid=true;this.destroys=0;assets.push(this);}destroy(){this.destroys++;this.isValid=false;}}
    class Mesh extends Asset {}
    class Material extends Asset {initialize(info){this.info=info;if(fault.materialInitialization)throw Error('material initialization failed');}setProperty(name,value){(this.props||={})[name]=value;}recompileShaders(){}}
    const reference=referenceBoundary(Asset);
    const cc={view:{getVisibleSize:()=>({width:Number(process.env.WORLD_RENDER_WIDTH||750),height:Number(process.env.WORLD_RENDER_HEIGHT||1625)})},...reference,Node,Camera,Vec3,Material,Mesh,MeshRenderer,Color:class{constructor(r=255,g=255,b=255,a=255){Object.assign(this,{r,g,b,a});}},Layers:{Enum:{DEFAULT:1<<30}},geometry:{Ray:class{}},
        utils:{MeshUtils:{createMesh(data,out){meshCreates++;if(meshCreates===fault.meshCreationAt)throw Error('mesh creation failed');out.geometry=data;return out;}}},
        cclegacy:{_RF:{push(){},pop(){}}}};
    values.set('cc',cc);values.set(moduleId('world/v42/ReferenceAssets.ts'),reference.resources);
    const context=createContext({console,Uint8Array,Int8Array,Int32Array,Float64Array,System:{register(id,deps,init){registry.set(id,{deps,init});}}});
    function compile(path){const id=moduleId(path);if(values.has(id)||registry.has(id))return;const source=readFileSync(new URL('../../../assets/scripts/'+path,import.meta.url),'utf8'),result=compileModule(path,source);new Script(result.code,{filename:path}).runInContext(context);for(const {dependency}of result.imports)if(dependency!=='cc')compile(dependency);}
    compile('world/v4/WorldV4View.ts');
    function load(id){
        if(values.has(id))return values.get(id);
        const record=registry.get(id),exports={};values.set(id,exports);
        const unit=record.init((name,value)=>typeof name==='object'?Object.assign(exports,name):exports[name]=value,{});
        record.deps.forEach((dependency,index)=>unit.setters[index](load(dependency)));unit.execute();return exports;
    }
    const {WorldV4View}=load('chunks:///_source/world/v4/WorldV4View.ts');
    const scene=new Node('Scene'),ui=new Node('CanvasCamera');scene.addChild(ui);const camera=ui.addComponent(Camera);
    const original={priority:camera.priority,clearFlags:camera.clearFlags,visibility:camera.visibility};
    return {WorldV4View,scene,camera,original,assets,nodes,cc,load,compile};
}

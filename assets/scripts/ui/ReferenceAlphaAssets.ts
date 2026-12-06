import {assetManager,ImageAsset,Node,Rect,Size,SpriteFrame,Texture2D,Vec2} from 'cc';
import {REFERENCE_ALPHA_CATALOG} from './ReferenceAlphaCatalog';
import {referenceAlphaRequest,type AlphaRect,type ReferenceAlphaShape,type ReferenceAlphaRequest} from './ReferenceAlphaSpec';

const requests=new Map<string,ReferenceAlphaRequest>(),nodeRequests=new WeakMap<Node,ReferenceAlphaRequest>();
const textures=new Map<string,Texture2D>(),images=new Map<string,ImageAsset>(),frames=new Map<string,SpriteFrame>();
const pending=new Map<string,Promise<void>>(),users=new Map<string,number>(),touched=new Map<string,number>();
const timers=new Map<string,ReturnType<typeof setTimeout>>(),observers=new Map<string,Set<()=>void>>();
let clock=0,capture=false;
const MAX_IDLE_BYTES=48*1024*1024,IDLE_MS=90000;
const atlasNames=(board:string)=>Object.keys(REFERENCE_ALPHA_CATALOG.assets).filter(name=>REFERENCE_ALPHA_CATALOG.assets[name].board===board);

/** Material exporters collect the same crop/shape requests as production. */
export function captureReferenceAlpha(enabled:boolean):void{capture=enabled;}
export function referenceAlphaCapturing():boolean{return capture;}
export function referenceAlphaRequests():ReferenceAlphaRequest[]{return Array.from(requests.values());}
export function referenceAlphaForNode(node:Node):ReferenceAlphaRequest|undefined{return nodeRequests.get(node);}
export function registerReferenceAlpha(node:Node,board:string,r:AlphaRect,shape:ReferenceAlphaShape):ReferenceAlphaRequest{
    const spec=referenceAlphaRequest(board,r,shape),prior=requests.get(spec.key);
    if(prior&&JSON.stringify(prior)!==JSON.stringify(spec))throw Error('透明UI标识冲突');
    requests.set(spec.key,spec);nodeRequests.set(node,spec);return spec;
}
export function referenceAlphaHas(spec:ReferenceAlphaRequest):boolean{return !capture&&!!REFERENCE_ALPHA_CATALOG.entries[spec.key];}
export function referenceAlphaReady(board:string):boolean{return capture||atlasNames(board).every(name=>textures.has(name));}
export function referenceAlphaFrame(spec:ReferenceAlphaRequest):SpriteFrame|undefined{
    const cached=frames.get(spec.key);if(cached)return cached;
    const entry=REFERENCE_ALPHA_CATALOG.entries[spec.key];if(!entry)return;
    const texture=textures.get(entry.atlas);if(!texture)return;
    const frame=new SpriteFrame();frame.texture=texture;frame.rect=new Rect(entry.x,entry.y,entry.width,entry.height);
    frame.originalSize=new Size(entry.width,entry.height);frame.offset=new Vec2(0,0);frame.packable=false;frames.set(spec.key,frame);return frame;
}
function dispose(name:string):void{
    if(users.get(name)||pending.has(name))return;
    clearTimeout(timers.get(name));timers.delete(name);touched.delete(name);users.delete(name);
    for(const[key,frame]of Array.from(frames))if(REFERENCE_ALPHA_CATALOG.entries[key]?.atlas===name){frame.destroy();frames.delete(key);}
    textures.get(name)?.destroy();textures.delete(name);const image=images.get(name);images.delete(name);image?.decRef();
}
function trim():void{
    const idle=Array.from(textures.keys()).filter(name=>!users.get(name)&&!pending.has(name)).sort((a,b)=>(touched.get(a)||0)-(touched.get(b)||0));
    let total=idle.reduce((sum,name)=>{const s=REFERENCE_ALPHA_CATALOG.assets[name];return sum+s.width*s.height*4;},0);
    for(const name of idle){if(total<=MAX_IDLE_BYTES)break;const s=REFERENCE_ALPHA_CATALOG.assets[name];total-=s.width*s.height*4;dispose(name);}
}
function idle(name:string):void{
    if(users.get(name))return;touched.set(name,++clock);clearTimeout(timers.get(name));
    const timer=setTimeout(()=>dispose(name),IDLE_MS);timers.set(name,timer);(timer as unknown as{unref?:()=>void}).unref?.();trim();
}
function load(name:string):Promise<void>{
    if(textures.has(name)){touched.set(name,++clock);return Promise.resolve();}
    const existing=pending.get(name);if(existing)return existing;
    const expected=REFERENCE_ALPHA_CATALOG.assets[name];
    if(!expected)return Promise.reject(Error('透明UI资源没有登记'));
    const job=new Promise<void>((resolve,reject)=>{
        let active=true,handled=false,held:ImageAsset|undefined,texture:Texture2D|undefined;
        const timeout=setTimeout(()=>fail('透明界面资源读取超时'),20000);
        function fail(message:string){if(!active)return;active=false;clearTimeout(timeout);texture?.destroy();held?.decRef();reject(Error(message));}
        const done=(error:unknown,image:ImageAsset)=>{
            if(handled||!active)return;handled=true;
            if(error||!image){fail('透明界面资源读取失败');return;}
            try{
                image.addRef();held=image;
                if(image.width!==expected.width||image.height!==expected.height){fail('透明界面资源尺寸不匹配');return;}
                texture=new Texture2D();texture.image=image;
                // Explicit linear sampling preserves baked fractional coverage.
                // Texture2D uses linear filtering by default on this engine.
                textures.set(name,texture);images.set(name,image);touched.set(name,++clock);active=false;clearTimeout(timeout);
                for(const notify of Array.from(observers.get(expected.board)||[]))try{notify();}catch{}
                resolve();
            }catch{fail('透明界面纹理暂时无法准备');}
        };
        try{
            const base=(globalThis as{__MENGSHOU_UI_ALPHA_BASE__?:string}).__MENGSHOU_UI_ALPHA_BASE__;
            if(base){if(!/^https?:\/\//.test(base)||/[\\\u0000]/.test(base)||base.includes('..')){fail('透明界面资源入口无效');return;}
                assetManager.loadRemote<ImageAsset>(base.replace(/\/$/,'')+'/'+name+'.png',{ext:'.png'},done);
            }else assetManager.loadBundle('uialpha',(error,bundle)=>{if(!active)return;if(error||!bundle){fail('透明界面资源包读取失败');return;}bundle.load(name,ImageAsset,done);});
        }catch{fail('透明界面资源暂时无法连接');}
    });
    pending.set(name,job);const settle=()=>{if(pending.get(name)===job)pending.delete(name);if(!users.get(name))idle(name);};void job.then(settle,settle);return job;
}
export function preloadReferenceAlpha(board:string):Promise<void>{return capture?Promise.resolve():Promise.all(atlasNames(board).map(load)).then(()=>{});}
export function retainReferenceAlpha(board:string):()=>void{
    const names=atlasNames(board);for(const name of names){clearTimeout(timers.get(name));timers.delete(name);users.set(name,(users.get(name)||0)+1);touched.set(name,++clock);}
    let released=false;return()=>{if(released)return;released=true;for(const name of names){users.set(name,Math.max(0,(users.get(name)||1)-1));if(!users.get(name))idle(name);}};
}
export function watchReferenceAlpha(board:string,callback:()=>void):()=>void{
    let entries=observers.get(board);if(!entries){entries=new Set();observers.set(board,entries);}entries.add(callback);
    return()=>{entries!.delete(callback);if(!entries!.size)observers.delete(board);};
}

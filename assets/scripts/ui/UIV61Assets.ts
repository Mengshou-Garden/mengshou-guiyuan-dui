import { assetManager, ImageAsset, isValid, Node, Rect, Size, Sprite, SpriteFrame, Texture2D, UITransform, Vec2 } from 'cc';
import { registerPageAsset } from './PageAssetReadiness';

export const V61_ART_SIZES = {
    'home-scenery':[768,1664],'brand-title':[1024,384],'npc-portraits':[1152,768],
    'item-icons':[1024,768],'building-vignettes':[1152,768],'ui-surfaces':[768,512],
    'loading-scenery':[768,1664],'home-mode-vignettes':[1024,512],
    'pharmacy-scenery':[768,576],'clinic-scenery':[576,768],
    'reference-controls':[768,512],'reference-icons':[1152,768],
    'campaign-chapter-scenes':[1152,768],'campaign-map-scenery':[576,1123],
    'campaign-victory-scenery':[576,1248],'campaign-cosmetic-stage':[768,512],
    'bell-choice-vignettes':[1024,512],'visitor-scenery':[768,512],'campaign-station-scenery':[576,1248],
    'save-status-icons':[1024,512],
    'settings-scenery':[768,1664],
    'care-scenery':[768,576],'bell-story-scenery':[768,576],'campaign-garage':[224,280],
    'park-map-scenery':[576,768],
    'reference-pharmacy':[852,1846],'reference-harvest':[852,1846],
    'reference-chapters':[898,1752],'reference-collection':[852,1846],
    'reference-01':[852,1846],
    'reference-02':[852,1846],
    'reference-03':[830,1896],
    'reference-04':[830,1894],
    'reference-05':[830,1894],
    'reference-06':[830,1895],
    'reference-07':[830,1895],
    'reference-08':[852,1846],
    'reference-09':[899,1750],
    'reference-11':[852,1846],
    'reference-12':[852,1846],
    'reference-13':[852,1846],
    'reference-15':[852,1846],
    'reference-16':[852,1846],
    'reference-18':[898,1751],
    'reference-19':[863,1822],
    'reference-20':[863,1822],
    'reference-21':[862,1824],
    'reference-22':[852,1846],
    'reference-23':[852,1846],
    'reference-25':[852,1846],
    'reference-26':[899,1750],
    'reference-27':[853,1844],
    'reference-28':[830,1894],
    'reference-29':[852,1846],
    'reference-30':[864,1821],
    'reference-31':[863,1823],
    'reference-32':[830,1894],
    'reference-33':[830,1894],
    'reference-34':[852,1847],
    'reference-35':[852,1846],
    'reference-36':[830,1896],
    'reference-37':[852,1846],
    'reference-38':[934,1684],
    'cosmetic-illustrations':[2048,864],
    'bell-porch-unselected':[354,251],
    'campaign-brand-cutout':[662,230],
    'hint-crown-cutout':[612,192],
    'campaign-reference-scenery':[863,1822],
    'campaign-reference-actors':[1774,887],
    'reference-r5-dialogue-zhou':[830,1894],
    'reference-r5-inventory-empty':[852,1846],
    'reference-r5-diary-empty':[852,1846],
    'reference-r5-journal-history':[852,1846],
    'r6-queue-rabbit':[1254,1254],
    'r6-queue-penguin':[1254,1254],
    'r6-queue-monkey':[1254,1254],
    'r6-queue-paper':[2172,724],
} as const;
export type V61Art = keyof typeof V61_ART_SIZES;
const sizes=V61_ART_SIZES;
const allNames=Object.keys(sizes) as V61Art[];
// Full-resolution reference boards load on demand, including the four named
// pages. Opening the homepage must not eagerly decode every later UI board.
const isPage=(name:V61Art)=>/^reference-\d{2}$/.test(name)||['reference-pharmacy','reference-harvest','reference-chapters','reference-collection'].includes(name)||name==='cosmetic-illustrations'||name==='bell-porch-unselected'||name==='campaign-brand-cutout'||name==='hint-crown-cutout'||name.startsWith('campaign-reference-')||name.startsWith('reference-r5-')||name.startsWith('r6-queue-');
const names=allNames.filter(name=>!isPage(name));
const jpegArt=new Set<V61Art>(['campaign-reference-scenery','home-scenery','loading-scenery','pharmacy-scenery','clinic-scenery','campaign-chapter-scenes','campaign-map-scenery','campaign-victory-scenery','campaign-cosmetic-stage','visitor-scenery','campaign-station-scenery','settings-scenery','care-scenery','bell-story-scenery','park-map-scenery']);
export function uiV61Extension(name:V61Art):'.jpg'|'.png'{return jpegArt.has(name)?'.jpg':'.png';}
const TIMEOUT_MS=20000;
const frames=new Map<string,SpriteFrame>();
const textures=new Map<V61Art,Texture2D>();
const ownedImages=new Map<V61Art,ImageAsset>();
const progressListeners=new Set<(done:number,total:number)=>void>();
let pending:Promise<void>|undefined;
let ready=false,completed=0,attempts=0;
let lastFailure:''|'bundle'|'image'|'dimensions'|'texture'|'timeout'='';
export function uiV61Ready():boolean{return ready;}
const pageRequests=new Map<V61Art,Promise<void>>();
const pageObservers=new Map<V61Art,Set<()=>void>>();
const pageUsers=new Map<V61Art,number>();
const pageReleaseTimers=new Map<V61Art,ReturnType<typeof setTimeout>>();
const pageReleaseDue=new Set<V61Art>();
const pageTouched=new Map<V61Art,number>();
let pageClock=0;
export const UI_V61_IDLE_CACHE_BYTES=32*1024*1024;
export const UI_V61_IDLE_CACHE_MS=90000;
function pageBytes(name:V61Art):number{return sizes[name][0]*sizes[name][1]*4;}
function disposePage(name:V61Art):void{
    if(pageUsers.get(name)||pageRequests.has(name))return;
    const timer=pageReleaseTimers.get(name);if(timer!==undefined)clearTimeout(timer);
    pageReleaseTimers.delete(name);pageUsers.delete(name);pageReleaseDue.delete(name);pageTouched.delete(name);
    for(const[key,frame]of Array.from(frames))if(key.startsWith(name+':')){frames.delete(key);try{frame.destroy();}catch{}}
    const texture=textures.get(name);textures.delete(name);if(texture)try{texture.destroy();}catch{}
    const image=ownedImages.get(name);ownedImages.delete(name);if(image)releaseImage(image);
}
function trimPageCache():void{
    const idle=Array.from(textures.keys()).filter(name=>isPage(name)&&!pageUsers.get(name)&&!pageRequests.has(name))
        .sort((a,b)=>(pageTouched.get(a)||0)-(pageTouched.get(b)||0));
    let bytes=idle.reduce((sum,name)=>sum+pageBytes(name),0);
    for(const name of idle){if(bytes<=UI_V61_IDLE_CACHE_BYTES)break;bytes-=pageBytes(name);disposePage(name);}
}
function schedulePageRelease(name:V61Art):void{
    const old=pageReleaseTimers.get(name);if(old!==undefined)clearTimeout(old);
    const timer=setTimeout(()=>{
        pageReleaseTimers.delete(name);if(pageUsers.get(name)||!pageReleaseDue.has(name))return;
        // A page can close while downloading. Keep its eviction intent until
        // the request settles, then apply the same bounded idle-cache policy.
        if(pageRequests.has(name))return;
        disposePage(name);
    },UI_V61_IDLE_CACHE_MS);pageReleaseTimers.set(name,timer);
    // Background cache expiry should not keep a headless build/test process
    // alive. Browser timer handles are numbers and have no such method.
    (timer as unknown as {unref?:()=>void}).unref?.();
}
export function uiV61ArtReady(name:V61Art):boolean{return textures.has(name);}
/** Optional original boards do not participate in the startup batch. Each
 * page shares one request, owns its image reference, and can be retried alone. */
export function preloadUIV61Art(name:V61Art):Promise<void>{
    if(textures.has(name)){pageTouched.set(name,++pageClock);return Promise.resolve();}
    if(!isPage(name))return preloadUIV61();
    const existing=pageRequests.get(name);if(existing)return existing;
    const job=new Promise<void>((resolve,reject)=>{
        let active=true,handled=false,held:ImageAsset|undefined,created:Texture2D|undefined;
        const timer=setTimeout(()=>fail('界面素材读取超时，请重试'),TIMEOUT_MS);
        function fail(message:string):void{
            if(!active)return;active=false;clearTimeout(timer);
            if(created)try{created.destroy();}catch{}
            if(held)releaseImage(held);
            reject(new Error(message));
        }
        const done=(error:unknown,image:ImageAsset)=>{
            if(handled)return;handled=true;if(!active)return;
            if(error||!image){fail('界面素材读取失败，请重试');return;}
            try{image.addRef();held=image;}catch{fail('界面素材无效，请重试');return;}
            if(image.width!==sizes[name][0]||image.height!==sizes[name][1]){fail('界面素材尺寸不匹配，请重新加载');return;}
            try{created=new Texture2D();created.image=image;}catch{fail('界面素材暂未准备好，请重试');return;}
            textures.set(name,created);ownedImages.set(name,image);pageTouched.set(name,++pageClock);active=false;clearTimeout(timer);
            for(const notify of Array.from(pageObservers.get(name)||[]))try{notify();}catch{}
            resolve();
        };
        try{
            const raw=(globalThis as {__MENGSHOU_UI_V61_BASE__?:string}).__MENGSHOU_UI_V61_BASE__;
            if(raw){
                if(typeof raw!=='string'||!/^https?:\/\//.test(raw)||/[\\\u0000]/.test(raw)||raw.includes('..')){fail('界面素材入口无效，请重新打开游戏');return;}
                const ext=uiV61Extension(name);assetManager.loadRemote<ImageAsset>(raw.replace(/\/$/,'')+'/'+name+ext,{ext},done);
            }else{
                let bundleHandled=false;
                assetManager.loadBundle('uiv61',(error,bundle)=>{
                    if(!active||bundleHandled)return;bundleHandled=true;
                    if(error||!bundle){fail('界面素材下载失败，请重试');return;}
                    try{bundle.load(name,ImageAsset,done);}catch{fail('界面素材读取失败，请重试');}
                });
            }
        }catch{fail('界面素材暂时无法下载，请重试');}
    });
    pageRequests.set(name,job);
    const settle=()=>{
        if(pageRequests.get(name)===job)pageRequests.delete(name);
        if(!pageUsers.get(name)&&textures.has(name)){pageReleaseDue.add(name);schedulePageRelease(name);}
        else if(!pageUsers.get(name)){
            const timer=pageReleaseTimers.get(name);if(timer!==undefined)clearTimeout(timer);
            pageReleaseTimers.delete(name);pageReleaseDue.delete(name);pageTouched.delete(name);pageUsers.delete(name);
        }
        trimPageCache();
    };
    void job.then(settle,settle);
    return job;
}
/** A retry must refresh existing slice nodes, not merely populate the cache. */
export function watchUIV61Art(name:V61Art,callback:()=>void):()=>void{
    let observers=pageObservers.get(name);if(!observers){observers=new Set();pageObservers.set(name,observers);}
    observers.add(callback);return()=>{observers!.delete(callback);if(!observers!.size)pageObservers.delete(name);};
}
/** Keep recently visited original pages warm for normal back/forth navigation.
 * Only unowned pages enter the 32 MiB LRU/90-second cache; active sprites and
 * pending requests cannot have their texture destroyed by cache pressure. */
export function retainUIV61Art(name:V61Art):()=>void{
    if(!isPage(name))return()=>{};
    const old=pageReleaseTimers.get(name);if(old!==undefined){clearTimeout(old);pageReleaseTimers.delete(name);}
    pageReleaseDue.delete(name);
    pageTouched.set(name,++pageClock);
    pageUsers.set(name,(pageUsers.get(name)||0)+1);let released=false;
    return()=>{
        if(released)return;released=true;
        const count=Math.max(0,(pageUsers.get(name)||1)-1);pageUsers.set(name,count);if(count)return;
        pageTouched.set(name,++pageClock);pageReleaseDue.add(name);schedulePageRelease(name);trimPageCache();
    };
}

const nearbyPages:Partial<Record<V61Art,readonly V61Art[]>>={
    'reference-03':['reference-04','reference-32'],'reference-04':['reference-32','reference-33'],
    'reference-05':['reference-32','reference-04'],'reference-06':['reference-07','reference-09'],
    'reference-07':['reference-06','reference-26'],'reference-08':['reference-09','reference-26'],
    'reference-09':['reference-08'],'reference-11':['reference-r5-inventory-empty','reference-12'],
    'reference-12':['reference-13'],'reference-13':['reference-12'],
    'reference-15':['reference-34'],'reference-16':['reference-r5-diary-empty','reference-r5-journal-history'],
    'reference-18':['reference-19','campaign-reference-actors'],
    'reference-19':['reference-37','reference-38'],'reference-20':['reference-21'],
    'reference-21':['reference-20'],'reference-22':['reference-18','reference-35'],
    'reference-23':['reference-28'],'reference-25':['reference-06'],'reference-26':['reference-07'],
    'reference-29':['cosmetic-illustrations'],'reference-30':['reference-31'],'reference-31':['reference-30'],
    'reference-34':['reference-07','reference-16'],'reference-35':['reference-22'],
    'reference-36':['reference-19'],'reference-37':['reference-38','reference-19'],
    'reference-38':['reference-37','reference-19'],
    'reference-r5-journal-history':['reference-r5-diary-empty','reference-16'],
};
let warmTimer:ReturnType<typeof setTimeout>|undefined,warmRevision=0,warmActive=false;
let warmQueue=Promise.resolve();
/** Warm at most two likely next views after the current page has settled.
 * This never gates play, never retries in a loop and does not fan out through
 * neighbours. A new visible page supersedes queued work from an older one. */
export function warmUIV61Neighbors(name:V61Art):void{
    const revision=++warmRevision;clearTimeout(warmTimer);warmTimer=undefined;
    const next=nearbyPages[name];if(!next?.length||!pageUsers.get(name))return;
    warmTimer=setTimeout(()=>{
        warmTimer=undefined;
        const run=async()=>{
            for(const target of next.slice(0,2)){
                if(revision!==warmRevision||!pageUsers.get(name))return;
                if(textures.has(target)||!isPage(target))continue;
                const release=retainUIV61Art(target);warmActive=true;
                try{await preloadUIV61Art(target);}catch{/* Opening this optional page provides the visible retry. */}
                finally{warmActive=false;release();}
            }
        };
        warmQueue=warmQueue.then(run,run);
    },600);
    (warmTimer as unknown as {unref?:()=>void}).unref?.();
}
function notifyProgress():void{
    for(const callback of Array.from(progressListeners)){
        try{callback(completed,names.length);}catch{/* UI observers do not control loading. */}
    }
}
function releaseImage(image:ImageAsset):void{try{image.decRef();}catch{/* Release only this batch's held reference. */}}
function startBatch():Promise<void>{
    let resolve!:()=>void,reject!:(error:Error)=>void;
    const promise=new Promise<void>((done,fail)=>{resolve=done;reject=fail;});
    pending=promise;completed=0;attempts++;lastFailure='';
    let active=true;
    const acquired=new Map<V61Art,ImageAsset>(),created:Texture2D[]=[];
    const timer=setTimeout(()=>fail('timeout','园区界面下载超时，请重试'),TIMEOUT_MS);
    function fail(reason:typeof lastFailure,message:string):void{
        if(!active)return;active=false;clearTimeout(timer);lastFailure=reason;
        for(const texture of created)try{texture.destroy();}catch{/* Keep releasing the rest. */}
        for(const image of acquired.values())releaseImage(image);
        acquired.clear();
        if(pending===promise)pending=undefined;
        reject(new Error(message));
    }
    function commit():void{
        if(!active)return;
        try{
            // Hold every acquired image and commit textures only when all assets
            // are valid. A failed batch can never leave a half-ready art cache.
            for(const name of names){const texture=new Texture2D();created.push(texture);texture.image=acquired.get(name)!;}
            names.forEach((name,index)=>{textures.set(name,created[index]);ownedImages.set(name,acquired.get(name)!);});
        }catch{fail('texture','园区界面暂未准备好，请重试');return;}
        active=false;clearTimeout(timer);ready=true;completed=names.length;notifyProgress();resolve();
    }
    function request(bundle?:{load(name:string,type:typeof ImageAsset,done:(error:unknown,image:ImageAsset)=>void):void},raw?:string):void{
        for(const name of names){
            if(!active)return;
            let callbackUsed=false;
            const done=(error:unknown,image:ImageAsset)=>{
                if(callbackUsed)return;callbackUsed=true;
                if(error||!image){fail('image','园区界面读取失败，请重试');return;}
                // A callback can arrive after cancel/timeout and after a newer
                // retry has obtained the same cached ImageAsset. Own one ref;
                // never globally release that shared resource.
                try{image.addRef();}catch{fail('image','园区界面资源无效，请重试');return;}
                if(!active){releaseImage(image);return;}
                if(image.width!==sizes[name][0]||image.height!==sizes[name][1]){
                    releaseImage(image);fail('dimensions','园区界面尺寸不匹配，请重新加载');return;
                }
                acquired.set(name,image);completed=acquired.size;
                if(completed===names.length)commit();else notifyProgress();
            };
            try{
                if(raw){const ext=uiV61Extension(name);assetManager.loadRemote<ImageAsset>(raw+'/'+name+ext,{ext},done);}
                else bundle!.load(name,ImageAsset,done);
            }catch{fail('image','园区界面读取失败，请重试');}
        }
    }
    notifyProgress();
    try{
        const raw=(globalThis as {__MENGSHOU_UI_V61_BASE__?:string}).__MENGSHOU_UI_V61_BASE__;
        if(raw){
            if(typeof raw!=='string'||!/^https?:\/\//.test(raw)||/[\\\u0000]/.test(raw)||raw.includes('..'))
                fail('bundle','园区界面入口无效，请重新打开游戏');
            else request(undefined,raw.replace(/\/$/,''));
        }else{
            let bundleHandled=false;
            assetManager.loadBundle('uiv61',(error,bundle)=>{
                if(!active||bundleHandled)return;bundleHandled=true;
                if(error||!bundle){fail('bundle','园区界面下载失败，请检查网络后重试');return;}
                request(bundle);
            });
        }
    }catch{fail('bundle','园区界面暂时无法下载，请重试');}
    return promise;
}
export function preloadUIV61(progress?:(done:number,total:number)=>void):Promise<void>{
    if(ready){try{progress?.(names.length,names.length);}catch{}return Promise.resolve();}
    if(progress){progressListeners.add(progress);if(pending)try{progress(completed,names.length);}catch{}}
    const job=pending||startBatch();
    // Each caller owns its progress subscription even while sharing one batch.
    return job.then(()=>{if(progress)progressListeners.delete(progress);},error=>{
        if(progress)progressListeners.delete(progress);throw error;
    });
}
export function getUIV61Diagnostics():{ready:boolean;inFlight:boolean;completed:number;total:number;attempts:number;
    lastFailure:string;ownedImages:number;textures:number;frames:number;progressSubscribers:number;
    idlePageBytes:number;idlePageCount:number;idlePageBudget:number;prefetchActive:boolean}{
    const idle=Array.from(textures.keys()).filter(name=>isPage(name)&&!pageUsers.get(name));
    return{ready,inFlight:!!pending&&!ready,completed,total:names.length,attempts,lastFailure,
        ownedImages:ownedImages.size,textures:textures.size,frames:frames.size,progressSubscribers:progressListeners.size,
        idlePageBytes:idle.reduce((sum,name)=>sum+pageBytes(name),0),idlePageCount:idle.length,
        idlePageBudget:UI_V61_IDLE_CACHE_BYTES,prefetchActive:warmActive};
}
export function uiV61Frame(name:V61Art,index=0,columns=1,rows=1,crop?:readonly number[]):SpriteFrame|undefined{
    // Keep every atlas view inside one registered cell. Invalid layout input
    // must not create a NaN/oversized SpriteFrame or bleed into another icon.
    if(!Number.isSafeInteger(columns)||!Number.isSafeInteger(rows)||columns<1||rows<1
        ||!Number.isSafeInteger(index)||index<0||index>=columns*rows)return undefined;
    if(crop&&(crop.length!==4||crop.some(value=>!Number.isFinite(value))
        ||crop[0]<0||crop[1]<0||crop[2]<=0||crop[3]<=0
        ||crop[0]+crop[2]>1||crop[1]+crop[3]>1))return undefined;
    const key=[name,index,columns,rows,...(crop||[])].join(':');
    if(frames.has(key))return frames.get(key);
    const texture=textures.get(name);if(!texture)return undefined;
    const cw=texture.width/columns,ch=texture.height/rows;
    const c=crop||[0,0,1,1],w=cw*c[2],h=ch*c[3];
    const frame=new SpriteFrame();frame.texture=texture;
    frame.rect=new Rect((index%columns+c[0])*cw,(Math.floor(index/columns)+c[1])*ch,w,h);
    frame.originalSize=new Size(w,h);frame.offset=new Vec2(0,0);frame.packable=false;
    frames.set(key,frame);return frame;
}
export function uiV61Art(parent:Node,name:V61Art,x:number,y:number,width:number,height:number,index=0,columns=1,rows=1):Node{
    const node=new Node('V61Art-'+name+'-'+index);node.layer=parent.layer;parent.addChild(node);node.setPosition(x,y,0);
    node.addComponent(UITransform).setContentSize(width,height);
    const sprite=node.addComponent(Sprite);sprite.sizeMode=Sprite.SizeMode.CUSTOM;sprite.trim=false;
    const apply=()=>{if(isValid(node,true)&&node.parent)sprite.spriteFrame=uiV61Frame(name,index,columns,rows)||null;};
    const release=retainUIV61Art(name),unwatch=watchUIV61Art(name,apply);
    node.once(Node.EventType.NODE_DESTROYED,()=>{unwatch();release();});
    const ready=uiV61ArtReady(name);apply();
    registerPageAsset(node,ready?Promise.resolve():preloadUIV61Art(name).then(apply),ready);
    return node;
}
export const NPC_PORTRAIT_INDEX:Record<string,number>={zhou:0,lin:1,liang:2,tang:3,lan:4,he:5,'周伯':0,'林医生':1,'梁叔':2,'唐掌柜':3,'小岚':4,'阿禾':5,'种子铺阿禾':5};
export const ITEM_ICON_INDEX:Record<string,number>={medicine:0,bedding:1,timber:2,parts:3,seeds:4,'rabbit-feed':5,'monkey-feed':6,'penguin-feed':7,water:8,vegetables:9,bell:10,camera:11,fasteners:3,filter:3,'visitor-kit':3};
export const BUILDING_ICON_INDEX:Record<string,number>={warmhouse:0,ward:0,treehouse:1,pool:2,bridge:3,'quiet-path':4,'visitor-gate':5};

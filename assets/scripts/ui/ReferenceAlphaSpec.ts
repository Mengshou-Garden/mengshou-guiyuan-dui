/** Source-pixel shapes baked into RGBA PNGs. Points use the original board's
 * top-left coordinate system; destination layout never changes the crop key. */
export interface AlphaRect {x:number;y:number;width:number;height:number;}
export interface ReferenceAlphaShadow {blur:number;dx:number;dy:number;opacity:number;color?:string;only?:boolean;}
export interface ReferenceAlphaShape {
    radius?:number;polygon?:readonly(readonly[number,number])[];rasterSize?:readonly[number,number];inverse?:boolean;
    /** Same-position, byte-identical opaque reference pixels are underneath.
     * Keep the source RGB in zero-alpha texels for exact filtered composition. */
    originalBackdrop?:boolean;
    /** Soft isolated paper shadow; colour is independent of the old scenery. */
    shadow?:ReferenceAlphaShadow;
}
export interface ReferenceAlphaRequest {key:string;board:string;rect:AlphaRect;shape:ReferenceAlphaShape;}
export function referenceAlphaKey(board:string,r:AlphaRect,shape:ReferenceAlphaShape):string{
    const n=(v:number)=>Math.round(v*1000)/1000;
    const fields:unknown[]=[board,[n(r.x),n(r.y),n(r.width),n(r.height)],
        shape.polygon?.length?shape.polygon.map(p=>[n(p[0]),n(p[1])]):n(shape.radius||0),shape.rasterSize?.map(n)||null,shape.inverse===true];
    if(shape.originalBackdrop||shape.shadow)fields.push(shape.originalBackdrop===true,shape.shadow?
        [n(shape.shadow.blur),n(shape.shadow.dx),n(shape.shadow.dy),n(shape.shadow.opacity),(shape.shadow.color||'#4D3C23').toUpperCase(),shape.shadow.only===true]:null);
    const identity=JSON.stringify(fields);
    let a=2166136261,b=3339675911;
    for(let i=0;i<identity.length;i++){const c=identity.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,2246822519);}
    return 'alpha-'+(a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');
}
export function referenceAlphaRequest(board:string,r:AlphaRect,shape:ReferenceAlphaShape):ReferenceAlphaRequest{
    if(![r.x,r.y,r.width,r.height].every(Number.isFinite)||r.width<=0||r.height<=0)throw Error('透明UI裁切坐标无效');
    if(shape.polygon?.length){if(shape.polygon.length<3||shape.polygon.some(p=>!p.every(Number.isFinite)))throw Error('透明UI轮廓无效');}
    else if(!Number.isFinite(shape.radius||0)||(shape.radius||0)<0)throw Error('透明UI圆角无效');
    if(shape.rasterSize&&(!shape.rasterSize.every(v=>Number.isFinite(v)&&v>0&&v<=4096)))throw Error('透明UI输出尺寸无效');
    if(shape.shadow){const s=shape.shadow;if(![s.blur,s.dx,s.dy,s.opacity].every(Number.isFinite)||s.blur<.3||s.blur>24||Math.abs(s.dx)>32||Math.abs(s.dy)>32||s.opacity<0||s.opacity>1||!/^#[0-9a-f]{6}$/i.test(s.color||'#4D3C23')||shape.inverse||shape.originalBackdrop)throw Error('透明UI软阴影无效');}
    const n=(value:number)=>Math.round(value*1000)/1000;
    const rect={x:n(r.x),y:n(r.y),width:n(r.width),height:n(r.height)};
    const normalized:ReferenceAlphaShape=shape.polygon?.length?{polygon:shape.polygon.map(p=>[n(p[0]),n(p[1])] as const)}:{radius:n(shape.radius||0)};
    if(shape.rasterSize)normalized.rasterSize=[n(shape.rasterSize[0]),n(shape.rasterSize[1])];
    if(shape.inverse)normalized.inverse=true;
    if(shape.originalBackdrop)normalized.originalBackdrop=true;
    if(shape.shadow)normalized.shadow={blur:n(shape.shadow.blur),dx:n(shape.shadow.dx),dy:n(shape.shadow.dy),opacity:n(shape.shadow.opacity),color:(shape.shadow.color||'#4D3C23').toUpperCase(),...(shape.shadow.only?{only:true}:{})};
    return{key:referenceAlphaKey(board,rect,normalized),board,rect,shape:normalized};
}
export function roundedReferencePolygon(r:AlphaRect,radius:number):readonly(readonly[number,number])[]{
    const radiusPx=Math.min(Math.max(0,radius),r.width/2,r.height/2),points:[number,number][]=[];
    for(const[cx,cy,start]of[[r.x+r.width-radiusPx,r.y+radiusPx,-Math.PI/2],[r.x+r.width-radiusPx,r.y+r.height-radiusPx,0],[r.x+radiusPx,r.y+r.height-radiusPx,Math.PI/2],[r.x+radiusPx,r.y+radiusPx,Math.PI]])
        for(let i=0;i<=16;i++){const angle=start+i*Math.PI/32;points.push([cx+Math.cos(angle)*radiusPx,cy+Math.sin(angle)*radiusPx]);}
    return points;
}
